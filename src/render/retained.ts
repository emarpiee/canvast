// The kept picture of the view (FigCraft's retained rendering, crates/render/src/retained.rs): the canvas's things are drawn once into a picture
// of the view and kept; the next frame re-draws only what changed. A pan moves the picture by whole device pixels and draws the strips it
// uncovers; an edit draws again the areas where the changed things were and are; any other change (a zoom, another frame, a new size) shows
// the kept picture scaled while a new one is drawn a band at a time over the next frames (FigCraft's browser `Steps`), then swaps it in.
// The picture stays on the graphics chip: laid down, moved or scaled there with no upload; FigCraft's is drawn by the processor and sent up,
// which a browser's canvas does slowly.
import type { Camera, Viewport, WorldPoint } from "../core/camera";
import { screenToWorld, worldToScreen } from "../core/camera";

export interface Rect { minX: number; minY: number; maxX: number; maxY: number }

/** Draws what reaches `area` (CSS px of the view drawn) onto `c`, already cut to it; true when a picture in it was not ready (drawn again later). */
export type DrawArea<V> = (c: CanvasRenderingContext2D, area: Rect, view: V) => boolean;
/** About how many things reach `area` (the index's count, nothing projected): how a band is sized. */
export type WeighArea<V> = (area: Rect, view: V) => number;

/** A picture and the view it shows. */
interface Shot<V> {
  /** The view it is drawn for (the caller's: what its `DrawArea` projects with). */
  view: V;
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  frameId: number;
  dpr: number;
  w: number;
  h: number;
  /** Its zoom (log2), the world point at its top-left corner, and its camera (moved with it on a pan). */
  z: number;
  origin: WorldPoint;
  cam: Camera;
  /** Boxes (CSS px of this picture) of the things drawn in it, for an edit's areas. */
  boxes: Map<string, Rect>;
  /** A picture in it was not ready when drawn: it is drawn again once the view rests. */
  pending: boolean;
  /** The first row (device px) not drawn yet, while it is being drawn a band at a time. */
  row: number;
}

/** Changed areas past this many, or covering more than this share of the view, draw the view again whole. */
const MAX_AREAS = 24;
const MAX_SHARE = 0.5;
/** Time a frame gives a new picture's bands (ms): the rest of the frame is the app's. */
const BAND_BUDGET_MS = 8;
/** A zoom's new picture is begun once the zoom has held still this long (FigCraft's SETTLE_MS): one begun between wheel steps held the zoom up. */
const SETTLE_MS = 120;
/** What drawing one thing costs at first (ms), until bands measure it. */
const FIRST_MS_PER_THING = 0.015;
/** The most device rows in one band, and the most bands a picture is cut into (FigCraft's MAX_BANDS): each band draws again every big thing
 * that crosses it (a sheet with adjustments, a picture), so thin bands cost more in all than the picture drawn whole. */
const MAX_BAND_ROWS = 512;
const MAX_BANDS = 8;

const area = (r: Rect): number => Math.max(0, r.maxX - r.minX) * Math.max(0, r.maxY - r.minY);
const moved = (b: Rect, x: number, y: number): Rect => ({ minX: b.minX + x, minY: b.minY + y, maxX: b.maxX + x, maxY: b.maxY + y });

function makeShot<V>(view: V, frameId: number, dpr: number, vp: Viewport, cam: Camera): Shot<V> {
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(vp.width * dpr);
  canvas.height = Math.round(vp.height * dpr);
  // (on the graphics chip, as the canvas it is laid on: a pan copies it within the chip and only the strips are drawn. Drawn by the processor,
  // the whole picture went up to the chip on every frame: 40 ms a frame on a modest chip)
  const ctx = canvas.getContext("2d")!;
  return { view, canvas, ctx, frameId, dpr, w: vp.width, h: vp.height, z: cam.zi + cam.zf, origin: screenToWorld(cam, vp, { x: 0, y: 0 }), cam, boxes: new Map(), pending: false, row: 0 };
}

export class RetainedView<V> {
  private shown: Shot<V> | null = null;
  /** A new picture being drawn a band at a time. */
  private next: Shot<V> | null = null;
  /** The picture being drawn into now (`record` notes its things' boxes). */
  private target: Shot<V> | null = null;
  /** Areas (CSS px of the shown picture) to draw again, or everything. */
  private dirty: Rect[] | "all" = [];
  /** How long the last band took (ms), and what a thing costs to draw, as bands measure it. */
  private bandMs = 0;
  private msPerThing = FIRST_MS_PER_THING;
  /** The zoom last laid down and when it changed: a new picture waits for the zoom to hold still. */
  private lastZ = NaN;
  private zoomAt = 0;
  private waiting = false;
  /** Frames drawn whole, strips and areas drawn, bands drawn (for the debug panel and tests). */
  readonly stats = { whole: 0, parts: 0, bands: 0, swaps: 0, longestBandMs: 0, longestDrawMs: 0, longestWholeMs: 0, starts: 0, drops: 0, waits: 0 };

  /** Drop everything: the next frame draws the view whole. */
  clear(): void {
    this.shown = null;
    this.next = null;
    this.dirty = [];
  }

  /** The thing `id` was drawn at `box` (CSS px of the view being drawn): the caller's `DrawArea` says so for each thing it draws. */
  record(id: string, box: Rect): void {
    this.target?.boxes.set(id, box);
  }

  /** Things changed: draw again where they were and where they are now (`now`, CSS px of the view). null: everything. */
  changed(ids: Iterable<string> | null, now: (id: string) => Rect | null, cam: Camera, vp: Viewport): void {
    if (this.next) this.stats.drops++;
    this.next = null; // (a picture begun before the change would show it as it was)
    const s = this.shown;
    if (this.dirty === "all" || !s) return;
    if (ids === null || s.z !== cam.zi + cam.zf) return void (this.dirty = "all");
    // (the view may have moved since the picture was last laid down: where things are now, in the picture's own place)
    const at = worldToScreen(cam, vp, s.origin);
    for (const id of ids) {
      const was = s.boxes.get(id);
      if (was) this.dirty.push(was);
      const is = now(id);
      if (is) this.dirty.push(moved(is, -at.x, -at.y));
      if (this.dirty.length > MAX_AREAS) return void (this.dirty = "all");
    }
  }

  /** Pictures that were not ready are now: a picture that showed one is drawn again, a band at a time, over the one shown. */
  refresh(): void {
    const s = this.shown;
    if (s?.pending && !this.next) this.next = makeShot(s.view, s.frameId, s.dpr, { width: s.w, height: s.h }, s.cam);
  }

  /** The zooms of the picture shown and of the one being drawn, and the last zoom laid down (for the debug panel and tests). */
  get zooms(): { shown: number | null; next: number | null; last: number; frame: number | null } {
    return { shown: this.shown?.z ?? null, next: this.next?.z ?? null, last: this.lastZ, frame: this.shown?.frameId ?? null };
  }

  /** A new picture is being drawn: another frame is wanted. */
  get busy(): boolean {
    return this.next !== null || this.waiting;
  }

  /**
   * The things of the view onto `into` (any transform), from the kept picture. `draw` draws an area; `still`: the view has rested, so a
   * pan by part of a pixel or a picture that was not ready is made exact now.
   */
  draw(into: CanvasRenderingContext2D, view: V, cam: Camera, frameId: number, vp: Viewport, dpr: number, draw: DrawArea<V>, weigh: WeighArea<V>, still: boolean): void {
    const t0 = performance.now();
    this.weigh = weigh;
    this.drawIn(into, view, cam, frameId, vp, dpr, draw, still);
    this.stats.longestDrawMs = Math.max(this.stats.longestDrawMs, performance.now() - t0);
  }

  private weigh: WeighArea<V> = () => 0;

  private drawIn(into: CanvasRenderingContext2D, view: V, cam: Camera, frameId: number, vp: Viewport, dpr: number, draw: DrawArea<V>, still: boolean): void {
    const z = cam.zi + cam.zf;
    const now = performance.now();
    if (z !== this.lastZ) (this.lastZ = z), (this.zoomAt = now);
    this.waiting = false;
    let s = this.shown;
    if (s && s.frameId === frameId && s.dpr === dpr && s.w === vp.width && s.h === vp.height && s.z === z) {
      s.view = view; // (its strips and areas are drawn for the view as it is: a part of a pixel off until the view rests)
      // A pan: the picture moves by whole device pixels and the strips it uncovers are drawn; what is left of a pixel is made exact at rest.
      const at = worldToScreen(cam, vp, s.origin);
      const dx = Math.round(at.x * dpr), dy = Math.round(at.y * dpr);
      if (dx || dy) {
        if (Math.abs(dx) >= s.canvas.width / 2 || Math.abs(dy) >= s.canvas.height / 2) this.dirty = "all";
        else this.shift(s, dx, dy, draw);
      }
      if (this.dirty === "all") this.whole(s, cam, vp, draw);
      else if (this.dirty.length) {
        const parts = this.dirty;
        this.dirty = [];
        if (parts.reduce((a, r) => a + area(r), 0) > MAX_SHARE * vp.width * vp.height) this.whole(s, cam, vp, draw);
        else for (const r of parts) this.paint(s, r, draw), this.stats.parts++;
      }
      const rest = worldToScreen(cam, vp, s.origin);
      if (still && !this.next && (s.pending || Math.abs(rest.x) > 1e-3 || Math.abs(rest.y) > 1e-3)) (this.next = makeShot(view, frameId, dpr, vp, cam)), this.stats.starts++;
    } else if (s && s.frameId === frameId && s.dpr === dpr) {
      // Another zoom or size: the kept picture scaled (soft, as FigCraft's zoom preview, at any distance) until the zoom holds still, then the
      // new one is drawn a band at a time. A picture begun for another zoom is dropped: the newest view wins, as FigCraft's newest request.
      if (this.next && (this.next.z !== z || this.next.w !== vp.width || this.next.h !== vp.height)) this.next = null;
      if (!this.next) {
        if (now - this.zoomAt < SETTLE_MS) (this.waiting = true), this.stats.waits++;
        else (this.next = makeShot(view, frameId, dpr, vp, cam)), this.stats.starts++;
      }
    } else {
      // Nothing to show scaled (the first frame, another frame of the canvas, a jump of many levels): drawn whole at once.
      this.clear();
      this.shown = s = makeShot(view, frameId, dpr, vp, cam);
      this.whole(s, cam, vp, draw);
    }
    // (the bands first, then the newest picture is laid down: one whole in this frame shows in this frame, never only in a next one that may not come)
    this.step(draw);
    s = this.shown!;
    const at = worldToScreen(cam, vp, s.origin);
    this.lay(into, s, at.x, at.y, 2 ** (z - s.z));
  }

  /** Lay the picture down, its top-left at (x, y) CSS px, `k` times its size. */
  private lay(into: CanvasRenderingContext2D, s: Shot<V>, x: number, y: number, k: number): void {
    const px = x * s.dpr, py = y * s.dpr;
    into.save();
    into.setTransform(1, 0, 0, 1, 0, 0);
    into.imageSmoothingEnabled = k !== 1 || Math.abs(px - Math.round(px)) > 1e-3 || Math.abs(py - Math.round(py)) > 1e-3;
    into.drawImage(s.canvas, px, py, s.canvas.width * k, s.canvas.height * k);
    into.restore();
  }

  /** Move the picture by (dx, dy) device px and draw the strips it uncovered. */
  private shift(s: Shot<V>, dx: number, dy: number, draw: DrawArea<V>): void {
    const c = s.ctx;
    c.save();
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.globalCompositeOperation = "copy";
    c.drawImage(s.canvas, dx, dy); // (a canvas drawn onto itself is read whole first)
    c.restore();
    const ox = dx / s.dpr, oy = dy / s.dpr, vp = { width: s.w, height: s.h };
    s.origin = screenToWorld(s.cam, vp, { x: -ox, y: -oy });
    s.cam = { ...s.cam, center: screenToWorld(s.cam, vp, { x: s.w / 2 - ox, y: s.h / 2 - oy }) };
    for (const [id, b] of s.boxes) s.boxes.set(id, moved(b, ox, oy));
    if (this.dirty !== "all") this.dirty = this.dirty.map((b) => moved(b, ox, oy));
    // (the strips, a pixel wider so their edges join the moved part)
    if (ox > 0) this.paint(s, { minX: 0, minY: 0, maxX: ox + 1, maxY: s.h }, draw);
    if (ox < 0) this.paint(s, { minX: s.w + ox - 1, minY: 0, maxX: s.w, maxY: s.h }, draw);
    if (oy > 0) this.paint(s, { minX: 0, minY: 0, maxX: s.w, maxY: oy + 1 }, draw);
    if (oy < 0) this.paint(s, { minX: 0, minY: s.h + oy - 1, maxX: s.w, maxY: s.h }, draw);
    this.stats.parts++;
  }

  /** Draw area `r` (CSS px) of the picture again: cleared, then everything that reaches it, cut to it. */
  private paint(s: Shot<V>, r: Rect, draw: DrawArea<V>): void {
    const x0 = Math.max(0, Math.floor(r.minX * s.dpr) - 1), y0 = Math.max(0, Math.floor(r.minY * s.dpr) - 1);
    const x1 = Math.min(s.canvas.width, Math.ceil(r.maxX * s.dpr) + 1), y1 = Math.min(s.canvas.height, Math.ceil(r.maxY * s.dpr) + 1);
    if (x1 <= x0 || y1 <= y0) return;
    const c = s.ctx;
    c.save();
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.clearRect(x0, y0, x1 - x0, y1 - y0);
    c.beginPath();
    c.rect(x0, y0, x1 - x0, y1 - y0);
    c.clip();
    c.setTransform(s.dpr, 0, 0, s.dpr, 0, 0);
    this.target = s;
    if (draw(c, { minX: x0 / s.dpr, minY: y0 / s.dpr, maxX: x1 / s.dpr, maxY: y1 / s.dpr }, s.view)) s.pending = true;
    this.target = null;
    c.restore();
  }

  /** The whole picture drawn again now, for the view as it is. */
  private whole(s: Shot<V>, cam: Camera, vp: Viewport, draw: DrawArea<V>): void {
    this.dirty = [];
    s.pending = false;
    s.boxes.clear();
    s.cam = cam;
    s.origin = screenToWorld(cam, vp, { x: 0, y: 0 });
    const t0 = performance.now();
    this.paint(s, { minX: 0, minY: 0, maxX: s.w, maxY: s.h }, draw);
    this.stats.whole++;
    this.stats.longestWholeMs = Math.max(this.stats.longestWholeMs, performance.now() - t0);
  }

  /** Draw bands of the new picture within this frame's time; when it is whole it becomes the kept one. */
  private step(draw: DrawArea<V>): void {
    const n = this.next;
    if (!n) return;
    const t0 = performance.now();
    // (a band is begun only when the last one's time still fits: at least one a frame, so the picture always gets drawn)
    for (let first = true; n.row < n.canvas.height && (first || performance.now() - t0 + this.bandMs < BAND_BUDGET_MS); first = false) {
      const b0 = performance.now();
      // (a band holds about a third of the frame's budget of things, counted by the index: a crowded row gets a thin band)
      const band = (rows: number): Rect => ({ minX: 0, minY: n.row / n.dpr, maxX: n.w, maxY: (n.row + rows) / n.dpr });
      const fewest = Math.min(n.canvas.height - n.row, Math.ceil(n.canvas.height / MAX_BANDS));
      let rows = Math.min(Math.max(MAX_BAND_ROWS, fewest), n.canvas.height - n.row);
      let things = this.weigh(band(rows), n.view);
      while (rows > fewest && things * this.msPerThing > BAND_BUDGET_MS / 3) things = this.weigh(band((rows = Math.max(fewest, rows >> 1))), n.view);
      this.paint(n, band(rows), draw);
      n.row += rows;
      this.stats.bands++;
      this.bandMs = performance.now() - b0;
      this.stats.longestBandMs = Math.max(this.stats.longestBandMs, this.bandMs);
      if (things > 20) this.msPerThing = 0.7 * this.msPerThing + 0.3 * (this.bandMs / things);
    }
    if (n.row < n.canvas.height) return;
    this.shown = n;
    this.next = null;
    this.dirty = [];
    this.stats.swaps++;
  }
}
