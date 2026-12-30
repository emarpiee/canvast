import { describe, expect, it } from "vitest";
import { SNAP_PX, bestSnap } from "../../src/interaction/snap";
import { bestEdgeSnap, bestFlushSnap, bestPointSnap, closestOnSeg, snapTargets } from "../../src/interaction/snap-points";
import { bestGapSnap, type Span } from "../../src/interaction/gap-snap";

describe("bestSnap", () => {
  it("picks the closest pair of lines within the threshold, and nothing farther", () => {
    const targets = [[100, 150, 200], [400, 450, 500]] as const;
    expect(bestSnap([103, 160, 230], targets)).toMatchObject({ source: 0, target: 0, line: 0, dist: 3 });
    expect(bestSnap([300, 330, 399], targets)).toMatchObject({ source: 2, target: 1, line: 0, dist: 1 });
    expect(bestSnap([300, 330, 360], targets)).toBeNull();
    expect(bestSnap([100 + SNAP_PX + 0.5, 1000, 2000], targets)).toBeNull();
  });
});

describe("snapping to the shapes themselves (ADR 0171)", () => {
  // A hexagon-like outline: corners, two straight sides and a long diagonal that crosses many grid cells.
  const t = snapTargets([100, 100, 200, 100, 250, 187], [[100, 100, 200, 100], [200, 100, 250, 187], [0, 0, 1000, 600]], new Set([0, 1, 2]));

  it("a moving corner goes to the closest corner, within the threshold only, whichever corner of the selection is closest", () => {
    expect(bestPointSnap([500, 500, 203, 98], t)).toMatchObject({ source: 1, target: 1 });
    expect(bestPointSnap([200 + SNAP_PX + 1, 100], t)).toBeNull();
    expect(bestPointSnap([-5, -5, 2000, 2000], t)).toBeNull(); // (outside every indexed cell)
  });

  it("a corner goes onto the closest point of a side, also far along a long side (found through every cell it crosses)", () => {
    const e = bestEdgeSnap([150, 104], t)!;
    expect([e.dx, e.dy]).toEqual([0, -4]);
    const far = bestEdgeSnap([900, 545], t)!; // (on the diagonal y = 0.6x the closest point is near x = 903)
    expect(far.dist).toBeLessThan(SNAP_PX);
    const [x, y] = [900 + far.dx, 545 + far.dy];
    expect(closestOnSeg([0, 0, 1000, 600], x, y).dist).toBeLessThan(1e-9);
    expect(bestEdgeSnap([150, 120], t)).toBeNull();
  });

  it("a nearly parallel straight side lies flush, moving along the normal only; a side at an angle or not facing it does not", () => {
    const f = bestFlushSnap([[120, 103, 180, 103.5]], t)!; // (about 0.5° off)
    expect(f.dx).toBeCloseTo(0, 9);
    expect(f.dy).toBeCloseTo(-3.25, 9);
    expect(bestFlushSnap([[120, 103, 180, 130]], t)).toBeNull(); // (24° off)
    const lone = snapTargets([], [[100, 100, 200, 100]], new Set([0]));
    expect(bestFlushSnap([[300, 103, 360, 103]], lone)).toBeNull(); // (beside it, not facing it)
    expect(bestFlushSnap([[120, 103, 180, 103]], snapTargets([], [[100, 100, 200, 100]]))).toBeNull(); // (a curve's piece cannot lie flush)
  });
});

describe("the rotate zone and the resize handles", () => {
  it("a press on a small box's corner handle resizes; past the corner it turns", async () => {
    const { inRotateZone } = await import("../../src/interaction/tool-geometry");
    // a text a line high: its bottom-right handle is within the rotate zone's reach of the top-right corner, on the box's edge
    const frame = { angle: 0, corners: [[460, 320], [535, 320], [535, 344], [460, 344]] as const, centre: [497.5, 332] as const };
    const handle: [number, number] = [497.5, 294];
    expect(inRotateZone({ x: 535, y: 344 }, frame as never, handle)).toBe(false);
    expect(inRotateZone({ x: 555, y: 364 }, frame as never, handle)).toBe(true);
    // just below the bottom edge, near the corner: still beside the edge, so it does not turn
    expect(inRotateZone({ x: 525, y: 360 }, frame as never, handle)).toBe(false);
  });
  it("a corner's resize cursor follows the box's diagonal, even on a long low box", async () => {
    const { cornerCursor } = await import("../../src/interaction/tool-geometry");
    const flat = [[0, 0], [600, 0], [600, 20], [0, 20]] as const;
    expect([0, 1, 2, 3].map((i) => cornerCursor(flat, i))).toEqual(["nwse", "nesw", "nwse", "nesw"]);
  });
});

describe("equal spacing (gap-snap.ts)", () => {
  // Three boxes in a row, 100 wide: 0..100, 120..220 (a gap of 20), and the one moving, 0..100 across.
  const box = (min: number, max: number, lo = 0, hi = 100): Span => ({ min, max, lo, hi });
  const row = [box(0, 100), box(120, 220)];

  it("repeats a gap of the row after the last box", () => {
    const c = bestGapSnap(box(244, 344), row, 8)!;
    expect(c.kind).toBe("after");
    expect(244 + c.move).toBe(240); // 220 + 20
    // (both gaps shown: the moving box's and the one it copies)
    expect(c.marks.map((m) => [m.a, m.b]).sort((a, b) => a[0]! - b[0]!)).toEqual([[100, 120], [220, 240]]);
  });

  it("repeats it before the first box", () => {
    const c = bestGapSnap(box(-125, -25), row, 8)!;
    expect(c.kind).toBe("before");
    expect(-25 + c.move).toBe(-20);
  });

  it("sits in the middle between two, with the same gap on both sides", () => {
    const c = bestGapSnap(box(126, 166, 0, 50), [box(0, 100), box(200, 300)], 8)!;
    expect(c.kind).toBe("between");
    expect(126 + c.move).toBe(130); // gaps of 30 and 30
    expect(c.marks).toHaveLength(2);
  });

  it("works on a column the same way (the axes swapped)", () => {
    const c = bestGapSnap({ min: 245, max: 345, lo: 10, hi: 90 }, row, 8)!;
    expect(245 + c.move).toBe(240);
  });

  it("catches nothing out of reach, off the row, or with Ctrl's reach of nothing", () => {
    expect(bestGapSnap(box(260, 360), row, 8)).toBeNull();
    expect(bestGapSnap(box(244, 344, 200, 300), row, 8)).toBeNull(); // (not beside them: another row)
    expect(bestGapSnap(box(244, 344), row, 0)).toBeNull();
  });

  it("does not count what holds the box (a sheet, the painting) as a neighbour", () => {
    const c = bestGapSnap(box(244, 344), [box(-1000, 1000, -1000, 1000), ...row], 8)!;
    expect(244 + c.move).toBe(240);
  });

  it("holds its catch until pulled twice the reach away", () => {
    const first = bestGapSnap(box(244, 344), row, 8)!;
    expect(bestGapSnap(box(253, 353), row, 8, first)).not.toBeNull(); // 13 from it: held
    expect(bestGapSnap(box(253, 353), row, 8, null)).toBeNull();
    expect(bestGapSnap(box(260, 360), row, 8, first)).toBeNull(); // 20: let go
  });

  it("never lands on the box after it", () => {
    // gaps of 20 in the row; a box squeezed between 220 and 250 cannot take a gap of 20 on its left
    const c = bestGapSnap(box(225, 245, 0, 100), [box(0, 100), box(120, 220), box(250, 300)], 8);
    if (c) expect(225 + c.move + 20).toBeLessThanOrEqual(250.5);
  });
});
