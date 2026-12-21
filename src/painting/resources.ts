/**
 * Patterns for brush textures: pictures repeated over the painting, whose lightness lets paint through or holds it back. "grain" is the
 * app's own paper grain; others come with brush files or from the painting resource folder.
 */
import type { Texture } from "./brushes";
import { grainAt } from "./raster";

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
  const key = `${t.pattern}|${t.scale}|${t.brightness}|${t.contrast}|${t.invert}|${t.cutoff.join(",")}`;
  const had = masks.get(key);
  if (had) return had;
  const p = t.pattern === "grain" ? (patterns.get("grain") ?? (patterns.set("grain", grainPattern()), patterns.get("grain")!)) : patterns.get(t.pattern);
  if (!p) return null;
  const k = t.scale > 0 ? t.scale : 1, w = Math.max(2, Math.round(p.w * k)), h = Math.max(2, Math.round(p.h * k)), v = new Float32Array(w * h);
  const [lo, hi, policy] = t.cutoff;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      // (read from the picture at this size: the pixel under the middle of this one)
      const sx = Math.min(p.w - 1, Math.floor(((x + 0.5) * p.w) / w)), sy = Math.min(p.h - 1, Math.floor(((y + 0.5) * p.h) / h)), o = (sy * p.w + sx) * 4;
      const gray = Math.floor((p.px[o]! * 11 + p.px[o + 1]! * 16 + p.px[o + 2]! * 5) / 32), alpha = p.px[o + 3]! / 255;
      let m = (gray / 255) * alpha + (1 - alpha);
      m -= t.brightness;
      m = (m - 0.5) * t.contrast + 0.5;
      m = m > 1 ? 1 : m < 0 ? 0 : m;
      if (t.invert) m = 1 - m;
      if (policy !== 0 && (m < lo / 255 || m > hi / 255)) m = policy === 1 ? 0 : 1;
      v[y * w + x] = m;
    }
  const out = { w, h, v };
  if (masks.size > 16) masks.delete(masks.keys().next().value!);
  masks.set(key, out);
  return out;
}

/**
 * The texture for one dab: a dab's coverage at a painting pixel made less by the pattern there. Multiply: coverage × pattern ×
 * strength; subtract: coverage less the pattern, more of it as the strength falls. `ox`, `oy`: the pattern's offset for this stroke.
 */
export function textureFn(t: Texture, strength: number, ox: number, oy: number): ((x: number, y: number, a: number) => number) | null {
  const m = maskOf(t);
  if (!m) return null;
  const { w, h, v } = m;
  const at = (x: number, y: number): number => v[((((y - oy) % h) + h) % h) * w + ((((x - ox) % w) + w) % w)]!;
  if (t.mode === "subtract") return (x, y, a) => Math.max(0, a - (at(x, y) + 1 - strength));
  return (x, y, a) => a * at(x, y) * strength;
}
