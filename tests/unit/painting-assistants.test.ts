import { describe, expect, it } from "vitest";
import {
  SHARED_DEFAULTS,
  Snapper,
  adjustLine,
  adjustPosition,
  ellipseOf,
  clipLine,
  ensureLength,
  curvilinearCircle,
  perspectiveEllipse,
  followPerspective,
  followTwoPoint,
  followVanishing,
  twoPointFrame,
  twoPointSetUp,
  twoPointSnap,
  invertH,
  mapH,
  niceAngle,
  perspectiveCorners,
  perspectiveGrid,
  squareToQuad,
  tetragon,
  vanishingPoints,
  placed,
  readAssistants,
  writeAssistants,
  vanishingSides,
  type AssistItem,
  type AssistLayout,
  type AssistShared,
  type Placed,
  type Pt,
} from "../../src/painting/assistants";

const one = (kind: AssistItem["kind"], pts: Pt[], sh: Partial<AssistShared> = {}, side: Pt[] = []): Placed => {
  const l: AssistLayout = { points: [...pts, ...side], list: [{ id: "a", kind, h: pts.map((_, i) => i), side: side.map((_, i) => pts.length + i) }] };
  return placed(l, l.list[0]!, { ...SHARED_DEFAULTS, ...sh });
};
const near = (a: Pt | null, b: Pt): void => {
  expect(a).not.toBeNull();
  expect(a![0]).toBeCloseTo(b[0], 6);
  expect(a![1]).toBeCloseTo(b[1], 6);
};
const run = () => ({ inside: false });

describe("assistants' snapping", () => {
  it("a ruler takes a point to the nearest point of its segment, its ends past them", () => {
    const r = one("ruler", [[0, 0], [100, 0]]);
    near(adjustPosition(r, [50, 30], [50, 30], 4, run()), [50, 0]);
    near(adjustPosition(r, [-20, 5], [0, 0], 4, run()), [0, 0]);
    near(adjustPosition(r, [130, -5], [0, 0], 4, run()), [100, 0]);
  });
  it("an infinite ruler snaps to its whole line once the pen has gone 4 px from where it began", () => {
    const r = one("infiniteRuler", [[0, 0], [10, 10]]);
    near(adjustPosition(r, [101, 102], [100, 100], 4, run()), [100, 100]);
    near(adjustPosition(r, [200, 0], [100, 100], 4, run()), [100, 100]);
    near(adjustPosition(r, [-50, 0], [0, 0], 4, run()), [-25, -25]);
  });
  it("a parallel ruler draws through where the stroke began, along its own direction", () => {
    const r = one("parallelRuler", [[0, 0], [100, 0]]);
    near(adjustPosition(r, [80, 75], [10, 50], 4, run()), [80, 50]);
  });
  it("a vanishing point draws along the line from it through where the stroke began", () => {
    const v = one("vanishingPoint", [[0, 0]]);
    near(adjustPosition(v, [30, 10], [10, 10], 4, run()), [20, 20]);
  });
  it("one limited to an area snaps only once the stroke has been inside it", () => {
    const v = one("vanishingPoint", [[0, 0], [100, 100], [200, 200]], { local: true });
    const r = run();
    expect(adjustPosition(v, [50, 50], [50, 50], 4, r)).toBeNull();
    near(adjustPosition(v, [150, 160], [150, 150], 4, r), [155, 155]);
    // (once inside, it keeps snapping outside the area)
    expect(adjustPosition(v, [300, 310], [150, 150], 4, r)).not.toBeNull();
  });
  it("Snap to Single Line keeps the first assistant chosen for the whole stroke", () => {
    const a = one("ruler", [[0, 0], [100, 0]]), b = { ...one("ruler", [[0, 20], [100, 20]]), item: { id: "b", kind: "ruler", h: [0, 1], side: [] } } as Placed;
    const s = new Snapper();
    near(s.adjust([a, b], [50, 3], [50, 3], 4, true), [50, 0]);
    near(s.adjust([a, b], [60, 18], [50, 3], 4, true), [60, 0]);
    s.end();
    near(s.adjust([a, b], [60, 18], [60, 18], 4, false), [60, 20]);
  });
  it("an assistant with snapping off is left out", () => {
    const r = one("ruler", [[0, 0], [100, 0]], { snap: false });
    near(new Snapper().adjust([r], [50, 30], [50, 30], 4, true), [50, 30]);
  });
});

describe("assistants' geometry", () => {
  it("a line clipped to a box, and extended past its ends", () => {
    const box: Pt[] = [[0, 0], [100, 0], [100, 100], [0, 100]];
    const c = clipLine([10, 50], [20, 50], box, true, true)!;
    near(c[0], [0, 50]);
    near(c[1], [100, 50]);
    const d = clipLine([10, 50], [20, 50], box, false, false)!;
    near(d[0], [10, 50]);
    expect(clipLine([200, 50], [300, 50], box, false, false)).toBeNull();
  });
  it("15° steps from a point, as a key held snaps a handle", () => {
    near(niceAngle([100, 10], [0, 0]), [Math.hypot(100, 10), 0]);
  });
  it("a vanishing point's outer handles moved: the point goes where their lines meet", () => {
    const l: AssistLayout = { points: [[0, 0], ...vanishingSides([0, 0])], list: [{ id: "v", kind: "vanishingPoint", h: [0], side: [1, 2, 3, 4] }] };
    // (the left pair now along y = x - 100, the right pair along y = -x + 100: they meet at 100, 0)
    l.points[1] = [-100, -200];
    l.points[2] = [-200, -300];
    l.points[3] = [0, 100];
    l.points[4] = [-100, 200];
    followVanishing(l, l.list[0]!, 2);
    near(l.points[0]!, [100, 0]);
  });
  it("a fixed-length ruler's second handle put at its length", () => {
    const l: AssistLayout = { points: [[0, 0], [30, 40]], list: [{ id: "r", kind: "ruler", h: [0, 1], side: [] }] };
    ensureLength(l, l.list[0]!, { ...SHARED_DEFAULTS, fixed: true, fixedLength: 10 });
    near(l.points[1]!, [6, 8]);
  });
  it("assistants read from a file or a command are checked", () => {
    expect(typeof readAssistants({ points: [[0, 0]], list: [{ kind: "ruler", h: [0] }] })).toBe("string");
    expect(typeof readAssistants({ points: [[0, 0]], list: [{ kind: "nope", h: [0] }] })).toBe("string");
    const r = readAssistants({ points: [[0, 0], [5, 5]], list: [{ kind: "ruler", h: [0, 1], subdivisions: 4, snap: false }] });
    expect(typeof r).toBe("object");
    if (typeof r === "object") {
      expect(r.layout.list[0]!.kind).toBe("ruler");
      const sh = r.shared.get(r.layout.list[0]!.id)!;
      expect([sh.subdivisions, sh.snap]).toEqual([4, false]);
    }
  });
  it("assistants written for the file read back the same, their own values with them", () => {
    const l: AssistLayout = { points: [[0, 0], [10, 0], [5, 5], [1, 1], [2, 2], [3, 3], [4, 4]], list: [{ id: "r1", kind: "ruler", h: [0, 1], side: [] }, { id: "v1", kind: "vanishingPoint", h: [2], side: [3, 4, 5, 6] }] };
    const sh = new Map<string, AssistShared>([["r1", { ...SHARED_DEFAULTS, subdivisions: 3, fixed: true, fixedLength: 10 }], ["v1", { ...SHARED_DEFAULTS, density: 30, locked: true, custom: true, customColour: "#ff000080" }]]);
    const r = readAssistants(JSON.parse(JSON.stringify(writeAssistants(l, sh))));
    expect(typeof r).toBe("object");
    if (typeof r !== "object") return;
    expect(r.layout).toEqual(l);
    expect(r.shared.get("r1")).toEqual(sh.get("r1"));
    expect(r.shared.get("v1")).toEqual(sh.get("v1"));
  });
});

describe("the ellipse assistants and the spline", () => {
  it("an ellipse from its axis' ends and a point on it takes points to it along the line from its middle", () => {
    const e = ellipseOf([-100, 0], [100, 0], [0, 50]);
    expect([e.a, e.b]).toEqual([100, 50]);
    near(e.project([0, 200]), [0, 50]);
    near(e.project([300, 0]), [100, 0]);
    // (turned: the axis from 0,-100 to 0,100)
    const t = ellipseOf([0, -100], [0, 100], [50, 0]);
    near(t.project([200, 0]), [50, 0]);
    // (a point past the axis' ends makes no ellipse; points are left as they are)
    expect(ellipseOf([-100, 0], [100, 0], [150, 10]).valid).toBe(false);
  });
  it("an Ellipse assistant snaps strokes and both ends of lines to its ellipse", () => {
    const e = one("ellipse", [[-100, 0], [100, 0], [0, 100]]);
    near(adjustPosition(e, [0, 300], [0, 300], 4, run()), [0, 100]);
    const l = adjustLine(e, [300, 0], [0, -300], run())!;
    near(l[0], [100, 0]);
    near(l[1], [0, -100]);
  });
  it("a Concentric Ellipse grows its ellipse to pass where the stroke began", () => {
    const c = one("concentricEllipse", [[-100, 0], [100, 0], [0, 100]]);
    near(adjustPosition(c, [0, 500], [200, 0], 4, run()), [0, 200]);
  });
  it("a Fish Eye Point draws the ellipses through where the stroke began on its axis", () => {
    const f = one("fisheyePoint", [[-100, 0], [100, 0], [0, 100]]);
    // (from 0,60 the ellipse on the axis is 100 by 60)
    near(adjustPosition(f, [0, 200], [0, 60], 4, run()), [0, 60]);
    expect(adjustLine(f, [0, 0], [1, 1], run())).toBeNull();
  });
  it("a Spline takes points to the nearest point of its curve, then stays near where it was", () => {
    // (a straight curve from 0,0 to 300,0, its handles at a third and two thirds)
    const s = one("spline", [[0, 0], [300, 0], [100, 0], [200, 0]]);
    const r = run();
    near(adjustPosition(s, [150, 40], [150, 40], 4, r), [150, 0]);
    // (the same stroke: within a tenth of the curve of the last place, so a jump to its end is held back)
    const q = adjustPosition(s, [300, 40], [150, 40], 4, r)!;
    expect(q[0]).toBeLessThan(200);
    expect(adjustLine(s, [0, 0], [1, 1], run())).toBeNull();
  });
});

describe("the perspective assistant", () => {
  const quad: Pt[] = [[100, 100], [300, 120], [320, 300], [80, 280]];
  it("maps the unit square onto its four corners, and back", () => {
    const H = squareToQuad(quad)!;
    near(mapH(H, 0, 0), quad[0]!);
    near(mapH(H, 1, 0), quad[1]!);
    near(mapH(H, 1, 1), quad[2]!);
    near(mapH(H, 0, 1), quad[3]!);
    const back = mapH(invertH(H)!, 320, 300);
    near(back, [1, 1]);
  });
  it("uncrosses crossed corners, and makes no grid of a concave one (its outline drops the inner corner)", () => {
    const crossed = tetragon([[0, 0], [100, 100], [100, 0], [0, 100]], true);
    expect(crossed.ok).toBe(true);
    expect(crossed.poly).toEqual([[0, 0], [100, 0], [100, 100], [0, 100]]);
    const concave = tetragon([[0, 0], [100, 0], [50, 30], [50, 100]], true);
    expect(concave.ok).toBe(false);
    expect(concave.poly).toHaveLength(3);
    expect(perspectiveGrid([[0, 0], [100, 0], [100, 0], [0, 0]], true).H).toBeNull();
  });
  it("its vanishing points are where its opposite sides meet, unless they are near parallel", () => {
    expect(vanishingPoints([[0, 0], [100, 0], [100, 100], [0, 100]])).toEqual([]);
    const v = vanishingPoints([[0, 0], [100, 20], [100, 80], [0, 100]]);
    expect(v).toHaveLength(1);
    near(v[0]!, [250, 50]);
  });
  it("snaps a stroke that began inside it along the grid line through its start nearer the pointer, and keeps that line", () => {
    const sq = one("perspective", [[0, 0], [100, 0], [100, 100], [0, 100]]);
    expect(adjustPosition(sq, [200, 210], [150, 150], 4, { inside: false })).toBeNull();
    const run = { inside: false };
    expect(adjustPosition(sq, [51, 51], [50, 50], 4, run)).toEqual([50, 50]);
    near(adjustPosition(sq, [80, 55], [50, 50], 4, run), [80, 50]);
    // (kept to one assistant: the line stays though the pointer turns)
    near(adjustPosition(sq, [52, 90], [50, 50], 4, run, false), [52, 50]);
    near(adjustPosition(sq, [52, 90], [50, 50], 4, run, true), [50, 90]);
    expect(adjustLine(sq, [55, 90], [50, 50], { inside: false })![0]).toEqual([50, 90]);
  });
  it("sorts its corners by place and puts its side handles at its sides' middles", () => {
    expect(perspectiveCorners([[300, 120], [320, 300], [80, 280], [100, 100]])).toEqual([3, 0, 2, 1]);
    const l: AssistLayout = { points: [...quad, [0, 0], [0, 0], [0, 0], [0, 0]], list: [{ id: "p", kind: "perspective", h: [0, 1, 2, 3], side: [4, 5, 6, 7] }] };
    followPerspective(l, l.list[0]!);
    expect(l.points.slice(4)).toEqual([[310, 210], [90, 190], [200, 290], [200, 110]]);
    const r = readAssistants({ points: quad, list: [{ kind: "perspective", h: [0, 1, 2, 3] }] });
    expect(typeof r).not.toBe("string");
    if (typeof r !== "string") expect(r.layout.points.slice(4)).toEqual([[310, 210], [90, 190], [200, 290], [200, 110]]);
  });
});

describe("the 2 point perspective assistant", () => {
  it("works in a frame with its centre at the origin and its horizon level; its station points are where its vanishing points are seen at a right angle", () => {
    const f = twoPointFrame([-300, 100], [100, 100], [0, 200]);
    near(f.to([0, 200]), [0, 0]);
    near(f.from(f.to([37, -12])), [37, -12]);
    expect(f.to([-300, 100])[1]).toBeCloseTo(-100, 6);
    // (half the horizon 200 from its middle 100 from the centre: sqrt(200² − 100²))
    expect(f.size).toBeCloseTo(Math.sqrt(30000), 6);
  });
  it("is set up with its centre between its vanishing points and two side handles on each line from its station points", () => {
    const h: Pt[] = [[-300, 0], [100, 0], [400, 50]];
    const sides = twoPointSetUp(h, 900);
    // (moved along the horizon to its middle, staying as far off it)
    near(h[2]!, [-100, 50]);
    expect(sides).toHaveLength(8);
    near(sides[0]!, [-260, 40]);
    const same: Pt[] = [[50, 50], [50, 50], [50, 50]];
    twoPointSetUp(same, 600);
    expect(same.slice(0, 2)).toEqual([[250, 50], [-150, 50]]);
  });
  it("snaps toward the nearest vanishing point, or up and down, and keeps it once the stroke keeps to one assistant", () => {
    const a = one("twoPoint", [[-1000, 0], [1000, 0], [0, 0]]);
    const run = {};
    expect(adjustPosition(a, [101, 101], [100, 100], 4, run as never)).toEqual([100, 100]);
    near(adjustPosition(a, [100, 300], [100, 100], 4, run as never), [100, 300]);
    const r2 = { inside: false };
    const q = adjustPosition(a, [300, 105], [100, 100], 4, r2)!;
    expect(q[1]).toBeGreaterThan(100);
    const q2 = adjustPosition({ ...a, sh: { ...a.sh, vertical: false } }, [100, 300], [100, 100], 4, { inside: false })!;
    const both = [onLineLike([1000, 0], [100, 100], [100, 300]), onLineLike([-1000, 0], [100, 100], [100, 300])];
    expect(both.some((b) => Math.abs(b[0] - q2[0]) < 1e-6 && Math.abs(b[1] - q2[1]) < 1e-6)).toBe(true);
  });
  it("its far side handle moves its vanishing point; its near ones keep the far ones on their lines", () => {
    const pts: Pt[] = [[-300, 0], [300, 0], [0, 0]];
    const sides = twoPointSetUp(pts, 600);
    const l: AssistLayout = { points: [...pts, ...sides], list: [{ id: "t", kind: "twoPoint", h: [0, 1, 2], side: [3, 4, 5, 6, 7, 8, 9, 10] }] };
    l.points[0] = [-400, 0];
    followTwoPoint(l, l.list[0]!, 0);
    const vp = l.points[0]!, s0 = l.points[3]!, s1 = l.points[4]!;
    expect(Math.abs((s0[0] - vp[0]) * (s1[1] - vp[1]) - (s0[1] - vp[1]) * (s1[0] - vp[0]))).toBeLessThan(1e-6);
    l.points[4] = [s1[0] - 5, s1[1] + 3];
    followTwoPoint(l, l.list[0]!, 4);
    expect(l.points[0]).not.toEqual([-400, 0]);
  });
  it("Alt keeps its horizon while a vanishing point is dragged, and the other moves to keep a right angle at the station point", () => {
    const r = twoPointSnap([-250, 40], [300, 0], [0, 80], [-300, 0], [-300, 0], "horizon");
    expect(r.drag[1]).toBeCloseTo(0, 6);
    expect(r.drag[0]).toBeCloseTo(-250, 6);
    const f = twoPointFrame(r.drag, r.opp, [0, 80]), sp: Pt = [0, f.to(r.drag)[1] + f.size];
    const u = [f.to(r.drag)[0] - sp[0], f.to(r.drag)[1] - sp[1]], w = [f.to(r.opp)[0] - sp[0], f.to(r.opp)[1] - sp[1]];
    expect(u[0]! * w[0]! + u[1]! * w[1]!).toBeCloseTo(0, 3);
    // (a drag across the centre would break it: it goes back)
    expect(twoPointSnap([200, 0], [300, 0], [0, 80], [-300, 0], [-300, 0], "horizon").drag).toEqual([-300, 0]);
  });
});
function onLineLike(a: Pt, b: Pt, p: Pt): Pt {
  const d: Pt = [b[0] - a[0], b[1] - a[1]], t = ((p[0] - a[0]) * d[0] + (p[1] - a[1]) * d[1]) / (d[0] ** 2 + d[1] ** 2);
  return [a[0] + d[0] * t, a[1] + d[1] * t];
}

describe("the curvilinear perspective and the perspective ellipse", () => {
  it("a curvilinear perspective takes strokes round the circle through its vanishing points and where they began; lines do not snap to it", () => {
    const c = curvilinearCircle([-100, 0], [100, 0], [0, 100]);
    near(c, [0, 0]);
    const a = one("curvilinear", [[-100, 0], [100, 0]]);
    near(adjustPosition(a, [0, 300], [0, 100], 4, { inside: false }), [0, 100]);
    near(adjustPosition(a, [300, 300], [0, 100], 4, { inside: false }), [100 / Math.SQRT2, 100 / Math.SQRT2]);
    expect(adjustLine(a, [10, 90], [0, 100], { inside: false })).toBeNull();
  });
  it("a perspective ellipse is the ellipse touching its grid's sides at their middles", () => {
    const sq = perspectiveEllipse([[0, 0], [200, 0], [200, 200], [0, 200]]);
    expect(sq.ellipse).not.toBeNull();
    near(sq.ellipse!.c, [100, 100]);
    expect(sq.ellipse!.a).toBeCloseTo(100, 4);
    expect(sq.ellipse!.b).toBeCloseTo(100, 4);
    const rect = perspectiveEllipse([[0, 0], [400, 0], [400, 200], [0, 200]]).ellipse!;
    expect(Math.max(rect.a, rect.b)).toBeCloseTo(200, 4);
    expect(Math.min(rect.a, rect.b)).toBeCloseTo(100, 4);
    const a = one("perspectiveEllipse", [[0, 0], [400, 0], [400, 200], [0, 200]]);
    near(adjustPosition(a, [200, -50], [0, 0], 4, { inside: false }), [200, 0]);
    expect(perspectiveEllipse([[0, 0], [100, 0], [100, 0], [0, 0]]).ellipse).toBeNull();
  });
});
