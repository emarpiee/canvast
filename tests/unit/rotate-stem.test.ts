import { describe, expect, it } from "vitest";
import { rotateHandleAt, rotateStemFrom, type SelectionFrame } from "../../src/render/selection-frame";

const box = (x0: number, y0: number, x1: number, y1: number): SelectionFrame =>
  ({ corners: [[x0, y0], [x1, y0], [x1, y1], [x0, y1]], angle: 0, centre: [(x0 + x1) / 2, (y0 + y1) / 2] });

describe("the rotate handle's stem", () => {
  it("starts at the top edge when the handle sits above the box", () => {
    const f = box(100, 300, 500, 700);
    const h = rotateHandleAt(f, { width: 1600, height: 1000 });
    expect(h[1]).toBeLessThan(300);
    expect(rotateStemFrom(f, h)).toEqual([300, 300]);
  });
  it("starts at the bottom edge when there is no room above and the handle is moved below (never across the box)", () => {
    const f = box(100, 40, 500, 700);
    const h = rotateHandleAt(f, { width: 1600, height: 1000 });
    expect(h[1]).toBeGreaterThan(700);
    expect(rotateStemFrom(f, h)).toEqual([300, 700]);
  });
});
