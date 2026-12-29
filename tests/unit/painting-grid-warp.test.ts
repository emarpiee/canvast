import { describe, expect, it } from "vitest";
import { cageMap, cellsBox, gridCells, gridCoords, gridWarp, insidePoly, warpCells, liquifyDab, liquifyGrid, liquifyMap, liquifyMoved, warpFnAt, warpGrid, warpPoint, warpStep, type Pt } from "../../src/painting/grid-warp";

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
  it("draws only where its cells land, into that part alone, to the same bytes as the whole picture (a transform's preview)", () => {
    const w = 64, h = 48, src = new Uint8ClampedArray(w * h * 4);
    for (let i = 0; i < src.length; i++) src[i] = i % 4 === 3 ? ((i * 7) % 5 ? 255 : (i * 13) & 255) : (i * 37 + (i >> 6)) & 255;
    for (const [fn, inside] of [
      [(x: number, y: number): Pt => [x + 14 * Math.sin(y / 3), y - 10 * Math.cos(x / 2.5)], undefined],
      [(x: number, y: number): Pt => [x + 0.3 * y + 9, y + 2], (x: number, y: number) => (x - 32) ** 2 + (y - 24) ** 2 < 18 ** 2],
    ] as const) {
      const box = { x0: 6, y0: 5, x1: 50, y1: 40 }, whole = new Uint8ClampedArray(src.length);
      gridWarp(src, w, h, box, fn, 5, whole, inside);
      const cells = gridCells(box, fn, 5, inside), into = cellsBox(cells, w, h)!;
      const part = new Uint8ClampedArray((into.x1 - into.x0) * (into.y1 - into.y0) * 4);
      warpCells(src, w, h, cells, part, into);
      for (let y = 0; y < h; y++)
        for (let x = 0; x < w; x++) {
          const i = (y * w + x) * 4, inPart = x >= into.x0 && x < into.x1 && y >= into.y0 && y < into.y1;
          const got = inPart ? [...part.slice(((y - into.y0) * (into.x1 - into.x0) + x - into.x0) * 4, ((y - into.y0) * (into.x1 - into.x0) + x - into.x0) * 4 + 4)] : [0, 0, 0, 0];
          expect(got).toEqual([...whole.slice(i, i + 4)]);
        }
    }
  });
  it("paints a folded warp and a cage warp to the very bytes it always has (edges, folds, the nearest place)", () => {
    // (the bytes' fingerprints were taken from the code before its cells were made faster)
    const w = 64, h = 48, src = new Uint8ClampedArray(w * h * 4);
    for (let i = 0; i < src.length; i++) src[i] = i % 4 === 3 ? ((i * 7) % 5 ? 255 : (i * 13) & 255) : (i * 37 + (i >> 6)) & 255;
    const hash = (a: Uint8ClampedArray): number => a.reduce((x, v) => Math.imul(x ^ v, 16777619) >>> 0, 2166136261);
    const box = { x0: 2, y0: 3, x1: 60, y1: 44 }, folded = new Uint8ClampedArray(src.length), cage = new Uint8ClampedArray(src.length);
    gridWarp(src, w, h, box, (x, y) => [x + 14 * Math.sin(y / 3), y - 10 * Math.cos(x / 2.5)], 5, folded);
    gridWarp(src, w, h, box, (x, y) => [x + 0.3 * y, y + 2], 4, cage, (x, y) => (x - 32) ** 2 + (y - 24) ** 2 < 18 ** 2);
    // (and cells bent every way, folded over themselves too, as a Mesh can bend them)
    let s = 5;
    const rnd = (): number => ((s = (Math.imul(s, 1103515245) + 12345) >>> 0), s / 2 ** 32);
    const cells: Array<[Pt[], Pt[]]> = [];
    for (let k = 0; k < 120; k++) {
      const x = rnd() * w, y = rnd() * h, z = 3 + rnd() * 12;
      cells.push([[[x, y], [x + z, y], [x + z, y + z], [x, y + z]], [0, 1, 2, 3].map((): Pt => [x + (rnd() - 0.3) * 25, y + (rnd() - 0.3) * 25])]);
    }
    const bent = new Uint8ClampedArray(src.length);
    warpCells(src, w, h, cells, bent);
    expect([hash(folded), hash(cage), hash(bent)]).toEqual([1640923049, 3779660215, 1604138483]);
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

describe("the Cage mode's maths", () => {
  const cage: Pt[] = [[10, 10], [90, 10], [90, 90], [10, 90]];
  it("keeps every place inside an unchanged cage, either way round", () => {
    for (const c of [cage, [...cage].reverse()]) {
      const m = cageMap(c, c)(30, 70);
      expect(m[0]).toBeCloseTo(30, 6);
      expect(m[1]).toBeCloseTo(70, 6);
    }
  });
  it("moves and scales the inside with the cage", () => {
    const moved = cageMap(cage, cage.map(([x, y]): Pt => [x + 5, y - 3]))(50, 50);
    expect(moved[0]).toBeCloseTo(55, 6);
    expect(moved[1]).toBeCloseTo(47, 6);
    const big = cageMap(cage, cage.map(([x, y]): Pt => [50 + (x - 50) * 2, 50 + (y - 50) * 2]))(70, 50);
    expect(big[0]).toBeCloseTo(90, 6);
  });
  it("bends only inside: a grid limited to the cage leaves a moved cage's old corner clear and the inside painted", () => {
    const w = 100, h = 100, src = new Uint8ClampedArray(w * h * 4).fill(255);
    const to: Pt[] = cage.map(([x, y], i): Pt => (i === 2 ? [50, 50] : [x, y]));
    const out = new Uint8ClampedArray(src.length);
    gridWarp(src, w, h, { x0: 10, y0: 10, x1: 90, y1: 90 }, cageMap(cage, to), 8, out, (x, y) => insidePoly(cage, x, y));
    expect(out[(80 * w + 80) * 4 + 3]).toBe(0);
    expect(out[(20 * w + 20) * 4 + 3]).toBe(255);
  });
});

describe("the Liquify mode's maths", () => {
  const box = { x0: 0, y0: 0, x1: 100, y1: 100 };
  it("lays its grid as the shared grid does, unmoved at first", () => {
    const g = liquifyGrid(box);
    expect(g.cols).toEqual(gridCoords(0, 100, 8));
    expect(liquifyMoved(g)).toBe(0);
    expect(liquifyMap(g)(48, 56)).toEqual([48, 56]);
  });
  it("pushes the points near a Move dab its way, the most at its middle, and leaves far ones", () => {
    const g = liquifyGrid(box);
    liquifyDab(g, "move", [48, 48], [1, 0], 10, 1, false, 0.2);
    const at = liquifyMap(g);
    expect(at(48, 48)[0]).toBeCloseTo(58, 6);
    expect(at(48, 56)[0] - 48).toBeLessThan(10);
    expect(at(96, 96)).toEqual([96, 96]);
  });
  it("turns round the dab with Rotate, grows away with Scale, and Undo brings the points back", () => {
    const g = liquifyGrid(box);
    liquifyDab(g, "scale", [48, 48], [1, 0], 10, 0.5, false, 0.2);
    expect(liquifyMap(g)(56, 48)[0]).toBeGreaterThan(56);
    liquifyDab(g, "undo", [48, 48], [1, 0], 10, 1, false, 0.2);
    expect(liquifyMap(g)(48, 48)).toEqual([48, 48]);
    const r = liquifyGrid(box);
    liquifyDab(r, "rotate", [48, 48], [1, 0], 10, 0.05, false, 0.2);
    expect(liquifyMap(r)(56, 48)[1]).not.toBeCloseTo(48, 3);
  });
  it("washes toward a limit at its flow, never past it", () => {
    const g = liquifyGrid(box);
    for (let i = 0; i < 50; i++) liquifyDab(g, "move", [48, 48], [1, 0], 10, 1, true, 0.5);
    expect(liquifyMap(g)(48, 48)[0]).toBeCloseTo(58, 3);
  });
});
