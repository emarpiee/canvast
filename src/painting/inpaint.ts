/**
 * Smart patch as the original does it: the painted-over part of a layer filled from the rest of the picture around it, by the
 * PatchMatch method (a field of best-matching patches found at random and spread to neighbours, refined from a small copy of the
 * picture up to full size, each pixel then voted from the patches that cover it).
 */
import type { Pixels } from "./fill";

const MAX_DIST = 65535;
const CHANNELS = 4;

/** A picture at one size with the pixels still to fill (mask 255) and the rest (0). */
interface Level {
  w: number;
  h: number;
  d: Uint8ClampedArray;
  m: Uint8Array;
}

/** A small, repeatable random number source (the same patch every time for the same picture). */
function random(seed: number): (range: number) => number {
  let s = seed >>> 0 || 1;
  return (range) => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    return (s >>> 0) % range;
  };
}

const copyLevel = (l: Level): Level => ({ w: l.w, h: l.h, d: l.d.slice(), m: l.m.slice() });

/** Any pixel to fill within `s` of (x, y). */
function containsMasked(l: Level, x: number, y: number, s: number): boolean {
  const y0 = Math.max(0, y - s), y1 = Math.min(l.h - 1, y + s), x0 = Math.max(0, x - s), x1 = Math.min(l.w - 1, x + s);
  for (let yy = y0; yy <= y1; yy++) for (let xx = x0; xx <= x1; xx++) if (l.m[yy * l.w + xx]) return true;
  return false;
}

// ---- half size, with the bicubic filter (stretched to the new size, as a scale down does)

const cubic = (t: number): number => {
  const a = -0.5, x = Math.abs(t);
  return x < 1 ? (a + 2) * x ** 3 - (a + 3) * x ** 2 + 1 : x < 2 ? a * x ** 3 - 5 * a * x ** 2 + 8 * a * x - 4 * a : 0;
};
/** Each new pixel's source pixels and their weights along one side, halving it. */
function halfWeights(n: number): Array<{ from: number; w: Float64Array }> {
  const out: Array<{ from: number; w: Float64Array }> = [];
  for (let i = 0; i < Math.floor(n / 2); i++) {
    const c = 2 * i + 0.5, from = Math.ceil(c - 4), to = Math.floor(c + 4), w = new Float64Array(to - from + 1);
    let sum = 0;
    for (let k = from; k <= to; k++) sum += w[k - from] = cubic((k - c) / 2);
    for (let k = 0; k < w.length; k++) w[k]! /= sum;
    out.push({ from, w });
  }
  return out;
}
/** A picture of `ch` channels (the colour ones weighted by alpha when there are four) at half size; past its edges is clear. */
function half(src: ArrayLike<number>, w: number, h: number, ch: number): Float64Array {
  const xs = halfWeights(w), ys = halfWeights(h), nw = xs.length, nh = ys.length, alpha = ch === 4;
  const p = new Float64Array(w * h * ch);
  for (let i = 0; i < w * h; i++) {
    const a = alpha ? src[i * 4 + 3]! / 255 : 1;
    for (let c = 0; c < ch; c++) p[i * ch + c] = alpha && c < 3 ? src[i * ch + c]! * a : src[i * ch + c]!;
  }
  // (across each row, then down each column)
  const tmp = new Float64Array(nw * h * ch);
  for (let y = 0; y < h; y++)
    for (let o = 0; o < nw; o++) {
      const { from, w: wt } = xs[o]!;
      for (let k = 0; k < wt.length; k++) {
        const sx = from + k;
        if (sx < 0 || sx >= w) continue;
        for (let c = 0; c < ch; c++) tmp[(y * nw + o) * ch + c]! += wt[k]! * p[(y * w + sx) * ch + c]!;
      }
    }
  const out = new Float64Array(nw * nh * ch);
  for (let o = 0; o < nh; o++) {
    const { from, w: wt } = ys[o]!;
    for (let x = 0; x < nw; x++)
      for (let k = 0; k < wt.length; k++) {
        const sy = from + k;
        if (sy < 0 || sy >= h) continue;
        for (let c = 0; c < ch; c++) out[(o * nw + x) * ch + c]! += wt[k]! * tmp[(sy * nw + x) * ch + c]!;
      }
  }
  if (alpha)
    for (let i = 0; i < nw * nh; i++) {
      const a = out[i * 4 + 3]! / 255;
      for (let c = 0; c < 3; c++) out[i * 4 + c] = a > 1e-6 ? out[i * 4 + c]! / a : 0;
    }
  return out;
}
const byte = (v: number): number => (v < 0 ? 0 : v > 255 ? 255 : Math.round(v));
/** The level at half size: only pixels still wholly to fill stay to fill, and they are cleared. */
function downsample(l: Level): Level {
  const nw = Math.floor(l.w / 2), nh = Math.floor(l.h / 2), img = half(l.d, l.w, l.h, 4), msk = half(l.m, l.w, l.h, 1);
  const d = new Uint8ClampedArray(nw * nh * 4), m = new Uint8Array(nw * nh);
  for (let i = 0; i < nw * nh; i++) {
    if (byte(msk[i]!) === 255) m[i] = 255;
    else for (let c = 0; c < 4; c++) d[i * 4 + c] = byte(img[i * 4 + c]!);
  }
  return { w: nw, h: nh, d, m };
}
/** The level made bigger by taking the nearest pixel. */
function upscale(l: Level, nw: number, nh: number): Level {
  const d = new Uint8ClampedArray(nw * nh * 4), m = new Uint8Array(nw * nh);
  for (let y = 0; y < nh; y++)
    for (let x = 0; x < nw; x++) {
      const xs = Math.floor((x * l.w) / nw), ys = Math.floor((y * l.h) / nh), s = ys * l.w + xs, t = y * nw + x;
      if (l.m[s]) m[t] = 255;
      else for (let c = 0; c < 4; c++) d[t * 4 + c] = l.d[s * 4 + c]!;
    }
  return { w: nw, h: nh, d, m };
}

// ---- the nearest-neighbour field: for each patch of the target, the best patch of the source found so far

const SIMILARITY = ((): Float32Array => {
  const sZero = 0.999, tHalf = 0.1, x = (sZero - 0.5) * 2, coef = (0.5 * Math.log((1 + x) / (1 - x))) / tHalf;
  const out = new Float32Array(MAX_DIST + 1);
  for (let i = 0; i < out.length; i++) out[i] = 0.5 - 0.5 * Math.tanh(coef * (i / out.length - tHalf));
  return out;
})();

class Field {
  fx: Int32Array;
  fy: Int32Array;
  fd: Int32Array;
  constructor(public input: Level, public output: Level, private readonly r: number, private readonly rand: (n: number) => number) {
    const n = input.w * input.h;
    this.fx = new Int32Array(n);
    this.fy = new Int32Array(n);
    this.fd = new Int32Array(n);
  }
  /** How unlike the target patch at (x, y) is the source patch at (xp, yp): 0 to MAX_DIST, a missing pixel counting as wholly unlike. */
  distance(x: number, y: number, xp: number, yp: number): number {
    const inp = this.input, out = this.output, r = this.r, ssdMax = CHANNELS * 255 * 255;
    let dist = 0, wsum = 0;
    for (let dy = -r; dy <= r; dy++)
      for (let dx = -r; dx <= r; dx++) {
        wsum += ssdMax;
        const xs = x + dx, ys = y + dy, xt = xp + dx, yt = yp + dy;
        if (xs < 0 || xs >= inp.w || ys < 0 || ys >= inp.h || inp.m[ys * inp.w + xs] || xt < 0 || xt >= out.w || yt < 0 || yt >= out.h || out.m[yt * out.w + xt]) {
          dist += ssdMax;
          continue;
        }
        const i = (ys * inp.w + xs) * 4, j = (yt * out.w + xt) * 4;
        let dsq = 0;
        for (let c = 0; c < 4; c++) {
          const v = inp.d[i + c]! - out.d[j + c]!;
          dsq += v * v;
        }
        dist += Math.round(Math.min(CHANNELS * MAX_DIST, dsq / ((255 * 255) / MAX_DIST)));
      }
    return wsum ? Math.floor(MAX_DIST * (dist / wsum)) : 0;
  }
  /** Each link's distance, and a few random tries for those that find nothing. */
  private settle(): void {
    const { w, h } = this.input;
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const i = y * w + x;
        this.fd[i] = this.distance(x, y, this.fx[i]!, this.fy[i]!);
        for (let k = 0; this.fd[i] === MAX_DIST && k < 20; k++) {
          this.fx[i] = this.rand(w + 1);
          this.fy[i] = this.rand(h + 1);
          this.fd[i] = this.distance(x, y, this.fx[i]!, this.fy[i]!);
        }
      }
  }
  randomize(): void {
    const { w, h } = this.input;
    for (let i = 0; i < w * h; i++) {
      this.fx[i] = this.rand(w + 1);
      this.fy[i] = this.rand(h + 1);
    }
    this.settle();
  }
  /** Taken from a smaller field, its links scaled up. */
  from(f: Field): void {
    const { w, h } = this.input, xs = w / f.input.w, ys = h / f.input.h;
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const lo = Math.min(Math.floor(y / ys), f.input.h - 1) * f.input.w + Math.min(Math.floor(x / xs), f.input.w - 1), i = y * w + x;
        this.fx[i] = Math.trunc(f.fx[lo]! * xs);
        this.fy[i] = Math.trunc(f.fy[lo]! * ys);
      }
    this.settle();
  }
  private better(i: number, x: number, y: number, xp: number, yp: number): void {
    const d = this.distance(x, y, xp, yp);
    if (d < this.fd[i]!) {
      this.fx[i] = xp;
      this.fy[i] = yp;
      this.fd[i] = d;
    }
  }
  private link(x: number, y: number, dir: number): void {
    const { w, h } = this.input, i = y * w + x;
    // (from the neighbour before, along the row and down the column, then random tries ever nearer)
    if (x - dir > 0 && x - dir < w) this.better(i, x, y, this.fx[i - dir]! + dir, this.fy[i - dir]!);
    if (y - dir > 0 && y - dir < h) this.better(i, x, y, this.fx[i - dir * w]!, this.fy[i - dir * w]! + dir);
    const ow = this.output.w, oh = this.output.h, xi = this.fx[i]!, yi = this.fy[i]!;
    for (let r = Math.max(ow, oh); r > 0; r = Math.floor(r / 2)) {
      const xp = Math.max(0, Math.min(ow - 1, xi + this.rand(2 * r) - r)), yp = Math.max(0, Math.min(oh - 1, yi + this.rand(2 * r) - r));
      this.better(i, x, y, xp, yp);
    }
  }
  minimize(passes: number): void {
    const { w, h } = this.input;
    for (let k = 0; k < passes; k++) {
      for (let y = 0; y < h - 1; y++) for (let x = 0; x < w; x++) if (this.fd[y * w + x]! > 0) this.link(x, y, 1);
      for (let y = h - 1; y >= 0; y--) for (let x = w - 1; x >= 0; x--) if (this.fd[y * w + x]! > 0) this.link(x, y, -1);
    }
  }
}

/** Colours mixed with whole weights summing to about 255 (rounded with the remainder carried on), each weighted by its alpha. */
function mix(src: Uint8ClampedArray, at: number[], ws: number[], wsum: number, dst: Uint8ClampedArray, j: number): void {
  const scale = 255 / (wsum + 0.001);
  let dif = 0, tw = 0, ta = 0, r = 0, g = 0, b = 0;
  for (let k = 0; k < at.length; k++) {
    const v1 = ws[k]! * scale + dif, v2 = Math.round(v1);
    dif = v1 - v2;
    const i = at[k]!, aw = src[i + 3]! * v2;
    tw += v2;
    ta += aw;
    r += src[i]! * aw;
    g += src[i + 1]! * aw;
    b += src[i + 2]! * aw;
  }
  if (tw <= 0) return;
  if (ta > 0) {
    dst[j] = r / ta;
    dst[j + 1] = g / ta;
    dst[j + 2] = b / ta;
  } else dst[j] = dst[j + 1] = dst[j + 2] = 0;
  dst[j + 3] = Math.min(255, ta / tw);
}

/** The target rebuilt from the source: each pixel voted by the patches covering it, by how alike each patch is. */
function expectation(f: Field, source: Level, target: Level, up: boolean, radius: number): void {
  const R = up ? radius * 2 : radius, nw = f.input.w, nh = f.input.h;
  const at: number[] = [], ws: number[] = [];
  for (let x = 0; x < target.w; x++)
    for (let y = 0; y < target.h; y++) {
      const j = (y * target.w + x) * 4;
      if (!containsMasked(source, x, y, R + 4)) {
        for (let c = 0; c < 4; c++) target.d[j + c] = source.d[j + c]!;
        continue;
      }
      at.length = ws.length = 0;
      let wsum = 0;
      for (let dx = -R; dx <= R; dx++)
        for (let dy = -R; dy <= R; dy++) {
          const xpt = x + dx, ypt = y + dy;
          let xst: number, yst: number, w: number;
          if (!up) {
            if (xpt < 0 || xpt >= nw || ypt < 0 || ypt >= nh) continue;
            const i = ypt * nw + xpt;
            xst = f.fx[i]!;
            yst = f.fy[i]!;
            w = SIMILARITY[f.fd[i]!]!;
          } else {
            if (xpt < 0 || xpt >> 1 >= nw || ypt < 0 || ypt >> 1 >= nh) continue;
            const i = (ypt >> 1) * nw + (xpt >> 1);
            xst = 2 * f.fx[i]! + (xpt % 2);
            yst = 2 * f.fy[i]! + (ypt % 2);
            w = SIMILARITY[f.fd[i]!]!;
          }
          const xs = xst - dx, ys = yst - dy;
          if (xs < 0 || xs >= source.w || ys < 0 || ys >= source.h || source.m[ys * source.w + xs]) continue;
          at.push((ys * source.w + xs) * 4);
          ws.push(w);
          wsum += w;
        }
      if (wsum < 1) continue;
      mix(source.d, at, ws, wsum, target.d, j);
    }
}

/**
 * The pixels of `img` where `mask` is set (any amount counts) filled from the rest, with patches `radius` px across from the centre:
 * the picture made smaller in halves until little is left to fill, then built back up level by level. Returns the new pixels.
 */
export function inpaint(img: Pixels, mask: Uint8Array, radius: number, seed = 1): Uint8ClampedArray {
  const initial: Level = { w: img.w, h: img.h, d: Uint8ClampedArray.from(img.d), m: Uint8Array.from(mask, (v) => (v > 0 ? 255 : 0)) };
  const rand = random(seed), pyramid: Level[] = [initial];
  let source = copyLevel(initial);
  const masked = (l: Level): boolean => l.m.some((v) => v);
  while (source.w > radius && source.h > radius && masked(source)) {
    source = downsample(source);
    pyramid.push(copyLevel(source));
  }
  const top = pyramid.length;
  // (the smallest target: the smallest source, with nothing left to fill)
  let target: Level = { ...copyLevel(source), m: new Uint8Array(source.w * source.h) };
  let field: Field | null = null;
  for (let level = top - 1; level > 0; level--) {
    source = pyramid[level]!;
    const f = new Field(target, source, radius, rand);
    if (field) f.from(field);
    else f.randomize();
    field = f;
    // (the EM-like rebuild: links settled, then the target voted again; the last time at the next size up, from that level's picture)
    const iterEM = Math.min(2 * level, 4), iterNNF = Math.min(5, 1 + level);
    let next: Level | null = null;
    for (let em = 1; em <= iterEM; em++) {
      if (next) {
        f.input = next;
        target = next;
        next = null;
      }
      for (let x = 0; x < target.w; x++)
        for (let y = 0; y < target.h; y++)
          if (!containsMasked(source, x, y, radius)) {
            const i = y * target.w + x;
            f.fx[i] = x;
            f.fy[i] = y;
            f.fd[i] = 0;
          }
      f.minimize(iterNNF);
      const last = em === iterEM, from = last ? pyramid[level - 1]! : pyramid[level]!;
      next = last ? upscale(target, from.w, from.h) : copyLevel(target);
      expectation(f, from, next, last, radius);
    }
    target = next!;
  }
  return target.d;
}

/** The Smart Patch tool's options, as the original's: how much picture around the patch it looks at, and its patches' radius. */
export interface SmartPatchOptions {
  /** 0 to 99: a wider area round what is painted over (slower). */
  accuracy: number;
  /** 2 to 8 px. */
  patchRadius: number;
}
export const SMART_PATCH_DEFAULTS: SmartPatchOptions = { accuracy: 50, patchRadius: 4 };
export function cleanSmartPatch(o: Partial<Record<keyof SmartPatchOptions, unknown>> | undefined): SmartPatchOptions {
  const v = (x: unknown, lo: number, hi: number, d: number): number => (typeof x === "number" && Number.isFinite(x) ? Math.max(lo, Math.min(hi, Math.round(x))) : d);
  return { accuracy: v(o?.accuracy, 0, 99, 50), patchRadius: v(o?.patchRadius, 2, 8, 4) };
}
