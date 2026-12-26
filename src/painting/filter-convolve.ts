/**
 * The Blur, Edge Detection, Emboss and Enhance filters built on a convolution, ported from the original's own maths for 8-bit RGBA.
 *
 * The heart is `convolve`: the original's spatial convolution worker. Each pixel's colour is weighted by its alpha (colour × alpha is
 * summed, alpha is summed), the sums are multiplied by 1 / the kernel's factor and the offset (× 255) is added, alpha is kept in 0..255,
 * the colour is divided by that alpha (all colour 0 where it is 0), and each value is rounded half up. Outside the image (and the box), the
 * nearest edge pixel repeats (the original's "repeat" border, which every filter here passes). The kernel is applied mirrored, as a true
 * convolution, with its centre at (size − 1) / 2. Large kernels go through an FFT and separable ones (the gaussians) through two 1D passes:
 * both give the same sums as the direct loop (only floating-point rounding differs).
 */
import { nativeConvolver, nativeFftSpace, nativeSeparable } from "./native-dab";
import { type FilterDef, type FilterIO, type FilterValues, bool, num, f2i, str } from "./filter-kit";
import type { PaintSetting } from "./tool-options";
import { lab16Into, rgb8OfLab16Into } from "./lab";

// ————————————————————————————————————————— reading round the box —————————————————————————————————————————

/** The layer's column (or row) in `src` for each painting coordinate `p0 + i`, the original's repeat border: inside the image and the box
 *  the layer is read; past them the nearest edge pixel repeats. */
function edgeMap(p0: number, n: number, boxStart: number, boxLen: number, imageLen: number, srcStart: number, srcLen: number): Int32Array {
  const lo = Math.max(Math.min(0, boxStart), srcStart), hi = Math.min(Math.max(imageLen, boxStart + boxLen) - 1, srcStart + srcLen - 1);
  const m = new Int32Array(n);
  for (let i = 0; i < n; i++) {
    const p = p0 + i;
    m[i] = (p < lo ? lo : p > hi ? hi : p) - srcStart;
  }
  return m;
}
const colsOf = (io: FilterIO, p0: number, n: number): Int32Array => edgeMap(p0, n, io.x0, io.w, io.width, io.x0 - io.ox, io.sw);
const rowsOf = (io: FilterIO, p0: number, n: number): Int32Array => edgeMap(p0, n, io.y0, io.h, io.height, io.y0 - io.oy, io.sh);

/** colour × alpha and alpha of the pixels at `cols` × `rows`, into `buf` (4 values a pixel, row after row). */
function readWeighted(io: FilterIO, cols: Int32Array, rows: Int32Array, buf: Float64Array, row0 = 0, nRows = rows.length): void {
  const s = io.src, sw = io.sw, w = cols.length;
  let o = 0;
  for (let j = row0; j < row0 + nRows; j++) {
    const base = rows[j]! * sw;
    for (let i = 0; i < w; i++) {
      const si = (base + cols[i]!) * 4, a = s[si + 3]!;
      buf[o] = s[si]! * a;
      buf[o + 1] = s[si + 1]! * a;
      buf[o + 2] = s[si + 2]! * a;
      buf[o + 3] = a;
      o += 4;
    }
  }
}

/** The box's own pixels as they were (the source the filters compare with). */
function boxPixels(io: FilterIO): Uint8ClampedArray {
  const out = new Uint8ClampedArray(io.w * io.h * 4);
  for (let y = 0; y < io.h; y++) {
    const si = ((y + io.oy) * io.sw + io.ox) * 4;
    out.set(io.src.subarray(si, si + io.w * 4), y * io.w * 4);
  }
  return out;
}

// ————————————————————————————————————————— the convolution —————————————————————————————————————————

/** A kernel as the original's: `w` × `h` weights row after row, its factor (the sum divides by it; 0 means 1) and its offset (× 255). */
interface Kernel {
  w: number;
  h: number;
  k: Float64Array;
  factor: number;
  offset: number;
}
const kernelOf = (w: number, h: number, k: Float64Array, factor: number, offset = 0): Kernel => ({ w, h, k, factor, offset });
const sumOf = (k: Float64Array): number => k.reduce((a, b) => a + b, 0);
/** How far a kernel reads round a pixel (its taps run from −(size−1)/2 to size−1−(size−1)/2). */
const reach = (k: { w: number; h: number }): number => Math.max(k.w - 1 - ((k.w - 1) >> 1), (k.w - 1) >> 1, k.h - 1 - ((k.h - 1) >> 1), (k.h - 1) >> 1);

const limit = (v: number): number => (v > 255 ? 255 : v >= 0 ? v : 0); // (NaN: the low bound, as the original's)

/** One pixel's sums written as the original writes them: alpha first, then colour divided by it, each rounded half up. */
function finish(dst: Uint8ClampedArray, di: number, r: number, g: number, b: number, a: number, fInv: number, off: number): void {
  const al = limit(a * fInv + off);
  if (al !== 0) {
    const inv = 1 / al;
    dst[di] = Math.floor(limit(r * fInv * inv + off) + 0.5);
    dst[di + 1] = Math.floor(limit(g * fInv * inv + off) + 0.5);
    dst[di + 2] = Math.floor(limit(b * fInv * inv + off) + 0.5);
  } else dst[di] = dst[di + 1] = dst[di + 2] = 0;
  dst[di + 3] = Math.floor(al + 0.5);
}
const factorInv = (f: number): number => (f ? 1 / f : 1);
/** Whether the first `n` values read are all zero (nothing under the kernel there: its sums are zero, exactly). */
const emptyRead = (buf: Float64Array, n: number): boolean => {
  for (let i = 0; i < n; i++) if (buf[i] !== 0) return false;
  return true;
};
/** Rows `y0`..`y0 + bh` and columns `x0`..`x0 + bw` of `dst` written as zero sums would be (the same bytes the full sums give there). */
function finishEmpty(dst: Uint8ClampedArray, w: number, x0: number, y0: number, bw: number, bh: number, fInv: number, off: number): void {
  for (let y = 0; y < bh; y++) for (let x = 0; x < bw; x++) finish(dst, ((y0 + y) * w + x0 + x) * 4, 0, 0, 0, 0, fInv, off);
}

/** The box convolved with `K` into `dst` (`w` × `h` RGBA), as the original's spatial worker. */
function convolve(io: FilterIO, K: Kernel, dst: Uint8ClampedArray): void {
  if (io.w <= 0 || io.h <= 0) return;
  if (K.w * K.h <= 121) convolveDirect(io, K, dst);
  else convolveFFT(io, K, dst);
}

function convolveDirect(io: FilterIO, K: Kernel, dst: Uint8ClampedArray, plain = false): void {
  const { w, h } = io, kw = K.w, kh = K.h, hx = (kw - 1) >> 1, hy = (kh - 1) >> 1, pw = w + kw - 1, band = 64;
  const cols = colsOf(io, io.x0 - hx, pw), fInv = factorInv(K.factor), off = 255 * K.offset;
  // the taps: weight and where its pixel is in the band, the kernel mirrored (a true convolution)
  const wt: number[] = [], at: number[] = [];
  for (let r = 0; r < kh; r++)
    for (let q = 0; q < kw; q++) {
      const v = K.k[r * kw + q]!;
      if (v !== 0) wt.push(v), at.push(((kh - 1 - r) * pw + (kw - 1 - q)) * 4);
    }
  const n = wt.length, W = Float64Array.from(wt), A = Int32Array.from(at);
  // (the band read straight into the compiled code's memory and summed there when it is ready: the same bytes)
  const nb = pw * (band + kh - 1) * 4, nat = plain ? null : nativeConvolver(nb, W, A, w, band);
  const buf = nat ? nat.buf : new Float64Array(nb);
  for (let y0 = 0; y0 < h; y0 += band) {
    const bh = Math.min(band, h - y0);
    readWeighted(io, cols, rowsOf(io, io.y0 + y0 - hy, bh + kh - 1), buf);
    // (a band with nothing under it: no sums to make)
    if (emptyRead(buf, pw * (bh + kh - 1) * 4)) {
      finishEmpty(dst, w, 0, y0, w, bh, fInv, off);
      continue;
    }
    if (nat) {
      const got = nat.run(bh, pw, fInv, off);
      // (its memory changed under the band: all of it again in JavaScript)
      if (!got) return convolveDirect(io, K, dst, true);
      dst.set(got, y0 * w * 4);
      continue;
    }
    for (let y = 0; y < bh; y++)
      for (let x = 0; x < w; x++) {
        const b = (y * pw + x) * 4;
        let sr = 0, sg = 0, sb = 0, sa = 0;
        for (let t = 0; t < n; t++) {
          const o = b + A[t]!, v = W[t]!;
          sr += v * buf[o]!;
          sg += v * buf[o + 1]!;
          sb += v * buf[o + 2]!;
          sa += v * buf[o + 3]!;
        }
        finish(dst, ((y0 + y) * w + x) * 4, sr, sg, sb, sa, fInv, off);
      }
  }
}

// —— FFT (radix 2), used for big kernels: the same sums as the direct loop ——
const fftTables = new Map<number, { rev: Uint32Array; cos: Float64Array; sin: Float64Array }>();
function tablesFor(n: number): { rev: Uint32Array; cos: Float64Array; sin: Float64Array } {
  let t = fftTables.get(n);
  if (!t) {
    const rev = new Uint32Array(n), bits = Math.round(Math.log2(n));
    for (let i = 0; i < n; i++) {
      let r = 0;
      for (let b = 0; b < bits; b++) r |= ((i >> b) & 1) << (bits - 1 - b);
      rev[i] = r;
    }
    const cos = new Float64Array(n >> 1 || 1), sin = new Float64Array(n >> 1 || 1);
    for (let i = 0; i < n >> 1; i++) (cos[i] = Math.cos((2 * Math.PI * i) / n)), (sin[i] = Math.sin((2 * Math.PI * i) / n));
    fftTables.set(n, (t = { rev, cos, sin }));
  }
  return t;
}
/** In place; `inverse` without the 1/n scale. */
function fft(re: Float64Array, im: Float64Array, n: number, inverse: boolean): void {
  if (n < 2) return;
  const { rev, cos, sin } = tablesFor(n);
  for (let i = 0; i < n; i++) {
    const j = rev[i]!;
    if (j > i) {
      let t = re[i]!;
      re[i] = re[j]!;
      re[j] = t;
      t = im[i]!;
      im[i] = im[j]!;
      im[j] = t;
    }
  }
  for (let size = 2; size <= n; size <<= 1) {
    const half = size >> 1, step = n / size;
    for (let i = 0; i < n; i += size)
      for (let j = 0, k = 0; j < half; j++, k += step) {
        const wr = cos[k]!, wi = inverse ? sin[k]! : -sin[k]!, a = i + j, b = a + half;
        const xr = re[b]! * wr - im[b]! * wi, xi = re[b]! * wi + im[b]! * wr;
        re[b] = re[a]! - xr;
        im[b] = im[a]! - xi;
        re[a] = re[a]! + xr;
        im[a] = im[a]! + xi;
      }
  }
}
const pow2 = (n: number): number => (n <= 1 ? 1 : 2 ** Math.ceil(Math.log2(n)));

/** 2D FFT of an `nx` × `ny` grid, rows `r0`..`r1` only for the row pass (the others are zero going in, or not read coming out). */
function fft2(re: Float64Array, im: Float64Array, nx: number, ny: number, inverse: boolean, r0: number, r1: number, cr: Float64Array, ci: Float64Array): void {
  const rows = (): void => {
    for (let y = r0; y < r1; y++) fft(re.subarray(y * nx, y * nx + nx), im.subarray(y * nx, y * nx + nx), nx, inverse);
  };
  if (!inverse) rows();
  if (ny > 1)
    for (let x = 0; x < nx; x++) {
      for (let y = 0; y < ny; y++) (cr[y] = re[y * nx + x]!), (ci[y] = im[y * nx + x]!);
      fft(cr, ci, ny, inverse);
      for (let y = 0; y < ny; y++) (re[y * nx + x] = cr[y]!), (im[y * nx + x] = ci[y]!);
    }
  if (inverse) rows();
}

/** The rows of a tile of the FFT's work over a box `h` high (one for a kernel worked directly): cut in bands between tiles, a box gives
 *  the same values (`FilterDef.bandStep`). */
function fftRows(K: Kernel | null, h: number): number {
  if (!K || K.w * K.h <= 121) return 1;
  return pow2(Math.min(h, Math.max(256, 2 * K.h)) + K.h - 1) - K.h + 1;
}
function convolveFFT(io: FilterIO, K: Kernel, dst: Uint8ClampedArray): void {
  const { w, h } = io, kw = K.w, kh = K.h, hx = (kw - 1) >> 1, hy = (kh - 1) >> 1;
  const nx = pow2(Math.min(w, Math.max(256, 2 * kw)) + kw - 1), ny = pow2(Math.min(h, Math.max(256, 2 * kh)) + kh - 1);
  const tw = nx - kw + 1, th = ny - kh + 1, n = nx * ny, scale = 1 / n, fInv = factorInv(K.factor), off = 255 * K.offset;
  const cr = new Float64Array(ny), ci = new Float64Array(ny);
  // (in the compiled code's memory, worked by its FFT when it is ready: the same values; grid k of six: kernel, then two channels' pairs)
  const sp = nativeFftSpace(6, nx, ny, tablesFor), g6 = sp ? sp.grid : Array.from({ length: 6 }, () => new Float64Array(n));
  const [kr, ki, ar, ai, br, bi] = g6 as [Float64Array, Float64Array, Float64Array, Float64Array, Float64Array, Float64Array];
  const f2 = (k: number, inverse: boolean, r0: number, r1: number): void => (sp ? sp.fft2(k, k + 1, inverse, r0, r1) : fft2(g6[k]!, g6[k + 1]!, nx, ny, inverse, r0, r1, cr, ci));
  kr.fill(0), ki.fill(0);
  for (let r = 0; r < kh; r++) for (let q = 0; q < kw; q++) kr[r * nx + q] = K.k[r * kw + q]!;
  f2(0, false, 0, kh);
  // two channels a grid (real, imaginary): the kernel is real, so each comes back on its own
  const buf = new Float64Array((tw + kw - 1) * 4 * (th + kh - 1));
  for (let ty = 0; ty < h; ty += th)
    for (let tx = 0; tx < w; tx += tw) {
      const bw = Math.min(tw, w - tx), bh = Math.min(th, h - ty), iw = bw + kw - 1, ih = bh + kh - 1;
      readWeighted(io, colsOf(io, io.x0 + tx - hx, iw), rowsOf(io, io.y0 + ty - hy, ih), buf);
      // (a tile with nothing under it: its transforms are all zero, so are its sums)
      if (emptyRead(buf, iw * ih * 4)) {
        finishEmpty(dst, w, tx, ty, bw, bh, fInv, off);
        continue;
      }
      ar.fill(0), ai.fill(0), br.fill(0), bi.fill(0);
      for (let y = 0; y < ih; y++)
        for (let x = 0; x < iw; x++) {
          const s = (y * iw + x) * 4, g = y * nx + x;
          ar[g] = buf[s]!;
          ai[g] = buf[s + 1]!;
          br[g] = buf[s + 2]!;
          bi[g] = buf[s + 3]!;
        }
      f2(2, false, 0, ih);
      f2(4, false, 0, ih);
      if (sp) sp.times(2, 3, 0, 1), sp.times(4, 5, 0, 1);
      else for (let g = 0; g < n; g++) {
        const xr = kr[g]!, xi = ki[g]!;
        let p = ar[g]!, q = ai[g]!;
        ar[g] = p * xr - q * xi;
        ai[g] = p * xi + q * xr;
        p = br[g]!;
        q = bi[g]!;
        br[g] = p * xr - q * xi;
        bi[g] = p * xi + q * xr;
      }
      f2(2, true, kh - 1, kh - 1 + bh);
      f2(4, true, kh - 1, kh - 1 + bh);
      for (let y = 0; y < bh; y++)
        for (let x = 0; x < bw; x++) {
          const g = (y + kh - 1) * nx + x + kw - 1;
          finish(dst, ((ty + y) * w + tx + x) * 4, ar[g]! * scale, ai[g]! * scale, br[g]! * scale, bi[g]! * scale, fInv, off);
        }
    }
}

/** A 1D convolution of lines of 4 interleaved channels: `len` in, `len − k + 1` out (out[x] = Σ k[q]·in[x + k−1−q]); direct for short
 *  kernels, an FFT for long ones. */
function lineConvolver(k: Float64Array, len: number): (inp: Float64Array, out: Float64Array) => void {
  const kl = k.length, outLen = len - kl + 1;
  if (kl <= 32)
    return (inp, out) => {
      // (a line with nothing in it gives nothing)
      let some = false;
      for (let x = 0; x < len * 4 && !some; x++) some = inp[x] !== 0;
      if (!some) return void out.fill(0, 0, outLen * 4);
      for (let x = 0; x < outLen; x++) {
        let s0 = 0, s1 = 0, s2 = 0, s3 = 0;
        for (let q = 0; q < kl; q++) {
          const v = k[q]!, o = (x + kl - 1 - q) * 4;
          s0 += v * inp[o]!;
          s1 += v * inp[o + 1]!;
          s2 += v * inp[o + 2]!;
          s3 += v * inp[o + 3]!;
        }
        out[x * 4] = s0;
        out[x * 4 + 1] = s1;
        out[x * 4 + 2] = s2;
        out[x * 4 + 3] = s3;
      }
    };
  const n = pow2(len), kr = new Float64Array(n), ki = new Float64Array(n);
  kr.set(k);
  fft(kr, ki, n, false);
  const ar = new Float64Array(n), ai = new Float64Array(n), br = new Float64Array(n), bi = new Float64Array(n), sc = 1 / n;
  // (each pair of channels is one complex line; a pair with nothing in it gives nothing, so its sums are skipped: the same numbers)
  const pair = (re: Float64Array, im: Float64Array): void => {
    fft(re, im, n, false);
    for (let g = 0; g < n; g++) {
      const xr = kr[g]!, xi = ki[g]!, p = re[g]!, q = im[g]!;
      re[g] = p * xr - q * xi;
      im[g] = p * xi + q * xr;
    }
    fft(re, im, n, true);
  };
  return (inp, out) => {
    let first = false, second = false;
    for (let x = 0; x < len * 4; x += 4) {
      if (inp[x] || inp[x + 1]) first = true;
      if (inp[x + 2] || inp[x + 3]) second = true;
    }
    if (first) {
      ar.fill(0), ai.fill(0);
      for (let x = 0; x < len; x++) (ar[x] = inp[x * 4]!), (ai[x] = inp[x * 4 + 1]!);
      pair(ar, ai);
    }
    if (second) {
      br.fill(0), bi.fill(0);
      for (let x = 0; x < len; x++) (br[x] = inp[x * 4 + 2]!), (bi[x] = inp[x * 4 + 3]!);
      pair(br, bi);
    }
    for (let x = 0; x < outLen; x++) {
      const g = x + kl - 1;
      out[x * 4] = first ? ar[g]! * sc : 0;
      out[x * 4 + 1] = first ? ai[g]! * sc : 0;
      out[x * 4 + 2] = second ? br[g]! * sc : 0;
      out[x * 4 + 3] = second ? bi[g]! * sc : 0;
    }
  };
}

/** A kernel that is a column `v` times a row `h` (the gaussians), convolved as a row pass then a column pass: the same sums as the full
 *  2D kernel, since the weighted colour and alpha are summed with no rounding between the passes. */
function convolveSeparable(io: FilterIO, hk: Float64Array, vk: Float64Array, factor: number, dst: Uint8ClampedArray): void {
  const { w, h } = io, kx = hk.length, ky = vk.length, hx = (kx - 1) >> 1, hy = (ky - 1) >> 1, ih = h + ky - 1, fInv = factorInv(factor);
  if (w <= 0 || h <= 0) return;
  let S = kx <= 32 ? 256 : pow2(Math.max(2 * kx, 256 + kx - 1)) - kx + 1;
  S = Math.max(1, Math.min(S, w, Math.max(64, Math.floor(16e6 / (4 * ih)))));
  // (in the compiled code when it is ready: the same bytes)
  if (nativeSeparable(io.src, io.sw, w, h, hk, vk, fInv, S, colsOf(io, io.x0 - hx, w + kx - 1), rowsOf(io, io.y0 - hy, ih), dst, tablesFor)) return;
  const rows = rowsOf(io, io.y0 - hy, ih), mid = new Float64Array(ih * S * 4), col = new Float64Array(ih * 4), outCol = new Float64Array(h * 4);
  const vconv = lineConvolver(vk, ih);
  for (let cs = 0; cs < w; cs += S) {
    const sw = Math.min(S, w - cs), iw = sw + kx - 1, cols = colsOf(io, io.x0 + cs - hx, iw);
    const row = new Float64Array(iw * 4), out = new Float64Array(sw * 4), hconv = lineConvolver(hk, iw);
    for (let j = 0; j < ih; j++) {
      readWeighted(io, cols, rows, row, j, 1);
      hconv(row, out);
      mid.set(out, j * sw * 4);
    }
    for (let c = 0; c < sw; c++) {
      for (let j = 0; j < ih; j++) {
        const s = (j * sw + c) * 4;
        col[j * 4] = mid[s]!;
        col[j * 4 + 1] = mid[s + 1]!;
        col[j * 4 + 2] = mid[s + 2]!;
        col[j * 4 + 3] = mid[s + 3]!;
      }
      vconv(col, outCol);
      for (let y = 0; y < h; y++) finish(dst, (y * w + cs + c) * 4, outCol[y * 4]!, outCol[y * 4 + 1]!, outCol[y * 4 + 2]!, outCol[y * 4 + 3]!, fInv, 0);
    }
  }
}

// ————————————————————————————————————————— kernels —————————————————————————————————————————

/** The original's gaussian: sigma = 0.3·radius + 0.3, size 6·⌈sigma⌉ + 1, the normal curve's values (not normalised). */
const gaussSigma = (r: number): number => 0.3 * r + 0.3;
const gaussSize = (r: number): number => 6 * Math.ceil(gaussSigma(r)) + 1;
function gaussLine(r: number): Float64Array {
  const n = gaussSize(r), s = gaussSigma(r), m = 1 / Math.sqrt(2 * Math.PI * s * s), e = 1 / (2 * s * s), c = n >> 1, k = new Float64Array(n);
  for (let x = 0; x < n; x++) {
    const d = c - x;
    k[x] = m * Math.exp(-d * d * e);
  }
  return k;
}
/** The original's gaussian blur: the full 2D kernel (column × row) normalised by its sum, read past the edges by repeating them. */
export function gaussianBlur(io: FilterIO, xr: number, yr: number, dst: Uint8ClampedArray): void {
  const hk = gaussLine(xr), vk = gaussLine(yr);
  let f = 0;
  for (let i = 0; i < hk.length; i++) for (let j = 0; j < vk.length; j++) f += vk[j]! * hk[i]!;
  convolveSeparable(io, hk, vk, f, dst);
}
export const gaussReach = (r: number): number => gaussSize(r) >> 1;
/** A gaussian blur's band step: in bands only while both its lines are worked directly, in strips its height does not change (an FFT
 *  along a column, or narrower strips for a tall box, is of the box's height: its rounding changes with it). */
const gaussRows = (xr: number, yr: number, h: number): number => (gaussSize(xr) > 32 || gaussSize(yr) > 32 || h + gaussSize(yr) - 1 > 15_000 ? h : 1);

/** A quint8 conversion of a double as the original's (towards zero; NaN gives 0). */
const u8 = (v: number): number => (v | 0) & 255;

/** The original's circle and rectangle brush masks (antialiased, 2 spikes) made into a kernel: each cell is 255 − the mask's value at its
 *  centre, turned by `angle`, and the factor is their sum. `fh`, `fv` are the fades (the original divides and multiplies them back by 2). */
function maskKernel(rect: boolean, diameter: number, ratio: number, fh: number, fv: number, angle: number): Kernel {
  const width = Math.trunc(diameter + 0.5), height = Math.trunc(diameter * ratio + 0.5), sw = diameter, sh = diameter * ratio;
  const empty = ratio === 0 || diameter === 0, hf = 2 * (0.5 * fh), vf = 2 * (0.5 * fv);
  const xc = 2 / sw, yc = 2 / sh, xf = hf === 0 ? 1 : 2 / (hf * sw), yf = vf === 0 ? 1 : 2 / (vf * sh);
  const valueAt = (x: number, y: number): number => {
    if (empty) return 255;
    if (rect) {
      let xr = Math.abs(x), yr = Math.abs(y);
      const nx = xr * xc, ny = yr * yc;
      if (nx > 1 || ny > 1) return 255;
      xr += 1;
      yr += 1;
      const fx = xr * xf, fy = yr * yf, fxn = (nx * (fx - 1)) / (fx - nx), fyn = (ny * (fy - 1)) / (fy - ny);
      let v = 0;
      if (fx > 1) v = fxn;
      if (fxn < fyn && fy > 1) v = fyn;
      return u8(v * 255);
    }
    let xr = x, yr = Math.abs(y);
    const n = (xr * xc) ** 2 + (yr * yc) ** 2;
    if (n > 1) return 255;
    xr = Math.abs(xr) + 1;
    yr = Math.abs(yr) + 1;
    const nf = (xr * xf) ** 2 + (yr * yf) ** 2;
    if (nf < 1) return 0;
    return u8((255 * n * (nf - 1)) / (nf - n));
  };
  const k = new Float64Array(Math.max(0, width * height)), ca = Math.cos(angle), sa = Math.sin(angle), cx = 0.5 * width - 0.5, cy = 0.5 * height - 0.5;
  let f = 0;
  for (let r = 0; r < height; r++)
    for (let c = 0; c < width; c++) {
      const x_ = c - cx, y_ = r - cy, v = 255 - valueAt(ca * x_ - sa * y_, sa * x_ + ca * y_);
      k[r * width + c] = v;
      f += v;
    }
  return kernelOf(width, height, k, f);
}

// —— the original draws two kernels with its toolkit's painter (antialiased) on a black picture and reads the red channel back ——

/** The toolkit's 8-bit multiply (x·a / 255, rounded its way). */
const byteMul = (x: number, a: number): number => {
  const t = x * a;
  return (t + (t >> 8) + 0x80) >> 8;
};

/** A one-pixel antialiased line as the toolkit's thin-line drawer makes it (26.6 fixed point, two pixels across the line, ends a fraction of
 *  a pixel; square caps add half a pixel at each end), calling `plot(x, y, coverage)`. */
function thinLine(x1f: number, y1f: number, x2f: number, y2f: number, caps: boolean, plot: (x: number, y: number, c: number) => void): void {
  let x1 = Math.trunc(x1f * 64), y1 = Math.trunc(y1f * 64), x2 = Math.trunc(x2f * 64), y2 = Math.trunc(y2f * 64);
  const dx = x2 - x1, dy = y2 - y1, sh8 = (v: number): number => Math.floor(v / 256) & 255, hi = (v: number): number => Math.floor(v / 65536);
  const across = (major: number, minor: number, c: number, vertical: boolean): void => {
    const a = sh8(minor);
    if (vertical) plot(hi(minor), major, ((255 - a) * c) >> 6), plot(hi(minor) + 1, major, (a * c) >> 6);
    else plot(major, hi(minor), ((255 - a) * c) >> 6), plot(major, hi(minor) + 1, (a * c) >> 6);
  };
  const run = (vertical: boolean, m1: number, m2: number, n1: number, inc: number): void => {
    let pos = (n1 - 32) * 1024;
    pos -= Math.floor((((m1 & 63) - 32) * inc) / 64);
    if (caps) (m1 -= 32), (pos -= Math.floor(inc / 2)), (m2 += 32);
    let m = m1 >> 6;
    const ms = m2 >> 6, startA = m === ms ? m2 - m1 : 64 - (m1 & 63), endA = m === ms ? 0 : m2 & 63;
    across(m, pos, startA, vertical);
    pos += inc;
    for (++m; m < ms; m++, pos += inc) across(m, pos, 64, vertical);
    if (endA) across(m, pos, endA, vertical);
  };
  if (Math.abs(dx) < Math.abs(dy)) {
    const inc = Math.trunc((dx * 65536) / dy);
    if (y1 > y2) [x1, x2, y1, y2] = [x2, x1, y2, y1];
    run(true, y1, y2, x1, inc);
  } else {
    if (!dx) return;
    const inc = Math.trunc((dy * 65536) / dx);
    if (x1 > x2) [x1, x2, y1, y2] = [x2, x1, y2, y1];
    run(false, x1, x2, y1, inc);
  }
}

/** The area of convex polygon `pts` inside the pixel at (px, py), 0..1. */
function pixelArea(pts: readonly (readonly [number, number])[], px: number, py: number): number {
  let poly = pts.map((p) => [p[0], p[1]] as [number, number]);
  const clip = (inside: (p: [number, number]) => number): void => {
    const out: [number, number][] = [];
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i]!, b = poly[(i + 1) % poly.length]!, da = inside(a), db = inside(b);
      if (da >= 0) out.push(a);
      if ((da >= 0) !== (db >= 0)) {
        const t = da / (da - db);
        out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
      }
    }
    poly = out;
  };
  clip((p) => p[0] - px);
  clip((p) => px + 1 - p[0]);
  clip((p) => p[1] - py);
  clip((p) => py + 1 - p[1]);
  let s = 0;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i]!, b = poly[(i + 1) % poly.length]!;
    s += a[0] * b[1] - b[0] * a[1];
  }
  return Math.abs(s) / 2;
}

/** The original's lens-blur kernel: the iris polygon (radius, rotation in degrees, 3..8 sides) filled white, antialiased, with the
 *  painter's default 1-pixel black outline drawn over it; null when the original draws nothing (radius under 1). */
function lensKernel(shape: string, radius: number, rotation: number): Kernel | null {
  const sides = { Triangle: 3, "Quadrilateral (4)": 4, "Pentagon (5)": 5, "Hexagon (6)": 6, "Heptagon (7)": 7, "Octagon (8)": 8 }[shape];
  if (radius < 1 || !sides) return null;
  const b = (rotation * Math.PI) / 180, ca = Math.cos(b), sa = Math.sin(b), s = radius * 2;
  const pts: [number, number][] = [];
  for (let i = 0, ang = 0; i < sides; i++, ang += (2 * Math.PI) / sides) {
    const x = 0.5 * Math.cos(ang) * s, y = 0.5 * Math.sin(ang) * s;
    pts.push([x * ca - y * sa, x * sa + y * ca]);
  }
  const minX = Math.min(...pts.map((p) => p[0])), maxX = Math.max(...pts.map((p) => p[0])), minY = Math.min(...pts.map((p) => p[1])), maxY = Math.max(...pts.map((p) => p[1]));
  const W = Math.ceil(maxX) - Math.floor(minX), H = Math.ceil(maxY) - Math.floor(minY);
  const p = pts.map(([x, y]) => [x - minX, y - minY] as [number, number]), red = new Uint8Array(W * H);
  // the fill: coverage 0..255 from the area (the toolkit's rasteriser counts 256ths, a full pixel stays 255)
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) red[y * W + x] = Math.min(255, Math.floor(pixelArea(p, x, y) * 256));
  // the outline: each edge, then the closing one, no caps, black over the fill
  const plot = (x: number, y: number, c: number): void => {
    if (x < 0 || y < 0 || x >= W || y >= H) return;
    red[y * W + x] = byteMul(red[y * W + x]!, 255 - c);
  };
  for (let i = 0; i < sides; i++) thinLine(p[i]![0], p[i]![1], p[(i + 1) % sides]![0], p[(i + 1) % sides]![1], false, plot);
  const k = Float64Array.from(red);
  return kernelOf(W, H, k, sumOf(k));
}

/** The original's motion-blur kernel: a white 1-pixel antialiased line with square caps, `length` long at `angle` degrees, through the
 *  centre of a (2·⌈|half width|⌉+1) × (2·⌈|half height|⌉+1) picture. */
function motionSize(angle: number, length: number): { hw: number; hh: number; kw: number; kh: number; dx: number; dy: number } {
  const a = (angle * Math.PI) / 180, dx = 0.5 * length * Math.cos(a), dy = 0.5 * length * Math.sin(a);
  const hw = Math.ceil(Math.abs(dx)), hh = Math.ceil(Math.abs(dy));
  return { hw, hh, kw: 2 * hw + 1, kh: 2 * hh + 1, dx, dy };
}
function motionKernel(angle: number, length: number): Kernel {
  const { kw, kh, dx, dy } = motionSize(angle, length), red = new Uint8Array(kw * kh), cx = 0.5 * kw, cy = 0.5 * kh;
  thinLine(cx - dx, cy - dy, cx + dx, cy + dy, true, (x, y, c) => {
    if (x < 0 || y < 0 || x >= kw || y >= kh) return;
    red[y * kw + x] = byteMul(255, c) + byteMul(red[y * kw + x]!, 255 - c);
  });
  const k = Float64Array.from(red);
  return kernelOf(kw, kh, k, sumOf(k));
}

// —— edge detection kernels, as the original builds them (its "horizontal" matrix varies down the rows) ——
type EdgeType = "prewitt" | "sobol" | "simple";
const edgeSize = (r: number): number => Math.max(Math.trunc(2 * Math.ceil(gaussSigma(r)) + 1), 3);
function edgeKernel(vertical: boolean, r: number, type: EdgeType, denormalize: boolean, reverse: boolean): Kernel {
  const n = edgeSize(r), c = n >> 1, d = (i: number): number => (reverse ? i - c : c - i);
  let w = n, h = n;
  let k: Float64Array;
  if (type === "simple") {
    k = new Float64Array(n);
    for (let i = 0; i < n; i++) k[i] = i === c ? 0 : 1 / d(i);
    if (vertical) h = 1;
    else w = 1;
  } else {
    k = new Float64Array(n * n);
    for (let x = 0; x < n; x++) // x: the row, y: the column
      for (let y = 0; y < n; y++) {
        const xd = d(x), yd = d(y);
        k[x * n + y] = type === "prewitt" ? (vertical ? yd : xd) : x === c && y === c ? 0 : (vertical ? yd : xd) / (xd * xd + yd * yd);
      }
  }
  if (denormalize) return kernelOf(w, h, k, 1, 0.5);
  let f = 0; // the matrix's sum, column after column
  for (let col = 0; col < w; col++) for (let row = 0; row < h; row++) f += k[row * w + col]!;
  return kernelOf(w, h, k, f);
}

// ————————————————————————————————————————— colour helpers (Lab, as the original compares and sharpens in Lab) —————————————————————————————————————————

const lab1 = new Float64Array(3), lab2 = new Float64Array(3);
/** The original's colour difference of two pixels (ΔE76 in Lab, 0..255); a fully transparent one differs by 255 unless both are. */
function difference(p: Uint8ClampedArray, i: number, q: Uint8ClampedArray, j: number): number {
  if (p[i + 3] === 0 || q[j + 3] === 0) return p[i + 3] === q[j + 3] ? 0 : 255;
  lab16Into(p[i]!, p[i + 1]!, p[i + 2]!, lab1, 0);
  lab16Into(q[j]!, q[j + 1]!, q[j + 2]!, lab2, 0);
  const d = Math.hypot((lab1[0]! - lab2[0]!) / 655.35, (lab1[1]! - lab2[1]!) / 257, (lab1[2]! - lab2[2]!) / 257);
  return d > 255 ? 255 : u8(d);
}

// ————————————————————————————————————————— rows —————————————————————————————————————————

const LOCK: PaintSetting = { k: "lockAspect", t: "toggle", label: "Keep aspect ratio", def: true };
const range = (k: string, label: string, min: number, max: number, step: number, def: number, extra: Partial<{ tip: string; exp: number; when: readonly string[] }> = {}): PaintSetting => ({ k, t: "range", label, min, max, step, def, usual: [min, max], ...extra });
const EDGE_TYPES: readonly (readonly [string, string])[] = [["prewitt", "Prewitt"], ["sobol", "Sobel"], ["simple", "Simple"]];
const LENS_SHAPES = ["Triangle", "Quadrilateral (4)", "Pentagon (5)", "Hexagon (6)", "Heptagon (7)", "Octagon (8)"];

/** A filter that only runs a fixed 3 × 3 kernel (no window, as the original's). */
function matrixFilter(id: string, name: string, menu: string, group: "emboss" | "enhance", m: number[], offset: number, factor: number): FilterDef {
  const K = kernelOf(3, 3, Float64Array.from(m), factor, offset);
  return { id, name, menu, group, margin: () => 1, run: (io) => convolve(io, K, io.out) };
}

// ————————————————————————————————————————— the filters —————————————————————————————————————————

export const CONVOLVE_FILTERS: readonly FilterDef[] = [
  // Blur: averages each pixel with a circle or rectangle round it (soft at its edge by Strength, turnable by Angle), as the original's brush
  // mask made into a kernel.
  {
    id: "blur",
    links: [{ key: "lockAspect", a: "halfWidth", b: "halfHeight" }],
    name: "Blur",
    menu: "Blur",
    group: "blur",
    rows: [
      range("halfWidth", "Horizontal Radius", 0, 99, 1, 5),
      LOCK,
      range("halfHeight", "Vertical Radius", 0, 99, 1, 5),
      range("strength", "Strength", 0, 99, 1, 0),
      range("rotate", "Angle", 0, 360, 1, 0),
      { k: "shape", t: "choice", label: "Shape", opts: [["0", "Circle"], ["1", "Rectangle"]], def: "0" },
    ],
    margin: (v) => Math.max(num(v, "halfWidth"), num(v, "halfHeight")),
    bandStep: (v, _w, h) => {
      const hw = Math.trunc(num(v, "halfWidth")), hh = Math.trunc(num(v, "halfHeight")), width = 2 * hw + 1, s = Math.trunc(num(v, "strength")) / 100;
      return fftRows(maskKernel(str(v, "shape") === "1", width, (2 * hh + 1) / width, s, s, (Math.trunc(num(v, "rotate")) * Math.PI) / 180), h);
    },
    run(io) {
      const hw = Math.trunc(num(io.v, "halfWidth")), hh = Math.trunc(num(io.v, "halfHeight")), width = 2 * hw + 1;
      const s = Math.trunc(num(io.v, "strength")) / 100;
      convolve(io, maskKernel(str(io.v, "shape") === "1", width, (2 * hh + 1) / width, s, s, (Math.trunc(num(io.v, "rotate")) * Math.PI) / 180), io.out);
    },
  },
  // Gaussian Blur: the soft, even blur (the original's gaussian of sigma 0.3·radius + 0.3, the full 2D kernel), horizontally and
  // vertically apart.
  {
    id: "gaussian blur",
    links: [{ key: "lockAspect", a: "horizRadius", b: "vertRadius" }],
    name: "Gaussian Blur",
    menu: "Gaussian Blur",
    group: "blur",
    rows: [range("horizRadius", "Horizontal Radius", 0, 1000, 0.2, 5, { exp: 3 }), LOCK, range("vertRadius", "Vertical Radius", 0, 1000, 0.2, 5, { exp: 3 })],
    margin: (v) => Math.max(gaussReach(num(v, "horizRadius")), gaussReach(num(v, "vertRadius"))),
    bandStep: (v, _w, h) => gaussRows(num(v, "horizRadius"), num(v, "vertRadius"), h),
    run: (io) => gaussianBlur(io, num(io.v, "horizRadius"), num(io.v, "vertRadius"), io.out),
  },
  // Motion Blur: smears along a line of the given angle and length (the original draws that line antialiased as the kernel).
  {
    id: "motion blur",
    name: "Motion Blur",
    menu: "Motion Blur",
    group: "blur",
    rows: [range("blurAngle", "Angle", 0, 360, 1, 0), range("blurLength", "Length", 0, 99, 1, 5)],
    margin: (v) => {
      const s = motionSize(Math.trunc(num(v, "blurAngle")), Math.trunc(num(v, "blurLength")));
      return Math.max(s.hw, s.hh);
    },
    bandStep: (v, _w, h) => {
      const length = Math.trunc(num(v, "blurLength"));
      return length ? fftRows(motionKernel(Math.trunc(num(v, "blurAngle")), length), h) : 1;
    },
    run(io) {
      const length = Math.trunc(num(io.v, "blurLength"));
      if (length === 0) return;
      convolve(io, motionKernel(Math.trunc(num(io.v, "blurAngle")), length), io.out);
    },
  },
  // Lens Blur: a camera's out-of-focus blur through a polygon iris (the original draws the iris as the kernel).
  {
    id: "lens blur",
    name: "Lens Blur",
    menu: "Lens Blur",
    group: "blur",
    rows: [
      { k: "irisShape", t: "choice", label: "Shape", opts: LENS_SHAPES.map((s) => [s, s] as const), def: "Pentagon (5)" },
      range("irisRadius", "Radius", 0, 99, 1, 5),
      range("irisRotation", "Rotation", 0, 360, 1, 0),
    ],
    margin: (v) => {
      const K = lensKernel(str(v, "irisShape"), Math.trunc(num(v, "irisRadius")), Math.trunc(num(v, "irisRotation")));
      return K ? reach(K) : 0;
    },
    bandStep: (v, _w, h) => fftRows(lensKernel(str(v, "irisShape"), Math.trunc(num(v, "irisRadius")), Math.trunc(num(v, "irisRotation"))), h),
    run(io) {
      const K = lensKernel(str(io.v, "irisShape"), Math.trunc(num(io.v, "irisRadius")), Math.trunc(num(io.v, "irisRotation")));
      if (K) convolve(io, K, io.out);
    },
  },
  // Edge Detection: finds edges by how fast the colours change (Prewitt, Sobel or Simple kernels), all round or from one side, or as their
  // direction; or uses the edges as the layer's opacity.
  {
    id: "edge detection",
    links: [{ key: "lockAspect", a: "horizRadius", b: "vertRadius" }],
    name: "Edge Detection",
    menu: "Edge Detection",
    group: "edge",
    rows: [
      range("horizRadius", "Horizontal Radius", 1, 100, 0.01, 1),
      LOCK,
      range("vertRadius", "Vertical Radius", 1, 100, 0.01, 1),
      { k: "type", t: "choice", label: "Formula", opts: EDGE_TYPES, def: "prewitt", tip: "The formula decides how the kernel is created, so different formulas choose different values in the kernel, and thus give subtly different results." },
      {
        k: "output",
        t: "choice",
        label: "Output",
        opts: [["pythagorean", "All sides"], ["xGrowth", "Top Edge"], ["xFall", "Bottom Edge"], ["yGrowth", "Right Edge"], ["yFall", "Left Edge"], ["radian", "Direction in Radians"]],
        def: "pythagorean",
        tip: "Output decides what type of information you want from the lines.",
      },
      { k: "transparency", t: "toggle", label: "Apply result to alpha channel", def: false, tip: "This will take a desaturated result and use it to determine what is transparent. This is useful for creating edge and fringe effects." },
    ],
    margin: (v) => Math.max(edgeSize(num(v, "horizRadius")), edgeSize(num(v, "vertRadius"))) >> 1,
    // (two kernels, each its own tiles: in bands only while both are worked directly)
    bandStep: (v, _w, h) => (fftRows(edgeKernel(false, num(v, "horizRadius"), "sobol", true, false), h) > 1 || fftRows(edgeKernel(true, num(v, "vertRadius"), "sobol", true, false), h) > 1 ? h : 1),
    run(io) {
      const xr = num(io.v, "horizRadius"), yr = num(io.v, "vertRadius"), type = str(io.v, "type") as EdgeType, output = str(io.v, "output");
      const t: EdgeType = type === "prewitt" || type === "simple" ? type : "sobol", alpha = bool(io.v, "transparency"), orig = boxPixels(io), out = io.out, n = io.w * io.h;
      const nf = (v: number): number => Math.fround(v / 255);
      const fromNorm = (f: number): number => Math.trunc(Math.min(255, Math.max(0, Math.fround(255 * f))));
      const setOpacity = (a: number): number => f2i(Math.min(255, Math.max(0, a * 255)));
      if (output === "pythagorean" || output === "radian") {
        const gx = new Uint8ClampedArray(n * 4), gy = new Uint8ClampedArray(n * 4);
        convolve(io, edgeKernel(false, xr, t, true, false), gx);
        convolve(io, edgeKernel(true, yr, t, true, false), gy);
        const f = new Float32Array(3);
        for (let i = 0; i < n * 4; i += 4) {
          for (let c = 0; c < 3; c++) {
            const x = nf(gx[i + c]!) - 0.5, y = nf(gy[i + c]!) - 0.5;
            f[c] = output === "pythagorean" ? 2 * Math.sqrt(x * x + y * y) : Math.atan2(x, y);
          }
          if (alpha) {
            const a = (0 + f[2]! + f[1]! + f[0]!) / 3; // (the colour channels in the original's order: blue, green, red)
            out.set(orig.subarray(i, i + 3), i);
            out[i + 3] = setOpacity(Math.min(a, orig[i + 3]! / 255));
          } else {
            out[i] = fromNorm(f[0]!);
            out[i + 1] = fromNorm(f[1]!);
            out[i + 2] = fromNorm(f[2]!);
            out[i + 3] = 255;
          }
        }
        return;
      }
      const K = output === "xGrowth" || output === "xFall" ? edgeKernel(false, xr, t, !alpha, output === "xFall") : edgeKernel(true, yr, t, !alpha, output === "yFall");
      if (!alpha) {
        convolve(io, K, out);
        for (let i = 3; i < n * 4; i += 4) out[i] = 255;
        return;
      }
      const g = new Uint8ClampedArray(n * 4);
      convolve(io, K, g);
      for (let i = 0; i < n * 4; i += 4) {
        const a = (0 + nf(g[i + 2]!) + nf(g[i + 1]!) + nf(g[i]!)) / 3;
        out.set(orig.subarray(i, i + 3), i);
        out[i + 3] = setOpacity(Math.min(a, orig[i + 3]! / 255));
      }
    },
  },
  // Gaussian High Pass: keeps only the fine detail: the layer with its gaussian blur taken away (Grain Extract), grey where flat.
  {
    id: "gaussianhighpass",
    name: "Gaussian High Pass",
    menu: "Gaussian High Pass",
    group: "edge",
    rows: [range("blurAmount", "Radius", 0, 250, 1, 1)],
    margin: (v) => gaussReach(num(v, "blurAmount")),
    bandStep: (v, _w, h) => gaussRows(num(v, "blurAmount"), num(v, "blurAmount"), h),
    run(io) {
      const r = num(io.v, "blurAmount"), blur = new Uint8ClampedArray(io.w * io.h * 4), d = io.out;
      gaussianBlur(io, r, r, blur);
      for (let i = 0; i < d.length; i += 4) grainExtract(blur, d, i);
    },
  },
  // Height to Normal Map: reads one channel as height and turns its slopes into a normal map (red X, green Y, blue Z).
  {
    id: "height to normal",
    links: [{ key: "lockAspect", a: "horizRadius", b: "vertRadius" }],
    name: "Height to Normal Map",
    menu: "Height to Normal Map",
    group: "edge",
    rows: [
      { k: "type", t: "choice", label: "Formula", opts: EDGE_TYPES, def: "sobol" },
      { k: "channelToConvert", t: "choice", label: "Channel", opts: [["0", "Blue"], ["1", "Green"], ["2", "Red"], ["3", "Alpha"]], def: "0" },
      range("horizRadius", "Horizontal Radius", 1, 100, 0.01, 1),
      LOCK,
      range("vertRadius", "Vertical Radius", 1, 100, 0.01, 1),
      ...(["redSwizzle", "greenSwizzle", "blueSwizzle"] as const).map((k, i): PaintSetting => ({ k, t: "choice", label: ["Red", "Green", "Blue"][i]!, opts: ["X+", "X-", "Y+", "Y-", "Z+", "Z-"].map((s, j) => [String(j), s] as const), def: String(i * 2) })),
    ],
    margin: (v) => Math.max(edgeSize(num(v, "horizRadius")), edgeSize(num(v, "vertRadius"))) >> 1,
    // (two kernels, each its own tiles: in bands only while both are worked directly)
    bandStep: (v, _w, h) => (fftRows(edgeKernel(false, num(v, "horizRadius"), "sobol", true, false), h) > 1 || fftRows(edgeKernel(true, num(v, "vertRadius"), "sobol", true, false), h) > 1 ? h : 1),
    run(io) {
      const xr = num(io.v, "horizRadius"), yr = num(io.v, "vertRadius"), type = str(io.v, "type"), t: EdgeType = type === "prewitt" || type === "simple" ? type : "sobol";
      // the original's channel lists are in its memory order: blue, green, red, alpha (shown as red 0, green 1, blue 2, alpha 3)
      const DISPLAY = [2, 1, 0, 3], TO_RGBA = [2, 1, 0, 3], flip = [false, false, false], order = [0, 0, 0, 0];
      (["redSwizzle", "greenSwizzle", "blueSwizzle"] as const).forEach((k, c) => {
        const i = Math.trunc(num(io.v, k));
        flip[c] = (i % 2 === 1 || i === 2) && i !== 3;
        order[DISPLAY[c]!] = Math.max(Math.trunc(i / 2), 0);
      });
      const n = io.w * io.h, gy = new Uint8ClampedArray(n * 4), gx = new Uint8ClampedArray(n * 4), out = io.out;
      convolve(io, edgeKernel(false, yr, t, true, !flip[1]), gy);
      convolve(io, edgeKernel(true, xr, t, true, !flip[0]), gx);
      const ch = TO_RGBA[Math.min(3, Math.max(0, Math.trunc(num(io.v, "channelToConvert"))))]!, z = flip[2] ? -1 : 1, norm = new Float32Array(3), fin = new Float32Array(4);
      for (let i = 0; i < n * 4; i += 4) {
        norm[0] = (Math.fround(gx[i + ch]! / 255) - 0.5) * 2;
        norm[1] = (Math.fround(gy[i + ch]! / 255) - 0.5) * 2;
        norm[2] = z;
        const len = Math.fround(Math.hypot(norm[0]!, norm[1]!, norm[2]!));
        if (!(Math.abs(len - 1) <= 0.00001 || Math.abs(len) <= 0.00001)) (norm[0] = norm[0]! / len), (norm[1] = norm[1]! / len), (norm[2] = norm[2]! / len);
        fin.fill(1);
        for (let c = 0; c < 3; c++) fin[DISPLAY[order[c]!]!] = Math.fround(norm[order[c]!]! / 2) + 0.5;
        for (let c = 0; c < 3; c++) out[i + TO_RGBA[c]!] = Math.trunc(Math.min(255, Math.max(0, Math.fround(255 * fin[c]!))));
        out[i + 3] = 255;
      }
    },
  },
  // Emboss with Variable Depth: a grey relief from each pixel's difference with its lower-right neighbour, × the depth / 10.
  {
    id: "emboss",
    name: "Emboss with Variable Depth",
    menu: "Emboss with Variable Depth",
    group: "emboss",
    rows: [range("depth", "Depth", 10, 300, 1, 30)],
    // (the original finds the neighbour from the box's place in the image, so it can read far from the box: see `run`; on a layer or a
    // mask it is its result over the whole painting, where the neighbour is the next pixel)
    margin: () => "all",
    layerMargin: () => 1,
    run(io) {
      const depth = Math.trunc(Math.trunc(num(io.v, "depth")) / 10), { w, h, x0, y0, src, sw, out } = io, sx0 = x0 - io.ox, sy0 = y0 - io.oy;
      // the neighbour as the original's: its offset is worked out from the pixel's place in the image but against the box's size, and the
      // box's corner is added twice; at the image's own top left this is the next pixel, held at the box's last row and column
      const lim = (now: number, max: number): number => Math.min(1, max - 1 - now);
      const at = (x: number, y: number, c: number): number => {
        const sx = x - sx0, sy = y - sy0;
        return sx < 0 || sy < 0 || sx >= sw || sy >= io.sh ? 0 : src[(sy * sw + sx) * 4 + c]!;
      };
      for (let y = 0; y < h; y++)
        for (let x = 0; x < w; x++) {
          const ax = x0 + x, ay = y0 + y, i = (y * w + x) * 4;
          const nx = io.whole ? ax + lim(ax, io.width) : x0 + ax + lim(ax, w), ny = io.whole ? ay + lim(ay, io.height) : y0 + ay + lim(ay, h);
          let sum = 0;
          for (let c = 0; c < 3; c++) sum += Math.abs((at(ax, ay, c) - at(nx, ny, c)) * depth + 127);
          const g = Math.min(255, Math.trunc(sum / 3));
          out[i] = out[i + 1] = out[i + 2] = g;
          out[i + 3] = at(ax, ay, 3);
        }
    },
  },
  matrixFilter("emboss laplascian", "Emboss (Laplacian)", "Emboss (Laplacian)", "emboss", [-1, 0, -1, 0, 4, 0, -1, 0, -1], 0.5, 1),
  matrixFilter("emboss all directions", "Emboss in All Directions", "Emboss in All Directions", "emboss", [-1, -1, -1, -1, 8, -1, -1, -1, -1], 0.5, 1),
  matrixFilter("emboss horizontal and vertical", "Emboss Horizontal & Vertical", "Emboss Horizontal & Vertical", "emboss", [0, -1, 0, -1, 4, -1, 0, -1, 0], 0.5, 1),
  matrixFilter("emboss vertical only", "Emboss Vertical Only", "Emboss Vertical Only", "emboss", [0, -1, 0, 0, 2, 0, 0, -1, 0], 0.5, 1),
  matrixFilter("emboss horizontal only", "Emboss Horizontal Only", "Emboss Horizontal Only", "emboss", [0, 0, 0, -1, 2, -1, 0, 0, 0], 0.5, 1),
  // Sharpen and Mean Removal: fixed 3 × 3 sharpening kernels, run at once.
  matrixFilter("sharpen", "Sharpen", "Sharpen", "enhance", [0, -2, 0, -2, 11, -2, 0, -2, 0], 0, 3),
  matrixFilter("mean removal", "Mean Removal", "Mean Removal", "enhance", [-1, -1, -1, -1, 9, -1, -1, -1, -1], 0, 1),
  // Unsharp Mask: sharpens by pushing each pixel away from its gaussian blur, by Amount, where it differs by at least Threshold; on the
  // lightness only (in Lab) or on every channel.
  {
    id: "unsharp",
    name: "Unsharp Mask",
    menu: "Unsharp Mask",
    group: "enhance",
    rows: [range("halfSize", "Radius", 0, 99.99, 1, 1), range("amount", "Amount", 0, 99.99, 0.2, 0.5), range("threshold", "Threshold", 0, 99, 1, 0), { k: "lightnessOnly", t: "toggle", label: "Lightness Only", def: true }],
    margin: (v) => gaussReach(num(v, "halfSize")),
    bandStep: (v, _w, h) => gaussRows(num(v, "halfSize"), num(v, "halfSize"), h),
    run(io) {
      const r = num(io.v, "halfSize"), amount = num(io.v, "amount"), threshold = Math.trunc(num(io.v, "threshold")) & 255;
      const orig = boxPixels(io), d = io.out, w0 = 128 * (1 + amount), w1 = -128 * amount;
      gaussianBlur(io, r, r, d); // (the blur is written over the box, the original's "new" pixels; `orig` holds the old ones)
      const la = new Float64Array(3), lb = new Float64Array(3), lightness = bool(io.v, "lightnessOnly");
      for (let i = 0; i < d.length; i += 4) {
        if (lightness) {
          let diff: number, read = false;
          if (orig[i + 3] === 0 || d[i + 3] === 0) diff = Math.floor((100 / 255) * Math.abs(orig[i + 3]! - d[i + 3]!) + 0.5);
          else {
            lab16Into(orig[i]!, orig[i + 1]!, orig[i + 2]!, la, 0);
            lab16Into(d[i]!, d[i + 1]!, d[i + 2]!, lb, 0);
            read = true;
            const dA = Math.abs((orig[i + 3]! - d[i + 3]!) * 257) * (100 / 65535);
            const v = Math.sqrt(((la[0]! - lb[0]!) / 655.35) ** 2 + ((la[1]! - lb[1]!) / 257) ** 2 + ((la[2]! - lb[2]!) / 257) ** 2 + dA * dA);
            diff = v > 255 ? 255 : u8(v);
          }
          if (diff >= threshold) {
            // (the two colours' Lab, unless just read for the difference: the same numbers)
            if (!read) lab16Into(orig[i]!, orig[i + 1]!, orig[i + 2]!, la, 0), lab16Into(d[i]!, d[i + 1]!, d[i + 2]!, lb, 0);
            const L = Math.min(65535, Math.max(0, Math.trunc((la[0]! * w0 + lb[0]! * w1) * (1 / 128))));
            const A = Math.min(65535, Math.max(0, Math.trunc((orig[i + 3]! * 257 * w0 + d[i + 3]! * 257 * w1) * (1 / 128))));
            rgb8OfLab16Into(L, la[1]!, la[2]!, d, i);
            d[i + 3] = Math.floor((A * 65281 + 8388608) / 16777216);
          } else d.set(orig.subarray(i, i + 4), i);
        } else {
          const diff = threshold === 1 ? (orig[i] === d[i] && orig[i + 1] === d[i + 1] && orig[i + 2] === d[i + 2] && orig[i + 3] === d[i + 3] ? 1 : 0) : difference(orig, i, d, i);
          if (diff >= threshold) mixTwo(orig, d, i, w0, w1, 128);
          else d.set(orig.subarray(i, i + 4), i);
        }
      }
    },
  },
  // Gaussian Noise Reduction: where a pixel differs from its soft-circle blur by more than Threshold (a noisy speck), takes the blur.
  {
    id: "gaussiannoisereducer",
    name: "Gaussian Noise Reducer",
    menu: "Gaussian Noise Reduction",
    group: "enhance",
    rows: [range("threshold", "Threshold", 0, 255, 1, 15), range("windowsize", "Window size", 0, 10, 1, 1)],
    margin: (v) => Math.trunc(num(v, "windowsize")),
    run(io) {
      const t = Math.trunc(num(io.v, "threshold")), ws = Math.trunc(num(io.v, "windowsize")), orig = boxPixels(io), blur = new Uint8ClampedArray(orig.length);
      convolve(io, maskKernel(false, 2 * ws + 1, 1, ws, ws, 0), blur);
      for (let i = 0; i < orig.length; i += 4) if (difference(orig, i, blur, i) > t) io.out.set(blur.subarray(i, i + 4), i);
    },
  },
  // Wavelet Noise Reducer: removes the small wavelet details (a Haar wavelet of the box) below Threshold, smoothing fine noise.
  {
    id: "waveletnoisereducer",
    bands: false, // (its wavelet is of the whole box)
    name: "Wavelet Noise Reducer",
    menu: "Wavelet Noise Reducer",
    group: "enhance",
    rows: [range("threshold", "Threshold", 0, 256, 1, 7)],
    margin: () => 0,
    run: (io) => waveletReduce(io, Math.fround(num(io.v, "threshold"))),
  },
];

// ————————————————————————————————————————— the filters' own steps —————————————————————————————————————————

const mul = (a: number, b: number): number => {
  const c = a * b + 0x80;
  return ((c >> 8) + c) >> 8;
};
const mul3 = (a: number, b: number, c: number): number => {
  const t = a * b * c + 0x7f5b;
  return ((t >> 7) + t) >> 16;
};
const lerp = (a: number, b: number, t: number): number => {
  let c = (b - a) * t + 0x80;
  c = ((c >> 8) + c) >> 8;
  return (c + a) & 255;
};
const div = (a: number, b: number): number => Math.floor((a * 255 + (b >> 1)) / b);

/** The blur `s` laid over the pixel `d` in Grain Extract (d − s + 127, kept in 0..255), as the original's 8-bit compositing. */
function grainExtract(s: Uint8ClampedArray, d: Uint8ClampedArray, i: number): void {
  const sa = mul3(s[i + 3]!, 255, 255), da = d[i + 3]!;
  if (sa === 0) return;
  const cf = (c: number): number => Math.min(255, Math.max(0, d[i + c]! - s[i + c]! + 127));
  if (da === 0) {
    d[i] = s[i]!;
    d[i + 1] = s[i + 1]!;
    d[i + 2] = s[i + 2]!;
    d[i + 3] = sa;
  } else if (da === 255) {
    for (let c = 0; c < 3; c++) d[i + c] = lerp(d[i + c]!, cf(c), sa);
  } else if (sa === 255) {
    for (let c = 0; c < 3; c++) d[i + c] = lerp(s[i + c]!, cf(c), da);
    d[i + 3] = 255;
  } else {
    const na = sa + da - mul(sa, da);
    if (na !== 0)
      for (let c = 0; c < 3; c++) {
        const f = cf(c), r = (mul3(255 - sa, da, d[i + c]!) + mul3(255 - da, sa, s[i + c]!) + mul3(da, sa, f)) & 255;
        d[i + c] = div(r, na) & 255;
      }
    d[i + 3] = na;
  }
}

/** The original's weighted mix of two pixels (`a` the old, `b` the new, written into `b`), with its three cases for transparent ones. */
function mixTwo(a: Uint8ClampedArray, b: Uint8ClampedArray, i: number, w0: number, w1: number, factor: number): void {
  const t = new Float64Array(4), ws = [w0, w1], px = [a, b];
  let total = 0, clear = 0;
  for (let p = 0; p < 2; p++) {
    const wt = ws[p]!;
    if (wt === 0) continue;
    if (px[p]![i + 3] === 0) clear += wt;
    else for (let c = 0; c < 4; c++) t[c] = t[c]! + px[p]![i + c]! * wt;
    total += wt;
  }
  const put = (c: number, v: number): void => void (b[i + c] = Math.min(255, Math.max(0, Math.trunc(v))));
  if (clear === 0) for (let c = 0; c < 4; c++) put(c, t[c]! / factor);
  else if (clear !== total) {
    if (total === factor) {
      const k = Math.trunc(total - clear);
      for (let c = 0; c < 4; c++) put(c, c === 3 ? t[c]! / total : t[c]! / k);
    } else {
      const k = total / (factor * (total - clear));
      for (let c = 0; c < 4; c++) put(c, c === 3 ? t[c]! / factor : t[c]! * k);
    }
  }
}

/** The original's wavelet noise reduction: the box's colour channels (not alpha) in a square power-of-two grid padded with 0, Haar
 *  transformed level after level, every detail coefficient shrunk towards 0 by the threshold, and transformed back. As the original, it
 *  reads and writes only the box's rows from the box's top up to the image row equal to the box's height. */
function waveletReduce(io: FilterIO, threshold: number): void {
  const { w, h } = io;
  let size = 2;
  while (size < Math.max(w, h)) size *= 2;
  const D = 3, wav = new Float32Array(size * size * D), buff = new Float32Array(size * size * D), rows = Math.max(0, h - io.y0), out = io.out;
  const f = Math.fround, S1 = Math.SQRT1_2;
  for (let y = 0; y < rows; y++)
    for (let x = 0; x < w; x++) for (let c = 0; c < D; c++) wav[(y * size + x) * D + c] = io.src[((y + io.oy) * io.sw + x + io.ox) * 4 + c]!;
  const copyBack = (half: number): void => {
    for (let i = 0; i < 2 * half; i++) wav.set(buff.subarray(i * size * D, i * size * D + 2 * half * D), i * size * D);
  };
  for (let half = size / 2; half >= 1; half /= 2) {
    for (let i = 0; i < half; i++)
      for (let j = 0; j < half; j++)
        for (let k = 0; k < D; k++) {
          const s11 = wav[(2 * i * size + 2 * j) * D + k]!, s12 = wav[(2 * i * size + 2 * j + 1) * D + k]!, s21 = wav[((2 * i + 1) * size + 2 * j) * D + k]!, s22 = wav[((2 * i + 1) * size + 2 * j + 1) * D + k]!;
          buff[(i * size + j) * D + k] = f(f(f(s11 + s12) + s21) + s22) * S1;
          buff[(i * size + half + j) * D + k] = f(f(f(s11 - s12) + s21) - s22) * S1;
          buff[((half + i) * size + j) * D + k] = f(f(f(s11 + s12) - s21) - s22) * S1;
          buff[((half + i) * size + half + j) * D + k] = f(f(f(s11 - s12) - s21) + s22) * S1;
        }
    copyBack(half);
  }
  for (let i = D; i < wav.length; i++) {
    const v = wav[i]!;
    wav[i] = v > threshold ? v - threshold : v < -threshold ? v + threshold : 0;
  }
  for (let half = 1; half <= size / 2; half *= 2) {
    for (let i = 0; i < half; i++)
      for (let j = 0; j < half; j++)
        for (let k = 0; k < D; k++) {
          const ll = wav[(i * size + j) * D + k]!, hl = wav[(i * size + half + j) * D + k]!, lh = wav[((half + i) * size + j) * D + k]!, hh = wav[((half + i) * size + half + j) * D + k]!;
          buff[(2 * i * size + 2 * j) * D + k] = f(f(f(ll + hl) + lh) + hh) * 0.25 * Math.SQRT2;
          buff[(2 * i * size + 2 * j + 1) * D + k] = f(f(f(ll - hl) + lh) - hh) * 0.25 * Math.SQRT2;
          buff[((2 * i + 1) * size + 2 * j) * D + k] = f(f(f(ll + hl) - lh) - hh) * 0.25 * Math.SQRT2;
          buff[((2 * i + 1) * size + 2 * j + 1) * D + k] = f(f(f(ll - hl) - lh) + hh) * 0.25 * Math.SQRT2;
        }
    copyBack(half);
  }
  // back to 8 bits as the original: rounded half away from 0 and wrapped, not kept in range
  for (let y = 0; y < rows; y++)
    for (let x = 0; x < w; x++)
      for (let c = 0; c < D; c++) {
        const v = wav[(y * size + x) * D + c]!;
        out[(y * w + x) * 4 + c] = Math.trunc(v + (v < 0 ? -0.5 : 0.5)) & 255;
      }
}

/** For the tests: the convolution and the kernels on their own. */
export const __test = { convolve, convolveDirect, convolveFFT, convolveSeparable, maskKernel, gaussLine, edgeKernel, lensKernel, motionKernel, kernelOf, difference, toLab16: (r: number, g: number, b: number, o: Float64Array) => lab16Into(r, g, b, o, 0), fromLab16: rgb8OfLab16Into };
