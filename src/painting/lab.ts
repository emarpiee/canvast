/**
 * The layer's colours in L*a*b*, as the original's colour engine reads and writes an 8-bit sRGB pixel: its default sRGB profile's
 * colorants (stored in 1/65536 steps) and tone curve, white D50, 16-bit Lab words (L·655.35, (a + 128)·257), and its 16-bit to 8-bit
 * step. One place for every filter and tool that measures or changes colour in Lab.
 */

/** The red, green and blue colorants' X, Y, Z (white D50), as the profile stores them. */
export const RGB_XYZ = [
  [28576 / 65536, 25239 / 65536, 9375 / 65536],
  [14581 / 65536, 46983 / 65536, 3972 / 65536],
  [912 / 65536, 6361 / 65536, 46788 / 65536],
] as const;
const XYZ_RGB = (() => {
  const m = RGB_XYZ, a = m[0], b = m[1], c = m[2];
  const det = a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0]);
  return [
    [(b[1] * c[2] - b[2] * c[1]) / det, (a[2] * c[1] - a[1] * c[2]) / det, (a[1] * b[2] - a[2] * b[1]) / det],
    [(b[2] * c[0] - b[0] * c[2]) / det, (a[0] * c[2] - a[2] * c[0]) / det, (a[2] * b[0] - a[0] * b[2]) / det],
    [(b[0] * c[1] - b[1] * c[0]) / det, (a[1] * c[0] - a[0] * c[1]) / det, (a[0] * b[1] - a[1] * b[0]) / det],
  ];
})();
export const WX = 0.9642, WZ = 0.8249;
/** fLab's bound, slope and offset (below the bound it is a line). */
export const LAB_LINE = [(24 / 116) ** 3, 841 / 108, 16 / 116] as const;
/** Each 8-bit value through the profile's tone curve (to linear light). */
export const LIN = Float64Array.from({ length: 256 }, (_, i) => {
  const v = i / 255;
  return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
});
const enc = (l: number): number => (l <= 0.0031308 ? l * 12.92 : 1.055 * l ** (1 / 2.4) - 0.055);
const fLab = (t: number): number => (t <= LAB_LINE[0] ? LAB_LINE[1] * t + LAB_LINE[2] : Math.cbrt(t));
const fLabInv = (t: number): number => (t <= 24 / 116 ? (108 / 841) * (t - 16 / 116) : t * t * t);
const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);

/** The colour engine's rounding of a number to a 16-bit word (a half added, floor, kept in range). */
export const satWord = (d: number): number => {
  d += 0.5;
  return d <= 0 ? 0 : d >= 65535 ? 65535 : Math.floor(d);
};
/** The colour engine's 16-bit to 8-bit step. */
export const from16to8 = (v: number): number => Math.floor((v * 65281 + 8388608) / 16777216) & 255;

/** A colour's L* (0..100). */
export function lightnessOf(r: number, g: number, b: number): number {
  return 116 * fLab(RGB_XYZ[1][0] * LIN[r]! + RGB_XYZ[1][1] * LIN[g]! + RGB_XYZ[1][2] * LIN[b]!) - 16;
}

/** A colour's L*, a*, b* into `o` at `k`. */
export function labInto(r: number, g: number, b: number, o: { [i: number]: number }, k: number): void {
  const R = LIN[r]!, G = LIN[g]!, B = LIN[b]!;
  const fx = fLab((RGB_XYZ[0][0] * R + RGB_XYZ[0][1] * G + RGB_XYZ[0][2] * B) / WX);
  const fy = fLab(RGB_XYZ[1][0] * R + RGB_XYZ[1][1] * G + RGB_XYZ[1][2] * B);
  const fz = fLab((RGB_XYZ[2][0] * R + RGB_XYZ[2][1] * G + RGB_XYZ[2][2] * B) / WZ);
  o[k] = 116 * fy - 16;
  o[k + 1] = 500 * (fx - fy);
  o[k + 2] = 200 * (fy - fz);
}
const tmp = new Float64Array(3);
/** A colour's L*, a*, b*. */
export function labOf(r: number, g: number, b: number): [number, number, number] {
  labInto(r, g, b, tmp, 0);
  return [tmp[0]!, tmp[1]!, tmp[2]!];
}
/** A colour as 16-bit Lab words into `o` at `k`. */
export function lab16Into(r: number, g: number, b: number, o: { [i: number]: number }, k: number): void {
  labInto(r, g, b, tmp, 0);
  o[k] = satWord(tmp[0]! * 655.35);
  o[k + 1] = satWord((tmp[1]! + 128) * 257);
  o[k + 2] = satWord((tmp[2]! + 128) * 257);
}

/** L*, a*, b* back to 8-bit sRGB into `o` at `k` (each channel made a 16-bit word, then 8 bits, as the colour engine does). */
export function rgb8OfLabInto(L: number, a: number, b: number, o: { [i: number]: number }, k: number): void {
  const fy = (L + 16) / 116, X = fLabInv(fy + a / 500) * WX, Y = fLabInv(fy), Z = fLabInv(fy - b / 200) * WZ;
  for (let c = 0; c < 3; c++) o[k + c] = from16to8(satWord(clamp01(enc(clamp01(XYZ_RGB[c]![0]! * X + XYZ_RGB[c]![1]! * Y + XYZ_RGB[c]![2]! * Z))) * 65535));
}
/** 16-bit Lab words back to 8-bit sRGB into `o` at `k`. */
export function rgb8OfLab16Into(L16: number, a16: number, b16: number, o: { [i: number]: number }, k: number): void {
  rgb8OfLabInto(L16 / 655.35, a16 / 257 - 128, b16 / 257 - 128, o, k);
}
