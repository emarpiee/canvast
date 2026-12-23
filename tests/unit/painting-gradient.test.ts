import { describe, expect, it } from "vitest";
import { BUILTIN_GRADIENTS, bake, cacheGradient, colourAt, maskRings, mix, paintGradient, readGgr, repeatValue, shapeValue, shapedValue, splitDisjoint, type Rgba } from "../../src/painting/gradient";

const red: Rgba = [1, 0, 0, 1], blue: Rgba = [0, 0, 1, 1];

describe("gradients", () => {
  it("mixes colours by their alpha, so a transparent end keeps the other's colour", () => {
    const half = mix(red, [0, 0, 0, 0], 0.5);
    expect(half.slice(0, 3)).toEqual([1, 0, 0]);
    expect(half[3]).toBeCloseTo(0.5, 4);
    const m = mix(red, blue, 0.25);
    expect(m[0]).toBeCloseTo(0.75, 3);
    expect(m[2]).toBeCloseTo(0.25, 3);
  });
  it("puts in the foreground and background colours", () => {
    const g = bake(BUILTIN_GRADIENTS[0]!, red, blue);
    expect(colourAt(g, 0)).toEqual(red);
    expect(colourAt(g, 1)).toEqual(blue);
    const t = bake(BUILTIN_GRADIENTS[1]!, red, blue);
    expect(colourAt(t, 1)![3]).toBe(0);
    expect(colourAt(t, 0.5)![0]).toBeCloseTo(1, 6);
  });
  it("reads a GIMP gradient, its segments and their interpolations", () => {
    const g = readGgr("GIMP Gradient\nName: Test\n2\n0 0.25 0.5 1 0 0 1 0 0 1 1 0 0\n0.5 0.75 1 0 0 1 1 0 1 0 1 0 0 1 0\n")!;
    expect(g.name).toBe("Test");
    expect(colourAt(g, 0.25)![0]).toBeCloseTo(0.5, 2);
    const baked = bake(g, red, blue);
    expect(colourAt(baked, 1)).toEqual([0, 1, 0, 1]);
    expect(colourAt(baked, 0.5)![2]).toBeCloseTo(1, 2); // (the second segment starts with the foreground... here its own blue)
    expect(readGgr("not a gradient")).toBeNull();
  });
  it("places each pixel along the gradient, for each shape", () => {
    const lin = shapeValue("linear", [0, 0], [10, 0]);
    expect(lin(5, 3)).toBeCloseTo(0.5, 9);
    expect(shapeValue("bilinear", [0, 0], [10, 0])(-5, 0)).toBeCloseTo(0.5, 9);
    expect(shapeValue("radial", [0, 0], [10, 0])(0, 5)).toBeCloseTo(0.5, 9);
    expect(shapeValue("square", [0, 0], [10, 0])(5, 2)).toBeCloseTo(0.5, 9);
    expect(shapeValue("conical", [0, 0], [10, 0])(0, 10)).toBeCloseTo(0.25, 9);
    expect(shapeValue("conicalSymmetric", [0, 0], [10, 0])(-10, 0.0001)).toBeCloseTo(1, 3);
    expect(shapeValue("spiral", [0, 0], [10, 0])(10, 0)).toBeCloseTo(1, 9);
  });
  it("repeats as the original does", () => {
    expect(repeatValue("none", false)(1.5)).toBe(1);
    expect(repeatValue("forwards", false)(1.25)).toBeCloseTo(0.25, 9);
    expect(repeatValue("forwards", false)(-0.25)).toBeCloseTo(0.75, 9);
    expect(repeatValue("alternate", false)(1.25)).toBeCloseTo(0.75, 9);
  });
  it("keeps its colours in as many steps as the painted box is wide", () => {
    const c = cacheGradient(bake(BUILTIN_GRADIENTS[0]!, red, blue), 3);
    expect([...c.subarray(4, 8)].map((v) => Math.round(v * 100) / 100)).toEqual([0.5, 0, 0.5, 1]);
  });
  it("paints a linear gradient, reversed, and dithered", () => {
    const g = bake(BUILTIN_GRADIENTS[0]!, [0, 0, 0, 1], [1, 1, 1, 1]);
    const o = { shape: "linear" as const, repeat: "none" as const, antiAlias: 0, reverse: false, dither: false };
    const px = paintGradient(g, o, [0, 0], [100, 0], { x0: 0, y0: 0, x1: 101, y1: 1 });
    expect(px[0]).toBe(0);
    expect(px[50 * 4]).toBeGreaterThan(120);
    expect(px[50 * 4]).toBeLessThan(135);
    expect(px[100 * 4]).toBe(255);
    const rev = paintGradient(g, { ...o, reverse: true }, [0, 0], [100, 0], { x0: 0, y0: 0, x1: 101, y1: 1 });
    expect(rev[0]).toBe(255);
    const v = 128.5 / 255, flat = bake(BUILTIN_GRADIENTS[0]!, [v, v, v, 1], [v, v, v, 1]);
    const d = paintGradient(flat, { ...o, dither: true }, [0, 0], [10, 0], { x0: 0, y0: 0, x1: 8, y1: 8 });
    expect(new Set([...d].filter((_, i) => i % 4 === 0)).size).toBeGreaterThan(1);
  });
  it("traces a selection's outline along its pixels, its parts apart", () => {
    const w = 10, h = 6, a = new Uint8Array(w * h);
    for (let y = 1; y < 4; y++) for (let x = 1; x < 4; x++) a[y * w + x] = 255;
    a[2 * w + 7] = 255;
    const rings = maskRings(a, w, h);
    expect(rings.length).toBe(2);
    expect(rings.map((r) => r.length).sort()).toEqual([4, 4]);
    expect(splitDisjoint(rings).length).toBe(2);
  });
  it("makes the shaped gradient 0 at the outline and 1 deep inside", () => {
    const s = shapedValue([[[0, 0], [100, 0], [100, 100], [0, 100]]]);
    expect(s.value(50, 50)).toBeGreaterThan(0.9);
    expect(s.value(50, 50)).toBeLessThan(1.1);
    expect(s.value(1, 50)).toBeLessThan(0.2);
  });
});
