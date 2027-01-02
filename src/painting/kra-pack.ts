/**
 * A layer's or mask's pixels packed as the original's paint device keeps them, square by square: each square of 64 px (the original's
 * tile) turned into its tile's bytes (BGRA for a layer, one byte for a mask), split by channel and packed with LZF. Pure, so the page and
 * the save helpers (`save-pool.ts`, on the other cores) pack the same bytes.
 */
import { TILE, tileChunk } from "./kra-tiles";

/** A square's pixels (RGBA, as a canvas gives them) and its corner in the painting. */
export interface PackSquare {
  x: number;
  y: number;
  w: number;
  h: number;
  data: Uint8ClampedArray;
}
/** What a square becomes in the file: a layer's tile (BGRA) or a mask's (one byte, its brightness times its alpha, as canvast reads a mask). */
export type PackKind = "rgba" | "mask";
/** A pixel's bytes in a tile of the original, and whether it counts as nothing there. */
export interface TileBytes {
  size: number;
  byte: (px: Uint8ClampedArray, i: number, out: Uint8Array, o: number) => void;
  empty: (px: Uint8ClampedArray, i: number) => boolean;
}
export const RGBA: TileBytes = { size: 4, byte: (d, i, o, k) => ((o[k] = d[i + 2]!), (o[k + 1] = d[i + 1]!), (o[k + 2] = d[i]!), (o[k + 3] = d[i + 3]!)), empty: (d, i) => d[i + 3] === 0 };
export const MASK: TileBytes = { size: 1, byte: (d, i, o, k) => (o[k] = Math.round((d[i]! * 0.299 + d[i + 1]! * 0.587 + d[i + 2]! * 0.114) * (d[i + 3]! / 255))), empty: (d, i) => d[i + 3] === 0 || d[i]! + d[i + 1]! + d[i + 2]! === 0 };
export const BYTES: Record<PackKind, TileBytes> = { rgba: RGBA, mask: MASK };

/** A job for a save helper (`save-pool.ts`): squares to pack, and its answer: the packed squares, or why it could not. */
export interface PackJob {
  id: number;
  kind: PackKind;
  squares: PackSquare[];
}
export interface PackDone {
  pack: number;
  out?: Uint8Array[];
  /** The CRC-32 of `out` one after the other, so the page never reads it again to write the ZIP. */
  crc?: number;
  error?: string;
}

/** A square's tile bytes (a whole tile, what the square does not cover left 0), or null when every pixel counts as nothing. */
export function tileBytes(s: PackSquare, t: TileBytes): Uint8Array | null {
  const data = new Uint8Array(TILE * TILE * t.size), d = s.data;
  let any = false;
  for (let y = 0; y < TILE && y < s.h; y++)
    for (let x = 0; x < TILE && x < s.w; x++) {
      const i = (y * s.w + x) * 4;
      if (!t.empty(d, i)) any = true;
      t.byte(d, i, data, (y * TILE + x) * t.size);
    }
  return any ? data : null;
}

/** Squares packed in the order given: each square's place line and bytes, one array each (none for an empty square). */
export function packSquares(squares: readonly PackSquare[], kind: PackKind): Uint8Array[] {
  const t = BYTES[kind], out: Uint8Array[] = [];
  for (const s of squares) {
    const data = tileBytes(s, t);
    if (!data) continue;
    const [head, body] = tileChunk(t.size, { x: s.x, y: s.y, data });
    const one = new Uint8Array(head.length + body.length);
    one.set(head, 0);
    one.set(body, head.length);
    out.push(one);
  }
  return out;
}
