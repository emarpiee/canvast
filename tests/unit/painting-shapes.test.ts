import { describe, expect, it } from "vitest";
import { BoxDrag, addLinePoint, moveLineTo, outline, straightLine, type LinePoint } from "../../src/painting/shapes";
import { cleanShape, SHAPE_DEFAULTS } from "../../src/painting/shape-options";

const free = { lockRatio: false, ratio: 0, lockWidth: false, width: 0, lockHeight: false, height: 0 };
const none = { shift: false, alt: false, ctrl: false };

describe("shape tools", () => {
  it("draws a box from where the drag began", () => {
    const d = new BoxDrag([10, 10], free);
    d.move([30, 20], none);
    expect(d.box()).toEqual({ x: 10, y: 10, w: 20, h: 10, angle: 0 });
  });
  it("makes a square with Shift, from the height", () => {
    const d = new BoxDrag([10, 10], free);
    d.move([30, 20], { ...none, shift: true });
    expect(d.box()).toMatchObject({ w: 10, h: 10 });
  });
  it("grows from its middle with Ctrl", () => {
    const d = new BoxDrag([10, 10], free);
    d.move([20, 20], { ...none, ctrl: true });
    expect(d.box()).toEqual({ x: 5, y: 5, w: 10, h: 10, angle: 0 });
  });
  it("moves with Alt", () => {
    const d = new BoxDrag([10, 10], free);
    d.move([30, 20], none);
    d.move([35, 25], { ...none, alt: true });
    expect(d.box()).toEqual({ x: 15, y: 15, w: 20, h: 10, angle: 0 });
  });
  it("keeps a fixed width, and a fixed ratio", () => {
    const d = new BoxDrag([0, 0], { ...free, lockWidth: true, width: 50 });
    d.move([30, 20], none);
    expect(d.box()).toMatchObject({ w: 50, h: 20 });
    const r = new BoxDrag([0, 0], { ...free, lockRatio: true, ratio: 2 });
    r.move([30, 20], none);
    expect(r.box()).toMatchObject({ w: 40, h: 20 });
  });
  it("turns with Ctrl and Alt", () => {
    const d = new BoxDrag([0, 0], free);
    d.move([10, 0], none);
    // (the turn counts from where the pointer was when Ctrl and Alt were first held)
    d.move([0, 10], { ...none, ctrl: true, alt: true });
    expect(d.box().angle).toBeCloseTo(0, 5);
    d.move([-10, 0], { ...none, ctrl: true, alt: true });
    expect(d.box().angle).toBeCloseTo(Math.PI / 2, 5);
  });
  it("steps a straight line by 15°", () => {
    const e = straightLine([0, 0], [10, 9]);
    expect(Math.atan2(e[1], e[0])).toBeCloseTo(Math.PI / 4, 6);
    expect(Math.hypot(e[0], e[1])).toBeCloseTo(Math.hypot(10, 9), 6);
    expect(straightLine([0, 0], [10, 1])[1]).toBeCloseTo(0, 6);
  });
  it("keeps a line's points on the line, dropping those past its end", () => {
    const pts: LinePoint[] = [[0, 0, 1]];
    addLinePoint(pts, [5, 1, 0.5]);
    addLinePoint(pts, [10, 3, 0.8]);
    expect(pts.length).toBe(3);
    const ang = Math.atan2(3, 10);
    expect(Math.atan2(pts[1]![1], pts[1]![0])).toBeCloseTo(ang, 6);
    expect(pts[1]![2]).toBe(0.5);
    addLinePoint(pts, [2, 0, 0.3]);
    expect(pts.length).toBe(2);
    moveLineTo(pts, [0, 0], [0, 4]);
    expect(pts[1]![0]).toBeCloseTo(0, 6);
  });
  it("outlines a rectangle and an ellipse, closed", () => {
    const r = outline("rect", { x: 0, y: 0, w: 10, h: 4, angle: 0 });
    expect(r).toEqual([[0, 0], [10, 0], [10, 4], [0, 4], [0, 0]]);
    const e = outline("ellipse", { x: 0, y: 0, w: 20, h: 10, angle: 0 });
    expect(e[0]![0]).toBeCloseTo(20, 6);
    expect(e.at(-1)![0]).toBeCloseTo(20, 6);
    const rr = outline("rect", { x: 0, y: 0, w: 20, h: 20, angle: 0 }, 5, 5);
    expect(Math.min(...rr.map((q) => q[0]))).toBeCloseTo(0, 6);
    expect(rr.some((q) => q[0] === 0 && q[1] === 0)).toBe(false);
  });
  it("outlines with the brush when there would be neither a fill nor an outline", () => {
    expect(cleanShape({ fill: "none", outline: "none" }).outline).toBe("brush");
    expect(cleanShape({ fill: "fg", outline: "none" }).outline).toBe("none");
    expect(cleanShape(undefined)).toEqual(SHAPE_DEFAULTS);
  });
});
