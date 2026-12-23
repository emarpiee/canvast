import { describe, expect, it } from "vitest";
import { clipLine, combineHands, halfPixel, mirrorHands, wrapHands, wrapTiles } from "../../src/painting/mirror-axes";
import { mapPoint } from "../../src/painting/hands";

describe("mirror painting", () => {
  it("mirrors a stroke across each line that is on, and across both through where they cross", () => {
    expect(mirrorHands({ x: false, y: false }, 100, 50)).toBeUndefined();
    const both = mirrorHands({ x: true, y: true }, 100, 50)!;
    expect(both.map((h) => mapPoint(h, 30, 10))).toEqual([[30, 10], [170, 10], [30, 90], [170, 90]]);
    expect(mirrorHands({ x: false, y: true }, 100, 50)!.map((h) => mapPoint(h, 30, 10))).toEqual([[30, 10], [30, 90]]);
  });
  it("mirrors each of a Multibrush's copies", () => {
    const moved: Array<readonly [number, number, number, number, number, number]> = [[1, 0, 0, 1, 0, 0], [1, 0, 0, 1, 20, 0]];
    expect(combineHands(moved, mirrorHands({ x: true, y: false }, 100, 0)!).map((h) => mapPoint(h, 10, 0))).toEqual([[10, 0], [190, 0], [30, 0], [170, 0]]);
  });
  it("wraps a stroke round the painting's edges, from the copy of the painting it starts in", () => {
    const at = (hs: ReturnType<typeof wrapHands>, x: number, y: number): string[] => hs.map((h) => mapPoint(h, x, y).join(",")).sort();
    // (a stroke past the right edge, started in the copy to the right: it lands at the left)
    expect(at(wrapHands([120, 10], 100, 50, "horizontal"), 120, 10)).toEqual(["-80,10", "120,10", "20,10"]);
    expect(wrapHands([10, 10], 100, 50, "both")).toHaveLength(9);
    expect(at(wrapHands([10, -5], 100, 50, "vertical"), 10, -5)).toEqual(["10,-5", "10,45", "10,95"]);
    expect(wrapTiles({ x0: -150, y0: 0, x1: 150, y1: 40 }, 100, 50, "both")).toEqual([[-200, 0], [-100, 0], [0, 0], [100, 0]]);
    expect(wrapTiles({ x0: -1e9, y0: 0, x1: 1e9, y1: 10 }, 100, 50, "horizontal")).toHaveLength(41);
  });
  it("takes a line's place to the half pixel and draws it only where it crosses the view", () => {
    expect([halfPixel(10.2), halfPixel(10.3), halfPixel(-0.74)]).toEqual([10, 10.5, -0.5]);
    expect(clipLine({ x: 50, y: 0 }, { x: 50, y: 100 }, 200, 80)).toEqual([{ x: 50, y: 0 }, { x: 50, y: 80 }]);
    expect(clipLine({ x: 250, y: 0 }, { x: 250, y: 100 }, 200, 80)).toBeNull();
    const d = clipLine({ x: 0, y: 0 }, { x: 10, y: 10 }, 100, 50)!;
    expect(d.map((q) => [Math.round(q.x), Math.round(q.y)])).toEqual([[0, 0], [50, 50]]);
  });
});
