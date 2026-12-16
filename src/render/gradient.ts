import * as D from "../core/dyadic";
import { cosSin, radiansFromAngle } from "../core/angle";
import type { Viewport } from "../core/camera";
import type { ImageObject, PathObject } from "../doc/model";
import { pathStyle } from "../doc/model";
import type { Gradient, Paint } from "../doc/paint";
import { hexOf, isGradient, sliceStops, solidOf, stopsAt } from "../doc/paint";
import { geometryBounds, paintBounds, rectSubs } from "../doc/path";
import { type Mesh, meshPixels } from "../doc/mesh";
import { isTexture } from "../doc/texture";
import { texturePaint, textureColourAt } from "./texture";
import type { Projection } from "./projection";

/**
 * Gradients on paths (ADR 0100). A gradient is placed on the geometry box of the shape in box units (doc/paint.ts); here it becomes
 * numbers in the path's local units (turned with the path, as `pathSubs` turns its nodes), and from those a canvas gradient.
 *
 * The canvas gets only the part the view can show. A gradient may be a million times bigger than the view, or astronomically far
 * from it, and a rasterizer keeps gradient coordinates in single precision; so the gradient is re-expressed over the view: a
 * linear one runs along its axis across the view's own span, a radial one is rings round its centre while that centre is near the
 * view, and a linear gradient along the direction to it when it is far (the rings are straight to within a fraction of the colour
 * change they carry). Its stops are cut to the part of 0..1 that is visible, so the colours at the ends are exact. Deeper than the
 * view can resolve, the span of offsets is nothing and the gradient is the colour at the centre of the view.
 */
export type LocalGradient =
  | { readonly type: "linear"; readonly x0: number; readonly y0: number; readonly x1: number; readonly y1: number }
  | { readonly type: "radial"; readonly cx: number; readonly cy: number; readonly R: number; /** An oval: its other radius, and the way `R` points (radians clockwise from pointing right), turned with the path. */ readonly oval?: { readonly R2: number; readonly a: number } }
  /** `a0`: where the first stop is, in radians clockwise from pointing right, turned with the path. */
  | { readonly type: "angular"; readonly cx: number; readonly cy: number; readonly a0: number };

/** The turn of a path (about the centre of its unturned paint bounds, as `pathSubs`) and its inverse, in local units. */
export function turner(o: PathObject): { turn(x: number, y: number): [number, number]; unturn(x: number, y: number): [number, number] } {
  if (!o.rot) return { turn: (x, y) => [x, y], unturn: (x, y) => [x, y] };
  const b = paintBounds(o.base ?? o.sub, pathStyle(o));
  const px = (b.minX + b.maxX) / 2;
  const py = (b.minY + b.maxY) / 2;
  const { c, s } = cosSin(o.rot);
  return {
    turn: (x, y) => [px + c * (x - px) - s * (y - py), py + s * (x - px) + c * (y - py)],
    unturn: (x, y) => [px + c * (x - px) + s * (y - py), py - s * (x - px) + c * (y - py)],
  };
}

/** A picture as the rectangle path its outline gradient is placed on (ADR 0153): its box, unturned (a picture is drawn turned by the canvas). */
export function pictureBox(o: ImageObject): PathObject {
  const { rot: _turn, kind: _k, ...rest } = o;
  return { ...rest, kind: "path", sub: rectSubs(0, 0, o.w, o.h), fill: null, stroke: o.stroke ?? null, width: o.width ?? 0 } as unknown as PathObject;
}

/** A point in box units of the shape's geometry box, as a local point (turned with the path). */
export function boxToLocal(o: PathObject, u: number, v: number): [number, number] {
  const b = geometryBounds(o.base ?? o.sub);
  return turner(o).turn(b.minX + u * (b.maxX - b.minX), b.minY + v * (b.maxY - b.minY));
}

/** A local point (turned) as box units: the inverse of `boxToLocal` (a box with no width or no height maps to 0 on that axis). */
export function localToBox(o: PathObject, x: number, y: number): [number, number] {
  const b = geometryBounds(o.base ?? o.sub);
  const [ux, uy] = turner(o).unturn(x, y);
  const w = b.maxX - b.minX;
  const h = b.maxY - b.minY;
  return [w > 0 ? (ux - b.minX) / w : 0, h > 0 ? (uy - b.minY) / h : 0];
}

export function localGradient(o: PathObject, g: Gradient): LocalGradient {
  if (g.type === "linear") {
    const [x0, y0] = boxToLocal(o, g.x0, g.y0);
    const [x1, y1] = boxToLocal(o, g.x1, g.y1);
    return { type: "linear", x0, y0, x1, y1 };
  }
  if (g.type === "angular") {
    const [cx, cy] = boxToLocal(o, g.cx, g.cy);
    return { type: "angular", cx, cy, a0: (g.angle * Math.PI) / 180 + (o.rot ? radiansFromAngle(o.rot) : 0) };
  }
  const b = geometryBounds(o.base ?? o.sub);
  const [cx, cy] = boxToLocal(o, g.cx, g.cy);
  const side = Math.max(b.maxX - b.minX, b.maxY - b.minY);
  return { type: "radial", cx, cy, R: g.r * side, ...(g.ry !== undefined && g.ry !== g.r ? { oval: { R2: g.ry * side, a: ((g.turn ?? 0) * Math.PI) / 180 + (o.rot ? radiansFromAngle(o.rot) : 0) } } : {}) };
}

/** A point in an oval gradient's own terms: in radii from its centre, along each of its two. */
const inOval = (l: { cx: number; cy: number; R: number }, o: { R2: number; a: number }, x: number, y: number): [number, number] => {
  const c = Math.cos(o.a), s = Math.sin(o.a), dx = x - l.cx, dy = y - l.cy;
  return [(c * dx + s * dy) / l.R, (-s * dx + c * dy) / o.R2];
};
/** The last view of an oval gradient: a canvas gradient has round rings only, so an oval one is drawn over the view and filled with as that picture. Each tile of a frame asks again. */
let ovalLast: { key: string; canvas: HTMLCanvasElement } | null = null;

/** The offset along the gradient of a local point. */
export function offsetAt(l: LocalGradient, x: number, y: number): number {
  if (l.type === "angular") return ((((Math.atan2(y - l.cy, x - l.cx) - l.a0) / (2 * Math.PI)) % 1) + 1) % 1;
  if (l.type === "radial") {
    if (!l.oval) return l.R > 0 ? Math.hypot(x - l.cx, y - l.cy) / l.R : 0;
    const [u, v] = inOval(l, l.oval, x, y);
    return Math.hypot(u, v);
  }
  const ax = l.x1 - l.x0;
  const ay = l.y1 - l.y0;
  const len2 = ax * ax + ay * ay;
  return len2 > 0 ? ((x - l.x0) * ax + (y - l.y0) * ay) / len2 : 0;
}

/** The longer side of the picture a mesh is drawn from: it is smooth, so it is only ever scaled up softly. */
const MESH_PX = 384;
/** Room round it in the colours of its edge, for an outline, which lies half outside the box. */
const MESH_ROOM = 96;
const meshes = new WeakMap<Mesh, { w: number; h: number; px: Uint8ClampedArray<ArrayBuffer>; canvas?: HTMLCanvasElement }>();
function meshPicture(o: PathObject, m: Mesh): { w: number; h: number; px: Uint8ClampedArray<ArrayBuffer>; canvas?: HTMLCanvasElement } {
  let p = meshes.get(m);
  if (!p) {
    const b = geometryBounds(o.base ?? o.sub), r = Math.min(8, Math.max(1 / 8, (b.maxX - b.minX) / (b.maxY - b.minY) || 1)), w = Math.round(MESH_PX * Math.min(1, r)), h = Math.round(MESH_PX * Math.min(1, 1 / r));
    meshes.set(m, (p = { w, h, px: meshPixels(m, w, h) }));
  }
  return p;
}
const meshColour = (o: PathObject, m: Mesh, x: number, y: number): string => {
  const p = meshPicture(o, m), [u, v] = localToBox(o, x, y), at = (t: number, n: number): number => Math.min(n - 1, Math.max(0, Math.floor(t * n))), i = (at(v, p.h) * p.w + at(u, p.w)) * 4;
  return hexOf([p.px[i]!, p.px[i + 1]!, p.px[i + 2]!, p.px[i + 3]! / 255]);
};
/** A mesh as a fill: its picture laid over the shape's box and turned with it; its colour in the middle of the view where a canvas cannot place it. */
function meshFill(ctx: CanvasRenderingContext2D, o: PathObject, m: Mesh, p: Projection, vp: Viewport): string | CanvasPattern {
  const lx = D.toNumber(p.lx), ly = D.toNumber(p.ly), pic = meshPicture(o, m), [x0, y0] = boxToLocal(o, 0, 0), [x1, y1] = boxToLocal(o, 1, 0), [x2, y2] = boxToLocal(o, 0, 1), k = p.ppu;
  const t = [((x1 - x0) * k) / pic.w, ((y1 - y0) * k) / pic.w, ((x2 - x0) * k) / pic.h, ((y2 - y0) * k) / pic.h, vp.width / 2 + (x0 - lx) * k, vp.height / 2 + (y0 - ly) * k];
  if (!t.every((v) => Number.isFinite(v) && Math.abs(v) < 1e7)) return meshColour(o, m, lx, ly);
  if (!pic.canvas) {
    const { w, h } = pic, r = MESH_ROOM, c = (pic.canvas = Object.assign(document.createElement("canvas"), { width: w + 2 * r, height: h + 2 * r })), g = c.getContext("2d")!;
    g.putImageData(new ImageData(pic.px, w, h), r, r);
    for (const [x, to] of [[r, 0], [r + w - 1, r + w]] as const) g.drawImage(c, x, r, 1, h, to, r, r, h);
    for (const [y, to] of [[r, 0], [r + h - 1, r + h]] as const) g.drawImage(c, 0, y, w + 2 * r, 1, 0, to, w + 2 * r, r);
  }
  const pat = ctx.createPattern(pic.canvas, "no-repeat");
  if (!pat) return meshColour(o, m, lx, ly);
  pat.setTransform(new DOMMatrix(t).translate(-MESH_ROOM, -MESH_ROOM));
  return pat;
}

/** Fill a path with what `canvasPaint` gave for it: under the map of an oval gradient, the path itself staying where it is. */
export function fillUnder(ctx: CanvasRenderingContext2D, path: Path2D, rule: CanvasFillRule, map: DOMMatrix | null): void {
  if (!map) return ctx.fill(path, rule);
  const own = new Path2D();
  own.addPath(path, map.inverse());
  ctx.save();
  ctx.transform(map.a, map.b, map.c, map.d, map.e, map.f);
  ctx.fill(own, rule);
  ctx.restore();
}

/** The colour a paint has at a local point (a solid colour is itself). */
export function paintAt(o: PathObject, paint: Paint, x: number, y: number): string {
  return isTexture(paint) ? textureColourAt(o, paint, x, y) : isGradient(paint) && paint.type === "linear" && paint.mesh ? meshColour(o, paint.mesh, x, y) : isGradient(paint) ? hexOf(stopsAt(paint.stops, offsetAt(localGradient(o, paint), x, y))) : solidOf(paint);
}

/** What to set as `fillStyle` or `strokeStyle` for a paint, in the view described by `p` and `vp` (see the head of this file). */
export function canvasPaint(ctx: CanvasRenderingContext2D, o: PathObject, paint: Paint, p: Projection, vp: Viewport, /** An oval gradient is given back round, with the map that makes it oval, to fill under (`fillUnder`). Without this it is drawn as a picture of the view, at every call. */ oval?: (map: DOMMatrix) => void): string | CanvasGradient | CanvasPattern {
  if (isTexture(paint)) return texturePaint(ctx, o, paint, p, vp);
  if (!isGradient(paint)) return paint;
  if (paint.type === "linear" && paint.mesh) return meshFill(ctx, o, paint.mesh, p, vp);
  const l = localGradient(o, paint);
  const cx = D.toNumber(p.lx);
  const cy = D.toNumber(p.ly);
  const hvPx = Math.hypot(vp.width, vp.height) / 2 + 8; // the view's half diagonal
  const ppu = Number.isFinite(p.ppu) && p.ppu > 0 ? p.ppu : Infinity;
  const hv = Number.isFinite(ppu) ? hvPx / ppu : 0; // in local units; nothing deeper than doubles can tell
  const sx = vp.width / 2;
  const sy = vp.height / 2;
  const make = (g: CanvasGradient, stops: ReturnType<typeof sliceStops>): CanvasGradient => {
    for (const s of stops) g.addColorStop(s.o, s.c);
    return g;
  };
  // Linear along a direction (ux, uy), where the view centre is at offset `t` and the view spans ±dt.
  const along = (ux: number, uy: number, t: number, dt: number): CanvasGradient =>
    make(ctx.createLinearGradient(sx - hvPx * ux, sy - hvPx * uy, sx + hvPx * ux, sy + hvPx * uy), sliceStops(paint.stops, t - dt, t + dt));
  if (l.type === "linear") {
    const ax = l.x1 - l.x0;
    const ay = l.y1 - l.y0;
    const len = Math.hypot(ax, ay);
    if (!(len > 0)) return hexOf(stopsAt(paint.stops, 0));
    return along(ax / len, ay / len, offsetAt(l, cx, cy), hv / len);
  }
  const d = Math.hypot(cx - l.cx, cy - l.cy);
  if (l.type === "angular") {
    if (Number.isFinite(ppu) && d <= 20 * hv) {
      // The centre is near the view: the real sweep round it.
      return make(ctx.createConicGradient(l.a0, sx + (l.cx - cx) * ppu, sy + (l.cy - cy) * ppu), sliceStops(paint.stops, 0, 1));
    }
    // Far from the view the colour changes by the angle across it, along the direction at right angles to the way to the centre.
    const ux = d > 0 ? (cx - l.cx) / d : 1;
    const uy = d > 0 ? (cy - l.cy) / d : 0;
    return along(-uy, ux, offsetAt(l, cx, cy), d > 0 ? hv / (2 * Math.PI * d) : 0);
  }
  if (l.oval) {
    const { R2, a } = l.oval, c = Math.cos(a), s = Math.sin(a), [u, v] = inOval(l, l.oval, cx, cy), t = Math.hypot(u, v);
    if (Number.isFinite(ppu) && d <= 20 * hv) {
      const dpr = typeof window === "undefined" ? 1 : window.devicePixelRatio || 1, gx = sx + (l.cx - cx) * ppu, gy = sy + (l.cy - cy) * ppu;
      if (oval) {
        const far = t + hv / Math.min(l.R, R2), most = Math.max(l.R, R2);
        oval(new DOMMatrix([c * (l.R / most), s * (l.R / most), -s * (R2 / most), c * (R2 / most), gx, gy]));
        return make(ctx.createRadialGradient(0, 0, 0, 0, 0, far * most * ppu), sliceStops(paint.stops, 0, far));
      }
      const key = `${JSON.stringify(paint)}|${gx}|${gy}|${l.R * ppu}|${R2 * ppu}|${a}|${vp.width}x${vp.height}|${dpr}`;
      if (ovalLast?.key !== key) {
        const canvas = document.createElement("canvas"), w = Math.ceil(vp.width * dpr), h = Math.ceil(vp.height * dpr);
        (canvas.width = Math.max(1, w)), (canvas.height = Math.max(1, h));
        const g = canvas.getContext("2d");
        if (!g) return hexOf(stopsAt(paint.stops, t));
        // (a circle of one radius through the oval's own map: the farthest the view goes, in radii, so its numbers stay small)
        const far = t + hv / Math.min(l.R, R2), unit = Math.max(l.R, R2) * ppu;
        g.setTransform(dpr * c * (l.R / Math.max(l.R, R2)), dpr * s * (l.R / Math.max(l.R, R2)), -dpr * s * (R2 / Math.max(l.R, R2)), dpr * c * (R2 / Math.max(l.R, R2)), dpr * gx, dpr * gy);
        g.fillStyle = make(g.createRadialGradient(0, 0, 0, 0, 0, far * unit), sliceStops(paint.stops, 0, far));
        const inv = g.getTransform().inverse(), q = [[0, 0], [w, 0], [0, h], [w, h]].map(([x, y]) => inv.transformPoint(new DOMPoint(x, y)));
        const x0 = Math.min(...q.map((p) => p.x)), y0 = Math.min(...q.map((p) => p.y));
        g.fillRect(x0, y0, Math.max(...q.map((p) => p.x)) - x0, Math.max(...q.map((p) => p.y)) - y0);
        ovalLast = { key, canvas };
      }
      const pat = ctx.createPattern(ovalLast.canvas, "no-repeat");
      if (!pat) return hexOf(stopsAt(paint.stops, t));
      pat.setTransform(new DOMMatrix().scaleSelf(1 / dpr));
      return pat;
    }
    // Far from the view: straight rings, across the way the offset grows fastest there.
    const gu = t > 0 ? u / t / l.R : 0, gv = t > 0 ? v / t / R2 : 0, nx = c * gu - s * gv, ny = s * gu + c * gv, n = Math.hypot(nx, ny);
    return n > 0 ? along(nx / n, ny / n, t, hv * n) : hexOf(stopsAt(paint.stops, t));
  }
  if (Number.isFinite(ppu) && d <= 20 * hv) {
    // The centre is near the view: true rings, their radii in px of the distance (bounded by the view, whatever the gradient's size).
    const t0 = Math.max(0, (d - hv) / l.R);
    const t1 = (d + hv) / l.R;
    const gx = sx + (l.cx - cx) * ppu;
    const gy = sy + (l.cy - cy) * ppu;
    return make(ctx.createRadialGradient(gx, gy, Math.max(0, d - hv) * ppu, gx, gy, (d + hv) * ppu), sliceStops(paint.stops, t0, t1));
  }
  // Far from the view: the rings are straight across it.
  const ux = d > 0 ? (cx - l.cx) / d : 1;
  const uy = d > 0 ? (cy - l.cy) / d : 0;
  return along(ux, uy, l.R > 0 ? d / l.R : 0, l.R > 0 ? hv / l.R : 0);
}
