/**
 * A dab's coverage over a box of pixels, from the tip loops compiled from Rust (`native/dab`, ADR 0213): each value the same, to the
 * last bit, as the tip's own `at` there, a few times faster, as each tip kind is one loop with no call a pixel. It is made at start
 * without waiting; until then, and for a tip with no loop of its own (`Shape.native` left out), the caller reads `at` as before.
 */
import bytes from "./native/dab.wasm";
import { StampViews, stampWith, type NativeLay, type NativeTexture, type NativeTip, type StampExports } from "./native-stamp";

export type { NativeLay, NativeTexture, NativeTip } from "./native-stamp";

interface Exports extends StampExports {
  memory: WebAssembly.Memory;
  params(): number;
  table(): number;
  table_len(): number;
  out(): number;
  out_len(): number;
  piece(): number;
  piece_len(): number;
  fft_space(len: number): number;
  fft2(re: number, im: number, nx: number, ny: number, inverse: number, r0: number, r1: number, tx: number, ty: number, col: number): void;
  fft_times(re: number, im: number, kr: number, ki: number, n: number): void;
  sep_room(src: number, dst: number, idx: number, num: number): number;
  sep_src(): number;
  sep_dst(): number;
  sep_idx(): number;
  sep_num(): number;
  sep_run(w: number, h: number, kx: number, ky: number, strip: number, fInv: number, sw: number): number;
  stamp(kind: number, x0: number, y0: number, w: number, h: number, n: number, cx: number, cy: number, cos: number, sin: number, fx: number, fy: number, reach: number, wash: number, hard: number, cap: number, avg: number, flow: number, threshold: number, soften: number, texMode: number, texSoft: number, texK: number, texW: number, texH: number, texOx: number, texOy: number, tintKind: number, tr: number, tg: number, tb: number): number;
  tint(): number;
  blend_room(n: number): number;
  sep_layer(n: number, op8: number): number;
  hsl_layer(n: number, m: number, op8: number): number;
  morph_room(n: number, k: number): number;
  morph_kernel(): number;
  dilate(w: number, h: number, r: number): number;
  adjust_room(n: number): number;
  adjust_params(): number;
  hsv_adjust(n: number): number;
  color_balance(n: number): number;
  rand_salt(): number;
  index_room(np: number, nl: number): number;
  oil_room(n: number, m: number): number;
  conv_room(nb: number, nt: number, no: number): number;
  fill_room(n: number): number;
  fill_within(): number;
  fill_share(): number;
  fill_out(): number;
  fill_k(): number;
  fill_shares(n: number, mode: number, r0: number, g0: number, b0: number, a0: number, threshold: number, spread: number, until: number, within: number): number;
  fill_flood(w: number, h: number, sx: number, sy: number, gaps: number): number;
  fill_gaps(w: number, h: number, gap: number): number;
  lab_of(r: number, g: number, b: number): number;
  gif_room(n: number): number;
  gif_pal(): number;
  gif_begin(): void;
  gif_frame(n: number, colours: number): number;
  gif_out(): number;
  sel_room(n: number, k: number): number;
  sel_out(): number;
  sel_k(): number;
  sel_round(w: number, h: number, r: number, grow: number, edge: number): number;
  sel_border(w: number, h: number, r: number, smooth: number): number;
  sel_feather(w: number, h: number, r: number): number;
  conv_taps(): number;
  conv_at(): number;
  conv_out(): number;
  conv_direct(w: number, bh: number, pw: number, nt: number, fInv: number, off: number): number;
  oil_band(): number;
  oil_out(): number;
  oilpaint(sw: number, sh: number, ox: number, oy: number, w: number, h: number, r: number, smooth: number): number;
  index_picks(): number;
  index_pick(np: number, nl: number): number;
  rand2d(seed: number, x: number, y: number): number;
  rgb_room(len: number): number;
  tex_room(len: number): number;
  px_out(): number;
  cov_bytes(w: number, h: number, x0: number, y0: number, own: number, r: number, g: number, b: number): number;
  tex_box(x0: number, y0: number, w: number, h: number, mode: number, soft: number, k: number, tw: number, th: number, ox: number, oy: number): number;
  dab(kind: number, x0: number, y0: number, w: number, h: number, n: number, cx: number, cy: number, cos: number, sin: number, fx: number, fy: number): number;
  smudge_room(n: number): number;
  smudge_lay(n: number, j0: number, j1: number, base: number, ns: number, k1: number, s1: number, r1: number, k2: number, s2: number, r2: number, fo: number): number;
}
let made: Exports | null = null;
/** Off: everything is worked out in JavaScript, as before the compiled code is ready (for comparing the two). */
export const native = { on: true };
const ready = (): Exports | null => (native.on ? made : null);
let P: Float64Array, T: Float32Array, O: Float64Array, Q: Float32Array, tableLen = 0, outLen = 0, pieceLen = 0;
/** The views and what was last copied in, shared with `stampWith` (one memory: what one copies in, the other must know). */
let SV: StampViews | null = null;

function views(e: Exports): void {
  const b = e.memory.buffer;
  // (another instance's views when the instance is another one: a second start made views of the new memory on the old instance)
  if (SV && SV.e === e) SV.make();
  else SV = new StampViews(e);
  ({ P, T, Q, tableLen, pieceLen } = SV);
  O = new Float64Array(b, e.out(), (outLen = e.out_len()));
}
let compiled: WebAssembly.Module | null = null;
/** The compiled code, for workers to make their own instance of (null until it is made, or with the compiled code off). */
export const nativeModule = (): WebAssembly.Module | null => (native.on ? compiled : null);
/** Made once, at start. */
export function startNativeDab(): Promise<void> {
  return WebAssembly.instantiate(bytes as BufferSource).then(
    (r) => {
      if (made && compiled) return; // (started again: the instance made first is kept, and every view of it)
      const e = r.instance.exports as unknown as Exports;
      views(e);
      made = e;
      compiled = r.module;
    },
    () => undefined, // (without it every dab is read in JavaScript, as before: same pixels)
  );
}
/** The compiled code made at start (resolves once it is, or once it failed). */
export const nativeReady: Promise<void> = startNativeDab();

/**
 * The tip's coverage over the box `w` × `h` from pixel (x0, y0), read at `n` × `n` points a pixel round the dab's centre (cx, cy),
 * turned by (cos, sin) and flipped by (fx, fy) as `Coverage.stamp` reads `at`: row by row, `w` a row. Null when it cannot (not made
 * yet, a box or table too big): read `at`. The array is reused by the next call.
 */
export function nativeDab(tip: NativeTip, x0: number, y0: number, w: number, h: number, n: number, cx: number, cy: number, cos: number, sin: number, fx: number, fy: number): Float64Array | null {
  const e = ready();
  if (!e || w * h > outLen || (tip.table && tip.table.length > tableLen)) return null;
  if (O.buffer !== e.memory.buffer) views(e);
  for (let i = 0; i < tip.p.length; i++) P[i] = tip.p[i]!;
  if (tip.table && tip.table !== SV!.tableIn) {
    T.set(tip.table);
    SV!.tableIn = tip.table;
  }
  return e.dab(tip.kind, x0, y0, w, h, n, cx, cy, cos, sin, fx, fy) ? O : null;
}

let whole = new Float64Array(0);
/** The last box made whole, kept by what it was made from (a stroke's dabs are often the same shape at the same place in their pixels). */
let kept: { tip: NativeTip; p: number[]; w: number; h: number; ox: number; oy: number; cos: number; sin: number; fx: number; fy: number; v: Float64Array } | null = null;
/**
 * As `nativeBox`, for a box of any size (made a band of rows at a time). The array is reused by the next call; null when it cannot.
 * With one point a pixel, at its middle, and the box and the tip's middle on whole and half pixels, each pixel's place from the middle
 * is exact (`dab`: x0 + i + 0.5 − cx), the same wherever the box is: a box made like the last one, its middle as far into it, is the
 * last one's numbers, kept.
 */
/** Whether `v` is the box `nativeBox` keeps (its numbers stay as they are until another box is kept). */
export const boxKept = (v: Float64Array | null): boolean => !!v && kept?.v === v;
export function nativeBox(tip: NativeTip, x0: number, y0: number, w: number, h: number, n: number, cx: number, cy: number, cos: number, sin: number, fx: number, fy: number): Float64Array | null {
  if (!ready() || w <= 0 || h <= 0 || w > outLen) return null;
  const exact = n === 1 && Number.isInteger(x0) && Number.isInteger(y0) && Number.isInteger(cx * 2) && Number.isInteger(cy * 2) && Math.abs(x0) + Math.abs(y0) + w + h < 2 ** 40;
  const ox = cx - x0, oy = cy - y0, k = kept;
  if (exact && k && k.tip.kind === tip.kind && k.tip.table === tip.table && k.w === w && k.h === h && k.ox === ox && k.oy === oy && k.cos === cos && k.sin === sin && k.fx === fx && k.fy === fy && k.p.length === tip.p.length && k.p.every((v, i) => v === tip.p[i]))
    return k.v;
  if (whole.length < w * h) whole = new Float64Array(w * h);
  const band = Math.max(1, Math.floor(outLen / w));
  for (let y = 0; y < h; y += band) {
    const rows = Math.min(band, h - y), got = nativeDab(tip, x0, y0 + y, w, rows, n, cx, cy, cos, sin, fx, fy);
    if (!got) return null;
    whole.set(got.subarray(0, w * rows), y * w);
  }
  if (!exact || w * h < 4096) return whole;
  kept = { tip, p: [...tip.p], w, h, ox, oy, cos, sin, fx, fy, v: whole.slice(0, w * h) };
  return kept.v;
}

/**
 * A part of a stroke's square shown as pixels, as `Coverage.pixels` shows it with no mask and no selection: the square `tile` (`size`
 * px a side, its corner at (bx, by)), its colours `colours` (or `rgb` everywhere), from (xa, ya) to (xb, yb), written into `out` (8-bit
 * RGBA, `ow` px a row, its corner at painting pixel (ox, oy)). The same bytes; false when it cannot (then show it in JavaScript).
 */
export function nativeCoverBytes(tile: Float32Array, colours: Float32Array | undefined, rgb: readonly [number, number, number], size: number, bx: number, by: number, xa: number, ya: number, xb: number, yb: number, out: Uint8ClampedArray, ow: number, ox: number, oy: number): boolean {
  const e = ready(), w = xb - xa, h = yb - ya;
  if (!e || w <= 0 || h <= 0 || w * h > pieceLen) return false;
  if (Q.buffer !== e.memory.buffer) views(e);
  for (let j = 0; j < h; j++) {
    const o = (ya - by + j) * size + xa - bx;
    Q.set(tile.subarray(o, o + w), j * w);
  }
  if (colours) {
    const C = new Float32Array(e.memory.buffer, e.tint(), w * h * 3);
    for (let j = 0; j < h; j++) {
      const o = ((ya - by + j) * size + xa - bx) * 3;
      C.set(colours.subarray(o, o + w * 3), j * w * 3);
    }
  }
  if (!e.cov_bytes(w, h, xa, ya, colours ? 1 : 0, rgb[0], rgb[1], rgb[2])) return false;
  const px = new Uint8Array(e.memory.buffer, e.px_out(), w * h * 4);
  for (let j = 0; j < h; j++) out.set(px.subarray(j * w * 4, (j + 1) * w * 4), ((ya - oy + j) * ow + xa - ox) * 4);
  return true;
}

/**
 * The coverages `a` of the box `w` × `h` from painting pixel (x0, y0) (a row after another) passed through the texture `tx` in place, as
 * `textureFn` passes each: the same values. False when it cannot (not made yet): pass them in JavaScript.
 */
export function nativeTexture(tx: NativeTexture, x0: number, y0: number, w: number, h: number, a: Float64Array): boolean {
  const e = ready();
  if (!e || w <= 0 || h <= 0 || w > outLen) return false;
  if (tx.v !== SV!.texIn) {
    const at = e.tex_room(tx.v.length);
    new Float32Array(e.memory.buffer, at, tx.v.length).set(tx.v);
    SV!.texIn = tx.v;
  }
  if (O.buffer !== e.memory.buffer) views(e);
  const band = Math.max(1, Math.floor(outLen / w));
  for (let y = 0; y < h; y += band) {
    const rows = Math.min(band, h - y), n = rows * w, part = a.subarray(y * w, y * w + n);
    O.set(part);
    if (!e.tex_box(x0, y0 + y, w, rows, tx.mode, tx.soft ? 1 : 0, tx.k, tx.w, tx.h, tx.ox, tx.oy)) return false;
    part.set(O.subarray(0, n));
  }
  return true;
}

/**
 * One dab laid on the box from (xa, ya) to (xb, yb) of a stroke's square `tile` (`size` px a side, its corner at (bx, by)), as
 * `Coverage.stamp` lays a dab with no texture, noise or colour of its own: the same values. False when it cannot (then lay it there).
 */
export function nativeStamp(tip: NativeTip, tile: Float32Array, size: number, bx: number, by: number, xa: number, ya: number, xb: number, yb: number, n: number, cx: number, cy: number, cos: number, sin: number, fx: number, fy: number, lay: NativeLay, colours: Float32Array | null = null): boolean {
  const e = ready();
  if (!e || !SV) return false;
  return stampWith(SV, tip, tile, size, bx, by, xa, ya, xb, yb, n, cx, cy, cos, sin, fx, fy, lay, colours);
}

/** An FFT's tables for a size: bit-reversed places, then cosines and sines of its first half. */
export interface FftTables {
  readonly rev: Uint32Array;
  readonly cos: Float64Array;
  readonly sin: Float64Array;
}
/** Grids of `nx` × `ny` numbers in the compiled code's memory, and its 2D FFT and product over them (`native/dab/src/fft.rs`). */
export interface FftSpace {
  readonly grid: readonly Float64Array[];
  fft2(re: number, im: number, inverse: boolean, r0: number, r1: number): void;
  times(re: number, im: number, kr: number, ki: number): void;
}
/**
 * `count` grids for the FFT of `filter-convolve.ts`, with its tables (`tables`): the same values as its own, faster. Null before the
 * compiled code is ready. Its grids are valid until the next call (they may move).
 */
export function nativeFftSpace(count: number, nx: number, ny: number, tables: (n: number) => FftTables): FftSpace | null {
  const e = ready();
  if (!e) return null;
  const n = nx * ny, tab = (k: number): number => k + 2 * Math.max(1, k >> 1);
  const tx = count * n, ty = tx + tab(nx), col = ty + tab(ny), len = col + 2 * 8 * ny; // (room for 8 columns: BLOCK in fft.rs)
  const base = e.fft_space(len) / 8, mem = new Float64Array(e.memory.buffer, base * 8, len);
  const put = (at: number, k: number): void => {
    const t = tables(k), half = Math.max(1, k >> 1);
    for (let i = 0; i < k; i++) mem[at + i] = t.rev[i]!;
    mem.set(t.cos.subarray(0, half), at + k);
    mem.set(t.sin.subarray(0, half), at + k + half);
  };
  put(tx, nx);
  put(ty, ny);
  const grid = Array.from({ length: count }, (_, i) => mem.subarray(i * n, i * n + n));
  return {
    grid,
    fft2: (re, im, inverse, r0, r1) => e.fft2(re * n, im * n, nx, ny, inverse ? 1 : 0, r0, r1, tx, ty, col),
    times: (re, im, kr, ki) => e.fft_times(re * n, im * n, kr * n, ki * n, n),
  };
}

const pow2 = (n: number): number => (n <= 1 ? 1 : 2 ** Math.ceil(Math.log2(n)));
/**
 * `convolveSeparable` of `filter-convolve.ts` in the compiled code (`native/dab/src/separable.rs`): the box `w` × `h` convolved with
 * `hk` then `vk` in strips of `strip`, reading the source `src` (`sw` a row) at `cols` × `rows` (as `colsOf` and `rowsOf` give them),
 * into `dst`: the same bytes. False when it cannot (then work it out in JavaScript).
 */
export function nativeSeparable(src: Uint8ClampedArray, sw: number, w: number, h: number, hk: Float64Array, vk: Float64Array, fInv: number, strip: number, cols: Int32Array, rows: Int32Array, dst: Uint8ClampedArray, tables: (n: number) => FftTables): boolean {
  const e = ready();
  if (!e || w <= 0 || h <= 0) return false;
  const kx = hk.length, ky = vk.length, ih = h + ky - 1;
  // (only the part of the source read is copied in)
  let c0 = Infinity, c1 = -1, r0 = Infinity, r1 = -1;
  for (const c of cols) (c0 = Math.min(c0, c)), (c1 = Math.max(c1, c));
  for (const r of rows) (r0 = Math.min(r0, r)), (r1 = Math.max(r1, r));
  const pw = c1 - c0 + 1, ph = r1 - r0 + 1;
  // (the FFT sizes it needs: each strip's row length and the column's)
  const sizes = new Set<number>();
  if (kx > 32) for (let cs = 0; cs < w; cs += strip) sizes.add(pow2(Math.min(strip, w - cs) + kx - 1));
  if (ky > 32) sizes.add(pow2(ih));
  const tab = (n: number): number => n + 2 * Math.max(1, n >> 1);
  let numLen = 1 + 2 * sizes.size + kx + ky;
  for (const n of sizes) numLen += tab(n);
  e.sep_room(pw * ph * 4, w * h * 4, cols.length + rows.length, numLen);
  const b = e.memory.buffer, into = new Uint8Array(b, e.sep_src(), pw * ph * 4);
  for (let y = 0; y < ph; y++) into.set(src.subarray(((r0 + y) * sw + c0) * 4, ((r0 + y) * sw + c0 + pw) * 4), y * pw * 4);
  const idx = new Int32Array(b, e.sep_idx(), cols.length + rows.length);
  for (let i = 0; i < cols.length; i++) idx[i] = cols[i]! - c0;
  for (let i = 0; i < rows.length; i++) idx[cols.length + i] = rows[i]! - r0;
  const num = new Float64Array(b, e.sep_num(), numLen);
  num[0] = sizes.size;
  let at = 1 + 2 * sizes.size + kx + ky, d = 1;
  num.set(hk, d + 2 * sizes.size);
  num.set(vk, d + 2 * sizes.size + kx);
  for (const n of sizes) {
    const t = tables(n), half = Math.max(1, n >> 1);
    num[d++] = n;
    num[d++] = at;
    for (let i = 0; i < n; i++) num[at + i] = t.rev[i]!;
    num.set(t.cos.subarray(0, half), at + n);
    num.set(t.sin.subarray(0, half), at + n + half);
    at += tab(n);
  }
  if (!e.sep_run(w, h, kx, ky, strip, fInv, pw)) return false;
  dst.set(new Uint8Array(e.memory.buffer, e.sep_dst(), w * h * 4));
  return true;
}

let lutIn: Uint8Array | null = null, lutAt = -1;
/**
 * `blendLayer` of `composite-ops.ts` for a separable mode in the compiled code (`native/dab/src/comp.rs`): `src` composited onto `dst`
 * (RGBA bytes, the same size) at `op8` (0 to 255), the mode given as its table `lut` (`lut[s × 256 + d]`). The same bytes; false when it
 * cannot (then work it out in JavaScript).
 */
export function nativeSepLayer(dst: Uint8ClampedArray, src: Uint8ClampedArray, lut: Uint8Array, op8: number): boolean {
  return blendIn(dst, src, lut, (e, n) => e.sep_layer(n, op8));
}
/** The same for a hue, saturation or lightness mode (`native/dab/src/hsl.rs`), by its place `m` in `HSL_ORDER` of `composite-ops.ts`. */
export function nativeHslLayer(dst: Uint8ClampedArray, src: Uint8ClampedArray, m: number, op8: number): boolean {
  return blendIn(dst, src, null, (e, n) => e.hsl_layer(n, m, op8));
}
/** The pixels under and the layer's copied in (and a separable mode's table), `run`, and the pixels under copied back. */
function blendIn(dst: Uint8ClampedArray, src: Uint8ClampedArray, lut: Uint8Array | null, run: (e: Exports, n: number) => number): boolean {
  const e = ready(), n = dst.length >> 2;
  if (!e || n === 0) return false;
  const at = e.blend_room(n), b = new Uint8Array(e.memory.buffer, at, n * 8 + 65536);
  // (the table copied in only when it changed and did not move)
  if (lut && (lut !== lutIn || at !== lutAt)) b.set(lut, n * 8), (lutIn = lut), (lutAt = at);
  b.set(dst, 0);
  b.set(src, n * 4);
  if (!run(e, n)) return false;
  dst.set(new Uint8Array(e.memory.buffer, at, n * 4));
  return true;
}

/**
 * `dilate` of `layer-style.ts` in the compiled code (`native/dab/src/morph.rs`): alpha `a` (`w` × `h`) grown by whole reach `R`, its
 * kernel's rows as `kernel` (their count, then each one's dy, lo, hi, number of fading cells, and each cell's dx and weight). The same
 * bytes; null when it cannot.
 */
export function nativeDilate(a: Uint8Array, w: number, h: number, R: number, kernel: readonly number[]): Uint8Array | null {
  const e = ready();
  if (!e || a.length !== w * h || !a.length) return null;
  const at = e.morph_room(a.length, kernel.length);
  new Uint8Array(e.memory.buffer, at, a.length).set(a);
  new Float64Array(e.memory.buffer, e.morph_kernel(), kernel.length).set(kernel);
  if (!e.dilate(w, h, R)) return null;
  return new Uint8Array(e.memory.buffer, at, a.length).slice();
}

/**
 * HSV Adjustment (`"hsv"`) or Color Balance (`"balance"`) of `filter-adjust.ts` in the compiled code (`native/dab/src/adjust.rs`) over the
 * pixels `px` (RGBA, changed in place), with its settings `params` and the page's shared colour result `t3` (read and written back, as
 * the page's loop leaves it). The same bytes; false when it cannot.
 */
export function nativeAdjust(kind: "hsv" | "balance", px: Uint8ClampedArray, params: readonly number[], t3: Float64Array): boolean {
  const e = ready();
  const n = px.length >> 2;
  if (!e || !n || params.length > 21) return false;
  const at = e.adjust_room(n);
  new Uint8Array(e.memory.buffer, at, n * 4).set(px.subarray(0, n * 4));
  const par = new Float64Array(e.memory.buffer, e.adjust_params(), 24);
  par.fill(0).set(params);
  par.set(t3, 21);
  if (!(kind === "hsv" ? e.hsv_adjust(n) : e.color_balance(n))) return false;
  px.set(new Uint8Array(e.memory.buffer, at, n * 4));
  t3.set(new Float64Array(e.memory.buffer, e.adjust_params(), 24).subarray(21, 24));
  return true;
}

let saltSent: Exports | null = null;
/**
 * The filters' per-pixel random value (`Random2D.at` of `filter-random.ts`) in the compiled code (`native/dab/src/random.rs`), its
 * shuffle table `salt` sent once: a function of the seed and the place (whole 32-bit numbers), giving the page's value; null when it
 * cannot.
 */
export function nativeRandom(salt: Uint8Array): ((seed: number, x: number, y: number) => number) | null {
  const e = ready();
  if (!e || salt.length !== 65536) return null;
  // (sent to this instance: a new start makes another)
  if (saltSent !== e) new Uint8Array(e.memory.buffer, e.rand_salt(), 65536).set(salt), (saltSent = e);
  return e.rand2d;
}

/**
 * Index Colors' nearest palette colour (`indexColors` of `filter-art.ts`) in the compiled code (`native/dab/src/palette.rs`): for the
 * palette `pal` (16-bit Lab, three numbers a colour) and the factors `f`, a function giving each of `n` colours of `labs` (the same
 * form) its palette place, in an array reused by the next call; null when it cannot.
 */
export function nativeIndexPicker(pal: readonly (readonly number[])[], f: readonly number[]): ((labs: Float64Array, n: number) => Uint32Array | null) | null {
  const e = ready();
  if (!e || !pal.length) return null;
  const np = pal.length, flat = new Float64Array(3 + 3 * np);
  flat.set(f.slice(0, 3));
  pal.forEach((c, i) => flat.set(c.slice(0, 3), 3 + 3 * i));
  return (labs, n) => {
    if (!native.on || made !== e) return null;
    const at = e.index_room(np, n);
    const b = new Float64Array(e.memory.buffer, at, 3 + 3 * (np + n));
    b.set(flat);
    b.set(labs.subarray(0, 3 * n), 3 + 3 * np);
    if (!e.index_pick(np, n)) return null;
    return new Uint32Array(e.memory.buffer, e.index_picks(), n);
  };
}

/**
 * Oilpaint (`oilpaint` of `filter-art.ts`) in the compiled code (`native/dab/src/oil.rs`): the layer `src` (`sw` × `sh`, RGBA) with its
 * brightness bands `band` (-1: transparent), the box `w` × `h` at (`ox`, `oy`) written into `out`, reach `r`, `smooth` bands. The same
 * bytes; false when it cannot.
 */
export function nativeOilpaint(src: Uint8ClampedArray, band: Int16Array, sw: number, sh: number, ox: number, oy: number, w: number, h: number, r: number, smooth: number, out: Uint8ClampedArray): boolean {
  const e = ready();
  if (!e || r < 0 || smooth < 0 || smooth > 32767 || !(w * h) || src.length < sw * sh * 4 || out.length < w * h * 4) return false;
  const at = e.oil_room(sw * sh, w * h);
  new Uint8Array(e.memory.buffer, at, sw * sh * 4).set(src.subarray(0, sw * sh * 4));
  new Int16Array(e.memory.buffer, e.oil_band(), sw * sh).set(band);
  if (!e.oilpaint(sw, sh, ox, oy, w, h, r, smooth)) return false;
  out.set(new Uint8Array(e.memory.buffer, e.oil_out(), w * h * 4));
  return true;
}

/**
 * The filters' 2D convolution by taps (`convolveDirect` of `filter-convolve.ts`) in the compiled code (`native/dab/src/conv.rs`): room
 * for a band of `nb` numbers (read into `buf`, in its memory) and the taps' weights `wt` and places `at`; `run` sums a band of `bh` rows
 * of `w` pixels (read `pw` wide) and gives its bytes, as the page's `finish` writes them (null: it could not). Null when it cannot.
 */
export function nativeConvolver(nb: number, wt: Float64Array, at: Int32Array, w: number, rows: number): { buf: Float64Array; run(bh: number, pw: number, fInv: number, off: number): Uint8Array | null } | null {
  const e = ready();
  if (!e || !wt.length || wt.length !== at.length) return null;
  const b = e.conv_room(nb, wt.length, w * rows * 4);
  const mem = e.memory.buffer;
  new Float64Array(mem, e.conv_taps(), wt.length).set(wt);
  new Int32Array(mem, e.conv_at(), at.length).set(at);
  return {
    buf: new Float64Array(mem, b, nb),
    run: (bh, pw, fInv, off) => (e.memory.buffer === mem && made === e && e.conv_direct(w, bh, pw, wt.length, fInv, off) ? new Uint8Array(mem, e.conv_out(), w * bh * 4) : null),
  };
}

/**
 * Filling (`floodRegion` and `similarRegion` of `fill.ts`) in the compiled code (`native/dab/src/fill.rs`): the pixels `d` (`w` × `h`)
 * read in with the Lab constants `k` (LIN, the RGB to XYZ matrix, WX, WZ, fLab's line); `shares` gives each pixel's share as the page's
 * `opacity` (`mode` 0 the difference, 1 the difference or clear), `flood` the region a click reaches (gaps up to `gap` px closed, from the shares).
 * Each array is the compiled code's, read before the next call. Null when it cannot.
 */
export function nativeFill(d: ArrayLike<number> & { length: number }, w: number, h: number, k: readonly number[]): {
  shares(mode: number, ref: readonly number[], threshold: number, spread: number, until: boolean, within: Uint8Array | null): Uint8Array | null;
  flood(sx: number, sy: number, gap: number): Uint8Array | null;
} | null {
  const e = ready(), n = w * h;
  if (!e || !n || d.length < n * 4 || k.length !== 270) return null;
  const at = e.fill_room(n);
  new Uint8Array(e.memory.buffer, at, n * 4).set(d instanceof Uint8Array || d instanceof Uint8ClampedArray ? d.subarray(0, n * 4) : Array.from({ length: n * 4 }, (_, i) => d[i]!));
  new Float64Array(e.memory.buffer, e.fill_k(), 270).set(k);
  // (its memory may grow in a call, keeping what is in it: every view is made at its use)
  return {
    shares: (mode, ref, threshold, spread, until, within) => {
      if (made !== e) return null;
      if (within) new Uint8Array(e.memory.buffer, e.fill_within(), n).set(within.subarray(0, n));
      return e.fill_shares(n, mode, ref[0]!, ref[1]!, ref[2]!, ref[3]!, threshold, spread, until ? 1 : 0, within ? 1 : 0) ? new Uint8Array(e.memory.buffer, e.fill_share(), n) : null;
    },
    flood: (sx, sy, gap) => {
      if (made !== e || (gap > 0 && !e.fill_gaps(w, h, gap))) return null;
      return e.fill_flood(w, h, sx, sy, gap > 0 ? 1 : 0) ? new Uint8Array(e.memory.buffer, e.fill_out(), n) : null;
    },
  };
}

/** One colour's Lab in the compiled code (its own cube root, the engines'), with the Lab constants `k` of `nativeFill`; null when it
 *  cannot. */
export function nativeLab(r: number, g: number, b: number, k: readonly number[]): [number, number, number] | null {
  const e = ready();
  if (!e || k.length !== 270) return null;
  e.fill_room(1);
  new Float64Array(e.memory.buffer, e.fill_k(), 270).set(k);
  const o = new Float64Array(e.memory.buffer, e.lab_of(r, g, b), 3);
  return [o[0]!, o[1]!, o[2]!];
}

/** One of the selection's edits in the compiled code (`select-filters.ts`, `native/dab/src/select.rs`). */
export type SelEdit = { kind: "round"; r: number; grow: boolean; edge: boolean } | { kind: "border"; r: number; smooth: boolean } | { kind: "feather"; r: number; k: Float64Array };

/** A part of the selection (`a`, `w` × `h` bytes) through an edit in the compiled code: the same bytes, a new array; null when it cannot. */
export function nativeSelEdit(a: Uint8Array, w: number, h: number, edit: SelEdit): Uint8Array | null {
  const e = ready(), n = w * h, r = edit.r;
  if (!e || a.length !== n || !Number.isInteger(r) || r < 1 || r > 1 << 20) return null;
  const k = edit.kind === "feather" ? edit.k : null;
  // (the room made first: it may grow the memory)
  const at = e.sel_room(n, k ? k.length : 0);
  new Uint8Array(e.memory.buffer, at, n).set(a);
  if (k) new Float64Array(e.memory.buffer, e.sel_k(), k.length).set(k);
  const ok = edit.kind === "round" ? e.sel_round(w, h, r, edit.grow ? 1 : 0, edit.edge ? 1 : 0) : edit.kind === "border" ? e.sel_border(w, h, r, edit.smooth ? 1 : 0) : e.sel_feather(w, h, r);
  return ok ? new Uint8Array(e.memory.buffer, e.sel_out(), n).slice() : null;
}

/**
 * A GIF's frames packed in the compiled code (`encodeGif` of `gif.ts`, `native/dab/src/gif.rs`): made with the GIF's palette, it gives
 * each frame's bytes from its code size on (the same bytes, read before the next frame); null when it cannot.
 */
export function nativeGifFrames(colours: readonly number[]): ((rgba: Uint8ClampedArray) => Uint8Array | null) | null {
  const e = ready();
  if (!e || !colours.length || colours.length > 256) return null;
  new Uint32Array(e.memory.buffer, e.gif_pal(), 256).set(colours);
  e.gif_begin();
  return (rgba) => {
    if (made !== e) return null;
    // (the room made first: it may grow the memory)
    const at = e.gif_room(rgba.length);
    new Uint8Array(e.memory.buffer, at, rgba.length).set(rgba);
    const n = e.gif_frame(rgba.length >> 2, colours.length);
    return n ? new Uint8Array(e.memory.buffer, e.gif_out(), n) : null;
  };
}

/**
 * Room for a colour smudge dab of `n` pixels in the compiled code's memory (`native/dab/src/smudge.rs`): four slots of its pixels, its
 * shape, two colours; `lay` mixes and lays it in slot 2 as `smudgeDab` does. Its views hold until the next call into the compiled code
 * (one that grows its memory leaves them empty), so they are filled and laid at once. Null when the compiled code is not ready.
 */
export interface SmudgeRoom {
  readonly slots: readonly Float32Array[];
  readonly mask: Float32Array;
  readonly cols: Float32Array;
  /** Pixels `j0` to `j1` laid. */
  lay(j0: number, j1: number, base: number, steps: ReadonlyArray<readonly [kind: number, slot: number, rate: number]>, fo: number): boolean;
}
/** How many smudge dabs the compiled code laid (for the tests). */
export const smudgeLaid = { n: 0 };
export function smudgeRoom(n: number): SmudgeRoom | null {
  const e = ready();
  if (!e || n <= 0) return null;
  const p = e.smudge_room(n), buf = e.memory.buffer, at = (o: number, len: number): Float32Array => new Float32Array(buf, p + o * 4, len);
  return {
    slots: [0, 1, 2, 3].map((k) => at(k * n * 4, n * 4)),
    mask: at(n * 16, n),
    cols: at(n * 17, 8),
    lay: (j0, j1, base, st, fo) => {
      const [a, b] = [st[0] ?? [0, -1, 0], st[1] ?? [0, -1, 0]];
      const ok = !!e.smudge_lay(n, j0, j1, base, st.length, a[0], a[1], a[2], b[0], b[1], b[2], fo);
      if (ok) smudgeLaid.n++;
      return ok;
    },
  };
}
