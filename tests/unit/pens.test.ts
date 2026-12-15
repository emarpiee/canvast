import { describe, expect, it } from "vitest";
import * as D from "../../src/core/dyadic";
import { penChanged, withPen } from "../../src/doc/pen-edit";
import { erased } from "../../src/doc/pen-edit";
import { scaleAbout } from "../../src/doc/edit-ops";
import { deserializeObject, localBounds, newObjectId, serializeObject, type StrokeObject } from "../../src/doc/model";
import { geometryBounds } from "../../src/doc/path";
import { PEN_KINDS, penShape } from "../../src/doc/pen-line";
import { type PenKind, type RawStroke, strokeOf } from "../../src/interaction/pens";

const line = (n: number, at: (i: number) => [number, number]): number[] => Array.from({ length: n }, (_, i) => at(i)).flat();
const wave = (n = 60): RawStroke => ({ points: line(n, (i) => [i * 4, 20 * Math.sin(i / 6)]), width: 10 });
const stroke = (kind: PenKind, s: RawStroke): StrokeObject => ({ id: newObjectId(), kind: "stroke", anchor: { x: D.ZERO, y: D.ZERO }, unit: 0, z: 1, attachmentTargetId: null, color: "#112233", ...strokeOf(kind, s)! });
/** How high the shape is at `x` (its nodes near there). */
const high = (o: StrokeObject, x: number, near = 4): number => {
  const ys = penShape(o)!.sub.flatMap((s) => s.n.flatMap((v, i) => (i % 6 === 0 && Math.abs(v - x) <= near ? [s.n[i + 1]!] : [])));
  return Math.max(...ys) - Math.min(...ys);
};
const flat = (n = 60): RawStroke => ({ points: line(n, (i) => [i * 4, 0]), width: 10 });

describe("pens (ADR 0037): one stroke is one item, whatever the pen", () => {
  it("the fine pen is the plain line, as it always was; every other pen keeps what it is", () => {
    const s = wave();
    expect(strokeOf("fine", s)).toEqual({ points: s.points, width: 10, opacity: 1 });
    expect(strokeOf("fine", { points: [], width: 4 })).toBeNull();
    for (const k of PEN_KINDS) if (k !== "fine") expect(strokeOf(k, s)!.pen).toMatchObject({ kind: k });
    expect(penShape(stroke("fine", s))).toBeNull();
    expect(penShape(stroke("marker", s)), "an even line needs no shape").toBeNull();
  });

  it("a stroke is as wide as asked: no pen goes past it by more than a rough edge", () => {
    for (const k of PEN_KINDS) {
      const b = localBounds(stroke(k, flat()));
      expect(b.maxY - b.minY, k).toBeLessThanOrEqual(10 * (k === "crayon" ? 1.45 : 1.3));
      expect(b.maxY - b.minY, k).toBeGreaterThan(10 * 0.6);
    }
  });

  it("ink is one smooth outline: thick across its nib, thin along it, the width never jumping, past a corner either", () => {
    const along = stroke("ink", { points: line(40, (i) => [i * 4, i * 4]), width: 10 }), across = stroke("ink", { points: line(40, (i) => [i * 4, -i * 4]), width: 10 });
    const span = (o: StrokeObject, sign: number) => { const t = penShape(o)!.sub[0]!.n.flatMap((v, i, n) => (i % 6 === 0 && v > 60 && v < 90 ? [(v + sign * n[i + 1]!) / Math.SQRT2] : [])); return Math.max(...t) - Math.min(...t); };
    expect(penShape(along)!.sub).toHaveLength(1);
    expect(span(across, 1)).toBeGreaterThan(2 * span(along, -1));
    const corner = stroke("ink", { points: [...line(30, (i) => [i * 4, i * 4]), ...line(30, (i) => [116 + i * 4, 116 - i * 4])], width: 10 });
    expect(penShape(corner)!.sub, "laid in two, meeting at the corner").toHaveLength(2);
    expect(penShape(corner)!.fill).toBe("#112233");
  });

  it("pressure: thinner and thicker with fine, ink and brush; nothing without it", () => {
    const pressure = Array.from({ length: 60 }, (_, i) => i / 59);
    for (const k of ["fine", "ink", "brush"] as PenKind[]) { const o = stroke(k, { ...flat(), pressure }); expect(high(o, 170), k).toBeGreaterThan(1.5 * high(o, 60)); }
    expect(strokeOf("marker", { ...flat(), pressure: pressure.map(() => 0.5) })!.pen).not.toHaveProperty("p");
  });

  it("a quick stroke of a pen with no pressure is thinner than a slow one; a leaning pencil is broader and fainter; a leaning ink pen turns its nib", () => {
    const at = (v: number) => high(stroke("ink", { ...flat(), speed: Array.from({ length: 60 }, () => v) }), 120);
    expect(at(0.05)).toBeGreaterThan(at(3));
    const lean = { tilt: Array(60).fill(1) as number[], tiltAz: Array(60).fill(0) as number[] }, up = strokeOf("pencil", flat())!, low = strokeOf("pencil", { ...flat(), ...lean })!;
    expect(low.width).toBeGreaterThan(1.5 * up.width);
    expect(low.opacity).toBeLessThan(up.opacity);
    const nib = (az: number) => high(stroke("ink", { ...flat(), tilt: Array(60).fill(0.5), tiltAz: Array(60).fill(az) }), 120);
    expect(nib(Math.PI / 2)).toBeGreaterThan(1.8 * nib(0));
  });

  it("tapered at the ends asked for; shaken by its seed, the same each time", () => {
    const o = (taper?: "start" | "end" | "both") => stroke("ink", { ...flat(), ...(taper ? { taper } : {}) });
    expect(high(o("start"), 4)).toBeLessThan(0.4 * high(o("start"), 220));
    expect(high(o("end"), 232)).toBeLessThan(0.4 * high(o("end"), 20));
    expect(high(o("both"), 120)).toBeGreaterThan(2 * Math.max(high(o("both"), 4), high(o("both"), 232)));
    const shaken = (seed: number) => penShape(stroke("fine", { ...flat(), wobble: 60, seed }))!.sub;
    expect(shaken(4)).toEqual(shaken(4));
    expect(shaken(4)).not.toEqual(shaken(5));
    const b = geometryBounds(shaken(4));
    expect(b.maxY - b.minY).toBeGreaterThan(11);
  });

  it("stored, scaled and turned with its pen; a marker darkens on a light canvas only", () => {
    const o = stroke("pencil", { ...wave(), px: 0.5, pressure: Array(60).fill(0.8) });
    expect(deserializeObject(serializeObject(o), undefined as never)).toMatchObject({ pen: o.pen! });
    const big = scaleAbout(o, { x: D.ZERO, y: D.ZERO }, 2, 2) as StrokeObject, k = 2 ** -big.unit;
    expect(big.pen!.px! / k).toBeCloseTo(1, 9);
    const turned = penShape({ ...stroke("ink", flat()), rot: 2 ** 30 })!, b = geometryBounds(turned.sub);
    expect(b.maxY - b.minY, "a quarter turn: up and down").toBeGreaterThan(200);
    expect(strokeOf("marker", flat())).toMatchObject({ blend: "multiply" });
    expect(strokeOf("marker", flat(), true)).not.toHaveProperty("blend");
  });
});

describe("a stroke changed after it was drawn", () => {
  it("another pen: its line, colour and what is not named stay", () => {
    const o = penChanged(stroke("fine", flat()), { kind: "marker", taper: "end" }, 1);
    expect(o).toMatchObject({ color: "#112233", width: 10, opacity: 0.8, blend: "multiply", pen: { kind: "marker", taper: "end", px: 1 } });
    const back = penChanged(o, { kind: "ink", taper: null });
    expect(back).toMatchObject({ opacity: 1, pen: { kind: "ink" } });
    expect(back).not.toHaveProperty("blend");
    expect(back.pen).not.toHaveProperty("taper");
    expect(withPen(o, { kind: "brush", widthPx: 24, color: "#ff0000" })).toMatchObject({ width: 24, color: "#ff0000", pen: { kind: "brush" } });
  });

  it("smoothed: fewer points, its ends where they were, its pressure along it", () => {
    const rough = stroke("ink", { points: line(200, (i) => [i, (i % 2) * 1.5]), width: 10, pressure: Array.from({ length: 200 }, (_, i) => i / 199) }), o = penChanged(rough, { smooth: 50 });
    expect(o.points.length).toBeLessThan(rough.points.length / 2);
    expect(o.points.slice(0, 2)).toEqual([0, 0]);
    expect(o.pen!.p).toHaveLength(o.points.length / 2);
    expect(o.pen!.p!.at(-1)!).toBeGreaterThan(0.9);
  });

  it("cut in two by the eraser: each piece keeps its pressure, and a taper only at the end the stroke had", () => {
    const o = stroke("ink", { ...flat(), taper: "both", pressure: Array.from({ length: 60 }, (_, i) => 0.2 + (i / 59) * 0.8) });
    const left = erased(o, 5, [{ x: 120, y: -20 }, { x: 120, y: 20 }])!;
    expect(left.map((s) => s.pen!.taper)).toEqual(["start", "end"]);
    expect(left[0]!.pen!.p!.at(-1)!).toBeLessThan(left[1]!.pen!.p![0]!);
    for (const s of left) expect(s.pen!.p).toHaveLength(s.points.length / 2);
    expect(erased(o, 5, [{ x: 120, y: 400 }])).toBeNull();
  });

  it("colours along a line, and as see-through as it is pressed: a gradient while it is straight, place by place where it bends; cut, each piece keeps its part; one colour chosen takes them off", () => {
    const ramp = ["#000000", "#ffffff"], o = stroke("fine", { ...flat(), ramp }), shape = penShape(o)!;
    expect(shape.fill).toMatchObject({ type: "linear", stops: expect.arrayContaining([{ o: 0, c: "#000000" }, { o: 1, c: "#ffffff" }]) });
    const bent = penShape(stroke("fine", { points: line(60, (i) => [60 * Math.cos(i / 10), 60 * Math.sin(i / 10)]), width: 10, ramp }))!;
    expect([bent.along!.c[0], bent.along!.c.at(-1)]).toEqual(["#000000", "#ffffff"]);
    const faded = penShape(stroke("fine", { ...flat(), fade: true, pressure: Array.from({ length: 60 }, (_, i) => i / 59) }))!.fill as unknown as { stops: Array<{ c: string }> };
    expect([faded.stops[0]!.c, faded.stops.at(-1)!.c]).toEqual(["#11223300", "#112233ff"]);
    const [left, right] = erased(o, 4, [{ x: 118, y: 0 }])!;
    expect(left!.pen!.ramp![0]).toBe("#000000");
    expect(parseInt(left!.pen!.ramp![1]!.slice(1, 3), 16), "half way there").toBeGreaterThan(90);
    expect(parseInt(left!.pen!.ramp![1]!.slice(1, 3), 16)).toBeLessThan(150);
    expect(right!.pen!.ramp![1]).toBe("#ffffff");
    expect(penChanged(o, { color: "#ff0000" }).pen!.ramp).toBeUndefined();
    expect(deserializeObject(JSON.parse(JSON.stringify(serializeObject(o)))) as StrokeObject).toMatchObject({ pen: { ramp } });
  });
});
