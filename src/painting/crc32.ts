// CRC-32 (the ZIP polynomial) and joining two: the save helpers (workers) work it out for what they pack, so the host's ZIP writer never reads it again.

/** The CRC-32 table (ZIP polynomial). */
export const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

/** CRC-32 (ZIP polynomial). Pass the previous result to continue over chunks. */
export function crc32(bytes: Uint8Array, prev = 0): number {
  let c = ~prev >>> 0;
  for (let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]!) & 0xff]! ^ (c >>> 8);
  return ~c >>> 0;
}

const times = (mat: Uint32Array, vec: number): number => {
  let sum = 0;
  for (let i = 0; vec; i++, vec >>>= 1) if (vec & 1) sum ^= mat[i]!;
  return sum >>> 0;
};
const square = (out: Uint32Array, mat: Uint32Array): void => {
  for (let n = 0; n < 32; n++) out[n] = times(mat, mat[n]!);
};
/** The CRC-32 of two pieces one after the other, from each one's CRC and the second one's length (zlib's crc32_combine). */
export function crc32Combine(crc1: number, crc2: number, len2: number): number {
  if (len2 <= 0) return crc1 >>> 0;
  const even = new Uint32Array(32), odd = new Uint32Array(32);
  odd[0] = 0xedb88320;
  for (let n = 1, row = 1; n < 32; n++, row = (row << 1) >>> 0) odd[n] = row;
  square(even, odd);
  square(odd, even);
  let c = crc1 >>> 0;
  for (;;) {
    square(even, odd);
    if (len2 % 2) c = times(even, c);
    len2 = Math.floor(len2 / 2);
    if (!len2) break;
    square(odd, even);
    if (len2 % 2) c = times(odd, c);
    len2 = Math.floor(len2 / 2);
    if (!len2) break;
  }
  return (c ^ crc2) >>> 0;
}
