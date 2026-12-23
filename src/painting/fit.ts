/**
 * The Freehand Path tool's line made from the points drawn, as the original's: points along nearly straight runs dropped (Optimize, or
 * Straight's angle), and, for Curve, a chain of cubic curves fitted to the points within an error, split where they stray most
 * (the published least-squares fitting, with reparameterization by Newton's method).
 */
import type { BezierNode, Pt } from "./bezier";

const angleOf = (a: Pt, b: Pt): number => {
  let t = Math.atan2(b[1] - a[1], b[0] - a[0]);
  if (t < 0) t += 2 * Math.PI;
  return (t * 180) / Math.PI;
};
/** The points with each one dropped that turns the line by less than `combine` degrees. */
export function combinePoints(pts: readonly Pt[], combine: number): Pt[] {
  if (pts.length < 3) return pts.slice();
  const out: Pt[] = [pts[0]!, pts[1]!];
  let last = angleOf(out[0]!, out[1]!);
  for (let i = 2; i < pts.length; i++) {
    const a = angleOf(out[out.length - 1]!, pts[i]!);
    if (Math.abs(a - last) < combine) out.pop();
    out.push(pts[i]!);
    last = a;
  }
  return out;
}

const sub = (a: Pt, b: Pt): Pt => [a[0] - b[0], a[1] - b[1]];
const add = (a: Pt, b: Pt): Pt => [a[0] + b[0], a[1] + b[1]];
const mul = (a: Pt, s: number): Pt => [a[0] * s, a[1] * s];
const dot = (a: Pt, b: Pt): number => a[0] * b[0] + a[1] * b[1];
const dist = (a: Pt, b: Pt): number => Math.hypot(a[0] - b[0], a[1] - b[1]);
const unit = (a: Pt): Pt => {
  const l = Math.hypot(a[0], a[1]);
  return l ? [a[0] / l, a[1] / l] : a;
};
type Curve = [Pt, Pt, Pt, Pt];
const B = [(u: number) => (1 - u) ** 3, (u: number) => 3 * u * (1 - u) ** 2, (u: number) => 3 * u * u * (1 - u), (u: number) => u ** 3];
const at = (c: readonly Pt[], t: number): Pt => {
  // (de Casteljau, for any degree)
  let v = c.slice();
  while (v.length > 1) v = v.slice(1).map((p, i) => add(mul(v[i]!, 1 - t), mul(p, t)));
  return v[0]!;
};

function chord(pts: readonly Pt[], first: number, last: number): number[] {
  const u = [0];
  for (let i = first + 1; i <= last; i++) u.push(u[u.length - 1]! + dist(pts[i]!, pts[i - 1]!));
  const total = u[u.length - 1]! || 1e-12;
  return u.map((x) => x / total);
}
function generate(pts: readonly Pt[], first: number, last: number, u: readonly number[], t1: Pt, t2: Pt): Curve {
  const p0 = pts[first]!, p3 = pts[last]!;
  let c00 = 0, c01 = 0, c11 = 0, x0 = 0, x1 = 0;
  for (let i = 0; i < u.length; i++) {
    const a0 = mul(t1, B[1]!(u[i]!)), a1 = mul(t2, B[2]!(u[i]!));
    c00 += dot(a0, a0);
    c01 += dot(a0, a1);
    c11 += dot(a1, a1);
    const tmp = sub(pts[first + i]!, add(mul(p0, B[0]!(u[i]!) + B[1]!(u[i]!)), mul(p3, B[2]!(u[i]!) + B[3]!(u[i]!))));
    x0 += dot(a0, tmp);
    x1 += dot(a1, tmp);
  }
  let det = c00 * c11 - c01 * c01;
  if (Math.abs(det) < 1e-12) det = c00 * c11 * 10e-12 || 1e-12;
  const al = (x0 * c11 - x1 * c01) / det, ar = (c00 * x1 - c01 * x0) / det;
  if (al < 1e-6 || ar < 1e-6) {
    // (a poor fit: the handles a third of the way along, the usual fallback)
    const d = dist(p3, p0) / 3;
    return [p0, add(p0, mul(t1, d)), add(p3, mul(t2, d)), p3];
  }
  return [p0, add(p0, mul(t1, al)), add(p3, mul(t2, ar)), p3];
}
function maxError(pts: readonly Pt[], first: number, last: number, c: Curve, u: readonly number[]): { err: number; split: number } {
  let err = 0, split = Math.floor((last - first + 1) / 2);
  for (let i = first + 1; i < last; i++) {
    const d = dist(at(c, u[i - first]!), pts[i]!);
    if (d >= err) (err = d), (split = i);
  }
  return { err, split };
}
function newton(c: Curve, p: Pt, u: number): number {
  const q1: Pt[] = [0, 1, 2].map((i) => mul(sub(c[i + 1]!, c[i]!), 3)), q2: Pt[] = [0, 1].map((i) => mul(sub(q1[i + 1]!, q1[i]!), 2));
  const qu = at(c, u), q1u = at(q1, u), q2u = at(q2, u), d = sub(qu, p);
  const den = dot(q1u, q1u) + dot(d, q2u);
  return den ? u - dot(d, q1u) / den : u;
}
function fitCubic(pts: readonly Pt[], first: number, last: number, t1: Pt, t2: Pt, error: number, out: Curve[]): void {
  if (last - first + 1 === 2) {
    const d = dist(pts[last]!, pts[first]!) / 3;
    out.push([pts[first]!, add(pts[first]!, mul(t1, d)), add(pts[last]!, mul(t2, d)), pts[last]!]);
    return;
  }
  let u = chord(pts, first, last), c = generate(pts, first, last, u, t1, t2), m = maxError(pts, first, last, c, u);
  if (m.err < error) return void out.push(c);
  if (m.err < error * error) {
    for (let k = 0; k < 4; k++) {
      u = u.map((x, i) => newton(c, pts[first + i]!, x));
      c = generate(pts, first, last, u, t1, t2);
      m = maxError(pts, first, last, c, u);
      if (m.err < error) return void out.push(c);
    }
  }
  const s = Math.min(last - 1, Math.max(first + 1, m.split));
  const centre = unit(mul(add(sub(pts[s - 1]!, pts[s]!), sub(pts[s]!, pts[s + 1]!)), 0.5));
  fitCubic(pts, first, s, t1, centre, error, out);
  fitCubic(pts, s, last, mul(centre, -1), t2, error, out);
}
/** Curves fitted to the points within `error` px, as nodes with handles. */
export function fitCurve(pts: readonly Pt[], error: number): BezierNode[] {
  if (pts.length < 2) return [];
  const curves: Curve[] = [];
  fitCubic(pts, 0, pts.length - 1, unit(sub(pts[1]!, pts[0]!)), unit(sub(pts[pts.length - 2]!, pts[pts.length - 1]!)), error, curves);
  const nodes: BezierNode[] = [{ p: curves[0]![0], c2: curves[0]![1] }];
  for (const c of curves) {
    nodes[nodes.length - 1]!.c2 = c[1];
    nodes.push({ p: c[3], c1: c[2] });
  }
  return nodes;
}
