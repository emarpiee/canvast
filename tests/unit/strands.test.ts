import { describe, expect, it } from "vitest";
import { polygonOf, shapesBetween, strandsIn } from "../../src/doc/strands";
import { insidePolygon } from "../../src/doc/gaps";
import { averageColour, differenceOf } from "../../src/app/study-commands";
import { SURFACES, cleanAdjust } from "../../src/doc/adjust";
import { surfaceHeights } from "../../src/render/surface";

const square = [0, 0, 100, 0, 100, 100, 0, 100], how = { count: 200, length: 30, direction: 90, spread: 5, uneven: 0.2, curl: 0, inside: false, seed: 1 };

describe("shading by many lines and steps", () => {
  it("strands begin inside the shape, evenly, and grow the way asked; the same seed gives the same; a hole grows none", () => {
    const got = strandsIn([square], how);
    expect(got).toHaveLength(200);
    for (const { points } of got) expect(insidePolygon(square, points[0]![0]!, points[0]![1]!)).toBe(true);
    for (const side of [0, 1]) expect(got.filter((l) => (l.points[0]![0]! > 50 ? 1 : 0) === side).length).toBeGreaterThan(85);
    expect(got.every((l) => l.points.at(-1)![1]! > l.points[0]![1]! + 20)).toBe(true);
    expect(strandsIn([square], how)).toEqual(got);
    expect(strandsIn([square], { ...how, seed: 2 })).not.toEqual(got);
    const hole = [30, 30, 70, 30, 70, 70, 30, 70];
    expect(strandsIn([square, hole], how).some((l) => insidePolygon(hole, l.points[0]![0]!, l.points[0]![1]!))).toBe(false);
    expect(strandsIn([square], { ...how, inside: true }).every((l) => l.points.every((p) => p[1]! <= 100))).toBe(true);
    expect(strandsIn([square], { ...how, flow: [[[0, 50], [100, 50]]] }).every((l) => l.points.at(-1)![0]! > l.points[0]![0]!)).toBe(true);
  });

  it("the shapes between two lie evenly between them, whichever way round each was drawn", () => {
    const big = [0, 0, 0, 200, 200, 200, 200, 0], steps = shapesBetween(square, big, 3), wide = steps.map((p) => Math.max(...p.map((v) => v[0]!)) - Math.min(...p.map((v) => v[0]!)));
    [125, 150, 175].forEach((w, i) => expect(Math.abs(wide[i]! - w)).toBeLessThan(6));
    expect(polygonOf([[0, 0, 0, 0, 0, 0], [10, 0, 10, 0, 10, 0], [10, 10, 10, 10, 10, 10]])).toEqual([0, 0, 10, 0, 10, 10]);
  });

  it("colours and differences of pictures", () => {
    const px = (...c: number[][]) => Uint8ClampedArray.from(c.flat());
    expect(averageColour(px([255, 0, 0, 255], [0, 0, 255, 255], [9, 9, 9, 0]))).toBe("#800080");
    expect(averageColour(px([1, 2, 3, 0]))).toBeNull();
    const white = new Uint8ClampedArray(16 * 16 * 4).fill(255), one = white.slice();
    for (let y = 0; y < 2; y++) for (let x = 14; x < 16; x++) one.fill(0, (y * 16 + x) * 4, (y * 16 + x) * 4 + 3);
    expect(differenceOf(white, white, 16, 16).differs).toBe(0);
    expect(differenceOf(white, one, 16, 16).places[0]).toEqual({ col: 7, row: 0, differs: 100 });
  });

  it("a blur to one side and a surface keep only the numbers that mean something; every surface is even and has no seam", () => {
    expect(cleanAdjust({ blur: 12.34, blurType: "side", blurAngle: 90, blurNear: 20, blurQuality: 5 })).toEqual({ blur: 12.3, blurType: "side", blurAngle: 90, blurNear: 20 });
    expect(cleanAdjust({ blur: 10, blurNear: 20, surfaceSize: 5, surface: "denim" })).toEqual({ blur: 10 });
    expect(cleanAdjust({ surfaceStrength: 40, surface: "wool", surfaceSeed: 3 })).toEqual({ surfaceStrength: 40, surface: "wool", surfaceSeed: 3 });
    for (const [kind] of SURFACES) {
      const h = surfaceHeights(kind, 1), n = 256, mean = h.reduce((a, b) => a + b, 0) / h.length, step = (dx: (y: number) => [number, number]): number => Array.from({ length: n }, (_, y) => { const [a, b] = dx(y); return Math.abs(h[a]! - h[b]!); }).reduce((a, b) => a + b, 0) / n;
      expect(Math.abs(mean), `${kind}: neither lighter nor darker`).toBeLessThan(0.2);
      expect(step((y) => [y * n + n - 1, y * n]), `${kind}: no seam`).toBeLessThan(2 * Math.max(step((y) => [y * n + 100, y * n + 101]), step((y) => [y * n + 60, y * n + 61])) + 0.1);
      expect(surfaceHeights(kind, 1)).toEqual(h);
    }
  });
});
