import { describe, expect, test } from "vitest";
import { DEFAULT_CURVE, cleanCurve, curveAt, movePoint } from "../../src/painting/curve";
import { Stabilizer, cleanPoints, dabBox, placeDabs } from "../../src/painting/stroke";
import { TileBank, tileDiff, tilesIn, TILE } from "../../src/painting/tiles";
import { encodeGif, makePalette } from "../../src/painting/gif";
import { readStack, stackXml, parseXml } from "../../src/painting/ora";
import { STARTER_BRUSHES, brushById, dabOpacity, dabSize } from "../../src/painting/brushes";
import { PAINTING_ACTIONS, ACTION_IDS } from "../../src/painting/actions";
import { ICONS } from "../../src/ui/icons";
import type { LayerMeta } from "../../src/painting/engine";
import { Coverage, outline, profile } from "../../src/painting/raster";

describe("pressure curves", () => {
  test("the default curve starts at 0, ends at 1 and grows", () => {
    expect(curveAt(DEFAULT_CURVE, 0)).toBe(0);
    expect(curveAt(DEFAULT_CURVE, 1)).toBe(1);
    let last = -1;
    for (let i = 0; i <= 20; i++) {
      const v = curveAt(DEFAULT_CURVE, i / 20);
      expect(v).toBeGreaterThanOrEqual(last);
      last = v;
    }
  });
  test("a curve given from outside is made safe, or refused", () => {
    expect(cleanCurve([[0.2, 2], [0.8, -1]])).toEqual([[0, 1], [1, 0]]);
    expect(cleanCurve([[0, 0]])).toBeNull();
    expect(cleanCurve("x")).toBeNull();
    expect(cleanCurve([[0, 0], [Number.NaN, 1]])).toBeNull();
  });
  test("a point moves between its neighbours; the ends only up and down", () => {
    const c = movePoint([[0, 0], [0.5, 0.5], [1, 1]], 1, 2, 0.9);
    expect(c[1]![0]).toBeLessThan(1);
    expect(c[1]![1]).toBe(0.9);
    expect(movePoint(c, 0, 0.4, 0.3)[0]).toEqual([0, 0.3]);
  });
});

describe("dabs along a stroke", () => {
  test("evenly spaced, the first on the first point", () => {
    const { dabs } = placeDabs([[0, 0, 1], [100, 0, 1]], () => 10);
    expect(dabs.length).toBe(11);
    expect(dabs[0]).toMatchObject({ x: 0, y: 0 });
    for (let i = 1; i < dabs.length; i++) expect(dabs[i]!.x - dabs[i - 1]!.x).toBeCloseTo(10);
  });
  test("a stroke painted in parts puts its dabs where one painted whole would", () => {
    const pts: Array<[number, number, number]> = [[0, 0, 0.2], [37, 5, 0.6], [80, 30, 1], [133, 31, 0.4]];
    const whole = placeDabs(pts, (p) => 4 + p * 6).dabs;
    const a = placeDabs(pts.slice(0, 2), (p) => 4 + p * 6);
    const b = placeDabs(pts.slice(1), (p) => 4 + p * 6, a.carry, false);
    const parts = [...a.dabs, ...b.dabs];
    expect(parts.length).toBe(whole.length);
    parts.forEach((d, i) => expect(Math.hypot(d.x - whole[i]!.x, d.y - whole[i]!.y)).toBeLessThan(1e-6));
  });
  test("the box round the dabs takes the brush's reach", () => {
    expect(dabBox([{ x: 10, y: 20, p: 1, angle: 0 }], 5)).toEqual({ x0: 4, y0: 14, x1: 16, y1: 26 });
  });
  test("points from outside are checked", () => {
    expect(cleanPoints([[1, 2, 3]])).toEqual([[1, 2, 1]]);
    expect(cleanPoints([[1, 2]])).toEqual([[1, 2, 0.5]]);
    expect(cleanPoints([])).toBeNull();
    expect(cleanPoints([["a", 2]])).toBeNull();
    expect(cleanPoints([[1e9, 0]])).toBeNull();
  });
});

describe("the stabilizer", () => {
  test("off, it follows the pen", () => {
    const s = new Stabilizer(0);
    expect(s.push(5, 5, 1)).toEqual([5, 5, 1]);
    expect(s.push(50, 5, 1)).toEqual([50, 5, 1]);
  });
  test("on, the line trails the pen on its string and catches up when lifted", () => {
    const s = new Stabilizer(0.5);
    s.push(0, 0, 1);
    const [x] = s.push(100, 0, 1);
    expect(x).toBeCloseTo(100 - s.length);
    expect(s.finish(100, 0, 1)).toEqual([[100, 0, 1]]);
  });
  test("a small wobble inside the string does not move the line", () => {
    const s = new Stabilizer(0.5);
    s.push(0, 0, 1);
    expect(s.push(3, 2, 1)).toEqual([0, 0, 1]);
  });
});

describe("tiles", () => {
  test("the squares a box touches, inside the painting", () => {
    expect(tilesIn(0, 0, TILE, TILE, 1000, 1000)).toEqual(["0,0"]);
    expect(tilesIn(250, 250, 260, 260, 1000, 1000)).toEqual(["0,0", "1,0", "0,1", "1,1"]);
    expect(tilesIn(-50, -50, 10, 10, 1000, 1000)).toEqual(["0,0"]);
    expect(tilesIn(900, 900, 2000, 2000, 1000, 1000)).toEqual(["3,3"]);
  });
  test("a version is kept while anything holds it, and let go after", () => {
    const gone: string[] = [];
    const bank = new TileBank<string>((p) => gone.push(p));
    const a = bank.add("a");
    bank.hold(a);
    bank.release(a);
    expect(gone).toEqual([]);
    bank.release(a);
    expect(gone).toEqual(["a"]);
    expect(bank.size).toBe(0);
  });
  test("two maps' differences", () => {
    const d = tileDiff(new Map([["0,0", 1], ["1,0", 2]]), new Map([["0,0", 1], ["1,0", 3], ["2,0", 4]]));
    expect(d).toEqual([{ key: "1,0", from: 2, to: 3 }, { key: "2,0", from: undefined, to: 4 }]);
  });
});

describe("the timelapse GIF", () => {
  // (a small reader of what was written: the LZW codes back into the palette's indexes)
  function frames(bytes: Uint8Array): number[][] {
    let i = 13 + 768;
    const out: number[][] = [];
    while (i < bytes.length && bytes[i] !== 0x3b) {
      if (bytes[i] === 0x21) {
        i += 2;
        while (bytes[i]) i += bytes[i]! + 1;
        i++;
        continue;
      }
      expect(bytes[i]).toBe(0x2c);
      i += 10;
      const min = bytes[i++]!;
      const data: number[] = [];
      while (bytes[i]) {
        const n = bytes[i++]!;
        for (let k = 0; k < n; k++) data.push(bytes[i++]!);
      }
      i++;
      const clear = 1 << min, end = clear + 1;
      let size = min + 1, dict: number[][] = [], prev: number[] | null = null, pos = 0;
      const px: number[] = [];
      const reset = (): void => {
        dict = [];
        for (let c = 0; c < clear; c++) dict[c] = [c];
        dict[clear] = [];
        dict[end] = [];
        size = min + 1;
        prev = null;
      };
      reset();
      const read = (): number => {
        let v = 0;
        for (let k = 0; k < size; k++, pos++) v |= ((data[pos >> 3]! >> (pos & 7)) & 1) << k;
        return v;
      };
      for (;;) {
        const code = read();
        if (code === clear) {
          reset();
          continue;
        }
        if (code === end) break;
        const entry: number[] = dict[code] ?? [...prev!, prev![0]!];
        px.push(...entry);
        if (prev) dict.push([...prev, entry[0]!]);
        prev = entry;
        if (dict.length === 1 << size && size < 12) size++;
      }
      out.push(px);
    }
    return out;
  }
  test("written frames read back as the palette's colours, past a full dictionary", () => {
    const w = 97, h = 61;
    const make = (seed: number): { data: Uint8ClampedArray } => {
      const d = new Uint8ClampedArray(w * h * 4);
      let s = seed;
      for (let i = 0; i < w * h; i++) {
        s = (s * 1103515245 + 12345) & 0x7fffffff;
        const v = (s >> 8) % 300;
        d.set([v % 256, (v * 7) % 256, (v * 13) % 256, 255], i * 4);
      }
      return { data: d };
    };
    const fs = [make(1), make(2), make(3)];
    const back = frames(encodeGif(w, h, fs, 10));
    const pal = makePalette(fs);
    expect(back.length).toBe(3);
    back.forEach((f, n) => {
      const d = fs[n]!.data;
      for (let i = 0; i < w * h; i++) expect(f[i]).toBe(pal.index(d[i * 4]!, d[i * 4 + 1]!, d[i * 4 + 2]!));
    });
  });
});

describe("OpenRaster", () => {
  const layer = (id: string, name: string, more: Partial<LayerMeta> = {}): LayerMeta => ({ id, name, kind: "paint", visible: true, locked: false, alphaLock: false, opacity: 1, blend: "normal", tiles: new Map(), ...more });
  test("the list of layers reads back as written: order, groups, blend, opacity, locks, the active one", () => {
    const nodes: LayerMeta[] = [
      layer("a", "Paper"),
      { id: "g", name: "Shading & light", kind: "group", visible: true, locked: false, alphaLock: false, opacity: 0.5, blend: "multiply", children: [layer("b", "Shadows", { blend: "multiply" }), layer("c", "Light \"warm\"", { alphaLock: true, visible: false })] },
      layer("d", "Lines", { locked: true, opacity: 0.25 }),
    ];
    const xml = stackXml(800, 600, nodes, "c");
    const st = readStack(xml)!;
    expect(st.w).toBe(800);
    expect(st.h).toBe(600);
    const flat = (ns: LayerMeta[]): string[] => ns.flatMap((n) => [n.name, ...(n.children ? flat(n.children) : [])]);
    expect(flat(st.nodes)).toEqual(["Paper", "Shading & light", "Shadows", "Light \"warm\"", "Lines"]);
    const g = st.nodes[1]!;
    expect(g).toMatchObject({ kind: "group", opacity: 0.5, blend: "multiply" });
    expect(g.children![1]).toMatchObject({ alphaLock: true, visible: false });
    expect(st.nodes[2]).toMatchObject({ locked: true, opacity: 0.25 });
    expect(st.active).toBe(g.children![1]!.id);
    expect(st.files.size).toBe(4);
  });
  test("a stack as other programs write it (attributes in single quotes, offsets, comments)", () => {
    const st = readStack(`<?xml version='1.0'?><!-- made elsewhere --><image w='10' h='20'><stack><layer name='Top' src='data/1.png' x='3' y='4' composite-op='svg:screen'/><layer name='Bottom' src='data/2.png'/></stack></image>`)!;
    expect(st.nodes.map((n) => n.name)).toEqual(["Bottom", "Top"]);
    expect(st.nodes[1]!.blend).toBe("screen");
    expect([...st.files.values()][0]).toEqual({ src: "data/1.png", x: 3, y: 4 });
  });
  test("layers of other kinds and their masks read back as written", () => {
    const nodes: LayerMeta[] = [
      layer("p", "Paper", { label: 3, inherit: true, masks: [{ id: "m1", name: "Transparency mask", kind: "mask", mask: "transparency", visible: true, locked: false, alphaLock: false, opacity: 1, blend: "normal", tiles: new Map() }, { id: "m2", name: "Colour overlay mask", kind: "mask", mask: "overlay", fill: "#ff8000", visible: true, locked: false, alphaLock: false, opacity: 0.5, blend: "normal" }] }),
      { id: "f", name: "Warm", kind: "fill", fill: "#c08040", visible: true, locked: false, alphaLock: false, opacity: 1, blend: "multiply" },
      { id: "k", name: "Paper (clone)", kind: "clone", source: "p", visible: true, locked: false, alphaLock: false, opacity: 1, blend: "normal" },
      { id: "g", name: "Pass", kind: "group", passThrough: true, visible: true, locked: false, alphaLock: false, opacity: 1, blend: "normal", children: [{ id: "h", name: "Hue", kind: "filter", filter: { id: "hsv", values: { hue: 30 } }, visible: true, locked: false, alphaLock: false, opacity: 1, blend: "normal" }] },
    ];
    const st = readStack(stackXml(64, 64, nodes, "p"))!;
    const [p, f, k, g] = st.nodes;
    expect(p).toMatchObject({ id: "p", kind: "paint", label: 3, inherit: true });
    expect(p!.masks!.map((m) => [m.mask, m.opacity])).toEqual([["transparency", 1], ["overlay", 0.5]]);
    expect(p!.masks![1]!.fill).toBe("#ff8000");
    expect(f).toMatchObject({ kind: "fill", fill: "#c08040", blend: "multiply" });
    expect(k).toMatchObject({ kind: "clone", source: "p" });
    expect(g).toMatchObject({ kind: "group", passThrough: true });
    expect(g!.children![0]).toMatchObject({ kind: "filter", filter: { id: "hsv", values: { hue: 30 } } });
  });
  test("what is not a stack is refused", () => {
    expect(readStack("<html></html>")).toBeNull();
    expect(readStack("<image w='0' h='4'><stack/></image>")).toBeNull();
    expect(parseXml("")).toBeNull();
  });
});

describe("brushes and actions", () => {
  test("each starter brush has a sensible size at every pressure", () => {
    expect(STARTER_BRUSHES.length).toBeGreaterThanOrEqual(12);
    for (const b of STARTER_BRUSHES) for (const p of [0, 0.5, 1]) expect(dabSize(b, b.size, p)).toBeGreaterThan(0);
    expect(new Set(STARTER_BRUSHES.map((b) => b.id)).size).toBe(STARTER_BRUSHES.length);
  });
  test("pressure for size and for opacity, each on or off per brush, with the part left at the lightest pressure", () => {
    const b = brushById("round-hard")!;
    expect(dabOpacity(b, 0.2)).toBe(1); // (off: pressure leaves the opacity)
    const on = { ...b, opacityPressure: 0.25 };
    expect(dabOpacity(on, 0)).toBeCloseTo(0.25);
    expect(dabOpacity(on, 1)).toBe(1);
    expect(dabSize({ ...b, sizePressure: null }, 40, 0.1)).toBe(40);
    expect(dabSize({ ...b, sizePressure: 0.5 }, 40, 0)).toBe(20);
    // a dab with a lower opacity builds up to it, never past it, however often it passes
    const c = new Coverage(16, 16);
    for (let i = 0; i < 40; i++) c.dab(8, 8, { size: 8, hardness: 1, roundness: 1, angle: 0 }, 1, 0, 0.4);
    expect(c.at(8, 8)).toBeCloseTo(0.4, 3);
  });
  test("every action has a name of three words at most, a hint, and an icon the app has", () => {
    for (const a of ACTION_IDS) {
      const s = PAINTING_ACTIONS[a];
      expect(s.title.split(" ").length, a).toBeLessThanOrEqual(3);
      expect(s.hint.length, a).toBeGreaterThan(0);
      expect((ICONS as Record<string, string>)[s.icon], `${a}: ${s.icon}`).toBeTruthy();
    }
  });
});

describe("the brush mask and a stroke's coverage", () => {
  test("full at the centre, nothing at the edge, falling smoothly between, for every hardness and size", () => {
    for (const hardness of [0, 0.3, 0.7, 0.92, 1])
      for (const r of [0.75, 1.5, 3, 10, 50, 150]) {
        const lut = profile(r, hardness);
        expect(lut[0]!, `${hardness} ${r}`).toBeGreaterThan(hardness > 0.5 ? 0.98 : 0.6);
        expect(lut[lut.length - 1]!).toBe(0);
        for (let i = 1; i < lut.length; i++) expect(lut[i]!, `${hardness} ${r} at ${i}`).toBeLessThanOrEqual(lut[i - 1]! + 1e-6);
        // (no step: neighbouring samples, a quarter pixel apart, never differ by more than the last pixel's fade allows)
        for (let i = 1; i < lut.length; i++) expect(lut[i - 1]! - lut[i]!).toBeLessThanOrEqual(0.34);
      }
  });
  test("a dab lands where it is put, to the part of a pixel, and dabs build up to full but never past it", () => {
    const c = new Coverage(64, 64);
    c.dab(20.5, 20.5, { size: 6, hardness: 0.9, roundness: 1, angle: 0 }, 1, 0);
    expect(c.at(20, 20)).toBeGreaterThan(0.95);
    expect(c.at(20, 20)).toBeCloseTo(c.at(20, 20), 6);
    // (symmetric about its centre: the pixels left and right of it are alike)
    expect(c.at(18, 20)).toBeCloseTo(c.at(22, 20), 5);
    expect(c.at(30, 20)).toBe(0);
    const d = new Coverage(64, 64);
    d.dab(10.25, 10.5, { size: 4, hardness: 0.9, roundness: 1, angle: 0 }, 1, 0);
    // (a quarter pixel left of the middle of pixel 10: more on pixel 9 than on pixel 11)
    expect(d.at(9, 10)).toBeGreaterThan(d.at(11, 10));
    const e = new Coverage(64, 64);
    for (let i = 0; i < 50; i++) e.dab(32, 32, { size: 20, hardness: 0, roundness: 1, angle: 0 }, 0.3, 0);
    expect(e.at(32, 32)).toBeLessThanOrEqual(1);
    expect(e.at(32, 32)).toBeGreaterThan(0.99);
  });
  test("a dab smaller than a pixel keeps a little coverage instead of vanishing", () => {
    const c = new Coverage(8, 8);
    c.dab(4, 4, { size: 0.5, hardness: 1, roundness: 1, angle: 0 }, 1, 0);
    expect(c.at(3, 3) + c.at(4, 4)).toBeGreaterThan(0);
  });
  test("the selection's edge: a closed loop round a square, half a pixel out of its pixels", () => {
    const w = 10, h = 10, a = new Uint8Array(w * h);
    for (let y = 3; y < 7; y++) for (let x = 3; x < 7; x++) a[y * w + x] = 255;
    const seg = outline(a, w, h);
    expect(seg.length / 4).toBe(16);
    for (let i = 0; i < seg.length; i += 2) {
      expect(seg[i]!).toBeGreaterThanOrEqual(3);
      expect(seg[i]!).toBeLessThanOrEqual(7);
    }
  });
});
