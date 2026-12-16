import { scaledPen } from "./pen-line";
import * as D from "../core/dyadic";
import type { WorldPoint } from "../core/camera";
import { cosSin, normAngle } from "../core/angle";
import type { CanvasObject, ImageObject, PathObject, SheetLayout } from "./model";
import { frameBounds, localBounds, pivotOf } from "./model";
import { type Paint, mirroredPaint } from "./paint";
import { MAX_SCALE, MIN_SCALE, isTexture, type TexturePaint } from "./texture";
import { flipped } from "./crop";
import { geometryBounds, scaleParams, scaleRadius, scaleSubs } from "./path";
import { roundCorners } from "./rounding";

/**
 * Pure geometric edits. Each returns a new object; the document applies them
 * through transactions. Translation is exact. Scaling is exact for the anchor
 * and rounds local geometry once (to double precision) per edit; undo restores
 * the stored previous object, so no rounding ever accumulates through undo.
 */

export function translate(o: CanvasObject, dx: D.Dyadic, dy: D.Dyadic): CanvasObject {
  return { ...o, anchor: { x: D.add(o.anchor.x, dx), y: D.add(o.anchor.y, dy) } };
}

/** Bits kept below the local unit when an anchor is scaled. */
const ANCHOR_GUARD_BITS = 96;

function scaleCoord(a: D.Dyadic, f: D.Dyadic, k: D.Dyadic, unit: number): D.Dyadic {
  // a' = f + (a - f) * k, rounded far below one local unit.
  return D.roundTo(D.add(f, D.mul(D.sub(a, f), k)), unit - ANCHOR_GUARD_BITS);
}

/**
 * A path stretched: its geometry and shape numbers scale, and so does its corner radius (by the mean of the two scales), so a shape keeps its
 * look; with the radius lock on (`keepRadius`) it stays the size it is. The rounding is made again.
 */
/** A pattern fill that keeps its size while its shape is resized: its scale is a share of the shape's longer side, so it changes the other way. */
function keptPattern(o: PathObject, kx: number, ky: number): { fill?: Paint; stroke?: Paint } {
  const keeps = (t: Paint | null): t is TexturePaint => isTexture(t) && !!t.fixed && t.mode === "tile";
  if (!keeps(o.fill) && !keeps(o.stroke)) return {};
  const b = geometryBounds(o.base ?? o.sub), w = b.maxX - b.minX, h = b.maxY - b.minY, k = Math.max(w * kx, h * ky) / Math.max(w, h);
  if (!(k > 0 && Number.isFinite(k))) return {};
  const kept = (t: TexturePaint): TexturePaint => ({ ...t, scale: Math.min(MAX_SCALE, Math.max(MIN_SCALE, t.scale / k)) });
  // (along a line they are as high as the line is wide, whatever its length)
  return { ...(keeps(o.fill) ? { fill: kept(o.fill) } : {}), ...(keeps(o.stroke) && o.stroke.tile !== "edge" ? { stroke: kept(o.stroke) } : {}) };
}
function stretched(o: PathObject, kx: number, ky: number, keepRadius: boolean): Partial<PathObject> {
  const params = o.params ? { params: scaleParams(o.params, kx, ky), ...layoutScaled(o, kx, ky) } : layoutScaled(o, kx, ky);
  const radius = o.radius === undefined ? undefined : keepRadius ? o.radius : scaleRadius(o.radius, Math.sqrt(kx * ky));
  const own = { ...(radius === undefined ? {} : { radius }), ...keptPattern(o, kx, ky) };
  if (o.base) {
    const base = scaleSubs(o.base, kx, ky);
    return { ...params, ...own, base, sub: roundCorners(base, radius!, o.smoothing) };
  }
  return { ...params, ...own, sub: scaleSubs(o.sub, kx, ky) };
}

/** A path with its local units renamed (s times as many units for the same size): everything in local units follows. */
/** A layout's lengths (gaps, padding, fixed tracks, a row height) times `kx` across and `ky` down: as its sheet is scaled, or into another unit. */
export function layoutTimes(l: SheetLayout, kx: number, ky: number): SheetLayout {
  const along = l.flow === "column" ? ky : kx, across = l.flow === "column" ? kx : ky;
  const tracks = (ts: NonNullable<SheetLayout["cols"]>, k: number): SheetLayout["cols"] => ts.map((t) => (t.size === "fixed" && t.v !== undefined ? { ...t, v: t.v * k } : t));
  return { ...l, gap: [l.gap[0] * along, l.gap[1] * across], pad: [l.pad[0] * ky, l.pad[1] * kx, l.pad[2] * ky, l.pad[3] * kx], ...(l.cols ? { cols: tracks(l.cols, kx)! } : {}), ...(l.rows ? { rows: tracks(l.rows, ky)! } : {}), ...(l.rowHeight !== undefined ? { rowHeight: l.rowHeight * ky } : {}) };
}

/** A sheet's auto layout lengths (in its units) scaled with it; nothing for a path without one. */
const layoutScaled = (o: PathObject, kx: number, ky: number): Partial<PathObject> => (o.container?.layout ? { container: { ...o.container, layout: layoutTimes(o.container.layout, kx, ky) } } : {});

function renamed(o: PathObject, s: number): Partial<PathObject> {
  return {
    ...layoutScaled(o, s, s),
    sub: scaleSubs(o.sub, s, s),
    ...(o.params ? { params: scaleParams(o.params, s, s) } : {}),
    ...(o.base ? { base: scaleSubs(o.base, s, s) } : {}),
    ...(o.radius !== undefined ? { radius: scaleRadius(o.radius, s) } : {}),
  };
}

/**
 * A turned path or card stretched along its own axes (kx along its width, ky along its height) with a world point fixed: `grown` is it
 * stretched in its own coordinates, its anchor not moved yet. The geometry is scaled in
 * its own, unturned, coordinates; the turn is about the middle of the geometry's box, which moves with the stretch, so the anchor is chosen to
 * leave the fixed point where it is: the fixed point as the unturned geometry sees it (`f`) goes to `f` scaled, and is then turned about the
 * new middle.
 */
function stretchTurned<T extends CanvasObject>(o: T, fixed: WorldPoint, kx: number, ky: number, grown: T): T {
  const { c, s } = cosSin(o.rot!);
  const p = pivotOf(o);
  const rel = {
    x: D.toNumber(D.shift(D.sub(fixed.x, o.anchor.x), -o.unit)),
    y: D.toNumber(D.shift(D.sub(fixed.y, o.anchor.y), -o.unit)),
  };
  // the fixed point in the geometry's own unturned coordinates: undo the turn about the pivot
  const vx = rel.x - p.x, vy = rel.y - p.y;
  const f = { x: c * vx + s * vy + p.x, y: -s * vx + c * vy + p.y };
  const q = pivotOf(grown);
  const wx = kx * f.x - q.x, wy = ky * f.y - q.y;
  const at = { x: c * wx - s * wy + q.x, y: s * wx + c * wy + q.y }; // where that point is now, turned about the new middle
  return normalizeUnit({
    ...grown,
    anchor: { x: D.sub(fixed.x, D.shift(D.fromNumber(at.x), o.unit)), y: D.sub(fixed.y, D.shift(D.fromNumber(at.y), o.unit)) },
  }) as T;
}

/**
 * Scale about a fixed world point by (kx, ky). Strokes and text require
 * kx === ky (they scale uniformly, including stroke width and font size); a path
 * may be stretched (its outline width follows the geometric mean of the two).
 * `keepWidth` (thickness lock): a stroke's shape scales but its line width does not.
 */
/**
 * A note's card resized: its words keep their size along the side changed least (a corner dragged evenly zooms the whole card), and its page
 * grows or shrinks along the other, laid out again (in steps of 8 px, so a drag asks for few pictures).
 */
function pageScaled(o: { pixelW: number; pixelH: number }, kx: number, ky: number): { pixelW: number; pixelH: number } {
  const u = Math.abs(kx - 1) <= Math.abs(ky - 1) ? kx : ky;
  const step = (v: number): number => Math.max(8, Math.round(v / 8) * 8);
  return { pixelW: step((o.pixelW * kx) / u), pixelH: step((o.pixelH * ky) / u) };
}
/** How narrow (a column of a few words: narrower, a whole note would be a thread thousands of px tall) and how large a note's page can be laid out, card pixels. */
const PAGE_MIN_W = 320;
const PAGE_MIN_H = 64;
const PAGE_MAX_EDGE = 32000;
/** A note's card being resized: the scale kept inside the page sizes it can be laid out at. */
function pageLimited(o: { pixelW: number; pixelH: number }, kx: number, ky: number): [number, number] {
  const u = Math.abs(kx - 1) <= Math.abs(ky - 1) ? kx : ky;
  const within = (k: number, px: number, min: number): number => (u * Math.min(PAGE_MAX_EDGE, Math.max(Math.min(min, px), (px * k) / u))) / px;
  return kx === ky ? [kx, ky] : [within(kx, o.pixelW, PAGE_MIN_W), within(ky, o.pixelH, PAGE_MIN_H)];
}

export function scaleAbout(o: CanvasObject, fixed: WorldPoint, kx: number, ky: number, keepWidth = false, keepRadius = false): CanvasObject {
  if (!(kx > 0 && ky > 0 && Number.isFinite(kx) && Number.isFinite(ky))) throw new RangeError(`bad scale ${kx},${ky}`);
  if (o.kind === "path" && o.rot && kx !== ky) return stretchTurned(o, fixed, kx, ky, { ...o, ...stretched(o, kx, ky, keepRadius), width: keepWidth ? o.width : o.width * Math.sqrt(kx * ky) });
  if (o.kind === "image" && o.page) [kx, ky] = pageLimited(o, kx, ky);
  if (o.kind === "text" && kx !== ky) [kx, ky] = [Math.max(kx, o.size / o.w), 1]; // (a side handle: at least a letter wide)
  const anchor = {
    x: scaleCoord(o.anchor.x, fixed.x, D.fromNumber(kx), o.unit),
    y: scaleCoord(o.anchor.y, fixed.y, D.fromNumber(ky), o.unit),
  };
  if (o.kind === "stroke") {
    if (kx !== ky) throw new RangeError("strokes scale uniformly");
    return normalizeUnit({ ...o, anchor, points: o.points.map((v) => v * kx), width: keepWidth ? o.width : o.width * kx, ...scaledPen(o.pen, kx) });
  }
  if (o.kind === "text") {
    if (kx !== ky) {
      // Only its box is made wider or narrower: the words wrap again at the same size.
      const { autoWidth: _a, ...fixedWidth } = o;
      return { ...fixedWidth, anchor, w: o.w * kx };
    }
    return normalizeUnit({ ...o, anchor, w: o.w * kx, size: o.size * kx, ...(o.h !== undefined ? { h: o.h * kx } : {}), ...(o.inShape ? { inShape: { ...o.inShape, n: o.inShape.n.map((v) => v * kx) } } : {}), ...(o.onPath ? { onPath: { ...o.onPath, n: o.onPath.n.map((v) => v * kx) } } : {}) });
  }
  if (o.kind === "path") {
    if (o.rot && kx !== ky) throw new RangeError("a turned path scales uniformly");
    return normalizeUnit({ ...o, anchor, ...stretched(o, kx, ky, keepRadius), width: keepWidth ? o.width : o.width * Math.sqrt(kx * ky) });
  }
  const k = Math.sqrt(kx * ky); // (a picture's corners and outline scale as the whole does)
  const sized = { ...o, w: o.w * kx, h: o.h * ky, ...(o.kind === "image" && o.page ? pageScaled(o, kx, ky) : {}), ...(o.kind === "image" && o.radius !== undefined ? { radius: scaleRadius(o.radius, k) } : {}), ...(o.kind === "image" && o.width !== undefined ? { width: keepWidth ? o.width : o.width * k } : {}) };
  // (a turned card stretches along its own sides, as a turned shape does)
  if (o.rot && kx !== ky) return stretchTurned(o, fixed, kx, ky, sized);
  return normalizeUnit({ ...sized, anchor });
}

/**
 * A picture or a shape mirrored left to right (`x`) or top to bottom across the line through its own middle, as the canvas sees it
 * (ADR 0203): a picture is flipped in its box, a shape's points are mirrored (with its gradients and a network's region fills), and a turn
 * goes the other way. Its middle stays where it was.
 */
export function mirrored<T extends ImageObject | PathObject>(o: T, axis: "x" | "y"): T;
export function mirrored(o: ImageObject | PathObject, axis: "x" | "y"): ImageObject | PathObject {
  const turn = o.rot ? { rot: normAngle(-o.rot) } : {};
  if (o.kind === "image") {
    const { rot: _r, ...rest } = flipped(o, axis);
    return { ...rest, ...turn };
  }
  const i = axis === "x" ? 0 : 1;
  // A path: its local points times -1 along the axis (about its local origin), and its anchor moved by twice its middle, so the middle stays.
  const pv = pivotOf(o);
  const [kx, ky] = i ? [1, -1] : [-1, 1];
  const shift = D.shift(D.fromNumber(2 * (i ? pv.y : pv.x)), o.unit);
  const anchor = i ? { x: o.anchor.x, y: D.add(o.anchor.y, shift) } : { x: D.add(o.anchor.x, shift), y: o.anchor.y };
  const { rot: _r, ...rest } = o;
  return {
    ...rest,
    ...stretched(o, kx, ky, true),
    anchor,
    fill: o.fill === null ? null : mirroredPaint(o.fill, axis),
    stroke: o.stroke === null ? null : mirroredPaint(o.stroke, axis),
    // (a region of a network is named by a half-edge it lies beside: mirrored, it lies beside the other half of that edge)
    ...(o.regions ? { regions: { ...o.regions, fills: o.regions.fills.map(([h, p]) => [h ^ 1, p === null ? null : mirroredPaint(p, axis)] as const) } } : {}),
    ...turn,
  };
}

/**
 * Rotate an object by `delta` (whole 2^-32 turns) about a world point (ADR 0018).
 * The object keeps its own geometry and gains `rot`, so rotating by an angle
 * and then by its opposite returns exactly the same object. The object turns
 * about the centre of its bounds; when `about` is elsewhere it also
 * moves around it (that move is rounded once, like a scale).
 */
export function rotateAbout(o: CanvasObject, about: WorldPoint, delta: number): CanvasObject {
  delta = Math.round(delta); // an angle is a whole number of 2^-32 turns
  const rot = normAngle((o.rot ?? 0) + delta);
  const { c, s } = cosSin(delta);
  const pv = pivotOf(o);
  // The pivot relative to `about`, in local units.
  const vx = D.toNumber(D.shift(D.sub(D.add(o.anchor.x, D.shift(D.fromNumber(pv.x), o.unit)), about.x), -o.unit));
  const vy = D.toNumber(D.shift(D.sub(D.add(o.anchor.y, D.shift(D.fromNumber(pv.y), o.unit)), about.y), -o.unit));
  const dx = c * vx - s * vy - vx;
  const dy = s * vx + c * vy - vy;
  const { rot: _old, ...rest } = o;
  const moved = dx === 0 && dy === 0 ? o.anchor : { x: D.add(o.anchor.x, D.shift(D.fromNumber(dx), o.unit)), y: D.add(o.anchor.y, D.shift(D.fromNumber(dy), o.unit)) };
  return { ...rest, anchor: moved, ...(rot ? { rot } : {}) };
}

/**
 * Move `objects` to the front or back of the paint order, keeping their order
 * among themselves. `others` is the rest of the document in paint order.
 */
export function restack(objects: readonly CanvasObject[], others: readonly CanvasObject[], to: "front" | "back"): CanvasObject[] {
  const own = [...objects].sort((a, b) => a.z - b.z || (a.id < b.id ? -1 : 1));
  const rest = others.filter((o) => !objects.includes(o));
  if (to === "front") {
    const top = rest.length ? rest[rest.length - 1]!.z : 0;
    return own.map((o, i) => ({ ...o, z: top + 1 + i }));
  }
  const bottom = rest.length ? rest[0]!.z : 0;
  return own.map((o, i) => ({ ...o, z: bottom - own.length + i }));
}

/** `moving` put just over `by`, or just under it (`over` false), in the order they have. */
export function placeNextTo(all: readonly CanvasObject[], moving: readonly CanvasObject[], by: CanvasObject, over: boolean): CanvasObject[] {
  if (over) return placeAbove(all, moving, by);
  const under = all.filter((o) => o.z < by.z).at(-1);
  return under ? placeAbove(all, moving, under) : moving.map((o, i) => ({ ...o, z: by.z - (moving.length - i) }));
}

/**
 * Put `moving` (any order) just in front of the object `above` in the paint
 * order, keeping their order among themselves. `all` is the whole document in
 * paint order. Their new z values sit in the gap between `above` and the next
 * object in front of it, so no other object changes; if the gap is too small
 * for the numbers to stay distinct, the whole document is renumbered.
 */
export function placeAbove(all: readonly CanvasObject[], moving: readonly CanvasObject[], above: CanvasObject): CanvasObject[] {
  const ids = new Set(moving.map((o) => o.id));
  const rest = all.filter((o) => !ids.has(o.id));
  const own = [...moving].sort((a, b) => a.z - b.z || (a.id < b.id ? -1 : 1));
  const at = rest.findIndex((o) => o.id === above.id);
  if (at < 0) return [];
  return stackAt(rest, at + 1, own);
}

/** The least room between two places in the paint order, beside the numbers there: less, and the next thing put between them would find none. */
const LEAST_STEP = 2 ** -36;

/**
 * `own` (in its order) put into `rest` (in paint order) before its `at`th: the objects whose place number changes. Only `own` while there is room
 * between the two it goes between; else the fewest of their neighbours are spread out, never the whole canvas: a step of one thing stays
 * small to undo and to save, and leaves alone what another is working on.
 */
export function stackAt(rest: readonly CanvasObject[], at: number, own: readonly CanvasObject[]): CanvasObject[] {
  for (let room = 0; ; room = room ? room * 2 : 1) {
    const from = Math.max(0, at - room), to = Math.min(rest.length, at + room), order = [...rest.slice(from, at), ...own, ...rest.slice(at, to)];
    const below = from > 0 ? rest[from - 1]!.z : undefined, above = to < rest.length ? rest[to]!.z : undefined;
    const lo = below ?? (above ?? order.length) - order.length - 1, hi = above ?? lo + order.length + 1, step = (hi - lo) / (order.length + 1);
    if (step > Math.max(1, Math.abs(lo), Math.abs(hi)) * LEAST_STEP || (below === undefined && above === undefined)) return order.map((o, i) => ({ ...o, z: lo + step * (i + 1) }));
  }
}

const MIN_EXTENT_LOG2 = 0;
const MAX_EXTENT_LOG2 = 16;
const TARGET_EXTENT_LOG2 = 8;

/**
 * Re-express local geometry in a different power-of-two unit so its magnitude
 * stays in [2^0, 2^16]. Exact: multiplying doubles by a power of two is exact
 * away from overflow/underflow, which this range keeps clear of.
 */
export function normalizeUnit(o: CanvasObject): CanvasObject {
  const b = localBounds(o);
  const extent = Math.max(Math.abs(b.minX), Math.abs(b.maxX), Math.abs(b.minY), Math.abs(b.maxY), b.maxX - b.minX, b.maxY - b.minY);
  if (!(extent > 0)) return o;
  const e = Math.log2(extent);
  if (e >= MIN_EXTENT_LOG2 && e <= MAX_EXTENT_LOG2) return o;
  const n = Math.round(e) - TARGET_EXTENT_LOG2;
  const s = 2 ** -n;
  const unit = o.unit + n;
  if (o.kind === "stroke") return { ...o, unit, points: o.points.map((v) => v * s), width: o.width * s, ...scaledPen(o.pen, s) };
  if (o.kind === "text") return { ...o, unit, w: o.w * s, size: o.size * s, ...(o.h !== undefined ? { h: o.h * s } : {}), ...(o.inShape ? { inShape: { ...o.inShape, n: o.inShape.n.map((v) => v * s) } } : {}), ...(o.onPath ? { onPath: { ...o.onPath, n: o.onPath.n.map((v) => v * s) } } : {}) };
  if (o.kind === "path") return { ...o, unit, ...renamed(o, s), width: o.width * s };
  return { ...o, unit, w: o.w * s, h: o.h * s, ...(o.kind === "image" && o.radius !== undefined ? { radius: scaleRadius(o.radius, s) } : {}), ...(o.kind === "image" && o.width !== undefined ? { width: o.width * s } : {}) };
}

/** World position of a local point (exact). */
export function localToWorld(o: CanvasObject, lx: number, ly: number): WorldPoint {
  return {
    x: D.add(o.anchor.x, D.shift(D.fromNumber(lx), o.unit)),
    y: D.add(o.anchor.y, D.shift(D.fromNumber(ly), o.unit)),
  };
}

/** Exact world-space box of an object, as it is placed (`frameBounds`). */
export function worldBounds(o: CanvasObject): { min: WorldPoint; max: WorldPoint } {
  const b = frameBounds(o); // (a text by its lines, as it is selected and aligned)
  return { min: localToWorld(o, b.minX, b.minY), max: localToWorld(o, b.maxX, b.maxY) };
}

/** Exact union of the world bounding boxes of `objects` (null when empty). */
export function unionBounds(objects: Iterable<CanvasObject>): { min: WorldPoint; max: WorldPoint } | null {
  let r: { min: { x: D.Dyadic; y: D.Dyadic }; max: { x: D.Dyadic; y: D.Dyadic } } | null = null;
  for (const o of objects) {
    const b = worldBounds(o);
    if (!r) {
      r = { min: { ...b.min }, max: { ...b.max } };
      continue;
    }
    if (D.cmp(b.min.x, r.min.x) < 0) r.min.x = b.min.x;
    if (D.cmp(b.min.y, r.min.y) < 0) r.min.y = b.min.y;
    if (D.cmp(b.max.x, r.max.x) > 0) r.max.x = b.max.x;
    if (D.cmp(b.max.y, r.max.y) > 0) r.max.y = b.max.y;
  }
  return r;
}
