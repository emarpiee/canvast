import { describe, expect, it } from "vitest";
import { angleSnap, cleanNodes, flatten, makeSmooth, type BezierNode } from "../../src/painting/bezier";

describe("the Bezier Curve tool's path", () => {
  it("lines between nodes without handles, and back to the start when closed", () => {
    expect(flatten([{ p: [0, 0] }, { p: [10, 0] }, { p: [10, 10] }], true)).toEqual([[0, 0], [10, 0], [10, 10], [0, 0]]);
  });
  it("a cubic curve where both ends have handles, through its middle as the formula says", () => {
    const pts = flatten([{ p: [0, 0], c2: [0, 100] }, { p: [100, 0], c1: [100, 100] }], false);
    const mid = pts[Math.floor(pts.length / 2)]!;
    expect(Math.round(mid[1])).toBe(75);
    expect(pts[pts.length - 1]).toEqual([100, 0]);
  });
  it("a node made smooth: its handles on one line", () => {
    const n: BezierNode = { p: [0, 0], c1: [-10, 5], c2: [10, 5] };
    makeSmooth(n);
    expect(Math.abs(n.c1![1] + n.c2![1])).toBeLessThan(1e-9);
  });
  it("angle snap within reach only", () => {
    expect(angleSnap([0, 0], [100, 3], 15, 10)!.map(Math.round)).toEqual([100, 0]);
    expect(angleSnap([0, 0], [100, 13], 15, 5)).toBeNull();
  });
  it("nodes from a command", () => {
    expect(cleanNodes([[0, 0], { p: [1, 2], c1: [3, 4] }])).toEqual([{ p: [0, 0] }, { p: [1, 2], c1: [3, 4] }]);
    expect(cleanNodes([[0, 0]])).toBeNull();
  });
});
