/**
 * The Filter menu's Adjust group: Auto Contrast, Burn, Dodge, Color Adjustment (curves), Cross-channel curves, Desaturate, HSV/HSL
 * Adjustment, Color Balance, Invert, Levels, Slope Offset Power (ASC-CDL) and Threshold, each ported from the original's own maths for
 * 8-bit sRGB RGBA: its 32-bit float colour maths and its float-to-8-bit rounding (add a half, cut), its 16-bit transfer tables and the way
 * its colour engine applies them, its cubic curves. All of them change each pixel on its own, so none reads round the box.
 */
import { type FilterDef, type FilterIO, type FilterValue, type FilterValues, bool, num, rgbOf, str, u16To8 } from "./filter-kit";
import type { Curve } from "./curve";
import type { PaintSetting } from "./tool-options";
import { nativeAdjust } from "./native-dab";
import { RGB_XYZ, from16to8, labInto, lightnessOf, rgb8OfLabInto, satWord } from "./lab";

const LAB = new Float64Array(3);

// ---- the original's number handling ------------------------------------------------------------------------------------------------

const f32 = Math.fround;
/** 8 bits to a 0..1 float, as the original's lookup table (v / 255 as a 32-bit float). */
const U8F = Float32Array.from({ length: 256 }, (_, i) => i / 255);
/** A 0..1 float to 8 bits, as the original's float-to-8-bit scaling: × 255 in float, kept in range, then a half added and cut. */
const f2u8 = (f: number): number => {
  const v = f32(f * 255);
  return Math.floor(f32((v < 0 ? 0 : v > 255 ? 255 : v) + 0.5));
};
/** The same from a double (its double variant). */
const d2u8 = (d: number): number => {
  const v = d * 255;
  return Math.floor((v < 0 ? 0 : v > 255 ? 255 : v) + 0.5);
};
const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);
/** The colour engine's look-up in a 16-bit table of `domain + 1` entries for a 16-bit input (fixed point, rounded linear mix). */
function lerp16(t: ArrayLike<number>, domain: number, v: number): number {
  if (v === 0xffff || domain === 0) return t[domain]!;
  let a = domain * v;
  a += Math.floor((a + 0x7fff) / 0xffff);
  const cell = a >>> 16, rest = a & 0xffff, y0 = t[cell]!, y1 = t[cell + 1]!;
  return (((((y1 - y0) * rest + 0x8000) >>> 0) >>> 16) + y0) & 0xffff;
}
/** The angle in 0..360, as the original's normalizeAngleDegrees. */
const normDeg = (a: number): number => {
  if (a < 0) a = 360 + (a % 360);
  return a >= 360 ? a % 360 : a;
};

/** Each pixel of the box in turn (the box's own pixels are already in `out`). */
function eachPixel(io: FilterIO, fn: (o: Uint8ClampedArray, i: number) => void): void {
  const o = io.out, n = io.w * io.h * 4;
  for (let i = 0; i < n; i += 4) fn(o, i);
}
/** Per-channel tables applied to the box (a null table leaves that channel). */
function applyTables(io: FilterIO, r: ArrayLike<number> | null, g: ArrayLike<number> | null, b: ArrayLike<number> | null, a: ArrayLike<number> | null = null): void {
  eachPixel(io, (o, i) => {
    if (r) o[i] = r[o[i]!]!;
    if (g) o[i + 1] = g[o[i + 1]!]!;
    if (b) o[i + 2] = b[o[i + 2]!]!;
    if (a) o[i + 3] = a[o[i + 3]!]!;
  });
}
const tableOf = (fn: (v: number) => number): Uint8Array => Uint8Array.from({ length: 256 }, (_, v) => fn(v));

/** The luma coefficients the original reads off the profile: each colorant's Y over their sum. */
const LUMA_SUM = RGB_XYZ[1][0] + RGB_XYZ[1][1] + RGB_XYZ[1][2];
export const LUMA: readonly [number, number, number] = [RGB_XYZ[1][0] / LUMA_SUM, RGB_XYZ[1][1] / LUMA_SUM, RGB_XYZ[1][2] / LUMA_SUM];

/**
 * The original's "brightness/contrast" colour change (Levels' lightness, Color Adjustment's Lightness, Auto Contrast): each pixel to
 * L*a*b*, its L* through a 256-entry 16-bit table, back to sRGB; alpha kept. Done here in exact maths where the colour engine uses its own
 * precomputed grid, so a channel can differ from the original's by about one level.
 */
function applyLightness(io: FilterIO, transfer: ArrayLike<number>): void {
  // (a small cache of colours already done: a painting repeats its colours a lot)
  const keys = new Int32Array(1 << 16).fill(-1), vals = new Int32Array(1 << 16);
  eachPixel(io, (o, i) => {
    const key = (o[i]! << 16) | (o[i + 1]! << 8) | o[i + 2]!, slot = (key ^ (key >>> 11)) & 0xffff;
    if (keys[slot] === key) {
      const c = vals[slot]!;
      o[i] = c >>> 16, o[i + 1] = (c >>> 8) & 255, o[i + 2] = c & 255;
      return;
    }
    labInto(o[i]!, o[i + 1]!, o[i + 2]!, LAB, 0);
    rgb8OfLabInto((lerp16(transfer, 255, satWord((LAB[0]! / 100) * 65535)) / 65535) * 100, LAB[1]!, LAB[2]!, o, i);
    keys[slot] = key, vals[slot] = (o[i]! << 16) | (o[i + 1]! << 8) | o[i + 2]!;
  });
}

// ---- the original's colour model conversions (its RGB to HSV, HSL, HCI, HCY, YUV and back) -----------------------------------------

const EPS6 = 1e-6, UNDEF = -1;
const T3 = new Float64Array(3);
function rgbToHsv(r: number, g: number, b: number): Float64Array {
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  const s = max > EPS6 ? (max - min) / max : 0;
  let h = UNDEF;
  if (s >= EPS6) {
    const d = max - min;
    h = (r === max ? (g - b) / d : g === max ? 2 + (b - r) / d : 4 + (r - g) / d) * 60;
    if (h < 0) h += 360;
  }
  T3[0] = h, T3[1] = s, T3[2] = max;
  return T3;
}
function hsvToRgb(h: number, s: number, v: number): Float64Array {
  if (s < EPS6 || h === UNDEF) T3[0] = T3[1] = T3[2] = v;
  else {
    if (h > 360 - EPS6) h -= 360;
    h /= 60;
    const i = Math.floor(h), f = h - i, p = v * (1 - s), q = v * (1 - s * f), t = v * (1 - s * (1 - f));
    const rgb = [[v, t, p], [q, v, p], [p, v, t], [p, q, v], [t, p, v], [v, p, q]][i];
    if (rgb) T3[0] = rgb[0]!, T3[1] = rgb[1]!, T3[2] = rgb[2]!;
  }
  return T3;
}
function rgbToHsl(r: number, g: number, b: number): Float64Array {
  const v = Math.max(r, g, b), m = Math.min(r, g, b), l = (m + v) / 2;
  T3[2] = l;
  if (l <= 0) return (T3[0] = UNDEF), (T3[1] = 0), T3;
  const vm = v - m;
  if (!(vm > 0)) return (T3[0] = UNDEF), (T3[1] = vm), T3;
  T3[1] = vm / (l <= 0.5 ? v + m : 2 - v - m);
  const r2 = (v - r) / vm, g2 = (v - g) / vm, b2 = (v - b) / vm;
  const h = r === v ? (g === m ? 5 + b2 : 1 - g2) : g === v ? (b === m ? 1 + r2 : 3 - b2) : r === m ? 3 + g2 : 5 - r2;
  T3[0] = (h * 60) % 360;
  return T3;
}
function hslToRgb(h: number, sl: number, l: number): Float64Array {
  const v = l <= 0.5 ? l * (1 + sl) : l + sl - l * sl;
  if (v <= 0) T3[0] = T3[1] = T3[2] = 0;
  else {
    const m = l + l - v, sv = (v - m) / v;
    h = (h % 360) / 60;
    const sextant = Math.trunc(h), vsf = v * sv * (h - sextant), mid1 = m + vsf, mid2 = v - vsf;
    const rgb = [[v, mid1, m], [mid2, v, m], [m, v, mid1], [m, mid2, v], [mid1, m, v], [v, m, mid2]][sextant];
    if (rgb) T3[0] = rgb[0]!, T3[1] = rgb[1]!, T3[2] = rgb[2]!;
  }
  return T3;
}
/** The hue sextant's colour of chroma `c` (shared by HCI and HCY back to RGB). */
function sextantRgb(hue: number, c: number): void {
  const x = (1 - Math.abs(((hue * 6) % 2) - 1)) * c;
  const rgb = [[c, x, 0], [x, c, 0], [0, c, x], [0, x, c], [x, 0, c], [c, 0, x]][Math.trunc(hue * 6)] ?? [0, 0, 0];
  T3[0] = rgb[0]!, T3[1] = rgb[1]!, T3[2] = rgb[2]!;
}
function hueOf(r: number, g: number, b: number, min: number, max: number, chroma: number): number {
  if (chroma === 0) return 0;
  const h = max === r ? (g - b) / chroma + (min === b ? 0 : 6) : max === g ? (b - r) / chroma + 2 : (r - g) / chroma + 4;
  return h / 6;
}
function rgbToHci(r: number, g: number, b: number): Float64Array {
  const min = Math.min(r, g, b), max = Math.max(r, g, b), i = (r + g + b) / 3, chroma = max - min;
  T3[0] = hueOf(r, g, b, min, max, chroma), T3[1] = chroma === 0 ? 0 : 1 - min / i, T3[2] = i;
  return T3;
}
function hciToRgb(h: number, c: number, i: number): Float64Array {
  const intensity = i < 0 ? 0 : i, hue = h > 1 || h < 0 ? h % 1 : h;
  sextantRgb(hue, c < 0 ? 0 : c);
  const m = intensity - (T3[0]! + T3[1]! + T3[2]!) / 3;
  T3[0]! += m, T3[1]! += m, T3[2]! += m;
  return T3;
}
function rgbToHcy(r: number, g: number, b: number, R: number, G: number, B: number): Float64Array {
  const min = Math.min(r, g, b), max = Math.max(r, g, b), chroma = max - min, luma = R * r + G * g + B * b;
  const h = hueOf(r, g, b, min, max, chroma);
  T3[0] = h < 0 ? 0 : h > 1 ? 1 : h, T3[1] = chroma < 0 ? 0 : chroma, T3[2] = luma < 0 ? 0 : luma;
  return T3;
}
function hcyToRgb(h: number, c: number, y: number, R: number, G: number, B: number): Float64Array {
  sextantRgb(h > 1 || h < 0 ? ((h * 2) % 2) / 2 : h, c);
  const m = y - (R * T3[0]! + B * T3[2]! + G * T3[1]!);
  T3[0]! += m, T3[1]! += m, T3[2]! += m;
  return T3;
}

// ---- the original's curves: points, its text form, its cubic spline and its 16-bit transfer table ---------------------------------

/** Whether a curve point is a corner (the curve may bend sharply there): such a point carries `true` after its x and y. */
const isCorner = (p: readonly number[]): boolean => (p as readonly unknown[])[2] === true;

/** The identity curve, as the original writes it. */
export const CURVE_IDENTITY = "0,0;1,1;";
/** A flat curve at one half (no change), Cross-channel's default. */
export const CURVE_HALF = "0,0.5;1,0.5;";

/** A curve's points from the original's text ("x,y;x,y,is_corner;…"), in its order; anything unreadable gives the identity, as the
 *  original. A corner point carries `true` as a third element (kept by curveText, used by curveValue). */
export function parseCurve(text: string): Array<[number, number]> {
  const id: Array<[number, number]> = [[0, 0], [1, 1]];
  if (!text) return id;
  const pts: Array<[number, number]> = [];
  for (const entry of text.split(";")) {
    if (!entry) continue;
    const f = entry.split(",").filter((s) => s !== "");
    const x = Number(f[0]), y = Number(f[1]);
    if (f.length < 2 || f[0]!.trim() === "" || f[1]!.trim() === "" || !Number.isFinite(x) || !Number.isFinite(y)) return id;
    pts.push((f.slice(2).includes("is_corner") ? [x, y, true] : [x, y]) as [number, number]);
  }
  return pts.length ? pts : id;
}

/** A number as the original writes it in a curve (shortest of 6 significant digits, as %g). */
function gNum(v: number): string {
  if (v === 0) return "0";
  const [m, e] = v.toExponential(5).split("e") as [string, string];
  const exp = Number(e);
  const strip = (s: string): string => (s.includes(".") ? s.replace(/0+$/, "").replace(/\.$/, "") : s);
  if (exp < -4 || exp >= 6) return `${strip(m)}e${exp < 0 ? "-" : "+"}${String(Math.abs(exp)).padStart(2, "0")}`;
  return strip(v.toFixed(Math.max(0, 5 - exp)));
}
/** A curve's points as the original's text. */
export function curveText(points: Curve): string {
  return points.map((p) => `${gNum(p[0])},${gNum(p[1])}${isCorner(p) ? ",is_corner" : ""};`).join("");
}

interface Spline {
  xs: Float64Array;
  c: Float64Array;
  x0: number;
  x1: number;
}
/** The original's spline through the points: one cubic per interval (a·x³ + b·x² + c·x + d), matching values at the knots, no bend at
 *  the ends, and matching slope and bend at each inner knot (or no bend on either side of a corner), solved together. */
function splineOf(points: Curve): Spline {
  const n = points.length, xs = Float64Array.from(points, (p) => p[0]);
  const s: Spline = { xs, c: new Float64Array(Math.max(1, n - 1) * 4), x0: points[0]![0], x1: points[n - 1]![0] };
  if (n === 1) return (s.c[3] = points[0]![1]), s;
  if (n === 2) {
    const k = (points[1]![1] - points[0]![1]) / (points[1]![0] - points[0]![0]);
    return (s.c[2] = k), (s.c[3] = points[0]![1] - k * points[0]![0]), s;
  }
  const N = (n - 1) * 4, A = new Float64Array(N * N), rhs = new Float64Array(N);
  let row = 0;
  const set = (col: number, v: number): void => void (A[row * N + col] = v);
  for (let i = 0; i < n - 1; i++) {
    for (const p of [points[i]!, points[i + 1]!]) {
      const x = p[0];
      set(i * 4, x * x * x), set(i * 4 + 1, x * x), set(i * 4 + 2, x), set(i * 4 + 3, 1);
      rhs[row++] = p[1];
    }
  }
  set(0, 6 * points[0]![0]), set(1, 2), row++;
  set(N - 4, 6 * points[n - 1]![0]), set(N - 3, 2), row++;
  for (let i = 1; i < n - 1; i++) {
    const x = points[i]![0], col = i * 4;
    if (isCorner(points[i]!)) {
      set(col - 4, 6 * x), set(col - 3, 2), row++;
      set(col, 6 * x), set(col + 1, 2), row++;
    } else {
      set(col - 4, 3 * x * x), set(col - 3, 2 * x), set(col - 2, 1), set(col, -3 * x * x), set(col + 1, -2 * x), set(col + 2, -1), row++;
      set(col - 4, 6 * x), set(col - 3, 2), set(col, -6 * x), set(col + 1, -2), row++;
    }
  }
  // (Gaussian elimination with partial pivoting; a singular system, from two points at one x, leaves those terms at zero)
  for (let k = 0; k < N; k++) {
    let p = k;
    for (let r = k + 1; r < N; r++) if (Math.abs(A[r * N + k]!) > Math.abs(A[p * N + k]!)) p = r;
    if (A[p * N + k] === 0) continue;
    if (p !== k) {
      for (let j = 0; j < N; j++) [A[k * N + j], A[p * N + j]] = [A[p * N + j]!, A[k * N + j]!];
      [rhs[k], rhs[p]] = [rhs[p]!, rhs[k]!];
    }
    for (let r = k + 1; r < N; r++) {
      const f = A[r * N + k]! / A[k * N + k]!;
      if (f === 0) continue;
      for (let j = k; j < N; j++) A[r * N + j]! -= f * A[k * N + j]!;
      rhs[r]! -= f * rhs[k]!;
    }
  }
  for (let k = N - 1; k >= 0; k--) {
    let t = rhs[k]!;
    for (let j = k + 1; j < N; j++) t -= A[k * N + j]! * s.c[j]!;
    s.c[k] = A[k * N + k] ? t / A[k * N + k]! : 0;
  }
  return s;
}
function splineAt(s: Spline, x: number): number {
  const last = s.c.length / 4 - 1;
  let i = 0;
  while (i < last && !(x < s.xs[i + 1]!)) i++;
  const c = s.c;
  return c[i * 4]! * x * x * x + c[i * 4 + 1]! * x * x + c[i * 4 + 2]! * x + c[i * 4 + 3]!;
}
/** The curve's value at `x` (0..1 to 0..1), as the original evaluates it: x kept between the first and last points, y kept in 0..1. */
export function curveValue(points: Curve, x: number): number {
  return curveValueOf(splineOf(points), x);
}
function curveValueOf(s: Spline, x: number): number {
  const y = splineAt(s, x < s.x0 ? s.x0 : x > s.x1 ? s.x1 : x);
  return y < 0 ? 0 : y > 1 ? 1 : y;
}
/** The original's 256-entry 16-bit table of a curve (each entry cut, not rounded, as the original's). */
const transferCache = new Map<string, Uint16Array>();
export function curveTransfer(text: string): Uint16Array {
  let t = transferCache.get(text);
  if (t) return t;
  const s = splineOf(parseCurve(text)), step = 1 / 255;
  t = Uint16Array.from({ length: 256 }, (_, i) => Math.min(65535, Math.max(0, Math.trunc(curveValueOf(s, i * step) * 65535))));
  if (transferCache.size > 64) transferCache.clear();
  transferCache.set(text, t);
  return t;
}
const fuzzyEq = (a: number, b: number): boolean => Math.abs(a - b) * 1e12 <= Math.min(Math.abs(a), Math.abs(b));
/** Whether the curve leaves everything as it is (the original's test). */
export function curveIsIdentity(points: Curve): boolean {
  const f = points[0]!, l = points[points.length - 1]!;
  if (f[0] !== 0 || f[1] !== 0 || l[0] !== 1 || l[1] !== 1) return false;
  for (let i = 1; i < points.length - 1; i++) if (!fuzzyEq(points[i]![0], points[i]![1])) return false;
  return true;
}
/** Whether every point of the curve is at height `c`. */
export const curveIsConstant = (points: Curve, c: number): boolean => points.every((p) => fuzzyEq(c, p[1]));

// ---- the original's per-channel tables for 8-bit RGBA, as its colour engine applies them ----------------------------------------

/** The colour engine's 8-bit table from a 256-entry 16-bit transfer: sampled at 4096 points as floats, read back at each 8-bit value.
 *  Also whether those 4096 samples are a straight line within 15/65535 (then the engine applies nothing). */
function engineTable(t: ArrayLike<number>): { lut: Uint8Array; linear: boolean } {
  const g = new Uint16Array(4096);
  let linear = true;
  for (let i = 0; i < 4096; i++) {
    const v = f32(i / 4095);
    g[i] = satWord(f32(lerp16(t, 255, satWord(v * 65535)) / 65535) * 65535);
    if (Math.abs(g[i]! - satWord((i * 65535) / 4095)) > 0x0f) linear = false;
  }
  return { lut: tableOf((j) => from16to8(lerp16(g, 4095, j * 257))), linear };
}
/** Alpha through a 16-bit transfer, as the engine's float alpha path. */
const alphaTable = (t: ArrayLike<number>): Uint8Array => tableOf((a) => d2u8(f32(lerp16(t, 255, satWord(f32(a / 255) * 65535)) / 65535)));

/** The virtual channels the original lists for 8-bit RGB, in its order (all colours, the real channels in display order, then hue,
 *  saturation and lightness): ids and names. */
export const CURVE_CHANNELS: readonly (readonly [id: string, label: string])[] = [
  ["rgb", "RGB"], ["red", "Red"], ["green", "Green"], ["blue", "Blue"], ["alpha", "Alpha"], ["hue", "Hue"], ["saturation", "Saturation"], ["lightness", "Lightness"],
];
const CH_ALL = 0, CH_ALPHA = 4, CH_HUE = 5, CH_SAT = 6, CH_LIGHT = 7;

/** The original's channel ids for its HSV curve change (the real channels by their place in a pixel stored blue, green, red, alpha). */
const HC_B = 0, HC_G = 1, HC_R = 2, HC_A = 3, HC_ALL = 4, HC_H = 5, HC_S = 6, HC_V = 7;
/** The HSV curve change's channel for each virtual channel. */
const HSV_CH = [HC_ALL, HC_R, HC_G, HC_B, HC_A, HC_H, HC_S, HC_V] as const;

/**
 * The original's HSV curve change: per pixel, the driver channel's value (RGB, alpha, or HSV hue / saturation / value) looked up in the
 * 16-bit curve; then either set as the channel's value, or (relative) added to it as −1..1.
 */
function applyHsvCurve(io: FilterIO, curve: ArrayLike<number>, channel: number, driver: number, relative: boolean): void {
  const max = curve.length - 1, comp = new Float64Array(8), drv = relative ? driver : channel, inv16 = f32(1 / 0xffff);
  const look = (x: number): number => {
    if (max < 2) return x;
    if (x < 0) return curve[0]!;
    const l = f32(x * max);
    let base = Math.floor(l), off = f32(l - base);
    if (base >= max) (base = max - 1), (off = 1);
    return f32(f32((1 - off) * curve[base]!) + f32(off * curve[base + 1]!));
  };
  eachPixel(io, (o, i) => {
    comp[HC_R] = U8F[o[i]!]!, comp[HC_G] = U8F[o[i + 1]!]!, comp[HC_B] = U8F[o[i + 2]!]!, comp[HC_A] = U8F[o[i + 3]!]!;
    const hsv = rgbToHsv(comp[HC_R]!, comp[HC_G]!, comp[HC_B]!);
    comp[HC_H] = f32(hsv[0]! / 360), comp[HC_S] = hsv[1]!, comp[HC_V] = hsv[2]!;
    let adj = f32(look(comp[drv]!) * inv16);
    if (relative) {
      adj = f32(2 * adj - 1);
      if (channel === HC_ALL) comp[HC_R]! += adj, comp[HC_G]! += adj, comp[HC_B]! += adj;
      else comp[channel]! += adj;
    } else if (channel === HC_ALL) comp[HC_R] = comp[HC_G] = comp[HC_B] = adj;
    else comp[channel] = adj;
    let h = comp[HC_H]! * 360;
    if (h > 360) h -= 360;
    if (h < 0) h += 360;
    if (channel >= HC_H) {
      const rgb = hsvToRgb(h, comp[HC_S]!, comp[HC_V]!);
      comp[HC_R] = rgb[0]!, comp[HC_G] = rgb[1]!, comp[HC_B] = rgb[2]!;
    }
    o[i] = f2u8(clamp01(comp[HC_R]!)), o[i + 1] = f2u8(clamp01(comp[HC_G]!)), o[i + 2] = f2u8(clamp01(comp[HC_B]!)), o[i + 3] = f2u8(clamp01(comp[HC_A]!));
  });
}

/**
 * The original's per-channel change from one 16-bit transfer per virtual channel (Color Adjustment, Levels' channels): the real channels
 * through the colour engine's tables, then the all-colours curve on red, green and blue, then hue, then saturation, then lightness.
 * Channels whose curve leaves everything alone are skipped, as the original's.
 */
function applyPerChannel(io: FilterIO, transfers: readonly ArrayLike<number>[], identity: readonly boolean[]): void {
  if (!identity[1] || !identity[2] || !identity[3] || !identity[CH_ALPHA]) {
    const r = engineTable(transfers[1]!), g = engineTable(transfers[2]!), b = engineTable(transfers[3]!);
    const lin = r.linear && g.linear && b.linear;
    applyTables(io, lin ? null : r.lut, lin ? null : g.lut, lin ? null : b.lut, alphaTable(transfers[CH_ALPHA]!));
  }
  if (!identity[CH_ALL]) {
    const t = engineTable(transfers[CH_ALL]!);
    if (!t.linear) applyTables(io, t.lut, t.lut, t.lut);
  }
  if (!identity[CH_HUE]) applyHsvCurve(io, transfers[CH_HUE]!, HC_H, HC_H, false);
  if (!identity[CH_SAT]) applyHsvCurve(io, transfers[CH_SAT]!, HC_S, HC_S, false);
  if (!identity[CH_LIGHT]) applyLightness(io, transfers[CH_LIGHT]!);
}

const keys = (prefix: string): string[] => CURVE_CHANNELS.map((_, i) => `${prefix}${i}`);
const CURVE_KEYS = keys("curve"), DRIVER_KEYS = keys("driver");

// ---- the filters ---------------------------------------------------------------------------------------------------------------

/** Auto Contrast: stretches the layer's lightness so its darkest and lightest half percent reach black and white (the original's L*
 *  histogram of the area, its 0.5% cut at each end, its 16-bit ramp through the lightness change). */
function autoContrast(io: FilterIO): void {
  const bins = new Uint32Array(256);
  let count = 0;
  eachPixel(io, (o, i) => {
    if (o[i + 3] === 0) return;
    bins[u16To8(satWord(lightnessOf(o[i]!, o[i + 1]!, o[i + 2]!) * 655.35))]!++;
    count++;
  });
  // (with nothing to count, the original's minimum and maximum are both 0)
  let lo = 0, hi = 0;
  const cut = Math.trunc(0.005 * count);
  for (let b = 0, sum = 0; b < 256; b++) if ((sum += bins[b]!) > cut) { lo = b; break; }
  for (let b = 255, sum = 0; b > 0; b--) if ((sum += bins[b]!) > cut) { hi = b; break; }
  const diff = hi - lo, t = new Uint16Array(256).fill(0xffff);
  if (diff !== 0) {
    for (let i = 0; i < lo; i++) t[i] = 0;
    for (let i = lo; i < hi; i++) t[i] = Math.max(0, Math.min(0xffff, Math.trunc((0xffff * (i - lo)) / diff)));
    for (let i = hi; i < 256; i++) t[i] = 0xffff;
  }
  applyLightness(io, t);
}

const DODGE_BURN_ROWS: readonly PaintSetting[] = [
  { k: "type", t: "choice", label: "Mode", opts: [["0", "Shadows"], ["1", "Midtones"], ["2", "Highlights"]], def: "1" },
  { k: "exposure", t: "range", label: "Exposure", min: 0, max: 99, step: 1, def: 50, usual: [0, 99] },
];
/** Dodge and Burn: lighten or darken the shadows, midtones or highlights of every channel by the exposure (the original's six formulas,
 *  in 32-bit floats; applied as a table per channel). */
function dodgeBurn(dodge: boolean) {
  return (io: FilterIO): void => {
    const e = f32(num(io.v, "exposure") / 100), type = Math.trunc(num(io.v, "type"));
    let fn: (v: number) => number;
    if (type === 2) {
      const k = f32(dodge ? 1 + e * 0.33333 : 1 - e * 0.33333);
      fn = (v) => f32(k * v);
    } else if (type === 0) {
      const k = f32(e * 0.333333);
      fn = dodge ? (v) => f32(f32(k + v) - f32(k * v)) : (v) => (v < k ? 0 : f32(f32(v - k) / f32(1 - k)));
    } else {
      const k = f32(dodge ? 1 / (1 + e) : 1 + e * 0.333333);
      fn = (v) => f32(Math.pow(v, k));
    }
    const lut = tableOf((v) => f2u8(fn(U8F[v]!)));
    applyTables(io, lut, lut, lut);
  };
}

/** Desaturate: grey from each pixel by one of six methods (the original's lightness, two luminosity weightings, average, min, max). */
function desaturate(io: FilterIO): void {
  const type = Math.trunc(num(io.v, "type"));
  eachPixel(io, (o, i) => {
    const r = U8F[o[i]!]!, g = U8F[o[i + 1]!]!, b = U8F[o[i + 2]!]!;
    const grey =
      type === 0 ? f32((Math.max(r, g, b) + Math.min(r, g, b)) / 2)
      : type === 1 ? f32(r * 0.2126 + g * 0.7152 + b * 0.0722)
      : type === 2 ? f32(r * 0.299 + g * 0.587 + b * 0.114)
      : type === 3 ? f32((r + g + b) / 3)
      : type === 4 ? Math.min(r, g, b)
      : type === 5 ? Math.max(r, g, b)
      : 0;
    o[i] = o[i + 1] = o[i + 2] = f2u8(grey);
  });
}

// HSV/HSL Adjustment: hue, saturation and value / lightness / intensity / luma (or YUV's chroma and luma) moved, or a colour laid over
// the lightness (Colorize); the original's current maths and its legacy maths (compatibility mode).
const HSV_TYPES: readonly (readonly [string, string])[] = [["0", "Hue/Saturation/Value"], ["1", "Hue/Saturation/Lightness"], ["2", "Hue/Saturation/Intensity"], ["3", "Hue/Saturation/Luma"], ["4", "Blue Chroma/Red Chroma/Luma"]];
// The sliders of each type, as the original's slider sets, and each slider's range with Colorize and without (its slider table).
type HsvSlider = "h" | "s" | "v" | "l" | "i" | "y" | "yb" | "gr" | "ly";
const HSV_SETS: readonly (readonly [HsvSlider, HsvSlider, HsvSlider])[] = [["h", "s", "v"], ["h", "s", "l"], ["h", "s", "i"], ["h", "s", "y"], ["yb", "gr", "ly"]];
const HSV_RANGE: Record<HsvSlider, { label: string; on: [number, number]; off: [number, number] }> = {
  h: { label: "Hue", on: [0, 360], off: [-180, 180] }, s: { label: "Saturation", on: [0, 100], off: [-100, 100] },
  v: { label: "Value", on: [-100, 100], off: [-100, 100] }, l: { label: "Lightness", on: [-100, 100], off: [-100, 100] },
  i: { label: "Intensity", on: [-100, 100], off: [-100, 100] }, y: { label: "Luma", on: [-100, 100], off: [-100, 100] },
  yb: { label: "Yellow-Blue", on: [0, 100], off: [-100, 100] }, gr: { label: "Green-Red", on: [0, 100], off: [-100, 100] }, ly: { label: "Luma", on: [-100, 100], off: [-100, 100] },
};
/** The key a slider keeps its value under (Yellow-Blue and Green-Red their own, every brightness `v`). */
const hsvKey = (t: HsvSlider): string => (t === "h" || t === "s" || t === "yb" || t === "gr" ? t : "v");
const hsvType = (v: FilterValues): number => Math.max(0, Math.min(4, Math.trunc(num(v, "type"))));
const hsvRange = (t: HsvSlider, colorize: boolean): [number, number] => (colorize ? HSV_RANGE[t].on : HSV_RANGE[t].off);
const HSV_ROWS: readonly PaintSetting[] = [
  { k: "type", t: "choice", label: "Type", opts: HSV_TYPES, def: "1", dropdown: true },
  // (a row per slider, type and Colorize: each shown where its range is the one in use)
  ...HSV_SETS.flatMap((set, type) => set.flatMap((t) => [false, true].map((c): PaintSetting => {
    const [min, max] = hsvRange(t, c);
    return { k: hsvKey(t), t: "range", label: HSV_RANGE[t].label, min, max, step: 1, def: 0, usual: [min, max], when: ["hsvView", `${type}${c ? "c" : "r"}`] };
  }))),
  { k: "colorize", t: "toggle", label: "Colourize", def: false },
  { k: "compatibilityMode", t: "toggle", label: "Legacy mode", def: false, when: ["hsvView", "0r", "1r", "2r", "3r"] },
];
/** A slider's value as the original's filter reads it (scale): over its range's top. */
const hsvScale = (t: HsvSlider, colorize: boolean, x: number): number => {
  const [min, max] = hsvRange(t, colorize);
  return Math.max(min, Math.min(max, x)) / max;
};
const hsvNorm = (t: HsvSlider, colorize: boolean, x: number): number => {
  const [min, max] = hsvRange(t, colorize);
  return (x - min) / (max - min);
};
/** Colorize switched: each slider's value moved into its new range at the same place along it, cut to a whole number, as the original. */
function hsvFollow(k: string, v: FilterValues, before: FilterValue | undefined): void {
  if (k !== "colorize" || Boolean(before) === bool(v, "colorize")) return;
  const now = bool(v, "colorize");
  for (const t of HSV_SETS[hsvType(v)]!) {
    const key = hsvKey(t), [min, max] = hsvRange(t, now);
    v[key] = Math.max(min, Math.min(max, Math.trunc(min + hsvNorm(t, !now, num(v, key)) * (max - min))));
  }
}
const yuvRgb = (y: number, cb: number, cr: number): number[] => {
  const R = 0.299, G = 0.587, B = 0.114, u = cb - 0.5, w = cr - 0.5;
  return [y + w * ((1 - R) / 0.5), y - u * ((B * (1 - B)) / (0.5 * G)) - w * ((R * (1 - R)) / (0.5 * G)), y + u * ((1 - B) / 0.5)].map((c) => Math.max(0, Math.min(1, c)));
};
/** The colours along one of HSV Adjustment's sliders, as the original's coloured sliders: the slider's colours from the others' places. */
function hsvTrack(k: string, v: FilterValues): string | undefined {
  const type = hsvType(v), colorize = bool(v, "colorize"), set = HSV_SETS[type]!, at = set.findIndex((t) => hsvKey(t) === k);
  if (at < 0) return undefined;
  let [nh, ns, nv] = set.map((t) => hsvNorm(t, colorize, num(v, hsvKey(t)))) as [number, number, number];
  let t: HsvSlider = set[at]!;
  if (!colorize) {
    if (t === "h") nh = (nh + 0.5) % 1;
    else if (t === "gr" || t === "yb") nh = ns = nv = 0.5;
    else (nh = 0), (ns = 0), (nv = 1), t === "ly" && (t = "y");
  }
  const css = (rgb: ArrayLike<number>): string => `rgb(${Math.round(rgb[0]! * 255)} ${Math.round(rgb[1]! * 255)} ${Math.round(rgb[2]! * 255)})`;
  if (t === "gr" || t === "yb" || t === "ly") {
    const [a, b] = t === "gr" ? [yuvRgb(nv, nh, 0), yuvRgb(nv, nh, 1)] : t === "yb" ? [yuvRgb(nv, 0, ns), yuvRgb(nv, 1, ns)] : [yuvRgb(0, nh, ns), yuvRgb(1, nh, ns)];
    return `linear-gradient(to right, ${css(a)}, ${css(b)})`;
  }
  // (each mixed in its own model, as the original's slider: hue all the way round; Colorize's saturation in the type's model)
  const mode = t === "h" || t === "v" ? "hsv" : t === "l" ? "hsl" : t === "y" ? "hsy" : t === "i" ? "hsi" : colorize ? ["hsv", "hsl", "hsi", "hsy"][type]! : "hsv";
  if (t === "h" && colorize) nh = 0;
  const [from, to] = t === "h" ? [[nh, 1, 1], [nh + 1, 1, 1]] : t === "s" ? [[nh, 0, nv], [nh, 1, nv]] : [[nh, ns, 0], [nh, ns, 1]];
  const stops: string[] = [];
  for (let i = 0; i <= 12; i++) {
    const f = i / 12, h = (from[0]! + f * (to[0]! - from[0]!)) % 1, sa = from[1]! + f * (to[1]! - from[1]!), va = from[2]! + f * (to[2]! - from[2]!);
    stops.push(css(mode === "hsl" ? hslToRgb(h * 360, sa, va) : mode === "hsy" ? hcyToRgb(h, sa, va, 0.299, 0.587, 0.114) : mode === "hsi" ? hciToRgb(h, sa, va) : hsvToRgb(h * 360, sa, va)));
  }
  return `linear-gradient(to right, ${stops.join(", ")})`;
}
type Policy = { has(v: number): boolean; value(r: number, g: number, b: number, m: number, M: number): number; fix(c: number, v: number): number; write(s: number, x: number, c: number, v: number): void };
function writeSimple(s: number, x: number, m: number, M: number): void {
  const rgb = [[M, x + m, m], [x + m, M, m], [m, M, x + m], [m, x + m, M], [x + m, m, M], [M, m, x + m]][s];
  if (rgb) T3[0] = rgb[0]!, T3[1] = rgb[1]!, T3[2] = rgb[2]!;
}
const E9 = 1e-9;
const HSV_POLICY: Policy = { has: (v) => v > E9, value: (_r, _g, _b, _m, M) => M, fix: (c, v) => Math.min(v, c), write: (s, x, c, v) => writeSimple(s, x, v - c, v) };
const HSL_POLICY: Policy = {
  has: (v) => v > E9 && v < 1 - E9, value: (_r, _g, _b, m, M) => 0.5 * (M + m),
  fix: (c, v) => (v >= 0.5 ? Math.min(c, 2 - 2 * v) : Math.min(c, 2 * v)), write: (s, x, c, v) => writeSimple(s, x, v - 0.5 * c, v + 0.5 * c),
};
const HCI_POLICY: Policy = {
  has: (v) => v > E9 && v < 1 - E9, value: (r, g, b) => (r + g + b) / 3,
  fix: (c, v) => (v >= 1 / 3 ? Math.min(c, 1.5 * (1 - v)) : Math.min(c, 3 * v)),
  write: (s, x, c, v) => {
    const m = v - (c + x) / 3;
    writeSimple(s, x, m, c + m);
  },
};
const hcyPolicy = (R: number, G: number, B: number): Policy => ({
  has: (v) => v > E9 && v < 1 - E9, value: (r, g, b) => R * r + G * g + B * b, fix: (c) => c,
  write: (s, x, c, v) => {
    const rgb = [[c, x, 0], [x, c, 0], [0, c, x], [0, x, c], [x, 0, c], [c, 0, x]][s] ?? [0, 0, 0];
    const m = v - rgb[0]! * R - rgb[1]! * G - rgb[2]! * B;
    T3[0] = rgb[0]! + m, T3[1] = rgb[1]! + m, T3[2] = rgb[2]! + m;
  },
});
/** The original's current HSV-family change of one colour (hue turned, chroma scaled, value pulled toward black or white). */
function hsvTransform(r: number, g: number, b: number, dh: number, ds: number, dv: number, p: Policy): Float64Array {
  const M = Math.max(r, g, b), m = Math.min(r, g, b);
  let chroma = M - m, v = p.value(r, g, b, m, M), h = 0;
  if (!p.has(v)) {
    chroma = 0;
    v = dv < 0 ? v * (dv + 1) : v + dv * (1 - v);
  } else {
    if (chroma > E9) {
      h = normDeg((r === M ? (g - b) / chroma : g === M ? 2 + (b - r) / chroma : 4 + (r - g) / chroma) * 60 + dh * 180);
      chroma = ds > 0 ? Math.min(1, chroma * (1 + ds + 2 * ds * ds)) : chroma * (ds + 1);
    }
    const move = Math.abs(dv);
    v += move * ((dv > 0 ? 1 : 0) - v);
    chroma += move * -chroma;
    v = clamp01(v);
    chroma = p.fix(chroma, v);
  }
  if (v <= E9) T3[0] = T3[1] = T3[2] = 0;
  else {
    h /= 60;
    const s = Math.trunc(h), f = h - s;
    p.write(s, s & 1 ? chroma - chroma * f : chroma * f, chroma, v);
  }
  return T3;
}
function hsvAdjust(io: FilterIO): void {
  const v = io.v, type = Math.trunc(num(v, "type")), colorize = bool(v, "colorize"), compat = bool(v, "compatibilityMode");
  // (each slider over its range's top, as the original's filter reads them: Colorize keeps its own ranges)
  const set = HSV_SETS[Math.max(0, Math.min(4, type))]!;
  const dh = hsvScale(set[0], colorize, num(v, hsvKey(set[0]))), ds = hsvScale(set[1], colorize, num(v, hsvKey(set[1]))), dv = hsvScale(set[2], colorize, num(v, "v"));
  const [lR, lG, lB] = LUMA;
  const hcy = hcyPolicy(lR, lG, lB);
  // (in the compiled code when it is ready: the same bytes; its type as the branches below read it)
  const code = type === 0 ? 0 : type === 1 ? 1 : type === 2 ? 2 : type === 4 ? 4 : 3;
  if (nativeAdjust("hsv", io.out.subarray(0, io.w * io.h * 4), [code, colorize ? 1 : 0, compat ? 1 : 0, dh, ds, dv, lR, lG, lB], T3)) return;
  eachPixel(io, (o, i) => {
    const r = U8F[o[i]!]!, g = U8F[o[i + 1]!]!, b = U8F[o[i + 2]!]!;
    let out: Float64Array;
    if (colorize) {
      let h = dh * 360;
      if (h >= 360) h = 0;
      let lum = r * lR + g * lG + b * lB;
      if (dv > 0) lum = lum * (1 - dv) + (1 - (1 - dv));
      else if (dv < 0) lum *= dv + 1;
      out = hslToRgb(h, ds, f32(lum));
    } else if (type === 4) {
      const y = lR * r + lG * g + lB * b;
      const cb = (0.5 * ((b - y) / (1 - lB)) + 0.5) * (dh + 1), cr = (0.5 * ((r - y) / (1 - lR)) + 0.5) * (ds + 1), Y = y + dv;
      const cB = cb - 0.5, cR = cr - 0.5;
      T3[0] = Y + cR * ((1 - lR) / 0.5);
      T3[1] = Y - cB * ((lB * (1 - lB)) / (0.5 * lG)) - cR * ((lR * (1 - lR)) / (0.5 * lG));
      T3[2] = Y + cB * ((1 - lB) / 0.5);
      out = T3;
    } else if (!compat) {
      out = hsvTransform(r, g, b, dh, ds, dv, type === 0 ? HSV_POLICY : type === 1 ? HSL_POLICY : type === 2 ? HCI_POLICY : hcy);
    } else if (type === 0) {
      const hsv = rgbToHsv(r, g, b);
      out = hsvToRgb(normDeg(hsv[0]! + dh * 180), hsv[1]! + ds, hsv[2]! + dv);
    } else if (type === 1) {
      const hsl = rgbToHsl(r, g, b), l = hsl[2]!;
      out = hslToRgb(normDeg(hsl[0]! + dh * 180), hsl[1]! * (ds + 1), dv < 0 ? l * (dv + 1) : l + dv * (1 - l));
    } else if (type === 2) {
      const hci = rgbToHci(r, g, b);
      out = hciToRgb(normDeg(hci[0]! * 360 + dh * 180) / 360, hci[1]! * (ds + 1), hci[2]! + dv);
    } else {
      const c = rgbToHcy(r, g, b, lR, lG, lB);
      out = hcyToRgb(normDeg(c[0]! * 360 + dh * 180) / 360, c[1]! * (ds + 1), c[2]! + dv, lR, lG, lB);
    }
    o[i] = f2u8(clamp01(out[0]!)), o[i + 1] = f2u8(clamp01(out[1]!)), o[i + 2] = f2u8(clamp01(out[2]!));
  });
}

// Color Balance: push shadows, midtones and highlights toward red, green or blue (or their opposites), optionally keeping each pixel's
// lightness (the original's three soft bands of HSL lightness, each weighted × 0.7).
const BANDS = [["shadows", "Shadows"], ["midtones", "Midtones"], ["highlights", "Highlights"]] as const;
const PAIRS = [["cyan_red", "Cyan–Red"], ["magenta_green", "Magenta–Green"], ["yellow_blue", "Yellow–Blue"]] as const;
const BALANCE_ROWS: readonly PaintSetting[] = [
  ...BANDS.flatMap(([band, bandName]) => PAIRS.map(([pair, pairName]): PaintSetting => ({ k: `${pair}_${band}`, t: "range", label: pairName, min: -100, max: 100, step: 1, def: 0, usual: [-100, 100], section: bandName }))),
  // (in the Highlights box, as the original's window has it)
  { k: "preserve_luminosity", t: "toggle", label: "Preserve Luminosity", def: true, section: "Highlights" },
];
function balanceOne(value: number, l: number, sh: number, mid: number, hi: number): number {
  const a = 0.25, b = 0.333, scale = 0.7, c = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);
  sh = f32(sh * c((l - b) / -a + 0.5) * scale);
  mid = f32(mid * c((l - b) / a + 0.5) * c((l + b - 1) / -a + 0.5) * scale);
  hi = f32(hi * c((l + b - 1) / a + 0.5) * scale);
  return c(f32(f32(f32(value + sh) + mid) + hi));
}
function colorBalance(io: FilterIO): void {
  const v = io.v, p = (k: string): number => f32(num(v, k) * 0.01), keep = bool(v, "preserve_luminosity");
  const cs = p("cyan_red_shadows"), cm = p("cyan_red_midtones"), ch = p("cyan_red_highlights");
  const ms = p("magenta_green_shadows"), mm = p("magenta_green_midtones"), mh = p("magenta_green_highlights");
  const ys = p("yellow_blue_shadows"), ym = p("yellow_blue_midtones"), yh = p("yellow_blue_highlights");
  if (nativeAdjust("balance", io.out.subarray(0, io.w * io.h * 4), [cs, cm, ch, ms, mm, mh, ys, ym, yh, keep ? 1 : 0], T3)) return;
  eachPixel(io, (o, i) => {
    const r = U8F[o[i]!]!, g = U8F[o[i + 1]!]!, b = U8F[o[i + 2]!]!;
    const l = f32(rgbToHsl(r, g, b)[2]!);
    let R = balanceOne(r, l, cs, cm, ch), G = balanceOne(g, l, ms, mm, mh), B = balanceOne(b, l, ys, ym, yh);
    if (keep) {
      const hsl = rgbToHsl(R, G, B), out = hslToRgb(hsl[0]!, hsl[1]!, l);
      (R = out[0]!), (G = out[1]!), (B = out[2]!);
    }
    o[i] = f2u8(R), o[i + 1] = f2u8(G), o[i + 2] = f2u8(B);
  });
}

// Levels: input black, white and gamma and output black and white, on the lightness only or on each channel (the original's levels curve
// and its 16-bit tables, rounded). Its window is its own (levels-widget.ts); the values: `mode` ("lightness", or the channel shown when
// all channels are changed), then each one's points in its own units (lightness and the colours 0 to 255, hue, saturation and lightness
// 0 to 100) and its gamma, with the prefix `ch0` to `ch7` for the channels.
export const LEVELS_CH_MAX = [255, 255, 255, 255, 255, 100, 100, 100] as const;
const levelDefaults = (prefix: string, max: number): FilterValues => ({ [`${prefix}inBlack`]: 0, [`${prefix}gamma`]: 1, [`${prefix}inWhite`]: max, [`${prefix}outBlack`]: 0, [`${prefix}outWhite`]: max });
const LEVELS_HIDDEN: FilterValues = { mode: "lightness", ...levelDefaults("", 255), ...Object.assign({}, ...CURVE_CHANNELS.map((_, i) => levelDefaults(`ch${i}`, LEVELS_CH_MAX[i]!))) };
/** One channel's levels as the original's 16-bit table (each value rounded), and whether it changes nothing. The values come from a
 *  file too, so each is kept in its range here. */
function levelsTransfer(v: FilterValues, prefix: string, max: number): { t: Uint16Array; id: boolean } {
  const cut = (k: string, d: number, lo = 0, hi = 1): number => Math.min(hi, Math.max(lo, Number.isFinite(num(v, k)) ? num(v, k) / max : d));
  const ib = cut(`${prefix}inBlack`, 0), iw = Math.max(ib + 0.001, cut(`${prefix}inWhite`, 1)), ob = cut(`${prefix}outBlack`, 0), ow = cut(`${prefix}outWhite`, 1);
  const g = num(v, `${prefix}gamma`), gamma = Number.isFinite(g) ? Math.min(10, Math.max(0.001, g)) : 1, inv = 1 / gamma;
  const at = (x: number): number => (x <= ib ? ob : x < iw ? ob + (ow - ob) * Math.pow((x - ib) / (iw - ib), inv) : ow);
  const t = Uint16Array.from({ length: 256 }, (_, i) => Math.round(at(i / 255) * 65535));
  return { t, id: ib === 0 && iw === 1 && gamma === 1 && ob === 0 && ow === 1 };
}
function levels(io: FilterIO): void {
  const v = io.v;
  if (str(v, "mode") === "lightness") {
    const l = levelsTransfer(v, "", 255);
    if (!l.id) applyLightness(io, l.t);
    return;
  }
  const all = CURVE_CHANNELS.map((_, i) => levelsTransfer(v, `ch${i}`, LEVELS_CH_MAX[i]!));
  applyPerChannel(io, all.map((x) => x.t), all.map((x) => x.id));
}

/** Color Adjustment: a curve per channel (the original's cubic curves, each a 16-bit table, applied as its colour engine does). */
function perChannel(io: FilterIO): void {
  const texts = CURVE_KEYS.map((k) => str(io.v, k) || CURVE_IDENTITY);
  applyPerChannel(io, texts.map(curveTransfer), texts.map((t) => curveIsIdentity(parseCurve(t))));
}

/** Cross-channel adjustment: each channel moved by up to ±1 by a curve read off another channel (its driver); applied from the last
 *  channel to the first, so saturation is set before hue, as the original. */
function crossChannel(io: FilterIO): void {
  for (let i = CURVE_CHANNELS.length - 1; i >= 0; i--) {
    const text = str(io.v, CURVE_KEYS[i]!) || CURVE_HALF;
    if (curveIsConstant(parseCurve(text), 0.5)) continue;
    const d = Math.trunc(num(io.v, DRIVER_KEYS[i]!));
    applyHsvCurve(io, curveTransfer(text), HSV_CH[i]!, HSV_CH[d >= 0 && d < 8 ? d : CH_LIGHT]!, true);
  }
}

/** Slope, Offset, Power: each colour channel × slope + offset, raised to power (the original's ASC-CDL in 32-bit floats; the three
 *  colours read as 8-bit, so slope and power reach 1 at most, as in an 8-bit layer; back to 8 bits by cutting, as the original). */
function ascCdl(io: FilterIO): void {
  const s = rgbOf(str(io.v, "slope")), off = rgbOf(str(io.v, "offset")), p = rgbOf(str(io.v, "power"));
  const cut = (f: number): number => Math.trunc(Math.max(0, Math.min(255, f32(255 * f))));
  const lut = (c: number): Uint8Array => tableOf((x) => cut(f32(Math.pow(f32(f32(U8F[x]! * U8F[s[c]!]!) + U8F[off[c]!]!), U8F[p[c]!]!))));
  applyTables(io, lut(0), lut(1), lut(2), tableOf((a) => cut(U8F[a]!)));
}

/** Threshold: white where a pixel's intensity (30% red, 59% green, 11% blue, rounded) is above the level, black elsewhere; alpha kept. */
function threshold(io: FilterIO): void {
  const t = Math.trunc(num(io.v, "threshold"));
  eachPixel(io, (o, i) => {
    o[i] = o[i + 1] = o[i + 2] = Math.trunc((o[i]! * 30 + o[i + 1]! * 59 + o[i + 2]! * 11 + 50) / 100) > t ? 255 : 0;
  });
}

const INVERT = tableOf((v) => 255 - v);
const curveHidden = (def: string, extra: FilterValues): FilterValues => Object.assign(Object.fromEntries(CURVE_KEYS.map((k) => [k, def])), extra);

export const ADJUST_FILTERS: readonly FilterDef[] = [
  { id: "autocontrast", name: "Auto Contrast", menu: "Auto Contrast", group: "adjust", run: autoContrast },
  { id: "burn", lod: [], name: "Burn...", menu: "Burn", group: "adjust", rows: DODGE_BURN_ROWS, run: dodgeBurn(false) },
  {
    id: "perchannel", lod: [], name: "Colour Adjustment", menu: "Colour Adjustment curves", group: "adjust", keys: "Ctrl+M", asks: true,
    widgets: [{ kind: "curves", channels: CURVE_CHANNELS }], hidden: curveHidden(CURVE_IDENTITY, { activeCh: 0 }), run: perChannel,
  },
  {
    id: "crosschannel", lod: [], name: "Cross-channel colour adjustment", menu: "Cross-channel adjustment curves", group: "adjust", asks: true,
    widgets: [{ kind: "crossCurves", channels: CURVE_CHANNELS }],
    hidden: curveHidden(CURVE_HALF, { activeCh: CH_SAT, ...Object.fromEntries(DRIVER_KEYS.map((k) => [k, CH_LIGHT])) }), run: crossChannel,
  },
  {
    id: "desaturate", lod: [], name: "Desaturate", menu: "Desaturate", group: "adjust", keys: "Ctrl+Shift+U",
    rows: [{ k: "type", t: "choice", label: "Desaturation method", opts: [["0", "Lightness"], ["1", "Luminosity (ITU-R BT.709)"], ["2", "Luminosity (ITU-R BT.601)"], ["3", "Average"], ["4", "Min"], ["5", "Max"]], def: "0" }],
    run: desaturate,
  },
  { id: "dodge", lod: [], name: "Dodge...", menu: "Dodge", group: "adjust", rows: DODGE_BURN_ROWS, run: dodgeBurn(true) },
  { id: "hsvadjustment", lod: [], name: "HSV/HSL Adjustment", menu: "HSV Adjustment", group: "adjust", keys: "Ctrl+U", rows: HSV_ROWS, run: hsvAdjust,
    view: (v) => ({ hsvView: `${hsvType(v)}${bool(v, "colorize") ? "c" : "r"}` }), follow: hsvFollow, track: hsvTrack },
  { id: "colorbalance", lod: [], name: "Colour Balance", menu: "Colour Balance", group: "adjust", keys: "Ctrl+B", rows: BALANCE_ROWS, run: colorBalance },
  { id: "invert", lod: [], name: "Invert", menu: "Invert", group: "adjust", keys: "Ctrl+I", run: (io) => applyTables(io, INVERT, INVERT, INVERT) },
  { id: "levels", lod: [], name: "Levels", menu: "Levels", group: "adjust", keys: "Ctrl+L", widgets: [{ kind: "levels", key: "mode" }], hidden: LEVELS_HIDDEN, run: levels },
  {
    id: "asc-cdl", lod: [], name: "Slope, Offset, Power(ASC-CDL)", menu: "Slope, Offset, Power", group: "adjust",
    rows: [
      { k: "slope", t: "colour", label: "Slope", def: "#ffffff" },
      { k: "offset", t: "colour", label: "Offset", def: "#000000" },
      { k: "power", t: "colour", label: "Power", def: "#ffffff" },
    ],
    run: ascCdl,
  },
  {
    id: "threshold", lod: [], name: "Threshold", menu: "Threshold", group: "adjust",
    widgets: [{ kind: "threshold", key: "threshold" }],
    rows: [{ k: "threshold", t: "range", label: "Threshold level", min: 0, max: 255, step: 1, def: 128, usual: [0, 255] }], run: threshold,
  },
];
