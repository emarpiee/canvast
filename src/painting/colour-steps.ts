/**
 * The paint colour a step lighter, darker, more or less saturated, its hue turned, or redder, greener, bluer or yellower, as the original's
 * colour keys change it (Make Brush Colour Lighter and the like): the colour made linear by its sRGB curve, turned into the original's
 * weighted HSY' (or its YUV for the four colours), one step changed, and back. The steps are the original's: a tenth of the lightness,
 * saturation, red-green and blue-yellow ranges, a 36th of the hue circle.
 *
 * As the original's 8-bit RGB keeps its channels blue first, its maths reads them in that order (the blue channel where it names red, and
 * the other way round): kept so, so each step gives the colour it gives there.
 */

/** The luma weights of the original's sRGB profile (its colourants' Y, adapted to D50). */
const LUMA: readonly [number, number, number] = [0.2224884033203125, 0.7168731689453125, 0.06060791015625];
export type ColourStepKind = "lightness" | "saturation" | "hue" | "red" | "blue";
/** The original's steps: lightness, saturation, red-green and blue-yellow in tenths, the hue in 36ths. */
const STEPS: Record<ColourStepKind, number> = { lightness: 10, saturation: 10, hue: 36, red: 10, blue: 10 };

const lin = (c: number): number => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
const delin = (c: number): number => (c <= 0.0031308 ? c * 12.92 : 1.055 * Math.pow(c, 1 / 2.4) - 0.055);
const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));
const fmod = (a: number, b: number): number => a % b;

/** The original's RGB to HSY' (KoColorConversions). */
export function rgbToHsy(r: number, g: number, b: number, [R, G, B]: readonly [number, number, number] = LUMA): [number, number, number] {
  const red = Math.max(0, r), green = Math.max(0, g), blue = Math.max(0, b);
  const minval = Math.min(r, g, b), maxval = Math.max(r, g, b);
  let hue = 0, sat = 0, lumaA: number, maxSat = 0.5;
  const luma = R * red + G * green + B * blue;
  const chroma = maxval - minval;
  if (chroma !== 0) {
    if (maxval === r) hue = minval === b ? (g - b) / chroma : (g - b) / chroma + 6;
    else if (maxval === g) hue = (b - r) / chroma + 2;
    else hue = (r - g) / chroma + 4;
    hue /= 6;
    const seg = 0.166667;
    if (hue > 1 || hue < 0) hue = fmod(hue, 1);
    if (hue >= 0 && hue < seg) maxSat = R + G * (hue * 6);
    else if (hue >= seg && hue < 2 * seg) maxSat = G + R - R * ((hue - seg) * 6);
    else if (hue >= 2 * seg && hue < 3 * seg) maxSat = G + B * ((hue - 2 * seg) * 6);
    else if (hue >= 3 * seg && hue < 4 * seg) maxSat = B + G - G * ((hue - 3 * seg) * 6);
    else if (hue >= 4 * seg && hue < 5 * seg) maxSat = B + R * ((hue - 4 * seg) * 6);
    else if (hue >= 5 * seg && hue <= 1) maxSat = R + B - B * ((hue - 5 * seg) * 6);
    else maxSat = 0.5;
    if (maxSat > 1 || maxSat < 0) maxSat = fmod(maxSat, 1);
    lumaA = luma <= maxSat ? (luma / maxSat) * 0.5 : ((luma - maxSat) / (1 - maxSat)) * 0.5 + 0.5;
    if (chroma > 0) sat = luma <= maxSat ? chroma / (2 * lumaA) : chroma / (2 - 2 * lumaA);
  }
  return [hue, Math.max(0, sat), Math.max(0, luma)];
}

/** The original's HSY' to RGB (KoColorConversions). */
export function hsyToRgb(h: number, s: number, y: number, [R, G, B]: readonly [number, number, number] = LUMA): [number, number, number] {
  const hue = h > 1 || h < 0 ? fmod(h, 1) : h, sat = Math.max(0, s), luma = Math.max(0, y), seg = 0.166667;
  let r = 0, g = 0, b = 0;
  // (each sixth of the circle: the luma where the hue is most saturated, the chroma from it, then the colour lifted to the luma)
  const part = (maxSat: number, below: boolean): number => {
    if (below ? luma <= maxSat : luma < maxSat) return sat * 2 * ((luma / maxSat) * 0.5);
    return sat * (2 - 2 * (((luma - maxSat) / (1 - maxSat)) * 0.5 + 0.5));
  };
  const x6 = (c: number): number => (1 - Math.abs(fmod(hue * 6, 2) - 1)) * c;
  if (hue >= 0 && hue < seg) {
    const c = part(R + G * (hue * 6), true);
    [r, g, b] = [c, x6(c), 0];
  } else if (hue >= seg && hue < 2 * seg) {
    const c = part(G + R - R * (hue - seg) * 6, false);
    [r, g, b] = [x6(c), c, 0];
  } else if (hue >= 2 * seg && hue < 3 * seg) {
    const c = part(G + B * (hue - 2 * seg) * 6, false);
    [r, g, b] = [0, c, x6(c)];
  } else if (hue >= 3 * seg && hue < 4 * seg) {
    const c = part(G + B - G * (hue - 3 * seg) * 6, false);
    [r, g, b] = [0, x6(c), c];
  } else if (hue >= 4 * seg && hue < 5 * seg) {
    const c = part(B + R * ((hue - 4 * seg) * 6), false);
    [r, g, b] = [x6(c), 0, c];
  } else if (hue >= 5 * seg && hue <= 1) {
    const c = part(B + R - B * (hue - 5 * seg) * 6, false);
    [r, g, b] = [c, 0, x6(c)];
  } else return [0, 0, 0];
  const m = luma - (R * r + B * b + G * g);
  return [Math.max(0, r + m), Math.max(0, g + m), Math.max(0, b + m)];
}

function rgbToYuv(r: number, g: number, b: number, [R, G, B]: readonly [number, number, number] = LUMA): [number, number, number] {
  const luma = R * r + G * g + B * b;
  return [luma, 0.5 * ((b - luma) / (1 - B)) + 0.5, 0.5 * ((r - luma) / (1 - R)) + 0.5];
}
function yuvToRgb(y: number, u: number, v: number, [R, G, B]: readonly [number, number, number] = LUMA): [number, number, number] {
  const cb = u - 0.5, cr = v - 0.5;
  return [y + cr * ((1 - R) / 0.5), y - cb * ((B * (1 - B)) / (0.5 * G)) - cr * ((R * (1 - R)) / (0.5 * G)), y + cb * ((1 - B) / 0.5)];
}

/** #rrggbb one step changed (`by` 1 or -1), as the original's colour keys. */
export function colourStep(hex: string, what: ColourStepKind, by: number): string {
  const n = parseInt(hex.slice(1), 16);
  // (blue first, as the original's 8-bit channels)
  const ch = [n & 255, (n >> 8) & 255, (n >> 16) & 255].map((c) => c / 255);
  const lv = ch.map(lin) as [number, number, number];
  const step = 1 / STEPS[what];
  let out: [number, number, number];
  if (what === "red" || what === "blue") {
    const [y, u, v] = rgbToYuv(lv[0], lv[1], lv[2]);
    // (more red raises u, more green lowers it; more blue raises v, more yellow lowers it: the original's names, on its channels)
    const [u2, v2] = what === "red" ? [clamp(u + (by > 0 ? step : -step), 0, 1), v] : [u, clamp(v + (by > 0 ? step : -step), 0, 1)];
    out = yuvToRgb(y, u2, v2).map(delin) as [number, number, number];
  } else {
    let [h, s, y] = rgbToHsy(lv[0], lv[1], lv[2]);
    if (what === "lightness") {
      // (its luma in the curve's terms, a tenth a step, as the original does for a profile with a curve)
      y = Math.pow(y, 1 / 2.2);
      y = by > 0 ? Math.min(1, y + step) : y - step < 0 ? 0 : y - step;
      y = Math.pow(y, 2.2);
    } else if (what === "saturation") s = clamp(s + (by > 0 ? step : -step), 0, 1);
    // (clockwise turns the hue back, as the original's)
    else h = by > 0 ? (h - step < 0 ? 1 - (step - h) : h - step) : h + step > 1 ? h + step - 1 : h + step;
    out = hsyToRgb(h, s, y).map(delin) as [number, number, number];
  }
  const [b8, g8, r8] = out.map((c) => Math.round(clamp(c, 0, 1) * 255));
  return `#${[r8!, g8!, b8!].map((c) => c.toString(16).padStart(2, "0")).join("")}`;
}

/** #rrggbb in CIE Lab, D50 (the original's colour difference reads both colours so). */
function labOf(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16), [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((c) => lin(c / 255)) as [number, number, number];
  // (sRGB to XYZ adapted to D50, as an ICC profile's colourants are)
  const x = 0.4360747 * r + 0.3850649 * g + 0.1430804 * b, y = 0.2225045 * r + 0.7168786 * g + 0.0606169 * b, z = 0.0139322 * r + 0.0971045 * g + 0.7141733 * b;
  const f = (t: number): number => (t > 216 / 24389 ? Math.cbrt(t) : (24389 / 27 * t + 16) / 116);
  const fx = f(x / 0.9642), fy = f(y), fz = f(z / 0.8249);
  return [116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)];
}

/**
 * The swatch nearest a colour, as the original's Force Palette Colours finds it: the colours' difference in Lab (its whole units, at most
 * 255), the first of the nearest in the palette's order; the colour itself when none is nearer than 255.
 */
export function closestSwatch(hex: string, swatches: readonly string[]): string {
  const a = labOf(hex);
  let best = 0, out = hex;
  for (const s of swatches) {
    const b = labOf(s), d = Math.min(255, Math.trunc(Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])));
    if (255 - d > best) {
      best = 255 - d;
      out = s;
    }
  }
  return out;
}
