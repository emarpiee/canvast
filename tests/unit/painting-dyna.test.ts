import { describe, expect, it } from "vitest";
import { Dyna, DYNA_DEFAULTS, cleanDyna } from "../../src/painting/dyna";

describe("the Dynamic Brush tool's weight", () => {
  it("follows the pointer slowly with mass, overshoots, and settles", () => {
    const d = new Dyna({ mass: 0.5, drag: 0.5 }, 1000, 1000, 0, 0);
    const xs: number[] = [];
    for (let i = 0; i < 400; i++) xs.push(d.push(100, 0)?.[0] ?? xs[xs.length - 1]!);
    expect(xs[0]).toBeLessThan(5);
    expect(Math.max(...xs)).toBeGreaterThan(100);
    expect(Math.abs(xs[xs.length - 1]! - 100)).toBeLessThan(1);
  });
  it("stays put while the pointer is on it", () => {
    expect(new Dyna(DYNA_DEFAULTS, 100, 100, 10, 10).push(10, 10)).toBeNull();
  });
  it("keeps stored options in range", () => {
    expect(cleanDyna({ mass: 3, drag: "x" })).toEqual({ mass: 1, drag: 0.98 });
  });
});
