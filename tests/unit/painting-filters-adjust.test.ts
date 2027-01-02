import { describe, expect, it } from "vitest";
import { ADJUST_FILTERS, CURVE_CHANNELS, LUMA, curveText, curveTransfer, curveValue, parseCurve } from "../../src/painting/filter-adjust";
import type { FilterIO, FilterValues } from "../../src/painting/filter-kit";
import { native, startNativeDab } from "../../src/painting/native-dab";

const def = (id: string) => ADJUST_FILTERS.find((f) => f.id === id)!;
/** The filter's defaults (rows and hidden values), with `v` over them. */
function values(id: string, v: FilterValues = {}): FilterValues {
  const d = def(id), out: FilterValues = { ...(d.hidden ?? {}) };
  for (const r of d.rows ?? []) if (!(r.k in out)) out[r.k] = r.def;
  return { ...out, ...v };
}
/** Runs a filter on a row of pixels (RGBA), returning the result. */
function run(id: string, px: number[][], v: FilterValues = {}): number[][] {
  const w = px.length, src = new Uint8ClampedArray(px.flat());
  const io: FilterIO = { src, sw: w, sh: 1, ox: 0, oy: 0, w, h: 1, out: new Uint8ClampedArray(src), x0: 0, y0: 0, width: w, height: 1, v: values(id, v), res: {} };
  def(id).run(io);
  return px.map((_, i) => [...io.out.subarray(i * 4, i * 4 + 4)]);
}

describe("the Adjust group as the original registers it", () => {
  it("has its twelve filters with the original's ids, names, menu entries and shortcuts", () => {
    const got = ADJUST_FILTERS.map((f) => [f.id, f.name, f.menu, f.keys ?? ""]);
    expect(got).toEqual([
      ["autocontrast", "Auto Contrast", "Auto Contrast", ""],
      ["burn", "Burn...", "Burn", ""],
      ["perchannel", "Colour Adjustment", "Colour Adjustment curves", "Ctrl+M"],
      ["crosschannel", "Cross-channel colour adjustment", "Cross-channel adjustment curves", ""],
      ["desaturate", "Desaturate", "Desaturate", "Ctrl+Shift+U"],
      ["dodge", "Dodge...", "Dodge", ""],
      ["hsvadjustment", "HSV/HSL Adjustment", "HSV Adjustment", "Ctrl+U"],
      ["colorbalance", "Colour Balance", "Colour Balance", "Ctrl+B"],
      ["invert", "Invert", "Invert", "Ctrl+I"],
      ["levels", "Levels", "Levels", "Ctrl+L"],
      ["asc-cdl", "Slope, Offset, Power(ASC-CDL)", "Slope, Offset, Power", ""],
      ["threshold", "Threshold", "Threshold", ""],
    ]);
    expect(ADJUST_FILTERS.every((f) => f.group === "adjust" && !f.margin)).toBe(true);
    expect(def("invert").rows).toBeUndefined();
    expect(def("autocontrast").rows).toBeUndefined();
  });
  it("lists the original's eight virtual channels for RGB, in its order", () => {
    expect(CURVE_CHANNELS.map((c) => c[1])).toEqual(["RGB", "Red", "Green", "Blue", "Alpha", "Hue", "Saturation", "Lightness"]);
    expect(def("crosschannel").hidden).toMatchObject({ curve0: "0,0.5;1,0.5;", driver3: 7, activeCh: 6 });
    expect(def("perchannel").hidden).toMatchObject({ curve7: "0,0;1,1;", activeCh: 0 });
  });
  it("reads luma coefficients off the profile's colorants (their Y over the sum)", () => {
    expect(LUMA[0] + LUMA[1] + LUMA[2]).toBeCloseTo(1, 12);
    expect(LUMA[1]).toBeCloseTo(46983 / 65536, 12);
  });
});

describe("the original's curves", () => {
  it("reads and writes its text form, corners included", () => {
    const pts = parseCurve("0,0;0.5,0.7,is_corner;1,1;");
    expect(pts.map((p) => [p[0], p[1]])).toEqual([[0, 0], [0.5, 0.7], [1, 1]]);
    expect(curveText(pts)).toBe("0,0;0.5,0.7,is_corner;1,1;");
    expect(curveText([[0, 0], [1 / 3, 2 / 3], [1, 1]])).toBe("0,0;0.333333,0.666667;1,1;");
    expect(curveText([[0.0000123, 1]])).toBe("1.23e-05,1;");
    expect(parseCurve("garbage")).toEqual([[0, 0], [1, 1]]);
  });
  it("is a natural cubic through its points, bent sharply at a corner", () => {
    // (0,0) (0.5,1) (1,0): no bend at the ends, so the bend at the middle is −12 and s(0.25) = −12·0.25³/3 + 3·0.25 = 0.6875
    expect(curveValue(parseCurve("0,0;0.5,1;1,0;"), 0.25)).toBeCloseTo(0.6875, 12);
    // a corner with no bend on either side: straight lines
    expect(curveValue(parseCurve("0,0;0.5,1,is_corner;1,0;"), 0.25)).toBeCloseTo(0.5, 12);
    // kept in 0..1 and flat beyond its ends
    expect(curveValue(parseCurve("0.2,0.3;0.8,0.9;"), 0)).toBeCloseTo(0.3, 12);
    expect(curveValue(parseCurve("0,0;0.5,1;1,0;"), 0.5)).toBe(1);
  });
  it("makes its 16-bit table by cutting, not rounding", () => {
    const t = curveTransfer("0,0.75;1,0.75;");
    expect(t.length).toBe(256);
    expect(t[0]).toBe(49151); // 0.75 × 65535 = 49151.25
  });
});

describe("the per-pixel filters, against the original's maths", () => {
  it("Invert flips the colours and keeps alpha", () => {
    expect(run("invert", [[10, 200, 30, 77]])).toEqual([[245, 55, 225, 77]]);
  });
  it("Threshold compares the 30/59/11 intensity with the level", () => {
    // (100·30 + 150·59 + 200·11 + 50) / 100 = 141
    expect(run("threshold", [[100, 150, 200, 90]], { threshold: 141 })).toEqual([[0, 0, 0, 90]]);
    expect(run("threshold", [[100, 150, 200, 90]], { threshold: 140 })).toEqual([[255, 255, 255, 90]]);
  });
  it("Desaturate's methods", () => {
    expect(run("desaturate", [[10, 200, 30, 255]], { type: "0" })[0]![0]).toBe(105); // (200 + 10) / 2
    expect(run("desaturate", [[10, 200, 30, 255]], { type: "2" })[0]![0]).toBe(124);
    expect(run("desaturate", [[10, 200, 30, 255]], { type: "3" })[0]![0]).toBe(80);
    expect(run("desaturate", [[255, 0, 0, 255]], { type: "1" })[0]).toEqual([54, 54, 54, 255]); // 0.2126 × 255 = 54.2
    expect(run("desaturate", [[10, 200, 30, 255]], { type: "4" })[0]![0]).toBe(10);
    expect(run("desaturate", [[10, 200, 30, 255]], { type: "5" })[0]![0]).toBe(200);
  });
  it("Dodge and Burn's six formulas at exposure 50", () => {
    expect(run("dodge", [[64, 64, 64, 255]])[0]![0]).toBe(101); // (64/255)^(1/1.5) × 255 = 101.47
    expect(run("dodge", [[200, 0, 0, 255]], { type: "2" })[0]![0]).toBe(233); // × (1 + 0.5 · 0.33333)
    expect(run("dodge", [[100, 0, 0, 255]], { type: "0" })[0]![0]).toBe(126);
    expect(run("burn", [[200, 0, 0, 255]], { type: "2" })[0]![0]).toBe(167);
    expect(run("burn", [[128, 30, 0, 255]], { type: "0" })[0]!.slice(0, 2)).toEqual([103, 0]); // under 1/6: black
  });
  it("Color Balance: full red in the midtones of mid grey, lightness not kept", () => {
    // l = 0.502: the midtone weight is 1 × 1 × 0.7, so red = 0.502 + 0.7, kept at 1
    expect(run("colorbalance", [[128, 128, 128, 200]], { cyan_red_midtones: 100, preserve_luminosity: false })).toEqual([[255, 128, 128, 200]]);
    expect(run("colorbalance", [[128, 128, 128, 200]])).toEqual([[128, 128, 128, 200]]);
  });
  it("HSV Adjustment and Color Balance in the compiled code give the JavaScript's bytes, every model and option", async () => {
    await startNativeDab();
    let seed = 5;
    const rnd = (): number => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
    // (random colours, then the greys, black, white and the pure colours where the models branch)
    const px = [...Array.from({ length: 600 }, () => [0, 0, 0].map(() => Math.floor(rnd() * 256)).concat(255)), ...[0, 1, 127, 128, 254, 255].map((g) => [g, g, g, 200]), [255, 0, 0, 255], [0, 255, 0, 255], [0, 0, 255, 255], [255, 255, 0, 9]];
    // (the same colours again, at other alphas, as a painting repeats them: Colour Balance keeps the colours it worked out)
    px.push(...px.slice(0, 300).map((c, i) => [c[0]!, c[1]!, c[2]!, (i * 37) % 256]));
    const both = (id: string, v: FilterValues): void => {
      native.on = false;
      const js = run(id, px, v);
      native.on = true;
      expect(run(id, px, v), `${id} ${JSON.stringify(v)}`).toEqual(js);
    };
    for (const type of ["0", "1", "2", "3", "4"]) for (const colorize of [false, true]) for (const compatibilityMode of [false, true])
      for (const [h, s, v] of [[0, 0, 0], [37, 40, -30], [-180, -100, 100], [180, 100, -100], [90, 63, 17]] as const) both("hsvadjustment", { type, colorize, compatibilityMode, h, s, v, yb: h, gr: s, ly: v, l: v, i: v, y: v });
    for (const preserve_luminosity of [false, true]) for (const k of [0, 30, -100, 100]) both("colorbalance", { preserve_luminosity, cyan_red_shadows: k, magenta_green_midtones: -k, yellow_blue_highlights: k / 2, cyan_red_highlights: k, yellow_blue_shadows: -k });
  });
  it("HSV/HSL Adjustment's window: Colorize switched moves each slider to the same place along its new range, cut; coloured sliders", () => {
    const d = def("hsvadjustment"), v: FilterValues = { type: "1", colorize: true, h: 0, s: 50, v: 20 };
    d.follow!("colorize", v, false);
    expect([v["h"], v["s"], v["v"]]).toEqual([180, 75, 20]);
    v["colorize"] = false;
    d.follow!("colorize", v, true);
    expect([v["h"], v["s"], v["v"]]).toEqual([0, 50, 20]);
    expect(d.view!(v)).toEqual({ hsvView: "1r" });
    expect(d.track!("h", v)).toMatch(/^linear-gradient\(to right, rgb\(255 0 0\)/); // (without Colorize the bar starts half round from the slider: at no turn, red)
    expect(d.track!("colorize", v)).toBeUndefined();
  });
  it("HSV/HSL Adjustment: hue turned half round in HSL, intensity to white, colorize, YUV", () => {
    expect(run("hsvadjustment", [[255, 0, 0, 255]], { h: 180 })).toEqual([[0, 255, 255, 255]]);
    expect(run("hsvadjustment", [[255, 0, 0, 255]], { type: "2", v: 100 })).toEqual([[255, 255, 255, 255]]);
    // colorize keeps its own ranges (hue 0 to 360, saturation 0 to 100): hue 180, saturation full, lightness of grey 0.502
    expect(run("hsvadjustment", [[128, 128, 128, 255]], { colorize: true, h: 180, s: 100 })).toEqual([[1, 255, 255, 255]]);
    // the original's YUV keeps its chroma offset of 0.5 when it scales it, so even grey moves
    expect(run("hsvadjustment", [[128, 128, 128, 255]], { type: "4", yb: 100 })).toEqual([[128, 108, 255, 255]]);
    expect(run("hsvadjustment", [[12, 34, 56, 78]])).toEqual([[12, 34, 56, 78]]);
  });
  it("Slope, Offset, Power cuts back to 8 bits", () => {
    expect(run("asc-cdl", [[200, 0, 255, 77]], { slope: "#808080" })).toEqual([[100, 0, 128, 77]]);
  });
});

describe("the curve and levels filters", () => {
  it("Color Adjustment: a red curve to one half", () => {
    expect(run("perchannel", [[200, 50, 60, 255]], { curve1: "0,0;1,0.5;" })).toEqual([[100, 50, 60, 255]]);
    expect(run("perchannel", [[200, 50, 60, 33]])).toEqual([[200, 50, 60, 33]]);
  });
  it("Cross-channel: red raised by a flat curve at 0.75 read off lightness", () => {
    // 49151 / 65535 × 2 − 1 = 0.49999, × 255 = 127.498: 127
    expect(run("crosschannel", [[0, 0, 0, 255]], { curve1: "0,0.75;1,0.75;" })).toEqual([[127, 0, 0, 255]]);
    expect(run("crosschannel", [[9, 99, 199, 255]])).toEqual([[9, 99, 199, 255]]);
  });
  it("Levels on one channel: red's input white at 128 doubles red", () => {
    expect(run("levels", [[64, 64, 64, 255]], { mode: "1", ch1inWhite: 128 })).toEqual([[128, 64, 64, 255]]);
    expect(run("levels", [[64, 70, 80, 255]])).toEqual([[64, 70, 80, 255]]);
  });
  it("Levels on lightness keeps greys grey and moves them", () => {
    const [p] = run("levels", [[100, 100, 100, 255]], { inWhite: 200 });
    expect(p![0]).toBeGreaterThan(100);
    expect(p![0]).toBe(p![1]);
    expect(p![1]).toBe(p![2]);
  });
  it("Auto Contrast stretches the lightness: black stays, the lightest grey reaches white", () => {
    const out = run("autocontrast", [[0, 0, 0, 255], [128, 128, 128, 255], [0, 0, 0, 0]]);
    expect(out[0]).toEqual([0, 0, 0, 255]);
    expect(out[1]![0]).toBeGreaterThanOrEqual(253);
    expect(out[2]![3]).toBe(0);
  });
});
