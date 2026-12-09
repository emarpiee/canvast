import * as D from "../core/dyadic";
import { realGpu } from "./gpu";
import { flatBudget, flatPending } from "./projection";
import type { Camera, Viewport } from "../core/camera";
import type { CanvasObject, ObjectId } from "../doc/model";
import { isBackdrop } from "../doc/model";
import type { ProjectedObject, ScreenRect } from "./projection";

/**
 * Raster tile cache for committed objects (ADR 0009, planned in ADR 0005).
 *
 * Committed objects are rendered into screen-aligned tiles of TILE_CSS px,
 * which are reused while the camera pans (and on every redraw that does not
 * move the camera: drawing a new stroke, selecting, hovering). Only tiles
 * newly exposed by a pan, or touched by an edit, are rendered again.
 *
 * Exactness rules (deep zoom must never show a stale or resampled raster):
 * - A tile set (a "generation") belongs to one exact zoom level and DPR. Any
 *   zoom change starts a new generation; while the zoom keeps changing from
 *   frame to frame, frames are rendered directly and no tiles are built.
 * - Tiles are only reused at whole device-pixel offsets: the camera's pan
 *   since the generation began must be an integer number of device pixels
 *   (to 1e-6 px). Otherwise a new generation starts. Tiles are therefore
 *   copied 1:1, never scaled or resampled.
 * - Tiles are rendered by the same drawing code and projection as a direct
 *   frame, so their pixels match it (up to 8-bit compositing rounding).
 * - Tiles are derived state: never saved, dropped on any load.
 *
 * Previews (objects being moved or resized) and overlays (selection, lasso,
 * the stroke being drawn) are never cached; the caller draws them on top or
 * renders the frame directly.
 */
export const TILE_CSS = 256;
/**
 * Tiles are drawn by the processor, not the graphics card (a canvas that is read back often is kept in memory): the card then only copies
 * finished pictures. Thousands of filled curves sent to the card each tile were what made a large drawing slow while the page itself sat
 * idle (B55), on integrated graphics most of all; the processor draws them as fast and never holds the frame up.
 */
const SOFTWARE: CanvasRenderingContext2DSettings = { willReadFrequently: true };
/** The view a set was made for, scaled to this camera (device px, whole pixels outward, so the scaled tiles and the exact border meet without a gap). */
const viewOf = (ox: number, oy: number, g: { vp: { width: number; height: number } }, dpr: number, s: number): { l: number; t: number; r: number; b: number } => ({
  l: Math.floor(ox),
  t: Math.floor(oy),
  r: Math.ceil(ox + g.vp.width * dpr * s),
  b: Math.ceil(oy + g.vp.height * dpr * s),
});
/**
 * Each tile is rendered with this many CSS px of extra border, which is then
 * discarded: rasterizers compute antialiased coverage slightly differently
 * where a path is clipped, so the clip edge is kept away from kept pixels
 * (otherwise faint seams appear where strokes cross tile edges).
 */
const GUARD_CSS = 8;

/**
 * Zoom preview (ADR 0012). In dense scenes, where an exact frame costs more
 * than DENSE_MS, frames during a zoom gesture show the last exact tile set
 * scaled, as long as the zoom is within PREVIEW_MAX_LEVELS of it. An exact
 * set is rebuilt when the zoom moves further, and REFINE_MS after the zoom
 * stops. Sparse scenes never use it: they stay exact on every frame.
 */
const DENSE_MS = 12; // default; the quality governor lowers it (app/quality.ts)
/**
 * A view of this many objects counts as dense too, however fast its tiles were built: much of drawing them happens later, on the GPU,
 * where the build's time does not see it, and drawing them all again on every frame of a zoom is what made zooming slow.
 */
// (500: a sheet of 917 shapes and texts drawn by the card dropped a tenth of the frames of a wheel zoom, 30 to 40 ms of the card's time a
// frame that the page never waited for; drawn by the processor, a twentieth or less)
// (1500 on a computer with a graphics chip of its own: 500 was measured on test machines without one, where the "chip" is the processor;
// with a real one it put the drawing of a few hundred shapes on the processor every other program needs)
const heavyObjects = (): number => (realGpu() ? 1500 : 500);
// A view this big zooms on its tiles (scaled, built again a few a frame) whoever draws them: drawn whole on every frame of a zoom, a few
// hundred shapes and texts took 40 ms a frame on a graphics chip too (a drop in every other frame).
const DENSE_OBJECTS = 500;
/**
 * Past the preview's range, the new set is built a few tiles a frame (this many ms of work), with the old set drawn scaled under the tiles
 * not built yet (a backdrop, kept while the zoom stays within BACK_MAX_LEVELS of it): no frame waits for a whole set.
 */
const BUILD_MS = 8;
/**
 * What a view weighs against DENSE_OBJECTS: each object, and each run of this many vertices of its outlines (B55). A few hundred paths of
 * text made of outlines (tens of thousands of curves) are as much work as thousands of simple objects, and zoom as such.
 */
const POINTS_PER_OBJECT = 256;
const VECTOR: ReadonlySet<string> = new Set(["path", "stroke", "text"]);
const weightOf = (list: readonly ProjectedObject[]): number => {
  let n = 0;
  // (only what is drawn as curves: pictures stay on the card, which draws them faster)
  for (const po of list) if (VECTOR.has(po.obj.kind)) n += 1 + Math.floor((po.step ? po.step.flats.reduce((a, f) => a + f.pts.length, 0) : po.q.length) / 2 / POINTS_PER_OBJECT); // (a step's points, not its screen points: those are worked out only when read)
  return n;
};
/**
 * How far (zoom levels) the last set is shown scaled while a zoom goes on, and kept under a new set being built. As the canvas of a design
 * app shows its last picture fitted to the view until the next is ready: a frame of a zoom never waits for drawing, however much is in view.
 */
const BACK_MAX_LEVELS = 8;
const PREVIEW_MAX_LEVELS = 8;
/** Zoom steps while a dense view zooms (levels of 2×): a set is made at every half level, so it is stretched at most 1.4×. */
const ZOOM_STEP = 0.5;
/**
 * Zooming in, a set is shown enlarged at most this far while the zoom moves (the backdrop at most BACK_IN_LEVELS): further, enlarged, it
 * would look soft. Once the zoom rests the view is always drawn exactly.
 */
const PREVIEW_IN_LEVELS = 2;
const BACK_IN_LEVELS = 3;
const REFINE_MS = 150;
/**
 * Idle-time prebuild (ADR 0033): once the view has rested this long in a dense scene, the tile sets one zoom level in
 * and one out are built in slices of at most SLICE_MS, so crossing the preview bound swaps to a ready set instead of
 * rendering one whole exact frame.
 */
const IDLE_MS = 200;
const SLICE_MS = 6;
/**
 * In a dense scene, the tiles of this many rings round the view are built before a pan shows them (B38): while the view rests, in idle
 * slices before the neighbouring zoom levels; while it moves, on a frame that had nothing to build, within BUILD_MS, the side it moves
 * towards first. Without it every tile a pan uncovered was drawn in the frame that showed it: a row of them at once on a heavy canvas.
 */
const RING = 1;
// Out first: a set scaled down while zooming out leaves a bare border that the shallower set covers; zooming in only blurs.
// Then a set three levels out (the surroundings, as a design app's canvas keeps them): a zoom out of up to eight times shows it, a little soft,
// until its own tiles come, instead of drawing the whole edge exactly on every frame (on a heavy view, a tenth of a second each, B55).
const AHEAD_LEVELS = [-1, -3, 1] as const;

/** What the prebuild needs to render the tile set `dz` levels from the current one (null: not possible there). */
export type AheadSource = (dz: number) => { cam: Camera; query: QueryVisible; draw: DrawObjects } | null;

/** Objects drawn into one tile, and whether any image in it was still loading. */
interface Tile {
  canvas: HTMLCanvasElement | null;
  ids: Set<ObjectId>;
  pending: boolean;
}

interface Generation {
  key: string;
  /** Zoom of this tile set (preview scaling is relative to it). */
  z: number;
  center: Camera["center"];
  /** Frame of `center` (ADR 0014). */
  frameId: number;
  vp: Viewport;
  tiles: Map<string, Tile>;
  /** The tiles that covered its own view when it was drawn (or that a prebuilt set is made of): what it can be trusted to show. */
  range?: { i0: number; i1: number; j0: number; j1: number };
  /** For a set built ahead of time: how to render its remaining tiles. */
  ahead?: { cam: Camera; query: QueryVisible; draw: DrawObjects };
  /**
   * For a set started empty for the view: the time spent building its tiles so far, in one frame or in slices over a backdrop; once its
   * view is whole, that is what the view costs (`TileCache.lastFullMs`), and it is not measured again (`measuring` false).
   */
  measuring?: boolean;
  buildMs?: number;
  /** What the set's whole view holds (`buildTiles`), kept while it stands at `listKey`; dropped on an edit. */
  list?: readonly ProjectedObject[];
  listKey?: string;
  /** Weighed already (`TileCache.lastFullObjects`), from its first build, whose query covers every tile it lacked: the whole view. */
  weighed?: boolean;
}

export interface TileFrame {
  /** Tiles covering the viewport this frame. */
  tiles: number;
  /** Tiles rendered this frame (the rest were reused). */
  rendered: number;
  /** Objects found by the visibility query (0 when every tile was reused). */
  visible: number;
  /** True when this frame showed tiles scaled from another zoom (a zoom preview, refined later). */
  preview: boolean;
  /** Tiles of the view shown empty, with nothing under them (still to draw, no older picture to show meanwhile). */
  holes?: number;
  /** Milliseconds spent drawing the edge directly this frame (zooming out past what is prepared). */
  edgeMs?: number;
}

/**
 * Draws `list` (a paint-ordered subset of `all`) into `ctx`, whose transform
 * maps the inflated viewport `vp`. Batching must follow `all` so a tile
 * matches a full frame. Returns true if an image was still loading.
 */
export type DrawObjects = (ctx: CanvasRenderingContext2D, list: readonly ProjectedObject[], all: readonly ProjectedObject[], vp: Viewport) => boolean;
/** Extra CSS px around an object's box for antialiasing and minimum line width. */
export type Reach = (po: ProjectedObject) => number;
/** Visible committed objects for the current camera and the inflated viewport `vp`. */
/** What is in view (`vp`, centred on the camera); with `within`, at least what may reach that part of it (more is allowed). */
export type QueryVisible = (vp: Viewport, within?: ScreenRect) => ProjectedObject[];
/** Draws the committed objects outside `hole` (CSS px of the viewport) directly, with the context's own transform. */
/** Draws what lies outside `hole`; it asks for the context (`ctx()`) only when there is something to draw. */
/** While a zoom goes on, the exact edge round a set is drawn again at most this often, and stretched with the zoom in between. */
const EDGE_MS = 80;
export type DrawBorder = (ctx: () => CanvasRenderingContext2D, hole: { l: number; t: number; r: number; b: number }) => void;

const MAX_POOL = 64;

export class TileCache {
  enabled = true;
  /** Tiles rendered since the page loaded (diagnostics and tests). */
  renderedTotal = 0;
  /** Tiles of the ring round the view (RING) built ahead of a pan: not counted in `renderedTotal`, which counts what a frame had to show. */
  ringTotal = 0;
  /** What one tile has cost to build lately (ms): a moving frame builds the ring only while a tile fits in its spare time. */
  private tileMs = 0;
  /** A pan left uncovered tiles to build a few a frame: the next frames go on so, until the view is whole. */
  private spreading = false;
  /** Why tile sets were thrown away and built again, counted (benchmarks and tests read them): a move that was not whole device pixels, a new zoom or frame. */
  readonly restarts = { offset: 0, key: 0, lastOffset: null as null | { ax: number; ay: number }, direct: {} as Record<string, number>, slow: [] as Array<{ ms: number; edge: number; build: number; direct: boolean }> };
  /** Why a frame had no tiles and was drawn directly (#debug: a heavy view drawn directly is a long frame). */
  private direct(why: string): null {
    this.restarts.direct[why] = (this.restarts.direct[why] ?? 0) + 1;
    return null;
  }
  /** Cost of the last full tile-set build (about one exact frame of committed objects). */
  lastFullMs = 0;
  /** How many objects the last whole set held. */
  lastFullObjects = 0;
  /** What the last frame drawn directly took (the caller measures it): a view slow to draw directly is dense, however light its last set. */
  directMs = 0;
  /** A rebuild slower than this makes the scene "dense": zoom frames show a scaled preview. */
  denseMs = DENSE_MS;
  private refineTimer: ReturnType<typeof setTimeout> | null = null;
  private refineNow = false;
  /** Where the view was (its raw offset from the set) when the rest timer of an inexact pan started: it rests only if it is still there. */
  private restAt: { ax: number; ay: number } | null = null;
  /** A pointer is held on the canvas (a drag pan): the view is moving whatever the clock says, so it never counts as resting. */
  holding = false;
  /** The old set, drawn scaled under the new set's missing tiles while it is built (see BUILD_MS). */
  private back: Generation | null = null;
  /**
   * When the zoom (or frame) last changed, and the time before. Two changes within REFINE_MS are a zoom in progress (a wheel, a pinch):
   * a set is built for it only once it has held still for REFINE_MS, not between two notches. A single change (a jump) is built at once.
   */
  private keyAt = -Infinity;
  private keyGap = Infinity;
  /** When the last frame was done: a zoom's notches are judged by the time between frames, not by how long a frame took (B55). */
  private endAt = -Infinity;
  private gen: Generation | null = null;
  /** Prebuilt sets one zoom level in (+1) and out (-1) from `gen`. */
  private readonly ahead = new Map<number, Generation>();
  /** The set the view left by resting far from it (past BACK_MAX_LEVELS): taken back when a zoom comes near it again. */
  private parked: Generation | null = null;
  private idleTimer: ReturnType<typeof setTimeout> | null = null;
  /** A tile drawn with more room round it (an adjustment shape's blur reads beyond the tile), kept for the next one. */
  private roomy: HTMLCanvasElement | null = null;
  private roomySoft: HTMLCanvasElement | null = null;
  private aheadArgs: { source: AheadSource; vp: Viewport; dpr: number; reach: Reach } | null = null;
  /** What the last frame needs to build the ring round its view in idle time (its set, offset and drawing), and how the view last moved. */
  private ringArgs: { g: Generation; dx: number; dy: number; vp: Viewport; dpr: number; query: QueryVisible; draw: DrawObjects; reach: Reach } | null = null;
  private lastOff: { g: Generation; dx: number; dy: number } | null = null;
  private moveDir = { x: 0, y: 0 };
  /** Build the neighbouring zoom levels in idle time (turned off on the lower quality levels). */
  idleBuild = true;
  private lastKey = "";
  private readonly dirty = new Set<ObjectId>();
  private readonly pool: HTMLCanvasElement[] = [];
  /** Where a heavy view's tiles are drawn by the processor (`SOFTWARE`) before going to the card. */
  private scratch: HTMLCanvasElement | null = null;
  /**
   * A view heavy in curves (weighed with its outlines' points, past `heavyObjects()`) is drawn by the processor: thousands of filled curves sent
   * to the graphics card held its frames up while the page sat idle (B55). A lighter view (pictures, a few thousand simple shapes) stays on
   * the card, which draws it faster.
   */
  get heavy(): boolean {
    return this.lastFullObjects > heavyObjects();
  }

  /** What the tiles hold now: how many, and their bytes (the spare canvases too). */
  memory(): { tiles: number; bytes: number } {
    let tiles = 0, bytes = 0;
    const add = (c: HTMLCanvasElement | null): void => { if (c) bytes += c.width * c.height * 4; };
    for (const g of [this.gen, this.back, this.parked, ...this.ahead.values()]) for (const t of g?.tiles.values() ?? []) (tiles++, add(t.canvas));
    this.pool.forEach(add);
    return { tiles, bytes };
  }

  constructor(
    private readonly getObject: (id: ObjectId) => CanvasObject | undefined,
    /** Schedules a redraw (used to refine a zoom preview once the zoom stops). */
    private readonly requestFrame: () => void = () => undefined,
  ) {}

  /** Drop everything (document replaced, theme changed). */
  clear(): void {
    if (this.gen) for (const t of this.gen.tiles.values()) this.release(t);
    this.gen = null;
    this.ringArgs = null;
    this.lastOff = null;
    this.spreading = false;
    this.dropBack();
    this.dropAhead();
    this.dropParked();
    this.dropStale();
    this.dirty.clear();
    this.edgeKey = "";
  }

  /** Everything held given back (tiles, spare canvases): while the view is drawn off the page (ADR 0210) none of it is used. */
  free(): void {
    if (!this.gen && !this.pool.length && !this.scratch) return;
    this.clear();
    for (const c of this.pool) c.width = c.height = 0; // (a canvas keeps its pixels until it is resized)
    this.pool.length = 0;
    if (this.scratch) this.scratch.width = this.scratch.height = 0;
    this.scratch = null;
  }

  private dropParked(): void {
    if (this.parked) for (const t of this.parked.tiles.values()) this.release(t);
    this.parked = null;
  }

  private stopIdle(): void {
    if (this.idleTimer) clearTimeout(this.idleTimer);
    this.idleTimer = null;
  }

  private dropAhead(): void {
    this.stopIdle();
    for (const g of this.ahead.values()) for (const t of g.tiles.values()) this.release(t);
    this.ahead.clear();
  }

  /** Tiles held by the prebuilt sets (diagnostics and tests). */
  get aheadTiles(): number {
    let n = 0;
    for (const g of this.ahead.values()) n += g.tiles.size;
    return n;
  }

  /** Objects changed (null: the whole document was replaced). Their tiles re-render on the next frame. */
  /** What the tiles never draw now (the things being dragged, drawn over them): set by the canvas. */
  leftOut: ((id: ObjectId) => boolean) | null = null;
  /**
   * Things just let go after a drag (`settle`): the tiles where they land are not dropped at once but kept, shown, while their new ones are
   * built a few a frame, and the canvas draws the things over the kept ones (`staleRects`) until then. Those tiles never held them (they were
   * left out while dragged), so the picture is the same. Rebuilt in one frame, an Alt-drag's 900 copies froze the drop for 175 ms.
   */
  private settleIds: ReadonlySet<ObjectId> = new Set();
  private readonly stale = new Map<string, Tile>();
  private staleGen: Generation | null = null;
  private staleAt: { dx: number; dy: number; td: number } | null = null;
  settle(ids: ReadonlySet<ObjectId>): void {
    this.settleIds = ids;
  }
  /** The things being settled while kept tiles still show, and where those tiles are (device px), for the canvas to draw them there. */
  get settling(): { ids: ReadonlySet<ObjectId>; rects: Array<[number, number, number, number]> } | null {
    const a = this.staleAt;
    if (!this.stale.size || !a) return null;
    return { ids: this.settleIds, rects: [...this.stale.keys()].map((k) => { const [i, j] = k.split(",").map(Number) as [number, number]; return [i * a.td + a.dx, j * a.td + a.dy, a.td, a.td]; }) };
  }
  private dropStale(): void {
    for (const t of this.stale.values()) this.release(t);
    this.stale.clear();
    this.staleAt = null;
  }

  invalidate(changed: ReadonlySet<ObjectId> | null): void {
    this.edits++;
    if (!changed) this.clear();
    else {
      this.dropAhead(); // an edit makes the prebuilt sets wrong
      this.dropParked();
      if (this.gen) for (const id of changed) this.dirty.add(id);
    }
  }

  /** An image finished loading: re-render tiles that showed a placeholder (a prepared set only when it holds one: hundreds of pictures
   * coming one by one would otherwise throw every set away hundreds of times). */
  dropPending(): void {
    this.edits++;
    const waits = (g: Generation): boolean => [...g.tiles.values()].some((t) => t.pending);
    for (const [dz, g] of this.ahead) if (waits(g)) {
      for (const t of g.tiles.values()) this.release(t);
      this.ahead.delete(dz);
    }
    if (this.parked && waits(this.parked)) this.dropParked();
    if (!this.gen) return;
    for (const [k, t] of this.gen.tiles) {
      if (!t.pending) continue;
      this.release(t);
      this.gen.tiles.delete(k);
    }
  }

  /** Tiles of the ring round the view (RING) still to build: 0 once a pan of up to a tile shows only tiles built before (tests). */
  get ringLeft(): number {
    const r = this.ringArgs;
    return r && r.g === this.gen ? this.ringMissing(r.g, r.dx, r.dy, r.vp, r.dpr).length : 0;
  }

  get tileCount(): number {
    return this.gen?.tiles.size ?? 0;
  }

  /**
   * Draw committed objects for this frame from tiles, rendering only the
   * missing ones. Returns null when this frame must be rendered directly
   * (cache disabled, zoom changing, or a DPR that does not give whole-pixel tiles).
   */
  /**
   * `cam` is the camera in the coordinates of frame `frameId` (ADR 0014); a
   * change of frame starts a new tile generation. `project` projects one
   * object with the camera in its own frame.
   */
  draw(...args: Parameters<TileCache["drawSet"]>): TileFrame | null {
    this.edgeMs = 0;
    this.buildFrameMs = 0;
    const t0 = performance.now();
    let f: TileFrame | null = null;
    try {
      f = this.drawSet(...args);
      if (f && this.edgeMs) f.edgeMs = this.edgeMs;
      return f;
    } finally {
      this.endAt = performance.now();
      // (#debug: what a long frame of the tiles spent its time on)
      const ms = this.endAt - t0;
      if (ms > 50) {
        const slow = this.restarts.slow;
        slow.push({ ms: Math.round(ms), edge: Math.round(this.edgeMs), build: Math.round(this.buildFrameMs), direct: !f });
        if (slow.length > 100) slow.shift();
      }
    }
  }
  private buildFrameMs = 0;

  private drawSet(
    ctx: CanvasRenderingContext2D,
    cam: Camera,
    frameId: number,
    vp: Viewport,
    dpr: number,
    query: QueryVisible,
    drawObjects: DrawObjects,
    reach: Reach,
    project: (o: CanvasObject, vp: Viewport) => ProjectedObject | null,
    ahead?: AheadSource,
    border?: DrawBorder,
    camIn?: (frameId: number) => Camera | null,
  ): TileFrame | null {
    if (this.idleTimer) clearTimeout(this.idleTimer);
    this.idleTimer = null;
    // (a zoom that crosses into another frame keeps its set: the view is expressed in the set's frame while the set is in reach, as frames
    // differ by a scale and a shift only. A set dropped there drew a large drawing directly on every frame of the zoom, out and back in;
    // sets prebuilt around the view are the view's frame's, so none is made meanwhile)
    const zIn = (id: number): number | null => {
      const c = id === frameId ? cam : camIn?.(id);
      return c ? c.zi + c.zf : null;
    };
    const p = this.parked;
    const pz = p && zIn(p.frameId);
    if (p && pz !== null && Math.abs(pz - p.z) <= PREVIEW_MAX_LEVELS) {
      const gz = this.gen && zIn(this.gen.frameId);
      if (!this.gen || gz === null || Math.abs(gz - this.gen.z) > Math.abs(pz - p.z)) {
        // (zoomed back toward the set it rested far from: that set is shown again, and the one it leaves is parked in turn)
        const old = this.gen;
        this.gen = p;
        this.parked = old && old.tiles.size && !this.dirty.size ? old : null;
        if (old && this.parked !== old) for (const t of old.tiles.values()) this.release(t);
        this.dirty.clear();
        this.dropBack();
        this.dropAhead();
        this.edgeKey = "";
      }
    }
    if (camIn && this.gen && this.gen.frameId !== frameId && this.gen.tiles.size) {
      const c = camIn(this.gen.frameId);
      // (only while the view is coarser than the set, or a little finer: zoomed in past that, a set made afresh in the finer frame costs less
      // than a half-built one shown enlarged with its border drawn directly)
      const dz = c ? c.zi + c.zf - this.gen.z : Infinity;
      if (c && dz >= -PREVIEW_MAX_LEVELS && dz <= PREVIEW_IN_LEVELS) ((cam = c), (frameId = this.gen.frameId), (ahead = undefined));
    }
    const td = TILE_CSS * dpr;
    if (!this.enabled || !Number.isInteger(td) || !Number.isInteger(GUARD_CSS * dpr)) return null;
    const key = `${frameId}|${cam.zi}|${cam.zf}|${dpr}`;
    const now = performance.now();
    if (key !== this.lastKey) {
      // (the time the app waited since the last frame: a frame of a second while the wheel turns is no pause in the zoom; measured from
      // the frame before, one slow frame read as a rest, built a whole set, and so made the next frame slow too)
      this.keyGap = now - Math.max(this.keyAt, this.endAt);
      this.keyAt = now;
      // (a frame once the zoom has held still: the set is built then)
      if (this.refineTimer) clearTimeout(this.refineTimer);
      this.refineTimer = setTimeout(() => {
        this.refineTimer = null;
        this.refineNow = true;
        this.requestFrame();
      }, REFINE_MS);
    }
    const dense = this.lastFullMs > this.denseMs || this.lastFullObjects > DENSE_OBJECTS || this.directMs > this.denseMs;
    // (during a run of zoom changes, a light view too: what makes it light is judged from a set at another zoom, and a set built between
    // two notches is thrown away by the next. The view is drawn directly meanwhile)
    const zooming = this.keyGap < REFINE_MS;
    const stable = (key === this.lastKey && (!zooming || now - this.keyAt >= REFINE_MS)) || this.refineNow;
    /** The view has rested after a move that was not whole device pixels: now the set is built again exactly. */
    const refine = this.refineNow;
    this.refineNow = false;
    this.lastKey = key;
    const z = cam.zi + cam.zf;
    // (while a zoom goes on over a dense view, a backdrop past BACK_IN_LEVELS stays, soft, under a step set not finished yet: dropped, every
    // frame until the set was whole drew the view directly, 150 ms each on a canvas of 10,000 things. A light view is drawn directly
    // faster than a backdrop is shown: the Pan and zoom standard's wheel zoom went from 16 to 30 ms a frame with it)
    if (this.back && (this.back.frameId !== frameId || Math.abs(cam.zi + cam.zf - this.back.z) > BACK_MAX_LEVELS || (cam.zi + cam.zf - this.back.z > BACK_IN_LEVELS && (stable || !dense || !this.gen?.ahead || this.whole(this.gen))) || this.dirty.size || !this.back.key.endsWith(`|${dpr}`))) {
      this.direct(`drop back: ${this.back.frameId !== frameId ? "frame" : this.dirty.size ? "edited" : !this.back.key.endsWith(`|${dpr}`) ? "dpr" : "levels"}`);
      this.dropBack();
    }
    if (this.gen && this.gen.key !== key) {
      // The preview scales the last tile set: only within the same frame.
      const preview = !stable && dense && this.gen.frameId === frameId;
      // Zoom steps: once the set is stretched past half a level (1.4×), a whole one becomes the backdrop and a set at the nearest half level
      // is made a few tiles a frame over it, so a zoom shows at most a slight softening and never draws a dense view in one frame.
      if (preview && !this.dirty.size && ahead) this.zoomStep(z, vp, dpr, reach, ahead);
      // Zooming out, the scaled set leaves a bare border: a prebuilt set that reaches every edge is shown instead.
      if (preview && !this.dirty.size && !this.covers(this.gen, cam, vp, dpr)) this.takeAhead(z, cam, vp, dpr);
      const pv = preview ? this.preview(ctx, cam, vp, dpr, border) : null;
      if (pv) return pv;
      // Beyond the bound: a prebuilt set within one level takes over (the old set becomes its neighbour).
      const next = preview && !this.dirty.size ? this.takeAhead(z, cam, vp, dpr) : null;
      if (next) {
        const pv2 = this.preview(ctx, cam, vp, dpr, border);
        if (pv2) return pv2;
      }
      // A zoom in progress beyond the scaled set, on a view that costs less drawn directly than a frame's budget: drawn so until the zoom
      // rests, as a light view is. (A set built for each level the wheel crosses was thrown away by the next: at 20 to 37 ms a set where
      // the view drawn directly took 2 ms, the Pan and zoom standard's slow wheel run built 984 tiles.)
      // (and on any view that costs less drawn directly than a set: a large vector drawing at 27 ms direct built sets of up to 2 s, one
      // every few notches, B55)
      // While the zoom moves, no set is built (the next notch throws it away, B55): past the scaled set, a heavy view shows it enlarged as
      // far as a backdrop may be, and only then is drawn directly, as a light one is.
      if (!stable) {
        // (a dense view costs a frame or more drawn directly, on a graphics chip too, whose time the page never sees: it keeps the picture
        // it has, enlarged, until the zoom rests)
        const pv3 = preview ? this.preview(ctx, cam, vp, dpr, border, PREVIEW_MAX_LEVELS) : null;
        if (pv3) return pv3;
        return this.direct(!preview ? (dense ? "zoom, not previewable" : "zoom, light view") : this.dirty.size ? "zoom, edited tiles" : "zoom, past the set");
      }
      this.restarts.key++;
      // Beyond it, with nothing prepared: the old set stays as a backdrop while the new one is built a few tiles a frame.
      // (and so when the zoom comes to rest on a dense canvas: its exact set is built over the scaled one, not in one long frame)
      if (dense && this.gen.frameId === frameId && !this.dirty.size && this.gen.tiles.size && Math.abs(z - this.gen.z) <= BACK_MAX_LEVELS && z - this.gen.z <= BACK_IN_LEVELS) this.toBack();
      else if (dense && !this.dirty.size && this.gen.tiles.size) {
        // (too far to be a backdrop: kept aside, so a zoom back toward it shows it again instead of drawing a heavy view directly)
        const g = this.gen;
        this.gen = null;
        this.clear();
        this.parked = g;
      } else this.clear();
    }
    if (!this.gen) {
      // Build tiles only once the zoom has held still for a frame.
      if (!stable) return this.direct(dense ? "zoom, no set" : "zoom, no set, light");
      this.gen = { key, z, center: cam.center, frameId, vp, tiles: new Map(), measuring: true, buildMs: 0 };
    }
    let off = this.offset(this.gen, cam, vp, dpr);
    // A move that is not whole device pixels (a pointer between pixels: Wayland, scaled screens, touchpads, a glide): while the view moves,
    // the set is kept and drawn at the nearest whole pixel (half a device pixel at most from exact, no blur, no seams); once it rests, it is
    // built again exactly. Throwing the set away on every such move cost a whole set each frame.
    // (resting means not moved since the timer started: a frame slower than the timer, on a heavy canvas, is no rest)
    const moved = !!off && !!this.restAt && (Math.abs(off.ax - this.restAt.ax) > 1e-6 || Math.abs(off.ay - this.restAt.ay) > 1e-6);
    if (off && !off.whole && (!refine || moved || this.holding) && this.gen!.tiles.size) {
      this.restAt = { ax: off.ax, ay: off.ay };
      if (this.refineTimer) clearTimeout(this.refineTimer);
      this.refineTimer = setTimeout(() => {
        this.refineTimer = null;
        this.refineNow = true;
        this.requestFrame();
      }, REFINE_MS);
    } else if (!off || !off.whole) {
      this.restAt = null;
      this.restarts.offset++;
      // Enormous, or resting after an inexact move: start over at this camera (on a dense canvas over the old set, a few tiles a frame).
      if (off && dense && !this.dirty.size && this.gen!.tiles.size) this.toBack();
      else this.clear();
      this.gen = { key, z, center: cam.center, frameId, vp, tiles: new Map(), measuring: true, buildMs: 0 };
      off = { dx: 0, dy: 0, ax: 0, ay: 0, whole: true };
    }
    const g = this.gen!;
    const { dx, dy } = off;
    const m = TILE_CSS; // query margin: every tile touching the viewport lies within it
    const infl: Viewport = { width: vp.width + 2 * m, height: vp.height + 2 * m };
    const { i0, i1, j0, j1 } = this.range(dx, dy, vp, dpr);
    const gd = GUARD_CSS * dpr;
    g.range = { i0, i1, j0, j1 };

    if (this.dirty.size) {
      // (kept tiles of an earlier drop are given up when anything else changes: what they show may be wrong now)
      const other = [...this.dirty].filter((id) => !this.settleIds.has(id));
      if (this.settleIds.size) this.direct(`settle: ${this.dirty.size} changed, ${other.length} not let go (${other.slice(0, 2).map((id) => this.getObject(id)?.kind ?? "gone").join(",")})`);
      if (other.length) this.dropStale();
      // Drop tiles that showed a changed object, or that its new state overlaps.
      for (const [k, t] of g.tiles) {
        for (const id of this.dirty) {
          if (!t.ids.has(id)) continue;
          this.release(t);
          g.tiles.delete(k);
          break;
        }
      }
      for (const id of this.dirty) {
        // (what the tiles leave out, as what is being dragged, needs no tile drawn again where it is now: an Alt-drag's 900 copies, made
        // and lifted in one move, rebuilt the tiles under them in one 160 ms frame, to look as they did)
        if (this.leftOut?.(id)) continue;
        const o = this.getObject(id);
        const po = o && project(o, infl);
        if (!po) continue;
        const e = reach(po);
        const b = { minX: po.box.minX - e, minY: po.box.minY - e, maxX: po.box.maxX + e, maxY: po.box.maxY + e };
        const ia = Math.floor(((b.minX - m) * dpr - dx) / td);
        const ib = Math.floor(((b.maxX - m) * dpr - dx) / td);
        const ja = Math.floor(((b.minY - m) * dpr - dy) / td);
        const jb = Math.floor(((b.maxY - m) * dpr - dy) / td);
        // Only tiles that exist can be stale; bound the loop by them, not by the box.
        const keep = this.settleIds.has(id);
        for (const [k, t] of g.tiles) {
          const [i, j] = k.split(",").map(Number) as [number, number];
          if (i < ia || i > ib || j < ja || j > jb) continue;
          if (keep && !this.stale.has(k)) {
            this.stale.set(k, t);
            this.staleGen = g;
          }
          else this.release(t);
          g.tiles.delete(k);
        }
      }
      this.dirty.clear();
      delete g.list;
    }

    const needed: Array<[number, number]> = [];
    const missing: Array<[number, number]> = [];
    for (let j = j0; j <= j1; j++) {
      for (let i = i0; i <= i1; i++) {
        needed.push([i, j]);
        if (!g.tiles.has(`${i},${j}`)) missing.push([i, j]);
      }
    }
    const buildStart = performance.now();
    // (over a backdrop, a few tiles a frame, from the middle of the view outwards)
    const backEdge = this.back ? this.extent(this.back, cam, vp, dpr) : null;
    if (backEdge && missing.length > 1) {
      const ci = (vp.width * dpr) / 2 - dx, cj = (vp.height * dpr) / 2 - dy;
      const far = ([i, j]: [number, number]): number => ((i + 0.5) * td - ci) ** 2 + ((j + 0.5) * td - cj) ** 2;
      missing.sort((a, b) => far(a) - far(b));
    }
    // A pan over tiles that cost more than half a frame each (B38): the ones it uncovers are built a few a frame, the edge left bare
    // meanwhile, rather than all in the one frame that uncovers them (a whole row at 47 ms a tile stalled the pan for half a second).
    const panning = this.lastOff?.g === g && (dx !== this.lastOff.dx || dy !== this.lastOff.dy);
    const spread = !backEdge && (panning || this.spreading) && this.tileMs > BUILD_MS / 2;
    // (a dense view with nothing to show meanwhile, whose set costs more than drawing it: its tiles a few a frame, the view drawn directly
    // until the set is whole, rather than one frame as long as the whole set, B55)
    if (this.stale.size && this.staleGen !== g) this.dropStale(); // (kept from another set: another zoom or place)
    if (this.stale.size) {
      this.staleAt = { dx, dy, td };
      // (the kept tiles first: they are the ones to replace)
      missing.sort((a, b) => Number(this.stale.has(`${b[0]},${b[1]}`)) - Number(this.stale.has(`${a[0]},${a[1]}`)));
    }
    const kept = this.stale.size > 0 && missing.every(([i, j]) => this.stale.has(`${i},${j}`));
    if (this.stale.size) this.direct(`settle: ${this.stale.size} kept, ${missing.length} missing, ${kept ? "spread" : "all now"}`);
    const done = missing.length ? this.buildTiles(g, missing, dx, dy, vp, dpr, query, drawObjects, reach, backEdge || spread || kept ? BUILD_MS : Infinity) : { built: 0, visible: 0, weight: 0, waiting: false };
    if (done.waiting) this.requestFrame(); // (outlines still being flattened: the tiles next frame)
    // (the tiles built, not the ones missing: over a backdrop a frame builds only what its time allows, and the rest is still missing next frame)
    this.renderedTotal += done.built;
    const visible = done.visible;
    // The backdrop, scaled, under the tiles still to build (clipped to them: nothing shows twice), and what it does not reach (zooming
    // out) drawn exactly there; gone once the set is whole.
    const stillMissing = needed.filter(([i, j]) => !g.tiles.has(`${i},${j}`));
    // (the rest next frame, a few at a time also once the pan stops)
    this.spreading = spread && stillMissing.length > 0;
    if (this.spreading) this.requestFrame();
    if (this.back) {
      if (stillMissing.length && backEdge) {
        const t0 = ctx.getTransform();
        ctx.save();
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.beginPath();
        for (const [i, j] of stillMissing) ctx.rect(i * td + dx, j * td + dy, td, td);
        ctx.clip();
        this.drawScaled(ctx, this.back, cam, vp, dpr);
        if (border && !this.covers(this.back, cam, vp, dpr)) {
          ctx.setTransform(t0);
          this.edge(border, ctx, { l: backEdge.l / dpr, t: backEdge.t / dpr, r: backEdge.r / dpr, b: backEdge.b / dpr });
        }
        ctx.restore();
        this.requestFrame(); // (the rest of the set, next frame)
      } else this.dropBack();
    }

    // (a kept tile whose new one is built is let go; the rest show until theirs are)
    for (const [k, t] of this.stale) if (g.tiles.has(k) || this.staleGen !== g) { this.release(t); this.stale.delete(k); }
    if (this.stale.size) this.requestFrame();
    else this.staleAt = null;
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 1;
    ctx.imageSmoothingEnabled = false;
    for (const [i, j] of needed) {
      const c = (g.tiles.get(`${i},${j}`) ?? this.stale.get(`${i},${j}`))?.canvas;
      if (c) ctx.drawImage(c, gd, gd, td, td, i * td + dx, j * td + dy, td, td);
    }
    ctx.restore();

    // Keep a ring of recently seen tiles for panning back; drop the rest.
    if (g.tiles.size > 3 * needed.length + 16) {
      const keep = new Set<string>();
      for (let j = j0 - RING; j <= j1 + RING; j++) for (let i = i0 - RING; i <= i1 + RING; i++) keep.add(`${i},${j}`);
      for (const [k, t] of g.tiles) {
        if (keep.has(k)) continue;
        this.release(t);
        g.tiles.delete(k);
      }
    }
    // The ring round the view (RING): while moving, on a frame that built nothing, the side the view moves towards first.
    const movedNow = this.lastOff?.g === g && (dx !== this.lastOff.dx || dy !== this.lastOff.dy);
    if (movedNow) this.moveDir = { x: dx - this.lastOff!.dx, y: dy - this.lastOff!.dy };
    this.lastOff = { g, dx, dy };
    const ringDense = this.lastFullMs > this.denseMs || this.lastFullObjects > DENSE_OBJECTS;
    this.ringArgs = ringDense && !this.back && !stillMissing.length ? { g, dx, dy, vp, dpr, query, draw: drawObjects, reach } : null;
    // (not while the move is not whole pixels: that set is built again once the view rests; not when one tile would overrun the frame)
    if (this.ringArgs && movedNow && off.whole && !missing.length && this.idleBuild && this.tileMs <= BUILD_MS / 2) {
      const ring = this.ringMissing(g, dx, dy, vp, dpr);
      if (ring.length) this.ringTotal += this.buildTiles(g, ring, dx, dy, vp, dpr, query, drawObjects, reach, BUILD_MS, RING).built;
    }
    // What the view costs, judged again by every set started for it once its view is whole, built in one frame or a few tiles a frame
    // over a backdrop. (Judged only from sets built in one frame, a view once found dense stayed dense: its sets are built in slices, so
    // one slow build at one zoom made every later zoom, light ones too, build a whole set at each level a wheel crossed.)
    if (g.measuring) {
      g.buildMs! += performance.now() - buildStart;
      // (from the set's first build only: a later frame filling a few tiles weighed just them, and an empty corner made a heavy view light,
      // drawn directly on the next zoom, B55)
      if (missing.length && !done.waiting && !g.weighed) {
        g.weighed = true;
        this.lastFullObjects = done.weight; // (the query found them, weighed with their vertices: 0 on a frame that built nothing)
      }
      if (needed.length && !stillMissing.length) {
        g.measuring = false;
        this.lastFullMs = g.buildMs!;
        this.directMs = 0; // (judged again from this set: a view that has become light is drawn directly again while it zooms)
      }
    }
    if (ahead && this.idleBuild && ringDense && !this.refineTimer) {
      this.aheadArgs = { source: ahead, vp, dpr, reach };
      this.idleTimer = setTimeout(() => this.stepAhead(), IDLE_MS);
    }
    return { tiles: needed.length, rendered: missing.length, visible, preview: false, holes: backEdge ? 0 : stillMissing.length };
  }

  /** The tiles of the ring round the view (RING) not built yet, the side the view last moved towards first. */
  private ringMissing(g: Generation, dx: number, dy: number, vp: Viewport, dpr: number): Array<[number, number]> {
    const { i0, i1, j0, j1 } = this.range(dx, dy, vp, dpr);
    const out: Array<[number, number]> = [];
    for (let j = j0 - RING; j <= j1 + RING; j++)
      for (let i = i0 - RING; i <= i1 + RING; i++) if ((i < i0 || i > i1 || j < j0 || j > j1) && !g.tiles.has(`${i},${j}`)) out.push([i, j]);
    // (content moving right on the screen uncovers the left: the tiles away from the move's direction come first)
    const ci = (i0 + i1) / 2, cj = (j0 + j1) / 2, { x, y } = this.moveDir;
    return out.sort((a, b) => ((a[0] - ci) * x + (a[1] - cj) * y) - ((b[0] - ci) * x + (b[1] - cj) * y));
  }

  /** The tile range of a set seen from a camera offset by (dx, dy) device px. */
  private range(dx: number, dy: number, vp: Viewport, dpr: number): { i0: number; i1: number; j0: number; j1: number } {
    const td = TILE_CSS * dpr;
    return {
      i0: Math.floor(-dx / td),
      i1: Math.floor((Math.ceil(vp.width * dpr) - 1 - dx) / td),
      j0: Math.floor(-dy / td),
      j1: Math.floor((Math.ceil(vp.height * dpr) - 1 - dy) / td),
    };
  }

  /**
   * Render the `missing` tiles of `g` (seen from a camera offset by dx, dy device px), stopping after `budgetMs`
   * once at least one is done. Returns how many were built and how many objects the query found.
   */
  private buildTiles(...args: Parameters<TileCache["buildTilesIn"]>): ReturnType<TileCache["buildTilesIn"]> {
    const t0 = performance.now();
    try {
      return this.buildTilesIn(...args);
    } finally {
      this.buildFrameMs += performance.now() - t0;
    }
  }
  private buildTilesIn(
    g: Generation,
    missing: ReadonlyArray<[number, number]>,
    dx: number,
    dy: number,
    vp: Viewport,
    dpr: number,
    query: QueryVisible,
    drawObjects: DrawObjects,
    reach: Reach,
    budgetMs: number,
    rings = 0,
  ): { built: number; visible: number; weight: number; waiting: boolean } {
    const td = TILE_CSS * dpr;
    const gd = GUARD_CSS * dpr; // guard in device px (an integer whenever td is)
    const m = TILE_CSS * (1 + rings); // query margin: every tile touching the viewport (grown by `rings` tiles) lies within it
    const infl: Viewport = { width: vp.width + 2 * m, height: vp.height + 2 * m };
    const start = performance.now();
    // (only what may reach the tiles to build: a pan that uncovers one column of tiles worked out every curve in view, B55)
    let ia = Infinity, ib = -Infinity, ja = Infinity, jb = -Infinity;
    for (const [i, j] of missing) { if (i < ia) ia = i; if (i > ib) ib = i; if (j < ja) ja = j; if (j > jb) jb = j; }
    const within = { minX: (ia * td + dx) / dpr + m - GUARD_CSS, minY: (ja * td + dy) / dpr + m - GUARD_CSS, maxX: ((ib + 1) * td + dx) / dpr + m + GUARD_CSS, maxY: ((jb + 1) * td + dy) / dpr + m + GUARD_CSS };
    // (a new zoom's outlines are flattened within the budget too, over as many frames as they take; no tile is drawn until all are there,
    // so none is drawn with a path missing)
    // (a set built over several frames, where it stands: what its whole view holds is found once and kept while it does not move, rather
    // than found again on every frame for the tiles left, B55. A pan's strip keeps its own small query)
    const rg = g.range;
    const full = rings === 0 && rg && missing.length * 2 >= (rg.i1 - rg.i0 + 1) * (rg.j1 - rg.j0 + 1) ? `${dx},${dy},${rg.i0},${rg.i1},${rg.j0},${rg.j1},${vp.width},${vp.height}` : null;
    let list: readonly ProjectedObject[];
    if (full && g.listKey === full && g.list) list = g.list;
    else {
      const all = full && rg ? { minX: (rg.i0 * td + dx) / dpr + m - GUARD_CSS, minY: (rg.j0 * td + dy) / dpr + m - GUARD_CSS, maxX: ((rg.i1 + 1) * td + dx) / dpr + m + GUARD_CSS, maxY: ((rg.j1 + 1) * td + dy) / dpr + m + GUARD_CSS } : within;
      const found = flatBudget(budgetMs, () => query(infl, all));
      if (found.waiting) return { built: 0, visible: found.value.length, weight: 0, waiting: true };
      list = found.value;
      if (full) {
        g.list = list;
        g.listKey = full;
      }
    }
    let built = 0;
    for (const [i, j] of missing) {
      if (built && performance.now() - start > budgetMs) break;
      built++;
      // Rendered tile rect (with guard) in the inflated viewport's CSS coordinates.
      const l = (i * td + dx) / dpr + m - GUARD_CSS;
      const t = (j * td + dy) / dpr + m - GUARD_CSS;
      const r = { l, t, r: l + TILE_CSS + 2 * GUARD_CSS, b: t + TILE_CSS + 2 * GUARD_CSS };
      const near = (q: { l: number; t: number; r: number; b: number }): ProjectedObject[] =>
        list.filter((po) => {
          const e = reach(po);
          return po.box.maxX + e >= q.l && po.box.minX - e <= q.r && po.box.maxY + e >= q.t && po.box.minY - e <= q.b;
        });
      let mine = near(r);
      // An adjustment shape (ADR 0188) reads what is drawn under it, as far as its blur reaches: the tile is drawn with that much more room
      // round it (what lies there drawn too), and its middle kept, so a blur never ends at a tile's edge.
      const more = Math.ceil(Math.max(0, ...mine.filter((po) => isBackdrop(po.obj)).map(reach)) - GUARD_CSS);
      if (more > 0) mine = near({ l: r.l - more, t: r.t - more, r: r.r + more, b: r.b + more });
      const tile: Tile = { canvas: null, ids: new Set(mine.map((po) => po.obj.id)), pending: false };
      if (mine.length) {
        const sw = this.heavy;
        const canvas = this.pool.pop() ?? document.createElement("canvas");
        const size = td + 2 * gd;
        if (canvas.width !== size) canvas.width = size;
        if (canvas.height !== size) canvas.height = size;
        // (a heavy view's tile is drawn by the processor on a scratch canvas, then copied to the card once: shown from the processor's memory
        // it went to the card again on every frame)
        const draw = sw ? (this.scratch ??= document.createElement("canvas")) : canvas;
        if (draw.width !== size) draw.width = size;
        if (draw.height !== size) draw.height = size;
        const tctx = draw.getContext("2d", sw ? SOFTWARE : undefined)!;
        tctx.setTransform(1, 0, 0, 1, 0, 0);
        tctx.globalAlpha = 1;
        tctx.clearRect(0, 0, size, size);
        // Inflated CSS coords → this tile's device pixels (all offsets are whole device pixels).
        if (more > 0) {
          const md = Math.ceil(more * dpr);
          const big = sw ? (this.roomySoft ??= document.createElement("canvas")) : (this.roomy ??= document.createElement("canvas"));
          big.width = size + 2 * md; // (also clears it)
          big.height = size + 2 * md;
          const bctx = big.getContext("2d", sw ? SOFTWARE : undefined)!;
          bctx.setTransform(dpr, 0, 0, dpr, -(i * td + dx) - m * dpr + gd + md, -(j * td + dy) - m * dpr + gd + md);
          tile.pending = drawObjects(bctx, mine, list, infl);
          tctx.drawImage(big, md, md, size, size, 0, 0, size, size);
        } else {
          tctx.setTransform(dpr, 0, 0, dpr, -(i * td + dx) - m * dpr + gd, -(j * td + dy) - m * dpr + gd);
          tile.pending = drawObjects(tctx, mine, list, infl);
        }
        if (sw) {
          const cctx = canvas.getContext("2d")!;
          cctx.setTransform(1, 0, 0, 1, 0, 0);
          cctx.globalAlpha = 1;
          cctx.globalCompositeOperation = "copy";
          cctx.drawImage(draw, 0, 0);
          cctx.globalCompositeOperation = "source-over";
        }
        tile.canvas = canvas;
      }
      g.tiles.set(`${i},${j}`, tile);
    }
    if (built) this.tileMs = 0.7 * this.tileMs + 0.3 * ((performance.now() - start) / built);
    return { built, visible: list.length, weight: weightOf(list), waiting: false };
  }

  /** One idle slice: build some tiles of the next prebuilt set, and schedule the next slice while any remain. */
  private stepAhead(): void {
    this.idleTimer = null;
    const a = this.aheadArgs;
    const cur = this.gen;
    if (!a || !cur || this.dirty.size || !this.idleBuild) return;
    const r = this.ringArgs;
    if (r && r.g === cur) {
      const ring = this.ringMissing(cur, r.dx, r.dy, r.vp, r.dpr);
      if (ring.length) {
        this.ringTotal += this.buildTiles(cur, ring, r.dx, r.dy, r.vp, r.dpr, r.query, r.draw, r.reach, SLICE_MS, RING).built;
        this.idleTimer = setTimeout(() => this.stepAhead(), 0);
        return;
      }
    }
    for (const dz of AHEAD_LEVELS) {
      let g = this.ahead.get(dz);
      if (!g) {
        const made = a.source(dz);
        if (!made) continue;
        // One query for the whole set, not one per slice (its camera and viewport are fixed, and an edit drops the set).
        let found: ProjectedObject[] | null = null;
        // (kept only when whole: made within a slice's budget, paths not flattened yet are left out of it, and a kept list missing them drew
        // the set's tiles without them, the shapes gone until the view was drawn again)
        const src = {
          ...made,
          query: (v: Viewport) => {
            if (found) return found;
            const list = made.query(v);
            if (!flatPending()) found = list;
            return list;
          },
        };
        g = {
          key: `${cur.frameId}|${src.cam.zi}|${src.cam.zf}|${a.dpr}`,
          z: src.cam.zi + src.cam.zf,
          center: src.cam.center,
          frameId: cur.frameId,
          vp: a.vp,
          tiles: new Map(),
          range: this.range(0, 0, a.vp, a.dpr),
          ahead: src,
        };
        this.ahead.set(dz, g);
      }
      const { i0, i1, j0, j1 } = this.range(0, 0, a.vp, a.dpr);
      const missing: Array<[number, number]> = [];
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) if (!g.tiles.has(`${i},${j}`)) missing.push([i, j]);
      if (!missing.length) continue;
      const src = g.ahead!;
      this.buildTiles(g, missing, 0, 0, a.vp, a.dpr, src.query, src.draw, a.reach, SLICE_MS);
      this.idleTimer = setTimeout(() => this.stepAhead(), 0);
      return;
    }
  }

  /** Make the prebuilt set within one level of zoom `z` that covers the view the current set; the old one becomes its neighbour. */
  private takeAhead(z: number, cam: Camera, vp: Viewport, dpr: number): Generation | null {
    const old = this.gen!;
    for (const dz of AHEAD_LEVELS) {
      const g = this.ahead.get(dz);
      if (!g || !g.tiles.size || Math.abs(g.z - z) > PREVIEW_MAX_LEVELS) continue;
      // A set deeper than the camera is scaled down and leaves a border of bare background (zooming in): take the other one.
      if (!this.covers(g, cam, vp, dpr)) continue;
      // (the other prebuilt sets stay: a zoom out that goes on past this one takes the farther one next)
      this.ahead.delete(dz);
      this.stopIdle();
      delete g.ahead;
      this.gen = g;
      const was = this.ahead.get(-dz);
      if (was) for (const t of was.tiles.values()) this.release(t);
      // (a zoom step's set still being made is let go: only a whole set is worth keeping for the way back)
      if (this.whole(old) && !old.ahead) this.ahead.set(-dz, old);
      else {
        this.ahead.delete(-dz);
        for (const t of old.tiles.values()) this.release(t);
      }
      return g;
    }
    return null;
  }

  /** Whether the tiles of `g`, scaled to this camera, reach every edge of the viewport. */
  private covers(g: Generation, cam: Camera, vp: Viewport, dpr: number): boolean {
    const e = this.extent(g, cam, vp, dpr);
    const slack = 1;
    return !!e && e.l <= slack && e.t <= slack && e.r >= vp.width * dpr - slack && e.b >= vp.height * dpr - slack;
  }

  /** Where the tiles of `g`, scaled to this camera, reach on the screen (device px; null when not a finite place). */
  private extent(g: Generation, cam: Camera, vp: Viewport, dpr: number): { l: number; t: number; r: number; b: number } | null {
    const dz = cam.zi + cam.zf - g.z;
    const s = 2 ** dz;
    const f = 2 ** cam.zf;
    const ox = (vp.width / 2 + D.diffToNumber(g.center.x, cam.center.x, cam.zi) * f) * dpr - (g.vp.width / 2) * dpr * s;
    const oy = (vp.height / 2 + D.diffToNumber(g.center.y, cam.center.y, cam.zi) * f) * dpr - (g.vp.height / 2) * dpr * s;
    if (!Number.isFinite(ox) || !Number.isFinite(oy) || !g.range) return null;
    // Only a whole range counts (a prebuilt set still being made, or tiles kept from panning, leave holes in their box).
    const { i0, i1, j0, j1 } = g.range;
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) if (!g.tiles.has(`${i},${j}`)) return null;
    const td = TILE_CSS * dpr * s;
    // (no further than the set's own view, where its tiles are drawn scaled: a whole tile row reaches past it, and is not shown scaled)
    const v = viewOf(ox, oy, g, dpr, s);
    return { l: Math.max(ox + i0 * td, v.l), t: Math.max(oy + j0 * td, v.t), r: Math.min(ox + (i1 + 1) * td, v.r), b: Math.min(oy + (j1 + 1) * td, v.b) };
  }

  /**
   * Draw the current tile set scaled to this camera's zoom, if allowed: same
   * DPR, no pending edits, and within PREVIEW_MAX_LEVELS. Schedules an exact
   * refinement for when the zoom stops. Areas the set never covered (the
   * border after zooming out with no prebuilt set to take over) are drawn
   * directly by `border`, so the view is never cut off.
   */
  /** The current set becomes the backdrop of the next. */
  /** One frame of a zoom on a dense view: fill the set being made at a zoom step, or start the next one when the set is stretched too far. */
  private zoomStep(z: number, vp: Viewport, dpr: number, reach: Reach, ahead: AheadSource): void {
    let g = this.gen!;
    const whole = (x: Generation): boolean => this.whole(x);
    // (a set still being made that the zoom has left two steps behind is given up for one where the view is now; the backdrop stays)
    if (Math.abs(z - g.z) > ZOOM_STEP && (whole(g) || !g.ahead || Math.abs(z - g.z) > 2 * ZOOM_STEP)) {
      const qz = Math.round(z / ZOOM_STEP) * ZOOM_STEP;
      const made = qz !== g.z ? ahead(qz - z) : null;
      if (made) {
        let found: ProjectedObject[] | null = null;
        // (kept only when whole: whether the budget left paths out is known after the query, not before; a list kept short drew the set
        // without the shapes not flattened yet, things vanishing as a zoom came to rest)
        const src = {
          ...made,
          query: (v: Viewport) => {
            if (found) return found;
            const list = made.query(v);
            if (!flatPending()) found = list;
            return list;
          },
        };
        // (a whole set becomes the backdrop; one still being made is dropped and the backdrop kept)
        if (!whole(g)) this.direct(this.back ? "step over unfinished, back kept" : `step over unfinished, NO back (${g.ahead ? "step" : "rest"} set)`);
        if (whole(g)) { this.dropBack(); this.back = g; } else for (const t of g.tiles.values()) this.release(t);
        // (the prebuilt sets stay: dropped here, at a zoom's first step, the ones a zoom out takes over from were gone just before they
        // were needed, and every step left a border drawn exactly)
        this.stopIdle();
        g = this.gen = { key: `${g.frameId}|${made.cam.zi}|${made.cam.zf}|${dpr}`, z: made.cam.zi + made.cam.zf, center: made.cam.center, frameId: g.frameId, vp, tiles: new Map(), range: this.range(0, 0, vp, dpr), ahead: src };
      }
    }
    if (!g.ahead || whole(g)) return;
    const { i0, i1, j0, j1 } = g.range!;
    const missing: Array<[number, number]> = [];
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) if (!g.tiles.has(`${i},${j}`)) missing.push([i, j]);
    this.buildTiles(g, missing, 0, 0, vp, dpr, g.ahead.query, g.ahead.draw, reach, BUILD_MS);
  }

  /** Whether set `x` has every tile of its range. */
  private whole(x: Generation): boolean {
    if (!x.range) return false;
    for (let j = x.range.j0; j <= x.range.j1; j++) for (let i = x.range.i0; i <= x.range.i1; i++) if (!x.tiles.has(`${i},${j}`)) return false;
    return true;
  }

  private toBack(): void {
    // (a set still being built over a backdrop is dropped instead: the backdrop is the whole picture; a whole one, a zoom step's, replaces it)
    if (this.back && this.gen && !this.whole(this.gen)) for (const t of this.gen.tiles.values()) this.release(t);
    else if (this.gen) {
      if (this.back) this.dropBack();
      this.back = this.gen;
    }
    this.gen = null;
    this.dropAhead();
  }

  private dropBack(): void {
    if (this.back) for (const t of this.back.tiles.values()) this.release(t);
    this.back = null;
  }

  private edgeLayer: HTMLCanvasElement | null = null;
  /** The last exact edge, copied to the graphics chip (drawn from here until the edge is drawn again). */
  private edgeShown: HTMLCanvasElement | null = null;
  /**
   * The border drawn exactly, by the processor on a layer of its own and copied in: drawn on the page's canvas, a large drawing's border
   * sent all its curves to the graphics card on every frame of a zoom out (B55).
   */
  /** Time the edge took this frame (reported in the frame's stats). */
  private edgeMs = 0;

  private edge(border: DrawBorder, ctx: CanvasRenderingContext2D, hole: { l: number; t: number; r: number; b: number }): void {
    const t0 = performance.now();
    try {
      this.edgeOn(border, ctx, hole);
    } finally {
      this.edgeMs += performance.now() - t0;
    }
  }

  private edgeOn(border: DrawBorder, ctx: CanvasRenderingContext2D, hole: { l: number; t: number; r: number; b: number }): void {
    if (!this.heavy) {
      border(() => ctx, hole);
      return;
    }
    // (the same edge as last frame, while the view and the canvas hold still: the set filling in over several frames drew it again each frame)
    const t = ctx.getTransform();
    const key = `${this.lastKey}|${this.edits}|${hole.l},${hole.t},${hole.r},${hole.b}|${t.a},${t.e},${t.f}|${ctx.canvas.width}x${ctx.canvas.height}`;
    if (key === this.edgeKey) {
      if (this.edgeDrawn) this.putEdge(ctx, this.edgeShown!, hole, t);
      return;
    }
    // While a zoom goes on: the last exact edge stretched as the zoom moved it (as the tiles are), drawn exactly again at most every EDGE_MS:
    // zoomed far out the edge is most of the window, and drawing it exactly on every frame dropped a zoom to 35 frames a second.
    const base = `${this.edits}|${t.a},${t.e},${t.f}|${ctx.canvas.width}x${ctx.canvas.height}`;
    const eh = this.edgeHole, now = performance.now();
    if (this.edgeDrawn && eh && base === this.edgeBase && now - this.edgeAt < Math.max(EDGE_MS, 2 * this.edgeCost) && hole.r > hole.l && hole.b > hole.t && eh.r > eh.l && eh.b > eh.t) {
      const sx = (hole.r - hole.l) / (eh.r - eh.l), sy = (hole.b - hole.t) / (eh.b - eh.t);
      ctx.save();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.beginPath();
      ctx.rect(0, 0, ctx.canvas.width, ctx.canvas.height);
      ctx.rect(hole.l * t.a + t.e, hole.t * t.d + t.f, (hole.r - hole.l) * t.a, (hole.b - hole.t) * t.d);
      ctx.clip("evenodd");
      ctx.setTransform(sx, 0, 0, sy, t.e - sx * t.e + t.a * (hole.l - sx * eh.l), t.f - sy * t.f + t.d * (hole.t - sy * eh.t));
      ctx.drawImage(this.edgeShown!, 0, 0);
      ctx.restore();
      this.requestFrame(); // (drawn exactly once the time is up, also when the view has come to rest)
      return;
    }
    this.edgeKey = key;
    this.edgeBase = base;
    this.edgeHole = { ...hole };
    this.edgeAt = now;
    let lc: CanvasRenderingContext2D | null = null;
    const layer = (this.edgeLayer ??= document.createElement("canvas"));
    border(() => {
      if (lc) return lc;
      // (at full resolution: a quarter was a fifth of the border unlike the exact picture, for no time measured)
      layer.width = ctx.canvas.width; // (also clears it)
      layer.height = ctx.canvas.height;
      lc = layer.getContext("2d", SOFTWARE)!;
      lc.setTransform(t);
      return lc;
    }, hole);
    this.edgeDrawn = !!lc;
    // (the time counted from the end of the drawing, and at least twice what it took: an edge of 90 ms, zoomed out over 10,000 things, was
    // drawn again on every frame, its 80 ms gone before it was done)
    this.edgeCost = performance.now() - now;
    this.edgeAt = performance.now();
    if (lc) {
      // (sent to the graphics chip once, here, and drawn from there until the edge is drawn again: the processor's layer drawn in went up
      // whole on every frame it was used, 430 ms of a zoom. Drawn on the chip instead, its curves cost more still, B55)
      const shown = (this.edgeShown ??= document.createElement("canvas"));
      shown.width = layer.width; // (also clears it)
      shown.height = layer.height;
      shown.getContext("2d")!.drawImage(layer, 0, 0);
      this.putEdge(ctx, shown, hole, t);
    }
  }

  private edgeKey = "";
  private edgeDrawn = false;
  private edgeBase = "";
  private edgeHole: { l: number; t: number; r: number; b: number } | null = null;
  private edgeAt = 0;
  private edgeCost = 0;
  /** Edits and loaded pictures seen: what the edge shows may have changed. */
  private edits = 0;

  /** Copies the border in: only the strips round the hole (the tiles cover the hole), not the whole window: on a weak graphics chip the
   *  layer's whole area went up to it on every frame of a zoom. */
  private putEdge(ctx: CanvasRenderingContext2D, layer: HTMLCanvasElement, hole: { l: number; t: number; r: number; b: number }, t: DOMMatrix): void {
    const strips = this.strips(layer.width, layer.height, hole, t);
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    if (!strips) ctx.drawImage(layer, 0, 0);
    else for (const [x, y, w, h] of strips) ctx.drawImage(layer, x, y, w, h, x, y, w, h);
    ctx.restore();
  }
  /** The device-pixel strips of a W × H layer round `hole` (CSS px under transform `t`), or null when there is no hole. */
  private strips(W: number, Hh: number, hole: { l: number; t: number; r: number; b: number }, t: DOMMatrix): Array<[number, number, number, number]> | null {
    const clamp = (v: number, hi: number): number => Math.max(0, Math.min(hi, Math.round(v)));
    const l = clamp(hole.l * t.a + t.e - 1, W), r = clamp(hole.r * t.a + t.e + 1, W), tp = clamp(hole.t * t.d + t.f - 1, Hh), b = clamp(hole.b * t.d + t.f + 1, Hh);
    if (r <= l || b <= tp) return null;
    return ([[0, 0, W, tp], [0, b, W, Hh - b], [0, tp, l, b - tp], [r, tp, W - r, b - tp]] as Array<[number, number, number, number]>).filter(([, , w, h]) => w > 0 && h > 0);
  }

  private preview(ctx: CanvasRenderingContext2D, cam: Camera, vp: Viewport, dpr: number, border?: DrawBorder, inLevels = PREVIEW_IN_LEVELS): TileFrame | null {
    const g = this.gen!;
    const dz = cam.zi + cam.zf - g.z;
    if (this.dirty.size) return this.direct("preview: edited");
    if (!g.key.endsWith(`|${dpr}`)) return this.direct("preview: pixel ratio");
    if (Math.abs(dz) > PREVIEW_MAX_LEVELS || dz > inLevels) return this.direct(`preview: ${dz > 0 ? "in" : "out"} ${Math.abs(dz).toFixed(1)} levels`);
    if (!g.tiles.size && !this.back) return this.direct("preview: no tiles");
    // A set still being built (its holes) shows its backdrop under it, where it has no tile yet.
    let base: Generation = g;
    const back = this.back && !this.extent(g, cam, vp, dpr) ? this.backUnder(ctx, g, cam, vp, dpr) : null;
    if (back) base = back;
    // (a zoom step's set still being made, with nothing under its holes: they would show bare, things vanishing while the zoom goes on)
    if (!back && g.ahead && !this.whole(g)) return this.direct("preview: step set unfinished");
    const n = this.drawScaled(ctx, g, cam, vp, dpr);
    if (n < 0) return this.direct("preview: scaled failed");
    if (border && !this.covers(g, cam, vp, dpr) && !this.covers(base, cam, vp, dpr)) {
      const e = this.extent(base, cam, vp, dpr) ?? this.extent(g, cam, vp, dpr);
      // (empty tiles are not drawn, but their place is covered: nothing of them was there)
      this.edge(border, ctx, e ? { l: e.l / dpr, t: e.t / dpr, r: e.r / dpr, b: e.b / dpr } : { l: 0, t: 0, r: 0, b: 0 });
    }
    if (this.refineTimer) clearTimeout(this.refineTimer);
    this.refineTimer = setTimeout(() => {
      this.refineTimer = null;
      this.refineNow = true; // the next frame counts as stable and is rendered exactly
      this.requestFrame();
    }, REFINE_MS);
    let holes = 0;
    if (!back && g.range) for (let j = g.range.j0; j <= g.range.j1; j++) for (let i = g.range.i0; i <= g.range.i1; i++) if (!g.tiles.has(`${i},${j}`)) holes++;
    return { tiles: n, rendered: 0, visible: 0, preview: true, holes };
  }

  /** The backdrop drawn scaled everywhere but on the tiles `g` has; the backdrop, or null when it cannot be placed. */
  private backUnder(ctx: CanvasRenderingContext2D, g: Generation, cam: Camera, vp: Viewport, dpr: number): Generation | null {
    const back = this.back!;
    const s = 2 ** (cam.zi + cam.zf - g.z);
    const f = 2 ** cam.zf;
    const ox = (vp.width / 2 + D.diffToNumber(g.center.x, cam.center.x, cam.zi) * f) * dpr - (g.vp.width / 2) * dpr * s;
    const oy = (vp.height / 2 + D.diffToNumber(g.center.y, cam.center.y, cam.zi) * f) * dpr - (g.vp.height / 2) * dpr * s;
    if (!Number.isFinite(ox) || !Number.isFinite(oy) || !back.key.endsWith(`|${dpr}`)) return null;
    const td = TILE_CSS * dpr;
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.beginPath();
    ctx.rect(0, 0, vp.width * dpr, vp.height * dpr);
    // (the same rounding as drawScaled, so the edges meet)
    for (const k of g.tiles.keys()) {
      const [i, j] = k.split(",").map(Number) as [number, number];
      const x0 = Math.floor(ox + i * td * s), y0 = Math.floor(oy + j * td * s);
      ctx.rect(x0, y0, Math.ceil(ox + (i + 1) * td * s) - x0, Math.ceil(oy + (j + 1) * td * s) - y0);
    }
    ctx.clip("evenodd");
    const n = this.drawScaled(ctx, back, cam, vp, dpr);
    ctx.restore();
    return n < 0 ? null : back;
  }

  /** The tiles of set `g` drawn scaled and placed for this camera; how many were drawn (-1: it cannot be placed). */
  private drawScaled(ctx: CanvasRenderingContext2D, g: Generation, cam: Camera, vp: Viewport, dpr: number): number {
    const dz = cam.zi + cam.zf - g.z;
    const s = 2 ** dz;
    const f = 2 ** cam.zf;
    // Device position of the set's reference point (its viewport's top-left) under this camera.
    const ox = (vp.width / 2 + D.diffToNumber(g.center.x, cam.center.x, cam.zi) * f) * dpr - (g.vp.width / 2) * dpr * s;
    const oy = (vp.height / 2 + D.diffToNumber(g.center.y, cam.center.y, cam.zi) * f) * dpr - (g.vp.height / 2) * dpr * s;
    if (!Number.isFinite(ox) || !Number.isFinite(oy)) return -1;
    const td = TILE_CSS * dpr;
    const gd = GUARD_CSS * dpr;
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 1;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "low";
    // Only the set's own view is shown scaled: a whole tile row reaches past its edge (800 px of view is not a whole number of tiles), and that
    // part, scaled down while zooming out, would stand where the border is drawn exactly (`extent` stops at the same place).
    const v = viewOf(ox, oy, g, dpr, s);
    ctx.beginPath();
    ctx.rect(v.l, v.t, v.r - v.l, v.b - v.t);
    ctx.clip();
    let n = 0;
    for (const [k, t] of g.tiles) {
      if (!t.canvas) continue;
      const [i, j] = k.split(",").map(Number) as [number, number];
      // Tiles are positioned in the set's frame (at its own camera, tile i starts at i·td).
      // Whole device pixels, shared by neighbours (rounded outwards), so scaling leaves no hairline seams between tiles.
      const x0 = Math.floor(ox + i * td * s);
      const y0 = Math.floor(oy + j * td * s);
      ctx.drawImage(t.canvas, gd, gd, td, td, x0, y0, Math.ceil(ox + (i + 1) * td * s) - x0, Math.ceil(oy + (j + 1) * td * s) - y0);
      n++;
    }
    ctx.restore();
    return n;
  }

  /**
   * Device-pixel offset of the current view from the generation's, rounded to whole pixels (`whole`: it was whole already), or null
   * when it is enormous or not a number.
   */
  private offset(g: Generation, cam: Camera, vp: Viewport, dpr: number): { dx: number; dy: number; ax: number; ay: number; whole: boolean } | null {
    const f = 2 ** cam.zf;
    const ax = (D.diffToNumber(g.center.x, cam.center.x, cam.zi) * f + (vp.width - g.vp.width) / 2) * dpr;
    const ay = (D.diffToNumber(g.center.y, cam.center.y, cam.zi) * f + (vp.height - g.vp.height) / 2) * dpr;
    const dx = Math.round(ax);
    const dy = Math.round(ay);
    this.restarts.lastOffset = { ax, ay };
    if (!Number.isFinite(ax) || !Number.isFinite(ay) || Math.abs(dx) > 2 ** 30 || Math.abs(dy) > 2 ** 30) return null;
    return { dx, dy, ax, ay, whole: Math.abs(ax - dx) <= 1e-6 && Math.abs(ay - dy) <= 1e-6 };
  }

  private release(t: Tile): void {
    if (t.canvas && this.pool.length < MAX_POOL) this.pool.push(t.canvas);
    t.canvas = null;
  }
}
