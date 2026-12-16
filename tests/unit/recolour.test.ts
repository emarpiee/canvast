import { expect, it } from "vitest";
import { cleanBrush, stampsAlong, BRUSH_DEFAULTS } from "../../src/doc/brush";
import { byLight, colourChange } from "../../src/doc/recolour";
import { offsetSubs } from "../../src/app/shape-commands";
import { geometryBounds, rectSubs } from "../../src/doc/path";

it("a drawing in other colours: what is named becomes just that, its shades go with it and stay lighter and darker (GG13)", () => {
  const f = colourChange([["#cc2222", "#2244cc"], ["#888888", "#665544"]]), blue = (c: string): boolean => parseInt(c.slice(5, 7), 16) > parseInt(c.slice(1, 3), 16);
  expect([f("#cc2222"), f("#CC222280"), f("#888888")]).toEqual(["#2244cc", "#2244cc80", "#665544"]);
  const light = f("#e66a6a"), dark = f("#7a1010"), sum = (c: string): number => [1, 3, 5].reduce((n, i) => n + parseInt(c.slice(i, i + 2), 16), 0);
  expect([blue(light), blue(dark)]).toEqual([true, true]);
  expect(sum(light)).toBeGreaterThan(sum("#2244cc"));
  expect(sum(dark)).toBeLessThan(sum("#2244cc"));
  expect(byLight(["#222222", "#eeeeee"], ["#ffddaa", "#113355", "#888800"])).toEqual([["#eeeeee", "#ffddaa"], ["#222222", "#113355"]]);
});

it("a shape is offset all round, in and out, and nothing is left of one offset past its middle (GG12)", () => {
  const box = rectSubs(0, 0, 100, 60), b = (by: number): number[] => { const g = geometryBounds(offsetSubs(box, false, by, "miter")!); return [g.minX, g.minY, g.maxX, g.maxY].map((v) => Math.round(v * 10) / 10 + 0); };
  expect(b(10)).toEqual([-10, -10, 110, 70]);
  expect(b(-10)).toEqual([10, 10, 90, 50]);
  expect(offsetSubs(box, false, -40, "miter")).toBeNull();
});

it("a brush sets itself evenly along a line, the same for the same seed, and what is no brush is refused (GG8)", () => {
  const at = stampsAlong([[0, 0], [100, 0]], 20, BRUSH_DEFAULTS, 1, 100);
  expect(at.map((s) => Math.round(s.x))).toEqual([0, 20, 40, 60, 80, 100]);
  const loose = { ...BRUSH_DEFAULTS, scatter: 50, turn: 90, vary: 50 };
  expect(stampsAlong([[0, 0], [100, 0]], 20, loose, 7, 100)).toEqual(stampsAlong([[0, 0], [100, 0]], 20, loose, 7, 100));
  expect(stampsAlong([[0, 0], [1e6, 0]], 20, loose, 7, 50)).toHaveLength(50);
  expect(cleanBrush({ parts: [] })).toBeNull();
  expect(cleanBrush({ parts: [{ sub: [{ closed: true, n: [0, 0, 0, 0, 0] }], look: {} }] })).toBeNull();
  expect(cleanBrush({ parts: [{ sub: [{ closed: true, n: [0, 0, 0, 0, 0, 0] }], look: { fill: "#fff", id: "x" } }], spacing: 1e9 })).toMatchObject({ spacing: 2000, parts: [{ look: { fill: "#fff" } }] });
});
