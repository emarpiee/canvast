/**
 * Pattern generators: the code that paints a pattern into a box from a few settings, as the original's generators do. Halftone uses them
 * for its screens, and fill layers can use the same ones. A generator is its id and name (as the original's), its settings as rows (keys
 * as the original's configuration names them), and `fill`, which paints the box in painting coordinates.
 *
 * Built: Color (a flat colour), Gradient (a gradient resource painted by canvast's gradient painter, every shape, repeat and position
 * option), Multigrid (the original's de Bruijn rhomb tiling, its rhombs filled with anti-aliased edges, its colours from a gradient and its
 * connector lines), Pattern (a pattern of the Patterns panel repeated, sized, sheared, turned and moved, sampled as the original samples
 * it), Screentone (dots or lines screens, every pattern, shape, interpolation, equalization, size and alignment option), Simplex Noise (the
 * original's 4D OpenSimplex noise, the same value for the same seed and place). SeExpr (a scripting language) is another build's: its
 * place in the list is marked below.
 */
import type { PaintSetting } from "./tool-options";
import { type FilterImage, type FilterValues, type FilterWidget, bool, clamp, f2i, num, rgbOf, str, toU8 } from "./filter-kit";
import { colourAt, type Gradient, type GradientShape, type GradientRepeat, paintGradient } from "./gradient";
import { LIN, RGB_XYZ } from "./lab";

/** What a generator paints into. */
export interface GeneratorIO {
  /** The box's pixels (RGBA, not premultiplied, 8 bits), `w` × `h`; the generator writes every pixel. */
  out: Uint8ClampedArray;
  w: number;
  h: number;
  /** Where the box is in the painting, and the painting's size (Simplex Noise scales to it). */
  x0: number;
  y0: number;
  width: number;
  height: number;
  /** The settings; each key is read as `p` + its row's key (Halftone keeps one generator per channel under its own prefix). */
  v: FilterValues;
  p?: string;
  /** Paint into a grey-and-alpha target (r = g = b = the grey), as the original's Halftone runs its generators in 8-bit grey. */
  gray?: boolean;
  /** The resources its widgets picked (a gradient, a pattern's pixels), by `p` + the widget's key (missing: none picked or not read yet). */
  res?: Record<string, unknown>;
}

export interface GeneratorDef {
  /** The original's id and name (its generator list shows the name). */
  id: string;
  /** False: what it paints over a box depends on the whole box (a gradient across it): never cut in bands (`filter-band.ts`). */
  bands?: false;
  name: string;
  rows: readonly PaintSetting[];
  /** Values that no row shows (a seed, the ticks of linked pairs). */
  hidden?: FilterValues;
  /** Pairs kept equal by a chain button (its tick in `key`). */
  links?: readonly { key: string; a: string; b: string }[];
  /** Resources picked in the window (a gradient, a pattern), keys as its rows'. */
  widgets?: readonly Extract<FilterWidget, { kind: "gradient" | "pattern" }>[];
  fill(io: GeneratorIO): void;
}

// ———————————————————————————————————————— shared maths ————————————————————————————————————————

/** Rounding as the original's toolkit rounds a number (halves away from zero). */
const qRound = (d: number): number => (d >= 0 ? Math.trunc(d + 0.5) : Math.trunc(d - 0.5));
/** Rounding of the C library (halves away from zero), kept as a float. */
const stdRound = (d: number): number => (d < 0 ? -Math.round(-d) : Math.round(d));
/** Rounding to even, as the vector unit rounds floats to whole numbers. */
const rintEven = (x: number): number => {
  const r = Math.round(x);
  return r - x === 0.5 && r % 2 !== 0 ? r - 1 : r;
};
const fuzzyEq = (a: number, b: number): boolean => Math.abs(a - b) * 1e12 <= Math.min(Math.abs(a), Math.abs(b));
const fuzzyNull = (d: number): boolean => Math.abs(d) <= 1e-12;
const f32 = Math.fround;

/** An sRGB colour in the original's 8-bit grey (its default grey profile: the colour's luminance through the sRGB tone curve). */
export function grayOf(r: number, g: number, b: number): number {
  const y = RGB_XYZ[1][0] * LIN[r]! + RGB_XYZ[1][1] * LIN[g]! + RGB_XYZ[1][2] * LIN[b]!;
  return toU8(y <= 0.0031308 ? y * 12.92 : 1.055 * y ** (1 / 2.4) - 0.055);
}

// 8-bit integer maths as the original does it.
const mul8 = (a: number, b: number): number => {
  const c = a * b + 0x80;
  return ((c >> 8) + c) >> 8;
};
const mul8x3 = (a: number, b: number, c: number): number => {
  const t = a * b * c + 0x7f5b;
  return ((t >> 7) + t) >>> 16;
};
const div8 = (a: number, b: number): number => Math.trunc((a * 255 + (b >> 1)) / b);
const blend8 = (a: number, b: number, alpha: number): number => {
  let c = (a - b) * alpha + 0x80;
  c = ((c >> 8) + c) >> 8;
  return (c + b) & 255;
};

/**
 * The foreground laid over the background through a mask (0 to 255), for every mask value: 4 bytes each. `gray`: the original's 8-bit
 * grey "over" (integer maths); otherwise its 8-bit RGBA "over" (float maths, rounded to even).
 */
export function overTable(fg: readonly number[], fgA: number, bg: readonly number[], bgA: number, gray: boolean): Uint8Array {
  const t = new Uint8Array(256 * 4);
  for (let m = 0; m < 256; m++) {
    const o = m * 4;
    t[o] = bg[0]!;
    t[o + 1] = bg[1]!;
    t[o + 2] = bg[2]!;
    t[o + 3] = bgA;
    if (gray) {
      const sA = mul8x3(m, fgA, 255);
      if (sA === 0) continue;
      let blend: number;
      if (bgA === 255) blend = sA;
      else if (bgA === 0) {
        t[o + 3] = sA;
        blend = 255;
      } else {
        const nA = bgA + mul8(255 - bgA, sA);
        t[o + 3] = nA;
        blend = div8(sA, nA);
      }
      for (let c = 0; c < 3; c++) t[o + c] = blend === 255 ? fg[c]! : blend8(fg[c]!, bg[c]!, blend);
    } else {
      const rec = f32(1 / 255), sA = f32(fgA * f32(m * rec));
      if (sA === 0) continue;
      let blend: number, nA: number;
      if (bgA === 255) {
        nA = 255;
        blend = f32(sA * rec);
      } else if (bgA === 0) {
        nA = sA;
        blend = 1;
      } else {
        nA = f32(bgA + f32(f32((255 - bgA) * sA) * rec));
        blend = f32(sA / nA); // shortcut: the original divides with the processor's quick reciprocal (12 bits), here an exact division
      }
      for (let c = 0; c < 3; c++) t[o + c] = blend === 1 ? fg[c]! : rintEven(f32(f32(blend * (fg[c]! - bg[c]!)) + bg[c]!)) & 255;
      t[o + 3] = rintEven(nA);
    }
  }
  return t;
}

/** A colour row's value as the generator paints it: sRGB, or its grey three times. */
function colourOf(hex: string, gray: boolean): number[] {
  const [r, g, b] = rgbOf(hex);
  if (!gray) return [r, g, b];
  const y = grayOf(r, g, b);
  return [y, y, y];
}

// ————————————————————————————————— 2D affine maps, as the original's toolkit composes them —————————————————————————————————
// [m11, m12, m21, m22, dx, dy]: x' = m11 x + m21 y + dx, y' = m12 x + m22 y + dy. Each step is applied before the map so far.

type Aff = Float64Array;
const ident = (): Aff => Float64Array.of(1, 0, 0, 1, 0, 0);
function translate(t: Aff, dx: number, dy: number): void {
  t[4] = t[4]! + (dx * t[0]! + dy * t[2]!);
  t[5] = t[5]! + (dy * t[3]! + dx * t[1]!);
}
function scale(t: Aff, sx: number, sy: number): void {
  t[0] = t[0]! * sx;
  t[1] = t[1]! * sx;
  t[2] = t[2]! * sy;
  t[3] = t[3]! * sy;
}
function shear(t: Aff, sh: number, sv: number): void {
  const a = sv * t[2]!, b = sv * t[3]!, c = sh * t[0]!, d = sh * t[1]!;
  t[0] = t[0]! + a;
  t[1] = t[1]! + b;
  t[2] = t[2]! + c;
  t[3] = t[3]! + d;
}
function rotate(t: Aff, deg: number): void {
  if (deg === 0) return;
  let s: number, c: number;
  if (deg === 90 || deg === -270) (s = 1), (c = 0);
  else if (deg === 270 || deg === -90) (s = -1), (c = 0);
  else if (deg === 180) (s = 0), (c = -1);
  else {
    const r = deg * (Math.PI / 180);
    s = Math.sin(r);
    c = Math.cos(r);
  }
  const m11 = c * t[0]! + s * t[2]!, m12 = c * t[1]! + s * t[3]!, m21 = -s * t[0]! + c * t[2]!, m22 = -s * t[1]! + c * t[3]!;
  t[0] = m11;
  t[1] = m12;
  t[2] = m21;
  t[3] = m22;
}
function inverse(t: Aff): Aff {
  const [m11, m12, m21, m22, dx, dy] = t as unknown as [number, number, number, number, number, number];
  if (m12 === 0 && m21 === 0) {
    const a = 1 / m11, d = 1 / m22;
    return Float64Array.of(a, 0, 0, d, -dx * a, -dy * d);
  }
  const r = 1 / (m11 * m22 - m21 * m12);
  return Float64Array.of(m22 * r, -m12 * r, -m21 * r, m11 * r, (m21 * dy - m22 * dx) * r, (m12 * dx - m11 * dy) * r);
}
/** The map taking the parallelogram (0, a, a + b, b) to the unit square. */
const quadToSquare = (ax: number, ay: number, bx: number, by: number): Aff => inverse(Float64Array.of(ax, ay, bx, by, 0, 0));
let MX = 0, MY = 0;
function map(t: Aff, x: number, y: number): void {
  MX = t[0]! * x + t[2]! * y + t[4]!;
  MY = t[1]! * x + t[3]! * y + t[5]!;
}

// ————————————————————————————————————————— Screentone —————————————————————————————————————————
// The original's screentone: a "spot function" over a grid of cells (dots or lines), scaled, sheared, turned and moved, then cut by
// brightness and contrast into a mask that lays the foreground over the background. With template-based equalization it first builds a
// "template" (a macrocell of whole pixels, each given a rank so every grey level lights the same number of pixels).

type Spot = (x: number, y: number) => number;
const SQ2 = Math.SQRT2, PI = Math.PI;
const sn = (x: number): number => {
  const c = Math.cos(x * PI);
  return c * c;
};
const tri = (x: number): number => 1 - 2 * Math.abs(x - Math.floor(x + 0.5));
const SAW_UP = 1 / 0.9, SAW_DOWN = -1 / (1 - 0.9);
const saw = (x: number): number => {
  x = x - Math.floor(x);
  return (x < 0.9 ? SAW_UP * x : SAW_DOWN * (x - 1)) * 0.5;
};
const roundLin: Spot = (x, y) => {
  x = tri(x);
  y = tri(y);
  return Math.sqrt(x * x + y * y) / SQ2;
};
const roundLinEq: Spot = (x, y) => {
  const z = roundLin(x, y), zo = z / SQ2, zo2 = zo * zo;
  return z <= SQ2 / 2 ? PI * zo2 : PI * zo2 - 4 * (zo2 * Math.acos(SQ2 / (2 * z)) - 0.5 * Math.sqrt(zo2 - 0.25));
};
const roundSin: Spot = (x, y) => (sn(x) + sn(y)) / 2;
const roundSinEq: Spot = (x, y) => {
  const z = roundSin(x, y);
  return z <= 0.5 ? SQ2 / 2 - Math.sqrt(-(z - 0.5469) / 1.0938) : 1 - SQ2 / 2 + Math.sqrt((z - (1 - 0.5469)) / 1.0938);
};
const ellLin: Spot = (x, y) => {
  x = tri(x);
  y = tri(y) * 1.25;
  return Math.sqrt(x * x + y * y) * 0.625;
};
const ellLinEq: Spot = (x, y) => {
  const z = ellLin(x, y), a = z / 1.25, b = 0.8 * a;
  let r = PI * a * b;
  if (z > 0.625) {
    const a2 = a * a;
    r -= 2 * (a2 * Math.acos(0.625 / z) - 0.5 * Math.sqrt(a2 - 0.25)) * 0.8;
  }
  if (z > 0.78125) {
    const b2 = b * b;
    r -= (2 * (b2 * Math.acos(0.625 / (0.8 * z)) - 0.5 * Math.sqrt(b2 - 0.25))) / 0.8;
  }
  return r;
};
const ellSin: Spot = (x, y) => sn(x) * 0.4 + sn(y) * 0.6;
const ellSinEq: Spot = (x, y) => {
  const z = ellSin(x, y), z2 = z * z, z3 = z * z2;
  if (z <= 0.3) return 0.8795 * z3 + 0.1825 * z2 + 0.6649 * z + 0.0008;
  if (z <= 0.4) return 32.0507 * z3 - 30.3781 * z2 + 10.6756 * z - 1.0937;
  if (z <= 0.5) return 27.8089 * z3 - 39.4726 * z2 + 19.8992 * z - 3.0553;
  if (z <= 0.6) return 35.149 * z3 - 55.681 * z2 + 30.6244 * z - 5.2839;
  if (z <= 0.7) return 24.321 * z3 - 50.1381 * z2 + 35.6452 * z - 7.9322;
  return 0.7457 * z3 - 2.4792 * z2 + 3.3748 * z - 0.6402;
};
const ELL_RX = 0.4 / SQ2, ELL_RY = 0.6 / SQ2;
const ellLinLegacy: Spot = (x, y) => {
  x = tri(x) * ELL_RX;
  y = tri(y) * ELL_RY;
  return Math.sqrt(x * x + y * y) * SQ2;
};
const diamond: Spot = (x, y) => (tri(x) + tri(y)) / 2;
const diamondEq: Spot = (x, y) => {
  const z = diamond(x, y);
  return z <= 0.5 ? 2 * z * z : -2 * z * z + 4 * z - 1;
};
const square: Spot = (x, y) => Math.max(tri(x), tri(y));
const squareEq: Spot = (x, y) => {
  const z = square(x, y);
  return z * z;
};
/** The lines' wave along x (straight, sine, triangle, sawtooth, curtains), then the profile across them (linear or sinusoidal). */
const WAVES: ReadonlyArray<(x: number) => number> = [
  () => 0,
  sn,
  tri,
  saw,
  (x) => {
    x = tri(x);
    return x * x;
  },
];
const lineSpot = (shape: number, sinusoidal: boolean): Spot | null => {
  const wave = WAVES[shape];
  if (!wave) return null;
  if (shape === 0) return sinusoidal ? (_x, y) => sn(y) : (_x, y) => tri(y);
  return sinusoidal ? (x, y) => sn(y + wave(x)) : (x, y) => tri(y + wave(x));
};

/** The spot function for a pattern, shape and interpolation (equalized: the function-based equalization's), as the original picks them. */
function spotOf(pattern: number, shape: number, interp: number, eq: boolean): Spot | null {
  if (pattern === 0) {
    if (shape === 2) return eq ? diamondEq : diamond;
    if (shape === 3) return eq ? squareEq : square;
    if (interp !== 0 && interp !== 1) return null;
    const sinus = interp === 1;
    if (shape === 0) return sinus ? (eq ? roundSinEq : roundSin) : eq ? roundLinEq : roundLin;
    // the legacy ellipse has no equalized forms, and its sinusoidal form is the new ellipse's
    if (shape === 1) return sinus ? ellSin : ellLinLegacy;
    if (shape === 4) return sinus ? (eq ? ellSinEq : ellSin) : eq ? ellLinEq : ellLin;
    return null;
  }
  if (pattern === 1) {
    if (interp !== 0 && interp !== 1) return null;
    return lineSpot(shape, interp === 1 && !eq); // the lines' equalized forms are the linear ones
  }
  return null;
}

interface ScreenCfg {
  pattern: number;
  shape: number;
  interp: number;
  eqMode: number;
  sizeX: number;
  sizeY: number;
  posX: number;
  posY: number;
  shearX: number;
  shearY: number;
  rot: number;
  align: boolean;
  alignX: number;
  alignY: number;
}

function screenCfg(v: FilterValues, p: string): ScreenCfg {
  const n = (k: string): number => num(v, p + k);
  const pattern = Math.trunc(n("pattern"));
  let sizeX: number, sizeY: number;
  if (Math.trunc(n("size_mode")) === 1) {
    sizeX = n("size_x");
    sizeY = bool(v, p + "keep_size_square") ? sizeX : n("size_y");
  } else {
    const res = n("resolution"), fx = n("frequency_x"), fy = bool(v, p + "constrain_frequency") ? fx : n("frequency_y");
    sizeX = Math.max(1, res / fx);
    sizeY = Math.max(1, res / fy);
  }
  return {
    pattern,
    shape: Math.trunc(n(pattern === 1 ? "shape_lines" : "shape")),
    interp: Math.trunc(n("interpolation")),
    eqMode: Math.trunc(n("equalization_mode")),
    sizeX,
    sizeY,
    posX: n("position_x"),
    posY: n("position_y"),
    shearX: n("shear_x"),
    shearY: n("shear_y"),
    rot: n("rotation"),
    align: bool(v, p + "align_to_pixel_grid"),
    alignX: Math.trunc(n("align_to_pixel_grid_x")),
    alignY: Math.trunc(n("align_to_pixel_grid_y")),
  };
}

const sqd = (ax: number, ay: number, bx: number, by: number): number => (ax - bx) * (ax - bx) + (ay - by) * (ay - by);
/**
 * The two cell sides (screen to image, rounded to whole pixels), moved apart when rounding made them point the same way, as the original:
 * the side further from its exact place moves one pixel to its nearest free neighbour.
 */
function alignedSides(s2i: Aff, ax: number, ay: number): [number, number, number, number] {
  map(s2i, ax, 0);
  const u1x = MX, u1y = MY;
  map(s2i, 0, ay);
  const u2x = MX, u2y = MY;
  const v = [qRound(u1x), qRound(u1y), qRound(u2x), qRound(u2y)] as [number, number, number, number];
  if (fuzzyEq(v[1] * v[2], v[3] * v[0]) && !fuzzyNull(v[0] * v[2] + v[1] * v[3])) {
    const first = sqd(u1x, u1y, v[0], v[1]) > sqd(u2x, u2y, v[2], v[3]), ux = first ? u1x : u2x, uy = first ? u1y : u2y, i = first ? 0 : 2;
    const moves = [[0, -1], [1, 0], [0, 1], [-1, 0]] as const;
    let best = 0, bestD = Infinity;
    for (let k = 0; k < 4; k++) {
      const d = sqd(ux, uy, v[i]! + moves[k]![0], v[i + 1]! + moves[k]![1]);
      if (d < bestD) (bestD = d), (best = k);
    }
    v[i] = v[i]! + moves[best]![0];
    v[i + 1] = v[i + 1]! + moves[best]![1];
  }
  return v;
}

/** The map from image to screen for the function-based samplers. */
function functionMap(c: ScreenCfg): Aff {
  if (c.align) {
    const s2i = ident();
    rotate(s2i, -c.rot);
    scale(s2i, c.sizeX, c.sizeY);
    shear(s2i, -c.shearX, -c.shearY);
    const [v1x, v1y, v2x, v2y] = alignedSides(s2i, c.alignX, c.alignY);
    const t = quadToSquare(v1x / c.alignX, v1y / c.alignX, v2x / c.alignY, v2y / c.alignY);
    translate(t, qRound(c.posX), qRound(c.posY));
    return t;
  }
  const t = ident();
  shear(t, c.shearX, c.shearY);
  scale(t, fuzzyNull(c.sizeX) ? 0 : 1 / c.sizeX, fuzzyNull(c.sizeY) ? 0 : 1 / c.sizeY);
  rotate(t, c.rot);
  translate(t, c.posX, c.posY);
  return t;
}

/** The order in which the cells of a macrocell light up: each next cell the furthest (wrapping round) from those already lit. */
export function cellOrder(cols: number, rows: number): number[] {
  const n = cols * rows;
  if (n === 1) return [0];
  const done = [0], free: number[] = [];
  for (let i = 1; i < n; i++) free.push(i);
  while (free.length) {
    let best = 0, bestMin = -1, bestAvg = -1;
    for (let i = 0; i < free.length; i++) {
      const ay = Math.trunc(free[i]! / cols), ax = free[i]! - ay * cols;
      let sum = 0, min = 0x7fffffff;
      for (const d of done) {
        const py = Math.trunc(d / cols), px = d - py * cols;
        let near = 0x7fffffff;
        for (let y = -1; y < 2; y++)
          for (let x = -1; x < 2; x++) {
            const dx = ax - (px + cols * x), dy = ay - (py + rows * y), q = dx * dx + dy * dy;
            if (q < near) near = q;
          }
        if (near < min) min = near;
        sum += near;
      }
      if (i === 0 || min > bestMin || (min === bestMin && sum > bestAvg)) (best = i), (bestMin = min), (bestAvg = sum);
    }
    done.push(free[best]!);
    free.splice(best, 1);
  }
  const out = new Array<number>(n).fill(0);
  for (let i = 1; i < n; i++) out[done[i]!] = i;
  return out;
}

interface Template {
  data: Float64Array;
  tw: number;
  th: number;
  ox: number;
  oy: number;
  mw: number;
  mh: number;
  v1x: number;
  v1y: number;
  v2x: number;
  v2y: number;
  posX: number;
  posY: number;
  i2s: Aff;
  s2t: Aff;
  t2s: Aff;
}

/** The original's screentone template (see the section comment). */
function makeTemplate(c: ScreenCfg): Template | null {
  const spot = spotOf(c.pattern, c.shape, c.interp, false);
  if (!spot) return null;
  // the order inside a cell: the spot function itself, but the sinusoidal round and ellipse dots use their linear forms
  const light = c.pattern === 0 && c.interp === 1 && (c.shape === 0 || c.shape === 1 || c.shape === 4) ? (c.shape === 0 ? roundLin : ellLin) : spot;
  const ax = c.align ? c.alignX : 1, ay = c.align ? c.alignY : 1;
  const posX = c.align ? qRound(c.posX) : c.posX, posY = c.align ? qRound(c.posY) : c.posY;
  const i2s = ident();
  shear(i2s, c.shearX, c.shearY);
  scale(i2s, fuzzyNull(c.sizeX) ? 0 : 1 / c.sizeX, fuzzyNull(c.sizeY) ? 0 : 1 / c.sizeY);
  rotate(i2s, c.rot);
  translate(i2s, posX, posY);
  const s2i = ident();
  rotate(s2i, -c.rot);
  scale(s2i, c.sizeX, c.sizeY);
  shear(s2i, -c.shearX, -c.shearY);
  let [v1x, v1y, v2x, v2y] = alignedSides(s2i, ax, ay);
  let l1 = Math.sqrt(v1x * v1x + v1y * v1y), l2 = Math.sqrt(v2x * v2x + v2y * v2y);
  // grow the macrocell until it holds enough pixels for every grey level
  let tx = 1, ty = 1;
  while (tx * l1 * ty * l2 < 256) {
    if (tx * l1 > ty * l2) ty++;
    else tx++;
  }
  const mw = ax * tx, mh = ay * ty;
  v1x *= tx;
  v1y *= tx;
  v2x *= ty;
  v2y *= ty;
  l1 *= tx;
  l2 *= ty;
  const v1m = l1 / mw, v2m = l2 / mh;
  const t2s = quadToSquare(v1x / mw, v1y / mw, v2x / mh, v2y / mh), s2t = inverse(t2s);
  const left = Math.trunc(Math.min(0, Math.min(v1x, Math.min(v2x, v1x + v2x)))), top = Math.trunc(Math.min(0, Math.min(v1y, Math.min(v2y, v1y + v2y))));
  const right = Math.trunc(Math.max(0, Math.max(v1x, Math.max(v2x, v1x + v2x)))), bottom = Math.trunc(Math.max(0, Math.max(v1y, Math.max(v2y, v1y + v2y))));
  const tw = right - left + 2, th = bottom - top + 2, ox = -left + 1, oy = -top + 1;
  const data = new Float64Array(tw * th).fill(-1);
  // a pixel exactly on a cell edge goes to the cell on the edge's left, as the original decides
  const onLeft = (px: number, py: number, sx: number, sy: number, dx: number, dy: number): boolean =>
    (px - sx) * dy - (py - sy) * dx === 0 && ((dy === 0 && dx > 0) || dy > 0);
  const hx = (i: number): number => (v1x / mw) * i, hy = (i: number): number => (v1y / mw) * i;
  const vx = (i: number): number => (v2x / mh) * i, vy = (i: number): number => (v2y / mh) * i;
  type Pt = { i: number; mpi: number; vc: number; vm: number; dc: number; dm: number };
  const cells: Pt[][] = Array.from({ length: mw * mh }, () => []);
  let total = 0;
  for (let i = 0; i < data.length; i++) {
    const ty0 = Math.trunc(i / tw), tx0 = i - tw * ty0;
    const cx = tx0 - ox, cy = ty0 - oy, mx0 = cx + 0.5, my0 = cy + 0.5;
    map(t2s, mx0, my0);
    const scx = MX, scy = MY, mpx = scx * v1m, mpy = scy * v2m;
    let mx = Math.floor((mpx * mw) / l1), my = Math.floor((mpy * mh) / l2);
    if (mx < -1 || mx > mw || my < -1 || my > mh) continue;
    const tlx = hx(mx) + vx(my), tly = hy(mx) + vy(my), trx = hx(mx + 1) + vx(my), try_ = hy(mx + 1) + vy(my);
    const brx = hx(mx + 1) + vx(my + 1), bry = hy(mx + 1) + vy(my + 1), blx = hx(mx) + vx(my + 1), bly = hy(mx) + vy(my + 1);
    if (onLeft(mx0, my0, tlx, tly, v1x, v1y)) my--;
    if (onLeft(mx0, my0, trx, try_, v2x, v2y)) mx++;
    if (onLeft(mx0, my0, brx, bry, -v1x, -v1y)) my++;
    if (onLeft(mx0, my0, blx, bly, -v2x, -v2y)) mx--;
    if (mx < 0 || mx >= mw || my < 0 || my >= mh) continue;
    const mpi = (mpy - my * v2m) * v1m + (mpx - mx * v1m);
    map(t2s, cx, cy);
    const ccx = MX, ccy = MY;
    cells[my * mw + mx]!.push({ i, mpi, vc: spot(ccx, ccy), vm: spot(scx, scy), dc: light(ccx, ccy), dm: light(scx, scy) });
    total++;
  }
  for (const pts of cells)
    pts.sort((a, b) =>
      fuzzyEq(a.vc, b.vc)
        ? fuzzyEq(a.vm, b.vm)
          ? fuzzyEq(a.dm, b.dm)
            ? fuzzyEq(a.dc, b.dc)
              ? a.mpi - b.mpi
              : a.dc - b.dc
            : a.dm - b.dm
          : a.vm - b.vm
        : a.vc - b.vc,
    );
  const order = cellOrder(mw, mh), byOrder: Pt[][] = new Array(cells.length);
  for (let k = 0; k < cells.length; k++) byOrder[order[k]!] = cells[k]!;
  // deal the ranks out one pixel per cell in turn
  const at = new Int32Array(cells.length);
  for (let rank = 0; rank < total; ) {
    for (let k = 0; k < byOrder.length; k++) {
      const pts = byOrder[k]!;
      if (at[k] === pts.length) continue;
      data[pts[at[k]!]!.i] = total - 1 === 0 ? 0 : rank / (total - 1);
      at[k]!++;
      rank++;
    }
  }
  // the pixels round the macrocell copy the pixel they repeat
  for (let i = 0; i < data.length; i++) {
    if (data[i]! >= 0) continue;
    let ty0 = Math.trunc(i / tw), tx0 = i - tw * ty0;
    let px = tx0 - ox + 0.5, py = ty0 - oy + 0.5;
    map(t2s, px, py);
    const a = -Math.floor(MX / mw), b = -Math.floor(MY / mh);
    px += a * v1x + b * v2x;
    py += a * v1y + b * v2y;
    let k = (Math.floor(py) + oy) * tw + Math.floor(px) + ox;
    if (!((data[k] ?? -1) >= 0)) {
      if (onLeft(px, py, 0, 0, v1x, v1y)) (px += v2x), (py += v2y);
      if (onLeft(px, py, v1x, v1y, v2x, v2y)) (px -= v1x), (py -= v1y);
      if (onLeft(px, py, v1x + v2x, v1y + v2y, -v1x, -v1y)) (px -= v2x), (py -= v2y);
      if (onLeft(px, py, v2x, v2y, -v2x, -v2y)) (px += v1x), (py += v1y);
      tx0 = Math.floor(px) + ox;
      ty0 = Math.floor(py) + oy;
      k = ty0 * tw + tx0;
    }
    data[i] = data[k] ?? -1;
  }
  return { data, tw, th, ox, oy, mw, mh, v1x, v1y, v2x, v2y, posX, posY, i2s, s2t, t2s };
}

// The last templates made (the three channels of Halftone use three), so a preview does not build them again.
const templates = new Map<string, Template | null>();
function templateOf(c: ScreenCfg): Template | null {
  const key = JSON.stringify(c);
  if (templates.has(key)) return templates.get(key)!;
  const t = makeTemplate(c);
  if (templates.size >= 6) templates.delete(templates.keys().next().value!);
  templates.set(key, t);
  return t;
}

/** The screen's value (0 to 1) at each painting pixel, as the original's samplers read it. */
function samplerOf(c: ScreenCfg): ((x: number, y: number) => number) | null {
  if (c.eqMode === 2) {
    const t = templateOf(c);
    if (!t) return null;
    const { data, tw, th, ox, oy, mw, mh } = t;
    if (c.align) {
      const sx = stdRound(t.posX), sy = stdRound(t.posY);
      return (x, y) => {
        let px = x + sx, py = y + sy;
        map(t.t2s, px, py);
        const a = -Math.floor(MX / mw), b = -Math.floor(MY / mh);
        px += a * t.v1x + b * t.v2x;
        py += a * t.v1y + b * t.v2y;
        return data[(Math.floor(py) + oy) * tw + Math.floor(px) + ox]!;
      };
    }
    return (x, y) => {
      map(t.i2s, x, y);
      const xx = MX - Math.floor(MX / mw) * mw, yy = MY - Math.floor(MY / mh) * mh;
      map(t.s2t, xx, yy);
      const qx = MX + ox, qy = MY + oy;
      const ix0 = qx < 0 ? tw - 1 : qx >= tw ? 0 : Math.floor(qx), iy0 = qy < 0 ? th - 1 : qy >= th ? 0 : Math.floor(qy);
      const ix1 = ix0 === tw - 1 ? 0 : ix0 + 1, iy1 = iy0 === th - 1 ? 0 : iy0 + 1;
      const fx = qx - Math.floor(qx), fy = qy - Math.floor(qy);
      const a = data[iy0 * tw + ix0]! * (1 - fx) + data[iy0 * tw + ix1]! * fx, b = data[iy1 * tw + ix0]! * (1 - fx) + data[iy1 * tw + ix1]! * fx;
      return a * (1 - fy) + b * fy;
    };
  }
  const spot = spotOf(c.pattern, c.shape, c.interp, c.eqMode === 1);
  if (!spot) return null;
  const t = functionMap(c);
  return (x, y) => {
    map(t, x, y);
    return spot(MX, MY);
  };
}

/** Brightness and contrast (0 to 100 each) as the original's screentone applies them to the screen's value. */
export function toneOf(brightness: number, contrast: number): (v: number) => number {
  const c = contrast / 50 - 1;
  if (fuzzyEq(c, 1)) {
    const th = 1 - brightness / 100, one = fuzzyEq(th, 1);
    return (v) => (one || v < th ? 0 : 1);
  }
  const b = brightness / 50 - 1;
  if (fuzzyNull(b) && fuzzyNull(c)) return (v) => v;
  let m: number, k: number;
  if (c > 0) {
    m = fuzzyEq(c, 1) ? 10000 : 1 / (1 - c);
    k = -m * (c / 2);
  } else {
    m = 1 + c;
    k = -c / 2;
  }
  k += (1 - k) * b;
  return (v) => m * v + k;
}

function screentoneFill(io: GeneratorIO): void {
  const p = io.p ?? "", v = io.v, gray = !!io.gray, out = io.out;
  const sample = samplerOf(screenCfg(v, p));
  if (!sample) return;
  const tone = toneOf(num(v, p + "brightness"), num(v, p + "contrast")), invert = bool(v, p + "invert");
  const lut = overTable(
    colourOf(str(v, p + "foreground_color"), gray),
    toU8(num(v, p + "foreground_opacity") / 100),
    colourOf(str(v, p + "background_color"), gray),
    toU8(num(v, p + "background_opacity") / 100),
    gray,
  );
  for (let y = 0, i = 0; y < io.h; y++)
    for (let x = 0; x < io.w; x++, i += 4) {
      const s = stdRound(sample(io.x0 + x, io.y0 + y) * 10000) / 10000;
      const q = f2i(clamp(tone(s), 0, 1) * 255), m = (invert ? q : 255 - q) * 4;
      out[i] = lut[m]!;
      out[i + 1] = lut[m + 1]!;
      out[i + 2] = lut[m + 2]!;
      out[i + 3] = lut[m + 3]!;
    }
}

const range = (k: string, label: string, min: number, max: number, step: number, def: number, usual: [number, number], more: { exp?: number; when?: readonly string[]; section?: string } = {}): PaintSetting =>
  ({ k, t: "range", label, min, max, step, def, usual, ...more }) as PaintSetting;
const TYPE = "Screentone Type", TRANSFORM = "Transformation", POST = "Postprocessing";

const SCREENTONE: GeneratorDef = {
  id: "screentone",
  name: "Screentone",
  rows: [
    { k: "pattern", t: "choice", label: "Pattern", opts: [["0", "Dots"], ["1", "Lines"]], def: "0", section: TYPE },
    // one shape list per pattern (the original changes the list): the lines' shape is kept under its own key
    { k: "shape", t: "choice", label: "Shape", opts: [["0", "Round"], ["1", "Ellipse (Legacy)"], ["4", "Ellipse"], ["2", "Diamond"], ["3", "Square"]], def: "0", when: ["pattern", "0"], section: TYPE },
    { k: "shape_lines", t: "choice", label: "Shape", opts: [["0", "Straight"], ["1", "Sine Wave"], ["2", "Triangular Wave"], ["3", "Sawtooth Wave"], ["4", "Curtains"]], def: "0", when: ["pattern", "1"], section: TYPE },
    { k: "interpolation", t: "choice", label: "Interpolation", opts: [["0", "Linear"], ["1", "Sinusoidal"]], def: "0", section: TYPE },
    { k: "equalization_mode", t: "choice", label: "Equalization", opts: [["0", "None"], ["1", "Function Based"], ["2", "Template Based"]], def: "2", section: TYPE },
    { k: "size_mode", t: "choice", label: "Size Mode", opts: [["0", "Resolution based"], ["1", "Pixel based"]], def: "0", section: TRANSFORM },
    range("resolution", "Resolution", 1, 9999, 0.01, 300, [72, 600], { when: ["size_mode", "0"], section: TRANSFORM }),
    { k: "units", t: "choice", label: "Units", opts: [["0", "Inches"], ["1", "Centimeters"]], def: "0", when: ["size_mode", "0"], section: TRANSFORM },
    range("frequency_x", "Frequency X", 0.001, 9999, 0.01, 30, [1, 100], { when: ["size_mode", "0"], section: TRANSFORM }),
    range("frequency_y", "Frequency Y", 0.001, 9999, 0.01, 30, [1, 100], { when: ["size_mode", "0"], section: TRANSFORM }),
    range("size_x", "Size X", 1, 1000, 0.01, 10, [1, 100], { exp: 4.32, when: ["size_mode", "1"], section: TRANSFORM }),
    range("size_y", "Size Y", 1, 1000, 0.01, 10, [1, 100], { exp: 4.32, when: ["size_mode", "1"], section: TRANSFORM }),
    range("shear_x", "Shear X", -10, 10, 0.01, 0, [-2, 2], { section: TRANSFORM }),
    range("shear_y", "Shear Y", -10, 10, 0.01, 0, [-2, 2], { section: TRANSFORM }),
    range("rotation", "Rotation", 0, 360, 0.01, 45, [0, 360], { section: TRANSFORM }),
    { k: "align_to_pixel_grid", t: "toggle", label: "Align to Pixel Grid", def: true, section: TRANSFORM },
    range("align_to_pixel_grid_x", "Every n cells horizontally", 1, 20, 1, 1, [1, 20], { section: TRANSFORM }),
    range("align_to_pixel_grid_y", "Every n cells vertically", 1, 20, 1, 1, [1, 20], { section: TRANSFORM }),
    range("position_x", "Position X", -1000, 1000, 0.01, 0, [-100, 100], { section: TRANSFORM }),
    range("position_y", "Position Y", -1000, 1000, 0.01, 0, [-100, 100], { section: TRANSFORM }),
    { k: "foreground_color", t: "colour", label: "Foreground", def: "#000000", section: POST },
    range("foreground_opacity", "Opacity", 0, 100, 1, 100, [0, 100], { section: POST }),
    { k: "background_color", t: "colour", label: "Background", def: "#ffffff", section: POST },
    range("background_opacity", "Opacity", 0, 100, 1, 100, [0, 100], { section: POST }),
    { k: "invert", t: "toggle", label: "Invert", def: false, section: POST },
    range("brightness", "Brightness", 0, 100, 0.01, 50, [0, 100], { section: POST }),
    range("contrast", "Contrast", 0, 100, 0.01, 95, [0, 100], { section: POST }),
  ],
  hidden: { constrain_frequency: true, keep_size_square: true },
  links: [
    { key: "constrain_frequency", a: "frequency_x", b: "frequency_y" },
    { key: "keep_size_square", a: "size_x", b: "size_y" },
  ],
  fill: screentoneFill,
};

// ————————————————————————————————————————— Color —————————————————————————————————————————
// The original's solid colour generator: the box filled with one opaque colour.

const COLOR: GeneratorDef = {
  id: "color",
  name: "Color",
  rows: [{ k: "color", t: "colour", label: "Color", def: "#000000" }],
  fill(io) {
    const [r, g, b] = colourOf(str(io.v, (io.p ?? "") + "color"), !!io.gray), out = io.out;
    for (let i = 0; i < io.w * io.h * 4; i += 4) {
      out[i] = r!;
      out[i + 1] = g!;
      out[i + 2] = b!;
      out[i + 3] = 255;
    }
  },
};

// ————————————————————————————————————————— Simplex Noise —————————————————————————————————————————
// The original's simplex noise: 4D OpenSimplex noise (the public-domain C port the original ships), read on a flat slice (or on a torus
// when looping, so it tiles across the painting), as grey 0 to 1.

const STRETCH4 = -0.138196601125011, SQUISH4 = 0.309016994374947;
const GRAD4 = new Int8Array(256);
{
  const base = [3, 1, 1, 1, 1, 3, 1, 1, 1, 1, 3, 1, 1, 1, 1, 3];
  for (let s = 0; s < 16; s++) for (let k = 0; k < 4; k++) for (let a = 0; a < 4; a++) GRAD4[(s * 4 + k) * 4 + a] = (s >> a) & 1 ? -base[k * 4 + a]! : base[k * 4 + a]!;
}
/** The noise's permutation of 0..255 from a seed: its 64-bit LCG shuffle. */
export function noisePerm(seed: number): Int16Array {
  const src = Array.from({ length: 256 }, (_, i) => i), p = new Int16Array(256), A = 6364136223846793005n, C = 1442695040888963407n;
  let s = BigInt(seed >>> 0);
  for (let i = 0; i < 3; i++) s = BigInt.asIntN(64, s * A + C);
  for (let i = 255; i >= 0; i--) {
    s = BigInt.asIntN(64, s * A + C);
    let r = Number((s + 31n) % BigInt(i + 1));
    if (r < 0) r += i + 1;
    p[i] = src[r]!;
    src[r] = src[i]!;
  }
  return p;
}
// The lattice points that may count: five (inside a 4-simplex) or ten (inside a rectified one), plus three extra worked out per point.
const NEAR0 = Int8Array.of(0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1);
const NEAR1 = Int8Array.of(1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 1, 1, 0, 0, 1, 0, 1, 0, 1, 0, 0, 1, 0, 1, 1, 0, 0, 1, 0, 1, 0, 0, 1, 1);
const EXT = new Int8Array(12);
const INS = new Float64Array(4);
/** The original's rule for two extras: a point's bits as +1, its zeros spread as -1 over the two (ext 0 and 1). */
function spread(c: number): void {
  if (!(c & 1)) EXT[0] = -1;
  else EXT[0] = EXT[4] = 1;
  if (!(c & 2)) {
    if (c & 1) EXT[1] = -1;
    else EXT[5] = -1;
  } else EXT[1] = EXT[5] = 1;
  if (!(c & 4)) {
    if ((c & 3) === 3) EXT[2] = -1;
    else EXT[6] = -1;
  } else EXT[2] = EXT[6] = 1;
  if (!(c & 8)) EXT[7] = -1;
  else EXT[3] = EXT[7] = 1;
}
/**
 * The three extra lattice points for a point in the lower half of the super-cell (sum of the inner coordinates up to 2), as the original
 * picks them from the two closest vertices; the upper half is the same mirrored. Returns which near list goes with it (0: five, 1: ten).
 */
function extras(inSum: number): number {
  EXT.fill(0);
  const xi = INS[0]!, yi = INS[1]!, zi = INS[2]!, wi = INS[3]!;
  let aP: number, aS: number, bP: number, bS: number;
  if (inSum <= 1) {
    (aP = 1), (aS = xi), (bP = 2), (bS = yi);
    if (aS >= bS && zi > bS) (bS = zi), (bP = 4);
    else if (aS < bS && zi > aS) (aS = zi), (aP = 4);
    if (aS >= bS && wi > bS) (bS = wi), (bP = 8);
    else if (aS < bS && wi > aS) (aS = wi), (aP = 8);
    const u = 1 - inSum;
    if (u > aS || u > bS) {
      const c = bS > aS ? bP : aP;
      if (!(c & 1)) EXT[0] = -1;
      else EXT[0] = EXT[4] = EXT[8] = 1;
      if (!(c & 2)) {
        if (c & 1) EXT[1] = -1;
        else EXT[5] = -1;
      } else EXT[1] = EXT[5] = EXT[9] = 1;
      if (!(c & 4)) {
        if (c & 3) {
          if ((c & 3) === 3) EXT[2] = -1;
          else EXT[6] = -1;
        } else EXT[10] = -1;
      } else EXT[2] = EXT[6] = EXT[10] = 1;
      if (!(c & 8)) EXT[11] = -1;
      else EXT[3] = EXT[7] = EXT[11] = 1;
    } else {
      const c = aP | bP;
      if (!(c & 1)) EXT[4] = -1;
      else EXT[0] = EXT[4] = EXT[8] = 1;
      if (!(c & 2)) {
        if (c & 1) EXT[5] = -1;
        else EXT[9] = -1;
      } else EXT[1] = EXT[5] = EXT[9] = 1;
      if (!(c & 4)) {
        if ((c & 3) === 3) EXT[6] = -1;
        else EXT[10] = -1;
      } else EXT[2] = EXT[6] = EXT[10] = 1;
      if (!(c & 8)) EXT[11] = -1;
      else EXT[3] = EXT[7] = EXT[11] = 1;
    }
    return 0;
  }
  let aBig = true, bBig = true, s: number, sp: number;
  if (xi + yi > zi + wi) (aS = xi + yi), (aP = 3);
  else (aS = zi + wi), (aP = 12);
  if (xi + zi > yi + wi) (bS = xi + zi), (bP = 5);
  else (bS = yi + wi), (bP = 10);
  if (xi + wi > yi + zi) (s = xi + wi), (sp = 9);
  else (s = yi + zi), (sp = 6);
  if (aS >= bS && s > bS) (bS = s), (bP = sp);
  else if (aS < bS && s > aS) (aS = s), (aP = sp);
  for (let i = 0; i < 4; i++) {
    const q = 2 - inSum + INS[i]!;
    if (aS >= bS && q > bS) (bS = q), (bP = 1 << i), (bBig = false);
    else if (aS < bS && q > aS) (aS = q), (aP = 1 << i), (aBig = false);
  }
  const two = (c: number): void => void (EXT[8 + (c & 1 ? 0 : c & 2 ? 1 : c & 4 ? 2 : 3)] = 2);
  if (aBig === bBig) {
    if (aBig) {
      const c1 = aP | bP;
      for (let i = 0; i < 4; i++) {
        if (c1 & (1 << i)) EXT[i] = EXT[4 + i] = 1;
        else EXT[4 + i] = -1;
      }
      two(aP & bP);
    } else spread(aP | bP);
  } else {
    spread(aBig ? aP : bP);
    two(aBig ? bP : aP);
  }
  return 1;
}
/** The noise at a 4D point (-1 to 1), as the original's: the same value for the same permutation and point. */
export function noise4(perm: Int16Array, x: number, y: number, z: number, w: number): number {
  const so = (x + y + z + w) * STRETCH4, xs = x + so, ys = y + so, zs = z + so, ws = w + so;
  const xb = Math.floor(xs), yb = Math.floor(ys), zb = Math.floor(zs), wb = Math.floor(ws);
  const xi = xs - xb, yi = ys - yb, zi = zs - zb, wi = ws - wb, inSum = xi + yi + zi + wi, hi = inSum > 2;
  if (hi) (INS[0] = 1 - xi), (INS[1] = 1 - yi), (INS[2] = 1 - zi), (INS[3] = 1 - wi);
  else (INS[0] = xi), (INS[1] = yi), (INS[2] = zi), (INS[3] = wi);
  const near = extras(hi ? 4 - inSum : inSum) === 0 ? NEAR0 : NEAR1, base = xb + yb + zb + wb;
  let v = 0;
  const add = (a: number, b: number, c: number, d: number): void => {
    if (hi) (a = 1 - a), (b = 1 - b), (c = 1 - c), (d = 1 - d);
    const X = xb + a, Y = yb + b, Z = zb + c, W = wb + d, sq = (base + a + b + c + d) * SQUISH4;
    const dx = x - (X + sq), dy = y - (Y + sq), dz = z - (Z + sq), dw = w - (W + sq);
    let at = 2 - dx * dx - dy * dy - dz * dz - dw * dw;
    if (at <= 0) return;
    const g = perm[(perm[(perm[(perm[X & 255]! + Y) & 255]! + Z) & 255]! + W) & 255]! & 0xfc;
    at *= at;
    v += at * at * (GRAD4[g]! * dx + GRAD4[g + 1]! * dy + GRAD4[g + 2]! * dz + GRAD4[g + 3]! * dw);
  };
  for (let k = 0; k < near.length; k += 4) add(near[k]!, near[k + 1]!, near[k + 2]!, near[k + 3]!);
  for (let k = 0; k < 12; k += 4) add(EXT[k]!, EXT[k + 1]!, EXT[k + 2]!, EXT[k + 3]!);
  return v / 30;
}

const SIMPLEX: GeneratorDef = {
  id: "simplex_noise",
  name: "Simplex Noise",
  rows: [
    range("frequency", "Frequency", 1, 500, 0.01, 25, [1, 500], { exp: 3 }),
    { k: "looping", t: "toggle", label: "Looping", def: false },
    range("ratio_x", "Ratio X", 0, 2, 0.01, 1, [0, 2]),
    range("ratio_y", "Ratio Y", 0, 2, 0.01, 1, [0, 2]),
  ],
  // the original seeds each new configuration at random; canvast starts at 0 so a saved setting paints the same again
  hidden: { seed: 0 },
  fill(io) {
    const p = io.p ?? "", v = io.v, out = io.out, perm = noisePerm(num(v, p + "seed"));
    const f = num(v, p + "frequency"), rx = num(v, p + "ratio_x"), ry = num(v, p + "ratio_y"), W = io.width, H = io.height;
    const loop = bool(v, p + "looping"), major = f32(0.5 * f * rx), minor = f32(0.5 * f * ry);
    for (let y = 0, i = 0; y < io.h; y++)
      for (let x = 0; x < io.w; x++, i += 4) {
        const px = io.x0 + x, py = io.y0 + y;
        let n: number;
        if (loop) {
          const a = (px / W) * Math.PI * 2, b = (py / H) * Math.PI * 2;
          n = noise4(perm, major * ((Math.cos(a) + 1) / 2), major * ((Math.sin(a) + 1) / 2), minor * ((Math.cos(b) + 1) / 2), minor * ((Math.sin(b) + 1) / 2));
        } else {
          const a = (px / W) * rx * f, b = (py / H) * ry * f;
          n = noise4(perm, a, b, a, b);
        }
        const g = toU8(f32((n + 1) / 2));
        out[i] = out[i + 1] = out[i + 2] = g;
        out[i + 3] = 255;
      }
  },
};

// ————————————————————————————————————————— shared: grey and resources —————————————————————————————————————————

/** A generator's RGBA result written as it is, or (grey target) with each colour turned into the original's 8-bit grey. */
function putRgba(out: Uint8ClampedArray, i: number, r: number, g: number, b: number, a: number, gray: boolean): void {
  if (gray) out[i] = out[i + 1] = out[i + 2] = grayOf(r, g, b);
  else (out[i] = r), (out[i + 1] = g), (out[i + 2] = b);
  out[i + 3] = a;
}

// ————————————————————————————————————————— Gradient —————————————————————————————————————————
// The original's gradient generator: a gradient painted over the image from a start point to an end point (each given in pixels or as a
// share of a side, the end also by angle and distance), by the same painter as the Gradient tool. canvast's gradient painter
// (gradient.ts) follows that painter (shapes, repeats, its colour cache sized by the box, anti-aliasing of hard edges) and is used as it is.

const SPATIAL_UNITS = [
  ["pixels", "Pixels"],
  ["percent_of_width", "Percent of the Width"],
  ["percent_of_height", "Percent of the Height"],
  ["percent_of_longest_side", "Percent of the Longest Side"],
  ["percent_of_shortest_side", "Percent of the Shortest Side"],
] as const;
const POSITIONING = [["absolute", "Absolute"], ["relative", "Relative"]] as const;
/** The original's shape names (its configuration's) and canvast's gradient shapes; "polygonal" is the original's Shaped. */
const SHAPE_OF: Record<string, GradientShape> = { linear: "linear", bilinear: "bilinear", radial: "radial", square: "square", conical: "conical", conical_symetric: "conicalSymmetric", spiral: "spiral", reverse_spiral: "reverseSpiral", polygonal: "shaped" };
/** The original's gradient when none is set: black to white. */
const BLACK_TO_WHITE: Gradient = { kind: "stops", name: "Unnamed", stops: [{ pos: 0, colour: [0, 0, 0, 1], type: "colour" }, { pos: 1, colour: [1, 1, 1, 1], type: "colour" }] };

/** A length in the units named, in pixels of a `W` × `H` image. */
const unitsToPx = (x: number, units: string, W: number, H: number): number =>
  units === "percent_of_width" ? (x * W) / 100 : units === "percent_of_height" ? (x * H) / 100 : units === "percent_of_longest_side" ? (x * Math.max(W, H)) / 100 : units === "percent_of_shortest_side" ? (x * Math.min(W, H)) / 100 : x;

/** The gradient generator's start and end points in pixels of a `W` × `H` image, as the original works them out (polar: angle up from the x axis). */
export function gradientEnds(v: FilterValues, p: string, W: number, H: number): [[number, number], [number, number]] {
  const sx = unitsToPx(num(v, p + "start_position_x"), str(v, p + "start_position_x_units"), W, H), sy = unitsToPx(num(v, p + "start_position_y"), str(v, p + "start_position_y_units"), W, H);
  if (str(v, p + "end_position_coordinate_system") === "polar") {
    const a = (num(v, p + "end_position_angle") * Math.PI) / 180, d = unitsToPx(num(v, p + "end_position_distance"), str(v, p + "end_position_distance_units"), W, H);
    return [[sx, sy], [sx + d * Math.cos(a), sy - d * Math.sin(a)]];
  }
  const ex = unitsToPx(num(v, p + "end_position_x"), str(v, p + "end_position_x_units"), W, H), ey = unitsToPx(num(v, p + "end_position_y"), str(v, p + "end_position_y_units"), W, H);
  return [[sx, sy], [ex + (str(v, p + "end_position_x_positioning") === "relative" ? sx : 0), ey + (str(v, p + "end_position_y_positioning") === "relative" ? sy : 0)]];
}

function gradientFill(io: GeneratorIO): void {
  const p = io.p ?? "", v = io.v, W = io.width, H = io.height, gray = !!io.gray;
  const g = (io.res?.[p + "gradient"] as Gradient | null | undefined) ?? BLACK_TO_WHITE;
  const [s, e] = gradientEnds(v, p, W, H), shape = SHAPE_OF[str(v, p + "shape")] ?? "linear";
  // (Shaped follows the outline of the whole image, as the original's painter has no selection here)
  const px = paintGradient(g, { shape, repeat: (str(v, p + "repeat") || "none") as GradientRepeat, antiAlias: num(v, p + "antialias_threshold"), reverse: bool(v, p + "reverse"), dither: bool(v, p + "dither") }, s, e, { x0: io.x0, y0: io.y0, x1: io.x0 + io.w, y1: io.y0 + io.h }, shape === "shaped" ? [[[[0, 0], [W, 0], [W, H], [0, H]]]] : undefined);
  for (let i = 0; i < px.length; i += 4) putRgba(io.out, i, px[i]!, px[i + 1]!, px[i + 2]!, px[i + 3]!, gray);
}

const GENERAL = "General", POSITION = "Position";
const GRADIENT: GeneratorDef = {
  id: "gradient",
  bands: false,
  name: "Gradient",
  rows: [
    { k: "shape", t: "choice", label: "Shape", opts: [["linear", "Linear"], ["bilinear", "Bi-Linear"], ["radial", "Radial"], ["square", "Square"], ["conical", "Conical"], ["conical_symetric", "Conical Symmetric"], ["spiral", "Spiral"], ["reverse_spiral", "Reverse Spiral"], ["polygonal", "Shaped"]], def: "linear", dropdown: true, section: GENERAL },
    { k: "repeat", t: "choice", label: "Repeat", opts: [["none", "None"], ["forwards", "Forwards"], ["alternate", "Alternating"]], def: "none", section: GENERAL },
    range("antialias_threshold", "Anti-alias threshold", 0, 1, 0.001, 0, [0, 1], { section: GENERAL }),
    { k: "reverse", t: "toggle", label: "Reverse", def: false, section: GENERAL },
    { k: "dither", t: "toggle", label: "Dithering", def: false, section: GENERAL },
    range("start_position_x", "Start X", -50000, 50000, 0.01, 0, [0, 100], { section: POSITION }),
    { k: "start_position_x_units", t: "choice", label: "Start X units", opts: SPATIAL_UNITS, def: "percent_of_width", dropdown: true, section: POSITION },
    range("start_position_y", "Start Y", -50000, 50000, 0.01, 50, [0, 100], { section: POSITION }),
    { k: "start_position_y_units", t: "choice", label: "Start Y units", opts: SPATIAL_UNITS, def: "percent_of_height", dropdown: true, section: POSITION },
    { k: "end_position_coordinate_system", t: "choice", label: "End", opts: [["cartesian", "Cartesian Coordinates"], ["polar", "Polar Coordinates"]], def: "cartesian", section: POSITION },
    range("end_position_x", "End X", -50000, 50000, 0.01, 100, [0, 100], { when: ["end_position_coordinate_system", "cartesian"], section: POSITION }),
    { k: "end_position_x_units", t: "choice", label: "End X units", opts: SPATIAL_UNITS, def: "percent_of_width", dropdown: true, when: ["end_position_coordinate_system", "cartesian"], section: POSITION },
    { k: "end_position_x_positioning", t: "choice", label: "End X positioning", opts: POSITIONING, def: "absolute", when: ["end_position_coordinate_system", "cartesian"], section: POSITION },
    range("end_position_y", "End Y", -50000, 50000, 0.01, 50, [0, 100], { when: ["end_position_coordinate_system", "cartesian"], section: POSITION }),
    { k: "end_position_y_units", t: "choice", label: "End Y units", opts: SPATIAL_UNITS, def: "percent_of_height", dropdown: true, when: ["end_position_coordinate_system", "cartesian"], section: POSITION },
    { k: "end_position_y_positioning", t: "choice", label: "End Y positioning", opts: POSITIONING, def: "absolute", when: ["end_position_coordinate_system", "cartesian"], section: POSITION },
    range("end_position_angle", "Angle", 0, 360, 0.01, 0, [0, 360], { when: ["end_position_coordinate_system", "polar"], section: POSITION }),
    range("end_position_distance", "Distance", -50000, 50000, 0.01, 100, [0, 100], { when: ["end_position_coordinate_system", "polar"], section: POSITION }),
    { k: "end_position_distance_units", t: "choice", label: "Distance units", opts: SPATIAL_UNITS, def: "percent_of_width", dropdown: true, when: ["end_position_coordinate_system", "polar"], section: POSITION },
  ],
  // (the original edits the gradient in place; here it is a gradient resource picked, black to white while none is)
  widgets: [{ kind: "gradient", key: "gradient" }],
  fill: gradientFill,
};

// ————————————————————————————————————————— Pattern —————————————————————————————————————————
// The original's pattern generator: a pattern repeated over the image through a transform (size, shear, turn, position, optionally kept
// on whole pixels so it repeats without seams). An identity or whole-pixel move copies the pattern's pixels; any other transform samples
// it between pixels (four pixels weighted by 0..255 shares and mixed by alpha, as the original's sub-pixel reader).

/** A 3 × 3 map as the original's toolkit keeps it: [m11, m12, m13, m21, m22, m23, m31, m32, m33], a point (x, y, 1) times it. */
type M3 = Float64Array;
const m3 = (a: Aff): M3 => Float64Array.of(a[0]!, a[1]!, 0, a[2]!, a[3]!, 0, a[4]!, a[5]!, 1);
/** `op` applied before `t` (so the step comes first for a point, as the toolkit's calls compose). */
function before(op: M3, t: M3): M3 {
  const r = new Float64Array(9);
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) r[i * 3 + j] = op[i * 3]! * t[j]! + op[i * 3 + 1]! * t[3 + j]! + op[i * 3 + 2]! * t[6 + j]!;
  return r;
}
/** A turn round the x or y axis seen from 1024 px away, as the toolkit's 3D rotate. */
function rotate3d(t: M3, deg: number, axis: "x" | "y"): M3 {
  let s = 0, c = 0;
  if (deg === 90 || deg === -270) s = 1;
  else if (deg === 270 || deg === -90) s = -1;
  else if (deg === 180) c = -1;
  else (s = Math.sin(deg * (Math.PI / 180))), (c = Math.cos(deg * (Math.PI / 180)));
  const op = Float64Array.of(1, 0, 0, 0, 1, 0, 0, 0, 1);
  if (axis === "y") (op[0] = c), (op[2] = -s / 1024);
  else (op[4] = c), (op[5] = -s / 1024);
  return before(op, t);
}
function inverse3(m: M3): M3 | null {
  const [a, b, c, d, e, f, g, h, k] = m as unknown as number[];
  const A = e! * k! - f! * h!, B = c! * h! - b! * k!, C = b! * f! - c! * e!;
  const det = a! * A + d! * B + g! * C;
  if (fuzzyNull(det)) return null;
  const r = 1 / det;
  return Float64Array.of(A * r, B * r, C * r, (f! * g! - d! * k!) * r, (a! * k! - c! * g!) * r, (c! * d! - a! * f!) * r, (d! * h! - e! * g!) * r, (b! * g! - a! * h!) * r, (a! * e! - b! * d!) * r);
}

/** The pattern generator's transform from the pattern to the image, as the original composes it (its keys under `p`). */
export function patternTransform(v: FilterValues, p: string, pw: number, ph: number): M3 {
  const sx = num(v, p + "transform_scale_x") / 100, sy = bool(v, p + "transform_keep_scale_aspect") ? sx : num(v, p + "transform_scale_y") / 100;
  const px = num(v, p + "transform_offset_x"), py = num(v, p + "transform_offset_y");
  const shX = num(v, p + "transform_shear_x") / 100, shY = num(v, p + "transform_shear_y") / 100;
  const rx = num(v, p + "transform_rotation_x"), ry = num(v, p + "transform_rotation_y"), rz = num(v, p + "transform_rotation_z");
  const t = ident();
  shear(t, shX, shY);
  scale(t, sx, sy);
  if (bool(v, p + "transform_align_to_pixel_grid") && fuzzyNull(rx) && fuzzyNull(ry) && pw > 0 && ph > 0) {
    // (the repeated rect, some patterns across, kept on whole pixels: its two sides rounded and moved apart when they line up)
    rotate(t, rz);
    const ax = Math.max(1, num(v, p + "transform_align_to_pixel_grid_x")) * pw, ay = Math.max(1, num(v, p + "transform_align_to_pixel_grid_y")) * ph;
    const [v1x, v1y, v2x, v2y] = alignedSides(t, ax, ay);
    const a = Float64Array.of(v1x / ax, v1y / ax, v2x / ay, v2y / ay, 0, 0);
    translate(a, qRound(px), qRound(py));
    return m3(a);
  }
  let m = m3(t);
  m = rotate3d(m, rx, "x");
  m = rotate3d(m, ry, "y");
  const z = ident();
  rotate(z, rz);
  m = before(m3(z), m);
  return before(Float64Array.of(1, 0, 0, 0, 1, 0, px, py, 1), m);
}

/** The pattern's pixels, as grey and alpha when the target is grey (the original converts the pattern to the target's colours first). */
function patternPixels(img: FilterImage, gray: boolean): Uint8ClampedArray {
  if (!gray) return img.data;
  const d = new Uint8ClampedArray(img.data);
  for (let i = 0; i < d.length; i += 4) d[i] = d[i + 1] = d[i + 2] = grayOf(d[i]!, d[i + 1]!, d[i + 2]!);
  return d;
}

/** The pattern repeated over the box through the transform (pixels outside the pattern wrap round, as its repeat). */
export function fillPattern(out: Uint8ClampedArray, w: number, h: number, x0: number, y0: number, img: FilterImage, gray: boolean, t: M3): void {
  const pw = img.width, ph = img.height, d = patternPixels(img, gray);
  const wrapX = (x: number): number => ((x % pw) + pw) % pw, wrapY = (y: number): number => ((y % ph) + ph) % ph;
  const fz = (x: number): boolean => Math.abs(x) <= 1e-12;
  const projective = !fz(t[2]!) || !fz(t[5]!) || !fz(t[8]! - 1), turns = !fz(t[1]!) || !fz(t[3]!), scales = !fz(t[0]! - 1) || !fz(t[4]! - 1);
  if (!projective && !turns && !scales) {
    // (no transform but a move: the pattern's own pixels, moved by whole pixels)
    const tx = qRound(t[6]!), ty = qRound(t[7]!);
    for (let y = 0, i = 0; y < h; y++) {
      const row = wrapY(y0 + y - ty) * pw;
      for (let x = 0; x < w; x++, i += 4) {
        const o = (row + wrapX(x0 + x - tx)) * 4;
        out[i] = d[o]!;
        out[i + 1] = d[o + 1]!;
        out[i + 2] = d[o + 2]!;
        out[i + 3] = d[o + 3]!;
      }
    }
    return;
  }
  const b = inverse3(t) ?? Float64Array.of(1, 0, 0, 0, 1, 0, 0, 0, 1);
  const wt = new Int32Array(4), at = new Int32Array(4);
  for (let y = 0, i = 0; y < h; y++)
    for (let x = 0; x < w; x++, i += 4) {
      const X = x0 + x, Y = y0 + y;
      let sx = b[0]! * X + b[3]! * Y + b[6]!, sy = b[1]! * X + b[4]! * Y + b[7]!;
      if (projective) {
        const k = 1 / (b[2]! * X + b[5]! * Y + b[8]!);
        sx *= k;
        sy *= k;
      }
      // (the four pixels round the point, weighted by its place between them in 0..255 shares, mixed by their alpha)
      const fx = Math.floor(sx), fy = Math.floor(sy), hs = sx - fx, vs = sy - fy;
      wt[0] = qRound((1 - hs) * (1 - vs) * 255);
      wt[1] = qRound((1 - vs) * hs * 255);
      wt[2] = qRound(vs * (1 - hs) * 255);
      wt[3] = qRound(hs * vs * 255);
      const xa = wrapX(fx), xb = wrapX(fx + 1), ya = wrapY(fy) * pw, yb = wrapY(fy + 1) * pw;
      at[0] = (ya + xa) * 4;
      at[1] = (ya + xb) * 4;
      at[2] = (yb + xa) * 4;
      at[3] = (yb + xb) * 4;
      let r = 0, g = 0, bl = 0, ta = 0;
      for (let k = 0; k < 4; k++) {
        const o = at[k]!, aw = d[o + 3]! * wt[k]!;
        r += d[o]! * aw;
        g += d[o + 1]! * aw;
        bl += d[o + 2]! * aw;
        ta += aw;
      }
      if (ta <= 0) {
        out[i] = out[i + 1] = out[i + 2] = out[i + 3] = 0;
        continue;
      }
      const sw = wt[0]! + wt[1]! + wt[2]! + wt[3]!;
      out[i] = Math.min(255, Math.floor((r + Math.floor(ta / 2)) / ta));
      out[i + 1] = Math.min(255, Math.floor((g + Math.floor(ta / 2)) / ta));
      out[i + 2] = Math.min(255, Math.floor((bl + Math.floor(ta / 2)) / ta));
      out[i + 3] = Math.min(255, Math.floor((ta + (sw >> 1)) / sw));
    }
}

const TRANSFORM_TAB = "Transform";
const PATTERN: GeneratorDef = {
  id: "pattern",
  name: "Pattern",
  rows: [
    // (sizes and shears as the window shows them, in percent; the original keeps them as fractions)
    range("transform_scale_x", "Size X", 0, 10000, 0.01, 100, [0, 500], { section: TRANSFORM_TAB }),
    range("transform_scale_y", "Size Y", 0, 10000, 0.01, 100, [0, 500], { section: TRANSFORM_TAB }),
    range("transform_offset_x", "Position X", -10000, 10000, 1, 0, [-500, 500], { section: TRANSFORM_TAB }),
    range("transform_offset_y", "Position Y", -10000, 10000, 1, 0, [-500, 500], { section: TRANSFORM_TAB }),
    range("transform_shear_x", "Shear X", -500, 500, 0.01, 0, [-100, 100], { section: TRANSFORM_TAB }),
    range("transform_shear_y", "Shear Y", -500, 500, 0.01, 0, [-100, 100], { section: TRANSFORM_TAB }),
    range("transform_rotation_z", "Rotation", 0, 360, 0.01, 0, [0, 360], { section: TRANSFORM_TAB }),
    { k: "transform_align_to_pixel_grid", t: "toggle", label: "Align to Pixel Grid", def: false, section: TRANSFORM_TAB },
    range("transform_align_to_pixel_grid_x", "Every n repetitions horizontally", 1, 20, 1, 1, [1, 20], { section: TRANSFORM_TAB }),
    range("transform_align_to_pixel_grid_y", "Every n repetitions vertically", 1, 20, 1, 1, [1, 20], { section: TRANSFORM_TAB }),
  ],
  // (the original's window hides its turns round the x and y axes; they stay at 0 and are still honoured when set)
  hidden: { pattern: "Grid01.pat", transform_keep_scale_aspect: true, transform_rotation_x: 0, transform_rotation_y: 0 },
  links: [{ key: "transform_keep_scale_aspect", a: "transform_scale_x", b: "transform_scale_y" }],
  widgets: [{ kind: "pattern", key: "pattern" }],
  fill(io) {
    const p = io.p ?? "", img = io.res?.[p + "pattern"] as FilterImage | null | undefined;
    // (no pattern: nothing painted, the target left clear)
    if (!img || !img.width || !img.height) return void io.out.fill(0, 0, io.w * io.h * 4);
    fillPattern(io.out, io.w, io.h, io.x0, io.y0, img, !!io.gray, patternTransform(io.v, p, img.width, img.height));
  },
};

// ————————————————————————————————————————— Multigrid —————————————————————————————————————————
// The original's multigrid pattern: de Bruijn's multigrid tiling of rhombs (at 5 dimensions a Penrose tiling). Sets of parallel lines at
// equal angles cross; each crossing is a rhomb, placed by the line indices round it, drawn shrunk by the line width over the line colour,
// coloured from a gradient by its shape, its lines and its distance from the middle, optionally with connector marks. It is drawn from
// the box's own corner at the box's size, as the original draws it.

type Pt2 = [number, number];
interface Rhomb {
  shape: Pt2[];
  p1: number;
  p2: number;
  l1: number;
  l2: number;
}

/** The rhombs of the multigrid: `lines` sets of 2 × `divisions` + 1 parallel lines, each crossing of two lines a rhomb (in grid units). */
export function multigridRhombs(lines: number, divisions: number, offset: number): Rhomb[] {
  const out: Rhomb[] = [], total = divisions * 2 + 1, angles: number[] = [];
  for (let i = 0; i < lines; i++) angles.push(2 * (Math.PI / lines) * i);
  const vertex = (idx: readonly number[]): Pt2 => {
    let x = 0, y = 0;
    for (let i = 0; i < idx.length; i++) (x += idx[i]! * Math.cos(angles[i]!)), (y += idx[i]! * Math.sin(angles[i]!));
    return [x, y];
  };
  for (let i = 0; i < lines; i++) {
    const a1 = angles[i]!, p1x = total * Math.cos(a1), p1y = -total * Math.sin(a1);
    for (let q1 = 0; q1 < total; q1++) {
      const i1 = divisions - q1, o1x = (i1 + offset) * Math.sin(a1), o1y = (i1 + offset) * Math.cos(a1);
      const ax = p1x + o1x, ay = p1y + o1y, dax = -2 * p1x, day = -2 * p1y;
      for (let k = i + 1; k < lines; k++) {
        const a2 = angles[k]!, p3x = total * Math.cos(a2), p3y = -total * Math.sin(a2);
        for (let q2 = 0; q2 < total; q2++) {
          const i2 = divisions - q2, o2x = (i2 + offset) * Math.sin(a2), o2y = (i2 + offset) * Math.cos(a2);
          // (the two lines' crossing within both, as the toolkit's bounded line intersection)
          const bx = 2 * p3x, by = 2 * p3y, cx = ax - (p3x + o2x), cy = ay - (p3y + o2y);
          const den = day * bx - dax * by;
          if (den === 0 || !Number.isFinite(den)) continue;
          const rec = 1 / den, na = (by * cx - bx * cy) * rec;
          if (na < 0 || na > 1) continue;
          const nb = (dax * cy - day * cx) * rec;
          if (nb < 0 || nb > 1) continue;
          const X = ax + dax * na, Y = ay + day * na;
          const idx = angles.map((a) => Math.floor(X * Math.sin(a) + Y * Math.cos(a) - offset + 1));
          const at = (u: number, w: number): Pt2 => ((idx[i] = u), (idx[k] = w), vertex(idx));
          const shape = [at(i1 + 1, i2 + 1), at(i1, i2 + 1), at(i1, i2), at(i1 + 1, i2), at(i1 + 1, i2 + 1)];
          out.push({ shape, p1: i1, p2: i2, l1: i, l2: k });
        }
      }
    }
  }
  return out;
}

/** The share (0 to 1) of the pixel square at `x`, `y` that a convex polygon covers (its area, exactly, as anti-aliased filling gives it). */
const CLIP_A = new Float64Array(40), CLIP_B = new Float64Array(40);
function convexCover(poly: readonly Pt2[], x: number, y: number): number {
  let n = poly.length, src = CLIP_A, dst = CLIP_B;
  for (let i = 0; i < n; i++) (src[i * 2] = poly[i]![0]), (src[i * 2 + 1] = poly[i]![1]);
  // (the polygon cut by each side of the square in turn)
  for (let side = 0; side < 4 && n > 0; side++) {
    const axis = side & 1, lim = side < 2 ? (axis ? y : x) : (axis ? y + 1 : x + 1), keepAbove = side < 2;
    let m = 0;
    for (let j = 0; j < n; j++) {
      const k = (j + 1) % n, aj = src[j * 2 + axis]!, ak = src[k * 2 + axis]!;
      const inJ = keepAbove ? aj >= lim : aj <= lim, inK = keepAbove ? ak >= lim : ak <= lim;
      if (inJ) (dst[m * 2] = src[j * 2]!), (dst[m * 2 + 1] = src[j * 2 + 1]!), m++;
      if (inJ !== inK && m < 19) {
        const t = (lim - aj) / (ak - aj);
        dst[m * 2] = src[j * 2]! + (src[k * 2]! - src[j * 2]!) * t;
        dst[m * 2 + 1] = src[j * 2 + 1]! + (src[k * 2 + 1]! - src[j * 2 + 1]!) * t;
        m++;
      }
    }
    [src, dst] = [dst, src];
    n = m;
  }
  let a = 0;
  for (let j = 0; j < n; j++) {
    const k = (j + 1) % n;
    a += src[j * 2]! * src[k * 2 + 1]! - src[k * 2]! * src[j * 2 + 1]!;
  }
  return Math.abs(a) / 2;
}

/** A colour laid over the target where a shape covers it (`cover`: its share of a pixel), as the original fills a path: an anti-aliased mask
 *  (0..255) over which the colour goes "over". `c`: the colour (grey thrice for a grey target). */
function fillCover(buf: Uint8ClampedArray, W: number, H: number, box: readonly number[], c: readonly number[], cover: (x: number, y: number) => number): void {
  const x0 = Math.max(0, Math.floor(box[0]!) - 1), y0 = Math.max(0, Math.floor(box[1]!) - 1), x1 = Math.min(W, Math.ceil(box[2]!) + 1), y1 = Math.min(H, Math.ceil(box[3]!) + 1);
  for (let y = y0; y < y1; y++)
    for (let x = x0, i = (y * W + x0) * 4; x < x1; x++, i += 4) {
      const m = Math.round(clamp(cover(x, y), 0, 1) * 255);
      if (m === 0) continue;
      for (let k = 0; k < 3; k++) buf[i + k] = m === 255 ? c[k]! : blend8(c[k]!, buf[i + k]!, m);
      buf[i + 3] = buf[i + 3]! + mul8(255 - buf[i + 3]!, m);
    }
}
/** The share of a pixel inside a shape known only point by point (16 × 16 points where its corners and middle do not agree). */
function sampledCover(inside: (x: number, y: number) => boolean): (x: number, y: number) => number {
  return (x, y) => {
    const a = inside(x + 0.5, y + 0.5);
    if (inside(x + 0.02, y + 0.02) === a && inside(x + 0.98, y + 0.02) === a && inside(x + 0.02, y + 0.98) === a && inside(x + 0.98, y + 0.98) === a) return a ? 1 : 0;
    let n = 0;
    for (let j = 0; j < 16; j++) for (let i = 0; i < 16; i++) if (inside(x + (i + 0.5) / 16, y + (j + 0.5) / 16)) n++;
    return n / 256;
  };
}
/** Whether a point is inside a convex polygon (its corners in either turning order). */
function inConvex(poly: readonly Pt2[], x: number, y: number): boolean {
  let sign = 0;
  for (let i = 0; i < poly.length - 1; i++) {
    const [ax, ay] = poly[i]!, [bx, by] = poly[i + 1]!, c = (bx - ax) * (y - ay) - (by - ay) * (x - ax);
    if (c === 0) continue;
    if (sign === 0) sign = Math.sign(c);
    else if (Math.sign(c) !== sign) return false;
  }
  return true;
}
const boxOf = (pts: readonly Pt2[]): [number, number, number, number] => {
  let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity;
  for (const [x, y] of pts) (a = Math.min(a, x)), (b = Math.min(b, y)), (c = Math.max(c, x)), (d = Math.max(d, y));
  return [a, b, c, d];
};
/** Whether a convex polygon overlaps the rect 0..W × 0..H (no side of either separates them). */
function overlapsRect(poly: readonly Pt2[], W: number, H: number): boolean {
  const [a, b, c, d] = boxOf(poly);
  if (c < 0 || d < 0 || a > W || b > H) return false;
  const corners: Pt2[] = [[0, 0], [W, 0], [W, H], [0, H]];
  for (let i = 0; i < poly.length - 1; i++) {
    const [ax, ay] = poly[i]!, [bx, by] = poly[i + 1]!, nx = by - ay, ny = ax - bx;
    let own = 0;
    for (const [px, py] of poly) own += Math.sign((px - ax) * nx + (py - ay) * ny);
    if (own === 0) continue;
    if (corners.every(([px, py]) => Math.sign((px - ax) * nx + (py - ay) * ny) === -Math.sign(own))) return false;
  }
  return true;
}
/** A line's angle in degrees as the toolkit reads it: counter-clockwise from the x axis, y down, 0 to 360. */
const lineAngle = (ax: number, ay: number, bx: number, by: number): number => {
  const t = (Math.atan2(-(by - ay), bx - ax) * 180) / Math.PI;
  return t < 0 ? t + 360 : t;
};
/** The multigrid's default gradient: green to blue. */
const GREEN_TO_BLUE: Gradient = { kind: "stops", name: "", stops: [{ pos: 0, colour: [0, 1, 0, 1], type: "colour" }, { pos: 1, colour: [0, 0, 1, 1], type: "colour" }] };

function multigridFill(io: GeneratorIO): void {
  const p = io.p ?? "", v = io.v, gray = !!io.gray, W = io.w, H = io.h;
  const g = (io.res?.[p + "gradient"] as Gradient | null | undefined) ?? GREEN_TO_BLUE;
  const divisions = Math.trunc(num(v, p + "divisions")), dims = Math.max(1, Math.trunc(num(v, p + "dimensions"))), offset = num(v, p + "offset");
  const lineWidth = Math.trunc(num(v, p + "lineWidth")), ratio = num(v, p + "colorRatio"), index = num(v, p + "colorIndex"), intersect = num(v, p + "colorIntersect");
  const connector = Math.trunc(num(v, p + "connectorType")), cw = Math.trunc(num(v, p + "connectorWidth")) * 0.5;
  const buf = new Uint8ClampedArray(W * H * 4), line = colourOf(str(v, p + "lineColor"), gray), conn = colourOf(str(v, p + "connectorColor"), gray);
  for (let i = 0; i < buf.length; i += 4) (buf[i] = line[0]!), (buf[i + 1] = line[1]!), (buf[i + 2] = line[2]!), (buf[i + 3] = 255);
  const scaleBy = Math.hypot(W, H) / 2 / divisions;
  if (divisions > 0 && Number.isFinite(scaleBy)) {
    // (grid units to pixels: turned by half a sector when the dimensions are odd, scaled, centred)
    const rot = dims % 2 > 0 ? (Math.PI / dims) * 0.5 : 0, cr = Math.cos(rot) * scaleBy, sr = Math.sin(rot) * scaleBy;
    const k = Math.max(1 - lineWidth / scaleBy, 0);
    const colour = (t: number): number[] => {
      const c = (g.kind === "segments" ? colourAt(g, clamp(t, 0, 1)) : colourAt(g, t)) ?? [0, 0, 0, 1];
      const r = toU8(c[0]), gg = toU8(c[1]), b = toU8(c[2]);
      if (!gray) return [r, gg, b];
      const y = grayOf(r, gg, b);
      return [y, y, y];
    };
    for (const rh of multigridRhombs(dims, divisions, offset)) {
      let shape: Pt2[] = rh.shape.map(([x, y]) => [x * cr - y * sr + W / 2, x * sr + y * cr + H / 2]);
      const cx = (shape[0]![0] + shape[1]![0] + shape[2]![0] + shape[3]![0]) / 4, cy = (shape[0]![1] + shape[1]![1] + shape[2]![1] + shape[3]![1]) / 4;
      // (shrunk round its middle by the line width; the filled outline is shrunk that way twice, as the original's)
      const shrink = (q: Pt2[]): Pt2[] => q.map(([x, y]) => [x * k + (cx - cx * k), y * k + (cy - cy * k)]);
      shape = shrink(shape);
      const bb = boxOf(shape);
      if (!(bb[2]! - bb[0]! > 0) || !overlapsRect(shape, W, H)) continue;
      const fillPoly = shrink(shape);
      const w1 = Math.hypot(shape[0]![0] - shape[2]![0], shape[0]![1] - shape[2]![1]), w2 = Math.hypot(shape[1]![0] - shape[3]![0], shape[1]![1] - shape[3]![1]);
      const shapeRatio = Math.min(w1, w2) / Math.max(w1, w2), interRatio = (rh.l1 / dims + rh.l2 / dims) * 0.5;
      const indexRatio = (1 - Math.abs(rh.p1 / (divisions / 2))) * (1 - Math.abs(rh.p2 / (divisions / 2)));
      let t = 1;
      t *= ratio >= 0 ? 1 - shapeRatio * ratio : 1 - (1 - shapeRatio) * Math.abs(ratio);
      t *= intersect >= 0 ? 1 - interRatio * intersect : 1 - (1 - interRatio) * Math.abs(intersect);
      t *= index >= 0 ? 1 - indexRatio * index : 1 - (1 - indexRatio) * Math.abs(index);
      const poly4 = fillPoly.slice(0, 4), inFill = (x: number, y: number): boolean => inConvex(fillPoly, x, y);
      // (a pixel with all four corners inside is wholly covered; others get the share the rhomb covers)
      fillCover(buf, W, H, boxOf(fillPoly), colour(t), (x, y) => (inFill(x, y) && inFill(x + 1, y) && inFill(x, y + 1) && inFill(x + 1, y + 1) ? 1 : convexCover(poly4, x, y)));
      if (connector === 0) continue;
      const inRh = inFill;
      const lower = cw / scaleBy, s = shape;
      const at = (a: Pt2, b: Pt2, u: number): Pt2 => [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u];
      let inside: (x: number, y: number) => boolean, box: readonly number[];
      if (connector === 3) {
        // Cross Shape: two bands joining the middles of opposite sides
        const q1 = [at(s[0]!, s[1]!, 0.5 - lower), at(s[0]!, s[1]!, 0.5 + lower), at(s[2]!, s[3]!, 0.5 - lower), at(s[2]!, s[3]!, 0.5 + lower)];
        const q2 = [at(s[1]!, s[2]!, 0.5 - lower), at(s[1]!, s[2]!, 0.5 + lower), at(s[3]!, s[0]!, 0.5 - lower), at(s[3]!, s[0]!, 0.5 + lower)];
        inside = (x, y) => inPolygon(q1, x, y) || inPolygon(q2, x, y);
        box = boxOf([...q1, ...q2]);
      } else if (connector === 5) {
        // Corner Dot: a dot on each corner, inside the rhomb
        inside = (x, y) => inRh(x, y) && s.slice(0, 4).some(([px, py]) => (x - px) ** 2 + (y - py) ** 2 <= cw * cw);
        box = boxOf(fillPoly);
      } else if (connector === 4) {
        // Center Dot
        inside = (x, y) => (x - cx) ** 2 + (y - cy) ** 2 <= cw * cw;
        box = [cx - cw, cy - cw, cx + cw, cy + cw];
      } else {
        // Acute or Obtuse Angles: a band round each such corner at half the side's length, inside the rhomb
        const rings: Array<[number, number, number, number]> = [];
        for (let i = 1; i < s.length; i++) {
          const cur = s[i]!, prev = s[i - 1]!, next = i === 4 ? s[1]! : s[i + 1]!;
          const diff = Math.abs(((Math.abs(lineAngle(cur[0], cur[1], prev[0], prev[1]) - lineAngle(cur[0], cur[1], next[0], next[1])) + 180) % 360) - 180);
          if (Math.round(diff) === 90 || (diff > 90 && connector === 1) || (diff < 90 && connector === 2)) continue;
          const half = Math.hypot(prev[0] - cur[0], prev[1] - cur[1]) * 0.5;
          rings.push([cur[0], cur[1], Math.abs(half - cw), half + cw]);
        }
        inside = (x, y) => inRh(x, y) && rings.some(([px, py, r0, r1]) => {
          const d = (x - px) ** 2 + (y - py) ** 2;
          return d <= r1 * r1 !== d <= r0 * r0;
        });
        box = boxOf(fillPoly);
      }
      fillCover(buf, W, H, box, conn, sampledCover(inside));
    }
  }
  // (drawn at the box's size from the image's corner, as the original; the rest of the box is left clear)
  const out = io.out;
  for (let y = 0, i = 0; y < io.h; y++)
    for (let x = 0; x < io.w; x++, i += 4) {
      const X = io.x0 + x, Y = io.y0 + y;
      if (X >= W || Y >= H) {
        out[i] = out[i + 1] = out[i + 2] = out[i + 3] = 0;
        continue;
      }
      const o = (Y * W + X) * 4;
      out[i] = buf[o]!;
      out[i + 1] = buf[o + 1]!;
      out[i + 2] = buf[o + 2]!;
      out[i + 3] = buf[o + 3]!;
    }
}
/** Whether a point is inside a polygon by the non-zero winding rule (closed from its last corner to its first). */
function inPolygon(poly: readonly Pt2[], x: number, y: number): boolean {
  let wn = 0;
  for (let i = 0; i < poly.length; i++) {
    const [ax, ay] = poly[i]!, [bx, by] = poly[(i + 1) % poly.length]!;
    const c = (bx - ax) * (y - ay) - (x - ax) * (by - ay);
    if (ay <= y) {
      if (by > y && c > 0) wn++;
    } else if (by <= y && c < 0) wn--;
  }
  return wn !== 0;
}

const SHAPES = "Shapes", LINES = "Lines", COLORS = "Colors";
const MULTIGRID: GeneratorDef = {
  id: "multigrid",
  bands: false,
  name: "Multigrid",
  rows: [
    range("dimensions", "Dimensions", 3, 36, 1, 5, [3, 36], { section: SHAPES }),
    range("divisions", "Divisions", 0, 100, 1, 5, [0, 100], { section: SHAPES }),
    range("offset", "Offset", 0.01, 0.49, 0.01, 0.2, [0.01, 0.49], { section: SHAPES }),
    range("lineWidth", "Line Width", 0, 99, 1, 1, [0, 99], { section: LINES }),
    { k: "connectorType", t: "choice", label: "Type", opts: [["0", "No Connectors"], ["1", "Acute Angles"], ["2", "Obtuse Angles"], ["3", "Cross Shape"], ["4", "Center Dot"], ["5", "Corner Dot"]], def: "0", dropdown: true, section: `${LINES} › Connector Lines` },
    range("connectorWidth", "Width", 0, 99, 1, 1, [0, 99], { section: `${LINES} › Connector Lines` }),
    { k: "lineColor", t: "colour", label: "Lines", def: "#000000", section: COLORS },
    { k: "connectorColor", t: "colour", label: "Connector", def: "#000000", section: COLORS },
    range("colorRatio", "Ratio", -2, 2, 0.01, 1, [-2, 2], { section: `${COLORS} › Color Factors` }),
    range("colorIntersect", "Intersect", -2, 2, 0.01, 0, [-2, 2], { section: `${COLORS} › Color Factors` }),
    range("colorIndex", "Index", -2, 2, 0.01, 0, [-2, 2], { section: `${COLORS} › Color Factors` }),
  ],
  // (the original edits its gradient in place; here it is a gradient resource picked, green to blue while none is)
  widgets: [{ kind: "gradient", key: "gradient" }],
  fill: multigridFill,
};

/** The generators, ordered by id as the original's lists show them (SeExpr, another build's, goes between Screentone and Simplex Noise). */
export const GENERATORS: readonly GeneratorDef[] = [COLOR, GRADIENT, MULTIGRID, PATTERN, SCREENTONE, SIMPLEX];

/** The screentone's screen value (0 to 1) at a painting pixel for the settings under `p` (null: no screen for that shape). */
export const screentoneSampler = (v: FilterValues, p = ""): ((x: number, y: number) => number) | null => samplerOf(screenCfg(v, p));
