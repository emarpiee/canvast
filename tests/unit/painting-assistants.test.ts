import { describe, expect, it } from "vitest";
import {
  SHARED_DEFAULTS,
  Snapper,
  adjustPosition,
  clipLine,
  ensureLength,
  followVanishing,
  niceAngle,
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
