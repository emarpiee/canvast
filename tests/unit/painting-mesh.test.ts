import { describe, expect, it } from "vitest";
import { cloneMesh, makeMesh, meshBounds, meshCells, meshHover, meshPatchDrag, meshSplit, nodeAt, patchAt, patchLocal, patchPoint, removeBezierNode, reshapeMesh, smartMove } from "../../src/painting/mesh";

const box = { x0: 0, y0: 0, x1: 100, y1: 60 };
const opts = { showHandles: true, symmetrical: true, scaleHandles: false };
const none = { shift: false, ctrl: false, alt: false };
const still = (m: ReturnType<typeof makeMesh>, tol: number): boolean => meshCells(m).every(([s, d]) => s.every((p, i) => Math.hypot(p[0] - d[i]![0], p[1] - d[i]![1]) < tol));

describe("the Transform tool's mesh", () => {
  it("leaves every place where it was until something moves, and keeps that through new and removed lines", () => {
    const m = makeMesh(box, 3, 3);
    expect(still(m, 0.05)).toBe(true);
    const r = cloneMesh(m);
    reshapeMesh(r, 5, true);
    expect(r.cols).toEqual([0, 0.25, 0.5, 0.75, 1]);
    reshapeMesh(r, 2, true);
    expect([r.w, r.nodes.length]).toEqual([2, 6]);
    expect(still(r, 0.5)).toBe(true);
  });
  it("finds a place inside a patch and maps it back", () => {
    const P = patchAt(makeMesh(box, 3, 3), 1, 0).pts, l = patchLocal(P, [70, 10])!;
    const q = patchPoint(P, l[0], l[1]);
    expect(Math.hypot(q[0] - 70, q[1] - 10)).toBeLessThan(1e-3);
  });
  it("moves a node with its handles, and a locked handle turns its opposite", () => {
    const g = makeMesh(box, 3, 3);
    smartMove(g, { c: 1, r: 1, k: "n" }, [10, 0], true, false);
    expect(nodeAt(g, 1, 1).n).toEqual([60, 30]);
    smartMove(g, { c: 1, r: 1, k: "r" }, [0, 10], true, false);
    const n = nodeAt(g, 1, 1), ang = (p: readonly number[]): number => Math.atan2(p[1]! - n.n[1], p[0]! - n.n[0]);
    expect(Math.abs(Math.abs(ang(n.l) - ang(n.r)) - Math.PI)).toBeLessThan(1e-9);
  });
  it("reads a press as the original does: a node, a patch, outside a turn, Alt on a side a new line", () => {
    const m = makeMesh(box, 3, 3);
    expect(meshHover(m, [50, 30], 3, none, opts, [])?.mode).toBe("node");
    expect(meshHover(m, [25, 15], 5, none, opts, [])?.mode).toBe("patch");
    expect(meshHover(m, [200, 200], 5, none, opts, [])?.mode).toBe("rotate");
    const alt = { ...none, alt: true }, h = meshHover(m, [25, 0], 3, alt, { ...opts, showHandles: false }, [])!;
    meshSplit(m, h, [25, 0], 3);
    expect(m.w).toBe(4);
    expect(m.cols[1]).toBeCloseTo(0.25, 2);
  });
  it("bends the mesh when a patch is dragged", () => {
    const m = makeMesh(box, 3, 3), h = meshHover(m, [25, 15], 5, none, opts, [])!;
    const d = meshPatchDrag(m, m, h, [25, 15], [25, 25], false);
    expect(d.nodes.some((q, i) => q.n[1] !== m.nodes[i]!.n[1])).toBe(true);
    expect(meshBounds(d).y1).toBeGreaterThan(meshBounds(m).y1 - 1);
  });
  it("keeps a straight line straight when its middle node goes", () => {
    const [a, b] = removeBezierNode([0, 0], [10, 0], [20, 0], [30, 0], [40, 0], [50, 0], [60, 0]);
    expect(a[1]).toBeCloseTo(0, 6);
    expect(b[1]).toBeCloseTo(0, 6);
    expect(a[0]).toBeCloseTo(20, 6);
    expect(b[0]).toBeCloseTo(40, 6);
  });
});
