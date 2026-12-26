/**
 * A filter over a big box worked out in bands of rows, one band a core: the page works the first, the dab helpers (`dab-pool.ts`, workers
 * on the other cores) the others, each straight into the result in memory they share with the page. A band reads the rows round it that
 * the filter needs (its margin), so each pixel comes out the same as from one run over the whole box; a filter that reads more than its
 * margin says `bands: false` and runs whole, as before (`tests/unit/filter-bands.test.ts` runs every filter both ways).
 */
import { filterDef } from "./filter-registry";
import type { FilterDef, FilterIO, FilterValues } from "./filter-kit";

/** One band's work: the filter, the layer's pixels round the box (rows `sy0`..), the box and its band of rows, the result's rows. */
export interface BandJob {
  id: string;
  v: FilterValues;
  res: Record<string, unknown>;
  whole: boolean;
  margin: number;
  /** The pixels read: `sw` wide, its first row the layer's row `sy0`, `sh` rows; the box's left at `ox` in a row. */
  src: Uint8ClampedArray;
  sw: number;
  sh: number;
  sy0: number;
  ox: number;
  /** The box: `x0`, `w` wide, rows `y0`..`y1`; the painting's size. */
  x0: number;
  w: number;
  y0: number;
  y1: number;
  width: number;
  height: number;
  /** The result, the box's own pixels going in: `w` wide, its first row the box's first. */
  out: Uint8ClampedArray;
  /** This band's rows of the box. */
  b0: number;
  b1: number;
}

/** A band of the box worked out: the same code on the page and in a helper. */
export function runBand(j: BandJob, d: FilterDef | undefined = filterDef(j.id)): void {
  if (!d) return;
  const r0 = Math.max(j.sy0, j.b0 - j.margin), r1 = Math.min(j.sy0 + j.sh, j.b1 + j.margin), row = j.sw * 4;
  const io: FilterIO = {
    src: j.src.subarray((r0 - j.sy0) * row, (r1 - j.sy0) * row), sw: j.sw, sh: r1 - r0, ox: j.ox, oy: j.b0 - r0,
    w: j.w, h: j.b1 - j.b0, out: j.out.subarray((j.b0 - j.y0) * j.w * 4, (j.b1 - j.y0) * j.w * 4),
    x0: j.x0, y0: j.b0, width: j.width, height: j.height, v: j.v, res: j.res, ...(j.whole ? { whole: true } : {}),
  };
  d.run(io);
}

/** The fewest pixels a box must have to be cut in bands: below it, sending it costs more than it saves. */
export const BAND_LEAST = 1 << 20;
/** The fewest rows a band has. */
const BAND_ROWS = 64;

/**
 * The bands' rows for `parts` cores: as even as the filter's own steps allow (`bandStep`, rows its work comes in, from the box's top),
 * none under `BAND_ROWS`. One band: run whole.
 */
export function bandRows(d: FilterDef, v: FilterValues, w: number, h: number, parts: number): number[] {
  const step = Math.max(1, d.bandStep?.(v, w, h) ?? 1), most = Math.max(1, Math.floor(h / Math.max(BAND_ROWS, step)));
  const n = Math.min(parts, most), out = [0];
  // (each band, the last too, at least a step: a shorter one is worked in steps of its own)
  for (let i = 1; i < n; i++) {
    const at = Math.round((h * i) / n / step) * step;
    if (at > out[out.length - 1]! && at <= h - step) out.push(at);
  }
  out.push(h);
  return out;
}

/** The work over the whole box, before it is cut in bands. */
export type BoxJob = Omit<BandJob, "b0" | "b1">;
/** The helpers' side, set by `dab-pool.ts`: the box cut in bands, the page working one (false: none, or they cannot take this work). */
let send: ((job: BoxJob, d: FilterDef) => boolean) | null = null;
export const setBandHelpers = (f: typeof send): void => void (send = f);

/**
 * The filter run over the box in bands on every core, when the box is big and the helpers can take it; false: not done, run it whole.
 * `io` is the run over the whole box as the runner made it.
 */
/** How many filters were worked in bands (for the tests). */
export const bandRuns = { n: 0 };
export function runFilterBands(d: FilterDef, id: string, io: FilterIO, margin: number): boolean {
  if (!send || d.bands === false || io.w * io.h < BAND_LEAST) return false;
  const job: BoxJob = {
    id, v: io.v, res: io.res, whole: !!io.whole, margin, src: io.src, sw: io.sw, sh: io.sh, sy0: io.y0 - io.oy, ox: io.ox,
    x0: io.x0, w: io.w, y0: io.y0, y1: io.y0 + io.h, width: io.width, height: io.height, out: io.out,
  };
  const done = send(job, d);
  if (done) bandRuns.n++;
  return done;
}
