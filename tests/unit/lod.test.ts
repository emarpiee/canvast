import { describe, expect, it } from "vitest";
import * as D from "../../src/core/dyadic";
import { lookAt } from "../../src/core/camera";
import type { PathObject } from "../../src/doc/model";
import { newObjectId } from "../../src/doc/model";
import { rectSubs } from "../../src/doc/path";
import { projectObject } from "../../src/render/projection";
import { drawObjects } from "../../src/render/scene-renderer";

const VP = { width: 800, height: 600 };
// (node has no Path2D: the exact drawing builds one; any method on it does nothing here)
(globalThis as { Path2D?: unknown }).Path2D ??= class { constructor() { return new Proxy(this, { get: (t, k) => (k in t ? (t as Record<string | symbol, unknown>)[k] : () => undefined) }); } };
const rect = (extra: Partial<PathObject> = {}): PathObject => ({ id: newObjectId(), kind: "path", anchor: { x: D.ZERO, y: D.ZERO }, unit: 0, z: 1, opacity: 1, attachmentTargetId: null, sub: rectSubs(0, 0, 200, 100), fill: "#ff0000", stroke: null, width: 2, ...extra });

/** A canvas that records what is called on it, with the alpha each fill was made at. */
function recorder(): { ctx: CanvasRenderingContext2D; calls: Array<[string, number]> } {
  const calls: Array<[string, number]> = [];
  const state: Record<string | symbol, unknown> = { globalAlpha: 1 };
  const ctx = new Proxy(state, {
    get: (t, k) => (k in t ? t[k] : (t[k] = (..._a: unknown[]) => void calls.push([String(k), t.globalAlpha as number]))),
    set: (t, k, v) => ((t[k] = v), true),
  }) as unknown as CanvasRenderingContext2D;
  return { ctx, calls };
}

describe("level of detail (as FigCraft's lod.rs)", () => {
  it("draws a shape under 2 px as its colour over its box in the view, and exactly in an export", () => {
    const po = projectObject(rect(), lookAt({ x: D.ZERO, y: D.ZERO }, -7), VP, { keepTiny: true })!;
    expect(po.box.maxX - po.box.minX).toBeLessThan(2);
    const view = recorder();
    drawObjects(view.ctx, [po], {} as never, VP, 1, {} as never, undefined, true);
    expect(view.calls.filter(([k]) => k === "fillRect")).toEqual([["fillRect", 1]]); // (a rectangle covers all of its box)
    expect(view.calls.some(([k]) => k === "fill")).toBe(false);
    const exported = recorder();
    drawObjects(exported.ctx, [po], {} as never, VP, 1, {} as never);
    expect(exported.calls.some(([k]) => k === "fillRect")).toBe(false);
  });
  it("keeps a shape of 2 px or more, and an outlined tiny one, exact", () => {
    const big = projectObject(rect(), lookAt({ x: D.ZERO, y: D.ZERO }, -5), VP, { keepTiny: true })!;
    const outlined = projectObject(rect({ stroke: "#000000" }), lookAt({ x: D.ZERO, y: D.ZERO }, -7), VP, { keepTiny: true })!;
    for (const po of [big, outlined]) {
      const r = recorder();
      drawObjects(r.ctx, [po], {} as never, VP, 1, {} as never, undefined, true);
      expect(r.calls.some(([k]) => k === "fillRect")).toBe(false);
    }
  });
});
