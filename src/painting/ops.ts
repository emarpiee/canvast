import { type BlendMode, BLEND_MODES, type Box, type LayerMeta, type Painting, type SelectMode, ctxOf, makeCanvas, newId } from "./engine";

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

/** Where a new layer goes: above the active one, in its list. */
function slot(p: Painting): { list: LayerMeta[]; index: number } {
  const f = p.find(p.active);
  return f ? { list: f.list, index: f.index + 1 } : { list: p.nodes, index: p.nodes.length };
}

export function addLayer(p: Painting, name?: string): Done {
  const id = p.change("New layer", () => {
    const { list, index } = slot(p);
    const tmp: LayerMeta[] = [];
    const n = p.addPaintNode(name?.trim() || nextName(p, "Layer"), tmp);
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
    x.globalCompositeOperation = f.node.blend === "normal" ? (below.alphaLock ? "source-atop" : "source-over") : f.node.blend;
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
  visible?: boolean;
  locked?: boolean;
  alphaLock?: boolean;
  opacity?: number;
  blend?: BlendMode;
}

export function setLayer(p: Painting, id: string, props: LayerProps): Done {
  const f = p.find(id);
  if (!f) return no("There is no such layer.");
  if (props.blend !== undefined && !BLEND_MODES.includes(props.blend)) return no(`A blend mode is one of: ${BLEND_MODES.join(", ")}.`);
  const name = props.name?.trim().slice(0, 120);
  if (props.name !== undefined && !name) return no("A layer's name cannot be empty.");
  const what = name !== undefined ? "Rename layer" : props.visible !== undefined ? (props.visible ? "Show layer" : "Hide layer") : props.opacity !== undefined ? "Layer opacity" : props.blend !== undefined ? "Blend mode" : props.locked !== undefined ? (props.locked ? "Lock layer" : "Unlock layer") : props.alphaLock ? "Lock transparency" : "Unlock transparency";
  p.change(what, () => {
    const n = f.node;
    if (name !== undefined) n.name = name;
    if (props.visible !== undefined) n.visible = props.visible;
    if (props.locked !== undefined) n.locked = props.locked;
    if (props.alphaLock !== undefined) n.alphaLock = props.alphaLock;
    if (props.opacity !== undefined) n.opacity = Math.max(0, Math.min(1, props.opacity));
    if (props.blend !== undefined) n.blend = props.blend;
  });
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
    if (mode === "replace" || (mode === "add" && !cur)) {
      p.selection = mode === "add" && !cur ? null : shape;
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
