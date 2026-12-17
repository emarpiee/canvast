import { describe, expect, it } from "vitest";
import { defaultValues, generate, GENERATORS } from "../../src/gen";
import { NODE } from "../../src/doc/path";
import { cornerTowards, dragQuad, guidePoints, handleAt, isView, meet, type Pt, quadOf, type Quad, towards, vanishing, WHOLE } from "../../src/doc/vanish";

const box = quadOf({ minX: 0, minY: 0, maxX: 100, maxY: 100 });
const wall: Quad = [[0, 0], [60, 30], [60, 70], [0, 100]]; // (its top and bottom meet at 100, 50)
const near = (a: Pt | null | undefined, b: Pt, digits = 4): void => { expect(a).toBeTruthy(); a!.forEach((v, i) => expect(v).toBeCloseTo(b[i]!, digits)); };

describe("perspective by hand", () => {
  it("a press takes hold of the nearest corner, side or vanishing point, else of all of it, else of nothing", () => {
    expect([handleAt(box, [2, 3], 9), handleAt(box, [50, 2], 9), handleAt(box, [98, 51], 9), handleAt(box, [30, 60], 9), handleAt(box, [130, 60], 9)]).toEqual([0, 4, 5, WHOLE, -1]);
    expect(handleAt(wall, [101, 50], 9)).toBe(8);
  });
  it("a corner goes where it is dragged, with the one beside it the other way when even; a side takes both its corners", () => {
    expect(dragQuad(box, 1, [100, 0], [100, 20])[1]).toEqual([100, 20]);
    expect(dragQuad(box, 1, [100, 0], [100, 20], true)).toEqual([[0, 0], [100, 20], [100, 80], [0, 100]]);
    expect(dragQuad(box, 0, [0, 0], [20, 0], true)).toEqual([[20, 0], [80, 0], [100, 100], [0, 100]]);
    expect(dragQuad(box, 4, [50, 0], [60, -10]).slice(0, 2)).toEqual([[10, -10], [110, -10]]);
    expect(isView(dragQuad(box, 0, [0, 0], [200, 200])), "folded over").toBe(false);
  });
  it("a vanishing point is dragged: the near side stays and the sides meet at the new place", () => {
    near(vanishing(wall)[0], [100, 50]);
    expect(vanishing(box)).toEqual([null, null]);
    const q = dragQuad(wall, 8, [100, 50], [140, 10]);
    near(vanishing(q)[0], [140, 10]);
    expect([q[0], q[3]]).toEqual([[0, 0], [0, 100]]);
    expect(isView(q)).toBe(true);
  });
  it("a line that nearly points at a vanishing point, or away from it, goes through it; a corner takes both its sides there", () => {
    near(towards([0, 0], [100, 3], [[500, 0]]), [100, 0]);
    near(towards([0, 0], [-100, 3], [[500, 0]]), [-100, 0]);
    expect(towards([0, 0], [100, 30], [[500, 0]])).toBeNull();
    const at = cornerTowards([[0, 0], [61, 31], [60, 70], [0, 100]], 1, [[100, 50], [60, 5000]])!;
    near(meet([0, 0], at, [0, 100], [60, 70]), [100, 50]);
    expect(at[0]).toBeCloseTo(60, 0);
  });
  it("a guide's points are where its own lines meet, whatever its settings, and turned", () => {
    for (const [id, set] of [["perspective", { points: "3" }], ["perspective", { points: "2", horizon: 30, x1: -40, margin: 10 }], ["perspective", { points: "1", x1: 40 }], ["perspective", { points: "2", level: "no", y1: 20, y2: 70 }], ["ground-plane", { x1: 70, horizon: 20 }]] as const) {
      const g = GENERATORS.find((x) => x.id === id)!, v = { ...defaultValues(g), ...set } as ReturnType<typeof defaultValues>;
      const a = id === "perspective" ? 0.4 : 0, spin = ([x, y]: Pt): Pt => [x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a)];
      const subs = generate(g, v, 1, 800, 500).flatMap((s) => s.sub).map((s) => ({ closed: s.closed, n: Array.from({ length: s.n.length / 2 }, (_, i) => spin([s.n[i * 2]!, s.n[i * 2 + 1]!])).flat() }));
      const ends = subs.flatMap((s) => Array.from({ length: s.n.length / NODE }, (_, i): Pt => [s.n[i * NODE]!, s.n[i * NODE + 1]!]));
      const pts = guidePoints(id, v, ends, a);
      expect(pts).toHaveLength(id === "ground-plane" ? 1 : Number(v["points"]));
      for (const p of pts) {
        // (each has many of the guide's lines going through it)
        const through = subs.filter((s) => !s.closed && s.n.length === 2 * NODE).filter((s) => { const a = [s.n[0]!, s.n[1]!], b = [s.n[NODE]!, s.n[NODE + 1]!], l = Math.hypot(b[0]! - a[0]!, b[1]! - a[1]!); return l > 1 && Math.abs((b[0]! - a[0]!) * (p[1] - a[1]!) - (b[1]! - a[1]!) * (p[0] - a[0]!)) / l < 0.05; });
        expect(through.length, `${id} ${JSON.stringify(set)} at ${p}`).toBeGreaterThan(8);
      }
    }
  });
});
