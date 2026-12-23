import { describe, expect, it } from "vitest";
import { apply, drag, flip, freeArgs, handleAt, matrixOf, pivotTo, positionOf, positionTo, quarterTurn, type Bounds } from "../../src/painting/transform";

const b: Bounds = { x0: 100, y0: 100, x1: 300, y1: 200 };
const none = { shift: false, alt: false };
const opts = { aroundPivot: false, keepAspect: false };
const near = (p: readonly number[], q: readonly number[]): void => {
  expect(p[0]).toBeCloseTo(q[0]!, 6);
  expect(p[1]).toBeCloseTo(q[1]!, 6);
};

describe("free transform", () => {
  it("starts as no change, the pivot at the box's centre", () => {
    const a = freeArgs(b);
    near(apply(matrixOf(a), [123, 45]), [123, 45]);
    near(positionOf(a), [200, 150]);
  });
  it("picks the handle under the press, inside moves, outside turns, an edge shears", () => {
    const a = freeArgs(b);
    expect(handleAt(a, b, [300, 200], 8)).toBe("bottomRight");
    expect(handleAt(a, b, [200, 100], 8)).toBe("top");
    expect(handleAt(a, b, [200, 150], 8)).toBe("pivot");
    expect(handleAt(a, b, [150, 130], 8)).toBe("move");
    expect(handleAt(a, b, [400, 400], 8)).toBe("rotate");
    expect(handleAt(a, b, [150, 102], 8)).toBe("topShear");
    expect(handleAt(a, b, [298, 170], 8)).toBe("rightShear");
  });
  it("moves, and with Shift along one axis", () => {
    const a = freeArgs(b);
    near(drag("move", a, b, [150, 150], [170, 160], none, opts).tc, [220, 160]);
    near(drag("move", a, b, [150, 150], [170, 155], { shift: true, alt: false }, opts).tc, [220, 150]);
  });
  it("scales from a corner: the opposite corner stays, the dragged one follows the pointer", () => {
    const a = freeArgs(b), r = drag("bottomRight", a, b, [300, 200], [500, 300], none, opts), m = matrixOf(r);
    near(apply(m, [100, 100]), [100, 100]);
    near(apply(m, [300, 200]), [500, 300]);
    expect(r.sx).toBeCloseTo(2, 6);
    expect(r.sy).toBeCloseTo(2, 6);
  });
  it("scales from an edge along its own axis; Shift keeps the ratio", () => {
    const a = freeArgs(b), r = drag("right", a, b, [300, 150], [400, 170], none, opts);
    expect(r.sx).toBeCloseTo(1.5, 6);
    expect(r.sy).toBeCloseTo(1, 6);
    near(apply(matrixOf(r), [100, 150]), [100, 150]);
    expect(drag("right", a, b, [300, 150], [400, 150], { shift: true, alt: false }, opts).sy).toBeCloseTo(1.5, 6);
  });
  it("scales about the pivot when Alt is held", () => {
    const a = freeArgs(b), r = drag("right", a, b, [300, 150], [400, 150], { shift: false, alt: true }, opts);
    near(apply(matrixOf(r), [200, 150]), [200, 150]);
    expect(r.sx).toBeCloseTo(2, 6);
  });
  it("turns about the pivot, and with Shift in steps of 7.5°", () => {
    const a = freeArgs(b);
    const r = drag("rotate", a, b, [400, 150], [200, 350], none, opts);
    expect(r.az).toBeCloseTo(Math.PI / 2, 6);
    near(apply(matrixOf(r), [200, 150]), [200, 150]);
    const s = drag("rotate", a, b, [400, 150], [400, 166], { shift: true, alt: false }, opts);
    expect(s.az / (Math.PI / 24)).toBeCloseTo(Math.round(s.az / (Math.PI / 24)), 6);
  });
  it("shears along an edge, the pivot kept", () => {
    const a = freeArgs(b), r = drag("bottomShear", a, b, [200, 200], [250, 200], none, opts);
    expect(r.shx).toBeCloseTo(1, 6);
    near(apply(matrixOf(r), [200, 150]), [200, 150]);
  });
  it("moves the pivot, puts it on the grid, flips and turns about it, and moves by its position", () => {
    let a = drag("pivot", freeArgs(b), b, [200, 150], [120, 110], none, opts);
    near(a.pivot, [-80, -40]);
    a = pivotTo(a, b, 3);
    near(a.pivot, [-100, -50]);
    const f = flip(a, "x", true);
    near(apply(matrixOf(f), [100, 100]), [100, 100]);
    const q = quarterTurn(a, true, true);
    near(apply(matrixOf(q), [100, 100]), [100, 100]);
    near(positionOf(positionTo(a, 10, 20)), [10, 20]);
  });
});
