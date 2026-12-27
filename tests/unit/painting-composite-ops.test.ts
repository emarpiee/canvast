import { describe, expect, it } from "vitest";
import { COMPOSITE_DEFAULT, COMPOSITE_GROUPS, COMPOSITE_LIST, LAYER_BLEND_NAMES, LAYER_BLEND_OPTS, blendLayer, compositeId, compositePixel } from "../../src/painting/composite-ops";
import { native, startNativeDab } from "../../src/painting/native-dab";
import type { FilterIO, FilterValues } from "../../src/painting/filter-kit";
import { MAP_FILTERS } from "../../src/painting/filter-map";

const f32 = Math.fround;
/** One pixel `d` (rgba) after mode `id` lays the opaque colour `s` at `opacity` over it (alpha locked). */
const px = (id: string, d: number[], s: number[], opacity = 1, a = 255): number[] => {
  const o = new Uint8ClampedArray(d);
  compositePixel(id, o, 0, s[0]!, s[1]!, s[2]!, a, f32(opacity));
  return Array.from(o);
};
/** The original's double-to-byte rounding, for the real-number formulas worked in the tests. */
const u8 = (v: number): number => Math.trunc(Math.min(255, Math.max(0, v * 255)) + 0.5);
const fl = (v: number): number => f32(v / 255);

describe("blend modes: the list", () => {
  it("has every mode of the original's box, its categories by name and each category's modes by name", () => {
    expect(COMPOSITE_GROUPS.map((g) => g.name)).toEqual(["Arithmetic", "Binary", "Darken", "HSI", "HSL", "HSV", "HSY", "Lighten", "Misc", "Mix", "Modulo", "Negative", "Quadratic"]);
    expect(COMPOSITE_LIST).toHaveLength(138);
    expect(COMPOSITE_GROUPS[0]!.ops.map((o) => o.name)).toEqual(["Addition", "Divide", "Inverse Subtract", "Multiply", "Subtract"]);
    // capitals sort before small letters, a shorter name before a longer one that starts the same
    expect(COMPOSITE_GROUPS[1]!.ops.map((o) => o.name)).toEqual(["AND", "CONVERSE", "IMPLICATION", "NAND", "NOR", "NOT CONVERSE", "NOT IMPLICATION", "OR", "XNOR", "XOR"]);
    expect(COMPOSITE_GROUPS[7]!.ops.slice(0, 2).map((o) => o.id)).toEqual(["dodge", "dodge_hdr"]);
    expect(new Set(COMPOSITE_LIST.map(([id]) => id)).size).toBe(138);
    expect(COMPOSITE_DEFAULT).toBe("normal");
  });

  it("moves canvast's older ids to the original's; an unknown or HDR-only id runs as Normal", () => {
    expect(["color-dodge", "color-burn", "hard-light", "soft-light", "difference", "luminosity", "multiply", "add"].map(compositeId)).toEqual(["dodge", "burn", "hard_light", "soft_light_svg", "diff", "luminize", "multiply", "add"]);
    expect(compositeId("bogus")).toBe("normal");
    expect(px("dodge_hdr", [10, 20, 30, 255], [200, 0, 0])).toEqual([200, 0, 0, 255]);
  });
});

describe("blend modes: one pixel, from the original's 8-bit maths", () => {
  it("Arithmetic: integer multiply, add, subtract, divide; opacity blends with the integer lerp; alpha < 1 kept", () => {
    // mul(200,100) = (20000+128 + ((20000+128)>>8)) >> 8 = 78; mul(50,255) = 50
    expect(px("multiply", [100, 200, 255, 255], [200, 100, 50])).toEqual([78, 78, 50, 255]);
    // opacity 0.5: 8-bit 128, alpha mul3(255,255,128) = 128; lerp(100 → 78 by 128) = 89, (200 → 78) = 139, (255 → 50) = 152
    expect(px("multiply", [100, 200, 255, 128], [200, 100, 50], 0.5)).toEqual([89, 139, 152, 128]);
    expect(px("add", [100, 100, 100, 255], [200, 10, 0])).toEqual([255, 110, 100, 255]);
    expect(px("subtract", [100, 100, 100, 255], [200, 10, 0])).toEqual([0, 90, 100, 255]);
    // divide(100 by 200) = (25500 + 100) / 200 = 128; source 0 gives 255, destination 0 gives 0
    expect(px("divide", [100, 100, 0, 255], [200, 0, 9])).toEqual([128, 255, 0, 255]);
  });

  it("Binary: the bytes' bits", () => {
    // 200 ^ 100 = 172; NAND ~(200 & 100) = 191; IMPLICATION 200 | (255 - 100) = 219
    expect(px("xor", [100, 0, 0, 255], [200, 0, 0])[0]).toBe(172);
    expect(px("nand", [100, 0, 0, 255], [200, 0, 0])[0]).toBe(191);
    expect(px("implication", [100, 0, 0, 255], [200, 0, 0])[0]).toBe(219);
  });

  it("Darken and Lighten: burn, linear burn, dodge, screen, hard light, soft light (SVG)", () => {
    // burn: 255 - div(155, 200) = 255 - (39525 + 100) / 200 = 57
    expect(px("burn", [100, 0, 0, 255], [200, 0, 0])[0]).toBe(57);
    expect(px("linear_burn", [100, 0, 0, 255], [200, 0, 0])[0]).toBe(45);
    // dodge: div(100, 155) = (25500 + 77) / 155 = 165; source 255 over 0 stays 0
    expect(px("dodge", [100, 0, 0, 255], [100, 255, 0])).toEqual([165, 0, 0, 255]);
    // screen: 300 - mul(200,100) = 222; hard light: 400 - 255 = 145, 145 + 100 - mul(145,100) = 188
    expect(px("screen", [100, 0, 0, 255], [200, 0, 0])[0]).toBe(222);
    expect(px("hard_light", [100, 0, 0, 255], [200, 0, 0])[0]).toBe(188);
    const fs = fl(200), fd = fl(100);
    expect(px("soft_light_svg", [100, 0, 0, 255], [200, 0, 0])[0]).toBe(u8(fd + (2 * fs - 1) * (Math.sqrt(fd) - fd)));
  });

  it("Modulo and Negative", () => {
    expect(px("modulo", [250, 0, 0, 255], [100, 0, 0])[0]).toBe(250 % 101);
    // difference 100; exclusion 300 - 2 × 78 = 144; negation 255 - |255 - 300| = 210
    expect(px("diff", [100, 0, 0, 255], [200, 0, 0])[0]).toBe(100);
    expect(px("exclusion", [100, 0, 0, 255], [200, 0, 0])[0]).toBe(144);
    expect(px("negation", [100, 0, 0, 255], [200, 0, 0])[0]).toBe(210);
  });

  it("Mix: normal, overlay, grain merge, allanon, behind, destination atop, erase, greater, marker, alpha darken, copy", () => {
    // Normal at 50%: float lerp (62 - 10) × 0.5 + 10 = 36, alpha kept (as the overlay's earlier tests)
    expect(px("normal", [10, 20, 30, 128], [62, 140, 236], 0.5)).toEqual([36, 80, 133, 128]);
    // overlay = hard light with the two swapped: pixel 100 as the "source" doubles to 200, mul(200, source 200) = 157
    expect(px("overlay", [100, 0, 0, 255], [200, 0, 0])[0]).toBe(157);
    expect(px("grain_merge", [100, 0, 0, 255], [200, 0, 0])[0]).toBe(173);
    expect(px("allanon", [100, 0, 0, 255], [200, 0, 0])[0]).toBe(149);
    // behind over alpha 128: new alpha 255, red lerp(200 → 100 by 128) = 150, green lerp(0 → 100) = 50, each ÷ 255
    expect(px("behind", [100, 100, 100, 128], [200, 0, 0])).toEqual([150, 50, 50, 128]);
    expect(px("behind", [100, 100, 100, 255], [200, 0, 0])).toEqual([100, 100, 100, 255]);
    expect(px("destination-atop", [100, 100, 100, 128], [200, 0, 0])).toEqual([150, 50, 50, 128]);
    // erase lowers the alpha even though it is locked
    expect(px("erase", [100, 100, 100, 128], [200, 0, 0])).toEqual([100, 100, 100, 0]);
    expect(px("erase", [100, 100, 100, 128], [200, 0, 0], 0.5)).toEqual([100, 100, 100, mul8(127, 128)]);
    // greater: an opaque pixel stays; a clear one is cleared and takes the colour under its zero alpha
    expect(px("greater", [9, 9, 9, 255], [200, 0, 0])).toEqual([9, 9, 9, 255]);
    expect(px("greater", [9, 9, 9, 0], [200, 0, 0])).toEqual([200, 0, 0, 0]);
    // marker: t = min(255, div(255, 128)) = 255
    expect(px("marker", [100, 100, 100, 128], [200, 0, 0])).toEqual([200, 0, 0, 128]);
    // alpha darken at 0.6: colours (200 - 100) × 0.6 + 100 = 160, 40; alpha raised to 0.6 × 255 = 153
    expect(px("alphadarken", [100, 100, 100, 64], [200, 0, 0], 0.6)).toEqual([160, 40, 40, 153]);
    // copy at 50% over alpha 128: premultiplied lerp ÷ new alpha 0.75098: 125.098 / 0.75098 = 167, 25.098 / 0.75098 = 33
    expect(px("copy", [100, 100, 100, 255], [200, 0, 0], 0.5)).toEqual([150, 50, 50, 255]);
    expect(px("copy", [100, 100, 100, 128], [200, 0, 0], 0.5)).toEqual([167, 33, 33, 128]);
  });

  it("the general modes clear a pixel with no alpha and leave it", () => {
    expect(px("multiply", [9, 9, 9, 0], [200, 100, 50])).toEqual([0, 0, 0, 0]);
    expect(px("color", [9, 9, 9, 0], [200, 100, 50])).toEqual([0, 0, 0, 0]);
  });

  it("Misc: copy red, bumpmap, dissolve", () => {
    expect(px("copy_red", [10, 20, 30, 255], [200, 100, 50])).toEqual([200, 20, 30, 255]);
    // bumpmap with white: brightness 255, the pixel stays; with black over alpha 128: lerp toward 0 by 128
    expect(px("bumpmap", [100, 50, 25, 255], [255, 255, 255])).toEqual([100, 50, 25, 255]);
    expect(px("bumpmap", [100, 50, 25, 128], [0, 0, 0])).toEqual([50, 25, 12, 128]);
    // dissolve at full opacity always takes the colour, at 0 never
    expect(px("dissolve", [100, 100, 100, 128], [200, 0, 0])).toEqual([200, 0, 0, 128]);
    expect(px("dissolve", [100, 100, 100, 128], [200, 0, 0], 0)).toEqual([100, 100, 100, 128]);
  });

  it("HSY, HSV, HSL: colour, tint, value, lightness, and Luminosity/Shine (SAI)", () => {
    // colour: pure red at grey 128's lightness 0.50196: red tone-mapped to 1, green and blue 0.50196 - 0.299 × 0.4980 / 0.701 = 0.2895 → 74
    expect(px("color", [128, 128, 128, 255], [255, 0, 0])).toEqual([255, 74, 74, 255]);
    expect(px("tint", [0, 0, 0, 255], [62, 140, 236])).toEqual([62, 140, 236, 255]);
    expect(px("tint", [255, 255, 255, 255], [62, 140, 236])).toEqual([255, 255, 255, 255]);
    // value: the pixel lifted until its brightest channel is red's 1
    expect(px("value", [100, 50, 25, 255], [255, 0, 0])).toEqual([255, 205, 180, 255]);
    // lightness 0 (black source): everything shifted under 0, tone-mapped to black
    expect(px("lightness", [100, 50, 25, 255], [0, 0, 0])).toEqual([0, 0, 0, 255]);
    // SAI: source × alpha added on, no blend: 100/255 + 100/255 → 200
    expect(px("luminosity_sai", [100, 50, 25, 255], [100, 0, 0])).toEqual([200, 50, 25, 255]);
  });

  it("Quadratic: glow, heat, freeze", () => {
    // glow: div(mul(100,100) = 39, 55) = (9945 + 27) / 55 = 181; heat: 255 - div(mul(155,155) = 94, 200) = 135; freeze = heat swapped: 224
    expect(px("glow", [200, 0, 0, 255], [100, 0, 0])[0]).toBe(181);
    expect(px("heat", [200, 0, 0, 255], [100, 0, 0])[0]).toBe(135);
    expect(px("freeze", [200, 0, 0, 255], [100, 0, 0])[0]).toBe(224);
  });
});

/** The original's 8-bit multiply, for an expected alpha. */
function mul8(a: number, b: number): number {
  const c = a * b + 0x80;
  return ((c >> 8) + c) >> 8;
}

describe("Fast Color Overlay's Custom", () => {
  const def = MAP_FILTERS.find((d) => d.id === "fastcoloroverlay")!;
  const run = (px1: number[], v: FilterValues): number[] => {
    const src = new Uint8ClampedArray(px1);
    const vals = { ...Object.fromEntries((def.rows ?? []).map((r) => [r.k, r.def])), ...v };
    const io: FilterIO = { src, sw: 1, sh: 1, ox: 0, oy: 0, w: 1, h: 1, out: new Uint8ClampedArray(src), x0: 0, y0: 0, width: 1, height: 1, v: vals, res: {} };
    def.run(io);
    return Array.from(io.out);
  };

  it("lists the original's modes with Normal first chosen, and runs the chosen one", () => {
    const row = def.rows!.find((r) => r.k === "compositeopCustom")!;
    expect(row.t === "choice" && row.opts).toBe(COMPOSITE_LIST);
    expect(row.t === "choice" && row.def).toBe("normal");
    // #c86432 = (200, 100, 50) multiplied onto (100, 200, 255)
    expect(run([100, 200, 255, 255], { color: "#c86432", compositeop: "custom", compositeopCustom: "multiply" })).toEqual([78, 78, 50, 255]);
    // an older canvast id, and an original file that keeps the mode's id in "compositeop" itself
    expect(run([100, 0, 0, 255], { color: "#c80000", compositeop: "custom", compositeopCustom: "color-burn" })).toEqual([57, 0, 0, 255]);
    expect(run([100, 0, 0, 255], { color: "#c80000", compositeop: "burn" })).toEqual([57, 0, 0, 255]);
  });
});

describe("a layer composited by its mode (alpha unlocked)", () => {
  const lay = (id: string, d: number[], s: number[], opacity = 1): number[] => {
    const o = new Uint8ClampedArray(d);
    blendLayer(o, new Uint8ClampedArray(s), id, opacity);
    return Array.from(o);
  };
  it("blends where both have paint, keeps each one's own elsewhere, and joins the alpha", () => {
    // Subtract over opaque white: white less the layer
    expect(lay("subtract", [255, 255, 255, 255], [100, 50, 0, 255])).toEqual([155, 205, 255, 255]);
    // over nothing: the layer's own colour and alpha, whatever the mode
    expect(lay("subtract", [0, 0, 0, 0], [100, 50, 0, 128])).toEqual([100, 50, 0, 128]);
    // a clear layer pixel leaves what is under alone
    expect(lay("subtract", [10, 20, 30, 200], [100, 50, 0, 0])).toEqual([10, 20, 30, 200]);
    // half over half: the alpha joined (128 + 128 − 128·128/255 = 192)
    expect(lay("normal", [0, 0, 0, 128], [255, 255, 255, 128])[3]).toBe(192);
  });
  it("runs the modes whose alpha is their own", () => {
    // Behind: under an opaque pixel nothing changes; on a clear one the layer shows
    expect(lay("behind", [10, 20, 30, 255], [200, 200, 200, 255])).toEqual([10, 20, 30, 255]);
    expect(lay("behind", [0, 0, 0, 0], [200, 100, 0, 255])).toEqual([200, 100, 0, 255]);
    // Erase takes the layer's alpha away; Destination In keeps only where the layer has paint, clear pixels too
    expect(lay("erase", [10, 20, 30, 255], [0, 0, 0, 255])[3]).toBe(0);
    expect(lay("destination-in", [10, 20, 30, 255], [0, 0, 0, 0])[3]).toBe(0);
  });
  it("lists the modes this space has, by the id a layer keeps", () => {
    expect(LAYER_BLEND_NAMES.get("color-dodge")).toBe("Colour Dodge");
    expect(LAYER_BLEND_NAMES.has("dodge")).toBe(false);
    expect(LAYER_BLEND_NAMES.has("dodge_hdr")).toBe(false);
    expect(LAYER_BLEND_NAMES.get("behind")).toBe("Behind");
  });
});

describe("blend modes: a whole layer in the compiled code", () => {
  it("gives every mode's bytes as the JavaScript does", async () => {
    await startNativeDab();
    let seed = 7;
    const rnd = (): number => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
    // (every alpha case: clear, solid and between, under and over)
    const byte = (): number => { const r = rnd(); return r < 0.15 ? 0 : r < 0.3 ? 255 : Math.floor(rnd() * 256); };
    const n = 4096, under = new Uint8ClampedArray(n * 4).map(byte), layer = new Uint8ClampedArray(n * 4).map(byte);
    // (Dissolve picks a random number for each pixel: it never gives the same bytes twice)
    const ids = LAYER_BLEND_OPTS.map(([id]) => id).filter((id) => id !== "dissolve");
    let modes = 0;
    for (const id of ids)
      for (const opacity of [1, 0.6, 0.02]) {
        const a = under.slice(), b = under.slice();
        native.on = false;
        blendLayer(a, layer, id, opacity);
        native.on = true;
        blendLayer(b, layer, id, opacity);
        expect(b.filter((v, i) => v !== a[i]).length, `${id} at ${opacity}`).toBe(0);
        modes++;
      }
    expect(modes).toBe(ids.length * 3);
  });
});
