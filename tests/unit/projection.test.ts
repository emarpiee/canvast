import { describe, expect, it } from "vitest";
import * as D from "../../src/core/dyadic";
import { lookAt, worldToScreen } from "../../src/core/camera";
import type { ImageObject, StrokeObject } from "../../src/doc/model";
import { newObjectId } from "../../src/doc/model";
import { localToWorld } from "../../src/doc/edit-ops";
import { cellFrame, cellFramer, flatBudget, projectObject, stepFlats } from "../../src/render/projection";
import type { PathObject } from "../../src/doc/model";
import { ellipseSubs, FLAT_TOLERANCE_PX } from "../../src/doc/path";
import { boxSelect, hitsObject, lassoSelect } from "../../src/render/hit-test";
import { clipPolygon, clipSegment, pointInPolygon } from "../../src/render/geometry2d";
import { rng } from "./rng";

const VP = { width: 1280, height: 800 };

function stroke(anchor: { x: D.Dyadic; y: D.Dyadic }, unit: number, points: number[], width = 2): StrokeObject {
  return { id: newObjectId(), kind: "stroke", anchor, unit, z: 1, opacity: 1, attachmentTargetId: null, points, width, color: "#000000" };
}

describe("object projection", () => {
  it("matches the exact world→screen mapping for every vertex, at any distance and magnification", () => {
    const r = rng(60);
    let worst = 0;
    for (let i = 0; i < 300; i++) {
      const unit = Math.floor((r() - 0.5) * 4000);
      const anchor = { x: D.fromBigInt(BigInt(Math.floor((r() - 0.5) * 1e9)), unit + Math.floor((r() - 0.5) * 60)), y: D.fromBigInt(7n, unit) };
      const pts = Array.from({ length: 20 }, () => (r() - 0.5) * 2000);
      const o = stroke(anchor, unit, pts);
      // Camera looks at vertex 3, magnified up to 2^40 beyond the authoring scale.
      const focus = localToWorld(o, pts[6]!, pts[7]!);
      const cam = lookAt(focus, -unit + Math.floor(r() * 40), r());
      const po = projectObject(o, cam, VP, { keepTiny: true });
      expect(po).not.toBeNull();
      for (let k = 0; k < pts.length; k += 2) {
        const exact = worldToScreen(cam, VP, localToWorld(o, pts[k]!, pts[k + 1]!));
        const err = Math.hypot(po!.q[k]! - exact.x, po!.q[k + 1]! - exact.y);
        // Relative to how far the vertex is from the screen (doubles near the screen are exact).
        const scale = Math.max(1, Math.abs(exact.x), Math.abs(exact.y));
        worst = Math.max(worst, err / scale);
      }
    }
    expect(worst).toBeLessThan(1e-12);
  });

  it("keeps on-screen vertices sub-pixel exact where a naive anchor+offset projection fails", () => {
    // Anchor far from the view; the stroke reaches across 2^40 px to the screen centre.
    const o = stroke({ x: D.ZERO, y: D.ZERO }, 0, [0, 0, 2 ** 40 + 0.25, 0.5]);
    const focus = localToWorld(o, 2 ** 40 + 0.25, 0.5);
    const cam = lookAt(focus, 0);
    const po = projectObject(o, cam, VP)!;
    expect(po.q[2]).toBe(640);
    expect(po.q[3]).toBe(400);
  });

  it("culls offscreen and sub-pixel objects", () => {
    const o = stroke({ x: D.ZERO, y: D.ZERO }, 0, [0, 0, 10, 10]);
    expect(projectObject(o, lookAt({ x: D.fromNumber(1e6), y: D.ZERO }, 0), VP)).toBeNull();
    expect(projectObject(o, lookAt({ x: D.ZERO, y: D.ZERO }, -20), VP)).toBeNull();
    expect(projectObject(o, lookAt({ x: D.ZERO, y: D.ZERO }, -20), VP, { keepTiny: true })).not.toBeNull();
  });
});

describe("selection policies", () => {
  const cam = lookAt({ x: D.ZERO, y: D.ZERO }, 0);
  const big: ImageObject = {
    id: newObjectId(),
    kind: "image",
    anchor: { x: D.fromNumber(-5000), y: D.fromNumber(-5000) },
    unit: 0,
    z: 0,
    opacity: 1,
    attachmentTargetId: null,
    assetId: "b".repeat(64),
    w: 10000,
    h: 10000,
    pixelW: 10,
    pixelH: 10,
  };
  const s = stroke({ x: D.ZERO, y: D.ZERO }, 0, [-50, 0, 0, 20, 50, 0], 3);
  const vis = [big, s].map((o) => projectObject(o, cam, VP)!);
  const square = (cx: number, cy: number, h: number) => [cx - h, cy - h, cx + h, cy - h, cx + h, cy + h, cx - h, cy + h];

  it("a small lasso over a viewport-filling image selects only the stroke, in both filters", () => {
    expect(lassoSelect(vis, square(640, 410, 80), "strokes")).toEqual([s.id]);
    expect(lassoSelect(vis, square(640, 410, 80), "all")).toEqual([s.id]);
  });

  it("the 'all' filter selects media a lasso touches, but not one drawn entirely inside the media", () => {
    const small: ImageObject = { ...big, id: newObjectId(), anchor: { x: D.fromNumber(100), y: D.fromNumber(100) }, w: 50, h: 40 };
    const v = [projectObject(small, cam, VP)!, ...vis];
    expect(lassoSelect(v, square(765, 520, 60), "all")).toEqual([small.id]);
    expect(lassoSelect(v, square(765, 520, 60), "strokes")).toEqual([]);
    expect(lassoSelect(v, square(740, 500, 20), "all"), "touching part of it").toEqual([small.id]);
    expect(lassoSelect(v, square(765, 520, 5), "all"), "a lasso wholly inside it").toEqual([]);
    expect(lassoSelect(v, square(300, 100, 20), "all"), "touching nothing").toEqual([]);
  });

  it("strokes are taken when any part of them is inside the lasso or crosses its edge", () => {
    expect(lassoSelect(vis, square(590, 400, 30), "strokes"), "one vertex inside").toEqual([s.id]);
    expect(lassoSelect(vis, [660, 395, 700, 395, 700, 405, 660, 405], "strokes"), "only a segment crosses it").toEqual([s.id]);
    expect(lassoSelect(vis, square(300, 100, 30), "strokes"), "far away").toEqual([]);
  });

  it("box select takes what the box touches; hit testing honours stroke width", () => {
    expect(boxSelect(vis, { minX: 0, minY: 0, maxX: 1280, maxY: 800 })).toEqual([s.id]);
    const ps = vis[1]!;
    expect(hitsObject(ps, 640, 420)).toBe(true); // on the middle vertex
    expect(hitsObject(ps, 640, 420 + 1.5 + 4)).toBe(true); // radius + tolerance
    expect(hitsObject(ps, 640, 420 + 1.5 + 4.5)).toBe(false);
    expect(hitsObject(vis[0]!, 10, 10)).toBe(true);
  });
});

describe("2D clipping", () => {
  const r = { minX: 0, minY: 0, maxX: 100, maxY: 50 };
  it("clips segments", () => {
    expect(clipSegment(-50, 25, 150, 25, r)).toEqual([0, 25, 100, 25]);
    expect(clipSegment(-50, -10, 150, -10, r)).toBeNull();
    expect(clipSegment(10, 10, 20, 20, r)).toEqual([10, 10, 20, 20]);
  });
  it("clips polygons, including ones with huge coordinates", () => {
    const tri = [-1e12, -1e12, 1e12, -1e12, 0, 1e12];
    const c = clipPolygon(tri, r);
    expect(c.length).toBeGreaterThanOrEqual(8);
    for (let i = 0; i < c.length; i += 2) {
      expect(c[i]!).toBeGreaterThanOrEqual(-1e-9);
      expect(c[i]!).toBeLessThanOrEqual(100 + 1e-9);
    }
    expect(clipPolygon([200, 200, 300, 200, 250, 300], r)).toEqual([]);
    expect(pointInPolygon(50, 25, c)).toBe(true);
  });
});

describe("a path flattened once for a range of zoom (B55)", () => {
  const circle: PathObject = { id: newObjectId(), kind: "path", anchor: { x: D.ZERO, y: D.ZERO }, unit: 0, z: 1, opacity: 1, attachmentTargetId: null, sub: ellipseSubs(-100, -100, 200, 200), fill: "#000000", stroke: null, width: 1 };
  it("is reused within its zoom's octave and made again past it", () => {
    const a = stepFlats(circle, 3)!.flats; // (made at 2 px per unit)
    expect(stepFlats(circle, 2)!.flats).toBe(a);
    expect(stepFlats(circle, 3.9)!.flats).toBe(a);
    expect(stepFlats(circle, 1.9)!.flats).not.toBe(a);
    expect(stepFlats(circle, 4.1)!.flats).not.toBe(a);
  });
  it("is shared by a copy and by the path moved, and kept for a few levels (B57)", () => {
    const copy: PathObject = { ...circle, id: newObjectId(), sub: circle.sub.map((sp) => ({ closed: sp.closed, n: [...sp.n] })), anchor: { x: D.fromNumber(500), y: D.ZERO } };
    const a = stepFlats(circle, 20)!.flats;
    expect(stepFlats(copy, 20)!.flats).toBe(a);
    stepFlats(circle, 70);
    expect(stepFlats(copy, 20)!.flats).toBe(a); // (zoomed back: not made again)
  });
  it("draws the same outlines at a zoom whatever zoom came before (tiles, frames drawn directly and fills of copies compare exactly)", () => {
    const a: PathObject = { ...circle, id: newObjectId(), sub: ellipseSubs(-40, -40, 80, 80) };
    const b: PathObject = { ...circle, id: newObjectId(), sub: ellipseSubs(-40, -40, 80, 81) };
    stepFlats(a, 20);
    stepFlats(a, 12);
    stepFlats(b, 6);
    expect(stepFlats(a, 7)!.sq).toBe(4);
    expect(stepFlats(b, 7)!.sq).toBe(4);
    expect(stepFlats(a, 15)!.sq).toBe(8);
  });
  it("within a spent budget, a path not flattened yet is left out and the caller is told to wait", () => {
    const shape: PathObject = { ...circle, id: newObjectId(), sub: ellipseSubs(-50, -50, 100, 100) };
    const made = stepFlats(shape, 8)!.flats;
    const late = flatBudget(-1, () => [stepFlats(shape, 9), stepFlats(shape, 33)]);
    expect(late.value[0]!.flats).toBe(made); // (a level already made is used)
    expect(late.value[1]).toBeNull();
    expect(late.waiting).toBe(true);
    expect(stepFlats(shape, 33)).not.toBeNull(); // (outside a budget: made at once)
  });
  it("scaled up to any zoom of its step it stays within the tolerance of the curve", () => {
    for (const s of [0.37, 1, 2.9, 3.36, 40, 413]) {
      const { sq, flats } = stepFlats(circle, s)!;
      const k = s / sq;
      expect(k).toBeGreaterThanOrEqual(0.5);
      expect(k).toBeLessThan(2);
      const r = 100 * s;
      let worst = 0;
      for (const f of flats) for (let i = 0; i < f.pts.length; i += 2) {
        const j = (i + 2) % f.pts.length; // (closed: the last vertex joins the first)
        const mx = ((f.pts[i]! + f.pts[j]!) / 2) * k, my = ((f.pts[i + 1]! + f.pts[j + 1]!) / 2) * k;
        worst = Math.max(worst, Math.abs(Math.hypot(mx, my) - r));
      }
      // (the chord's middle is off the curve by at most the tolerance; the curves themselves are off a true circle by 0.03 % of r)
      expect(worst, `at ${s} px per unit`).toBeLessThanOrEqual(FLAT_TOLERANCE_PX + 3e-4 * r);
    }
  });
});

describe("cellFramer", () => {
  it("places every cell as cellFrame does, far from the origin and deep", () => {
    const r = rng(7);
    for (let n = 0; n < 20; n++) {
      const focus = { x: D.add(D.fromNumber(r() * 1e6), D.fromBigInt(1n << 200n, -100)), y: D.fromNumber(-r() * 1e6) };
      const cam = lookAt(focus, Math.floor(r() * 60) - 30, r());
      const vp = { width: 1200, height: 800 };
      const frameOf = cellFramer(cam, vp);
      const level = -Math.floor(r() * 40);
      const base = { ix: BigInt(Math.floor(r() * 1000)) << 120n, iy: -BigInt(Math.floor(r() * 1000)) };
      for (let k = 0; k < 30; k++) {
        const cell = { level, ix: base.ix + BigInt(Math.floor(r() * 64) - 32), iy: base.iy + BigInt(Math.floor(r() * 64) - 32), key: "", coarseKey: "", midKey: "" } as unknown as Parameters<typeof cellFrame>[0];
        const a = frameOf(cell), b = cellFrame(cell, cam, vp);
        expect(a.pxPerCell).toBe(b.pxPerCell);
        expect(Math.abs(a.x - b.x)).toBeLessThanOrEqual(1e-6 * Math.max(1, Math.abs(b.x)));
        expect(Math.abs(a.y - b.y)).toBeLessThanOrEqual(1e-6 * Math.max(1, Math.abs(b.y)));
      }
    }
  });
});
