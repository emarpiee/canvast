import { describe, expect, it } from "vitest";
import { adjustRegion, antiAliasMask, differencer, floodRegion, opacityOf, similarRegion, type Pixels } from "../../src/painting/fill";
import { labOf } from "../../src/painting/lab";

const pic = (w: number, h: number, at: (x: number, y: number) => readonly [number, number, number, number]): Pixels => {
  const d = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) d.set(at(x, y), (y * w + x) * 4);
  return { w, h, d };
};
const count = (m: Uint8Array): number => m.reduce((s, v) => s + (v ? 1 : 0), 0);
const WHITE = [255, 255, 255, 255] as const, BLACK = [0, 0, 0, 255] as const, CLEAR = [0, 0, 0, 0] as const;

describe("how different two colours are", () => {
  it("is their distance in Lab, 0 for the same colour, and alpha alone when either is clear", () => {
    const d = differencer(WHITE, 8);
    expect(d(Uint8Array.from(WHITE), 0)).toBe(0);
    expect(d(Uint8Array.from(BLACK), 0)).toBe(100);
    expect(d(Uint8Array.from(CLEAR), 0)).toBe(100);
    expect(differencer(CLEAR, 8)(Uint8Array.from([255, 0, 0, 0]), 0)).toBe(0);
    expect(labOf(255, 255, 255)[0]).toBeCloseTo(100, 3);
    // (a threshold of 1: only the very same colour)
    expect(differencer(WHITE, 1)(Uint8Array.from([254, 255, 255, 255]), 0)).toBe(255);
  });
  it("takes all within the threshold, or less further away with spread", () => {
    expect(opacityOf(8, 100, false)(8)).toBe(255);
    expect(opacityOf(8, 100, false)(9)).toBe(0);
    expect(opacityOf(8, 50, false)(4)).toBe(255);
    expect(opacityOf(8, 50, false)(6)).toBe(127);
    expect(opacityOf(8, 100, true)(9)).toBe(255);
  });
});

describe("the flood fill", () => {
  // a white square with a black ring round its middle
  const ring = pic(40, 40, (x, y) => (Math.abs(Math.hypot(x - 20, y - 20) - 10) < 1.2 ? BLACK : WHITE));
  it("fills the region like the clicked pixel, up to the line", () => {
    const inside = floodRegion(ring, 20, 20, { threshold: 8, spread: 100 });
    const n = count(inside);
    expect(n).toBeGreaterThan(200);
    expect(n).toBeLessThan(400);
    expect(inside[0]).toBe(0);
    const outside = floodRegion(ring, 0, 0, { threshold: 8, spread: 100 });
    expect(outside[20 * 40 + 20]).toBe(0);
    expect(count(outside) + n + count(floodRegion(ring, 30, 20, { threshold: 8, spread: 100 }))).toBe(40 * 40);
  });
  it("fills up to a boundary colour, and only where the selection lets it", () => {
    const all = floodRegion(ring, 20, 20, { threshold: 8, spread: 100, boundary: BLACK });
    expect(all[20 * 40 + 20]).toBe(255);
    expect(all[20 * 40 + 30]).toBe(0);
    const within = new Uint8Array(1600);
    for (let y = 0; y < 40; y++) for (let x = 0; x < 20; x++) within[y * 40 + x] = 255;
    const half = floodRegion(ring, 0, 0, { threshold: 8, spread: 100, within });
    expect(half[5 * 40 + 30]).toBe(0);
    expect(half[5 * 40 + 5]).toBe(255);
  });
  it("closes a gap in the line art", () => {
    // (the ring with a 3 px gap at its right)
    const open = pic(40, 40, (x, y) => (Math.abs(Math.hypot(x - 20, y - 20) - 10) < 1.2 && !(x > 25 && Math.abs(y - 20) <= 1) ? BLACK : WHITE));
    const leaks = floodRegion(open, 20, 20, { threshold: 8, spread: 100 });
    expect(leaks[0]).toBe(255);
    const closed = floodRegion(open, 20, 20, { threshold: 8, spread: 100, closeGap: 5 });
    expect(closed[0]).toBe(0);
    expect(count(closed)).toBeGreaterThan(200);
  });
  it("finds every region of a similar colour", () => {
    const m = similarRegion(ring, BLACK, 8, 100);
    expect(count(m)).toBeGreaterThan(80);
    expect(m[20 * 40 + 20]).toBe(0);
  });
});

describe("the region adjusted", () => {
  it("grows, shrinks and smooths a stair-step edge", () => {
    const sq = (): { w: number; h: number; a: Uint8Array } => {
      const a = new Uint8Array(30 * 30);
      for (let y = 10; y < 20; y++) for (let x = 10; x < 20; x++) a[y * 30 + x] = 255;
      return { w: 30, h: 30, a };
    };
    const g = sq();
    adjustRegion(g, { grow: 2, stopAtDarkest: false, feather: 0, antiAlias: false }, null);
    expect(g.a[15 * 30 + 8]).toBe(255);
    const s = sq();
    adjustRegion(s, { grow: -2, stopAtDarkest: false, feather: 0, antiAlias: false }, null);
    expect(s.a[15 * 30 + 11]).toBe(0);
    // (a diagonal of steps: anti-aliasing leaves some pixels part-taken)
    const st = { w: 30, h: 30, a: new Uint8Array(900) };
    for (let y = 0; y < 30; y++) for (let x = 0; x < 30; x++) if (x < Math.floor(y / 3) + 8) st.a[y * 30 + x] = 255;
    antiAliasMask(st);
    expect([...st.a].some((v) => v > 0 && v < 255)).toBe(true);
  });
  it("stops growing at the darkest pixels", () => {
    // (a dark line 2 px right of the region: growing 4 stops at it)
    const ref = pic(20, 5, (x) => (x === 8 ? BLACK : WHITE));
    const m = { w: 20, h: 5, a: new Uint8Array(100) };
    for (let y = 0; y < 5; y++) for (let x = 0; x < 6; x++) m.a[y * 20 + x] = 255;
    adjustRegion(m, { grow: 4, stopAtDarkest: true, feather: 0, antiAlias: false }, ref);
    expect(m.a[2 * 20 + 8]).toBe(255);
    expect(m.a[2 * 20 + 9]).toBe(0);
  });
});
