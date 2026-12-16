// On a canvas with many effects each of its sheets (and loose things) is kept as one picture of its own: its things only, see-through round them,
// whatever lies over or under it. While the view moves, or just after a change, the canvas is those pictures laid where the sheets are, back to
// front; at rest the view is drawn exactly, as on any canvas. A picture belongs to what it shows, not to a thing or a place: a sheet moved, its
// copies and the canvas opened again show the one already made.
import type { Viewport, WorldPoint } from "../core/camera";
import * as D from "../core/dyadic";
import { isContainer } from "../doc/containers";
import { reachFraction } from "../doc/adjust";
import type { DocumentStore } from "../doc/document-store";
import { worldBounds } from "../doc/edit-ops";
import { isBackdrop, worldForm, type CanvasObject } from "../doc/model";

/** A picture of some things: in halves too (`half`), one under the other, each half as large as the one before it: shrunk far from one size it shimmers. */
export interface SheetPicture {
  canvas: HTMLCanvasElement;
  half: HTMLCanvasElement;
  halves: { y: number; w: number; h: number }[];
  /** The longer side of what it shows, in its pixels (it is in its middle). */
  long: number;
  things: readonly CanvasObject[];
  /** Something in it was not ready when drawn (a photo, a font): made again at rest. */
  pending: boolean;
}

/** A sheet or loose thing with all that is on it: its box (world), and the size its picture is made at. */
export interface PlacedSheet {
  readonly things: readonly CanvasObject[];
  readonly ids: ReadonlySet<string>; // (gathered when asked for)
  readonly min: WorldPoint;
  readonly max: WorldPoint;
  readonly size: Viewport;
  picture: SheetPicture | null;
}

/** The most sheets and loose things, and the most pixels of the pictures in use and of those kept for later (about 4 bytes each, a third more with their halves). */
const MOST = 400, MOST_PX = 42_000_000, MOST_OLD_PX = 42_000_000;
/** What tells nothing of how a thing looks on its own. */
const NOT_LOOKS = new Set(["id", "parent", "z", "anchor", "unit", "frame", "attachmentTargetId", "name", "autoName", "groupNames", "locked", "tags", "constraint", "inLayout", "styles", "gen"]);

/** Whether two values are the same, the ids of one thing standing for those of the other (`names`). */
function equal(a: unknown, b: unknown, names: Map<string, string>): boolean {
  if (a === b) return !(typeof a === "string" && names.has(a) && names.get(a) !== b);
  if (typeof a === "string" && typeof b === "string") return names.get(a) === b;
  if (typeof a !== "object" || typeof b !== "object" || !a || !b) return Number.isNaN(a) && Number.isNaN(b);
  if (Array.isArray(a) || ArrayBuffer.isView(a)) {
    const x = a as ArrayLike<unknown>, y = b as ArrayLike<unknown>;
    if (Array.isArray(a) !== Array.isArray(b) || x.length !== y.length) return false;
    for (let i = 0; i < x.length; i++) if (x[i] !== y[i] && !equal(x[i], y[i], names)) return false;
    return true;
  }
  const x = a as Record<string, unknown>, y = b as Record<string, unknown>, keys = Object.keys(x);
  if (keys.length !== Object.keys(y).length) return false;
  return keys.every((k) => { const to = names.get(k) ?? k; return to in y && equal(x[k], y[to], names); });
}

/** Whether `a` and `b` (each back to front) are the same things but for where they all are together, and their ids. */
export function sameLook(a: readonly CanvasObject[], b: readonly CanvasObject[]): boolean {
  if (a.length !== b.length) return false;
  const names = new Map<string, string>();
  let off: WorldPoint | null = null;
  for (let i = 0; i < a.length; i++) {
    const x = a[i]!, y = b[i]!;
    if (x.kind !== y.kind) return false;
    names.set(x.id, y.id);
    if (x.groups?.length !== y.groups?.length) return false;
    for (const [k, g] of (x.groups ?? []).entries()) { const to = names.get(g); if (to === undefined) names.set(g, y.groups![k]!); else if (to !== y.groups![k]) return false; }
  }
  for (let i = 0; i < a.length; i++) {
    const x = a[i]!, y = b[i]!;
    // (the first is what all the others are on: where that is on the canvas tells nothing)
    if (i && (x.parent === undefined ? y.parent !== undefined : names.get(x.parent) !== y.parent)) return false;
    if (x !== y) {
      const p = worldForm(x), q = worldForm(y);
      if (p.unit !== q.unit) return false;
      const dx = D.sub(q.anchor.x, p.anchor.x), dy = D.sub(q.anchor.y, p.anchor.y);
      off ??= { x: dx, y: dy };
      if (!D.equals(off.x, dx) || !D.equals(off.y, dy)) return false;
      const u = x as unknown as Record<string, unknown>, v = y as unknown as Record<string, unknown>;
      for (const k of Object.keys(u)) if (!NOT_LOOKS.has(k) && u[k] !== v[k] && u[k] !== undefined && !equal(u[k], v[k], names)) return false;
      for (const k of Object.keys(v)) if (!NOT_LOOKS.has(k) && v[k] !== undefined && u[k] === undefined) return false;
    } else {
      off ??= { x: D.ZERO, y: D.ZERO };
      if (D.sign(off.x) || D.sign(off.y)) return false;
    }
  }
  return true;
}

export class SheetPictures {
  private placed: PlacedSheet[] | null = null;
  private at = -1;
  /** Pictures of no sheet there is now (another canvas's, one changed or taken away), the last used last. */
  private old: SheetPicture[] = [];

  constructor(private readonly doc: DocumentStore) {}

  /** The sheets and loose things, back to front, with the picture of each there is; null: this canvas is not shown so. */
  list(): readonly PlacedSheet[] | null {
    if (this.at !== this.doc.revision) {
      this.at = this.doc.revision;
      const was = this.placed ?? [], now = this.place();
      const before = new Map(was.map((p) => [p.things[0]!.id, p]));
      const known = [...new Set([...was.flatMap((p) => p.picture ?? []), ...this.old])];
      const byCount = new Map<string, SheetPicture[]>(), key = (t: readonly CanvasObject[]): string => `${t.length} ${t[0]!.kind} ${t[0]!.unit}`;
      for (const p of known) (byCount.get(key(p.things)) ?? byCount.set(key(p.things), []).get(key(p.things))!).push(p);
      for (const p of now ?? []) {
        const b = before.get(p.things[0]!.id);
        if (b?.picture && b.things.length === p.things.length && b.things.every((o, i) => o === p.things[i])) p.picture = b.picture;
        else p.picture = byCount.get(key(p.things))?.find((x) => sameLook(x.things, p.things)) ?? null;
      }
      this.placed = now;
      this.keepOld(known);
    }
    return this.placed;
  }

  /** Another canvas is there: the pictures of the last one are kept for when it is opened again. */
  leave(): void {
    const was = (this.placed ?? []).flatMap((p) => p.picture ?? []);
    this.placed = null;
    this.at = -1;
    this.keepOld([...this.old, ...was]);
  }

  private keepOld(all: readonly SheetPicture[]): void {
    const used = new Set((this.placed ?? []).flatMap((p) => p.picture ?? []));
    let px = 0;
    this.old = [...new Set(all)].filter((p) => !used.has(p)).reverse().filter((p) => {
      px += p.canvas.width * p.canvas.height;
      if (px <= MOST_OLD_PX) return true;
      p.canvas.width = p.canvas.height = p.half.width = p.half.height = 0; // (its memory given back now)
      return false;
    }).reverse();
  }

  /** These things look different for another reason than a change of their own (what fills them, a note shown on a card). */
  changed(ids: Iterable<string>): void {
    const list = this.placed;
    if (!list) return;
    const gone = new Set<SheetPicture>();
    const all = new Set(ids);
    for (const p of list) if (p.picture && [...all].some((id) => p.ids.has(id))) gone.add(p.picture);
    for (const p of list) if (p.picture && gone.has(p.picture)) p.picture = null;
    this.old = this.old.filter((p) => !gone.has(p) && !p.things.some((o) => all.has(o.id)));
  }

  /** Everything looks different: none is laid again. */
  clear(): void {
    for (const p of [...this.old, ...(this.placed ?? []).flatMap((x) => x.picture ?? [])]) p.canvas.width = p.canvas.height = p.half.width = p.half.height = 0;
    this.old = [];
    for (const p of this.placed ?? []) p.picture = null;
  }

  /** The picture of `p`, just drawn; every copy of it shows it too. */
  made(p: PlacedSheet, canvas: HTMLCanvasElement, long: number, pending: boolean): void {
    const half = document.createElement("canvas"), halves: SheetPicture["halves"] = [];
    let y = 0;
    for (let w = canvas.width, h = canvas.height; Math.max(w, h) > 32; ) {
      (w = Math.max(1, Math.round(w / 2))), (h = Math.max(1, Math.round(h / 2)));
      halves.push({ y, w, h });
      y += h + 2;
    }
    half.width = Math.max(1, halves[0]?.w ?? 1);
    half.height = Math.max(1, y);
    const c = half.getContext("2d")!;
    c.imageSmoothingQuality = "high";
    for (const [i, s] of halves.entries()) { const from = halves[i - 1]; if (from) c.drawImage(half, 0, from.y, from.w, from.h, 0, s.y, s.w, s.h); else c.drawImage(canvas, 0, 0, s.w, s.h); }
    const was = p.picture, now: SheetPicture = { canvas, half, halves, long, things: p.things, pending };
    for (const q of this.placed ?? []) if (q === p || (was && q.picture === was) || (!q.picture && q.things.length === p.things.length && sameLook(p.things, q.things))) q.picture = now;
  }

  memory(): { pictures: number; bytes: number } {
    const all = new Set([...this.old, ...(this.placed ?? []).flatMap((p) => p.picture ?? [])]);
    return { pictures: all.size, bytes: [...all].reduce((n, p) => n + 4 * (p.canvas.width * p.canvas.height + p.half.width * p.half.height), 0) };
  }

  private place(): PlacedSheet[] | null {
    const { doc } = this, tops = new Map<string, CanvasObject[]>(), topOf = new Map<string, string>();
    const top = (o: CanvasObject): string => {
      let id = topOf.get(o.id);
      if (id !== undefined) return id;
      topOf.set(o.id, o.id); // (a loop in a hand-edited file ends here)
      const up = o.parent === undefined ? undefined : doc.get(o.parent);
      topOf.set(o.id, (id = up ? top(up) : o.id));
      return id;
    };
    for (const o of doc.ordered()) {
      const id = top(o);
      if (id === o.id && (o.hidden || o.isMask)) continue;
      const t = doc.get(id)!;
      if (t.hidden || t.isMask) continue;
      let list = tops.get(id);
      if (!list) {
        // (one whose things reach past it, or in another frame of the canvas, has no box of its own; a mask may be on the canvas beside it)
        if (tops.size >= MOST || (t.frame ?? doc.space.world) !== doc.space.world || isBackdrop(t) || t.mask || (isContainer(t) && !t.container?.clip)) return null;
        tops.set(id, (list = [t]));
      }
      if (o.id !== id) list.push(o);
    }
    if (!tops.size) return null;
    const boxes: { things: CanvasObject[]; min: WorldPoint; max: WorldPoint; w: number; h: number; long: number }[] = [];
    for (const things of tops.values()) {
      const o = things[0]!, b = worldBounds(o), w = D.toNumber(D.sub(b.max.x, b.min.x)), h = D.toNumber(D.sub(b.max.y, b.min.y));
      if (!(w > 0 || h > 0) || !Number.isFinite(w) || !Number.isFinite(h)) return null;
      // (what it draws past its box: its effects, its outline)
      const line = "width" in o && typeof o.width === "number" && (o.kind === "stroke" || "stroke" in o) ? Math.abs(D.toNumber(D.shift(D.fromNumber(o.width), o.unit))) : 0;
      const m = Math.max(w, h) * (0.01 + reachFraction(o.adjust, false)) + line, M = D.fromNumber(m);
      // (the more there is on it, the longer it takes to draw, and the sharper its picture is made)
      const n = things.reduce((sum, x) => sum + (x.adjust ? 25 : 1), 0), long = n > 400 ? 2048 : n > 20 ? 1024 : 512;
      boxes.push({ things, min: { x: D.sub(b.min.x, M), y: D.sub(b.min.y, M) }, max: { x: D.add(b.max.x, M), y: D.add(b.max.y, M) }, w: w + 2 * m, h: h + 2 * m, long });
    }
    // (over the room there is: all of them half as sharp, and half again)
    for (let less = 1; less <= 4; less *= 2) {
      const out = boxes.map(({ things, min, max, w, h, long }): PlacedSheet => {
        const k = long / less / Math.max(w, h);
        let ids: ReadonlySet<string> | null = null;
        return { things, get ids() { return (ids ??= new Set(things.map((x) => x.id))); }, min, max, size: { width: Math.max(16, Math.ceil(w * k)), height: Math.max(16, Math.ceil(h * k)) }, picture: null };
      });
      // (copies share one: told by what they are, near enough for a budget)
      const kinds = new Map(out.map((p) => [`${p.things.length} ${p.size.width} ${p.size.height} ${p.things[0]!.unit} ${p.things[0]!.name ?? p.things[0]!.id}`, p.size.width * p.size.height]));
      if ([...kinds.values()].reduce((a, b) => a + b, 0) <= MOST_PX) return out;
    }
    return null;
  }
}

/** Lay `p` where its sheet is, its box `r` (device px). */
export function laySheet(c: CanvasRenderingContext2D, p: SheetPicture, r: { minX: number; minY: number; maxX: number; maxY: number }): void {
  const k = Math.max(r.maxX - r.minX, r.maxY - r.minY) / p.long, w = p.canvas.width * k, h = p.canvas.height * k;
  const x = (r.minX + r.maxX - w) / 2, y = (r.minY + r.maxY - h) / 2;
  let i = -1;
  while (i + 1 < p.halves.length && p.halves[i + 1]!.w >= w && p.halves[i + 1]!.h >= h) i++;
  const s = p.halves[i];
  if (s) c.drawImage(p.half, 0, s.y, s.w, s.h, x, y, w, h);
  else c.drawImage(p.canvas, x, y, w, h);
}
