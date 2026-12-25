import { describe, expect, it } from "vitest";
import { Random2D, SeededRandom } from "../../src/painting/filter-random";
import { native, startNativeDab } from "../../src/painting/native-dab";

describe("random generators", () => {
  it("per-pixel values match the original's (reference values from its formula and table)", () => {
    const cases: [number, number, number, number][] = [
      [1804289383, 0, 0, 0.84907307321312886], [1804289383, 3, 7, 0.99969252683461851], [1804289383, -2, 5, 0.83410560043021043],
      [0, 1000, 250, 0.64708516593454279], [12345, -2, 5, 0.11409623995993853], [-7, 3, 7, 0.46565642342558589], [-7, 1000, 250, 0.29270801361776549],
    ];
    for (const [s, x, y, v] of cases) expect(new Random2D(s).at(x, y)).toBe(v);
  });
  it("per-pixel values in the compiled code are the same, every seed and place", async () => {
    await startNativeDab();
    const seeds = [0, 1, -1, 7, -7, 12345, 1804289383, 2147483647, -2147483648], places = [-2147483648, -100000, -14, -13, -8, -7, -6, -5, -1, 0, 1, 2, 255, 256, 4095, 99999, 2147483000];
    native.on = false;
    const js = seeds.map((s) => { const r = new Random2D(s); return places.flatMap((x) => places.map((y) => r.at(x, y))); });
    native.on = true;
    const rs = seeds.map((s) => { const r = new Random2D(s); return places.flatMap((x) => places.map((y) => r.at(x, y))); });
    expect(rs).toEqual(js);
  });
  it("seeded generator matches the Mersenne Twister seeded through the seed sequence", () => {
    const r0 = new SeededRandom(0);
    expect([r0.next(), r0.next(), r0.next(), r0.next()]).toEqual([1529278401, 1377812627, 18815962, 2197268577]);
    const r1 = new SeededRandom(1);
    expect([r1.double(), r1.double(), r1.double()]).toEqual([0.55794434812820504, 0.69514689564344823, 0.079299422599280467]);
    const r2 = new SeededRandom(512);
    expect(r2.next()).toBe(3994867422);
  });
});

import { ART_FILTERS, indexPalette } from "../../src/painting/filter-art";
import type { FilterIO, FilterValues } from "../../src/painting/filter-kit";

const def = (id: string) => ART_FILTERS.find((f) => f.id === id)!;
/** Default values of a filter (rows and hidden), with changes. */
function values(id: string, over: FilterValues = {}): FilterValues {
  const f = def(id), v: FilterValues = { ...(f.hidden ?? {}) };
  for (const r of f.rows ?? []) v[r.k] = r.def;
  return { ...v, ...over };
}
/** Runs a filter on a whole `sw` × `sh` layer (pixels row by row), or on the box (bx, by, w, h) inside it. */
function run(id: string, px: number[][], sw: number, over: FilterValues = {}, box = { x: 0, y: 0, w: sw, h: px.length / sw }): number[][] {
  const sh = px.length / sw, src = new Uint8ClampedArray(px.flat()), out = new Uint8ClampedArray(box.w * box.h * 4);
  for (let y = 0; y < box.h; y++) out.set(src.subarray(((box.y + y) * sw + box.x) * 4, ((box.y + y) * sw + box.x + box.w) * 4), y * box.w * 4);
  const io: FilterIO = { src, sw, sh, ox: box.x, oy: box.y, w: box.w, h: box.h, out, x0: box.x, y0: box.y, width: sw, height: sh, v: values(id, over), res: {} };
  def(id).run(io);
  return Array.from({ length: box.w * box.h }, (_, i) => Array.from(out.subarray(i * 4, i * 4 + 4)));
}
const W = [255, 255, 255, 255], K = [0, 0, 0, 255];

describe("Artistic and Other filters", () => {
  it("posterize rounds each channel, alpha too, to the nearest of the 16-bit steps", () => {
    // steps 16: step 4095, half 2047; 100 -> 25700 -> 24570 -> 96; 200 -> 51400 -> 53235 -> 207; 255 -> 65520 -> 255
    expect(run("posterize", [[100, 200, 255, 0]], 1)).toEqual([[96, 207, 255, 0]]);
  });
  it("reset transparent clears the colour of fully transparent pixels only", () => {
    expect(run("resettransparent", [[10, 20, 30, 0], [10, 20, 30, 1]], 2)).toEqual([[0, 0, 0, 0], [10, 20, 30, 1]]);
  });
  it("pixelize mixes whole cells from the image's corner, weighted by alpha, clipped to the image", () => {
    const R = [255, 0, 0, 255], B = [0, 0, 255, 255], T = [0, 255, 0, 0], Z = [0, 0, 0, 0];
    const img = [R, B, W, T, Z, K, R, B, W, Z, Z, Z, Z, Z, Z, Z, Z, Z].slice(0, 9); // 3 × 3
    const got = run("pixelize", img, 3, { pixelWidth: 2, pixelHeight: 2 });
    // top-left cell R,B / T(alpha 0),Z: colour (65025 + 255) / 510 = 128, alpha (510 + 2) / 4 = 128
    expect(got[0]).toEqual([128, 0, 128, 128]);
    expect(got[4]).toEqual([128, 0, 128, 128]);
    // the right column's cell is cut by the image's edge: W and K, 2 pixels
    expect(got[2]).toEqual([128, 128, 128, 255]);
    // a box inside a cell still gets the whole cell's mix
    expect(run("pixelize", img, 3, { pixelWidth: 2, pixelHeight: 2 }, { x: 1, y: 1, w: 1, h: 1 })).toEqual([[128, 0, 128, 128]]);
  });
  it("oilpaint takes the commonest brightness band's float average, opacity full only for an opaque centre", () => {
    const g = (v: number, a = 255) => [v, v, v, a];
    // band = trunc(intensity × 30 / 255): 100 and 95 are band 11 (5 pixels), white band 30 (4 pixels)
    const img = [g(100), g(100), W, g(95), g(95), W, g(95), W, W];
    expect(run("oilpaint", img, 3, {}, { x: 1, y: 1, w: 1, h: 1 })).toEqual([[97, 97, 97, 255]]);
    const semi = [...img];
    semi[4] = g(95, 128);
    // alpha averaged as floats: (255 × 3 + 128 + 255) / 5 -> 229.6 -> 229, kept since the centre is not opaque
    expect(run("oilpaint", semi, 3, {}, { x: 1, y: 1, w: 1, h: 1 })).toEqual([[97, 97, 97, 229]]);
    semi[4] = g(95, 0);
    expect(run("oilpaint", semi, 3, {}, { x: 1, y: 1, w: 1, h: 1 })).toEqual([[0, 0, 0, 0]]);
  });
  it("oilpaint in the compiled code gives the same bytes, its counts wrapping past 255 as the original's bytes", async () => {
    await startNativeDab();
    let seed = 11;
    const rnd = (): number => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
    // (a few greys, so bands fill up; some see-through and transparent pixels)
    const img = Array.from({ length: 41 * 29 }, () => { const v = rnd() < 0.6 ? 90 + Math.floor(rnd() * 4) : Math.floor(rnd() * 256); return [v, Math.min(255, v + Math.floor(rnd() * 9)), v, rnd() < 0.1 ? 0 : rnd() < 0.3 ? Math.floor(rnd() * 256) : 255]; });
    // (and one nearly flat, where a reach of 8 sees more than 255 pixels of one band)
    const flat = img.map((p) => (rnd() < 0.97 ? [92, 93, 92, 255] : p));
    for (const [px, brushSize, smooth] of [[img, 1, 30], [img, 3, 10], [img, 5, 255], [flat, 8, 30]] as const) for (const box of [undefined, { x: 2, y: 3, w: 33, h: 21 }]) {
      native.on = false;
      const js = run("oilpaint", px, 41, { brushSize, smooth }, box);
      native.on = true;
      expect(run("oilpaint", px, 41, { brushSize, smooth }, box), `${brushSize} ${smooth}`).toEqual(js);
    }
  });
  it("random noise puts the per-pixel random colours, mixed by opacity", () => {
    const img = Array.from({ length: 40 }, () => K); // 5 × 8; pixel (3, 7)
    const seeds = { seedRed: 1804289383, seedGreen: 0, seedBlue: 12345, level: 100 };
    // red 0.99969… × 255 -> 254, green 0.28234… -> 71, blue 0.91925… -> 234
    expect(run("noise", img, 5, seeds, { x: 3, y: 7, w: 1, h: 1 })).toEqual([[254, 71, 234, 255]]);
    // opacity 50: weights 127 and 128: (254 × 32385 + 32512) / 65025 -> 127
    expect(run("noise", img, 5, { ...seeds, opacity: 50 }, { x: 3, y: 7, w: 1, h: 1 })[0]![0]).toBe(127);
    expect(run("noise", img, 5, { ...seeds, level: 0 }, { x: 3, y: 7, w: 1, h: 1 })).toEqual([K]);
  });
  it("random pick reads the neighbour its random offsets point at", () => {
    const img = Array.from({ length: 40 }, (_, i) => [i, 0, 0, 255]); // 5 × 8
    // offsets at (3, 7): x 3 + 4 × (0.99969 − 0.5) -> 4, y 7 + 4 × (0.28235 − 0.5) -> 6: pixel 6 × 5 + 4 = 34
    const v = { seedH: 1804289383, seedV: 0, level: 100, windowsize: 4 };
    expect(run("randompick", img, 5, v, { x: 3, y: 7, w: 1, h: 1 })).toEqual([[34, 0, 0, 255]]);
    expect(run("randompick", img, 5, { ...v, windowsize: 0 }, { x: 3, y: 7, w: 1, h: 1 })).toEqual([[38, 0, 0, 255]]);
  });
  it("wave moves the read place along its curve and samples between pixels", () => {
    const img = [[200, 0, 0, 255], [100, 0, 0, 255], [0, 0, 0, 255], [0, 0, 0, 255]];
    const flat = { verticalamplitude: 0 };
    // sine, amplitude 1, wavelength 1, row 0: cos(0) = 1 -> reads one pixel to the right
    expect(run("wave", img, 4, { ...flat, horizontalamplitude: 1, horizontalwavelength: 1, horizontalshift: 0 }, { x: 0, y: 0, w: 1, h: 1 })).toEqual([[100, 0, 0, 255]]);
    // triangle, wavelength 4, row 0: 1 × (0.5 − 0) -> half a pixel: weights 128 + 128, (300 × 32640 + 32640) / 65280 -> 150
    const tri = { ...flat, horizontalamplitude: 1, horizontalwavelength: 4, horizontalshift: 0, horizontalshape: "1" };
    expect(run("wave", img, 4, tri, { x: 0, y: 0, w: 1, h: 1 })).toEqual([[150, 0, 0, 255]]);
    expect(def("wave").margin!(values("wave"))).toBe(5);
  });
  it("raindrops is fixed by its seed, ignores the drop size as the original does, and makes opaque drops", () => {
    const img = Array.from({ length: 64 * 64 }, (_, i) => [i % 256, (i >> 6) * 4, 128, 100]);
    const a = run("raindrops", img, 64, { number: 3, seed: 7 }), b = run("raindrops", img, 64, { number: 3, seed: 7, dropsize: 10 });
    expect(a).toEqual(b);
    const changed = a.filter((p, i) => p.join() !== img[i]!.join());
    expect(changed.length).toBeGreaterThan(50);
    expect(changed.every((p) => p[3] === 255)).toBe(true);
    expect(run("raindrops", img, 64, { number: 3, seed: 8 })).not.toEqual(a);
  });
  it("index colors builds the original's default palette and maps to its nearest colour", () => {
    expect(indexPalette(values("indexcolors")).length).toBe(16);
    expect(indexPalette(values("indexcolors", { reduce: true, colorLimit: 10 })).length).toBe(10);
    // alpha steps 1: alpha 100 -> 0, 200 -> 255
    expect(run("indexcolors", [[250, 250, 250, 100], [5, 5, 5, 200]], 2)).toEqual([[255, 255, 255, 0], [0, 0, 0, 255]]);
    // palette black then #404040; a white pixel is nearer #404040, but at factors of 2 both similarities fall below zero and the
    // original's search (starting above zero) keeps the first colour
    const two = { colors: ["#000000", "#404040", ...Array(14).fill("-#000000")].join(","), steps0: 0 };
    expect(run("indexcolors", [W], 1, two)).toEqual([[64, 64, 64, 255]]);
    expect(run("indexcolors", [W], 1, { ...two, LFactor: 200, aFactor: 200, bFactor: 200 })).toEqual([K]);
  });
  it("index colors in the compiled code picks the same colours, a run of one colour carried across rows, colours coming back", async () => {
    await startNativeDab();
    let seed = 3;
    const rnd = (): number => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
    // (runs of a colour, some longer than a row, so a row starts on the colour the one before ended with)
    const img: number[][] = [];
    // (and half of them from a few colours, so colours come back after others)
    const few = Array.from({ length: 9 }, () => [0, 0, 0, 0].map(() => Math.floor(rnd() * 256)));
    while (img.length < 37 * 23) { const c = rnd() < 0.5 ? few[Math.floor(rnd() * 9)]! : [0, 0, 0].map(() => Math.floor(rnd() * 256)).concat(Math.floor(rnd() * 256)); for (let k = Math.floor(rnd() * 60); k >= 0 && img.length < 37 * 23; k--) img.push(c); }
    for (const over of [{}, { reduce: true, colorLimit: 7 }, { diag: true, LFactor: 30, aFactor: 170, bFactor: 90, alphaSteps: 3 }, { inbetween: 2, steps0: 3, alphaSteps: 0 }]) for (const box of [undefined, { x: 3, y: 2, w: 29, h: 17 }]) {
      native.on = false;
      const js = run("indexcolors", img, 37, over, box);
      native.on = true;
      expect(run("indexcolors", img, 37, over, box), JSON.stringify(over)).toEqual(js);
    }
  });
});
