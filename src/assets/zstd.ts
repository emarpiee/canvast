/**
 * Zstandard unpacking (RFC 8878), for Blender files saved compressed (B88): the browser unpacks gzip by itself, not zstd. Frames one
 * after another (Blender writes many, for seeking), skippable frames passed over; no dictionaries (Blender uses none). Throws, in plain
 * words, on what does not read.
 */

const bad = (): never => {
  throw new Error("its compressed data does not read");
};

/** Bits read from the end of a stream backward (Huffman and FSE streams). */
class Backward {
  /** Bits not read yet, counted from the stream's start (below 0: read past its start). */
  left: number;
  constructor(private readonly b: Uint8Array, private readonly start: number, end: number) {
    if (end <= start) bad();
    const last = b[end - 1]!;
    if (!last) bad();
    this.left = (end - start) * 8 - (8 - (31 - Math.clz32(last)));
  }
  /** `n` bits at bit `pos` of the stream (as one little-endian number), 0 below its start. */
  private at(pos: number, n: number): number {
    if (n === 0) return 0;
    if (n > 24) return this.at(pos, 24) + this.at(pos + 24, n - 24) * 2 ** 24;
    if (pos < 0) return pos + n <= 0 ? 0 : this.at(0, pos + n) * 2 ** -pos;
    const b = this.b, k = this.start + (pos >> 3);
    const w = (b[k]! | ((b[k + 1] ?? 0) << 8) | ((b[k + 2] ?? 0) << 16) | ((b[k + 3] ?? 0) << 24)) >>> 0;
    return (w >>> (pos & 7)) & ((1 << n) - 1);
  }
  peek(n: number): number {
    return this.at(this.left - n, n);
  }
  read(n: number): number {
    this.left -= n;
    return this.at(this.left, n);
  }
}

interface Fse {
  log: number;
  sym: Uint16Array;
  bits: Uint8Array;
  base: Uint32Array;
}

function fseTable(norm: readonly number[], log: number): Fse {
  const size = 1 << log;
  const sym = new Uint16Array(size), bits = new Uint8Array(size), base = new Uint32Array(size);
  const next = new Uint32Array(norm.length);
  let high = size - 1;
  norm.forEach((p, s) => {
    if (p === -1) {
      sym[high--] = s;
      next[s] = 1;
    } else next[s] = p;
  });
  const step = (size >> 1) + (size >> 3) + 3;
  let pos = 0;
  norm.forEach((p, s) => {
    for (let i = 0; i < p; i++) {
      sym[pos] = s;
      do pos = (pos + step) & (size - 1);
      while (pos > high);
    }
  });
  if (pos !== 0) bad();
  for (let u = 0; u < size; u++) {
    const s = sym[u]!;
    const n = next[s]!++;
    const nb = log - (31 - Math.clz32(n));
    bits[u] = nb;
    base[u] = (n << nb) - size;
  }
  return { log, sym, bits, base };
}

/** An FSE table's description at `at` (a forward bit stream): the table, and where what follows starts. */
function readFse(b: Uint8Array, at: number, maxLog: number, maxSym: number): [Fse, number] {
  let bit = 0;
  const get = (n: number): number => {
    let v = 0;
    for (let i = 0; i < n; i++) if ((b[at + ((bit + i) >> 3)]! >> ((bit + i) & 7)) & 1) v += 2 ** i;
    return v;
  };
  const log = get(4) + 5;
  bit += 4;
  if (log > maxLog) bad();
  let remaining = (1 << log) + 1;
  let threshold = 1 << log;
  let nb = log + 1;
  const norm: number[] = [];
  while (remaining > 1 && norm.length <= maxSym) {
    const max = 2 * threshold - 1 - remaining;
    let count: number;
    const low = get(nb - 1);
    if (low < max) {
      count = low;
      bit += nb - 1;
    } else {
      count = get(nb);
      if (count >= threshold) count -= max;
      bit += nb;
    }
    count--;
    remaining -= Math.abs(count);
    norm.push(count);
    if (count === 0) {
      for (;;) {
        const r = get(2);
        bit += 2;
        for (let i = 0; i < r; i++) norm.push(0);
        if (r !== 3) break;
      }
    }
    while (remaining < threshold) {
      nb--;
      threshold >>= 1;
    }
  }
  if (remaining !== 1 || norm.length > maxSym + 1) bad();
  return [fseTable(norm, log), at + ((bit + 7) >> 3)];
}

const rleTable = (s: number): Fse => ({ log: 0, sym: Uint16Array.of(s), bits: Uint8Array.of(0), base: Uint32Array.of(0) });

const LL_DEF = [4, 3, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 1, 1, 1, 2, 2, 2, 2, 2, 2, 2, 2, 2, 3, 2, 1, 1, 1, 1, 1, -1, -1, -1, -1];
const ML_DEF = [1, 4, 3, 2, 2, 2, 2, 2, 2, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, -1, -1, -1, -1, -1, -1, -1];
const OF_DEF = [1, 1, 1, 1, 1, 1, 2, 2, 2, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, -1, -1, -1, -1, -1];
const LL_BITS = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 3, 3, 4, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16];
const LL_BASE = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 18, 20, 22, 24, 28, 32, 40, 48, 64, 128, 256, 512, 1024, 2048, 4096, 8192, 16384, 32768, 65536];
const ML_BITS = [...new Array<number>(32).fill(0), 1, 1, 1, 1, 2, 2, 3, 3, 4, 4, 5, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16];
const ML_BASE = [...Array.from({ length: 32 }, (_, i) => i + 3), 35, 37, 39, 41, 43, 47, 51, 59, 67, 83, 99, 131, 259, 515, 1027, 2051, 4099, 8195, 16387, 32771, 65539];

interface Huff {
  max: number;
  sym: Uint8Array;
  bits: Uint8Array;
}

/** A Huffman table's description at `at`: the table, and where what follows starts. */
function readHuff(b: Uint8Array, at: number): [Huff, number] {
  const head = b[at]!;
  let weights: number[] = [];
  let next: number;
  if (head < 128) {
    const end = at + 1 + head;
    const [t, from] = readFse(b, at + 1, 6, 255);
    const r = new Backward(b, from, end);
    let s1 = r.read(t.log), s2 = r.read(t.log);
    for (;;) {
      weights.push(t.sym[s1]!);
      s1 = t.base[s1]! + r.read(t.bits[s1]!);
      if (r.left < 0) {
        weights.push(t.sym[s2]!);
        break;
      }
      weights.push(t.sym[s2]!);
      s2 = t.base[s2]! + r.read(t.bits[s2]!);
      if (r.left < 0) {
        weights.push(t.sym[s1]!);
        break;
      }
      if (weights.length > 255) bad();
    }
    next = end;
  } else {
    const n = head - 127;
    for (let i = 0; i < n; i++) weights.push(i & 1 ? b[at + 1 + (i >> 1)]! & 15 : b[at + 1 + (i >> 1)]! >> 4);
    next = at + 1 + ((n + 1) >> 1);
  }
  let sum = 0;
  for (const w of weights) if (w) sum += 1 << (w - 1);
  if (!sum) bad();
  const max = 32 - Math.clz32(sum);
  const rest = (1 << max) - sum;
  if (rest & (rest - 1)) bad();
  weights = [...weights, 32 - Math.clz32(rest)];
  const size = 1 << max;
  const sym = new Uint8Array(size), bits = new Uint8Array(size);
  const start: number[] = [];
  let pos = 0;
  for (let w = 1; w <= max; w++) {
    start[w] = pos;
    for (const x of weights) if (x === w) pos += 1 << (w - 1);
  }
  if (pos !== size) bad();
  weights.forEach((w, s) => {
    if (!w) return;
    const n = 1 << (w - 1);
    for (let i = 0; i < n; i++) {
      sym[start[w]! + i] = s;
      bits[start[w]! + i] = max + 1 - w;
    }
    start[w]! += n;
  });
  return [{ max, sym, bits }, next];
}

function huffStream(b: Uint8Array, from: number, to: number, h: Huff, out: Uint8Array, o: number, n: number): void {
  const r = new Backward(b, from, to);
  for (let i = 0; i < n; i++) {
    const k = r.peek(h.max);
    out[o + i] = h.sym[k]!;
    r.left -= h.bits[k]!;
  }
  if (r.left !== 0) bad();
}

/** Unpacks a whole zstd stream (frames one after another). */
export function unzstd(b: Uint8Array): Uint8Array {
  const parts: Uint8Array[] = [];
  let p = 0;
  const u32 = (at: number): number => (b[at]! | (b[at + 1]! << 8) | (b[at + 2]! << 16) | (b[at + 3]! << 24)) >>> 0;
  while (p + 4 <= b.length) {
    const magic = u32(p);
    if ((magic & 0xfffffff0) === 0x184d2a50) {
      p += 8 + u32(p + 4);
      continue;
    }
    if (magic !== 0xfd2fb528) bad();
    p += 4;
    const fhd = b[p++]!;
    const single = (fhd >> 5) & 1, checksum = (fhd >> 2) & 1, dictFlag = fhd & 3, fcsFlag = fhd >> 6;
    if (!single) p++;
    p += [0, 1, 2, 4][dictFlag]!;
    const fcsSize = [single, 2, 4, 8][fcsFlag]!;
    let size = 0;
    for (let i = 0; i < fcsSize; i++) size += b[p + i]! * 2 ** (8 * i);
    if (fcsSize === 2) size += 256;
    p += fcsSize;
    // (the frame's output grows as needed; most frames say their size)
    let out = new Uint8Array(size || 1 << 17);
    let o = 0;
    const room = (n: number): void => {
      if (o + n <= out.length) return;
      const bigger = new Uint8Array(Math.max(out.length * 2, o + n));
      bigger.set(out.subarray(0, o));
      out = bigger;
    };
    const rep = [1, 4, 8];
    let huff: Huff | null = null;
    let ll: Fse | null = null, of: Fse | null = null, ml: Fse | null = null;
    for (let last = 0; !last; ) {
      if (p + 3 > b.length) bad();
      const h = b[p]! | (b[p + 1]! << 8) | (b[p + 2]! << 16);
      p += 3;
      last = h & 1;
      const type = (h >> 1) & 3;
      const n = h >>> 3;
      if (type === 0) {
        room(n);
        out.set(b.subarray(p, p + n), o);
        o += n;
        p += n;
      } else if (type === 1) {
        room(n);
        out.fill(b[p]!, o, o + n);
        o += n;
        p += 1;
      } else if (type === 2) {
        const end = p + n;
        // -- literals
        const lt = b[p]! & 3, sf = (b[p]! >> 2) & 3;
        let regen: number, lits: Uint8Array;
        if (lt < 2) {
          if (sf === 0 || sf === 2) (regen = b[p]! >> 3), (p += 1);
          else if (sf === 1) (regen = (b[p]! >> 4) | (b[p + 1]! << 4)), (p += 2);
          else (regen = (b[p]! >> 4) | (b[p + 1]! << 4) | (b[p + 2]! << 12)), (p += 3);
          lits = lt === 0 ? b.slice(p, p + regen) : new Uint8Array(regen).fill(b[p]!);
          p += lt === 0 ? regen : 1;
        } else {
          let comp: number;
          const streams = sf === 0 ? 1 : 4;
          if (sf < 2) {
            const v = b[p]! | (b[p + 1]! << 8) | (b[p + 2]! << 16);
            regen = (v >> 4) & 0x3ff;
            comp = (v >> 14) & 0x3ff;
            p += 3;
          } else if (sf === 2) {
            const v = u32(p);
            regen = (v >>> 4) & 0x3fff;
            comp = (v >>> 18) & 0x3fff;
            p += 4;
          } else {
            regen = ((b[p]! >> 4) | (b[p + 1]! << 4) | (b[p + 2]! << 12)) & 0x3ffff;
            comp = (b[p + 2]! >> 6) | (b[p + 3]! << 2) | (b[p + 4]! << 10);
            p += 5;
          }
          const litEnd = p + comp;
          let q = p;
          if (lt === 2) [huff, q] = readHuff(b, p);
          if (!huff) bad();
          lits = new Uint8Array(regen);
          if (streams === 1) huffStream(b, q, litEnd, huff!, lits, 0, regen);
          else {
            const s1 = b[q]! | (b[q + 1]! << 8), s2 = b[q + 2]! | (b[q + 3]! << 8), s3 = b[q + 4]! | (b[q + 5]! << 8);
            const per = Math.floor((regen + 3) / 4);
            let a = q + 6;
            const sizes = [s1, s2, s3, litEnd - a - s1 - s2 - s3];
            for (let k = 0; k < 4; k++) {
              huffStream(b, a, a + sizes[k]!, huff!, lits, k * per, k < 3 ? per : regen - 3 * per);
              a += sizes[k]!;
            }
          }
          p = litEnd;
        }
        // -- sequences
        let nSeq = b[p++]!;
        if (nSeq >= 128) nSeq = nSeq < 255 ? ((nSeq - 128) << 8) + b[p++]! : b[p]! + (b[p + 1]! << 8) + 0x7f00 + ((p += 2), 0);
        let li = 0;
        if (nSeq > 0) {
          const modes = b[p++]!;
          const pick = (mode: number, def: number[], defLog: number, maxLog: number, maxSym: number, prev: Fse | null): Fse => {
            if (mode === 0) return fseTable(def, defLog);
            if (mode === 1) return rleTable(b[p++]!);
            if (mode === 2) {
              const [t, q] = readFse(b, p, maxLog, maxSym);
              p = q;
              return t;
            }
            return prev ?? bad();
          };
          ll = pick(modes >> 6, LL_DEF, 6, 9, 35, ll);
          of = pick((modes >> 4) & 3, OF_DEF, 5, 8, 31, of);
          ml = pick((modes >> 2) & 3, ML_DEF, 6, 9, 52, ml);
          const r = new Backward(b, p, end);
          let sl = r.read(ll.log), so = r.read(of.log), sm = r.read(ml.log);
          for (let i = 0; i < nSeq; i++) {
            const oc = of.sym[so]!, lc = ll.sym[sl]!, mc = ml.sym[sm]!;
            if (oc > 31 || lc > 35 || mc > 52) bad();
            const ofv = 2 ** oc + r.read(oc);
            const mlen = ML_BASE[mc]! + r.read(ML_BITS[mc]!);
            const llen = LL_BASE[lc]! + r.read(LL_BITS[lc]!);
            let off: number;
            if (ofv > 3) {
              off = ofv - 3;
              rep[2] = rep[1]!;
              rep[1] = rep[0]!;
              rep[0] = off;
            } else {
              const idx = ofv - 1 + (llen === 0 ? 1 : 0);
              if (idx === 0) off = rep[0]!;
              else {
                off = idx === 3 ? rep[0]! - 1 : rep[idx]!;
                if (idx > 1) rep[2] = rep[1]!;
                rep[1] = rep[0]!;
                rep[0] = off;
              }
            }
            if (i < nSeq - 1) {
              sl = ll.base[sl]! + r.read(ll.bits[sl]!);
              sm = ml.base[sm]! + r.read(ml.bits[sm]!);
              so = of.base[so]! + r.read(of.bits[so]!);
            }
            if (li + llen > lits.length || off <= 0 || off > o + llen) bad();
            room(llen + mlen);
            out.set(lits.subarray(li, li + llen), o);
            o += llen;
            li += llen;
            for (let k = 0; k < mlen; k++, o++) out[o] = out[o - off]!;
          }
          if (r.left !== 0) bad();
        }
        room(lits.length - li);
        out.set(lits.subarray(li), o);
        o += lits.length - li;
        p = end;
      } else bad();
    }
    if (checksum) p += 4;
    parts.push(out.subarray(0, o));
  }
  if (parts.length === 1) return parts[0]!;
  const total = parts.reduce((n, x) => n + x.length, 0);
  const all = new Uint8Array(total);
  let at = 0;
  for (const x of parts) (all.set(x, at), (at += x.length));
  return all;
}
