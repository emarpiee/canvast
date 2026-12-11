import { describe, expect, it } from "vitest";
import * as D from "../../src/core/dyadic";
import { TURN } from "../../src/core/angle";
import { planSheetScale } from "../../src/doc/constraints";
import { rotateAbout } from "../../src/doc/edit-ops";
import type { CanvasObject, PathObject } from "../../src/doc/model";
import { newObjectId, pathSubs } from "../../src/doc/model";
import { rectSubs } from "../../src/doc/path";

const O = { x: D.ZERO, y: D.ZERO };
const rect = (x: number, y: number, w: number, h: number, extra: Partial<PathObject> = {}): PathObject => ({ id: newObjectId(), kind: "path", anchor: O, unit: 0, z: 1, opacity: 1, attachmentTargetId: null, sub: rectSubs(x, y, w, h), fill: "#2563eb", stroke: null, width: 2, ...extra });
/** The corners of a path as they are drawn, in world units. */
const corners = (o: CanvasObject): number[][] => pathSubs(o as PathObject).flatMap((s) => Array.from({ length: s.n.length / 6 }, (_, i) => [D.toNumber(o.anchor.x) + s.n[i * 6]! * 2 ** o.unit, D.toNumber(o.anchor.y) + s.n[i * 6 + 1]! * 2 ** o.unit]));

it("Scale contents reaches what is on the sheets on it, however deep, whatever theirs says", () => {
  const sheet = rect(0, 0, 100, 100, { container: { clip: true, scale: true } });
  const inner = rect(10, 10, 50, 50, { container: { clip: true }, parent: sheet.id }), deep = rect(20, 20, 30, 30, { container: { clip: true }, parent: inner.id }), shape = rect(22, 24, 10, 10, { parent: deep.id });
  const got = planSheetScale([sheet, inner, deep, shape], O, 2, 2, false, false);
  expect(corners(got.get(shape.id)!)[0]).toEqual([44, 48]);
  expect(corners(got.get(shape.id)!)[2]).toEqual([64, 68]);
  // without it, the sheet alone grows
  const still = planSheetScale([{ ...sheet, container: { clip: true } }, inner, deep, shape], O, 2, 2, false, false);
  expect(corners(still.get(shape.id)!)[2]).toEqual([32, 34]);
});

describe("a turned sheet resized with Scale contents (B61)", () => {
  // Turned, then stretched along its own sides about its middle: the same as stretched upright, then turned.
  it.each([[1 / 8, 2, 2], [1 / 8, 2, 0.5], [0.3, 1.5, 1]])("turned %f, by %f and %f: what is on it stays where it was on the sheet", (t, kx, ky) => {
    const sheet = rect(0, 0, 100, 60, { container: { clip: true, scale: true } });
    const inner = rect(50, 20, 40, 30, { container: { clip: true, scale: true }, parent: sheet.id });
    const all: CanvasObject[] = [sheet, rect(10, 5, 20, 10, { parent: sheet.id }), rotateAbout(rect(70, 10, 20, 10, { parent: sheet.id }), { x: D.fromNumber(80), y: D.fromNumber(15) }, TURN / 4), inner, rect(55, 25, 10, 5, { parent: inner.id })];
    const mid = { x: D.fromNumber(50), y: D.fromNumber(30) }, turn = Math.round(TURN * t);
    const upright = planSheetScale(all, mid, kx, ky, false, false);
    const turned = planSheetScale(all.map((o) => rotateAbout(o, mid, turn)), mid, kx, ky, false, false);
    for (const o of all) {
      const want = corners(rotateAbout(upright.get(o.id)!, mid, turn)), got = corners(turned.get(o.id)!);
      got.forEach((c, i) => c.forEach((v, j) => expect(v).toBeCloseTo(want[i]![j]!, 6)));
    }
    // (a shape a quarter turn round on the sheet grows with it: 10 wide and 20 high as seen)
    const q = corners(upright.get(all[2]!.id)!), span = (j: number): number => Math.max(...q.map((c) => c[j]!)) - Math.min(...q.map((c) => c[j]!));
    expect(span(0)).toBeCloseTo(10 * kx, 6);
    expect(span(1)).toBeCloseTo(20 * ky, 6);
  });
});
