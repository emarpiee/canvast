import { describe, expect, it } from "vitest";
import { HALFTONE_FILTERS, hardnessTable, noiseWeightTable } from "../../src/painting/filter-halftone";
import { GENERATORS, cellOrder, gradientEnds, grayOf, multigridRhombs, noise4, noisePerm, overTable, screentoneSampler, toneOf } from "../../src/painting/generators";
import type { FilterIO, FilterValues } from "../../src/painting/filter-kit";

const def = HALFTONE_FILTERS[0]!;
/** The filter's defaults (rows and hidden values), with `v` over them. */
function values(v: FilterValues = {}): FilterValues {
  const out: FilterValues = { ...(def.hidden ?? {}) };
  for (const r of def.rows ?? []) out[r.k] = r.def;
  return { ...out, ...v };
}
/** Runs Halftone on a row of pixels (RGBA) at the painting's origin. */
function run(px: number[][], v: FilterValues = {}): number[][] {
  const w = px.length, src = new Uint8ClampedArray(px.flat());
  const io: FilterIO = { src, sw: w, sh: 1, ox: 0, oy: 0, w, h: 1, out: new Uint8ClampedArray(src), x0: 0, y0: 0, width: w, height: 1, v: values(v), res: {} };
  def.run(io);
  return px.map((_, i) => [...io.out.subarray(i * 4, i * 4 + 4)]);
}
/** A screentone's settings (unprefixed) at its defaults, with `v` over them. */
function screen(v: FilterValues = {}): FilterValues {
  const g = GENERATORS.find((x) => x.id === "screentone")!, out: FilterValues = { ...(g.hidden ?? {}) };
  for (const r of g.rows) out[r.k] = r.def;
  return { ...out, ...v };
}

describe("Halftone as the original registers it", () => {
  it("is one Artistic filter with the original's id, name and menu entry, and no shortcut", () => {
    expect(HALFTONE_FILTERS.map((f) => [f.id, f.name, f.menu, f.group, f.keys ?? ""])).toEqual([["halftone", "Halftone", "Halftone", "artistic", ""]]);
  });
  it("keeps the original's configuration keys and per-page defaults", () => {
    const v = values();
    expect(v["mode"]).toBe("intensity");
    expect(v["intensity_generator"]).toBe("screentone");
    expect(v["intensity_hardness"]).toBe(80);
    expect(v["intensity_generator_screentone_rotation"]).toBe(45);
    expect(v["intensity_generator_screentone_contrast"]).toBe(50);
    // blue, green, red at 15, 45 and 75 degrees (the colour space lists blue first)
    expect([0, 1, 2].map((i) => v[`RGBA_channel${i}_generator_screentone_rotation`])).toEqual([15, 45, 75]);
    expect(v["alpha_generator_screentone_contrast"]).toBe(50);
    expect(v["color_model_id"]).toBe("RGBA");
    // the generator list: None, then the built generators ordered by id
    const gen = def.rows!.find((r) => r.k === "intensity_generator")!;
    expect(gen.t === "choice" && gen.opts.map((o) => o[1])).toEqual(["None", "Colour", "Gradient", "Multigrid", "Pattern", "Screentone", "Simplex Noise"]);
  });
  it("shows a generator's rows with its page's generator, and the page with its mode", () => {
    const row = (k: string) => def.rows!.find((r) => r.k === k)!;
    expect(row("intensity_generator").when).toEqual(["mode", "intensity"]);
    expect(row("intensity_generator_screentone_pattern").when).toEqual(["intensity_generator", "screentone"]);
    expect(row("intensity_generator_screentone_shape").when).toEqual(["intensity_generator_screentone_pattern", "0"]);
    expect(row("RGBA_channel2_generator_simplex_noise_frequency").when).toEqual(["RGBA_channel2_generator", "simplex_noise"]);
    expect(row("intensity_generator_screentone_rotation").section).toBe("Intensity › Screen Generator › Transformation");
    expect(def.links).toContainEqual({ key: "alpha_generator_screentone_keep_size_square", a: "alpha_generator_screentone_size_x", b: "alpha_generator_screentone_size_y" });
  });
});

describe("Halftone's tables", () => {
  it("hardness 80%: a line of slope 5 through the middle, a threshold at 100%", () => {
    const t = hardnessTable(0.8);
    expect([t[0], t[102], t[125], t[128], t[153], t[255]]).toEqual([0, 0, 115, 130, 255, 255]);
    const hard = hardnessTable(1);
    expect([hard[127], hard[128]]).toEqual([0, 255]);
  });
  it("the screen moves middle greys most", () => {
    const t = noiseWeightTable(0.8);
    expect([t[0], t[127], t[255]]).toEqual([202, 255, 202]); // 0.792 × 255 at the ends, (2 + 0.792) × 255 clamped in the middle
  });
});

describe("Halftone's modes", () => {
  const grey = { intensity_generator: "color", intensity_generator_color_color: "#808080" };
  it("intensity: a neutral screen leaves the brightness through the hardness curve as the mask of black over white", () => {
    // brightness (200·30 + 100·59 + 50·11 + 50) / 100 = 125, hardness 125 → 115, mask 140: white 255 − 140
    expect(run([[200, 100, 50, 255], [200, 100, 50, 128]], grey)).toEqual([[115, 115, 115, 255], [115, 115, 115, 128]]);
  });
  it("intensity: a black screen pushes the value to 0 (all foreground), inverted to white", () => {
    const black = { intensity_generator: "color", intensity_generator_color_color: "#000000" };
    expect(run([[200, 100, 50, 255]], black)).toEqual([[0, 0, 0, 255]]);
    expect(run([[200, 100, 50, 255]], { ...black, intensity_invert: true })).toEqual([[255, 255, 255, 255]]);
  });
  it("intensity with no generator leaves the layer as it is", () => {
    expect(run([[200, 100, 50, 255]], { intensity_generator: "" })).toEqual([[200, 100, 50, 255]]);
  });
  it("independent channels: each channel screened on its own page (channel 0 is blue)", () => {
    const v = { mode: "independent_channels", RGBA_channel0_generator: "color", RGBA_channel0_generator_color_color: "#808080", RGBA_channel1_generator: "", RGBA_channel2_generator: "" };
    // blue 50: 255 − 50 = 205 → hardness 255 → 255 − 255 = 0; red and green untouched
    expect(run([[200, 100, 50, 77]], v)).toEqual([[200, 100, 0, 77]]);
  });
  it("alpha: only the alpha screened", () => {
    const v = { mode: "alpha", alpha_generator: "color", alpha_generator_color_color: "#808080" };
    // alpha 200: 255 − 200 = 55 → hardness 0 → 255
    expect(run([[10, 20, 30, 200]], v)).toEqual([[10, 20, 30, 255]]);
  });
});

describe("the generators' shared pieces", () => {
  it("grey of an sRGB colour: black, white and neutral greys keep their value", () => {
    expect([grayOf(0, 0, 0), grayOf(255, 255, 255), grayOf(128, 128, 128)]).toEqual([0, 255, 128]);
  });
  it("grey 'over' at full and no mask, and through half the mask", () => {
    const t = overTable([0, 0, 0], 255, [255, 255, 255], 255, true);
    expect([...t.subarray(0, 4)]).toEqual([255, 255, 255, 255]);
    expect([...t.subarray(255 * 4, 256 * 4)]).toEqual([0, 0, 0, 255]);
    expect(t[128 * 4]).toBe(127); // 255 + (0 − 255)·128/255, rounded as the original's integer blend
  });
  it("brightness and contrast: identity at 50/50, a slope at 95, a threshold at 100", () => {
    expect(toneOf(50, 50)(0.37)).toBe(0.37);
    expect(toneOf(50, 95)(0.5)).toBeCloseTo(0.5, 12);
    expect(toneOf(50, 95)(0.6)).toBeCloseTo(1.5, 12);
    expect([toneOf(50, 100)(0.49), toneOf(50, 100)(0.5)]).toEqual([0, 1]);
  });
  it("cells light up furthest first", () => {
    expect(cellOrder(1, 1)).toEqual([0]);
    expect(cellOrder(2, 2)).toEqual([0, 2, 3, 1]);
  });
});

describe("Screentone", () => {
  const px = { size_mode: "1", align_to_pixel_grid: false, rotation: 0, equalization_mode: "0" };
  it("round dots: 1 at the cell's corner, 0 at its middle, 1/√2 half way along an edge", () => {
    const s = screentoneSampler(screen(px))!;
    expect(s(0, 0)).toBeCloseTo(1, 12);
    expect(s(5, 5)).toBeCloseTo(0, 12);
    expect(s(5, 0)).toBeCloseTo(Math.SQRT1_2, 12);
  });
  it("function-based equalization of round dots: π z² / 2 inside the circle", () => {
    const s = screentoneSampler(screen({ ...px, equalization_mode: "1" }))!;
    expect(s(5, 0)).toBeCloseTo(Math.PI / 4, 12);
  });
  it("straight lines run along x, turned upright at 90 degrees", () => {
    const lines = screen({ ...px, pattern: "1", shape_lines: "0" });
    const s = screentoneSampler(lines)!;
    expect([s(3, 0), s(3, 5)].map((v) => Math.round(v * 1e9) / 1e9)).toEqual([1, 0]);
    const up = screentoneSampler({ ...lines, rotation: 90 })!;
    expect([up(0, 3), up(5, 3)].map((v) => Math.round(v * 1e9) / 1e9)).toEqual([1, 0]);
  });
  it("the template gives every pixel of a macrocell its own rank: each rank twice in a 28 × 28 tile at the defaults", () => {
    // 300 / 30 = 10 px cells at 45°: sides (7, −7) and (7, 7), grown to a 2 × 2 macrocell of 392 pixels; the tile 28 × 28 holds two
    const s = screentoneSampler(screen())!, seen = new Map<number, number>();
    for (let y = 0; y < 28; y++) for (let x = 0; x < 28; x++) seen.set(s(x, y), (seen.get(s(x, y)) ?? 0) + 1);
    expect(seen.size).toBe(392);
    expect([...seen.values()].every((n) => n === 2)).toBe(true);
    expect(Math.min(...seen.keys())).toBe(0);
    expect(Math.max(...seen.keys())).toBe(1);
  });
  it("paints black dots on white (tone at the defaults: a dot's middle black, a cell's corner white)", () => {
    const g = GENERATORS.find((x) => x.id === "screentone")!, out = new Uint8ClampedArray(10 * 10 * 4);
    g.fill({ out, w: 10, h: 10, x0: 0, y0: 0, width: 10, height: 10, v: screen({ ...px, contrast: 50 }) });
    expect([...out.subarray((5 * 10 + 5) * 4, (5 * 10 + 5) * 4 + 4)]).toEqual([0, 0, 0, 255]);
    expect([...out.subarray(0, 4)]).toEqual([255, 255, 255, 255]);
  });
});

describe("Simplex Noise", () => {
  it("matches the original's noise at a few points (values from its own C code)", () => {
    const p0 = noisePerm(0);
    expect(noise4(p0, 0.5, 0.25, 0.5, 0.25)).toBeCloseTo(-0.15598385899911107, 13);
    expect(noise4(p0, 3.7, -1.2, 3.7, -1.2)).toBeCloseTo(-0.24113714845994597, 13);
    expect(noise4(p0, 10.1, 20.2, 0.3, 0.4)).toBeCloseTo(0.2981409764748269, 13);
    expect(noise4(noisePerm(12345), 1.25, 2.5, 1.25, 2.5)).toBeCloseTo(0.13243776425876758, 13);
  });
  it("its seed shuffles 0..255", () => {
    expect([...noisePerm(7)].sort((a, b) => a - b)).toEqual(Array.from({ length: 256 }, (_, i) => i));
  });
});

/** A generator's settings (unprefixed) at its defaults, with `v` over them. */
function genValues(id: string, v: FilterValues = {}): FilterValues {
  const g = GENERATORS.find((x) => x.id === id)!, out: FilterValues = { ...(g.hidden ?? {}) };
  for (const r of g.rows) out[r.k] = r.def;
  return { ...out, ...v };
}
/** Runs a generator over a `w` × `h` box at `x0`, `y0` of a `width` × `height` painting; its pixels as rgba each. */
function gen(id: string, v: FilterValues, box: { w: number; h: number; x0?: number; y0?: number; width?: number; height?: number }, res: Record<string, unknown> = {}, gray = false): number[][] {
  const out = new Uint8ClampedArray(box.w * box.h * 4).fill(7);
  GENERATORS.find((x) => x.id === id)!.fill({ out, w: box.w, h: box.h, x0: box.x0 ?? 0, y0: box.y0 ?? 0, width: box.width ?? box.w, height: box.height ?? box.h, v: genValues(id, v), res, gray });
  return Array.from({ length: box.w * box.h }, (_, i) => [...out.subarray(i * 4, i * 4 + 4)]);
}

describe("Gradient generator", () => {
  it("has the original's options and defaults: linear from the left edge's middle to the right edge's", () => {
    const v = genValues("gradient");
    expect([v["shape"], v["repeat"], v["antialias_threshold"], v["reverse"], v["dither"]]).toEqual(["linear", "none", 0, false, false]);
    expect([v["start_position_x"], v["start_position_x_units"], v["start_position_y"], v["start_position_y_units"]]).toEqual([0, "percent_of_width", 50, "percent_of_height"]);
    expect([v["end_position_coordinate_system"], v["end_position_x"], v["end_position_y"], v["end_position_angle"], v["end_position_distance"]]).toEqual(["cartesian", 100, 50, 0, 100]);
    expect(GENERATORS.find((g) => g.id === "gradient")!.widgets).toEqual([{ kind: "gradient", key: "gradient" }]);
  });
  it("works out its ends in pixels: shares of a side, relative to the start, or by angle (up) and distance", () => {
    expect(gradientEnds(genValues("gradient"), "", 200, 100)).toEqual([[0, 50], [200, 50]]);
    const rel = genValues("gradient", { end_position_x: 10, end_position_x_units: "pixels", end_position_x_positioning: "relative", start_position_x: 25, start_position_x_units: "percent_of_longest_side" });
    expect(gradientEnds(rel, "", 200, 100)).toEqual([[50, 50], [60, 50]]);
    const [s, e] = gradientEnds(genValues("gradient", { end_position_coordinate_system: "polar", end_position_angle: 90, end_position_distance: 50, end_position_distance_units: "percent_of_shortest_side" }), "", 200, 100);
    expect(s).toEqual([0, 50]);
    expect(e[0]).toBeCloseTo(0, 12);
    expect(e[1]).toBeCloseTo(0, 12);
  });
  it("paints black to white with no gradient picked, its colours cached at the box's longest side", () => {
    // 10 cached colours (k / 9): x = 5 is place 0.5 → colour 5 / 9 → 141.67 → 142; x = 9 is place 0.9 → colour 8 / 9 → 227.
    const px = gen("gradient", {}, { w: 10, h: 1 });
    expect([px[0], px[5], px[9]]).toEqual([[0, 0, 0, 255], [142, 142, 142, 255], [227, 227, 227, 255]]);
    expect(gen("gradient", { reverse: true }, { w: 10, h: 1 })[0]).toEqual([255, 255, 255, 255]);
    const red = { kind: "stops", name: "r", stops: [{ pos: 0, colour: [1, 0, 0, 1], type: "colour" }, { pos: 1, colour: [1, 0, 0, 0], type: "colour" }] };
    expect(gen("gradient", {}, { w: 10, h: 1 }, { gradient: red })[0]).toEqual([255, 0, 0, 255]);
  });
});

describe("Pattern generator", () => {
  // A 2 × 2 pattern: black, white / grey 100, grey 200.
  const img = { data: new Uint8ClampedArray([0, 0, 0, 255, 255, 255, 255, 255, 100, 100, 100, 255, 200, 200, 200, 255]), width: 2, height: 2 };
  const pat = (v: FilterValues, gray = false) => gen("pattern", v, { w: 4, h: 2 }, { pattern: img }, gray);
  it("has the original's transform options, its default pattern named, size kept square", () => {
    const v = genValues("pattern");
    expect([v["pattern"], v["transform_scale_x"], v["transform_offset_x"], v["transform_shear_x"], v["transform_rotation_z"], v["transform_align_to_pixel_grid"], v["transform_keep_scale_aspect"]]).toEqual(["Grid01.pat", 100, 0, 0, 0, false, true]);
  });
  it("repeats the pattern's own pixels, moved by whole pixels", () => {
    expect(pat({}).map((p) => p[0])).toEqual([0, 255, 0, 255, 100, 200, 100, 200]);
    expect(pat({ transform_offset_x: 1 }).map((p) => p[0])).toEqual([255, 0, 255, 0, 200, 100, 200, 100]);
  });
  it("samples between pixels as the original: four 0..255 shares, mixed by alpha", () => {
    // 200 %: x = 1 reads (0.5, 0): shares 128 and 128 of black and white → 255 × 255 × 128 / (255 × 256) rounded = 128.
    expect(pat({ transform_scale_x: 200 })[1]).toEqual([128, 128, 128, 255]);
    // a quarter turn: x = 1, y = 0 reads (0, −1), the grey 100 below black
    expect(pat({ transform_rotation_z: 90 })[1]).toEqual([100, 100, 100, 255]);
  });
  it("kept on whole pixels: the repeat rounded to 3 px at 140 %, so x = 3 reads the pattern's corner again", () => {
    // unaligned, x = 3 reads 3 / 1.4 = 2.14: shares 219 and 36 of black and white → 36
    expect(pat({ transform_scale_x: 140 })[3]![0]).toBe(36);
    expect(pat({ transform_scale_x: 140, transform_align_to_pixel_grid: true })[3]![0]).toBe(0);
  });
  it("paints grey for a grey target, and nothing without a pattern", () => {
    expect(pat({}, true)[4]).toEqual([grayOf(100, 100, 100), grayOf(100, 100, 100), grayOf(100, 100, 100), 255]);
    expect(gen("pattern", {}, { w: 1, h: 1 })).toEqual([[0, 0, 0, 0]]);
  });
});

describe("Multigrid generator", () => {
  it("has the original's options and defaults", () => {
    const v = genValues("multigrid");
    expect([v["dimensions"], v["divisions"], v["offset"], v["lineWidth"], v["connectorType"], v["connectorWidth"], v["colorRatio"], v["colorIntersect"], v["colorIndex"]]).toEqual([5, 5, 0.2, 1, "0", 1, 1, 0, 0]);
  });
  it("makes one rhomb per crossing of two lines, each with unit sides along its two lines' directions", () => {
    // 3 sets of one line each, 0.2 from the middle: three crossings
    expect(multigridRhombs(3, 0, 0.2)).toHaveLength(3);
    for (const r of multigridRhombs(5, 1, 0.2)) {
      const s = r.shape, len = (a: number, b: number) => Math.hypot(s[a]![0] - s[b]![0], s[a]![1] - s[b]![1]);
      expect([len(0, 1), len(1, 2), len(2, 3), len(3, 0)].map((x) => Math.round(x * 1e9) / 1e9)).toEqual([1, 1, 1, 1]);
      expect(s[4]).toEqual(s[0]);
    }
  });
  it("lines too wide for the rhombs leave only the line colour; the box past its own size from the corner is left clear", () => {
    // scale √(10² + 10²) / 2 / 1 = 7.07 px a unit, line width 99: rhombs shrink to nothing
    expect(new Set(gen("multigrid", { lineColor: "#ff0000", lineWidth: 99, divisions: 1 }, { w: 10, h: 10 }).map(String))).toEqual(new Set(["255,0,0,255"]));
    const off = gen("multigrid", { lineColor: "#ff0000", lineWidth: 99, divisions: 1 }, { w: 10, h: 1, x0: 5, width: 20, height: 1 });
    expect([off[4], off[5]]).toEqual([[255, 0, 0, 255], [0, 0, 0, 0]]);
  });
  it("squares (4 dimensions) have equal diagonals: ratio 1 puts them at the gradient's start, green, over black lines", () => {
    const px = gen("multigrid", { dimensions: 4, divisions: 2, lineWidth: 0 }, { w: 20, h: 20 });
    expect(px.every((p) => p[0] === 0 && p[2] === 0 && p[3] === 255)).toBe(true);
    expect(px.some((p) => p[1] === 255)).toBe(true);
    // ratio 0: the gradient's end, blue
    const blue = gen("multigrid", { dimensions: 4, divisions: 2, lineWidth: 0, colorRatio: 0 }, { w: 20, h: 20 });
    expect(blue.some((p) => p.join() === "0,0,255,255")).toBe(true);
  });
});

describe("Halftone's resource screens", () => {
  it("picks a page's generator's gradient or pattern while that page's generator is it", () => {
    expect(def.widgets).toContainEqual({ kind: "pattern", key: "intensity_generator_pattern_pattern", when: ["intensity_generator", "pattern"] });
    expect(def.widgets).toContainEqual({ kind: "gradient", key: "RGBA_channel0_generator_gradient_gradient", when: ["RGBA_channel0_generator", "gradient"] });
    expect(def.widgets).toContainEqual({ kind: "gradient", key: "alpha_generator_multigrid_gradient", when: ["alpha_generator", "multigrid"] });
    expect(values()["intensity_generator_pattern_pattern"]).toBe("Grid01.pat");
  });
  it("screens by the picked pattern: white lets the background through, black the foreground (hardness 100)", () => {
    // grey 128 moved by (255 − 128) × 255 × 255 / 65025 = +127 → 255 (or −128 → 0), then the threshold
    const io: FilterIO = { src: new Uint8ClampedArray([128, 128, 128, 255, 128, 128, 128, 255]), sw: 2, sh: 1, ox: 0, oy: 0, w: 2, h: 1, out: new Uint8ClampedArray([128, 128, 128, 255, 128, 128, 128, 255]), x0: 0, y0: 0, width: 2, height: 1, v: values({ intensity_generator: "pattern", intensity_hardness: 100 }), res: { intensity_generator_pattern_pattern: { data: new Uint8ClampedArray([255, 255, 255, 255, 0, 0, 0, 255]), width: 2, height: 1 } } };
    def.run(io);
    expect([...io.out]).toEqual([255, 255, 255, 255, 0, 0, 0, 255]);
  });
});
