import { expect, it } from "vitest";
import { contoursOf, outlineOf, thingAt, thingIn } from "../../src/assets/picture-shapes";

/** A red disc of radius 30 with a blue hole of radius 8 on a soft grey ground, 120 by 100 px. */
const W = 120, H = 100, picture = new Uint8ClampedArray(W * H * 4);
for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
  const r = Math.hypot(x + 0.5 - 60, y + 0.5 - 50), c = r < 8 ? [30, 60, 200] : r < 30 ? [200 + (x % 5), 40, 40] : [180 + (y % 7), 182, 184];
  picture.set([...c, 255], (y * W + x) * 4);
}
/** How far each node is from the middle of the disc. */
const radii = (n: ArrayLike<number>): number[] => Array.from({ length: n.length / 6 }, (_, i) => Math.hypot(n[i * 6]! - 60, n[i * 6 + 1]! - 50));

it("one thing in a picture is a smooth closed outline of few nodes, found by a point or by itself (GG2)", () => {
  for (const mask of [thingAt(picture, W, H, 40, 50, 15), thingIn(picture, W, H)]) {
    const [s, ...more] = outlineOf(mask, W, H, 1.5, false);
    expect(more).toEqual([]);
    expect(s!.closed).toBe(true);
    for (const r of radii(s!.n)) expect(Math.abs(r - 30)).toBeLessThan(2.5);
    expect(s!.n.length / 6).toBeGreaterThan(3);
    expect(s!.n.length / 6).toBeLessThanOrEqual(12);
  }
  expect(outlineOf(thingAt(picture, W, H, 40, 50, 15), W, H, 1.5, true)).toHaveLength(2); // (its hole too)
});

it("the contours of a picture are open lines along its edges (GG3)", () => {
  const lines = contoursOf(picture, W, H, 0.5, 12);
  expect(lines.length).toBeGreaterThan(0);
  expect(lines.length).toBeLessThan(8);
  for (const l of lines) for (const r of radii(l.n)) { expect(Math.min(Math.abs(r - 30), Math.abs(r - 8)), `a node ${r} from the middle`).toBeLessThan(3); }
  expect(contoursOf(new Uint8ClampedArray(W * H * 4).fill(200), W, H, 1, 5)).toEqual([]);
});
