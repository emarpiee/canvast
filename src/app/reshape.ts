import { isContainer, isMaskSheet, withDescendants } from "../doc/containers";
import { normalizeUnit } from "../doc/edit-ops";
import { homeObject, pathSubs, strokePoints, type CanvasObject, type ImageObject, type ObjectId, type PathObject } from "../doc/model";
import { type Box, emptyBox, geometryBounds, mapSubs, type SubPath } from "../doc/path";
import type { PointMap } from "../doc/warp";
import { textAsPath } from "./actions";
import { type Drawing, boxIn, inPx } from "./draw-items";

/** What is drawn already put through a map of points (a skew, a bend, a grid, a push): shapes and pen strokes by their nodes, a text as the shapes of its letters, a picture as a new picture. */
interface Part { x: CanvasObject; px: NonNullable<ReturnType<typeof inPx>>; sub: SubPath[] }
export interface Parts { list: Part[]; pictures: Array<{ x: ImageObject; box: Box }>; /** The box of all of them (px). */ all: Box; /** Texts that become shapes, and the letters that have none. */ texts: number; missing: number }

/** The items to reshape, in px of the view or sheet in use, or why they cannot be. */
export function partsOf(c: Drawing, ids: readonly ObjectId[]): Parts | string {
  const objs = withDescendants(c.doc.all(), ids as string[]).map((id) => c.doc.get(id)).filter((x): x is CanvasObject => !!x);
  if (!objs.length) return "Those items are not on this canvas.";
  if (objs.some((x) => x.locked)) return "One of them is locked.";
  if (objs.some((x) => isContainer(x) && !isMaskSheet(x))) return "A sheet stays a rectangle: name what is on it.";
  if (objs.some((x) => x.kind === "path" && x.result !== undefined)) return "A boolean group has to be one shape first: edit.flatten.";
  if (objs.some((x) => x.kind === "image" && x.media)) return "A video, a GIF or a sound cannot be bent.";
  const out: Parts = { list: [], pictures: [], all: emptyBox(), texts: 0, missing: 0 };
  const far = "They are too far from the view to measure in px: give their sheet, or move the view to them.";
  const take = (b: Box): void => { out.all = { minX: Math.min(out.all.minX, b.minX), minY: Math.min(out.all.minY, b.minY), maxX: Math.max(out.all.maxX, b.maxX), maxY: Math.max(out.all.maxY, b.maxY) }; };
  for (const o of objs) {
    if (o.kind === "image") {
      const box = boxIn(c, o);
      if (!box) return far;
      out.pictures.push({ x: o, box });
      take(box);
      continue;
    }
    const t = o.kind === "text" ? textAsPath(o) : null, x = t ? t.path : o;
    if (t) out.texts++, (out.missing += t.missing);
    if (!x) continue;
    const px = inPx(c, x);
    if (!px) return far;
    let sub: SubPath[];
    if (x.kind === "stroke") { const p = strokePoints(x), n: number[] = []; for (let i = 0; i < p.length; i += 2) { const [a, b] = px.out(p[i]!, p[i + 1]!); n.push(a, b, a, b, a, b); } sub = [{ closed: false, n }]; }
    else sub = mapSubs(pathSubs(x as PathObject), px.out);
    out.list.push({ x, px, sub });
    take(geometryBounds(sub));
  }
  return out.list.length || out.pictures.length ? out : "There is nothing to bend in them.";
}

/** The shapes and strokes of `p` with every point where `to` puts it, each curve cut by `cut` first (a curve bends only as finely as it has nodes). */
export function mapped(c: Drawing, p: Parts, to: PointMap, cut: (s: SubPath) => SubPath): CanvasObject[] {
  return p.list.map(({ x, px, sub }): CanvasObject => {
    const moved = mapSubs(x.kind === "path" ? sub.map(cut) : sub, (a, b) => { const [u, v] = to(a, b); return px.back(u, v); });
    if (x.kind === "stroke") { const { rot: _r, ...rest } = x; return homeObject(normalizeUnit({ ...rest, points: moved[0]!.n.filter((_, i) => i % 6 < 2) }), c.doc.space); }
    const { rot: _r, base: _b, radius: _ra, shape: _s, params: _p, initial: _i, gen: _g, ...rest } = x as PathObject;
    return homeObject(normalizeUnit({ ...rest, sub: moved } as PathObject), c.doc.space);
  });
}

/** How many squares a picture is cut into each way to be bent. */
const CELLS = 40;
/** A picture (the part of the canvas in `box`) with every point where `to` puts it, and where that lies; its px as many as it has now. */
export function bentPicture(from: HTMLCanvasElement, box: Box, to: PointMap): { picture: HTMLCanvasElement; at: { x: number; y: number; w: number; h: number } } | null {
  const N = CELLS + 1, bw = box.maxX - box.minX, bh = box.maxY - box.minY, pts = Array.from({ length: N * N }, (_, i) => to(box.minX + (bw * (i % N)) / CELLS, box.minY + (bh * Math.floor(i / N)) / CELLS));
  const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]), x = Math.min(...xs), y = Math.min(...ys), w = Math.max(...xs) - x, h = Math.max(...ys) - y;
  if (!(w > 0 && h > 0) || !Number.isFinite(w + h)) return null;
  const k = Math.min(from.width / bw, 3000 / Math.max(w, h)), out = document.createElement("canvas");
  out.width = Math.max(1, Math.ceil(w * k));
  out.height = Math.max(1, Math.ceil(h * k));
  const g = out.getContext("2d");
  if (!g) return null;
  const cw = from.width / CELLS, ch = from.height / CELLS;
  const corner = (a: number, b: number, d: number): void => {
    const u = [a, b, d].map((i) => [(i % N) * cw, Math.floor(i / N) * ch] as const), v = [a, b, d].map((i) => [(pts[i]![0] - x) * k, (pts[i]![1] - y) * k] as const);
    const det = (u[1]![0] - u[0]![0]) * (u[2]![1] - u[0]![1]) - (u[2]![0] - u[0]![0]) * (u[1]![1] - u[0]![1]);
    const way = (i: 0 | 1): [number, number, number] => { const p = v[1]![i] - v[0]![i], q = v[2]![i] - v[0]![i], m = (p * (u[2]![1] - u[0]![1]) - q * (u[1]![1] - u[0]![1])) / det, n = (q * (u[1]![0] - u[0]![0]) - p * (u[2]![0] - u[0]![0])) / det; return [m, n, v[0]![i] - m * u[0]![0] - n * u[0]![1]]; };
    const [m11, m21, dx] = way(0), [m12, m22, dy] = way(1), cx = (v[0]![0] + v[1]![0] + v[2]![0]) / 3, cy = (v[0]![1] + v[1]![1] + v[2]![1]) / 3;
    g.save();
    g.beginPath();
    // (each piece a px wider than it is: no hairlines between them)
    v.forEach(([px, py], i) => { const l = Math.hypot(px - cx, py - cy) || 1; g[i ? "lineTo" : "moveTo"](px + (px - cx) / l, py + (py - cy) / l); });
    g.clip();
    g.setTransform(m11, m12, m21, m22, dx, dy);
    const sx = Math.max(0, u[0]![0] - 2), sy = Math.max(0, Math.min(u[0]![1], u[1]![1], u[2]![1]) - 2), lx = Math.max(0, Math.min(u[0]![0], u[1]![0], u[2]![0]) - 2);
    g.drawImage(from, Math.min(sx, lx), sy, Math.min(cw + 4, from.width - Math.min(sx, lx)), Math.min(ch + 4, from.height - sy), Math.min(sx, lx), sy, Math.min(cw + 4, from.width - Math.min(sx, lx)), Math.min(ch + 4, from.height - sy));
    g.restore();
  };
  for (let j = 0; j < CELLS; j++) for (let i = 0; i < CELLS; i++) { const p = j * N + i; corner(p, p + 1, p + N); corner(p + 1, p + N + 1, p + N); }
  return { picture: out, at: { x, y, w, h } };
}
