/**
 * Patterns for brush textures: pictures repeated over the painting, whose lightness lets paint through or holds it back. "grain" is the
 * app's own paper grain; others come with brush files or from the painting resource folder.
 */
import { TEXTURE_MODES, type Texture, type TextureMode } from "./brushes";
import type { NativeTexture } from "./native-dab";
import { grainAt } from "./raster";
import { lightnessBy } from "./tip";

interface Pattern {
  w: number;
  h: number;
  /** RGBA, as the picture is. */
  px: Uint8ClampedArray;
}
const patterns = new Map<string, Pattern>();
/** A pattern made known by its name. */
export function addPattern(name: string, w: number, h: number, px: Uint8ClampedArray): void {
  patterns.set(name, { w, h, px });
  masks.clear();
}
export const hasPattern = (name: string): boolean => name === "grain" || patterns.has(name);
export const patternNames = (): string[] => ["grain", ...patterns.keys()];
/** A pattern as a picture of its own size (null: not known yet). */
/** A pattern's pixels by its name (the grain made when asked), or null. */
export const patternData = (name: string): Pattern | null => (name === "grain" ? grainPattern() : (patterns.get(name) ?? null));
export function patternPicture(name: string): HTMLCanvasElement | null {
  const pt = name === "grain" ? grainPattern() : patterns.get(name);
  if (!pt) return null;
  const c = document.createElement("canvas");
  (c.width = pt.w), (c.height = pt.h);
  c.getContext("2d")!.putImageData(new ImageData(new Uint8ClampedArray(pt.px), pt.w, pt.h), 0, 0);
  return c;
}

function grainPattern(): Pattern {
  const N = 256, px = new Uint8ClampedArray(N * N * 4);
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      const v = Math.round(255 * (1 - 0.9 * grainAt(x, y) ** 2)), o = (y * N + x) * 4;
      px[o] = px[o + 1] = px[o + 2] = v;
      px[o + 3] = 255;
    }
  return { w: N, h: N, px };
}

/** A pattern turned into the texture's mask (0 to 1 per pixel), at its scale, lightness, contrast, invert and cut-off. */
export interface Mask {
  w: number;
  h: number;
  v: Float32Array;
}
const masks = new Map<string, Mask>();
export function maskOf(t: Texture): Mask | null {
  const key = `${t.pattern}|${t.scale}|${t.brightness}|${t.contrast}|${t.invert}|${t.neutral ?? 0.5}|${t.cutoff.join(",")}`;
  const had = masks.get(key);
  if (had) return had;
  const p = t.pattern === "grain" ? (patterns.get("grain") ?? (patterns.set("grain", grainPattern()), patterns.get("grain")!)) : patterns.get(t.pattern);
  if (!p) return null;
  const k = t.scale > 0 ? t.scale : 1, same = Math.abs(k - 1) < 1e-9;
  const w = same ? p.w : Math.max(2, Math.round(p.w * k)), h = same ? p.h : Math.max(2, Math.round(p.h * k)), v = new Float32Array(w * h);
  // (the picture at this size smoothly, as the original scales it: an average of what each pixel covers going down, blended going up)
  const px = same ? p.px : smoothResize(p.px, p.w, p.h, w, h);
  const [lo, hi, policy] = t.cutoff;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const o = (y * w + x) * 4;
      const gray = Math.floor((px[o]! * 11 + px[o + 1]! * 16 + px[o + 2]! * 5) / 32), alpha = px[o + 3]! / 255;
      let m = (gray / 255) * alpha + (1 - alpha);
      m -= t.brightness;
      m = (m - 0.5) * t.contrast + 0.5;
      m = m > 1 ? 1 : m < 0 ? 0 : m;
      if (t.invert) m = 1 - m;
      // (the neutral point, as the original's: two straight lines meeting at middle grey, so nothing is clipped)
      const np = t.neutral ?? 0.5;
      if (np !== 0.5) m = np === 1 || (np !== 0 && m <= np) ? m / (2 * np) : 0.5 + (m - np) / (2 - 2 * np);
      if (policy !== 0 && (m < lo / 255 || m > hi / 255)) m = policy === 1 ? 0 : 1;
      v[y * w + x] = m;
    }
  const out = { w, h, v };
  if (masks.size > 16) masks.delete(masks.keys().next().value!);
  masks.set(key, out);
  return out;
}

/** RGBA pixels at another size, smoothly: each axis in turn, a box average of what an output pixel covers when it shrinks and a
 * straight blend of its two nearest when it grows; colours weighed by their alpha so clear pixels lend no colour. */
export function smoothResize(src: Uint8ClampedArray, w: number, h: number, W: number, H: number): Uint8ClampedArray {
  // (one axis: `n` cells of `stride` apart become `N`, for each of `lines` lines `step` apart)
  const pass = (a: Float32Array, n: number, N: number, lines: number, stride: number, step: number, outStride: number, outStep: number): Float32Array => {
    const out = new Float32Array(Math.max(lines * outStep, N * outStride) + 4);
    const f = n / N;
    for (let l = 0; l < lines; l++)
      for (let i = 0; i < N; i++) {
        const o = l * outStep + i * outStride;
        if (f > 1) {
          const s0 = i * f, s1 = s0 + f;
          let r = 0, g = 0, b = 0, al = 0;
          for (let s = Math.floor(s0); s < Math.min(n, Math.ceil(s1)); s++) {
            const wgt = Math.min(s + 1, s1) - Math.max(s, s0), q = l * step + s * stride;
            r += a[q]! * wgt; g += a[q + 1]! * wgt; b += a[q + 2]! * wgt; al += a[q + 3]! * wgt;
          }
          out[o] = r / f; out[o + 1] = g / f; out[o + 2] = b / f; out[o + 3] = al / f;
        } else {
          const c = Math.max(0, Math.min(n - 1, (i + 0.5) * f - 0.5)), s = Math.floor(c), t = c - s, s2 = Math.min(n - 1, s + 1);
          const q = l * step + s * stride, q2 = l * step + s2 * stride;
          for (let ch = 0; ch < 4; ch++) out[o + ch] = a[q + ch]! * (1 - t) + a[q2 + ch]! * t;
        }
      }
    return out;
  };
  const pre = new Float32Array(w * h * 4);
  for (let i = 0; i < w * h; i++) {
    const al = src[i * 4 + 3]! / 255;
    pre[i * 4] = src[i * 4]! * al; pre[i * 4 + 1] = src[i * 4 + 1]! * al; pre[i * 4 + 2] = src[i * 4 + 2]! * al; pre[i * 4 + 3] = src[i * 4 + 3]!;
  }
  const across = pass(pre, w, W, h, 4, w * 4, 4, W * 4);
  const down = pass(across, h, H, W, W * 4, 4, W * 4, 4);
  const out = new Uint8ClampedArray(W * H * 4);
  for (let i = 0; i < W * H; i++) {
    const al = down[i * 4 + 3]!, k = al > 0 ? 255 / al : 0;
    out[i * 4] = Math.round(down[i * 4]! * k); out[i * 4 + 1] = Math.round(down[i * 4 + 1]! * k); out[i * 4 + 2] = Math.round(down[i * 4 + 2]! * k); out[i * 4 + 3] = Math.round(al);
  }
  return out;
}

/** A union of two opacities (a + b − ab), as the original's. */
const union = (a: number, b: number): number => a + b - a * b;
const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);
const dodge = (s: number, d: number): number => (s >= 1 ? (d <= 0 ? 0 : 1) : clamp01(d / (1 - s)));
const burn = (s: number, d: number): number => (d >= 1 ? 1 : s <= 0 ? 0 : 1 - Math.min(1, (1 - d) / s));
const overlay = (s: number, d: number): number => (d > 0.5 ? union(2 * d - 1, s) : 2 * d * s);
const hardMixSofter = (s: number, d: number): number => clamp01(3 * d - 2 * (1 - s));
/**
 * How the pattern (`s`, 0 to 1) changes a dab's coverage (`d`) in each texturing mode, at strength `k`, as the original's masking
 * modes do (with soft texturing: less texture as the strength falls).
 */
export function textureMode(mode: TextureMode, soft: boolean, k: number): (s: number, d: number) => number {
  const ik = 1 - k, h = 0.99 * k, ih = 1 - h;
  switch (mode) {
    case "subtract": return soft ? (s, d) => Math.max(0, d - s * k) : (s, d) => Math.max(0, d - (s + ik));
    case "darken": return soft ? (s, d) => Math.min(union(s, ik), d) : (s, d) => Math.min(s, d * k);
    case "overlay": return soft ? (s, d) => overlay(union(s, ik), d) : (s, d) => overlay(s, d * k);
    case "color-dodge": return soft ? (s, d) => dodge(s * k, d) : (s, d) => dodge(s, d * k);
    case "color-burn": return soft ? (s, d) => burn(union(s, ik), d) : (s, d) => burn(s, d * k);
    case "linear-dodge": return soft ? (s, d) => (d <= 0 ? 0 : Math.min(1, s * k + d)) : (s, d) => (d <= 0 ? 0 : Math.min(1, s + d * k));
    case "linear-burn": return soft ? (s, d) => Math.max(0, union(s, ik) + d - 1) : (s, d) => Math.max(0, s + d * k - 1);
    case "hard-mix": return soft ? (s, d) => (union(s, ik) + d > 1 ? 1 : 0) * union(d, k) : (s, d) => (s + d * k > 1 ? 1 : 0);
    case "hard-mix-softer": return soft ? (s, d) => hardMixSofter(s * k, d) : (s, d) => hardMixSofter(s, d * k);
    case "height": return soft ? (s, d) => clamp01(d / ih - s * h) : (s, d) => clamp01(d / ih - (s + ih));
    case "linear-height":
      return soft
        ? (s, d) => {
            const md = d / ih, st = s * h;
            return clamp01(Math.max(md * (1 - st), md - st));
          }
        : (s, d) => {
            const md = d / ih - ih;
            return clamp01(Math.max(md * (1 - s), md - s));
          };
    case "height-photoshop": return soft ? (s, d) => clamp01(d + d * 9 * k - s * k) : (s, d) => clamp01(d * 10 * k - s);
    case "linear-height-photoshop":
      return soft
        ? (s, d) => {
            const md = d + d * 9 * k, st = s * k;
            return clamp01(Math.max(md * (1 - st), md - st));
          }
        : (s, d) => {
            const md = d * 10 * k;
            return clamp01(Math.max((1 - s) * md, md - s));
          };
    default: return soft ? (s, d) => union(s, ik) * d : (s, d) => s * d * k;
  }
}

/**
 * A pixel brush's texture in Lightness Map or Gradient Map mode, as the original's: the dab's colour (`base`, 0 to 255) made lighter or
 * darker by the pattern's grey `s` (middle grey keeps it), or mixed toward the gradient's colour at `s` (`gradient`, 0 to 1 channels), by
 * the strength `k`. The dab's coverage is not changed.
 */
export function textureColour(k: number, gradient: ((t: number) => readonly number[] | null) | null): (s: number, base: readonly [number, number, number]) => readonly [number, number, number] {
  const c: [number, number, number] = [0, 0, 0], made: [number, number, number] = [0, 0, 0];
  if (gradient)
    return (s, base) => {
      const g = gradient(s) ?? [0, 0, 0];
      for (let i = 0; i < 3; i++) made[i] = k * g[i]! * 255 + (1 - k) * base[i]!;
      return made;
    };
  return (s, base) => {
    c[0] = base[0] / 255; c[1] = base[1] / 255; c[2] = base[2] / 255;
    lightnessBy(c, (s - 0.5) * k + 0.5);
    made[0] = c[0] * 255; made[1] = c[1] * 255; made[2] = c[2] * 255;
    return made;
  };
}

/** The texture for one dab: a dab's coverage at a painting pixel changed by the pattern there, by its mode. `ox`, `oy`: the pattern's
 * offset for this stroke. */
export function textureFn(t: Texture, strength: number, ox: number, oy: number): ((x: number, y: number, a: number) => number) | null {
  const m = maskOf(t);
  if (!m) return null;
  const { w, h, v } = m;
  const f = textureMode(t.mode, !!t.soft, strength);
  const at = (x: number, y: number, a: number): number => f(v[((((y - oy) % h) + h) % h) * w + ((((x - ox) % w) + w) % w)]!, a);
  // (what the compiled stamp needs to work it out itself, for a pattern placed on whole pixels)
  return Number.isInteger(ox) && Number.isInteger(oy) ? Object.assign(at, { native: { v, w, h, ox, oy, mode: TEXTURE_MODES.indexOf(t.mode), soft: !!t.soft, k: strength } satisfies NativeTexture }) : at;
}
/** Whether the graphics card paints this texture (its two plainest modes). */
