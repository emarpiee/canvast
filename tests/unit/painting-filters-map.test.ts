import { describe, expect, it } from "vitest";
import type { FilterIO, FilterValues } from "../../src/painting/filter-kit";
import { MAP_FILTERS } from "../../src/painting/filter-map";
import { Random2D } from "../../src/painting/filter-random";
import type { Gradient } from "../../src/painting/gradient";

const def = (id: string) => MAP_FILTERS.find((d) => d.id === id)!;
const defaults = (id: string): FilterValues => Object.fromEntries((def(id).rows ?? []).map((r) => [r.k, r.def]));

/** Runs a filter on a `w`×`h` box whose pixels are `px` (rgba each), the whole painting, with `v` over the defaults. */
function run(id: string, px: number[][], w: number, h: number, v: FilterValues = {}, res: Record<string, unknown> = {}): number[][] {
  const src = new Uint8ClampedArray(px.flat());
  const io: FilterIO = { src, sw: w, sh: h, ox: 0, oy: 0, w, h, out: new Uint8ClampedArray(src), x0: 0, y0: 0, width: w, height: h, v: { ...defaults(id), ...v }, res };
  def(id).run(io);
  return Array.from({ length: w * h }, (_, i) => Array.from(io.out.slice(i * 4, i * 4 + 4)));
}

describe("Colors filters", () => {
  it("Maximize / Minimize Channel keep only the strongest (weakest) channel; ties keep each", () => {
    expect(run("maximize", [[10, 200, 50, 255], [100, 100, 20, 7]], 2, 1)).toEqual([[0, 200, 0, 255], [100, 100, 0, 7]]);
    expect(run("minimize", [[10, 200, 50, 255]], 1, 1)).toEqual([[10, 0, 0, 255]]);
    expect(def("maximize").rows).toBeUndefined();
  });

  it("Color to Alpha: the colour goes clear, black against white is 100 apart in Lab", () => {
    // White on white: difference 0, opacity 0, colour taken out to 0. Black against white: the profile's colorants' Y add up to 1, so
    // white's L* is 100 and the difference is 100, the threshold: opacity 1, black stays black.
    expect(run("colortoalpha", [[255, 255, 255, 255], [50, 60, 70, 0], [0, 0, 0, 255]], 3, 1)).toEqual([[0, 0, 0, 0], [50, 60, 70, 0], [0, 0, 0, 255]]);
    // Threshold 255: black is 100/255 opaque (alpha 100), its colour (0 − 255) / 0.392 + 255 cut to 0.
    expect(run("colortoalpha", [[0, 0, 0, 255]], 1, 1, { threshold: 255 })).toEqual([[0, 0, 0, 100]]);
  });

  it("Fast Color Overlay: Normal keeps alpha, Tint takes black to the colour and keeps white, clear pixels cleared", () => {
    expect(run("fastcoloroverlay", [[10, 20, 30, 128]], 1, 1)).toEqual([[62, 140, 236, 128]]);
    expect(run("fastcoloroverlay", [[10, 20, 30, 128]], 1, 1, { opacity: 50 })).toEqual([[36, 80, 133, 128]]);
    expect(run("fastcoloroverlay", [[0, 0, 0, 255], [255, 255, 255, 255], [9, 9, 9, 0]], 3, 1, { compositeop: "tint" })).toEqual([[62, 140, 236, 255], [255, 255, 255, 255], [0, 0, 0, 0]]);
  });

  it("Propagate Colors fills the clear pixels with the nearest colour; Restricted stops at the distance", () => {
    const row = [[255, 0, 0, 100], [0, 0, 0, 0], [0, 0, 0, 0]];
    expect(run("propagatecolors", row, 3, 1)).toEqual([[255, 0, 0, 255], [255, 0, 0, 255], [255, 0, 0, 255]]);
    expect(run("propagatecolors", row, 3, 1, { expansionMode: "bounded", expansionAmount: 1 })).toEqual([[255, 0, 0, 255], [255, 0, 0, 255], [0, 0, 0, 0]]);
    expect(run("propagatecolors", row, 3, 1, { alphaChannelMode: "preserve" })).toEqual([[255, 0, 0, 100], [255, 0, 0, 0], [255, 0, 0, 0]]);
    // One step on the diagonal: 256 for Rectangle (within 1 px), 362 for Octagon and 512 for Diamond (beyond it).
    const sq = [[0, 0, 255, 255], [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]];
    const diag = (m: string) => run("propagatecolors", sq, 2, 2, { distanceMetric: m, expansionMode: "bounded", expansionAmount: 1 })[3]![3];
    expect([diag("chessboard"), diag("euclidean"), diag("cityBlock")]).toEqual([255, 0, 0]);
    expect(def("propagatecolors").margin!({ expansionMode: "bounded", expansionAmount: 2.5 })).toBe(3);
  });

  it("Color Transfer: a picture's own statistics leave it as it is; a flat picture's colour fills a layer", () => {
    const px = [[10, 20, 30, 255], [200, 100, 50, 255], [90, 180, 250, 255]];
    const image = { data: new Uint8ClampedArray(px.flat()), width: 3, height: 1 };
    const out = run("colortransfer", px, 3, 1, {}, { filename: image });
    out.forEach((p, i) => p.forEach((c, k) => expect(Math.abs(c - px[i]![k]!)).toBeLessThanOrEqual(1)));
    const flat = { data: new Uint8ClampedArray([10, 200, 30, 255, 10, 200, 30, 255]), width: 2, height: 1 };
    for (const p of run("colortransfer", px, 3, 1, {}, { filename: flat })) [10, 200, 30].forEach((c, k) => expect(Math.abs(p[k]! - c)).toBeLessThanOrEqual(1));
    expect(run("colortransfer", px, 3, 1, {}, { filename: null })).toEqual(px);
  });
});

describe("Map filters", () => {
  const bw: Gradient = { kind: "stops", name: "bw", stops: [{ pos: 0, colour: [0, 0, 0, 1], type: "colour" }, { pos: 1, colour: [1, 1, 1, 1], type: "colour" }] };
  // A 10×10 painting: 20 cached colours. Grey 128 → place 10 of 19; grey 100 → place 7.
  const gmap = (v: FilterValues, res: Record<string, unknown> = { gradient: bw }) => {
    const src = new Uint8ClampedArray([128, 128, 128, 255, 100, 100, 100, 90]);
    const io: FilterIO = { src, sw: 2, sh: 1, ox: 0, oy: 0, w: 2, h: 1, out: new Uint8ClampedArray(src), x0: 0, y0: 0, width: 10, height: 10, v: { ...defaults("gradientmap"), ...v }, res };
    def("gradientmap").run(io);
    return Array.from(io.out);
  };
  it("Gradient Map: Blend, Nearest and Dither pick the colour at the pixel's lightness, keeping the lower alpha", () => {
    // Blend: 10/19 of the way, weights in 1/32767ths: 0.526323 × 255 = 134.2.
    expect(gmap({}).slice(0, 4)).toEqual([134, 134, 134, 255]);
    expect(gmap({ colorMode: "1" })).toEqual([255, 255, 255, 255, 0, 0, 0, 90]);
    // Dither with no pattern: the threshold is 0.5 (10/19 > 0.5 takes the right stop, 7/19 the left).
    expect(gmap({ colorMode: "2" })).toEqual([255, 255, 255, 255, 0, 0, 0, 90]);
    // A white pattern of spread 1 puts the threshold at 1: both take the left stop.
    const pattern = { data: new Uint8ClampedArray([255, 255, 255, 255]), width: 1, height: 1 };
    expect(gmap({ colorMode: "2" }, { gradient: bw, "dither/pattern": pattern })).toEqual([0, 0, 0, 255, 0, 0, 0, 90]);
    expect(gmap({}, { gradient: null })).toEqual([128, 128, 128, 255, 100, 100, 100, 90]);
    // Noise: the threshold at each pixel is the original's 2D random value for the seed there (spread 1): right stop when 10/19 (7/19)
    // is past it.
    const r = new Random2D(7), want = [10 / 19 >= r.at(0, 0) ? 255 : 0, 7 / 19 >= r.at(1, 0) ? 255 : 0];
    expect(gmap({ colorMode: "2", "dither/thresholdMode": "1", "dither/noiseSeed": 7 })).toEqual([want[0], want[0], want[0], 255, want[1], want[1], want[1], 90]);
  });

  it("dithering by pattern: the pattern's lightness (or alpha) at the pixel, tiled from the painting's corner, is the threshold", () => {
    // Two pattern pixels: grey 153 has lightness (153 + 153) / 510 = 0.6, grey 51 has 0.2. 10/19 = 0.526 < 0.6 takes the left stop
    // (black); 7/19 = 0.368 >= 0.2 takes the right one (white).
    const grey = { data: new Uint8ClampedArray([153, 153, 153, 255, 51, 51, 51, 255]), width: 2, height: 1 };
    expect(gmap({ colorMode: "2" }, { gradient: bw, "dither/pattern": grey })).toEqual([0, 0, 0, 255, 255, 255, 255, 90]);
    // Spread 0.5: 0.25 + 0.6 × 0.5 = 0.55 (still above 0.526) and 0.25 + 0.2 × 0.5 = 0.35 (still below 0.368).
    expect(gmap({ colorMode: "2", "dither/spread": 0.5 }, { gradient: bw, "dither/pattern": grey })).toEqual([0, 0, 0, 255, 255, 255, 255, 90]);
    // Auto takes the alpha when it ranges more than the lightness: 200/255 = 0.784 and 50/255 = 0.196.
    const clear = { data: new Uint8ClampedArray([128, 128, 128, 200, 128, 128, 128, 50]), width: 2, height: 1 };
    expect(gmap({ colorMode: "2" }, { gradient: bw, "dither/pattern": clear })).toEqual([0, 0, 0, 255, 255, 255, 255, 90]);
    // Value Mode Lightness on the same pattern: 0.502 everywhere: 10/19 is past it, 7/19 is not.
    expect(gmap({ colorMode: "2", "dither/patternValueMode": "1" }, { gradient: bw, "dither/pattern": clear })).toEqual([255, 255, 255, 255, 0, 0, 0, 90]);
    // A pattern one pixel wide repeats: both pixels read its only pixel (0.6).
    const one = { data: new Uint8ClampedArray([153, 153, 153, 255]), width: 1, height: 1 };
    expect(gmap({ colorMode: "2" }, { gradient: bw, "dither/pattern": one })).toEqual([0, 0, 0, 255, 0, 0, 0, 90]);
    // Palettize's alpha dither (with dithering on, as the original) reads its own pattern: alpha 0.4 against 0.6 (pattern grey 153) is cut to 0, against 0.2 kept.
    const palette = { name: "p", colours: [[0, 0, 0]] as const };
    expect(run("palettize", [[0, 0, 0, 102], [0, 0, 0, 102]], 2, 1, { ditherEnabled: true, alphaMode: "2" }, { palette, "alphaDither/pattern": grey })).toEqual([[0, 0, 0, 0], [0, 0, 0, 255]]);
  });

  it("the dither's pattern is picked in the window under Threshold Mode while it is Pattern, the original's default pattern named", () => {
    expect(def("gradientmap").widgets).toContainEqual({ kind: "pattern", key: "dither/pattern", when: ["dither/thresholdMode", "0"] });
    expect(def("gradientmap").hidden).toEqual({ "dither/pattern": "DITH 0202 GEN " });
    expect(def("palettize").widgets?.filter((w) => w.kind === "pattern").map((w) => [w.kind === "pattern" && w.key, w.when])).toEqual([
      ["dither/pattern", ["dither/thresholdMode", "0"]],
      ["alphaDither/pattern", ["alphaDither/thresholdMode", "0"]],
    ]);
  });

  it("Normalize makes the colour a unit direction, cutting to 8 bits", () => {
    // (1, −1, −1) / √3 = ±0.57735 → 0.788675 × 255 = 201.1 and 0.211325 × 255 = 53.9.
    expect(run("normalize", [[255, 0, 0, 77]], 1, 1)).toEqual([[201, 53, 53, 77]]);
  });

  it("Palettize: nearest palette colour in Lab or RGB, alpha clipped or by index, duplicates kept once", () => {
    const palette = { name: "p", colours: [[0, 0, 0], [255, 255, 255], [255, 0, 0]] as const };
    expect(run("palettize", [[200, 30, 30, 200], [60, 60, 60, 100]], 2, 1, {}, { palette })).toEqual([[255, 0, 0, 255], [0, 0, 0, 0]]);
    expect(run("palettize", [[200, 30, 30, 200], [60, 60, 60, 100]], 2, 1, { alphaMode: "1", alphaIndex: 2 }, { palette })).toEqual([[255, 0, 0, 0], [0, 0, 0, 255]]);
    expect(run("palettize", [[200, 30, 30, 100]], 1, 1, { alphaEnabled: false }, { palette })).toEqual([[255, 0, 0, 100]]);
    expect(run("palettize", [[120, 0, 130, 255]], 1, 1, { colorspace: "1" }, { palette: { name: "rb", colours: [[255, 0, 0], [0, 0, 255]] } })).toEqual([[0, 0, 255, 255]]);
    // The second black (place 1) is dropped, so black is place 0 and Index 1 clears nothing.
    expect(run("palettize", [[0, 0, 0, 255]], 1, 1, { alphaMode: "1", alphaIndex: 1 }, { palette: { name: "d", colours: [[0, 0, 0], [0, 0, 0], [255, 255, 255]] } })).toEqual([[0, 0, 0, 255]]);
    // Nearest Colors at threshold 0.5 takes the nearer of the two, whichever comes first in the palette.
    const two = { palette: { name: "bw", colours: [[0, 0, 0], [255, 255, 255]] } };
    expect(run("palettize", [[50, 50, 50, 255], [220, 220, 220, 255]], 2, 1, { ditherEnabled: true, "dither/colorMode": "1" }, two)).toEqual([[0, 0, 0, 255], [255, 255, 255, 255]]);
    expect(run("palettize", [[50, 50, 50, 255]], 1, 1, {}, { palette: null })).toEqual([[50, 50, 50, 255]]);
  });

  it("Phong Bumpmap lights a flat surface by ambient + diffuse + specular, opaque; with no light it is white", () => {
    const off = { illuminantIsEnabled0: false, illuminantIsEnabled1: false };
    expect(run("phongbumpmap", [[1, 2, 3, 0]], 1, 1, off)).toEqual([[255, 255, 255, 255]]);
    // One white light from straight above: 0.1 + 0.2 + 0.3 = 0.6 → 39321 at 16 bits → 153.
    const one = { illuminantIsEnabled1: false, illuminantColor0: "#ffffff", Inclination0: 90, ambientReflectivity: 0.1, diffuseReflectivity: 0.2, specularReflectivity: 0.3 };
    expect(run("phongbumpmap", [[9, 9, 9, 0]], 1, 1, one)).toEqual([[153, 153, 153, 255]]);
    expect(run("phongbumpmap", [[9, 9, 9, 0]], 1, 1, { ...one, illuminantColor0: "#ffff00", diffuseReflectivityIsEnabled: false, specularReflectivityIsEnabled: false, ambientReflectivity: 0.5 })).toEqual([[128, 128, 0, 255]]);
  });

  it("Phong Bumpmap reads the slope from the height channel round the pixel", () => {
    // Blue 0 on the left, 80 on the right: normal (−80, 0, 8) / 80.4 → x −0.99504. A light from the left (azimuth 270, flat) gives 0.99504.
    const src = new Uint8ClampedArray(9 * 4);
    src[3 * 4 + 2] = 0;
    src[5 * 4 + 2] = 80;
    const lit = (azimuth: number) => {
      const io: FilterIO = { src, sw: 3, sh: 3, ox: 1, oy: 1, w: 1, h: 1, out: new Uint8ClampedArray(4), x0: 1, y0: 1, width: 3, height: 3, res: {}, v: { ...defaults("phongbumpmap"), illuminantIsEnabled1: false, illuminantColor0: "#ffffff", Azimuth0: azimuth, Inclination0: 0, ambientReflectivity: 0, diffuseReflectivity: 1, specularReflectivityIsEnabled: false } };
      def("phongbumpmap").run(io);
      return Array.from(io.out);
    };
    expect(lit(270)).toEqual([254, 254, 254, 255]);
    expect(lit(90)).toEqual([0, 0, 0, 255]);
  });

  it("Round Corners clears what lies past the radius from each corner's centre (whole-pixel places)", () => {
    const px = Array.from({ length: 100 }, () => [5, 5, 5, 255]);
    const out = run("roundcorners", px, 10, 10, { radius: 4 });
    expect(out.flatMap((p, i) => (p[3] === 0 ? [i] : []))).toEqual([0, 9, 90, 99]);
    expect(run("roundcorners", px, 10, 10, { radius: 3 }).every((p) => p[3] === 255)).toBe(true);
  });

  it("Small Tiles shrinks the layer's extent (64-pixel tiles) by nearest pixel into n × n tiles from the top left", () => {
    const px = Array.from({ length: 128 * 128 }, (_, i) => [i % 128, Math.floor(i / 128), 0, 255]);
    const at = (o: number[][], x: number, y: number) => o[y * 128 + x];
    const two = run("smalltiles", px, 128, 128);
    expect(at(two, 70, 5)).toEqual([12, 10, 0, 255]);
    const three = run("smalltiles", px, 128, 128, { numberOfTiles: 3 });
    expect(at(three, 41, 0)).toEqual([124, 0, 0, 255]);
    expect(at(three, 126, 0)).toEqual([0, 0, 0, 0]);
    // A 4×4 layer's extent is a whole 64-pixel tile, so the second column samples x = 32, outside the layer.
    expect(run("smalltiles", Array.from({ length: 16 }, () => [7, 7, 7, 255]), 4, 4).slice(0, 2)).toEqual([[7, 7, 7, 255], [0, 0, 0, 0]]);
  });

  it("every filter has its id, names and group as the original registers them", () => {
    expect(MAP_FILTERS.map((d) => [d.id, d.group])).toEqual([
      ["colortransfer", "color"], ["colortoalpha", "color"], ["maximize", "color"], ["minimize", "color"], ["fastcoloroverlay", "color"], ["propagatecolors", "color"],
      ["gradientmap", "map"], ["normalize", "map"], ["palettize", "map"], ["phongbumpmap", "map"], ["roundcorners", "map"], ["smalltiles", "map"],
    ]);
  });
});
