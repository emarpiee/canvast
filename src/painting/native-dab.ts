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
  dab(kind: number, x0: number, y0: number, w: number, h: number, n: number, cx: number, cy: number, cos: number, sin: number, fx: number, fy: number): number;
}
let ex: Exports | null = null;
let P: Float64Array, T: Float32Array, O: Float64Array, tableLen = 0, outLen = 0, tableIn: Float32Array | null = null;

function views(e: Exports): void {
  const b = e.memory.buffer;
  P = new Float64Array(b, e.params(), 32);
  T = new Float32Array(b, e.table(), (tableLen = e.table_len()));
  O = new Float64Array(b, e.out(), (outLen = e.out_len()));
  tableIn = null;
}
/** Made once, at start. */
export function startNativeDab(): Promise<void> {
  return WebAssembly.instantiate(bytes as BufferSource).then(
    (r) => {
      const e = r.instance.exports as unknown as Exports;
      views(e);
      ex = e;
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
  const e = ex;
  if (!e || w * h > outLen || (tip.table && tip.table.length > tableLen)) return null;
  if (O.buffer !== e.memory.buffer) views(e);
  for (let i = 0; i < tip.p.length; i++) P[i] = tip.p[i]!;
  if (tip.table && tip.table !== tableIn) {
    T.set(tip.table);
    tableIn = tip.table;
  }
  return e.dab(tip.kind, x0, y0, w, h, n, cx, cy, cos, sin, fx, fy) ? O : null;
}
