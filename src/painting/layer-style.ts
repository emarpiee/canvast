/**
 * Layer styles, as the original's: effects made from a layer's own shape (its alpha) and drawn with it. Drop Shadow and Outer Glow go
 * under and over it; Inner Shadow, Inner Glow and Color Overlay are drawn over the layer and then kept only where the layer has paint.
 * Each shadow-like effect is the layer's alpha made into a selection, spread and blurred (the original's gaussian), its range and contour
 * applied, moved by its distance and angle, then filled with the effect's colour and blended at its opacity times the layer's.
 */
import { changesUnderClear, LAYER_BLEND_NAMES } from "./composite-ops";
import { nativeDilate } from "./native-dab";
import { gaussianBlur, gaussReach } from "./filter-convolve";
import { resolveResource, type FilterIO, type FilterImage } from "./filter-kit";
import { paintGradient, type Gradient, type GradientShape } from "./gradient";
import { growMask, shrinkMask } from "./select-filters";

/** An effect's blending mode: any mode a layer has, by its id. */
type BlendMode = string;

/** The effects that work as a shadow (the original's shadow base and its four kinds). */
export interface ShadowFx {
  on: boolean;
  blend: BlendMode;
  /** #rrggbb */
  colour: string;
  /** 0 to 100 */
  opacity: number;
  /** Degrees; with `globalLight` the style's own angle is used. */
  angle: number;
  globalLight: boolean;
  /** px */
  distance: number;
  /** Spread (or Choke for the inner ones), 0 to 100, % of the size. */
  spread: number;
  /** px, 0 to 250 */
  size: number;
  noise: number;
  antiAliased: boolean;
  /** Layer knocks out drop shadow (glows always do). */
  knocksOut: boolean;
  /** Glows: Softer or Precise. */
  technique: "softer" | "precise";
  /** Glows: 1 to 100 */
  range: number;
  /** Inner Glow: from the Edge or the Center. */
  source: "edge" | "center";
}
export interface OverlayFx {
  on: boolean;
  blend: BlendMode;
  colour: string;
  opacity: number;
}
export interface SatinFx {
  on: boolean;
  blend: BlendMode;
  colour: string;
  opacity: number;
  /** Degrees (Satin has no global light). */
  angle: number;
  /** px, 0 to 250 */
  distance: number;
  /** px, 0 to 250 */
  size: number;
  antiAliased: boolean;
  invert: boolean;
}
export const FILL_TYPES = ["color", "gradient", "pattern"] as const;
export const GRADIENT_STYLES = ["linear", "radial", "angle", "reflected", "diamond"] as const;
export const STROKE_POSITIONS = ["outside", "inside", "center"] as const;
/** What fills a Gradient Overlay, a Pattern Overlay or a Stroke (the original's overlay base). */
export interface FillFx {
  on: boolean;
  blend: BlendMode;
  opacity: number;
  fill: (typeof FILL_TYPES)[number];
  colour: string;
  /** The gradient's id, as the gradient lists name it. */
  gradient: string;
  reverse: boolean;
  style: (typeof GRADIENT_STYLES)[number];
  /** Align with Layer (a gradient) or Link with Layer (a pattern): placed on the layer's paint, else on the painting. */
  align: boolean;
  /** Degrees */
  angle: number;
  /** %, 0 to 100 */
  scale: number;
  dither: boolean;
  /** The pattern's name, as the Patterns panel lists it. */
  pattern: string;
}
export interface StrokeFx extends FillFx {
  /** px, 0 to 250 */
  size: number;
  position: (typeof STROKE_POSITIONS)[number];
}
export const BEVEL_STYLES = ["outer", "inner", "emboss", "pillow"] as const;
/** Bevel and Emboss, with its Contour and Texture (the original's bevel and emboss settings). */
export interface BevelFx {
  on: boolean;
  style: (typeof BEVEL_STYLES)[number];
  /** %, 0 to 100 */
  depth: number;
  direction: "up" | "down";
  /** px, 0 to 250 */
  size: number;
  /** px, 0 to 18 */
  soften: number;
  angle: number;
  globalLight: boolean;
  /** Degrees, 0 to 90 */
  altitude: number;
  glossAntiAliased: boolean;
  highlightBlend: BlendMode;
  highlightColour: string;
  highlightOpacity: number;
  shadowBlend: BlendMode;
  shadowColour: string;
  shadowOpacity: number;
  contourOn: boolean;
  contourAntiAliased: boolean;
  /** %, 1 to 100 */
  contourRange: number;
  textureOn: boolean;
  texturePattern: string;
  /** %, 0 to 100 */
  textureScale: number;
  /** %, −1000 to 1000 */
  textureDepth: number;
  textureInvert: boolean;
  textureAlign: boolean;
}
export interface LayerStyle {
  /** Enable Effects */
  on: boolean;
  /** The angle of the effects that use the global light. */
  globalAngle: number;
  dropShadow: ShadowFx;
  innerShadow: ShadowFx;
  outerGlow: ShadowFx;
  innerGlow: ShadowFx;
  bevel: BevelFx;
  satin: SatinFx;
  colorOverlay: OverlayFx;
  gradientOverlay: FillFx;
  patternOverlay: FillFx;
  stroke: StrokeFx;
}
export type ShadowKind = "dropShadow" | "innerShadow" | "outerGlow" | "innerGlow";

/** The original's defaults for each kind (its shadow base, then what each kind sets). */
const shadowBase: ShadowFx = { on: false, blend: "multiply", colour: "#000000", opacity: 75, angle: 120, globalLight: true, distance: 21, spread: 0, size: 21, noise: 0, antiAliased: false, knocksOut: false, technique: "softer", range: 100, source: "edge" };
const glow: Partial<ShadowFx> = { knocksOut: true, distance: 0, blend: "add", colour: "#ffffff" };
export const defaultStyle = (): LayerStyle => ({
  on: true,
  globalAngle: 120,
  dropShadow: { ...shadowBase },
  innerShadow: { ...shadowBase },
  outerGlow: { ...shadowBase, ...glow },
  innerGlow: { ...shadowBase, ...glow, knocksOut: false },
  bevel: { on: false, style: "inner", depth: 100, direction: "up", size: 21, soften: 0, angle: 120, globalLight: true, altitude: 30, glossAntiAliased: false, highlightBlend: "screen", highlightColour: "#ffffff", highlightOpacity: 75, shadowBlend: "multiply", shadowColour: "#000000", shadowOpacity: 75, contourOn: false, contourAntiAliased: false, contourRange: 100, textureOn: false, texturePattern: "grain", textureScale: 100, textureDepth: 100, textureInvert: false, textureAlign: true },
  satin: { on: false, blend: "linear_burn", colour: "#000000", opacity: 75, angle: 120, distance: 8, size: 7, antiAliased: false, invert: false },
  colorOverlay: { on: false, blend: "multiply", colour: "#ffffff", opacity: 75 },
  gradientOverlay: { ...fillBase, fill: "gradient", angle: 90 },
  patternOverlay: { ...fillBase, fill: "pattern" },
  stroke: { ...fillBase, fill: "color", colour: "#000000", angle: 90, size: 21, position: "outside" },
});
/** The original's overlay base, as each overlay starts from it. */
const fillBase: FillFx = { on: false, blend: "multiply", opacity: 75, fill: "color", colour: "#000000", gradient: "builtin:0", reverse: false, style: "linear", align: true, angle: 120, scale: 100, dither: false, pattern: "grain" };

/** How each kind uses its selection (the original's: inner ones invert it and show the edge plainly; outer ones knock it out). */
const KIND: Record<ShadowKind, { inverts: boolean; edgeHidden: boolean; knocksOut?: boolean }> = {
  dropShadow: { inverts: false, edgeHidden: true },
  innerShadow: { inverts: true, edgeHidden: false, knocksOut: false },
  outerGlow: { inverts: false, edgeHidden: true, knocksOut: true },
  innerGlow: { inverts: true, edgeHidden: false, knocksOut: false },
};

export const hasEffects = (s: LayerStyle | undefined): boolean => !!s?.on && FX_KEYS.some((k) => s[k].on);
/** Every effect of a style, in the original's list order. */
export const FX_KEYS = ["dropShadow", "innerShadow", "outerGlow", "innerGlow", "bevel", "satin", "colorOverlay", "gradientOverlay", "patternOverlay", "stroke"] as const;
export type FxKey = (typeof FX_KEYS)[number];
const reachOf = (f: ShadowFx): number => {
  const sp = Math.trunc((f.spread * f.size + 50) / 100), bl = f.size - sp;
  return (sp ? gaussReach(sp) : 0) + (bl ? gaussReach(bl) : 0) + f.distance + 9;
};
/** How far the effects reach past the layer's paint, px. */
export const styleReach = (s: LayerStyle): number =>
  Math.max(
    (["dropShadow", "innerShadow", "outerGlow", "innerGlow"] as const).reduce((m, k) => (s[k].on ? Math.max(m, reachOf(s[k])) : m), 0),
    s.satin.on ? s.satin.distance + (s.satin.size ? gaussReach(s.satin.size) : 0) + 1 : 0,
    s.stroke.on ? (s.stroke.position === "center" ? Math.ceil(s.stroke.size / 2) : s.stroke.size) + 2 : 0,
    s.bevel.on ? s.bevel.size + (s.bevel.soften ? gaussReach(s.bevel.soften) : 0) + 2 : 0,
  );
/**
 * The style on a copy `k` times the layer's size (a small copy), as the original's layer styles are drawn at a level of detail: its sizes
 * and distances in px made as small (whole px kept whole, one at least when set), the patterns' scale with them; the rest as it is.
 */
export function smallStyle(s: LayerStyle, k: number): LayerStyle {
  const px = (v: number): number => (v > 0 ? Math.max(1, Math.round(v * k)) : 0);
  const shadow = (f: ShadowFx): ShadowFx => ({ ...f, distance: px(f.distance), size: px(f.size) });
  return {
    ...s,
    dropShadow: shadow(s.dropShadow),
    innerShadow: shadow(s.innerShadow),
    outerGlow: shadow(s.outerGlow),
    innerGlow: shadow(s.innerGlow),
    satin: { ...s.satin, distance: px(s.satin.distance), size: px(s.satin.size) },
    // (a gradient's scale is of the paint's box, already as small: only a pattern's, in px, is made smaller)
    stroke: { ...s.stroke, size: px(s.stroke.size), scale: s.stroke.fill === "pattern" ? s.stroke.scale * k : s.stroke.scale },
    patternOverlay: { ...s.patternOverlay, scale: s.patternOverlay.fill === "pattern" ? s.patternOverlay.scale * k : s.patternOverlay.scale },
    bevel: { ...s.bevel, size: px(s.bevel.size), soften: px(s.bevel.soften), textureScale: s.bevel.textureScale * k },
  };
}

// ---- the selection's steps, on alpha (a byte a pixel)

/** The original's gaussian over an alpha (border ignored: what is past the buffer is clear). */
function blur(a: Uint8Array, w: number, h: number, r: number): Uint8Array {
  const src = new Uint8ClampedArray(w * h * 4), out = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < a.length; i++) src[i * 4 + 3] = a[i]!;
  const io: FilterIO = { src, sw: w, sh: h, ox: 0, oy: 0, w, h, out, x0: 0, y0: 0, width: w, height: h, v: {}, res: {} };
  gaussianBlur(io, r, r, out);
  const o = new Uint8Array(w * h);
  for (let i = 0; i < o.length; i++) o[i] = out[i * 4 + 3]!;
  return o;
}
const findEdge = (a: Uint8Array, hidden: boolean): void => {
  for (let i = 0; i < a.length; i++) a[i] = hidden ? (a[i]! < 24 ? a[i]! * 10 : 255) : 255;
};
const adjustRange = (a: Uint8Array, range: number): void => {
  const t = new Uint8Array(256);
  for (let i = 0; i < 256; i++) t[i] = Math.min(255, Math.trunc((i * 100) / range) & 255);
  for (let i = 0; i < a.length; i++) a[i] = t[a[i]!]!;
};
/** The original's fixed curve for a hidden edge. */
const EDGE = (() => {
  const head = [0x00, 0x0b, 0x16, 0x21, 0x2c, 0x37, 0x42, 0x4d, 0x58, 0x63, 0x6e, 0x79, 0x84, 0x8f, 0x9a, 0xa5, 0xb0, 0xbb, 0xc6, 0xd1, 0xdc, 0xf2, 0xfd];
  return Uint8Array.from({ length: 256 }, (_, i) => head[i] ?? 0xff);
})();
/** Contour correction with the Linear contour (its table is i). */
function contour(a: Uint8Array, antiAliased: boolean, edgeHidden: boolean): void {
  const lut = (i: number): number => (antiAliased ? i : Math.trunc(Math.trunc(i / 2.55) * 2.55 + 0.5));
  const t = Uint8Array.from({ length: 256 }, (_, i) => (edgeHidden ? (EDGE[i]! * lut(i)) >> 8 : lut(i)));
  for (let i = 0; i < a.length; i++) a[i] = t[a[i]!]!;
}
/** boost's mt11213b with its default seed: the original's noise source. */
function mt11213b(): () => number {
  const n = 351, m = 175, st = new Uint32Array(n);
  st[0] = 5489;
  for (let i = 1; i < n; i++) st[i] = (Math.imul(1812433253, st[i - 1]! ^ (st[i - 1]! >>> 30)) + i) >>> 0;
  let i = n;
  return () => {
    if (i >= n) {
      for (let k = 0; k < n; k++) {
        const y = (st[k]! & 0xfff80000) | (st[(k + 1) % n]! & 0x7ffff);
        st[k] = (st[(k + m) % n]! ^ (y >>> 1) ^ (y & 1 ? 0xccab8ee7 : 0)) >>> 0;
      }
      i = 0;
    }
    let y = st[i++]!;
    y ^= y >>> 11;
    y = (y ^ ((y << 7) & 0x31b6ab00)) >>> 0;
    y = (y ^ ((y << 15) & 0xffe50000)) >>> 0;
    return (y ^ (y >>> 17)) >>> 0;
  };
}
/** Noise, as the original's: each pixel's alpha added at a place nudged by a random byte, laid over the selection at the noise %. */
function noise(a: Uint8Array, w: number, h: number, amount: number): void {
  const rnd = mt11213b(), r = new Uint8Array(w * h);
  for (let i = 0; i < r.length; ) {
    let v = rnd();
    for (let k = 0; k < 3 && i < r.length; k++, v >>>= 8) r[i++] = v & 255;
  }
  const over = new Uint8Array(w * h);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const nv = r[y * w + x]!;
      const tx = (x + (x + (nv >> 4) - 8)) >> 1, ty = (y + (y + (nv & 15) - 8)) >> 1;
      if (tx < 0 || ty < 0 || tx >= w || ty >= h) continue;
      const j = ty * w + tx;
      over[j] = Math.min(255, over[j]! + a[y * w + x]!);
    }
  const k = amount / 100;
  for (let i = 0; i < a.length; i++) a[i] = Math.round(a[i]! + (over[i]! - a[i]!) * k);
}

/** One shadow-like effect's alpha from the layer's (`w` × `h`, the layer padded): the original's drop shadow steps. */
export function shadowAlpha(kind: ShadowKind, f: ShadowFx, globalAngle: number, src: Uint8Array, w: number, h: number): Uint8Array {
  const k = KIND[kind], knocks = k.knocksOut ?? f.knocksOut;
  let a: Uint8Array = Uint8Array.from(src);
  if (k.inverts) for (let i = 0; i < a.length; i++) a[i] = 255 - a[i]!;
  const knock = knocks ? Uint8Array.from(a) : null;
  if (f.technique === "precise" && (kind === "outerGlow" || kind === "innerGlow")) findEdge(a, true);
  const spread = Math.trunc((f.spread * f.size + 50) / 100), size = f.size - spread;
  if (spread) {
    a = blur(a, w, h, spread);
    findEdge(a, true);
  }
  if (size) a = blur(a, w, h, size);
  if (f.range !== 100 && (kind === "outerGlow" || kind === "innerGlow")) adjustRange(a, f.range);
  if (kind === "innerGlow" && f.source === "center") for (let i = 0; i < a.length; i++) a[i] = 255 - a[i]!;
  contour(a, f.antiAliased, k.edgeHidden);
  if (f.noise > 0) noise(a, w, h, f.noise);
  // (moved by the distance at the angle: left as it goes up the angle's cosine, down by its sine, as the original's)
  const ang = ((f.globalLight ? globalAngle : f.angle) * Math.PI) / 180;
  const dx = -qRound(f.distance * Math.cos(ang)), dy = qRound(f.distance * Math.sin(ang));
  if (dx || dy) {
    const m = new Uint8Array(w * h);
    for (let y = Math.max(0, dy); y < Math.min(h, h + dy); y++) m.set(a.subarray((y - dy) * w + Math.max(0, -dx), (y - dy) * w + Math.min(w, w - dx)), y * w + Math.max(0, dx));
    a = m;
  }
  if (knock) for (let i = 0; i < a.length; i++) a[i] = Math.round((a[i]! * (255 - knock[i]!)) / 255);
  return a;
}
const qRound = (v: number): number => (v >= 0 ? Math.floor(v + 0.5) : -Math.floor(-v + 0.5));
/** The offset an effect is moved by at its angle and distance, as the original works it out. */
const offsetOf = (angle: number, distance: number): [number, number] => {
  const ang = (angle * Math.PI) / 180;
  return [-qRound(distance * Math.cos(ang)), qRound(distance * Math.sin(ang))];
};

/** Satin's alpha, as the original's: the layer's alpha blurred and contoured, then the difference of it moved both ways along the angle. */
export function satinAlpha(f: SatinFx, src: Uint8Array, w: number, h: number): Uint8Array {
  let t: Uint8Array = Uint8Array.from(src);
  if (f.size) t = blur(t, w, h, f.size);
  contour(t, f.antiAliased, false);
  const [dx, dy] = offsetOf(f.angle, f.distance), out = new Uint8Array(w * h);
  const at = (x: number, y: number): number => (x < 0 || y < 0 || x >= w || y >= h ? 0 : t[y * w + x]!);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const v = Math.abs(at(x + dx, y + dy) - at(x - dx, y - dy));
      out[y * w + x] = f.invert ? 255 - v : v;
    }
  return out;
}

/**
 * The original's dilate of an alpha: each pixel the sum (clamped) of those within `r` px, the last px of the reach fading out, the edge
 * repeated past the buffer. Worked out a row of the reach at a time from running sums.
 */
export function dilate(a: Uint8Array, w: number, h: number, r: number): Uint8Array {
  const R = Math.ceil(r), fadeStart = Math.max(1, r - 1), pw = w + 2 * R, out = new Uint8Array(w * h);
  if (R <= 0) return Uint8Array.from(a);
  // (each row of the kernel: a run of weight 1, and the fading cells round it)
  const rows: Array<{ dy: number; lo: number; hi: number; fade: Array<[number, number]> }> = [];
  for (let dy = -R; dy <= R; dy++) {
    let lo = 1, hi = 0;
    const fade: Array<[number, number]> = [];
    for (let dx = -R; dx <= R; dx++) {
      const d = Math.hypot(dx, dy);
      if (d > r + 1e-3) continue;
      if (d > fadeStart) {
        const v = Math.max(0, r - d);
        if (v > 0) fade.push([dx, v]);
      } else if (lo > hi) (lo = dx), (hi = dx);
      else hi = dx;
    }
    rows.push({ dy, lo, hi, fade });
  }
  // (in the compiled code when it is ready: the same bytes)
  const got = nativeDilate(a, w, h, R, [rows.length, ...rows.flatMap((k) => [k.dy, k.lo, k.hi, k.fade.length, ...k.fade.flat()])]);
  if (got) return got;
  const sums = new Float64Array(h * (pw + 1));
  for (let y = 0; y < h; y++) {
    const o = y * (pw + 1);
    for (let i = 0; i < pw; i++) sums[o + i + 1] = sums[o + i]! + a[y * w + Math.min(w - 1, Math.max(0, i - R))]!;
  }
  // (how many rows of each column's window have paint within reach across: none, and the pixel stays clear; a solid pixel is solid)
  const any = new Int32Array(w), lit = (yy: number, x: number): boolean => {
    const o = yy * (pw + 1);
    return sums[o + x + 2 * R + 1]! - sums[o + x]! > 0;
  };
  for (let yy = 0; yy <= Math.min(h - 1, R - 1); yy++) for (let x = 0; x < w; x++) if (lit(yy, x)) any[x]!++;
  for (let y = 0; y < h; y++) {
    const add = y + R, drop = y - R - 1;
    if (add < h) for (let x = 0; x < w; x++) if (lit(add, x)) any[x]!++;
    if (drop >= 0) for (let x = 0; x < w; x++) if (lit(drop, x)) any[x]!--;
    for (let x = 0; x < w; x++) {
      if (any[x] === 0) continue;
      if (a[y * w + x] === 255) {
        out[y * w + x] = 255;
        continue;
      }
      let s = 0;
      for (const k of rows) {
        const yy = Math.min(h - 1, Math.max(0, y + k.dy)), o = yy * (pw + 1);
        if (k.lo <= k.hi) s += sums[o + x + R + k.hi + 1]! - sums[o + x + R + k.lo]!;
        for (const [dx, v] of k.fade) s += a[yy * w + Math.min(w - 1, Math.max(0, x + dx))]! * v;
        if (s >= 255) break;
      }
      out[y * w + x] = Math.min(255, Math.round(s));
    }
  }
  return out;
}
const erode = (a: Uint8Array, w: number, h: number, r: number): Uint8Array => {
  const inv = new Uint8Array(a.length);
  for (let i = 0; i < a.length; i++) inv[i] = 255 - a[i]!;
  const d = dilate(inv, w, h, r);
  for (let i = 0; i < d.length; i++) d[i] = 255 - d[i]!;
  return d;
};
/** The Stroke's ring, as the original's: the layer's alpha grown (outside), shrunk (inside) or both by half (center), the inner one taken away. */
export function strokeAlpha(f: StrokeFx, src: Uint8Array, w: number, h: number): Uint8Array {
  const grown = f.position === "inside" ? src : dilate(src, w, h, f.position === "center" ? f.size / 2 : f.size);
  const shrunk = f.position === "outside" ? src : erode(src, w, h, f.position === "center" ? f.size / 2 : f.size);
  const out = new Uint8Array(grown.length);
  for (let i = 0; i < out.length; i++) out[i] = Math.round((grown[i]! * (255 - shrunk[i]!)) / 255);
  return out;
}

/** The original's bevel steps: `size` rings from the shape grown by `initial − 1` down to shrunk, each a step lighter (or darker, `invert`). */
function bevelRamp(src: Uint8Array, dst: Uint8Array, w: number, h: number, size: number, initial: number, invert: boolean): void {
  for (let i = 0; i < size; i++) {
    const grow = initial - i - 1, v = Math.round(((invert ? size - i - 1 : i + 1) / size) * 255);
    const m = { w, h, a: Uint8Array.from(src) };
    if (grow > 0) growMask(m, grow);
    else if (grow < 0) shrinkMask(m, -grow, true);
    for (let k = 0; k < dst.length; k++) if (m.a[k]) dst[k] = Math.round(dst[k]! + ((v - dst[k]!) * m.a[k]!) / 255);
  }
}
/** The original's bump map (LINEAR, no ambient, compensated): each pixel lit by a light at `azimuth` and `elevation` over the height map. */
export function bumpmap(a: Uint8Array, w: number, h: number, azimuth: number, elevation: number, depth: number, invert: boolean): Uint8Array {
  const az = (Math.PI * azimuth) / 180, el = (Math.PI * elevation) / 180;
  const lx = Math.trunc(Math.cos(az) * Math.cos(el) * 255), ly = Math.trunc(Math.sin(az) * Math.cos(el) * 255), lz = Math.trunc(Math.sin(el) * 255);
  const nz = Math.trunc((6 * 255) / Math.max(depth, 1)), nz2 = nz * nz, nzlz = nz * lz, comp = Math.sin(el), out = new Uint8Array(w * h);
  const at = (x: number, y: number): number => {
    const v = x < 0 || y < 0 || x >= w || y >= h ? 0 : a[y * w + x]!;
    return invert ? 255 - v : v;
  };
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const nx = at(x - 1, y - 1) + at(x - 1, y) + at(x - 1, y + 1) - at(x + 1, y - 1) - at(x + 1, y) - at(x + 1, y + 1);
      const ny = at(x - 1, y + 1) + at(x, y + 1) + at(x + 1, y + 1) - at(x - 1, y - 1) - at(x, y - 1) - at(x + 1, y - 1);
      let shade: number;
      if (nx === 0 && ny === 0) shade = lz;
      else {
        const ndotl = nx * lx + ny * ly + nzlz;
        shade = ndotl < 0 ? 0 : Math.trunc(ndotl / Math.sqrt(nx * nx + ny * ny + nz2));
      }
      out[y * w + x] = Math.min(255, Math.trunc(shade / comp));
    }
  return out;
}
/** The original's contrast of a texture's lightness, −1 to 1. */
const contrastLut = (c: number): Uint8Array =>
  Uint8Array.from({ length: 256 }, (_, i) => {
    const slant = Math.tan((c + 1) * (Math.PI / 4));
    return Math.min(255, Math.max(0, Math.round((((i - 127) / 127 - 0.5) * slant + 0.5) * 255)));
  });
/**
 * Bevel and Emboss, as the original's: the shape's edge made into a height map (by its style), textured and contoured, lit from the angle
 * and altitude, glossed and softened; its dark half the shadow's alpha and its light half the highlight's, each kept within the shape grown
 * as far as its style reaches.
 */
export function bevelAlphas(f: BevelFx, globalAngle: number, src: Uint8Array, w: number, h: number, texture: FilterImage | null): { shadow: Uint8Array; highlight: Uint8Array } {
  const bump = new Uint8Array(w * h), size = f.size;
  let reach = 0;
  if (f.style === "outer") bevelRamp(src, bump, w, h, size, size, false), (reach = size);
  else if (f.style === "inner") bevelRamp(src, bump, w, h, size, 0, false);
  else if (f.style === "emboss") bevelRamp(src, bump, w, h, size, (reach = Math.ceil(size / 2)), false);
  else {
    const hc = Math.ceil(size / 2), hf = Math.floor(size / 2);
    bevelRamp(src, bump, w, h, hc, hc, false);
    bevelRamp(src, bump, w, h, hf, 0, true);
    reach = hc;
  }
  const limit = { w, h, a: Uint8Array.from(src) };
  if (reach > 0) growMask(limit, reach);
  let b: Uint8Array = bump;
  if (f.textureOn && texture && f.textureScale > 0) {
    // (the pattern's lightness repeated from the paint's corner, its contrast by the depth, then multiplied in)
    const box = f.textureAlign ? paintBox(src, w, h) : { x0: 0, y0: 0 }, k = f.textureScale / 100, d = f.textureDepth;
    const adj = Math.abs(d) <= 100 ? Math.round((1 - Math.abs(d) / 100) * -127) : Math.round(((Math.abs(d) - 100) / 900) * 127);
    const lut = contrastLut(Math.max(-1, Math.min(1, adj / 127))), tw = texture.width, th = texture.height, td = texture.data;
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const tx = ((Math.floor((x - box.x0) / k) % tw) + tw) % tw, ty = ((Math.floor((y - box.y0) / k) % th) + th) % th, o = (ty * tw + tx) * 4;
        let v = Math.round(((0.299 * td[o]! + 0.587 * td[o + 1]! + 0.114 * td[o + 2]!) * td[o + 3]!) / 255);
        if (d < 0) v = 255 - v;
        b[y * w + x] = Math.round((b[y * w + x]! * lut[v]!) / 255);
      }
  }
  if (f.contourOn) {
    if (f.contourRange !== 100) adjustRange(b, f.contourRange);
    contour(b, f.contourAntiAliased, true);
  }
  b = bumpmap(b, w, h, f.globalLight ? globalAngle : f.angle, f.altitude, f.depth, f.direction === "down");
  contour(b, f.glossAntiAliased, true);
  if (f.soften) b = blur(b, w, h, f.soften);
  if (f.textureOn && f.textureInvert) for (let i = 0; i < b.length; i++) b[i] = 255 - b[i]!;
  const shadow = new Uint8Array(w * h), highlight = new Uint8Array(w * h);
  for (let i = 0; i < b.length; i++) {
    const v = b[i]!;
    shadow[i] = Math.min(255 - Math.round(Math.min(v, 127) * (255 / 127)), limit.a[i]!);
    highlight[i] = Math.min(Math.round(Math.max(0, v - 127) * (255 / 128)), limit.a[i]!);
  }
  return { shadow, highlight };
}

/** The box of a layer's paint (alpha above 0) in its `w` × `h` alpha; the whole when it has none. */
function paintBox(a: Uint8Array, w: number, h: number): { x0: number; y0: number; x1: number; y1: number } {
  let x0 = w, y0 = h, x1 = 0, y1 = 0;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++)
      if (a[y * w + x]) (x0 = Math.min(x0, x)), (y0 = Math.min(y0, y)), (x1 = Math.max(x1, x + 1)), (y1 = Math.max(y1, y + 1));
  return x1 > x0 ? { x0, y0, x1, y1 } : { x0: 0, y0: 0, x1: w, y1: h };
}
const GRADIENT_SHAPE: Record<FillFx["style"], GradientShape> = { linear: "linear", radial: "radial", angle: "conical", reflected: "linear", diamond: "bilinear" };
/**
 * What fills an overlay or a stroke over the `W` × `H` painting, as the original's: the colour; the gradient across the layer's paint (or
 * the painting) at its angle, style and scale; or the pattern repeated from the paint's corner at its scale. Null while a gradient or a
 * pattern is still being read (the painting is drawn again once it is).
 */
export function fillPicture(f: FillFx, W: number, H: number, own: Uint8Array): HTMLCanvasElement | null {
  const c = newCanvas();
  (c.width = W), (c.height = H);
  const x = c.getContext("2d")!, b = f.align ? paintBox(own, W, H) : { x0: 0, y0: 0, x1: W, y1: H };
  if (f.fill === "color") {
    x.fillStyle = f.colour;
    x.fillRect(0, 0, W, H);
    return c;
  }
  if (f.fill === "pattern") {
    const img = resolveResource("pattern", f.pattern) as FilterImage | null;
    if (!img || f.scale <= 0) return img ? c : null;
    const t = newCanvas();
    (t.width = img.width), (t.height = img.height);
    t.getContext("2d")!.putImageData(new ImageData(new Uint8ClampedArray(img.data), img.width, img.height), 0, 0);
    const pat = x.createPattern(t, "repeat")!, k = f.scale / 100;
    pat.setTransform(new DOMMatrix([k, 0, 0, k, b.x0, b.y0]));
    x.fillStyle = pat;
    x.fillRect(0, 0, W, H);
    return c;
  }
  const g = resolveResource("gradient", f.gradient) as Gradient | null;
  if (!g) return null;
  const bw = b.x1 - b.x0, bh = b.y1 - b.y0;
  const cx = Math.trunc(b.x0 + bw / 2), cy = Math.trunc(b.y0 + bh / 2);
  const width = Math.trunc((bw * f.scale + 100) / 200), height = Math.trunc((bh * f.scale + 100) / 200);
  let angle = Math.trunc(f.angle), sx = 1, sy = 1;
  const corner = Math.trunc((Math.atan(bh / bw) * 180) / Math.PI + 0.5);
  if (angle < 0) angle += 360;
  if (angle >= 90 && angle < 180) (angle = 180 - angle), (sx = -1);
  else if (angle >= 180 && angle < 270) (angle -= 180), (sx = -1), (sy = -1);
  else if (angle >= 270 && angle <= 360) (angle = 360 - angle), (sy = -1);
  const tan = Math.tan((angle * Math.PI) / 180);
  const rx = angle <= corner ? width : Math.trunc(height / tan + 0.5), ry = angle <= corner ? Math.trunc(width * tan + 0.5) : height;
  const rc = Math.trunc(Math.sqrt(rx * rx + ry * ry) + 0.5), ox = sx * rx, oy = -sy * ry;
  const [start, end]: [[number, number], [number, number]] =
    f.style === "radial" ? [[cx, cy], [cx + rc, cy]] : f.style === "angle" ? [[cx, cy], [cx + ox, cy + oy]] : f.style === "reflected" ? [[cx - ox, cy - oy], [cx, cy]] : [[cx - ox, cy - oy], [cx + ox, cy + oy]];
  const px = paintGradient(g, { shape: GRADIENT_SHAPE[f.style], repeat: f.style === "reflected" ? "alternate" : "none", antiAlias: 0, reverse: f.reverse, dither: f.dither }, start, end, { x0: 0, y0: 0, x1: W, y1: H });
  x.putImageData(new ImageData(new Uint8ClampedArray(px), W, H), 0, 0);
  return c;
}

// ---- drawing a styled layer

type Ctx = CanvasRenderingContext2D;
/** A box of the painting, in px (x1, y1 past its end). */
type Box = { x0: number; y0: number; x1: number; y1: number };
/** The canvases made while a styled layer is drawn (null: none is being drawn: what is made is kept by the caller). */
let made: HTMLCanvasElement[] | null = null;
const newCanvas = (): HTMLCanvasElement => {
  const c = document.createElement("canvas");
  made?.push(c);
  return c;
};
/** A canvas filled with `colour` where `a` says (the effect's plane). */
function plane(a: Uint8Array, w: number, h: number, colour: string): HTMLCanvasElement {
  const c = newCanvas();
  (c.width = w), (c.height = h);
  const img = new ImageData(w, h), d = img.data, r = parseInt(colour.slice(1, 3), 16), g = parseInt(colour.slice(3, 5), 16), b = parseInt(colour.slice(5, 7), 16);
  for (let i = 0; i < a.length; i++) (d[i * 4] = r), (d[i * 4 + 1] = g), (d[i * 4 + 2] = b), (d[i * 4 + 3] = a[i]!);
  c.getContext("2d")!.putImageData(img, 0, 0);
  return c;
}
/** The original's effect opacity: its % as a byte, times the layer's opacity. */
const opacityOf = (pct: number, layer: number): number => (Math.round((255 / 100) * pct) / 255) * layer;

/** The padded alpha `a` (`w` wide, `pad` round it) cut to the painting's `W` × `H`. */
const unpad = (a: Uint8Array, w: number, pad: number, W: number, H: number): Uint8Array => {
  const o = new Uint8Array(W * H);
  for (let y = 0; y < H; y++) o.set(a.subarray((y + pad) * w + pad, (y + pad) * w + pad + W), y * W);
  return o;
};
/** `pic` kept only where `a` says (a W × H alpha), on a canvas of its own. */
function through(pic: HTMLCanvasElement, a: Uint8Array, W: number, H: number): HTMLCanvasElement {
  const c = newCanvas();
  (c.width = W), (c.height = H);
  const x = c.getContext("2d")!;
  x.drawImage(pic, 0, 0);
  x.globalCompositeOperation = "destination-in";
  x.drawImage(plane(a, W, H, "#000000"), 0, 0);
  return c;
}
/** `pic` laid over `x` through the alpha `a`, in place of what is there (the original's knockout: a copy through a selection). */
function replaceThrough(x: Ctx, pic: HTMLCanvasElement, a: Uint8Array, W: number, H: number): void {
  x.save();
  x.globalCompositeOperation = "destination-out";
  x.drawImage(plane(a, W, H, "#000000"), 0, 0);
  x.globalCompositeOperation = "lighter";
  x.drawImage(through(pic, a, W, H), 0, 0);
  x.restore();
}

/**
 * The layer `img` (the painting's size, its masks applied) drawn onto `x` with its style, as the original's projection plane: Drop Shadow
 * under it; the layer with Pattern, Gradient and Color Overlay, Satin, Inner Glow and Inner Shadow over it, kept only where the layer has
 * paint; the Stroke round its edge in place of what is there; Outer Glow over all. `blend` lays a picture of the painting's size over a
 * canvas by a mode at an opacity; `draw` draws a picture of the layer as the layer is drawn without a style (its opacity and mode).
 */
export function drawStyled(to: Ctx, image: CanvasImageSource & { width: number; height: number }, s: LayerStyle, layer: { opacity: number; blend?: string }, blend: (to: Ctx, pic: HTMLCanvasElement, mode: BlendMode, opacity: number, box: Box) => void, draw: (to: Ctx, pic: CanvasImageSource, box: Box) => void, area?: Box): void {
  // (every canvas made while it draws is let go of at the end, its pixels given back at once: left to the browser's clean-up, a big
  // painting's styled layers held gigabytes between two clean-ups)
  const was = made;
  made = [];
  try {
    drawStyledIn(to, image, s, layer, blend, draw, area);
  } finally {
    for (const c of made) (c.width = 0), (c.height = 0);
    made = was;
  }
}
function drawStyledIn(to: Ctx, image: CanvasImageSource & { width: number; height: number }, s: LayerStyle, layer: { opacity: number; blend?: string }, blend: (to: Ctx, pic: HTMLCanvasElement, mode: BlendMode, opacity: number, box: Box) => void, draw: (to: Ctx, pic: CanvasImageSource, box: Box) => void, area?: Box): void {
  // (the box being drawn and the effects' reach round it, as the original works out each effect only where it is needed; the whole
  // painting only when an effect depends on the whole layer: an overlay or stroke fill lined up with the layer, a bevel's texture)
  const whole = !area || wholeLayer(s);
  const box: Box = whole ? { x0: 0, y0: 0, x1: image.width, y1: image.height } : area!;
  const W = box.x1 - box.x0, H = box.y1 - box.y0, pad = styleReach(s), w = W + 2 * pad, h = H + 2 * pad;
  if (W <= 0 || H <= 0) return;
  const src = newCanvas();
  (src.width = w), (src.height = h);
  const sx = src.getContext("2d")!;
  // (the layer from the box's corner less the reach; past the painting's edge stays clear)
  const ix0 = Math.max(0, box.x0 - pad), iy0 = Math.max(0, box.y0 - pad), ix1 = Math.min(image.width, box.x1 + pad), iy1 = Math.min(image.height, box.y1 + pad);
  if (ix1 > ix0 && iy1 > iy0) sx.drawImage(image, ix0, iy0, ix1 - ix0, iy1 - iy0, ix0 - (box.x0 - pad), iy0 - (box.y0 - pad), ix1 - ix0, iy1 - iy0);
  const pp = sx.getImageData(0, 0, w, h).data, alpha = new Uint8Array(w * h), own = new Uint8Array(W * H), px = new Uint8ClampedArray(W * H * 4);
  for (let i = 0; i < w * h; i++) alpha[i] = pp[i * 4 + 3]!;
  // (a mode that takes what is under away where it is clear reaches past the paint)
  const clears = [layer.blend ?? "normal", s.dropShadow.on && s.dropShadow.blend, s.outerGlow.on && s.outerGlow.blend, s.bevel.on && s.bevel.shadowBlend, s.bevel.on && s.bevel.highlightBlend].some((m) => !!m && changesUnderClear(m));
  if (!whole && !clears) {
    // (only round the layer's paint, as the original works out effects in the layer's own bounds: past its reach every effect is
    // nothing, or kept only where there is paint, so the box drawn shrinks to the paint and the reach round it, the same pixels)
    let mx0 = w, my0 = -1, mx1 = -1, my1 = -1;
    for (let y = 0; y < h; y++) {
      const r = y * w;
      for (let x = 0; x < w; x++)
        if (alpha[r + x]) {
          if (my0 < 0) my0 = y;
          my1 = y;
          if (x < mx0) mx0 = x;
          if (x > mx1) mx1 = x;
        }
    }
    if (my0 < 0) return;
    const ox = box.x0 - pad, oy = box.y0 - pad;
    const tight: Box = { x0: Math.max(box.x0, ox + mx0 - pad), y0: Math.max(box.y0, oy + my0 - pad), x1: Math.min(box.x1, ox + mx1 + 1 + pad), y1: Math.min(box.y1, oy + my1 + 1 + pad) };
    if (tight.x1 <= tight.x0 || tight.y1 <= tight.y0) return;
    if (tight.x0 > box.x0 || tight.y0 > box.y0 || tight.x1 < box.x1 || tight.y1 < box.y1) return drawStyledIn(to, image, s, layer, blend, draw, tight);
  }
  for (let y = 0; y < H; y++) {
    own.set(alpha.subarray((y + pad) * w + pad, (y + pad) * w + pad + W), y * W);
    px.set(pp.subarray(((y + pad) * w + pad) * 4, ((y + pad) * w + pad + W) * 4), y * W * 4);
  }
  // (drawn in a picture of the box, then put back; the whole painting is its own box)
  const local = !whole;
  const sheet = (from: CanvasImageSource): HTMLCanvasElement => {
    const c = newCanvas();
    (c.width = W), (c.height = H);
    c.getContext("2d")!.drawImage(from, box.x0, box.y0, W, H, 0, 0, W, H);
    return c;
  };
  const x = local ? sheet(to.canvas).getContext("2d")! : to, img = local ? sheet(image) : image, full: Box = { x0: 0, y0: 0, x1: W, y1: H };
  // (what was under the layer, for the Stroke, which shows over it and not over the layer)
  const before = s.stroke.on ? (() => {
    const c = newCanvas();
    (c.width = W), (c.height = H);
    c.getContext("2d")!.drawImage(x.canvas, 0, 0);
    return c;
  })() : null;
  const put = (to: Ctx, kind: ShadowKind): void => {
    const f = s[kind];
    if (f.on) blend(to, plane(unpad(shadowAlpha(kind, f, s.globalAngle, alpha, w, h), w, pad, W, H), W, H, f.colour), f.blend, opacityOf(f.opacity, layer.opacity), full);
  };
  const fill = (to: Ctx, f: FillFx): void => {
    const pic = f.on ? fillPicture(f, W, H, own) : null;
    if (pic) blend(to, pic, f.blend, opacityOf(f.opacity, layer.opacity), full);
  };
  put(x, "dropShadow");
  const overlays = s.patternOverlay.on || s.gradientOverlay.on || s.colorOverlay.on || s.satin.on || s.innerGlow.on || s.innerShadow.on;
  if (!overlays) draw(x, img, full);
  else {
    // (what is under, with the layer drawn on it fully opaque, then the overlays; that kept only where the layer has paint)
    const t = newCanvas();
    (t.width = W), (t.height = H);
    const tx = t.getContext("2d")!;
    tx.drawImage(x.canvas, 0, 0);
    const solid = newCanvas();
    (solid.width = W), (solid.height = H);
    const so = solid.getContext("2d")!, sd = new ImageData(W, H);
    for (let i = 0; i < W * H; i++) (sd.data[i * 4] = px[i * 4]!), (sd.data[i * 4 + 1] = px[i * 4 + 1]!), (sd.data[i * 4 + 2] = px[i * 4 + 2]!), (sd.data[i * 4 + 3] = 255);
    so.putImageData(sd, 0, 0);
    draw(tx, solid, full);
    fill(tx, s.patternOverlay);
    fill(tx, s.gradientOverlay);
    if (s.colorOverlay.on) fill(tx, { ...s.gradientOverlay, ...s.colorOverlay, fill: "color" });
    if (s.satin.on) blend(tx, plane(unpad(satinAlpha(s.satin, alpha, w, h), w, pad, W, H), W, H, s.satin.colour), s.satin.blend, opacityOf(s.satin.opacity, layer.opacity), full);
    put(tx, "innerGlow");
    put(tx, "innerShadow");
    replaceThrough(x, t, own, W, H);
  }
  if (before) {
    const f = s.stroke, ring = unpad(strokeAlpha(f, alpha, w, h), w, pad, W, H), pic = fillPicture(f, W, H, own);
    if (pic) {
      const bx = before.getContext("2d")!;
      blend(bx, pic, f.blend, opacityOf(f.opacity, layer.opacity), full);
      replaceThrough(x, before, ring, W, H);
    }
  }
  put(x, "outerGlow");
  if (s.bevel.on) {
    const f = s.bevel, tex = f.textureOn ? (resolveResource("pattern", f.texturePattern) as FilterImage | null) : null;
    const { shadow, highlight } = bevelAlphas(f, s.globalAngle, alpha, w, h, tex);
    blend(x, plane(unpad(shadow, w, pad, W, H), W, H, f.shadowColour), f.shadowBlend, opacityOf(f.shadowOpacity, layer.opacity), full);
    blend(x, plane(unpad(highlight, w, pad, W, H), W, H, f.highlightColour), f.highlightBlend, opacityOf(f.highlightOpacity, layer.opacity), full);
  }
  if (local) {
    to.save();
    to.clearRect(box.x0, box.y0, W, H);
    to.drawImage(x.canvas, box.x0, box.y0);
    to.restore();
  }
}
/** Whether an effect of the style depends on the whole layer (its box or a texture's place), so it is worked out over the whole painting. */
function wholeLayer(s: LayerStyle): boolean {
  const lined = (f: FillFx): boolean => f.on && f.fill !== "color" && (f.align || f.fill === "pattern");
  return lined(s.patternOverlay) || lined(s.gradientOverlay) || (s.stroke.on && lined(s.stroke)) || (s.bevel.on && s.bevel.textureOn);
}
// ---- a style read from a file or a command: each value checked, anything else its default

const BLENDS: ReadonlyMap<string, string> = LAYER_BLEND_NAMES;
const HEXC = /^#[0-9a-f]{6}$/i;
export function cleanStyle(raw: unknown): LayerStyle | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const r = raw as Record<string, unknown>, d = defaultStyle();
  const num = (v: unknown, lo: number, hi: number, def: number): number => (typeof v === "number" && Number.isFinite(v) ? Math.min(hi, Math.max(lo, Math.round(v))) : def);
  const shadow = (v: unknown, def: ShadowFx): ShadowFx => {
    const o = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
    return {
      on: o["on"] === true,
      blend: BLENDS.has(o["blend"] as string) ? (o["blend"] as BlendMode) : def.blend,
      colour: typeof o["colour"] === "string" && HEXC.test(o["colour"]) ? o["colour"] : def.colour,
      opacity: num(o["opacity"], 0, 100, def.opacity),
      angle: num(o["angle"], -179, 180, def.angle),
      globalLight: typeof o["globalLight"] === "boolean" ? o["globalLight"] : def.globalLight,
      distance: num(o["distance"], 0, 500, def.distance),
      spread: num(o["spread"], 0, 100, def.spread),
      size: num(o["size"], 0, 250, def.size),
      noise: num(o["noise"], 0, 100, def.noise),
      antiAliased: o["antiAliased"] === true,
      knocksOut: typeof o["knocksOut"] === "boolean" ? o["knocksOut"] : def.knocksOut,
      technique: o["technique"] === "precise" ? "precise" : "softer",
      range: num(o["range"], 1, 100, def.range),
      source: o["source"] === "center" ? "center" : "edge",
    };
  };
  const co = (r["colorOverlay"] && typeof r["colorOverlay"] === "object" ? r["colorOverlay"] : {}) as Record<string, unknown>;
  const obj = (v: unknown): Record<string, unknown> => (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
  const blendOf = (v: unknown, def: BlendMode): BlendMode => (typeof v === "string" && BLENDS.has(v) ? v : def);
  const hex = (v: unknown, def: string): string => (typeof v === "string" && HEXC.test(v) ? v : def);
  const pick = <T extends string>(v: unknown, list: readonly T[], def: T): T => (list.includes(v as T) ? (v as T) : def);
  const text = (v: unknown, def: string): string => (typeof v === "string" && v ? v.slice(0, 300) : def);
  const fillOf = (v: unknown, def: FillFx): FillFx => {
    const o = obj(v);
    return { on: o["on"] === true, blend: blendOf(o["blend"], def.blend), opacity: num(o["opacity"], 0, 100, def.opacity), fill: pick(o["fill"], FILL_TYPES, def.fill), colour: hex(o["colour"], def.colour), gradient: text(o["gradient"], def.gradient), reverse: o["reverse"] === true, style: pick(o["style"], GRADIENT_STYLES, def.style), align: typeof o["align"] === "boolean" ? o["align"] : def.align, angle: num(o["angle"], -179, 180, def.angle), scale: num(o["scale"], 0, 100, def.scale), dither: o["dither"] === true, pattern: text(o["pattern"], def.pattern) };
  };
  return {
    on: r["on"] !== false,
    globalAngle: num(r["globalAngle"], -179, 180, 120),
    dropShadow: shadow(r["dropShadow"], d.dropShadow),
    innerShadow: shadow(r["innerShadow"], d.innerShadow),
    outerGlow: shadow(r["outerGlow"], d.outerGlow),
    innerGlow: shadow(r["innerGlow"], d.innerGlow),
    colorOverlay: {
      on: co["on"] === true,
      blend: BLENDS.has(co["blend"] as string) ? (co["blend"] as BlendMode) : d.colorOverlay.blend,
      colour: typeof co["colour"] === "string" && HEXC.test(co["colour"]) ? co["colour"] : d.colorOverlay.colour,
      opacity: num(co["opacity"], 0, 100, d.colorOverlay.opacity),
    },
    satin: (() => {
      const o = obj(r["satin"]), def = d.satin;
      return { on: o["on"] === true, blend: blendOf(o["blend"], def.blend), colour: hex(o["colour"], def.colour), opacity: num(o["opacity"], 0, 100, def.opacity), angle: num(o["angle"], -179, 180, def.angle), distance: num(o["distance"], 0, 250, def.distance), size: num(o["size"], 0, 250, def.size), antiAliased: o["antiAliased"] === true, invert: o["invert"] === true };
    })(),
    bevel: (() => {
      const o = obj(r["bevel"]), def = d.bevel, flag = (k: string, v: boolean): boolean => (typeof o[k] === "boolean" ? (o[k] as boolean) : v);
      return {
        on: o["on"] === true, style: pick(o["style"], BEVEL_STYLES, def.style), depth: num(o["depth"], 0, 100, def.depth), direction: o["direction"] === "down" ? "down" : "up", size: num(o["size"], 0, 250, def.size), soften: num(o["soften"], 0, 18, def.soften),
        angle: num(o["angle"], -179, 180, def.angle), globalLight: flag("globalLight", def.globalLight), altitude: num(o["altitude"], 0, 90, def.altitude), glossAntiAliased: o["glossAntiAliased"] === true,
        highlightBlend: blendOf(o["highlightBlend"], def.highlightBlend), highlightColour: hex(o["highlightColour"], def.highlightColour), highlightOpacity: num(o["highlightOpacity"], 0, 100, def.highlightOpacity),
        shadowBlend: blendOf(o["shadowBlend"], def.shadowBlend), shadowColour: hex(o["shadowColour"], def.shadowColour), shadowOpacity: num(o["shadowOpacity"], 0, 100, def.shadowOpacity),
        contourOn: o["contourOn"] === true, contourAntiAliased: o["contourAntiAliased"] === true, contourRange: num(o["contourRange"], 1, 100, def.contourRange),
        textureOn: o["textureOn"] === true, texturePattern: text(o["texturePattern"], def.texturePattern), textureScale: num(o["textureScale"], 0, 100, def.textureScale), textureDepth: num(o["textureDepth"], -1000, 1000, def.textureDepth), textureInvert: o["textureInvert"] === true, textureAlign: flag("textureAlign", def.textureAlign),
      };
    })(),
    gradientOverlay: fillOf(r["gradientOverlay"], d.gradientOverlay),
    patternOverlay: fillOf(r["patternOverlay"], d.patternOverlay),
    stroke: (() => {
      const o = obj(r["stroke"]);
      return { ...fillOf(o, d.stroke), size: num(o["size"], 0, 250, d.stroke.size), position: pick(o["position"], STROKE_POSITIONS, d.stroke.position) };
    })(),
  };
}
