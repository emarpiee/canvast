import { describe, expect, it } from "vitest";
import { boxOf, cornersOf, handleAt, moved, newRef, nudge, readRefs, refAt, refsInRect, reordered, resized, rotated, sheared, transformed, type M, type Pt, type RefImage } from "../../src/painting/ref-images";

const at = (r: RefImage, x: number, y: number): RefImage => ({ ...r, m: [1, 0, 0, 1, x, y] });
const near = (a: Pt, b: Pt): void => {
  expect(a[0]).toBeCloseTo(b[0], 6);
  expect(a[1]).toBeCloseTo(b[1], 6);
};
const one = at(newRef("a", "k", 200, 100, null), 100, 100);
const two = at(newRef("b", "k", 100, 100, null), 400, 100);
const id: M = [1, 0, 0, 1, 0, 0];

describe("reference images", () => {
  it("are picked by a click on the topmost under it, and by a rectangle: to the right those inside, to the left those it touches", () => {
    expect(refAt([one, two], [150, 150])?.id).toBe("a");
    expect(refAt([one, at(two, 150, 120)], [200, 150])?.id).toBe("b");
    expect(refAt([one, two], [50, 50])).toBeNull();
    expect(refsInRect([one, two], [90, 90], [350, 250])).toEqual(["a"]);
    expect(refsInRect([one, two], [350, 250], [250, 150])).toEqual(["a"]);
    expect(refsInRect([one, two], [450, 250], [250, 150])).toEqual(["a", "b"]);
  });
  it("one picked: the box is its own; several: a level box round them; handles within 10 view px, inside within 4", () => {
    const b1 = boxOf([one], ["a"], id)!;
    expect([b1.x0, b1.y0, b1.x1, b1.y1]).toEqual([0, 0, 200, 100]);
    const b2 = boxOf([one, two], ["a", "b"], id)!;
    expect([b2.x0, b2.y0, b2.x1, b2.y1]).toEqual([100, 100, 500, 200]);
    const v = (q: Pt): Pt => q;
    expect(handleAt(b1, [302, 202], v)).toEqual({ handle: "bottomRight", inside: true });
    expect(handleAt(b1, [307, 207], v)).toEqual({ handle: "bottomRight", inside: false });
    expect(handleAt(b1, [200, 150], v)).toEqual({ handle: null, inside: true });
  });
  it("move by the drag (Shift along the nearer axis) and nudge 5 px (Shift 50, Alt 1)", () => {
    near(cornersOf(moved([one], ["a"], [0, 0], [10, 3], false)[0]!)[0]!, [110, 103]);
    near(cornersOf(moved([one], ["a"], [0, 0], [10, 3], true)[0]!)[0]!, [110, 100]);
    expect(nudge("ArrowLeft", false, false)).toEqual([-5, 0]);
    expect(nudge("ArrowDown", true, false)).toEqual([0, 50]);
    near(nudge("ArrowUp", false, true)!, [0, -1]);
  });
  it("size from a handle, the opposite corner staying; keeping their shape, or from the middle with Ctrl", () => {
    const b = boxOf([one], ["a"], id)!;
    const r = resized([one], ["a"], b, "bottomRight", [400, 250], { keepShape: false, fromMiddle: false }, 1)[0]!;
    // (keeps its shape: a wide one's corner goes by how far it is pulled up or down, as the original's)
    expect(resized([one], ["a"], b, "bottomRight", [400, 200], { keepShape: false, fromMiddle: false }, 1)[0]!.w).toBe(200);
    expect([r.w, r.h]).toEqual([300, 150]);
    near(cornersOf(r)[0]!, [100, 100]);
    const free = resized([{ ...one, keepAspect: false }], ["a"], b, "right", [400, 150], { keepShape: false, fromMiddle: false }, 1)[0]!;
    expect([free.w, free.h]).toEqual([300, 100]);
    const mid = resized([{ ...one, keepAspect: false }], ["a"], b, "right", [400, 150], { keepShape: false, fromMiddle: true }, 1)[0]!;
    expect(mid.w).toBe(400);
    near(cornersOf(mid)[0]!, [0, 100]);
  });
  it("turn round the middle by the pointer's angle (canvast's 15° steps with Shift), slant along a side", () => {
    const b = boxOf([one], ["a"], id)!, c: Pt = [200, 150];
    const r = rotated([one], ["a"], one.m, c, [300, 150], [200, 250], null);
    near(cornersOf(r.refs[0]!)[0]!, [250, 50]);
    // (6° goes back to 0, 11° on to 15°: whole steps of its own angle)
    const s = rotated([one], ["a"], one.m, c, [300, 150], [300, 160.5], 15);
    expect(s.refs[0]!.m.map((v) => Math.round(v * 1e9) / 1e9)).toEqual(one.m);
    const t = rotated([one], ["a"], one.m, c, [300, 150], [300, 170], 15);
    expect(Math.round((Math.atan2(t.refs[0]!.m[1], t.refs[0]!.m[0]) * 180) / Math.PI)).toBe(15);
    const sh = sheared([one], ["a"], one.m, b, "bottom", [200, 200], [250, 200])!;
    // (the top stays; the bottom goes along by 50)
    near(cornersOf(sh.refs[0]!)[0]!, [100, 100]);
    near(cornersOf(sh.refs[0]!)[3]!, [150, 200]);
  });
  it("transform actions round the outline's middle, reset keeps the middle; order among the others", () => {
    const r = transformed([one], ["a"], one.m, "cw").refs[0]!;
    near(cornersOf(r)[0]!, [250, 50]);
    const back = transformed([r], ["a"], r.m, "reset").refs[0]!;
    expect(back.m).toEqual(one.m);
    const three = at(newRef("c", "k", 10, 10, null), 0, 0);
    expect(reordered([one, two, three], ["a"], "front").map((x) => x.id)).toEqual(["b", "c", "a"]);
    expect(reordered([one, two, three], ["c"], "lower").map((x) => x.id)).toEqual(["a", "c", "b"]);
    expect(reordered([one, two, three], ["a"], "raise").map((x) => x.id)).toEqual(["b", "a", "c"]);
  });
  it("are read back checked: only pictures the painting keeps, sizes over 0, a link only with a library picture", () => {
    expect(typeof readRefs([{ key: "x", w: 1, h: 1 }], new Set(["k"]))).toBe("string");
    const r = readRefs([{ ...one, link: true }, { ...two, file: "h1", link: true, opacity: 3 }], new Set(["k"]));
    expect(typeof r).not.toBe("string");
    if (typeof r !== "string") {
      expect(r[0]!.link).toBe(false);
      expect(r[1]!.link).toBe(true);
      expect(r[1]!.opacity).toBe(1);
    }
  });
});
