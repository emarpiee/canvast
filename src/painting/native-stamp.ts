/**
 * Laying a dab with the compiled stamp (`native/dab`, `stamp`), shared by the page (`native-dab.ts`) and the workers that lay parts of a
 * big dab at once (`dab-pool.ts`): each with its own instance of the compiled code, the same values.
 */
/** Which loop a tip is read by, its numbers and its table (`native/dab/src/lib.rs`, `dab`). */
export interface NativeTip {
  readonly kind: number;
  readonly p: readonly number[];
  readonly table?: Float32Array;
  /** A colour picture tip's colours (three numbers a pixel of its picture), for its own colour in the stroke. */
  readonly rgb?: Float32Array;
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
  /** The brush's texture, worked out by the compiled stamp (`native/dab/src/texture.rs`); null: none. */
  texture: NativeTexture | null;
  /** The dab's colour: one colour, the tip's own (its `rgb`), or none. */
  tint: readonly [number, number, number] | "tip" | null;
}
/** A brush texture as `textureFn` reads it: its pattern's greys (`w` × `h`, repeated from (ox, oy), whole pixels), its mode's place in
 *  `TEXTURE_MODES`, soft or not, and its strength. */
export interface NativeTexture {
  readonly v: Float32Array;
  readonly w: number;
  readonly h: number;
  readonly ox: number;
  readonly oy: number;
  readonly mode: number;
  readonly soft: boolean;
  readonly k: number;
}

/** What `stampWith` needs of the compiled code. */
export interface StampExports {
  memory: WebAssembly.Memory;
  params(): number;
  table(): number;
  table_len(): number;
  piece(): number;
  piece_len(): number;
  tint(): number;
  rgb_room(len: number): number;
  tex_room(len: number): number;
  stamp(kind: number, x0: number, y0: number, w: number, h: number, n: number, cx: number, cy: number, cos: number, sin: number, fx: number, fy: number, reach: number, wash: number, hard: number, cap: number, avg: number, flow: number, threshold: number, soften: number, texMode: number, texSoft: number, texK: number, texW: number, texH: number, texOx: number, texOy: number, tintKind: number, tr: number, tg: number, tb: number): number;
}
/** An instance's views of its memory, and what was last copied in (a table, a texture, a colour picture), not to copy it again. */
export class StampViews {
  P!: Float64Array;
  T!: Float32Array;
  Q!: Float32Array;
  tableLen = 0;
  pieceLen = 0;
  tableIn: Float32Array | null = null;
  texIn: Float32Array | null = null;
  rgbIn: Float32Array | null = null;
  constructor(readonly e: StampExports) {
    this.make();
  }
  /** Made again (the memory grew: the old views see nothing). */
  make(): void {
    const b = this.e.memory.buffer;
    this.P = new Float64Array(b, this.e.params(), 32);
    this.T = new Float32Array(b, this.e.table(), (this.tableLen = this.e.table_len()));
    this.Q = new Float32Array(b, this.e.piece(), (this.pieceLen = this.e.piece_len()));
    this.tableIn = null;
  }
  fresh(): void {
    if (this.Q.buffer !== this.e.memory.buffer) this.make();
  }
}
/** `nativeStamp`, with the instance `v`. */
export function stampWith(v: StampViews, tip: NativeTip, tile: Float32Array, size: number, bx: number, by: number, xa: number, ya: number, xb: number, yb: number, n: number, cx: number, cy: number, cos: number, sin: number, fx: number, fy: number, lay: NativeLay, colours: Float32Array | null = null): boolean {
  const e = v.e, w = xb - xa, h = yb - ya, tint = lay.tint;
  if (w * h > v.pieceLen || (tip.table && tip.table.length > v.tableLen) || (tint && !colours) || (tint === "tip" && !tip.rgb)) return false;
  v.fresh();
  for (let i = 0; i < tip.p.length; i++) v.P[i] = tip.p[i]!;
  if (tip.table && tip.table !== v.tableIn) {
    v.T.set(tip.table);
    v.tableIn = tip.table;
  }
  const tx = lay.texture;
  if (tx && tx.v !== v.texIn) {
    // (the pattern copied in once; making room may move the memory, so the views are made again)
    const at = e.tex_room(tx.v.length);
    new Float32Array(e.memory.buffer, at, tx.v.length).set(tx.v);
    v.texIn = tx.v;
    v.fresh();
  }
  if (tint === "tip" && tip.rgb !== v.rgbIn) {
    const at = e.rgb_room(tip.rgb!.length);
    new Float32Array(e.memory.buffer, at, tip.rgb!.length).set(tip.rgb!);
    v.rgbIn = tip.rgb!;
    v.fresh();
  }
  for (let j = 0; j < h; j++) {
    const o = (ya - by + j) * size + xa - bx;
    v.Q.set(tile.subarray(o, o + w), j * w);
  }
  const C = tint ? new Float32Array(e.memory.buffer, e.tint(), w * h * 3) : null;
  if (C) for (let j = 0; j < h; j++) {
    const o = ((ya - by + j) * size + xa - bx) * 3;
    C.set(colours!.subarray(o, o + w * 3), j * w * 3);
  }
  const one = tint && tint !== "tip" ? tint : null;
  if (!e.stamp(tip.kind, xa, ya, w, h, n, cx, cy, cos, sin, fx, fy, lay.reach, lay.wash ? 1 : 0, lay.hard ? 1 : 0, lay.cap, lay.avg, lay.flow, lay.threshold, lay.soften, tx ? tx.mode : -1, tx?.soft ? 1 : 0, tx?.k ?? 0, tx?.w ?? 0, tx?.h ?? 0, tx?.ox ?? 0, tx?.oy ?? 0, tint === "tip" ? 2 : one ? 1 : 0, one?.[0] ?? 0, one?.[1] ?? 0, one?.[2] ?? 0)) return false;
  for (let j = 0; j < h; j++) tile.set(v.Q.subarray(j * w, j * w + w), (ya - by + j) * size + xa - bx);
  if (C) for (let j = 0; j < h; j++) colours!.set(C.subarray(j * w * 3, (j + 1) * w * 3), ((ya - by + j) * size + xa - bx) * 3);
  return true;
}
