/**
 * The page's side of the picture drawn off the page (ADR 0210, scene-worker.ts). The page shows the newest picture, moved and scaled to the
 * view as it is now (one copy per frame, whatever the drawing holds), and asks for the view it shows whenever that picture is not exactly it:
 * while the view moves the picture may be a little soft; at rest it is the exact one. What is being changed (a drag) and what changed since
 * the picture was asked for are drawn on the page over it, from the document as it is.
 */
import { realGpu } from "./gpu";
import * as D from "../core/dyadic";
import type { Camera, Viewport } from "../core/camera";
import type { Frame, FrameCamera } from "../core/frames";
import { fromLocal, levelsBetween, localCamera, serializeFrameCamera } from "../core/frames";
import { cameraIn } from "../scene/frame-index";
import type { FrameRecord } from "../core/frames";
import type { DocumentStore } from "../doc/document-store";
import type { CanvasObject, ObjectId } from "../doc/model";
import { serializeObject } from "../doc/model";
import { isTexture } from "../doc/texture";
import { onFontRead } from "../app/font-loader";
import { bundledFontBytes } from "../text/inter";
import type { SceneTheme } from "./scene-renderer";
import { GHOST_MAX, GHOST_OPACITY } from "./scene-view";
import type { FromWorker, ToWorker } from "./scene-worker";

/** Room drawn round the view (CSS px), so a pan shows drawn content before the next picture comes. */
const MARGIN = 160;
/** How many levels further out than the view the picture under it is made (8 times as wide): a zoom out or a far pan never shows an edge. */
const COVER = 3;
/** How many pictures are kept (each about the window's size): the view's own, the ones further out made at rest, the last of a move. */
const KEPT = 3;
/** How many levels apart in size a kept picture may be and still be shown under the view (further, it is mush or a speck). */
const NEAR = 6;

interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}
/** The area two rects share (device px²). */
const overlap = (a: Rect, b: Rect): number => Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
/** The parts of `v` outside `r`: up to four strips (above, below, left, right), none when `r` covers it. */
function around(v: Rect, r: Rect): Rect[] {
  const x0 = Math.max(v.x, Math.min(r.x, v.x + v.w)), x1 = Math.min(v.x + v.w, Math.max(r.x + r.w, v.x));
  const y0 = Math.max(v.y, Math.min(r.y, v.y + v.h)), y1 = Math.min(v.y + v.h, Math.max(r.y + r.h, v.y));
  return [
    { x: v.x, y: v.y, w: v.w, h: y0 - v.y },
    { x: v.x, y: y1, w: v.w, h: v.y + v.h - y1 },
    { x: v.x, y: y0, w: x0 - v.x, h: y1 - y0 },
    { x: x1, y: y0, w: v.x + v.w - x1, h: y1 - y0 },
  ].filter((s) => s.w > 0 && s.h > 0);
}
/** Up to how many dragged things are drawn on the page while their own picture is not there yet (more would hold its frames). */
const LIVE_MAX = 100;
/** A drag of things, as the editor previews it: `dx`, `dy` in the units of `frame`. */
export interface Drag {
  readonly ids: readonly ObjectId[];
  readonly frame: Frame;
  readonly dx: D.Dyadic;
  readonly dy: D.Dyadic;
}
/** How far a drag has moved things on screen under the view `fc` (CSS px). */
export function dragShift(fc: FrameCamera, d: Drag): [number, number] {
  const cam = localCamera(fc);
  const L = levelsBetween(fc.f, d.frame);
  const k = 2 ** cam.zf;
  return [D.diffToNumber(D.shift(d.dx, -L), D.ZERO, cam.zi) * k, D.diffToNumber(D.shift(d.dy, -L), D.ZERO, cam.zi) * k];
}
/** How many frames ahead a moving view is asked for: about how long a picture takes to come. */
const LEAD = 3;
/** How long the view stays still before it is at rest and its exact picture is asked for (ms; under the view's redraw at rest, 150 ms). */
const REST_MS = 60;
const zOf = (z: number): { zi: number; zf: number } => ({ zi: Math.floor(z), zf: z - Math.floor(z) });
/**
 * A view showing this many things or more is drawn off the page; one showing under VIEW_LIGHT draws fast enough on it, exact in every
 * frame (deep in a drawing, a few things fill the view: never a picture blown up). Between the two it stays as it was, so it never flips
 * back and forth. Before any view is counted, a canvas this large is taken as busy.
 */
export const VIEW_BUSY = 300;
const VIEW_LIGHT = 150;

/** Whether the painter off the page draws this object as the page does (no pictures, videos, textures, effects that need the page). */
export const drawnOffPage = (o: CanvasObject): boolean =>
  (o.kind === "path" || o.kind === "text" || o.kind === "stroke") && !o.adjust && !o.blend && !o.mask && !(o.kind === "path" && (isTexture(o.fill) || isTexture(o.stroke)));

interface Ask {
  id: number;
  key: string;
  /** 0: the picture under the view (COVER levels further out), -1: the view's own, -2: only the things dragged (`layer`). */
  wide: number;
  /** The things dragged, drawn with it at `layerCam` (a view's own picture asked as a drag starts). */
  layerCam?: Camera;
  frame: Frame;
  cam: Camera;
  vp: Viewport;
  dpr: number;
  rev: number;
  skip: string;
  msg: ToWorker;
  /** Asked before the document was loaded again: its picture is of the one before, and is not shown. */
  stale?: true;
}

interface Picture {
  bitmap: ImageBitmap;
  frame: Frame;
  cam: Camera;
  vp: Viewport;
  dpr: number;
  rev: number;
  skip: string;
  whole: boolean;
  /** Made COVER levels out, to be under the view. */
  cover: boolean;
}

export class ScenePicture {
  private worker: Worker | null = null;
  private pic: Picture | null = null;
  /**
   * The last pictures made (KEPT): the view's own (`pic`), the newest made COVER levels further out (shown in the strips of the view the
   * view's own leaves, so a zoom out or a far pan never shows an edge), and the last of a move.
   */
  private kept: Picture[] = [];
  /**
   * The painter draws one view at a time: the one it draws now (`drawing`) and the newest asked since (`next`, replaced by each newer ask).
   * Every picture it sends is shown, as it is newer than the one shown: while the view moves, pictures keep coming, each a little behind.
   */
  private drawing: Ask | null = null;
  private next: Ask | null = null;
  /**
   * The things being dragged, drawn once at their place in the document (`skip` holds their ids): shown moved by the drag on the view's
   * picture made without them, so a drag of any number of things costs the page one copy. Kept after the drop (`settle`) until the view's
   * picture shows them where they were dropped (or back where they were, when the drag was given up).
   */
  private layer: Picture | null = null;
  private settle: { key: string; ids: readonly ObjectId[]; frame: Frame; dx: D.Dyadic; dy: D.Dyadic } | null = null;
  private nextLayer: Ask | null = null;
  /** The picture under the view asked for, and whether the last ask sent was one: it takes turns with the view's own, never waits behind it. */
  private nextCover: Ask | null = null;
  private sentCover = false;
  /** The view of the last frame shown: how it moves. */
  private last: { f: Frame; cam: Camera; vp: Viewport; dpr: number } | null = null;
  /** The view's last step (in its frame), and when it moved last: at rest once it has not moved for REST_MS. */
  private vel = { vz: 0, dx: D.ZERO, dy: D.ZERO };
  private movedAt = -Infinity;
  /** Off for an exact comparison (the debug hook's `setTileCache(false)`): the page draws as before. */
  enabled = true;
  /** Off for the tests of the page's own tile cache (the debug hook's `setPainter(false)`), whatever `enabled` says. */
  /** Off on a computer with a graphics chip of its own (`realGpu`): the painter draws every curve again for every picture, on the processor. */
  allowed = !realGpu();
  private nextId = 0;
  /** Whether the view is busy enough to be drawn off the page (VIEW_BUSY, VIEW_LIGHT); null until a view is counted. */
  private busyView: boolean | null = null;
  private get busy(): boolean {
    return this.busyView ?? this.doc.size >= VIEW_BUSY;
  }
  /** How many things the view shows, as counted by whoever drew it (the page, or the painter for its own picture). */
  counted(n: number): void {
    this.busyView = n >= VIEW_BUSY ? true : n < VIEW_LIGHT ? false : (this.busyView ?? n >= VIEW_BUSY);
  }
  private theme: SceneTheme | null = null;
  private sentFrames = new Set<string>();
  /** Objects the page cannot hand to the painter: while there is one, the page draws as before. */
  private notDrawn = new Set<ObjectId>();
  /** The revision each object last changed at: those changed after the picture was asked for are drawn on the page over it. */
  private changedAt = new Map<ObjectId, number>();
  /** Pictures made, and the last one's time (ms), for the debug hook and the bench. */
  readonly stats = { pictures: 0, lastMs: 0, failed: "", drawn: 0, held: 0, frame: "", exact: false, slid: false };

  constructor(private readonly doc: DocumentStore, private readonly redraw: () => void) {
    doc.subscribe((_source, changed) => {
      if (!changed) {
        this.notDrawn.clear();
        for (const o of doc.all()) if (!drawnOffPage(o)) this.notDrawn.add(o.id);
        this.changedAt.clear();
        if (this.worker) this.load();
        return;
      }
      const next: CanvasObject[] = [];
      const removed: string[] = [];
      for (const id of changed) {
        const o = doc.get(id);
        if (o) next.push(o);
        else removed.push(id);
        if (o && !drawnOffPage(o)) this.notDrawn.add(id);
        else this.notDrawn.delete(id);
        this.changedAt.set(id, doc.revision);
      }
      if (this.worker) this.send({ t: "change", frames: this.framesOf(next), next: next.map(serializeObject), removed });
    });
  }

  /** Whether the canvas is drawn off the page now: large, and every object one the painter draws. */
  get active(): boolean {
    return this.enabled && this.allowed && typeof Worker !== "undefined" && typeof OffscreenCanvas !== "undefined" && this.busy && this.notDrawn.size === 0 && !this.stats.failed;
  }

  private starting = false;
  private unfont: (() => void) | null = null;
  private url = "";
  private skipOf: ReadonlySet<string> | null = null;
  private skipList: string[] = [];
  private skipKey = "";
  private sinceCover = 0;
  private shownAt = 0;

  /**
   * A frame the painter did not draw. On a canvas it cannot draw (a picture, an effect in it) or one too small to need it, it is stopped
   * after a moment, and its copy of the drawing with it: memory is held only while it draws. It starts again on the first frame that wants it.
   */
  rest(): void {
    if (this.worker && (this.notDrawn.size > 0 || this.doc.size < VIEW_LIGHT) && performance.now() - this.shownAt > 2000) this.stop();
  }

  private stop(): void {
    this.worker!.terminate();
    this.worker = null;
    URL.revokeObjectURL(this.url);
    this.starting = false;
    this.unfont?.();
    this.unfont = null;
    this.forget();
    this.drawing = null;
    this.sentFrames.clear();
    this.theme = null; // (sent again to the next one)
  }
  /** The painter, started on the first frame that wants it (its script is loaded then, not with the page). */
  private start(): void {
    if (this.starting) return;
    this.starting = true;
    void import("./scene-worker-inside").then(({ workerText }) => {
      this.url = URL.createObjectURL(new Blob([workerText], { type: "text/javascript" }));
      const w = new Worker(this.url);
      w.onmessage = (e: MessageEvent<FromWorker>) => this.received(e.data);
      w.onerror = (e) => {
        this.stats.failed = e.message || "the painter off the page failed";
        this.redraw();
      };
      this.worker = w;
      this.send({ t: "font", hash: null, sfnt: bundledFontBytes, family: "", how: {} });
      this.unfont = onFontRead((f) => this.send({ t: "font", ...f }));
      this.load();
      this.redraw();
    }, (e) => {
      this.stats.failed = String(e);
      this.redraw();
    });
  }

  private send(m: ToWorker): void {
    this.worker!.postMessage(m);
  }

  /** Drops every picture made and asked for: none of them is shown again (another document, colours or pattern). */
  private forget(): void {
    for (const k of this.kept) k.bitmap.close();
    this.kept = [];
    this.pic = null;
    if (this.drawing) this.drawing.stale = true;
    this.next = this.nextLayer = this.nextCover = null;
    this.layer?.bitmap.close();
    this.layer = this.settle = null;
    this.last = null; // (its frame may be of the document before: another canvas has no way to it)
  }
  private load(): void {
    this.forget();
    const all = [...this.doc.all()];
    this.sentFrames.clear();
    this.send({ t: "load", frames: this.framesOf(all), objects: all.map(serializeObject) });
    if (this.theme) this.send({ t: "theme", theme: this.theme });
  }

  /** The records of the frames these objects (or a view) are in that the painter has not had yet, with their ancestors. */
  private framesOf(objects: readonly { frame?: Frame | undefined }[], also?: Frame) {
    const frames = new Set<Frame>();
    for (const o of objects) if (o.frame) frames.add(o.frame);
    if (also) frames.add(also);
    if (!frames.size && this.sentFrames.size) return [];
    // (by its whole record, not its id: a zoom far out puts a new root above the old one, whose record then gains a parent)
    const sig = (r: FrameRecord): string => `${r.id}|${r.parent}|${r.n}|${r.ox}|${r.oy}|${r.level}`;
    const recs = this.doc.space.records(frames).filter((r) => !this.sentFrames.has(sig(r)));
    for (const r of recs) this.sentFrames.add(sig(r));
    return recs;
  }

  private received(m: FromWorker): void {
    if (m.t === "failed") {
      this.stats.failed = m.error;
      this.redraw();
      return;
    }
    const a = this.drawing?.id === m.id ? this.drawing : null;
    if (!a || a.stale) {
      // (of the document before a load, or asked before it)
      m.bitmap.close();
      m.layer?.close();
      if (a) this.drawing = null;
      return this.sendNext();
    }
    this.drawing = null;
    this.sendNext();
    const made: Picture = { bitmap: m.bitmap, frame: a.frame, cam: a.cam, vp: a.vp, dpr: a.dpr, rev: a.rev, skip: a.skip, whole: m.whole, cover: a.wide === 0 };
    const layer = a.wide === -2 ? made : m.layer && a.layerCam ? { ...made, bitmap: m.layer, cam: a.layerCam } : null;
    if (layer) {
      this.layer?.bitmap.close();
      this.layer = layer;
    }
    if (a.wide === -2) return this.redraw();
    // (every picture joins the few kept: the last ones of a zoom in are the views further out that a zoom back out needs at once)
    if (a.wide < 0) this.pic = made;
    this.kept.push(made);
    const newestCover = [...this.kept].reverse().find((k) => k.cover);
    while (this.kept.length > KEPT) {
      const i = this.kept.findIndex((k) => k !== this.pic && k !== newestCover);
      this.kept.splice(i, 1)[0]!.bitmap.close();
    }
    this.stats.pictures++;
    this.stats.lastMs = m.ms;
    Object.assign(this.stats, { drawn: m.drawn, held: m.held, frame: m.frame });
    if (a.wide === -1) this.counted(m.drawn);
    // (the changes the picture now holds need not be drawn over it any more)
    for (const [id, r] of this.changedAt) if (r <= a.rev) this.changedAt.delete(id);
    this.redraw();
  }

  /**
   * Draw the picture for the view `fc` (null when there is none yet that can be shown: the caller draws as before) and ask for the exact one
   * when it is not that. `skip`: what the page draws itself now (what a gesture changes). Returns the objects the page must draw over it.
   */
  show(ctx: CanvasRenderingContext2D, fc: FrameCamera, vp: Viewport, dpr: number, theme: SceneTheme, skip: ReadonlySet<ObjectId>, drag: Drag | null): { live: Set<ObjectId>; exact: boolean } | null {
    this.shownAt = performance.now();
    if (!this.worker) {
      this.start();
      return null;
    }
    if (theme !== this.theme) {
      // (the colours are in the pictures made before)
      if (this.theme) this.forget();
      this.theme = theme;
      this.send({ t: "theme", theme });
    }
    const cam = localCamera(fc);
    const z = cam.zi + cam.zf;
    // (the same set all through a drag: its key and list made once, not every frame for every thing dragged)
    if (skip !== this.skipOf) {
      this.skipOf = skip;
      this.skipList = [...skip];
      this.skipKey = [...this.skipList].sort().join(",");
    }
    const skipKey = this.skipKey;
    const avp = { width: vp.width + 2 * MARGIN, height: vp.height + 2 * MARGIN };
    // How the view moves (per frame, in its own frame): the view is asked for where it will be when the picture comes, LEAD frames on.
    // (the last view seen from this frame: a zoom that crosses into another frame keeps its speed)
    const last = this.last && this.last.vp.width === vp.width && this.last.vp.height === vp.height && this.last.dpr === dpr ? (this.last.f === fc.f ? this.last.cam : cameraIn(fromLocal(this.last.f, this.last.cam), fc.f)) : null;
    const same = !!last;
    const moved = !last || z !== last.zi + last.zf || !D.equals(cam.center.x, last.center.x) || !D.equals(cam.center.y, last.center.y);
    const now = performance.now();
    // (a frame with no step inside a gesture, between two notches of the wheel, is not rest: the speed of the last step is kept)
    if (moved && last) this.vel = { vz: z - (last.zi + last.zf), dx: D.sub(cam.center.x, last.center.x), dy: D.sub(cam.center.y, last.center.y) };
    if (moved) this.movedAt = now;
    const resting = now - this.movedAt >= REST_MS;
    if (resting) this.vel = { vz: 0, dx: D.ZERO, dy: D.ZERO };
    const { vz, dx, dy } = this.vel;
    this.last = { f: fc.f, cam, vp, dpr };
    const p = this.pic;
    // (what is shown only while the view or a drag moves is made at one pixel per CSS pixel: soft on a dense screen, as motion may be, and a
    // quarter of the work and the memory there; the view at rest is made at the screen's own)
    const soft = Math.min(dpr, 1);
    const fits = (q: Picture | null, at: Camera, d = dpr): boolean => !!q && q.frame === fc.f && q.rev === this.doc.revision && q.skip === skipKey && q.dpr === d && q.vp.width === avp.width && q.vp.height === avp.height && sameCamera(q.cam, at);
    const exact = !!p && p.whole && fits(p, cam);
    // The things dragged: the camera that sees them, drawn at their place in the document, where the drag puts them now.
    if (drag) this.settle = { key: skipKey, ids: drag.ids, frame: drag.frame, dx: drag.dx, dy: drag.dy };
    const st = this.settle;
    const at = st ? this.dragged(cam, fc.f, st) : null;
    const lay = this.layer;
    const layerOk = !!st && !!lay && lay.skip === st.key && lay.frame === fc.f && (lay.dpr === dpr || lay.dpr === soft) && lay.vp.width === avp.width && lay.vp.height === avp.height && lay.cam.zi === cam.zi && lay.cam.zf === cam.zf;
    // (its picture reaches past the view by MARGIN: drawn again further on before the drag brings its edge in)
    const layerNear = layerOk && !!at && Math.max(Math.abs(D.diffToNumber(lay!.cam.center.x, at.center.x, cam.zi)), Math.abs(D.diffToNumber(lay!.cam.center.y, at.center.y, cam.zi))) * 2 ** cam.zf < MARGIN / 2;
    if (drag && at && !layerNear && layerOk) this.ask(fc, at, avp, soft, skipKey, this.skipList, -2);
    // (moving: where the view will be when its picture comes, LEAD frames on; at rest the view itself)
    const lead = (d: D.Dyadic): D.Dyadic => D.add(d, D.mul(d, D.fromNumber(LEAD - 1)));
    // (zooming in, only as far ahead as its border round the view reaches: it still covers the whole view now, sharper as it comes)
    const zin = Math.log2(Math.min(avp.width / vp.width, avp.height / vp.height));
    const ahead: Camera = resting || !same ? cam : { ...cam, center: { x: D.add(cam.center.x, lead(dx)), y: D.add(cam.center.y, lead(dy)) }, ...zOf(z + Math.min(LEAD * vz, zin)) };
    if (!exact && (resting || !same)) this.ask(fc, cam, avp, dpr, skipKey, this.skipList, -1, drag && !layerOk && at ? at : undefined, resting);
    else if (!exact) {
      // (moving: where the view will be, so it comes sharp. Zooming out, one level further out still, so it reaches past the view when it
      // comes; zooming in, its edges may fall short for a moment: the picture under it fills them)
      this.ask(fc, vz < 0 ? { ...ahead, ...zOf(z + LEAD * vz - 1) } : ahead, avp, soft, skipKey, this.skipList, -1);
    }
    // Where each kept picture goes under this view (the view seen from its frame, or it seen from the view's frame: one is always near).
    const placing = (q: Picture): { pc: Camera; c: Camera } | null => {
      if (q.frame === fc.f) return { pc: q.cam, c: cam };
      const c = cameraIn(fc, q.frame);
      if (c) return { pc: q.cam, c };
      const pc = cameraIn(fromLocal(q.frame, q.cam), fc.f);
      return pc ? { pc, c: cam } : null;
    };
    // (only of what the view's own shows: another revision may show what moved; one far in size shows mush)
    const dzOf = (at: { pc: Camera; c: Camera }): number => at.c.zi + at.c.zf - (at.pc.zi + at.pc.zf);
    const V: Rect = { x: 0, y: 0, w: ctx.canvas.width, h: ctx.canvas.height };
    const placed = this.kept
      .filter((q) => !p || q === p || (q.rev === p.rev && q.skip === p.skip))
      .map((q) => ({ q, at: placing(q) }))
      // (the picture under the view, COVER levels out, is shown that much further: it fills only the edges, and only while it is the one there is)
      .filter((e): e is { q: Picture; at: { pc: Camera; c: Camera } } => !!e.at && Math.abs(dzOf(e.at)) <= NEAR + (e.q.cover ? COVER : 0))
      .map(({ q, at }) => ({ q, dz: Math.abs(dzOf(at)), r: this.placeRect(q, at.pc, at.c, vp, dpr) }))
      .filter((e): e is { q: Picture; dz: number; r: Rect } => !!e.r && overlap(e.r, V) > 0);
    // (the picture under the view must reach half a view past each edge, so the next steps of a zoom out or a pan stay inside it)
    const cover = (r: Rect): boolean => r.x <= -V.w / 2 && r.y <= -V.h / 2 && r.x + r.w >= V.w * 1.5 && r.y + r.h >= V.h * 1.5;
    if (!placed.some((e) => e.q.cover && cover(e.r))) this.ask(fc, { ...ahead, ...zOf(Math.min(z, ahead.zi + ahead.zf) - COVER) }, avp, soft, skipKey, this.skipList, 0);
    // Two copies at most, no cut-out shapes (each one costs a whole frame on a processor): the sharpest picture (the view's own, else the
    // nearest in size), then, only in the strips of the view it leaves, the one that fills most of them, the nearest in size among equals.
    const first = placed.find((e) => e.q === p) ?? [...placed].sort((a, b) => a.dz - b.dz)[0];
    const done: Rect[] = [];
    if (first) {
      this.copy(ctx, first.q, first.r, V);
      done.push(first.r);
      const strips = around(V, first.r);
      const fill = placed
        .filter((e) => e !== first)
        .map((e) => ({ ...e, covers: strips.reduce((n, st) => n + overlap(e.r, st), 0) }))
        .filter((e) => e.covers > 0)
        .sort((a, b) => b.covers - a.covers || a.dz - b.dz)[0];
      if (fill) for (const st of strips) this.copy(ctx, fill.q, fill.r, st);
    }
    this.stats.exact = exact;
    this.stats.slid = false;
    if (!done.length) return null;
    const live = new Set<ObjectId>(skip);
    for (const [id, r] of this.changedAt) if (r > (p?.rev ?? -1)) live.add(id);
    if (st) {
      // (the view's picture shows the things dragged itself again: made without leaving them out, and after the drop)
      const hidden = (id: ObjectId): boolean => !!p && (p.skip === st.key || (this.changedAt.get(id) ?? -1) > p.rev);
      if (!drag && p && p.skip !== st.key && !st.ids.some(hidden)) {
        this.layer?.bitmap.close();
        this.layer = this.settle = null;
      } else if (layerOk && at && st.ids.every(hidden)) {
        // (dropped: where the drop put them when the document has them moved; else the drag was given up, and they are back)
        const moved = drag || st.ids.some((id) => (this.changedAt.get(id) ?? -1) > lay!.rev);
        // (while dragged, a few things are shown a little see-through, as the page shows them, ADR 0073)
        const lr = this.placeRect(lay!, lay!.cam, moved ? at : cam, vp, dpr);
        if (lr) this.copy(ctx, lay!, lr, V, drag && st.ids.length <= GHOST_MAX ? GHOST_OPACITY : 1);
        this.stats.slid = !!lr;
        for (const id of st.ids) live.delete(id);
      } else if (st.ids.length > LIVE_MAX) for (const id of st.ids) live.delete(id); // (still where the picture shows them, until theirs comes)
      else for (const id of st.ids) if (p?.skip === st.key) live.add(id);
    }
    return { live, exact };
  }

  /** The camera under which the things of a drag, drawn at their place in the document, show where the drag puts them (the view moved back by it). */
  private dragged(cam: Camera, f: Frame, d: { frame: Frame; dx: D.Dyadic; dy: D.Dyadic }): Camera {
    const L = levelsBetween(f, d.frame); // (a displacement only scales between frames, as the editor's preview does)
    return { ...cam, center: { x: D.sub(cam.center.x, D.shift(d.dx, -L)), y: D.sub(cam.center.y, D.shift(d.dy, -L)) } };
  }

  private ask(fc: FrameCamera, cam: Camera, avp: Viewport, dpr: number, skip: string, skipIds: string[], wide: number, layerCam?: Camera, now = false): void {
    const key = `${wide}|${D.toString(cam.center.x)},${D.toString(cam.center.y)},${cam.zi + cam.zf},${fc.f.id},${avp.width},${avp.height},${dpr},${this.doc.revision},${skip}|${layerCam ? "+" : ""}`;
    if (this.drawing?.key === key || this.next?.key === key || this.nextLayer?.key === key || this.nextCover?.key === key) return;
    const id = ++this.nextId;
    const sf = (c: Camera) => serializeFrameCamera({ ...fc, x: c.center.x, y: c.center.y, z: c.zi + c.zf });
    const msg: ToWorker =
      wide === -2
        ? { t: "view", id, rev: this.doc.revision, frames: [], fc: sf(cam), vp: avp, dpr, skip: [], only: skipIds }
        : { t: "view", id, rev: this.doc.revision, frames: [], fc: sf(cam), vp: avp, dpr, skip: skipIds, ...(layerCam ? { layer: { fc: sf(layerCam), only: skipIds } } : {}), ...(now ? { now } : {}) };
    const a: Ask = { id, key, wide, frame: fc.f, cam, vp: avp, dpr, rev: this.doc.revision, skip, msg, ...(layerCam ? { layerCam } : {}) };
    if (this.drawing) {
      if (wide === -2) this.nextLayer = a;
      else if (wide === 0) this.nextCover = a;
      else this.next = a;
    } else this.sendAsk(a);
  }

  /**
   * The next ask to the painter: the view's own before the things dragged (the drag's picture is shown only on the view's made without
   * them); the picture under the view takes turns with them, so neither waits through a whole gesture.
   */
  private sendNext(): void {
    // (the view's own picture first: the one further out only fills edges, and stretched over the whole view it is a blur; it goes every
    // third picture while the view keeps moving, or when nothing else waits)
    const n = (this.sinceCover >= 2 ? this.nextCover : null) ?? this.next ?? this.nextLayer ?? this.nextCover;
    if (n) this.sendAsk(n);
  }

  private sendAsk(a: Ask): void {
    if (this.next === a) this.next = null;
    if (this.nextLayer === a) this.nextLayer = null;
    if (this.nextCover === a) this.nextCover = null;
    this.sentCover = a.wide === 0;
    this.sinceCover = a.wide === 0 ? 0 : this.sinceCover + 1;
    this.drawing = a;
    // (the frames are taken when it is sent: a frame record sent with an ask that was replaced would never reach the painter)
    if (a.msg.t === "view") a.msg.frames = this.framesOf([], a.frame);
    this.send(a.msg);
  }

  /** Where the picture, made at camera `pc`, goes under the camera `cam` (both of one frame), in device pixels; null when it cannot be placed (far off). */
  private placeRect(p: Picture, pc: Camera, cam: Camera, vp: Viewport, dpr: number): Rect | null {
    const s = 2 ** (cam.zi + cam.zf - (pc.zi + pc.zf));
    const f = 2 ** cam.zf;
    const w = p.bitmap.width * s * (dpr / p.dpr);
    const h = p.bitmap.height * s * (dpr / p.dpr);
    const ox = (vp.width / 2 + D.diffToNumber(pc.center.x, cam.center.x, cam.zi) * f) * dpr - w / 2;
    const oy = (vp.height / 2 + D.diffToNumber(pc.center.y, cam.center.y, cam.zi) * f) * dpr - h / 2;
    if (![ox, oy, w, h].every(Number.isFinite) || w < 1 || h < 1 || w > 1e6 || h > 1e6) return null;
    // (at the picture's own scale, on whole pixels: copied as it is, so the view at rest is exactly what was drawn)
    return s === 1 && dpr === p.dpr ? { x: Math.round(ox), y: Math.round(oy), w, h } : { x: ox, y: oy, w, h };
  }

  /** The part of the picture placed at `r` that falls inside `within` (device pixels): one plain copy, scaled. */
  private copy(ctx: CanvasRenderingContext2D, p: Picture, r: Rect, within: Rect, alpha = 1): void {
    const x0 = Math.max(r.x, within.x), y0 = Math.max(r.y, within.y);
    const x1 = Math.min(r.x + r.w, within.x + within.w), y1 = Math.min(r.y + r.h, within.y + within.h);
    if (x1 <= x0 || y1 <= y0) return;
    const kx = p.bitmap.width / r.w, ky = p.bitmap.height / r.h;
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = alpha;
    ctx.imageSmoothingEnabled = kx !== 1 || ky !== 1 || r.x !== Math.round(r.x) || r.y !== Math.round(r.y);
    ctx.imageSmoothingQuality = "low";
    ctx.drawImage(p.bitmap, (x0 - r.x) * kx, (y0 - r.y) * ky, (x1 - x0) * kx, (y1 - y0) * ky, x0, y0, x1 - x0, y1 - y0);
    ctx.restore();
  }

  /** For the debug hook: the picture shown last, as a PNG data URL (null: none). */
  pictureUrl(): string | null {
    const p = this.pic;
    if (!p) return null;
    const c = document.createElement("canvas");
    c.width = p.bitmap.width;
    c.height = p.bitmap.height;
    c.getContext("2d")!.drawImage(p.bitmap, 0, 0);
    return c.toDataURL();
  }

  /** For the debug hook and the bench: whether the picture shown is the exact one, whether dragged things were slid, how many were made. */
  get state(): { active: boolean; pictures: number; lastMs: number; waiting: boolean; failed: string; drawn: number; held: number; frame: string; exact: boolean; slid: boolean } {
    return { active: this.active, pictures: this.stats.pictures, lastMs: Math.round(this.stats.lastMs), waiting: !!this.drawing, failed: this.stats.failed, drawn: this.stats.drawn, held: this.stats.held, frame: this.stats.frame, exact: this.stats.exact, slid: this.stats.slid };
  }
}

const sameCamera = (a: Camera, b: Camera): boolean => a.zi === b.zi && a.zf === b.zf && D.equals(a.center.x, b.center.x) && D.equals(a.center.y, b.center.y);
