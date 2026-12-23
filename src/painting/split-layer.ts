/**
 * Layer › Split › Split Layer, as the original's: every colour of the layer (clear pixels left out) gathered with the pixels that are
 * that colour, or near it (their Lab distance at most the fuzziness; 0: the very same colour, its opacity too unless Disregard opacity).
 * A pixel goes to the first colour it matches, in the order the colours were met, row by row.
 */
import { labOf } from "./lab";

export interface ColourPart {
  /** The colour, as first met (its opacity 255 with Disregard opacity). */
  rgba: [number, number, number, number];
  /** The pixels' places (y · width + x). */
  at: number[];
}

/** The colours of `px` (RGBA) and their pixels; null when there are more than `max` (shortcut: a cap where the original has none, so a photo does not make thousands of layers). */
export function splitColours(px: Uint8ClampedArray, fuzziness: number, disregardOpacity: boolean, max = 256): ColourPart[] | null {
  const parts: ColourPart[] = [], labs: Array<[number, number, number]> = [];
  // (the same pixel value always meets the same colour first: worked out once)
  const seen = new Map<number, number>();
  for (let i = 0, k = 0; i < px.length; i += 4, k++) {
    const a = px[i + 3]!;
    if (a === 0) continue;
    const r = px[i]!, g = px[i + 1]!, b = px[i + 2]!, key = ((r << 24) | (g << 16) | (b << 8) | (disregardOpacity ? 255 : a)) >>> 0;
    let j = seen.get(key);
    if (j === undefined) {
      const lab = fuzziness > 0 ? labOf(r, g, b) : null;
      j = parts.findIndex((q, n) => (lab ? Math.min(255, Math.trunc(Math.hypot(lab[0] - labs[n]![0], lab[1] - labs[n]![1], lab[2] - labs[n]![2]))) <= fuzziness : q.rgba[0] === r && q.rgba[1] === g && q.rgba[2] === b && q.rgba[3] === (disregardOpacity ? 255 : a)));
      if (j < 0) {
        if (parts.length >= max) return null;
        j = parts.push({ rgba: [r, g, b, disregardOpacity ? 255 : a], at: [] }) - 1;
        labs.push(labOf(r, g, b));
      }
      seen.set(key, j);
    }
    parts[j]!.at.push(k);
  }
  return parts;
}

/** The original's name for a colour with no swatch: each channel's name and value. */
export const colourName = (c: readonly number[]): string => `Red ${c[0]} Green ${c[1]} Blue ${c[2]} Alpha ${c[3]}`;
