/**
 * Brush tips: the shape of one dab, as coverage from 0 (none) to 1 (full) at a point measured from the dab's centre in the tip's own
 * axes (before it is turned). Three kinds of edge on a circle or a rectangle, as brush files describe them:
 *
 * - default: solid out to the fade, then falling to nothing at the edge (`hfade`, `vfade`: where the fall starts, 1 a hard edge);
 * - soft: the fall follows a curve from the centre to the edge;
 * - gauss: the bell curve's smooth fall, `fade` setting how wide it is.
 *
 * `ratio` squeezes the tip across (a flat tip), `spikes` repeats it round the centre (a star), `angle` turns it. A picture can be a tip
 * too: its dark, opaque parts put paint down. Each shape is worked out at every pixel the dab reaches, from its exact centre.
 */
import { type Curve, spline } from "./curve";
import type { NativeTip } from "./native-dab";

export interface AutoTip {
  type: "auto";
  shape: "circle" | "rect";
  edge: "default" | "soft" | "gauss";
  /** Height as a part of the width. */
  ratio: number;
  hfade: number;
  vfade: number;
  spikes: number;
  /** Radians. */
  angle: number;
  /** A smooth last pixel. */
  antialias: boolean;
  /** For the soft edge: coverage from the centre (0) to the edge (1). */
  softCurve?: Curve;
  /** 0 to 1: the part of the pixels that get paint (1 all). */
  density: number;
  /** 0 to 1: noise in the coverage. */
  randomness: number;
}
export interface ImageTip {
  type: "image";
  /** The picture's name among the painting resources. */
  file: string;
  /** The picture's size as a part of its own pixels. */
  scale: number;
  angle: number;
  /** How a colour picture paints (as the original's): its greys as a mask of the paint colour, the picture itself, its greys as the
   *  paint colour's lightness, or its greys through the gradient. Left out: the picture itself when it has colour, else the mask. */
  application?: TipApplication;
  /** A colour picture's greys made brighter or darker (−1 to 1) and harder or softer (−1 to 1) round a middle grey (0 to 255, or the
   *  picture's own average), for every way but the picture itself. */
  brightness?: number;
  contrast?: number;
  midPoint?: number;
  autoMid?: boolean;
}
export const TIP_APPLICATIONS = ["mask", "stamp", "lightness", "gradient"] as const;
export type TipApplication = (typeof TIP_APPLICATIONS)[number];
/** Letters as a tip: the text drawn in its font, dark where it paints; `pipe` paints one letter a dab, in turn, from the stroke's start. */
export interface TextTip {
  type: "text";
  text: string;
  /** The font as brush files keep it: "family,point size,pixel size,…,weight,italic,…". */
  font: string;
  pipe: boolean;
  scale: number;
  angle: number;
}
export type Tip = AutoTip | ImageTip | TextTip;

/** The text tip's font when none is given: the interface's sans serif at 10 points. */
export const TEXT_TIP_FONT = "Sans Serif,10,-1,5,400,0,0,0,0,0";
export const TEXT_TIP_TEXT = "The quick brown fox ate your text";

/** A brush file's font as a canvas font. */
export function cssFont(f: string): string {
  const p = f.split(","), pt = Number(p[1]), px = pt > 0 ? (pt * 4) / 3 : Number(p[2]) > 0 ? Number(p[2]) : 13;
  // (older files weigh 0 to 99, 50 normal and 75 bold; newer ones as CSS does)
  const w = Number(p[4]), weight = !Number.isFinite(w) || w <= 0 ? 400 : w < 100 ? ({ 12: 200, 25: 300, 50: 400, 57: 500, 63: 600, 75: 700, 81: 800, 87: 900 } as Record<number, number>)[w] ?? 400 : w;
  return `${p[5] === "1" ? "italic " : ""}${weight} ${+px.toFixed(2)}px "${(p[0] || "sans-serif").replace(/["\\]/g, "")}", sans-serif`;
}

/**
 * An animated picture tip (.gih) as the original reads its header: its pictures in up to four dimensions, each with how many it holds
 * (`rank`) and how one is picked at a dab (`sel`): always the first (constant), one after another, by the stroke's direction (angular),
 * by speed, at random, by pressure, or by the pen's tilt.
 */
export interface TipPipe {
  frames: number;
  rank: number[];
  sel: Array<"constant" | "incremental" | "angular" | "velocity" | "random" | "pressure" | "xtilt" | "ytilt">;
}
/** What a dab tells an animated tip, to pick its picture (`DabInput`'s own fields). */
export interface PipeInput {
  pressure: number;
  /** Radians, the stroke's direction in the painting. */
  angle: number;
  /** Degrees, -60 to 60. */
  tiltX: number;
  tiltY: number;
  /** 0 to 1. */
  speed: number;
  index: number;
  random(): number;
}
const pipes = new Map<string, TipPipe>();
/** The name a picture of an animated tip is kept under (its first is the tip's own name). */
const frameName = (name: string, k: number): string => (k === 0 ? name : `${name}\u0000#${k}`);
/** An animated tip's pictures made known: the first under its name, the rest beside it, and how one is picked. */
export function addTipPipe(name: string, pipe: TipPipe, pictures: ReadonlyArray<{ w: number; h: number; a: Float32Array; rgba?: Uint8ClampedArray }>): void {
  pictures.forEach((p, k) => addTipPicture(frameName(name, k), p.w, p.h, p.a, p.rgba));
  if (pictures.length > 1) pipes.set(name, { ...pipe, frames: pictures.length });
  else pipes.delete(name);
}
/**
 * Which picture of an animated tip a dab paints, as the original's pipe brush picks it: each dimension's index from its own way (the
 * direction turned by 135° as GIMP's, pressure rounded, tilt round the middle; one after another and at random every dab), the
 * dimensions together as places of one number, the first the largest, wrapped round the pictures.
 */
export function pipeFrame(p: TipPipe, at: PipeInput): number {
  let count = p.frames, index = 0;
  p.rank.forEach((rank, i) => {
    // (as the original: how many pictures each step of this dimension skips)
    count = rank > 0 ? Math.floor(count / rank) : count;
    const sel = rank > 0 ? p.sel[i] : "constant";
    let k = 0;
    if (sel === "incremental") k = at.index % rank;
    else if (sel === "random") k = Math.min(rank - 1, Math.floor(at.random() * rank));
    else if (sel === "pressure") k = Math.trunc(at.pressure * (rank - 1) + 0.5);
    else if (sel === "angular") {
      const t = at.angle + Math.PI / 2 + Math.PI / 4, two = 2 * Math.PI;
      k = Math.trunc((((t % two) + two) % two) / two * rank);
    } else if (sel === "xtilt" || sel === "ytilt") k = Math.round(((sel === "xtilt" ? at.tiltX : at.tiltY) / 60 / 2) * rank) + Math.trunc(rank / 2);
    else if (sel === "velocity") k = Math.round(Math.min(1, at.speed) * (rank - 1 + 0.5));
    index += count * k;
  });
  return ((index % p.frames) + p.frames) % p.frames;
}

/** The picture a tip paints at its `dab`-th dab of a stroke: a picture tip's own (an animated one's picked by the dab, `at`), a text tip's
 *  text or (pipe) its letter in turn. */
export function tipPictureOf(tip: Tip, dab = 0, at?: PipeInput): TipPicture | undefined {
  if (tip.type === "image") return tipPicture(tipFrame(tip.file, at));
  if (tip.type !== "text") return undefined;
  const letters = [...tip.text], text = tip.pipe && letters.length ? letters[dab % letters.length]! : tip.text;
  const name = `\u0000text\u0000${tip.font}\u0000${text}`;
  const had = pictures.get(name);
  if (had || typeof OffscreenCanvas === "undefined") return had;
  // (drawn as the original draws it: the ink's width, the font's height, at least a pixel)
  const font = cssFont(tip.font), g0 = new OffscreenCanvas(1, 1).getContext("2d")!;
  g0.font = font;
  const m = g0.measureText(text), left = Math.ceil(m.actualBoundingBoxLeft || 0), asc = Math.ceil(m.fontBoundingBoxAscent ?? m.actualBoundingBoxAscent ?? 0);
  const w = Math.max(1, left + Math.ceil(m.actualBoundingBoxRight || 0)), h = Math.max(1, asc + Math.ceil(m.fontBoundingBoxDescent ?? m.actualBoundingBoxDescent ?? 0));
  const g = new OffscreenCanvas(w, h).getContext("2d", { willReadFrequently: true })!;
  g.font = font;
  g.fillStyle = "#000";
  if (text) g.fillText(text, left, asc);
  const px = g.getImageData(0, 0, w, h).data, a = new Float32Array(w * h);
  for (let i = 0; i < a.length; i++) a[i] = px[i * 4 + 3]! / 255;
  addTipPicture(name, w, h, a);
  return pictures.get(name);
}

export const autoTip = (t: Partial<AutoTip> = {}): AutoTip => ({ type: "auto", shape: "circle", edge: "default", ratio: 1, hfade: 1, vfade: 1, spikes: 2, angle: 0, antialias: true, density: 1, randomness: 0, ...t });

/** A tip's picture: how much paint each pixel puts down (0 to 1), with smaller copies for small dabs. */
export interface TipPicture {
  w: number;
  h: number;
  a: Float32Array;
  /** Its own pixels (RGBA, 0 to 255) when it was kept with them, greys too: as the original's, such a tip paints by its Application
   * (its greys can be a lightness map) */
  rgba?: Uint8ClampedArray;
  /** Its pixels are all greys (no colour of its own). */
  grey?: boolean;
  /** The colour each pixel paints (RGB, 0 to 255), in a tip made ready for a stroke by `colourTip`. */
  rgb?: Float32Array;
  smaller?: TipPicture;
}
const pictures = new Map<string, TipPicture>();
/** A tip picture made known by its name (from a brush file or the resource folder), with its RGBA pixels when it has them. */
/**
 * A pixel of greys: its three channels within 2 of each other. A picture of greys read by the browser can come back a step off in a few
 * pixels (its colour handling rounds them); taken as colour, such a tip painted its white as paint, over what was under it.
 */
export const isGreyPixel = (r: number, g: number, b: number): boolean => Math.abs(r - g) <= 2 && Math.abs(r - b) <= 2 && Math.abs(g - b) <= 2;
export function addTipPicture(name: string, w: number, h: number, a: Float32Array, rgba?: Uint8ClampedArray): void {
  let colour = false;
  if (rgba) for (let i = 0; i < rgba.length && !colour; i += 4) colour = !isGreyPixel(rgba[i]!, rgba[i + 1]!, rgba[i + 2]!);
  pictures.set(name, withSmaller(rgba ? { w, h, a, rgba, ...(colour ? {} : { grey: true }) } : { w, h, a }));
}
/** Whether a tip picture has colours of its own. */
export const tipHasColour = (pic: TipPicture | undefined): boolean => !!pic?.rgba && !pic.grey;
/** How a picture tip paints: as it says, or the picture itself when it has colour, else the mask. */
export const tipApplication = (tip: ImageTip, pic: TipPicture): TipApplication => tip.application ?? (tipHasColour(pic) ? "stamp" : "mask");

const grey = (r: number, g: number, b: number): number => (r * 11 + g * 16 + b * 5) >> 5;
/** A colour picture's greys after its brightness and contrast (the original's), 0 to 255. */
export function adjustedGreys(pic: TipPicture, tip: ImageTip): Uint8ClampedArray {
  const px = pic.rgba!, n = pic.w * pic.h, out = new Uint8ClampedArray(n);
  let midX = tip.midPoint ?? 127;
  if (tip.autoMid) {
    let l = 0, al = 0;
    for (let i = 0; i < n; i++) {
      l += Math.round((grey(px[i * 4]!, px[i * 4 + 1]!, px[i * 4 + 2]!) * px[i * 4 + 3]!) / 255);
      al += px[i * 4 + 3]!;
    }
    midX = al ? (255 * l) / al : 0;
  }
  const br = tip.brightness ?? 0, ct = tip.contrast ?? 0;
  const plain = Math.abs(midX - 127) <= 0.1 && br === 0 && ct === 0;
  const midY = br > 0 ? 127 + (255 - 127) * br : 127 * (1 + br);
  let loA = 0, hiA = 0, loB = 0, hiB = 255;
  if (ct !== 1) {
    if (ct > 0) {
      loA = midY / (1 - ct) / midX;
      hiA = (255 - midY) / (1 - ct) / (255 - midX);
    } else {
      loA = (midY * (1 + ct)) / midX;
      hiA = ((255 - midY) * (1 + ct)) / (255 - midX);
    }
    loB = midY - midX * loA;
    hiB = midY - midX * hiA;
  }
  for (let i = 0; i < n; i++) {
    const v = grey(px[i * 4]!, px[i * 4 + 1]!, px[i * 4 + 2]!);
    out[i] = plain ? v : v >= midX ? Math.min(255, Math.round(hiA * v + hiB)) : Math.max(0, Math.round(loA * v + loB));
  }
  return out;
}

/** HSL lightness, and a colour given another lightness with its hue and saturation kept (the original's, clipped into range). */
const lightOf = (r: number, g: number, b: number): number => (Math.max(r, g, b) + Math.min(r, g, b)) / 2;
function withLight(c: [number, number, number], light: number): void {
  const d = light - lightOf(c[0], c[1], c[2]);
  c[0] += d;
  c[1] += d;
  c[2] += d;
  const l = lightOf(c[0], c[1], c[2]), n = Math.min(c[0], c[1], c[2]), x = Math.max(c[0], c[1], c[2]);
  if (n < 0) for (let k = 0; k < 3; k++) c[k] = l + ((c[k]! - l) * l) / (l - n);
  if (x > 1 && x - l > 1e-6) for (let k = 0; k < 3; k++) c[k] = l + ((c[k]! - l) * (1 - l)) / (x - l);
}
/** A colour (0 to 1) made lighter or darker by a grey `m` (0 to 1), as the original's lightness curve: through black, the colour's own
 *  lightness at middle grey, and white. */
export function lightnessBy(c: [number, number, number], m: number): void {
  const lb = 4 * lightOf(c[0], c[1], c[2]) - 1;
  withLight(c, Math.max(0, Math.min(1, (1 - lb) * m * m + lb * m)));
}

/**
 * A colour picture tip made ready for a stroke: how much each pixel paints and its colour, by the tip's way of painting (the picture
 * itself; the paint colour at the lightness of its greys; or its greys through the gradient). A mask tip is its greys as coverage.
 */
export function colourTip(pic: TipPicture, tip: ImageTip, paint: readonly [number, number, number], gradient: ((t: number) => readonly [number, number, number, number] | null) | null, strength = 1): TipPicture {
  const mode = tipApplication(tip, pic), px = pic.rgba!, n = pic.w * pic.h, a = new Float32Array(n);
  const g = mode === "stamp" ? null : adjustedGreys(pic, tip);
  if (mode === "mask") {
    for (let i = 0; i < n; i++) a[i] = (1 - g![i]! / 255) * (px[i * 4 + 3]! / 255);
    return withSmaller({ w: pic.w, h: pic.h, a });
  }
  const rgb = new Float32Array(n * 3), c: [number, number, number] = [0, 0, 0];
  for (let i = 0; i < n; i++) {
    let al = px[i * 4 + 3]! / 255;
    if (mode === "stamp") {
      c[0] = px[i * 4]!; c[1] = px[i * 4 + 1]!; c[2] = px[i * 4 + 2]!;
    } else if (mode === "lightness") {
      c[0] = paint[0] / 255; c[1] = paint[1] / 255; c[2] = paint[2] / 255;
      // (Lightness Strength, as the original's: the grey pulled toward the middle before it lights or darkens the paint)
      lightnessBy(c, (g![i]! / 255 - 0.5) * strength + 0.5);
      c[0] *= 255; c[1] *= 255; c[2] *= 255;
    } else {
      const gc = gradient?.(g![i]! / 255) ?? [255, 0, 0, 255];
      c[0] = gc[0]; c[1] = gc[1]; c[2] = gc[2];
      al *= gc[3] / 255;
    }
    a[i] = al;
    rgb[i * 3] = c[0]; rgb[i * 3 + 1] = c[1]; rgb[i * 3 + 2] = c[2];
  }
  return withSmaller({ w: pic.w, h: pic.h, a, rgb });
}
export const tipPicture = (name: string): TipPicture | undefined => pictures.get(name);
/** The name of the picture a picture tip paints at a dab: an animated tip's picked one, any other tip's own. */
export const tipFrame = (name: string, at?: PipeInput): string => {
  const p = at && pipes.get(name);
  return p ? frameName(name, pipeFrame(p, at)) : name;
};
export const hasTipPicture = (name: string): boolean => pictures.has(name);
/** Every tip picture made known (the resource folder's and its bundles'), by name. */
export const tipPictureNames = (): string[] => [...pictures.keys()].filter((n) => !/\u0000#\d+$/.test(n)).sort((a, b) => a.localeCompare(b));
function withSmaller(p: TipPicture): TipPicture {
  if (p.w < 4 || p.h < 4) return p;
  const w = Math.max(1, p.w >> 1), h = Math.max(1, p.h >> 1), a = new Float32Array(w * h), rgb = p.rgb ? new Float32Array(w * h * 3) : undefined;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = y * 2 * p.w + x * 2, q = [i, i + 1, i + p.w, i + p.w + 1] as const;
      a[y * w + x] = (p.a[q[0]]! + p.a[q[1]]! + p.a[q[2]]! + p.a[q[3]]!) / 4;
      if (rgb) {
        // (colours weighed by how much each pixel paints, so a clear pixel's colour does not bleed in)
        const sum = q.reduce((t, j) => t + p.a[j]!, 0), wt = (j: number): number => (sum > 0 ? p.a[j]! / sum : 0.25);
        for (let k = 0; k < 3; k++) rgb[(y * w + x) * 3 + k] = q.reduce((t, j) => t + p.rgb![j * 3 + k]! * wt(j), 0);
      }
    }
  p.smaller = withSmaller(rgb ? { w, h, a, rgb } : { w, h, a });
  return p;
}

/** The error function (within 1.5e-7). */
export function erf(x: number): number {
  const sign = x < 0 ? -1 : 1, a = Math.abs(x), t = 1 / (1 + 0.3275911 * a);
  return sign * (1 - ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-a * a));
}

/** A dab's shape ready to read: coverage (0 to 1) at (x, y) px from its centre, in its own axes, and how far it reaches. */
export interface Shape {
  at(x: number, y: number): number;
  /** The colour (RGB, 0 to 255) at the same place, for a tip that paints colours of its own (a colour picture). */
  colourAt?(x: number, y: number): readonly [number, number, number];
  /** Half its width and height, in px. */
  readonly hw: number;
  readonly hh: number;
  /** Small dabs are read at several points in each pixel. */
  readonly samples: number;
  /** The same every way round (a turn changes nothing). */
  readonly round?: boolean;
  /** Its compiled loop (`native-dab.ts`), which reads the same values as `at` a box at a time; left out, `at` is read. */
  readonly native?: NativeTip;
}

const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);
const softCache = new WeakMap<Curve, Map<string, Float32Array>>();
/** The soft edge's curve, its middle points scaled by `softness`, read at `n` steps (as brush files read it). */
function softSamples(curve: Curve, softness: number, n: number): Float32Array {
  let byKey = softCache.get(curve);
  if (!byKey) softCache.set(curve, (byKey = new Map()));
  const key = `${softness.toFixed(3)}|${n}`, had = byKey.get(key);
  if (had) return had;
  let pts = curve.map((p) => [p[0], p[1]] as [number, number]);
  if (pts.length === 2) pts = [pts[0]!, [(pts[0]![0] + pts[1]![0]) / 2, clamp01(((pts[0]![1] + pts[1]![1]) / 2) * softness)], pts[1]!];
  else for (let i = 1; i < pts.length - 1; i++) pts[i]![1] = clamp01(pts[i]![1] * softness);
  const f = spline(pts), out = new Float32Array(n);
  for (let i = 0; i < n; i++) out[i] = clamp01(f(i / (n - 1)));
  if (byKey.size > 32) byKey.delete(byKey.keys().next().value!);
  byKey.set(key, out);
  return out;
}

/**
 * An automatic tip `width` px across at this dab (its height `width × ratio`), with the softness the brush gives this dab (1 as set,
 * less harder for the default edge and lighter in the middle of the soft one).
 */
export function autoShape(t: AutoTip, width: number, ratio: number, softness = 1): Shape {
  const w = Math.max(0, width), h = Math.max(0, width * ratio);
  const empty = ratio <= 0 || w <= 0, hw = w / 2, hh = h / 2;
  const samples = w < 1 || h < 1 ? 6 : t.antialias && (w < 10 || h < 10) ? 3 : 1;
  // spikes: the point turned back into the first spike's sector
  const spikes = Math.max(2, Math.round(t.spikes)), sector = Math.PI / spikes, cs = Math.cos((-2 * Math.PI) / spikes), ss = Math.sin((-2 * Math.PI) / spikes);
  const fold = spikes > 2;
  let value: (xr: number, yr: number) => number;
  let native: NativeTip | undefined;
  if (empty) value = () => 0;
  else if (t.edge === "default" && t.shape === "circle") {
    const xc = 2 / w, yc = 2 / h, soft = 1 / Math.max(0.01, softness);
    const fx = (t.hfade === 0 ? 1 : 2 / (t.hfade * w)) * soft, fy = (t.vfade === 0 ? 1 : 2 / (t.vfade * h)) * soft;
    const aa = t.antialias ? 1 : 0;
    native = { kind: 1, p: [xc, yc, fx, fy, aa] };
    value = (xr, yr) => {
      const n = (xr * xc) ** 2 + (yr * yc) ** 2;
      if (n > 1) return 0;
      const ax = Math.abs(xr) + aa, ay = Math.abs(yr) + aa, nf = (ax * fx) ** 2 + (ay * fy) ** 2;
      if (nf < 1) return 1;
      return 1 - (n * (nf - 1)) / (nf - n);
    };
  } else if (t.edge === "default") {
    const xc = 2 / w, yc = 2 / h, soft = 1 / Math.max(0.01, softness);
    const fx = (t.hfade === 0 ? 1 : 2 / (t.hfade * w)) * soft, fy = (t.vfade === 0 ? 1 : 2 / (t.vfade * h)) * soft;
    const aa = t.antialias ? 1 : 0;
    native = { kind: 2, p: [xc, yc, fx, fy, aa] };
    value = (xr, yr) => {
      let ax = Math.abs(xr), ay = Math.abs(yr);
      const nx = ax * xc, ny = ay * yc;
      if (nx > 1 || ny > 1) return 0;
      ax += aa;
      ay += aa;
      const fxr = ax * fx, fyr = ay * fy, fxn = (nx * (fxr - 1)) / (fxr - nx), fyn = (ny * (fyr - 1)) / (fyr - ny);
      let r = 0;
      if (fxr > 1) r = fxn;
      if (fxn < fyn && fyr > 1) r = fyn;
      return 1 - clamp01(r);
    };
  } else if (t.edge === "gauss" && t.shape === "circle") {
    let fade = 1 - (t.hfade + t.vfade) / 2;
    if (fade <= 0) fade = 1e-6;
    else if (fade >= 1) fade = 1 - 1e-6;
    const centre = (2.5 * (6761 * fade - 10000)) / (Math.SQRT2 * 6761 * fade), alpha = 1 / (2 * erf(centre));
    const dist = (Math.SQRT2 * 12500) / ((6761 * fade * w) / 2), yc = 1 / ratio;
    const base = (d: number): number => clamp01(alpha * (erf(d * dist + centre) - erf(d * dist - centre)));
    // (the bell read from a table by distance; the last pixel fades to nothing. A small tip's table is finer: its bell can drop from
    // full to nothing within a pixel (a 1 px Pixel Art tip), which the original works out exactly at each pixel)
    const steps = Math.max(8, Math.min(512, Math.ceil(256 / Math.max(hw, 1e-3)))), n = Math.ceil(hw * steps) + 2, lut = new Float32Array(n);
    for (let i = 0; i < n; i++) lut[i] = base(i / steps);
    const start = Math.max(0, hw - 1), startValue = 1 - base(start), coeff = (1 - startValue) / Math.max(1e-6, hw - start);
    native = { kind: 3, p: [hw, yc, steps, n, start, startValue, coeff, t.antialias ? 1 : 0], table: lut };
    value = (xr, yr) => {
      const d = Math.sqrt(xr * xr + (yr * yc) ** 2);
      if (d > hw) return 0;
      if (t.antialias && d > start) return 1 - clamp01(startValue + (d - start) * coeff);
      const f = d * steps, i = f | 0;
      return i + 1 < n ? lut[i]! + (lut[i + 1]! - lut[i]!) * (f - i) : 0;
    };
  } else if (t.edge === "gauss") {
    const xfade = (1 - t.hfade / 2) * w * 0.1, yfade = (1 - t.vfade / 2) * h * 0.1;
    const kx = 1 / (Math.SQRT2 * xfade), ky = 1 / (Math.SQRT2 * yfade), hwx = w * 0.5 - 2.5 * xfade, hhy = h * 0.5 - 2.5 * yfade;
    const af = 1 / (4 * erf(hwx * kx) * erf(hhy * ky)) || 0;
    const base = (x: number, y: number): number => clamp01(af * (erf((hwx + x) * kx) + erf((hwx - x) * kx)) * (erf((hhy + y) * ky) + erf((hhy - y) * ky)));
    value = (xr, yr) => edge2d(xr, yr, hw, hh, t.antialias, base);
  } else if (t.shape === "circle") {
    const xc = 2 / w, yc = 2 / h, res = Math.max(2, Math.round(Math.max(w, h) * 2));
    const data = softSamples(t.softCurve ?? DEFAULT_SOFT, softness, res + 2);
    const base = (d: number): number => {
      const f = d * res, i = Math.min(res, f | 0);
      return (1 - (f - i)) * data[i]! + (f - i) * data[i + 1]!;
    };
    // (read by the square of the distance, as such tips are)
    const fxs = Math.max(0, (1 / xc - 1) * xc), fys = Math.max(0, (1 / yc - 1) * yc), start = (0.5 * (fxs + fys)) ** 2;
    const startValue = base(start), coeff = (startValue) / Math.max(1e-6, 1 - start);
    native = { kind: 4, p: [xc, yc, res, start, startValue, coeff, t.antialias ? 1 : 0], table: data };
    value = (xr, yr) => {
      const d = (xr * xc) ** 2 + (yr * yc) ** 2;
      if (d > 1) return 0;
      if (t.antialias && d > start) return clamp01(startValue - (d - start) * coeff);
      return clamp01(base(d));
    };
  } else {
    const res = Math.max(2, Math.round(Math.max(w, h) * 2)), data = softSamples(t.softCurve ?? DEFAULT_SOFT, softness, res + 1);
    const xc = 1 / hw, yc = 1 / hh;
    const base = (x: number, y: number): number => {
      const s = Math.round(Math.abs(x) * xc * res), u = Math.round(Math.abs(y) * yc * res);
      if (s > res || u > res) return 0;
      return clamp01(data[s]! * (1 - data[res - s]!) * data[u]! * (1 - data[res - u]!));
    };
    native = { kind: 5, p: [hw, hh, xc, yc, res, t.antialias ? 1 : 0], table: data };
    value = (xr, yr) => edge2d(xr, yr, hw, hh, t.antialias, base);
  }
  const at = fold
    ? (x: number, y: number): number => {
        let xr = x, yr = Math.abs(y), a = Math.atan2(yr, xr);
        while (a > sector) {
          const sx = xr, sy = yr;
          xr = cs * sx - ss * sy;
          yr = ss * sx + cs * sy;
          a -= 2 * sector;
        }
        return value(xr, yr);
      }
    : value; // (every edge above reads y by its size alone, so it needs no turning to y ≥ 0)
  // (spikes reach as far as the width in every direction)
  const reachY = fold ? hw : hh;
  const round = t.shape === "circle" && !fold && Math.abs(w - h) < 1e-9;
  return native && !fold ? { at, native, hw: hw + 1, hh: reachY + 1, samples, round } : { at, hw: hw + 1, hh: reachY + 1, samples, round };
}
const DEFAULT_SOFT: Curve = [[0, 1], [1, 0]];

/** A rectangle's last pixel on each side fading to nothing. */
function edge2d(x: number, y: number, hw: number, hh: number, aa: boolean, base: (x: number, y: number) => number): number {
  x = Math.abs(x);
  y = Math.abs(y);
  if (x > hw || y > hh) return 0;
  if (!aa) return base(x, y);
  const xs = hw - 1, ys = hh - 1;
  if (x > xs || y > ys) {
    let v = 1 - base(x, y);
    if (x > xs) v += (1 - v) * (x - xs);
    if (y > ys && v < 1) v += (1 - v) * (y - ys);
    return 1 - clamp01(v);
  }
  return base(x, y);
}

/** A picture tip `scale` × its size, its height also × `ratio` (as the original's: squashed, then turned): its pixels read smoothly
 *  between them (from a smaller copy when it is much smaller). */
export function pictureShape(p: TipPicture, scale: number, ratio = 1): Shape {
  let pic = p, s = scale;
  while (pic.smaller && s * 2 <= 1) {
    pic = pic.smaller;
    s *= 2;
  }
  const r = Math.max(1e-3, ratio), w = p.w * scale, h = p.h * scale * r, k = 1 / s, ky = r === 1 ? k : 1 / (s * r), pw = pic.w, ph = pic.h, a = pic.a;
  const px = (ix: number, iy: number): number => (ix < 0 || iy < 0 || ix >= pw || iy >= ph ? 0 : a[iy * pw + ix]!);
  const at = (x: number, y: number): number => {
    const u = (x + w / 2) * k - 0.5, v = (y + h / 2) * ky - 0.5;
    if (u < -1 || v < -1 || u > pw || v > ph) return 0;
    const i = Math.floor(u), j = Math.floor(v), fu = u - i, fv = v - j;
    return (px(i, j) * (1 - fu) + px(i + 1, j) * fu) * (1 - fv) + (px(i, j + 1) * (1 - fu) + px(i + 1, j + 1) * fu) * fv;
  };
  const rgb = pic.rgb, native: NativeTip = rgb ? { kind: 6, p: [w / 2, h / 2, k, ky, pw, ph], table: a, rgb } : { kind: 6, p: [w / 2, h / 2, k, ky, pw, ph], table: a };
  if (!rgb) return { at, native, hw: w / 2 + 1, hh: h / 2 + 1, samples: 1 };
  const out: [number, number, number] = [0, 0, 0];
  const colourAt = (x: number, y: number): readonly [number, number, number] => {
    const i = Math.max(0, Math.min(pw - 1, Math.floor((x + w / 2) * k))), j = Math.max(0, Math.min(ph - 1, Math.floor((y + h / 2) * ky))), o = (j * pw + i) * 3;
    out[0] = rgb[o]!; out[1] = rgb[o + 1]!; out[2] = rgb[o + 2]!;
    return out;
  };
  return { at, colourAt, native, hw: w / 2 + 1, hh: h / 2 + 1, samples: 1 };
}

/** How much paint a picture's pixel puts down: dark and opaque is all of it. */
export const pictureCoverage = (r: number, g: number, b: number, a: number): number => (1 - (r * 11 + g * 16 + b * 5) / 32 / 255) * (a / 255);
