import { describe, expect, test } from "vitest";
import { GRID_DEFAULTS, GUIDES_DEFAULTS, SNAP_DEFAULTS, gridLines, guideAt, guidesTitle, readGrid, readGuides, snapPoint, type SnapSources } from "../../src/painting/guides";

const src = (o: Partial<SnapSources> = {}): SnapSources => ({ grid: { ...GRID_DEFAULTS }, guides: { ...GUIDES_DEFAULTS }, snap: { ...SNAP_DEFAULTS }, width: 800, height: 600, reach: 10, ...o });

describe("painting grid and guides", () => {
  test("nothing snaps until something is on; Shift snaps nothing", () => {
    expect(snapPoint([17, 33], src())).toEqual([17, 33]);
    const on = src({ grid: { ...GRID_DEFAULTS, snap: true } });
    expect(snapPoint([17, 33], on)).toEqual([16, 32]);
    expect(snapPoint([17, 33], on, true)).toEqual([17, 33]);
  });
  test("the grid snaps to a crossing when near both lines, else to the nearer line; an isometric grid does not snap", () => {
    const g = { ...GRID_DEFAULTS, snap: true, spacing: [100, 100] as [number, number] };
    expect(snapPoint([104, 196], src({ grid: g }))).toEqual([100, 200]);
    expect(snapPoint([150, 205], src({ grid: g }))).toEqual([150, 200]);
    expect(snapPoint([150, 150], src({ grid: g }))).toEqual([150, 150]);
    expect(snapPoint([104, 196], src({ grid: { ...g, type: "iso" } }))).toEqual([104, 196]);
    expect(snapPoint([108, 196], src({ grid: { ...g, offsetActive: true, offset: [10, 0] } }))).toEqual([110, 200]);
  });
  test("a point (a crossing, a pixel) wins over a line, then the nearer", () => {
    const s = src({ guides: { ...GUIDES_DEFAULTS, snap: true, h: [100], v: [300] }, snap: { ...SNAP_DEFAULTS, toPixel: true } });
    expect(snapPoint([295.4, 50.6], s)).toEqual([295, 51]);
    expect(snapPoint([296, 103], { ...s, snap: SNAP_DEFAULTS })).toEqual([300, 100]);
    expect(snapPoint([395, 297], src({ snap: { ...SNAP_DEFAULTS, imageCenter: true } }))).toEqual([400, 300]);
    expect(snapPoint([395, 450], src({ snap: { ...SNAP_DEFAULTS, imageCenter: true } }))).toEqual([400, 450]);
    expect(snapPoint([795, 200], src({ snap: { ...SNAP_DEFAULTS, imageBounds: true } }))).toEqual([800, 200]);
  });
  test("a guide is found within reach, the nearest", () => {
    const g = { ...GUIDES_DEFAULTS, h: [100, 110], v: [50] };
    expect(guideAt(g, [500, 108], 16)).toEqual({ dir: "h", i: 1 });
    expect(guideAt(g, [52, 300], 16)).toEqual({ dir: "v", i: 0 });
    expect(guideAt(g, [300, 300], 16)).toBeNull();
  });
  test("undo names as the original's: Add Guide, Remove Guide, Edit Guides", () => {
    expect(guidesTitle({ h: [1], v: [] }, { h: [1, 2], v: [] })).toBe("Add Guide");
    expect(guidesTitle({ h: [1, 2, 3], v: [] }, { h: [1, 3], v: [] })).toBe("Remove Guide");
    expect(guidesTitle({ h: [1, 2], v: [] }, { h: [1, 5], v: [] })).toBe("Edit Guides");
    expect(guidesTitle({ h: [1, 2], v: [4] }, { h: [], v: [] })).toBe("Edit Guides");
  });
  test("a rectangular grid is thinned until a cell is more than 3 screen px; lines only inside the painting", () => {
    const g = { ...GRID_DEFAULTS, spacing: [16, 16] as [number, number] };
    const all = gridLines(g, 64, 32, 1, { x0: -100, y0: -100, x1: 1000, y1: 1000 });
    expect(all.filter((l) => l.a[0] === l.b[0]).map((l) => l.a[0])).toEqual([0, 16, 32, 48, 64]);
    expect(all.filter((l) => l.a[0] === l.b[0]).map((l) => l.kind)).toEqual(["main", "sub", "main", "sub", "main"]);
    const far = gridLines(g, 64, 32, 0.1, { x0: 0, y0: 0, x1: 64, y1: 32 });
    expect(far.filter((l) => l.a[0] === l.b[0]).map((l) => l.a[0])).toEqual([0, 64]);
    expect(gridLines({ ...g, type: "iso" }, 300, 300, 1, { x0: 0, y0: 0, x1: 300, y1: 300 }).some((l) => l.kind === "vertical")).toBe(true);
  });
  test("what is kept reads back; what does not fit falls back", () => {
    expect(readGrid({ type: "iso", spacing: [0, 99999], subdivision: 3 })).toMatchObject({ type: "iso", spacing: [1, 10000], subdivision: 3, show: false });
    expect(readGrid("x")).toEqual(GRID_DEFAULTS);
    expect(readGuides({ show: true, h: [1, "a", 2], v: null })).toEqual({ show: true, snap: false, lock: false, h: [1, 2], v: [] });
  });
});
