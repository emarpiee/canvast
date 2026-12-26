import { describe, expect, it } from "vitest";
import { ExactPixels, Halton, copyOp, dabRect, overOp, sampleColour, smudgeDab, sourceRect, type SmudgeEngine } from "../../src/painting/colour-smudge";
import { withImageData } from "./image-data";
import { native, smudgeLaid, startNativeDab } from "../../src/painting/native-dab";

/** A picture of `w` × `h` 8-bit pixels made by `f` (r, g, b, a). */
function picture(w: number, h: number, f: (x: number, y: number) => [number, number, number, number]): ExactPixels {
  const px = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) px.set(f(x, y), (y * w + x) * 4);
  return new ExactPixels(w, h, (x0, y0, bw, bh) => {
    const out = new Uint8ClampedArray(bw * bh * 4);
    for (let y = 0; y < bh; y++) out.set(px.subarray(((y0 + y) * w + x0) * 4, ((y0 + y) * w + x0 + bw) * 4), y * bw * 4);
    return out;
  });
}
const engine = (o: Partial<SmudgeEngine> = {}): SmudgeEngine => ({ dulling: false, smearAlpha: true, legacy: false, colourOp: overOp, ...o });
const full = (n: number): Float32Array => new Float32Array(n).fill(1);

describe("colour smudge, as the original's engine", () => {
  it("spreads its samples as the original's Halton sequence", () => {
    const h = new Halton(2);
    expect(Array.from({ length: 7 }, () => h.next(10))).toEqual([5, 3, 8, 1, 6, 4, 9]);
  });

  it("keeps pixels exact and gives them back as 8-bit ones", () => {
    const p = picture(4, 4, (x) => [x * 60, 10, 200, 128]);
    const r = { x: 1, y: 1, w: 2, h: 2 };
    expect(Array.from(p.bytes(r).subarray(0, 8))).toEqual([60, 10, 200, 128, 120, 10, 200, 128]);
    // (outside the picture: nothing, until a stroke leaves paint there)
    expect(Array.from(p.read({ x: -2, y: 0, w: 1, h: 1 }))).toEqual([0, 0, 0, 0]);
  });

  it("mixes and lays a dab in the compiled code as in JavaScript, to the bit: every engine, mix and colour, on its own layer or another", async () => {
    await startNativeDab();
    let seed = 7;
    const rnd = (): number => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
    const px = (): [number, number, number, number] => [rnd() * 255, rnd() * 255, rnd() * 255, rnd() < 0.2 ? 0 : rnd() * 255];
    const dst = { x: 70, y: 9, w: 40, h: 30 }, src = { x: 66, y: 12, w: 40, h: 30 }, n = dst.w * dst.h;
    let wrong = 0, cases = 0;
    for (const legacy of [false, true]) for (const dulling of [false, true]) for (const smearAlpha of [false, true]) for (const colourOp of [overOp, copyOp])
      for (const [smudgeRate, colourRate, opacity] of [[0.6, 0, 0.9], [1, 0, 1], [0.4, 0.7, 0.9], [1, 0.3, 1], [0.2, 1, 0.5]] as const)
        for (const stamp of [false, true]) for (const own of [true, false]) {
          const cols = Array.from({ length: 140 * 50 }, px), make = (): ExactPixels => picture(140, 50, (x, y) => cols[y * 140 + x]!);
          const mask = new Float32Array(n).map(() => (rnd() < 0.3 ? 0 : rnd() < 0.3 ? 1 : rnd()));
          const st = stamp ? new Float32Array(n * 4).map(() => rnd()) : undefined;
          const dab = { dst, src, mask, colour: Float32Array.of(0.2, 0.1, 0.5, 0.8), ...(st ? { stamp: st } : {}), opacity, colourRate, smudgeRate, maxSmudgeRate: 0.8, radius: 6 };
          const e = engine({ legacy, dulling, smearAlpha, colourOp });
          const run = (on: boolean): Float32Array => {
            native.on = on;
            const a = make(), b = own ? a : make();
            smudgeDab(e, a, [b], dab, false, new Float32Array(4));
            return b.read({ x: 60, y: 0, w: 60, h: 50 });
          };
          const js = run(false), wasm = run(true);
          cases++;
          for (let i = 0; i < js.length; i++) if (!Object.is(js[i], wasm[i])) wrong++;
        }
    native.on = true;
    expect(cases).toBe(320);
    // (most of them laid by the compiled code: the others mix in a way it leaves to JavaScript)
    expect(smudgeLaid.n).toBeGreaterThan(200);
    expect(wrong).toBe(0);
  });

  it("smears: at full smudge length the paint where the last dab was is copied in", () => {
    const p = picture(8, 1, (x) => (x < 4 ? [255, 0, 0, 255] : [0, 0, 255, 255]));
    const dst = { x: 4, y: 0, w: 2, h: 1 }, src = { x: 2, y: 0, w: 2, h: 1 };
    smudgeDab(engine(), p, [p], { dst, src, mask: full(2), colour: Float32Array.of(0, 0, 0, 1), opacity: 1, colourRate: 0, smudgeRate: 1, maxSmudgeRate: 1, radius: 0 }, false, new Float32Array(4));
    expect(Array.from(p.bytes(dst))).toEqual([255, 0, 0, 255, 255, 0, 0, 255]);
  });

  it("smears by its smudge length, over or copied by Smear alpha", () => {
    const run = (smearAlpha: boolean): number[] => {
      const p = picture(2, 1, (x) => (x === 0 ? [0, 0, 0, 0] : [255, 255, 255, 255]));
      smudgeDab(engine({ smearAlpha }), p, [p], { dst: { x: 1, y: 0, w: 1, h: 1 }, src: { x: 0, y: 0, w: 1, h: 1 }, mask: full(1), colour: Float32Array.of(0, 0, 0, 1), opacity: 1, colourRate: 0, smudgeRate: 0.5, maxSmudgeRate: 1, radius: 0 }, false, new Float32Array(4));
      return Array.from(p.bytes({ x: 1, y: 0, w: 1, h: 1 }));
    };
    // (transparent paint dragged over white: copied, it thins the white; laid over, it leaves it)
    expect(run(true)).toEqual([255, 255, 255, 128]);
    expect(run(false)).toEqual([255, 255, 255, 255]);
  });

  it("adds the paint colour by the square of its colour rate, in the new way", () => {
    const p = picture(2, 1, () => [0, 0, 0, 0]);
    smudgeDab(engine(), p, [p], { dst: { x: 1, y: 0, w: 1, h: 1 }, src: { x: 0, y: 0, w: 1, h: 1 }, mask: full(1), colour: Float32Array.of(1, 0, 0, 1), opacity: 1, colourRate: 0.5, smudgeRate: 1, maxSmudgeRate: 1, radius: 0 }, false, new Float32Array(4));
    expect(Array.from(p.bytes({ x: 1, y: 0, w: 1, h: 1 }))).toEqual([255, 0, 0, 64]);
    // (a colour picture tip's own colour takes the paint colour's place)
    const q = picture(2, 1, () => [0, 0, 0, 0]);
    smudgeDab(engine(), q, [q], { dst: { x: 1, y: 0, w: 1, h: 1 }, src: { x: 0, y: 0, w: 1, h: 1 }, mask: full(1), colour: Float32Array.of(1, 0, 0, 1), stamp: Float32Array.of(0, 1, 0, 1), opacity: 1, colourRate: 0.5, smudgeRate: 1, maxSmudgeRate: 1, radius: 0 }, false, new Float32Array(4));
    expect(Array.from(q.bytes({ x: 1, y: 0, w: 1, h: 1 }))).toEqual([0, 255, 0, 64]);
  });

  it("dulls: one colour sampled where the last dab was, weighted by the dab's shape", () => {
    const p = picture(4, 4, (x) => (x < 2 ? [255, 0, 0, 255] : [0, 0, 255, 255]));
    const out = new Float32Array(4);
    sampleColour(p, { x: 0, y: 0, w: 4, h: 4 }, 1, full(16), out);
    expect(out[0]).toBeCloseTo(0.5, 1);
    expect(out[2]).toBeCloseTo(0.5, 1);
    expect(out[3]).toBeCloseTo(1, 5);
    // (no radius: the centre pixel alone)
    sampleColour(p, { x: 0, y: 0, w: 4, h: 4 }, 0, full(16), out);
    expect(Array.from(out)).toEqual([1, 0, 0, 1]);
  });

  it("lays the result in the dab's shape, copied by the mask", () => {
    const p = picture(3, 1, (x) => (x === 0 ? [0, 0, 0, 255] : [255, 255, 255, 255]));
    smudgeDab(engine(), p, [p], { dst: { x: 1, y: 0, w: 2, h: 1 }, src: { x: 0, y: 0, w: 2, h: 1 }, mask: Float32Array.of(0.5, 0), colour: Float32Array.of(0, 0, 0, 1), opacity: 1, colourRate: 0, smudgeRate: 1, maxSmudgeRate: 1, radius: 0 }, false, new Float32Array(4));
    expect(Array.from(p.bytes({ x: 1, y: 0, w: 2, h: 1 }))).toEqual([128, 128, 128, 255, 255, 255, 255, 255]);
  });

  it("in the older way, lays its paint at the smudge length times the opacity", () => {
    const p = picture(2, 1, (x) => (x === 0 ? [0, 0, 0, 255] : [255, 255, 255, 255]));
    smudgeDab(engine({ legacy: true }), p, [p], { dst: { x: 1, y: 0, w: 1, h: 1 }, src: { x: 0, y: 0, w: 1, h: 1 }, mask: full(1), colour: Float32Array.of(0, 0, 0, 1), opacity: 1, colourRate: 0, smudgeRate: 0.25, maxSmudgeRate: 1, radius: 0 }, false, new Float32Array(4));
    expect(Array.from(p.bytes({ x: 1, y: 0, w: 1, h: 1 }))).toEqual([191, 191, 191, 255]);
  });

  it("keeps the layer's transparency when its alpha is locked", () => {
    const p = picture(2, 1, (x) => (x === 0 ? [255, 0, 0, 255] : [0, 0, 255, 100]));
    smudgeDab(engine(), p, [p], { dst: { x: 1, y: 0, w: 1, h: 1 }, src: { x: 0, y: 0, w: 1, h: 1 }, mask: full(1), colour: Float32Array.of(0, 0, 0, 1), opacity: 1, colourRate: 0, smudgeRate: 1, maxSmudgeRate: 1, radius: 0 }, true, new Float32Array(4));
    expect(Array.from(p.bytes({ x: 1, y: 0, w: 1, h: 1 }))).toEqual([255, 0, 0, 100]);
  });

  it("places dabs as the original: smearing on whole pixels, the paint taken from the last dab's centre", () => {
    expect(dabRect(10.4, 10.4, 5, 5, false)).toEqual({ rect: { x: 7, y: 7, w: 5, h: 5 }, ox: 2.5, oy: 2.5 });
    const d = dabRect(10.7, 10.2, 4, 4, true);
    expect(d.rect).toEqual({ x: 8, y: 8, w: 5, h: 4 });
    expect(d.ox).toBeCloseTo(2.7);
    expect(sourceRect({ x: 10, y: 0, w: 4, h: 4 }, { x: 9.5, y: 2 })).toEqual({ x: 8, y: 0, w: 4, h: 4 });
    expect(copyOp).toBeTypeOf("function");
  });
});

describe("the paint colour turned by Hue, Saturation and Value, as the original's HSV adjustment", () => {
  it("turns the hue by half a turn at most each way, scales the chroma and moves the value", async () => {
    const { hsvAdjust } = await import("../../src/painting/hsv");
    const c = (rgb: number[], h: number, s: number, v: number): number[] => {
      const a = [...rgb];
      hsvAdjust(a, h, s, v);
      return a.map((x) => Math.round(x * 1000) / 1000);
    };
    expect(c([1, 0, 0], 1 / 3, 0, 0)).toEqual([1, 1, 0]);
    expect(c([1, 0, 0], -1 / 3, 0, 0)).toEqual([1, 0, 1]);
    expect(c([1, 0, 0], 0, -1, 0)).toEqual([1, 1, 1]);
    expect(c([1, 0, 0], 0, 0, -1)).toEqual([0, 0, 0]);
    expect(c([1, 0, 0], 0, 0, -0.5)).toEqual([0.5, 0, 0]);
    expect(c([0.5, 0.25, 0.25], 0, 0.5, 0)).toEqual([0.5, 0, 0]);
  });
});

describe("pixel brush dabs with their own colours, as the original lays them", () => {
  it("mixes each dab's colour in by its coverage times its opacity when washing (alpha darken)", async () => {
    const { Coverage, plainLook } = await import("../../src/painting/raster");
    const { autoShape, autoTip } = await import("../../src/painting/tip");
    withImageData();
    const c = new Coverage(8, 8), shape = autoShape(autoTip(), 8, 1);
    c.stamp(4, 4, shape, { ...plainLook(1, 1), colour: [255, 0, 0] });
    c.stamp(4, 4, shape, { ...plainLook(1, 0.5), colour: [0, 0, 255] });
    const px = c.pixels({ x0: 4, y0: 4, x1: 5, y1: 5 }, [0, 255, 0], null).data;
    // (the centre: fully covered, so half of the blue over the red; the stroke's own colour not used)
    expect(Math.round(px[0]!)).toBe(128);
    expect(px[1]).toBe(0);
    expect(Math.round(px[2]!)).toBe(128);
    expect(px[3]).toBe(255);
  });
});

describe("the airbrush, as the original places its dabs", () => {
  it("places dabs by time while the pen rests, and by whichever of time and spacing comes first while it moves", async () => {
    const { placeDabs } = await import("../../src/painting/stroke");
    const rest = [[10, 10, 1, 0], [10, 10, 1, 50], [10, 10, 1, 100]] as unknown as Parameters<typeof placeDabs>[0];
    const r = placeDabs(rest, () => 5, 0, true, 0, undefined, { interval: () => 10, distance: true, carry: 0 });
    expect(r.dabs.map((d) => Math.round(d.time))).toEqual([0, 10, 20, 30, 40, 50, 60, 70, 80, 90, 100]);
    // (moving 100 px in 20 ms with a 30 px spacing: the spacing comes first, each dab starting both again; overriding spacing, only the time)
    const move = [[0, 0, 1, 0], [100, 0, 1, 20]] as unknown as Parameters<typeof placeDabs>[0];
    expect(placeDabs(move, () => 30, 0, true, 0, undefined, { interval: () => 10, distance: true, carry: 0 }).dabs.map((d) => Math.round(d.x))).toEqual([0, 30, 60, 90]);
    expect(placeDabs(move, () => 30, 0, true, 0, undefined, { interval: () => 10, distance: false, carry: 0 }).dabs.map((d) => Math.round(d.x))).toEqual([0, 50, 100]);
  });
});

describe("texturing modes, as the original's masking modes", () => {
  it("changes the dab's coverage by the pattern in each mode, with and without soft texturing", async () => {
    const { textureMode } = await import("../../src/painting/resources");
    const r = (v: number): number => Math.round(v * 1000) / 1000;
    expect(r(textureMode("multiply", false, 0.5)(0.5, 1))).toBe(0.25);
    expect(r(textureMode("multiply", true, 0.5)(0.5, 1))).toBe(0.75);
    expect(r(textureMode("subtract", false, 1)(0.25, 1))).toBe(0.75);
    expect(r(textureMode("subtract", true, 0.5)(0.5, 1))).toBe(0.75);
    expect(r(textureMode("darken", false, 1)(0.3, 0.8))).toBe(0.3);
    expect(r(textureMode("linear-burn", false, 1)(0.5, 0.75))).toBe(0.25);
    expect(textureMode("hard-mix", false, 1)(0.6, 0.5)).toBe(1);
    expect(textureMode("hard-mix", false, 1)(0.4, 0.5)).toBe(0);
    expect(r(textureMode("height-photoshop", false, 0.1)(0.5, 1))).toBe(0.5);
    expect(textureMode("linear-dodge", false, 1)(0.5, 0)).toBe(0);
  });
  it("scales its pattern smoothly, as the original: halved, two pixels become their average; doubled, a blend between them", async () => {
    const { smoothResize } = await import("../../src/painting/resources");
    const px = new Uint8ClampedArray([0, 0, 0, 255, 200, 200, 200, 255]);
    expect([...smoothResize(px, 2, 1, 1, 1)]).toEqual([100, 100, 100, 255]);
    expect([...smoothResize(px, 2, 1, 4, 1)].filter((_, i) => i % 4 === 0)).toEqual([0, 50, 150, 200]);
    // (a clear pixel lends no colour to its neighbour)
    expect([...smoothResize(new Uint8ClampedArray([255, 0, 0, 0, 0, 0, 255, 255]), 2, 1, 1, 1)]).toEqual([0, 0, 255, 128]);
  });
  it("colours a pixel brush's dab in the Lightness Map and Gradient Map modes", async () => {
    const { textureColour } = await import("../../src/painting/resources");
    const red = [200, 40, 40] as const, light = (c: readonly number[]): number => c[0]! + c[1]! + c[2]!;
    // (lightness: middle grey keeps the colour, white makes it lighter, black darker; at no strength nothing changes)
    const f = textureColour(1, null);
    expect([...f(0.5, red)].map(Math.round)).toEqual([200, 40, 40]);
    expect(light(f(0.9, red))).toBeGreaterThan(light(red));
    expect(light(f(0.1, red))).toBeLessThan(light(red));
    expect([...textureColour(0, null)(0.1, red)].map(Math.round)).toEqual([200, 40, 40]);
    // (gradient: black to white, half strength: half the gradient's grey, half the dab's colour)
    const g = textureColour(0.5, (t) => [t, t, t, 1]);
    expect([...g(1, red)].map(Math.round)).toEqual([228, 148, 148]);
  });
});
