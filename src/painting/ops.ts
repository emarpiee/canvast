import { type BlendMode, BLEND_MODES, type Box, type Canvas, type LayerMeta, type Painting, type SelectMode, ctxOf, gco, makeCanvas, newId } from "./engine";

/**
 * What can be done to a painting besides painting strokes: layers, the selection, fill and clear. Each is one undo step and answers
 * with what it did, or why it could not, in plain words (the commands pass that on as it is).
 */
export type Done = { ok: true; id?: string; what?: string } | { ok: false; error: string };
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

export function addLayer(p: Painting, name?: string, blend: BlendMode = "normal"): Done {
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

export function duplicateLayer(p: Painting, id = p.active): Done {
  const f = p.find(id);
  if (!f) return no("There is no such layer.");
  const copy = p.change(`Duplicate “${f.node.name}”`, () => {
    const c = p.copyNode(f.node, `${f.node.name} copy`);
    f.list.splice(f.index + 1, 0, c);
    p.active = c.id;
    return c.id;
  });
  return { ok: true, id: copy };
}

/** Paint the layer onto the paint layer under it, with its blend and opacity; it goes. */
export function mergeDown(p: Painting, id = p.active): Done {
  const f = p.find(id);
  if (!f || f.node.kind !== "paint") return no("Pick a paint layer to merge.");
  const below = f.list[f.index - 1];
  if (!below || below.kind !== "paint") return no("There is no paint layer under it in its list.");
  if (below.locked) return no(`“${below.name}” is locked.`);
  const top = p.canvases.get(id), low = p.canvases.get(below.id);
  if (!top || !low) return no("There is no such layer.");
  p.change(`Merge “${f.node.name}” down`, () => {
    const x = ctxOf(low);
    x.globalAlpha = f.node.visible ? f.node.opacity : 0;
    x.globalCompositeOperation = f.node.blend === "normal" ? (below.alphaLock ? "source-atop" : "source-over") : gco(f.node.blend);
    x.drawImage(top, 0, 0);
    x.globalAlpha = 1;
    x.globalCompositeOperation = "source-over";
    p.touched(below.id, { x0: 0, y0: 0, x1: p.width, y1: p.height });
    p.remove(id);
    p.active = below.id;
  });
  return { ok: true };
}

/** Move a layer one place up or down; past a group's edge it goes into or out of the group. */
export function moveLayer(p: Painting, id: string, dir: "up" | "down"): Done {
  const f = p.find(id);
  if (!f) return no("There is no such layer.");
  const { list, index, parent } = f;
  const next = dir === "up" ? list[index + 1] : list[index - 1];
  if (!next && !parent) return no(dir === "up" ? "It is at the top already." : "It is at the bottom already.");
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
  blend?: BlendMode;
  fill?: string;
  filter?: LayerMeta["filter"];
  source?: string;
  file?: string;
  passThrough?: boolean;
  transform?: LayerMeta["transform"];
}

export function setLayer(p: Painting, id: string, props: LayerProps): Done {
  const f = p.find(id);
  if (!f) return no("There is no such layer.");
  if (props.blend !== undefined && !BLEND_MODES.includes(props.blend)) return no(`A blend mode is one of: ${BLEND_MODES.join(", ")}.`);
  const name = props.name?.trim().slice(0, 120);
  if (props.name !== undefined && !name) return no("A layer's name cannot be empty.");
  if (props.source !== undefined && (props.source === id || !p.find(props.source))) return no("A clone shows another layer of the painting.");
  if (props.fill !== undefined && !/^#[0-9a-f]{6}$/i.test(props.fill)) return no('A colour is "#rrggbb".');
  const what = props.fill !== undefined ? "Colour" : props.filter !== undefined ? "Filter settings" : props.source !== undefined ? "Clone of" : props.file !== undefined ? "Picture of the file layer" : props.passThrough !== undefined ? "Pass through" : props.transform !== undefined ? "Transform" : props.label !== undefined ? "Colour label" : props.inherit !== undefined ? (props.inherit ? "Inherit alpha" : "Stop inheriting alpha") : name !== undefined ? "Rename layer" : props.visible !== undefined ? (props.visible ? "Show layer" : "Hide layer") : props.opacity !== undefined ? "Layer opacity" : props.blend !== undefined ? "Blend mode" : props.locked !== undefined ? (props.locked ? "Lock layer" : "Unlock layer") : props.alphaLock ? "Lock transparency" : "Unlock transparency";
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
    if (props.filter !== undefined) n.filter = props.filter;
    if (props.source !== undefined) n.source = props.source;
    if (props.file !== undefined) n.file = props.file;
    if (props.passThrough !== undefined && n.kind === "group") n.passThrough = props.passThrough;
    if (props.transform !== undefined) n.transform = props.transform;
  }, 0, merge);
  return { ok: true };
}

/** Make a layer the one painted on (no undo step: it changes nothing in the painting). */
export function pick(p: Painting, id: string): Done {
  if (!p.find(id)) return no("There is no such layer.");
  p.active = id;
  return { ok: true };
}

// ---- fill and clear

function editable(p: Painting, id: string): string | null {
  const f = p.find(id);
  if (!f) return "There is no such layer.";
  if (f.node.kind !== "paint") return "Pick a paint layer.";
  if (f.node.locked) return `“${f.node.name}” is locked.`;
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
    p.touched(id, { x0: 0, y0: 0, x1: p.width, y1: p.height });
  });
  return { ok: true };
}

// ---- the selection

export type Shape =
  | { kind: "rect"; x: number; y: number; w: number; h: number }
  | { kind: "ellipse"; x: number; y: number; w: number; h: number }
  | { kind: "lasso"; points: ReadonlyArray<readonly [number, number]> };

/** Draw the shape filled (what it selects). */
function drawShape(x: CanvasRenderingContext2D, s: Shape): void {
  x.beginPath();
  if (s.kind === "rect") x.rect(s.x, s.y, s.w, s.h);
  else if (s.kind === "ellipse") x.ellipse(s.x + s.w / 2, s.y + s.h / 2, Math.abs(s.w / 2), Math.abs(s.h / 2), 0, 0, Math.PI * 2);
  else {
    const [f, ...rest] = s.points;
    if (!f) return;
    x.moveTo(f[0], f[1]);
    for (const q of rest) x.lineTo(q[0], q[1]);
    x.closePath();
  }
  x.fillStyle = "#fff";
  x.fill();
}

/** Change the selection by what `draw` paints white, as `mode` says (a new one, added, taken away, or only where both are). */
function combine(p: Painting, title: string, mode: SelectMode, draw: (x: CanvasRenderingContext2D) => void): Done {
  p.change(title, () => {
    const shape = makeCanvas(p.width, p.height), sx = ctxOf(shape);
    draw(sx);
    const cur = p.selection;
    // (as the original: added to no selection, the shape is the selection; taken from none, it is everything but the shape)
    if (mode === "replace" || (mode === "add" && !cur)) {
      p.selection = shape;
    } else {
      const out = makeCanvas(p.width, p.height), ox = ctxOf(out);
      if (cur) ox.drawImage(cur, 0, 0);
      else {
        ox.fillStyle = "#fff";
        ox.fillRect(0, 0, p.width, p.height);
      }
      ox.globalCompositeOperation = mode === "add" ? "source-over" : mode === "subtract" ? "destination-out" : "destination-in";
      ox.drawImage(shape, 0, 0);
      p.selection = out;
    }
    p.keepSelection();
  });
  return { ok: true };
}

const SELECT_TITLE: Record<Shape["kind"], string> = { rect: "Select rectangle", ellipse: "Select ellipse", lasso: "Select freehand" };

export function selectShape(p: Painting, shape: Shape, mode: SelectMode): Done {
  if (shape.kind === "lasso" && shape.points.length < 3) return no("A freehand selection needs at least three points.");
  if (shape.kind !== "lasso" && (Math.abs(shape.w) < 1 || Math.abs(shape.h) < 1)) return no("The selection is too small.");
  return combine(p, SELECT_TITLE[shape.kind], mode, (x) => drawShape(x, shape));
}

/** Select where a layer has paint (its opaque parts, partly where it is partly clear), as Select Opaque does. */
export function selectOpaque(p: Painting, id: string, mode: SelectMode): Done {
  const f = p.find(id);
  if (!f) return no("There is no such layer.");
  const ids: string[] = [];
  const add = (n: LayerMeta): void => void (n.kind === "paint" ? ids.push(n.id) : n.children?.forEach(add));
  add(f.node);
  return combine(p, "Select opaque", mode, (x) => {
    for (const i of ids) {
      const c = p.canvases.get(i);
      if (c) x.drawImage(c, 0, 0);
    }
  });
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
export function pasteLayers(p: Painting, clip: LayerClip): Done {
  if (!clip.nodes.length) return no("No layers are cut or copied.");
  const id = p.change(clip.nodes.length > 1 ? "Paste layers" : "Paste layer", () => {
    const { list, index } = slot(p);
    const make = (m: LayerMeta): LayerMeta => {
      const n = plainCopy(m);
      const old = m.id;
      n.id = newId(m.kind === "group" ? "g" : m.kind === "mask" ? "m" : "l");
      const pic = clip.pics.get(old);
      if (pic) {
        ctxOf(p.givePixels(n)).drawImage(pic, 0, 0);
        p.touched(n.id, FULL(p));
      }
      if (m.children) n.children = m.children.map(make);
      if (m.masks) n.masks = m.masks.map(make);
      return n;
    };
    const made = [...clip.nodes].reverse().map(make);
    list.splice(index, 0, ...made);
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

export type Turn = "mirrorX" | "mirrorY" | "rotateCW" | "rotateCCW" | "rotate180";
const TURN_TITLE: Record<Turn, string> = { mirrorX: "Mirror layer across", mirrorY: "Mirror layer up and down", rotateCW: "Turn layer right", rotateCCW: "Turn layer left", rotate180: "Turn layer around" };

/** Mirror or turn a layer (every paint layer in a group) about the painting's centre. */
export function turnLayer(p: Painting, id: string, turn: Turn): Done {
  const f = p.find(id);
  if (!f) return no("There is no such layer.");
  const ids: string[] = [];
  const add = (n: LayerMeta): void => void (n.kind === "paint" ? !n.locked && ids.push(n.id) : n.children?.forEach(add));
  add(f.node);
  if (!ids.length) return no(`“${f.node.name}” is locked.`);
  p.change(TURN_TITLE[turn], () => {
    for (const i of ids) {
      const c = p.canvases.get(i)!, copy = makeCanvas(p.width, p.height);
      ctxOf(copy).drawImage(c, 0, 0);
      const x = ctxOf(c);
      x.clearRect(0, 0, p.width, p.height);
      x.save();
      x.translate(p.width / 2, p.height / 2);
      if (turn === "mirrorX") x.scale(-1, 1);
      else if (turn === "mirrorY") x.scale(1, -1);
      else x.rotate(turn === "rotateCW" ? Math.PI / 2 : turn === "rotateCCW" ? -Math.PI / 2 : Math.PI);
      x.drawImage(copy, -p.width / 2, -p.height / 2);
      x.restore();
      p.touched(i, { x0: 0, y0: 0, x1: p.width, y1: p.height });
    }
  });
  return { ok: true };
}

/**
 * The layer's pixels moved by (dx, dy) px (a group's: each of its unlocked paint layers'), one step to undo. With a selection, only the
 * selected pixels move, and the selection with them. What goes past the edge is cut off.
 */
export function shiftLayer(p: Painting, id: string, dx: number, dy: number): Done {
  const f = p.find(id);
  if (!f) return no("There is no such layer.");
  dx = Math.round(dx);
  dy = Math.round(dy);
  if (!dx && !dy) return { ok: true };
  const ids: string[] = [];
  const add = (n: LayerMeta): void => void (n.kind === "paint" ? !n.locked && ids.push(n.id) : n.children?.forEach(add));
  add(f.node);
  if (!ids.length) return no(`“${f.node.name}” is locked.`);
  p.change("Move", () => {
    const sel = p.selection;
    for (const i of ids) shiftPixels(p.canvases.get(i)!, sel, dx, dy);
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

/** A canvas's pixels (those of the selection, when there is one) moved by (dx, dy). Also used to show a move as it is dragged. */
export function shiftPixels(c: Canvas, sel: Canvas | null, dx: number, dy: number): void {
  const w = c.width, hh = c.height, copy = makeCanvas(w, hh), cx = ctxOf(copy);
  cx.drawImage(c, 0, 0);
  const x = ctxOf(c);
  if (sel) {
    cx.globalCompositeOperation = "destination-in";
    cx.drawImage(sel, 0, 0);
    x.globalCompositeOperation = "destination-out";
    x.drawImage(sel, 0, 0);
    x.globalCompositeOperation = "source-over";
  } else x.clearRect(0, 0, w, hh);
  x.drawImage(copy, dx, dy);
}

// ---- layers of other kinds, and masks

export type NewKind = "fill" | "filter" | "clone" | "file";
const KIND_NAMES: Record<NewKind, string> = { fill: "Fill layer", filter: "Filter layer", clone: "Clone layer", file: "File layer" };

/** A fill, filter, clone or file layer above the active one. */
export function addKindLayer(p: Painting, kind: NewKind, props: Pick<LayerMeta, "fill" | "filter" | "source" | "file"> & { name?: string }): Done {
  if (kind === "clone" && !(props.source && p.find(props.source))) return no("A clone layer needs a layer to show.");
  if (kind === "file" && !props.file) return no("A file layer needs a picture of the library.");
  if (kind === "filter" && !props.filter) return no("A filter layer needs a filter.");
  const id = p.change(`New ${KIND_NAMES[kind].toLowerCase()}`, () => {
    const { list, index } = slot(p);
    const n: LayerMeta = { ...base(newId("l"), props.name?.trim() || nextName(p, kind === "clone" ? `${p.find(props.source!)!.node.name} (clone)` : KIND_NAMES[kind]), kind) };
    if (kind === "fill") n.fill = props.fill ?? "#000000";
    if (kind === "filter") n.filter = props.filter!;
    if (kind === "clone") n.source = props.source!;
    if (kind === "file") n.file = props.file!;
    list.splice(index, 0, n);
    p.active = n.id;
    return n.id;
  });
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

export type NewMask = "transparency" | "filter" | "overlay" | "transform" | "selection";
export const MASK_NAMES: Record<NewMask, string> = { transparency: "Transparency mask", filter: "Filter mask", overlay: "Colour overlay mask", transform: "Transform mask", selection: "Local selection" };

/**
 * A mask on the active layer (on the layer of an active mask). A transparency mask starts from the selection (all of it shows when
 * nothing is selected); a local selection keeps the selection.
 */
export function addMask(p: Painting, kind: NewMask, props: Partial<Pick<LayerMeta, "fill" | "filter" | "transform" | "name">> = {}, on = p.active): Done {
  const layer = layerOfNode(p, on);
  if (!layer) return no("Pick a layer to put a mask on.");
  if (kind === "filter" && !props.filter) return no("A filter mask needs a filter.");
  if (kind === "selection" && !p.selection) return no("Select something first: a local selection keeps the selection.");
  const id = p.change(`New ${MASK_NAMES[kind].toLowerCase()}`, () => {
    const m: LayerMeta = { ...base(newId("m"), props.name?.trim().slice(0, 120) || MASK_NAMES[kind], "mask"), mask: kind };
    if (kind === "overlay") m.fill = props.fill ?? "#ff0000";
    if (kind === "filter") m.filter = props.filter!;
    if (kind === "transform") m.transform = props.transform ?? { dx: 0, dy: 0, sx: 1, sy: 1, angle: 0 };
    if (kind === "transparency" || kind === "selection") {
      const c = p.givePixels(m, p.selection ? undefined : "#ffffff");
      if (p.selection) {
        const x = ctxOf(c);
        x.fillStyle = "#ffffff";
        x.fillRect(0, 0, p.width, p.height);
        x.globalCompositeOperation = "destination-in";
        x.drawImage(p.selection, 0, 0);
        x.globalCompositeOperation = kind === "transparency" ? "destination-over" : "source-over";
        if (kind === "transparency") {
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
  if (f.node.kind === "paint") return no(`“${f.node.name}” is a paint layer already.`);
  const pic = p.layerPicture(id);
  const out = p.change(`Convert “${f.node.name}” to a paint layer`, () => {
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
    if (kind !== "filter") {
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

// ---- the selection made bigger, smaller or softer

/** The selection grown (px > 0) or shrunk (px < 0) by about `px` px, or its edge softened (`feather`). */
export function modifySelection(p: Painting, how: "grow" | "shrink" | "feather", px: number): Done {
  if (!p.selection) return no("Nothing is selected.");
  const r = Math.max(1, Math.min(200, Math.round(px)));
  p.change(how === "grow" ? "Grow selection" : how === "shrink" ? "Shrink selection" : "Feather selection", () => {
    const src = p.selection!, out = makeCanvas(p.width, p.height), x = ctxOf(out);
    if (how === "feather") {
      x.filter = `blur(${(r / 2).toFixed(1)}px)`;
      x.drawImage(src, 0, 0);
      x.filter = "none";
    } else {
      // (grown: the selection drawn round a circle of the radius; shrunk: the same, done to what is not selected)
      const base = makeCanvas(p.width, p.height), bx = ctxOf(base);
      if (how === "grow") bx.drawImage(src, 0, 0);
      else {
        bx.fillStyle = "#fff";
        bx.fillRect(0, 0, p.width, p.height);
        bx.globalCompositeOperation = "destination-out";
        bx.drawImage(src, 0, 0);
        bx.globalCompositeOperation = "source-over";
      }
      const steps = Math.max(8, Math.min(48, Math.round(r * 1.5)));
      x.drawImage(base, 0, 0);
      for (let i = 0; i < steps; i++) {
        const a = (i / steps) * Math.PI * 2;
        x.drawImage(base, Math.cos(a) * r, Math.sin(a) * r);
      }
      for (let k = r - 1; k > 0; k -= Math.max(1, Math.floor(r / 4))) for (let i = 0; i < steps; i += 2) x.drawImage(base, Math.cos((i / steps) * Math.PI * 2) * k, Math.sin((i / steps) * Math.PI * 2) * k);
      if (how === "shrink") {
        const inv = makeCanvas(p.width, p.height), ix = ctxOf(inv);
        ix.fillStyle = "#fff";
        ix.fillRect(0, 0, p.width, p.height);
        ix.globalCompositeOperation = "destination-out";
        ix.drawImage(out, 0, 0);
        x.globalCompositeOperation = "copy";
        x.drawImage(inv, 0, 0);
        x.globalCompositeOperation = "source-over";
      }
    }
    p.selection = out;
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
