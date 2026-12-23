/**
 * The spray engine's pure parts, as the original's: how its particles are spread (its distributions, each drawn from a density function
 * by its cumulative sum, KisSprayRandomDistributions) and how a particle is drawn into the dab (premultiplied RGBA, 0 to 1).
 */
import type { ParticleColour, SpraySettings } from "./brushes";
import { curveAt, parseCurve } from "./curve";
import { hsvAdjust } from "./hsv";

/** A particle's colour (0 to 1), its own alpha, and the opacity it is drawn at (both a random opacity's, as the original sets both). */
export interface Ink { rgb: [number, number, number]; a: number; paint: number }

/**
 * The Color options at a particle, as the original's: the colour under it taken from the layer (`under`, RGBA 0 to 255, when asked),
 * mixed with the background colour by the pressure, turned at random in hue, saturation and value, and a random opacity.
 */
export function tintInk(c: ParticleColour, ink: Ink, bg: readonly [number, number, number], pressure: number, rand: () => number, under: ArrayLike<number> | null): void {
  if (c.sample && under) {
    ink.rgb = [under[0]! / 255, under[1]! / 255, under[2]! / 255];
    ink.a = under[3]! / 255;
  }
  if (c.mixBackground) ink.rgb = [ink.rgb[0] * pressure + bg[0] * (1 - pressure), ink.rgb[1] * pressure + bg[1] * (1 - pressure), ink.rgb[2] * pressure + bg[2] * (1 - pressure)];
  if (c.randomHSV) hsvAdjust(ink.rgb, (c.hue / 180) * rand(), (c.saturation / 100) * rand(), (c.value / 100) * rand());
  if (c.randomOpacity) ink.a = ink.paint = rand();
}

/** A distribution: a value from a random number 0 to 1 (null: none, as the original's empty one, which paints nothing). */
export type Dist = (r: () => number) => number;

/**
 * A distribution with this density over [a, b], sampled at n points: the cumulative sum by trapezoids, then a random number found in it
 * and read between its samples. shortcut: the original also merges samples along straight runs (only fewer samples, the same spread).
 */
export function densityDist(n: number, a: number, b: number, f: (x: number) => number): Dist | null {
  if (n < 3) return (r) => a + (b - a) * r();
  const xs = new Float64Array(n), cdf = new Float64Array(n), step = (b - a) / (n - 1);
  let sum = 0, lastY = f(a);
  xs[0] = a;
  for (let i = 1; i < n; i++) {
    const x = a + step * i, y = f(x);
    sum += (step * (y + lastY)) / 2;
    xs[i] = x;
    cdf[i] = sum;
    lastY = y;
  }
  if (!(sum > 0)) return null;
  for (let i = 1; i < n; i++) cdf[i]! /= sum;
  cdf[n - 1] = 1;
  return (r) => {
    const u = r();
    // (the first sample past it, as the original's upper bound, then straight between the two)
    let lo = 0, hi = n - 1;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (cdf[mid]! > u) hi = mid;
      else lo = mid + 1;
    }
    const i = Math.max(1, lo), d = cdf[i]! - cdf[i - 1]!;
    return xs[i - 1]! + (d > 0 ? (u - cdf[i - 1]!) / d : 0) * (xs[i]! - xs[i - 1]!);
  };
}

/** The spray's two distributions: round the centre (0 to 1 of a turn) and out from it (a part of the radius). */
export function sprayDists(s: SpraySettings): { angular: Dist | null; radial: Dist | null } {
  const uniform: Dist = (r) => r();
  const curve = (text: string, repeat: number, polar: boolean): Dist | null => {
    const c = parseCurve(text) ?? [[0, 1], [1, 1]];
    // (as many samples as the original takes: by its points and its repeats)
    return densityDist(((c.length % 4) + 1) * 1000 * repeat, 0, 1, (x) => {
      const sx = x * repeat;
      return (polar ? 2 * x : 1) * curveAt(c, sx - Math.floor(sx));
    });
  };
  const angular = s.angular.type === "curve" ? curve(s.angular.curve, s.angular.repeat, false) : uniform;
  const rd = s.radial;
  let radial: Dist | null;
  if (rd.type === "uniform") radial = rd.centerBiased ? uniform : (r) => Math.sqrt(r());
  else if (rd.type === "gaussian") {
    const sd = Math.max(0.01, rd.std), c1 = 1 / (sd * Math.sqrt(2 * Math.PI)), c2 = 2 * sd * sd;
    radial = densityDist(1000, 0, sd * 5, (x) => (rd.centerBiased ? 1 : 2 * x) * c1 * Math.exp(-((x * x) / c2)));
  } else if (rd.type === "cluster") {
    const k = rd.cluster;
    if (k === 0) radial = densityDist(1000, 0, 1, (x) => 2 * x);
    else {
      const sigma = 1 / Math.abs(k), c1 = 2 * sigma * sigma;
      radial = k < 0
        ? densityDist(1000, 1 - Math.min(1, sigma * 4), 1, (x) => 2 * x * Math.exp(-((1 - x) * (1 - x)) / c1))
        : densityDist(1000, 0, Math.min(1, sigma * 4), (x) => 2 * x * Math.exp(-(x * x) / c1));
    }
  } else radial = curve(rd.curve, rd.repeat, true);
  return { angular, radial };
}

/** One pixel of the dab: blended over what is there (a filled shape), or put in its place (the original's pixel particles). */
export function dabPlot(dab: Float32Array, w: number, h: number, x: number, y: number, c: readonly [number, number, number], a: number, replace = false): void {
  if (x < 0 || y < 0 || x >= w || y >= h || (!replace && a <= 0)) return;
  const i = (y * w + x) * 4;
  if (replace) {
    dab[i] = c[0] * a;
    dab[i + 1] = c[1] * a;
    dab[i + 2] = c[2] * a;
    dab[i + 3] = a;
    return;
  }
  dab[i] = dab[i]! * (1 - a) + c[0] * a;
  dab[i + 1] = dab[i + 1]! * (1 - a) + c[1] * a;
  dab[i + 2] = dab[i + 2]! * (1 - a) + c[2] * a;
  dab[i + 3] = dab[i + 3]! * (1 - a) + a;
}

/**
 * A filled ellipse (radii `rx`, `ry`, turned by `angle`) or rectangle (`w` by `h`, turned), its edge smoothed as the original fills its
 * paths: each pixel covered by 4 × 4 samples.
 */
export function dabFill(dab: Float32Array, w: number, h: number, kind: "ellipse" | "rect", cx: number, cy: number, sx: number, sy: number, angle: number, c: readonly [number, number, number], a: number): void {
  const reach = Math.hypot(sx, sy) + 1, cos = Math.cos(angle), sin = Math.sin(angle);
  const x0 = Math.max(0, Math.floor(cx - reach)), x1 = Math.min(w - 1, Math.ceil(cx + reach)), y0 = Math.max(0, Math.floor(cy - reach)), y1 = Math.min(h - 1, Math.ceil(cy + reach));
  const inside = kind === "ellipse"
    ? (u: number, v: number): boolean => (sx > 0 && sy > 0 ? (u * u) / (sx * sx) + (v * v) / (sy * sy) <= 1 : false)
    : (u: number, v: number): boolean => Math.abs(u) <= sx / 2 && Math.abs(v) <= sy / 2;
  for (let y = y0; y <= y1; y++)
    for (let x = x0; x <= x1; x++) {
      let n = 0;
      for (let j = 0; j < 4; j++)
        for (let i = 0; i < 4; i++) {
          const dx = x + (i + 0.5) / 4 - cx, dy = y + (j + 0.5) / 4 - cy;
          if (inside(dx * cos + dy * sin, -dx * sin + dy * cos)) n++;
        }
      if (n) dabPlot(dab, w, h, x, y, c, (a * n) / 16);
    }
}
