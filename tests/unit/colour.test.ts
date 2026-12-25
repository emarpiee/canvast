import { describe, expect, it } from "vitest";
import { CHROMA_REF, MODELS, MODEL_LETTERS, TEXT_FORMATS, colourToHex, contrastRatio, convert, formatColour, fromRgb, harmonies, hexToTriple, oklchEdge, oklchToRgb, paintPlane, parseColour, parseHex, rgbToHex, rgbToOklch, toRgb, tripleToHex } from "../../src/colour-picker/colour";

const SAMPLES: [number, number, number][] = [[0, 0, 0], [255, 255, 255], [255, 0, 0], [0, 255, 0], [0, 0, 255], [255, 255, 0], [0, 255, 255], [255, 0, 255], [31, 35, 41], [37, 99, 235], [220, 38, 38], [22, 163, 74], [128, 128, 128], [250, 240, 10], [3, 2, 1]];

describe("colour maths", () => {
  for (const model of MODELS) {
    it(`${model}: sRGB -> triple -> sRGB returns the same bytes`, () => {
      for (const [r, g, b] of SAMPLES) {
        const t = fromRgb(model, r, g, b, 40);
        const back = toRgb(model, t.h, t.s, t.x);
        expect(Math.abs(back[0] - r) <= 1 && Math.abs(back[1] - g) <= 1 && Math.abs(back[2] - b) <= 1, `${model} ${r},${g},${b} -> ${back}`).toBe(true);
      }
    });
    it(`${model}: every triple on a grid is a displayable colour and the channels move the right way`, () => {
      for (let h = 0; h < 360; h += 30) for (let s = 0; s <= 1; s += 0.25) for (let x = 0; x <= 1; x += 0.25) {
        const c = toRgb(model, h, s, x);
        expect(c.every((v) => Number.isInteger(v) && v >= 0 && v <= 255)).toBe(true);
      }
      const dark = toRgb(model, 200, 0.5, 0.2);
      const light = toRgb(model, 200, 0.5, 0.8);
      expect(light[0] + light[1] + light[2]).toBeGreaterThan(dark[0] + dark[1] + dark[2]);
    });
    it(`${model}: its channels' letters are its name's, and its third channel measures what its letter says`, () => {
      // (the letters beside the sliders and numbers: HSY' is H S Y, never L; OKLCH is H C L)
      expect([...MODEL_LETTERS[model]].sort().join("")).toBe([...model.replace(/^ok/, "").toUpperCase()].sort().join(""));
      expect(new Set(MODEL_LETTERS[model]).size).toBe(3);
      // (luma rates pure green far brighter than pure blue; value, lightness and intensity rate the primaries alike)
      const third = (r: number, g: number, b: number): number => fromRgb(model, r, g, b).x;
      const [red, green, blue] = [third(255, 0, 0), third(0, 255, 0), third(0, 0, 255)];
      if (model === "hsy") expect(green - blue).toBeGreaterThan(0.3);
      if (model === "hsv" || model === "hsl" || model === "hsi") {
        expect(Math.abs(red - green)).toBeLessThan(1e-6);
        expect(Math.abs(green - blue)).toBeLessThan(1e-6);
      }
      if (model.startsWith("ok")) expect(green).toBeGreaterThan(blue); // (perceptual lightness: green is lighter than blue)
    });
    it(`${model}: a grey keeps the hue it was given`, () => {
      expect(fromRgb(model, 90, 90, 90, 123).h).toBe(123);
      expect(fromRgb(model, 90, 90, 90, 123).s).toBe(0);
    });
    it(`${model}: random colours round trip (fuzz)`, () => {
      let seed = 7;
      const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32);
      for (let i = 0; i < 400; i++) {
        const c: [number, number, number] = [Math.floor(rnd() * 256), Math.floor(rnd() * 256), Math.floor(rnd() * 256)];
        const t = fromRgb(model, ...c, 0);
        const back = toRgb(model, t.h, t.s, t.x);
        expect(Math.max(Math.abs(back[0] - c[0]), Math.abs(back[1] - c[1]), Math.abs(back[2] - c[2])), `${model} ${c}`).toBeLessThanOrEqual(1);
      }
    });
  }
  it("pure sRGB red is OKLab hue about 29 degrees; white is lightness 1 in every model", () => {
    expect(fromRgb("okhsl", 255, 0, 0).h).toBeGreaterThan(28);
    expect(fromRgb("okhsl", 255, 0, 0).h).toBeLessThan(30);
    for (const m of MODELS) expect(fromRgb(m, 255, 255, 255, 0).x).toBeCloseTo(1, 3);
  });
  it("hex parsing and writing", () => {
    expect(parseHex("#1F2329")).toEqual([31, 35, 41]);
    expect(parseHex("abc")).toEqual([170, 187, 204]);
    expect(parseHex("#12")).toBeNull();
    expect(parseHex("#gggggg")).toBeNull();
    expect(rgbToHex([31, 35, 41])).toBe("#1f2329");
    expect(hexToTriple("okhsv", "nope")).toBeNull();
    expect(tripleToHex("okhsl", hexToTriple("okhsl", "#2563eb")!)).toBe("#2563eb");
  });
  it("converting between models keeps the colour", () => {
    const t = hexToTriple("okhsl", "#16a34a")!;
    for (const to of MODELS) expect(tripleToHex(to, convert("okhsl", to, t))).toBe("#16a34a");
  });
});

describe("OKLCH is the standard OKLab polar form, with the chroma asked for clipped to what sRGB can show", () => {
  it("lightness, chroma and hue are those of oklch(): the same colour as oklchToRgb, and the model reads them back", () => {
    for (const [h, c, L] of [[29, 0.1, 0.55], [145, 0.12, 0.7], [264, 0.15, 0.5], [90, 0.08, 0.9], [330, 0.1, 0.4]] as const) {
      const t = { h, s: c / CHROMA_REF, x: L };
      expect(toRgb("oklch", t.h, t.s, t.x)).toEqual(oklchToRgb(L, c, h)); // (the same maths as CSS oklch(), in gamut)
      const back = rgbToOklch(oklchToRgb(L, c, h));
      const r = fromRgb("oklch", ...oklchToRgb(L, c, h));
      expect(Math.abs(r.x - back.L)).toBeLessThan(1e-9);
      expect(Math.abs(r.s * CHROMA_REF - back.C)).toBeLessThan(1e-9);
      expect(Math.abs(r.h - back.h)).toBeLessThan(1e-6);
    }
  });
  it("chroma beyond the gamut is reduced at the same lightness and hue (clipped), never changing either", () => {
    for (const [h, L] of [[29, 0.6], [145, 0.8], [264, 0.45], [100, 0.95], [330, 0.2]] as const) {
      const edge = oklchEdge(h, L);
      expect(edge).toBeGreaterThan(0);
      expect(edge).toBeLessThan(1);
      const over = toRgb("oklch", h, 1, L);               // asks for 0.4: more than any sRGB colour has
      const atEdge = toRgb("oklch", h, edge, L);
      expect(Math.max(...over.map((v, i) => Math.abs(v - atEdge[i]!)))).toBeLessThanOrEqual(1);
      const o = rgbToOklch(over);
      expect(Math.abs(o.L - L)).toBeLessThan(0.01);
      expect(Math.abs(((o.h - h + 540) % 360) - 180)).toBeLessThan(3);
    }
  });
});

describe("turning only the hue (Ottosson: OKHSL and OKLCH keep the lightness, OKHSV does not)", () => {
  // (the reference's table: OKHSL "Orthogonal Lightness: yes", OKHSV "no": its value is measured from each hue's brightest colour)
  const lightness = (model: (typeof MODELS)[number], h: number, s: number, x: number): number => rgbToOklch(toRgb(model, h, s, x)).L;
  for (const model of ["okhsl", "oklch"] as const) {
    it(`${model}: at every hue, the same saturation and lightness give one OKLab lightness (within a byte's rounding)`, () => {
      for (const s of [0.3, 0.6, 0.9]) for (const x of [0.3, 0.5, 0.7]) {
        const first = lightness(model, 0, s, x);
        for (let h = 5; h < 360; h += 5) expect(Math.abs(lightness(model, h, s, x) - first), `${model} h=${h} s=${s} x=${x}`).toBeLessThan(0.006);
      }
    });
  }
  it("okhsv: the lightness changes with the hue at the same saturation and value, as in the reference (a yellow is lighter than a blue)", () => {
    const yellow = lightness("okhsv", 110, 0.7, 0.65), blue = lightness("okhsv", 250, 0.7, 0.65);
    expect(yellow - blue).toBeGreaterThan(0.1);
  });
});

describe("the fast plane painter", () => {
  for (const model of MODELS) {
    it(`${model}: every pixel of the plane is within 2 bytes of the exact conversion, at many hues`, () => {
      const w = 33;
      const h = 29;
      const out = new Uint8ClampedArray(w * h * 4);
      for (const hue of [0, 29, 90, 142, 210, 264, 330, 359.5]) {
        paintPlane(model, hue, w, h, out);
        for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
          const i = (y * w + x) * 4;
          const s = x / (w - 1), L = 1 - y / (h - 1);
          // OKLCH leaves transparent what sRGB cannot show at that lightness and hue (a little slack at the edge itself)
          if (model === "oklch" && L > 0 && L < 1 && Math.abs(s - oklchEdge(hue, L)) > 0.03) {
            expect(out[i + 3], `${model} hue ${hue} (${x},${y}) alpha`).toBe(s <= oklchEdge(hue, L) ? 255 : 0);
          }
          if (model === "oklch" && out[i + 3] === 0) continue;
          const want = toRgb(model, hue, s, L);
          for (let c = 0; c < 3; c++) expect(Math.abs(out[i + c]! - want[c]!), `${model} hue ${hue} (${x},${y}) channel ${c}`).toBeLessThanOrEqual(2);
          expect(out[i + 3]).toBe(255);
        }
      }
    });
  }
});

describe("colour text and alpha", () => {
  it("parses hex of 3, 4, 6 and 8 digits, rgb() and oklch(), and refuses the rest", () => {
    expect(parseColour("#fff")).toEqual({ rgb: [255, 255, 255], alpha: 1 });
    expect(parseColour("#f008")!.alpha).toBeCloseTo(0x88 / 255, 5);
    expect(parseColour("2563eb80")!.rgb).toEqual([37, 99, 235]);
    expect(parseColour("rgb(37, 99, 235)")).toEqual({ rgb: [37, 99, 235], alpha: 1 });
    expect(parseColour("rgb(37 99 235 / 50%)")).toEqual({ rgb: [37, 99, 235], alpha: 0.5 });
    expect(parseColour("rgba(100%, 0%, 0%, 0.25)")).toEqual({ rgb: [255, 0, 0], alpha: 0.25 });
    expect(parseColour("oklch(0.628 0.2577 29.23)")!.rgb[0]).toBeGreaterThan(250); // sRGB red
    expect(parseColour("oklch(62.8% 0.2577 29.23 / 0.5)")!.alpha).toBe(0.5);
    for (const bad of ["", "#12", "#ggg", "rgb(1 2)", "rgb(a b c)", "blue", "oklch(1 2)"]) expect(parseColour(bad), bad).toBeNull();
  });
  it("every format writes text that parses back to the same colour", () => {
    for (const rgb of [[37, 99, 235], [0, 0, 0], [255, 255, 255], [12, 200, 90]] as const) for (const alpha of [1, 0.5]) for (const f of TEXT_FORMATS) {
      const back = parseColour(formatColour({ rgb, alpha }, f))!;
      expect(Math.max(...back.rgb.map((v, i) => Math.abs(v - rgb[i]!))), `${f} ${rgb}`).toBeLessThanOrEqual(f === "oklch" ? 1 : 0);
      expect(Math.abs(back.alpha - alpha)).toBeLessThan(0.01);
    }
    expect(colourToHex({ rgb: [255, 0, 0], alpha: 1 })).toBe("#ff0000");
    expect(colourToHex({ rgb: [255, 0, 0], alpha: 0 })).toBe("#ff000000");
  });
  it("contrast follows WCAG, and a harmony keeps lightness while it turns the hue", () => {
    expect(contrastRatio([0, 0, 0], [255, 255, 255])).toBeCloseTo(21, 5);
    expect(contrastRatio([119, 119, 119], [255, 255, 255])).toBeCloseTo(4.48, 1);
    const [opposite] = harmonies([37, 99, 235], "complementary");
    const a = fromRgb("oklch", 37, 99, 235);
    const b = fromRgb("oklch", opposite![0], opposite![1], opposite![2]);
    expect(Math.abs(b.x - a.x)).toBeLessThan(0.01);
    expect(Math.abs(((b.h - a.h + 360) % 360) - 180)).toBeLessThan(2);
    expect(harmonies([37, 99, 235], "triad")).toHaveLength(2);
  });
});

describe("the eyedropper's sample, as the original's colour sampler", () => {
  it("mixes the pixels within its radius by their alpha, and blends the sample into the current colour", async () => {
    const { blendSample, sampleCircle } = await import("../../src/colour-picker/eyedropper");
    // (5×5: red in the middle, a transparent blue to its left, white around)
    const d = new Uint8ClampedArray(25 * 4).fill(255);
    d.set([255, 0, 0, 255], 12 * 4);
    d.set([0, 0, 255, 0], 11 * 4);
    expect(sampleCircle(d, 5, 5, 2, 2, 1)).toEqual([255, 0, 0, 255]);
    // radius 3: the nine pixels nearer than 2, the transparent one weighing nothing in the colour (and lowering the alpha)
    expect(sampleCircle(d, 5, 5, 2, 2, 3)).toEqual([255, 223, 223, 227]);
    expect(blendSample("#ff0000", [0, 0, 255, 255], 100)).toBe("#0000ff");
    expect(blendSample("#ff0000", [0, 0, 255, 255], 50)).toBe("#80007f");
  });
});

describe("the classic models, by the original colour selector's formulas", () => {
  it("HSV, HSL, HSI (equal weights) and HSY' (Rec. 709 luma, gamma 2.2) give the pure hues where those formulas put them", () => {
    expect(toRgb("hsv", 0, 1, 1)).toEqual([255, 0, 0]);
    expect(toRgb("hsl", 120, 1, 0.5)).toEqual([0, 255, 0]);
    expect(toRgb("hsi", 240, 1, 1 / 3)).toEqual([0, 0, 255]);
    // (a pure red's luma is its weight, 0.2126, shown through the gamma)
    expect(fromRgb("hsy", 255, 0, 0).x).toBeCloseTo(0.2126 ** (1 / 2.2), 6);
    // (a grey keeps the hue it had)
    expect(fromRgb("hsl", 128, 128, 128, 200)).toEqual({ h: 200, s: 0, x: 128 / 255 });
  });
});
