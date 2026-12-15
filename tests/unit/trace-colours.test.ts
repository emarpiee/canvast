import { describe, expect, it } from "vitest";
import { traceColours } from "../../src/assets/trace-colours";
import { NODE, geometryBounds } from "../../src/doc/path";

describe("a picture traced into flat colours", () => {
  it("puts the main colour at the back and each other over it, where it is, holes kept and specks left out", () => {
    const w = 60, h = 40, px = new Uint8ClampedArray(w * h * 4);
    const set = (x: number, y: number, c: readonly number[]): void => c.forEach((v, i) => (px[(y * w + x) * 4 + i] = v));
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const ring = x >= 10 && x < 40 && y >= 5 && y < 35 && !(x >= 20 && x < 30 && y >= 15 && y < 25);
      set(x, y, ring ? [255, 0, 0, 255] : [255, 255, 255, 255]);
    }
    set(50, 20, [255, 0, 0, 255]); // a speck
    const out = traceColours(px, w, h, 2, 6);
    expect(out.map((t) => t.colour)).toEqual(["#ffffff", "#ff0000"]);
    const [back, red] = [geometryBounds(out[0]!.sub), geometryBounds(out[1]!.sub)];
    expect([back.minX, back.minY, back.maxX, back.maxY]).toEqual([0, 0, w, h]);
    expect(out[1]!.sub).toHaveLength(2); // (its outline and its hole)
    expect([red.minX, red.minY, red.maxX, red.maxY]).toEqual([10, 5, 40, 35]);
    expect(out[1]!.sub.map((s) => s.n.length / NODE)).toEqual([4, 4]); // (square corners stay corners)
  });
  it("draws a round shape round, with few nodes", () => {
    const w = 80, px = new Uint8ClampedArray(w * w * 4);
    for (let y = 0; y < w; y++) for (let x = 0; x < w; x++) px.set(Math.hypot(x + 0.5 - 40, y + 0.5 - 40) < 30 ? [0, 0, 255, 255] : [255, 255, 255, 255], (y * w + x) * 4);
    const disc = traceColours(px, w, w, 2, 6)[1]!.sub[0]!;
    expect(disc.n.length / NODE).toBeLessThan(20);
    for (let i = 0; i < disc.n.length; i += NODE) expect(Math.abs(Math.hypot(disc.n[i]! - 40, disc.n[i + 1]! - 40) - 30)).toBeLessThan(1.2);
  });
  it("makes nothing of see-through px", () => expect(traceColours(new Uint8ClampedArray(400), 10, 10, 4, 1)).toEqual([]));
});
