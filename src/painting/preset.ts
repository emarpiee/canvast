/**
 * A brush's settings as brush files keep them: the original's keys and values, read and written the way the original reads and writes
 * them, so that the brush editor shows a brush brought in from a file exactly as the file has it, and what it changes is kept the same
 * way. A brush of the app's own is written into the same settings first (`presetOf`); the settings are made into the brush that paints
 * by `brushFromPreset` (brush-file.ts).
 *
 * An option that follows the pen ("curve option") keeps: whether it is on (`Pressure<Id>`), whether its sensors are used at all
 * (`<Id>UseCurve`, the editor's "Enable Pen Settings"), its sensors with their curves (`<Id>Sensor`, one or a list), whether they share
 * one curve (`<Id>UseSameCurve`, `<Id>commonCurve`), how several are put together (`<Id>curveMode`), and its strength (`<Id>Value`).
 */
import { type Curve, LINEAR } from "./curve";
import { type Brush, type BrushOption, type OptionId, type Sensor, type SensorId, type SensorMix, type GridSettings, type ParticleColour, type SpraySettings, CURVE_DEFAULTS, FILTER_BRUSH_DEFAULTS, BRISTLE_DEFAULTS, CLONE_DEFAULTS, DEFORM_DEFAULTS, GRID_BRUSH_DEFAULTS, HATCHING_DEFAULTS, SHAPE_DEFAULTS, TANGENT_DEFAULTS, MASKING_OPS, PARTICLE_DEFAULTS, SKETCH_DEFAULTS, SMUDGE_DEFAULTS, SPRAY_DEFAULTS, TEXTURE_MODES } from "./brushes";
import { MYPAINT_DEFAULT_JSON, myPaintBase, myPaintSetBase } from "./mypaint";
import { brushBlendFileId } from "./composite-ops";
import { type AutoTip, type ImageTip, type TextTip, TIP_APPLICATIONS } from "./tip";

export type Params = Map<string, string>;
/** A brush's settings: its engine (paintbrush, colorsmudge, filter) and its keys. */
export interface PresetSettings {
  name: string;
  engine: string;
  params: Params;
}

/** A number written as the original writes one into a curve (six significant digits, no trailing zeros). */
const n6 = (v: number): string => String(Number(v.toPrecision(6)));
/** A curve written "x,y;x,y;", as brush files keep them. */
export const curveText = (c: Curve): string => c.map(([x, y]) => `${n6(x)},${n6(y)};`).join("");
export const DEFAULT_CURVE_TEXT = "0,0;1,1;";
const esc = (s: string): string => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const unesc = (s: string): string => s.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, "&");
function attrsOf(tag: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const a of tag.matchAll(/([\w:.-]+)\s*=\s*"([^"]*)"/g)) out[a[1]!] = unesc(a[2]!);
  return out;
}
export const num = (v: string | undefined, d: number): number => {
  const n = Number(v);
  return v !== undefined && v !== "" && Number.isFinite(n) ? n : d;
};
export const yes = (v: string | undefined): boolean => v === "true" || v === "1";
export const bool = (v: boolean): string => (v ? "true" : "false");

// ---- sensors

/** The original's sensors, in its order, with its names and its ids in files. */
export const SENSORS: ReadonlyArray<{ file: string; id: SensorId; name: string }> = [
  { file: "pressure", id: "pressure", name: "Pressure" },
  { file: "pressurein", id: "pressurein", name: "PressureIn" },
  { file: "tangentialpressure", id: "tangentialpressure", name: "Tangential pressure" },
  { file: "drawingangle", id: "drawingangle", name: "Drawing angle" },
  { file: "xtilt", id: "xtilt", name: "X-Tilt" },
  { file: "ytilt", id: "ytilt", name: "Y-Tilt" },
  { file: "ascension", id: "tiltdirection", name: "Tilt direction" },
  { file: "declination", id: "tiltelevation", name: "Tilt elevation" },
  { file: "rotation", id: "rotation", name: "Rotation" },
  { file: "fuzzy", id: "fuzzy", name: "Fuzzy Dab" },
  { file: "fuzzystroke", id: "fuzzystroke", name: "Fuzzy Stroke" },
  { file: "speed", id: "speed", name: "Speed" },
  { file: "fade", id: "fade", name: "Fade" },
  { file: "distance", id: "distance", name: "Distance" },
  { file: "time", id: "time", name: "Time" },
  { file: "perspective", id: "perspective", name: "Perspective" },
];
const fileIdOf = (id: SensorId): string => SENSORS.find((s) => s.id === id)?.file ?? id;
const sensorOfFile = (f: string): (typeof SENSORS)[number] | undefined => SENSORS.find((s) => s.file === f) ?? SENSORS.find((s) => s.file === f.toLowerCase());

/** One sensor of an option, as the original keeps it (the ones not in use keep their settings too, while the editor is open). */
export interface SensorState {
  id: SensorId;
  active: boolean;
  curve: string;
  /** Fade (dabs), Distance (px), Time (ms). */
  length?: number;
  periodic?: boolean;
  /** Drawing angle. */
  fanCorners?: boolean;
  fanStep?: number;
  offset?: number;
  locked?: boolean;
}
const sensorDefault = (id: SensorId): SensorState => {
  const s: SensorState = { id, active: false, curve: DEFAULT_CURVE_TEXT };
  if (id === "fade") Object.assign(s, { length: 1000, periodic: false });
  if (id === "distance" || id === "time") Object.assign(s, { length: 30, periodic: false });
  if (id === "drawingangle") Object.assign(s, { fanCorners: false, fanStep: 30, offset: 0, locked: false });
  return s;
};

/** An option that follows the pen, as the original keeps it. */
export interface CurveOption {
  checked: boolean;
  useCurve: boolean;
  useSameCurve: boolean;
  /** 0 multiply, 1 addition, 2 maximum, 3 minimum, 4 difference. */
  mode: number;
  commonCurve: string;
  strength: number;
  sensors: SensorState[];
}
/** What an option is: its key, whether it can be turned off, whether it is on at first, the strength's range, a key prefix. */
export interface CurveOptionDef {
  key: string;
  checkable: boolean;
  checked?: boolean;
  min?: number;
  max?: number;
  prefix?: string;
  /** An older key that holds the strength when the option's own is missing (Scatter's amount, Sharpness's factor). */
  oldStrength?: string;
}

function readSensor(s: SensorState, attrs: Record<string, string>, body: string): void {
  const c = /<curve>([^<]*)<\/curve>/.exec(body)?.[1];
  s.curve = c ? unesc(c) : DEFAULT_CURVE_TEXT;
  const lengthTag = s.id === "time" ? "duration" : "length";
  if (s.length !== undefined) {
    if (attrs["periodic"] !== undefined) s.periodic = num(attrs["periodic"], 0) !== 0 || attrs["periodic"] === "true";
    if (attrs[lengthTag] !== undefined) s.length = Math.trunc(num(attrs[lengthTag], s.length));
  }
  if (s.id === "drawingangle") {
    if (attrs["fanCornersEnabled"] !== undefined) s.fanCorners = num(attrs["fanCornersEnabled"], 0) !== 0 || attrs["fanCornersEnabled"] === "true";
    if (attrs["fanCornersStep"] !== undefined) s.fanStep = Math.trunc(num(attrs["fanCornersStep"], 30));
    if (attrs["angleOffset"] !== undefined) s.offset = num(attrs["angleOffset"], 0);
    if (attrs["lockedAngleMode"] !== undefined) s.locked = num(attrs["lockedAngleMode"], 0) !== 0 || attrs["lockedAngleMode"] === "true";
  }
}

/** An option read from settings, as the original reads it. */
export function readCurveOption(p: Params, def: CurveOptionDef): CurveOption {
  const k = (def.prefix ?? "") + def.key, max = def.max ?? 1;
  const sensors = SENSORS.map((s) => sensorDefault(s.id));
  const byFile = new Map(SENSORS.map((s, i) => [s.file, sensors[i]!]));
  const checked = !def.checkable || yes(p.get("Pressure" + k));
  let commonCurve = DEFAULT_CURVE_TEXT;
  const text = p.get(k + "Sensor") ?? "";
  const one = (tag: string, body: string): string | null => {
    const a = attrsOf(tag), f = a["id"] ?? "", s = byFile.get(f) ?? byFile.get(sensorOfFile(f)?.file ?? "");
    if (!s) return null;
    readSensor(s, a, body);
    s.active = true;
    return s.curve;
  };
  if (text && !text.includes("sensorslist")) {
    const m = /<params\b([^>]*?)(?:\/>|>([\s\S]*?)<\/params>)/.exec(text);
    const c = m ? one(m[1]!, m[2] ?? "") : null;
    if (c) commonCurve = c;
  } else if (text) {
    let last = "";
    for (const m of text.matchAll(/<ChildSensor\b([^>]*?)(?:\/>|>([\s\S]*?)<\/ChildSensor>)/g)) last = one(m[1]!, m[2] ?? "") ?? last;
    commonCurve = last || DEFAULT_CURVE_TEXT;
  }
  const useSameCurve = p.get(k + "UseSameCurve") === undefined ? true : yes(p.get(k + "UseSameCurve"));
  // (an older file: one curve for every sensor, kept apart from them)
  if (!text.includes("curve")) {
    if (yes(p.get("Custom" + k))) {
      commonCurve = p.get("Curve" + k) ?? DEFAULT_CURVE_TEXT;
      for (const s of sensors) s.curve = commonCurve;
    } else commonCurve = DEFAULT_CURVE_TEXT;
  }
  if (useSameCurve) commonCurve = p.get(k + "commonCurve") || commonCurve || DEFAULT_CURVE_TEXT;
  if (!sensors.some((s) => s.active)) sensors[0]!.active = true;
  let strength = num(p.get(k + "Value"), max);
  if (def.oldStrength && p.has(def.oldStrength) && !p.has(k + "Value")) strength = num(p.get(def.oldStrength), strength);
  return {
    checked, useCurve: p.get(k + "UseCurve") === undefined ? true : yes(p.get(k + "UseCurve")), useSameCurve, mode: Math.trunc(num(p.get(k + "curveMode"), 0)), commonCurve, strength, sensors,
  };
}

/** An option written into settings, as the original writes it. */
export function writeCurveOption(p: Params, def: CurveOptionDef, o: CurveOption): void {
  const k = (def.prefix ?? "") + def.key;
  p.set("Pressure" + k, bool(o.checked || !def.checkable));
  const xml = (s: SensorState, tag: string): string => {
    let attrs = ` id="${esc(fileIdOf(s.id))}"`;
    if (s.length !== undefined) attrs += ` periodic="${s.periodic ? 1 : 0}" ${s.id === "time" ? "duration" : "length"}="${Math.trunc(s.length)}"`;
    if (s.id === "drawingangle") attrs += ` fanCornersEnabled="${s.fanCorners ? 1 : 0}" fanCornersStep="${s.fanStep ?? 30}" angleOffset="${n6(s.offset ?? 0)}" lockedAngleMode="${s.locked ? 1 : 0}"`;
    return s.curve !== DEFAULT_CURVE_TEXT ? `<${tag}${attrs}><curve>${esc(s.curve)}</curve></${tag}>` : `<${tag}${attrs}/>`;
  };
  const active = o.sensors.filter((s) => s.active);
  const body = active.length === 1 ? xml(active[0]!, "params") : `<params id="sensorslist">${active.map((s) => xml(s, "ChildSensor")).join("")}</params>`;
  p.set(k + "Sensor", `<!DOCTYPE params>\n${body}\n`);
  p.set(k + "UseCurve", bool(o.useCurve));
  p.set(k + "UseSameCurve", bool(o.useSameCurve));
  p.set(k + "Value", String(o.strength));
  p.set(k + "curveMode", String(o.mode));
  p.set(k + "commonCurve", o.commonCurve);
}

// ---- the tip

/** The brush's tip as its settings describe it (`brush_definition`): the auto tip's shape, or a picture's file, and the spacing. */
export interface TipDef {
  tip: AutoTip | ImageTip | TextTip;
  /** The auto tip's diameter, px. */
  diameter: number;
  spacing: number;
  autoSpacing: boolean;
  autoSpacingCoeff: number;
  /** The tip's own keys not shown here, kept as they were. */
  brushAttrs: Record<string, string>;
  maskAttrs: Record<string, string>;
}

export function writeTip(t: TipDef): string {
  const b: Record<string, string> = { ...t.brushAttrs, spacing: n6(t.spacing), useAutoSpacing: t.autoSpacing ? "1" : "0", autoSpacingCoeff: n6(t.autoSpacingCoeff) };
  const tag = (name: string, a: Record<string, string>, inner = ""): string => `<${name}${Object.entries(a).map(([k, v]) => ` ${k}="${esc(v)}"`).join("")}${inner ? `>${inner}</${name}>` : "/>"}`;
  if (t.tip.type === "image") {
    const it = t.tip;
    Object.assign(b, { type: b["type"] ?? "png_brush", filename: it.file, scale: n6(it.scale), angle: n6(it.angle) });
    // (how a colour picture paints: the original's own keys, the older ColorAsMask beside them as it writes it)
    for (const k of ["preserveLightness", "brushApplication", "ColorAsMask", "AdjustmentMidPoint", "BrightnessAdjustment", "ContrastAdjustment", "AutoAdjustMidPoint", "AdjustmentVersion"]) delete b[k];
    if (it.application) Object.assign(b, { brushApplication: String(TIP_APPLICATIONS.indexOf(it.application)), ColorAsMask: it.application === "stamp" ? "0" : "1" });
    Object.assign(b, { AdjustmentMidPoint: String(Math.round(it.midPoint ?? 127)), BrightnessAdjustment: n6(it.brightness ?? 0), ContrastAdjustment: n6(it.contrast ?? 0), AutoAdjustMidPoint: it.autoMid ? "1" : "0", AdjustmentVersion: "2" });
    return tag("Brush", b);
  }
  if (t.tip.type === "text") {
    Object.assign(b, { type: "kis_text_brush", text: t.tip.text, font: t.tip.font, pipe: t.tip.pipe ? "true" : "false", scale: n6(t.tip.scale), angle: n6(t.tip.angle), BrushVersion: b["BrushVersion"] ?? "2" });
    return tag("Brush", b);
  }
  const a = t.tip;
  Object.assign(b, { type: "auto_brush", angle: n6(a.angle), randomness: n6(a.randomness), density: n6(a.density), BrushVersion: b["BrushVersion"] ?? "2" });
  const m: Record<string, string> = {
    ...t.maskAttrs, diameter: n6(t.diameter), ratio: n6(a.ratio), hfade: n6(a.hfade), vfade: n6(a.vfade), spikes: String(Math.round(a.spikes)),
    type: a.shape === "rect" ? "rect" : "circle", id: a.edge === "soft" ? "soft" : a.edge === "gauss" ? "gauss" : "default", antialiasEdges: a.antialias ? "1" : "0",
  };
  if (a.edge === "soft" && a.softCurve) m["softness_curve"] = curveText(a.softCurve);
  else delete m["softness_curve"];
  return tag("Brush", b, tag("MaskGenerator", m));
}

// ---- a brush of the app's own into settings

const MIX_NUM: Record<SensorMix, number> = { multiply: 0, add: 1, max: 2, min: 3, difference: 4 };
/** The option ids in files, for the options a brush has. */
const OPTION_KEYS: Partial<Record<OptionId, string>> = { lineWidth: "Line width", curvesOpacity: "Curves opacity", hatchAngle: "Angle", crosshatching: "Crosshatching", separation: "Separation", thickness: "Thickness", offsetScale: "Offset scale", density: "Density", size: "Size", opacity: "Opacity", flow: "Flow", ratio: "Ratio", rotation: "Rotation", spacing: "Spacing", scatter: "Scatter", softness: "Softness", mirror: "Mirror", sharpness: "Sharpness", texture: "Texture/Strength/", smudge: "SmudgeRate", colour: "ColorRate", radius: "SmudgeRadius", hue: "h", saturation: "s", value: "v", darken: "Darken", mix: "Mix", rate: "Rate", gradient: "Gradient", paintThickness: "PaintThickness", lightnessStrength: "LightnessStrength" };
const CHECKABLE: ReadonlySet<string> = new Set(["Angle", "Crosshatching", "Separation", "Thickness", "Curves opacity", "Size", "Ratio", "Rotation", "Spacing", "Scatter", "Softness", "Mirror", "Sharpness", "Texture/Strength/", "SmudgeRate", "ColorRate", "SmudgeRadius", "h", "s", "v", "Darken", "Mix", "Rate", "Line width", "Offset scale", "Density", "Gradient", "PaintThickness", "LightnessStrength"]);

/** An option of the brush as the original keeps it (sensors from the brush's; the shared curve is the first's when they all match). */
function optionToState(o: BrushOption | undefined, key: string, strength: number): CurveOption {
  const sensors = SENSORS.map((s) => sensorDefault(s.id));
  if (o) {
    for (const s of o.sensors) {
      const t = sensors.find((x) => x.id === s.id);
      if (!t) continue;
      t.active = true;
      t.curve = curveText(s.curve);
      if (s.length !== undefined) t.length = s.length;
      if (s.periodic !== undefined) t.periodic = s.periodic;
      if (s.offset !== undefined) t.offset = s.offset;
      if (s.locked !== undefined) t.locked = s.locked;
    }
  }
  const active = sensors.filter((s) => s.active);
  if (!active.length) sensors[0]!.active = true;
  const curves = new Set(active.map((s) => s.curve));
  const useCurve = !!o && o.sensors.length > 0;
  return { checked: !!o || !CHECKABLE.has(key), useCurve, useSameCurve: curves.size <= 1, mode: MIX_NUM[o?.mix ?? "multiply"], commonCurve: active[0]?.curve ?? DEFAULT_CURVE_TEXT, strength, sensors };
}

/** A brush's settings as the original would keep them (for a brush of the app's own, or to save one changed in the editor). */
export function presetOf(b: Brush): PresetSettings {
  const p: Params = new Map();
  const engine = b.kind === "smudge" ? "colorsmudge" : b.kind === "blur" ? "filter" : b.kind === "sketch" ? "sketchbrush" : b.kind === "spray" ? "spraybrush" : b.kind === "curve" ? "curvebrush" : b.kind === "grid" ? "gridbrush" : b.kind === "particle" ? "particlebrush" : b.kind === "hatching" ? "hatchingbrush" : b.kind === "deform" ? "deformbrush" : b.kind === "quick" ? "roundmarker" : b.kind === "shape" ? "experimentbrush" : b.kind === "clone" ? "duplicate" : b.kind === "tangent" ? "tangentnormal" : b.kind === "bristle" ? "hairybrush" : b.kind === "mypaint" ? "mypaintbrush" : "paintbrush";
  p.set("paintop", engine);
  const tip: TipDef = {
    tip: b.tip, diameter: b.tip.type !== "auto" ? 0 : b.kind === "spray" ? (b.spray?.tip ?? b.size) : b.size, spacing: b.spacing, autoSpacing: b.autoSpacing !== null, autoSpacingCoeff: b.autoSpacing ?? 1,
    brushAttrs: {}, maskAttrs: {},
  };
  p.set("brush_definition", writeTip(tip));
  // (every option of its engine is written, those that are off as off, as the original writes them)
  for (const [id, key] of Object.entries(OPTION_KEYS) as Array<[OptionId, string]>) {
    if ((id === "smudge" || id === "colour" || id === "radius") && engine !== "colorsmudge") continue;
    if ((id === "darken" || id === "mix") && engine !== "paintbrush") continue;
    if (id === "lineWidth" && engine !== "sketchbrush" && engine !== "curvebrush") continue;
    if ((id === "offsetScale" || id === "density") && engine !== "sketchbrush") continue;
    if (id === "curvesOpacity" && engine !== "curvebrush") continue;
    if ((id === "hatchAngle" || id === "crosshatching" || id === "separation" || id === "thickness") && engine !== "hatchingbrush") continue;
    if ((id === "hue" || id === "saturation" || id === "value" || id === "rate") && engine === "filter") continue;
    const o = b.options[id];
    const strength = id === "opacity" ? b.opacity : id === "flow" ? b.flow : id === "smudge" ? (o?.value ?? b.strength) : (o?.value ?? 1);
    writeCurveOption(p, { key, checkable: CHECKABLE.has(key) }, optionToState(o, key, strength));
  }
  p.set("OpacityValue", String(b.opacity));
  p.set("FlowValue", String(b.flow));
  p.set("Spacing/Isotropic", bool(b.isotropic));
  p.set("PaintOpSettings/updateSpacingBetweenDabs", bool(!!b.spacingUpdates));
  p.set("PaintOpAction", b.wash ? "2" : "1");
  p.set("Scattering/AxisX", bool(b.scatterAxes[0]));
  p.set("Scattering/AxisY", bool(b.scatterAxes[1]));
  p.set("HorizontalMirrorEnabled", bool(b.mirror[0]));
  p.set("VerticalMirrorEnabled", bool(b.mirror[1]));
  p.set("Sharpness/alignoutline", bool(b.sharpAlign));
  p.set("Sharpness/softness", String(Math.trunc(b.sharpSoftness)));
  p.set("CompositeOp", b.blend === "erase" ? "erase" : brushBlendFileId(b.blend));
  p.set("EraserMode", "false");
  if (engine === "colorsmudge") {
    const m = b.smudge ?? SMUDGE_DEFAULTS;
    p.set("SmudgeRateMode", m.dulling ? "1" : "0");
    p.set("SmudgeRateSmearAlpha", bool(m.smearAlpha));
    p.set("SmudgeRateUseNewEngine", bool(m.newEngine));
    p.set("SmudgeRadiusVersion", "2");
    p.set("MergedPaint", bool(m.overlay));
    p.set("PaintThicknessThicknessMode", m.thicknessMode === "overwrite" ? "1" : "2");
  }
  if (engine === "sketchbrush") {
    const k = b.sketch ?? SKETCH_DEFAULTS;
    p.set("Sketch/offset", String(k.offset));
    p.set("Sketch/probability", String(k.probability));
    p.set("Sketch/lineWidth", String(k.lineWidth));
    for (const f of ["simpleMode", "makeConnection", "magnetify", "randomRGB", "randomOpacity", "distanceDensity", "distanceOpacity", "antiAliasing"] as const) p.set(`Sketch/${f}`, bool(k[f]));
  }
  if (engine === "curvebrush") {
    const c = b.curve ?? CURVE_DEFAULTS;
    p.set("Curve/makeConnection", bool(c.makeConnection));
    p.set("Curve/smoothing", bool(c.smoothing));
    p.set("Curve/strokeHistorySize", String(c.history));
    p.set("Curve/lineWidth", String(c.lineWidth));
    p.set("Curve/curvesOpacity", String(c.opacity));
  }
  if (engine === "mypaintbrush") {
    // (the whole brush in its JSON, its radius from the brush's size; the three the original also keeps beside it, its "opcity" spelt so)
    const json = myPaintSetBase(b.mypaint?.json ?? MYPAINT_DEFAULT_JSON, "radius_logarithmic", Math.log(b.size / 2));
    p.set("MyPaint/json", json);
    p.set("MyPaint/diameter", String(b.size));
    p.set("MyPaint/hardness", String(myPaintBase(json, "hardness")));
    p.set("MyPaint/opcity", String(myPaintBase(json, "opaque")));
  }
  if (engine === "hairybrush") {
    const k = b.bristle ?? BRISTLE_DEFAULTS;
    for (const [key, v] of [["HairyBristle/useMousePressure", k.mousePressure], ["HairyBristle/threshold", k.threshold], ["HairyBristle/antialias", k.antialias], ["HairyBristle/useCompositing", k.compositing], ["HairyBristle/isConnected", k.connected], ["HairyInk/enabled", k.depletion], ["HairyInk/useSaturation", k.saturation], ["HairyInk/useOpacity", k.opacity], ["HairyInk/useWeights", k.weights], ["HairyInk/soak", k.soak]] as const) p.set(key, bool(v));
    for (const [key, v] of [["HairyBristle/scale", k.scale], ["HairyBristle/random", k.random], ["HairyBristle/shear", k.shear], ["HairyBristle/density", k.density], ["HairyInk/inkAmount", k.inkAmount], ["HairyInk/pressureWeights", k.pressureWeight], ["HairyInk/bristleLengthWeights", k.lengthWeight], ["HairyInk/bristleInkAmountWeight", k.inkWeight], ["HairyInk/inkDepletionWeight", k.depletionWeight]] as const) p.set(key, String(v));
    p.set("HairyInk/inkDepletionCurve", k.curve);
  }
  if (engine === "tangentnormal") {
    const k = b.tangent ?? TANGENT_DEFAULTS;
    for (const [key, v] of [["Tangent/swizzleRed", k.red], ["Tangent/swizzleGreen", k.green], ["Tangent/swizzleBlue", k.blue], ["Tangent/directionType", k.direction], ["Tangent/elevationSensitivity", k.elevation], ["Tangent/mixValue", k.mix]] as const) p.set(key, String(v));
  }
  if (engine === "duplicate") {
    const k = b.clone ?? CLONE_DEFAULTS;
    for (const [key, v] of [["Duplicateop/Healing", k.healing], ["Duplicateop/CorrectPerspective", false], ["Duplicateop/MoveSourcePoint", k.moveSource], ["Duplicateop/ResetSourcePoint", k.resetSource], ["Duplicateop/CloneFromProjection", k.fromAll]] as const) p.set(key, bool(v));
  }
  if (engine === "experimentbrush") {
    const k = b.shape ?? SHAPE_DEFAULTS;
    for (const [key, v] of [["Experiment/speedEnabled", k.speed], ["Experiment/smoothing", k.smooth], ["Experiment/displacementEnabled", k.displace], ["Experiment/windingFill", k.winding], ["Experiment/hardEdge", k.hardEdge]] as const) p.set(key, bool(v));
    for (const [key, v] of [["Experiment/speed", k.speedValue], ["Experiment/smoothingValue", k.smoothValue], ["Experiment/displacement", k.displaceValue], ["Experiment/fillType", 0]] as const) p.set(key, String(v));
  }
  if (engine === "roundmarker") {
    p.set("diameter", String(b.size));
    p.set("spacing", String(b.spacing));
    p.set("useAutoSpacing", bool(b.autoSpacing !== null));
    p.set("autoSpacingCoeff", String(b.autoSpacing ?? 1));
  }
  if (engine === "deformbrush") {
    const k = b.deform ?? DEFORM_DEFAULTS;
    for (const [key, v] of [["Brush/diameter", Math.round(b.size)], ["Brush/aspect", k.aspect], ["Brush/rotation", k.rotation], ["Brush/scale", k.scale], ["Brush/spacing", k.spacing], ["Brush/density", k.density], ["Brush/jitterMovement", k.jitterAmount], ["Deform/deformAction", k.mode], ["Deform/deformAmount", k.amount]] as const) p.set(key, String(v));
    p.set("Brush/jitterMovementEnabled", bool(k.jitter));
    p.set("Deform/bilinear", bool(k.bilinear));
    p.set("Deform/useOldData", bool(k.useOldData));
  }
  if (engine === "hatchingbrush") {
    const h = b.hatching ?? HATCHING_DEFAULTS;
    for (const [k, v] of [["angle", h.angle], ["separation", h.separation], ["thickness", h.thickness], ["origin_x", h.originX], ["origin_y", h.originY], ["separationintervals", h.intervals]] as const) p.set(`Hatching/${k}`, String(v));
    for (const [k, i] of [["nocrosshatching", 0], ["perpendicular", 1], ["minusthenplus", 2], ["plusthenminus", 3], ["moirepattern", 4]] as const) p.set(`Hatching/bool_${k}`, bool(h.crosshatching === i));
    p.set("Hatching/bool_antialias", bool(h.antialias));
    p.set("Hatching/bool_opaquebackground", bool(h.background));
    p.set("Hatching/bool_subpixelprecision", bool(h.subpixel));
  }
  if (engine === "particlebrush") {
    const k = b.particle ?? PARTICLE_DEFAULTS;
    for (const f of ["count", "iterations", "gravity", "weight", "scaleX", "scaleY"] as const) p.set(`Particle/${f}`, String(k[f]));
  }
  if (engine === "gridbrush") for (const [k, v] of gridParams({ ...(b.grid ?? GRID_BRUSH_DEFAULTS), diameter: Math.round(b.size) })) p.set(k, v);
  if (engine === "spraybrush") for (const [k, v] of sprayParams({ ...(b.spray ?? SPRAY_DEFAULTS), diameter: Math.round(b.size) })) p.set(k, v);
  if (engine === "paintbrush") p.set("ColorSource/Type", b.colourSource ?? "plain");
  if (engine !== "filter") {
    p.set("PaintOpSettings/isAirbrushing", bool(!!b.airbrush));
    p.set("PaintOpSettings/rate", String(b.airbrush?.rate ?? 20));
    p.set("PaintOpSettings/ignoreSpacing", bool(!!b.airbrush?.ignoreSpacing));
  }
  if (engine === "filter") {
    const f = b.filter ?? FILTER_BRUSH_DEFAULTS;
    p.set("Filter/id", f.id);
    p.set("Filter/configuration", paramsXml(f.values));
    p.set("Filter/smudgeMode", bool(f.smudge));
  }
  if (engine === "paintbrush") {
    const m = b.masking;
    p.set("MaskingBrush/Enabled", bool(!!m));
    if (m) {
      p.set("MaskingBrush/MaskingCompositeOp", Object.entries(MASKING_OPS).find(([, v]) => v === m.op)?.[0] ?? "multiply");
      p.set("MaskingBrush/UseMasterSize", bool(m.useMasterSize));
      p.set("MaskingBrush/MasterSizeCoeff", String(m.coeff));
      for (const [k, v] of presetOf(m.brush).params) if (k !== "paintop") p.set(`MaskingBrush/Preset/${k}`, v);
    }
  }
  if (b.texture) {
    const t = b.texture;
    p.set("Texture/Pattern/Enabled", "true");
    p.set("Texture/Pattern/Name", t.pattern);
    p.set("Texture/Pattern/Scale", String(t.scale));
    p.set("Texture/Pattern/Brightness", String(t.brightness));
    p.set("Texture/Pattern/Contrast", String(t.contrast));
    p.set("Texture/Pattern/Invert", bool(t.invert));
    p.set("Texture/Pattern/NeutralPoint", String(t.neutral ?? 0.5));
    p.set("Texture/Pattern/TexturingMode", String(Math.max(0, TEXTURE_MODES.indexOf(t.mode))));
    p.set("Texture/Pattern/UseSoftTexturing", bool(!!t.soft));
    p.set("Texture/Pattern/AutoInvertOnErase", bool(!!t.invertOnErase));
    p.set("Texture/Pattern/CutoffLeft", String(t.cutoff[0]));
    p.set("Texture/Pattern/CutoffRight", String(t.cutoff[1]));
    p.set("Texture/Pattern/CutoffPolicy", String(t.cutoff[2]));
    p.set("Texture/Pattern/OffsetX", String(t.offset[0]));
    p.set("Texture/Pattern/OffsetY", String(t.offset[1]));
    p.set("Texture/Pattern/isRandomOffsetX", bool(t.random[0]));
    p.set("Texture/Pattern/isRandomOffsetY", bool(t.random[1]));
    p.set("Texture/Pattern/MaximumOffsetX", String(t.maxOffset[0]));
    p.set("Texture/Pattern/MaximumOffsetY", String(t.maxOffset[1]));
  } else p.set("Texture/Pattern/Enabled", "false");
  return { name: b.name, engine, params: p };
}

/** A sensor of the app's own from one kept as the original keeps it. */
export const sensorOfState = (s: SensorState, curve: Curve): Sensor => {
  const out: Sensor = { id: s.id, curve };
  if (s.length !== undefined) out.length = s.length;
  if (s.periodic !== undefined) out.periodic = s.periodic;
  if (s.offset !== undefined) out.offset = s.offset;
  if (s.locked !== undefined) out.locked = s.locked;
  return out;
};
export { LINEAR };

// ---- a preset file

const cdata = (v: string): string => `<![CDATA[${v.replace(/]]>/g, "]]]]><![CDATA[>")}]]>`;
/** Settings as the original's settings text keeps them (each a param of words): a Filter brush's filter settings. */
export const paramsXml = (values: Readonly<Record<string, string | number | boolean>>): string =>
  `<!DOCTYPE params>\n<params version="1">${Object.entries(values).map(([k, v]) => `<param name="${esc(k)}" type="string">${cdata(String(v))}</param>`).join("")}</params>`;
/** The settings as a preset file keeps them (the original's preset XML: its engine, its name, each setting as text). */
export function presetXml(s: PresetSettings): string {
  const params = [...s.params].map(([k, v]) => `<param type="string" name="${esc(k)}">${cdata(v)}</param>`).join("");
  return `<Preset paintopid="${esc(s.engine)}" name="${esc(s.name)}">${params}</Preset>`;
}
const CRC = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc32 = (b: Uint8Array): number => {
  let c = 0xffffffff;
  for (const x of b) c = CRC[(c ^ x) & 255]! ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};
/** A PNG with texts added before its end (each an iTXt chunk, UTF-8, as the original keeps a preset's settings in its picture). */
export function pngWithText(png: Uint8Array, texts: ReadonlyArray<readonly [string, string]>): Uint8Array {
  const end = png.length - 12; // (the last chunk is IEND, 12 bytes)
  const enc = new TextEncoder(), chunks: Uint8Array[] = [];
  for (const [key, text] of texts) {
    const k = enc.encode(key), t = enc.encode(text);
    const data = new Uint8Array(k.length + 5 + t.length);
    data.set(k, 0);
    // (keyword, 0, not compressed, method 0, no language, 0, no translated keyword, 0, the text)
    data.set(t, k.length + 5);
    const body = new Uint8Array(4 + data.length);
    body.set(enc.encode("iTXt"), 0);
    body.set(data, 4);
    const out = new Uint8Array(12 + data.length), v = new DataView(out.buffer);
    v.setUint32(0, data.length);
    out.set(body, 4);
    v.setUint32(8 + data.length, crc32(body));
    chunks.push(out);
  }
  const size = chunks.reduce((n, c) => n + c.length, 0), out = new Uint8Array(png.length + size);
  out.set(png.subarray(0, end), 0);
  let at = end;
  for (const c of chunks) (out.set(c, at), (at += c.length));
  out.set(png.subarray(end), at);
  return out;
}

/** The spray engine's settings as the original writes them (shape dynamics under ShapeDynamics/, version 2.3). */
export function sprayParams(s: SpraySettings): Array<[string, string]> {
  const radial = ({ uniform: "uniform", gaussian: "gaussian", cluster: "clusterBased", curve: "curveBased" } as const)[s.radial.type];
  return [
    ["Spray/diameter", String(s.diameter)], ["Spray/aspect", String(s.aspect)], ["Spray/rotation", String(s.rotation)], ["Spray/scale", String(s.scale)], ["Spray/spacing", String(s.spacing)],
    ["Spray/jitterMovement", bool(s.jitter)], ["Spray/jitterMoveAmount", String(s.jitterAmount)], ["Spray/useDensity", bool(s.useDensity)], ["Spray/particleCount", String(s.count)], ["Spray/coverage", String(s.coverage * 100)],
    ["Spray/angularDistributionType", s.angular.type === "curve" ? "curveBased" : "uniform"], ["Spray/angularDistributionCurve", s.angular.curve], ["Spray/angularDistributionCurveRepeat", String(s.angular.repeat)],
    ["Spray/radialDistributionType", radial], ["Spray/radialDistributionStdDeviation", String(s.radial.std)], ["Spray/radialDistributionClusteringAmount", String(s.radial.cluster)],
    ["Spray/radialDistributionCurve", s.radial.curve], ["Spray/radialDistributionCurveRepeat", String(s.radial.repeat)], ["Spray/radialDistributionCenterBiased", bool(s.radial.centerBiased)],
    ["SprayShape/enabled", bool(s.shape.enabled)], ["SprayShape/shape", String(s.shape.kind)], ["SprayShape/width", String(s.shape.w)], ["SprayShape/height", String(s.shape.h)], ["SprayShape/proportional", bool(s.shape.proportional)],
    ["ShapeDynamicsVersion", "2.3"], ["ShapeDynamics/enabled", bool(s.dyn.enabled)], ["ShapeDynamics/randomSize", bool(s.dyn.randomSize)], ["ShapeDynamics/fixedRotation", bool(s.dyn.fixedRotation)],
    ["ShapeDynamics/fixedAngle", String(Math.round(s.dyn.fixedAngle))], ["ShapeDynamics/randomRotation", bool(s.dyn.randomRotation)], ["ShapeDynamics/randomRotationWeight", String(s.dyn.randomWeight)],
    ["ShapeDynamics/followCursor", bool(s.dyn.followCursor)], ["ShapeDynamics/followCursorWeigth", String(s.dyn.followCursorWeight)], ["ShapeDynamics/followDrawingAngle", bool(s.dyn.followAngle)],
    ["ShapeDynamics/followDrawingAngleWeigth", String(s.dyn.followAngleWeight)],
    ...colourParams(s.colour),
  ];
}

/** The spray and grid engines' Color options as the original writes them. */
function colourParams(c: ParticleColour): Array<[string, string]> {
  return [
    ["ColorOption/useRandomHSV", bool(c.randomHSV)], ["ColorOption/hue", String(Math.round(c.hue))], ["ColorOption/saturation", String(Math.round(c.saturation))], ["ColorOption/value", String(Math.round(c.value))],
    ["ColorOption/useRandomOpacity", bool(c.randomOpacity)], ["ColorOption/colorPerParticle", bool(c.perParticle)], ["ColorOption/fillBackground", bool(c.fillBackground)],
    ["ColorOption/sampleInputColor", bool(c.sample)], ["ColorOption/mixBgColor", bool(c.mixBackground)],
  ];
}

/** The grid engine's settings as the original writes them (its diameter the brush's size). */
export function gridParams(g: GridSettings): Array<[string, string]> {
  return [
    ["Grid/diameter", String(g.diameter)], ["Grid/gridWidth", String(g.width)], ["Grid/gridHeight", String(g.height)], ["Grid/horizontalOffset", String(g.hOffset)], ["Grid/verticalOffset", String(g.vOffset)],
    ["Grid/divisionLevel", String(g.division)], ["Grid/pressureDivision", bool(g.pressureDivision)], ["Grid/scale", String(g.scale)], ["Grid/verticalBorder", String(g.vBorder)], ["Grid/horizontalBorder", String(g.hBorder)],
    ["Grid/randomBorder", bool(g.randomBorder)], ["GridShape/shape", String(g.shape)], ...colourParams(g.colour),
  ];
}
