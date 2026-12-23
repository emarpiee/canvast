import { describe, expect, it, test } from "vitest";
import { movedGuides, splitRects, waveletScales } from "../../src/painting/image-ops";
import { blendLayer } from "../../src/painting/composite-ops";
import { devOf, exactBounds, FILTERS, filterById, mapRect, mirrored, offsetIn, quarterTurn, transformDev, workerMatrix, type Dev } from "../../src/painting/resample";

/** A w × h picture whose pixel i has red i, alpha 255. */
const ramp = (w: number, h: number): Dev => {
  const v = devOf(0, 0, w, h);
  for (let i = 0; i < w * h; i++) (v.d[i * 4] = i), (v.d[i * 4 + 3] = 255);
  return v;
};
const red = (v: Dev, x: number, y: number): number => v.d[((y - v.y) * v.w + (x - v.x)) * 4]!;

describe("the Image menu's resampling (as the original's transform worker)", () => {
  test("a quarter turn right is exact: (x, y) to (−y−1, x)", () => {
    const v = ramp(3, 2), t = quarterTurn(v, 1);
    expect([t.x, t.y, t.w, t.h]).toEqual([-2, 0, 2, 3]);
    for (let y = 0; y < 2; y++) for (let x = 0; x < 3; x++) expect(red(t, -y - 1, x)).toBe(red(v, x, y));
    const back = quarterTurn(quarterTurn(quarterTurn(t, 1), 1), 1);
    expect([back.x, back.y, back.w, back.h]).toEqual([0, 0, 3, 2]);
    expect([...back.d]).toEqual([...v.d]);
  });
  test("rotating the image 90° right by the worker lands it in the new box, pixel for pixel", () => {
    const v = ramp(5, 3), r = mapRect(workerMatrix({ turn: Math.PI / 2 }), { x: 0, y: 0, w: 5, h: 3 });
    expect([r.w, r.h]).toEqual([3, 5]);
    const t = transformDev(v, { turn: Math.PI / 2, tx: -r.x, ty: -r.y, filter: filterById("Bicubic") });
    for (let y = 0; y < 3; y++) for (let x = 0; x < 5; x++) expect(red(t, 3 - 1 - y, x)).toBe(red(v, x, y));
  });
  test("each filter's weights cover a plain area exactly: scaling a flat colour keeps it", () => {
    const flat = devOf(0, 0, 40, 30);
    for (let i = 0; i < 40 * 30; i++) flat.d.set([200, 100, 50, 255], i * 4);
    for (const f of FILTERS)
      for (const k of [0.37, 0.5, 1.6, 3]) {
        const t = transformDev(flat, { sx: k, sy: k, filter: f });
        // (well inside: away from the edges, which the filter blends with clear)
        const b = exactBounds(t)!;
        const x = b.x + Math.floor(b.w / 2), y = b.y + Math.floor(b.h / 2), o = ((y - t.y) * t.w + (x - t.x)) * 4;
        expect([t.d[o], t.d[o + 1], t.d[o + 2], t.d[o + 3]], `${f.id} × ${k}`).toEqual([200, 100, 50, 255]);
      }
  });
  test("nearest neighbour doubles pixels without new colours; scaling keeps the size the dialog asked for", () => {
    const v = ramp(4, 4), t = transformDev(v, { sx: 2, sy: 2, filter: filterById("NearestNeighbor") });
    const b = exactBounds(t)!;
    expect([b.w, b.h]).toEqual([8, 8]);
    const seen = new Set<number>();
    for (let i = 0; i < t.w * t.h; i++) if (t.d[i * 4 + 3]) seen.add(t.d[i * 4]!);
    expect([...seen].every((r) => r < 16)).toBe(true);
  });
  test("mirror and offset move pixels round as the original's do", () => {
    const v = ramp(4, 1), m = mirrored(v, 2, true);
    expect([0, 1, 2, 3].map((x) => red(m, x, 0))).toEqual([3, 2, 1, 0]);
    const o = offsetIn(v, 1, 0, { x: 0, y: 0, w: 4, h: 1 });
    expect([0, 1, 2, 3].map((x) => red(o, x, 0))).toEqual([3, 0, 1, 2]);
    expect([0, 1, 2, 3].map((x) => red(offsetIn(v, -1, 0, { x: 0, y: 0, w: 4, h: 1 }), x, 0))).toEqual([1, 2, 3, 0]);
  });
  test("a shear's new box is as QTransform maps it, and shearing keeps every pixel's alpha", () => {
    const tan = Math.tan((30 * Math.PI) / 180);
    const r = mapRect(workerMatrix({ shx: tan }), { x: 0, y: 0, w: 100, h: 50 });
    expect([r.x, r.y, r.w, r.h]).toEqual([0, 0, 129, 50]);
    const flat = devOf(0, 0, 100, 50);
    for (let i = 0; i < 100 * 50; i++) flat.d.set([10, 20, 30, 255], i * 4);
    const t = transformDev(flat, { shx: tan, filter: filterById("Bilinear") });
    let total = 0;
    for (let i = 0; i < t.w * t.h; i++) total += t.d[i * 4 + 3]!;
    expect(Math.abs(total / 255 - 100 * 50)).toBeLessThan(60);
  });
});

describe("Image Split's pieces, as the original's", () => {
  test("sizes rounded down; numbered column by column unless the sort is horizontal", () => {
    expect(splitRects(10, 7, 1, 2, false)).toEqual([
      { x: 0, y: 0, w: 3, h: 3 }, { x: 0, y: 3, w: 3, h: 3 },
      { x: 3, y: 0, w: 3, h: 3 }, { x: 3, y: 3, w: 3, h: 3 },
      { x: 6, y: 0, w: 3, h: 3 }, { x: 6, y: 3, w: 3, h: 3 },
    ]);
    expect(splitRects(10, 7, 1, 2, true).map((r) => [r.x, r.y])).toEqual([[0, 0], [3, 0], [6, 0], [0, 3], [3, 3], [6, 3]]);
    expect(splitRects(5, 5, 0, 0, true)).toEqual([{ x: 0, y: 0, w: 5, h: 5 }]);
    // the guides go with a scale, a mirror and a quarter turn (a turn of a horizontal guide makes it vertical); any other turn only
    // moves them, and a shear leaves them
    const g = { h: [10], v: [30] };
    expect(movedGuides(g, [2, 0, 0, 0.5, 0, 0])).toEqual({ h: [5], v: [60] });
    expect(movedGuides(g, [-1, 0, 0, 1, 100, 0])).toEqual({ h: [10], v: [70] });
    const q = movedGuides(g, [0, 1, -1, 0, 50, 0]); // (a quarter turn clockwise, moved back into the painting 50 px high)
    expect({ h: q.h.map(Math.round), v: q.v.map(Math.round) }).toEqual({ h: [30], v: [40] });
    const t = Math.PI / 6, r = movedGuides(g, [Math.cos(t), Math.sin(t), -Math.sin(t), Math.cos(t), 7, 3]);
    expect({ h: r.h.map((x) => +x.toFixed(6)), v: r.v.map((x) => +x.toFixed(6)) }).toEqual({ h: [13], v: [37] });
    expect(movedGuides(g, [1, 0.2, 0.3, 1, 0, 0])).toBe(g);
    // Use guides: the guides cut it instead of the counts (in order, cut to whole pixels, those outside left out)
    expect(splitRects(10, 8, 5, 0, true, { h: [6.5, 2], v: [20] })).toEqual([{ x: 0, y: 0, w: 10, h: 2 }, { x: 0, y: 2, w: 10, h: 4 }, { x: 0, y: 6, w: 10, h: 2 }]);
  });
});

describe("Wavelet Decompose", () => {
  it("splits a picture into details that Grain Merge puts back on the residual exactly", () => {
    const w = 16, h = 12, d = new Uint8ClampedArray(w * h * 4);
    for (let i = 0; i < w * h; i++) (d[i * 4] = (i * 37) % 256), (d[i * 4 + 1] = (i * 91) % 256), (d[i * 4 + 2] = (i * 13) % 256), (d[i * 4 + 3] = 255);
    const { details, residual } = waveletScales(d, w, h, 3);
    expect(details.length).toBe(3);
    const out = new Uint8ClampedArray(residual);
    for (let i = details.length - 1; i >= 0; i--) blendLayer(out, details[i]!, "grain_merge", 1);
    expect(Array.from(out)).toEqual(Array.from(d));
  });
});
