import { describe, expect, it } from "vitest";
import { native, startNativeDab } from "../../src/painting/native-dab";
import { borderMask, featherMask, growMask, shrinkMask, smoothMask, type SelMask } from "../../src/painting/select-filters";

// (a small random selection: blobs, some half selected)
const make = (w: number, h: number, seed: number, soft = false): SelMask => {
  let s = seed;
  const rnd = (): number => ((s = (s * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
  const a = new Uint8Array(w * h);
  for (let k = 0; k < 4; k++) {
    const cx = rnd() * w, cy = rnd() * h, r = 1 + rnd() * 5;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if ((x - cx) ** 2 + (y - cy) ** 2 <= r * r) a[y * w + x] = soft ? Math.floor(rnd() * 256) : 255;
  }
  return { w, h, a };
};
const circ = (r: number, i: number): number => Math.floor(Math.sqrt(r * r - (i === 0 ? 0 : Math.abs(i) - 0.5) ** 2) + 0.5);

/** The plain definition: the best value under the round brush (outside: nothing, or the edge going on). */
const plain = (m: SelMask, r: number, grow: boolean, edge: boolean): Uint8Array => {
  const out = new Uint8Array(m.w * m.h);
  const at = (x: number, y: number): number => {
    if (edge) return m.a[Math.min(m.h - 1, Math.max(0, y)) * m.w + Math.min(m.w - 1, Math.max(0, x))]!;
    return x < 0 || y < 0 || x >= m.w || y >= m.h ? 0 : m.a[y * m.w + x]!;
  };
  for (let y = 0; y < m.h; y++)
    for (let x = 0; x < m.w; x++) {
      let b = grow ? 0 : 255;
      for (let i = -r; i <= r; i++) for (let j = -circ(r, i); j <= circ(r, i); j++) b = grow ? Math.max(b, at(x + i, y + j)) : Math.min(b, at(x + i, y + j));
      out[y * m.w + x] = b;
    }
  return out;
};

describe("selection grow and shrink", () => {
  for (const soft of [false, true])
    for (const r of [1, 2, 3, 5, 9])
      it(`match the round brush (radius ${r}${soft ? ", half selected" : ""})`, () => {
        for (let seed = 1; seed < 6; seed++) {
          const g = make(23, 17, seed * 7 + r, soft);
          const want = plain(g, r, true, false);
          growMask(g, r);
          expect([...g.a]).toEqual([...want]);
          for (const fromBorder of [true, false]) {
            const s = make(23, 17, seed * 11 + r, soft);
            const want2 = plain(s, r, false, !fromBorder);
            shrinkMask(s, r, fromBorder);
            expect([...s.a]).toEqual([...want2]);
          }
        }
      });
  it("shrinks from the painting's edge only when asked", () => {
    const all = (): SelMask => ({ w: 10, h: 8, a: new Uint8Array(80).fill(255) });
    const a = all();
    shrinkMask(a, 2, true);
    expect(a.a[0]).toBe(0);
    expect(a.a[4 * 10 + 5]).toBe(255);
    const b = all();
    shrinkMask(b, 2, false);
    expect([...b.a].every((v) => v === 255)).toBe(true);
  });
});

describe("selection border", () => {
  it("is the edge alone at width 1", () => {
    const m: SelMask = { w: 7, h: 7, a: new Uint8Array(49) };
    for (let y = 1; y < 6; y++) for (let x = 1; x < 6; x++) m.a[y * 7 + x] = 255;
    borderMask(m, 1, false);
    expect(m.a[1 * 7 + 1]).toBe(255);
    expect(m.a[3 * 7 + 3]).toBe(0);
    expect(m.a[0]).toBe(0);
  });
  it("is a band either side of the edge, softened outside with anti-aliasing", () => {
    const m: SelMask = { w: 30, h: 30, a: new Uint8Array(900) };
    for (let y = 10; y < 20; y++) for (let x = 10; x < 20; x++) m.a[y * 30 + x] = 255;
    const hard: SelMask = { ...m, a: m.a.slice() };
    borderMask(hard, 3, false);
    // (the edge pixel, 2 px out, 2 px in, nothing 5 px out, nothing in the middle)
    expect(hard.a[15 * 30 + 10]).toBe(255);
    expect(hard.a[15 * 30 + 8]).toBe(255);
    expect(hard.a[15 * 30 + 12]).toBe(255);
    expect(hard.a[15 * 30 + 5]).toBe(0);
    expect(hard.a[15 * 30 + 15]).toBe(0);
    borderMask(m, 3, true);
    // (2 px across and down from the corner: 2.83 px, so 1 - 2.83 + 2 of the way in; 3 px straight out: not in)
    expect(m.a[8 * 30 + 8]).toBe(Math.floor((3 - Math.SQRT2 * 2) * 255 + 0.5));
    expect(m.a[15 * 30 + 7]).toBe(0);
    expect(m.a[15 * 30 + 8]).toBe(255);
  });
});

describe("selection feather and smooth", () => {
  it("feather softens an edge and keeps the middle", () => {
    const m: SelMask = { w: 40, h: 40, a: new Uint8Array(1600) };
    for (let y = 10; y < 30; y++) for (let x = 10; x < 30; x++) m.a[y * 40 + x] = 255;
    featherMask(m, 4);
    expect(m.a[20 * 40 + 20]).toBe(255);
    const e = m.a[20 * 40 + 10]!;
    expect(e).toBeGreaterThan(64);
    expect(e).toBeLessThan(255);
    expect(m.a[20 * 40 + 8]).toBeGreaterThan(0);
    expect(m.a[20 * 40 + 4]).toBe(0);
  });
  it("smooth is the 3 by 3 average, rounded down", () => {
    const m: SelMask = { w: 5, h: 5, a: new Uint8Array(25) };
    m.a[12] = 255;
    smoothMask(m);
    expect(m.a[12]).toBe(28);
    expect(m.a[6]).toBe(28);
    expect(m.a[0]).toBe(0);
  });
  it("in the compiled code gives the very same bytes: Grow, Shrink both ways, Border both ways and Feather, hard and soft, at the edge", async () => {
    await startNativeDab();
    const edits: Array<[string, (m: SelMask, r: number) => void]> = [
      ["grow", (m, r) => growMask(m, r)],
      ["shrink", (m, r) => shrinkMask(m, r, true)],
      ["shrink, edge kept", (m, r) => shrinkMask(m, r, false)],
      ["border", (m, r) => borderMask(m, r, false)],
      ["border, smooth", (m, r) => borderMask(m, r, true)],
      ["feather", (m, r) => featherMask(m, r)],
    ];
    for (const soft of [false, true])
      for (const r of [1, 3, 9, 30])
        for (const [name, edit] of edits) {
          const js = make(70, 50, 9, soft), rs = make(70, 50, 9, soft);
          native.on = false;
          edit(js, r);
          native.on = true;
          edit(rs, r);
          expect(rs.a, `${name} ${r}${soft ? " soft" : ""}`).toEqual(js.a);
        }
  });
});
