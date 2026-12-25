/**
 * A dab's coverage over a box of pixels, from the tip loops compiled from Rust (`native/dab`, ADR 0213): each value the same, to the
 * last bit, as the tip's own `at` there, a few times faster, as each tip kind is one loop with no call a pixel. It is made at start
 * without waiting; until then, and for a tip with no loop of its own (`Shape.native` left out), the caller reads `at` as before.
 */
import bytes from "./native/dab.wasm";

/** Which loop a tip is read by, its numbers and its table (`native/dab/src/lib.rs`, `dab`). */
export interface NativeTip {
  readonly kind: number;
  readonly p: readonly number[];
  readonly table?: Float32Array;
}
interface Exports {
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
  stamp(kind: number, x0: number, y0: number, w: number, h: number, n: number, cx: number, cy: number, cos: number, sin: number, fx: number, fy: number, reach: number, wash: number, hard: number, cap: number, avg: number, flow: number, threshold: number, soften: number): number;
  dab(kind: number, x0: number, y0: number, w: number, h: number, n: number, cx: number, cy: number, cos: number, sin: number, fx: number, fy: number): number;
}
let made: Exports | null = null;
/** Off: everything is worked out in JavaScript, as before the compiled code is ready (for comparing the two). */
export const native = { on: true };
const ready = (): Exports | null => (native.on ? made : null);
let P: Float64Array, T: Float32Array, O: Float64Array, Q: Float32Array, tableLen = 0, outLen = 0, pieceLen = 0, tableIn: Float32Array | null = null;

function views(e: Exports): void {
  const b = e.memory.buffer;
  P = new Float64Array(b, e.params(), 32);
  T = new Float32Array(b, e.table(), (tableLen = e.table_len()));
  O = new Float64Array(b, e.out(), (outLen = e.out_len()));
  Q = new Float32Array(b, e.piece(), (pieceLen = e.piece_len()));
  tableIn = null;
}
/** Made once, at start. */
export function startNativeDab(): Promise<void> {
  return WebAssembly.instantiate(bytes as BufferSource).then(
    (r) => {
      const e = r.instance.exports as unknown as Exports;
      views(e);
      made = e;
    },
    () => undefined, // (without it every dab is read in JavaScript, as before: same pixels)
  );
}
void startNativeDab();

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
  if (tip.table && tip.table !== tableIn) {
    T.set(tip.table);
    tableIn = tip.table;
  }
  return e.dab(tip.kind, x0, y0, w, h, n, cx, cy, cos, sin, fx, fy) ? O : null;
}

let whole = new Float64Array(0);
/**
 * As `nativeDab`, for a box of any size (made a band of rows at a time). The array is reused by the next call; null when it cannot.
 */
export function nativeBox(tip: NativeTip, x0: number, y0: number, w: number, h: number, n: number, cx: number, cy: number, cos: number, sin: number, fx: number, fy: number): Float64Array | null {
  if (!ready() || w <= 0 || h <= 0 || w > outLen) return null;
  if (whole.length < w * h) whole = new Float64Array(w * h);
  const band = Math.max(1, Math.floor(outLen / w));
  for (let y = 0; y < h; y += band) {
    const rows = Math.min(band, h - y), got = nativeDab(tip, x0, y0 + y, w, rows, n, cx, cy, cos, sin, fx, fy);
    if (!got) return null;
    whole.set(got.subarray(0, w * rows), y * w);
  }
  return whole;
}

/** How a dab is laid down by `nativeStamp`, as `Coverage.stamp` works it out (its `cap` and `avg` with Hard flow already in them). */
export interface NativeLay {
  reach: number;
  wash: boolean;
  hard: boolean;
  cap: number;
  avg: number;
  flow: number;
  /** Sharpness's threshold, or −1 for none, and its Soften edge. */
  threshold: number;
  soften: number;
}
/**
 * One dab laid on the box from (xa, ya) to (xb, yb) of a stroke's square `tile` (`size` px a side, its corner at (bx, by)), as
 * `Coverage.stamp` lays a dab with no texture, noise or colour of its own: the same values. False when it cannot (then lay it there).
 */
export function nativeStamp(tip: NativeTip, tile: Float32Array, size: number, bx: number, by: number, xa: number, ya: number, xb: number, yb: number, n: number, cx: number, cy: number, cos: number, sin: number, fx: number, fy: number, lay: NativeLay): boolean {
  const e = ready(), w = xb - xa, h = yb - ya;
  if (!e || w * h > pieceLen || (tip.table && tip.table.length > tableLen)) return false;
  if (Q.buffer !== e.memory.buffer) views(e);
  for (let i = 0; i < tip.p.length; i++) P[i] = tip.p[i]!;
  if (tip.table && tip.table !== tableIn) {
    T.set(tip.table);
    tableIn = tip.table;
  }
  for (let j = 0; j < h; j++) {
    const o = (ya - by + j) * size + xa - bx;
    Q.set(tile.subarray(o, o + w), j * w);
  }
  if (!e.stamp(tip.kind, xa, ya, w, h, n, cx, cy, cos, sin, fx, fy, lay.reach, lay.wash ? 1 : 0, lay.hard ? 1 : 0, lay.cap, lay.avg, lay.flow, lay.threshold, lay.soften)) return false;
  for (let j = 0; j < h; j++) tile.set(Q.subarray(j * w, j * w + w), (ya - by + j) * size + xa - bx);
  return true;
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
