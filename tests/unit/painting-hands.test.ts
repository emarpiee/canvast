import { describe, expect, it } from "vitest";
import { handLook, handsFor, intervalPlaces, mapPoint, MULTI_DEFAULTS, type MultiOptions } from "../../src/painting/hands";

const extra = { subs: [], box: { x: 0, y: 0, w: 1000, h: 1000 }, start: [0, 0] as const, rand: () => 0.5 };
const at = (o: Partial<MultiOptions>, p: [number, number], origin: [number, number] = [100, 100]): Array<[number, number]> =>
  handsFor({ ...MULTI_DEFAULTS, ...o }, origin, extra).map((m) => mapPoint(m, p[0], p[1]).map((v) => Math.round(v * 1000) / 1000) as [number, number]);

describe("the Multibrush tool's hands", () => {
  it("symmetry: the point turned round the origin, a brush to each part of the turn", () => {
    expect(at({ count: 4 }, [150, 100])).toEqual([[150, 100], [100, 150], [50, 100], [100, 50]]);
  });
  it("mirror: across the origin's axes, each way and both", () => {
    expect(at({ type: "mirror", horizontal: true, vertical: true }, [150, 120])).toEqual([[150, 120], [50, 120], [150, 80], [50, 80]]);
    expect(at({ type: "mirror" }, [150, 120])).toEqual([[150, 120]]);
  });
  it("snowflake: twice as many as symmetry's, every other one mirrored", () => {
    const pts = at({ type: "snowflake", count: 2 }, [150, 100]);
    expect(pts).toHaveLength(8);
    for (const p of pts) expect(Math.round(Math.hypot(p[0] - 100, p[1] - 100))).toBe(50);
  });
  it("copy translate: the stroke again at each point added, as far from it as the point is from the origin", () => {
    expect(handsFor({ ...MULTI_DEFAULTS, type: "copy" }, [100, 100], { ...extra, subs: [[300, 100]] }).map((m) => mapPoint(m, 110, 110))).toEqual([[110, 110], [310, 110]]);
  });
  it("intervals: across the box, none past 50 brushes", () => {
    expect(intervalPlaces({ ...MULTI_DEFAULTS, intervalX: 250 }, { x: 0, y: 0, w: 1000, h: 1000 })).toEqual([[0, 0], [250, 0], [500, 0], [750, 0]]);
    expect(intervalPlaces({ ...MULTI_DEFAULTS, intervalX: 10 }, { x: 0, y: 0, w: 1000, h: 1000 })).toEqual([]);
  });
  it("what a hand does to a dab: its turn, and a mirror's flip", () => {
    const [, quarter] = handsFor({ ...MULTI_DEFAULTS, count: 4 }, [0, 0], extra);
    expect(Math.round(handLook(quarter!).turn)).toBe(90);
    const [, h] = handsFor({ ...MULTI_DEFAULTS, type: "mirror", horizontal: true }, [0, 0], extra);
    expect(handLook(h!)).toMatchObject({ flipX: true, flipY: false });
  });
});
