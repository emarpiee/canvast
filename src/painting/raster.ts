/**
 * The paint of a stroke, worked out in numbers before it becomes pixels: each dab's coverage is computed at every pixel it reaches,
 * from its exact (sub-pixel) centre, and added up as fractions, so a soft brush fades smoothly however many dabs overlap, with no steps
 * from 8-bit rounding. Only when the stroke is shown does it become 8-bit pixels, with a little ordered noise so even a long, faint
 * gradient shows no bands.
 *
 * The brush mask is adapted from Krita's `KisGaussCircleMaskGenerator` and `KisAntialiasingFadeMaker1D`
 * (libs/image/kis_gauss_circle_mask_generator.cpp, libs/image/kis_antialiasing_fade_maker.h;
 * SPDX-FileCopyrightText: 2010 Lukáš Tvrdý, 2011 Geoffry Song; SPDX-License-Identifier: GPL-2.0-or-later), see THIRD_PARTY_NOTICES.md:
 * one formula for every hardness, the difference of two error functions, and the last pixel of the edge faded to nothing so the edge is
 * smooth at any size. A dab smaller than a pixel keeps its coverage by being spread over one, as Krita's supersampling does.
 */
import { TILE } from "./tiles";

export interface MaskSpec {
  /** Across, in px. */
  size: number;
  /** 0 soft from the centre to 1 a sharp edge. */
  hardness: number;
  /** 1 round, less: flat across `angle`. */
  roundness: number;
  angle: number;
}

/** The error function (Abramowitz and Stegun 7.1.26, within 1.5e-7). */
function erf(x: number): number {
  const s = x < 0 ? -1 : 1, a = Math.abs(x), t = 1 / (1 + 0.3275911 * a);
  const y = 1 - ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-a * a);
  return s * y;
}

/**
 * The coverage of a dab by distance from its centre: `lut[i]` at distance `i / STEPS` px, up to the radius (0 beyond). Krita's gaussian
 * mask: fade = 1 − hardness, the curve's centre and scale from it, then the antialiasing fade over the last pixel.
 */
const STEPS = 4;
const luts = new Map<string, Float32Array>();
export function profile(radius: number, hardness: number): Float32Array {
  const key = `${radius.toFixed(2)}|${hardness.toFixed(3)}`;
  const had = luts.get(key);
  if (had) return had;
  let fade = 1 - Math.max(0, Math.min(1, hardness));
  fade = Math.min(1 - 1e-6, Math.max(0.02, fade)); // (Krita keeps it off 0 and 1, where the formula has no value)
  const centre = (2.5 * (6761 * fade - 10000)) / (Math.SQRT2 * 6761 * fade);
  const norm = 1 / (2 * erf(centre));
  const distFactor = (Math.SQRT2 * 12500) / (6761 * fade * radius);
  const value = (d: number): number => Math.max(0, Math.min(1, norm * (erf(d * distFactor + centre) - erf(d * distFactor - centre))));
  const n = Math.ceil(radius * STEPS) + 2, lut = new Float32Array(n);
  const aaStart = Math.max(0, radius - 1), aaValue = value(aaStart);
  for (let i = 0; i < n; i++) {
    const d = i / STEPS;
    lut[i] = d >= radius ? 0 : d > aaStart ? aaValue * ((radius - d) / (radius - aaStart)) : value(d);
  }
  if (luts.size > 256) luts.delete(luts.keys().next().value!);
  luts.set(key, lut);
  return lut;
}

/** A paper grain, the same everywhere on the painting: 256 px square, repeated, soft at a few pixels' scale (value noise, two octaves). */
let grainTex: Float32Array | null = null;
export function grainAt(x: number, y: number): number {
  if (!grainTex) {
    const N = 256, t = new Float32Array(N * N), cell = (cx: number, cy: number, s: number): number => {
      let h = (((cx & 255) * 374761393 + (cy & 255) * 668265263 + s * 2246822519) >>> 0) ^ 0x9e3779b9;
      h = Math.imul(h ^ (h >>> 13), 1274126177);
      return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
    };
    for (const [scale, weight, seed] of [[3, 0.65, 1], [1.2, 0.35, 2]] as const)
      for (let j = 0; j < N; j++)
        for (let i = 0; i < N; i++) {
          const fx = i / scale, fy = j / scale, ix = Math.floor(fx), iy = Math.floor(fy), u = fx - ix, v = fy - iy;
          const w = Math.round(N / scale); // (the cells wrap so the texture repeats without a seam)
          const c00 = cell(ix % w, iy % w, seed), c10 = cell((ix + 1) % w, iy % w, seed), c01 = cell(ix % w, (iy + 1) % w, seed), c11 = cell((ix + 1) % w, (iy + 1) % w, seed);
          const su = u * u * (3 - 2 * u), sv = v * v * (3 - 2 * v);
          t[j * N + i] = t[j * N + i]! + weight * ((c00 * (1 - su) + c10 * su) * (1 - sv) + (c01 * (1 - su) + c11 * su) * sv);
        }
    grainTex = t;
  }
  return grainTex[((y & 255) << 8) | (x & 255)]!;
}

/** Ordered noise (a 4 × 4 Bayer matrix, 0 to 1) added before rounding to 8 bits, so smooth gradients show no bands. */
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map((v) => (v + 0.5) / 16);

/**
 * A stroke's coverage, 0 to 1 per pixel, as 32-bit floats in squares of the painting's tiles, made only where the stroke goes (a long
 * stroke on a large painting holds a few squares, not the whole sheet) and let go when the stroke ends.
 */
export class Coverage {
  private readonly tiles = new Map<number, Float32Array>();
  private readonly cols: number;
  constructor(readonly width: number, readonly height: number) {
    this.cols = Math.ceil(width / TILE);
  }
  private tile(tx: number, ty: number): Float32Array {
    const k = ty * this.cols + tx;
    let t = this.tiles.get(k);
    if (!t) this.tiles.set(k, (t = new Float32Array(TILE * TILE)));
    return t;
  }

  /**
   * One dab, `flow` (0 to 1) at full coverage: each pixel it reaches gets `flow × mask` more of what is left (paint over paint builds
   * up to full, never past it). `grain` takes paper texture out of it (0 none, 1 rough). Returns false when it reaches no pixel.
   */
  dab(cx: number, cy: number, m: MaskSpec, flow: number, grain: number): boolean {
    let r = m.size / 2, scale = flow;
    if (r < 0.75) {
      // (smaller than a pixel: spread over one, its coverage kept)
      scale *= (r * r) / (0.75 * 0.75);
      r = 0.75;
    }
    if (scale <= 0) return false;
    const lut = profile(r, m.hardness), last = lut.length - 1;
    const round = m.roundness >= 0.999, cos = Math.cos(m.angle), sin = Math.sin(m.angle), ky = 1 / Math.max(0.05, m.roundness);
    const x0 = Math.max(0, Math.floor(cx - r)), y0 = Math.max(0, Math.floor(cy - r));
    const x1 = Math.min(this.width, Math.ceil(cx + r)), y1 = Math.min(this.height, Math.ceil(cy + r));
    if (x0 >= x1 || y0 >= y1) return false;
    const r2 = r * r;
    for (let ty = Math.floor(y0 / TILE); ty <= Math.floor((y1 - 1) / TILE); ty++) {
      for (let tx = Math.floor(x0 / TILE); tx <= Math.floor((x1 - 1) / TILE); tx++) {
        const t = this.tile(tx, ty), bx = tx * TILE, by = ty * TILE;
        const ya = Math.max(y0, by), yb = Math.min(y1, by + TILE), xa = Math.max(x0, bx), xb = Math.min(x1, bx + TILE);
        for (let y = ya; y < yb; y++) {
          const dy = y + 0.5 - cy, row = (y - by) * TILE - bx;
          for (let x = xa; x < xb; x++) {
            const dx = x + 0.5 - cx;
            let d2: number;
            if (round) d2 = dx * dx + dy * dy;
            else {
              const u = dx * cos + dy * sin, v = (-dx * sin + dy * cos) * ky;
              d2 = u * u + v * v;
            }
            if (d2 >= r2) continue;
            const f = Math.sqrt(d2) * STEPS, i = f | 0;
            let a = i >= last ? 0 : lut[i]! + (lut[i + 1]! - lut[i]!) * (f - i);
            if (a <= 0) continue;
            if (grain > 0) {
              const n = grainAt(x, y);
              a *= 1 - grain * 0.9 * n * n;
            }
            const k = row + x, was = t[k]!;
            t[k] = was + (1 - was) * a * scale;
          }
        }
      }
    }
    return true;
  }

  /**
   * The box as pixels: `rgb` everywhere, alpha the coverage (times the selection's, where there is one), rounded to 8 bits with
   * ordered noise. Ready for `putImageData` at the box's corner.
   */
  pixels(b: { x0: number; y0: number; x1: number; y1: number }, rgb: readonly [number, number, number], sel: Uint8Array | null): ImageData {
    const w = b.x1 - b.x0, h = b.y1 - b.y0, img = new ImageData(w, h), out = img.data;
    const [R, G, B] = rgb;
    for (let y = b.y0; y < b.y1; y++) {
      const ty = Math.floor(y / TILE), by = ty * TILE, brow = (y & 3) << 2;
      let o = (y - b.y0) * w * 4;
      for (let x = b.x0; x < b.x1; ) {
        const tx = Math.floor(x / TILE), bx = tx * TILE, end = Math.min(b.x1, bx + TILE);
        const t = this.tiles.get(ty * this.cols + tx);
        if (!t) {
          o += (end - x) * 4;
          x = end;
          continue;
        }
        const row = (y - by) * TILE - bx;
        for (; x < end; x++, o += 4) {
          let a = t[row + x]!;
          if (a <= 0) continue;
          if (sel) a *= sel[y * this.width + x]! / 255;
          const v = Math.floor(a * 255 + BAYER[brow + (x & 3)]!);
          if (v <= 0) continue;
          out[o] = R;
          out[o + 1] = G;
          out[o + 2] = B;
          out[o + 3] = v > 255 ? 255 : v;
        }
      }
    }
    return img;
  }

  /** The coverage at a pixel (0 where the stroke has not been). */
  at(x: number, y: number): number {
    const t = this.tiles.get(Math.floor(y / TILE) * this.cols + Math.floor(x / TILE));
    return t ? t[(y % TILE) * TILE + (x % TILE)]! : 0;
  }

  /** Let every square go (the stroke ended). */
  clear(): void {
    this.tiles.clear();
  }
  get squares(): number {
    return this.tiles.size;
  }
}

/** "#rrggbb" as numbers. */
export const rgbOf = (hex: string): [number, number, number] => {
  const n = parseInt(hex.slice(1, 7), 16) || 0;
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};

/**
 * The selection's edge as lines (x1, y1, x2, y2 …, in painting px): marching squares over the alpha at half coverage, each crossing
 * placed between the two pixels by their alpha, so an antialiased selection gets a smooth edge. Drawn as marching ants at the screen's
 * own sharpness at any zoom, as Krita draws its selection outline.
 */
export function outline(a: Uint8Array, w: number, h: number): Float32Array {
  const out: number[] = [];
  const T = 127.5;
  const at = (x: number, y: number): number => (x < 0 || y < 0 || x >= w || y >= h ? 0 : a[y * w + x]!);
  const cross = (va: number, vb: number): number => (va === vb ? 0.5 : (T - va) / (vb - va));
  // (cells between pixel centres, one ring outside the painting so an edge at its border closes)
  for (let y = -1; y < h; y++) {
    for (let x = -1; x < w; x++) {
      const tl = at(x, y), tr = at(x + 1, y), br = at(x + 1, y + 1), bl = at(x, y + 1);
      const c = (tl > T ? 8 : 0) | (tr > T ? 4 : 0) | (br > T ? 2 : 0) | (bl > T ? 1 : 0);
      if (c === 0 || c === 15) continue;
      const cx = x + 0.5, cy = y + 0.5;
      const top = (): [number, number] => [cx + cross(tl, tr), cy];
      const right = (): [number, number] => [cx + 1, cy + cross(tr, br)];
      const bottom = (): [number, number] => [cx + cross(bl, br), cy + 1];
      const left = (): [number, number] => [cx, cy + cross(tl, bl)];
      const seg = (p: [number, number], q: [number, number]): void => void out.push(p[0], p[1], q[0], q[1]);
      switch (c) {
        case 1: case 14: seg(left(), bottom()); break;
        case 2: case 13: seg(bottom(), right()); break;
        case 3: case 12: seg(left(), right()); break;
        case 4: case 11: seg(top(), right()); break;
        case 6: case 9: seg(top(), bottom()); break;
        case 7: case 8: seg(left(), top()); break;
        case 5: seg(left(), top()); seg(bottom(), right()); break;
        case 10: seg(top(), right()); seg(left(), bottom()); break;
      }
    }
  }
  return Float32Array.from(out);
}

/** The edge's lines joined end to end into paths (so dashes run along the edge), as a Path2D. */
export function edgePath(seg: Float32Array): Path2D {
  const key = (x: number, y: number): string => `${Math.round(x * 64)},${Math.round(y * 64)}`;
  const n = seg.length / 4, used = new Uint8Array(n), ends = new Map<string, number[]>();
  for (let i = 0; i < n; i++)
    for (const e of [0, 1]) {
      const k = key(seg[i * 4 + e * 2]!, seg[i * 4 + e * 2 + 1]!);
      const l = ends.get(k);
      if (l) l.push(i);
      else ends.set(k, [i]);
    }
  const path = new Path2D();
  for (let s = 0; s < n; s++) {
    if (used[s]) continue;
    used[s] = 1;
    path.moveTo(seg[s * 4]!, seg[s * 4 + 1]!);
    let x = seg[s * 4 + 2]!, y = seg[s * 4 + 3]!;
    path.lineTo(x, y);
    for (;;) {
      const next = ends.get(key(x, y))?.find((j) => !used[j]);
      if (next === undefined) break;
      used[next] = 1;
      const fwd = key(seg[next * 4]!, seg[next * 4 + 1]!) === key(x, y);
      x = seg[next * 4 + (fwd ? 2 : 0)]!;
      y = seg[next * 4 + (fwd ? 3 : 1)]!;
      path.lineTo(x, y);
    }
  }
  return path;
}
