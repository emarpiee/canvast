import { describe, expect, it } from "vitest";
import * as D from "../../src/core/dyadic";
import { freeBeside } from "../../src/app/draw-items";
import { DocumentStore } from "../../src/doc/document-store";
import type { PathObject } from "../../src/doc/model";
import { asOne, outOfOne } from "../../src/doc/one-group";
import { rectSubs } from "../../src/doc/path";
import { alongOf, bendOf, cutTo, finer, gridOf, perspectiveOf, pushOf, skewOf } from "../../src/doc/warp";
import { smudged } from "../../src/assets/smudge";

const rect = (id: string, x: number, extra: Partial<PathObject> = {}): PathObject => ({ id: id.padStart(32, "0"), kind: "path", anchor: { x: D.fromNumber(x), y: D.ZERO }, unit: 0, z: x + 1, opacity: 1, attachmentTargetId: null, sub: rectSubs(0, 0, 10, 10), fill: "#ff0000", stroke: null, width: 1, ...extra });
const box = { minX: 0, minY: 0, maxX: 100, maxY: 50 };

describe("skew, perspective, free room, groups as one", () => {
  it("skew leans about the middle; perspective puts each corner where it is told, and refuses what is no view", () => {
    const lean = skewOf(box, 45, 0);
    expect(lean(50, 25)).toEqual([50, 25]);
    expect(lean(0, 50)[0]).toBeCloseTo(25);
    const to = [[0, 0], [100, 20], [100, 40], [0, 50]], f = perspectiveOf(box, to)!;
    [[0, 0], [100, 0], [100, 50], [0, 50]].forEach(([x, y], i) => f(x!, y!).forEach((v, k) => expect(v).toBeCloseTo(to[i]![k]!)));
    expect(f(50, 25)[0], "farther things are smaller: the middle is past half way").toBeGreaterThan(55);
    expect(perspectiveOf(box, [[0, 0], [100, 50], [100, 0], [0, 50]])).toBeNull();
  });
  it("a bend is an arc, a line is followed, a grid left alone changes nothing, a push fades out at its edge (GG9)", () => {
    const near = (p: readonly number[], q: readonly number[]): void => p.forEach((v, i) => expect(v).toBeCloseTo(q[i]!, 1));
    const arc = bendOf(box, 180);
    near(arc(50, 25), [50, 25]);
    near(arc(0, 25), [50 - 100 / Math.PI, 25 + 100 / Math.PI]);
    near(bendOf(box, 0)(13, 7), [13, 7]);
    near(alongOf(box, [[0, 0], [50, 0], [50, 200]], false)!(100, 25), [50, 50]);
    const even = [0, 25, 50].flatMap((y) => [0, 50, 100].map((x) => [x, y])), moved = even.map((p, i) => (i === 4 ? [60, 35] : p));
    near(gridOf(box, 3, even)(-10, 60), [-10, 60]);
    near(gridOf(box, 3, moved)(50, 25), [60, 35]);
    near(gridOf(box, 3, moved)(0, 0), [0, 0]);
    const push = pushOf([[50, 25], [60, 25]], 20, 1);
    near(push(50, 25), [60, 25]);
    expect(push(50, 50)).toEqual([50, 50]);
    const cut = cutTo(rectSubs(0, 0, 100, 20)[0]!, 25);
    expect([cut.closed, cut.n.length / 6, cutTo(cut, 25)]).toEqual([true, 10, cut]);
  });
  it("a smudge pulls a colour along and clears what the brush did not reach (GG7)", () => {
    const w = 60, h = 20, red = (): Uint8ClampedArray => { const d = new Uint8ClampedArray(w * h * 4); for (let i = 0; i < w * h; i++) d.set(i % w < 30 ? [255, 0, 0, 255] : [0, 0, 255, 255], i * 4); return d; };
    const at = (d: Uint8ClampedArray, x: number, y: number): number[] => [...d.subarray((y * w + x) * 4, (y * w + x) * 4 + 4)];
    const pulled = red(), soft = red();
    expect(smudged(pulled, w, h, [[25, 10], [40, 10]], 6, 1, false)).toBe(true);
    expect(at(pulled, 34, 10)[0], "red is dragged into the blue").toBeGreaterThan(150);
    expect(at(pulled, 34, 1)).toEqual([0, 0, 0, 0]);
    smudged(soft, w, h, [[30, 10], [31, 10], [30, 10]], 8, 1, true);
    expect(at(soft, 30, 10)[0]).toBeGreaterThan(30);
    expect(at(soft, 25, 10)).toEqual([255, 0, 0, 255]);
    expect(smudged(new Uint8ClampedArray(w * h * 4), w, h, [[30, 10]], 6, 1, false)).toBe(false);
  });
  it("a finer line is the same line", () => {
    const s = { closed: false, n: [0, 0, 0, 0, 0, 40, 100, 0, 100, 40, 100, 0] }, four = finer(s, 4).n;
    expect(four).toHaveLength(5 * 6);
    expect([four[12], four[13]]).toEqual([50, 30]);
    expect(finer(rectSubs(0, 0, 10, 10)[0]!, 4).n).toHaveLength(16 * 6);
  });
  it("free room is past everything in the way, on the side asked for, and not beside it when there is none", () => {
    const at = (x: number, y: number, w = 100, h = 100) => ({ minX: x, minY: y, maxX: x + w, maxY: y + h }), by = at(0, 0);
    expect(freeBeside(by, [by], "right", 10, 50, 50)).toEqual({ x: 110, y: 0 });
    expect(freeBeside(by, [by, at(120, 20), at(300, 500)], "right", 10, 50, 50)).toEqual({ x: 230, y: 0 });
    expect(freeBeside(by, [by, at(-130, 0)], "left", 10, 50, 50)).toEqual({ x: -190, y: 0 });
    expect(freeBeside(by, [by, at(0, 300)], "below", 10, 50, 50)).toEqual({ x: 0, y: 110 });
  });
  it("items as one: a sheet with no paint round them, used again; its look stands for theirs", () => {
    const doc = new DocumentStore(), a = rect("a", 0), b = rect("b", 5);
    doc.load([a, b]);
    const one = asOne(doc, [a.id, b.id]);
    if (typeof one === "string") throw new Error(one);
    expect(one.holder).toMatchObject({ fill: null, stroke: null, container: { clip: false, one: true } });
    doc.commit(doc.transaction("x", [one.holder, ...one.kids]));
    expect(asOne(doc, [a.id, b.id])).toMatchObject({ holder: { id: one.holder.id }, kids: [] });
    expect(outOfOne((id) => doc.get(id), [one.holder.id, a.id, b.id])).toEqual([one.holder.id]);
    expect(outOfOne((id) => doc.get(id), [a.id])).toEqual([a.id]);
  });
  it("steps joined are one to undo; steps dropped are gone and not done again; another's are left", () => {
    const doc = new DocumentStore(), was = DocumentStore.actor;
    let who = "";
    DocumentStore.actor = () => who;
    try {
      const put = (id: string, x: number) => doc.commit(doc.transaction(id, [rect(id, x)])), ids = () => [...doc.all()].map((o) => o.id.replace(/^0+/, "")).sort().join("");
      put("a", 0);
      who = "agent";
      const mark = doc.lastTransaction;
      put("b", 1);
      who = "", put("c", 2), (who = "agent");
      put("b", 9), put("d", 3);
      doc.joinSince(mark, "Several changes");
      doc.undo();
      expect(ids()).toBe("ac");
      doc.redo();
      expect(ids()).toBe("abcd");
      const last = doc.lastTransaction;
      put("e", 4), put("f", 5);
      expect(doc.dropSince(last)).toBe(2);
      expect([ids(), doc.canRedo]).toEqual(["abcd", false]);
    } finally {
      DocumentStore.actor = was;
    }
  });
});
