import { describe, expect, it } from "vitest";
import { gridCoords, gridWarp, warpFnAt, warpGrid, warpPoint, warpStep, type Pt } from "../../src/painting/grid-warp";

describe("the shared grid warp", () => {
  it("lays its places as the original's: the start, each multiple of the step, the end", () => {
    expect(gridCoords(3, 20, 8)).toEqual([3, 8, 16, 20]);
    expect(gridCoords(0, 16, 8)).toEqual([0, 8, 16]);
  });
  it("leaves a picture as it was when nothing moves, and moves it whole when everything moves", () => {
    const w = 20, h = 20, src = new Uint8ClampedArray(w * h * 4);
    for (let y = 4; y < 10; y++) for (let x = 4; x < 10; x++) src.set([200, 50, 10, 255], (y * w + x) * 4);
    const same = new Uint8ClampedArray(src.length);
    gridWarp(src, w, h, { x0: 0, y0: 0, x1: w, y1: h }, (x, y) => [x, y], 8, same);
    expect([...same]).toEqual([...src]);
    const moved = new Uint8ClampedArray(src.length);
    gridWarp(src, w, h, { x0: 0, y0: 0, x1: w, y1: h }, (x, y) => [x + 5, y + 3], 8, moved);
    expect([...moved.slice(((3 + 4) * w + 5 + 4) * 4, ((3 + 4) * w + 5 + 4) * 4 + 4)]).toEqual([200, 50, 10, 255]);
    expect(moved[(5 * w + 5) * 4 + 3]).toBe(0);
  });
});

describe("the Warp mode's maths", () => {
  const grid = warpGrid(3, { x0: 0, y0: 0, x1: 100, y1: 100 });
  it("makes a grid of points over the box", () => {
    expect(grid).toHaveLength(9);
    expect(grid[4]).toEqual([50, 50]);
    expect(grid[8]).toEqual([100, 100]);
  });
  it("keeps every place when no point moves, and a point goes where it was dragged, for each kind", () => {
    for (const k of ["affine", "rigid", "similitude"] as const) {
      const v = warpPoint(k, [30, 70], grid, grid, 1);
      expect(v[0]).toBeCloseTo(30, 6);
      expect(v[1]).toBeCloseTo(70, 6);
      const q = grid.map((p, i): Pt => (i === 4 ? [60, 50] : p));
      expect(warpPoint(k, [50, 50], grid, q, 1)).toEqual([60, 50]);
      const near = warpPoint(k, [52, 50], grid, q, 1);
      expect(near[0]).toBeGreaterThan(55);
    }
  });
  it("moves everything with one point, and nothing with none", () => {
    expect(warpPoint("rigid", [3, 4], [[0, 0]], [[10, 20]], 1)).toEqual([13, 24]);
    expect(warpPoint("rigid", [3, 4], [], [], 1)).toEqual([3, 4]);
  });
  it("picks a point near the press, inside the points' box a move, outside a turn (Ctrl: a scale), and adds while placing", () => {
    expect(warpFnAt(grid, false, [51, 49], 4, false)).toEqual({ kind: "point", i: 4 });
    expect(warpFnAt(grid, false, [51, 49], 4, true)).toEqual({ kind: "multi", i: 4 });
    expect(warpFnAt(grid, false, [30, 30], 4, false)).toEqual({ kind: "move" });
    expect(warpFnAt(grid, false, [150, 30], 4, false)).toEqual({ kind: "rotate" });
    expect(warpFnAt(grid, false, [150, 30], 4, true)).toEqual({ kind: "scale" });
    expect(warpFnAt([], true, [10, 10], 4, false)).toEqual({ kind: "add" });
  });
  it("turns the points round their middle, or only the picked ones when more than one is picked", () => {
    const turned = warpStep("rotate", grid, [], [100, 50], [50, 100], 100);
    expect(turned[2]![0]).toBeCloseTo(100, 6);
    expect(turned[2]![1]).toBeCloseTo(100, 6);
    const moved = warpStep("move", grid, [0, 1], [0, 0], [5, 0], 100);
    expect(moved[0]).toEqual([5, 0]);
    expect(moved[8]).toEqual([100, 100]);
  });
});
