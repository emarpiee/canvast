// The kept picture of the view (FigCraft's retained rendering, crates/render/src/retained.rs): the canvas's things are drawn once into a picture
// of the view and kept; the next frame re-draws only what changed. A pan moves the picture by whole device pixels and draws the strips it
// uncovers; an edit draws again the areas where the changed things were and are; any other change (a zoom, another frame, a new size) shows
// the kept picture scaled while a new one is drawn a band at a time over the next frames (FigCraft's browser `Steps`), then swaps it in.
// The picture stays on the graphics chip: laid down, moved or scaled there with no upload; FigCraft's is drawn by the processor and sent up,
// which a browser's canvas does slowly.
// While a zoom moves, quick previews are drawn as FigCraft's are (crates/ui-egui/src/canvas/render_worker.rs, PREVIEW_FACTOR): the view at a
// quarter of the resolution each way, a band at a time, only when no picture kept is as sharp as one; what is round the view comes from the
// surround, drawn while the view rests. Pictures are laid sharpest first, each softer one only where the sharper ones do not reach.
import type { Camera, Viewport, WorldPoint } from "../core/camera";
import { screenToWorld, worldToScreen } from "../core/camera";
import * as D from "../core/dyadic";
import { GREEK_PX } from "./draw-text";
import { whileMoving } from "./adjust-shape";
import { laySheet, type SheetPicture } from "./sheet-pictures";

export interface Rect { minX: number; minY: number; maxX: number; maxY: number }

/** Draws what reaches `area` (CSS px of the view drawn) onto `c`, already cut to it; true when a picture in it was not ready (drawn again later). */
export type DrawArea<V> = (c: CanvasRenderingContext2D, area: Rect, view: V, at: Drawn) => boolean;
/** About how many things reach `area` (the index's count, nothing projected): how a band is sized. */
export type WeighArea<V> = (area: Rect, view: V, at: Drawn) => number;
/**
 * A band drawn over as many frames as it needs (its things in order, some each frame): `list` projects what reaches an area (and says where each
 * thing is, as `DrawArea`); `draw` draws things `from` to `to` of it; `end` moves a cut forward so it never falls between a sheet drawn as one
 * picture with what is on it.
 */
export interface Chunks<V, L> {
  list(area: Rect, view: V, at: Drawn): L;
  size(list: L): number;
  draw(c: CanvasRenderingContext2D, list: L, from: number, to: number, at: Drawn): boolean;
  end(list: L, at: number): number;
}

/** How a picture is drawn: the viewport its things are projected into (centred on the view's centre: a preview's is twice the view each way)
 * and its device pixels per CSS px (a preview's a quarter of the screen's). */
export interface Drawn { vp: Viewport; px: number; /** These things only (a sheet's own picture). */ only?: ReadonlySet<string> | undefined }

/** A picture and the view it shows. */
interface Shot<V> {
  /** The view it is drawn for (the caller's: what its `DrawArea` projects with). */
  view: V;
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  frameId: number;
  dpr: number;
  /** Its device pixels per CSS px: the screen's, a quarter of that for a preview. */
  px: number;
  /** Its size (CSS px): the view's, twice it each way for a preview. */
  w: number;
  h: number;
  /** Its zoom (log2), the world point at its top-left corner, and its camera (moved with it on a pan). */
  z: number;
  origin: WorldPoint;
  cam: Camera;
  /** Boxes (CSS px of this picture) of the things drawn in it, and what each was on (its sheet), for an edit's areas. */
  boxes: Map<string, Rect>;
  parents: Map<string, string>;
  /** A picture in it was not ready when drawn: it is drawn again once the view rests. */
  pending: boolean;
  /** Some kept blur was laid to the nearest pixel in a strip: made exactly at rest. */
  near?: boolean;
  /** The first row (device px) not drawn yet, while it is being drawn a band at a time; the band begun (its rows, its things and how many
   * are drawn) when it is drawn over several frames. */
  row: number;
  band: { rows: number; list: unknown; size: number; done: number; rect: Rect } | null;
  /** Areas changed while it was being drawn: drawn again once it is whole and shown. (Of a surround: before it is laid again.) */
  later: Rect[] | "all";
  /** The canvas changed since it was drawn (a surround: kept, soft, until drawn again at rest). */
  stale: boolean;
  /** When it was begun (ms): how long a preview takes, for how far ahead of a zoom the next is drawn. */
  begun: number;
  /** Things far coarser than its view, drawn as their colour over all of it (render/coarse.ts): right at its own zoom and closer; once
   * shrunk by a zoom out, a flat box wherever such a thing is no longer that coarse (a glow it was drawn deep inside). */
  flat: Set<string>;
  /** Its smallest text drawn in letters, not bars (render/draw-text.ts `lettersDrawn`, CSS px at its own zoom): shrunk past GREEK_PX, it shows
   * letters where the view shows bars, and is laid last, as a flat one is (they came and went mid-zoom). */
  letters: number;
  /** Only these things are drawn in it. */
  only?: ReadonlySet<string>;
}

/** Changed areas past this many, or covering more than this share of the view, draw the view again whole. */
const MAX_AREAS = 24;
/** More things changed than this: the view is drawn again whole, without looking where each is. */
const MAX_CHANGED = 400;
const MAX_SHARE = 0.5;
/** Time a frame gives a new picture's bands (ms): the rest of the frame is the app's. */
const BAND_BUDGET_MS = 8;
/** ... and once the view rests (FigCraft's STEP_MS): nothing moves then, and a full canvas's sharp picture came in a second at 8 ms a frame. */
const REST_BUDGET_MS = 24;
/** ... and for a picture a drag waits for: most of a frame that has little else to draw. */
const HURRY_BUDGET_MS = 12;
/** The same for the first picture of a canvas, while nothing of it is shown. */
const HOLD_BUDGET_MS = 60;
/** A zoom's new picture is begun once the zoom has held still this long (FigCraft's SETTLE_MS): one begun between wheel steps held the zoom up. */
const SETTLE_MS = 120;
/** What drawing one thing costs at first (ms), until bands measure it. */
const FIRST_MS_PER_THING = 0.015;
/** The most device rows in one band, and the most bands a picture is cut into (FigCraft's MAX_BANDS): each band draws again every big thing
 * that crosses it (a sheet with adjustments, a picture), so thin bands cost more in all than the picture drawn whole. */
const MAX_BAND_ROWS = 512;
const MAX_BANDS = 8;
/** A preview has this many times fewer pixels each way (FigCraft's PREVIEW_FACTOR); it shows the view only (FigCraft's coarse_view). */
const PREVIEW_FACTOR = 4;
/** Share of the view bare (no picture kept reaches it) past which a preview is made, and given more time a frame. */
const BARE_FINISH = 5 / 256;
/** Fewest device rows in a preview's band: its cost is in its things, counted by the index, so its bands may be thin (its big things are small). */
const PREVIEW_MIN_ROWS = 4;
/** The pictures of what is round the view (FigCraft's `Surround`): the view drawn this many levels out (the first four views wide at a
 * quarter of the resolution, as FigCraft's), made in frames with time to spare while the view rests, laid only where the sharper pictures do
 * not reach (a farther one is as sharp as the view once the zoom is out that far): a fast zoom out of many levels shows them at once. */
const SURROUND_LEVELS = [2, 4, 6, 8];
/** The surround that is all of the canvas at once, whatever the view: past the others, a zoom out of any length lands on it, never on bare paper. */
const ALL = Infinity;
/** A picture enlarged more than this is too coarse to show. */
const MAX_ENLARGE = 4096;
/** A picture whose edge is further off than this (CSS px) is not carried into another frame: no number places it well. */
const MAX_FAR = 2 ** 40;
/** How many pictures let go are kept to be drawn into again: a new one for each stop of a zoom, left to the browser to clear away, filled a modest
 * chip's memory. */
const MAX_SPARE = 3;
/** The chip is behind when the time between two frames that draw, less the app's own share of it, is over SLOW_MS: the bands then take less of
 * each frame, down to MIN_PACE, until it is under FAST_MS. (The time a band takes here is only to ask the chip for it.) */
const SLOW_MS = 40, FAST_MS = 22, MIN_PACE = 0.25;

/** The view and its camera `dz` levels from the view as it is, or of the whole canvas (-Infinity); null: too far off to show with it. */
export type ViewAt<V> = (dz: number) => { view: V; cam: Camera } | null;

/**
 * One of the sheets (or loose things) of a canvas with many effects (render/sheet-pictures.ts). `rect`: where it is now (CSS px of the view; null:
 * too far off to say). `at`: the view that shows it, of `size` CSS px; `made`: its picture, drawn so, and its longer side there.
 */
export interface Part<V> { readonly ids: ReadonlySet<string>; readonly size: Viewport; readonly picture: SheetPicture | null; rect(): Rect | null; at(): { view: V; cam: Camera; long: number } | null; made(canvas: HTMLCanvasElement, long: number, pending: boolean): void }
/** Such a canvas, back to front (null: not one), and whether its effects are in view, so that a pan's strips are laid from its pictures too. */
export interface Parts<V> { readonly list: readonly Part<V>[]; readonly strips: boolean }
/** The pictures of the sheets in view, back to front, how soft the softest is laid (1: sharp), and whether every one in view has its. */
interface Laid { items: { p: SheetPicture; r: Rect }[]; soft: number; complete: boolean }

const area = (r: Rect): number => Math.max(0, r.maxX - r.minX) * Math.max(0, r.maxY - r.minY);
const moved = (b: Rect, x: number, y: number): Rect => ({ minX: b.minX + x, minY: b.minY + y, maxX: b.maxX + x, maxY: b.maxY + y });

/** A picture of the view (`preview`: soft, and as much again round it). */
function makeShot<V>(spare: HTMLCanvasElement[], view: V, frameId: number, dpr: number, vp: Viewport, cam: Camera, preview = false): Shot<V> {
  const px = preview ? dpr / PREVIEW_FACTOR : dpr;
  const w = vp.width, h = vp.height;
  const cw = Math.max(1, Math.round(w * px)), ch = Math.max(1, Math.round(h * px));
  const i = spare.findIndex((c) => c.width === cw && c.height === ch);
  const canvas = i >= 0 ? spare.splice(i, 1)[0]! : document.createElement("canvas");
  canvas.width = cw; // (also clears one drawn into before)
  canvas.height = ch;
  // (on the graphics chip, as the canvas it is laid on: a pan copies it within the chip and only the strips are drawn. Drawn by the processor,
  // the whole picture went up to the chip on every frame: 40 ms a frame on a modest chip)
  const ctx = canvas.getContext("2d")!;
  return { view, canvas, ctx, frameId, dpr, px, w, h, z: cam.zi + cam.zf, origin: screenToWorld(cam, vp, { x: 0, y: 0 }), cam, boxes: new Map(), parents: new Map(), pending: false, row: 0, band: null, later: [], stale: false, begun: performance.now(), flat: new Set(), letters: Infinity };
}

/**
 * The areas (CSS px of picture `s`) where the things `ids` were and are now (`now`, CSS px of the view), and the sheets they were and are on,
 * whole (FigCraft's areas of a change's ancestors, retained.rs: a sheet's auto layout moves the others when one leaves it). "all": too many,
 * or the picture is at another zoom.
 */
function areasOf<V>(s: Shot<V>, ids: readonly string[] | null, now: (id: string) => Rect | null, parentOf: (id: string) => string | undefined, cam: Camera, vp: Viewport): Rect[] | "all" {
  if (ids === null || ids.length > MAX_CHANGED || s.z !== cam.zi + cam.zf) return "all";
  // (the view may have moved since the picture was last laid down: where things are now, in the picture's own place)
  const at = worldToScreen(cam, vp, s.origin);
  const out: Rect[] = [];
  const seen = new Set<string>();
  const add = (id: string): void => {
    if (seen.has(id)) return;
    seen.add(id);
    const was = s.boxes.get(id);
    if (was) out.push(was);
    const is = now(id);
    if (is) out.push(moved(is, -at.x, -at.y));
  };
  for (const id of ids) {
    add(id);
    for (let p = s.parents.get(id), n = 0; p !== undefined && n < 32; p = s.parents.get(p), n++) add(p);
    for (let p = parentOf(id), n = 0; p !== undefined && n < 32; p = parentOf(p), n++) add(p);
  }
  return joined(out);
}

/** The areas, or the one that holds them all when they are many (a board's things, the steps of a drag). */
const joined = (list: Rect[]): Rect[] => (list.length > MAX_AREAS ? [list.reduce((a, b) => ({ minX: Math.min(a.minX, b.minX), minY: Math.min(a.minY, b.minY), maxX: Math.max(a.maxX, b.maxX), maxY: Math.max(a.maxY, b.maxY) }))] : list);

export class RetainedView<V> {
  private shown: Shot<V> | null = null;
  /** A new picture being drawn a band at a time. */
  private next: Shot<V> | null = null;
  /** While a zoom moves: the last whole preview, and the one being drawn. */
  private preview: Shot<V> | null = null;
  private previewNext: Shot<V> | null = null;
  /** What is round the view, by level out, and the one being drawn. */
  private surrounds = new Map<number, Shot<V>>();
  private surroundNext: { level: number; shot: Shot<V>; part?: Part<V>; long?: number } | null = null;
  /** The canvas as pictures of its sheets, and those of the view as it is. */
  private parts: Parts<V> | null = null;
  private laid: Laid | null = null;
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
  /** How fast the zoom moves (levels per ms, smoothed) and how long a preview takes to draw (ms): a zoom out's preview is drawn as far out as
   * the zoom will be once it is done, or it came smaller than the view and left its edges bare. */
  private zoomSpeed = 0;
  /** The last zoom step (levels): a wheel's notch jumps at once, so a preview a notch behind left a ring bare until the next. */
  private zoomStep = 0;
  private previewMs = 50;
  /** The frame of the canvas last laid down: on a move into another frame the pictures kept are carried over. */
  private lastFrame = NaN;
  /** The view as it is, expressed in frame `id` of the canvas (null: not the frame last laid down, or too far). */
  private camIn: (id: number) => Camera | null = () => null;
  /** Whether thing `id` is far coarser than the view as it is (drawn as its colour over it). */
  private coarseNow: (id: string) => boolean = () => true;
  /** Frames drawn whole, strips and areas drawn, bands drawn (for the debug panel and tests). */
  readonly stats = { whole: 0, parts: 0, bands: 0, swaps: 0, longestBandMs: 0, longestDrawMs: 0, longestWholeMs: 0, starts: 0, drops: 0, waits: 0, previews: 0, surrounds: 0, bare: 0, bareFrames: 0, bareSum: 0, laid: 0, bareNow: 0, listMs: 0, drawMs: 0, drawnThings: 0 };

  /** How many times the picture shown was made anew, whole (a drag's own picture stays over it until it is). */
  made = 0;
  private wanted = false;
  /** The one being drawn is wanted soon. */
  private hurry = false;

  /** Drop everything: the next frame draws the view whole. */
  clear(): void {
    this.shown = this.drop(this.shown);
    this.next = this.drop(this.next);
    this.preview = this.drop(this.preview);
    this.previewNext = this.drop(this.previewNext);
    this.dropSurrounds();
    this.dirty = [];
  }

  /** The last frame was drawn from here (not directly, as with a blend mode in view). */
  used = false;
  /** The view is shown sharp, as it is: nothing of it is left to draw (what is round it may be; tests read pixels then). */
  get settled(): boolean {
    return !this.used || (!this.wanted && !this.next && !this.previewNext && !!this.shown && this.shown.z === this.lastZ && this.dirty !== "all" && !this.dirty.length);
  }

  /** Whether a picture shown, or being drawn, has any of these things in it. */
  holdsAny(ids: Iterable<string>): boolean {
    for (const id of ids) if (this.shown?.boxes.has(id) || this.next?.boxes.has(id)) return true;
    return false;
  }

  /** How many things the picture shown holds. */
  get count(): number {
    return this.shown?.boxes.size ?? 0;
  }

  /** What is held now: how many pictures, and their bytes (those let go and kept to draw into, too). */
  memory(): { pictures: number; bytes: number } {
    const held = [this.shown, this.next, this.preview, this.previewNext, ...this.surrounds.values(), this.surroundNext?.shot].flatMap((s) => (s ? [s.canvas] : []));
    return { pictures: held.length, bytes: [...held, ...this.spare].reduce((n, c) => n + c.width * c.height * 4, 0) };
  }

  /** Pictures let go, to be drawn into again. */
  private spare: HTMLCanvasElement[] = [];
  /** Let a picture go (null, for the place it was in). */
  private drop(s: Shot<V> | null): null {
    if (!s) return null;
    if (this.spare.length < MAX_SPARE) this.spare.push(s.canvas);
    else s.canvas.width = s.canvas.height = 0; // (its memory on the chip given back now)
    return null;
  }
  private dropSurrounds(): void {
    for (const s of this.surrounds.values()) this.drop(s);
    this.surrounds.clear();
    this.dropSurroundNext();
  }
  private dropSurroundNext(): void {
    this.drop(this.surroundNext?.shot ?? null);
    this.surroundNext = null;
  }

  /** What is being drawn holds thing `id`, far coarser than the view, drawn as its colour over the whole view. */
  cover(id: string): void {
    this.target?.flat.add(id);
  }

  /** What is being drawn holds text drawn in letters, its biggest `px` (CSS px of the view being drawn). */
  letters(px: number): void {
    if (this.target) this.target.letters = Math.min(this.target.letters, px);
  }

  /** The thing `id` was drawn at `box` (CSS px of the view being drawn): the caller's `DrawArea` says so for each thing it draws. */
  record(id: string, box: Rect, parent?: string): void {
    this.target?.boxes.set(id, box);
    if (parent !== undefined) this.target?.parents.set(id, parent);
  }

  /**
   * Things changed: draw again where they were and where they are now (`now`, CSS px of the view), and the sheets they were and are on, whole
   * (FigCraft's areas of a change's ancestors, retained.rs: a sheet's auto layout moves the others when one leaves it). null: everything.
   */
  changed(ids: Iterable<string> | null, now: (id: string) => Rect | null, cam: Camera, vp: Viewport, parentOf: (id: string) => string | undefined = () => undefined, /** The shown picture is made anew (`renew`), not its areas. */ renewed = false): void {
    this.preview = this.drop(this.preview);
    this.previewNext = this.drop(this.previewNext); // (soft and quick: begun again from the document as it is)
    // (kept, as FigCraft keeps its last surround until the next is done: drawn again once the view rests; dropped, a zoom out showed nothing.
    // Everything changed: dropped, never a picture of what is no longer there)
    if (ids === null) this.dropSurrounds();
    this.dropSurroundNext();
    const list = ids === null ? null : [...ids];
    if (list) this.soften(list, now, cam, vp);
    if (renewed) {
      this.next = this.drop(this.next); // (it was drawn from what was)
      this.wanted = true;
      return;
    }
    // (the shown picture's areas are drawn on the next frame; a picture being drawn keeps its bands and has its areas drawn once it is whole:
    // begun again on each change, it never came while something kept changing, a panel or a save)
    const s = this.shown;
    if (s && this.dirty !== "all") {
      const a = areasOf(s, list, now, parentOf, cam, vp);
      this.dirty = a === "all" ? "all" : joined([...this.dirty, ...a]);
    }
    const n = this.next;
    if (n && n.later !== "all") {
      const a = areasOf(n, list, now, parentOf, cam, vp);
      const later = a === "all" ? null : joined([...n.later, ...a]);
      if (!later) (this.next = this.drop(n)), this.stats.drops++;
      else n.later = later;
    }
  }

  /** What is round the view, out of date: drawn again at rest, and where the things were and are before it is laid again (a thing moved showed where it had been). */
  private soften(ids: readonly string[], now: (id: string) => Rect | null, cam: Camera, vp: Viewport): void {
    const z = cam.zi + cam.zf, places = new Map<string, Rect | null>();
    for (const r of this.surrounds.values()) {
      r.stale = true;
      const at = r.frameId === this.lastFrame ? worldToScreen(cam, vp, r.origin) : null, k = 2 ** (r.z - z);
      const areas: Rect[] = [];
      for (const id of ids) {
        const was = r.boxes.get(id);
        if (was) areas.push(was);
        r.boxes.delete(id);
        if (!at || ids.length > MAX_CHANGED) continue;
        if (!places.has(id)) places.set(id, now(id));
        const is = places.get(id);
        if (is) areas.push({ minX: (is.minX - at.x) * k, minY: (is.minY - at.y) * k, maxX: (is.maxX - at.x) * k, maxY: (is.maxY - at.y) * k });
      }
      if (r.later !== "all") r.later = joined([...r.later, ...areas]);
    }
  }
  private isSurround(s: Shot<V>): boolean {
    for (const r of this.surrounds.values()) if (r === s) return true;
    return false;
  }

  /** Pictures that were not ready are now: a picture that showed one is drawn again, a band at a time, over the one shown. */
  refresh(): void {
    this.tried = new WeakSet();
    const s = this.shown;
    if (s?.pending && !this.next) this.next = makeShot(this.spare, s.view, s.frameId, s.dpr, { width: s.w, height: s.h }, s.cam);
    if (this.preview?.pending) this.preview = this.drop(this.preview);
  }

  /** The zooms of the picture shown and of the one being drawn, and the last zoom laid down (for the debug panel and tests). */
  get zooms(): { shown: number | null; next: number | null; last: number; frame: number | null; preview: number | null; surrounds: number[]; speed: number; previewMs: number } {
    return { shown: this.shown?.z ?? null, next: this.next?.z ?? null, last: this.lastZ, frame: this.shown?.frameId ?? null, preview: this.preview?.z ?? null, surrounds: [...this.surrounds.values()].map((r) => r.z), speed: this.zoomSpeed, previewMs: this.previewMs };
  }

  /** The pictures laid on the last frame (tests). */
  laidNow: { kind: string; rect: number[]; soft: number; flat: number }[] = [];

  /** A new picture is being drawn: another frame is wanted. */
  get busy(): boolean {
    return this.next !== null || this.previewNext !== null || this.surroundNext !== null || this.waiting;
  }

  /**
   * The things of the view onto `into` (any transform), from the kept picture. `draw` draws an area; `still`: the view has rested, so a
   * pan by part of a pixel or a picture that was not ready is made exact now.
   */
  draw(into: CanvasRenderingContext2D, view: V, cam: Camera, frameId: number, vp: Viewport, dpr: number, draw: DrawArea<V>, weigh: WeighArea<V>, chunks: Chunks<V, unknown>, viewAt: ViewAt<V>, camIn: (id: number) => Camera | null, coarseNow: (id: string) => boolean, still: boolean, parts: Parts<V> | null = null, /** With nothing to show, the first picture is drawn over some frames, nothing of it laid until it is whole (`held`). */ hold = false): void {
    this.held = false;
    const t0 = performance.now();
    if (this.wasBusy) {
      const behind = t0 - this.drawnAt - this.drawnMs;
      if (behind > SLOW_MS) this.pace = Math.max(MIN_PACE, this.pace * 0.6);
      else if (behind < FAST_MS) this.pace = Math.min(1, this.pace * 1.3);
    }
    this.camIn = camIn;
    this.coarseNow = coarseNow;
    this.weigh = weigh;
    this.chunks = chunks;
    this.parts = parts;
    if (parts && this.surrounds.size) this.dropSurrounds(); // (the sheets' pictures are all that is round the view)
    this.laid = parts && this.sheets(parts, vp, dpr);
    this.viewAt = viewAt;
    this.drawIn(into, view, cam, frameId, vp, dpr, draw, still, hold);
    this.drawnAt = t0;
    this.drawnMs = performance.now() - t0;
    this.wasBusy = this.busy;
    this.stats.longestDrawMs = Math.max(this.stats.longestDrawMs, this.drawnMs);
  }

  /** The last frame laid nothing: its first picture is still being drawn. */
  held = false;

  /** When the last frame was drawn, how long it took here, whether it drew some of a picture; and the share of their time the bands get. */
  private drawnAt = 0;
  private drawnMs = 0;
  private wasBusy = false;
  /** Where the view was on the last frame, and when it last moved. */
  private lastCam: { z: number; x: D.Dyadic; y: D.Dyadic } | null = null;
  private movedAt = 0;
  private pace = 1;

  private weigh: WeighArea<V> = () => 0;
  private viewAt: ViewAt<V> = () => null;
  private chunks: Chunks<V, unknown> | null = null;

  private drawIn(into: CanvasRenderingContext2D, view: V, cam: Camera, frameId: number, vp: Viewport, dpr: number, draw: DrawArea<V>, still: boolean, hold: boolean): void {
    const z = cam.zi + cam.zf;
    const now = performance.now();
    if (this.shown && frameId !== this.lastFrame) this.rebase(frameId, cam, vp, z);
    if (z !== this.lastZ) {
      const v = Number.isNaN(this.lastZ) || now - this.zoomAt > SETTLE_MS ? 0 : (z - this.lastZ) / Math.max(1, now - this.zoomAt);
      this.zoomSpeed = 0.5 * this.zoomSpeed + 0.5 * v;
      this.zoomStep = Number.isNaN(this.lastZ) ? 0 : z - this.lastZ;
      (this.lastZ = z), (this.zoomAt = now);
    }
    if (frameId !== this.lastFrame || z !== this.lastCam?.z || !D.equals(cam.center.x, this.lastCam.x) || !D.equals(cam.center.y, this.lastCam.y)) (this.lastCam = { z, x: cam.center.x, y: cam.center.y }), (this.movedAt = now);
    this.lastFrame = frameId;
    this.waiting = false;
    const sheets = this.laid;
    // (every sheet in view has its picture: the view is never waited for, nor shown as it was. Nothing sharp of it as it is now, after a copy of
    // everything or on a canvas just opened: they are laid until the sharp one is drawn)
    if (sheets?.complete && (!this.shown || this.shown.frameId !== frameId || this.dirty === "all")) (this.shown = this.drop(this.shown)), (this.dirty = []);
    let s = this.shown;
    if (s && s.frameId === frameId && s.dpr === dpr && s.w === vp.width && s.h === vp.height && s.z === z) {
      this.follow(s, view, cam, vp, dpr, draw, still);
      if (this.dirty === "all") this.whole(s, cam, vp, draw);
      else if (this.dirty.length) {
        const parts = this.dirty;
        this.dirty = [];
        if (parts.reduce((a, r) => a + area(r), 0) > MAX_SHARE * vp.width * vp.height) this.whole(s, cam, vp, draw);
        else for (const r of parts) this.paint(s, r, draw), this.stats.parts++;
      }
      if (this.wanted) (this.next = this.drop(this.next)), (this.next = makeShot(this.spare, view, frameId, dpr, vp, cam)), this.stats.starts++;
      const rest = worldToScreen(cam, vp, s.origin);
      if (still && !this.next && (s.pending || s.near || Math.abs(rest.x) > 1e-3 || Math.abs(rest.y) > 1e-3)) (this.next = makeShot(this.spare, view, frameId, dpr, vp, cam)), this.stats.starts++;
    } else if ((s && s.frameId === frameId) || sheets?.complete) {
      // Another zoom or size: the kept picture scaled (soft, as FigCraft's zoom preview, at any distance) until the zoom holds still, then the
      // new one is drawn a band at a time. A picture begun for another zoom is dropped: the newest view wins, as FigCraft's newest request.
      if (this.next && (this.next.z !== z || this.next.frameId !== frameId || this.next.w !== vp.width || this.next.h !== vp.height || this.next.dpr !== dpr)) this.next = this.drop(this.next);
      const moving = now - this.zoomAt < SETTLE_MS;
      if (!this.next) {
        if (moving) (this.waiting = true), this.stats.waits++;
        else (this.next = makeShot(this.spare, view, frameId, dpr, vp, cam)), this.stats.starts++;
      }
      // (while it moves, a preview of the view as it is now; one begun is finished first, so one always comes: the newest view is the next one's)
      // (FigCraft's kept_image_is_as_sharp_as_a_preview: none while a picture kept covers the view no softer than a preview would be)
      const kept = this.kept(frameId, z);
      const covered = kept.some((x) => this.soft(x, z, dpr) <= PREVIEW_FACTOR && this.covers(x, cam, vp, z, 0)) || (!!sheets?.complete && sheets.soft <= PREVIEW_FACTOR);
      // (once the zoom stops, the sharp picture has the frames: a preview costs as much a thing, and drawn first it held the sharp one up.
      // Unless part of the view is bare: then a preview of it, whole at once, before the sharp one's bands)
      const bare = !covered && this.roughShare(frameId, cam, vp, z, dpr) > BARE_FINISH;
      if (covered || (!moving && !bare)) this.previewNext = this.drop(this.previewNext);
      else if (!this.previewNext && !(this.preview && this.preview.z === z && this.preview.frameId === frameId)) {
        // (a zoom out's preview as far out as the zoom will be when it is done, at most three levels)
        const lead = moving ? Math.max(-3, Math.min(0, this.zoomSpeed * this.previewMs * 2, this.zoomStep * 1.5)) : 0;
        // (a lead that reaches into another frame of the canvas is shortened: the preview stays in this one)
        let at: ReturnType<ViewAt<V>> = null;
        for (let l = lead; l < -0.05 && !at; l /= 2) at = this.viewAt(l);
        this.previewNext = at ? makeShot(this.spare, at.view, frameId, dpr, vp, at.cam, true) : makeShot(this.spare, view, frameId, dpr, vp, cam, true);
      }
    } else if (hold) {
      const n = this.next;
      if (!n || n.z !== z || n.frameId !== frameId || n.dpr !== dpr || n.w !== vp.width || n.h !== vp.height) this.clear(), (this.next = makeShot(this.spare, view, frameId, dpr, vp, cam));
      if (!this.stepShot(this.next!, draw, HOLD_BUDGET_MS)) return void (this.held = true);
      this.shown = s = this.next!;
      this.next = null;
      this.dirty = s.later;
      s.later = [];
      this.wanted = this.hurry = false; // (this is the new one)
      this.made++;
      this.follow(s, view, cam, vp, dpr, draw, still);
      if ((this.dirty as Rect[] | "all") === "all") this.whole(s, cam, vp, draw);
    } else {
      // Nothing to show scaled (the first frame, another frame of the canvas, a jump of many levels): drawn whole at once.
      this.clear();
      this.shown = s = makeShot(this.spare, view, frameId, dpr, vp, cam);
      this.whole(s, cam, vp, draw);
    }
    // (the bands first, then the newest pictures are laid down: one whole in this frame shows in this frame, never only in a next one that may not come)
    const t0 = performance.now();
    if (this.wanted && this.next) (this.wanted = false), (this.hurry = true);
    const budget = (this.hurry ? HURRY_BUDGET_MS : still && now - this.zoomAt >= SETTLE_MS ? REST_BUDGET_MS : BAND_BUDGET_MS) * this.pace;
    // (a zoom out past every picture kept: the preview has a still view's time a frame, so the bare paper goes three times sooner; finished
    // in one frame, a far view of thousands of things took 200 to 500 ms)
    const previewBudget = (this.previewNext && this.roughShare(frameId, cam, vp, z, dpr) > BARE_FINISH ? REST_BUDGET_MS : BAND_BUDGET_MS) * this.pace;
    if (this.previewNext && this.stepShot(this.previewNext, draw, previewBudget)) {
      this.previewMs = 0.5 * this.previewMs + 0.5 * (performance.now() - this.previewNext.begun);
      this.drop(this.preview);
      (this.preview = this.previewNext), (this.previewNext = null), this.stats.previews++;
    }
    // (the view moves and its sheets' pictures cover it: they are what is shown, and the sharp one, full of effects, has no frame until it stops)
    const later = !!sheets?.complete && sheets.soft <= PREVIEW_FACTOR && !this.hurry && now - this.movedAt < SETTLE_MS;
    if (this.next && later) (this.waiting = true), this.stats.waits++;
    else if (this.next && this.stepShot(this.next, draw, budget - (performance.now() - t0))) {
      this.drop(this.shown);
      this.shown = this.next;
      this.next = null;
      this.dirty = this.shown.later; // (what changed while it was drawn: drawn again on the next frame)
      this.shown.later = [];
      this.stats.swaps++;
      this.made++;
      this.hurry = false;
      // (the view may have moved on since it was begun: laid where that was, it left the view's edge empty for a frame)
      if (this.shown.z === z && this.shown.dpr === dpr) this.follow(this.shown, view, cam, vp, dpr, draw, still), (this.dirty as Rect[] | "all") === "all" && this.whole(this.shown, cam, vp, draw);
    }
    s = this.shown;
    if (s && s.z === z && s.dpr === dpr) {
      // (the view sharp and at rest, the frame with time to spare: what is round it, a few things at a time)
      // (only while the view rests: drawn during a pan, its bands took the pan's frames)
      if (still && !this.next && !this.previewNext && now - this.zoomAt >= SETTLE_MS) this.stepSurround(frameId, dpr, vp, z, cam, draw, budget - (performance.now() - t0));
      return this.layAll(into, [s], cam, vp, z, dpr);
    }
    for (const r of this.surrounds.values()) if (r.frameId === frameId && r.later !== "all" && r.later.length) {
      for (const a of r.later) this.paint(r, a, draw);
      r.later = [];
      if (performance.now() - t0 > REST_BUDGET_MS) break; // (the rest on the next frames)
    }
    // Between zooms: every picture kept, the sharpest first and each softer one only where the sharper do not reach (a picture enlarged k
    // times is k times softer; a preview starts PREVIEW_FACTOR times softer). Laid under, a soft one glowed through the sharp one's gaps.
    let list = this.kept(frameId, z).sort((a, b) => this.soft(a, z, dpr) - this.soft(b, z, dpr));
    if (sheets?.complete) list = list.filter((x) => this.soft(x, z, dpr) < sheets.soft && !(x === s && this.dirty.length));
    this.layAll(into, list, cam, vp, z, dpr, false, sheets);
  }

  /** The canvas as the pictures of its sheets, where they are now. */
  private sheets(parts: Parts<V>, vp: Viewport, dpr: number): Laid | null {
    const out: Laid = { items: [], soft: 1, complete: true };
    for (const part of parts.list) {
      const r = part.rect();
      if (!r) return null;
      if (r.maxX <= 0 || r.maxY <= 0 || r.minX >= vp.width || r.minY >= vp.height) continue;
      const p = part.picture;
      if (!p) { out.complete = false; continue; }
      out.items.push({ p, r: { minX: r.minX * dpr, minY: r.minY * dpr, maxX: r.maxX * dpr, maxY: r.maxY * dpr } });
      out.soft = Math.max(out.soft, (Math.max(r.maxX - r.minX, r.maxY - r.minY) * dpr) / p.long);
    }
    return out.soft <= MAX_ENLARGE ? out : null;
  }

  /** Whether the view can be laid from the pictures of its sheets alone. */
  complete(parts: Parts<V> | null, vp: Viewport): boolean {
    return !!parts && !!this.sheets(parts, vp, 1)?.complete;
  }

  /** Lay the sheets of the view there are pictures of, and nothing else (the canvas is still being looked through). */
  laySheets(into: CanvasRenderingContext2D, parts: Parts<V> | null, vp: Viewport, dpr: number): void {
    const l = parts && this.sheets(parts, vp, dpr);
    if (!l) return;
    into.save();
    into.setTransform(1, 0, 0, 1, 0, 0);
    this.layItems(into, l);
    into.restore();
  }
  private layItems(into: CanvasRenderingContext2D, l: Laid): void {
    into.imageSmoothingEnabled = true;
    for (const { p, r } of l.items) laySheet(into, p, r);
  }

  /**
   * The view moved into another frame of the canvas (the same place on screen, another frame's numbers): the pictures kept are carried into
   * it where they lay on screen, so a zoom across frames goes on showing them (dropped, a fast zoom out showed the bare paper round the
   * new picture). None of them in view: dropped, and the view is drawn whole.
   */
  private rebase(frameId: number, cam: Camera, vp: Viewport, z: number): void {
    // (the view as it is now, in the old frame's numbers: the camera last laid down was a zoom step ago, and put them a step off)
    const old = this.lastFrame, was = this.camIn(old);
    this.next = this.drop(this.next);
    this.previewNext = this.drop(this.previewNext);
    this.dropSurroundNext();
    if (!was) return this.clear();
    const wasZ = was.zi + was.zf;
    this.lastZ = z - (wasZ - this.lastZ); // (the zoom's speed goes on across)
    const carry = (s: Shot<V> | null): Shot<V> | null => {
      if (!s || s.frameId !== old) return this.drop(s);
      const at = worldToScreen(was, vp, s.origin), k = 2 ** (wasZ - s.z);
      // (so far off that its place is past any number: not in view. Carried, it threw on this frame and on every one after, and the view stayed as it was)
      if (![at.x, at.y, at.x + s.w * k, at.y + s.h * k].every((v) => Math.abs(v) < MAX_FAR)) return this.drop(s);
      if (at.x >= vp.width || at.y >= vp.height || at.x + s.w * k <= 0 || at.y + s.h * k <= 0) return this.drop(s);
      s.frameId = frameId;
      s.z = z - (wasZ - s.z);
      s.origin = screenToWorld(cam, vp, at);
      // (its camera, should it lie at this zoom exactly: a pan moves it from there)
      s.cam = { ...cam, center: screenToWorld(cam, vp, { x: at.x + (s.w * k) / 2, y: at.y + (s.h * k) / 2 }) };
      return s;
    };
    this.shown = carry(this.shown);
    this.preview = carry(this.preview);
    for (const [l, r] of [...this.surrounds]) if (!carry(r)) this.surrounds.delete(l);
    this.dirty = this.shown && this.shown.z === z ? "all" : [];
    if (!this.shown) this.clear();
  }

  /** The whole pictures of frame `frameId` worth showing at zoom `z`: the one shown, the preview, what is round the view. */
  private kept(frameId: number, z: number): Shot<V>[] {
    return [this.shown, this.preview, ...this.surrounds.values()].filter((x): x is Shot<V> => !!x && x.frameId === frameId && (x === this.shown || 2 ** (z - x.z) <= MAX_ENLARGE));
  }

  /** How much of the view has nothing better than a very soft picture. */
  private roughShare(frameId: number, cam: Camera, vp: Viewport, z: number, dpr: number): number {
    if (this.laid?.complete && this.laid.soft <= PREVIEW_FACTOR ** 2) return 0;
    return this.bareShare(this.kept(frameId, z).filter((x) => this.soft(x, z, dpr) <= PREVIEW_FACTOR ** 2), cam, vp, z);
  }

  /** How soft `x` looks laid at zoom `z` (1: sharp). One shrunk, with a thing drawn flat there that is no longer that coarse, is laid last, only where nothing else reaches: that thing is a flat box in it. */
  private soft(x: Shot<V>, z: number, dpr: number): number {
    const shrunk = z < x.z - 1e-6, flat = shrunk && [...x.flat].some((id) => !this.coarseNow(id));
    // (one with letters where the view has bars counts as soft as a preview: behind every picture, one enlarged hundreds of times, a smear of
    // colour over the view, was laid over the picture of all the canvas)
    const letters = shrunk && x.letters * 2 ** (z - x.z) * dpr < GREEK_PX;
    return (dpr / x.px) * Math.max(1, 2 ** (z - x.z)) * (flat ? 1e6 : letters ? PREVIEW_FACTOR : 1);
  }

  /** Whether `x` laid at zoom `z` covers the view and `m` of its size past each side. */
  private covers(x: Shot<V>, cam: Camera, vp: Viewport, z: number, m: number): boolean {
    const at = worldToScreen(cam, vp, x.origin), k = 2 ** (z - x.z), e = 1e-3;
    return at.x <= -m * vp.width + e && at.y <= -m * vp.height + e && at.x + x.w * k >= vp.width * (1 + m) - e && at.y + x.h * k >= vp.height * (1 + m) - e;
  }

  /** Where each picture lies laid at zoom `z` (CSS px: left, top, right, bottom). */
  private rectsOf(list: Shot<V>[], cam: Camera, vp: Viewport, z: number): number[][] {
    // (past the edges of the picture of all of the canvas there is only paper)
    return list.map((s) => { if (s === this.surrounds.get(ALL) && !s.stale) return [-1e9, -1e9, 1e9, 1e9]; const at = worldToScreen(cam, vp, s.origin), k = 2 ** (z - s.z); return [at.x, at.y, at.x + s.w * k, at.y + s.h * k]; });
  }

  /** How much of the view no picture of `list` reaches (0 to 1, on a 16 by 16 grid). */
  private bareShare(list: Shot<V>[], cam: Camera, vp: Viewport, z: number): number {
    const rects = this.rectsOf(list, cam, vp, z);
    let bare = 0;
    for (let i = 0; i < 16; i++) for (let j = 0; j < 16; j++) {
      const x = ((i + 0.5) / 16) * vp.width, y = ((j + 0.5) / 16) * vp.height;
      if (!rects.some((r) => x >= r[0]! && y >= r[1]! && x < r[2]! && y < r[3]!)) bare++;
    }
    return bare / 256;
  }

  /** Lay pictures down in order, each only where the ones before it do not reach. */
  private layAll(into: CanvasRenderingContext2D, list: Shot<V>[], cam: Camera, vp: Viewport, z: number, dpr: number, /** Into a strip, not the view: nothing noted of it. */ strip = false, /** Where none of them reaches. */ under: Laid | null = null): void {
    into.save();
    into.setTransform(1, 0, 0, 1, 0, 0);
    const W = into.canvas.width, H = into.canvas.height;
    // (how much of the view no picture reaches, on a 16 by 16 grid: the empty edges of a fast zoom, for the debug panel and tests)
    const rects = this.rectsOf(list, cam, vp, z);
    if (!strip) {
      const bare = under?.complete ? 0 : this.bareShare(list, cam, vp, z);
      this.stats.bare = Math.max(this.stats.bare, bare);
      if (bare > 5 / 256) this.stats.bareFrames++;
      this.stats.bareSum += bare;
      this.stats.bareNow = bare;
      // (which pictures were laid, in order, where (CSS px) and how soft: for tests reading a frame that looks wrong)
      this.laidNow = list.map((x, i) => ({ kind: x === this.shown ? "shown" : x === this.preview ? "preview" : this.isSurround(x) ? "surround" : "old", rect: rects[i]!.map((v) => Math.round(v)), soft: +this.soft(x, z, dpr).toFixed(2), flat: x.flat.size }));
      if (under) for (const { p, r } of under.items) this.laidNow.push({ kind: "sheet", rect: [r.minX, r.minY, r.maxX, r.maxY].map((v) => Math.round(v / dpr)), soft: +(Math.max(r.maxX - r.minX, r.maxY - r.minY) / p.long).toFixed(2), flat: 0 });
      this.stats.laid++;
    }
    let covered = false;
    for (const [i, s] of list.entries()) {
      const at = worldToScreen(cam, vp, s.origin), k = 2 ** (z - s.z);
      const px = at.x * dpr, py = at.y * dpr, w = s.w * dpr * k, h = s.h * dpr * k;
      // (nothing of it in the window: not laid. One a zoom has made huge is still read whole by the chip)
      if (px >= W || py >= H || px + w <= 0 || py + h <= 0) continue;
      into.imageSmoothingEnabled = k !== 1 || s.px !== dpr || Math.abs(px - Math.round(px)) > 1e-3 || Math.abs(py - Math.round(py)) > 1e-3;
      if (s.boxes.size) into.drawImage(s.canvas, px, py, w, h); // (one of an empty part of the canvas is clear: nothing to lay)
      if (i === list.length - 1 && !under) break;
      // (cut away where it lies, its edge pixels kept under it: the softer ones fill only round it; once it covers the window, none is laid)
      const x0 = Math.ceil(px), y0 = Math.ceil(py), x1 = Math.floor(px + w), y1 = Math.floor(py + h);
      if (x0 <= 0 && y0 <= 0 && x1 >= W && y1 >= H) { covered = true; break; }
      if (x1 <= x0 || y1 <= y0) continue;
      into.beginPath();
      into.rect(0, 0, W, H);
      into.rect(x0, y0, x1 - x0, y1 - y0);
      into.clip("evenodd");
    }
    if (under && !covered) this.layItems(into, under);
    into.restore();
  }

  /**
   * What the pictures kept show of the part `box` of the view `vp` (CSS px), laid onto `into`, a canvas of that size. False, and nothing laid,
   * when none of the things `ids` is in them.
   */
  lay(into: CanvasRenderingContext2D, frameId: number, cam: Camera, box: Rect, vp: Viewport, dpr: number, ids: Iterable<string>): boolean {
    const z = cam.zi + cam.zf, list = this.kept(frameId, z).filter((x) => !x.stale && !(x === this.shown && this.dirty === "all")).sort((a, b) => this.soft(a, z, dpr) - this.soft(b, z, dpr));
    if (![...ids].some((id) => list.some((x) => x.boxes.has(id)))) return false;
    const part = { width: box.maxX - box.minX, height: box.maxY - box.minY };
    this.layAll(into, list, { ...cam, center: screenToWorld(cam, vp, { x: (box.minX + box.maxX) / 2, y: (box.minY + box.maxY) / 2 }) }, part, z, dpr, true);
    return true;
  }

  /** Pictures of sheets made while something in them was not ready: made again when it is (`refresh`). */
  private tried = new WeakSet<object>();

  /** Draw (some of) the first picture of what is round the view that is missing, out of date, for another zoom, or short of the view. */
  private stepSurround(frameId: number, dpr: number, vp: Viewport, z: number, cam: Camera, draw: DrawArea<V>, budget: number): void {
    if (this.surroundNext && !this.surroundNext.part && this.surroundNext.level !== ALL && Math.abs(this.surroundNext.shot.z - (z - this.surroundNext.level)) > 1e-3) this.dropSurroundNext(); // (begun for another zoom)
    if (!this.surroundNext) {
      // (FigCraft's `reaches`: drawn again once a pan takes the view within a third of a view of its edge; a zoom a hair off, as the camera
      // rounds it, is the same zoom)
      // (with the sheets' pictures, only those still missing)
      const level = this.parts ? undefined : [ALL, ...SURROUND_LEVELS].find((l) => {
        const r = this.surrounds.get(l);
        if (!r || r.stale || r.frameId !== frameId || r.dpr !== dpr || r.w !== vp.width || r.h !== vp.height) return this.viewAt(-l) !== null;
        return l !== ALL && this.viewAt(-l) !== null && (Math.abs(r.z - (z - l)) > 1e-3 || !this.covers(r, cam, vp, z, 1 / 3));
      });
      if (level === undefined) {
        const part = this.parts?.list.find((p) => (!p.picture || p.picture.pending) && !(p.picture && this.tried.has(p.picture)) && p.at());
        if (!part) return;
        if (budget < 1) return void (this.waiting = true);
        const at = part.at()!;
        this.surroundNext = { level: NaN, part, long: at.long, shot: { ...makeShot(this.spare, at.view, frameId, 1, part.size, at.cam), only: part.ids } };
        return void (this.waiting = true);
      }
      // (no time left in this frame: another is asked for. Returning quietly here, when the sharp picture had just taken the frame, left
      // nothing to ask for one, and what is round the view was never drawn)
      if (budget < 1) return void (this.waiting = true);
      const at = this.viewAt(-level);
      if (!at) return;
      this.surroundNext = { level, shot: makeShot(this.spare, at.view, frameId, dpr, vp, at.cam) };
    }
    const n = this.surroundNext;
    if (budget < 1) return;
    if (this.stepShot(n.shot, draw, budget)) {
      if (n.part) {
        n.part.made(n.shot.canvas, n.long!, n.shot.pending);
        if (n.part.picture?.pending) this.tried.add(n.part.picture);
        this.surroundNext = null;
        this.waiting = true;
        return;
      }
      this.drop(this.surrounds.get(n.level) ?? null);
      this.surrounds.set(n.level, n.shot);
      this.surroundNext = null;
      this.stats.surrounds++;
      this.waiting = true; // (the next level, if one is missing: nothing else asks for its frame)
    }
  }

  /** A pan: the picture moves by whole device pixels to where the view is and the strips it uncovers are drawn; what is left of a pixel is made exact at rest. */
  private follow(s: Shot<V>, view: V, cam: Camera, vp: Viewport, dpr: number, draw: DrawArea<V>, still: boolean): void {
    s.view = view; // (its strips and areas are drawn for the view as it is: a part of a pixel off until the view rests)
    const at = worldToScreen(cam, vp, s.origin);
    const dx = Math.round(at.x * dpr), dy = Math.round(at.y * dpr);
    if (!dx && !dy) return;
    const l = this.laid, from = !still && this.parts?.strips && l?.complete && l.soft <= PREVIEW_FACTOR ? l : null;
    if (from && Math.abs(dx) < s.canvas.width && Math.abs(dy) < s.canvas.height) this.shift(s, dx, dy, draw, from), (s.near = true);
    else if (Math.abs(dx) >= s.canvas.width / 2 || Math.abs(dy) >= s.canvas.height / 2) this.dirty = "all";
    else if (whileMoving(() => this.shift(s, dx, dy, draw))) s.near = true;
  }

  /** Move the picture by (dx, dy) device px and draw the strips it uncovered. */
  private shift(s: Shot<V>, dx: number, dy: number, draw: DrawArea<V>, /** Laid in the strips instead of drawing them. */ from?: Laid): void {
    const c = s.ctx;
    c.save();
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.globalCompositeOperation = "copy";
    c.drawImage(s.canvas, dx, dy); // (a canvas drawn onto itself is read whole first)
    c.restore();
    const ox = dx / s.dpr, oy = dy / s.dpr, vp = { width: s.w, height: s.h };
    s.origin = screenToWorld(s.cam, vp, { x: -ox, y: -oy });
    s.cam = { ...s.cam, center: screenToWorld(s.cam, vp, { x: s.w / 2 - ox, y: s.h / 2 - oy }) };
    for (const [id, b] of s.boxes) s.boxes.set(id, moved(b, ox, oy)); // (what each is on stays as it was)
    if (this.dirty !== "all") this.dirty = this.dirty.map((b) => moved(b, ox, oy));
    if (from) {
      // (cut to what the moved picture does not reach)
      c.save();
      c.setTransform(1, 0, 0, 1, 0, 0);
      c.beginPath();
      if (dx) c.rect(dx > 0 ? 0 : s.canvas.width + dx, 0, Math.abs(dx), s.canvas.height);
      if (dy) c.rect(dx > 0 ? dx : 0, dy > 0 ? 0 : s.canvas.height + dy, s.canvas.width - Math.abs(dx), Math.abs(dy));
      c.clip();
      c.clearRect(0, 0, s.canvas.width, s.canvas.height);
      this.layItems(c, from);
      c.restore();
      this.stats.parts++;
      return;
    }
    // (the strips, a pixel wider so their edges join the moved part)
    if (ox > 0) this.paint(s, { minX: 0, minY: 0, maxX: ox + 1, maxY: s.h }, draw);
    if (ox < 0) this.paint(s, { minX: s.w + ox - 1, minY: 0, maxX: s.w, maxY: s.h }, draw);
    if (oy > 0) this.paint(s, { minX: 0, minY: 0, maxX: s.w, maxY: oy + 1 }, draw);
    if (oy < 0) this.paint(s, { minX: 0, minY: s.h + oy - 1, maxX: s.w, maxY: s.h }, draw);
    this.stats.parts++;
  }

  /** Draw area `r` (CSS px) of the picture again: cleared, then everything that reaches it, cut to it. */
  private paint(s: Shot<V>, r: Rect, draw: DrawArea<V>): void {
    const x0 = Math.max(0, Math.floor(r.minX * s.px) - 1), y0 = Math.max(0, Math.floor(r.minY * s.px) - 1);
    const x1 = Math.min(s.canvas.width, Math.ceil(r.maxX * s.px) + 1), y1 = Math.min(s.canvas.height, Math.ceil(r.maxY * s.px) + 1);
    if (x1 <= x0 || y1 <= y0) return;
    const c = s.ctx;
    c.save();
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.clearRect(x0, y0, x1 - x0, y1 - y0);
    c.beginPath();
    c.rect(x0, y0, x1 - x0, y1 - y0);
    c.clip();
    c.setTransform(s.px, 0, 0, s.px, 0, 0);
    this.target = s;
    if (draw(c, { minX: x0 / s.px, minY: y0 / s.px, maxX: x1 / s.px, maxY: y1 / s.px }, s.view, { vp: { width: s.w, height: s.h }, px: s.px, only: s.only })) s.pending = true;
    this.target = null;
    c.restore();
  }

  /** The whole picture drawn again now, for the view as it is. */
  private whole(s: Shot<V>, cam: Camera, vp: Viewport, draw: DrawArea<V>): void {
    this.made++;
    this.wanted = this.hurry = false;
    this.dirty = [];
    s.pending = false;
    s.boxes.clear();
    s.parents.clear();
    s.cam = cam;
    s.origin = screenToWorld(cam, vp, { x: 0, y: 0 });
    const t0 = performance.now();
    this.paint(s, { minX: 0, minY: 0, maxX: s.w, maxY: s.h }, draw);
    this.stats.whole++;
    this.stats.longestWholeMs = Math.max(this.stats.longestWholeMs, performance.now() - t0);
  }

  /** Draw bands of `n` within `budget` ms of this frame (at least some of one, so it always gets drawn); true once it is whole. */
  private stepShot(n: Shot<V>, draw: DrawArea<V>, budget: number): boolean {
    const t0 = performance.now();
    const at: Drawn = { vp: { width: n.w, height: n.h }, px: n.px, only: n.only };
    const k = this.chunks;
    for (let first = true; n.row < n.canvas.height && (first || performance.now() - t0 < budget); first = false) {
      if (!n.band) {
        // (a band holds about a third of the frame's budget of things, counted by the index: a crowded row gets a thinner band)
        const band = (rows: number): Rect => ({ minX: 0, minY: n.row / n.px, maxX: n.w, maxY: (n.row + rows) / n.px });
        const fewest = Math.min(n.canvas.height - n.row, n.px !== n.dpr ? PREVIEW_MIN_ROWS : Math.ceil(n.canvas.height / MAX_BANDS));
        let rows = Math.min(Math.max(MAX_BAND_ROWS, fewest), n.canvas.height - n.row);
        let things = this.weigh(band(rows), n.view, at);
        while (rows > fewest && things * this.msPerThing > BAND_BUDGET_MS / 3) {
          // (a thinner one with as many things in it saves nothing: inside one sheet with adjustments every strip made all of them again, hundreds
          // of times a picture, and a fast zoom out showed bare paper meanwhile)
          const half = Math.max(fewest, rows >> 1), fewer = this.weigh(band(half), n.view, at);
          if (fewer >= things) break;
          (rows = half), (things = fewer);
        }
        if (!k) {
          const b0 = performance.now();
          this.paint(n, band(rows), draw);
          n.row += rows;
          this.stats.bands++;
          this.bandMs = performance.now() - b0;
          this.stats.longestBandMs = Math.max(this.stats.longestBandMs, this.bandMs);
          continue;
        }
        // (its things listed once, drawn over as many frames as they need: a band crowded beyond any thinness never holds a frame up)
        const rect = this.clipRect(n, band(rows));
        this.target = n;
        const l0 = performance.now();
        const list = k.list(rect.css, n.view, at);
        this.stats.listMs += performance.now() - l0;
        this.target = null;
        n.band = { rows, list, size: k.size(list), done: 0, rect: band(rows) }; // (as cleared: grown twice, it was drawn a row past that, see-through things twice there, a faint line across them)
        this.inBand(n, rect, () => undefined, true);
        this.stats.bands++;
      }
      const b = n.band;
      // (as many things as the time left allows, at what a thing has cost so far)
      const left = Math.max(1, budget - (performance.now() - t0));
      const to = Math.max(b.done + 1, k!.end(b.list, Math.min(b.size, b.done + Math.max(16, Math.floor(left / this.msPerThing)))));
      const c0 = performance.now();
      if (b.size) this.inBand(n, this.clipRect(n, b.rect), (c) => { if (k!.draw(c, b.list, b.done, Math.min(to, b.size), at)) n.pending = true; }, false);
      const ms = performance.now() - c0, drawn = Math.min(to, b.size) - b.done;
      this.stats.drawMs += ms;
      this.stats.drawnThings += drawn;
      if (drawn > 20) this.msPerThing = 0.7 * this.msPerThing + 0.3 * (ms / drawn);
      this.stats.longestBandMs = Math.max(this.stats.longestBandMs, ms);
      b.done = Math.min(to, b.size);
      if (b.done >= b.size) (n.row += b.rows), (n.band = null);
    }
    return n.row >= n.canvas.height;
  }

  /** A band's rectangle in the picture's device px (a pixel wider, as `paint`'s) and in its CSS px. */
  private clipRect(s: Shot<V>, r: Rect): { x0: number; y0: number; x1: number; y1: number; css: Rect } {
    const x0 = Math.max(0, Math.floor(r.minX * s.px) - 1), y0 = Math.max(0, Math.floor(r.minY * s.px) - 1);
    const x1 = Math.min(s.canvas.width, Math.ceil(r.maxX * s.px) + 1), y1 = Math.min(s.canvas.height, Math.ceil(r.maxY * s.px) + 1);
    return { x0, y0, x1, y1, css: { minX: x0 / s.px, minY: y0 / s.px, maxX: x1 / s.px, maxY: y1 / s.px } };
  }

  /** Draw into a band of `s`, cut to it (cleared first when `clear`). */
  private inBand(s: Shot<V>, r: { x0: number; y0: number; x1: number; y1: number }, body: (c: CanvasRenderingContext2D) => void, clear: boolean): void {
    if (r.x1 <= r.x0 || r.y1 <= r.y0) return;
    const c = s.ctx;
    c.save();
    c.setTransform(1, 0, 0, 1, 0, 0);
    if (clear) c.clearRect(r.x0, r.y0, r.x1 - r.x0, r.y1 - r.y0);
    c.beginPath();
    c.rect(r.x0, r.y0, r.x1 - r.x0, r.y1 - r.y0);
    c.clip();
    c.setTransform(s.px, 0, 0, s.px, 0, 0);
    body(c);
    c.restore();
  }
}
