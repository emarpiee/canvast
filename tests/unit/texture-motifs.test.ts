import { describe, expect, it } from "vitest";
import { motifsOf, shapesOf } from "../../src/app/texture-host";
import type { CanvasObject } from "../../src/doc/model";
import { LOOKS, type MotifIds, type PlacedCopy, type TexturePaint, type TileType, cellsOver, copyAt, eachCopy, isTextureValid, layoutOf, newTexture, noVary, showsItself, smallestRepeat, textureFrom, turnOf, varyOf, varyPeriod, withLook } from "../../src/doc/texture";
import { mainColour, recoloured } from "../../src/doc/motif-colours";
import { rgbToOklch, parseHex } from "../../src/colour-picker/colour";
import { placesAlong } from "../../src/doc/edge-places";
import { rectSubs } from "../../src/doc/path";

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
    expect(motifsOf(doc, { ids: ["a", "b", "c", "s", "d"] })).toEqual([["a", "b"], ["c"], ["s", "d"]]);
    expect(motifsOf(doc, { ids: ["a", "b"] })).toEqual([["a", "b"]]);
    expect(motifsOf(of([{ id: "a", groups: ["all", "cat"] }, { id: "b", groups: ["all", "cat"] }, { id: "c", groups: ["all", "fish"] }]), { ids: ["a", "b", "c"] })).toEqual([["a", "b"], ["c"]]);
    // loose items beside a group, all in one group round them: each is still one, never joined into a row of dots (CC1)
    expect(motifsOf(of([{ id: "star", groups: ["all"] }, { id: "p1", groups: ["all", "paw"] }, { id: "p2", groups: ["all", "paw"] }, { id: "ring", groups: ["all"] }]), { ids: ["star", "p1", "p2", "ring"] })).toEqual([["star"], ["p1", "p2"], ["ring"]]);
  });

  it("each id that is asked for is one motif, whatever groups it is in and however deep, as a source and as a filler (CC1)", () => {
    // (two groups round all of them; "cat" is made of groups itself, and holds "eye", asked for beside it)
    const groups: Record<string, string[]> = { cat: ["c1", "c2", "e1"], eye: ["e1"], fish: ["f1", "f2"], star: ["star"], ring: ["ring"] };
    const doc = of([{ id: "c1", groups: ["block", "animals", "cat", "head"] }, { id: "c2", groups: ["block", "animals", "cat"] }, { id: "e1", groups: ["block", "animals", "cat", "eye"] }, { id: "f1", groups: ["block", "animals", "fish"] }, { id: "f2", groups: ["block", "animals", "fish"] }, { id: "star", groups: ["block", "animals"] }, { id: "ring", groups: ["block", "animals"] }]);
    const t = textureFrom({ type: "texture", src: { kind: "objects", ids: ["cat", "fish"] }, filler: { ids: ["star", "fish", "ring"] }, vary: { cells: [["cat", "fish"]] } }, (ids) => ids.flatMap((i) => groups[i]!), () => "#123456");
    if (typeof t === "string") throw new Error(t);
    expect(isTextureValid(t)).toBe(true);
    expect(motifsOf(doc, t.src as MotifIds)).toEqual([["c1", "c2", "e1"], ["f1", "f2"]]);
    expect(motifsOf(doc, t.filler!)).toEqual([["star"], ["f1", "f2"], ["ring"]]);
    const inside = textureFrom({ type: "texture", src: { kind: "objects", ids: ["eye", "cat"] } }, (ids) => ids.flatMap((i) => groups[i]!), () => "#123456");
    expect(motifsOf(doc, (inside as TexturePaint).src as MotifIds), "an item of two is the first one's").toEqual([["e1"], ["c1", "c2"]]);
    expect(isTextureValid({ ...t, src: { ...t.src, motifs: [1] } })).toBe(false);
  });

  it("cells name the motif of each place, in rows and columns as they are seen, and repeat as a block; an empty one stays empty", () => {
    const at = (tile: TileType, cells: number[][]) => { const v = { ...noVary(), cells: cells.map((r) => r.map(String)) }; return (i: number, j: number, s = 0) => copyAt(v, 4, i, j, s, tile, varyPeriod(v, 4, tile), cells).src; };
    const grid = at("rect", [[0, 1, 2], [3, -1, 0]]);
    expect([0, 1, 2, 3].map((i) => grid(i, 0))).toEqual([0, 1, 2, 0]);
    expect([0, 1, 2].map((i) => grid(i, 3))).toEqual([3, -1, 0]);
    // (half-drop: the columns are the two of each layout cell in turn; brick rows: so are the rows)
    const drop = at("hex-v", [[0, 1, 2]]), brick = at("hex-h", [[0], [1], [2]]);
    expect([drop(0, 0, 0), drop(0, 0, 1), drop(1, 0, 0), drop(1, 0, 1)]).toEqual([0, 1, 2, 0]);
    expect([brick(0, 0, 0), brick(0, 0, 1), brick(0, 1, 0), brick(0, 1, 1)]).toEqual([0, 1, 2, 0]);
    const make = (cells: unknown, tile = "hex-v") => textureFrom({ type: "texture", src: { kind: "objects", ids: ["a", "b"] }, tile, vary: { cells } }, (ids) => ids, () => "#123456");
    expect(make([["a", "b"], ["b", null]])).toMatchObject({ vary: { each: true, cells: [["a", "b"], ["b", null]] } });
    expect(make([["a", "z"]])).toContain("not among src");
    expect(make([["a", "b"], ["a"]])).toContain("vary.cells");
    expect(make([["a"]], "rings")).toContain("vary.cells");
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
    // Its motifs are always seen on it: white daisies not on cream, black ones not on night blue; another look takes that colour away too.
    const daisies = withLook(base, "garden", ["#ffffff"]);
    expect(daisies.background).toBe("#7d9b76");
    expect(withLook(base, "night", ["#101010"]).background).not.toBe("#1f2a44");
    expect(withLook(daisies, "fabric").background).toBeUndefined();
  });

  it("how often each comes: as many of each as its number says, still apart where it can be, none of what is left out", () => {
    expect(turnOf(3, [3, 1, 0]).filter((s) => s === 0)).toHaveLength(3);
    expect(turnOf(2, [2, 2]), "the same for all: as without").toEqual([0, 1]);
    const t: TexturePaint = { ...base, vary: { ...noVary(2), order: "apart" } }, l = layoutOf(t, { w: 400, h: 400 }, 1), at = new Map<string, number>();
    eachCopy(t, l, { main: [1, 1, 1, 1], filler: [], weights: [4, 2, 2, 0] }, [0, 15, 0, 15], (c) => void at.set(`${Math.floor(c.x / l.cw)},${Math.floor(c.y / l.ch)}`, c.src));
    const n = [0, 1, 2, 3].map((s) => [...at.values()].filter((x) => x === s).length);
    expect(n).toEqual([128, 64, 64, 0]);
    let beside = 0;
    for (const [k, s] of at) { const [x, y] = k.split(",").map(Number); beside += Number(at.get(`${x! + 1},${y}`) === s) + Number(at.get(`${x},${y! + 1}`) === s); }
    expect(beside / 480, "at random more than a third would be, half of them being one motif").toBeLessThan(0.1);
  });

  it("as drawn: the motifs keep how big they are beside each other", () => {
    const l = layoutOf(base, { w: 400, h: 400 }, 1), w: number[] = [];
    eachCopy({ ...base, vary: noVary() }, l, { main: [1, 1], filler: [], rel: [1, 0.25] }, [0, 1, 0, 0], (c) => void w.push(c.w));
    expect(w).toEqual([100, 25]);
  });

  it("the smallest repeat: what comes round after a few motifs is a tile of those few, fillers and all, or of as many as asked for", () => {
    const of = (t: TexturePaint, n: number, f = 0) => { const v = varyOf(t), l = layoutOf(t, { w: 400, h: 400 }, 1), s = { main: Array.from({ length: n }, () => 1), filler: Array.from({ length: f }, () => 1) }; return smallestRepeat(t, l, s, varyPeriod(v, n, t.tile, f)); };
    const apart = { ...noVary(), order: "apart" as const };
    expect(of({ ...base, tile: "hex-v", vary: apart, filler: { ids: ["f"], size: 0.3 } }, 3, 2), "not the 18 by 18 its copies are kept for").toEqual([2, 6]);
    expect(of({ ...base, vary: noVary() }, 3)).toEqual([3, 3]);
    expect(of({ ...base, vary: { ...apart, repeat: 4, rotation: 20 } }, 6)).toEqual([4, 4]);
    expect(of({ ...base, vary: { ...noVary(), rotation: 20 } }, 1)).toEqual([16, 16]);
  });

  it("towards one side: smaller, paler and fewer, whichever way the pattern is turned", () => {
    const t: TexturePaint = { ...base, scale: 0.4, rotation: 30, across: { angle: 0, size: 0.8, skip: 0, fade: 0.5 } }, l = layoutOf(t, { w: 400, h: 200 }, 1), [mx, my, r] = [l.mid![0], l.mid![1], l.reach!];
    const all = (x: TexturePaint): Array<{ x: number; k: number; alpha: number }> => {
      const out: Array<{ x: number; k: number; alpha: number }> = [], a = Math.PI / 6;
      eachCopy(x, layoutOf(x, { w: 400, h: 200 }, 1), { main: [1], filler: [] }, cellsOver(l, mx - r, my - r, mx + r, my + r, 0), (c) => void out.push({ x: (c.x + l.ox) * Math.cos(a) - (c.y + l.oy) * Math.sin(a), k: c.k, alpha: c.alpha ?? 1 }));
      return out.sort((p, q) => p.x - q.x);
    };
    const list = all(t);
    expect(list[0]).toMatchObject({ k: 1, alpha: 1 });
    expect(list.at(-1)!.k).toBeCloseTo(0.2, 6);
    expect(list.at(-1)!.alpha).toBeCloseTo(0.5, 6);
    expect(list.every((c, i) => i === 0 || c.k <= list[i - 1]!.k + 1e-9)).toBe(true);
    const few = all({ ...t, across: { angle: 0, size: 0, skip: 1, fade: 0 } });
    expect(few.filter((c) => c.x < -100).length).toBeGreaterThan(3 * few.filter((c) => c.x > 100).length);
  });

  it("along an edge: a whole number of them all round just inside it, their tops out; in a row of each motif, stripes", () => {
    const p = placesAlong(rectSubs(0, 0, 400, 200), 40, 20, 0, 6000)!.filter((_, i) => i % 2 === 0);
    expect(p).toHaveLength(26);
    for (const [x, y] of p) expect(Math.min(x, 400 - x, y, 200 - y)).toBeCloseTo(20, 1);
    expect(p.find(([x, y]) => Math.abs(y - 20) < 1 && x > 100)![2], "up, on the top side").toBeCloseTo(0, 6);
    expect(Math.abs(p.find(([x, y]) => Math.abs(y - 180) < 1 && x > 100 && x < 300)![2]), "down, on the bottom one").toBeCloseTo(180, 6);
    expect(placesAlong(rectSubs(0, 0, 400, 200), 0.1, 20, 0, 6000), "too many to draw").toBeNull();
    const rows = copies({ ...base, tile: "stripes", vary: noVary() }, 3, 0, [0, 3, 0, 5]).list.map((c) => c.src);
    expect(rows).toEqual([0, 1, 2, 0, 1, 2].flatMap((s) => [s, s, s, s]));
  });

  it("a shape is never made of itself: not of the sheet it is on, nor of what is filled with it", () => {
    const fill = (id: string) => ({ ...base, src: { kind: "objects" as const, ids: [id] } });
    const objs: Record<string, unknown> = { a: { id: "a", kind: "path", parent: "s", fill: null, stroke: null }, b: { id: "b", kind: "path", fill: null, stroke: fill("a") }, s: { id: "s", kind: "path", fill: null, stroke: null }, c: { id: "c", kind: "path", fill: "#ffffff", stroke: null } };
    const of = (from: string) => showsItself((id) => objs[id] as CanvasObject | undefined, fill(from), ["a"]);
    expect([of("a"), of("s"), of("b"), of("c")]).toEqual([true, true, true, false]);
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
    expect(make({ across: { size: 0.5 }, vary: { weights: { g: 3 }, sizes: "same" } })).toMatchObject({ across: { angle: 0, size: 0.5, skip: 0, fade: 0 }, vary: { weights: { a: 3 } } });
    for (const [v, word] of [[{ tile: "brick" }, "tile"], [{ look: "nice" }, "look"], [{ filler: { ids: [] } }, "filler"], [{ vary: { colours: ["red"] } }, "vary.colours"], [{ mode: "fill" }, "mode"], [{ vary: { order: "random" } }, "vary.order"], [{ vary: { size: 4 } }, "vary.size"], [{ colour: 1 }, "colour"], [{ background: "red" }, "background"], [{ scale: 0 }, "scale"], [{ across: { size: 2 } }, "across"], [{ vary: { weights: { g: 1.5 } } }, "vary.weights"], [{ vary: { sizes: "big" } }, "vary.sizes"]] as const) expect(make(v as Record<string, unknown>)).toEqual(expect.stringContaining(`"${word}"`));
  });
});
