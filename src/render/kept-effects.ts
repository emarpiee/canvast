/**
 * Finished effects, kept as pictures: a thing with a blur, a shadow, adjustments or a surface, and a sheet drawn as one picture with what is on it.
 * A pan draws thin strips, an edit small areas, and each of them drew every such thing it met whole again, all the strokes of a blurred
 * group and the blur too, for a few pixels of it. Its picture is made once for a zoom and laid wherever some of it is drawn, until it or
 * something on it changes. While the view zooms, one made for a nearby zoom is laid scaled.
 */
import { screenToWorld, worldToScreen, type Camera, type Viewport, type WorldPoint } from "../core/camera";
import { hasShadow, isNeutral, layersOf } from "../doc/adjust";
import { adjustsContents } from "../doc/containers";
import type { CanvasObject } from "../doc/model";
import { isBackdrop } from "../doc/model";
import { adjustReach } from "./adjust-shape";
import type { ProjectedObject } from "./projection";

/** The view a picture is asked for: its camera, its size (CSS px), its device px per CSS px, the frame its numbers are in, whether what is drawn is only shown while a zoom moves, and whether the view rests. */
export interface EffectsView { cam: Camera; vp: Viewport; px: number; frame: number; soft: boolean; still: boolean }
/** A picture and where it goes (device px of what is drawn on), at this scale. */
export interface Laid { canvas: HTMLCanvasElement; x: number; y: number; w: number; h: number }
/** Draws `id` (and what is on it) as seen by a camera of its own onto `c`, of `vp` CSS px; null when it cannot be. True: a picture in it was not ready. */
export type DrawAlone = (po: ProjectedObject, centre: WorldPoint, vp: Viewport, px: number, c: CanvasRenderingContext2D) => boolean | null;

interface Entry { obj: CanvasObject; frame: number; z: number; px: number; at: WorldPoint; canvas: HTMLCanvasElement; used: number }

/** The most device px all the pictures have together (about 100 MB), and one of them beside the view. */
/** A blur of this many px (its standard deviation) in its own picture is as smooth as it can be seen. */
const SMOOTH = 6;
const MOST_PX = 26_000_000, MOST_VIEWS = 2.5, MOST_SIDE = 8192;

export class KeptEffects {
  private readonly entries = new Map<string, Entry[]>();
  private held = 0;
  private turn = 0;
  readonly stats = { made: 0, laid: 0 };
  /** Things shown otherwise than the document has them (dragged, being changed) and the sheets they are on: drawn as they are. */
  live: ReadonlySet<string> = new Set();

  constructor(private readonly alone: DrawAlone, /** All that it takes up on the screen, with what is on it. */ private readonly whole: (po: ProjectedObject) => ProjectedObject["box"]) {}

  clear(): void {
    this.entries.clear();
    this.held = 0;
  }
  /** These things look different, and so do the sheets they are on. */
  changed(ids: Iterable<string> | null, parentOf: (id: string) => string | undefined): void {
    if (!ids) return this.clear();
    if (!this.entries.size) return;
    for (const id of ids) for (let p: string | undefined = id, n = 0; p !== undefined && n < 32; p = parentOf(p), n++) this.drop(p);
  }
  private drop(id: string): void {
    for (const e of this.entries.get(id) ?? []) this.held -= e.canvas.width * e.canvas.height;
    this.entries.delete(id);
  }

  /** Whether it is drawn by way of a layer, so a picture of it is worth keeping. */
  private worth(o: CanvasObject): boolean {
    if (o.mask || o.isMask || isBackdrop(o)) return false;
    return adjustsContents(o) || (o.kind === "image" ? hasShadow(o.adjust) : !!o.adjust && !isNeutral(o.adjust));
  }

  /** The picture of `po` for this view, made when there is none; null: it is drawn as ever. */
  of(po: ProjectedObject, v: EffectsView): Laid | null {
    const o = po.obj;
    if (po.cover || po.exact || this.live.has(o.id) || !this.worth(o)) return null;
    const size = Math.max(po.box.maxX - po.box.minX, po.box.maxY - po.box.minY), soft = layersOf(o.adjust), least = soft.length && !soft[0]!.blurType ? ((soft[0]!.blur ?? 0) / 100) * 0.02 * size * v.px : 0, blurred = least > 1.5;
    // (what is blurred that wide has no detail to lose: half, a quarter … of the resolution, so a glow zoomed far into is a small picture too)
    let fewer = 1;
    while (least / fewer > 2 * SMOOTH && fewer < 1024) fewer *= 2;
    const px = v.px / fewer;
    const z = v.cam.zi + v.cam.zf, list = (this.entries.get(o.id) ?? []).filter((e) => e.obj === o && e.frame === v.frame), scale = (e: Entry): number => (2 ** (z - e.z) * px) / e.px;
    const lay = (e: Entry, k: number): Laid => {
      const p = worldToScreen(v.cam, v.vp, e.at), x = p.x * v.px, y = p.y * v.px;
      e.used = ++this.turn;
      this.stats.laid++;
      // (a crisp one on whole pixels, never softened by a hair; a blurred one where it is to a part of one)
      const whole = k === 1 && !blurred;
      return { canvas: e.canvas, x: whole ? Math.round(x) : x, y: whole ? Math.round(y) : y, w: e.canvas.width * k * fewer, h: e.canvas.height * k * fewer };
    };
    // (at rest a crisp one lies exactly where it would be drawn, beside things that do: made again when a pan by part of a pixel put it off)
    const off = (e: Entry): boolean => { const p = worldToScreen(v.cam, v.vp, e.at), d = (n: number): number => Math.abs(n * v.px - Math.round(n * v.px)); return d(p.x) > 0.05 || d(p.y) > 0.05; };
    for (const e of list) if (Math.abs(scale(e) - 1) < 1e-9 && (blurred || v.soft || !v.still || !off(e))) return lay(e, 1);
    if (v.soft) { const near = list.map((e) => ({ e, k: scale(e) })).filter(({ k }) => k <= 2).sort((a, b) => a.k - b.k).at(-1); if (near) return lay(near.e, near.k); }
    const box = this.whole(po), pad = adjustReach({ obj: o, box } as ProjectedObject) + 4, x0 = Math.floor((box.minX - pad) * px), y0 = Math.floor((box.minY - pad) * px);
    const w = Math.ceil((box.maxX + pad) * px) - x0, h = Math.ceil((box.maxY + pad) * px) - y0, view = v.vp.width * v.vp.height * v.px * v.px;
    if (!(w > 0 && h > 0 && w <= MOST_SIDE && h <= MOST_SIDE && w * h <= Math.max(2_000_000, MOST_VIEWS * view))) return null;
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const c = canvas.getContext("2d"), vp = { width: w / px, height: h / px };
    if (!c) return null;
    const pending = this.alone(po, screenToWorld(v.cam, v.vp, { x: x0 / px + vp.width / 2, y: y0 / px + vp.height / 2 }), vp, px, c);
    if (pending === null) return null;
    this.stats.made++;
    const e: Entry = { obj: o, frame: v.frame, z, px, at: screenToWorld(v.cam, v.vp, { x: x0 / px, y: y0 / px }), canvas, used: 0 };
    // (with a picture in it still to come: laid now, made again the next time)
    if (!pending) {
      // (the newest for the view and one more, for the zoom it comes from: the others are for zooms long gone)
      const kept = [e, ...(this.entries.get(o.id) ?? []).filter((x) => x.obj === o).sort((a, b) => b.used - a.used).slice(0, 1)];
      this.drop(o.id);
      this.entries.set(o.id, kept);
      for (const x of kept) this.held += x.canvas.width * x.canvas.height;
      this.trim(o.id);
    }
    return lay(e, 1);
  }

  private trim(but: string): void {
    while (this.held > MOST_PX) {
      let oldest: { id: string; used: number } | null = null;
      for (const [id, list] of this.entries) if (id !== but) { const used = Math.max(...list.map((e) => e.used)); if (!oldest || used < oldest.used) oldest = { id, used }; }
      if (!oldest) return;
      this.drop(oldest.id);
    }
  }
}
