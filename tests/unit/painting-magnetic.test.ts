import { describe, expect, it } from "vitest";
import { MagneticWorker, logKernel } from "../../src/painting/magnetic";

describe("the Magnetic Selection tool's edge finder", () => {
  it("its kernel adds to nothing", () => {
    const { k } = logKernel(3);
    expect(Math.abs([...k].reduce((a, b) => a + b, 0))).toBeLessThan(1e-9);
  });
  it("the path keeps to the edge of a dark square rather than cutting across", () => {
    const w = 200, h = 200, g = new Uint8Array(w * h).fill(255);
    for (let y = 50; y < 150; y++) for (let x = 50; x < 150; x++) g[y * w + x] = 0;
    const m = new MagneticWorker(g, w, h);
    const path = m.edge(30, [50, 60], [140, 50], 3);
    expect(path[0]).toEqual([50, 60]);
    expect(path[path.length - 1]).toEqual([140, 50]);
    // (around the corner near (50, 50), not through the square's inside)
    for (const [x, y] of path) expect(Math.min(Math.abs(x - 50), Math.abs(y - 50), Math.abs(x - 149), Math.abs(y - 149))).toBeLessThan(6);
    expect(m.intensity(50, 100)).toBeGreaterThan(m.intensity(100, 100));
  });
});
