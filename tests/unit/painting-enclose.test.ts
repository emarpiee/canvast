import { describe, expect, it } from "vitest";
import { contourOf, encloseRegions, segment, type EncloseRegionOptions } from "../../src/painting/enclose";

// (20 × 20, clear, with a black square ring from 5 to 14)
const W = 20, H = 20;
const ring = (): { w: number; h: number; d: Uint8Array } => {
  const d = new Uint8Array(W * H * 4);
  for (let y = 5; y <= 14; y++) for (let x = 5; x <= 14; x++) if (x === 5 || x === 14 || y === 5 || y === 14) d[(y * W + x) * 4 + 3] = 255;
  return { w: W, h: H, d };
};
const whole = new Uint8Array(W * H).fill(255);
const opts = (o: Partial<EncloseRegionOptions>): EncloseRegionOptions => ({ target: "all", colour: [0, 0, 0], invert: false, includeContour: false, threshold: 8, spread: 100, closeGap: 0, ...o });
const at = (m: Uint8Array, x: number, y: number): number => m[y * W + x]!;

describe("Enclose and Fill's regions", () => {
  it("All leaves out the regions on the edge: the ring and its inside are filled, outside it not", () => {
    const m = encloseRegions(ring(), whole, opts({}));
    expect([at(m, 10, 10), at(m, 5, 10), at(m, 1, 1)]).toEqual([255, 255, 0]);
  });
  it("with the contour regions included, All is the whole area; turned round, the outside only", () => {
    expect(at(encloseRegions(ring(), whole, opts({ includeContour: true })), 1, 1)).toBe(255);
    const inv = encloseRegions(ring(), whole, opts({ invert: true }));
    expect([at(inv, 10, 10), at(inv, 5, 10), at(inv, 1, 1)]).toEqual([0, 0, 255]);
  });
  it("Transparency fills the clear inside, not the ring or the outside", () => {
    const m = encloseRegions(ring(), whole, opts({ target: "transparent" }));
    expect([at(m, 10, 10), at(m, 5, 10), at(m, 1, 1)]).toEqual([255, 0, 0]);
  });
  it("Any surrounded by a specific colour fills inside the black ring only", () => {
    const m = encloseRegions(ring(), whole, opts({ target: "surroundedColour" }));
    expect([at(m, 10, 10), at(m, 5, 10), at(m, 1, 1)]).toEqual([255, 0, 0]);
  });
  it("All, excluding a specific colour leaves out the black ring", () => {
    const m = encloseRegions(ring(), whole, opts({ target: "allExceptColour" }));
    expect([at(m, 10, 10), at(m, 5, 10), at(m, 1, 1)]).toEqual([255, 0, 0]);
  });
  it("an area's edge is its pixels next to the outside", () => {
    const a = new Uint8Array(25);
    for (const i of [6, 7, 8, 11, 12, 13, 16, 17, 18]) a[i] = 255;
    expect(contourOf(a, 5, 5)).toEqual([6, 7, 8, 11, 13, 16, 17, 18]);
  });
  it("a brush segment joins two discs, and none is needed when one holds the other", () => {
    expect(segment([0, 0, 1], [10, 0, 1], 4)!.map(([x, y]) => [x + 0, y + 0])).toEqual([[0, -2], [10, -2], [10, 2], [0, 2]]);
    expect(segment([0, 0, 1], [1, 0, 0.1], 10)).toBeNull();
    expect(segment([0, 0, 1], [20, 0, 0.5], 10)).toHaveLength(4);
  });
});
