/**
 * A small GIF writer for the recorder's timelapse: frames of one size, one palette of up to 256 colours for all of them (taken from the
 * frames, the most used first), each frame written whole, looping. Small on purpose: a timelapse to share, not a master copy.
 */

import { nativeGifFrames } from "./native-dab";
export interface GifFrame {
  /** RGBA, width × height × 4. */
  data: Uint8ClampedArray;
}

/** The GIF of these frames, `delay` hundredths of a second each. */
export function encodeGif(width: number, height: number, frames: readonly GifFrame[], delay: number): Uint8Array {
  const palette = makePalette(frames), dict = newDict(), fast = nativeGifFrames(palette.colours);
  const out = new Bytes();
  out.str("GIF89a");
  out.u16(width);
  out.u16(height);
  out.byte(0xf7); // global table of 256 colours, 8 bits each
  out.byte(0);
  out.byte(0);
  for (let i = 0; i < 256; i++) {
    const c = palette.colours[i] ?? 0;
    out.byte((c >> 16) & 255);
    out.byte((c >> 8) & 255);
    out.byte(c & 255);
  }
  // loop for ever
  out.bytes([0x21, 0xff, 0x0b]);
  out.str("NETSCAPE2.0");
  out.bytes([3, 1, 0, 0, 0]);
  for (const f of frames) {
    out.bytes([0x21, 0xf9, 4, 0]);
    out.u16(Math.max(2, Math.round(delay)));
    out.bytes([0, 0]);
    out.byte(0x2c);
    out.u16(0);
    out.u16(0);
    out.u16(width);
    out.u16(height);
    out.byte(0);
    // (in the compiled code when it is ready: the same bytes)
    const packed = fast?.(f.data);
    if (packed) {
      out.chunk(packed);
      continue;
    }
    const idx = new Uint8Array(width * height);
    const d = f.data;
    for (let i = 0, j = 0; i < idx.length; i++, j += 4) idx[i] = palette.index(d[j]!, d[j + 1]!, d[j + 2]!);
    lzw(idx, 8, out, dict);
  }
  out.byte(0x3b);
  return out.done();
}

/** Up to 256 colours for the frames, and the nearest one to any colour (by its 15-bit cell, kept once found). */
export function makePalette(frames: readonly GifFrame[]): { colours: number[]; index(r: number, g: number, b: number): number } {
  const counts = new Uint32Array(32768);
  const sums = new Float64Array(32768 * 3);
  const step = Math.max(1, Math.floor(frames.length / 12));
  for (let fi = frames.length - 1; fi >= 0; fi -= step) {
    const d = frames[fi]!.data;
    for (let j = 0; j < d.length; j += 8) {
      const r = d[j]!, g = d[j + 1]!, b = d[j + 2]!, k = ((r >> 3) << 10) | ((g >> 3) << 5) | (b >> 3);
      counts[k]!++;
      sums[k * 3] = sums[k * 3]! + r;
      sums[k * 3 + 1] = sums[k * 3 + 1]! + g;
      sums[k * 3 + 2] = sums[k * 3 + 2]! + b;
    }
  }
  const cells = [...counts.keys()].filter((k) => counts[k]! > 0).sort((a, b) => counts[b]! - counts[a]!);
  const colours: number[] = [];
  const near = (c: number, r: number, g: number, b: number): number => {
    const dr = ((c >> 16) & 255) - r, dg = ((c >> 8) & 255) - g, db = (c & 255) - b;
    return dr * dr * 2 + dg * dg * 4 + db * db * 3;
  };
  for (const k of cells) {
    if (colours.length >= 256) break;
    const n = counts[k]!, r = Math.round(sums[k * 3]! / n), g = Math.round(sums[k * 3 + 1]! / n), b = Math.round(sums[k * 3 + 2]! / n);
    const c = (r << 16) | (g << 8) | b;
    // (a colour too close to one taken leaves room for others while there are many)
    if (cells.length > 256 && colours.some((o) => near(o, r, g, b) < 48)) continue;
    colours.push(c);
  }
  if (!colours.length) colours.push(0);
  const memo = new Int16Array(32768).fill(-1);
  return {
    colours,
    index(r, g, b) {
      const k = ((r >> 3) << 10) | ((g >> 3) << 5) | (b >> 3);
      const m = memo[k]!;
      if (m >= 0) return m;
      let best = 0, bd = Infinity;
      for (let i = 0; i < colours.length; i++) {
        const dd = near(colours[i]!, r, g, b);
        if (dd < bd) {
          bd = dd;
          best = i;
        }
      }
      memo[k] = best;
      return best;
    },
  };
}

class Bytes {
  private buf = new Uint8Array(1 << 16);
  private n = 0;
  byte(b: number): void {
    if (this.n >= this.buf.length) {
      const next = new Uint8Array(this.buf.length * 2);
      next.set(this.buf);
      this.buf = next;
    }
    this.buf[this.n++] = b & 255;
  }
  chunk(a: Uint8Array): void {
    while (this.n + a.length > this.buf.length) {
      const next = new Uint8Array(this.buf.length * 2);
      next.set(this.buf);
      this.buf = next;
    }
    this.buf.set(a, this.n);
    this.n += a.length;
  }
  bytes(a: readonly number[]): void {
    for (const b of a) this.byte(b);
  }
  u16(v: number): void {
    this.byte(v & 255);
    this.byte((v >> 8) & 255);
  }
  str(s: string): void {
    for (let i = 0; i < s.length; i++) this.byte(s.charCodeAt(i));
  }
  done(): Uint8Array {
    return this.buf.slice(0, this.n);
  }
}

/** The LZW dictionary's table, made once for all of a GIF's frames (6 MB). */
interface Dict {
  codes: Uint16Array;
  made: Uint32Array;
  round: number;
}
const newDict = (): Dict => ({ codes: new Uint16Array(1 << 20), made: new Uint32Array(1 << 20), round: 0 });

/** The pixels' indexes, LZW-packed in sub-blocks of 255 bytes, as a GIF frame holds them. */
function lzw(pixels: Uint8Array, minBits: number, out: Bytes, dict: Dict): void {
  out.byte(minBits);
  const clear = 1 << minBits, end = clear + 1;
  let size = minBits + 1, next = end + 1;
  // (the dictionary: a code for each prefix and pixel, a table of every key; an entry counts only when it was made in this round, so
  // a clear, or the next frame, is one number more)
  const { codes, made } = dict;
  let round = ++dict.round;
  let block: number[] = [], acc = 0, bits = 0;
  const put = (code: number): void => {
    acc |= code << bits;
    bits += size;
    while (bits >= 8) {
      block.push(acc & 255);
      acc >>>= 8;
      bits -= 8;
      if (block.length === 255) {
        out.byte(255);
        out.bytes(block);
        block = [];
      }
    }
  };
  put(clear);
  let prefix = pixels.length ? pixels[0]! : 0;
  for (let i = 1; i < pixels.length; i++) {
    const c = pixels[i]!, key = (prefix << 8) | c;
    if (made[key] === round) {
      prefix = codes[key]!;
      continue;
    }
    put(prefix);
    if (next < 4096) {
      codes[key] = next++;
      made[key] = round;
      if (next > 1 << size && size < 12) size++;
    } else {
      put(clear);
      round = ++dict.round;
      size = minBits + 1;
      next = end + 1;
    }
    prefix = c;
  }
  put(prefix);
  put(end);
  if (bits > 0) block.push(acc & 255);
  if (block.length) {
    out.byte(block.length);
    out.bytes(block);
  }
  out.byte(0);
}
