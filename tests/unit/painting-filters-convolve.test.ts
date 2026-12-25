import { describe, expect, it } from "vitest";
import type { FilterDef, FilterIO, FilterValues } from "../../src/painting/filter-kit";
import { CONVOLVE_FILTERS, __test } from "../../src/painting/filter-convolve";
import { native, startNativeDab } from "../../src/painting/native-dab";

const T = __test;
const filter = (id: string): FilterDef => CONVOLVE_FILTERS.find((f) => f.id === id)!;
const defaults = (f: FilterDef): FilterValues => Object.fromEntries((f.rows ?? []).map((r) => [r.k, "def" in r ? r.def : 0]));

/** A layer `width` × `height` of RGBA pixels and the whole of it handed over as the source, the box at (x0, y0, w, h). */
function io(width: number, height: number, px: number[][], box = { x0: 0, y0: 0, w: width, h: height }, v: FilterValues = {}): FilterIO {
  const src = new Uint8ClampedArray(px.flat());
  const out = new Uint8ClampedArray(box.w * box.h * 4);
  for (let y = 0; y < box.h; y++) out.set(src.subarray(((box.y0 + y) * width + box.x0) * 4, ((box.y0 + y) * width + box.x0 + box.w) * 4), y * box.w * 4);
  return { src, sw: width, sh: height, ox: box.x0, oy: box.y0, w: box.w, h: box.h, out, x0: box.x0, y0: box.y0, width, height, v, res: {} };
}
const grey = (v: number, a = 255): number[] => [v, v, v, a];
const run = (id: string, x: FilterIO, over: FilterValues = {}): Uint8ClampedArray => {
  const f = filter(id);
  x.v = { ...defaults(f), ...over };
  f.run(x);
  return x.out;
};
const red = (o: Uint8ClampedArray): number[] => Array.from(o).filter((_, i) => i % 4 === 0);

describe("the convolution core (the original's spatial worker)", () => {
  it("weights colour by alpha and divides by the summed alpha", () => {
    // [1 1 1] / 3 on red 200 opaque beside two transparent pixels: alpha 85, colour 200 (unweighted would be 67)
    const x = io(3, 1, [[200, 0, 0, 255], [0, 0, 0, 0], [0, 0, 0, 0]]);
    const d = new Uint8ClampedArray(12);
    T.convolveDirect(x, T.kernelOf(3, 1, Float64Array.of(1, 1, 1), 3), d);
    expect(Array.from(d.subarray(4, 8))).toEqual([200, 0, 0, 85]);
    // the right end repeats its own (transparent) pixel: nothing there, so the colour is 0
    expect(Array.from(d.subarray(8, 12))).toEqual([0, 0, 0, 0]);
  });

  it("repeats the image's edge pixels (Sharpen at both ends of a 2-pixel row)", () => {
    // x=0: 11·10 − 2·(10 + 10 + 10 + 20) = 10, / 3 = 3.3 → 3; x=1: 220 − 2·(20 + 20 + 10 + 20) = 80, / 3 = 26.7 → 27
    const o = run("sharpen", io(2, 1, [grey(10), grey(20)]));
    expect(Array.from(o)).toEqual([...grey(3), ...grey(27)]);
  });

  it("adds the offset, also to alpha (Emboss Horizontal Only on a flat area: 127.5 rounds up)", () => {
    const o = run("emboss horizontal only", io(3, 3, Array(9).fill(grey(90))));
    expect(Array.from(o.subarray(16, 20))).toEqual([128, 128, 128, 128]);
  });

  it("reads past the box inside the image, not the box's edge", () => {
    // Mean Removal on the middle pixel only: its neighbours 50 are read from the layer: 9·60 − 8·50 = 140
    const px = Array(9).fill(grey(50));
    px[4] = grey(60);
    expect(Array.from(run("mean removal", io(3, 3, px, { x0: 1, y0: 1, w: 1, h: 1 })))).toEqual(grey(140));
  });

  it("gives the same result directly, by FFT and in two passes", async () => {
    let s = 7;
    const rnd = (): number => ((s = (s * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
    const px = Array.from({ length: 23 * 17 }, () => [rnd() * 255, rnd() * 255, rnd() * 255, rnd() < 0.2 ? 0 : rnd() * 255].map(Math.floor));
    const k = Float64Array.from({ length: 13 * 11 }, () => rnd() * 3);
    const K = T.kernelOf(13, 11, k, k.reduce((a, b) => a + b));
    const a = new Uint8ClampedArray(23 * 17 * 4), b = new Uint8ClampedArray(a.length);
    T.convolveDirect(io(23, 17, px), K, a);
    T.convolveFFT(io(23, 17, px), K, b);
    let off = 0;
    for (let i = 0; i < a.length; i++) off = Math.max(off, Math.abs(a[i]! - b[i]!));
    expect(off).toBeLessThanOrEqual(1);
    expect(a.filter((v, i) => v !== b[i]).length).toBeLessThan(a.length / 200);
    // the FFT in the compiled code (ADR 0213) gives the very values of the JavaScript one
    await startNativeDab();
    const big = Float64Array.from({ length: 41 * 37 }, (_, i) => ((i * 7919) % 23) - 6), K2 = T.kernelOf(41, 37, big, big.reduce((x, y) => x + y)), px2 = Array.from({ length: 300 * 260 }, (_, i) => [(i * 37) & 255, (i * 101) & 255, (i * 53) & 255, i % 7 ? 255 : 0]);
    const js = new Uint8ClampedArray(300 * 260 * 4), rs = new Uint8ClampedArray(js.length);
    native.on = false;
    T.convolveFFT(io(300, 260, px2), K2, js);
    native.on = true;
    T.convolveFFT(io(300, 260, px2), K2, rs);
    expect(rs.some((v) => v > 0)).toBe(true);
    expect(rs.filter((v, i) => v !== js[i]).length).toBe(0);
    // and its two-pass blur, short kernels summed and long ones by FFT, in a box of a bigger picture
    for (const [hr, vr] of [[2, 3], [14, 1], [25, 31]] as const) {
      const hk2 = T.gaussLine(hr), vk2 = T.gaussLine(vr), box = { x0: 37, y0: 21, w: 230, h: 190 };
      const one = new Uint8ClampedArray(box.w * box.h * 4), two = new Uint8ClampedArray(one.length);
      native.on = false;
      T.convolveSeparable(io(300, 260, px2, box), hk2, vk2, 0, one);
      native.on = true;
      T.convolveSeparable(io(300, 260, px2, box), hk2, vk2, 0, two);
      expect(two.some((v) => v > 0)).toBe(true);
      expect(two.filter((v, i) => v !== one[i]).length, `radii ${hr}, ${vr}`).toBe(0);
    }
    // and the direct sums (up to 121 taps: zero, negative, a factor, an offset), several bands of a box of a bigger picture
    for (const [kw, kh, factor, offset] of [[3, 3, 0, 0], [11, 11, 0, 0.5], [7, 5, 40, 0], [1, 9, 17, -0.25], [5, 1, 0, 0]] as const) {
      const kk = Float64Array.from({ length: kw * kh }, (_, i) => (i % 4 === 1 ? 0 : ((i * 31) % 11) - 2)), K3 = T.kernelOf(kw, kh, kk, factor, offset), box = { x0: 5, y0: 3, w: 281, h: 150 };
      const one = new Uint8ClampedArray(box.w * box.h * 4), two = new Uint8ClampedArray(one.length);
      native.on = false;
      T.convolveDirect(io(300, 260, px2, box), K3, one);
      native.on = true;
      T.convolveDirect(io(300, 260, px2, box), K3, two);
      expect(two.some((v) => v > 0), `${kw} × ${kh}`).toBe(true);
      expect(two.filter((v, i) => v !== one[i]).length, `${kw} × ${kh}`).toBe(0);
    }
    // a column times a row: the two passes match the full kernel
    const hk = Float64Array.of(1, 4, 6, 4, 1), vk = Float64Array.of(1, 2, 1), full = new Float64Array(15);
    for (let r = 0; r < 3; r++) for (let q = 0; q < 5; q++) full[r * 5 + q] = vk[r]! * hk[q]!;
    const c = new Uint8ClampedArray(a.length), e = new Uint8ClampedArray(a.length);
    T.convolveDirect(io(23, 17, px), T.kernelOf(5, 3, full, 64), c);
    T.convolveSeparable(io(23, 17, px), hk, vk, 64, e);
    expect(Array.from(e)).toEqual(Array.from(c));
  });
});

describe("kernels as the original builds them", () => {
  it("gaussian: sigma 0.3·r + 0.3, size 6·⌈sigma⌉ + 1", () => {
    const k = T.gaussLine(0);
    expect(k.length).toBe(7);
    expect(k[3]).toBeCloseTo(1 / Math.sqrt(2 * Math.PI * 0.09), 12);
    expect(k[2]! / k[3]!).toBeCloseTo(Math.exp(-1 / 0.18), 12);
    expect(T.gaussLine(5).length).toBe(13);
  });

  it("circle and rectangle masks of radius 1, no fade", () => {
    // circle: centre 255; side: n = 4/9, nf = 5 → 255·n·4/(5 − n) = 99.5 → 99 → 156; corner: n = 8/9, nf = 8 → 223.1 → 223 → 32
    const c = T.maskKernel(false, 3, 1, 0, 0, 0);
    expect(Array.from(c.k)).toEqual([32, 156, 32, 156, 255, 156, 32, 156, 32]);
    expect(c.factor).toBe(1007);
    // rectangle: side and corner 0.5 → 127 → 128
    const r = T.maskKernel(true, 3, 1, 0, 0, 0);
    expect(Array.from(r.k)).toEqual([128, 128, 128, 128, 255, 128, 128, 128, 128]);
  });

  it("edge kernels: the 'horizontal' one runs down the rows", () => {
    expect(Array.from(T.edgeKernel(false, 1, "prewitt", true, false).k)).toEqual([1, 1, 1, 0, 0, 0, -1, -1, -1]);
    expect(Array.from(T.edgeKernel(true, 1, "prewitt", true, true).k)).toEqual([-1, 0, 1, -1, 0, 1, -1, 0, 1]);
    const s = T.edgeKernel(false, 1, "simple", true, false);
    expect([s.w, s.h, ...s.k]).toEqual([1, 3, 1, 0, -1]);
  });

  it("motion blur draws a 1-pixel line with square caps", () => {
    // length 2: from 0.5 to 2.5 plus half a pixel each end → three full pixels; length 1: half, full, half (127)
    expect(Array.from(T.motionKernel(0, 2).k)).toEqual([255, 255, 255]);
    expect(Array.from(T.motionKernel(0, 1).k)).toEqual([127, 255, 127]);
  });

  it("lens blur: nothing under radius 1; a symmetric iris otherwise", () => {
    expect(T.lensKernel("Pentagon (5)", 0, 0)).toBeNull();
    const k = T.lensKernel("Quadrilateral (4)", 6, 0)!;
    expect([k.w, k.h]).toEqual([12, 12]);
    expect(k.factor).toBeGreaterThan(0);
    expect(k.k[6 * 12 + 6]).toBe(255); // deep inside: filled, no outline
    expect(k.k[0]).toBe(0); // the corner is outside the diamond
  });
});

describe("the filters", () => {
  it("Gaussian Blur radius 0 on one white pixel: 253 and 1 round it", () => {
    // one row: the column pass sums to its own weight; across, 255·1/1.00773 = 253, 255·0.003866/1.00773 = 0.98 → 1
    const o = run("gaussian blur", io(7, 1, [grey(0), grey(0), grey(0), grey(255), grey(0), grey(0), grey(0)]), { horizRadius: 0, vertRadius: 0 });
    expect(red(o)).toEqual([0, 0, 1, 253, 1, 0, 0]);
  });

  it("Motion Blur length 2 is a 3-pixel average along the row", () => {
    expect(red(run("motion blur", io(3, 1, [grey(0), grey(90), grey(0)]), { blurLength: 2 }))).toEqual([30, 30, 30]);
    // length 0: the original leaves the layer as it is
    expect(red(run("motion blur", io(3, 1, [grey(0), grey(90), grey(0)]), { blurLength: 0 }))).toEqual([0, 90, 0]);
  });

  it("Edge Detection Top Edge: the row below less the row above, + 127.5, alpha divided by 127.5, then opaque", () => {
    // 3·10·255 / 127.5 + 127.5 = 187.5 → 188; the other way round 67.5 → 68
    const below = run("edge detection", io(3, 3, [...Array(6).fill(grey(0)), ...Array(3).fill(grey(10))]), { output: "xGrowth" });
    expect(Array.from(below.subarray(16, 20))).toEqual([188, 188, 188, 255]);
    const above = run("edge detection", io(3, 3, [...Array(3).fill(grey(10)), ...Array(6).fill(grey(0))]), { output: "xGrowth" });
    expect(Array.from(above.subarray(16, 20))).toEqual([68, 68, 68, 255]);
  });

  it("Edge Detection All sides on a flat area: both gradients 128 → 2·√(2·(128/255 − 0.5)²)·255 = 1.4 → 1", () => {
    const o = run("edge detection", io(3, 3, Array(9).fill(grey(77))));
    expect(Array.from(o.subarray(16, 20))).toEqual([1, 1, 1, 255]);
  });

  it("Gaussian High Pass turns a flat area grey 127", () => {
    expect(Array.from(run("gaussianhighpass", io(3, 3, Array(9).fill(grey(200)))).subarray(16, 20))).toEqual(grey(127));
  });

  it("Height to Normal Map: a flat height is the up normal, opaque", () => {
    const o = run("height to normal", io(3, 3, Array(9).fill(grey(40))));
    expect([127, 128]).toContain(o[16]);
    expect([127, 128]).toContain(o[17]);
    expect(o[18]).toBeGreaterThanOrEqual(254);
    expect(o[19]).toBe(255);
  });

  it("Emboss with Variable Depth: grey of the difference with the lower-right neighbour, as the original finds it", () => {
    // depth 10 → ×1: (100 − 50) + 127 = 177; the last pixel is its own neighbour: 127
    expect(red(run("emboss", io(3, 1, [grey(100), grey(50), grey(50)]), { depth: 10 }))).toEqual([177, 127, 127]);
    // a box starting at x 1: the original's neighbour of x 1 is x 2 (the box's own corner added twice, the offset against its width)
    expect(red(run("emboss", io(3, 1, [grey(100), grey(50), grey(20)], { x0: 1, y0: 0, w: 2, h: 1 }), { depth: 10 }))).toEqual([157, 127]);
    // on a layer or a mask: its result over the whole painting, whatever the box (x 1's neighbour is x 2, not itself as at a box's end)
    const box = { x0: 0, y0: 0, w: 2, h: 1 }, px = [grey(100), grey(50), grey(20)];
    expect(red(run("emboss", io(3, 1, px, box), { depth: 10 }))).toEqual([177, 127]);
    expect(red(run("emboss", { ...io(3, 1, px, box), whole: true }, { depth: 10 }))).toEqual([177, 157]);
  });

  it("Wavelet Noise Reducer drops details under the threshold", () => {
    // 2 × 2 [100 104 / 100 104]: the detail −8·0.707 = −5.7 is under 7 → only the average 102 is left
    expect(red(run("waveletnoisereducer", io(2, 2, [grey(100), grey(104), grey(100), grey(104)])))).toEqual([102, 102, 102, 102]);
  });

  it("Gaussian Noise Reduction takes the blur only where it differs by more than the threshold", () => {
    // a white speck on black; the kernel is the circle of window 1 faded by 1: centre 255, side 255 − 77, corner 255 − 217 (sum 1119).
    // 255·255/1119 = 58 at the speck, 255·178/1119 = 41 beside it (both differ by more than 15), 9 at the corners (under 15: left black)
    const px = Array(9).fill(grey(0));
    px[4] = grey(255);
    expect(red(run("gaussiannoisereducer", io(3, 3, px)))).toEqual([0, 41, 0, 41, 58, 41, 0, 41, 0]);
  });

  it("Unsharp Mask leaves a flat area as it is", () => {
    const flat = (): FilterIO => io(4, 4, Array(16).fill([200, 120, 40, 255]));
    expect(Array.from(run("unsharp", flat(), { lightnessOnly: false }).subarray(20, 24))).toEqual([200, 120, 40, 255]);
    // in Lab (lightness only) the round trip lands within 1
    const o = run("unsharp", flat());
    for (const [i, v] of [200, 120, 40, 255].entries()) expect(Math.abs(o[20 + i]! - v)).toBeLessThanOrEqual(1);
  });

  it("lists every filter of the four groups with its menu entry", () => {
    expect(CONVOLVE_FILTERS.map((f) => `${f.group}:${f.id}`)).toEqual([
      "blur:blur", "blur:gaussian blur", "blur:motion blur", "blur:lens blur",
      "edge:edge detection", "edge:gaussianhighpass", "edge:height to normal",
      "emboss:emboss", "emboss:emboss laplascian", "emboss:emboss all directions", "emboss:emboss horizontal and vertical", "emboss:emboss vertical only", "emboss:emboss horizontal only",
      "enhance:sharpen", "enhance:mean removal", "enhance:unsharp", "enhance:gaussiannoisereducer", "enhance:waveletnoisereducer",
    ]);
    expect(filter("emboss horizontal and vertical").menu).toBe("Emboss Horizontal & Vertical");
    expect(filter("gaussiannoisereducer").menu).toBe("Gaussian Noise Reduction");
  });
});
