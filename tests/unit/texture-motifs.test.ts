import { describe, expect, it } from "vitest";
import { motifsOf } from "../../src/app/texture-host";
import type { CanvasObject } from "../../src/doc/model";
import { copyAt, isTextureValid, keptApart, layoutOf, newTexture, noVary, textureFrom, type TileType, varyPeriod } from "../../src/doc/texture";

const of = (objs: Array<{ id: string; groups?: string[]; parent?: string }>) => ({ get: (id: string) => objs.find((o) => o.id === id) as unknown as CanvasObject | undefined });

describe("patterns of whole motifs", () => {
  it("a group, or a sheet with what is on it, is one motif; loose items are one each; a single group of groups is its groups", () => {
    const doc = of([{ id: "a", groups: ["cat"] }, { id: "b", groups: ["cat"] }, { id: "c" }, { id: "s" }, { id: "d", parent: "s" }]);
    expect(motifsOf(doc, ["a", "b", "c", "s", "d"])).toEqual([["a", "b"], ["c"], ["s", "d"]]);
    expect(motifsOf(doc, ["a", "b"])).toEqual([["a", "b"]]);
    expect(motifsOf(of([{ id: "a", groups: ["all", "cat"] }, { id: "b", groups: ["all", "cat"] }, { id: "c", groups: ["all", "fish"] }]), ["a", "b", "c"])).toEqual([["a", "b"], ["c"]]);
  });

  it("apart: no motif beside itself, on every grid and across the block's edges, the same for the same seed", () => {
    for (const grid of ["rect", "hex-h", "hex-v"] as TileType[]) for (const n of [4, 5, 12]) {
      const v = { ...noVary(7), order: "apart" as const }, at = (i: number, j: number, s: number) => copyAt(v, n, i, j, s, grid).src, P = varyPeriod(v, n);
      let clashes = 0;
      const used = new Set<number>();
      for (let j = 0; j < P; j++) for (let i = 0; i < P; i++) {
        used.add(at(i, j, 0));
        if (at(i, j, 0) === at(i + 1, j, 0)) clashes++;
        if (grid === "rect" || grid === "hex-v") clashes += Number(at(i, j, 0) === at(i, j + 1, 0));
        if (grid !== "rect") clashes += Number(at(i, j, 0) === at(i, j, 1));
      }
      expect(clashes, `${grid}, ${n} motifs`).toBe(0);
      expect(used.size).toBe(n);
      expect(at(3 + P, 5 - P, 0)).toBe(at(3, 5, 0));
    }
  });

  it("a gap: however much they are turned, sized and moved, copies stay in their own cells", () => {
    const t = { ...newTexture({ kind: "objects", ids: ["a"] }), spacing: [0.1, 0.1] as const, vary: { ...noVary(3), rotation: 180, size: 0.9, jitter: 0.5, gap: 0.1 } };
    const l = layoutOf(t, { w: 400, h: 400 }, 1);
    for (let i = 0; i < 16; i++) for (let j = 0; j < 16; j++) {
      const c = keptApart(copyAt(t.vary, 1, i, j, 0), t.vary.gap, l, "rect", l.tw, l.th / 2), a = (c.rot * Math.PI) / 180;
      const ex = (c.k * (Math.abs(Math.cos(a)) * l.tw + (Math.abs(Math.sin(a)) * l.th) / 2)) / 2;
      expect(Math.abs(c.dx * l.cw) + ex).toBeLessThanOrEqual((l.cw - 0.1 * l.tw) / 2 + 1e-9);
    }
  });

  it("whole tiles: a whole number of them across and down, the tiles themselves no bigger", () => {
    const t = { ...newTexture({ kind: "objects", ids: ["a"] }), scale: 0.9, whole: true as const };
    const l = layoutOf(t, { w: 1000, h: 600 }, 1);
    expect(l.tw).toBe(225);
    expect(1000 / l.cw).toBeCloseTo(4, 9);
    expect(600 / l.ch).toBeCloseTo(2, 9);
    expect(l.tiles[0]![0]).toBeCloseTo((l.cw - l.tw) / 2, 9);
  });

  it("from what a caller gives: the rest at its usual values, the average worked out, and a wrong value named", () => {
    const src = { kind: "objects", ids: ["g"] };
    const make = (v: Record<string, unknown>) => textureFrom({ type: "texture", src, ...v }, () => ["a", "b"], () => "#123456");
    const t = make({ tile: "hex-v", vary: { order: "apart", gap: 0.2 }, background: "#ffeecc" });
    expect(t).toMatchObject({ src: { kind: "objects", ids: ["a", "b"] }, tile: "hex-v", avg: "#123456", scale: 1, vary: { each: true, order: "apart", seed: 1 } });
    expect(isTextureValid(t)).toBe(true);
    for (const [v, word] of [[{ tile: "brick" }, "tile"], [{ mode: "fit" }, "mode"], [{ vary: { order: "random" } }, "vary.order"], [{ vary: { size: 4 } }, "vary.size"], [{ colour: 1 }, "colour"], [{ background: "red" }, "background"], [{ scale: 0 }, "scale"]] as const) expect(make(v as Record<string, unknown>)).toEqual(expect.stringContaining(`"${word}"`));
  });
});
