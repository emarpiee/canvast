import { describe, expect, it } from "vitest";
import { ConstrainedRect, cleanCrop, CROP_DEFAULTS, decorationLines, handleAt, qRound } from "../../src/painting/crop";

const make = (r: { x: number; y: number; w: number; h: number }, crop = { x: 0, y: 0, w: 1000, h: 1000 }): ConstrainedRect => {
  const c = new ConstrainedRect();
  c.crop = crop;
  c.setRectInitial(r);
  return c;
};

describe("the Crop tool's rectangle, as the original's", () => {
  it("rounds halves up, as the original's rounding", () => {
    expect([qRound(2.5), qRound(-2.5), qRound(-2.6), qRound(-2.4)]).toEqual([3, -2, -3, -2]);
  });
  it("is made by a drag either way from the press", () => {
    const c = make({ x: 10, y: 10, w: 1, h: 1 });
    c.moveHandle("creation", [20, 10], { x: 10, y: 10, w: 1, h: 1 });
    expect(c.rect).toEqual({ x: 10, y: 10, w: 20, h: 10 });
    c.moveHandle("creation", [-20, -10], { x: 10, y: 10, w: 1, h: 1 });
    expect(c.rect).toEqual({ x: -10, y: 0, w: 20, h: 10 });
  });
  it("moves its top left corner and keeps the other", () => {
    const c = make({ x: 10, y: 10, w: 100, h: 50 });
    c.moveHandle("upperLeft", [5, 5], { x: 10, y: 10, w: 100, h: 50 });
    expect(c.rect).toEqual({ x: 15, y: 15, w: 95, h: 45 });
  });
  it("keeps a locked ratio by the side that moved more", () => {
    const c = make({ x: 0, y: 0, w: 100, h: 50 });
    c.setRatioLocked(true);
    c.moveHandle("lowerRight", [10, 0], { x: 0, y: 0, w: 100, h: 50 });
    expect(c.rect).toEqual({ x: 0, y: 0, w: 110, h: 55 });
  });
  it("grows from its middle with Center", () => {
    const c = make({ x: 10, y: 10, w: 100, h: 50 });
    c.centered = true;
    c.moveHandle("right", [10, 0], { x: 10, y: 10, w: 100, h: 50 });
    expect(c.rect).toEqual({ x: 0, y: 10, w: 120, h: 50 });
  });
  it("keeps a locked width", () => {
    const c = make({ x: 0, y: 0, w: 100, h: 50 });
    c.setWidthLocked(true);
    c.moveHandle("lowerRight", [30, 10], { x: 0, y: 0, w: 100, h: 50 });
    expect(c.rect).toEqual({ x: 0, y: 0, w: 100, h: 60 });
  });
  it("stays inside the image without Grow: moved, it stops at the edge; resized, it is cut there", () => {
    const img = { x: 0, y: 0, w: 200, h: 100 };
    const c = make({ x: 150, y: 50, w: 40, h: 40 }, img);
    c.canGrow = false;
    c.moveHandle("inside", [30, 30], { x: 150, y: 50, w: 40, h: 40 });
    expect(c.rect).toEqual({ x: 160, y: 60, w: 40, h: 40 });
    c.moveHandle("lowerRight", [30, 0], { x: 150, y: 50, w: 40, h: 40 });
    expect(c.rect).toEqual({ x: 150, y: 50, w: 50, h: 40 });
  });
  it("snaps a handle's drag to the handle itself", () => {
    const c = make({ x: 10, y: 20, w: 30, h: 40 });
    expect(c.snapPoint("lowerRight", [38, 58])).toEqual([40, 60]);
    expect(c.snapPoint("upper", [25, 23])).toEqual([25, 20]);
  });
  it("takes a ratio typed in with the same area", () => {
    const c = make({ x: 0, y: 0, w: 100, h: 50 });
    c.setRatio(1);
    expect(c.rect).toEqual({ x: 0, y: 0, w: 71, h: 71 });
  });
  it("finds its handles in 13 px squares, and its inside", () => {
    const r = { x: 0, y: 0, w: 100, h: 100 };
    expect([handleAt(r, 0, 0), handleAt(r, 50, 3), handleAt(r, 97, 50), handleAt(r, 50, 50), handleAt(r, 200, 200)]).toEqual(["upperLeft", "upper", "right", "inside", "none"]);
  });
  it("draws thirds, fifths, a crosshair and a passport photo's lines", () => {
    const r = { x: 0, y: 0, w: 90, h: 90 };
    expect(decorationLines("thirds", r)).toHaveLength(4);
    expect(decorationLines("fifths", r)).toHaveLength(8);
    expect(decorationLines("crosshair", r)).toEqual([[0, 45, 90, 45], [45, 0, 45, 90]]);
    expect(decorationLines("passport", r)).toHaveLength(6);
    expect(decorationLines("none", r)).toEqual([]);
  });
  it("keeps its options as the original's defaults", () => {
    expect(cleanCrop(undefined)).toEqual(CROP_DEFAULTS);
    expect(cleanCrop({ center: true, grow: false, decoration: "fifths", type: "layer" })).toEqual({ center: true, grow: false, decoration: "fifths", type: "layer" });
    expect(cleanCrop({ decoration: "x", type: "canvas" })).toEqual(CROP_DEFAULTS);
  });
});
