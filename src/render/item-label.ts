/**
 * The name above the top-left corner of an item (ADR 0108, 0125): what you press to pick a sheet that has no fill, and what tells items
 * apart. Sheets, pictures, videos, sounds and file cards carry one (a picture by its file name); any other item shows its layer name
 * while it is picked. An item on the canvas itself carries it always, one inside a sheet only while it is picked. Drawn and picked from the same list.
 * Names of picked items never overlap: where they would (a group picked whole, a sheet and what is on it), only the outermost is written, as design
 * tools write the name of a frame or a group and not of every layer in it.
 */
import type { Viewport } from "../core/camera";
import type { ObjectId } from "../doc/model";
import type { CanvasObject } from "../doc/model";
import { isContainer } from "../doc/containers";
import type { ProjectedObject } from "./projection";
import { shownBox } from "./projection";

export interface ItemLabel {
  id: ObjectId;
  x: number;
  y: number;
  w: number;
  h: number;
  text: string;
  /** What is written: the name, cut with … where it is wider than the label (so it is drawn with no clip: B62). */
  fit: string;
}

export const LABEL_H = 16;
const GAP = 3;
const PAD = 4;
const MIN_SHEET_PX = 24;
export const LABEL_FONT = "500 12px system-ui, sans-serif";
/** Past this many selected, only sheets and pictures keep their names, as on the canvas at rest: thousands of names cannot be read, and each costs a frame its time (B62). */
export const MAX_PICKED_NAMES = 300;
/** Whether a selected item shows its name: a sheet or a picture always; anything else while few are selected. */
const namedWhenPicked = (o: CanvasObject, picked: ReadonlySet<ObjectId>): boolean => picked.size <= MAX_PICKED_NAMES || isContainer(o) || o.kind === "image";

let ruler: CanvasRenderingContext2D | null = null;
const widths = new Map<string, number>();
const widthOf = (text: string): number => {
  let w = widths.get(text);
  if (w === undefined) {
    ruler ??= document.createElement("canvas").getContext("2d");
    if (ruler) ruler.font = LABEL_FONT;
    w = ruler ? ruler.measureText(text).width : text.length * 7;
    if (widths.size > 4000) widths.clear();
    widths.set(text, w);
  }
  return w;
};

/** `text` cut to fit `room` px with an ellipsis: measured once or twice, not letter by letter. */
const cuts = new Map<string, string>();
function fitted(text: string, room: number): string {
  const w = widthOf(text);
  if (w <= room) return text;
  const key = `${Math.round(room)}\u0000${text}`;
  let cut = cuts.get(key);
  if (cut === undefined) {
    // (the measure of the cut text itself, not of every prefix: kept out of the widths' memory)
    const measure = (t: string): number => (ruler ? ruler.measureText(t).width : t.length * 7);
    let n = Math.max(0, Math.floor((text.length * (room - widthOf("…"))) / w));
    while (n > 0 && measure(`${text.slice(0, n)}…`) > room) n--;
    cut = n ? `${text.slice(0, n)}…` : "";
    if (cuts.size > 4000) cuts.clear();
    cuts.set(key, cut);
  }
  return cut;
}

/** Where names already are, in cells of the screen: whether a new one would lie over one is asked of its cells only, not of every name (B62). */
class Placed {
  private readonly cells = new Map<number, ItemLabel[]>();
  private keys(l: ItemLabel): number[] {
    const out: number[] = [];
    for (let cx = Math.floor(l.x / 64); cx <= Math.floor((l.x + l.w) / 64); cx++) for (let cy = Math.floor(l.y / 64); cy <= Math.floor((l.y + l.h) / 64); cy++) out.push(cx * 100_003 + cy);
    return out;
  }
  add(l: ItemLabel): void {
    for (const k of this.keys(l)) (this.cells.get(k) ?? this.cells.set(k, []).get(k)!).push(l);
  }
  hits(l: ItemLabel): boolean {
    return this.keys(l).some((k) => this.cells.get(k)?.some((o) => l.x < o.x + o.w && o.x < l.x + l.w && l.y < o.y + o.h && o.y < l.y + l.h));
  }
}

/** Whether an item can carry a name above it at all (what the renderer keeps a list of, so a canvas with none costs nothing). */
export const isLabelled = (o: CanvasObject): boolean => isContainer(o) || o.kind === "image" || o.name !== undefined;

/** The name an item shows: its own layer name, else a sheet's "Sheet", a picture's file name (`fileName` knows it once the catalog has answered); undefined = none. */
export function itemName(o: CanvasObject, fileName: (hash: string) => string | undefined): string | undefined {
  if (o.name) return o.name;
  if (isContainer(o)) return "Sheet";
  return o.kind === "image" ? fileName(o.assetId) || "Picture" : undefined;
}

/** What can carry a name now (the rule of `itemLabels`): a sheet or picture on no sheet, and anything picked. Only these are projected for the names (B55). */
export function labelCandidates(ids: Iterable<ObjectId>, get: (id: ObjectId) => CanvasObject | undefined, picked: ReadonlySet<ObjectId>, show: "all" | "picked" | "off"): Set<ObjectId> {
  const out = new Set<ObjectId>(picked.size <= MAX_PICKED_NAMES ? picked : [...picked].filter((id) => { const o = get(id); return !!o && namedWhenPicked(o, picked); }));
  if (show === "all") for (const id of ids) {
    const o = get(id);
    if (o && o.parent === undefined && !o.groups?.length && (isContainer(o) || o.kind === "image")) out.add(id);
  }
  return out;
}

export function itemLabels(list: readonly ProjectedObject[], picked: ReadonlySet<ObjectId>, vp: Viewport, fileName: (hash: string) => string | undefined, show: "all" | "picked" | "off" = "all", /** The group an item is in (or its sheet), when all of that group is picked: its name is the one written. */ groupOf: (o: CanvasObject) => { id: string; name: string } | null = () => null): ItemLabel[] {
  const out: ItemLabel[] = [];
  const shown = new Placed(); // (the names of picked items, which are the ones that pile up)
  const byId = new Map<ObjectId, ItemLabel>();
  if (show === "off") return out;
  const groups = new Map<string, { of: ObjectId; name: string; x: number; y: number; x1: number }>();
  for (const po of list) {
    const g = isLabelled(po.obj) && picked.has(po.obj.id) && !po.cover && namedWhenPicked(po.obj, picked) ? groupOf(po.obj) : null;
    const b = g && shownBox(po);
    if (!g || !b || !Number.isFinite(b.minX + b.maxX + b.minY)) continue;
    const had = groups.get(g.id);
    groups.set(g.id, { of: had?.of ?? po.obj.id, name: g.name, x: Math.min(had?.x ?? Infinity, b.minX), y: Math.min(had?.y ?? Infinity, b.minY), x1: Math.max(had?.x1 ?? -Infinity, b.maxX) });
  }
  for (const g of groups.values()) {
    if (g.x1 - g.x < MIN_SHEET_PX || g.x1 < 0 || g.x > vp.width || g.y > vp.height) continue;
    const y = g.y - LABEL_H - GAP;
    const w = Math.min(widthOf(g.name) + 2 * PAD, g.x1 - g.x);
    const label = { id: g.of, x: Math.max(0, g.x), y: y < 0 ? GAP : y, w, h: LABEL_H, text: g.name, fit: fitted(g.name, w - PAD) };
    shown.add(label);
    out.push(label);
    byId.set(label.id, label);
  }
  for (const po of list) {
    const o = po.obj;
    if (!isLabelled(o) || o.hidden || po.cover || (picked.has(o.id) && (!namedWhenPicked(o, picked) || groupOf(o)))) continue;
    // (in a group, and not selected: no name, as design tools name only what lies on the canvas itself)
    if ((show === "picked" || o.parent !== undefined || !!o.groups?.length || !(isContainer(o) || o.kind === "image")) && !picked.has(o.id)) continue;
    // (a thing cut by its sheets is named at the corner of what shows of it, not of its whole box far past the sheet)
    const b = shownBox(po);
    if (!b) continue;
    if (!Number.isFinite(b.minX + b.maxX + b.minY) || b.maxX - b.minX < MIN_SHEET_PX || b.maxX < 0 || b.minX > vp.width || b.maxY < 0 || b.minY > vp.height) continue;
    const text = itemName(o, fileName);
    if (!text) continue;
    const w = Math.min(widthOf(text) + 2 * PAD, Math.max(MIN_SHEET_PX, b.maxX - b.minX));
    const y = b.minY - LABEL_H - GAP;
    const label = { id: o.id, x: Math.max(0, b.minX), y: y < 0 ? Math.min(b.minY + GAP, vp.height - LABEL_H) : y, w, h: LABEL_H, text, fit: fitted(text, w - PAD) };
    if (picked.has(o.id)) {
      // Several picked items that start at one corner (a group, a sheet and what is on it) would write their names over each other: the first, the outermost, keeps the place.
      // (and a thing on a sheet named where its sheet's name already is leaves the place to the sheet, as design tools name the frame)
      const over = (l: ItemLabel | undefined): boolean => !!l && label.x < l.x + l.w && l.x < label.x + label.w && label.y < l.y + l.h && l.y < label.y + label.h;
      if (shown.hits(label) || (po.clip ?? []).some((c) => over(byId.get(c.obj.id)))) continue;
      shown.add(label);
    }
    out.push(label);
    byId.set(label.id, label);
  }
  return out;
}

export function itemLabelAt(labels: readonly ItemLabel[], x: number, y: number): ItemLabel | null {
  for (let i = labels.length - 1; i >= 0; i--) {
    const l = labels[i]!;
    if (x >= l.x && x <= l.x + l.w && y >= l.y && y <= l.y + l.h) return l;
  }
  return null;
}
