import { drawStyled, hasEffects, type LayerStyle } from "./layer-style";
import { borderMask, exactBox, featherMask, growMask, shrinkMask, smoothMask, type SelMask } from "./select-filters";
import { adjustRegion, floodRegion, similarRegion, type Adjust, type Pixels } from "./fill";
import type { EncloseOptions, FillOptions, Reference, SelectToolOptions } from "./fill-options";
import { brushArea, encloseRegions } from "./enclose";
import { inpaint } from "./inpaint";
import { colorRangeMask, type ColorRange } from "./color-range";
import { colourName, splitColours } from "./split-layer";
import { cleanColorize, colorizeSig, COLORIZE_DEFAULTS, keyIndex, prefilter, watershedSteps, type ColorizeMeta } from "./colorize";
import { type BlendMode, BLEND_MODES, filterSig, type Box, type Canvas, type LayerMeta, type Painting, type SelectMode, type StrokeStyle, ctxOf, drawBlended, gco, knownLayerBlend, makeCanvas, maskHasPixels, MAX_SIDE, newId, SELECTION_NODE, type LayerBlend } from "./engine";
import * as tfm from "./transform";
import { cellsBox, gridCells, warpCells } from "./grid-warp";
import type { StrokePoint } from "./stroke";
import { maskRings, paintGradient, splitDisjoint, type Gradient, type GradientPaint } from "./gradient";

/**
 * What can be done to a painting besides painting strokes: layers, the selection, fill and clear. Each is one undo step and answers
 * with what it did, or why it could not, in plain words (the commands pass that on as it is).
 */
/** What an action did; `wait`: the work it still does (files read or written), which the command waits for. */
export type Done = { ok: true; id?: string; what?: string; wait?: Promise<Done> } | { ok: false; error: string };
const no = (error: string): Done => ({ ok: false, error });

const nameTaken = (p: Painting, name: string): boolean => p.all().some((n) => n.name === name);
/** "Layer 2", "Layer 3"…: the first free. */
export function nextName(p: Painting, base: string): string {
  for (let i = 1; ; i++) if (!nameTaken(p, `${base} ${i}`)) return `${base} ${i}`;
}

/** Where a new layer goes: above the active one, in its list (above the layer of an active mask). */
function slot(p: Painting): { list: LayerMeta[]; index: number } {
  let f = p.find(p.active);
  if (f?.node.kind === "mask" && f.parent) f = p.find(f.parent.id);
  return f ? { list: f.list, index: f.index + 1 } : { list: p.nodes, index: p.nodes.length };
}
/** The layer itself, or the layer of a mask. */
const layerOfNode = (p: Painting, id: string): LayerMeta | null => {
  const f = p.find(id);
  return !f ? null : f.node.kind === "mask" ? f.parent : f.node;
};
const FULL = (p: Painting): Box => ({ x0: 0, y0: 0, x1: p.width, y1: p.height });
const base = (id: string, name: string, kind: LayerMeta["kind"]): LayerMeta => ({ id, name, kind, visible: true, locked: false, alphaLock: false, opacity: 1, blend: "normal" });

export function addLayer(p: Painting, name?: string, blend: LayerBlend = "normal"): Done {
  const id = p.change("New layer", () => {
    const { list, index } = slot(p);
    const tmp: LayerMeta[] = [];
    const n = p.addPaintNode(name?.trim() || nextName(p, "Layer"), tmp);
    n.blend = blend;
    list.splice(index, 0, n);
    p.active = n.id;
    return n.id;
  });
  return { ok: true, id };
}

/** Put the active layer in a new group (where it was). */
export function groupLayer(p: Painting, id = p.active): Done {
  const f = p.find(id);
  if (!f) return no("Pick a layer to group.");
  p.change("Group", () => {
    const g: LayerMeta = { id: newId("g"), name: nextName(p, "Group"), kind: "group", visible: true, locked: false, alphaLock: false, opacity: 1, blend: "normal", children: [f.node] };
    f.list.splice(f.index, 1, g);
  });
  return { ok: true, id: p.find(id)!.parent!.id };
}

/** Take a group apart: its layers stay where it was. */
export function ungroup(p: Painting, id: string): Done {
  const f = p.find(id);
  if (!f || f.node.kind !== "group") return no("That is not a group.");
  p.change("Ungroup", () => {
    f.list.splice(f.index, 1, ...(f.node.children ?? []));
    if (p.active === id) p.active = f.node.children?.at(-1)?.id ?? p.active;
  });
  return { ok: true };
}

const paintLayers = (p: Painting): number => p.all().filter((n) => n.kind === "paint").length;
const paintIn = (n: LayerMeta): number => (n.kind === "paint" ? 1 : (n.children ?? []).reduce((a, c) => a + paintIn(c), 0));

export function deleteLayer(p: Painting, id = p.active): Done {
  const f = p.find(id);
  if (!f) return no("There is no such layer.");
  // (as the original's: a locked layer or mask is not deleted)
  if (f.node.locked) return no(`“${f.node.name}” is locked.`);
  const inside = paintIn(f.node);
  if (paintLayers(p) - inside < 1) return no("A painting keeps at least one layer.");
  p.change(`Delete “${f.node.name}”`, () => {
    p.remove(id);
    if (p.active === id || !p.find(p.active)) {
      const near = f.list[Math.min(f.index, f.list.length - 1)] ?? f.parent ?? p.nodes.at(-1);
      p.active = near?.id ?? "";
      if (near?.kind === "group") p.active = near.children?.at(-1)?.id ?? near.id;
    }
  });
  return { ok: true };
}

export function duplicateLayer(p: Painting, id = p.active, copyOf = true): Done {
  const f = p.find(id);
  if (!f) return no("There is no such layer.");
  const copy = p.change(`Duplicate “${f.node.name}”`, () => {
    // (as the original's automatic layer naming: "Copy of" before the name, once; off, the same name)
    const c = p.copyNode(f.node, copyOf && !f.node.name.startsWith("Copy of") ? `Copy of ${f.node.name}` : f.node.name);
    f.list.splice(f.index + 1, 0, c);
    p.active = c.id;
    return c.id;
  });
  return { ok: true, id: copy };
}

/**
 * Merge Down, as the original's: what the layer shows (its masks and style, clipped to the layer under it when it inherits alpha) drawn
 * with its blend and opacity onto what the layer under it shows, which keeps its own name, opacity and blend; it goes. A layer under it
 * with masks (but local selections, kept) or a style, or of another kind, becomes a paint layer of what it showed.
 */
export function mergeDown(p: Painting, id = p.active): Done {
  const f = p.find(id);
  if (!f || f.node.kind === "mask") return no("Pick a layer to merge.");
  const below = f.list[f.index - 1];
  if (!below) return no("There is no layer under it in its list.");
  if (below.locked) return no(`“${below.name}” is locked.`);
  const top = f.node, own = below.kind === "paint" && !!p.canvases.get(below.id) && !hasEffects(below.style) && !(below.masks ?? []).some((m) => m.mask !== "selection");
  const topPic = p.layerPicture(id), lowPic = own ? null : p.layerPicture(below.id);
  p.change(`Merge “${top.name}” down`, () => {
    let low = below;
    if (!own) {
      // (the layer under it as a paint layer of what it showed: its look kept, its local selections with it)
      const n = p.addPaintNode(below.name, []), x = ctxOf(p.canvases.get(n.id)!);
      Object.assign(n, { visible: below.visible, opacity: below.opacity, blend: below.blend, ...(below.inherit ? { inherit: true } : {}), ...(below.label ? { label: below.label } : {}), ...(below.info ? { info: below.info } : {}) });
      const keep = (below.masks ?? []).filter((m) => m.mask === "selection").map((m) => p.copyNode(m));
      if (keep.length) n.masks = keep;
      if (hasEffects(below.style) && !below.inherit) drawStyled(x, lowPic!, below.style!, { opacity: 1, blend: "normal" }, (to, pic, mode, op, box) => drawBlended(to, pic, mode, op, box), (to, pic) => to.drawImage(pic, 0, 0), FULL(p));
      else x.drawImage(lowPic!, 0, 0);
      const at = f.list.indexOf(below);
      p.remove(below.id);
      f.list.splice(at, 0, n);
      low = n;
    }
    const lowC = p.canvases.get(low.id)!, x = ctxOf(lowC);
    let pic = topPic;
    if (top.inherit) {
      // (shown only where the layer under it has paint)
      pic = makeCanvas(p.width, p.height);
      const px = ctxOf(pic);
      px.drawImage(topPic, 0, 0);
      px.globalCompositeOperation = "destination-in";
      px.drawImage(lowC, 0, 0);
    }
    const op = top.visible ? top.opacity : 0;
    if (hasEffects(top.style) && !top.inherit) drawStyled(x, pic, top.style!, { opacity: op, blend: top.blend }, (to, c, mode, o, box) => drawBlended(to, c, mode, o, box), (to, c, box) => drawBlended(to, c, top.blend, op, box), FULL(p));
    else if (top.blend === "normal" && low.alphaLock) {
      x.globalAlpha = op;
      x.globalCompositeOperation = "source-atop";
      x.drawImage(pic, 0, 0);
      x.globalAlpha = 1;
      x.globalCompositeOperation = "source-over";
    } else drawBlended(x, pic, top.blend, op, FULL(p));
    p.touched(low.id, FULL(p));
    p.remove(id);
    p.active = low.id;
  });
  return { ok: true };
}

/**
 * Merge Selected Layers, as the original's: the picked layers (a picked group whole) drawn bottom to top as they show, each with its
 * opacity and blend, into one paint layer where the top one was, named after the bottom one with " Merged" (`merged`); hidden ones add nothing.
 */
export function mergeLayers(p: Painting, ids: readonly string[], merged = true): Done {
  const want = new Set(ids);
  // (a layer inside a picked group comes with its group)
  const inPicked = (id: string): boolean => {
    for (let up = p.find(id)?.parent; up; up = p.find(up.id)?.parent) if (want.has(up.id)) return true;
    return false;
  };
  const picked = p.all().filter((n) => want.has(n.id) && !inPicked(n.id));
  if (picked.length < 2) return no("Pick at least two layers to merge.");
  const locked = picked.find((n) => n.locked);
  if (locked) return no(`“${locked.name}” is locked.`);
  const pics = picked.map((n) => ({ n, pic: p.layerPicture(n.id) }));
  const out = p.change("Merge Selected Nodes", () => {
    const top = p.find(picked.at(-1)!.id)!;
    const name = !merged || picked[0]!.name.endsWith(" Merged") ? picked[0]!.name : `${picked[0]!.name} Merged`;
    const m = p.addPaintNode(name, []), x = ctxOf(p.canvases.get(m.id)!);
    for (const { n, pic } of pics) {
      if (!n.visible) continue;
      drawBlended(x, pic, n.blend, n.opacity, FULL(p));
    }
    x.globalAlpha = 1;
    x.globalCompositeOperation = "source-over";
    top.list.splice(top.index + 1, 0, m);
    for (const n of picked) p.remove(n.id);
    p.touched(m.id, FULL(p));
    p.active = m.id;
    return m.id;
  });
  return { ok: true, id: out };
}

/** Import Layer as a paint layer: the picture at the painting's top left, at its own size, above the active layer, named after its file. */
export function importLayer(p: Painting, pic: Canvas, name: string): Done {
  const id = p.change("Import layer", () => {
    const { list, index } = slot(p);
    const n = p.addPaintNode(name.trim().slice(0, 120) || nextName(p, "Layer"), []);
    list.splice(index, 0, n);
    ctxOf(p.canvases.get(n.id)!).drawImage(pic, 0, 0);
    p.touched(n.id, FULL(p));
    p.active = n.id;
    return n.id;
  });
  return { ok: true, id };
}

/**
 * Create Clones Array, as the original's: clones of the layer in a grid, "Clone col, row" each moved by col · the column offset −
 * row · the row offset; those after it (by rows, or by columns first) in "+ Array of" above it, the rest in "- Array of" under it.
 */
export function clonesArray(p: Painting, id: string, o: { negCols: number; posCols: number; negRows: number; posRows: number; colX: number; colY: number; rowX: number; rowY: number; columnsFirst: boolean }): Done {
  const f = p.find(id);
  if (!f || f.node.kind === "mask") return no("Pick a layer to clone.");
  const count = (o.negCols + o.posCols) * (o.negRows + o.posRows) - 1;
  if (count < 1) return no("The array has no clones: give it more columns or rows.");
  if (count > 1000) return no("That is more than 1000 clones.");
  const g = (name: string): LayerMeta => ({ ...base(newId("g"), name, "group"), children: [] });
  p.change("Create Clones Array", () => {
    const pos = g(`+ Array of ${f.node.name}`), neg = o.negCols > 0 || o.negRows > 0 ? g(`- Array of ${f.node.name}`) : null;
    const at = f.list.indexOf(f.node);
    f.list.splice(at + 1, 0, pos);
    if (neg) f.list.splice(at, 0, neg);
    for (let row = o.posRows - 1; row >= -o.negRows; row--)
      for (let col = o.posCols - 1; col >= -o.negCols; col--) {
        if (!col && !row) continue;
        const plus = o.columnsFirst ? col > 0 || (col === 0 && row > 0) : row > 0 || (row === 0 && col > 0);
        const c: LayerMeta = { ...base(newId("l"), `Clone ${col}, ${row}`, "clone"), source: id, cloneAt: { x: -row * o.rowX + col * o.colX, y: -row * o.rowY + col * o.colY } };
        // (each new one at the bottom of its group, as the original adds them)
        (plus ? pos : neg!).children!.unshift(c);
      }
  });
  return { ok: true, what: count === 1 ? "1 clone made" : `${count} clones made` };
}

export interface SplitOptions {
  masks: boolean;
  fuzziness: number;
  group: boolean;
  separate: boolean;
  alphaLock: boolean;
  hideOriginal: boolean;
  sort: boolean;
  disregardOpacity: boolean;
  /** A colour's name from a palette (null: none near), else its channels' values. */
  name?: (rgba: readonly number[]) => string | null;
}

/**
 * Split Layer, as the original's: the layer as it shows, one paint layer per colour (in a "Color" group, each in a group of its own,
 * alpha-locked, the original hidden, fewest pixels on top, as asked), or one local selection mask per colour on it. One undo step.
 */
export function splitLayer(p: Painting, id: string, o: SplitOptions): Done {
  const f = p.find(id);
  if (!f || f.node.kind === "mask") return no("Pick a layer to split.");
  const pic = p.layerPicture(id), px = ctxOf(pic).getImageData(0, 0, p.width, p.height).data;
  const parts = splitColours(px, o.fuzziness, o.disregardOpacity);
  if (!parts) return no("It has more than 256 colours: raise the Fuzziness.");
  if (!parts.length) return no("The layer is empty.");
  if (o.sort) parts.sort((a, b) => a.at.length - b.at.length);
  const named = (c: readonly number[]): string => {
    const n = o.name?.(c)?.trim() ?? "";
    return !n || n.toLowerCase() === "untitled" || n.toLowerCase() === "none" ? colourName(c) : n;
  };
  const group = (name: string): LayerMeta => ({ id: newId("g"), name, kind: "group", visible: true, locked: false, alphaLock: false, opacity: 1, blend: "normal", children: [] });
  p.change("Split Layer", () => {
    let colorGroup: LayerMeta | null = null;
    for (const part of parts) {
      const name = named(part.rgba);
      // (the part's pixels as they were, every other pixel clear)
      const out = new ImageData(p.width, p.height), d = out.data;
      for (const k of part.at) for (let c = 0; c < 4; c++) d[k * 4 + c] = px[k * 4 + c]!;
      if (o.masks) {
        // (a local selection: selected as much as each pixel was opaque)
        for (const k of part.at) (d[k * 4] = 255), (d[k * 4 + 1] = 255), (d[k * 4 + 2] = 255);
        const m: LayerMeta = { ...base(newId("m"), name, "mask"), mask: "selection" };
        ctxOf(p.givePixels(m)).putImageData(out, 0, 0);
        (f.node.masks ??= []).unshift(m);
        p.touched(m.id, FULL(p));
        continue;
      }
      let into = f.list;
      if (o.group) {
        if (!colorGroup) f.list.splice(1, 0, (colorGroup = group("Colour")));
        into = colorGroup.children!;
      }
      if (o.separate) {
        const g = group(name);
        into.splice(1, 0, g);
        into = g.children!;
      }
      const n = p.addPaintNode(name, []);
      n.alphaLock = o.alphaLock;
      ctxOf(p.canvases.get(n.id)!).putImageData(out, 0, 0);
      into.unshift(n);
      p.touched(n.id, FULL(p));
    }
    if (!o.masks && o.hideOriginal) f.node.visible = false;
  });
  return { ok: true, what: `Split into ${parts.length} ${o.masks ? "mask" : "layer"}${parts.length === 1 ? "" : "s"}` };
}

/** Move a layer one place up or down; past a group's edge it goes into or out of the group. */
export function moveLayer(p: Painting, id: string, dir: "up" | "down"): Done {
  const f = p.find(id);
  if (!f) return no("There is no such layer.");
  const { list, index, parent } = f;
  const next = dir === "up" ? list[index + 1] : list[index - 1];
  // (a mask moves among its layer's masks only, as the original's: past the end it stays)
  if (!next && (!parent || f.node.kind === "mask")) return no(dir === "up" ? "It is at the top already." : "It is at the bottom already.");
  p.change(dir === "up" ? "Move layer up" : "Move layer down", () => {
    list.splice(index, 1);
    if (next?.kind === "group" && next.children) {
      if (dir === "up") next.children.unshift(f.node);
      else next.children.push(f.node);
    } else if (next) {
      list.splice(dir === "up" ? index + 1 : index - 1, 0, f.node);
    } else {
      const outer = p.find(parent!.id)!;
      outer.list.splice(dir === "up" ? outer.index + 1 : outer.index, 0, f.node);
    }
  });
  return { ok: true };
}

export interface LayerProps {
  name?: string;
  inherit?: boolean;
  label?: number;
  visible?: boolean;
  locked?: boolean;
  alphaLock?: boolean;
  opacity?: number;
  blend?: LayerBlend;
  fill?: string;
  /** A fill layer's generator; null: back to its colour. */
  gen?: LayerMeta["gen"] | null;
  filter?: LayerMeta["filter"];
  source?: string;
  file?: string;
  passThrough?: boolean;
  transform?: LayerMeta["transform"];
  channels?: readonly boolean[];
}

export function setLayer(p: Painting, id: string, props: LayerProps): Done {
  const f = p.find(id);
  if (!f) return no("There is no such layer.");
  if (props.blend !== undefined && !knownLayerBlend(props.blend)) return no("That is not a blending mode a layer has (see the layer's Blending Mode list).");
  const name = props.name?.trim().slice(0, 120);
  if (props.name !== undefined && !name) return no("A layer's name cannot be empty.");
  if (props.source !== undefined && (props.source === id || !p.find(props.source))) return no("A clone shows another layer of the painting.");
  if (props.fill !== undefined && !/^#[0-9a-f]{6}$/i.test(props.fill)) return no('A colour is "#rrggbb".');
  if (props.gen !== undefined && f.node.kind !== "fill") return no("Only a fill layer has a generator.");
  const what = props.gen !== undefined ? "Change Filter" : props.fill !== undefined ? "Colour" : props.filter !== undefined ? "Filter settings" : props.source !== undefined ? "Clone of" : props.file !== undefined ? "Picture of the file layer" : props.passThrough !== undefined ? "Pass through" : props.transform !== undefined ? "Transform" : props.label !== undefined ? "Colour label" : props.inherit !== undefined ? (props.inherit ? "Inherit alpha" : "Stop inheriting alpha") : name !== undefined ? "Rename layer" : props.visible !== undefined ? (props.visible ? "Show layer" : "Hide layer") : props.opacity !== undefined ? "Layer opacity" : props.blend !== undefined ? "Blend mode" : props.locked !== undefined ? (props.locked ? "Lock layer" : "Unlock layer") : props.alphaLock ? "Lock transparency" : "Unlock transparency";
  // (the opacity alone, changed again and again as its slider moves: one step, as the original's)
  const merge = props.opacity !== undefined && Object.keys(props).length === 1 ? `opacity:${id}` : undefined;
  p.change(what, () => {
    const n = f.node;
    if (name !== undefined) n.name = name;
    if (props.visible !== undefined) n.visible = props.visible;
    if (props.locked !== undefined) n.locked = props.locked;
    if (props.alphaLock !== undefined) n.alphaLock = props.alphaLock;
    if (props.opacity !== undefined) n.opacity = Math.max(0, Math.min(1, props.opacity));
    if (props.blend !== undefined) n.blend = props.blend;
    if (props.inherit !== undefined) n.inherit = props.inherit;
    if (props.label !== undefined) n.label = Math.max(0, Math.min(8, Math.round(props.label)));
    if (props.fill !== undefined) n.fill = props.fill;
    if (props.gen === null) delete n.gen;
    else if (props.gen !== undefined) n.gen = props.gen;
    if (props.filter !== undefined) n.filter = props.filter;
    if (props.source !== undefined) n.source = props.source;
    if (props.file !== undefined) (n.file = props.file), delete n.fileSource;
    if (props.passThrough !== undefined && n.kind === "group") n.passThrough = props.passThrough;
    if (props.transform !== undefined) n.transform = props.transform;
    if (props.channels !== undefined) {
      if (props.channels.every((on) => on)) delete n.channels;
      else n.channels = [...props.channels];
    }
  }, 0, merge);
  return { ok: true };
}

/** Make a layer the one painted on (no undo step: it changes nothing in the painting). */
export function pick(p: Painting, id: string): Done {
  if (!p.find(id)) return no("There is no such layer.");
  p.active = id;
  return { ok: true };
}

// ---- stepping through the layers, soloing and switching groups, as the original's

/** A node's own nodes in the original's tree: a layer's masks, then a group's layers, the lowest first. */
const kidsOf = (n: LayerMeta): LayerMeta[] => [...(n.masks ?? []), ...(n.children ?? [])];

/**
 * The layer the original's Activate Next (dir 1) or Previous (-1) Layer goes to from `id`: the next one above, into a group or onto a
 * layer with masks to its lowest one, out of a group to the group; the previous one below, into a group or a layer's masks to its top
 * one, out of a group to the one below it. With `sibling` (Next and Previous Sibling Layer) only the next or previous in its own group.
 * Masks are stepped through as the original's layers are. Null: none.
 */
export function stepNode(p: Painting, id: string, dir: 1 | -1, sibling: boolean): string | null {
  const f = p.find(id);
  if (!f) return null;
  let next: LayerMeta | undefined | null;
  if (dir > 0) {
    next = f.list[f.index + 1];
    if (!sibling) {
      while (next && kidsOf(next).length) next = kidsOf(next)[0];
      if (!next && f.parent) next = f.parent;
    }
  } else {
    next = f.list[f.index - 1];
    if (!sibling) {
      const kids = kidsOf(f.node);
      if (kids.length) next = kids[kids.length - 1];
      if (!next && f.parent) {
        const pf = p.find(f.parent.id);
        next = pf ? pf.list[pf.index - 1] : null;
      }
    }
  }
  return next?.id ?? null;
}

/** By painting, the layers' visibility before a solo (the original's stasis) and the layer soloed last. */
const solos = new WeakMap<Painting, { at: string; was: Map<string, boolean> }>();

/**
 * Toggle Layer Soloing, as the original's (Shift and a click on a layer's eye): the layer, the groups round it and what is in it shown,
 * every other layer hidden, their visibility kept; again on the same layer, each back as it was; on another layer while one is soloed,
 * that one soloed in its place (the kept visibility stays). One undo step.
 */
export function soloLayer(p: Painting, id: string): Done {
  const f = p.find(id);
  if (!f) return no("There is no such layer.");
  const all: LayerMeta[] = [];
  const walkAll = (list: readonly LayerMeta[]): void => list.forEach((n) => (all.push(n), walkAll(kidsOf(n))));
  walkAll(p.nodes);
  const s = solos.get(p);
  const how = !s || !s.was.has(id) ? "record" : s.at === id ? "restore" : "review";
  const keep = new Set<string>([id]);
  for (let at = f.parent; at; at = p.find(at.id)?.parent ?? null) keep.add(at.id);
  const down = (n: LayerMeta): void => kidsOf(n).forEach((k) => (keep.add(k.id), down(k)));
  down(f.node);
  const was = how === "record" ? new Map<string, boolean>() : s!.was;
  p.change(how === "restore" ? "Show layers" : "Solo layer", () => {
    for (const n of all) {
      if (how === "record") was.set(n.id, n.visible);
      n.visible = how === "restore" ? (was.get(n.id) ?? n.visible) : keep.has(n.id);
    }
  });
  if (how === "restore") solos.delete(p);
  else solos.set(p, { at: id, was });
  return { ok: true, what: how === "restore" ? "Layers shown as they were" : `“${f.node.name}” soloed` };
}

/**
 * Move Into Next (1) or Previous (-1) Group, as the original's Layer Group Switcher: a layer at the top level is hidden and the next one
 * (as Activate Next Layer goes) is picked and shown; a layer in a group hides its group, the next one after the group is picked and shown,
 * and in it the layer at the same place, picked and shown too. One undo step.
 */
export function switchGroup(p: Painting, dir: 1 | -1): Done {
  const active = p.find(p.active)?.node.kind === "mask" ? (p.ownerOf(p.active)?.id ?? p.active) : p.active;
  const f = p.find(active);
  if (!f) return no("Pick a layer first.");
  let to = active;
  p.change("Switch group", () => {
    if (!f.parent) {
      f.node.visible = false;
      to = stepNode(p, active, dir, false) ?? active;
      p.find(to)!.node.visible = true;
    } else {
      const index = f.index, parent = f.parent;
      parent.visible = false;
      to = stepNode(p, parent.id, dir, false) ?? parent.id;
      const now = p.find(to)!.node;
      now.visible = true;
      const child = (now.kind === "group" ? now.children : now.masks)?.[index];
      if (child) {
        to = child.id;
        child.visible = true;
      }
    }
  });
  p.active = to;
  return { ok: true, what: p.find(to)?.node.name ?? "" };
}

// ---- fill and clear

/**
 * Whether a tool that changes pixels (fill, gradient, shapes, Clear, a filter) works on a layer, as the original's: a paint layer, a
 * mask that keeps pixels (a transparency, filter or selection mask: what it paints is grey, how much shows), or a fill or filter layer
 * (its own pixels, where it shows: given then if it has none), unlocked. Null: it does.
 */
export function editable(p: Painting, id: string): string | null {
  const f = p.find(id);
  if (!f) return "There is no such layer.";
  const mask = f.node.kind === "mask" && f.node.mask !== "colorize" && maskHasPixels(f.node.mask) && !!f.node.tiles && p.canvases.has(id);
  const own = f.node.kind === "fill" || f.node.kind === "filter";
  if (f.node.kind !== "paint" && !mask && !own) return "Pick a paint layer.";
  if (f.node.locked) return `“${f.node.name}” is locked.`;
  // (a fill or filter layer is painted on in its own pixels: where it shows)
  if (own) p.ownPixels(id);
  return null;
}

/** Fill the selection (or the whole layer) with a colour. */
export function fill(p: Painting, id: string, colour: string): Done {
  const why = editable(p, id);
  if (why) return no(why);
  const c = p.canvases.get(id)!, n = p.find(id)!.node;
  p.change("Fill", () => {
    const x = ctxOf(c);
    x.globalCompositeOperation = n.alphaLock ? "source-atop" : "source-over";
    if (p.selection) {
      const t = makeCanvas(p.width, p.height), tx = ctxOf(t);
      tx.drawImage(p.selection, 0, 0);
      tx.globalCompositeOperation = "source-in";
      tx.fillStyle = colour;
      tx.fillRect(0, 0, p.width, p.height);
      x.drawImage(t, 0, 0);
    } else {
      x.fillStyle = colour;
      x.fillRect(0, 0, p.width, p.height);
    }
    x.globalCompositeOperation = "source-over";
    p.touched(id, { x0: 0, y0: 0, x1: p.width, y1: p.height });
  });
  return { ok: true };
}

// ---- the Fill tool, and the selections of a colour

/** A canvas's pixels. */
export function pixelsOf(c: Canvas): Pixels {
  return { w: c.width, h: c.height, d: ctxOf(c).getImageData(0, 0, c.width, c.height).data };
}

/** The pixels the regions are found in: the active layer's, all the layers' together, or the colour-labeled layers' together. */
export function referencePixels(p: Painting, id: string, ref: Reference, labels: readonly number[], useActive: boolean): Pixels {
  if (ref === "current") {
    const c = p.canvases.get(id);
    return c ? pixelsOf(c) : { w: p.width, h: p.height, d: new Uint8ClampedArray(p.width * p.height * 4) };
  }
  if (ref === "all") return pixelsOf(p.comp);
  const on = new Set(labels);
  return pixelsOf(p.composeOnly((n) => (n.label !== undefined && on.has(n.label)) || (useActive && n.id === id)));
}

const colourOf = (hex: string): [number, number, number, number] => [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16), 255];
const at = (px: Pixels, x: number, y: number): [number, number, number, number] => {
  const i = (y * px.w + x) * 4;
  return [px.d[i]!, px.d[i + 1]!, px.d[i + 2]!, px.d[i + 3]!];
};

/** The colour put down where `mask` says (times the opacity, blended as said; with Preserve alpha only where the layer has paint). */
function paintMask(p: Painting, id: string, mask: Uint8Array | null, colour: string | CanvasPattern, opacity: number, blend: BlendMode): void {
  const c = p.canvases.get(id)!, n = p.find(id)!.node, x = ctxOf(c);
  let src: Canvas;
  if (mask) {
    src = maskCanvas(p, mask);
    const sx = ctxOf(src);
    sx.globalCompositeOperation = "source-in";
    sx.fillStyle = colour;
    sx.fillRect(0, 0, p.width, p.height);
  } else {
    src = makeCanvas(p.width, p.height);
    const sx = ctxOf(src);
    sx.fillStyle = colour;
    sx.fillRect(0, 0, p.width, p.height);
  }
  x.globalAlpha = opacity;
  x.globalCompositeOperation = n.alphaLock ? "source-atop" : gco(blend);
  x.drawImage(src, 0, 0);
  x.globalAlpha = 1;
  x.globalCompositeOperation = "source-over";
}

/** What a drag of the Fill tool keeps between its fills: the regions filled so far, and the colour first clicked. */
export interface FillDrag {
  filled: Uint8Array;
  first: [number, number, number, number];
}

/**
 * The Fill tool at (x, y), as the original's: the selection or the whole layer, the region like the clicked pixel (or up to a boundary
 * colour), or every region of a similar colour, each found in the reference pixels, adjusted, kept inside the selection, then filled
 * with the colour at the opacity and blending mode. A later point of a drag fills its region too, unless it was filled already (or,
 * for similar regions only, it is not the first colour). `merge`: one undo step with the fills before it of the same press.
 */
export function floodFill(p: Painting, id: string, x: number, y: number, o: FillOptions, paint: { colour: string | CanvasPattern; opacity: number; blend: BlendMode }, ref: Pixels, drag: FillDrag | null, merge?: string): Done {
  const why = editable(p, id);
  if (why) return no(why === "Pick a paint layer." ? "You cannot use this tool with the selected layer type." : why);
  x = Math.floor(x);
  y = Math.floor(y);
  if (x < 0 || y < 0 || x >= p.width || y >= p.height) return no("The point is outside the painting.");
  const sel = p.selectionAlpha();
  const box = { x0: 0, y0: 0, x1: p.width, y1: p.height };
  const adjust: Adjust = { grow: o.grow, stopAtDarkest: o.stopAtDarkest, feather: o.feather, antiAlias: o.antiAlias };
  const empty = !ref.d.some((v, i) => (i & 3) === 3 && v !== 0);
  let mask: Uint8Array | null = null;
  if (o.mode === "contiguous" && !(empty && !o.grow && !o.feather && !o.antiAlias)) {
    if (drag) {
      // (a later point of a drag: nothing where it filled already, or (similar regions) where the colour is not the first one)
      if (sel && o.selectionBoundary && !sel[y * p.width + x]) return { ok: true };
      if (drag.filled[y * p.width + x] === 255) return { ok: true };
      if (o.drag === "similar" && at(ref, x, y).some((v, i) => v !== drag.first[i])) return { ok: true };
    }
    const region = floodRegion(ref, x, y, { threshold: o.threshold, spread: o.spread, closeGap: o.closeGap, boundary: o.region === "boundary" ? colourOf(o.boundary) : null, within: sel && o.selectionBoundary ? sel : null });
    const m: SelMask = { w: p.width, h: p.height, a: region };
    adjustRegion(m, adjust, ref);
    if (drag) for (let i = 0; i < region.length; i++) drag.filled[i] = Math.min(255, drag.filled[i]! + region[i]!);
    mask = region;
    if (sel) for (let i = 0; i < mask.length; i++) mask[i] = Math.min(mask[i]!, sel[i]!);
  } else if (o.mode === "similar") {
    const region = similarRegion(ref, at(ref, x, y), o.threshold, o.spread, sel);
    const m: SelMask = { w: p.width, h: p.height, a: region };
    adjustRegion(m, adjust, ref);
    if (sel) for (let i = 0; i < region.length; i++) region[i] = Math.min(region[i]!, sel[i]!);
    mask = region;
  } else mask = sel ? sel.slice() : null;
  p.change(
    "Flood fill",
    () => {
      paintMask(p, id, mask, paint.colour, paint.opacity, paint.blend);
      p.touched(id, box);
    },
    0,
    merge,
  );
  return { ok: true };
}

/**
 * Smart patch, as the original's: where the discs along `pts` (each `size` px across) cover the layer is filled from the picture round it,
 * looking as far round as Accuracy says (from 1 to 5 times the painted-over part's size each way), inside the selection; one step to undo.
 */
export function smartPatch(p: Painting, id: string, pts: ReadonlyArray<readonly [number, number]>, size: number, accuracy: number, patchRadius: number): Done {
  const f = p.find(id);
  if (!f || f.node.kind !== "paint" || editable(p, id)) return no(f && f.node.kind === "paint" ? editable(p, id)! : "Select a paint layer to use this tool");
  const W = p.width, H = p.height, c = makeCanvas(W, H), x = ctxOf(c);
  x.fillStyle = "#fff";
  x.beginPath();
  for (const q of pts) {
    x.moveTo(q[0] + size / 2, q[1]);
    x.arc(q[0], q[1], size / 2, 0, Math.PI * 2);
  }
  x.fill();
  const mask = maskOf(p, c), box = exactBox({ w: W, h: H, a: mask });
  if (!box) return no("Nothing is painted over.");
  // (the layer's painted part, as far round the painted-over part as Accuracy reaches)
  const layer = p.canvases.get(id)!, lx = ctxOf(layer), all = lx.getImageData(0, 0, W, H).data, alpha = new Uint8Array(W * H);
  for (let i = 0; i < W * H; i++) alpha[i] = all[i * 4 + 3]!;
  const painted = exactBox({ w: W, h: H, a: alpha });
  if (!painted) return no("The layer is empty.");
  const scale = 1 + accuracy / 25, bw = box.x1 - box.x0, bh = box.y1 - box.y0, dx = Math.trunc(bw * scale), dy = Math.trunc(bh * scale);
  const x0 = Math.max(box.x0 - dx, painted.x0), y0 = Math.max(box.y0 - dy, painted.y0), x1 = Math.min(box.x1 + dx, painted.x1), y1 = Math.min(box.y1 + dy, painted.y1);
  if (x1 <= x0 || y1 <= y0) return no("Nothing is painted over.");
  const w = x1 - x0, h = y1 - y0, region = lx.getImageData(x0, y0, w, h), m = new Uint8Array(w * h);
  for (let yy = 0; yy < h; yy++) for (let xx = 0; xx < w; xx++) m[yy * w + xx] = mask[(y0 + yy) * W + x0 + xx]!;
  const out = inpaint({ w, h, d: region.data }, m, patchRadius);
  const sel = p.selectionAlpha();
  p.change("Smart Patch", () => {
    const img = lx.getImageData(x0, y0, w, h), d = img.data;
    for (let yy = 0; yy < h; yy++)
      for (let xx = 0; xx < w; xx++) {
        const i = (yy * w + xx) * 4, s = sel ? sel[(y0 + yy) * W + x0 + xx]! / 255 : 1;
        if (s <= 0) continue;
        for (let k = 0; k < 4; k++) d[i + k] = s >= 1 ? out[i + k]! : d[i + k]! + (out[i + k]! - d[i + k]!) * s;
      }
    lx.putImageData(img, x0, y0);
    p.touched(id, { x0, y0, x1, y1 });
  });
  return { ok: true };
}

/** The enclosing area: a shape, or a brush's discs along its points, each pixel in or out (not smoothed, as the original's). */
export type EncloseArea = { shape: Shape } | { brush: ReadonlyArray<readonly [number, number, number]>; size: number };

/**
 * Enclose and fill, as the original's: the regions inside the area that its options pick in `ref`, kept inside the selection when it is a
 * boundary, grown, shrunk, softened or smoothed, then filled with a colour; one step to undo.
 */
export function encloseFill(p: Painting, id: string, area: EncloseArea, o: EncloseOptions, paint: { colour: string | CanvasPattern; opacity: number; blend: BlendMode }, ref: Pixels): Done {
  const why = editable(p, id);
  if (why) return no(why === "Pick a paint layer." ? "You cannot use this tool with the selected layer type." : why);
  const c = makeCanvas(p.width, p.height), x = ctxOf(c);
  x.imageSmoothingEnabled = false;
  if ("shape" in area) drawShape(x, area.shape);
  else {
    x.fillStyle = "#fff";
    brushArea(x, area.brush, area.size);
  }
  const enclosing = maskOf(p, c);
  for (let i = 0; i < enclosing.length; i++) enclosing[i] = enclosing[i]! >= 128 ? 255 : 0;
  if (!enclosing.some((v) => v)) return no("The enclosing area is empty.");
  const region = encloseRegions(ref, enclosing, { target: o.target, colour: colourOf(o.colour).slice(0, 3) as [number, number, number], invert: o.invert, includeContour: o.includeContour, threshold: o.threshold, spread: o.spread, closeGap: o.closeGap });
  const sel = p.selectionAlpha();
  if (sel && o.selectionBoundary) for (let i = 0; i < region.length; i++) region[i] = Math.min(region[i]!, sel[i]!);
  adjustRegion({ w: p.width, h: p.height, a: region }, { grow: o.grow, stopAtDarkest: o.stopAtDarkest, feather: o.feather, antiAlias: o.antiAlias }, ref);
  // (the fill itself paints only inside the selection, as every fill does)
  if (sel) for (let i = 0; i < region.length; i++) region[i] = Math.min(region[i]!, sel[i]!);
  p.change("Enclose and Fill", () => {
    paintMask(p, id, region, paint.colour, paint.opacity, paint.blend);
    p.touched(id, { x0: 0, y0: 0, x1: p.width, y1: p.height });
  });
  return { ok: true };
}

/**
 * A shape painted as the original's shape tools paint one: its inside (a closed shape's) filled with a colour at the brush's opacity and
 * blending mode, inside the selection, then its outline painted with the brush (each point with its pressure); one step to undo.
 */
export function drawFigure(p: Painting, title: string, points: ReadonlyArray<readonly [number, number, number?]>, closed: boolean, fill: { colour: string; opacity: number; blend: BlendMode } | null, outline: StrokeStyle | null): Done {
  const id = p.active, why = editable(p, id);
  if (why) return no(why === "Pick a paint layer." ? "You cannot use this tool with the selected layer type." : why);
  if (points.length < 2) return no("The shape needs at least two points.");
  if (!fill && !outline) return no("The shape has neither a fill nor an outline.");
  let err: string | null = null;
  p.change(
    title,
    () => {
      // (the callers pass a fill only for what is filled: a closed shape, or a Bezier curve open or closed)
      if (fill && points.length > 2) {
        const c = makeCanvas(p.width, p.height), x = ctxOf(c);
        x.beginPath();
        x.moveTo(points[0]![0], points[0]![1]);
        for (const q of points.slice(1)) x.lineTo(q[0], q[1]);
        x.closePath();
        x.fillStyle = "#fff";
        x.fill();
        const mask = maskOf(p, c), sel = p.selectionAlpha();
        if (sel) for (let i = 0; i < mask.length; i++) mask[i] = Math.min(mask[i]!, sel[i]!);
        paintMask(p, id, mask, fill.colour, fill.opacity, fill.blend);
        p.touched(id, { x0: 0, y0: 0, x1: p.width, y1: p.height });
      }
      if (outline) {
        const s = p.begin(outline);
        if (typeof s === "string") err = s;
        else {
          s.add(points.map((q) => [q[0], q[1], q[2] ?? 1] as StrokePoint));
          s.end();
        }
      }
    },
    outline ? 1 : 0,
  );
  return err ? no(err) : { ok: true };
}

/**
 * The Gradient tool's painting, as the original's: the gradient painted from one point to another over the layer, or over the selection's
 * box and only inside it, at the brush's opacity and blending mode; one step to undo.
 */
export function drawGradient(p: Painting, g: Gradient, o: GradientPaint, start: readonly [number, number], end: readonly [number, number], paint: { opacity: number; blend: BlendMode }): Done {
  const id = p.active, why = editable(p, id);
  if (why) return no(why === "Pick a paint layer." ? "You cannot use this tool with the selected layer type." : why);
  const sel = p.selectionAlpha();
  const box = sel ? exactBox({ w: p.width, h: p.height, a: sel }) : { x0: 0, y0: 0, x1: p.width, y1: p.height };
  if (!box) return { ok: true };
  // (Shaped follows the outline of each part of the selection, or the painting's edge)
  const regions = o.shape === "shaped" ? splitDisjoint(sel ? maskRings(sel, p.width, p.height) : [[[0, 0], [p.width, 0], [p.width, p.height], [0, p.height]]]) : undefined;
  const px = paintGradient(g, o, start, end, box, regions), w = box.x1 - box.x0, h = box.y1 - box.y0;
  if (sel)
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const k = sel[(box.y0 + y) * p.width + box.x0 + x]!;
        if (k < 255) px[(y * w + x) * 4 + 3] = Math.round((px[(y * w + x) * 4 + 3]! * k) / 255);
      }
  p.change("Gradient", () => {
    const src = makeCanvas(w, h);
    ctxOf(src).putImageData(new ImageData(px as unknown as Uint8ClampedArray<ArrayBuffer>, w, h), 0, 0);
    const n = p.find(id)!.node, x = ctxOf(p.canvases.get(id)!);
    x.globalAlpha = paint.opacity;
    x.globalCompositeOperation = n.alphaLock ? "source-atop" : gco(paint.blend);
    x.drawImage(src, box.x0, box.y0);
    x.globalAlpha = 1;
    x.globalCompositeOperation = "source-over";
    p.touched(id, box);
  });
  return { ok: true };
}

/** The colour a drag of the Fill tool starts on, in the reference pixels. */
export const colourAt = (ref: Pixels, x: number, y: number): [number, number, number, number] => at(ref, Math.floor(x), Math.floor(y));

/** Contiguous selection (the region like the clicked pixel) or Similar colour selection (every pixel of its colour), as `mode` says. */
export function selectRegion(p: Painting, kind: "contiguous" | "similar", x: number, y: number, mode: SelectMode, o: SelectToolOptions, ref: Pixels): Done {
  x = Math.floor(x);
  y = Math.floor(y);
  if (x < 0 || y < 0 || x >= p.width || y >= p.height) return no("The point is outside the painting.");
  const sel = p.selectionAlpha();
  const region =
    kind === "contiguous"
      ? floodRegion(ref, x, y, { threshold: o.threshold, spread: o.spread, closeGap: o.closeGap, boundary: o.region === "boundary" ? colourOf(o.boundary) : null, within: sel && o.selectionBoundary ? sel : null })
      : similarRegion(ref, at(ref, x, y), o.threshold, o.spread);
  adjustRegion({ w: p.width, h: p.height, a: region }, { grow: o.grow, stopAtDarkest: o.stopAtDarkest, feather: o.feather, antiAlias: o.antiAlias }, ref);
  return selectMask(p, kind === "contiguous" ? "Select contiguous area" : "Select similar colour", mode, region);
}

/** Clear the selection (or the whole layer). */
export function clear(p: Painting, id: string): Done {
  const why = editable(p, id);
  if (why) return no(why);
  const c = p.canvases.get(id)!;
  p.change("Clear", () => {
    const x = ctxOf(c);
    if (p.selection) {
      x.globalCompositeOperation = "destination-out";
      x.drawImage(p.selection, 0, 0);
      x.globalCompositeOperation = "source-over";
    } else x.clearRect(0, 0, p.width, p.height);
    // (only where it held pixels: the rest stays as empty as it was)
    p.touchedHeld(id);
  });
  return { ok: true };
}

/**
 * Crop a layer to a rectangle, as the original's Crop tool does to a layer: what each of its paint layers, masks and the layers inside it
 * hold outside the rectangle is cleared; they stay where they are (one undo step, "Crop Layer").
 */
export function cropLayer(p: Painting, id: string, r: { x: number; y: number; w: number; h: number }): Done {
  const f = p.find(id);
  if (!f) return no("There is no such layer.");
  if (f.node.locked) return no(`“${f.node.name}” is locked.`);
  if (r.w <= 0 || r.h <= 0) return no("The rectangle is empty.");
  const ids: string[] = [];
  const add = (n: LayerMeta): void => {
    if (p.canvases.has(n.id)) ids.push(n.id);
    for (const m of [...(n.masks ?? []), ...(n.children ?? [])]) add(m);
  };
  add(f.node);
  if (!ids.length) return no("The layer holds no pixels to crop.");
  p.change("Crop Layer", () => {
    for (const lid of ids) {
      const x = ctxOf(p.canvases.get(lid)!);
      x.save();
      x.beginPath();
      x.rect(0, 0, p.width, p.height);
      x.rect(r.x, r.y, r.w, r.h);
      x.clip("evenodd");
      x.clearRect(0, 0, p.width, p.height);
      x.restore();
      p.touched(lid, { x0: 0, y0: 0, x1: p.width, y1: p.height });
    }
  });
  return { ok: true, what: `${r.w} × ${r.h} px` };
}

// ---- the selection

export type Shape =
  | { kind: "rect"; x: number; y: number; w: number; h: number; /** its turn about its middle, radians */ angle?: number; /** its corners' rounding */ rx?: number; ry?: number }
  | { kind: "ellipse"; x: number; y: number; w: number; h: number; angle?: number }
  | { kind: "lasso" | "polygon" | "bezier" | "magnetic"; points: ReadonlyArray<readonly [number, number]> };

/** Draw the shape filled (what it selects). */
function drawShape(x: CanvasRenderingContext2D, s: Shape): void {
  x.beginPath();
  if (s.kind === "rect" || s.kind === "ellipse") {
    const cx = s.x + s.w / 2, cy = s.y + s.h / 2, w = Math.abs(s.w), h = Math.abs(s.h);
    x.save();
    x.translate(cx, cy);
    x.rotate(s.angle ?? 0);
    if (s.kind === "ellipse") x.ellipse(0, 0, w / 2, h / 2, 0, 0, Math.PI * 2);
    else if ((s.rx ?? 0) > 0 || (s.ry ?? 0) > 0) x.roundRect(-w / 2, -h / 2, w, h, { x: Math.min(s.rx ?? 0, w / 2), y: Math.min(s.ry ?? 0, h / 2) });
    else x.rect(-w / 2, -h / 2, w, h);
    x.restore();
  } else {
    const [f, ...rest] = s.points;
    if (!f) return;
    x.moveTo(f[0], f[1]);
    for (const q of rest) x.lineTo(q[0], q[1]);
    x.closePath();
  }
  x.fillStyle = "#fff";
  x.fill();
}

/** The selection's bytes made a canvas (white, each pixel's byte its alpha). */
export function maskCanvas(p: Painting, a: Uint8Array): Canvas {
  const out = makeCanvas(p.width, p.height), x = ctxOf(out), img = x.createImageData(p.width, p.height), d = img.data;
  for (let i = 0, j = 0; i < a.length; i++, j += 4) {
    d[j] = d[j + 1] = d[j + 2] = 255;
    d[j + 3] = a[i]!;
  }
  x.putImageData(img, 0, 0);
  return out;
}

/** What a canvas holds as a selection: its alpha, a byte a pixel. */
export function maskOf(p: Painting, c: Canvas): Uint8Array {
  const a = new Uint8Array(p.width * p.height), x = ctxOf(c);
  for (let y0 = 0; y0 < p.height; y0 += 256) {
    const h = Math.min(256, p.height - y0), px = x.getImageData(0, y0, p.width, h).data;
    for (let i = 3, j = y0 * p.width; i < px.length; i += 4, j++) a[j] = px[i]!;
  }
  return a;
}

/**
 * Change the selection by a new one (a byte a pixel), as `mode` says and as the original does: a new one, added (the two summed), taken
 * away, only where both are (the smaller), or where only one is (their difference). With no selection there, adding or the difference
 * gives the new one, taking away takes it from everything, and only where both are gives nothing. Nothing left: no selection.
 */
export function selectMask(p: Painting, title: string, mode: SelectMode, add: Uint8Array): Done {
  p.change(title, () => {
    const cur = p.selectionAlpha();
    let out: Uint8Array;
    if (mode === "replace" || (!cur && (mode === "add" || mode === "xor"))) out = add;
    else {
      out = cur ? cur.slice() : new Uint8Array(add.length).fill(mode === "subtract" ? 255 : 0);
      for (let i = 0; i < out.length; i++) {
        const d = out[i]!, s = add[i]!;
        out[i] = mode === "add" ? Math.min(255, d + s) : mode === "subtract" ? Math.max(0, d - s) : mode === "intersect" ? Math.min(d, s) : Math.abs(d - s);
      }
    }
    p.selection = out.some((v) => v) ? maskCanvas(p, out) : null;
    p.keepSelection();
  });
  return { ok: true };
}

/** Change the selection by what `draw` paints white, as `mode` says; with `adjust`, the shape grown, shrunk or softened first. */
function combine(p: Painting, title: string, mode: SelectMode, draw: (x: CanvasRenderingContext2D) => void, adjust?: Adjust): Done {
  const shape = makeCanvas(p.width, p.height);
  draw(ctxOf(shape));
  const m: SelMask = { w: p.width, h: p.height, a: maskOf(p, shape) };
  if (adjust) {
    // (without anti-aliasing, or feathered, a pixel is in the shape when its middle is: half covered or more)
    if (!adjust.antiAlias || adjust.feather > 0) for (let i = 0; i < m.a.length; i++) m.a[i] = m.a[i]! >= 128 ? 255 : 0;
    adjustRegion(m, { ...adjust, antiAlias: false, stopAtDarkest: false }, null);
  }
  return selectMask(p, title, mode, m.a);
}

const SELECT_TITLE: Record<Shape["kind"], string> = { rect: "Select rectangle", ellipse: "Select ellipse", lasso: "Select freehand", polygon: "Select polygon", bezier: "Select by Bezier Curve", magnetic: "Magnetic Selection" };

export function selectShape(p: Painting, shape: Shape, mode: SelectMode, adjust?: Adjust): Done {
  if ((shape.kind === "lasso" || shape.kind === "polygon" || shape.kind === "bezier" || shape.kind === "magnetic") && shape.points.length < 3) return no(`A ${shape.kind === "lasso" ? "freehand" : shape.kind === "bezier" ? "Bezier curve" : shape.kind === "magnetic" ? "magnetic" : "polygonal"} selection needs at least three points.`);
  if ((shape.kind === "rect" || shape.kind === "ellipse") && (Math.abs(shape.w) < 1 || Math.abs(shape.h) < 1)) return no("The selection is too small.");
  return combine(p, SELECT_TITLE[shape.kind], mode, (x) => drawShape(x, shape), adjust);
}

/** Select where a layer has paint (its opaque parts, partly where it is partly clear), as Select Opaque does. */
export function selectOpaque(p: Painting, id: string, mode: SelectMode): Done {
  const f = p.find(id);
  if (!f) return no("There is no such layer.");
  // (as the original's: a paint layer's own paint; a mask's pixels, how much it shows; any other layer what it shows)
  const n = f.node, c = p.canvases.get(id);
  return combine(p, "Select opaque", mode, (x) => {
    if (n.kind === "paint" && c) x.drawImage(c, 0, 0);
    else if (n.kind === "mask" && c && n.mask !== "selection") x.putImageData(shownOf(ctxOf(c).getImageData(0, 0, p.width, p.height)), 0, 0);
    else if (n.kind === "mask") c && x.drawImage(c, 0, 0);
    else x.drawImage(p.layerPicture(id), 0, 0);
  });
}
/** A mask's pixels as how much each shows: white, its grey times its alpha as alpha. */
function shownOf(img: ImageData): ImageData {
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    d[i + 3] = Math.round(((d[i]! * 0.299 + d[i + 1]! * 0.587 + d[i + 2]! * 0.114) * d[i + 3]!) / 255);
    d[i] = d[i + 1] = d[i + 2] = 255;
  }
  return img;
}

/** Select › Color Range on the active layer's pixels (see color-range.ts), added to the selection or taken from it. */
export function selectColorRange(p: Painting, range: ColorRange, fuzziness: number, invert: boolean, mode: "add" | "subtract"): Done {
  const c = p.canvases.get(p.active);
  if (!c) return no("Pick a layer with pixels.");
  const px = ctxOf(c).getImageData(0, 0, p.width, p.height).data;
  return selectMask(p, "Colour Range Selection", mode, colorRangeMask(px, range, fuzziness, invert));
}

export function selectAll(p: Painting): Done {
  return combine(p, "Select all", "replace", (x) => {
    x.fillStyle = "#fff";
    x.fillRect(0, 0, p.width, p.height);
  });
}

export function selectNone(p: Painting): Done {
  if (!p.selection) return no("Nothing is selected.");
  p.change("Select none", () => {
    p.selection = null;
    p.keepSelection();
  });
  return { ok: true };
}

export function invertSelection(p: Painting): Done {
  p.change("Invert selection", () => {
    const out = makeCanvas(p.width, p.height), x = ctxOf(out);
    x.fillStyle = "#fff";
    x.fillRect(0, 0, p.width, p.height);
    if (p.selection) {
      x.globalCompositeOperation = "destination-out";
      x.drawImage(p.selection, 0, 0);
    } else x.clearRect(0, 0, p.width, p.height);
    p.selection = out;
    p.keepSelection();
  });
  return { ok: true };
}

/** The selection's box (null: nothing, or no selection). */
export function selectionBox(p: Painting): Box | null {
  if (!p.selection) return null;
  const k = Math.min(1, 512 / Math.max(p.width, p.height)), w = Math.max(1, Math.round(p.width * k)), h = Math.max(1, Math.round(p.height * k));
  const small = makeCanvas(w, h), x = small.getContext("2d", { willReadFrequently: true })!;
  x.drawImage(p.selection, 0, 0, w, h);
  const a = x.getImageData(0, 0, w, h).data;
  let x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let yy = 0; yy < h; yy++) for (let xx = 0; xx < w; xx++) if (a[(yy * w + xx) * 4 + 3]! > 8) {
    if (xx < x0) x0 = xx;
    if (yy < y0) y0 = yy;
    if (xx > x1) x1 = xx;
    if (yy > y1) y1 = yy;
  }
  if (x1 < 0) return null;
  return { x0: Math.floor(x0 / k), y0: Math.floor(y0 / k), x1: Math.ceil((x1 + 1) / k), y1: Math.ceil((y1 + 1) / k) };
}

// ---- several layers at once (picked with Shift and Ctrl in the Layers panel)

/** The ids that are in the painting, outermost only (a layer inside a picked group goes with the group), top first. */
function outermost(p: Painting, ids: readonly string[]): string[] {
  const set = new Set(ids.filter((id) => p.find(id)));
  const inPicked = (id: string): boolean => {
    for (let f = p.find(id); f?.parent; f = p.find(f.parent.id)) if (set.has(f.parent.id)) return true;
    return false;
  };
  const order = p.all().map((n) => n.id).reverse();
  return order.filter((id) => set.has(id) && !inPicked(id));
}

/** Show, hide, lock or unlock several layers as one step. */
/** A layer's style, or none, as one undo step named as the original's (KisSetLayerStyleCommand): the window's OK and Paste Layer Style. */
export function setLayerStyle(p: Painting, id: string, style: LayerStyle | undefined): Done {
  const f = p.find(id);
  if (!f) return no("There is no such layer.");
  if (f.node.kind === "mask") return no("A mask has no layer style.");
  p.change("Change Layer Style", () => {
    if (style) f.node.style = structuredClone(style);
    else delete f.node.style;
  });
  return { ok: true };
}

export function setLayers(p: Painting, ids: readonly string[], props: Pick<LayerProps, "visible" | "locked" | "alphaLock" | "label" | "inherit">): Done {
  const list = ids.filter((id) => p.find(id));
  if (!list.length) return no("There is no such layer.");
  if (list.length === 1) return setLayer(p, list[0]!, props);
  p.change(props.visible !== undefined ? (props.visible ? "Show layers" : "Hide layers") : props.locked !== undefined ? (props.locked ? "Lock layers" : "Unlock layers") : "Change layers", () => {
    for (const id of list) {
      const n = p.find(id)!.node;
      if (props.visible !== undefined) n.visible = props.visible;
      if (props.locked !== undefined) n.locked = props.locked;
      if (props.alphaLock !== undefined && n.kind === "paint") n.alphaLock = props.alphaLock;
      if (props.inherit !== undefined) n.inherit = props.inherit;
      if (props.label !== undefined) n.label = props.label;
    }
  });
  return { ok: true };
}

/** Put several layers in one new group, where the top one of them was (Ctrl+G). */
export function groupLayers(p: Painting, ids: readonly string[]): Done {
  const list = outermost(p, ids);
  if (!list.length) return no("Pick a layer to group.");
  if (list.length === 1) return groupLayer(p, list[0]);
  const gid = p.change("Group layers", () => {
    const top = p.find(list[0]!)!;
    const g: LayerMeta = { id: newId("g"), name: nextName(p, "Group"), kind: "group", visible: true, locked: false, alphaLock: false, opacity: 1, blend: "normal", children: [] };
    top.list.splice(top.index + 1, 0, g);
    for (const id of list) {
      const f = p.find(id)!;
      f.list.splice(f.index, 1);
      g.children!.unshift(f.node);
    }
    return g.id;
  });
  return { ok: true, id: gid };
}

/** Delete several layers as one step (at least one paint layer stays). */
export function deleteLayers(p: Painting, ids: readonly string[]): Done {
  const list = outermost(p, ids);
  if (!list.length) return no("There is no such layer.");
  if (list.length === 1) return deleteLayer(p, list[0]);
  // (as the original's: one locked among them and none is deleted)
  const locked = list.map((id) => p.find(id)!.node).find((n) => n.locked);
  if (locked) return no(`“${locked.name}” is locked.`);
  const going = list.reduce((a, id) => a + paintIn(p.find(id)!.node), 0);
  if (paintLayers(p) - going < 1) return no("A painting keeps at least one layer.");
  p.change(`Delete ${list.length} layers`, () => {
    for (const id of list) p.remove(id);
    if (!p.find(p.active)) p.active = [...p.all()].reverse().find((n) => n.kind === "paint")?.id ?? "";
  });
  return { ok: true };
}

/**
 * Move layers next to another, or into a group (a drag in the Layers panel): `where` is above or below `target` in its list, or into
 * it (a group: on top of its layers). Several keep their order. A group never goes into itself.
 */
export function moveLayers(p: Painting, ids: readonly string[], target: string, where: "above" | "below" | "into"): Done {
  const masks = ids.filter((id) => id !== target && p.find(id)?.node.kind === "mask");
  if (masks.length) return moveMasks(p, masks, ids.length - masks.length, target, where);
  const list = outermost(p, ids).filter((id) => id !== target);
  const t = p.find(target);
  if (!t || !list.length) return no("There is no such layer.");
  if (where === "into" && t.node.kind !== "group") return no("Layers go into a group only.");
  for (const id of list) {
    for (let f = p.find(target); f; f = f.parent ? p.find(f.parent.id) : null) if (f.node.id === id) return no("A group cannot go into itself.");
  }
  p.change(list.length > 1 ? "Move layers" : "Move layer", () => {
    const nodes = list.map((id) => {
      const f = p.find(id)!;
      f.list.splice(f.index, 1);
      return f.node;
    });
    // (top first in `list`: put back lowest first so the order stays)
    nodes.reverse();
    if (where === "into") t.node.children!.push(...nodes);
    else {
      const at = p.find(target)!;
      at.list.splice(where === "above" ? at.index + 1 : at.index, 0, ...nodes);
    }
  });
  return { ok: true };
}

/**
 * Masks dragged in the Layers panel, as the original's: onto a layer (any part of its row), they become its masks, over those it has;
 * above or below another mask, they go there among that layer's masks. Several keep their order.
 */
function moveMasks(p: Painting, ids: readonly string[], layers: number, target: string, where: "above" | "below" | "into"): Done {
  if (layers) return no("Move masks or layers, not both at once.");
  const t = p.find(target);
  if (!t) return no("There is no such layer.");
  const onto = t.node.kind === "mask" ? t.parent : t.node;
  if (!onto) return no("A mask goes on a layer.");
  // (lowest first, as a layer's masks are kept)
  const order = (id: string): number => p.find(id)!.index;
  const list = [...ids].sort((a, b) => order(a) - order(b));
  p.change(list.length > 1 ? "Move masks" : "Move mask", () => {
    const nodes = list.map((id) => {
      const f = p.find(id)!;
      f.list.splice(f.index, 1);
      if (f.parent && !f.parent.masks?.length) delete f.parent.masks;
      return f.node;
    });
    if (t.node.kind === "mask") {
      const at = p.find(target)!;
      at.list.splice(where === "below" ? at.index : at.index + 1, 0, ...nodes);
    } else (onto.masks ??= []).push(...nodes);
  });
  return { ok: true };
}

// ---- layers cut, copied and pasted (the layers' own clipboard)

/** Layers kept to paste: their settings and, for those with pixels, a copy of the pixels (by the id they had). */
export interface LayerClip {
  nodes: LayerMeta[];
  pics: Map<string, Canvas>;
}
const plainCopy = (n: LayerMeta): LayerMeta => {
  const c: LayerMeta = { ...n, ...(n.children ? { children: n.children.map(plainCopy) } : {}), ...(n.masks ? { masks: n.masks.map(plainCopy) } : {}), ...(n.filter ? { filter: { ...n.filter, values: { ...n.filter.values } } } : {}), ...(n.transform ? { transform: { ...n.transform } } : {}) };
  delete c.tiles;
  return c;
};
/** The layers (the outermost of `ids`, top first) as a clip to paste. */
export function clipLayers(p: Painting, ids: readonly string[]): LayerClip | null {
  const list = outermost(p, ids).filter((id) => p.find(id)?.node.kind !== "mask");
  if (!list.length) return null;
  const pics = new Map<string, Canvas>();
  const nodes = list.map((id) => {
    const n = p.find(id)!.node;
    const keep = (m: LayerMeta): void => {
      const c = m.tiles ? p.canvases.get(m.id) : undefined;
      if (c) {
        const copy = makeCanvas(p.width, p.height);
        ctxOf(copy).drawImage(c, 0, 0);
        pics.set(m.id, copy);
      }
      m.masks?.forEach(keep);
      m.children?.forEach(keep);
    };
    keep(n);
    return plainCopy(n);
  });
  return { nodes, pics };
}
/** The clip's layers above the active one, with new ids (a clone still shows the layer it showed, when that is here). */
export function pasteLayers(p: Painting, clip: LayerClip, at: { dx: number; dy: number } = { dx: 0, dy: 0 }, deselect = false): Done {
  if (!clip.nodes.length) return no("No layers are cut or copied.");
  const id = p.change(clip.nodes.length > 1 ? "Paste layers" : "Paste layer", () => {
    // (the selection goes when something is pasted, as the original's paste)
    if (deselect && p.selection) (p.selection = null), p.keepSelection();
    const { list, index } = slot(p);
    const moved: Array<[string, Canvas]> = [];
    const make = (m: LayerMeta): LayerMeta => {
      const n = plainCopy(m);
      const old = m.id;
      n.id = newId(m.kind === "group" ? "g" : m.kind === "mask" ? "m" : "l");
      const pic = clip.pics.get(old);
      if (pic) {
        ctxOf(p.givePixels(n)).drawImage(pic, at.dx, at.dy);
        p.touched(n.id, FULL(p));
        if (n.kind === "paint" && (at.dx || at.dy)) moved.push([n.id, pic]);
      }
      if (m.children) n.children = m.children.map(make);
      if (m.masks) n.masks = m.masks.map(make);
      return n;
    };
    const made = [...clip.nodes].reverse().map(make);
    list.splice(index, 0, ...made);
    // (pasted somewhere else, a paint layer keeps what goes outside the painting, as the original's)
    for (const [id, pic] of moved) p.placeWhole(id, pic, at.dx, at.dy);
    p.active = made.at(-1)!.id;
    return p.active;
  });
  return { ok: true, id };
}

// ---- layers made from others

/** A new layer from what shows: every visible layer together. */
export function newFromVisible(p: Painting): Done {
  const id = p.change("New layer from visible", () => {
    const { list, index } = slot(p);
    const n = p.addPaintNode(nextName(p, "Visible"), []);
    list.splice(index, 0, n);
    ctxOf(p.canvases.get(n.id)!).drawImage(p.comp, 0, 0);
    p.touched(n.id, { x0: 0, y0: 0, x1: p.width, y1: p.height });
    p.active = n.id;
    return n.id;
  });
  return { ok: true, id };
}

/** All the layers as one (Ctrl+Shift+E). */
export function flatten(p: Painting): Done {
  if (p.all().length <= 1) return no("There is only one layer.");
  const id = p.change("Flatten image", () => {
    const pic = makeCanvas(p.width, p.height);
    ctxOf(pic).drawImage(p.comp, 0, 0);
    for (const n of [...p.nodes]) p.remove(n.id);
    const n = p.addPaintNode("Background");
    ctxOf(p.canvases.get(n.id)!).drawImage(pic, 0, 0);
    p.touched(n.id, { x0: 0, y0: 0, x1: p.width, y1: p.height });
    p.active = n.id;
    return n.id;
  });
  return { ok: true, id };
}

/** The visible layers merged into one where the top one was; hidden layers stay. */
export function mergeVisible(p: Painting): Done {
  const shown = p.nodes.filter((n) => n.visible);
  if (shown.length < 2) return no("Fewer than two layers show.");
  const id = p.change("Merge visible", () => {
    const pic = makeCanvas(p.width, p.height);
    ctxOf(pic).drawImage(p.comp, 0, 0);
    const at = p.nodes.indexOf(shown.at(-1)!);
    const n = p.addPaintNode("Merged", []);
    p.nodes.splice(at + 1, 0, n);
    for (const s of shown) p.remove(s.id);
    ctxOf(p.canvases.get(n.id)!).drawImage(pic, 0, 0);
    p.touched(n.id, { x0: 0, y0: 0, x1: p.width, y1: p.height });
    p.active = n.id;
    return n.id;
  });
  return { ok: true, id };
}

/** The selected part of the layer on a new layer above it; cut takes it off the layer (Ctrl+Alt+J copies, Ctrl+Shift+J cuts). */
export function selectionToLayer(p: Painting, cut: boolean): Done {
  const src = p.find(p.active);
  if (!src || src.node.kind !== "paint") return no("Pick a paint layer.");
  if (cut && src.node.locked) return no(`“${src.node.name}” is locked.`);
  const from = p.canvases.get(src.node.id)!;
  const id = p.change(cut ? "Cut to new layer" : "Copy to new layer", () => {
    const n = p.addPaintNode(nextName(p, cut ? "Cut" : "Copy"), []);
    src.list.splice(src.index + 1, 0, n);
    const x = ctxOf(p.canvases.get(n.id)!);
    x.drawImage(from, 0, 0);
    if (p.selection) {
      x.globalCompositeOperation = "destination-in";
      x.drawImage(p.selection, 0, 0);
      x.globalCompositeOperation = "source-over";
      if (cut) {
        const fx = ctxOf(from);
        fx.globalCompositeOperation = "destination-out";
        fx.drawImage(p.selection, 0, 0);
        fx.globalCompositeOperation = "source-over";
        p.touched(src.node.id, { x0: 0, y0: 0, x1: p.width, y1: p.height });
      }
    } else if (cut) {
      ctxOf(from).clearRect(0, 0, p.width, p.height);
      p.touched(src.node.id, { x0: 0, y0: 0, x1: p.width, y1: p.height });
    }
    p.touched(n.id, { x0: 0, y0: 0, x1: p.width, y1: p.height });
    p.active = n.id;
    return n.id;
  });
  return { ok: true, id };
}

/**
 * The layer's pixels moved by (dx, dy) px (a group's: each of its unlocked paint layers'), one step to undo. With a selection, only the
 * selected pixels move, and the selection with them. What goes past the edge is cut off.
 */
/**
 * What the Move and Transform tools and the Layer › Transform rows change of some layers, as the original's move: the pixels of each, of
 * its masks and, in a group, of every layer and mask inside; a locked layer or group keeps all it holds.
 */
export function pixelNodes(p: Painting, nodes: readonly LayerMeta[]): string[] {
  const out = new Set<string>();
  const add = (n: LayerMeta): void => {
    if (n.locked) return;
    if (n.tiles && p.canvases.has(n.id)) out.add(n.id);
    n.children?.forEach(add);
    n.masks?.forEach(add);
  };
  nodes.forEach(add);
  return [...out];
}

/**
 * The clone and file layers the Move tool moves by their place (`cloneAt`) among some layers, as the original's: unlocked, inside a group
 * too, but not a clone of what moves with them (it follows its layer already).
 */
export function placedNodes(nodes: readonly LayerMeta[]): LayerMeta[] {
  const moving = new Set<string>(), out: LayerMeta[] = [];
  const mark = (n: LayerMeta): void => (n.locked ? undefined : (moving.add(n.id), n.children?.forEach(mark)));
  nodes.forEach(mark);
  const add = (n: LayerMeta): void => {
    if (n.locked) return;
    if (n.kind === "file" || (n.kind === "clone" && !(n.source && moving.has(n.source)))) out.push(n);
    n.children?.forEach(add);
  };
  nodes.forEach(add);
  return out;
}

/** Why a tool that moves pixels (`what`: "moved", "transformed") finds none in a layer: it is locked, or of a kind that holds none. */
export function whyNoPixels(n: LayerMeta, what: string): string {
  if (n.locked) return `“${n.name}” is locked.`;
  if (n.kind === "file" || n.kind === "clone") return `“${n.name}” cannot be ${what}; use a transform mask on it.`;
  return `“${n.name}” has no pixels to be ${what}.`;
}

/**
 * A mask's colour outside what it holds, as the original's mask has one (white when it was made over everything, black when made from a
 * selection): its four corners' colour when they are one opaque colour, else none. What a move uncovers in it takes this colour.
 */
export function outsideOf(p: Painting, id: string): string | null {
  const f = p.find(id), c = p.canvases.get(id);
  if ((f?.node.kind !== "mask" && f?.node.kind !== "fill" && f?.node.kind !== "filter") || !c) return null;
  const x = ctxOf(c), w = c.width - 1, h = c.height - 1;
  const at = [[0, 0], [w, 0], [0, h], [w, h]].map(([a, b]) => x.getImageData(a!, b!, 1, 1).data);
  const [r, g, b, al] = at[0]!;
  if (al !== 255 || !at.every((d) => d[0] === r && d[1] === g && d[2] === b && d[3] === 255)) return null;
  return `rgb(${r},${g},${b})`;
}

export function shiftLayer(p: Painting, id: string, dx: number, dy: number): Done {
  dx = Math.round(dx);
  dy = Math.round(dy);
  // (the global selection itself, its row picked in the Layers panel, as the original's global selection mask)
  if (id === SELECTION_NODE.id) {
    const sel = p.selection;
    if (!sel) return no("Nothing is selected.");
    if (dx || dy) p.change("Move Selection", () => void ((p.selection = transformedCopy(sel, [1, 0, 0, 1, dx, dy])), p.keepSelection()));
    return { ok: true };
  }
  const f = p.find(id);
  if (!f) return no("There is no such layer.");
  if (!dx && !dy) return { ok: true };
  const ids = pixelNodes(p, [f.node]), placed = placedNodes([f.node]);
  if (!ids.length && !placed.length) return no(whyNoPixels(f.node, "moved"));
  p.change("Move", () => {
    const sel = p.selection;
    for (const i of ids) {
      // (a paint layer moved whole: what goes outside the painting is kept, what was kept there comes back, as the original's)
      if (!sel && p.find(i)?.node.kind === "paint") {
        const w = p.whole(i) ?? { pic: copyOf(p.canvases.get(i)!), x0: 0, y0: 0 };
        p.placeWhole(i, w.pic, w.x0 + dx, w.y0 + dy);
        continue;
      }
      shiftPixels(p.canvases.get(i)!, sel, dx, dy, undefined, sel ? null : outsideOf(p, i));
    }
    for (const n of placed) n.cloneAt = { x: Math.round(n.cloneAt?.x ?? 0) + dx, y: Math.round(n.cloneAt?.y ?? 0) + dy };
    if (sel) {
      const moved = makeCanvas(p.width, p.height);
      ctxOf(moved).drawImage(sel, dx, dy);
      p.selection = moved;
      p.keepSelection();
    }
    for (const i of ids) p.touched(i, { x0: 0, y0: 0, x1: p.width, y1: p.height });
  });
  return { ok: true };
}

/**
 * The Transform tool's change, as one step to undo: the layer's pixels (a group's: each of its unlocked paint layers'; with a selection,
 * only the selected pixels, and the selection with them) drawn again through the matrix (x' = a x + c y + e, y' = b x + d y + f).
 */
export function transformLayer(p: Painting, id: string, m: AnyMatrix): Done {
  if (id === SELECTION_NODE.id) {
    // (the global selection itself, as the original's global selection mask)
    const sel = p.selection;
    if (!sel) return no("Nothing is selected.");
    if (flat(m)) return no("That transform squashes it flat.");
    p.change("Transform Selection", () => void ((p.selection = transformedCopy(sel, m)), p.keepSelection()));
    return { ok: true };
  }
  const f = p.find(id);
  if (!f) return no("There is no such layer.");
  if (flat(m)) return no("That transform squashes it flat.");
  const ids = pixelNodes(p, [f.node]);
  if (!ids.length) return no(whyNoPixels(f.node, "transformed"));
  p.change("Transform", () => {
    const sel = p.selection;
    for (const i of ids) {
      // (a paint layer transformed whole: all its pixels, those outside the painting too, and what goes outside kept, as the original's)
      const whole = !sel && p.find(i)?.node.kind === "paint" ? wholeThrough(p, i, m) : null;
      if (whole) p.placeWhole(i, whole.pic, whole.x0, whole.y0);
      else transformPixels(p.canvases.get(i)!, sel, m, undefined, sel ? null : outsideOf(p, i));
    }
    if (sel) {
      p.selection = transformedCopy(sel, m);
      p.keepSelection();
    }
    for (const i of ids) p.touched(i, { x0: 0, y0: 0, x1: p.width, y1: p.height });
  });
  return { ok: true };
}

/** A copy of a canvas. */
function copyOf(c: Canvas): Canvas {
  const out = makeCanvas(c.width, c.height);
  ctxOf(out).drawImage(c, 0, 0);
  return out;
}
/** How far outside the painting a layer's pixels are kept, a side (as far again as the largest painting). */
const BEYOND_MOST = MAX_SIDE;
/**
 * A paint layer's whole picture (its pixels outside the painting too) drawn through a matrix: the picture and its corner in the painting's
 * px, as big as where it lands (no further than `BEYOND_MOST` round the painting). Null for a bend, or a perspective that reaches the
 * horizon: those are drawn on the painting's picture as before.
 */
function wholeThrough(p: Painting, id: string, m: AnyMatrix): { pic: Canvas; x0: number; y0: number } | null {
  if (isBend(m)) return null;
  const w = p.whole(id) ?? { pic: p.canvases.get(id)!, x0: 0, y0: 0 };
  const h: tfm.Projective = m.length === 9 ? m : tfm.fromAffine(m), sw = w.pic.width, sh = w.pic.height;
  const ends = ([[0, 0], [sw, 0], [0, sh], [sw, sh]] as const).map(([u, v]) => [u + w.x0, v + w.y0] as tfm.Pt).map((q) => (h[6] * q[0] + h[7] * q[1] + h[8] > 0 === h[8] > 0 ? tfm.applyP(h, q) : null));
  if (ends.some((q) => !q)) return null;
  const xs = ends.map((q) => q![0]), ys = ends.map((q) => q![1]);
  const x0 = Math.max(-BEYOND_MOST, Math.floor(Math.min(...xs)) - 1), y0 = Math.max(-BEYOND_MOST, Math.floor(Math.min(...ys)) - 1);
  const x1 = Math.min(p.width + BEYOND_MOST, Math.ceil(Math.max(...xs)) + 1), y1 = Math.min(p.height + BEYOND_MOST, Math.ceil(Math.max(...ys)) + 1);
  if (x1 <= x0 || y1 <= y0) return { pic: makeCanvas(1, 1), x0: 0, y0: 0 };
  const pic = makeCanvas(x1 - x0, y1 - y0), x = ctxOf(pic);
  if (m.length === 9 && !tfm.isAffine(m)) {
    // (the picture's own place and the new one's corner taken into the matrix)
    tfm.drawProjective(x, w.pic, tfm.mulP(tfm.mulP([1, 0, -x0, 0, 1, -y0, 0, 0, 1], h), [1, 0, w.x0, 0, 1, w.y0, 0, 0, 1]));
    return { pic, x0, y0 };
  }
  const a = m.length === 9 ? tfm.toAffine(m) : m;
  x.imageSmoothingEnabled = true;
  x.imageSmoothingQuality = "high";
  x.setTransform(1, 0, 0, 1, -x0, -y0);
  x.transform(a[0], a[1], a[2], a[3], a[4], a[5]);
  x.drawImage(w.pic, w.x0, w.y0);
  return { pic, x0, y0 };
}

/** A picture drawn through a matrix onto a new canvas of its size. */
export function transformedCopy(from: Canvas, m: AnyMatrix): Canvas {
  const c = makeCanvas(from.width, from.height);
  transformPixels(c, null, m, from);
  return c;
}

/** A pasted picture (the painting's size), drawn through the Transform tool's matrix over a paint layer: one step, "Transform". */
export function pasteInto(p: Painting, id: string, paste: Canvas, m: AnyMatrix): Done {
  const f = p.find(id);
  if (f?.node.kind !== "paint") return no("Paste into a paint layer.");
  if (flat(m)) return no("That transform squashes it flat.");
  const moved = transformedCopy(paste, m);
  p.change("Transform", () => {
    ctxOf(p.canvases.get(id)!).drawImage(moved, 0, 0);
    p.touched(id, { x0: 0, y0: 0, x1: p.width, y1: p.height });
  });
  return { ok: true };
}

/** A bend: where each place of the box goes (the Warp mode's, drawn by the shared grid), or the Mesh mode's cells, each where it came from and where it goes. */
export type Bend = MeshBend | {
  readonly fn: (x: number, y: number) => readonly [number, number];
  readonly box: Box;
  /** The Cage mode's: only the inside of this polygon is bent (the rest stays), its grid places counted only inside. */
  readonly clip?: readonly (readonly [number, number])[];
  readonly inside?: (x: number, y: number) => boolean;
  /** The grid's step, px (8 by default). */
  readonly step?: number;
};
type MeshBend = { readonly cells: () => Iterable<readonly [readonly (readonly [number, number])[], readonly (readonly [number, number])[]]> };
/** An affine matrix (a, b, c, d, e, f, as the canvas's), a projective one (nine numbers, row by row: the Perspective mode's) or a bend. */
export type AnyMatrix = tfm.Matrix | tfm.Projective | Bend;
const isBend = (m: AnyMatrix): m is Bend => !Array.isArray(m);
const flat = (m: AnyMatrix): boolean => !isBend(m) && (!m.every(Number.isFinite) || (m.length === 6 ? Math.abs(m[0] * m[3] - m[1] * m[2]) < 1e-9 : !tfm.invertP(m)));

/**
 * What a transform shown as it is dragged reads of the picture kept as it was: its pixels read once (and, for a cage, its inside alone),
 * not read again at every step. Forgotten when a transform starts.
 */
let heldPixels = new WeakMap<Canvas, { key: string; data: Uint8ClampedArray }>();
export function forgetPreviewSources(): void {
  heldPixels = new WeakMap();
}
function heldPixelsOf(c: Canvas, held: boolean, key = "", make: () => Canvas = () => c): Uint8ClampedArray {
  const k = held ? heldPixels.get(c) : undefined;
  if (k && k.key === key) return k.data;
  const m = make(), data = ctxOf(m).getImageData(0, 0, m.width, m.height).data;
  if (held) heldPixels.set(c, { key, data });
  return data;
}
/** A bend's cells, worked out once for it (its box and its drawing ask for the same ones). */
const bendCells = new WeakMap<Bend, Array<readonly [readonly (readonly [number, number])[], readonly (readonly [number, number])[]]>>();
function cellsOf(b: Bend, w: number, h: number): Array<readonly [readonly (readonly [number, number])[], readonly (readonly [number, number])[]]> {
  let cells = bendCells.get(b);
  if (cells) return cells;
  if ("cells" in b) cells = [...b.cells()];
  else {
    // (the box's far edge is one past its last pixel, so every pixel of the box is inside a cell)
    const box = { x0: Math.max(0, Math.floor(b.box.x0)), y0: Math.max(0, Math.floor(b.box.y0)), x1: Math.min(w, Math.ceil(b.box.x1)), y1: Math.min(h, Math.ceil(b.box.y1)) };
    cells = box.x1 <= box.x0 || box.y1 <= box.y0 ? [] : gridCells(box, b.fn, b.step ?? 8, b.inside);
  }
  bendCells.set(b, cells);
  return cells;
}
/** A transform's map on a copy `k` times the painting's size (a tool's quick preview): the same transform, its places made as small. */
export function smallMatrix(m: AnyMatrix, k: number): AnyMatrix {
  if (!isBend(m)) {
    // (as the copy's px are the painting's times k: k·M·(1/k), its moves made small, a perspective's last row made as much larger)
    if (m.length === 6) return [m[0], m[1], m[2], m[3], m[4] * k, m[5] * k] as unknown as AnyMatrix;
    return [m[0], m[1], m[2] * k, m[3], m[4], m[5] * k, m[6] / k, m[7] / k, m[8]] as unknown as AnyMatrix;
  }
  const pts = (q: readonly (readonly [number, number])[]): Array<readonly [number, number]> => q.map(([x, y]) => [x * k, y * k] as const);
  if ("cells" in m) return { cells: () => [...m.cells()].map(([a, b]) => [pts(a), pts(b)] as const) };
  const { fn, box, clip, inside, step } = m;
  return {
    fn: (x, y) => {
      const [u, v] = fn(x / k, y / k);
      return [u * k, v * k] as const;
    },
    box: { x0: box.x0 * k, y0: box.y0 * k, x1: box.x1 * k, y1: box.y1 * k },
    ...(clip ? { clip: pts(clip) } : {}),
    ...(inside ? { inside: (x: number, y: number) => inside(x / k, y / k) } : {}),
    ...(step ? { step } : {}),
  };
}
/** Where a bend's picture lands on a painting `w` by `h`: the pixels its cells fill (a cage's outside stays where it is), or null for none. */
export function bendBox(b: Bend, w: number, h: number): Box | null {
  return cellsBox(cellsOf(b, w, h), w, h);
}

/** A picture bent over a canvas through the shared grid, as the original's warp worker (every 8th pixel mapped). `held`: `from` is kept
 *  as it was while a transform is dragged (its pixels read once). Only the pixels the cells fill are worked out and drawn. */
function drawBend(x: CanvasRenderingContext2D, from: Canvas, b: Bend, held = false): void {
  const w = from.width, h = from.height, cells = cellsOf(b, w, h), into = cellsBox(cells, w, h);
  if (!into) {
    // (a cage over a box with pixels, but no cell inside it: its inside still taken out of what stays)
    if (!("cells" in b) && b.clip && Math.min(w, Math.ceil(b.box.x1)) > Math.max(0, Math.floor(b.box.x0)) && Math.min(h, Math.ceil(b.box.y1)) > Math.max(0, Math.floor(b.box.y0))) {
      const cage = new Path2D();
      b.clip.forEach(([px, py], i) => (i ? cage.lineTo(px, py) : cage.moveTo(px, py)));
      cage.closePath();
      x.drawImage(from, 0, 0);
      x.save();
      x.globalCompositeOperation = "destination-out";
      x.fill(cage);
      x.restore();
    }
    return;
  }
  const out = new ImageData(into.x1 - into.x0, into.y1 - into.y0);
  const put = (): void => {
    const sheet = makeCanvas(out.width, out.height);
    ctxOf(sheet).putImageData(out, 0, 0);
    x.drawImage(sheet, into.x0, into.y0);
  };
  if ("cells" in b) {
    warpCells(heldPixelsOf(from, held), w, h, cells, out.data, into);
    return put();
  }
  let data: Uint8ClampedArray;
  if (b.clip) {
    // (the cage's inside taken out of what stays, and only it bent: as the original's cage worker)
    const cage = new Path2D();
    b.clip.forEach(([px, py], i) => (i ? cage.lineTo(px, py) : cage.moveTo(px, py)));
    cage.closePath();
    x.drawImage(from, 0, 0);
    x.save();
    x.globalCompositeOperation = "destination-out";
    x.fill(cage);
    x.restore();
    data = heldPixelsOf(from, held, JSON.stringify(b.clip), () => {
      const src = makeCanvas(w, h), sx = ctxOf(src);
      sx.fill(cage);
      sx.globalCompositeOperation = "source-in";
      sx.drawImage(from, 0, 0);
      return src;
    });
  } else data = heldPixelsOf(from, held);
  warpCells(data, w, h, cells, out.data, into);
  put();
}

/** A canvas's pixels (those of the selection, when there is one) drawn again through a matrix. Also shows a transform as it is dragged. */
/** What a transform shown as it is dragged moves of a layer kept as it was (`from`): the part in the selection, made once for that
 *  selection, not at every step (with no selection the layer itself). */
const heldPart = new WeakMap<Canvas, { sel: Canvas; part: Canvas }>();
export function transformPixels(
  c: Canvas,
  sel: Canvas | null,
  m: AnyMatrix,
  from: Canvas = c,
  outside: string | null = null,
  /** Where `from`'s corner is in the painting's px (a paint layer's whole picture, its pixels outside the painting with it); not for a bend. */
  at: readonly [number, number] = [0, 0],
  /** Shown as it is dragged (`from` not `c`), the only part drawn again: where the picture was at the last step and is now. Not for a bend
   *  or a perspective, nor with `outside`. The same pixels there; the rest of `c` is as the last step left it. */
  only?: { x0: number; y0: number; x1: number; y1: number },
): void {
  const x = ctxOf(c);
  if (only && from !== c && !outside) {
    const bw = only.x1 - only.x0, bh = only.y1 - only.y0;
    if (bw <= 0 || bh <= 0) return;
    x.save();
    x.beginPath();
    x.rect(only.x0, only.y0, bw, bh);
    x.clip();
    try {
      transformPixelsIn(c, x, sel, m, from, outside, at, only);
    } finally {
      x.restore();
    }
    return;
  }
  transformPixelsIn(c, x, sel, m, from, outside, at, null);
}
function transformPixelsIn(c: Canvas, x: ReturnType<typeof ctxOf>, sel: Canvas | null, m: AnyMatrix, from: Canvas, outside: string | null, at: readonly [number, number], only: { x0: number; y0: number; x1: number; y1: number } | null): void {
  const w = c.width, hh = c.height;
  let copy: Canvas;
  if (from !== c) {
    // (shown as it is dragged: `from` stays as it was, so what moves is read from it, not copied again at each step)
    if (only) x.clearRect(only.x0, only.y0, only.x1 - only.x0, only.y1 - only.y0);
    else x.clearRect(0, 0, w, hh);
    if (sel) {
      let kept = heldPart.get(from);
      if (kept?.sel !== sel) {
        const part = kept?.part ?? makeCanvas(w, hh), px = ctxOf(part);
        px.clearRect(0, 0, w, hh);
        px.drawImage(from, 0, 0);
        px.globalCompositeOperation = "destination-in";
        px.drawImage(sel, 0, 0);
        px.globalCompositeOperation = "source-over";
        heldPart.set(from, (kept = { sel, part }));
      }
      copy = kept.part;
      x.drawImage(from, 0, 0);
      x.globalCompositeOperation = "destination-out";
      x.drawImage(sel, 0, 0);
      x.globalCompositeOperation = "source-over";
    } else copy = from;
  } else {
    copy = makeCanvas(w, hh);
    const cx = ctxOf(copy);
    cx.drawImage(from, 0, 0);
    if (sel) {
      cx.globalCompositeOperation = "destination-in";
      cx.drawImage(sel, 0, 0);
      x.globalCompositeOperation = "destination-out";
      x.drawImage(sel, 0, 0);
      x.globalCompositeOperation = "source-over";
    } else x.clearRect(0, 0, w, hh);
  }
  // (a mask's colour outside what it holds, where the whole of it moved off: see outsideOf)
  if (!sel && outside) (x.fillStyle = outside), x.fillRect(0, 0, w, hh);
  if (isBend(m)) return drawBend(x, copy, m, from !== c);
  if (m.length === 9 && !tfm.isAffine(m)) return tfm.drawProjective(x, copy, at[0] || at[1] ? tfm.mulP(m, [1, 0, at[0], 0, 1, at[1], 0, 0, 1]) : m, from !== c ? heldPixelsOf(copy, true) : undefined);
  const a = m.length === 9 ? tfm.toAffine(m) : m;
  x.save();
  x.imageSmoothingEnabled = true;
  x.imageSmoothingQuality = "high";
  x.setTransform(a[0], a[1], a[2], a[3], a[4], a[5]);
  x.drawImage(copy, at[0], at[1]);
  x.restore();
}

/** A canvas's pixels (those of the selection, when there is one) moved by (dx, dy). Also used to show a move as it is dragged. */
/**
 * A canvas's pixels (`from`'s: the canvas itself by default) moved by whole px; with a selection only the selected ones, over the rest.
 * What the move uncovers is clear, or `outside` (a mask's colour outside what it holds) when the whole canvas moves.
 */
export function shiftPixels(c: Canvas, sel: Canvas | null, dx: number, dy: number, from: Canvas = c, outside: string | null = null): void {
  const w = c.width, hh = c.height, copy = makeCanvas(w, hh), cx = ctxOf(copy);
  cx.drawImage(from, 0, 0);
  const x = ctxOf(c);
  if (sel) {
    if (from !== c) (x.clearRect(0, 0, w, hh), x.drawImage(from, 0, 0));
    cx.globalCompositeOperation = "destination-in";
    cx.drawImage(sel, 0, 0);
    x.globalCompositeOperation = "destination-out";
    x.drawImage(sel, 0, 0);
    x.globalCompositeOperation = "source-over";
  } else {
    x.clearRect(0, 0, w, hh);
    if (outside) (x.fillStyle = outside), x.fillRect(0, 0, w, hh), x.clearRect(dx, dy, w, hh);
  }
  x.drawImage(copy, dx, dy);
}

// ---- layers of other kinds, and masks

export type NewKind = "fill" | "filter" | "clone" | "file" | "vector";
const KIND_NAMES: Record<NewKind, string> = { fill: "Fill layer", filter: "Filter layer", clone: "Clone layer", file: "File layer", vector: "Vector Layer" };

/** A fill, filter, clone, file or vector layer above the active one (a vector layer starts with no items). */
export function addKindLayer(p: Painting, kind: NewKind, props: Pick<LayerMeta, "fill" | "gen" | "filter" | "source" | "file" | "vector"> & { name?: string }, title?: string): Done {
  if (kind === "clone" && !(props.source && p.find(props.source))) return no("A clone layer needs a layer to show.");
  if (kind === "file" && !props.file) return no("A file layer needs a picture of the library.");
  if (kind === "filter" && !props.filter) return no("A filter layer needs a filter.");
  const id = p.change(title ?? (kind === "vector" ? "Add Layer" : `New ${KIND_NAMES[kind].toLowerCase()}`), () => {
    const { list, index } = slot(p);
    const n: LayerMeta = { ...base(newId("l"), props.name?.trim() || nextName(p, kind === "clone" ? `${p.find(props.source!)!.node.name} (clone)` : KIND_NAMES[kind]), kind) };
    if (kind === "fill") n.fill = props.fill ?? "#000000";
    if (kind === "fill" && props.gen) n.gen = props.gen;
    if (kind === "filter") n.filter = props.filter!;
    if (kind === "clone") n.source = props.source!;
    if (kind === "file") n.file = props.file!;
    if (kind === "vector") n.vector = props.vector ?? "[]";
    list.splice(index, 0, n);
    p.active = n.id;
    return n.id;
  });
  return { ok: true, id };
}

/** A vector layer's items as its tools left them (`items`: the app's JSON, a list): one undo step, named as the app named the change. */
export function setVector(p: Painting, id: string, items: string, title = "Edit shapes"): Done {
  const f = p.find(id);
  if (f?.node.kind !== "vector") return no("That is not a vector layer.");
  if (f.node.locked) return no("Layer is locked.");
  if (f.node.vector === items) return { ok: true, id };
  p.change(title.trim().slice(0, 80) || "Edit shapes", () => void (f.node.vector = items));
  return { ok: true, id };
}

/** An empty group above the active layer (the bottom bar's and Add menu's Group layer). */
export function addGroup(p: Painting): Done {
  const id = p.change("New group", () => {
    const { list, index } = slot(p);
    const n: LayerMeta = { ...base(newId("l"), nextName(p, "Group"), "group"), children: [] };
    list.splice(index, 0, n);
    p.active = n.id;
    return n.id;
  });
  return { ok: true, id };
}

export type NewMask = "transparency" | "filter" | "overlay" | "transform" | "selection" | "colorize";
export const MASK_NAMES: Record<NewMask, string> = { transparency: "Transparency mask", filter: "Filter mask", colorize: "Colourize mask", overlay: "Colour overlay mask", transform: "Transform mask", selection: "Local selection" };

/**
 * A mask on the active layer (on the layer of an active mask). A transparency mask starts from the selection (all of it shows when
 * nothing is selected); a local selection keeps the selection.
 */
export function addMask(p: Painting, kind: NewMask, props: Partial<Pick<LayerMeta, "fill" | "filter" | "transform" | "name">> & { from?: Canvas } = {}, on = p.active): Done {
  const layer = layerOfNode(p, on);
  if (!layer) return no("Pick a layer to put a mask on.");
  if (kind === "filter" && !props.filter) return no("A filter mask needs a filter.");
  if (kind === "selection" && !p.selection && !props.from) return no("Select something first: a local selection keeps the selection.");
  const id = p.change(props.from ? "Import layer" : `New ${MASK_NAMES[kind].toLowerCase()}`, () => {
    const m: LayerMeta = { ...base(newId("m"), props.name?.trim().slice(0, 120) || MASK_NAMES[kind], "mask"), mask: kind };
    if (kind === "overlay") m.fill = props.fill ?? "#ff0000";
    if (kind === "filter") m.filter = props.filter!;
    // (a filter mask shows its filter where it is white: everywhere, or in the selection it was made with, as the original)
    if (kind === "transform") m.transform = props.transform ?? { dx: 0, dy: 0, sx: 1, sy: 1, angle: 0 };
    if (kind === "colorize") {
      // (behind the line art when much of the layer is clear, else multiplied with it, as the original chooses)
      const src = sourceOfLayer(p, layer), px = ctxOf(src).getImageData(0, 0, p.width, p.height).data;
      let clear = 0, n = 0;
      for (let i = 3; i < px.length; i += 4 * 7, n++) if (px[i] === 0) clear++;
      m.colorize = { ...COLORIZE_DEFAULTS, strokes: [], op: n && clear / n > 0.3 ? "behind" : "multiply" };
      p.givePixels(m);
    }
    if (props.from && (kind === "transparency" || kind === "selection" || kind === "filter")) {
      // (a picture brought in as a mask, as the original turns its pixels into a mask's: each one's grey times its opacity)
      const src = ctxOf(props.from).getImageData(0, 0, p.width, p.height), d = src.data;
      for (let i = 0; i < d.length; i += 4) {
        const v = Math.round((((d[i]! * 11 + d[i + 1]! * 16 + d[i + 2]! * 5) >> 5) * d[i + 3]!) / 255);
        if (kind === "selection") (d[i] = d[i + 1] = d[i + 2] = 255), (d[i + 3] = v);
        else (d[i] = d[i + 1] = d[i + 2] = v), (d[i + 3] = 255);
      }
      ctxOf(p.givePixels(m)).putImageData(src, 0, 0);
      p.touched(m.id, FULL(p));
    } else if (kind === "transparency" || kind === "selection" || kind === "filter") {
      const c = p.givePixels(m, p.selection ? undefined : "#ffffff");
      if (p.selection) {
        const x = ctxOf(c);
        x.fillStyle = "#ffffff";
        x.fillRect(0, 0, p.width, p.height);
        x.globalCompositeOperation = "destination-in";
        x.drawImage(p.selection, 0, 0);
        x.globalCompositeOperation = kind !== "selection" ? "destination-over" : "source-over";
        if (kind !== "selection") {
          // (what is not selected: black, so it is hidden)
          x.fillStyle = "#000000";
          x.fillRect(0, 0, p.width, p.height);
        }
        x.globalCompositeOperation = "source-over";
        p.touched(m.id, FULL(p));
      }
    }
    (layer.masks ??= []).push(m);
    p.active = m.id;
    return m.id;
  });
  return { ok: true, id };
}

/** A layer (or mask) as a paint layer: what it shows kept as pixels, where it was (a mask becomes a layer above its own). */
export function toPaintLayer(p: Painting, id = p.active): Done {
  const f = p.find(id);
  if (!f) return no("There is no such layer.");
  // (a paint layer with masks: Flatten Layer, its masks put into its pixels, as the original's; its local selections stay)
  if (f.node.kind === "paint" && !f.node.masks?.some((m) => m.mask !== "selection")) return no(`“${f.node.name}” is a paint layer already.`);
  const pic = p.layerPicture(id);
  const out = p.change(f.node.kind === "paint" ? "Flatten Layer" : `Convert “${f.node.name}” to a paint layer`, () => {
    const n = p.addPaintNode(f.node.name, []);
    if (f.node.kind !== "mask") Object.assign(n, { visible: f.node.visible, opacity: f.node.opacity, blend: f.node.blend, locked: false, ...(f.node.label ? { label: f.node.label } : {}), ...(f.node.inherit ? { inherit: true } : {}) });
    ctxOf(p.canvases.get(n.id)!).drawImage(pic, 0, 0);
    p.touched(n.id, FULL(p));
    if (f.node.kind === "mask") {
      const owner = p.find(f.parent!.id)!;
      p.remove(id);
      owner.list.splice(owner.index + 1, 0, n);
    } else {
      const masks = f.node.kind === "group" ? [] : (f.node.masks ?? []).filter((m) => m.mask === "selection");
      p.remove(id);
      f.list.splice(f.index, 0, n);
      if (masks.length) n.masks = masks.map((m) => p.copyNode(m));
    }
    p.active = n.id;
    return n.id;
  });
  return { ok: true, id: out };
}

/** Convert to File Layer, as the original's: the layer taken away and a file layer of its name, showing the picture saved from it, put where it was. */
export function toFileLayer(p: Painting, id: string, file: string): Done {
  const f = p.find(id);
  if (!f || f.node.kind === "mask") return no("Pick a layer to convert.");
  if (!file) return no("A file layer needs its picture.");
  const out = p.change("Convert to a file layer", () => {
    const n: LayerMeta = { ...base(newId("l"), f.node.name, "file"), file };
    p.remove(id);
    f.list.splice(f.index, 0, n);
    p.active = n.id;
    return n.id;
  });
  return { ok: true, id: out };
}

/** A paint layer turned into a mask of the layer under it: its brightness (a transparency mask) or its paint (a local selection, or where a filter mask works). */
export function toMask(p: Painting, kind: "transparency" | "filter" | "selection", id = p.active, filter?: LayerMeta["filter"]): Done {
  const f = p.find(id);
  if (!f || f.node.kind !== "paint") return no("Pick a paint layer to turn into a mask.");
  const below = f.list[f.index - 1];
  if (!below || below.kind === "mask") return no("There is no layer under it to put the mask on.");
  if (kind === "filter" && !filter) return no("A filter mask needs a filter.");
  const src = p.canvases.get(id)!;
  const out = p.change(`Convert “${f.node.name}” to a mask`, () => {
    const m: LayerMeta = { ...base(newId("m"), f.node.name, "mask"), mask: kind, opacity: f.node.opacity, visible: f.node.visible };
    if (kind === "filter") m.filter = filter!;
    {
      // (a filter mask, as a transparency mask: the layer's greys say where its filter works, as the original's)
      const c = p.givePixels(m), x = ctxOf(c);
      if (kind === "selection") {
        x.drawImage(src, 0, 0);
        x.globalCompositeOperation = "source-in";
        x.fillStyle = "#ffffff";
        x.fillRect(0, 0, p.width, p.height);
      } else {
        // (where the layer has no paint, the mask is black: hidden)
        x.fillStyle = "#000000";
        x.fillRect(0, 0, p.width, p.height);
        x.drawImage(src, 0, 0);
      }
      x.globalCompositeOperation = "source-over";
      p.touched(m.id, FULL(p));
    }
    p.remove(id);
    (below.masks ??= []).push(m);
    p.active = m.id;
    return m.id;
  });
  return { ok: true, id: out };
}

/** Split alpha: the layer's transparency moved into a transparency mask (its pixels kept opaque), or a mask's written into the layer. */
export function splitAlpha(p: Painting, how: "intoMask" | "write", id = p.active): Done {
  const f = p.find(id);
  if (how === "intoMask") {
    if (!f || f.node.kind !== "paint") return no("Pick a paint layer.");
    if (f.node.locked) return no(`“${f.node.name}” is locked.`);
    const c = p.canvases.get(id)!;
    p.change("Split alpha into a mask", () => {
      const m: LayerMeta = { ...base(newId("m"), "Transparency mask", "mask"), mask: "transparency" };
      const mc = p.givePixels(m), mx = ctxOf(mc), x = ctxOf(c);
      mx.fillStyle = "#000000";
      mx.fillRect(0, 0, p.width, p.height);
      const shape = makeCanvas(p.width, p.height), sx = ctxOf(shape);
      sx.drawImage(c, 0, 0);
      sx.globalCompositeOperation = "source-in";
      sx.fillStyle = "#ffffff";
      sx.fillRect(0, 0, p.width, p.height);
      mx.drawImage(shape, 0, 0);
      // (the layer's colours made opaque: what showed through is now the mask's to say)
      const img = x.getImageData(0, 0, p.width, p.height), px = img.data;
      for (let i = 3; i < px.length; i += 4) if (px[i]) px[i] = 255;
      x.putImageData(img, 0, 0);
      p.touched(id, FULL(p));
      p.touched(m.id, FULL(p));
      (f.node.masks ??= []).push(m);
    });
    return { ok: true };
  }
  if (!f || f.node.kind !== "mask" || f.node.mask !== "transparency" || f.parent?.kind !== "paint") return no("Pick a transparency mask of a paint layer.");
  const layer = f.parent, c = p.canvases.get(layer.id)!, mc = p.canvases.get(id)!;
  p.change("Write the mask as alpha", () => {
    const x = ctxOf(c), img = x.getImageData(0, 0, p.width, p.height), px = img.data, mp = ctxOf(mc).getImageData(0, 0, p.width, p.height).data;
    for (let i = 0; i < px.length; i += 4) px[i + 3] = px[i + 3]! * (((mp[i]! * 0.299 + mp[i + 1]! * 0.587 + mp[i + 2]! * 0.114) / 255) * (mp[i + 3]! / 255));
    x.putImageData(img, 0, 0);
    p.touched(layer.id, FULL(p));
    p.remove(id);
    p.active = layer.id;
  });
  return { ok: true };
}

/** Split Alpha › Save Merged, as the original's: a copy of the mask's layer, each pixel's opacity the mask's value there (the layer left as it is); or why not. */
export function alphaMerged(p: Painting, id = p.active): { pic: Canvas; name: string } | string {
  const f = p.find(id);
  if (!f || f.node.kind !== "mask" || f.node.mask !== "transparency" || !f.parent) return "Pick a transparency mask.";
  const src = p.canvases.get(f.parent.id) ?? p.layerPicture(f.parent.id), mc = p.canvases.get(id);
  if (!mc) return "The mask has no pixels.";
  const out = makeCanvas(p.width, p.height), x = ctxOf(out);
  x.drawImage(src, 0, 0);
  const img = x.getImageData(0, 0, p.width, p.height), px = img.data, mp = ctxOf(mc).getImageData(0, 0, p.width, p.height).data;
  // (the mask's grey, its opacity counted, is the new opacity: set, not multiplied, as the original sets it)
  for (let i = 0; i < px.length; i += 4) px[i + 3] = Math.round((mp[i]! * 0.299 + mp[i + 1]! * 0.587 + mp[i + 2]! * 0.114) * (mp[i + 3]! / 255));
  x.putImageData(img, 0, 0);
  return { pic: out, name: f.parent.name };
}

/** Group the layer with a new layer above it that shows only on it (inherit alpha): a clipping group (Ctrl+Shift+G). */
export function clippingGroup(p: Painting, id = p.active): Done {
  const layer = layerOfNode(p, id);
  const f = layer ? p.find(layer.id) : null;
  if (!f) return no("Pick a layer.");
  const out = p.change("Quick clipping group", () => {
    const top = p.addPaintNode(nextName(p, "Layer"), []);
    top.inherit = true;
    const g: LayerMeta = { ...base(newId("g"), nextName(p, "Group"), "group"), children: [f.node, top] };
    f.list.splice(f.index, 1, g);
    p.active = top.id;
    return top.id;
  });
  return { ok: true, id: out };
}

// ---- the selection made bigger, smaller, softer or turned into its edge (the Select menu's Feather, Grow, Shrink, Border and Smooth)

export type SelectionChange = "grow" | "shrink" | "border" | "feather" | "smooth";
const CHANGE_TITLE: Record<SelectionChange, string> = { grow: "Grow selection", shrink: "Shrink selection", border: "Border selection", feather: "Feather selection", smooth: "Smooth selection" };

/**
 * The selection changed as the Select menu's operations do: grown or shrunk by a round brush of `radius` px, a band `radius` px wide
 * round its edge, its edge softened `radius` px each way, or smoothed. A selection left with nothing in it goes, in the same step.
 */
export function modifySelection(p: Painting, how: SelectionChange, o: { radius?: number; fromBorder?: boolean; antialiasing?: boolean } = {}): Done {
  const a = p.selectionAlpha();
  if (!p.selection || !a) return no("Nothing is selected.");
  const r = Math.max(1, Math.min(100000, Math.round(o.radius ?? 1)));
  const m: SelMask = { w: p.width, h: p.height, a: a.slice() };
  if (how === "grow") growMask(m, r);
  else if (how === "shrink") shrinkMask(m, r, o.fromBorder !== false);
  else if (how === "border") borderMask(m, r, r > 1 && o.antialiasing === true);
  else if (how === "feather") featherMask(m, r);
  else smoothMask(m);
  p.change(CHANGE_TITLE[how], () => {
    if (!exactBox(m)) p.selection = null;
    else {
      const out = makeCanvas(p.width, p.height), x = ctxOf(out), img = x.createImageData(p.width, p.height), d = img.data;
      for (let i = 0, j = 0; i < m.a.length; i++, j += 4) {
        d[j] = d[j + 1] = d[j + 2] = 255;
        d[j + 3] = m.a[i]!;
      }
      x.putImageData(img, 0, 0);
      p.selection = out;
    }
    p.keepSelection();
  });
  return { ok: true };
}

/** The selection that went with the last Select none, again (Ctrl+Shift+D). */
export function reselect(p: Painting): Done {
  if (!p.lastSel) return no("There is no earlier selection.");
  const sel = p.lastSel;
  p.change("Reselect", () => {
    const c = makeCanvas(p.width, p.height);
    ctxOf(c).drawImage(sel, 0, 0);
    p.selection = c;
    p.keepSelection();
  });
  return { ok: true };
}

// ---- the colorize mask

/** The pixels a colorize mask works from: its paint layer's own, or what another kind of layer shows. */
function sourceOfLayer(p: Painting, layer: LayerMeta): Canvas {
  return layer.kind === "paint" ? (p.canvases.get(layer.id) ?? makeCanvas(p.width, p.height)) : p.layerPicture(layer.id);
}
const rgbOfHex = (hex: string): [number, number, number] => [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16)];
/** Whether a colorize mask's colouring is out of date (its layer, its key strokes or its options changed since its Update). */
export function colorizeNeedsUpdate(p: Painting, id: string): boolean {
  const f = p.find(id), cz = f?.node.colorize;
  if (!f || !cz || !f.parent) return false;
  const st = p.colorizing.get(id);
  return !st?.coloring || st.parentRev !== p.revOf(f.parent.id) || st.keyRev !== p.revOf(id) || st.sig !== colorizeSig(cz);
}

/** The box it fills: the whole painting, or (Limit to layer bounds) where the layer and the key strokes have paint. */
function colorizeBounds(p: Painting, cz: ColorizeMeta, alpha: Uint8Array, keys: Uint8ClampedArray): { x0: number; y0: number; x1: number; y1: number } | null {
  if (!cz.limit) return FULL(p);
  const k = new Uint8Array(alpha.length);
  for (let i = 0; i < k.length; i++) k[i] = alpha[i]! || keys[i * 4 + 3]!;
  return exactBox({ w: p.width, h: p.height, a: k });
}

/** The prefiltered source of a colorize mask's layer, made again if its layer or its options changed; kept to be shown while editing. */
export function colorizePrefilter(p: Painting, id: string): Uint8Array | null {
  const f = p.find(id), cz = f?.node.colorize;
  if (!f || !cz || !f.parent) return null;
  const W = p.width, H = p.height, src = ctxOf(sourceOfLayer(p, f.parent)).getImageData(0, 0, W, H).data, keys = ctxOf(p.canvases.get(id) ?? makeCanvas(W, H)).getImageData(0, 0, W, H).data;
  const alpha = new Uint8Array(W * H);
  for (let i = 0; i < alpha.length; i++) alpha[i] = src[i * 4 + 3]!;
  const box = colorizeBounds(p, cz, alpha, keys);
  if (!box) return null;
  const filtered = prefilter(alpha, W, box, cz);
  const c = makeCanvas(W, H), x = ctxOf(c), img = x.createImageData(W, H), d = img.data;
  for (let y = box.y0; y < box.y1; y++)
    for (let xx = box.x0; xx < box.x1; xx++) {
      const i = y * W + xx, v = filtered[i]!;
      d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = v;
      d[i * 4 + 3] = 255;
    }
  x.putImageData(img, 0, 0);
  const st = p.colorizing.get(id) ?? { coloring: null, parentRev: -1, keyRev: -1, sig: "", filtered: null, filterRev: -1, filterSig: "" };
  st.filtered = c;
  st.filterRev = p.revOf(f.parent.id);
  st.filterSig = filterSig(cz);
  p.colorizing.set(id, st);
  p.recompose(null);
  return filtered;
}

/**
 * Update, as the original's: the colours flow from the key strokes over the layer's height map (made from its prefiltered source), then
 * the leaks are cleaned up; the colouring is kept on the mask (it is not a step to undo).
 */
export function colorizeUpdate(p: Painting, id: string): Done {
  const g = colorizeUpdateSteps(p, id);
  for (;;) {
    const n = g.next();
    if (n.done) return n.value;
  }
}

/** Update in slices: it yields how far it is (0 to 1); what it read is kept from its start, so the work may go on between slices. */
export function* colorizeUpdateSteps(p: Painting, id: string): Generator<number, Done> {
  const f = p.find(id), cz0 = f?.node.colorize;
  if (!f || !cz0 || !f.parent) return no("Pick a colourize mask.");
  const cz = { ...cz0, strokes: cz0.strokes.map((s) => ({ ...s })) }, parentId = f.parent.id;
  const parentRev = p.revOf(parentId), keyRev = p.revOf(id);
  const W = p.width, H = p.height;
  const keys = ctxOf(p.canvases.get(id) ?? makeCanvas(W, H)).getImageData(0, 0, W, H).data;
  const src = ctxOf(sourceOfLayer(p, f.parent)).getImageData(0, 0, W, H).data, alpha = new Uint8Array(W * H);
  for (let i = 0; i < alpha.length; i++) alpha[i] = src[i * 4 + 3]!;
  const box = colorizeBounds(p, cz, alpha, keys);
  const coloring = makeCanvas(W, H);
  if (box && cz.strokes.length) {
    const filtered = colorizePrefilter(p, id) ?? prefilter(alpha, W, box, cz);
    const height = new Uint8Array(W * H);
    for (let i = 0; i < height.length; i++) height[i] = 255 - filtered[i]!;
    const which = keyIndex(keys, cz.strokes.map((s) => s.colour)), strokes = cz.strokes.map(() => new Uint8Array(W * H));
    for (let i = 0; i < which.length; i++) if (which[i]! >= 0) strokes[which[i]!]![i] = keys[i * 4 + 3]!;
    yield 0;
    const out = yield* watershedSteps(height, W, H, box, strokes, cz.cleanUp);
    const x = ctxOf(coloring), img = x.createImageData(W, H), d = img.data, rgb = cz.strokes.map((s) => rgbOfHex(s.colour));
    for (let i = 0; i < out.length; i++) {
      const k = out[i]!;
      if (k < 0 || cz.strokes[k]!.transparent) continue;
      d[i * 4] = rgb[k]![0];
      d[i * 4 + 1] = rgb[k]![1];
      d[i * 4 + 2] = rgb[k]![2];
      d[i * 4 + 3] = 255;
    }
    x.putImageData(img, 0, 0);
  }
  if (!p.find(id)?.node.colorize) return no("The colourize mask is gone.");
  const st = p.colorizing.get(id) ?? { coloring: null, parentRev: -1, keyRev: -1, sig: "", filtered: null, filterRev: -1, filterSig: "" };
  st.coloring = coloring;
  st.parentRev = parentRev;
  st.keyRev = keyRev;
  st.sig = colorizeSig(cz);
  p.colorizing.set(id, st);
  p.recompose(null);
  return { ok: true };
}

/** A colorize mask's options changed, as one step to undo. */
export function colorizeSet(p: Painting, id: string, title: string, o: Partial<ColorizeMeta>): Done {
  const f = p.find(id);
  if (!f?.node.colorize) return no("Pick a colourize mask.");
  p.change(title, () => {
    f.node.colorize = cleanColorize({ ...f.node.colorize, ...o });
  });
  return { ok: true };
}

/** After a stroke on a colorize mask: its colour a new key stroke if it is not one; after erasing, the key strokes left with no pixels go. */
export function colorizeAfterStroke(p: Painting, id: string, colour: string, erase: boolean): void {
  const n = p.find(id)?.node, cz = n?.colorize;
  if (!n || !cz) return;
  const c = colour.toLowerCase();
  if (!erase && !cz.strokes.some((s) => s.colour === c)) cz.strokes.push({ colour: c, transparent: false });
  if (erase && cz.strokes.length) {
    const keys = ctxOf(p.canvases.get(id)!).getImageData(0, 0, p.width, p.height).data, which = keyIndex(keys, cz.strokes.map((s) => s.colour)), used = new Set<number>();
    for (const k of which) if (k >= 0) used.add(k);
    cz.strokes = cz.strokes.filter((_, i) => used.has(i));
  }
}

/** A key stroke made the transparent one (or not), or taken away with its pixels, as the original's Transparent and Remove. */
export function colorizeKeyStroke(p: Painting, id: string, colour: string, o: { transparent?: boolean; remove?: boolean }): Done {
  const n = p.find(id)?.node, cz = n?.colorize, c = colour.toLowerCase();
  if (!n || !cz) return no("Pick a colourize mask.");
  const at = cz.strokes.findIndex((s) => s.colour === c);
  if (at < 0) return no("That colour is not one of the key strokes.");
  if (o.remove) {
    p.change("Remove Key Stroke", () => {
      const k = ctxOf(p.canvases.get(id)!), img = k.getImageData(0, 0, p.width, p.height), which = keyIndex(img.data, cz.strokes.map((s) => s.colour));
      for (let i = 0; i < which.length; i++) if (which[i] === at) img.data[i * 4 + 3] = 0;
      k.putImageData(img, 0, 0);
      p.touched(id, FULL(p));
      n.colorize = { ...cz, strokes: cz.strokes.filter((_, i) => i !== at) };
    });
    return { ok: true };
  }
  p.change("Change Key Stroke Colour", () => {
    n.colorize = { ...cz, strokes: cz.strokes.map((s, i) => ({ colour: s.colour, transparent: i === at ? o.transparent === true : o.transparent === true ? false : s.transparent })) };
  });
  return { ok: true };
}
