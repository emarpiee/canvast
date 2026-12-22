import { drawnBlend } from "../doc/model";
import type { Viewport } from "../core/camera";
import type { CanvasObject, ImageObject, PathObject, StrokeObject } from "../doc/model";
import { alignOf } from "../doc/model";
import type { ProjectedObject } from "./projection";
import { fromPx, toPx } from "./projection";
import * as D from "../core/dyadic";
import type { Rect } from "./geometry2d";
import { clipPolygon, clipSegment } from "./geometry2d";
import { ARROW_LEN, miterLimitOf } from "../doc/path";
import type { Arrow, FlatPath } from "../doc/path";
import { canvasPaint, fillUnder, pictureBox } from "./gradient";
import { drawGrainCore, grainPaint } from "./grain";
import { drawAlong } from "./along";
import { exactStrokeCoverage } from "./stroke-coverage";
import { adjustHex, adjustPixel, cropOf, isNeutral } from "../doc/adjust";
import { playingFilter } from "./adjust-filter";
import { adjustedPixels, adjustedSource, colourOnly } from "./adjust-image";

/**
 * Canvas 2D drawing of projected objects.
 *
 * Two invariants keep deep zoom, opacity and (future) blend modes correct:
 *
 * 1. **Bounded canvas coordinates.** Canvas rasterizers commonly use single
 *    precision internally, so nothing is handed to the canvas more than a few
 *    thousand px outside the viewport. Geometry is clipped in double precision
 *    first, or computed exactly (stroke-coverage.ts) when doubles are not
 *    enough.
 * 2. **One paint per object.** Each object's coverage is built as a single
 *    path (or a single image draw / a set of non-overlapping device-aligned
 *    rectangles) and painted once with the object's opacity. Overlapping
 *    pieces of the same object never composite twice (no double-darkening),
 *    and pieces never cancel each other (no holes showing what is behind).
 */

/** Thinnest line drawn for strokes that have shrunk below a pixel. */
const MIN_VISIBLE_WIDTH = 0.6;

export interface RasterSource {
  readonly source: CanvasImageSource;
  readonly pixelW: number;
  readonly pixelH: number;
  /** Source pixels per full-size pixel: 1 for the original, less for a reduced copy used while the image is drawn small. */
  readonly scale?: number;
  /** Colours of an integer pixel window, for magnified drawing. */
  readPixels(x: number, y: number, w: number, h: number): Uint8ClampedArray;
}

/** Extra room (CSS px) every geometry clip leaves round the view: a blurred or shadowed object is drawn on a layer bigger than the view (render/adjust-shape.ts). */
let clipExtra = 0;
export const withClipExtra = <T>(px: number, f: () => T): T => {
  const was = clipExtra;
  clipExtra = px;
  try {
    return f();
  } finally {
    clipExtra = was;
  }
};

function viewRect(vp: Viewport, margin: number): Rect {
  const m = margin + clipExtra;
  return { minX: -m, minY: -m, maxX: vp.width + m, maxY: vp.height + m };
}

/** Apply per-object paint state: opacity and blend mode (ADR 0047). */
export function paint(ctx: CanvasRenderingContext2D, o: CanvasObject, body: () => void): void {
  const prevAlpha = ctx.globalAlpha;
  const prevOp = ctx.globalCompositeOperation;
  ctx.globalAlpha = prevAlpha * o.opacity;
  if (o.blend) ctx.globalCompositeOperation = drawnBlend(o.blend);
  try {
    body();
  } finally {
    ctx.globalAlpha = prevAlpha;
    ctx.globalCompositeOperation = prevOp;
  }
}

export function drawStroke(ctx: CanvasRenderingContext2D, po: ProjectedObject, vp: Viewport, color?: string): void {
  const o = po.obj as StrokeObject;
  paint(ctx, o, () => {
    ctx.strokeStyle = ctx.fillStyle = color ?? o.color;
    if (po.exact) fillPolygons(ctx, exactStrokeCoverage(po, vp));
    else strokeClipped(ctx, po, vp);
  });
}

/**
 * Double-precision path: one `stroke()` of the polyline with round caps and
 * joins (the canvas strokes the union once). Segments are pre-clipped to the
 * viewport grown by the radius, so canvas coordinates stay within
 * ±(viewport + 2^14) px; breaks only happen outside the visible area.
 */
function strokeClipped(ctx: CanvasRenderingContext2D, po: ProjectedObject, vp: Viewport): void {
  ctx.lineWidth = strokeLineWidth(po);
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.beginPath();
  addStrokePath(ctx, po, vp);
  ctx.stroke();
}

export function strokeLineWidth(po: ProjectedObject): number {
  return Math.max(2 * po.radius, MIN_VISIBLE_WIDTH);
}

/** True when a stroke can share one `stroke()` call with neighbours of the same paint. */
export function batchable(po: ProjectedObject): boolean {
  return po.obj.kind === "stroke" && !po.exact && !po.cover && po.obj.opacity === 1 && !po.obj.blend && !po.obj.adjust && !po.clip && !po.obj.mask;
}

/**
 * Stroke consecutive (in paint order) opaque, same-colour, same-width
 * fast-path strokes with one `stroke()` call. For opaque paint of a single
 * colour, painting the union once gives the same pixels as painting each
 * object in turn, so this is a pure optimization; translucent or exact-path
 * objects are never batched (they keep one paint per object).
 */
export function strokeBatch(ctx: CanvasRenderingContext2D, items: readonly ProjectedObject[], lineWidth: number, vp: Viewport): void {
  const o = items[0]!.obj as StrokeObject;
  ctx.strokeStyle = o.color;
  ctx.lineWidth = lineWidth;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.beginPath();
  for (const po of items) addStrokePath(ctx, po, vp);
  ctx.stroke();
}

/** Append a fast-path stroke's (pre-clipped) polyline to the current path. */
function addStrokePath(ctx: CanvasRenderingContext2D, po: ProjectedObject, vp: Viewport): void {
  const q = po.q;
  const r = po.radius;
  if (q.length === 2) {
    ctx.moveTo(q[0]!, q[1]!);
    ctx.lineTo(q[0]! + 1e-3, q[1]!);
    return;
  }
  const view = viewRect(vp, r + 2);
  let penX = NaN;
  let penY = NaN;
  for (let i = 0; i + 3 < q.length; i += 2) {
    const c = clipSegment(q[i]!, q[i + 1]!, q[i + 2]!, q[i + 3]!, view);
    if (!c) continue;
    if (c[0] !== penX || c[1] !== penY) ctx.moveTo(c[0], c[1]);
    ctx.lineTo(c[2], c[3]);
    penX = c[2];
    penY = c[3];
  }
}

/** Farthest a path's vertex may lie outside the viewport (px) before its outline is clipped: canvas rasterizers lose precision far out. */
const PATH_REACH = 2 ** 13;

const inReach = (pts: Float64Array, vp: Viewport, margin: number): boolean => {
  for (let i = 0; i < pts.length; i += 2) {
    if (!(pts[i]! > -margin && pts[i]! < vp.width + margin && pts[i + 1]! > -margin && pts[i + 1]! < vp.height + margin)) return false;
  }
  return true;
};

/** Add every outline to the current path as a filled polygon (clipped to the view when it reaches far outside it). */
export function addFillPath(ctx: CanvasPath, po: ProjectedObject, vp: Viewport, only?: readonly FlatPath[]): void {
  for (const f of only ?? po.fillPath ?? po.path!) {
    let p: ArrayLike<number> = f.pts;
    if (p.length < 6) continue;
    if (!inReach(f.pts, vp, PATH_REACH)) {
      p = clipPolygon(Array.from(f.pts), viewRect(vp, 64));
      if (p.length < 6) continue;
    }
    ctx.moveTo(p[0]!, p[1]!);
    for (let i = 2; i < p.length; i += 2) ctx.lineTo(p[i]!, p[i + 1]!);
    ctx.closePath();
  }
}

/**
 * A path's fill or outline as one Path2D, made once for this projection (B55): every tile it crosses draws the same one, instead of adding
 * each of its vertices again (tens of thousands for a line of text made of outlines). A projection is made anew whenever the view moves.
 */
const shared = new WeakMap<ProjectedObject, { vp: Viewport; fill?: Path2D; line?: Path2D }>();
function sharedPath(po: ProjectedObject, vp: Viewport, kind: "fill" | "line"): Path2D {
  let c = shared.get(po);
  if (!c || c.vp.width !== vp.width || c.vp.height !== vp.height) shared.set(po, (c = { vp }));
  let p = c[kind];
  if (!p) {
    p = c[kind] = new Path2D();
    if (kind === "fill") addFillPath(p, po, vp);
    else addOutlinePath(p, po, vp);
  }
  return p;
}

/** Each outline's box (min x, min y, max x, max y), worked out once per projection. */
const flatBoxes = new WeakMap<FlatPath, Float64Array>();
function boxOfFlat(f: FlatPath): Float64Array {
  let b = flatBoxes.get(f);
  if (!b) {
    b = Float64Array.of(Infinity, Infinity, -Infinity, -Infinity);
    const p = f.pts;
    for (let i = 0; i < p.length; i += 2) {
      const x = p[i]!, y = p[i + 1]!;
      if (x < b[0]!) b[0] = x;
      if (x > b[2]!) b[2] = x;
      if (y < b[1]!) b[1] = y;
      if (y > b[3]!) b[3] = y;
    }
    flatBoxes.set(f, b);
  }
  return b;
}

/**
 * The path to draw on `c`: only the outlines that reach the part of the view it covers (a tile, or the view itself), else the whole shared
 * one (B55). A line of text made of outlines crosses many tiles; each tile drew every one of its letters, so a set of tiles cost many times
 * the view drawn once. Letters are outlines of their own: a tile now draws those inside it.
 */
function pathFor(c: CanvasRenderingContext2D, po: ProjectedObject, vp: Viewport, kind: "fill" | "line"): Path2D {
  const list = kind === "fill" ? (po.fillPath ?? po.path ?? []) : (po.path ?? []);
  const t = c.getTransform();
  if (list.length > 1 && !t.b && !t.c && t.a > 0 && t.d > 0) {
    const pad = po.radius + 2;
    const l = -t.e / t.a - pad, r = (c.canvas.width - t.e) / t.a + pad, top = -t.f / t.d - pad, bottom = (c.canvas.height - t.f) / t.d + pad;
    const inside = list.filter((f) => { const b = boxOfFlat(f); return b[2]! >= l && b[0]! <= r && b[3]! >= top && b[1]! <= bottom; });
    if (inside.length < list.length) {
      const p = new Path2D();
      if (kind === "fill") addFillPath(p, po, vp, inside);
      else addOutlinePath(p, po, vp, inside);
      return p;
    }
  }
  return sharedPath(po, vp, kind);
}

/** Add every outline to the current path as a line: whole when it stays in reach, else segment by segment, clipped (breaks fall outside the view). */
function addOutlinePath(ctx: CanvasPath, po: ProjectedObject, vp: Viewport, only?: readonly FlatPath[]): void {
  const view = viewRect(vp, po.radius + 2);
  for (const f of only ?? po.path!) {
    const p = f.pts;
    const n = p.length / 2;
    if (n === 1) {
      ctx.moveTo(p[0]!, p[1]!);
      ctx.lineTo(p[0]! + 1e-3, p[1]!);
      continue;
    }
    if (inReach(p, vp, PATH_REACH)) {
      ctx.moveTo(p[0]!, p[1]!);
      for (let i = 1; i < n; i++) ctx.lineTo(p[i * 2]!, p[i * 2 + 1]!);
      if (f.closed) ctx.closePath();
      continue;
    }
    let penX = NaN;
    let penY = NaN;
    for (let i = 0; i < (f.closed ? n : n - 1); i++) {
      const j = (i + 1) % n;
      const c = clipSegment(p[i * 2]!, p[i * 2 + 1]!, p[j * 2]!, p[j * 2 + 1]!, view);
      if (!c) continue;
      if (c[0] !== penX || c[1] !== penY) ctx.moveTo(c[0], c[1]);
      ctx.lineTo(c[2], c[3]);
      penX = c[2];
      penY = c[3];
    }
  }
}

/**
 * The arrow heads of a path: at the first and last point of every open outline, turned along the line there, `ARROW_LEN` widths long (the
 * line ends under a filled head). Drawn in the outline's paint, with the line's width.
 */
function drawArrows(c: CanvasRenderingContext2D, po: ProjectedObject, o: PathObject): void {
  const w = c.lineWidth;
  const L = ARROW_LEN * w;
  const head = (kind: Arrow, x: number, y: number, bx: number, by: number): void => {
    const d = Math.hypot(x - bx, y - by);
    if (!(d > 0) || !Number.isFinite(d)) return;
    const ux = (x - bx) / d, uy = (y - by) / d; // pointing out of the line
    c.beginPath();
    if (kind === "dot") {
      c.arc(x, y, L * 0.4, 0, Math.PI * 2);
      c.fillStyle = c.strokeStyle;
      c.fill();
      return;
    }
    const wing = (s: number): [number, number] => [x - ux * L - uy * L * 0.5 * s, y - uy * L + ux * L * 0.5 * s];
    const [ax, ay] = wing(1), [bx2, by2] = wing(-1);
    if (kind === "triangle") {
      c.moveTo(x, y);
      c.lineTo(ax, ay);
      c.lineTo(bx2, by2);
      c.closePath();
      c.fillStyle = c.strokeStyle;
      c.fill();
    } else {
      c.moveTo(ax, ay);
      c.lineTo(x, y);
      c.lineTo(bx2, by2);
      c.lineJoin = "miter";
      c.stroke();
    }
  };
  const at = (p: ArrayLike<number>, i: number, away: 1 | -1): [number, number] => {
    // the nearest vertex that is not on the end itself
    const n = p.length / 2;
    for (let j = i + away; j >= 0 && j < n; j += away) if (Math.hypot(p[j * 2]! - p[i * 2]!, p[j * 2 + 1]! - p[i * 2 + 1]!) > 1e-6) return [p[j * 2]!, p[j * 2 + 1]!];
    return [p[i * 2]!, p[i * 2 + 1]!];
  };
  c.setLineDash([]);
  c.lineCap = "butt";
  for (const f of po.path ?? []) {
    const p = f.pts;
    const n = p.length / 2;
    if (f.closed || n < 2) continue;
    if (o.arrowEnd) {
      const [bx, by] = at(p, n - 1, -1);
      head(o.arrowEnd, p[(n - 1) * 2]!, p[(n - 1) * 2 + 1]!, bx, by);
    }
    if (o.arrowStart) {
      const [bx, by] = at(p, 0, 1);
      head(o.arrowStart, p[0]!, p[1]!, bx, by);
    }
  }
}

/** The dash pattern in screen px for an outline `w` px wide (the pattern is in widths, so it looks the same at any zoom). */
/** Dashes drawn in one frame at most (a guard: a long outline zoomed far out). shortcut: past it the rest is left undrawn; raise if seen. */
const MAX_DASHES = 200_000;

/**
 * Add an outline's dashes (`on` and `off` px, the pattern `offset` px in at each sub-path's start) to the current path, each placed by its
 * length along the true outline (FlatPath.arc where curves out of view were cut to chords): the same dashes whatever part is drawn, at every
 * zoom and pan. (A canvas dash starts again wherever the line is cut, so the dashes slid while zooming.) Only what can show is added, clipped
 * to the view, as the outline itself is (`addOutlinePath`).
 */
function addDashes(ctx: CanvasRenderingContext2D, po: ProjectedObject, on: number, off: number, offset: number): void {
  const period = on + off;
  if (!(period > 0)) return;
  const t = ctx.getTransform();
  const pad = ctx.lineWidth + 2;
  const plain = !t.b && !t.c && t.a > 0 && t.d > 0;
  const L = plain ? -t.e / t.a - pad : -1e7, R = plain ? (ctx.canvas.width - t.e) / t.a + pad : 1e7;
  const T = plain ? -t.f / t.d - pad : -1e7, B = plain ? (ctx.canvas.height - t.f) / t.d + pad : 1e7;
  let budget = MAX_DASHES;
  for (const f of po.path ?? []) {
    const p = f.pts;
    const n = p.length / 2;
    if (n < 2) continue;
    let at = 0;
    let penX = NaN, penY = NaN;
    for (let i = 0; i < (f.closed ? n : n - 1) && budget > 0; i++) {
      const j = (i + 1) % n;
      const x0 = p[i * 2]!, y0 = p[i * 2 + 1]!, x1 = p[j * 2]!, y1 = p[j * 2 + 1]!;
      const dx = x1 - x0, dy = y1 - y0;
      const chord = Math.hypot(dx, dy);
      const len = f.arc ? (j === 0 ? f.arcEnd! : f.arc[j]!) - f.arc[i]! : chord;
      // the part of this edge in the view, as lengths along it (Liang-Barsky)
      let ta = 0, tb = 1;
      for (const [q, d] of [[x0 - L, -dx], [R - x0, dx], [y0 - T, -dy], [B - y0, dy]] as const) {
        if (d === 0) { if (q < 0) { ta = 1; tb = 0; } continue; }
        const r = q / d;
        if (d < 0) ta = Math.max(ta, r); else tb = Math.min(tb, r);
      }
      if (!(len > 0) || ta >= tb) { at += len; continue; }
      const a = ta * len, b = tb * len;
      const ux = chord ? dx / chord : 1, uy = chord ? dy / chord : 0;
      const pt = (s: number): [number, number] => [x0 + (dx * s) / len, y0 + (dy * s) / len];
      // the pattern where this edge's view part starts
      let u = (((at + a + offset) % period) + period) % period;
      let s = a;
      while (s <= b && budget-- > 0) {
        if (u < on) {
          const e = Math.min(b, s + on - u);
          const [ax, ay] = pt(s), [bx, by] = pt(e);
          if (ax !== penX || ay !== penY) ctx.moveTo(ax, ay);
          ctx.lineTo(bx, by);
          penX = bx; penY = by;
          if (s + on - u >= b) break;
          s = e;
          u = on;
          continue;
        }
        if (on === 0 && u === 0) {
          // a dot: a dash of no length, shown by its round ends
          const [ax, ay] = pt(s);
          ctx.moveTo(ax, ay);
          ctx.lineTo(ax + ux * 1e-3, ay + uy * 1e-3);
          penX = NaN;
        }
        const next = s + period - u;
        if (next > b) break;
        s = next;
        u = 0;
      }
      at += len;
    }
  }
}

let layer: HTMLCanvasElement | null = null;

/**
 * A vector path: its fill, then its outline, painted once with the object's opacity and blend mode. A path that has both and is
 * see-through (or blended) is drawn on a scratch layer first, so the outline does not show the fill through itself or blend twice.
 */
/** The shape of a zoom step's outlines (`ProjectedObject.step`), made once for the step and drawn under its scale on every frame (B55). */
const stepShapes = new WeakMap<readonly FlatPath[], Path2D>();
function stepShape(flats: readonly FlatPath[]): Path2D {
  let p = stepShapes.get(flats);
  if (!p) {
    p = new Path2D();
    for (const f of flats) {
      const q = f.pts;
      if (q.length < 4) continue;
      p.moveTo(q[0]!, q[1]!);
      for (let i = 2; i < q.length; i += 2) p.lineTo(q[i]!, q[i + 1]!);
      if (f.closed) p.closePath();
    }
    stepShapes.set(flats, p);
  }
  return p;
}

/** A path at a steady zoom step with plain colours: drawn from the step's shape under its scale, no point moved (B55). */
function stepDrawable(po: ProjectedObject, o: PathObject): boolean {
  return !!po.step && !o.grain && !o.along && !po.regionFills && !po.strokePolys && (o.fill === null || typeof o.fill === "string") && (o.stroke === null || (typeof o.stroke === "string" && !o.dash && !o.arrowStart && !o.arrowEnd && !alignOf(o)));
}

export function drawPath(ctx: CanvasRenderingContext2D, po: ProjectedObject, vp: Viewport): void {
  const o = po.obj as PathObject;
  const body = (c: CanvasRenderingContext2D): void => (o.along ? drawAlong(c, po, o, plain) : plain(c));
  const plain = (c: CanvasRenderingContext2D): void => {
    if (stepDrawable(po, o)) {
      const { flats, k, ox, oy } = po.step!;
      const shape = stepShape(flats);
      c.save();
      c.transform(k, 0, 0, k, ox, oy);
      if (o.fill !== null) {
        c.fillStyle = o.fill as string;
        c.fill(shape, o.evenodd ? "evenodd" : "nonzero");
      }
      if (o.stroke !== null) {
        c.strokeStyle = o.stroke as string;
        c.lineWidth = Math.max(2 * po.radius, MIN_VISIBLE_WIDTH) / k; // (the same width on screen: the scale would widen it)
        c.lineJoin = o.join ?? "round";
        c.lineCap = o.cap ?? "round";
        c.miterLimit = miterLimitOf(o.miterAngle);
        c.stroke(shape);
      }
      c.restore();
      return;
    }
    const rf = po.regionFills;
    if (o.fill !== null) {
      let oval: DOMMatrix | null = null;
      c.fillStyle = o.grain ? grainPaint(c, o, po.proj) : canvasPaint(c, o, o.fill, po.proj, vp, rf?.base ? undefined : (m) => void (oval = m));
      if (rf?.base) {
        c.beginPath();
        addFillPath(c, po, vp, rf.base);
        c.fill(o.evenodd ? "evenodd" : "nonzero");
      } else fillUnder(c, pathFor(c, po, vp, "fill"), o.evenodd ? "evenodd" : "nonzero", oval);
      if (o.grain) drawGrainCore(c, o, po.proj);
    }
    for (const r of rf?.own ?? []) {
      c.fillStyle = canvasPaint(c, o, r.paint, po.proj, vp);
      c.beginPath();
      addFillPath(c, po, vp, r.flats);
      c.fill();
    }
    if (rf?.stroked) return; // (a live width profile: its outline was filled above)
    if (o.stroke !== null && po.strokePolys) {
      // Too wide for the canvas to stroke: its exact coverage, as polygons.
      c.fillStyle = canvasPaint(c, o, o.stroke, po.proj, vp);
      fillPolygons(c, po.strokePolys as number[][]);
    } else if (o.stroke !== null && alignOf(o)) {
      drawAlignedOutline(c, po, vp, alignOf(o)!);
    } else if (o.stroke !== null) {
      c.strokeStyle = canvasPaint(c, o, o.stroke, po.proj, vp);
      c.lineWidth = Math.max(2 * po.radius, MIN_VISIBLE_WIDTH);
      c.lineJoin = o.join ?? "round";
      c.lineCap = o.dash && o.dash[0] === 0 ? "round" : (o.cap ?? "round"); // (a dot is a dash of no length: only round ends show it)
      c.miterLimit = miterLimitOf(o.miterAngle);
      if (o.dash) {
        c.beginPath();
        addDashes(c, po, o.dash[0] * c.lineWidth, o.dash[1] * c.lineWidth, (o.dashOffset ?? 0) * c.lineWidth);
        c.stroke();
      } else c.stroke(pathFor(c, po, vp, "line"));
      if (o.arrowStart || o.arrowEnd) drawArrows(c, po, o);
    }
  };
  if (!(o.fill !== null && o.stroke !== null && (o.opacity < 1 || o.blend))) return paint(ctx, o, () => body(ctx));
  const w = ctx.canvas.width;
  const h = ctx.canvas.height;
  layer ??= document.createElement("canvas");
  if (layer.width !== w || layer.height !== h) {
    layer.width = w;
    layer.height = h;
  }
  const lc = layer.getContext("2d")!;
  lc.setTransform(1, 0, 0, 1, 0, 0);
  lc.clearRect(0, 0, w, h);
  lc.setTransform(ctx.getTransform());
  body(lc);
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  paint(ctx, o, () => ctx.drawImage(layer!, 0, 0));
  ctx.restore();
}

let aligned: HTMLCanvasElement | null = null;

/**
 * An outline wholly inside or wholly outside the edge (PathObject.align): a centred line twice as wide, kept where the shape is (inside) or
 * where it is not (outside), so exactly the width asked for is left on that side. It is made apart and put on, so the shape's own fill (and
 * whatever is under it) is not touched by the cut.
 */
function drawAlignedOutline(c: CanvasRenderingContext2D, po: ProjectedObject, vp: Viewport, side: "inside" | "outside"): void {
  const o = po.obj as PathObject;
  const w = c.canvas.width;
  const h = c.canvas.height;
  aligned ??= document.createElement("canvas");
  if (aligned.width !== w || aligned.height !== h) {
    aligned.width = w;
    aligned.height = h;
  }
  const a = aligned.getContext("2d")!;
  a.setTransform(1, 0, 0, 1, 0, 0);
  a.clearRect(0, 0, w, h);
  a.setTransform(c.getTransform());
  a.strokeStyle = canvasPaint(a, o, o.stroke!, po.proj, vp);
  a.lineWidth = 2 * Math.max(2 * po.radius, MIN_VISIBLE_WIDTH);
  a.lineJoin = o.join ?? "round";
  a.miterLimit = miterLimitOf(o.miterAngle);
  a.lineCap = o.dash && o.dash[0] === 0 ? "round" : (o.cap ?? "round");
  if (o.dash) {
    // The line is twice as wide as asked, so its end caps reach twice as far past a dash as a centred line's do: the dash is cut shorter by
    // the difference and the gap longer by as much, so the pattern repeats as often and looks as it does on a centred line.
    const unit = a.lineWidth / 2;
    const dash = Math.max(0, o.dash[0] * unit - (a.lineCap === "butt" ? 0 : unit));
    a.beginPath();
    addDashes(a, po, dash, (o.dash[0] + o.dash[1]) * unit - dash, (o.dashOffset ?? 0) * unit);
  } else {
    a.beginPath();
    addOutlinePath(a, po, vp);
  }
  a.stroke();
  a.globalCompositeOperation = side === "inside" ? "destination-in" : "destination-out";
  a.beginPath();
  addFillPath(a, po, vp);
  a.fill(o.evenodd ? "evenodd" : "nonzero");
  a.globalCompositeOperation = "source-over";
  c.save();
  c.setTransform(1, 0, 0, 1, 0, 0);
  c.drawImage(aligned, 0, 0);
  c.restore();
}

function fillPolygons(ctx: CanvasRenderingContext2D, polys: number[][]): void {
  if (!polys.length) return;
  ctx.beginPath();
  for (const p of polys) {
    ctx.moveTo(p[0]!, p[1]!);
    for (let i = 2; i < p.length; i += 2) ctx.lineTo(p[i]!, p[i + 1]!);
    ctx.closePath();
  }
  ctx.fill("nonzero");
}

/** Strength of an approximate (dimmed) cover relative to the exact one. */
const DIM_ALPHA = 0.5;

/**
 * A coarse object that covers the view (render/coarse.ts): one colour over
 * all of it, or rectangles each showing one source pixel of an image.
 */

export function drawCover(ctx: CanvasRenderingContext2D, po: ProjectedObject, vp: Viewport, src: RasterSource | null, placeholder: string): void {
  const cover = po.cover!;
  paint(ctx, po.obj, () => {
    if (cover.dim) ctx.globalAlpha *= DIM_ALPHA;
    if (cover.rects) {
      const margin = 1;
      for (const r of cover.rects) {
        const x0 = Math.max(r.x0, -margin);
        const y0 = Math.max(r.y0, -margin);
        const x1 = Math.min(r.x1, vp.width + margin);
        const y1 = Math.min(r.y1, vp.height + margin);
        if (x1 <= x0 || y1 <= y0) continue;
        if (!src) ctx.fillStyle = placeholder;
        else {
          const [cr0, cg0, cb0, ca] = src.readPixels(r.i, r.j, 1, 1) as unknown as [number, number, number, number];
          if (ca === 0) continue;
          const im = po.obj as ImageObject;
          const [cr, cg, cb] = isNeutral(im.adjust) || im.media ? [cr0, cg0, cb0] : adjustPixel(cr0, cg0, cb0, im.adjust!);
          ctx.fillStyle = `rgba(${Math.round(cr)},${Math.round(cg)},${Math.round(cb)},${ca / 255})`;
        }
        ctx.fillRect(x0, y0, x1 - x0, y1 - y0);
      }
      return;
    }
    // (seen from inside, a shape, stroke or text has no edge or neighbour in view to blur or shade: only the colour adjustments show)
    const adj = po.obj.kind !== "image" ? po.obj.adjust : undefined;
    ctx.fillStyle = cover.color ? (adj && !isNeutral(adj) ? adjustHex(cover.color, adj) : cover.color) : placeholder;
    ctx.fillRect(-1, -1, vp.width + 2, vp.height + 2);
  });
}

/** Above this many CSS px per source pixel, pixels are drawn as exact rectangles. */
const PIXEL_RECT_THRESHOLD = 64;

/** Corner radii of a picture in screen px: one for all or one for each corner (top left, top right, bottom right, bottom left), none more than half the shorter side; null when there is none. */
export function cornerRadiiPx(radius: number | readonly number[], ppu: number, halfW: number, halfH: number): number[] | null {
  const cap = Math.min(halfW, halfH);
  const out = (typeof radius === "number" ? [radius, radius, radius, radius] : [...radius]).map((v) => Math.min(Math.max(0, v * ppu), cap));
  return out.some((v) => v > 0.01) ? out : null;
}

/**
 * A padlock in the middle of a picture's placeholder: a hidden item whose file is encrypted while the Hidden items are locked
 * (ADR 0177). Up to 24 CSS px, a third of the smaller side; nothing on a picture too small to show it.
 */
export function drawLockMark(ctx: CanvasRenderingContext2D, po: ProjectedObject, dpr: number, color: string): void {
  const [l, t, r, b] = po.q as unknown as [number, number, number, number];
  const s = Math.min(24 * dpr, Math.min(r - l, b - t) / 3);
  if (s < 6 * dpr) return;
  const x = (l + r) / 2;
  const y = (t + b) / 2;
  ctx.save();
  ctx.fillStyle = color;
  ctx.strokeStyle = color;
  ctx.lineWidth = s * 0.12;
  ctx.beginPath(); // the shackle
  ctx.arc(x, y - s * 0.1, s * 0.26, Math.PI, 0);
  ctx.lineTo(x + s * 0.26, y + s * 0.05);
  ctx.moveTo(x - s * 0.26, y - s * 0.1);
  ctx.lineTo(x - s * 0.26, y + s * 0.05);
  ctx.stroke();
  ctx.fillRect(x - s * 0.4, y + s * 0.02, s * 0.8, s * 0.5); // the body
  ctx.restore();
}

export function drawImageObject(
  ctx: CanvasRenderingContext2D,
  po: ProjectedObject,
  vp: Viewport,
  dpr: number,
  src: RasterSource | null,
  placeholder: string,
  /** Grow each magnified source pixel by this many px (turned images: edges are not on pixel boundaries, so neighbours would show seams). */
  bleed = 0,
): void {
  const o = po.obj as ImageObject;
  const [l, t, r, b] = po.q as unknown as [number, number, number, number];
  const view = viewRect(vp, 1);
  const cl = Math.max(l, view.minX);
  const ct = Math.max(t, view.minY);
  const cr = Math.min(r, view.maxX);
  const cb = Math.min(b, view.maxY);
  if (cr <= cl || cb <= ct) return;
  // Rounded corners and an outline (ADR 0148), as a shape has them: the picture is cut to the rounded rectangle of its own box (not of what is
  // visible of it), and its outline runs round that, centred on the edge or inside or outside it, joined, dashed.
  const radii = o.radius === undefined ? null : cornerRadiiPx(o.radius, po.proj.ppu, (r - l) / 2, (b - t) / 2);
  const rounded = !!radii && typeof ctx.roundRect === "function";
  const boxPath = (): void => {
    if (rounded) ctx.roundRect(l, t, r - l, b - t, radii!);
    else ctx.rect(l, t, r - l, b - t);
  };
  const wpx = o.stroke && o.width ? o.width * po.proj.ppu : 0;
  paint(ctx, o, () => {
    if (rounded) {
      ctx.save();
      ctx.beginPath();
      boxPath();
      ctx.clip();
    }
    drawPictureBody();
    if (rounded) ctx.restore();
    if (o.stroke && wpx > 0.01) {
      ctx.save();
      const side = o.align;
      ctx.strokeStyle = canvasPaint(ctx, pictureBox(o), o.stroke, po.proj, vp);
      ctx.lineJoin = o.join ?? "round";
      if (o.join === "miter" || o.join === undefined) ctx.miterLimit = o.miterAngle ? miterLimitOf(o.miterAngle) : 4;
      if (o.dash) {
        ctx.setLineDash([o.dash[0] * wpx, o.dash[1] * wpx]);
        ctx.lineDashOffset = (o.dashOffset ?? 0) * wpx;
        ctx.lineCap = o.dash[0] === 0 ? "round" : (o.cap ?? "butt");
      }
      if (side) {
        // inside or outside the edge: a line twice as wide, kept on the one side of the edge
        ctx.beginPath();
        if (side === "inside") boxPath();
        else {
          ctx.rect(-1e5, -1e5, 2e5, 2e5);
          boxPath();
        }
        ctx.clip(side === "inside" ? "nonzero" : "evenodd");
        ctx.lineWidth = wpx * 2;
      } else ctx.lineWidth = wpx;
      ctx.beginPath();
      boxPath();
      ctx.stroke();
      ctx.restore();
    }
  });
  function drawPictureBody(): void {
    if (!src) {
      ctx.fillStyle = placeholder;
      ctx.fillRect(cl, ct, cr - cl, cb - ct);
      return;
    }
    // Visible source window from the local coordinates of the clipped screen
    // rectangle (unprojecting avoids cancellation against a far-away corner).
    const p = po.proj;
    const localX = (sx: number): number => p.lxHi + ((sx - p.cx) / p.ppu + p.lxLo);
    const localY = (sy: number): number => p.lyHi + ((sy - p.cy) / p.ppu + p.lyLo);
    // What the picture shows of its source (a crop is a window of whole source pixels): `cw` x `ch` source pixels over `w` x `h` local units.
    const crop = cropOf(o);
    const pxPerSrc = (p.ppu * o.w) / crop.w;
    if (pxPerSrc <= PIXEL_RECT_THRESHOLD) {
      // Magnified pixels stay crisp (no invented detail); minified images smooth.
      const k = src.scale ?? 1; // a reduced copy has fewer pixels: scale the source window to it
      const ky = src.scale && o.pixelH > 0 ? src.pixelH / o.pixelH : k; // (its height rounded on its own: 400 px at 512/600 is 341, not 341.3, and a window past it lost a row)
      ctx.imageSmoothingEnabled = pxPerSrc < 2;
      ctx.imageSmoothingQuality = "high";
      // A flipped picture: the screen is mirrored about its box, and the mirror image of the visible part is drawn.
      const [dl, dr] = o.flipX ? [l + r - cr, l + r - cl] : [cl, cr];
      const [dt, db] = o.flipY ? [t + b - cb, t + b - ct] : [ct, cb];
      if (o.flipX || o.flipY) {
        ctx.save();
        ctx.translate(o.flipX ? l + r : 0, o.flipY ? t + b : 0);
        ctx.scale(o.flipX ? -1 : 1, o.flipY ? -1 : 1);
      }
      const sx0 = k * (crop.x + (localX(dl) * crop.w) / o.w);
      const sy0 = ky * (crop.y + (localY(dt) * crop.h) / o.h);
      const sx1 = k * (crop.x + (localX(dr) * crop.w) / o.w);
      const sy1 = ky * (crop.y + (localY(db) * crop.h) / o.h);
      // A video or a GIF is adjusted as its player on the canvas is (an SVG filter, every adjustment); a still, pixel by pixel.
      const filter = o.media ? playingFilter(o.adjust) : "";
      if (filter) ctx.filter = filter;
      const adj = isNeutral(o.adjust) || o.media ? null : adjustedSource(src, o.adjust!);
      const f = adj?.f ?? 1; // (the adjusted copy may be smaller than the source while a slider is dragged)
      // A note's card being resized is drawn from its page at the size it had until the new one is laid out: the paper fills the whole
      // card meanwhile (its colour, from the page's margin), so the card grows as one sheet, never a page with an empty box round it.
      if (o.page && (sx1 > src.pixelW + 0.5 || sy1 > src.pixelH + 0.5)) {
        const [pr, pg, pb] = src.readPixels(src.pixelW - 1, 0, 1, 1);
        ctx.fillStyle = `rgb(${pr},${pg},${pb})`;
        ctx.fillRect(dl, dt, dr - dl, db - dt);
      }
      ctx.drawImage(adj?.img ?? src.source, sx0 * f, sy0 * f, (sx1 - sx0) * f, (sy1 - sy0) * f, dl, dt, dr - dl, db - dt);
      if (filter) ctx.filter = "none";
      if (o.flipX || o.flipY) ctx.restore();
      return;
    }
    // Each source pixel covers many screen pixels: draw the few visible ones as
    // rectangles whose edges are projected exactly (any magnification) and
    // snapped to device pixels, so neighbours share edges exactly (no seams
    // showing what is behind, no double coverage under opacity).
    const exactLocalX = (sx: number): number => D.toNumber(D.add(p.lx, fromPx(p, sx - p.cx)));
    const exactLocalY = (sy: number): number => D.toNumber(D.add(p.ly, fromPx(p, sy - p.cy)));
    // ±1 pixel of slack: the window only bounds the loop; edges are clamped below.
    const x0 = Math.max(0, Math.floor((exactLocalX(cl) * crop.w) / o.w) - 1);
    const y0 = Math.max(0, Math.floor((exactLocalY(ct) * crop.h) / o.h) - 1);
    const x1 = Math.min(crop.w, Math.ceil((exactLocalX(cr) * crop.w) / o.w) + 1);
    const y1 = Math.min(crop.h, Math.ceil((exactLocalY(cb) * crop.h) / o.h) + 1);
    const w = x1 - x0;
    const h = y1 - y0;
    if (w <= 0 || h <= 0) return;
    // (flipped: shown pixel i is the source's crop.w - 1 - i, so the window read is mirrored and so is the index into it)
    const rx = crop.x + (o.flipX ? crop.w - x1 : x0), ry = crop.y + (o.flipY ? crop.h - y1 : y0);
    const wanted = isNeutral(o.adjust) || o.media ? null : o.adjust!;
    // (a blur, sharpening, grain or pixelation needs the pixels round each one: read from the adjusted picture; colours alone are made pixel by pixel)
    const near = wanted && !colourOnly(wanted);
    const data = near ? adjustedPixels(src, wanted, rx, ry, w, h) : src.readPixels(rx, ry, w, h);
    const adj = near ? null : wanted;
    const snap = (v: number): number => Math.round(v * dpr) / dpr;
    // Pixel edge i lies at the rational local x = i·w/pixelW. Project it as
    // (i·w − L·pixelW)·2^e·f / pixelW: the numerator is exact, so interior
    // edges stay exact at any magnification.
    const W = D.fromNumber(o.w);
    const H = D.fromNumber(o.h);
    const PW = D.fromNumber(crop.w);
    const PH = D.fromNumber(crop.h);
    const edgeX = (i: number): number =>
      snap(Math.min(cr, Math.max(cl, p.cx + toPx(p, D.sub(D.mul(D.fromNumber(i), W), D.mul(p.lx, PW))) / crop.w)));
    const edgeY = (j: number): number =>
      snap(Math.min(cb, Math.max(ct, p.cy + toPx(p, D.sub(D.mul(D.fromNumber(j), H), D.mul(p.ly, PH))) / crop.h)));
    for (let j = 0; j < h; j++) {
      const top = edgeY(y0 + j);
      const bottom = edgeY(y0 + j + 1);
      if (bottom <= top) continue;
      for (let i = 0; i < w; i++) {
        const left = edgeX(x0 + i);
        const right = edgeX(x0 + i + 1);
        if (right <= left) continue;
        const k = ((o.flipY ? h - 1 - j : j) * w + (o.flipX ? w - 1 - i : i)) * 4;
        const a = data[k + 3]!;
        if (a === 0) continue;
        if (adj) {
          const [ar, ag, ab] = adjustPixel(data[k]!, data[k + 1]!, data[k + 2]!, adj);
          ctx.fillStyle = `rgba(${Math.round(ar)},${Math.round(ag)},${Math.round(ab)},${a / 255})`;
        } else ctx.fillStyle = `rgba(${data[k]},${data[k + 1]},${data[k + 2]},${a / 255})`;
        ctx.fillRect(left, top, right - left + bleed, bottom - top + bleed);
      }
    }
  }
}
