/**
 * Pressure curves: how hard the pen is pressed (0 to 1) becomes how much of a brush setting is used (0 to 1). A curve is a few points
 * from (0, y0) to (1, y1) with a smooth line through them, the shape a painter bends in the brush's panel. The default curve already feels right
 * for most pens: light touches stay light, full pressure is full.
 */
export type CurvePoint = readonly [x: number, y: number];
export type Curve = readonly CurvePoint[];

/** A soft start: a light touch gives a thin, pale line, a firm one the whole size. */
export const DEFAULT_CURVE: Curve = [[0, 0], [1 / 3, 1 / 3], [2 / 3, 2 / 3], [1, 1]]; // (straight: the pen's own pressure; bend it to taste)
/** As pressed (a straight line). */
export const LINEAR: Curve = [[0, 0], [1, 1]];

const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : Number.isFinite(v) ? v : 0);

/** A curve as given, made safe: two to eight points, x from 0 to 1 and growing, every value in 0 to 1. Null when it is not a curve. */
export function cleanCurve(raw: unknown): Curve | null {
  if (!Array.isArray(raw) || raw.length < 2 || raw.length > 8) return null;
  const pts: Array<[number, number]> = [];
  for (const p of raw) {
    if (!Array.isArray(p) || p.length !== 2 || typeof p[0] !== "number" || typeof p[1] !== "number" || !Number.isFinite(p[0]) || !Number.isFinite(p[1])) return null;
    pts.push([clamp01(p[0]), clamp01(p[1])]);
  }
  pts.sort((a, b) => a[0] - b[0]);
  pts[0]![0] = 0;
  pts[pts.length - 1]![0] = 1;
  for (let i = 1; i < pts.length; i++) if (pts[i]![0] <= pts[i - 1]![0] && i < pts.length - 1) pts[i]![0] = Math.min(1, pts[i - 1]![0] + 1e-3);
  return pts;
}

/**
 * The curve's value at `x`: a smooth line through its points (a natural cubic spline: no bend at the two ends), flat before the first
 * point and after the last, kept in 0 to 1. Read from 256 samples with straight lines between them, as brush settings are.
 */
export function curveAt(curve: Curve, x: number): number {
  const t = samplesOf(curve), v = clamp01(x) * (SAMPLES - 1), i = Math.min(SAMPLES - 2, Math.floor(v)), f = v - i;
  return t[i]! + (t[i + 1]! - t[i]!) * f;
}
const SAMPLES = 256;
const sampled = new WeakMap<Curve, Float32Array>();
function samplesOf(curve: Curve): Float32Array {
  let t = sampled.get(curve);
  if (t) return t;
  const at = spline(curve);
  t = new Float32Array(SAMPLES);
  for (let i = 0; i < SAMPLES; i++) t[i] = clamp01(at(i / (SAMPLES - 1)));
  sampled.set(curve, t);
  return t;
}
/** The natural cubic spline through the points (by x), as a function. */
export function spline(curve: Curve): (x: number) => number {
  const pts = [...curve].sort((a, b) => a[0] - b[0]), n = pts.length - 1;
  if (n < 1) return () => (pts[0] ? pts[0][1] : 0);
  const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]), h: number[] = [];
  for (let i = 0; i < n; i++) h.push(Math.max(1e-9, xs[i + 1]! - xs[i]!));
  // (the second derivatives: zero at both ends, the rest from a tridiagonal system)
  const m = new Array<number>(n + 1).fill(0);
  if (n > 1) {
    const a: number[] = [], b: number[] = [], c: number[] = [], d: number[] = [];
    for (let i = 1; i < n; i++) {
      a.push(h[i - 1]!);
      b.push(2 * (h[i - 1]! + h[i]!));
      c.push(h[i]!);
      d.push(6 * ((ys[i + 1]! - ys[i]!) / h[i]! - (ys[i]! - ys[i - 1]!) / h[i - 1]!));
    }
    for (let i = 1; i < b.length; i++) {
      const w = a[i]! / b[i - 1]!;
      b[i] = b[i]! - w * c[i - 1]!;
      d[i] = d[i]! - w * d[i - 1]!;
    }
    for (let i = b.length - 1; i >= 0; i--) m[i + 1] = (d[i]! - (i < b.length - 1 ? c[i]! * m[i + 2]! : 0)) / b[i]!;
  }
  return (x: number): number => {
    const t = Math.max(xs[0]!, Math.min(xs[n]!, x));
    let i = 0;
    while (i < n - 1 && t > xs[i + 1]!) i++;
    const hi = h[i]!, u = t - xs[i]!, w = xs[i + 1]! - t;
    return (m[i]! * w * w * w + m[i + 1]! * u * u * u) / (6 * hi) + (ys[i]! / hi - (m[i]! * hi) / 6) * w + (ys[i + 1]! / hi - (m[i + 1]! * hi) / 6) * u;
  };
}

/** A curve written as "x,y;x,y;" (the way brush files keep them), or null. */
export function parseCurve(text: string): Curve | null {
  const pts: Array<[number, number]> = [];
  for (const part of text.split(";")) {
    const [x, y] = part.split(",").map(Number);
    if (part.trim() && Number.isFinite(x) && Number.isFinite(y)) pts.push([clamp01(x!), clamp01(y!)]);
  }
  return pts.length >= 2 ? pts.sort((a, b) => a[0] - b[0]) : null;
}

/** A curve with one point moved (by its index), kept between its neighbours; the end points move only up and down. */
export function movePoint(curve: Curve, i: number, x: number, y: number): Curve {
  if (i < 0 || i >= curve.length) return curve;
  const out = curve.map((p) => [p[0], p[1]] as [number, number]);
  const lo = i === 0 ? 0 : out[i - 1]![0] + 0.01, hi = i === out.length - 1 ? 1 : out[i + 1]![0] - 0.01;
  out[i] = [i === 0 ? 0 : i === out.length - 1 ? 1 : Math.min(hi, Math.max(lo, x)), clamp01(y)];
  return out;
}
