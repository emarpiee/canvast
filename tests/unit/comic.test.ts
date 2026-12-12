import { describe, expect, it } from "vitest";
import { area2, validComicStyle, guttersOf, gutterAt, insidePoly, layoutPanels, mergePanels, moveCorner, moveGutter, splitPanel, turnGutter, widenGutters } from "../../src/doc/comic";
import type { Pt } from "../../src/doc/comic";

const box = (x: number, y: number, w: number, h: number): Pt[] => [[x, y], [x + w, y], [x + w, y + h], [x, y + h]];
const r = (v: number): number => Math.round(v * 1e6) / 1e6; // (a cut's corners are where lines meet: a few bits off)
const bounds = (p: readonly Pt[]) => ({ minX: r(Math.min(...p.map((q) => q[0]))), maxX: r(Math.max(...p.map((q) => q[0]))), minY: r(Math.min(...p.map((q) => q[1]))), maxY: r(Math.max(...p.map((q) => q[1]))) });

describe("comic page panels (ADR 0206)", () => {
  it("a cut across a panel makes two, the gutter between them, each the panel's turn; a cut that misses or leaves a sliver makes none", () => {
    const [a, b] = splitPanel(box(0, 0, 100, 60), [50, -10], [50, 70], 10, 1)!;
    expect(bounds(a).minX === 55 || bounds(b).minX === 55).toBe(true);
    const left = bounds(a).maxX === 45 ? a : b, right = left === a ? b : a;
    expect(bounds(left)).toEqual({ minX: 0, maxX: 45, minY: 0, maxY: 60 });
    expect(bounds(right)).toEqual({ minX: 55, maxX: 100, minY: 0, maxY: 60 });
    expect(Math.sign(area2(left))).toBe(Math.sign(area2(box(0, 0, 1, 1))));
    expect(splitPanel(box(0, 0, 100, 60), [200, 0], [200, 60], 10, 1)).toBeNull();
    expect(splitPanel(box(0, 0, 100, 60), [1, 0], [1, 60], 0, 10), "a sliver 1 wide").toBeNull();
    // slanted: both parts keep the line's lean
    expect(splitPanel(box(0, 0, 100, 60), [40, 0], [60, 60], 4, 1)).not.toBeNull();
  });

  it("a gutter is found between facing edges, with every panel along it (one above, two below), and moved as one", () => {
    const panels = [box(0, 0, 100, 40), box(0, 50, 45, 50), box(55, 50, 45, 50)];
    const g = gutterAt(panels, [70, 45], 20)!;
    expect(g.width).toBeCloseTo(10);
    expect(g.a.length + g.b.length).toBe(3);
    const moved = moveGutter(panels, g, g.ny > 0 ? 10 : -10, 1)!;
    expect(bounds(moved[0]!).maxY).toBe(50);
    expect(bounds(moved[1]!).minY).toBe(60);
    expect(bounds(moved[2]!).minY).toBe(60);
    // the vertical gutter below: only the two lower panels
    const v = gutterAt(panels, [50, 80], 20)!;
    expect(v.a.length + v.b.length).toBe(2);
    expect(gutterAt(panels, [20, 20], 20), "inside a panel: no gutter").toBeNull();
    // too far: a panel would vanish
    expect(moveGutter(panels, g, g.ny > 0 ? 200 : -200, 1)).toBeNull();
  });

  it("a slanted gutter moved past a corner cuts its panels again instead of stopping: one gains the corner, the other loses it (B49)", () => {
    const panels: Pt[][] = [[[0, 0], [60, 0], [40, 100], [0, 100]], [[70, 0], [100, 0], [100, 100], [50, 100]]];
    const g = gutterAt(panels, [55, 50], 20)!;
    const moved = moveGutter(panels, g, g.nx > 0 ? 45 : -45, 1)!;
    expect(moved, "past the top right corner: cut again").not.toBeNull();
    expect(moved.map((p) => p.length).sort()).toEqual([3, 5]);
    const grown = moved.find((p) => p.length === 5)!;
    expect(grown.some((q) => Math.hypot(q[0] - 100, q[1]) < 1e-6), "the panel that grew takes the page's corner").toBe(true);
    expect(Math.sign(area2(grown))).toBe(Math.sign(area2(panels[0]!)));
    // further, until the panel on the other side would vanish: refused
    expect(moveGutter(panels, g, g.nx > 0 ? 80 : -80, 1)).toBeNull();
  });

  it("two panels merge into the outline round both; gutters widen by half on each side; a layout fills the page inside its margin", () => {
    const m = mergePanels(box(0, 0, 45, 60), box(55, 0, 45, 60));
    expect(bounds(m)).toEqual({ minX: 0, maxX: 100, minY: 0, maxY: 60 });
    expect(insidePoly(m, [50, 30])).toBe(true);
    const wide = widenGutters([box(0, 0, 45, 60), box(55, 0, 45, 60)], 10, 6, 1)!;
    expect(bounds(wide[0]!).maxX).toBe(42);
    expect(bounds(wide[1]!).minX).toBe(58);
    expect(bounds(wide[0]!).minX, "the page's edge stays").toBe(0);
    const l = layoutPanels(200, 300, 10, 6, [[1], [1, 1]]);
    expect(l).toHaveLength(3);
    expect(bounds(l[0]!)).toEqual({ minX: 10, maxX: 190, minY: 10, maxY: 147 });
    expect(bounds(l[2]!).maxX).toBe(190);
  });

  it("a page's gutters are listed once each with their ends; a gutter turns about one end to any angle, the panels on both sides following; a corner moves while the panel stays convex", () => {
    const p = layoutPanels(200, 300, 10, 6, [[1, 1], [1, 1, 1]]);
    const gs = guttersOf(p, 12);
    expect(gs).toHaveLength(4);
    const h = gs.find((g) => g.a.length + g.b.length === 5)!;
    expect(h.ends.map((e) => e.map(r))).toContainEqual([10, 150]);
    const turned = turnGutter(p, h, h.ends[0], [h.ends[1][0], h.ends[1][1] + 30], 2)!;
    expect(turned).not.toBeNull();
    // the gutter keeps its width all along: the panel above's lower edge and the panel below's upper edge stay 6 apart, slanted
    const above = turned[0]!, below = turned[2]!;
    expect(r(Math.abs(above[3]![1] - above[2]![1]))).toBeGreaterThan(5);
    expect(Math.min(...below.map((q) => q[1])) - Math.max(...above.map((q) => q[1]))).toBeLessThan(6.5);
    expect(turnGutter(p, h, h.ends[0], [h.ends[1][0], h.ends[1][1] + 400], 2), "turned past a panel: refused").toBeNull();
    expect(moveCorner(p[0]!, 2, [80, 160], 2)).not.toBeNull();
    expect(moveCorner(p[0]!, 2, [10, 10], 2), "folded").toBeNull();
  });

  it("a comic page style is checked before it is used: a page's ratio, panels of 3 to 64 corners, a gutter and a border; anything else is refused", () => {
    const ok = { ratio: 0.7, panels: [[[0, 0], [1, 0], [1, 0.5]]], gutter: 14, border: 4, stroke: "#000000" };
    expect(validComicStyle(ok)).toEqual(ok);
    expect(validComicStyle({ ...ok, ratio: 0 })).toBeNull();
    expect(validComicStyle({ ...ok, panels: [] })).toBeNull();
    expect(validComicStyle({ ...ok, panels: [[[0, 0], [1, 0]]] }), "two corners: no panel").toBeNull();
    expect(validComicStyle({ ...ok, stroke: 5 })).toBeNull();
    expect(validComicStyle(null)).toBeNull();
  });
});
