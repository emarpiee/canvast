import { describe, expect, test } from "vitest";
import { DEFAULT_CURVE, cleanCurve, curveAt, movePoint } from "../../src/painting/curve";
import { cleanPoints, dabBox, placeDabs, type StrokePoint } from "../../src/painting/stroke";
import { DEFAULT_SMOOTHING, Smoother, SpeedSmoother, cleanSmoothing, penSettings } from "../../src/painting/smoothing";
import { TileBank, tileDiff, tilesIn, TILE } from "../../src/painting/tiles";
import { encodeGif, makePalette } from "../../src/painting/gif";
import { native, startNativeDab } from "../../src/painting/native-dab";
import { readStack, stackXml, parseXml } from "../../src/painting/ora";
import { STARTER_BRUSHES, brushById, dabLook, dabOpacity, dabSize, makeBrush, rotationAt, sizeLike, spacingOf, withPressure, type DabInput } from "../../src/painting/brushes";
import { addTipPicture, adjustedGreys, autoShape, autoTip, colourTip, pictureShape, tipApplication, tipPicture, type Shape } from "../../src/painting/tip";
import { parseCurve, spline } from "../../src/painting/curve";
import { PAINTING_ACTIONS, ACTION_IDS } from "../../src/painting/actions";
import { ICONS } from "../../src/ui/icons";
import type { LayerMeta } from "../../src/painting/engine";
import { Coverage, flowMode, outline, plainLook } from "../../src/painting/raster";
import { withImageData } from "./image-data";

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
  test("with Update Between Dabs, the spacing is worked out again at a move's end once 50 ms pass with no dab, as the original's", () => {
    // (a wide gap at first; slow moves of 2 px every 30 ms lay no dab, so after the second move (60 ms) the gap is worked out again)
    let gap = 100;
    const seen: number[] = [];
    const pts: StrokePoint[] = [[0, 0, 1, 0], [2, 0, 1, 30], [4, 0, 1, 60], [6, 0, 1, 90], [20, 0, 1, 120]];
    const r = placeDabs(pts, () => gap, 0, true, 0, undefined, undefined, { every: 50, carry: 0, at: (d) => (seen.push(d.time), (gap = 5)) });
    expect(seen).toEqual([60]);
    expect(r.dabs.map((d) => Math.round(d.x * 1e6) / 1e6)).toEqual([0, 5, 10, 15, 20]);
    // (without it the first gap stays until a dab is laid)
    gap = 100;
    expect(placeDabs(pts, () => gap).dabs.length).toBe(1);
  });
  test("the box round the dabs takes the brush's reach", () => {
    expect(dabBox([{ x: 10, y: 20, p: 1, angle: 0, time: 0, tiltX: 0, tiltY: 0, twist: 0, tangential: 0, distance: 0 }], 5)).toEqual({ x0: 4, y0: 14, x1: 16, y1: 26 });
  });
  test("points from outside are checked", () => {
    expect(cleanPoints([[1, 2, 3]])).toEqual([[1, 2, 1]]);
    expect(cleanPoints([[1, 2]])).toEqual([[1, 2, 0.5]]);
    expect(cleanPoints([])).toBeNull();
    expect(cleanPoints([["a", 2]])).toBeNull();
    expect(cleanPoints([[1e9, 0]])).toBeNull();
  });
});

describe("brush smoothing (Tool Options)", () => {
  const P = (x: number, y: number, t: number, p = 1): StrokePoint => [x, y, p, t] as unknown as StrokePoint;
  const run = (type: "none" | "basic" | "weighted" | "stabilizer", pts: StrokePoint[], more = {}): StrokePoint[] => {
    const s = new Smoother(cleanSmoothing({ ...DEFAULT_SMOOTHING, type, ...more }), 1);
    const out = [...s.start(pts[0]!, 0)];
    pts.slice(1).forEach((q, i) => out.push(...s.push(q, (i + 1) * 8)));
    out.push(...s.finish(null, pts.length * 8));
    return out;
  };
  test("the original's defaults: Basic, 50 and 50 (distances, or the stabilizer's sample counts) linked, and a 50 px delay", () => {
    expect(cleanSmoothing(undefined)).toEqual({ type: "basic", distanceMin: 50, distanceMax: 50, linked: true, tail: 0.15, smoothPressure: false, scalable: true, delay: true, delayDistance: 50, finish: true, sensors: true });
    expect(cleanSmoothing({ type: "nope", distanceMin: 1, delayDistance: 9999 })).toMatchObject({ type: "basic", distanceMin: 3, delayDistance: 500 });
  });
  test("none: the pen's points as they are", () => {
    expect(run("none", [P(0, 0, 0), P(10, 0, 8), P(20, 5, 16)]).map((q) => [q[0], q[1]])).toEqual([[0, 0], [10, 0], [20, 5]]);
  });
  test("basic: a straight line stays straight, a curve goes through the pen's points and ends at the last", () => {
    const line = run("basic", Array.from({ length: 10 }, (_, i) => P(i * 10, 0, i * 8)));
    expect(line.every((q) => Math.abs(q[1]) < 1e-9)).toBe(true);
    expect(line.at(-1)!.slice(0, 2)).toEqual([90, 0]);
    const arc = Array.from({ length: 12 }, (_, i) => P(100 * Math.cos(i / 6), 100 * Math.sin(i / 6), i * 8));
    const out = run("basic", arc);
    expect(out.length).toBeGreaterThan(arc.length); // (points in between, along the curve)
    for (const q of out) expect(Math.hypot(q[0], q[1])).toBeGreaterThan(97);
    expect(out.at(-1)![0]).toBeCloseTo(arc.at(-1)![0]);
  });
  test("weighted: a zigzag is pulled toward a calm line", () => {
    const zig = Array.from({ length: 30 }, (_, i) => P(i * 4, i % 2 ? 6 : -6, i * 8));
    const out = run("weighted", zig, { distanceMin: 40, distanceMax: 40 });
    const late = out.filter((q) => q[0] > 40 && q[0] < 100);
    expect(Math.max(...late.map((q) => Math.abs(q[1])))).toBeLessThan(4);
  });
  test("stabilizer: the line waits while the pen is inside the delay, follows the average of its places, catches up while the pen rests, and the finish line reaches it", () => {
    const s = new Smoother(cleanSmoothing({ type: "stabilizer", distanceMin: 10, distanceMax: 10, delayDistance: 20 }), 1);
    s.start(P(0, 0, 0), 0);
    expect(s.push(P(10, 0, 5), 5)).toEqual([]); // (10 px: inside the 20 px delay)
    const went = s.push(P(100, 0, 10), 10);
    expect(went.length).toBeGreaterThan(0);
    const first = went.at(-1)![0];
    expect(first).toBeLessThan(100); // (an average of the places before)
    const rested = s.tick(40); // (the pen rests: the clock goes on sampling it, until the line is the delay away from it)
    expect(rested.at(-1)![0]).toBeGreaterThan(first);
    expect(rested.at(-1)![0]).toBeCloseTo(80, 0);
    // without the delay, the finish line reaches the pen
    const f = new Smoother(cleanSmoothing({ type: "stabilizer", distanceMin: 10, distanceMax: 10, delay: false }), 1);
    f.start(P(0, 0, 0), 0);
    f.push(P(100, 0, 5), 5);
    expect(f.finish(null, 6).at(-1)![0]).toBeCloseTo(100, 0);
    // places given at one time (a late frame's bunch) all reach the line: none is dropped, so a curve stays a curve
    const g = new Smoother(cleanSmoothing({ type: "stabilizer", distanceMin: 1, distanceMax: 1, delay: false }), 1);
    g.start(P(0, 0, 0), 0);
    const out = [...g.push(P(10, 10, 1), 20), ...g.push(P(20, 0, 2), 20), ...g.push(P(30, 10, 3), 20), ...g.tick(40)];
    expect(out.some((q) => Math.abs(q[0] - 20) < 1 && Math.abs(q[1]) < 1)).toBe(true);
  });
  test("the pen's speed, as the original's speed smoother: over the last few moves at the pen's steady time between them, over the fastest set", () => {
    const v = new SpeedSmoother();
    expect(v.next(0, 0, 0)).toBe(0);
    // (10 px every 10 ms: 1 px per ms; a late, bunched move does not make it jump)
    for (let i = 1; i <= 20; i++) v.next(i * 10, 0, i * 10);
    expect(v.next(210, 0, 210)).toBeCloseTo(1, 5);
    expect(v.next(220, 0, 290)).toBeCloseTo(1, 5);
    expect(v.normalized).toBeCloseTo(1 / 30, 5);
    penSettings.max = 10;
    expect(v.normalized).toBeCloseTo(0.1, 5);
    penSettings.max = 30;
    // (the same place again: skipped)
    expect(v.next(220, 0, 300)).toBeCloseTo(1, 5);
  });
  test("pixel: one-pixel lines with no L corners; a pixel beside the last one waits, and the one the pen reaches from it in a step takes its place", () => {
    const s = new Smoother(cleanSmoothing({ type: "pixel" }), 1);
    expect(s.start(P(0.2, 0.7, 0), 0)).toEqual([P(0.5, 0.5, 0)]);
    expect(s.push(P(1.4, 0.6, 1), 1)).toEqual([]); // (beside the last pixel: it waits)
    expect(s.push(P(1.6, 1.2, 2), 2)).toEqual([]); // (also beside it: it takes the waiting one's place, so no L corner)
    expect(s.push(P(3.5, 1.5, 3), 3)).toEqual([P(1.5, 1.5, 2), P(3.5, 1.5, 3)]); // (the pen moved on: the waiting pixel, then this one)
    expect(s.finish(P(4.2, 1.5, 4), 4)).toEqual([]); // (the last pixel still waiting is not drawn, as in the original)
  });
  test("distances on the screen follow the zoom when scalable", () => {
    const at = (zoom: number): number => {
      const s = new Smoother(cleanSmoothing({ type: "stabilizer", distanceMin: 3, distanceMax: 3, delayDistance: 20 }), zoom);
      s.start(P(0, 0, 0), 0);
      return s.push(P(15, 0, 5), 5).length;
    };
    expect(at(1)).toBe(0); // (15 px is inside 20 px)
    expect(at(2)).toBeGreaterThan(0); // (at 200 %, 20 screen px are 10 painting px)
  });
});

describe("tiles", () => {
  test("the squares a box touches, inside the painting", () => {
    expect(tilesIn(0, 0, TILE, TILE, 1000, 1000)).toEqual(["0,0"]);
    expect(tilesIn(TILE - 6, TILE - 6, TILE + 4, TILE + 4, 1000, 1000)).toEqual(["0,0", "1,0", "0,1", "1,1"]);
    expect(tilesIn(-50, -50, 10, 10, 1000, 1000)).toEqual(["0,0"]);
    const last = Math.ceil(1000 / TILE) - 1;
    expect(tilesIn(1000 - 5, 1000 - 5, 2000, 2000, 1000, 1000)).toEqual([`${last},${last}`]);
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
    // (its bytes counted, for undo's memory limit: what the layers hold now is left out of what history holds)
    const sized = new TileBank<string>(undefined, (p) => p.length);
    const x = sized.add("xxxx"), y = sized.add("yy");
    expect(sized.bytes).toBe(6);
    expect(sized.bytesOf(new Map([["0,0", y]]))).toBe(2);
    sized.release(x);
    expect(sized.bytes).toBe(2);
  });
  test("a layer's whole picture let go is made again from its squares only when asked for; drawing reads it without making it", async () => {
    const { LayerPics } = await import("../../src/painting/engine");
    const made: string[] = [];
    const pic = (id: string) => ({ id }) as unknown as HTMLCanvasElement;
    const pics = new LayerPics((id) => (made.push(id), pic(id)));
    pics.set("a", pic("a"));
    pics.set("b", pic("b"));
    pics.get("a");
    expect(pics.byUse()).toEqual(["b", "a"]);
    pics.cool("b");
    expect(pics.peek("b")).toBeUndefined();
    expect(pics.has("b") && pics.isCold("b")).toBe(true);
    expect(pics.ids().sort()).toEqual(["a", "b"]);
    expect(made).toEqual([]);
    expect(pics.get("b")).toBeTruthy();
    expect(made).toEqual(["b"]);
    expect(pics.isCold("b")).toBe(false);
    pics.delete("b");
    expect(pics.has("b")).toBe(false);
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
  test("written frames read back as the palette's colours, past a full dictionary; the compiled code writes the very same bytes", async () => {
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
    // (both ways: a few colours, thousands (each to its nearest), and many with the dictionary full again and again)
    await startNativeDab();
    const few = [0, 1].map((k) => ({ data: Uint8ClampedArray.from({ length: w * h * 4 }, (_, i) => (i % 4 === 3 ? 255 : ((i >> 6) + k) % 3 ? 40 : 200)) }));
    const many = [{ data: Uint8ClampedArray.from({ length: w * h * 4 }, (_, i) => (i % 4 === 3 ? 255 : Math.imul(i, 2654435761) >>> 24)) }];
    for (const set of [fs, few, many]) {
      native.on = false;
      const js = encodeGif(w, h, set, 10);
      native.on = true;
      expect(encodeGif(w, h, set, 10)).toEqual(js);
    }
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
  test("layers of other kinds and their masks read back as written", async () => {
    const { defaultValues } = await import("../../src/painting/filters");
    // (a filter's values of every kind: a number changed, the others at their defaults)
    const hsv = defaultValues("hsvadjustment"), num = Object.keys(hsv).find((k) => typeof hsv[k] === "number");
    if (num) hsv[num] = (hsv[num] as number) + 1;
    const nodes: LayerMeta[] = [
      layer("p", "Paper", { label: 3, inherit: true, masks: [{ id: "m1", name: "Transparency mask", kind: "mask", mask: "transparency", visible: true, locked: false, alphaLock: false, opacity: 1, blend: "normal", tiles: new Map() }, { id: "m2", name: "Colour overlay mask", kind: "mask", mask: "overlay", fill: "#ff8000", visible: true, locked: false, alphaLock: false, opacity: 0.5, blend: "normal" }] }),
      { id: "f", name: "Warm", kind: "fill", fill: "#c08040", visible: true, locked: false, alphaLock: false, opacity: 1, blend: "multiply" },
      { id: "k", name: "Paper (clone)", kind: "clone", source: "p", visible: true, locked: false, alphaLock: false, opacity: 1, blend: "normal" },
      { id: "g", name: "Pass", kind: "group", passThrough: true, visible: true, locked: false, alphaLock: false, opacity: 1, blend: "normal", children: [{ id: "h", name: "Hue", kind: "filter", filter: { id: "hsvadjustment", values: hsv }, visible: true, locked: false, alphaLock: false, opacity: 1, blend: "normal" }] },
    ];
    const st = readStack(stackXml(64, 64, nodes, "p"))!;
    const [p, f, k, g] = st.nodes;
    expect(p).toMatchObject({ id: "p", kind: "paint", label: 3, inherit: true });
    expect(p!.masks!.map((m) => [m.mask, m.opacity])).toEqual([["transparency", 1], ["overlay", 0.5]]);
    expect(p!.masks![1]!.fill).toBe("#ff8000");
    expect(f).toMatchObject({ kind: "fill", fill: "#c08040", blend: "multiply" });
    expect(k).toMatchObject({ kind: "clone", source: "p" });
    expect(g).toMatchObject({ kind: "group", passThrough: true });
    expect(g!.children![0]).toMatchObject({ kind: "filter", filter: { id: "hsvadjustment", values: hsv } });
    // (an older file's filter: read by the original's id with its defaults; one the release has not is left out)
    const old = readStack(stackXml(8, 8, [{ id: "o", name: "Old", kind: "filter", filter: { id: "hsv", values: { hue: 30 } }, visible: true, locked: false, alphaLock: false, opacity: 1, blend: "normal" }, { id: "b", name: "Gone", kind: "filter", filter: { id: "brightness", values: {} }, visible: true, locked: false, alphaLock: false, opacity: 1, blend: "normal" }], "o"))!;
    expect(old.nodes[0]!.filter).toEqual({ id: "hsvadjustment", values: defaultValues("hsvadjustment") });
    expect(old.nodes[1]!.filter).toBeUndefined();
  });
  test("a vector layer reads back with its items as they were written (quotes and all), and too much is read as none", () => {
    const items = JSON.stringify([{ id: "a", kind: "text", md: 'say "hi" <b> & go' }]);
    const v = (vector: string): LayerMeta => ({ id: "v", name: "Vector Layer 1", kind: "vector", vector, visible: true, locked: false, alphaLock: false, opacity: 0.5, blend: "normal" });
    const st = readStack(stackXml(64, 64, [layer("p", "Paper"), v(items)], "v"))!;
    expect(st.nodes[1]).toMatchObject({ kind: "vector", vector: items, opacity: 0.5 });
    expect(readStack(stackXml(64, 64, [layer("p", "Paper"), v("x".repeat(32e6 + 1))], "p"))!.nodes[1]!.vector).toBe("[]");
  });
  test("a colorize mask reads back with its key strokes, options and colouring", () => {
    const colorize = { strokes: [{ colour: "#ff0000", transparent: false }, { colour: "#0000ff", transparent: true }], edit: false, showColoring: true, edgeDetection: true, edgeSize: 6, fuzzyRadius: 10, cleanUp: 0.5, limit: true, op: "multiply" as const };
    const nodes: LayerMeta[] = [layer("p", "Ink", { masks: [{ id: "c1", name: "Colorize mask", kind: "mask", mask: "colorize", colorize, visible: true, locked: false, alphaLock: false, opacity: 1, blend: "normal", tiles: new Map() }] })];
    const st = readStack(stackXml(64, 64, nodes, "p"))!;
    const m = st.nodes[0]!.masks![0]!;
    expect(m.mask).toBe("colorize");
    expect(m.colorize).toEqual(colorize);
    expect([...st.files.values()].map((f) => f.src)).toEqual(expect.arrayContaining([expect.stringContaining("c1c")]));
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
    for (const b of STARTER_BRUSHES) for (const p of [0.2, 0.5, 1]) expect(dabSize(b, b.size, p)).toBeGreaterThan(0);
    expect(new Set(STARTER_BRUSHES.map((b) => b.id)).size).toBe(STARTER_BRUSHES.length);
  });
  test("pressure for size and for opacity, each on or off per brush, with the part left at the lightest pressure", () => {
    const b = brushById("round-hard")!;
    expect(dabOpacity(b, 0.2)).toBe(1); // (off: pressure leaves the opacity)
    const on = withPressure(b, undefined, 0.25);
    expect(on.opacityPressure).toBeCloseTo(0.25);
    expect(dabOpacity(on, 0)).toBeCloseTo(0.25);
    expect(dabOpacity(on, 1)).toBe(1);
    expect(dabSize(withPressure(b, null, undefined), 40, 0.1)).toBe(40);
    expect(dabSize(withPressure(b, 0.5, undefined), 40, 0)).toBeCloseTo(20);
    // a dab with a lower opacity piles up to it, never past it, however often it passes (washing)
    const c = new Coverage(16, 16), round = autoShape(autoTip(), 8, 1);
    for (let i = 0; i < 40; i++) c.stamp(8, 8, round, plainLook(1, 0.4));
    expect(c.at(8, 8)).toBeCloseTo(0.4, 3);
    // half flow, two dabs: Creamy thins each toward full (0.5, 0.75); Hard, the original's older mode, scales the opacity by the flow
    // and lays a thin dab over what is there (0.5, 0.625)
    for (const [hard, want] of [[false, 0.75], [true, 0.625]] as const) {
      flowMode.hard = hard;
      const f = new Coverage(16, 16);
      f.stamp(8, 8, round, plainLook(0.5, 1));
      expect(f.at(8, 8)).toBeCloseTo(0.5, 3);
      f.stamp(8, 8, round, plainLook(0.5, 1));
      expect(f.at(8, 8)).toBeCloseTo(want, 3);
    }
    flowMode.hard = false;
    // building up: each dab laid over the last, so overlaps darken past one dab's opacity
    const d = new Coverage(16, 16);
    for (let i = 0; i < 3; i++) d.stamp(8, 8, round, { ...plainLook(1, 0.4), wash: false });
    expect(d.at(8, 8)).toBeCloseTo(1 - 0.6 ** 3, 3);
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

const input = (o: Partial<DabInput> = {}): DabInput => ({ pressure: 1, maxPressure: 1, speed: 0, angle: 0, startAngle: 0, twist: 0, tiltX: 0, tiltY: 0, tangential: 0, distance: 0, time: 0, index: 0, random: () => 0.5, strokeRandom: () => 0.5, viewAngle: 0, ...o });
const along = (sh: Shape, n = 21): number[] => Array.from({ length: n }, (_, i) => sh.at(((i - (n - 1) / 2) / ((n - 1) / 2)) * sh.hw, 0));

describe("brush tips, as brush files describe them", () => {
  test("a hard circle (fade 1) is full inside and falls only at its last pixel", () => {
    const sh = autoShape(autoTip({ hfade: 1, vfade: 1 }), 40, 1);
    expect(sh.at(0, 0)).toBe(1);
    expect(sh.at(15, 0)).toBe(1);
    expect(sh.at(19.6, 0)).toBeLessThan(1);
    expect(sh.at(20.5, 0)).toBe(0);
  });
  test("a default circle's fade starts where its fade says, a lower softness makes it softer", () => {
    const sh = autoShape(autoTip({ hfade: 0.5, vfade: 0.5, antialias: false }), 40, 1);
    expect(sh.at(9, 0)).toBe(1); // (inside half the radius: full)
    expect(sh.at(15, 0)).toBeGreaterThan(0);
    expect(sh.at(15, 0)).toBeLessThan(1);
    expect(autoShape(autoTip({ hfade: 0.5, vfade: 0.5, antialias: false }), 40, 1, 0.3).at(15, 0)).toBeLessThan(sh.at(15, 0));
  });
  test("gauss: a 1 px tip with full fade is full up to its edge and nothing past it, as the original's (Pixel Art)", () => {
    const px = autoShape(autoTip({ edge: "gauss", hfade: 1, vfade: 1, antialias: false }), 1, 1);
    expect(px.at(0, 0)).toBe(1);
    expect(px.at(0, 0.45)).toBe(1);
    expect(px.at(0.3, 0.3)).toBe(1);
    expect(px.at(0, 0.52)).toBe(0);
  });
  test("gauss: smooth from the middle out, a higher fade a harder edge", () => {
    const soft = along(autoShape(autoTip({ edge: "gauss", hfade: 0, vfade: 0 }), 40, 1));
    const hard = along(autoShape(autoTip({ edge: "gauss", hfade: 0.9, vfade: 0.9 }), 40, 1));
    expect(soft[10]).toBeGreaterThan(0.6);
    for (let i = 11; i < 21; i++) expect(soft[i]!).toBeLessThanOrEqual(soft[i - 1]! + 1e-6);
    expect(hard[15]!).toBeGreaterThan(soft[15]!);
    expect(soft[20]!).toBeLessThan(0.05);
  });
  test("soft: the curve from the centre to the edge, read by the square of the distance", () => {
    const sh = autoShape(autoTip({ edge: "soft", antialias: false, softCurve: [[0, 1], [1, 0]] }), 40, 1);
    expect(sh.at(0, 0)).toBeCloseTo(1, 2);
    expect(sh.at(10, 0)).toBeCloseTo(0.75, 1); // (a quarter of the way in the square: 1 − 0.25)
    expect(sh.at(21, 0)).toBe(0);
  });
  test("ratio squeezes it across; a rectangle has corners; spikes repeat it round the centre", () => {
    const flat = autoShape(autoTip({ ratio: 0.25 }), 40, 0.25);
    expect(flat.at(15, 0)).toBe(1);
    expect(flat.at(0, 8)).toBe(0);
    const rect = autoShape(autoTip({ shape: "rect" }), 40, 1);
    expect(rect.at(18, 18)).toBeGreaterThan(0.9); // (a circle would have nothing there)
    const star = autoShape(autoTip({ spikes: 4, ratio: 0.2 }), 40, 0.2);
    expect(star.at(15, 0)).toBe(1);
    expect(star.at(0, 15)).toBe(1); // (the spike turned a quarter)
    expect(star.at(10, 10)).toBe(0);
  });
  test("a picture tip: dark, opaque pixels put paint down, read smoothly at any size", () => {
    const a = new Float32Array(16).fill(0);
    a[5] = a[6] = a[9] = a[10] = 1;
    const sh = pictureShape({ w: 4, h: 4, a }, 10);
    expect(sh.at(0, 0)).toBeCloseTo(1, 2);
    expect(sh.at(18, 18)).toBeCloseTo(0, 2);
    // (the Ratio option squashes it, as the original's: half as tall, as wide)
    const half = pictureShape({ w: 4, h: 4, a }, 10, 0.5);
    expect(half.hh).toBe(11);
    expect(half.at(5, 0)).toBeCloseTo(1, 2);
    expect(sh.at(0, 7)).toBeCloseTo(0.8, 2);
    expect(half.at(0, 7)).toBeCloseTo(0.1, 2);
  });
  test("a colour picture tip: itself, its greys as the paint's lightness, or as a mask", () => {
    // (a 2×1 picture: an opaque red pixel and a clear one)
    const rgba = new Uint8ClampedArray([255, 0, 0, 255, 0, 0, 0, 0]), pic = { w: 2, h: 1, a: new Float32Array(2), rgba };
    const stamp = colourTip(pic, { type: "image", file: "", scale: 1, angle: 0 }, [0, 0, 255], null);
    expect([...stamp.rgb!.slice(0, 3)]).toEqual([255, 0, 0]);
    expect([...stamp.a]).toEqual([1, 0]);
    // (red's grey is 87 of 255: darker than middle grey, so blue paint comes out a darker blue)
    const light = colourTip(pic, { type: "image", file: "", scale: 1, angle: 0, application: "lightness" }, [0, 0, 255], null);
    expect(light.rgb![2]!).toBeLessThan(255);
    expect(light.rgb![0]!).toBeCloseTo(0, 5);
    // (Lightness Strength 0: every grey taken as middle grey, which gives the paint colour back as it is)
    const flat = colourTip(pic, { type: "image", file: "", scale: 1, angle: 0, application: "lightness" }, [40, 90, 200], null, 0);
    expect([...flat.rgb!.slice(0, 3)].map(Math.round)).toEqual([40, 90, 200]);
    const mask = colourTip(pic, { type: "image", file: "", scale: 1, angle: 0, application: "mask" }, [0, 0, 255], null);
    expect(mask.rgb).toBeUndefined();
    expect(mask.a[0]!).toBeCloseTo(1 - 87 / 255, 5);
    // (contrast 1 turns the greys to black or white round the middle)
    expect([...adjustedGreys(pic, { type: "image", file: "", scale: 1, angle: 0, contrast: 1 })]).toEqual([0, 0]);
    // (a picture of greys kept with its pixels, as the original's: it paints by its Application, a lightness map too; with none named, a mask)
    addTipPicture("greys", 1, 1, new Float32Array(1), new Uint8ClampedArray([60, 60, 60, 255]));
    const greys = tipPicture("greys")!;
    expect(greys.rgba).toBeDefined();
    expect(tipApplication({ type: "image", file: "greys", scale: 1, angle: 0 }, greys)).toBe("mask");
    // (greys a step off, as the browser reads some pictures of greys: still greys, a mask; it painted its white as paint)
    addTipPicture("greys-off", 2, 1, new Float32Array(2), new Uint8ClampedArray([255, 254, 255, 255, 40, 40, 41, 255]));
    expect(tipApplication({ type: "image", file: "greys-off", scale: 1, angle: 0 }, tipPicture("greys-off")!)).toBe("mask");
    expect(colourTip(greys, { type: "image", file: "greys", scale: 1, angle: 0, application: "lightness" }, [0, 0, 255], null).rgb![2]!).toBeLessThan(255);
  });
  test("a dab coloured pixel by pixel (a random or pattern colour source) keeps each pixel's colour", () => {
    withImageData();
    const c = new Coverage(32, 32);
    c.stamp(10.5, 10.5, autoShape(autoTip(), 10, 1), { ...plainLook(), colour: [0, 0, 0], pixelColour: (x) => (x < 10 ? [255, 0, 0] : [0, 0, 255]) });
    const d = c.pixels({ x0: 0, y0: 0, x1: 32, y1: 32 }, [0, 0, 0], null, null).data, at = (x: number, y: number) => [...d.slice((y * 32 + x) * 4, (y * 32 + x) * 4 + 3)];
    expect(at(8, 10)).toEqual([255, 0, 0]);
    expect(at(12, 10)).toEqual([0, 0, 255]);
  });
  test("a dab lands where it is put, to the part of a pixel, and a small one keeps a little coverage", () => {
    const c = new Coverage(64, 64);
    c.stamp(20.5, 20.5, autoShape(autoTip({ hfade: 0.9, vfade: 0.9 }), 6, 1), plainLook());
    expect(c.at(20, 20)).toBeGreaterThan(0.95);
    expect(c.at(18, 20)).toBeCloseTo(c.at(22, 20), 5);
    expect(c.at(30, 20)).toBe(0);
    const d = new Coverage(64, 64);
    d.stamp(10.25, 10.5, autoShape(autoTip({ hfade: 0.9, vfade: 0.9 }), 4, 1), plainLook());
    expect(d.at(9, 10)).toBeGreaterThan(d.at(11, 10));
    const e = new Coverage(8, 8);
    e.stamp(4, 4, autoShape(autoTip(), 0.5, 1), plainLook());
    expect(e.at(3, 3) + e.at(4, 4)).toBeGreaterThan(0);
  });
});

describe("brush options and sensors", () => {
  test("curves are smooth lines through their points, flat past the ends; brush files' curves are read", () => {
    const c = parseCurve("0,0;0.5,0.8;1,1;")!;
    expect(c).toEqual([[0, 0], [0.5, 0.8], [1, 1]]);
    expect(curveAt(c, 0.5)).toBeCloseTo(0.8, 2);
    expect(curveAt(c, 0.25)).toBeGreaterThan(0.4); // (a spline bends above the straight line there)
    expect(spline([[0.2, 0.3], [1, 1]])(0)).toBeCloseTo(0.3);
  });
  test("a size-like value: strength × sensors, several multiplied (or added, the most, the least)", () => {
    const o = { value: 0.5, mix: "multiply" as const, sensors: [{ id: "pressure" as const, curve: [[0, 0], [1, 1]] as const }, { id: "speed" as const, curve: [[0, 1], [1, 0]] as const }] };
    expect(sizeLike(o, input({ pressure: 0.8, speed: 0.5 }), "k")).toBeCloseTo(0.5 * 0.8 * 0.5);
    expect(sizeLike({ ...o, mix: "max" }, input({ pressure: 0.8, speed: 0.5 }), "k")).toBeCloseTo(0.5 * 0.8);
    expect(sizeLike({ ...o, mix: "min" }, input({ pressure: 0.8, speed: 0.5 }), "k")).toBeCloseTo(0.5 * 0.5);
    // fuzzy is added: an even chance gives half, the highest the whole
    expect(sizeLike({ value: 1, mix: "multiply", sensors: [{ id: "fuzzy", curve: [[0, 0], [1, 1]] }] }, input({ random: () => 0.5 }), "k")).toBeCloseTo(0.5);
    expect(sizeLike({ value: 1, mix: "multiply", sensors: [{ id: "fuzzy", curve: [[0, 0], [1, 1]] }] }, input({ random: () => 1 }), "k")).toBeCloseTo(1);
    expect(sizeLike(undefined, input(), "k")).toBe(1);
  });
  test("rotation by the drawing's direction: a flat tip's long side follows the stroke", () => {
    const o = { value: 1, mix: "multiply" as const, sensors: [{ id: "drawingangle" as const, curve: [[0, 0], [1, 1]] as const }] };
    const wrap = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));
    expect(Math.abs(wrap(rotationAt(o, input({ angle: 0 }))))).toBeCloseTo(0, 5);
    // (going down the screen the tip turns a quarter, clockwise on the screen: the brush file's angle is counter-clockwise)
    expect(wrap(-rotationAt(o, input({ angle: Math.PI / 2 })))).toBeCloseTo(Math.PI / 2, 5);
    expect(rotationAt(undefined, input())).toBe(0);
  });
  test("spacing: a part of the dab's size, or from its square root when automatic, the same every way when isotropic", () => {
    const b = makeBrush({ id: "t", name: "t", spacing: 0.25 });
    expect(spacingOf(b, 40, 20, 1)).toEqual([10, 5]);
    expect(spacingOf({ ...b, autoSpacing: 0.8 }, 100, 100, 1)).toEqual([8, 8]);
    expect(spacingOf({ ...b, isotropic: true }, 40, 20, 1)).toEqual([10, 10]);
  });
  test("a dab's look: washing leaves the brush's opacity to the stroke, sensors still lower it", () => {
    const b = brushById("pencil")!;
    const look = dabLook(b, input({ pressure: 1 }));
    expect(look.opacity).toBeCloseTo(1, 3);
    expect(look.flow).toBeCloseTo(0.4, 3);
    expect(dabLook(b, input({ pressure: 0.3 })).opacity).toBeLessThan(0.6);
    expect(dabLook(b, input({ pressure: 0 })).scale).toBeCloseTo(0.486, 2);
  });
});

describe("a stroke's coverage", () => {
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

describe("the Filter menu", () => {
  test("as the original's: every filter in its group, the groups in the menu's order, each group's filters by id; those with no window run at once", async () => {
    const { FILTERS, FILTER_IDS, FILTER_GROUPS, asks, defaultValues, cleanValues, filterIdOf } = await import("../../src/painting/filters");
    const { FILTER_GROUP_IDS } = await import("../../src/painting/filter-kit");
    const listed = FILTER_GROUPS.flatMap((g) => g.ids);
    expect([...listed].sort()).toEqual([...FILTER_IDS].sort());
    expect(FILTER_GROUPS.map((g) => g.id)).toEqual(FILTER_GROUP_IDS.filter((g) => FILTER_IDS.some((id) => FILTERS[id]!.group === g)));
    for (const g of FILTER_GROUPS) expect([...g.ids]).toEqual([...g.ids].sort());
    // (the release's filters, by id and group: 51 in nine groups)
    expect(Object.fromEntries(FILTER_GROUPS.map((g) => [g.id, g.ids]))).toEqual({
      adjust: ["asc-cdl", "autocontrast", "burn", "colorbalance", "crosschannel", "desaturate", "dodge", "hsvadjustment", "invert", "levels", "perchannel", "threshold"],
      artistic: ["halftone", "indexcolors", "oilpaint", "pixelize", "posterize", "raindrops"],
      blur: ["blur", "gaussian blur", "lens blur", "motion blur"],
      color: ["colortoalpha", "colortransfer", "fastcoloroverlay", "maximize", "minimize", "propagatecolors"],
      edge: ["edge detection", "gaussianhighpass", "height to normal"],
      emboss: ["emboss", "emboss all directions", "emboss horizontal and vertical", "emboss horizontal only", "emboss laplascian", "emboss vertical only"],
      enhance: ["gaussiannoisereducer", "mean removal", "sharpen", "unsharp", "waveletnoisereducer"],
      map: ["gradientmap", "normalize", "palettize", "phongbumpmap", "roundcorners", "smalltiles"],
      other: ["noise", "randompick", "resettransparent", "wave"],
    });
    // (the original's shortcuts)
    expect(Object.fromEntries(FILTER_IDS.filter((id) => FILTERS[id]!.keys).map((id) => [id, FILTERS[id]!.keys]))).toEqual({ colorbalance: "Ctrl+B", desaturate: "Ctrl+Shift+U", hsvadjustment: "Ctrl+U", invert: "Ctrl+I", levels: "Ctrl+L", perchannel: "Ctrl+M" });
    for (const id of ["invert", "autocontrast", "maximize", "minimize", "normalize", "sharpen", "mean removal"]) expect(asks(id)).toBe(false);
    // (values: each default kept, a wrong kind or an unknown key dropped, a range kept inside it)
    const th = FILTERS["threshold"]!.rows!.find((r) => r.t === "range")!;
    expect(cleanValues("threshold", { [th.k]: 1e9, nope: 1 })).toEqual({ ...defaultValues("threshold"), [th.k]: th.t === "range" ? th.max : 0 });
    expect(cleanValues("threshold", { [th.k]: "x" })).toEqual(defaultValues("threshold"));
    // (canvast's older ids are read as the original's, "blur" and "sharpen" as its own filters of those ids; Brightness and contrast has none in the release)
    expect(["hsv", "curves", "balance", "blur", "sharpen", "levels", "brightness", "nope"].map(filterIdOf)).toEqual(["hsvadjustment", "perchannel", "colorbalance", "blur", "sharpen", "levels", null, null]);
  });
  test("palettes as the original reads them: a GIMP palette's lines and a colour set's RGB and grey swatches", async () => {
    const { readGpl, readColorsetXml } = await import("../../src/painting/palette-file");
    expect(readGpl("GIMP Palette\nName: Warm\nColumns: 4\n# a comment\n255 0 0 Red\n0\t128 300\n12.5 1 2\nbad line\n", "x.gpl")).toEqual({ name: "Warm", colours: [[255, 0, 0], [0, 128, 255], [0, 1, 2]] });
    expect(readGpl("GIMP Palette\n1 2 3\n", "Old one.gpl")).toEqual({ name: "Old one", colours: [[1, 2, 3]] });
    expect(readGpl("Not a palette at all", "x.gpl")).toBeNull();
    const xml = `<ColorSet name="Set" version="2.0" columns="4"><ColorSetEntry name="a" bitdepth="U8"><RGB r="1" g="0.5" b="0" space="sRGB"/></ColorSetEntry><ColorSetEntry name="b"><Lab L="50" a="0" b="0"/></ColorSetEntry><Group name="G"><ColorSetEntry name="c"><Gray g="0.25"/></ColorSetEntry></Group></ColorSet>`;
    // (0.5 × 255 = 127.5 and 0.25 × 255 = 63.75 round as the original's: a half up to 128, and 64)
    expect(readColorsetXml(xml)).toEqual({ name: "Set", colours: [[255, 128, 0], [64, 64, 64]] });
  });
  test("a palette as the Palette panel edits it: places, groups, the first empty place, rows and columns, written and read back", async () => {
    const f = await import("../../src/painting/palette-file");
    const d = f.newPalette("My Palette");
    const own = d.groups[0]!;
    f.setSwatch(own, 0, 0, { hex: "#ff0000", name: "Red", id: "1", spot: false });
    // (the first empty place, row by row; past the last column, the next row)
    f.setColumns(d, 2);
    expect(f.addSwatch(d, own, { hex: "#00ff00", name: "Green", id: "2", spot: true })).toEqual([1, 0]);
    expect(f.addSwatch(d, own, { hex: "#0000ff", name: "", id: "3", spot: false })).toEqual([0, 1]);
    d.groups.push({ name: "Skin", rows: 3, cells: {} });
    f.setSwatch(d.groups[1]!, 1, 2, { hex: "#c08060", name: "Tan", id: "4", spot: false });
    expect(f.colourCount(d)).toBe(4);
    expect(f.newGroupName(d)).toBe("New Group 1");
    // (written as the original's colorset.xml and read back the same; a GIMP palette keeps the own group's colours in order)
    const back = f.readPaletteXml(f.writePaletteXml(d))!;
    expect({ ...back, gpl: false }).toEqual(d);
    const gpl = f.readGplDoc(f.writeGpl({ ...d, gpl: true }), "x.gpl")!;
    expect(f.swatchesOf(gpl).map(({ s }) => [s.hex, s.name])).toEqual([["#ff0000", "Red"], ["#00ff00", "Green"], ["#0000ff", "Untitled"]]);
    // (a group taken away with its colours kept: they go in the own group's first empty places; fewer rows drop what is past them)
    const k = JSON.parse(JSON.stringify(d)) as typeof d;
    expect(f.removeGroup(k, "Skin", true)).toBe(true);
    expect(f.swatchAt(k.groups[0]!, 1, 1)?.name).toBe("Tan");
    expect(f.removeGroup(k, "", true)).toBe(false);
    f.setRows(k.groups[0]!, 1);
    expect(f.colourCount(k)).toBe(2);
    // (a palette from outside is checked: a bad colour, a place past the columns or a first group with a name are refused)
    expect(f.cleanPaletteDoc(JSON.parse(JSON.stringify(d)), false)).toEqual(d);
    expect(f.cleanPaletteDoc({ ...d, groups: [{ name: "", rows: 1, cells: { "5,0": { hex: "#ffffff" } } }] }, false)).toBeNull();
    expect(f.cleanPaletteDoc({ ...d, groups: [{ name: "", rows: 1, cells: { "0,0": { hex: "red" } } }] }, false)).toBeNull();
    expect(f.cleanPaletteDoc({ ...d, groups: [{ name: "A", rows: 1, cells: {} }] }, false)).toBeNull();
    expect(f.cleanPaletteDoc(d, true)).toBeNull(); // (a GIMP palette keeps no groups)
  });
});
