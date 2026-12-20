/**
 * Pressure curves: how hard the pen is pressed (0 to 1) becomes how much of a brush setting is used (0 to 1). A curve is a few points
 * from (0, y0) to (1, y1), straight between them, the shape a painter bends in the brush's panel. The default curve already feels right
 * for most pens: light touches stay light, full pressure is full.
 */
export type CurvePoint = readonly [x: number, y: number];
export type Curve = readonly CurvePoint[];

/** A soft start: a light touch gives a thin, pale line, a firm one the whole size. */
export const DEFAULT_CURVE: Curve = [[0, 0], [1 / 3, 1 / 3], [2 / 3, 2 / 3], [1, 1]]; // (straight, as Krita's: the pen's own pressure; bend it to taste)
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

/** The curve's value at `x` (straight between its points). */
export function curveAt(curve: Curve, x: number): number {
  const t = clamp01(x);
  for (let i = 1; i < curve.length; i++) {
    const [x1, y1] = curve[i]!;
    if (t <= x1) {
      const [x0, y0] = curve[i - 1]!;
      return clamp01(x1 === x0 ? y1 : y0 + ((t - x0) / (x1 - x0)) * (y1 - y0));
    }
  }
  return clamp01(curve[curve.length - 1]![1]);
}

/** A curve with one point moved (by its index), kept between its neighbours; the end points move only up and down. */
export function movePoint(curve: Curve, i: number, x: number, y: number): Curve {
  if (i < 0 || i >= curve.length) return curve;
  const out = curve.map((p) => [p[0], p[1]] as [number, number]);
  const lo = i === 0 ? 0 : out[i - 1]![0] + 0.01, hi = i === out.length - 1 ? 1 : out[i + 1]![0] - 0.01;
  out[i] = [i === 0 ? 0 : i === out.length - 1 ? 1 : Math.min(hi, Math.max(lo, x)), clamp01(y)];
  return out;
}
