import { describe, expect, it } from "vitest";
import { bandRows, runBand, type BandJob } from "../../src/painting/filter-band";
import type { FilterIO, FilterValues } from "../../src/painting/filter-kit";
import { FILTER_IDS, GENERATOR_IDS, filterDef } from "../../src/painting/filter-registry";

let W = 160, H = 420;
/** A picture with edges, flat parts, soft parts and see-through parts, the same each run. */
function picture(): Uint8ClampedArray {
  const px = new Uint8ClampedArray(W * H * 4);
  let s = 7;
  const rnd = (): number => ((s = (s * 1103515245 + 12345) >>> 0) >>> 16) & 255;
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const i = (y * W + x) * 4, blob = (x - 80) ** 2 + (y - 200) ** 2 < 4000;
      px[i] = blob ? 220 : (x * 3) & 255;
      px[i + 1] = y % 50 < 25 ? rnd() : (y * 2) & 255;
      px[i + 2] = blob ? 30 : 128;
      px[i + 3] = x < 20 ? 0 : x < 40 ? rnd() : 255;
    }
  return px;
}
const defaults = (id: string): FilterValues => Object.fromEntries((filterDef(id)!.rows ?? []).map((r) => [r.k, r.def])) as FilterValues;

/** The filter over a box as the runner reads it (its margin round it, inside the picture): whole, then in three bands. */
function both(id: string, whole: boolean, box: { x0: number; y0: number; x1: number; y1: number }, more: FilterValues = {}): { one: Uint8ClampedArray; banded: Uint8ClampedArray; rows: number[] } | null {
  const d = filterDef(id)!, v = { ...(d.hidden ?? {}), ...defaults(id), ...more };
  const m = whole && d.layerMargin ? d.layerMargin(v) : (d.margin?.(v) ?? 0);
  if (m === "all") return null;
  const pic = picture(), w = box.x1 - box.x0, h = box.y1 - box.y0;
  const sx0 = Math.max(0, box.x0 - m), sy0 = Math.max(0, box.y0 - m), sx1 = Math.min(W, box.x1 + m), sy1 = Math.min(H, box.y1 + m), sw = sx1 - sx0;
  const src = new Uint8ClampedArray(sw * (sy1 - sy0) * 4), own = new Uint8ClampedArray(w * h * 4);
  for (let y = sy0; y < sy1; y++) src.set(pic.subarray((y * W + sx0) * 4, (y * W + sx1) * 4), (y - sy0) * sw * 4);
  for (let y = box.y0; y < box.y1; y++) own.set(pic.subarray((y * W + box.x0) * 4, (y * W + box.x1) * 4), (y - box.y0) * w * 4);
  const io: FilterIO = { src, sw, sh: sy1 - sy0, ox: box.x0 - sx0, oy: box.y0 - sy0, w, h, out: Uint8ClampedArray.from(own), x0: box.x0, y0: box.y0, width: W, height: H, v, res: {}, ...(whole ? { whole: true } : {}) };
  d.run(io);
  const rows = bandRows(d, v, w, h, 3), out = Uint8ClampedArray.from(own);
  const job = { id, v, res: {}, whole, margin: m, src, sw, sh: sy1 - sy0, sy0, ox: box.x0 - sx0, x0: box.x0, w, y0: box.y0, y1: box.y1, width: W, height: H, out };
  for (let i = 0; i + 1 < rows.length; i++) runBand({ ...job, b0: box.y0 + rows[i]!, b1: box.y0 + rows[i + 1]! } as BandJob, d);
  return { one: io.out, banded: out, rows };
}

describe("a filter worked out in bands of rows (one a core) gives the same pixels as one run over the box", () => {
  it("every filter and generator that can be cut in bands, on a layer and in a box inside it", () => {
    const wrong: string[] = [];
    for (const id of [...FILTER_IDS, ...GENERATOR_IDS]) {
      if (filterDef(id)!.bands === false) continue;
      for (const [whole, box] of [[true, { x0: 0, y0: 0, x1: W, y1: H }], [false, { x0: 10, y0: 30, x1: W - 10, y1: H - 20 }]] as const) {
        const r = both(id, whole, box);
        if (!r) continue;
        let first = -1;
        for (let i = 0; i < r.one.length && first < 0; i++) if (r.one[i] !== r.banded[i]) first = i;
        if (first >= 0) wrong.push(`${id} (${whole ? "layer" : "box"}, bands ${r.rows.join("/")}, first at row ${Math.floor(first / 4 / (box.x1 - box.x0))})`);
      }
    }
    expect(wrong).toEqual([]);
  });
  it("on a tall layer too (sizes that follow the box's height: an FFT along a column, strips)", () => {
    [W, H] = [48, 1300];
    const wrong: string[] = [];
    const big: Array<[string, FilterValues]> = [["blur", { halfWidth: 30, halfHeight: 30 }], ["gaussian blur", { horizRadius: 8, vertRadius: 8 }], ["gaussian blur", { horizRadius: 40, vertRadius: 40 }], ["unsharp", { halfSize: 60 }], ["motion blur", { blurLength: 60, blurAngle: 80 }]];
    for (const [id, more] of [...[...FILTER_IDS, ...GENERATOR_IDS].map((id): [string, FilterValues] => [id, {}]), ...big]) {
      if (filterDef(id)!.bands === false) continue;
      const r = both(id, true, { x0: 0, y0: 0, x1: W, y1: H }, more);
      if (r && r.one.some((x, i) => x !== r.banded[i])) wrong.push(`${id} ${JSON.stringify(more)} (bands ${r.rows.join("/")})`);
    }
    [W, H] = [160, 420];
    expect(wrong).toEqual([]);
  });
  it("big kernels too, worked by the FFT and by long lines (its tiles between the bands)", () => {
    const big: Array<[string, FilterValues]> = [
      ["blur", { halfWidth: 30, halfHeight: 30 }], ["blur", { halfWidth: 12, halfHeight: 40, rotate: 30, strength: 50 }],
      ["gaussian blur", { horizRadius: 60, vertRadius: 60 }], ["gaussian blur", { horizRadius: 3, vertRadius: 90 }],
      ["motion blur", { blurLength: 60, blurAngle: 30 }], ["lens blur", { irisRadius: 40 }],
      ["edge detection", { horizRadius: 20, vertRadius: 20 }], ["gaussianhighpass", { blurAmount: 60 }], ["unsharp", { halfSize: 60 }],
    ];
    const wrong: string[] = [];
    for (const [id, more] of big)
      for (const [whole, box] of [[true, { x0: 0, y0: 0, x1: W, y1: H }], [false, { x0: 10, y0: 30, x1: W - 10, y1: H - 20 }]] as const) {
        const r = both(id, whole, box, more);
        if (!r) continue;
        if (r.one.some((x, i) => x !== r.banded[i])) wrong.push(`${id} ${JSON.stringify(more)} (${whole ? "layer" : "box"}, bands ${r.rows.join("/")})`);
      }
    expect(wrong).toEqual([]);
  });
});
