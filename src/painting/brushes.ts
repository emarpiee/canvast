/**
 * Brushes. A brush is its tip (`tip.ts`), how far apart its dabs go, and options that change each dab as it is painted: its size,
 * opacity, flow, ratio, rotation, spacing, scatter, softness, mirroring, sharpness and texture. Each option has a value and may follow
 * the pen through sensors (pressure, speed, the drawing's direction, the pen's twist and tilt, chance, how far or how long the stroke
 * has gone), each read through its own curve; several sensors are put together by multiplying (or adding, the most, the least, the
 * difference). This is the brush model of brush files, so a brush brought in from one paints as it did there.
 *
 * Paint brushes either wash (dabs pile up only to the stroke's opacity, laid on the layer at once) or build up (each dab laid at its
 * opacity and flow, so overlaps darken). Smudge brushes push the paint that is there (smearing: drag it along; dulling: mix in the
 * colour sampled where the last dab was; with the paint colour added by their colour rate); blur brushes soften it. Any of them
 * erases with its tip when the eraser is on (E).
 */
import { type Curve, LINEAR, curveAt } from "./curve";
import { type AutoTip, type Tip, autoTip } from "./tip";
import type { PresetSettings } from "./preset";
import { penSettings } from "./smoothing";

/** A tag as a person reads it: the original's own tags (“★ My Favorites”) keep their name in its files and are shown in British spelling. */
export const tagLabel = (t: string): string => t.replace(/\bFavorite/g, "Favourite").replace(/\bColor/g, "Colour");

export type BrushKind = "paint" | "smudge" | "blur" | "sketch" | "spray" | "curve" | "grid" | "particle" | "hatching" | "deform" | "quick" | "shape" | "clone" | "tangent" | "bristle" | "mypaint";
/** The bristle engine's own settings (the original's defaults): its hairs (made from the tip's picture) and their ink. */
export interface BristleSettings {
  mousePressure: boolean;
  scale: number;
  random: number;
  shear: number;
  /** 0 to 100 (%): a part of the tip's pixels that become hairs. */
  density: number;
  threshold: boolean;
  antialias: boolean;
  compositing: boolean;
  connected: boolean;
  depletion: boolean;
  inkAmount: number;
  saturation: boolean;
  opacity: boolean;
  weights: boolean;
  pressureWeight: number;
  lengthWeight: number;
  inkWeight: number;
  depletionWeight: number;
  soak: boolean;
  /** "x,y;x,y;": how much ink is gone along a hair's way. */
  curve: string;
}
export const BRISTLE_DEFAULTS: BristleSettings = {
  mousePressure: false, scale: 2, random: 2, shear: 0, density: 100, threshold: false, antialias: false, compositing: false, connected: false,
  depletion: false, inkAmount: 1024, saturation: false, opacity: true, weights: false, pressureWeight: 50, lengthWeight: 50, inkWeight: 50, depletionWeight: 50, soak: false, curve: "0,0;1,1;",
};
/** The tangent normal engine's own settings (the original's defaults): which way each channel reads the normal, and where it comes from. */
export interface TangentSettings {
  /** Each channel: 0 +X, 1 -X, 2 +Y, 3 -Y, 4 +Z, 5 -Z. */
  red: number;
  green: number;
  blue: number;
  /** 0 the pen's tilt, 1 the stroke's direction, 2 the pen's twist, 3 tilt and direction mixed. */
  direction: number;
  /** 0 to 100 (%). */
  elevation: number;
  mix: number;
}
export const TANGENT_DEFAULTS: TangentSettings = { red: 0, green: 2, blue: 4, direction: 0, elevation: 100, mix: 50 };

/** A dab's colour (0 to 255) as the tangent normal engine makes it from the pen, the view turned by `view` degrees, as the original's. */
export function tangentColour(t: TangentSettings, d: DabInput, view: number): [number, number, number] {
  const tx = d.tiltX, ty = d.tiltY, sign = (v: number): number => (v >= 0 ? 1 : -1);
  // (straight up: the original's neutral, a 3 o'clock tilt)
  const tiltDir = ((((tx === 0 && ty === 0 ? -sign(tx) * sign(ty) * Math.PI * 0.5 : Math.atan2(-tx, ty)) / (2 * Math.PI) + 0.5) * 360 + penSettings.tiltOffset) % 360 + 360) % 360;
  const bx = Math.max(-1, Math.min(1, tx / 60)), by = Math.max(-1, Math.min(1, ty / 60)), e = Math.sqrt(1 + (Math.abs(bx) > Math.abs(by) ? by * by : bx * bx));
  const tiltElev = (Math.acos(Math.min(1, Math.hypot(bx, by) / e)) / (Math.PI * 0.5)) * 90, drawn = (0.75 + d.angle / (2 * Math.PI)) * 360;
  let direction = t.direction === 1 ? drawn : t.direction === 2 ? d.twist : t.direction === 3 ? tiltDir * (1 - t.mix / 100) + drawn * (t.mix / 100) : tiltDir;
  let elevation = t.direction === 1 ? 0 : tiltElev;
  if (t.direction !== 1) direction = ((((direction - view) % 360) + 360) % 360);
  elevation = Math.trunc(elevation * (t.elevation / 100) + (90 - (t.elevation * 90) / 100));
  const dr = (direction * Math.PI) / 180, er = (elevation * Math.PI) / 180;
  const h = 0.5 + Math.cos(er) * Math.sin(dr) * 0.5, v = 0.5 + Math.cos(er) * Math.cos(dr) * 0.5, z = Math.sin(er);
  const pick = (i: number): number => [h, 1 - h, v, 1 - v, z, 1 - z][i] ?? 0;
  return [pick(t.red), pick(t.green), pick(t.blue)].map((c) => Math.round(Math.max(0, Math.min(1, c)) * 255)) as [number, number, number];
}
/** The clone engine's own settings (the original's defaults); where it copies from is Ctrl+click on the painting, not kept here. */
export interface CloneSettings {
  healing: boolean;
  /** The source moves with the brush (else every dab copies from the source point). */
  moveSource: boolean;
  /** Every stroke starts again from the source point. */
  resetSource: boolean;
  /** Copies what every visible layer shows (else the layer the source was picked on). */
  fromAll: boolean;
}
export const CLONE_DEFAULTS: CloneSettings = { healing: false, moveSource: true, resetSource: false, fromAll: false };
/** The filters a Filter brush can paint with: those the original marks as able to paint, by its ids. */
export const FILTER_BRUSH_IDS: readonly string[] = [
  "asc-cdl", "blur", "burn", "colorbalance", "colortoalpha", "crosschannel", "desaturate", "dodge", "edge detection", "gaussian blur", "gaussianhighpass", "gradientmap", "halftone", "height to normal",
  "hsvadjustment", "indexcolors", "invert", "lens blur", "levels", "maximize", "minimize", "motion blur", "noise", "normalize", "oilpaint", "palettize", "perchannel", "phongbumpmap", "pixelize",
  "posterize", "randompick", "sharpen", "smalltiles", "unsharp",
];
/** The Filter engine's own settings: its filter, the filter's settings (as the preset keeps them, words by name), and Smudge mode
 *  (each dab's result kept under the next, as the original's). */
export interface FilterBrushSettings {
  id: string;
  values: Readonly<Record<string, string | number | boolean>>;
  smudge: boolean;
}
export const FILTER_BRUSH_DEFAULTS: FilterBrushSettings = { id: "blur", values: {}, smudge: false };
/** The shape engine's own settings (the original's defaults): how the outline is made from the pen's way, and how it is filled. */
export interface ShapeSettings {
  speed: boolean;
  /** 0 to 100 (%). */
  speedValue: number;
  smooth: boolean;
  /** In px. */
  smoothValue: number;
  displace: boolean;
  /** 0 to 100 (%). */
  displaceValue: number;
  winding: boolean;
  hardEdge: boolean;
}
export const SHAPE_DEFAULTS: ShapeSettings = { speed: false, speedValue: 50, smooth: true, smoothValue: 20, displace: false, displaceValue: 50, winding: true, hardEdge: false };
/** The deform engine's own settings (the original's defaults): its brush's shape and spacing, and how it moves the paint under it. */
export interface DeformSettings {
  diameter: number;
  aspect: number;
  rotation: number;
  scale: number;
  spacing: number;
  /** A part of the pixels moved (0 to 1). */
  density: number;
  jitter: boolean;
  jitterAmount: number;
  /** 1 grow, 2 shrink, 3 swirl clockwise, 4 swirl counter-clockwise, 5 move, 6 and 7 lens, 8 colour deformation (the original's numbers). */
  mode: number;
  amount: number;
  bilinear: boolean;
  useOldData: boolean;
}
export const DEFORM_DEFAULTS: DeformSettings = { diameter: 20, aspect: 1, rotation: 0, scale: 1, spacing: 0.3, density: 1, jitter: false, jitterAmount: 0, mode: 1, amount: 0.2, bilinear: false, useOldData: false };
/** The hatching engine's own settings (the original's defaults): its lines' angle, separation, thickness and origin, and how it crosses them. */
export interface HatchingSettings {
  angle: number;
  separation: number;
  thickness: number;
  originX: number;
  originY: number;
  /** 0 none, 1 perpendicular plane only, 2 -45° then +45°, 3 +45° then -45°, 4 moiré pattern. */
  crosshatching: number;
  intervals: number;
  antialias: boolean;
  background: boolean;
  subpixel: boolean;
}
export const HATCHING_DEFAULTS: HatchingSettings = { angle: -60, separation: 6, thickness: 1, originX: 50, originY: 50, crosshatching: 0, intervals: 2, antialias: false, background: false, subpixel: false };
/** The particle engine's own settings (the original's defaults): its particles, the steps each move takes, their pull, gravity and weight. */
export interface ParticleSettings {
  count: number;
  iterations: number;
  gravity: number;
  weight: number;
  scaleX: number;
  scaleY: number;
}
export const PARTICLE_DEFAULTS: ParticleSettings = { count: 50, iterations: 10, gravity: 0.989, weight: 0.2, scaleX: 0.3, scaleY: 0.3 };
/** The curve engine's own settings (the original's defaults): its line width, how many of the pen's last points its curves pass, their opacity. */
export interface CurveSettings {
  makeConnection: boolean;
  smoothing: boolean;
  history: number;
  lineWidth: number;
  opacity: number;
}
export const CURVE_DEFAULTS: CurveSettings = { makeConnection: false, smoothing: false, history: 30, lineWidth: 1, opacity: 1 };
/** The Color options of the spray and grid engines (the original's ColorOption/… keys). */
export interface ParticleColour { randomHSV: boolean; hue: number; saturation: number; value: number; randomOpacity: boolean; perParticle: boolean; fillBackground: boolean; sample: boolean; mixBackground: boolean }
/** The grid engine's own settings (the original's defaults): its cells, their division and borders, and the shape drawn in each. */
export interface GridSettings {
  diameter: number;
  width: number;
  height: number;
  hOffset: number;
  vOffset: number;
  division: number;
  pressureDivision: boolean;
  scale: number;
  vBorder: number;
  hBorder: number;
  randomBorder: boolean;
  /** 0 ellipse, 1 rectangle, 2 line, 3 pixel, 4 anti-aliased pixel (the original's names; the last two draw lines). */
  shape: number;
  colour: ParticleColour;
}
export const GRID_BRUSH_DEFAULTS: GridSettings = {
  diameter: 25, width: 25, height: 25, hOffset: 0, vOffset: 0, division: 2, pressureDivision: false, scale: 1, vBorder: 0, hBorder: 0, randomBorder: false, shape: 0,
  colour: { randomHSV: false, hue: 0, saturation: 0, value: 0, randomOpacity: false, perParticle: false, fillBackground: false, sample: false, mixBackground: false },
};
/** How the spray engine spreads its particles: round the centre (angular) and out from it (radial), as the original's. */
export type SprayRadial = "uniform" | "gaussian" | "cluster" | "curve";
/** The spray engine's own settings, as brush files keep them (the original's defaults). */
export interface SpraySettings {
  /** The spray area: its diameter (px), aspect ratio, angle (degrees), scale, spacing (a part of the radius), jitter. */
  diameter: number;
  aspect: number;
  rotation: number;
  scale: number;
  spacing: number;
  jitter: boolean;
  jitterAmount: number;
  /** Particles: a count, or a density (a part of the area's pixels). */
  useDensity: boolean;
  count: number;
  coverage: number;
  angular: { type: "uniform" | "curve"; curve: string; repeat: number };
  radial: { type: SprayRadial; std: number; cluster: number; curve: string; repeat: number; centerBiased: boolean };
  /** Spray Shape: on, its shape (0 ellipse, 1 rectangle, 2 anti-aliased pixel, 3 pixel, 4 image), size and Proportional; off, the brush tip. */
  shape: { enabled: boolean; kind: number; w: number; h: number; proportional: boolean };
  /** Shape dynamics. */
  dyn: { enabled: boolean; randomSize: boolean; fixedRotation: boolean; fixedAngle: number; randomRotation: boolean; randomWeight: number; followCursor: boolean; followCursorWeight: number; followAngle: boolean; followAngleWeight: number };
  colour: ParticleColour;
  /** The brush tip's own size (the particles with Spray Shape off): the brush's size is the area's diameter, as the original's size slider. */
  tip: number;
}
export const SPRAY_DEFAULTS: SpraySettings = {
  diameter: 100, aspect: 1, rotation: 0, scale: 1, spacing: 0.5, jitter: false, jitterAmount: 1, useDensity: false, count: 12, coverage: 0.003,
  angular: { type: "uniform", curve: "0,1;1,1;", repeat: 1 },
  radial: { type: "uniform", std: 0.5, cluster: 0, curve: "0,1;1,1;", repeat: 1, centerBiased: false },
  shape: { enabled: true, kind: 0, w: 6, h: 6, proportional: false },
  dyn: { enabled: false, randomSize: false, fixedRotation: false, fixedAngle: 0, randomRotation: false, randomWeight: 0, followCursor: false, followCursorWeight: 0, followAngle: false, followAngleWeight: 0 },
  colour: { randomHSV: false, hue: 0, saturation: 0, value: 0, randomOpacity: false, perParticle: false, fillBackground: false, sample: false, mixBackground: false },
  tip: 5,
};
/** The sketch engine's own settings, as brush files keep them (the original's defaults). */
export interface SketchSettings {
  /** Offset scale, % (0 to 200). */
  offset: number;
  /** Density: the chance of a line, 0 to 1. */
  probability: number;
  simpleMode: boolean;
  /** Paint connection line: each move drawn as a line too. */
  makeConnection: boolean;
  magnetify: boolean;
  randomRGB: boolean;
  randomOpacity: boolean;
  distanceOpacity: boolean;
  distanceDensity: boolean;
  antiAliasing: boolean;
  /** Line width, px (1 to 100). */
  lineWidth: number;
}
export const SKETCH_DEFAULTS: SketchSettings = {
  offset: 30, probability: 0.5, simpleMode: false, makeConnection: true, magnetify: true, randomRGB: false, randomOpacity: false, distanceOpacity: false, distanceDensity: true, antiAliasing: false, lineWidth: 1,
};
/** The colour smudge engine's own settings, as brush files keep them. */
export interface SmudgeSettings {
  /** Dulling: one colour sampled where the last dab was (else smearing: the paint itself dragged along). */
  dulling: boolean;
  /** Transparency is smudged too. */
  smearAlpha: boolean;
  /** The newer way of mixing (Use new smudge algorithm). */
  newEngine: boolean;
  /** Overlay Mode: the paint is taken from all the visible layers. */
  overlay: boolean;
  /** A lightness tip's paint thickness: it overwrites the thickness there (smoothing it out when low), or is painted over it (by the
   *  smudge length). */
  thicknessMode: "overwrite" | "overlay";
}
export const SMUDGE_DEFAULTS: SmudgeSettings = { dulling: false, smearAlpha: true, newEngine: false, overlay: false, thicknessMode: "overlay" };

export type SensorId =
  | "pressure" | "pressurein" | "speed" | "drawingangle" | "rotation" | "xtilt" | "ytilt" | "tiltdirection" | "tiltelevation"
  | "perspective" | "tangentialpressure" | "fuzzy" | "fuzzystroke" | "fade" | "distance" | "time";
export const SENSOR_IDS: readonly SensorId[] = ["pressure", "pressurein", "speed", "drawingangle", "rotation", "xtilt", "ytilt", "tiltdirection", "tiltelevation", "perspective", "tangentialpressure", "fuzzy", "fuzzystroke", "fade", "distance", "time"];
export interface Sensor {
  id: SensorId;
  curve: Curve;
  /** fade (dabs), distance (px), time (ms): how long until it reaches 1. */
  length?: number;
  /** fade, distance, time: start again from 0 each length. */
  periodic?: boolean;
  /** drawingangle: degrees added. */
  offset?: number;
  /** drawingangle: the angle the stroke starts in, kept. */
  locked?: boolean;
}
/** How several sensors make one value: multiply, add, the most, the least, the difference. */
export type SensorMix = "multiply" | "add" | "max" | "min" | "difference";
export interface BrushOption {
  /** The option's strength: its value when no sensor lowers it. */
  value: number;
  sensors: readonly Sensor[];
  mix: SensorMix;
}
/** Where a pixel brush's colour comes from, as the original's sources: the paint colour, the gradient, a random colour a dab, a random
 *  colour a pixel, or the current pattern (lined up with the painting, or the same piece in every dab). */
export const COLOUR_SOURCES = ["plain", "gradient", "uniform_random", "total_random", "pattern", "lockedpattern"] as const;
export type ColourSource = (typeof COLOUR_SOURCES)[number];
export type OptionId = "size" | "opacity" | "flow" | "ratio" | "rotation" | "spacing" | "scatter" | "softness" | "mirror" | "sharpness" | "texture" | "smudge" | "colour" | "radius" | "hue" | "saturation" | "value" | "darken" | "mix" | "rate" | "lineWidth" | "offsetScale" | "density" | "curvesOpacity" | "hatchAngle" | "crosshatching" | "separation" | "thickness" | "gradient" | "paintThickness" | "lightnessStrength";

/** The masked brush's modes by the names brush files keep them by. */
export const MASKING_OPS: Readonly<Record<string, TextureMode>> = {
  multiply: "multiply", darken: "darken", overlay: "overlay", dodge: "color-dodge", burn: "color-burn", linear_burn: "linear-burn", linear_dodge: "linear-dodge",
  hard_mix_photoshop: "hard-mix", hard_mix_softer_photoshop: "hard-mix-softer", subtract: "subtract",
};
/** The texturing modes, in the original's order of its own numbers (lightness and gradient colour a pixel brush's dabs; elsewhere they mask as multiply). */
export const TEXTURE_MODES = ["multiply", "subtract", "lightness", "gradient", "darken", "overlay", "color-dodge", "color-burn", "linear-dodge", "linear-burn", "hard-mix", "hard-mix-softer", "height", "linear-height", "height-photoshop", "linear-height-photoshop"] as const;
export type TextureMode = (typeof TEXTURE_MODES)[number];
export interface Texture {
  /** The pattern's name among the painting resources ("grain" is the app's own paper grain). */
  pattern: string;
  scale: number;
  /** -1 to 1, taken from the pattern's lightness. */
  brightness: number;
  contrast: number;
  invert: boolean;
  /** 0 to 1: the grey that stays as it is (0.5 when not set): darker greys spread below middle grey, lighter above, as the original's. */
  neutral?: number;
  /** multiply: dark parts of the pattern hold the paint back; subtract: light parts take it away. */
  mode: TextureMode;
  /** Soft texturing: less texture when the strength is lower. */
  soft?: boolean;
  /** Auto Invert For Eraser: the pattern inverted while erasing. */
  invertOnErase?: boolean;
  /** 0 to 255: outside it the pattern is cut (1: no paint, 2: full paint). */
  cutoff: readonly [left: number, right: number, policy: 0 | 1 | 2];
  offset: readonly [x: number, y: number];
  /** Per stroke, a random offset across the whole pattern in place of `offset`, on each axis that is on (`maxOffset` only bounds the
   * offset's slider, as the original's). */
  random: readonly [x: boolean, y: boolean];
  maxOffset: readonly [x: number, y: number];
}

export interface Brush {
  id: string;
  name: string;
  kind: BrushKind;
  smudge?: SmudgeSettings;
  sketch?: SketchSettings;
  spray?: SpraySettings;
  curve?: CurveSettings;
  grid?: GridSettings;
  particle?: ParticleSettings;
  hatching?: HatchingSettings;
  deform?: DeformSettings;
  shape?: ShapeSettings;
  clone?: CloneSettings;
  tangent?: TangentSettings;
  bristle?: BristleSettings;
  filter?: FilterBrushSettings;
  /** The MyPaint engine's brush: the brush file's whole JSON (its settings' base values and their inputs' points), as the original keeps it. */
  mypaint?: { json: string };
  /** Its tip's width in px at full size. */
  size: number;
  tip: Tip;
  /** How far apart dabs go, as a part of the dab's width and height (when `autoSpacing` is null). */
  spacing: number;
  /** Spacing from the dab's size itself: this × its square root (null: off). */
  autoSpacing: number | null;
  /** The same spacing in every direction (by the dab's larger side). */
  isotropic: boolean;
  /** The spacing worked out again from the pen when it has laid no dab for a while (slowly, its pressure changing), as the original's
   * "Update Between Dabs". */
  spacingUpdates?: boolean;
  /** Dabs pile up only to the opacity (true), or each is laid at its opacity and flow (false: build up). */
  wash: boolean;
  /** Its opacity, 0 to 1. */
  opacity: number;
  /** How much each dab puts down, 0 to 1. */
  flow: number;
  /** The options that are on. */
  options: Partial<Record<OptionId, BrushOption>>;
  scatterAxes: readonly [along: boolean, across: boolean];
  mirror: readonly [horizontal: boolean, vertical: boolean];
  /** The mode its paint is laid with (normal unless the brush says otherwise; erase: it always erases). */
  blend: string;
  texture?: Texture;
  /** Pressure changes the size; at no pressure it is this part of it (null: pressure leaves the size). For the brush's switch. */
  sizePressure: number | null;
  /** Pressure changes the opacity; at no pressure it is this part of it (null: pressure leaves the opacity). */
  opacityPressure: number | null;
  /** For smudge and blur: how strongly (0 to 1). */
  strength: number;
  /** Sharpness: the dab's place pulled onto whole pixels (Align the brush preview outline to the pixel grid), and Soften edge (0 to 100). */
  sharpAlign: boolean;
  sharpSoftness: number;
  tags: readonly string[];
  /** Where it came from when brought in from a brush file (its file's name). */
  from?: string;
  /** Its own picture (a brought-in preset's), as a data address. */
  icon?: string;
  /** Listed from the resource index but not read yet: read when it is picked. */
  stub?: boolean;
  /** Where a pixel brush's colour comes from (Source): the paint colour (mixed with the second colour by Mix), the gradient, or a
   * colour chosen at random for each dab. Left out: the paint colour. */
  colourSource?: ColourSource;
  /** Masked brush: a second tip painted along the same stroke, whose coverage changes the stroke's by its mode (as a texture's), its
   * size the brush's times `coeff` when it follows the brush's size. */
  masking?: { brush: Brush; op: TextureMode; useMasterSize: boolean; coeff: number };
  /** Airbrush: dabs also by time, `rate` a second (and only by time when it overrides spacing), also while the pen rests. */
  airbrush?: { rate: number; ignoreSpacing: boolean };
  /** Its settings as its brush file keeps them (a brush brought in), for the brush editor and to save it again. */
  preset?: PresetSettings;
}

const opt = (value: number, sensors: Array<[SensorId, Curve] | Sensor> = [], mix: SensorMix = "multiply"): BrushOption => ({
  value,
  sensors: sensors.map((s) => (Array.isArray(s) ? { id: s[0], curve: s[1] } : s)),
  mix,
});
/** A pressure curve from `min` at no pressure to all of it at full: the brush's own switch's shape. */
const curves = new Map<number, Curve>();
const pressureCurve = (min: number): Curve => {
  const k = Math.round(min * 1000) / 1000;
  let c = curves.get(k);
  if (!c) curves.set(k, (c = [[0, k], [1, 1]]));
  return c;
};

/** A brush from the parts given, the rest as a plain round brush; the size and opacity switches made into options. */
export function makeBrush(b: Partial<Brush> & Pick<Brush, "id" | "name">): Brush {
  const base: Brush = {
    kind: "paint", size: 24, tip: autoTip(), spacing: 0.1, autoSpacing: null, isotropic: false, wash: true, opacity: 1, flow: 1, options: {},
    scatterAxes: [true, true], mirror: [false, false], blend: "normal", sizePressure: null, opacityPressure: null, strength: 0.6, sharpAlign: false, sharpSoftness: 0, tags: [], ...b,
  };
  const options = { ...base.options };
  if (b.sizePressure !== undefined && b.options?.size === undefined && b.sizePressure !== null) options.size = opt(1, [["pressure", pressureCurve(b.sizePressure)]]);
  if (b.opacityPressure !== undefined && b.options?.opacity === undefined && b.opacityPressure !== null) options.opacity = opt(1, [["pressure", pressureCurve(b.opacityPressure)]]);
  return withSwitches({ ...base, options });
}
/** The size and opacity switches read back from the options (a pressure sensor alone: its curve's start). */
function withSwitches(b: Brush): Brush {
  const part = (o: BrushOption | undefined): number | null => {
    const p = o?.sensors.find((s) => s.id === "pressure");
    return p ? curveAt(p.curve, 0) : null;
  };
  return { ...b, sizePressure: part(b.options.size), opacityPressure: part(b.options.opacity) };
}
/**
 * The brush with its pressure switches set: `size` / `opacity` a number puts pressure on that option (from that part at no pressure to
 * all of it at full), null takes pressure off it; undefined leaves it as the brush has it.
 */
export function withPressure(b: Brush, size: number | null | undefined, opacity: number | null | undefined): Brush {
  const options = { ...b.options };
  const set = (id: "size" | "opacity", part: number | null | undefined): void => {
    if (part === undefined) return;
    const was = options[id], others = was?.sensors.filter((s) => s.id !== "pressure") ?? [];
    if (part === null) {
      if (others.length) options[id] = { ...was!, sensors: others };
      else delete options[id];
    } else options[id] = { value: was?.value ?? 1, mix: was?.mix ?? "multiply", sensors: [{ id: "pressure", curve: pressureCurve(part) }, ...others] };
  };
  set("size", size);
  set("opacity", opacity);
  return withSwitches({ ...b, options });
}

const P = (pts: Curve): Curve => pts;
const round = (t: Partial<AutoTip>): AutoTip => autoTip(t);

/**
 * The starter brushes: each set with the numbers of a well-known brush of its kind, so they paint as painters expect. (Pictures and
 * patterns of other brushes are not shipped; the flat brush and chalk are the app's own.)
 */
export const STARTER_BRUSHES: readonly Brush[] = [
  makeBrush({ id: "round-hard", name: "Hard round", size: 40, tip: round({ edge: "default", hfade: 1, vfade: 1 }), autoSpacing: 0.8, options: { size: opt(1, [["pressure", P([[0, 0], [0.35, 0.1], [1, 1]])]]), flow: opt(1, [["pressure", P([[0, 0], [0.036, 0.266], [0.068, 0.995], [1, 1]])]]) }, tags: ["paint"] }),
  makeBrush({
    id: "round-soft", name: "Soft round", size: 60, tip: round({ edge: "gauss", hfade: 0, vfade: 0, antialias: false }), spacing: 0.1, flow: 0.8,
    options: { size: opt(1, [["pressure", P([[0, 0.487], [1, 1]])]]), flow: opt(0.8, [["pressure", P([[0, 0], [0.361, 0.092], [0.558, 0.245], [1, 1]])]]) }, tags: ["paint"],
  }),
  makeBrush({
    id: "pencil", name: "Pencil", size: 10, tip: round({ edge: "gauss", hfade: 0.15, vfade: 0.15, antialias: false }), spacing: 0.2, opacity: 0.6, flow: 0.4,
    options: { size: opt(1, [["pressure", P([[0, 0.486], [1, 1]])]]), opacity: opt(0.6, [["pressure", P([[0, 0], [0.128, 0.1], [0.474, 0.711], [1, 1]])]]), flow: opt(0.4, [["pressure", LINEAR]]), rotation: opt(1, [{ id: "drawingangle", curve: LINEAR }]), scatter: opt(0.09, [["pressure", P([[0, 1], [1, 0.114]])]]) },
    tags: ["sketch"],
  }),
  makeBrush({ id: "ink", name: "Ink pen", size: 5, tip: round({ edge: "default", angle: 0.349 }), autoSpacing: 0.2, flow: 0.6, options: { size: opt(1, [["pressure", P([[0, 0.07], [0.317, 0.235], [0.651, 0.838], [1, 1]])]]) }, tags: ["sketch", "ink"] }),
  makeBrush({
    id: "airbrush", name: "Airbrush", size: 600, tip: round({ edge: "soft", hfade: 0, vfade: 0, antialias: false, softCurve: P([[0, 0.399], [0.43, 0.119], [1, 0]]) }), spacing: 0.1,
    options: { opacity: opt(1, [["pressure", P([[0, 0], [0.675, 0.579], [0.859, 1]])]]) }, tags: ["paint"],
  }),
  makeBrush({
    id: "marker", name: "Marker", size: 20, tip: round({ edge: "gauss", hfade: 0.66, vfade: 0.66, antialias: false }), spacing: 0.2,
    options: { size: opt(1, [["pressure", P([[0, 0.346], [0.357, 0.524], [0.759, 1]])]]), opacity: opt(1, [["pressure", P([[0, 0], [0.347, 0.402], [0.496, 0.741], [0.746, 1]])]]), flow: opt(1, [["pressure", P([[0, 0], [0.759, 1]])]]) },
    tags: ["paint"],
  }),
  makeBrush({
    id: "flat", name: "Flat brush", size: 40, tip: round({ shape: "rect", edge: "default", ratio: 0.3, hfade: 0.9, vfade: 0.6 }), spacing: 0.06,
    options: { size: opt(1, [["pressure", P([[0, 0.4], [1, 1]])]]), rotation: opt(1, [{ id: "drawingangle", curve: LINEAR }]) }, tags: ["paint"],
  }),
  makeBrush({
    id: "chalk", name: "Chalk", size: 36, tip: round({ edge: "default", hfade: 0.6, vfade: 0.6 }), spacing: 0.1,
    options: { size: opt(1, [["pressure", P([[0, 0.4], [1, 1]])]]), texture: opt(1, [["pressure", P([[0, 0.427], [0.307, 0.467], [0.579, 0.688], [0.886, 1]])]]) },
    texture: { pattern: "grain", scale: 1, brightness: 0, contrast: 1, invert: false, mode: "multiply", cutoff: [0, 255, 0], offset: [0, 0], random: [false, false], maxOffset: [0, 0] },
    tags: ["paint", "sketch"],
  }),
  makeBrush({
    id: "wet", name: "Wet paint", kind: "smudge", smudge: { ...SMUDGE_DEFAULTS }, size: 46, tip: round({ edge: "default", hfade: 0.5, vfade: 0.5, antialias: false }), spacing: 0.07,
    options: { size: opt(1, [["pressure", P([[0, 0.122], [0.137, 0.29], [0.269, 0.803], [0.333, 0.921], [0.398, 0.956], [1, 1]])]]), smudge: opt(1, [["pressure", P([[0, 0.08], [0.129, 0.285], [0.707, 1], [1, 1]])]]), colour: opt(1, [["pressure", P([[0, 0.056], [1, 1]])]]), opacity: opt(1, [["pressure", P([[0, 0.153], [0.06, 0.261], [0.165, 0.419], [0.229, 0.48], [0.301, 0.528], [0.888, 1]])]]) },
    strength: 1, tags: ["smudge", "paint"],
  }),
  makeBrush({ id: "smear", name: "Smear", kind: "smudge", smudge: { ...SMUDGE_DEFAULTS }, size: 50, tip: round({ edge: "default" }), spacing: 0.05, options: { smudge: opt(0.7, [["pressure", P([[0, 0], [0.502, 0.231], [1, 1]])]]) }, strength: 0.7, tags: ["smudge"] }),
  makeBrush({
    id: "blend", name: "Blend", kind: "smudge", smudge: { ...SMUDGE_DEFAULTS, dulling: true }, size: 50, tip: round({ edge: "default", hfade: 0.5, vfade: 0.5, antialias: false }), spacing: 0.1,
    options: { size: opt(1, [["pressure", P([[0, 0.122], [0.137, 0.29], [0.269, 0.803], [0.333, 0.921], [0.398, 0.956], [1, 1]])]]), smudge: opt(1, [["pressure", P([[0, 0.08], [0.129, 0.285], [0.707, 1], [1, 1]])]]), opacity: opt(1, [["pressure", P([[0, 0.153], [0.06, 0.261], [0.888, 1]])]]) },
    strength: 1, tags: ["smudge"],
  }),
  makeBrush({ id: "blur", name: "Blur", kind: "blur", filter: FILTER_BRUSH_DEFAULTS, size: 60, tip: round({ edge: "soft", hfade: 0.5, vfade: 0.5, antialias: false, softCurve: P([[0, 0.256], [0.454, 0.081], [1, 0]]) }), spacing: 0.1, options: { opacity: opt(1, [["pressure", LINEAR]]) }, strength: 0.6, tags: ["blur"] }),
];

/** Brushes brought in (from brush files), kept beside the starter brushes. */
const added = new Map<string, Brush>();
export function addBrushes(list: readonly Brush[], replace = false): void {
  if (replace) added.clear();
  for (const b of list) added.set(b.id, b);
}
export const extraBrushes = (): Brush[] => [...added.values()];
/**
 * The app's first brushes, from before the default brushes were the original's own presets: each id goes to the nearest of those
 * (read from the saved settings once). The first brushes stay for the app's own use (a stroke while a preset is read), not listed.
 */
export const OLD_BRUSH_IDS: Readonly<Record<string, string>> = {
  "round-hard": "file:b)_Basic-5_Size_default.kpp",
  "round-soft": "file:b)_Airbrush_Soft.kpp",
  pencil: "file:c)_Pencil-2.kpp",
  ink: "file:d)_Ink-2_Fineliner.kpp",
  airbrush: "file:b)_Airbrush_Soft.kpp",
  marker: "file:e)_Marker_Details.kpp",
  flat: "file:f)_Bristles-5_Flat.kpp",
  chalk: "file:f)_Charcoal_Rock_Soft.kpp",
  wet: "file:i)_Wet_Paint.kpp",
  smear: "file:k)_Blender_Smear.kpp",
  blend: "file:k)_Blender_Basic.kpp",
  blur: "file:k)_Blender_Blur.kpp",
};
/** The first brush the Painting view paints with, the original's own first one. */
export const FIRST_BRUSH = OLD_BRUSH_IDS["round-hard"]!;
export const allBrushes = (): Brush[] => [...STARTER_BRUSHES, ...added.values()];
export const brushById = (id: string): Brush | undefined => STARTER_BRUSHES.find((b) => b.id === id) ?? added.get(id);
/** An engine's own preset, as a new preset starts from (not listed among the brushes). */
export const isEngineDefault = (id: string): boolean => id.startsWith("default:");

// ---- one dab's settings

/** What the pen was doing at a dab. */
export interface DabInput {
  /** 0 to 1, after the pressure curve. */
  pressure: number;
  /** The most pressure so far in the stroke. */
  maxPressure: number;
  /** 0 to 1. */
  speed: number;
  /** The stroke's direction here, radians (and where it started, for a locked angle). */
  angle: number;
  startAngle: number;
  /** The pen's twist, degrees (-180 to 180). */
  twist: number;
  /** Degrees, -60 to 60. */
  tiltX: number;
  tiltY: number;
  /** -1 to 1 (an airbrush pen's wheel). */
  tangential: number;
  /** px along the stroke, ms since it began, and the dab's number. */
  distance: number;
  time: number;
  index: number;
  /** A number from 0 to 1, new each time (the same for the same stroke). */
  random: () => number;
  /** A number from 0 to 1 that stays for the whole stroke (by `key`). */
  strokeRandom: (key: string) => number;
  /** The view's turn, degrees. */
  viewAngle: number;
}

const wrap = (v: number, lo: number, hi: number): number => {
  const r = hi - lo;
  return ((((v - lo) % r) + r) % r) + lo;
};
const scalingToAdditive = (x: number): number => -1 + 2 * x;
const additiveToScaling = (x: number): number => 0.5 * (1 + x);
const ADDITIVE = new Set<SensorId>(["rotation", "tiltdirection", "fuzzy", "fuzzystroke"]);

/** A sensor's reading at a dab, before its curve. */
function reading(s: Sensor, d: DabInput, key: string): number {
  switch (s.id) {
    case "pressure": return d.pressure;
    case "pressurein": return d.maxPressure;
    case "speed": return d.speed;
    case "drawingangle": {
      const v = 0.5 + (s.locked ? d.startAngle : d.angle) / (2 * Math.PI) + (s.offset ?? 0) / 360;
      return v > 1 ? v - 1 : v;
    }
    case "rotation": return d.twist / 180;
    case "xtilt": return 1 - Math.abs(d.tiltX) / 60;
    case "ytilt": return 1 - Math.abs(d.tiltY) / 60;
    // (an upright pen, or a mouse, has no direction: the original holds it at 3 o'clock, a quarter-turn, not at 6)
    case "tiltdirection": return scalingToAdditive(wrap((d.tiltX === 0 && d.tiltY === 0 ? -Math.PI / 2 : Math.atan2(-d.tiltX, d.tiltY)) / (2 * Math.PI) + 0.5 + penSettings.tiltOffset / 360, 0, 1));
    case "tiltelevation": return Math.max(0, 1 - Math.hypot(d.tiltX, d.tiltY) / 60);
    case "perspective": return 1;
    case "tangentialpressure": return d.tangential;
    case "fuzzy": return 2 * d.random() - 1;
    case "fuzzystroke": return 2 * d.strokeRandom(key) - 1;
    case "fade": {
      const n = Math.max(1, s.length ?? 1000);
      return (s.periodic ? d.index % n : Math.min(d.index, n)) / n;
    }
    case "distance": {
      const n = Math.max(1, s.length ?? 30);
      return (s.periodic ? d.distance % n : Math.min(d.distance, n)) / n;
    }
    case "time": {
      const n = Math.max(1, s.length ?? 30);
      return (s.periodic ? d.time % n : Math.min(d.time, n)) / n;
    }
  }
}
/** A sensor's value at a dab, through its curve. */
function parameter(s: Sensor, d: DabInput, key: string): number {
  const v = reading(s, d, key);
  if (ADDITIVE.has(s.id)) return scalingToAdditive(curveAt(s.curve, additiveToScaling(v)));
  if (s.id === "drawingangle") return wrap(curveAt(s.curve, wrap(v + 0.5, 0, 1)) + 0.5, 0, 1);
  return curveAt(s.curve, v);
}
interface Parts {
  scaling: number;
  hasScaling: boolean;
  additive: number;
  hasAdditive: boolean;
  absolute: number;
  hasAbsolute: boolean;
}
function parts(o: BrushOption, d: DabInput, key: string): Parts {
  const r: Parts = { scaling: 1, hasScaling: false, additive: 0, hasAdditive: false, absolute: 0, hasAbsolute: false };
  const scaling: number[] = [];
  for (const s of o.sensors) {
    const v = parameter(s, d, key + s.id);
    if (ADDITIVE.has(s.id)) {
      r.additive += v;
      r.hasAdditive = true;
    } else if (s.id === "drawingangle") {
      r.absolute = v;
      r.hasAbsolute = true;
    } else scaling.push(v);
  }
  if (scaling.length) {
    r.hasScaling = true;
    if (scaling.length === 1) r.scaling = scaling[0]!;
    else if (o.mix === "add") r.scaling = scaling.reduce((a, b) => a + b, 0);
    else if (o.mix === "max") r.scaling = Math.max(...scaling);
    else if (o.mix === "min") r.scaling = Math.min(...scaling);
    else if (o.mix === "difference") r.scaling = Math.max(...scaling) - Math.min(...scaling);
    else r.scaling = scaling.reduce((a, b) => a * b, 1);
  }
  return r;
}
/** A size-like option's value at a dab: strength × sensors, in `lo` to `hi` (1 when the option is off). */
export function sizeLike(o: BrushOption | undefined, d: DabInput, key: string, useStrength = true, lo = 0, hi = 1): number {
  if (!o) return 1;
  const p = parts(o, d, key);
  const v = (useStrength ? o.value : 1) * (p.hasAbsolute ? p.absolute : 1) * (p.hasScaling ? p.scaling : 1) * (p.hasAdditive ? additiveToScaling(p.additive) : 1);
  return Math.max(lo, Math.min(hi, v));
}
/** The rotation option's angle at a dab, radians, in the brush's own direction (0 when the option is off: the view's turn). */
export function rotationAt(o: BrushOption | undefined, d: DabInput): number {
  const view = (d.viewAngle * Math.PI) / 180;
  if (!o) return view;
  const p = parts(o, d, "rotation");
  const offset = p.hasAbsolute ? p.absolute : -d.viewAngle / 360;
  const scale = p.hasScaling ? scalingToAdditive(p.scaling) : 0, add = p.hasAdditive ? p.additive : 0;
  const v = 1 - wrap(2 * offset + o.value * (-1 * scale + add), -1, 1);
  return wrap(v * Math.PI, -Math.PI, Math.PI);
}

/** Everything about one dab that its brush's options set. */
export interface DabLook {
  /** Its size as a part of the brush's. */
  scale: number;
  /** What the sensors make of its opacity, 0 to 1 (washing: the most it piles up to; building up: times the stroke's opacity). */
  opacity: number;
  flow: number;
  ratio: number;
  /** Radians, added to the tip's own angle. */
  rotation: number;
  /** Its spacing as a part of the brush's. */
  spacing: number;
  /** How far it is moved from the line, as a part of its size (0: not). */
  scatter: number;
  softness: number;
  mirrorH: boolean;
  mirrorV: boolean;
  /** Sharpness on: 0 to 1, how much it is pulled to whole pixels and how hard its edge is cut (null: off). */
  sharpness: number | null;
  /** The texture's strength (0: no texture). */
  texture: number;
  /** Colour smudge: its smudge length (1 when the option is off), colour rate (0 when off) and smudge radius (0 when off). */
  smudge: number;
  colour: number;
  radius: number;
  /** Colour smudge: where in the gradient the paint colour is taken from (null when off), and a lightness tip's paint thickness (1 when
   *  off). */
  gradient: number | null;
  thickness: number;
  /** A pixel brush's lightness tip: how strongly its greys make the paint lighter and darker (1 when off), as the original's. */
  lightness: number;
  /** Hue, Saturation and Value: how far the paint colour is turned, each -1 to 1 (null when none of them is on). */
  hsv: readonly [h: number, s: number, v: number] | null;
  /** Darken: how dark the colour is made (null: off). Mix: the part of the paint colour against the second colour (1 when off). */
  darken: number | null;
  mix: number;
}
/** Hue: a rotation-like value, as the original works it out (its strength times the sensors' turn, wrapped to -1 to 1). */
function hueAt(o: BrushOption, d: DabInput): number {
  const p = parts(o, d, "hue");
  const scale = p.hasScaling ? scalingToAdditive(p.scaling) : 0, add = p.hasAdditive ? p.additive : 0;
  return wrap((p.hasAbsolute ? 2 * p.absolute : 0) + o.value * (scale + add), -1, 1);
}
/** Saturation and Value: a size-like value spread round the middle by the strength, as the original's, -1 to 1. */
function shiftAt(o: BrushOption, d: DabInput, key: string): number {
  const v = sizeLike(o, d, key) * o.value + (0.5 - o.value * 0.5);
  return v * 2 - 1;
}
export function dabLook(b: Brush, d: DabInput): DabLook {
  const o = b.options;
  const sharp = o.sharpness;
  const mirrorOn = (b.mirror[0] || b.mirror[1]) && o.mirror ? sizeLike(o.mirror, d, "mirror") >= 0.5 : false;
  return {
    scale: sizeLike(o.size, d, "size"),
    // (washing: the brush's opacity is the stroke's, laid at once; building up: each dab's)
    opacity: sizeLike(o.opacity, d, "opacity", false),
    flow: b.flow * sizeLike(o.flow, d, "flow", false),
    ratio: sizeLike(o.ratio, d, "ratio"),
    rotation: rotationAt(o.rotation, d),
    spacing: sizeLike(o.spacing, d, "spacing", true, 0, 10),
    scatter: o.scatter ? sizeLike(o.scatter, d, "scatter", true, 0, 5) : 0,
    softness: o.softness ? sizeLike(o.softness, d, "softness") : 1,
    mirrorH: mirrorOn && b.mirror[0],
    mirrorV: mirrorOn && b.mirror[1],
    sharpness: sharp ? sizeLike(sharp, d, "sharpness") : null,
    texture: b.texture ? (o.texture ? sizeLike(o.texture, d, "texture") : 1) : 0,
    smudge: o.smudge ? sizeLike(o.smudge, d, "smudge") : 1,
    colour: o.colour ? sizeLike(o.colour, d, "colour") : 0,
    radius: o.radius ? sizeLike(o.radius, d, "radius", true, 0, b.smudge?.newEngine ? 1 : 3) : 0,
    gradient: o.gradient ? sizeLike(o.gradient, d, "gradient") : null,
    thickness: o.paintThickness ? sizeLike(o.paintThickness, d, "paintThickness") : 1,
    lightness: o.lightnessStrength ? sizeLike(o.lightnessStrength, d, "lightnessStrength") : 1,
    darken: o.darken ? sizeLike(o.darken, d, "darken") : null,
    mix: o.mix ? sizeLike(o.mix, d, "mix") : 1,
    hsv: o.hue || o.saturation || o.value ? [o.hue ? hueAt(o.hue, d) : 0, o.saturation ? shiftAt(o.saturation, d, "saturation") : 0, o.value ? shiftAt(o.value, d, "value") : 0] : null,
  };
}

/** The sketch engine's three options that follow the pen: line width, offset scale and density (1 when off). */
export function sketchLook(b: Brush, d: DabInput): { lineWidth: number; offsetScale: number; density: number } {
  const o = b.options;
  return { lineWidth: sizeLike(o.lineWidth, d, "lineWidth"), offsetScale: sizeLike(o.offsetScale, d, "offsetScale"), density: sizeLike(o.density, d, "density") };
}

/** The curve engine's two options that follow the pen: line width and curves opacity (1 when off). */
export function curveLook(b: Brush, d: DabInput): { lineWidth: number; opacity: number } {
  return { lineWidth: sizeLike(b.options.lineWidth, d, "lineWidth"), opacity: sizeLike(b.options.curvesOpacity, d, "curvesOpacity") };
}

/** An airbrush's time between dabs at a dab, ms, as the original's: its rate, scaled by the Rate option (none when that is 0). */
export function airbrushInterval(b: Brush, d: DabInput): number {
  if (!b.airbrush) return Infinity;
  const k = b.options.rate ? sizeLike(b.options.rate, d, "rate") : 1;
  return k <= 0 ? Infinity : 1000 / Math.max(1, b.airbrush.rate) / k;
}

/** Whether the brush gives each dab a colour of its own (its colour options), not one colour for the whole stroke. */
export const dabsHaveColour = (b: Brush): boolean =>
  b.kind === "tangent" || (b.kind === "paint" && (!!(b.options.darken || b.options.mix || b.options.hue || b.options.saturation || b.options.value) || (b.colourSource ?? "plain") !== "plain"));

/** A dab's width and height at `scale`, for spacing: the tip's own size (a picture's), times the brush size's part of it. */
export function spacingOf(b: Brush, w: number, h: number, extra: number, scale = 1): readonly [number, number] {
  // (on a painting `scale` times the size, as on the full one made as small: auto spacing grows as the root of the size, not with it)
  if (scale !== 1) {
    const [fx, fy] = spacingOf(b, w / scale, h / scale, extra);
    return [fx * scale, fy * scale];
  }
  const sx = b.autoSpacing !== null ? autoSpace(w, b.autoSpacing) : w * b.spacing, sy = b.autoSpacing !== null ? autoSpace(h, b.autoSpacing) : h * b.spacing;
  if (b.isotropic) {
    const m = b.autoSpacing !== null ? autoSpace(Math.max(w, h), b.autoSpacing) : Math.max(w, h) * b.spacing;
    return [m * extra, m * extra];
  }
  return [sx * extra, sy * extra];
}
const autoSpace = (v: number, k: number): number => k * (v < 1 ? v : Math.sqrt(v));

/** A quick look for the panels: the dab's size at pressure `p` (the size option's pressure sensor alone), in px. */
export function dabSize(b: Brush, size: number, p: number): number {
  const s = b.options.size?.sensors.find((x) => x.id === "pressure");
  return size * (b.options.size?.value ?? 1) * (s ? curveAt(s.curve, p) : 1);
}
/** A quick look: the most a dab covers at pressure `p` (the opacity option's pressure sensor alone). */
export function dabOpacity(b: Brush, p: number): number {
  const s = b.options.opacity?.sensors.find((x) => x.id === "pressure");
  return s ? curveAt(s.curve, p) : 1;
}
