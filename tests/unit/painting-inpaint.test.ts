import { describe, expect, it } from "vitest";
import { inpaint } from "../../src/painting/inpaint";

const picture = (w: number, h: number, at: (x: number, y: number) => [number, number, number]): { w: number; h: number; d: Uint8ClampedArray } => {
  const d = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const [r, g, b] = at(x, y), i = (y * w + x) * 4;
      d.set([r, g, b, 255], i);
    }
  return { w, h, d };
};
const square = (w: number, x0: number, y0: number, s: number): Uint8Array => {
  const m = new Uint8Array(w * w);
  for (let y = y0; y < y0 + s; y++) for (let x = x0; x < x0 + s; x++) m[y * w + x] = 255;
  return m;
};

describe("Smart patch's filling", () => {
  it("a hole in a flat colour is filled with that colour", () => {
    const img = picture(48, 48, (_x, y) => (y < 24 ? [200, 30, 30] : [30, 30, 200]));
    // (the hole painted over with something else)
    for (let y = 8; y < 16; y++) for (let x = 20; x < 28; x++) img.d.set([0, 255, 0, 255], (y * 48 + x) * 4);
    const out = inpaint(img, square(48, 20, 8, 8), 4);
    const i = (12 * 48 + 24) * 4;
    expect([...out.slice(i, i + 3)].map((v) => Math.round(v / 10))).toEqual([20, 3, 3]);
    // (far from the hole nothing changes)
    expect([...out.slice((40 * 48 + 5) * 4, (40 * 48 + 5) * 4 + 4)]).toEqual([30, 30, 200, 255]);
  });
  it("a hole across an edge between two colours keeps the edge", () => {
    const img = picture(48, 48, (_x, y) => (y < 24 ? [200, 30, 30] : [30, 30, 200]));
    const out = inpaint(img, square(48, 20, 18, 12), 4);
    const px = (x: number, y: number): number[] => [...out.slice((y * 48 + x) * 4, (y * 48 + x) * 4 + 3)];
    expect(px(26, 19)[0]).toBeGreaterThan(px(26, 19)[2]!);
    expect(px(26, 28)[2]).toBeGreaterThan(px(26, 28)[0]!);
  });
  it("nothing to fill changes nothing", () => {
    const img = picture(16, 16, (x) => [x * 10, 0, 0]);
    expect([...inpaint(img, new Uint8Array(256), 4)]).toEqual([...img.d]);
  });
});
