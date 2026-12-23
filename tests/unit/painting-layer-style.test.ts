import { describe, expect, test } from "vitest";
import { cleanStyle, defaultStyle, hasEffects, shadowAlpha, styleReach } from "../../src/painting/layer-style";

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
