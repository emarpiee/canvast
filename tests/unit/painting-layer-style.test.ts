import { describe, expect, test } from "vitest";
import { readAsl, writeAsl } from "../../src/painting/asl";
import { native, startNativeDab } from "../../src/painting/native-dab";
import { bevelAlphas, bumpmap, cleanStyle, defaultStyle, dilate, hasEffects, satinAlpha, shadowAlpha, strokeAlpha, styleReach } from "../../src/painting/layer-style";

describe("painting layer styles", () => {
  test("a style read from a file or a command keeps what fits and puts defaults for the rest", () => {
    const s = cleanStyle({ on: true, dropShadow: { on: true, distance: 9999, colour: "red", blend: "nope", size: 7.6 }, colorOverlay: { on: true, colour: "#00ff00" } })!;
    expect(s.dropShadow).toMatchObject({ on: true, distance: 500, size: 8, colour: defaultStyle().dropShadow.colour, blend: defaultStyle().dropShadow.blend });
    expect(s.colorOverlay).toMatchObject({ on: true, colour: "#00ff00" });
    expect(cleanStyle("x")).toBeUndefined();
    expect(hasEffects(s)).toBe(true);
    expect(hasEffects({ ...s, on: false })).toBe(false);
    expect(hasEffects(defaultStyle())).toBe(false);
  });
  test("a drop shadow lies away from the light: at 90° with no size it is the shape moved straight down by the distance", () => {
    const w = 9, h = 9, src = new Uint8Array(w * h);
    src[4 * w + 4] = 255;
    const f = { ...defaultStyle().dropShadow, on: true, angle: 90, globalLight: false, distance: 2, spread: 0, size: 0, noise: 0, antiAliased: false, knocksOut: false };
    const a = shadowAlpha("dropShadow", f, 120, src, w, h);
    expect(a[6 * w + 4]).toBeGreaterThan(250); // (the hidden-edge contour keeps 254 of 255)
    expect(a[4 * w + 4]).toBe(0);
    // (its reach pads the layer so a big shadow is not cut at the painting's edge)
    expect(styleReach({ ...defaultStyle(), dropShadow: { ...f, size: 10 } })).toBeGreaterThanOrEqual(12);
  });
});

describe("Satin and Stroke", () => {
  // a 20 × 20 alpha with an opaque square from 5 to 14
  const W = 20, sq = Uint8Array.from({ length: W * W }, (_, i) => (i % W >= 5 && i % W < 15 && Math.floor(i / W) >= 5 && Math.floor(i / W) < 15 ? 255 : 0));
  test("dilate in the compiled code gives the JavaScript's bytes, whole and part reaches", async () => {
    await startNativeDab();
    let seed = 9;
    const rnd = (): number => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
    const w = 97, h = 61, a = new Uint8Array(w * h).map(() => (rnd() < 0.85 ? 0 : rnd() < 0.5 ? 255 : Math.floor(rnd() * 256)));
    for (const r of [0.5, 1, 1.6, 3, 7.3, 20, 70]) {
      native.on = false;
      const js = dilate(a, w, h, r);
      native.on = true;
      const rs = dilate(a, w, h, r);
      expect(rs.filter((v, i) => v !== js[i]).length, `reach ${r}`).toBe(0);
      expect(rs.some((v) => v > 0)).toBe(true);
    }
  });
  test("the original's dilate grows the shape by its radius, the last px fading to nothing", () => {
    const d = dilate(sq, W, W, 3);
    expect([d[10 * W + 4], d[10 * W + 3], d[10 * W + 2]]).toEqual([255, 255, 0]);
    expect(d[10 * W + 10]).toBe(255);
  });
  test("a stroke is a ring outside, inside or across the edge", () => {
    const st = (position: "outside" | "inside" | "center"): Uint8Array => strokeAlpha({ ...defaultStyle().stroke, size: 2, position }, sq, W, W);
    const out = st("outside"), inn = st("inside"), mid = st("center");
    expect([out[10 * W + 4], out[10 * W + 6], out[10 * W + 10]]).toEqual([255, 0, 0]);
    expect([inn[10 * W + 4], inn[10 * W + 5], inn[10 * W + 10]]).toEqual([0, 255, 0]);
    expect(mid[10 * W + 4]! > 0 && mid[10 * W + 5]! > 0 && mid[10 * W + 10] === 0).toBe(true);
  });
  test("Satin is the difference of the blurred shape moved both ways, or its inverse", () => {
    const f = { ...defaultStyle().satin, size: 0, distance: 2, angle: 0 };
    const a = satinAlpha(f, sq, W, W), inv = satinAlpha({ ...f, invert: true }, sq, W, W);
    // (moved 2 px left and right: the middle of the square sees paint both ways, its sides only one)
    expect(a[10 * W + 10]).toBe(0);
    expect(a[10 * W + 5]).toBe(255);
    expect(inv[10 * W + 10]).toBe(255);
  });
  test("new effects are read back from a file", () => {
    const s = cleanStyle({ stroke: { on: true, position: "center", fill: "pattern", size: 999 }, satin: { on: true, invert: true }, gradientOverlay: { on: true, style: "diamond", blend: "behind" } })!;
    expect(s.stroke).toMatchObject({ on: true, position: "center", fill: "pattern", size: 250 });
    expect(s.satin).toMatchObject({ on: true, invert: true, blend: "linear_burn" });
    expect(s.gradientOverlay).toMatchObject({ style: "diamond", blend: "behind" });
    expect(hasEffects(s)).toBe(true);
    expect(styleReach(s)).toBe(127); // (half the 250 px stroke, across the edge)
  });
});

describe("Bevel and Emboss", () => {
  const W = 30, sq = Uint8Array.from({ length: W * W }, (_, i) => (i % W >= 10 && i % W < 20 && Math.floor(i / W) >= 10 && Math.floor(i / W) < 20 ? 255 : 0));
  test("a flat height map is lit evenly (the original's compensation makes it full)", () => {
    const b = bumpmap(new Uint8Array(W * W).fill(90), W, W, 120, 30, 100, false);
    expect(b[15 * W + 15]).toBe(Math.min(255, Math.trunc(Math.trunc(Math.sin(Math.PI / 6) * 255) / Math.sin(Math.PI / 6))));
  });
  test("an inner bevel stays inside the shape, an outer one reaches past it, and light and shadow take opposite sides", () => {
    const f = { ...defaultStyle().bevel, on: true, size: 4 };
    const inner = bevelAlphas(f, 120, sq, W, W, null), outer = bevelAlphas({ ...f, style: "outer" }, 120, sq, W, W, null);
    expect(inner.shadow[15 * W + 7]! + inner.highlight[15 * W + 7]!).toBe(0);
    expect(outer.shadow[15 * W + 8]! + outer.highlight[15 * W + 8]! + outer.shadow[15 * W + 21]! + outer.highlight[15 * W + 21]!).toBeGreaterThan(0);
    const left = inner.highlight[15 * W + 10]! - inner.shadow[15 * W + 10]!, right = inner.highlight[15 * W + 19]! - inner.shadow[15 * W + 19]!;
    expect(Math.sign(left)).toBe(-Math.sign(right));
  });
});

describe("Layer style libraries (.asl)", () => {
  test("styles written are read back with their names and effects; a file that is not one is refused", () => {
    const s = defaultStyle();
    s.dropShadow = { ...s.dropShadow, on: true, colour: "#123456", distance: 12, blend: "color-burn", globalLight: false, angle: 45 };
    s.bevel = { ...s.bevel, on: true, style: "pillow", direction: "down", size: 9, textureDepth: -250 };
    s.stroke = { ...s.stroke, on: true, position: "center", fill: "gradient", size: 5 };
    const b = writeAsl([{ name: "Mine é", style: s }, { name: "Two", style: defaultStyle() }]);
    expect(b.length % 4).toBe(0);
    const r = readAsl(b);
    expect(r.map((x) => x.name)).toEqual(["Mine é", "Two"]);
    expect(r[0]!.style.dropShadow).toEqual(s.dropShadow);
    expect(r[0]!.style.bevel).toEqual(s.bevel);
    expect([r[0]!.style.stroke.position, r[0]!.style.stroke.fill, r[0]!.style.stroke.size]).toEqual(["center", "gradient", 5]);
    expect(r[1]!.style.dropShadow.on).toBe(false);
    expect(() => readAsl(new Uint8Array(10))).toThrow("not a layer style library");
  });
});
