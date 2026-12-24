import { describe, expect, it } from "vitest";
import { prefilter, watershed, watershedSteps } from "../../src/painting/colorize";

const W = 40, H = 40, R = { x0: 0, y0: 0, x1: W, y1: H };
// (line art: a square ring from 10 to 29, 2 px thick, with a gap at the top if asked)
const ring = (gap = 0): Uint8Array => {
  const a = new Uint8Array(W * H);
  for (let y = 10; y < 30; y++)
    for (let x = 10; x < 30; x++) {
      const edge = x < 12 || x >= 28 || y < 12 || y >= 28;
      if (edge && !(gap && y < 12 && x >= 20 && x < 20 + gap)) a[y * W + x] = 255;
    }
  return a;
};
const dot = (x: number, y: number): Uint8Array => {
  const s = new Uint8Array(W * H);
  for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) s[(y + j) * W + x + i] = 255;
  return s;
};
const heightOf = (alpha: Uint8Array, fuzzy = 0): Uint8Array => prefilter(alpha, W, R, { edgeDetection: false, edgeSize: 4, fuzzyRadius: fuzzy }).map((v) => 255 - v);

describe("the colorize mask's colour flow", () => {
  it("the prefilter makes the lines 0 and far from them 255", () => {
    const f = prefilter(ring(), W, R, { edgeDetection: false, edgeSize: 4, fuzzyRadius: 0 });
    expect([f[10 * W + 10], f[20 * W + 20], f[2 * W + 2]]).toEqual([0, 255, 255]);
  });
  it("a key stroke inside a closed ring colours the inside, one outside the outside", () => {
    const out = watershed(heightOf(ring()), W, H, R, [dot(20, 20), dot(4, 4)], 0);
    expect([out[20 * W + 20], out[14 * W + 14], out[2 * W + 37], out[36 * W + 3]]).toEqual([0, 0, 1, 1]);
  });
  it("in slices it says how far it is, and ends with the same colours as at once", () => {
    const N = 200, big = { x0: 0, y0: 0, x1: N, y1: N }, key = new Uint8Array(N * N);
    key[100 * N + 100] = 255;
    const g = watershedSteps(new Uint8Array(N * N), N, N, big, [key], 0), seen: number[] = [];
    let n = g.next();
    for (; !n.done; n = g.next()) seen.push(n.value);
    expect(seen.length).toBeGreaterThan(0);
    expect(seen.every((v, i) => v > 0 && v <= 1 && (i === 0 || v >= seen[i - 1]!))).toBe(true);
    expect([...n.value]).toEqual([...watershed(new Uint8Array(N * N), N, N, big, [key], 0)]);
  });
  it("one key stroke colours everything", () => {
    const out = watershed(heightOf(ring()), W, H, R, [dot(20, 20)], 0);
    expect(out.every((v) => v === 0)).toBe(true);
  });
  it("blurring closes a small gap in the line art", () => {
    const out = watershed(heightOf(ring(2), 6), W, H, R, [dot(20, 20), dot(4, 4)], 0.7);
    let inside = 0, n = 0;
    for (let y = 13; y < 27; y++) for (let x = 13; x < 27; x++) (n++, out[y * W + x] === 0 && inside++);
    expect(inside / n).toBeGreaterThan(0.95);
  });
});
