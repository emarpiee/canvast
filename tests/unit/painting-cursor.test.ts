import { describe, expect, test } from "vitest";
import { cursorCss, cursorName, pictureCursor, samplerCursor, viewCursorCss } from "../../src/painting/cursor";
import { CURSOR_PICTURES } from "../../src/painting/cursor-pictures";

/** The picture and the point of a CSS cursor made of one. */
const partsOf = (css: string): { svg: string; hot: [number, number]; otherwise: string } => {
  const m = /^url\("data:image\/svg\+xml;utf8,([^"]*)"\) (\d+) (\d+), (.+)$/.exec(css)!;
  return { svg: decodeURIComponent(m[1]!), hot: [Number(m[2]), Number(m[3])], otherwise: m[4]! };
};
const sizeOf = (svg: string): [number, number] => [Number(/width="([\d.]+)"/.exec(svg)![1]), Number(/height="([\d.]+)"/.exec(svg)![1])];

describe("the painting's cursors, the original's own pictures", () => {
  test("every picture is an SVG at the size the original loads it, with nothing of its editor left", () => {
    for (const [name, svg] of Object.entries(CURSOR_PICTURES)) {
      expect(svg, name).toMatch(/^<svg [^>]*xmlns="http:\/\/www\.w3\.org\/2000\/svg"/);
      expect(svg, name).not.toMatch(/inkscape|sodipodi|<metadata|rdf:/);
      const [w, h] = sizeOf(svg);
      expect([31, 32, 33, 24, 22], name).toContain(w);
      expect([31, 32, 24, 22], name).toContain(h);
    }
  });
  test("held where the original holds each: its own point, else the middle as the original's width / 2", () => {
    expect(partsOf(pictureCursor("tool_freehand_cursor", [2, 2])).hot).toEqual([2, 2]);
    expect(partsOf(pictureCursor("tool_rectangular_selection_cursor_add", [6, 6], "crosshair"))).toMatchObject({ hot: [6, 6], otherwise: "crosshair" });
    expect(partsOf(pictureCursor("cursor-cross")).hot).toEqual([15, 15]);
    expect(partsOf(pictureCursor("zoom_smooth")).hot).toEqual([16, 15]);
    expect(partsOf(pictureCursor("move-tool")).hot).toEqual([12, 12]);
    expect(partsOf(samplerCursor("layer", true))).toMatchObject({ hot: [8, 23] });
    expect(cursorName(samplerCursor("merged", false))).toBe("color-sampler_image_foreground");
    expect(cursorName(samplerCursor("layer", true))).toBe("color-sampler_layer_background");
  });
  test("a turned picture: turned round its middle in a box that holds it, held by that box's middle", () => {
    const flat = partsOf(pictureCursor("shear_cursor", null, "move", 0)), eighth = partsOf(pictureCursor("shear_cursor", null, "move", 45));
    expect(sizeOf(flat.svg)).toEqual([22, 22]);
    // (22 px turned an eighth: 22 × √2 across, rounded up, as the original's turned pixmap)
    expect(sizeOf(eighth.svg)).toEqual([32, 32]);
    expect(eighth.hot).toEqual([16, 16]);
    expect(eighth.svg).toContain("rotate(45)");
    expect(cursorName(pictureCursor("cursor_rotate", null, "grab", -90))).toBe("cursor_rotate@270");
    // (a whole turn is none)
    expect(pictureCursor("shear_cursor", null, "move", 360)).toBe(pictureCursor("shear_cursor", null, "move", 0));
  });
  test("the brush's icons and the view's modes", () => {
    expect(cursorCss("none", "x")).toBe("none");
    expect(cursorCss("arrow", "x")).toBe("default");
    expect(cursorCss("tool", "x")).toBe("x");
    const icons = { circle: "cursor-round", crosshair: "cursor-cross", triangleRight: "cursor-triangle_righthanded", triangleLeft: "cursor-triangle_lefthanded", blackPixel: "cursor-pixel-black", whitePixel: "cursor-pixel-white", eraser: "cursor-eraser" } as const;
    for (const [icon, name] of Object.entries(icons)) expect(cursorName(cursorCss(icon as keyof typeof icons, "x")), icon).toBe(name);
    expect(partsOf(cursorCss("eraser", "x")).hot).toEqual([2, 2]);
    // (the original's pixel cursors: one pixel, in the middle)
    expect(CURSOR_PICTURES["cursor-pixel-black"]).toContain('<rect x="15" y="15" width="1" height="1" fill="#000000"/>');
    expect(viewCursorCss("pan", false)).toBe("grab");
    expect(viewCursorCss("pan", true)).toBe("grabbing");
    expect(cursorName(viewCursorCss("zoomStep", false))).toBe("zoom_discrete");
    expect(cursorName(viewCursorCss("turn", true))).toBe("rotate_smooth");
    expect(cursorName("not-allowed")).toBe("not-allowed");
    expect(cursorName("")).toBe("crosshair");
  });
});
