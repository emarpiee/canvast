/**
 * Select › Color Range, as the original's: the active layer's pixels near one of six colours (their Lab distance at most the
 * fuzziness), or its highlights, midtones or shadows (its L* as 8 bits against the fuzziness), clear pixels never; added to the
 * selection or taken from it, or what does not match with Invert.
 */
import { lab16Into, labOf, from16to8 } from "./lab";

export const COLOR_RANGES = ["reds", "yellows", "greens", "cyans", "blues", "magentas", "highlights", "midtones", "shadows"] as const;
export type ColorRange = (typeof COLOR_RANGES)[number];
export const COLOR_RANGE_NAMES: Record<ColorRange, string> = { reds: "Reds", yellows: "Yellows", greens: "Greens", cyans: "Cyans", blues: "Blues", magentas: "Magentas", highlights: "Highlights", midtones: "Midtones", shadows: "Shadows" };
const MATCH: Partial<Record<ColorRange, [number, number, number]>> = { reds: [255, 0, 0], yellows: [255, 255, 0], greens: [0, 255, 0], cyans: [0, 255, 255], blues: [0, 0, 255], magentas: [255, 0, 255] };

/** 255 where an RGBA pixel is in the range (or out of it, with `invert`), else 0; clear pixels are never picked. */
export function colorRangeMask(px: Uint8ClampedArray, range: ColorRange, fuzziness: number, invert: boolean): Uint8Array {
  const out = new Uint8Array(px.length / 4), match = MATCH[range], m = match ? labOf(match[0], match[1], match[2]) : null, w = [0, 0, 0];
  const half = Math.floor(255 / 2);
  for (let i = 0, k = 0; k < out.length; i += 4, k++) {
    if (px[i + 3] === 0) continue;
    const r = px[i]!, g = px[i + 1]!, b = px[i + 2]!;
    let hit: boolean;
    if (m) {
      // (the colour engine's difference: the CIE76 Delta E, cut to a whole number up to 255)
      const c = labOf(r, g, b), d = Math.min(255, Math.trunc(Math.hypot(c[0] - m[0], c[1] - m[1], c[2] - m[2])));
      hit = d <= fuzziness;
    } else {
      lab16Into(r, g, b, w, 0);
      const L = from16to8(w[0]!);
      hit = range === "highlights" ? L > 255 - fuzziness : range === "midtones" ? L > half - fuzziness && L < half + fuzziness : L < fuzziness;
    }
    if (hit !== invert) out[k] = 255;
  }
  return out;
}
