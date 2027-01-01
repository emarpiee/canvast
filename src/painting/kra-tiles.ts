/**
 * The original's own file's pixels: each layer's paint device as 64 × 64 tiles, each tile's bytes split by channel (all the first bytes,
 * then the second…) and packed with LZF, behind a short text header. Read and written as its tiled data manager and tile compressor 2 do.
 */

export const TILE = 64;

/** LZF unpacked, as the original's `lzff_decompress` (null: broken data). */
export function lzfDecompress(input: Uint8Array, outLen: number): Uint8Array | null {
  const out = new Uint8Array(outLen);
  let ip = 0, op = 0;
  // (as the original's loop: its last byte is never a control byte)
  const limit = input.length - 1;
  while (ip < limit) {
    const c = input[ip++]!;
    if (c < 32) {
      const n = c + 1;
      if (op + n > outLen || ip + n > input.length) return null;
      out.set(input.subarray(ip, ip + n), op);
      ip += n;
      op += n;
    } else {
      let len = (c >> 5) - 1;
      let ref = op - ((c & 31) << 8) - 1;
      if (len === 6) len += input[ip++]!;
      ref -= input[ip++]!;
      if (op + len + 3 > outLen || ref < 0) return null;
      for (let k = 0; k < len + 3; k++) out[op++] = out[ref++]!;
    }
  }
  return op === outLen ? out : null;
}

/** LZF packed: the format the original reads (3-byte matches up to 8 KiB back, literals in runs of 32). */
export function lzfCompress(input: Uint8Array): Uint8Array {
  const n = input.length, out = new Uint8Array(n + Math.ceil(n / 32) + 16), table = new Int32Array(1 << 14).fill(-1);
  let ip = 0, op = 0, lit = 0, litAt = op++;
  const flush = (): void => {
    if (lit) out[litAt] = lit - 1;
    else op--;
  };
  while (ip < n) {
    if (ip + 2 < n) {
      const h = (((input[ip]! << 16) | (input[ip + 1]! << 8) | input[ip + 2]!) * 2654435761) >>> 18;
      const ref = table[h]!;
      table[h] = ip;
      const dist = ip - ref - 1;
      if (ref >= 0 && dist < 8192 && input[ref] === input[ip] && input[ref + 1] === input[ip + 1] && input[ref + 2] === input[ip + 2]) {
        let len = 3;
        while (ip + len < n && len < 264 && input[ref + len] === input[ip + len]) len++;
        flush();
        const l = len - 2;
        if (l < 7) out[op++] = (l << 5) | (dist >> 8);
        else {
          out[op++] = (7 << 5) | (dist >> 8);
          out[op++] = l - 7;
        }
        out[op++] = dist & 255;
        ip += len;
        lit = 0;
        litAt = op++;
        continue;
      }
    }
    out[op++] = input[ip++]!;
    if (++lit === 32) {
      out[litAt] = 31;
      lit = 0;
      litAt = op++;
    }
  }
  flush();
  return out.slice(0, op);
}

/** One tile as stored: where it is (device pixels) and its pixels, pixel after pixel (not split by channel). */
export interface Tile {
  x: number;
  y: number;
  data: Uint8Array;
}

const enc = new TextEncoder();
const dec = new TextDecoder("latin1");

/** A paint device's file read: its pixel size and tiles (null: not one). */
export function readTiles(bytes: Uint8Array): { pixelSize: number; tiles: Tile[] } | null {
  let at = 0;
  const line = (): string | null => {
    const end = bytes.indexOf(10, at);
    if (end < 0) return null;
    const s = dec.decode(bytes.subarray(at, end)).trim();
    at = end + 1;
    return s;
  };
  const first = line();
  if (!first?.startsWith("VERSION 2")) return null;
  let pixelSize = 4, count = -1;
  for (let k = 0; k < 8 && count < 0; k++) {
    const [key, value] = (line() ?? "").split(" ");
    const v = Number(value);
    if ((key === "TILEWIDTH" || key === "TILEHEIGHT") && v !== TILE) return null;
    if (key === "PIXELSIZE") pixelSize = v;
    if (key === "DATA") count = v;
  }
  if (!(pixelSize >= 1 && pixelSize <= 32) || count < 0) return null;
  const size = TILE * TILE * pixelSize, tiles: Tile[] = [];
  for (let k = 0; k < count; k++) {
    const head = line()?.split(",");
    if (!head || head.length !== 4 || head[2] !== "LZF") return null;
    const len = Number(head[3]), body = bytes.subarray(at, at + len);
    at += len;
    if (body.length !== len || !len) return null;
    let data: Uint8Array | null;
    if (body[0] === 1) {
      const planar = lzfDecompress(body.subarray(1), size);
      if (!planar) return null;
      // (the bytes come by channel: put each pixel back together)
      data = new Uint8Array(size);
      const stride = TILE * TILE;
      for (let c = 0; c < pixelSize; c++) for (let i = 0; i < stride; i++) data[i * pixelSize + c] = planar[c * stride + i]!;
    } else data = body.slice(1, 1 + size);
    if (data.length !== size) return null;
    tiles.push({ x: Number(head[0]), y: Number(head[1]), data });
  }
  return { pixelSize, tiles };
}

/** A paint device's file written from its tiles, as the original writes it (a tile packed when that makes it smaller). */
export function writeTiles(pixelSize: number, tiles: readonly Tile[]): Uint8Array {
  const chunks: Uint8Array[] = [];
  for (const t of tiles) chunks.push(...tileChunk(pixelSize, t));
  return deviceFile(pixelSize, tiles.length, chunks);
}
/**
 * The same file written a few tiles at a time, the app given a moment every few milliseconds: the same bytes. A big painting's layers
 * and masks, each written at once, stopped the app for seconds at every autosave while painting.
 */
export async function writeTilesSoon(pixelSize: number, tiles: Iterable<Tile>): Promise<Uint8Array> {
  const chunks: Uint8Array[] = [];
  let n = 0, t0 = performance.now();
  for (const t of tiles) {
    chunks.push(...tileChunk(pixelSize, t));
    n++;
    if (performance.now() - t0 > 8) {
      await new Promise((r) => setTimeout(r, 0));
      t0 = performance.now();
    }
  }
  return deviceFile(pixelSize, n, chunks);
}
/** One tile's place line and its bytes, planar, packed with LZF when that makes them smaller. */
function tileChunk(pixelSize: number, t: Tile): [Uint8Array, Uint8Array] {
  const stride = TILE * TILE, size = stride * pixelSize;
  const planar = new Uint8Array(size);
  for (let c = 0; c < pixelSize; c++) for (let i = 0; i < stride; i++) planar[c * stride + i] = t.data[i * pixelSize + c]!;
  const packed = lzfCompress(planar);
  const body = packed.length < size ? new Uint8Array(packed.length + 1) : new Uint8Array(size + 1);
  if (packed.length < size) {
    body[0] = 1;
    body.set(packed, 1);
  } else body.set(t.data, 1);
  return [enc.encode(`${t.x},${t.y},LZF,${body.length}\n`), body];
}
/** A paint device's file: its header for `n` tiles, then their chunks. */
function deviceFile(pixelSize: number, n: number, chunks: readonly Uint8Array[]): Uint8Array {
  const head = enc.encode(`VERSION 2\nTILEWIDTH ${TILE}\nTILEHEIGHT ${TILE}\nPIXELSIZE ${pixelSize}\nDATA ${n}\n`);
  const out = new Uint8Array(chunks.reduce((k, c) => k + c.length, head.length));
  out.set(head, 0);
  let o = head.length;
  for (const c of chunks) (out.set(c, o), (o += c.length));
  return out;
}

const half = (h: number): number => {
  const e = (h >> 10) & 31, m = h & 1023, s = h >> 15 ? -1 : 1;
  return e === 0 ? s * m * 2 ** -24 : e === 31 ? (m ? NaN : s * Infinity) : s * (1 + m / 1024) * 2 ** (e - 15);
};
/** A linear light value as an sRGB byte (the original's float spaces are linear at first). */
const encodeSrgb = (v: number): number => {
  const x = Math.max(0, Math.min(1, v || 0));
  return Math.round(255 * (x <= 0.0031308 ? 12.92 * x : 1.055 * x ** (1 / 2.4) - 0.055));
};
const unit = (v: number): number => Math.round(255 * Math.max(0, Math.min(1, v || 0)));
/** A Lab colour (D50, L 0 to 100, a and b about −128 to 127, as the original's Lab) as sRGB bytes: through XYZ, adapted to D65 (Bradford). */
function labToRgb(l: number, a: number, b: number, out: Uint8ClampedArray, o: number): void {
  const fy = (l + 16) / 116, fx = fy + a / 500, fz = fy - b / 200, f = (t: number): number => (t > 6 / 29 ? t ** 3 : 3 * (6 / 29) ** 2 * (t - 4 / 29));
  const x = 0.9642 * f(fx), y = f(fy), z = 0.8249 * f(fz);
  out[o] = encodeSrgb(3.1338561 * x - 1.6168667 * y - 0.4906146 * z);
  out[o + 1] = encodeSrgb(-0.9787684 * x + 1.9161415 * y + 0.033454 * z);
  out[o + 2] = encodeSrgb(0.0719453 * x - 0.2289914 * y + 1.4052427 * z);
}
/** An integer Lab channel's a or b (the original's: its half value is 0, below it to −128, above it to 127). */
const abOf = (c: number, halfV: number, unitV: number): number => (c <= halfV ? -128 + (128 * c) / halfV : (127 * (c - halfV)) / (unitV - halfV));
/**
 * A CMYK colour (each 0 to 1 of ink) as RGB bytes, plainly: the file's colour profile is not used, so a colour can look a little
 * different from the original's. shortcut: no ICC conversion; upgrade if a colour engine is ever bundled.
 */
function cmykToRgb(c: number, m: number, y: number, k: number, out: Uint8ClampedArray, o: number): void {
  const w = 1 - Math.max(0, Math.min(1, k));
  out[o] = Math.round(255 * (1 - Math.max(0, Math.min(1, c))) * w);
  out[o + 1] = Math.round(255 * (1 - Math.max(0, Math.min(1, m))) * w);
  out[o + 2] = Math.round(255 * (1 - Math.max(0, Math.min(1, y))) * w);
}

/**
 * Whether a colour profile's values are linear light (the original's `…-g10` profiles, its default for 16-bit and float RGB and for
 * 16-bit grey) or on a tone curve (sRGB's, gamma 2.2 or 1.8, Rec. 709): by its name, as the original names its own; null: not known.
 */
export function profileTone(name: string | undefined): "linear" | "curve" | null {
  if (!name) return null;
  if (/(^|[-_ ])g10([-_ .]|$)|linear|scrgb|lcms-builtin-srgb_g100/i.test(name)) return "linear";
  if (/srgbtrc|g22|g18|rec709|srgb/i.test(name)) return "curve";
  return null;
}
/**
 * One colour space's pixel to RGBA bytes: the spaces read are 8 and 16 bit RGB and grey (their channels blue first, as the original keeps
 * them), 16 and 32 bit float RGB (red first), Lab and CMYK at 8, 16 and 32 bits (turned into sRGB; CMYK plainly, without its profile);
 * null: a space this does not read (XYZ, YCbCr…). `tone` is the file's profile's (profileTone): 16-bit RGB and grey of a linear profile
 * are put on sRGB's curve, float RGB of a curved one is taken as it is (float is linear when it is not known); 8-bit RGB stays as it is
 * (its profile is kept with it).
 */
export function pixelReader(space: string, tone: "linear" | "curve" | null = null): { size: number; read(d: Uint8Array, i: number, out: Uint8ClampedArray, o: number): void } | null {
  const v = (d: Uint8Array, i: number): DataView => new DataView(d.buffer, d.byteOffset + i);
  // (an integer channel of `max` as a byte, through sRGB's curve when its values are linear; a float channel likewise)
  const int = (x: number, max: number): number => (tone === "linear" ? encodeSrgb(x / max) : max === 255 ? x : x >> 8);
  const flt = (x: number): number => (tone === "curve" ? unit(x) : encodeSrgb(x));
  switch (space) {
    case "RGBA":
      return { size: 4, read: (d, i, out, o) => ((out[o] = d[i + 2]!), (out[o + 1] = d[i + 1]!), (out[o + 2] = d[i]!), (out[o + 3] = d[i + 3]!)) };
    case "RGBA16":
      return { size: 8, read: (d, i, out, o) => { const x = v(d, i); out[o] = int(x.getUint16(4, true), 0xffff); out[o + 1] = int(x.getUint16(2, true), 0xffff); out[o + 2] = int(x.getUint16(0, true), 0xffff); out[o + 3] = x.getUint16(6, true) >> 8; } };
    case "RGBAF16":
      return { size: 8, read: (d, i, out, o) => { const x = v(d, i); out[o] = flt(half(x.getUint16(0, true))); out[o + 1] = flt(half(x.getUint16(2, true))); out[o + 2] = flt(half(x.getUint16(4, true))); out[o + 3] = unit(half(x.getUint16(6, true))); } };
    case "RGBAF32":
      return { size: 16, read: (d, i, out, o) => { const x = v(d, i); out[o] = flt(x.getFloat32(0, true)); out[o + 1] = flt(x.getFloat32(4, true)); out[o + 2] = flt(x.getFloat32(8, true)); out[o + 3] = unit(x.getFloat32(12, true)); } };
    case "GRAYA":
      return { size: 2, read: (d, i, out, o) => ((out[o] = out[o + 1] = out[o + 2] = int(d[i]!, 255)), (out[o + 3] = d[i + 1]!)) };
    case "GRAYAU16":
      return { size: 4, read: (d, i, out, o) => { const x = v(d, i); out[o] = out[o + 1] = out[o + 2] = int(x.getUint16(0, true), 0xffff); out[o + 3] = x.getUint16(2, true) >> 8; } };
    case "LABAU8":
      return { size: 4, read: (d, i, out, o) => (labToRgb((100 * d[i]!) / 255, abOf(d[i + 1]!, 0x80, 0xff), abOf(d[i + 2]!, 0x80, 0xff), out, o), (out[o + 3] = d[i + 3]!)) };
    case "LABA":
      return { size: 8, read: (d, i, out, o) => { const x = v(d, i); labToRgb((100 * x.getUint16(0, true)) / 0xffff, abOf(x.getUint16(2, true), 0x8080, 0xffff), abOf(x.getUint16(4, true), 0x8080, 0xffff), out, o); out[o + 3] = x.getUint16(6, true) >> 8; } };
    case "LABAF32":
      return { size: 16, read: (d, i, out, o) => { const x = v(d, i); labToRgb(x.getFloat32(0, true), x.getFloat32(4, true), x.getFloat32(8, true), out, o); out[o + 3] = unit(x.getFloat32(12, true)); } };
    case "CMYK":
      return { size: 5, read: (d, i, out, o) => (cmykToRgb(d[i]! / 255, d[i + 1]! / 255, d[i + 2]! / 255, d[i + 3]! / 255, out, o), (out[o + 3] = d[i + 4]!)) };
    case "CMYKAU16":
      return { size: 10, read: (d, i, out, o) => { const x = v(d, i), u = (k: number): number => x.getUint16(k, true) / 0xffff; cmykToRgb(u(0), u(2), u(4), u(6), out, o); out[o + 3] = x.getUint16(8, true) >> 8; } };
    case "CMYKAF32":
      return { size: 20, read: (d, i, out, o) => { const x = v(d, i), u = (k: number): number => x.getFloat32(k, true) / 100; cmykToRgb(u(0), u(4), u(8), u(12), out, o); out[o + 3] = unit(x.getFloat32(16, true)); } };
    default:
      return null;
  }
}
