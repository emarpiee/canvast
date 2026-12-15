import { describe, expect, it } from "vitest";
import { motifsOf, shapesOf } from "../../src/app/texture-host";
import type { CanvasObject } from "../../src/doc/model";
import { LOOKS, type PlacedCopy, type TexturePaint, type TileType, copyAt, eachCopy, isTextureValid, layoutOf, newTexture, noVary, textureFrom, varyOf, varyPeriod, withLook } from "../../src/doc/texture";
import { mainColour, recoloured } from "../../src/doc/motif-colours";
import { rgbToOklch, parseHex } from "../../src/colour-picker/colour";

const of = (objs: Array<{ id: string; groups?: string[]; parent?: string }>) => ({ get: (id: string) => objs.find((o) => o.id === id) as unknown as CanvasObject | undefined });

const copies = (t: TexturePaint, n: number, fillers = 0, cells: readonly [number, number, number, number] = [0, 15, 0, 15]): { list: PlacedCopy[]; l: ReturnType<typeof layoutOf> } => {
  const l = layoutOf(t, { w: 400, h: 400 }, 1), list: PlacedCopy[] = [];
  eachCopy(t, l, { main: Array.from({ length: varyOf(t).each ? n : 1 }, () => 1), filler: Array.from({ length: fillers }, () => 1) }, cells, (c) => void list.push(c));
  return { list, l };
};
const base = newTexture({ kind: "objects", ids: ["a"] });

describe("patterns of whole motifs", () => {
  it("a group, or a sheet with what is on it, is one motif; loose items are one each; a single group of groups is its groups", () => {
    const doc = of([{ id: "a", groups: ["cat"] }, { id: "b", groups: ["cat"] }, { id: "c" }, { id: "s" }, { id: "d", parent: "s" }]);
    expect(motifsOf(doc, ["a", "b", "c", "s", "d"])).toEqual([["a", "b"], ["c"], ["s", "d"]]);
    expect(motifsOf(doc, ["a", "b"])).toEqual([["a", "b"]]);
    expect(motifsOf(of([{ id: "a", groups: ["all", "cat"] }, { id: "b", groups: ["all", "cat"] }, { id: "c", groups: ["all", "fish"] }]), ["a", "b", "c"])).toEqual([["a", "b"], ["c"]]);
  });

  it("taken apart: each shape of a group or on a sheet is one; the sheet itself is none", () => {
    const objs = [{ id: "a", groups: ["cat"] }, { id: "b", groups: ["cat"] }, { id: "s", kind: "path", container: { clip: true } }, { id: "d", parent: "s" }].map((o) => ({ attachmentTargetId: null, ...o }));
    expect(shapesOf({ ...of(objs), all: () => (objs as unknown as CanvasObject[]).values() as IterableIterator<CanvasObject> }, ["a", "b", "s"])).toEqual(["a", "b", "d"]);
  });

  it("apart: no motif beside itself, on every grid and across the block's edges, the same for the same seed", () => {
    for (const grid of ["rect", "hex-h", "hex-v"] as TileType[]) for (const n of [4, 5, 12]) {
      const v = { ...noVary(7), order: "apart" as const }, at = (i: number, j: number, s: number) => copyAt(v, n, i, j, s, grid).src, P = varyPeriod(v, n);
      let clashes = 0;
      const used = new Set<number>();
      for (let j = 0; j < P; j++) for (let i = 0; i < P; i++) {
        used.add(at(i, j, 0));
        if (grid !== "hex-v" && at(i, j, 0) === at(i + 1, j, 0)) clashes++; // (brick columns: the next one is the other tile's)
        if (grid === "rect" || grid === "hex-v") clashes += Number(at(i, j, 0) === at(i, j + 1, 0));
        if (grid !== "rect") clashes += Number(at(i, j, 0) === at(i, j, 1));
      }
      expect(clashes, `${grid}, ${n} motifs`).toBe(0);
      expect(used.size).toBe(n);
      expect(at(3 + P, 5 - P, 0)).toBe(at(3, 5, 0));
    }
  });

  it("a gap: however much they are turned, sized and moved, copies stay in their own cells", () => {
    const { list, l } = copies({ ...base, spacing: [0.1, 0.1], vary: { ...noVary(3), rotation: 180, size: 0.9, jitter: 0.5, gap: 0.1 } }, 3);
    list.forEach((c, at) => {
      const i = at % 16, j = Math.floor(at / 16), a = (c.rot * Math.PI) / 180, half = (c.k * (Math.abs(Math.cos(a)) * c.w + Math.abs(Math.sin(a)) * c.h)) / 2;
      expect(Math.abs(c.x - (i + 0.5) * l.cw) + half).toBeLessThanOrEqual((l.cw - 0.1 * l.tw) / 2 + 1e-6);
      expect(Math.abs(c.y - (j * l.ch + l.th / 2)) + half).toBeLessThanOrEqual((l.ch - 0.1 * l.th) / 2 + 1e-6);
    });
  });

  it("scattered: none crowds another, no rows to be seen, the same block again after its period, and with a gap none overlaps", () => {
    const t: TexturePaint = { ...base, tile: "scatter", vary: { ...noVary(5), rotation: 180, gap: 0.05 } };
    const { list, l } = copies(t, 4, 0, [-2, 17, -2, 17]);
    const mid = list.filter((c) => c.x > 0 && c.y > 0 && c.x < 16 * l.cw && c.y < 16 * l.ch);
    for (const c of mid) for (const d of list) if (c !== d) expect(Math.hypot(c.x - d.x, c.y - d.y), "round as each is, apart").toBeGreaterThanOrEqual((c.k + d.k) * Math.hypot(c.w, c.h) * 0.5 * 0.999);
    expect(new Set(mid.map((c) => Math.round((c.y / l.ch) * 10) % 10)).size, "at every height").toBe(10);
    const again = copies(t, 4, 0, [14, 33, -2, 17]).list;
    again.forEach((c, i) => expect(c.x - list[i]!.x).toBeCloseTo(16 * l.cw, 3));
  });

  it("mirrored: each tile is its neighbour's mirror image, across and down; a pinwheel turns a quarter each time", () => {
    const at = (tile: TileType) => copies({ ...base, tile }, 1, 0, [0, 1, 0, 1]).list.map((c) => [c.rot, c.flip]);
    expect(at("mirror")).toEqual([[0, false], [0, true], [180, true], [180, false]]);
    expect(at("pinwheel")).toEqual([[0, false], [90, false], [270, false], [180, false]]);
  });

  it("round a middle: rings reach past the corners, a kaleidoscope's halves face each other; fillers lie under the rest, in the gaps", () => {
    const rings = copies({ ...base, tile: "rings", scale: 0.5, filler: { ids: ["b"], size: 0.3 }, vary: noVary() }, 3, 1);
    expect(Math.max(...rings.list.map((c) => Math.hypot(c.x - 200, c.y - 200)))).toBeGreaterThan(Math.hypot(200, 200));
    expect(rings.list.findIndex((c) => !c.filler), "every filler first").toBe(rings.list.filter((c) => c.filler).length);
    const k = copies({ ...base, tile: "kaleidoscope", scale: 0.5, vary: { ...noVary(), rotation: 30, jitter: 0.2 } }, 3).list.slice(1, 13);
    expect(k.filter((c) => c.flip)).toHaveLength(k.length / 2);
    for (const c of k) expect(k.some((d) => d.flip !== c.flip && Math.abs(d.x - 200 + (c.x - 200)) < 1e-6 && Math.abs(d.y - c.y) < 1e-6), "its mirror image is there").toBe(true);
    const grid = copies({ ...base, filler: { ids: ["b"], size: 0.3 } }, 1, 1, [0, 0, 0, 0]);
    expect(grid.list.map((c) => [c.filler, c.x / grid.l.cw, c.y / grid.l.ch, Math.round(c.w)])).toEqual([[true, 1, 1, 30], [false, 0.5, 0.5, 100]]);
  });

  it("fillers lie in the widest gaps of brick rows and columns, or between neighbours; round a middle no motif is beside itself", () => {
    for (const tile of ["hex-v", "hex-h"] as TileType[]) {
      const t = (place?: "between"): TexturePaint => ({ ...base, tile, spacing: [0.35, 0.35], filler: { ids: ["b"], size: 0.3, ...(place ? { place } : {}) } });
      const room = (place?: "between"): number[] => {
        const { list, l } = copies(t(place), 1, 1), main = list.filter((c) => !c.filler);
        return list.filter((c) => c.filler && c.x > 3 * l.cw && c.x < 6 * l.cw && c.y > 3 * l.ch && c.y < 6 * l.ch).map((c) => Math.min(...main.map((m) => Math.hypot(m.x - c.x, m.y - c.y))) / l.tw);
      };
      const wide = room(), near = room("between");
      expect(Math.min(...wide), tile).toBeCloseTo(Math.max(...wide), 6);
      expect(Math.min(...wide), "farther from every motif than halfway between two").toBeGreaterThan(1.2 * Math.min(...near));
    }
    const { list } = copies({ ...base, tile: "rings", scale: 0.5, vary: noVary() }, 6);
    const at = list.map((c) => ({ r: Math.round(Math.hypot(c.x - 200, c.y - 200)), src: c.src }));
    const rings = [...new Set(at.map((c) => c.r))].map((r) => at.filter((c) => c.r === r).map((c) => c.src));
    expect(rings.slice(1).flatMap((ring) => ring.filter((s, i) => s === ring[(i + 1) % ring.length])), "beside itself in a ring").toEqual([]);
    expect(rings[1]!.filter((s) => s === rings[0]![0]), "or against the middle").toEqual([]);
  });

  it("a look with a colour and fillers of its own gives them up for another look; what was chosen stays", () => {
    const garden = withLook(base, "garden");
    expect(garden).toMatchObject({ background: "#f6f0e1", filler: { ids: ["a"], size: 0.3 } });
    const plain = withLook(garden, "wallpaper");
    expect([plain.background, plain.filler]).toEqual([undefined, undefined]);
    expect(withLook({ ...base, background: "#123456" }, "night").background).toBe("#123456");
  });

  it("every ready-made look is a pattern the document accepts, and keeps its colours, fillers and background", () => {
    for (const l of LOOKS) {
      const t = withLook({ ...base, background: "#ffffff", filler: { ids: ["f"], size: 0.2 }, vary: { ...noVary(9), colours: ["#112233"] } }, l.id);
      expect(isTextureValid(t), l.id).toBe(true);
      expect(t).toMatchObject({ background: "#ffffff", filler: { size: 0.2 }, vary: { seed: 9, colours: ["#112233"] } });
    }
  });

  it("another colour: the main one becomes it, its shades follow, outlines, eyes and other colours stay", () => {
    const path = (fill: string | null, w: number, stroke: string | null = null) => ({ id: "x", kind: "path", anchor: {}, unit: 0, z: 0, opacity: 1, attachmentTargetId: null, sub: [{ n: [0, 0, 0, 0, 0, 0, w, w, w, w, w, w], closed: true }], fill, stroke, width: 1 }) as unknown as CanvasObject;
    const cat = [path("#e07020", 100, "#111111"), path("#a04810", 40), path("#ffffff", 20), path("#2040ff", 10)];
    expect(mainColour(cat)).toBe("#e07020");
    const to = recoloured(cat, "#30a46c"), fills = cat.map((o) => (to(o) as { fill: string }).fill);
    expect(fills[0]).toBe("#30a46c");
    expect(fills.slice(2)).toEqual(["#ffffff", "#2040ff"]);
    expect((to(cat[0]!) as { stroke: string }).stroke).toBe("#111111");
    const [was, now] = [rgbToOklch(parseHex("#a04810")!), rgbToOklch(parseHex(fills[1]!)!)];
    expect(Math.abs(now.h - rgbToOklch(parseHex("#30a46c")!).h), "a shade of the new one").toBeLessThan(35);
    expect(now.L - rgbToOklch(parseHex("#30a46c")!).L).toBeCloseTo(was.L - rgbToOklch(parseHex("#e07020")!).L, 1);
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
    // Three motifs or more: never the same side by side, unless told.
    const three = { src: { kind: "objects", ids: ["a", "b", "c"] } };
    expect(make({ ...three, vary: { flip: true } })).toMatchObject({ vary: { each: true, order: "apart", flip: true } });
    expect(make({ ...three, vary: { order: "sequence" } })).toMatchObject({ vary: { order: "sequence" } });
    expect(make({ look: "giftwrap", filler: { ids: ["f"] }, fixed: true })).toMatchObject({ tile: "hex-h", rotation: -30, filler: { ids: ["a", "b"], size: 0.3 }, fixed: true });
    for (const [v, word] of [[{ tile: "brick" }, "tile"], [{ look: "nice" }, "look"], [{ filler: { ids: [] } }, "filler"], [{ vary: { colours: ["red"] } }, "vary.colours"], [{ mode: "fill" }, "mode"], [{ vary: { order: "random" } }, "vary.order"], [{ vary: { size: 4 } }, "vary.size"], [{ colour: 1 }, "colour"], [{ background: "red" }, "background"], [{ scale: 0 }, "scale"]] as const) expect(make(v as Record<string, unknown>)).toEqual(expect.stringContaining(`"${word}"`));
  });
});
