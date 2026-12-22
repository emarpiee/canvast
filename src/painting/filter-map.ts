/**
 * The Filter menu's Colors and Map filters, each as the original works inside: Color Transfer, Color to Alpha, Maximize and Minimize
 * Channel, Fast Color Overlay, Propagate Colors (Colors); Gradient Map, Normalize, Palettize, Phong Bumpmap, Round Corners, Small Tiles (Map).
 */
import { compositeOf } from "./colour-smudge";
import { BLEND_MODES, BLEND_NAMES } from "./engine";
import { type FilterDef, type FilterImage, type FilterWidget, type FilterIO, type FilterPalette, type FilterValues, bool, clamp, num, rgbOf, f2i, str, toU8, u16To8, u8To16 } from "./filter-kit";
import { cacheGradient, type Gradient, type Rgba } from "./gradient";
import { Random2D } from "./filter-random";
import { lab16Into, labInto, rgb8OfLab16Into } from "./lab";
import type { PaintSetting } from "./tool-options";

const f32 = Math.fround;

/** A 3-vector made unit length as the original's (float) vector does: left as it is when already about 1 long, or about 0. */
function normalize3(v: Float32Array): void {
  const len = f32(Math.hypot(v[0]!, v[1]!, v[2]!));
  if (Math.abs(f32(len - 1)) <= 0.00001 || Math.abs(len) <= 0.00001) return;
  const k = f32(1 / len);
  v[0] = f32(v[0]! * k);
  v[1] = f32(v[1]! * k);
  v[2] = f32(v[2]! * k);
}
const dot3 = (a: Float32Array, b: Float32Array): number => f32(f32(f32(a[0]! * b[0]!) + f32(a[1]! * b[1]!)) + f32(a[2]! * b[2]!));

/** The original's 8-bit blend of two values (`a` toward `b` by `t` of 255), as its integer maths rounds it. */
const blend8 = (a: number, b: number, t: number): number => {
  const c = (b - a) * t + 0x80;
  return (((c >> 8) + c) >> 8) + a;
};

// ---- dithering's threshold (shared by Gradient Map and Palettize)

const THRESHOLD_MODES = [["0", "Pattern"], ["1", "Noise"]] as const;
const VALUE_MODES = [["0", "Auto"], ["1", "Lightness"], ["2", "Alpha"]] as const;
/** The dither settings under `p` ("dither/", "alphaDither/"), as the original's dither widget; the first shown while `when` holds. */
const ditherRows = (p: string, when?: readonly string[]): PaintSetting[] => [
  { k: `${p}thresholdMode`, t: "choice", label: "Threshold Mode", opts: THRESHOLD_MODES, def: "0", ...(when ? { when } : {}) },
  { k: `${p}patternValueMode`, t: "choice", label: "Value Mode", opts: VALUE_MODES, def: "0", when: [`${p}thresholdMode`, "0"] },
  { k: `${p}noiseSeed`, t: "range", label: "Seed", min: -2147483648, max: 2147483647, step: 1, def: 0, usual: [0, 2147483647], exp: 3, when: [`${p}thresholdMode`, "1"] },
  { k: `${p}spread`, t: "range", label: "Spread", min: 0, max: 1, step: 0.001, def: 1, usual: [0, 1], ...(when ? { when } : {}) },
];

/** The dither's pattern under `p`, picked from the patterns while Threshold Mode is Pattern (the original's dither widget, which keeps the
 *  pattern by name), and the pattern its default configuration names (none of canvast's own: until one of that name is brought in, the
 *  threshold is the original's no-pattern value). */
const ditherPattern = (p: string): FilterWidget => ({ kind: "pattern", key: `${p}pattern`, when: [`${p}thresholdMode`, "0"] });
const ditherHidden = (p: string): FilterValues => ({ [`${p}pattern`]: "DITH 0202 GEN " });

/** A pattern's lightness at a pixel as the original's colour type gives it ((max + min) / 2, kept in 16 bits). */
const lightnessAt = (d: Uint8ClampedArray, i: number): number => Math.round(((Math.max(d[i]!, d[i + 1]!, d[i + 2]!) + Math.min(d[i]!, d[i + 1]!, d[i + 2]!)) / 510) * 65535) / 65535;

/**
 * The dither threshold at a pixel, 0 to 1, as the original's: a pattern's lightness or alpha there (Auto takes whichever ranges more
 * over the pattern), the original's 2D random value at the pixel (Noise, from its seed), or 0.5 with no pattern (none picked, or one not
 * known); spread round 0.5 by Spread.
 */
type Threshold = ((x: number, y: number) => number) & { flat?: true };
function ditherOf(io: FilterIO, p: string): Threshold {
  const v = io.v, pattern = (io.res[`${p}pattern`] as FilterImage | null | undefined) ?? null, spread = num(v, `${p}spread`), lo = 0.5 - spread / 2;
  if (str(v, `${p}thresholdMode`) === "1") {
    const random = new Random2D(num(v, `${p}noiseSeed`));
    return (x, y) => lo + random.at(x, y) * spread;
  }
  if (!pattern || !pattern.width || !pattern.height) return Object.assign(() => lo + 0.5 * spread, { flat: true as const });
  const { data, width, height } = pattern, mode = str(v, `${p}patternValueMode`);
  let useAlpha = mode === "2";
  if (mode === "0") {
    let l0 = 1, l1 = 0, a0 = 1, a1 = 0;
    for (let i = 0; i < data.length; i += 4) {
      const l = lightnessAt(data, i), a = data[i + 3]! / 255;
      l0 = Math.min(l0, l);
      l1 = Math.max(l1, l);
      a0 = Math.min(a0, a);
      a1 = Math.max(a1, a);
    }
    useAlpha = a1 - a0 > l1 - l0;
  }
  return (x, y) => {
    const i = ((y % height) * width + (x % width)) * 4;
    return lo + (useAlpha ? data[i + 3]! / 255 : lightnessAt(data, i)) * spread;
  };
}

// ---- Colors

/** Color Transfer: moves the layer's colours toward another picture's, matching each Lab channel's mean and spread (the original's fast transfer). */
const colorTransfer: FilterDef = {
  id: "colortransfer",
  name: "Color Transfer",
  menu: "Color Transfer",
  group: "color",
  widgets: [{ kind: "image", key: "filename" }],
  run(io) {
    const img = io.res["filename"] as FilterImage | null | undefined;
    if (!img || !img.width || !img.height) return;
    const stats = (d: Uint8ClampedArray, n: number, lab: Uint16Array | null): number[] => {
      const s = [0, 0, 0, 0, 0, 0], t = new Uint16Array(3);
      for (let p = 0; p < n; p++) {
        const o = lab ?? t, k = lab ? p * 3 : 0;
        lab16Into(d[p * 4]!, d[p * 4 + 1]!, d[p * 4 + 2]!, o, k);
        for (let c = 0; c < 3; c++) {
          s[c] = s[c]! + o[k + c]!;
          s[c + 3] = s[c + 3]! + o[k + c]! * o[k + c]!;
        }
      }
      const inv = 1 / n;
      return s.map((x) => x * inv);
    };
    const n = io.w * io.h, lab = new Uint16Array(n * 3);
    const src = stats(io.out, n, lab), ref = stats(img.data, img.width * img.height, null);
    const coef = [0, 1, 2].map((c) => Math.sqrt((ref[c + 3]! - ref[c]! * ref[c]!) / (src[c + 3]! - src[c]! * src[c]!)));
    const v = [0, 0, 0];
    for (let p = 0; p < n; p++) {
      for (let c = 0; c < 3; c++) {
        const x = (lab[p * 3 + c]! - src[c]!) * coef[c]! + ref[c]!;
        // A flat channel gives 0 × ∞ (not a number), which the original's cast to 16 bits turns into 0.
        v[c] = Number.isNaN(x) ? 0 : Math.trunc(clamp(x, 0, 65535));
      }
      rgb8OfLab16Into(v[0]!, v[1]!, v[2]!, io.out, p * 4);
    }
  },
};

/** Color to Alpha: makes a colour transparent, and the colours near it partly, taking the colour out of what stays (the original's inverse "over"). */
const colorToAlpha: FilterDef = {
  id: "colortoalpha",
  name: "Color to Alpha",
  menu: "Color to Alpha",
  group: "color",
  rows: [
    { k: "targetcolor", t: "colour", label: "Color", def: "#ffffff" },
    { k: "threshold", t: "range", label: "Threshold", min: 1, max: 255, step: 1, def: 100, usual: [1, 255] },
  ],
  run(io) {
    const base = rgbOf(str(io.v, "targetcolor")), th = num(io.v, "threshold"), lab0 = new Float64Array(3), lab = new Float64Array(3);
    labInto(base[0], base[1], base[2], lab0, 0);
    const d = io.out;
    for (let i = 0; i < d.length; i += 4) {
      let diff = 255;
      // The colour's difference in Lab (whole steps); a clear pixel is all different from the (opaque) colour.
      if (d[i + 3]) {
        labInto(d[i]!, d[i + 1]!, d[i + 2]!, lab, 0);
        const e = Math.hypot(lab[0]! - lab0[0]!, lab[1]! - lab0[1]!, lab[2]! - lab0[2]!);
        diff = e > 255 ? 255 : Math.trunc(e);
      }
      const op = diff >= th ? 1 : diff / th;
      if (op < d[i + 3]! / 255) d[i + 3] = toU8(op);
      for (let c = 0; c < 3; c++) d[i + c] = op === 0 ? 0 : clamp(Math.trunc((d[i + c]! - base[c]!) / op + base[c]!), 0, 255);
    }
  },
};

/** Maximize / Minimize Channel: keeps only the strongest (weakest) of red, green and blue in each pixel, the others set to 0. */
const minMax = (id: "maximize" | "minimize", name: string, max: boolean): FilterDef => ({
  id,
  name,
  menu: name,
  group: "color",
  run(io) {
    const d = io.out;
    for (let i = 0; i < d.length; i += 4) {
      const m = max ? Math.max(d[i]!, d[i + 1]!, d[i + 2]!) : Math.min(d[i]!, d[i + 1]!, d[i + 2]!);
      for (let c = 0; c < 3; c++) if (d[i + c] !== m) d[i + c] = 0;
    }
  },
});

/** The blend modes the overlay's Custom offers: the app's own, as its brushes mix them (Erase left out: it cannot keep the alpha). */
const CUSTOM_MODES = BLEND_MODES.filter((b) => b !== "erase").map((b) => [b, BLEND_NAMES[b]] as const);

/** Fast Color Overlay: lays one colour over the layer's pixels, keeping their alpha (the original composites with alpha locked). */
const fastColorOverlay: FilterDef = {
  id: "fastcoloroverlay",
  name: "Fast Color Overlay",
  menu: "Fast Color Overlay",
  group: "color",
  rows: [
    { k: "color", t: "colour", label: "Color", def: "#3e8cec" },
    { k: "compositeop", t: "choice", label: "Blend Mode", opts: [["normal", "Normal (layers with transparency)"], ["tint", "Tint (opaque layers)"], ["custom", "Custom"]], def: "normal" },
    { k: "compositeopCustom", t: "choice", label: "Custom", opts: CUSTOM_MODES, def: "normal", dropdown: true, tip: "Set the blend mode for the layer", when: ["compositeop", "custom"] },
    { k: "opacity", t: "range", label: "Opacity", min: 0, max: 100, step: 1, def: 100, usual: [0, 100], tip: "Set the master opacity for the overlay color" },
  ],
  run(io) {
    const s = rgbOf(str(io.v, "color")), opacity = f32(num(io.v, "opacity") / 100), d = io.out;
    let mode = str(io.v, "compositeop");
    if (mode === "custom") mode = str(io.v, "compositeopCustom");
    if (mode === "normal") {
      // Over, alpha locked: each colour moved toward the overlay by the opacity, rounded as the original's float path rounds.
      const blend = f32(f32(255 * opacity) * f32(1 / 255));
      if (!blend) return;
      for (let i = 0; i < d.length; i += 4)
        for (let c = 0; c < 3; c++) d[i + c] = blend === 1 ? s[c]! : f2i(f32(f32(f32(s[c]! - d[i + c]!) * blend) + d[i + c]!));
      return;
    }
    const op8 = toU8(opacity);
    const mix = mode === "tint" ? null : compositeOf(mode), dd = new Float32Array(4), ss = new Float32Array([s[0] / 255, s[1] / 255, s[2] / 255, 1]);
    const sf = [f32(s[0] / 255), f32(s[1] / 255), f32(s[2] / 255)];
    for (let i = 0; i < d.length; i += 4) {
      // The original's generic modes clear a pixel with no alpha before they work, and then leave it.
      if (!d[i + 3]) {
        d[i] = d[i + 1] = d[i + 2] = 0;
        continue;
      }
      if (!mix) {
        // Tint: black takes the overlay colour, white stays, lightness (0.299, 0.587, 0.114) keeps the rest in between.
        const r = f32(d[i]! / 255), g = f32(d[i + 1]! / 255), b = f32(d[i + 2]! / 255);
        const light = f32(f32(f32(f32(0.299) * r) + f32(f32(0.587) * g)) + f32(f32(0.114) * b)), dark = f32(1 - light);
        for (let c = 0; c < 3; c++) d[i + c] = blend8(d[i + c]!, toU8(f32(light + f32(sf[c]! * dark))), op8);
        continue;
      }
      dd[0] = d[i]! / 255;
      dd[1] = d[i + 1]! / 255;
      dd[2] = d[i + 2]! / 255;
      dd[3] = 1;
      mix(dd, 0, ss, 0, op8 / 255);
      for (let c = 0; c < 3; c++) d[i + c] = toU8(dd[c]!);
    }
  },
};

/** Propagate Colors: grows the painted colours out into the transparent parts, each taking its nearest colour (the original's two-pass distance sweep). */
const propagateColors: FilterDef = {
  id: "propagatecolors",
  name: "Propagate Colors",
  menu: "Propagate Colors",
  group: "color",
  rows: [
    { k: "distanceMetric", t: "choice", label: "Expansion Pattern", opts: [["chessboard", "Rectangle"], ["cityBlock", "Diamond"], ["euclidean", "Octagon"]], def: "euclidean", tip: "Rectangle: Expand the colors in a rectangular-like way. Diamond: Expand the colors in a diamond-like way. Octagon: Expand the colors in a octagonal-like way" },
    { k: "expansionMode", t: "choice", label: "Expansion Distance", opts: [["unbounded", "Unrestricted"], ["bounded", "Restricted"]], def: "unbounded", tip: "Unrestricted: Expand the colors all the way until all transparent regions are filled. Restricted: Expand the colors only until a specific distance" },
    { k: "expansionAmount", t: "range", label: "Maximum Distance", min: 0, max: 500, step: 0.01, def: 10, usual: [0, 50], tip: "Specify the maximum distance to expand when the restricted mode is active" },
    { k: "alphaChannelMode", t: "choice", label: "Transparency Behavior", opts: [["expand", "Expand"], ["preserve", "Preserve"]], def: "expand", tip: "Expand: Expand the alpha channel as well as the color. Preserve: Expand only the color, leaving the alpha channel untouched" },
  ],
  margin: (v) => (str(v, "expansionMode") === "bounded" ? Math.ceil(num(v, "expansionAmount")) : 0),
  run(io) {
    // The original sweeps only the box it is given, so the pixels round it (its needed area) take no part.
    const { w, h } = io, d = io.out, v = io.v, dist = new Uint32Array(w * h);
    const DIAG = str(v, "distanceMetric") === "chessboard" ? 256 : str(v, "distanceMetric") === "cityBlock" ? 512 : 362, ORTH = 256, INF = 0xffffff;
    const bounded = str(v, "expansionMode") === "bounded", amount = Math.round(num(v, "expansionAmount") * 256), expandAlpha = str(v, "alphaChannelMode") !== "preserve";
    const init = (i: number): void => {
      const a = d[i * 4 + 3]!;
      dist[i] = a === 0 ? INF : 0;
      if (expandAlpha && a > 0) d[i * 4 + 3] = 255;
    };
    // The nearest of up to four neighbours (each with its step), ties going to the later one as the original's comparisons do.
    const upd = (i: number, j1: number, s1: number, j2 = -1, s2 = 0, j3 = -1, s3 = 0, j4 = -1, s4 = 0): void => {
      let j = j1, nd = dist[j1]! + s1;
      if (j2 >= 0 && nd >= dist[j2]! + s2) {
        j = j2;
        nd = dist[j2]! + s2;
      }
      if (j3 >= 0 && nd >= dist[j3]! + s3) {
        j = j3;
        nd = dist[j3]! + s3;
      }
      if (j4 >= 0 && nd >= dist[j4]! + s4) {
        j = j4;
        nd = dist[j4]! + s4;
      }
      if (nd >= dist[i]! || (bounded && nd > amount)) return;
      dist[i] = nd;
      d[i * 4] = d[j * 4]!;
      d[i * 4 + 1] = d[j * 4 + 1]!;
      d[i * 4 + 2] = d[j * 4 + 2]!;
      d[i * 4 + 3] = expandAlpha ? d[j * 4 + 3]! : 0;
    };
    // Forwards: from the top left, each pixel from its left and upper neighbours.
    init(0);
    for (let x = 1; x < w; x++) {
      init(x);
      if (dist[x]) upd(x, x - 1, ORTH);
    }
    for (let y = 1; y < h; y++) {
      const r = y * w, t = r - w;
      init(r);
      if (dist[r]) upd(r, t, ORTH, w > 1 ? t + 1 : -1, DIAG);
      for (let x = 1; x < w - 1; x++) {
        init(r + x);
        if (dist[r + x]) upd(r + x, t + x - 1, DIAG, t + x, ORTH, t + x + 1, DIAG, r + x - 1, ORTH);
      }
      if (w > 1) {
        const i = r + w - 1;
        init(i);
        if (dist[i]) upd(i, t + w - 2, DIAG, i - 1, ORTH, t + w - 1, ORTH);
      }
    }
    // Backwards: from the bottom right, each pixel from its right and lower neighbours.
    const last = (h - 1) * w;
    for (let x = w - 2; x >= 0; x--) if (dist[last + x]) upd(last + x, last + x + 1, ORTH);
    for (let y = h - 2; y >= 0; y--) {
      const r = y * w, b = r + w, R = w - 1;
      if (dist[r + R]) upd(r + R, b + R, ORTH, w > 1 ? b + R - 1 : -1, DIAG);
      for (let x = w - 2; x >= 1; x--) if (dist[r + x]) upd(r + x, b + x + 1, DIAG, b + x, ORTH, b + x - 1, DIAG, r + x + 1, ORTH);
      if (w > 1 && dist[r]) upd(r, b + 1, DIAG, b, ORTH, r + 1, ORTH);
    }
  },
};

// ---- Map

const gradientColour8 = (c: Rgba | null, o: Uint8Array, k: number): void => {
  if (!c) return void o.fill(0, k, k + 4);
  for (let j = 0; j < 4; j++) o[k + j] = toU8(c[j]!);
};
const GEPS = 2.220446049250313e-16;

/**
 * Gradient Map: replaces each pixel by the gradient's colour at its lightness (0.30 red, 0.59 green, 0.11 blue), keeping the lower of the
 * two alphas. Blend: the gradient's colours; Nearest: the nearest stop's (or segment end's) colour; Dither: the two round it, dithered.
 */
const gradientMap: FilterDef = {
  id: "gradientmap",
  name: "Gradient Map",
  menu: "Gradient Map",
  group: "map",
  widgets: [{ kind: "gradient", key: "gradient" }, ditherPattern("dither/")],
  hidden: ditherHidden("dither/"),
  rows: [{ k: "colorMode", t: "choice", label: "Color Mode", opts: [["0", "Blend"], ["1", "Nearest"], ["2", "Dither"]], def: "0" }, ...ditherRows("dither/", ["colorMode", "2"])],
  run(io) {
    const g = io.res["gradient"] as Gradient | null | undefined;
    if (!g) return;
    const mode = str(io.v, "colorMode");
    // shortcut: the original sizes its colour cache by the layer's extent (width + height); the painting's size stands in for it.
    const steps = Math.max(2, io.width + io.height), max = steps - 1;
    const left = new Uint8Array(steps * 4), right = new Uint8Array(steps * 4), localT = new Float64Array(steps);
    if (mode === "0") {
      const c = cacheGradient(g, steps);
      for (let i = 0; i < c.length; i++) left[i] = toU8(c[i]!);
    } else
      for (let i = 0; i < steps; i++) {
        const t = i / max;
        let l: Rgba | null = null, r: Rgba | null = null, lp = 0, rp = 0;
        if (g.kind === "stops") {
          const s = g.stops;
          if (s.length) {
            if (t <= s[0]!.pos || s.length === 1) (l = r = s[0]!.colour), (lp = s[0]!.pos), (rp = -Infinity);
            else if (t >= s[s.length - 1]!.pos) (l = r = s[s.length - 1]!.colour), (lp = Infinity), (rp = s[s.length - 1]!.pos);
            else {
              let k = 1;
              while (s[k]!.pos < t) k++;
              (l = s[k - 1]!.colour), (r = s[k]!.colour), (lp = s[k - 1]!.pos), (rp = s[k]!.pos);
            }
          }
        } else {
          const seg = t < 0 || t > 1 ? undefined : g.segments.find((x) => t > x.start - GEPS && t < x.end + GEPS);
          if (seg) (l = seg.left), (r = seg.right), (lp = seg.start), (rp = seg.end);
        }
        if (mode === "1") gradientColour8(l && (Math.abs(t - lp) < Math.abs(t - rp) ? l : r), left, i * 4);
        else {
          gradientColour8(l, left, i * 4);
          gradientColour8(r, right, i * 4);
          localT[i] = l ? (t - lp) / (rp - lp) : 0;
        }
      }
    const th = mode === "2" ? ditherOf(io, "dither/") : null;
    const d = io.out, w = io.w;
    for (let p = 0; p < io.w * io.h; p++) {
      const i = p * 4, t = (d[i]! / 255) * 0.3 + (d[i + 1]! / 255) * 0.59 + (d[i + 2]! / 255) * 0.11, k = Math.trunc(t * max + 0.5);
      let o = left, j = k * 4;
      if (k >= steps) (o = new Uint8Array(4)), (j = 0);
      else if (th && !(localT[k]! < th(io.x0 + (p % w), io.y0 + Math.floor(p / w)))) o = right;
      d[i] = o[j]!;
      d[i + 1] = o[j + 1]!;
      d[i + 2] = o[j + 2]!;
      d[i + 3] = Math.min(d[i + 3]!, o[j + 3]!);
    }
  },
};

/** Normalize: reads each pixel's red, green and blue as a direction (a normal map) and makes it unit length, alpha kept. */
const normalize: FilterDef = {
  id: "normalize",
  name: "Normalize",
  menu: "Normalize",
  group: "map",
  run(io) {
    const d = io.out, n = new Float32Array(3);
    for (let i = 0; i < d.length; i += 4) {
      for (let c = 0; c < 3; c++) n[c] = f32(f32(f32(d[i + c]! / 255) * 2) - 1);
      normalize3(n);
      for (let c = 0; c < 3; c++) d[i + c] = Math.trunc(clamp(f32(255 * f32(f32(n[c]! * 0.5) + 0.5)), 0, 255));
    }
  },
};

/** The 16-bit work colour Palettize searches in: Lab, or RGB. */
const workInto = (lab: boolean, r: number, g: number, b: number, o: Float64Array, k: number): void => {
  if (lab) lab16Into(r, g, b, o, k);
  else (o[k] = u8To16(r)), (o[k + 1] = u8To16(g)), (o[k + 2] = u8To16(b));
};
/** A Lab or RGB 16-bit channel to 0..1 and back, as the original's colour spaces normalise them. */
const HALF_AB = 0x8080;
const norm16 = (lab: boolean, c: number, v: number): number => f32(!lab || c === 0 ? v / 65535 : v <= HALF_AB ? v / (2 * HALF_AB) : 0.5 + (v - HALF_AB) / (2 * (65535 - HALF_AB)));
const denorm16 = (lab: boolean, c: number, v: number): number =>
  Math.trunc(!lab || c === 0 ? clamp(f32(65535 * v), 0, 65535) : v <= 0.5 ? clamp(f32(2 * v * HALF_AB), 0, HALF_AB) : clamp(f32(HALF_AB + 2 * (v - 0.5) * (65535 - HALF_AB)), HALF_AB, 65535));

/** Palettize: turns each pixel into the nearest colour of a palette (in Lab or RGB), dithered or not, its alpha clipped, picked or dithered. */
const palettize: FilterDef = {
  id: "palettize",
  name: "Palettize",
  menu: "Palettize",
  group: "map",
  widgets: [{ kind: "palette", key: "palette" }, ditherPattern("dither/"), ditherPattern("alphaDither/")],
  hidden: { ...ditherHidden("dither/"), ...ditherHidden("alphaDither/") },
  rows: [
    { k: "colorspace", t: "choice", label: "Color Space", opts: [["0", "Lab"], ["1", "RGB"]], def: "0" },
    { k: "ditherEnabled", t: "toggle", label: "Dither", def: false },
    { k: "dither/colorMode", t: "choice", label: "Color Mode", opts: [["0", "Per Channel Offset"], ["1", "Nearest Colors"]], def: "0", when: ["ditherEnabled", "true"] },
    { k: "dither/offsetScale", t: "range", label: "Offset Scale", min: 0, max: 1, step: 0.001, def: 0.125, usual: [0, 1], when: ["dither/colorMode", "0"] },
    ...ditherRows("dither/", ["ditherEnabled", "true"]),
    { k: "alphaEnabled", t: "toggle", label: "Alpha", def: true },
    { k: "alphaMode", t: "choice", label: "Alpha Mode", opts: [["0", "Clip"], ["1", "Index"], ["2", "Dither"]], def: "0", when: ["alphaEnabled", "true"] },
    { k: "alphaClip", t: "range", label: "Clip", min: 0, max: 1, step: 0.001, def: 0.5, usual: [0, 1], when: ["alphaMode", "0"] },
    { k: "alphaIndex", t: "range", label: "Index", min: 0, max: 255, step: 1, def: 0, usual: [0, 255], when: ["alphaMode", "1"] },
    ...ditherRows("alphaDither/", ["alphaMode", "2"]),
  ],
  run(io) {
    const pal = io.res["palette"] as FilterPalette | null | undefined;
    if (!pal || !pal.colours.length) return;
    const v = io.v, lab = str(v, "colorspace") === "0", dither = bool(v, "ditherEnabled"), nearestTwo = dither && str(v, "dither/colorMode") === "1";
    const offsetScale = num(v, "dither/offsetScale"), alphaOn = bool(v, "alphaEnabled"), alphaMode = str(v, "alphaMode"), alphaClip = num(v, "alphaClip"), alphaIndex = num(v, "alphaIndex");
    // The palette's colours in the work space, each kept once (the first of identical ones), with its place in the palette.
    const work: number[] = [], idx: number[] = [], rgb: number[] = [], t3 = new Float64Array(3);
    pal.colours.forEach((c, i) => {
      workInto(lab, c[0], c[1], c[2], t3, 0);
      for (let k = 0; k < work.length; k += 3) if (work[k] === t3[0] && work[k + 1] === t3[1] && work[k + 2] === t3[2]) return;
      work.push(t3[0]!, t3[1]!, t3[2]!);
      idx.push(i);
      rgb.push(c[0], c[1], c[2]);
    });
    const n = idx.length;
    /** The palette colour a pixel takes: the nearest (with Nearest Colors, one of the two nearest) by straight distance in the work space. */
    const nearest = (r: number, g: number, b: number, thr: number): number => {
      workInto(lab, r, g, b, t3, 0);
      if (th && !nearestTwo) for (let c = 0; c < 3; c++) t3[c] = denorm16(lab, c, f32(norm16(lab, c, t3[c]!) + (thr - 0.5) * offsetScale));
      let b0 = -1, b1 = -1, e0 = Infinity, e1 = Infinity;
      for (let k = 0; k < n; k++) {
        const e = Math.hypot(t3[0]! - work[k * 3]!, t3[1]! - work[k * 3 + 1]!, t3[2]! - work[k * 3 + 2]!);
        if (e < e0) {
          b1 = b0;
          e1 = e0;
          b0 = k;
          e0 = e;
        } else if (e < e1) {
          b1 = k;
          e1 = e;
        }
      }
      if (!nearestTwo || b1 < 0) return b0;
      // The two in palette order, so the dither between them keeps one order.
      const swap = idx[b0]! > idx[b1]!;
      return swap !== (swap ? e1 : e0) / (e0 + e1) > thr ? b1 : b0;
    };
    const th = dither ? ditherOf(io, "dither/") : null, ath = alphaOn && dither && alphaMode === "2" ? ditherOf(io, "alphaDither/") : null;
    const d = io.out, w = io.w, cache = !th || th.flat ? new Map<number, number>() : null;
    for (let p = 0; p < io.w * io.h; p++) {
      const i = p * 4, x = io.x0 + (p % w), y = io.y0 + Math.floor(p / w);
      const thr = th ? th(x, y) : 0.5, key = (d[i]! << 16) | (d[i + 1]! << 8) | d[i + 2]!;
      // With one threshold for every pixel a colour always picks the same palette colour: searched once.
      let pick = cache?.get(key) ?? -1;
      if (pick < 0) pick = nearest(d[i]!, d[i + 1]!, d[i + 2]!, thr);
      cache?.set(key, pick);
      const a = d[i + 3]! / 255;
      let na = a;
      if (alphaOn && !(!dither && alphaMode === "2")) {
        if (alphaMode === "0") na = a < alphaClip ? 0 : 1;
        else if (alphaMode === "1") na = idx[pick] === alphaIndex ? 0 : 1;
        else if (ath) na = a < ath(x, y) ? 0 : 1;
      }
      d[i] = rgb[pick * 3]!;
      d[i + 1] = rgb[pick * 3 + 1]!;
      d[i + 2] = rgb[pick * 3 + 2]!;
      d[i + 3] = toU8(na);
    }
  },
};

const LIGHTS = [
  { on: true, colour: "#ffff00", azimuth: 50, inclination: 25 },
  { on: true, colour: "#ff0000", azimuth: 100, inclination: 20 },
  { on: false, colour: "#0000ff", azimuth: 150, inclination: 30 },
  { on: false, colour: "#00ff00", azimuth: 200, inclination: 40 },
];
const AZIMUTH_TIP = "Direction of the light, the dial tip represents where the light comes from.";
const INCLINATION_TIP = "Vertical tilt of the light. 90° is perpendicular to the canvas, 0° is parallel.";

/**
 * Phong Bumpmap: lights the layer as a bumpy surface, its height read from one channel (or its colours read as a normal map), with up to
 * four coloured lights and ambient, diffuse and specular light (the original's Phong model). Its result is opaque.
 */
const phongBumpmap: FilterDef = {
  id: "phongbumpmap",
  name: "Phong Bumpmap",
  menu: "Phong Bumpmap",
  group: "map",
  rows: [
    { k: "heightChannel", t: "choice", label: "Heightmap channel", opts: [["Blue", "Blue"], ["Green", "Green"], ["Red", "Red"]], def: "Blue", when: ["useNormalMapIsEnabled", "false"], section: "General settings" },
    { k: "useNormalMapIsEnabled", t: "toggle", label: "Use Normal map", def: false, section: "General settings" },
    { k: "ambientReflectivity", t: "range", label: "Ambient reflectivity", min: 0, max: 1, step: 0.01, def: 0.2, usual: [0, 1], section: "Material properties" },
    { k: "diffuseReflectivityIsEnabled", t: "toggle", label: "Diffuse", def: true, section: "Material properties" },
    { k: "diffuseReflectivity", t: "range", label: "Reflectivity", min: 0, max: 1, step: 0.01, def: 0.5, usual: [0, 1], when: ["diffuseReflectivityIsEnabled", "true"], section: "Material properties" },
    { k: "specularReflectivityIsEnabled", t: "toggle", label: "Specular", def: true, section: "Material properties" },
    { k: "specularReflectivity", t: "range", label: "Reflectivity", min: 0, max: 1, step: 0.01, def: 0.3, usual: [0, 1], when: ["specularReflectivityIsEnabled", "true"], section: "Material properties" },
    { k: "shinynessExponent", t: "range", label: "Shinyness exponent", min: 1, max: 200, step: 1, def: 2, usual: [1, 200], when: ["specularReflectivityIsEnabled", "true"], section: "Material properties" },
    ...LIGHTS.flatMap((l, i): PaintSetting[] => {
      const on = [`illuminantIsEnabled${i}`, "true"];
      return [
        { k: `illuminantIsEnabled${i}`, t: "toggle", label: `Light Source ${i + 1}`, def: l.on, section: "Light Sources" },
        { k: `illuminantColor${i}`, t: "colour", label: "Color", def: l.colour, when: on, section: "Light Sources" },
        { k: `Azimuth${i}`, t: "range", label: "Azimuth", min: 0, max: 359, step: 1, def: l.azimuth, usual: [0, 359], tip: AZIMUTH_TIP, when: on, section: "Light Sources" },
        { k: `Inclination${i}`, t: "range", label: "Inclination", min: 0, max: 90, step: 1, def: l.inclination, usual: [0, 90], tip: INCLINATION_TIP, when: on, section: "Light Sources" },
      ];
    }),
  ],
  margin: () => 1,
  run(io) {
    const v = io.v, Ka = num(v, "ambientReflectivity"), Kd = num(v, "diffuseReflectivity"), Ks = num(v, "specularReflectivity"), shiny = Math.round(num(v, "shinynessExponent"));
    const diffuseOn = bool(v, "diffuseReflectivityIsEnabled"), specularOn = bool(v, "specularReflectivityIsEnabled");
    const lights: Array<{ rgb: number[]; vec: Float32Array }> = [];
    for (let i = 0; i < 4; i++) {
      if (!bool(v, `illuminantIsEnabled${i}`)) continue;
      const c = rgbOf(str(v, `illuminantColor${i}`)), az = ((Math.round(num(v, `Azimuth${i}`)) - 90) * Math.PI) / 180, inc = (Math.round(num(v, `Inclination${i}`)) * Math.PI) / 180;
      lights.push({ rgb: [c[0] / 255, c[1] / 255, c[2] / 255], vec: new Float32Array([Math.cos(az) * Math.cos(inc), Math.sin(az) * Math.cos(inc), Math.sin(inc)]) });
    }
    const { w, h } = io, d = io.out, n = new Float32Array(3), refl = new Float32Array(3), comp = [0, 0, 0];
    const write = (i: number): void => {
      if (!lights.length) return void d.fill(255, i, i + 4);
      comp[0] = comp[1] = comp[2] = 0;
      for (const L of lights) {
        for (let c = 0; c < 3; c++) comp[c] = comp[c]! + L.rgb[c]! * Ka;
        const nl = dot3(n, L.vec);
        if (diffuseOn) for (let c = 0; c < 3; c++) comp[c] = comp[c]! + clamp(L.rgb[c]! * (Kd * nl), 0, 1);
        if (specularOn) {
          // The reflection (2 (n·l)^shininess n − l) seen from straight above: its z.
          const k = f32(2 * Math.pow(nl, shiny));
          for (let c = 0; c < 3; c++) refl[c] = f32(f32(k * n[c]!) - L.vec[c]!);
          const temp = Ks * refl[2]!;
          for (let c = 0; c < 3; c++) comp[c] = comp[c]! + clamp(L.rgb[c]! * temp, 0, 1);
        }
      }
      // Made at 16 bits (cut), then brought to 8 as the original converts its 16-bit result.
      for (let c = 0; c < 3; c++) d[i + c] = u16To8(Math.trunc(clamp(comp[c]!, 0, 1) * 65535));
      d[i + 3] = 255;
    };
    if (bool(v, "useNormalMapIsEnabled")) {
      for (let i = 0; i < d.length; i += 4) {
        n[0] = f32(f32(d[i]! / 255) * 2 - 1);
        n[1] = f32(-(f32(d[i + 1]! / 255) * 2 - 1));
        n[2] = f32(f32(d[i + 2]! / 255) * 2 - 1);
        write(i);
      }
      return;
    }
    // The heights one pixel round the box (0 outside the layer, as the original's empty pixels read).
    const ch = { Blue: 2, Green: 1, Red: 0 }[str(v, "heightChannel")] ?? 2, W = w + 2, hm = new Float64Array(W * (h + 2));
    for (let y = -1; y <= h; y++)
      for (let x = -1; x <= w; x++) {
        const sx = io.ox + x, sy = io.oy + y;
        if (sx >= 0 && sy >= 0 && sx < io.sw && sy < io.sh) hm[(y + 1) * W + x + 1] = io.src[(sy * io.sw + sx) * 4 + ch]!;
      }
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const c = (y + 1) * W + x + 1;
        n[0] = f32(-hm[c + 1]! + hm[c - 1]!);
        n[1] = f32(-hm[c + W]! + hm[c - W]!);
        n[2] = 8;
        normalize3(n);
        write((y * w + x) * 4);
      }
  },
};

/** Round Corners: makes the painting's four corners transparent outside a quarter circle of the radius. */
const roundCorners: FilterDef = {
  id: "roundcorners",
  name: "Round Corners",
  menu: "Round Corners",
  group: "map",
  rows: [{ k: "radius", t: "range", label: "Radius", min: 2, max: 100, step: 1, def: 30, usual: [2, 100] }],
  run(io) {
    const r = Math.min(Math.trunc(Math.min(io.width, io.height) / 2), Math.max(1, Math.round(num(io.v, "radius")))), r2 = r * r;
    const corners = [[0, 0, r - 1, r - 1], [io.width - r, 0, io.width - r, r - 1], [0, io.height - r, r - 1, io.height - r], [io.width - r, io.height - r, io.width - r, io.height - r]];
    for (const [cx, cy, px, py] of corners as [number, number, number, number][])
      for (let y = Math.max(cy, io.y0); y < Math.min(cy + r, io.y0 + io.h); y++)
        for (let x = Math.max(cx, io.x0); x < Math.min(cx + r, io.x0 + io.w); x++) if ((x - px) ** 2 + (y - py) ** 2 >= r2) io.out[((y - io.y0) * io.w + x - io.x0) * 4 + 3] = 0;
  },
};

/** Small Tiles: shrinks the layer (nearest pixel) and repeats it in a grid of n × n tiles from the painting's top left. */
const smallTiles: FilterDef = {
  id: "smalltiles",
  name: "Small Tiles",
  menu: "Small Tiles",
  group: "map",
  rows: [{ k: "numberOfTiles", t: "range", label: "Number of tiles", min: 2, max: 5, step: 1, def: 2, usual: [2, 5] }],
  margin: () => "all",
  run(io) {
    const n = Math.round(num(io.v, "numberOfTiles")), tw = Math.trunc(io.w / n), th = Math.trunc(io.h / n), out = io.out;
    out.fill(0);
    // The layer's extent as the original keeps it: the 64-pixel tiles that hold paint (layer coordinates).
    const lx = io.x0 - io.ox, ly = io.y0 - io.oy;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (let y = 0; y < io.sh; y++)
      for (let x = 0; x < io.sw; x++)
        if (io.src[(y * io.sw + x) * 4 + 3]) {
          if (x < x0) x0 = x;
          if (x > x1) x1 = x;
          if (y < y0) y0 = y;
          if (y > y1) y1 = y;
        }
    if (tw <= 0 || th <= 0 || x1 < 0) return;
    const ex = Math.floor((lx + x0) / 64) * 64, ey = Math.floor((ly + y0) / 64) * 64, ew = Math.floor((lx + x1) / 64) * 64 + 64 - ex, eh = Math.floor((ly + y1) / 64) * 64 + 64 - ey;
    // A thumbnail bigger than the extent is scaled down into it, keeping its shape.
    let sw = tw, sh = th;
    if (sw > ew || sh > eh) {
      const rw = Math.trunc((eh * sw) / sh);
      if (rw <= ew) (sw = rw), (sh = eh);
      else (sh = Math.trunc((ew * sh) / sw)), (sw = ew);
      sw ||= 1;
      sh ||= 1;
    }
    for (let y = 0; y < io.h; y++) {
      const py = io.y0 + y;
      if (py < 0 || py >= n * th) continue;
      const sy = ey + Math.trunc(((py % th) * eh) / sh) - ly;
      for (let x = 0; x < io.w; x++) {
        const px = io.x0 + x;
        if (px < 0 || px >= n * tw) continue;
        const sx = ex + Math.trunc(((px % tw) * ew) / sw) - lx, o = (y * io.w + x) * 4;
        if (sx < 0 || sy < 0 || sx >= io.sw || sy >= io.sh) continue;
        const s = (sy * io.sw + sx) * 4;
        out[o] = io.src[s]!;
        out[o + 1] = io.src[s + 1]!;
        out[o + 2] = io.src[s + 2]!;
        out[o + 3] = io.src[s + 3]!;
      }
    }
  },
};

export const MAP_FILTERS: readonly FilterDef[] = [
  colorTransfer,
  colorToAlpha,
  minMax("maximize", "Maximize Channel", true),
  minMax("minimize", "Minimize Channel", false),
  fastColorOverlay,
  propagateColors,
  gradientMap,
  normalize,
  palettize,
  phongBumpmap,
  roundCorners,
  smallTiles,
];
