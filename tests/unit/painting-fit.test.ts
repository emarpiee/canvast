import { describe, expect, it } from "vitest";
import { combinePoints, fitCurve } from "../../src/painting/fit";
import { flatten, type Pt } from "../../src/painting/bezier";

describe("the Freehand Path tool's fitting", () => {
  it("drops points along a straight run", () => {
    expect(combinePoints([[0, 0], [10, 0], [20, 0], [20, 10]], 15)).toEqual([[0, 0], [20, 0], [20, 10]]);
  });
  it("fits a few curves through a drawn circle, each point within the error", () => {
    const pts: Pt[] = [];
    for (let i = 0; i <= 120; i++) pts.push([200 + 100 * Math.cos((i / 120) * Math.PI * 1.5), 200 + 100 * Math.sin((i / 120) * Math.PI * 1.5)]);
    const nodes = fitCurve(pts, 2);
    expect(nodes.length).toBeLessThan(12);
    expect(nodes[0]!.p).toEqual(pts[0]);
    expect(nodes[nodes.length - 1]!.p).toEqual(pts[pts.length - 1]);
    const line = flatten(nodes, false);
    for (const p of pts) expect(Math.min(...line.map((q) => Math.hypot(q[0] - p[0], q[1] - p[1])))).toBeLessThan(4);
  });
});
