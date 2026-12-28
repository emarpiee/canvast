/**
 * Brush files brought in: brush presets (.kpp: a PNG picture of the brush with its settings written inside it), tip pictures (.gbr,
 * .gih, .png) and patterns, singly or in a bundle (a zip of them with a list of their tags). A preset's settings become a brush of this
 * app (`brushes.ts`), with its tip, curves, sensors and texture; what this app cannot paint yet is said, never guessed.
 */
import { type Brush, type BrushOption, type OptionId, type Sensor, type SensorId, type SensorMix, type Texture, type GridSettings, type ParticleColour, type SprayRadial, type SpraySettings, BRISTLE_DEFAULTS, CLONE_DEFAULTS, COLOUR_SOURCES, FILTER_BRUSH_DEFAULTS, FILTER_BRUSH_IDS, DEFORM_DEFAULTS, HATCHING_DEFAULTS, SHAPE_DEFAULTS, TANGENT_DEFAULTS, MASKING_OPS, PARTICLE_DEFAULTS, SENSOR_IDS, CURVE_DEFAULTS, SKETCH_DEFAULTS, SPRAY_DEFAULTS, TEXTURE_MODES, makeBrush } from "./brushes";
import { myPaintBase, myPaintMappings } from "./mypaint";
import { brushBlendId } from "./composite-ops";
import { LINEAR, parseCurve } from "./curve";
import { addPattern, hasPattern } from "./resources";
import { readGradientFile } from "./gradient";
import { readPaletteFile } from "./palette-file";
import { type AutoTip, type ImageTip, type TextTip, TEXT_TIP_FONT, TIP_APPLICATIONS, addTipPicture, addTipPipe, isGreyPixel, autoTip, hasTipPicture, pictureCoverage, tipPicture, tipPictureOf, type TipPipe } from "./tip";

// ---- the PNG's text

const u32 = (b: Uint8Array, i: number): number => ((b[i]! << 24) | (b[i + 1]! << 16) | (b[i + 2]! << 8) | b[i + 3]!) >>> 0;
const latin = (b: Uint8Array): string => Array.from(b, (c) => String.fromCharCode(c)).join("");

async function inflate(data: Uint8Array): Promise<Uint8Array> {
  const s = new Blob([data as BlobPart]).stream().pipeThrough(new DecompressionStream("deflate"));
  return new Uint8Array(await new Response(s).arrayBuffer());
}

/** The text a PNG keeps under `key` (tEXt, zTXt or iTXt), or null. */
export async function pngText(bytes: Uint8Array, key: string): Promise<string | null> {
  if (bytes.length < 8 || u32(bytes, 0) !== 0x89504e47) return null;
  let i = 8;
  while (i + 8 <= bytes.length) {
    const n = u32(bytes, i), type = latin(bytes.subarray(i + 4, i + 8)), data = bytes.subarray(i + 8, i + 8 + n);
    if (type === "tEXt" || type === "zTXt" || type === "iTXt") {
      const z = data.indexOf(0);
      if (z > 0 && latin(data.subarray(0, z)) === key) {
        if (type === "tEXt") return new TextDecoder().decode(data.subarray(z + 1));
        if (type === "zTXt") return new TextDecoder().decode(await inflate(data.subarray(z + 2)));
        // iTXt: compressed flag, method, language\0, translated keyword\0, text
        const comp = data[z + 1] === 1;
        let j = z + 3;
        j = data.indexOf(0, j) + 1;
        j = data.indexOf(0, j) + 1;
        const t = data.subarray(j);
        return new TextDecoder().decode(comp ? await inflate(t) : t);
      }
    }
    if (type === "IEND") break;
    i += 12 + n;
  }
  return null;
}

/** A preset's settings: its name, its engine, and each setting as text. */
export interface PresetText {
  name: string;
  engine: string;
  params: Map<string, string>;
}
const unesc = (s: string): string => s.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, "&");
export function readPresetXml(xml: string): PresetText | null {
  const head = /<Preset\b([^>]*)>/.exec(xml);
  if (!head) return null;
  const attr = (k: string): string => unesc(new RegExp(`\\b${k}="([^"]*)"`).exec(head[1]!)?.[1] ?? "");
  return { name: attr("name"), engine: attr("paintopid"), params: paramsOf(xml) };
}
/** The params of the original's settings text (a preset's, or a filter's configuration inside one): each param's name and words; text
 *  held in pieces to keep a "]]>" inside is joined again, and a "bytearray" one (kept in base64, as a MyPaint brush) read back as the
 *  original reads it: its text, or its base64 as it is when it holds a picture or other bytes, for their own readers. */
export function paramsOf(xml: string): Map<string, string> {
  const params = new Map<string, string>();
  for (const m of xml.matchAll(/<param\b([^>]*?)(?:\/>|>(?:<!\[CDATA\[([\s\S]*?)\]\]>|([^<]*))<\/param>)/g)) {
    const name = /\bname="([^"]*)"/.exec(m[1]!)?.[1];
    if (name === undefined) continue;
    const value = m[2] !== undefined ? m[2].replace(/\]\]\]\]><!\[CDATA\[>/g, "]]>") : unesc(m[3] ?? "");
    params.set(unesc(name), /\btype="bytearray"/.test(m[1]!) ? bytesText(value) : value);
  }
  return params;
}
/** A base64 "bytearray" param's text when its bytes are text; else its base64 as it was. */
function bytesText(b64: string): string {
  try {
    const bin = atob(b64.replace(/\s+/g, ""));
    return new TextDecoder("utf-8", { fatal: true }).decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)));
  } catch {
    return b64;
  }
}

// ---- settings into a brush

const num = (v: string | undefined, d: number): number => {
  const n = Number(v);
  return v !== undefined && v !== "" && Number.isFinite(n) ? n : d;
};
const yes = (v: string | undefined): boolean => v === "true" || v === "1";
const ALIAS: Record<string, SensorId> = { declination: "tiltelevation", ascension: "tiltdirection", fuzzy: "fuzzy", fuzzystroke: "fuzzystroke", fuzzyStroke: "fuzzystroke", pressureIn: "pressurein", tangentialpressure: "tangentialpressure" };
const sensorId = (id: string): SensorId | null => ALIAS[id] ?? ((SENSOR_IDS as readonly string[]).includes(id.toLowerCase()) ? (id.toLowerCase() as SensorId) : null);

function attrsOf(tag: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const a of tag.matchAll(/([\w:.-]+)\s*=\s*"([^"]*)"/g)) out[a[1]!] = unesc(a[2]!);
  return out;
}
/** The sensors of an option's settings (one, or a list), each with its own curve. */
function sensorsOf(text: string): Array<Sensor & { hasCurve: boolean }> {
  const out: Array<Sensor & { hasCurve: boolean }> = [];
  const one = (tag: string, body: string): void => {
    const a = attrsOf(tag), id = sensorId(a["id"] ?? "");
    if (!id) return;
    const c = /<curve>([^<]*)<\/curve>/.exec(body)?.[1];
    const s: Sensor & { hasCurve: boolean } = { id, curve: (c && parseCurve(c)) || LINEAR, hasCurve: !!c };
    if (a["length"]) s.length = num(a["length"], 30);
    if (a["periodic"]) s.periodic = yes(a["periodic"]);
    if (a["angleOffset"]) s.offset = num(a["angleOffset"], 0);
    if (a["lockedAngleMode"]) s.locked = yes(a["lockedAngleMode"]);
    out.push(s);
  };
  if (/id="sensorslist"/.test(text)) {
    for (const m of text.matchAll(/<ChildSensor\b([^>]*?)(?:\/>|>([\s\S]*?)<\/ChildSensor>)/g)) one(m[1]!, m[2] ?? "");
  } else {
    const m = /<params\b([^>]*?)(?:\/>|>([\s\S]*?)<\/params>)/.exec(text);
    if (m) one(m[1]!, m[2] ?? "");
  }
  return out;
}
const MIXES: SensorMix[] = ["multiply", "add", "max", "min", "difference"];

/**
 * An option as the preset has it: on when the file says so (opacity and flow are always on), its sensors when it uses its curves, each
 * with its own curve or the one they share. Null when off.
 */
function optionOf(p: Map<string, string>, id: string, alwaysOn: boolean, prefix = ""): BrushOption | null {
  const k = prefix + id;
  const on = alwaysOn || yes(p.get("Pressure" + k));
  if (!on) return null;
  const value = num(p.get(k + "Value"), 1);
  const useCurve = p.get(k + "UseCurve") !== "false";
  const def = p.get(k + "Sensor") ?? "";
  let sensors: Array<Sensor & { hasCurve: boolean }> = useCurve ? sensorsOf(def) : [];
  if (useCurve && !sensors.length) sensors = [{ id: "pressure", curve: LINEAR, hasCurve: false }];
  // (the curves as the original reads them: a sensor with no curve of its own has a straight one; an older file with no curve in its
  // sensors gives them all its Curve when Custom is on; sharing one curve, they all have the file's common curve, or else the last
  // sensor's)
  const legacy = !def.includes("curve") && yes(p.get("Custom" + k)) ? parseCurve(p.get("Curve" + k) ?? "") : null;
  if (legacy) sensors = sensors.map((s) => ({ ...s, curve: legacy }));
  if (p.get(k + "UseSameCurve") !== "false") {
    const c = parseCurve(p.get(k + "commonCurve") ?? "") || legacy || (def.includes("curve") ? sensors[sensors.length - 1]?.curve : null) || LINEAR;
    sensors = sensors.map((s) => ({ ...s, curve: c }));
  }
  // (always on with no sensors: its strength alone, kept by the brush itself (opacity, flow) or by its caller (texture))
  if (!useCurve && alwaysOn) return null;
  return { value, mix: MIXES[num(p.get(k + "curveMode"), 0)] ?? "multiply", sensors: sensors.map(({ hasCurve: _, ...s }) => s) };
}

/** The tip a preset's brush definition describes; picture tips by their file's name. */
function tipOf(def: string): { tip: AutoTip | ImageTip | TextTip; size: number; spacing: number; auto: number | null } | null {
  const b = /<Brush\b([^>]*)>/.exec(def);
  if (!b) return null;
  const a = attrsOf(b[1]!);
  const spacing = num(a["spacing"], 0.1), auto = yes(a["useAutoSpacing"]) ? num(a["autoSpacingCoeff"], 1) : null;
  if (a["type"] === "auto_brush") {
    const m = /<MaskGenerator\b([^>]*)\/?>/.exec(def);
    const g = attrsOf(m?.[1] ?? "");
    const soft = g["softness_curve"] ? parseCurve(g["softness_curve"]) : null;
    const tip = autoTip({
      shape: g["type"] === "rect" ? "rect" : "circle",
      edge: g["id"] === "soft" ? "soft" : g["id"] === "gauss" ? "gauss" : "default",
      ratio: num(g["ratio"], 1), hfade: num(g["hfade"], 1), vfade: num(g["vfade"], 1), spikes: num(g["spikes"], 2),
      angle: num(a["angle"], 0), antialias: yes(g["antialiasEdges"]), density: num(a["density"], 1), randomness: num(a["randomness"], 0),
      ...(soft ? { softCurve: soft } : {}),
    });
    return { tip, size: Math.max(1, num(g["diameter"], 20)), spacing, auto };
  }
  if (a["type"] === "png_brush" || a["type"] === "gbr_brush" || a["type"] === "abr_brush" || a["type"] === "svg_brush") {
    const tip: ImageTip = { type: "image", file: a["filename"] ?? "", scale: num(a["scale"], 1), angle: num(a["angle"], 0), ...colourWays(a) };
    return { tip, size: 0, spacing, auto };
  }
  if (a["type"] === "kis_text_brush") {
    const tip: TextTip = { type: "text", text: a["text"] ?? "", font: a["font"] || TEXT_TIP_FONT, pipe: yes(a["pipe"]), scale: num(a["scale"], 1), angle: num(a["angle"], 0) };
    return { tip, size: 0, spacing, auto };
  }
  return null;
}

/** How a colour picture tip paints, from its settings (the original's, older files' ways too). */
export function colourWays(a: Record<string, string>): Partial<ImageTip> {
  const out: Partial<ImageTip> = {};
  if (a["preserveLightness"] !== undefined && yes(a["preserveLightness"])) out.application = "lightness";
  else if (a["brushApplication"] !== undefined) out.application = TIP_APPLICATIONS[Math.round(num(a["brushApplication"], 0))] ?? "mask";
  else if (a["ColorAsMask"] !== undefined && yes(a["ColorAsMask"])) out.application = "mask";
  let mid = num(a["AdjustmentMidPoint"], 127), br = num(a["BrightnessAdjustment"], 0), ct = num(a["ContrastAdjustment"], 0);
  if (num(a["AdjustmentVersion"], 1) < 2 && a["AutoAdjustMidPoint"] === undefined) {
    // (older files kept them at half their range, as the original reads them)
    mid = Math.max(0, Math.min(255, 127 + (Math.trunc(mid) - 127) * 2));
    br *= 2;
    ct *= 2;
    if (ct < 0) ct = 1 / (1 - ct) - 1;
  }
  if (mid !== 127) out.midPoint = mid;
  if (br) out.brightness = br;
  if (ct) out.contrast = ct;
  if (yes(a["AutoAdjustMidPoint"])) out.autoMid = true;
  return out;
}

/** What became of one preset. */
export interface PresetResult {
  brush: Brush | null;
  /** Why it could not be brought in, or what of it is not painted yet. */
  notes: string[];
  /** Tip pictures and patterns it needs that are not known yet. */
  missing: string[];
}

/** A brush from a preset's settings (null with why, for an engine this app does not have). */
export function brushFromPreset(t: PresetText, file: string, tags: readonly string[] = []): PresetResult {
  const p = t.params, notes: string[] = [], missing: string[] = [];
  const engine = t.engine || p.get("paintop") || "";
  if (!ENGINES.has(engine)) return { brush: null, notes: [`its ${engine || "unknown"} engine is not in this app yet`], missing };
  // (the quick, shape and MyPaint brushes keep no tip: a hard round one stands for it, the quick brush's diameter and spacing its own keys, as the original's)
  // (the grid, particle, deform, curve and spray engines keep no tip of their own either, as the original's: their sizes are their own keys)
  const tipless = !p.has("brush_definition") && TIPLESS.has(engine);
  const def = engine === "roundmarker" || engine === "experimentbrush" || engine === "mypaintbrush" || tipless
    ? { tip: autoTip(), size: Math.max(0.01, Math.min(1000, num(p.get("diameter"), 30))), spacing: Math.max(0.01, num(p.get("spacing"), 0.02)), auto: yes(p.get("useAutoSpacing")) ? num(p.get("autoSpacingCoeff"), 1) : null }
    : tipOf(p.get("brush_definition") ?? "");
  if (!def) return { brush: null, notes: ["its tip could not be read"], missing };
  let size = def.size;
  if (def.tip.type === "image") {
    if (!def.tip.file) return { brush: null, notes: ["its tip has no picture"], missing };
    if (/\.abr$/i.test(def.tip.file)) notes.push("its tip is a kind of picture this app does not read yet: a round tip stands in");
    else if (!hasTipPicture(def.tip.file)) missing.push(def.tip.file);
    // (a picture tip's size: its picture's longer side at its scale, as the original's)
    const pic = tipPicture(def.tip.file);
    size = Math.max(1, Math.round((pic ? Math.max(pic.w, pic.h) : 64) * def.tip.scale));
  }
  // (a text tip's size: its text's longer side, or its first letter's in pipe mode, at its scale)
  if (def.tip.type === "text") {
    const pic = tipPictureOf(def.tip);
    size = Math.max(1, Math.round((pic ? Math.max(pic.w, pic.h) : 64) * def.tip.scale));
  }
  const options: Partial<Record<OptionId, BrushOption>> = {};
  const put = (id: OptionId, o: BrushOption | null): void => void (o && (options[id] = o));
  put("size", optionOf(p, "Size", false));
  put("opacity", optionOf(p, "Opacity", true));
  put("flow", optionOf(p, "Flow", true));
  put("ratio", optionOf(p, "Ratio", false));
  put("rotation", optionOf(p, "Rotation", false));
  put("spacing", optionOf(p, "Spacing", false));
  put("scatter", optionOf(p, "Scatter", false));
  put("softness", optionOf(p, "Softness", false));
  put("mirror", optionOf(p, "Mirror", false));
  put("sharpness", optionOf(p, "Sharpness", false));
  // (an older file keeps Scatter's strength as its amount, and Sharpness's as its factor)
  if (options.scatter && !p.has("ScatterValue") && p.has("Scattering/Amount")) options.scatter = { ...options.scatter, value: num(p.get("Scattering/Amount"), 1) };
  if (options.sharpness && !p.has("SharpnessValue") && p.has("Sharpness/factor")) options.sharpness = { ...options.sharpness, value: num(p.get("Sharpness/factor"), 1) };
  // (the opacity and flow options hold the brush's own opacity and flow as their strength)
  const opacity = num(p.get("OpacityValue"), 1), flow = num(p.get("FlowValue"), 1);
  if (options.opacity) options.opacity = { ...options.opacity, value: opacity };
  if (options.flow) options.flow = { ...options.flow, value: flow };
  let texture: Texture | undefined;
  if (yes(p.get("Texture/Pattern/Enabled"))) {
    const name = patternName(p);
    if (name && !hasPattern(name)) missing.push(`pattern:${name}`);
    const mode = TEXTURE_MODES[Math.round(num(p.get("Texture/Pattern/TexturingMode"), 0))] ?? "multiply";
    // (only the pixel brush paints the Lightness Map and Gradient Map modes, as the original's: the others mask as multiply)
    const coloured = (mode === "lightness" || mode === "gradient") && engine === "paintbrush";
    if ((mode === "lightness" || mode === "gradient") && !coloured) notes.push(`its texture's ${mode === "lightness" ? "Lightness Map" : "Gradient Map"} mode is painted as multiply`);
    const neutral = num(p.get("Texture/Pattern/NeutralPoint"), 0.5);
    texture = {
      pattern: name, scale: num(p.get("Texture/Pattern/Scale"), 1), brightness: num(p.get("Texture/Pattern/Brightness"), 0), contrast: num(p.get("Texture/Pattern/Contrast"), 1),
      invert: yes(p.get("Texture/Pattern/Invert")), mode: (mode === "lightness" || mode === "gradient") && !coloured ? "multiply" : mode,
      ...(neutral !== 0.5 ? { neutral: Math.max(0, Math.min(1, neutral)) } : {}),
      ...(yes(p.get("Texture/Pattern/UseSoftTexturing")) ? { soft: true } : {}), ...(yes(p.get("Texture/Pattern/AutoInvertOnErase")) ? { invertOnErase: true } : {}),
      cutoff: [num(p.get("Texture/Pattern/CutoffLeft"), 0), num(p.get("Texture/Pattern/CutoffRight"), 255), (Math.round(num(p.get("Texture/Pattern/CutoffPolicy"), 0)) as 0 | 1 | 2)],
      offset: [num(p.get("Texture/Pattern/OffsetX"), 0), num(p.get("Texture/Pattern/OffsetY"), 0)],
      random: [yes(p.get("Texture/Pattern/isRandomOffsetX")), yes(p.get("Texture/Pattern/isRandomOffsetY"))],
      maxOffset: [num(p.get("Texture/Pattern/MaximumOffsetX"), 0), num(p.get("Texture/Pattern/MaximumOffsetY"), 0)],
    };
    // (its strength a curve option like any other: switched off, none, so the texture is at full strength, as the original's)
    put("texture", optionOf(p, "Texture/Strength/", false));
  }
  // (the airbrush: dabs by time as well, at its rate, scaled by its Rate option)
  const airbrush = yes(p.get("PaintOpSettings/isAirbrushing")) && engine !== "filter" ? { rate: num(p.get("PaintOpSettings/rate"), 20), ignoreSpacing: yes(p.get("PaintOpSettings/ignoreSpacing")) } : undefined;
  if (airbrush) put("rate", optionOf(p, "Rate", false));
  // (the masked brush: a pixel brush of its own, kept under its prefix, laid along the stroke and mixing with it by its mode)
  let masking: Brush["masking"];
  if (yes(p.get("MaskingBrush/Enabled")) && engine === "paintbrush") {
    const PRE = "MaskingBrush/Preset/", sub = new Map([...p].filter(([k]) => k.startsWith(PRE)).map(([k, v]) => [k.slice(PRE.length), v]));
    const m = brushFromPreset({ name: `${t.name} mask`, engine: "paintbrush", params: sub }, `${file}#mask`);
    if (m.brush) {
      masking = { brush: m.brush, op: MASKING_OPS[p.get("MaskingBrush/MaskingCompositeOp") ?? "multiply"] ?? "multiply", useMasterSize: p.get("MaskingBrush/UseMasterSize") !== "false", coeff: num(p.get("MaskingBrush/MasterSizeCoeff"), 1) };
      missing.push(...m.missing);
    } else notes.push("its masking brush could not be read");
  }
  let colourSource: Brush["colourSource"];
  if (engine === "paintbrush") {
    // (its colour options: the colour of each dab from its source, mixed, darkened and turned, as the original's)
    put("lightnessStrength", optionOf(p, "LightnessStrength", false));
    put("darken", optionOf(p, "Darken", false));
    put("mix", optionOf(p, "Mix", false));
    put("hue", optionOf(p, "h", false));
    put("saturation", optionOf(p, "s", false));
    put("value", optionOf(p, "v", false));
    const src = p.get("ColorSource/Type") ?? "plain";
    if (src !== "plain" && (COLOUR_SOURCES as readonly string[]).includes(src)) colourSource = src as Brush["colourSource"];
  }
  const blend = brushBlendId(p.get("CompositeOp") ?? "normal");
  let kind: Brush["kind"] = "paint", filter: Brush["filter"], smudge: Brush["smudge"], sketch: Brush["sketch"], spray: Brush["spray"], curve: Brush["curve"], grid: Brush["grid"], particle: Brush["particle"], hatching: Brush["hatching"], deform: Brush["deform"], shape: Brush["shape"], clone: Brush["clone"], tangent: Brush["tangent"], bristle: Brush["bristle"], mypaint: Brush["mypaint"];
  if (engine === "colorsmudge") {
    kind = "smudge";
    // (as the original reads them: the smudge length's mode and two ticks, the overlay mode, and the radius kept in hundredths before)
    smudge = { dulling: num(p.get("SmudgeRateMode"), 0) === 1, smearAlpha: p.get("SmudgeRateSmearAlpha") !== "false", newEngine: yes(p.get("SmudgeRateUseNewEngine")), overlay: yes(p.get("MergedPaint")),
      thicknessMode: num(p.get("PaintThicknessThicknessMode"), 2) === 1 ? "overwrite" : "overlay" };
    put("smudge", optionOf(p, "SmudgeRate", false));
    put("colour", optionOf(p, "ColorRate", false));
    put("gradient", optionOf(p, "Gradient", false));
    put("paintThickness", optionOf(p, "PaintThickness", false));
    const radius = optionOf(p, "SmudgeRadius", false);
    if (radius) {
      const max = smudge.newEngine ? 1 : 3;
      put("radius", { ...radius, value: Math.min(max, num(p.get("SmudgeRadiusVersion"), 1) < 2 ? radius.value / 100 : radius.value) });
    }
    // (the paint colour turned by Hue, Saturation and Value at each dab)
    put("hue", optionOf(p, "h", false));
    put("saturation", optionOf(p, "s", false));
    put("value", optionOf(p, "v", false));
  } else if (engine === "sketchbrush") {
    kind = "sketch";
    // (as the original reads them, with its defaults: Sketch/… and its three options that follow the pen)
    const d = SKETCH_DEFAULTS, b = (k: string, v: boolean): boolean => (p.has(`Sketch/${k}`) ? yes(p.get(`Sketch/${k}`)) : v);
    sketch = {
      offset: Math.max(0, Math.min(200, num(p.get("Sketch/offset"), d.offset))), probability: Math.max(0, Math.min(1, num(p.get("Sketch/probability"), d.probability))),
      simpleMode: b("simpleMode", d.simpleMode), makeConnection: b("makeConnection", d.makeConnection), magnetify: b("magnetify", d.magnetify), randomRGB: b("randomRGB", d.randomRGB),
      randomOpacity: b("randomOpacity", d.randomOpacity), distanceOpacity: b("distanceOpacity", d.distanceOpacity), distanceDensity: b("distanceDensity", d.distanceDensity),
      antiAliasing: b("antiAliasing", d.antiAliasing), lineWidth: Math.max(1, Math.min(100, Math.round(num(p.get("Sketch/lineWidth"), d.lineWidth)))),
    };
    put("lineWidth", optionOf(p, "Line width", false));
    put("offsetScale", optionOf(p, "Offset scale", false));
    put("density", optionOf(p, "Density", false));
  } else if (engine === "curvebrush") {
    kind = "curve";
    // (as the original reads them: missing keys are off or 0, as its settings give them)
    const d = CURVE_DEFAULTS;
    curve = {
      makeConnection: yes(p.get("Curve/makeConnection")), smoothing: yes(p.get("Curve/smoothing")), history: Math.max(2, Math.min(300, Math.round(num(p.get("Curve/strokeHistorySize"), d.history)))),
      lineWidth: Math.max(1, Math.min(100, Math.round(num(p.get("Curve/lineWidth"), d.lineWidth)))), opacity: Math.max(0, Math.min(1, num(p.get("Curve/curvesOpacity"), d.opacity))),
    };
    put("lineWidth", optionOf(p, "Line width", false));
    put("curvesOpacity", optionOf(p, "Curves opacity", false));
  } else if (engine === "deformbrush") {
    kind = "deform";
    const d = DEFORM_DEFAULTS, n = (k: string, v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, num(p.get(k), v)));
    deform = {
      diameter: Math.round(n("Brush/diameter", d.diameter, 1, 1000)), aspect: n("Brush/aspect", d.aspect, 0.01, 2), rotation: n("Brush/rotation", d.rotation, -360, 360), scale: n("Brush/scale", d.scale, 0.01, 10),
      spacing: n("Brush/spacing", d.spacing, 0.01, 5), density: n("Brush/density", d.density, 0, 1), jitter: yes(p.get("Brush/jitterMovementEnabled")), jitterAmount: n("Brush/jitterMovement", d.jitterAmount, 0, 5),
      mode: Math.round(n("Deform/deformAction", d.mode, 1, 8)), amount: n("Deform/deformAmount", d.amount, 0, 1), bilinear: yes(p.get("Deform/bilinear")), useOldData: yes(p.get("Deform/useOldData")),
    };
    size = deform.diameter;
  } else if (engine === "hatchingbrush") {
    kind = "hatching";
    const d = HATCHING_DEFAULTS, n = (k: string, v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, num(p.get(`Hatching/${k}`), v)));
    const on = (k: string, v: boolean): boolean => (p.has(`Hatching/bool_${k}`) ? yes(p.get(`Hatching/bool_${k}`)) : v);
    // (the crossing as the original reads it: the first of its ticks that is on, none when none is)
    const cross = on("nocrosshatching", true) ? 0 : on("perpendicular", false) ? 1 : on("minusthenplus", false) ? 2 : on("plusthenminus", false) ? 3 : on("moirepattern", false) ? 4 : 0;
    hatching = {
      angle: n("angle", d.angle, -90, 90), separation: n("separation", d.separation, 1, 30), thickness: n("thickness", d.thickness, 1, 30), originX: n("origin_x", d.originX, -300, 300), originY: n("origin_y", d.originY, -300, 300),
      crosshatching: cross, intervals: Math.round(n("separationintervals", d.intervals, 1, 7)), antialias: on("antialias", false), background: on("opaquebackground", false), subpixel: on("subpixelprecision", false),
    };
    put("hatchAngle", optionOf(p, "Angle", false));
    put("crosshatching", optionOf(p, "Crosshatching", false));
    put("separation", optionOf(p, "Separation", false));
    put("thickness", optionOf(p, "Thickness", false));
  } else if (engine === "particlebrush") {
    kind = "particle";
    const d = PARTICLE_DEFAULTS, n = (k: string, v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, num(p.get(`Particle/${k}`), v)));
    particle = {
      count: Math.round(n("count", d.count, 1, 500)), iterations: Math.round(n("iterations", d.iterations, 1, 200)), gravity: n("gravity", d.gravity, -1, 1),
      weight: n("weight", d.weight, 0.01, 1), scaleX: n("scaleX", d.scaleX, -10, 10), scaleY: n("scaleY", d.scaleY, -10, 10),
    };
  } else if (engine === "gridbrush") {
    kind = "grid";
    grid = gridOf(p);
    size = grid.diameter;
  } else if (engine === "spraybrush") {
    kind = "spray";
    spray = { ...sprayOf(p), tip: size };
    size = spray.diameter;
    if (spray.shape.enabled && spray.shape.kind === 4) notes.push("its particles are a picture file, which this app does not read: ellipses stand in");
  } else if (engine === "roundmarker") {
    kind = "quick";
  } else if (engine === "mypaintbrush") {
    kind = "mypaint";
    const json = p.get("MyPaint/json") ?? "", maps = myPaintMappings(json);
    if (!maps) return { brush: null, notes: ["its MyPaint brush could not be read"], missing };
    mypaint = { json };
    // (its size: the diameter of its radius, as the original shows it)
    size = Math.max(1, Math.min(1000, 2 * Math.exp(myPaintBase(json, "radius_logarithmic"))));
  } else if (engine === "hairybrush") {
    kind = "bristle";
    const d = BRISTLE_DEFAULTS, on = (k: string, v: boolean): boolean => (p.has(k) ? yes(p.get(k)) : v), n = (k: string, v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, num(p.get(k), v)));
    bristle = {
      mousePressure: on("HairyBristle/useMousePressure", d.mousePressure), scale: n("HairyBristle/scale", d.scale, -10, 10), random: n("HairyBristle/random", d.random, -10, 10), shear: n("HairyBristle/shear", d.shear, -2, 2),
      density: n("HairyBristle/density", d.density, 0, 100), threshold: on("HairyBristle/threshold", d.threshold), antialias: on("HairyBristle/antialias", d.antialias), compositing: on("HairyBristle/useCompositing", d.compositing),
      connected: on("HairyBristle/isConnected", d.connected), depletion: on("HairyInk/enabled", d.depletion), inkAmount: Math.round(n("HairyInk/inkAmount", d.inkAmount, 1, 10000)), saturation: on("HairyInk/useSaturation", d.saturation),
      opacity: on("HairyInk/useOpacity", d.opacity), weights: on("HairyInk/useWeights", d.weights), pressureWeight: n("HairyInk/pressureWeights", d.pressureWeight, 0, 100), lengthWeight: n("HairyInk/bristleLengthWeights", d.lengthWeight, 0, 100),
      inkWeight: n("HairyInk/bristleInkAmountWeight", d.inkWeight, 0, 100), depletionWeight: n("HairyInk/inkDepletionWeight", d.depletionWeight, 0, 100), soak: on("HairyInk/soak", d.soak), curve: p.get("HairyInk/inkDepletionCurve") || d.curve,
    };
  } else if (engine === "tangentnormal") {
    kind = "tangent";
    const d = TANGENT_DEFAULTS, ch = (k: string, v: number): number => Math.max(0, Math.min(5, Math.round(num(p.get(k), v))));
    tangent = {
      red: ch("Tangent/swizzleRed", d.red), green: ch("Tangent/swizzleGreen", d.green), blue: ch("Tangent/swizzleBlue", d.blue), direction: Math.max(0, Math.min(3, Math.round(num(p.get("Tangent/directionType"), d.direction)))),
      elevation: Math.max(0, Math.min(100, num(p.get("Tangent/elevationSensitivity"), d.elevation))), mix: Math.max(0, Math.min(100, num(p.get("Tangent/mixValue"), d.mix))),
    };
  } else if (engine === "duplicate") {
    kind = "clone";
    const on = (k: string, v: boolean): boolean => (p.has(k) ? yes(p.get(k)) : v), d = CLONE_DEFAULTS;
    clone = { healing: on("Duplicateop/Healing", d.healing), moveSource: on("Duplicateop/MoveSourcePoint", d.moveSource), resetSource: on("Duplicateop/ResetSourcePoint", d.resetSource), fromAll: on("Duplicateop/CloneFromProjection", d.fromAll) };
    if (yes(p.get("Duplicateop/CorrectPerspective"))) notes.push("it corrects the perspective, which this app does not do yet: it copies straight");
  } else if (engine === "experimentbrush") {
    kind = "shape";
    const d = SHAPE_DEFAULTS, n = (k: string, v: number, hi: number): number => Math.max(0, Math.min(hi, num(p.get(k), v)));
    const on = (k: string, v: boolean): boolean => (p.has(k) ? yes(p.get(k)) : v);
    shape = {
      speed: on("Experiment/speedEnabled", d.speed), speedValue: n("Experiment/speed", d.speedValue, 100), smooth: on("Experiment/smoothing", d.smooth), smoothValue: n("Experiment/smoothingValue", d.smoothValue, 100),
      displace: on("Experiment/displacementEnabled", d.displace), displaceValue: n("Experiment/displacement", d.displaceValue, 100), winding: on("Experiment/windingFill", d.winding), hardEdge: on("Experiment/hardEdge", d.hardEdge),
    };
    if (num(p.get("Experiment/fillType"), 0) === 1) notes.push("it fills with the pattern, which this app does not do yet: the colour stands in");
  } else if (engine === "filter") {
    // (a preset that names no filter, as the engine's own default one: the Blur filter)
    const fid = p.get("Filter/id") || FILTER_BRUSH_DEFAULTS.id;
    if (!FILTER_BRUSH_IDS.includes(fid)) return { brush: null, notes: [`its ${fid || "missing"} filter is not one a brush paints with`], missing };
    kind = "blur";
    filter = { id: fid, values: Object.fromEntries(paramsOf(p.get("Filter/configuration") ?? "")), smudge: yes(p.get("Filter/smudgeMode")) };
  }
  const id = `file:${file}`;
  const brush = makeBrush({
    id, name: t.name.replace(/^[a-z]\)_/, "").replace(/_/g, " ") || file, kind, ...(smudge ? { smudge } : {}), ...(sketch ? { sketch } : {}), ...(spray ? { spray } : {}), ...(curve ? { curve } : {}), ...(grid ? { grid } : {}), ...(particle ? { particle } : {}), ...(hatching ? { hatching } : {}), ...(deform ? { deform } : {}), ...(shape ? { shape } : {}), ...(clone ? { clone } : {}), ...(tangent ? { tangent } : {}), ...(bristle ? { bristle } : {}), ...(mypaint ? { mypaint } : {}), ...(filter ? { filter } : {}), size, tip: def.tip, spacing: def.spacing, autoSpacing: def.auto,
    // (the quick brush's stroke is one even shape, as washing makes it, at full flow)
    isotropic: yes(p.get("Spacing/Isotropic")), ...(yes(p.get("PaintOpSettings/updateSpacingBetweenDabs")) ? { spacingUpdates: true } : {}), wash: kind === "quick" || num(p.get("PaintOpAction"), 2) !== 1, opacity, flow: kind === "quick" ? 1 : flow, options,
    scatterAxes: [yes(p.get("Scattering/AxisX")), yes(p.get("Scattering/AxisY"))], mirror: [yes(p.get("HorizontalMirrorEnabled")), yes(p.get("VerticalMirrorEnabled"))],
    // (Eraser on its blending page makes it an eraser, whatever its mode, as the original's)
    blend: blend === "erase" || yes(p.get("EraserMode")) ? "erase" : blend, ...(texture ? { texture } : {}), strength: num(p.get("SmudgeRateValue"), engine === "colorsmudge" ? 1 : 0.6), tags: tags.length ? tags : ["brought in"], from: file,
    // (Sharpness's own two: an older file keeps Soften edge as its factor)
    preset: { name: t.name, engine, params: new Map(p) },
    ...(colourSource ? { colourSource } : {}),
    ...(airbrush ? { airbrush } : {}),
    ...(masking ? { masking } : {}),
    // (a file from before the original had this setting pulls its dabs onto whole pixels, as it did then)
    sharpAlign: p.has("Sharpness/alignoutline") ? yes(p.get("Sharpness/alignoutline")) : true,
    sharpSoftness: p.has("Sharpness/factor") && !p.has("SharpnessValue") ? Math.trunc(num(p.get("Sharpness/factor"), 0) * 100) : Math.trunc(num(p.get("Sharpness/softness"), 0)),
  });
  return { brush, notes, missing };
}

/** The spray engine's settings from a brush file, as the original reads them (an older file's keys and its center-biased spread too). */
export function sprayOf(p: Map<string, string>): SpraySettings {
  const d = SPRAY_DEFAULTS, b = (k: string, v: boolean): boolean => (p.has(k) ? yes(p.get(k)) : v), n = (k: string, v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, num(p.get(k), v)));
  const radialText = p.get("Spray/radialDistributionType") ?? "";
  const radial: SprayRadial = radialText === "gaussian" || radialText === "uniform" || radialText === "curveBased" || radialText === "clusterBased"
    ? (({ gaussian: "gaussian", uniform: "uniform", curveBased: "curve", clusterBased: "cluster" }) as const)[radialText]
    : b("Spray/gaussianDistribution", false) ? "gaussian" : "uniform";
  // (shape dynamics: version 2.2 kept them under SprayShape/, later ones under ShapeDynamics/)
  const old = (p.get("ShapeDynamicsVersion") ?? "2.2") === "2.2", D = old ? "SprayShape/" : "ShapeDynamics/";
  return {
    diameter: Math.round(n("Spray/diameter", d.diameter, 1, 1000)), aspect: n("Spray/aspect", d.aspect, 0, 2), rotation: n("Spray/rotation", d.rotation, -360, 360), scale: n("Spray/scale", d.scale, 0, 10),
    spacing: n("Spray/spacing", d.spacing, 0, 5), jitter: b("Spray/jitterMovement", d.jitter), jitterAmount: n("Spray/jitterMoveAmount", d.jitterAmount, 0, 5),
    useDensity: b("Spray/useDensity", d.useDensity), count: Math.round(n("Spray/particleCount", d.count, 1, 1000)), coverage: n("Spray/coverage", d.coverage * 100, 0.001, 100) / 100,
    angular: { type: p.get("Spray/angularDistributionType") === "curveBased" ? "curve" : "uniform", curve: p.get("Spray/angularDistributionCurve") || d.angular.curve, repeat: Math.round(n("Spray/angularDistributionCurveRepeat", 1, 1, 10)) },
    radial: {
      type: radial, std: n("Spray/radialDistributionStdDeviation", d.radial.std, 0.01, 1), cluster: n("Spray/radialDistributionClusteringAmount", d.radial.cluster, -100, 100),
      curve: p.get("Spray/radialDistributionCurve") || d.radial.curve, repeat: Math.round(n("Spray/radialDistributionCurveRepeat", 1, 1, 10)), centerBiased: b("Spray/radialDistributionCenterBiased", true),
    },
    shape: { enabled: b("SprayShape/enabled", true), kind: Math.round(n("SprayShape/shape", d.shape.kind, 0, 4)), w: Math.round(n("SprayShape/width", d.shape.w, 1, 1000)), h: Math.round(n("SprayShape/height", d.shape.h, 1, 1000)), proportional: b("SprayShape/proportional", d.shape.proportional) },
    dyn: {
      enabled: old ? false : b("ShapeDynamics/enabled", false), randomSize: b(`${D}randomSize`, false), fixedRotation: b(`${D}fixedRotation`, false), fixedAngle: n(`${D}fixedAngle`, 0, 0, 360),
      randomRotation: b(`${D}randomRotation`, false), randomWeight: n(`${D}randomRotationWeight`, 0, 0, 1), followCursor: b(`${D}followCursor`, false), followCursorWeight: n(`${D}followCursorWeigth`, 0, 0, 1),
      followAngle: b(`${D}followDrawingAngle`, false), followAngleWeight: n(`${D}followDrawingAngleWeigth`, 0, 0, 1),
    },
    colour: particleColourOf(p),
    tip: d.tip,
  };
}

/** The spray and grid engines' Color options, as the original reads them. */
function particleColourOf(p: Map<string, string>): ParticleColour {
  const b = (k: string): boolean => yes(p.get(`ColorOption/${k}`)), n = (k: string, lo: number, hi: number): number => Math.max(lo, Math.min(hi, num(p.get(`ColorOption/${k}`), 0)));
  return {
    randomHSV: b("useRandomHSV"), hue: n("hue", -180, 180), saturation: n("saturation", -100, 100), value: n("value", -100, 100), randomOpacity: b("useRandomOpacity"),
    perParticle: b("colorPerParticle"), fillBackground: b("fillBackground"), sample: b("sampleInputColor"), mixBackground: b("mixBgColor"),
  };
}

/** The grid engine's settings from a brush file, as the original reads them (missing keys 0 or off; cells at least a pixel). */
export function gridOf(p: Map<string, string>): GridSettings {
  const n = (k: string, lo: number, hi: number): number => Math.max(lo, Math.min(hi, num(p.get(`Grid/${k}`), 0))), b = (k: string): boolean => yes(p.get(`Grid/${k}`));
  return {
    diameter: Math.round(n("diameter", 1, 999)), width: Math.round(n("gridWidth", 1, 999)), height: Math.round(n("gridHeight", 1, 999)), hOffset: n("horizontalOffset", -50, 50), vOffset: n("verticalOffset", -50, 50),
    division: Math.round(n("divisionLevel", 0, 25)), pressureDivision: b("pressureDivision"), scale: p.has("Grid/scale") ? n("scale", 0.1, 10) : 1, vBorder: n("verticalBorder", 0, 100), hBorder: n("horizontalBorder", 0, 100),
    randomBorder: b("randomBorder"), shape: Math.round(Math.max(0, Math.min(4, num(p.get("GridShape/shape"), 0)))), colour: particleColourOf(p),
  };
}

// ---- tip pictures and patterns

/** A GIMP brush (.gbr): its size and how much paint each pixel puts down; null when it is not one. Also its place after it ends. */
export function readGbr(b: Uint8Array, at = 0): { w: number; h: number; a: Float32Array; rgba?: Uint8ClampedArray; end: number } | null {
  if (b.length < at + 28) return null;
  const header = u32(b, at), version = u32(b, at + 4), w = u32(b, at + 8), h = u32(b, at + 12), bytes = u32(b, at + 16);
  if (version < 1 || version > 3 || w < 1 || h < 1 || w > 8192 || h > 8192 || (bytes !== 1 && bytes !== 4)) return null;
  const start = at + header, n = w * h, end = start + n * bytes;
  if (end > b.length) return null;
  const a = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    if (bytes === 1) a[i] = b[start + i]! / 255; // (its value is how much paint: the picture shown is 255 less it)
    else {
      const o = start + i * 4;
      a[i] = pictureCoverage(b[o]!, b[o + 1]!, b[o + 2]!, b[o + 3]!);
    }
  }
  return bytes === 4 ? { w, h, a, rgba: new Uint8ClampedArray(b.subarray(start, end)), end } : { w, h, a, end };
}
/**
 * A GIMP animated brush (.gih): its pictures and how one is picked at each dab, as the original reads its second line (`dim`, then each
 * dimension's `rank` and `sel`, in that order; a way it does not know is constant, a rank of 0 too); null when it is not one.
 */
export function readGih(b: Uint8Array): { pipe: TipPipe; pictures: Array<NonNullable<ReturnType<typeof readGbr>>> } | null {
  // (two lines of text, then the pictures one after another)
  const first = b.indexOf(10);
  if (first < 0) return null;
  const second = b.indexOf(10, first + 1);
  if (second < 0) return null;
  const line = latin(b.subarray(first + 1, second)), n = Math.max(1, Math.min(4096, parseInt(line, 10) || 1));
  let dim = 0;
  const rank: number[] = [], sel: TipPipe["sel"] = [];
  const WAYS = ["incremental", "angular", "velocity", "random", "pressure", "xtilt", "ytilt"] as const;
  for (const token of line.slice(line.indexOf(" ") + 1).split(/\s+/)) {
    const [k, v, more] = token.split(":");
    if (!k || v === undefined || more !== undefined) continue;
    if (k === "dim") {
      dim = parseInt(v, 10);
      if (!(dim >= 1 && dim <= 4)) dim = 1;
    } else if (/^sel\d+$/.test(k) && +k.slice(3) < dim) sel[+k.slice(3)] = (WAYS as readonly string[]).includes(v) ? (v as TipPipe["sel"][number]) : "constant";
    else if (/^rank\d+$/.test(k) && +k.slice(4) < dim) rank[+k.slice(4)] = Math.max(0, parseInt(v, 10) || 0);
  }
  const pictures: Array<NonNullable<ReturnType<typeof readGbr>>> = [];
  for (let at = second + 1, i = 0; i < n; i++) {
    const g = readGbr(b, at);
    if (!g) break;
    pictures.push(g);
    at = g.end;
  }
  if (!pictures.length) return null;
  const dims = Array.from({ length: dim }, (_, i) => i);
  return { pipe: { frames: pictures.length, rank: dims.map((i) => rank[i] ?? 0), sel: dims.map((i) => sel[i] ?? "constant") }, pictures };
}

/** RGBA pixels of a picture file (PNG, JPEG…), or null. */
export async function pictureOf(bytes: Uint8Array): Promise<{ w: number; h: number; px: Uint8ClampedArray } | null> {
  try {
    // (its pixels as the file has them: no colour handling, no premultiplying)
    const bmp = await createImageBitmap(new Blob([bytes as BlobPart]), { colorSpaceConversion: "none", premultiplyAlpha: "none" });
    const c = document.createElement("canvas");
    c.width = bmp.width;
    c.height = bmp.height;
    const x = c.getContext("2d", { willReadFrequently: true })!;
    x.drawImage(bmp, 0, 0);
    bmp.close();
    return { w: c.width, h: c.height, px: x.getImageData(0, 0, c.width, c.height).data };
  } catch {
    return null;
  }
}

/** An SVG tip as the original draws it: 1000 px wide at its view box's shape, on white (null when it has no size). */
async function svgTipOf(bytes: Uint8Array): Promise<{ w: number; h: number; px: Uint8ClampedArray } | null> {
  const text = new TextDecoder().decode(bytes), head = /<svg\b[^>]*>/i.exec(text)?.[0] ?? "";
  const box = /\bviewBox\s*=\s*"([^"]*)"/i.exec(head)?.[1]?.trim().split(/[\s,]+/).map(Number);
  const len = (k: string): number => parseFloat(new RegExp(`\\b${k}\\s*=\\s*"([^"]*)"`, "i").exec(head)?.[1] ?? "");
  const [bw, bh] = box && box.length === 4 ? [box[2]!, box[3]!] : [len("width"), len("height")];
  if (!(bw > 0) || !(bh > 0)) return null;
  const w = 1000, h = Math.max(1, Math.trunc((1000 * bh) / bw));
  const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: "image/svg+xml" }));
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    const x = c.getContext("2d", { willReadFrequently: true })!;
    x.fillStyle = "#fff";
    x.fillRect(0, 0, w, h);
    x.drawImage(img, 0, 0, w, h);
    return { w, h, px: x.getImageData(0, 0, w, h).data };
  } catch {
    return null;
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** A tip picture made known from its file (.gbr, .gih, .svg, or a picture). True when it was read. */
export async function addTipFile(name: string, bytes: Uint8Array): Promise<boolean> {
  if (/\.gbr$/i.test(name)) {
    const g = readGbr(bytes);
    if (g) addTipPicture(name, g.w, g.h, g.a, g.rgba);
    return !!g;
  }
  if (/\.gih$/i.test(name)) {
    const g = readGih(bytes);
    if (g) addTipPipe(name, g.pipe, g.pictures);
    return !!g;
  }
  const pic = /\.svg$/i.test(name) ? await svgTipOf(bytes) : await pictureOf(bytes);
  if (!pic) return false;
  // (an SVG tip is a mask, as the original's: grey only, its colours never painted)
  if (/\.svg$/i.test(name)) {
    const a = new Float32Array(pic.w * pic.h);
    for (let i = 0; i < a.length; i++) a[i] = pictureCoverage(pic.px[i * 4]!, pic.px[i * 4 + 1]!, pic.px[i * 4 + 2]!, 255);
    addTipPicture(name, pic.w, pic.h, a);
    return true;
  }
  const a = new Float32Array(pic.w * pic.h);
  let kept = false;
  for (let i = 0; i < a.length; i++) {
    const o = i * 4;
    a[i] = pictureCoverage(pic.px[o]!, pic.px[o + 1]!, pic.px[o + 2]!, pic.px[o + 3]!);
    kept ||= pic.px[o + 3]! < 255 || !isGreyPixel(pic.px[o]!, pic.px[o + 1]!, pic.px[o + 2]!);
  }
  // (a picture of greys with nothing see-through is only a mask, as the original's; any other keeps its pixels for its Application)
  addTipPicture(name, pic.w, pic.h, a, kept ? pic.px : undefined);
  return true;
}
/** A GIMP pattern (.pat): its size and RGBA pixels; null when it is not one. */
export function readPat(b: Uint8Array): { w: number; h: number; px: Uint8ClampedArray } | null {
  if (b.length < 24 || latin(b.subarray(20, 24)) !== "GPAT") return null;
  const header = u32(b, 0), w = u32(b, 8), h = u32(b, 12), bytes = u32(b, 16);
  if (w < 1 || h < 1 || w > 8192 || h > 8192 || bytes < 1 || bytes > 4 || header + w * h * bytes > b.length) return null;
  const px = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < w * h; i++) {
    const o = header + i * bytes, gray = bytes < 3;
    px[i * 4] = b[o]!;
    px[i * 4 + 1] = gray ? b[o]! : b[o + 1]!;
    px[i * 4 + 2] = gray ? b[o]! : b[o + 2]!;
    px[i * 4 + 3] = bytes === 2 ? b[o + 1]! : bytes === 4 ? b[o + 3]! : 255;
  }
  return { w, h, px };
}
/** A pattern made known from its picture file (or a GIMP pattern). */
export async function addPatternFile(name: string, bytes: Uint8Array): Promise<boolean> {
  const pic = /\.pat$/i.test(name) ? readPat(bytes) : await pictureOf(bytes);
  if (pic) addPattern(name, pic.w, pic.h, pic.px);
  return !!pic;
}
/**
 * The file name of a preset's pattern. A preset names it by where it was on its maker's computer ("bundle://D:/…/x.bundle:patterns/
 * rough.png", "/usr/share/…/rough.pat"): the original finds the file by that name, so only its last part counts.
 */
function patternName(p: Map<string, string>): string {
  const last = (s: string | undefined): string => (s ?? "").split(/[\\/:]/).pop()?.trim() ?? "";
  // (its name first when it is a pattern known here, as the Brush Editor sets it; else its file's name, then its name)
  const name = last(p.get("Texture/Pattern/Name")), file = last(p.get("Texture/Pattern/PatternFileName"));
  return name && hasPattern(name) ? name : file || name;
}
/** A preset's own copy of its pattern (written twice over in base64): used, as the original's, only when no file by its name is found. */
async function embeddedPattern(p: Map<string, string>): Promise<void> {
  const name = patternName(p);
  const data = p.get("Texture/Pattern/Pattern");
  if (!name || !data || hasPattern(name)) return;
  try {
    let text = atob(data.replace(/\s+/g, ""));
    if (!text.startsWith("\x89PNG")) text = atob(text.replace(/\s+/g, ""));
    await addPatternFile(name, Uint8Array.from(text, (c) => c.charCodeAt(0)));
  } catch {
    /* (not readable: the brush paints without its texture) */
  }
}

/**
 * The resource folder's own folders, as the original keeps them: brush presets, tip pictures, patterns and bundles are read; the others
 * are kept for what comes later (gradients, palettes, workspaces, tags).
 */
export const RESOURCE_KINDS = ["bundles", "brushes", "paintoppresets", "patterns", "gradients", "palettes", "gamutmasks", "asl", "workspaces", "tags"] as const;
/** Which of them a file goes into, by its kind (null: none reads it). */
export function resourceKindOf(name: string): ResourceFile["kind"] | null {
  if (/\.bundle$/i.test(name)) return "bundles";
  if (/\.ggr$/i.test(name)) return "gradients";
  if (/\.(kpl|gpl)$/i.test(name)) return "palettes";
  if (/\.(kpp|myb)$/i.test(name)) return "paintoppresets";
  if (/\.(gbr|gih|abr|svg)$/i.test(name)) return "brushes";
  if (/\.pat$/i.test(name)) return "patterns";
  if (/\.kgm$/i.test(name)) return "gamutmasks";
  if (/\.asl$/i.test(name)) return "asl";
  if (/\.(png|jpe?g|webp)$/i.test(name)) return "brushes";
  return null;
}

/** One file of the painting resources: its library item (`hash`), its name, which kind of folder it is in, its bytes, and its tags. */
export interface ResourceFile {
  hash: string;
  name: string;
  kind: "paintoppresets" | "brushes" | "patterns" | "bundles" | "gradients" | "palettes" | "gamutmasks" | "asl";
  bytes: () => Promise<Uint8Array | null>;
  tags: readonly string[];
}
/** A bundle's files by name. */
export interface BundleReader {
  names: readonly string[];
  read(name: string): Promise<Uint8Array | null>;
}

/** Where a resource is: a library file, or a file inside a library bundle. */
export interface ResourceSource {
  hash: string;
  path?: string;
}
/** A preset as the index knows it: enough to list it (its name, tags and picture), and where to read it when it is picked. */
export interface IndexedPreset {
  id: string;
  name: string;
  file: string;
  tags: string[];
  engine: string;
  src: ResourceSource;
  /** Its own picture (the preset file is a picture), small, as a data address. */
  icon?: string;
  /** Why it cannot be painted (its engine is not in this app yet). */
  off?: string;
}
/** What one library file holds, as the index keeps it. */
export interface IndexedFile {
  name: string;
  kind: ResourceFile["kind"];
  presets: IndexedPreset[];
  /** Tip pictures and patterns by name, with their place in a bundle (null: the file itself). */
  tips: Record<string, string | null>;
  patterns: Record<string, string | null>;
  /** Gradients by file name: the name each gives itself, and its place in a bundle (null: the file itself). */
  gradients: Record<string, { name: string; path: string | null }>;
  /** Palettes by file name, the same way. */
  palettes: Record<string, { name: string; path: string | null }>;
  /** Gamut masks by file name, the same way. */
  masks: Record<string, { name: string; path: string | null }>;
  /** Layer style libraries by file name, with their place in a bundle (null: the file itself); their styles are read when wanted. */
  styles: Record<string, string | null>;
}
/**
 * The resource index, as the original keeps one: each resource's name, tags and picture, read once when its file first comes, kept
 * with the resource folder and checked at each start; a brush is read from its file only when it is picked.
 */
export interface ResourceIndex {
  /** 5: layer style libraries are listed too (an older index is made again once). */
  v: 5;
  files: Record<string, IndexedFile>;
}
export const emptyIndex = (): ResourceIndex => ({ v: 5, files: {} });
const TIPLESS = new Set(["gridbrush", "particlebrush", "deformbrush", "curvebrush", "spraybrush"]);
const ENGINES = new Set(["paintbrush", "colorsmudge", "filter", "sketchbrush", "spraybrush", "curvebrush", "gridbrush", "particlebrush", "hatchingbrush", "deformbrush", "roundmarker", "experimentbrush", "duplicate", "tangentnormal", "hairybrush", "mypaintbrush"]);

/** A preset file's own picture, small (96 px), as a data address; null where pictures cannot be made (or it is not one). */
export async function presetIcon(bytes: Uint8Array): Promise<string | null> {
  try {
    if (typeof createImageBitmap !== "function") return null;
    const bmp = await createImageBitmap(new Blob([bytes as BlobPart], { type: "image/png" }));
    const k = Math.min(1, 96 / Math.max(bmp.width, bmp.height)), w = Math.max(1, Math.round(bmp.width * k)), h = Math.max(1, Math.round(bmp.height * k));
    const c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    const x = c.getContext("2d")!;
    x.imageSmoothingQuality = "high";
    x.drawImage(bmp, 0, 0, w, h);
    bmp.close();
    return c.toDataURL("image/png");
  } catch {
    return null;
  }
}

/** A preset's line in the index (its name and engine from its settings), or null when it is no preset. */
/** A preset file's settings: the original's own (a picture with them inside), or a MyPaint brush file (.myb: its JSON), read as the
 *  original brings one in, a MyPaint preset by its file's name. */
async function presetText(bytes: Uint8Array, file: string): Promise<PresetText | null> {
  if (/\.myb$/i.test(file)) {
    const json = new TextDecoder().decode(bytes), maps = myPaintMappings(json);
    if (!maps) return null;
    const name = file.replace(/^.*\//, "").replace(/\.myb$/i, "");
    return { name, engine: "mypaintbrush", params: new Map([["paintop", "mypaintbrush"], ["MyPaint/json", json], ["filename", `${name}.kpp`], ["EraserMode", myPaintBase(json, "eraser") >= 0.5 ? "true" : "false"]]) };
  }
  const xml = await pngText(bytes, "preset");
  return xml ? readPresetXml(xml) : null;
}

async function indexPreset(bytes: Uint8Array, file: string, tags: string[], src: ResourceSource): Promise<IndexedPreset | null> {
  const t = await presetText(bytes, file);
  if (!t) return null;
  const engine = t.engine || t.params.get("paintop") || "";
  const filter = t.params.get("Filter/id") ?? "";
  const off = !ENGINES.has(engine) ? `its ${engine || "unknown"} engine is not in this app yet` : engine === "filter" && !FILTER_BRUSH_IDS.includes(filter || FILTER_BRUSH_DEFAULTS.id) ? `its ${filter || "filter"} filter is not a brush in this app yet` : undefined;
  const icon = await presetIcon(bytes);
  return { id: `file:${file}`, name: t.name.replace(/^[a-z]\)_/, "").replace(/_/g, " ") || file, file, tags: tags.length ? tags : ["brought in"], engine, src, ...(icon ? { icon } : {}), ...(off ? { off } : {}) };
}

/**
 * The index brought up to date with the files of the resource folder: a file already in it is not read again; a new one is read once
 * (a bundle's list, its presets' names and pictures); a file gone leaves it. `changed` says whether it is to be kept again.
 */
export async function indexResources(files: readonly ResourceFile[], openBundle: (bytes: Uint8Array) => Promise<BundleReader | null>, known: ResourceIndex): Promise<{ index: ResourceIndex; changed: boolean; left: Array<{ name: string; why: string }> }> {
  const index: ResourceIndex = { v: 5, files: {} };
  const left: Array<{ name: string; why: string }> = [];
  let changed = false;
  for (const f of files) {
    const had = known.files[f.hash];
    if (had) {
      // (tags given in the library follow the file without reading it again)
      index.files[f.hash] = f.kind === "paintoppresets" ? { ...had, presets: had.presets.map((p) => ({ ...p, tags: f.tags.length ? [...f.tags] : p.tags })) } : had;
      continue;
    }
    changed = true;
    const entry: IndexedFile = { name: f.name, kind: f.kind, presets: [], tips: {}, patterns: {}, gradients: {}, palettes: {}, masks: {}, styles: {} };
    if (f.kind === "brushes") entry.tips[f.name] = null;
    else if (f.kind === "asl") entry.styles[f.name] = null;
    else if (f.kind === "patterns") entry.patterns[f.name] = null;
    else if (f.kind === "gradients") {
      const bytes = await f.bytes();
      const g = bytes ? readGradientFile(f.name, bytes) : null;
      if (g) entry.gradients[f.name] = { name: g.name || f.name.replace(/\.[^.]+$/, ""), path: null };
      else left.push({ name: f.name, why: "it is not a gradient" });
    } else if (f.kind === "palettes") {
      const bytes = await f.bytes();
      const pl = bytes ? await readPaletteFile(f.name, bytes, openBundle) : null;
      if (pl) entry.palettes[f.name] = { name: pl.name || f.name.replace(/\.[^.]+$/, ""), path: null };
      else left.push({ name: f.name, why: "it is not a palette" });
    } else if (f.kind === "gamutmasks") {
      const bytes = await f.bytes(), name = bytes ? await maskTitle(bytes, openBundle) : null;
      if (name !== null) entry.masks[f.name] = { name: name || f.name.replace(/\.[^.]+$/, ""), path: null };
      else left.push({ name: f.name, why: "it is not a gamut mask" });
    } else {
      const bytes = await f.bytes();
      if (!bytes) continue;
      if (f.kind === "paintoppresets") {
        const p = await indexPreset(bytes, f.name, [...f.tags], { hash: f.hash });
        if (p) entry.presets.push(p);
        else left.push({ name: f.name, why: "it is not a brush preset" });
      } else {
        const b = await openBundle(bytes);
        if (!b) {
          left.push({ name: f.name, why: "the bundle could not be opened" });
          continue;
        }
        const man = b.names.includes("META-INF/manifest.xml") ? await b.read("META-INF/manifest.xml") : null;
        const tags = man ? manifestTags(new TextDecoder().decode(man)) : new Map<string, string[]>();
        for (const n of b.names) {
          const [dir, leaf] = [n.split("/")[0], n.split("/").pop() ?? n];
          if (!leaf || n.endsWith("/")) continue;
          if (dir === "brushes") entry.tips[leaf] = n;
          else if (dir === "patterns") entry.patterns[leaf] = n;
          else if (dir === "gradients" && /\.(ggr|svg)$/i.test(leaf)) {
            const d = await b.read(n), g = d ? readGradientFile(leaf, d) : null;
            if (g) entry.gradients[leaf] = { name: g.name || leaf.replace(/\.[^.]+$/, ""), path: n };
          }
          else if (dir === "palettes" && /\.(kpl|gpl)$/i.test(leaf)) {
            const d = await b.read(n), pl = d ? await readPaletteFile(leaf, d, openBundle) : null;
            if (pl) entry.palettes[leaf] = { name: pl.name || leaf.replace(/\.[^.]+$/, ""), path: n };
          }
          else if (dir === "asl" && /\.asl$/i.test(leaf)) entry.styles[leaf] = n;
          else if (dir === "gamutmasks" && /\.kgm$/i.test(leaf)) {
            const d = await b.read(n), name = d ? await maskTitle(d, openBundle) : null;
            if (name !== null) entry.masks[leaf] = { name: name || leaf.replace(/\.[^.]+$/, ""), path: n };
          }
          else if (dir === "paintoppresets" && /\.(kpp|myb)$/i.test(leaf)) {
            const d = await b.read(n);
            const p = d ? await indexPreset(d, leaf, [...(tags.get(n) ?? []), ...f.tags], { hash: f.hash, path: n }) : null;
            if (p) entry.presets.push(p);
          }
        }
      }
    }
    index.files[f.hash] = entry;
  }
  if (Object.keys(known.files).some((h) => !index.files[h])) changed = true;
  for (const fl of Object.values(index.files)) for (const p of fl.presets) if (p.off) left.push({ name: p.name, why: p.off });
  return { index, changed, left };
}

/** Every gradient the index lists: an id for it, its name, and where to read it. */
export function indexedGradients(index: ResourceIndex): Array<{ id: string; name: string; file: string; src: ResourceSource }> {
  const out: Array<{ id: string; name: string; file: string; src: ResourceSource }> = [];
  for (const [hash, f] of Object.entries(index.files))
    for (const [file, g] of Object.entries(f.gradients ?? {})) out.push({ id: `gradient:${hash}:${g.path ?? ""}`, name: g.name, file, src: g.path ? { hash, path: g.path } : { hash } });
  return out.sort((a, b) => a.name.localeCompare(b.name));
}

/** Every layer style library the index lists: its file name and where to read it. */
export function indexedStyleFiles(index: ResourceIndex): Array<{ file: string; src: ResourceSource }> {
  const out: Array<{ file: string; src: ResourceSource }> = [];
  for (const [hash, f] of Object.entries(index.files)) for (const [file, path] of Object.entries(f.styles ?? {})) out.push({ file, src: path ? { hash, path } : { hash } });
  return out.sort((a, b) => a.file.localeCompare(b.file));
}

/** Every pattern the index lists: an id for it, its file name (patterns are known by it), and where to read it. */
export function indexedPatterns(index: ResourceIndex): Array<{ id: string; name: string; src: ResourceSource }> {
  const out: Array<{ id: string; name: string; src: ResourceSource }> = [];
  for (const [hash, f] of Object.entries(index.files))
    for (const [name, path] of Object.entries(f.patterns ?? {})) out.push({ id: `pattern:${hash}:${path ?? ""}`, name, src: path ? { hash, path } : { hash } });
  return out.sort((a, b) => a.name.localeCompare(b.name));
}

/** Every tip picture the index lists (brush tip files and pictures), by name, and where to read it. */
export function indexedTips(index: ResourceIndex): Array<{ name: string; src: ResourceSource }> {
  const out: Array<{ name: string; src: ResourceSource }> = [];
  for (const [hash, f] of Object.entries(index.files))
    for (const [name, path] of Object.entries(f.tips ?? {})) if (!out.some((t) => t.name === name)) out.push({ name, src: path ? { hash, path } : { hash } });
  return out.sort((a, b) => a.name.localeCompare(b.name));
}

/** Every palette the index lists: an id for it, its name, and where to read it. */
export function indexedPalettes(index: ResourceIndex): Array<{ id: string; name: string; file: string; src: ResourceSource }> {
  const out: Array<{ id: string; name: string; file: string; src: ResourceSource }> = [];
  for (const [hash, f] of Object.entries(index.files))
    for (const [file, g] of Object.entries(f.palettes ?? {})) out.push({ id: `palette:${hash}:${g.path ?? ""}`, name: g.name, file, src: g.path ? { hash, path: g.path } : { hash } });
  return out.sort((a, b) => a.name.localeCompare(b.name));
}

/** Every gamut mask the index lists: an id for it, its title, its file name and where to read it. */
export function indexedGamutMasks(index: ResourceIndex): Array<{ id: string; name: string; file: string; src: ResourceSource }> {
  const out: Array<{ id: string; name: string; file: string; src: ResourceSource }> = [];
  for (const [hash, f] of Object.entries(index.files))
    for (const [file, g] of Object.entries(f.masks ?? {})) out.push({ id: `mask:${hash}:${g.path ?? ""}`, name: g.name, file, src: g.path ? { hash, path: g.path } : { hash } });
  return out.sort((a, b) => a.name.localeCompare(b.name));
}
/** A gamut mask file's SVG (null: not one). */
export async function maskSvgOf(bytes: Uint8Array, openBundle: (bytes: Uint8Array) => Promise<BundleReader | null>): Promise<string | null> {
  const z = await openBundle(bytes), d = z?.names.includes("gamutmask.svg") ? await z.read("gamutmask.svg") : null;
  return d ? new TextDecoder().decode(d) : null;
}
/** A bundle's facts, as the original's bundle manager shows them (from its meta.xml), and its preview picture. */
export interface BundleInfo {
  title: string;
  author: string;
  license: string;
  website: string;
  email: string;
  created: string;
  updated: string;
  description: string;
  preview: Uint8Array | null;
}
/** Reads a bundle's meta.xml as the original does: its elements by name, a user-defined one (email, license, website) by its meta:name. */
export function bundleMeta(xml: string): Map<string, string> {
  const m = new Map<string, string>(), inner = /<meta:meta\b[^>]*>([\s\S]*)<\/meta:meta>/.exec(xml)?.[1] ?? "";
  for (const e of inner.matchAll(/<([a-z]+:[a-z-]+)\b([^>]*?)(?:\/>|>([\s\S]*?)<\/\1>)/gi)) {
    let name = e[1]!, value = unesc((e[3] ?? "").trim());
    if (name === "meta:meta-userdefined") {
      const n = /meta:name="([^"]*)"/.exec(e[2]!)?.[1] ?? "", v = /meta:value="([^"]*)"/.exec(e[2]!)?.[1] ?? "";
      if (n === "tag") continue;
      name = `meta:${n}`;
      value = unesc(v);
    } else if (name === "cd:creator") name = "dc:creator";
    if (!m.has(name)) m.set(name, value);
  }
  return m;
}
export async function bundleInfo(bytes: Uint8Array, openBundle: (bytes: Uint8Array) => Promise<BundleReader | null>): Promise<BundleInfo | null> {
  const z = await openBundle(bytes);
  if (!z) return null;
  const raw = z.names.includes("meta.xml") ? await z.read("meta.xml") : null, m = bundleMeta(raw ? new TextDecoder().decode(raw) : "");
  const g = (k: string): string => m.get(k) ?? "";
  return { title: g("dc:title"), author: g("dc:author"), license: g("meta:license"), website: g("meta:website"), email: g("meta:email"), created: g("meta:creation-date"), updated: g("meta:dc-date"), description: g("dc:description"), preview: z.names.includes("preview.png") ? await z.read("preview.png") : null };
}
/** A gamut mask file's title ("" when it has none; null: not a mask). */
async function maskTitle(bytes: Uint8Array, openBundle: (bytes: Uint8Array) => Promise<BundleReader | null>): Promise<string | null> {
  const svg = await maskSvgOf(bytes, openBundle);
  return svg === null ? null : unesc(/<title[^>]*>([^<]*)<\/title>/.exec(svg)?.[1]?.trim() ?? "");
}

/** Every preset the index lists that can be painted, once each (a name in two places: the first). */
export function indexedPresets(index: ResourceIndex): IndexedPreset[] {
  const seen = new Set<string>(), out: IndexedPreset[] = [];
  for (const f of Object.values(index.files))
    for (const p of f.presets) {
      if (p.off || seen.has(p.id)) continue;
      seen.add(p.id);
      out.push(p);
    }
  return out;
}

/**
 * A brush read from its preset when it is picked, with the tip pictures and patterns it names (from its own bundle first, then the
 * others). `read` gives a resource's bytes. Null with why when it cannot be read.
 */
export async function loadIndexedBrush(id: string, index: ResourceIndex, read: (src: ResourceSource) => Promise<Uint8Array | null>): Promise<{ brush: Brush | null; why: string[] }> {
  const pr = indexedPresets(index).find((p) => p.id === id);
  if (!pr) return { brush: null, why: ["it is not in the resource folder"] };
  const bytes = await read(pr.src);
  const t = bytes ? await presetText(bytes, pr.file) : null;
  if (!t) return { brush: null, why: ["its file could not be read"] };
  /** Where a tip or pattern by that name is: its own bundle first. */
  const find = (kind: "tips" | "patterns", name: string): ResourceSource | null => {
    const own = index.files[pr.src.hash];
    const order = [...(own ? [[pr.src.hash, own] as const] : []), ...Object.entries(index.files).filter(([h]) => h !== pr.src.hash)];
    for (const [h, fl] of order) {
      if (!(name in fl[kind])) continue;
      const path = fl[kind][name];
      return path ? { hash: h, path } : { hash: h };
    }
    return null;
  };
  let r = brushFromPreset(t, pr.file, pr.tags);
  if (r.missing.length) {
    for (const m of r.missing) {
      const isPattern = m.startsWith("pattern:"), name = isPattern ? m.slice(8) : m;
      const src = find(isPattern ? "patterns" : "tips", name);
      const d = src ? await read(src) : null;
      if (d) await (isPattern ? addPatternFile(name, d) : addTipFile(name, d));
      else if (isPattern) await embeddedPattern(t.params);
    }
    r = brushFromPreset(t, pr.file, pr.tags);
  }
  if (!r.brush) return { brush: null, why: r.notes };
  const why = [...r.notes, ...r.missing.map((m) => (m.startsWith("pattern:") ? `its pattern ${m.slice(8)} is missing` : `its tip ${m} is missing (a round tip stands in)`))];
  return { brush: { ...r.brush, name: pr.name, ...(pr.icon ? { icon: pr.icon } : {}) } as Brush, why };
}

/** Tags for each file of a bundle, from its manifest. */
function manifestTags(xml: string): Map<string, string[]> {
  const out = new Map<string, string[]>();
  for (const m of xml.matchAll(/<manifest:file-entry\b([^>]*?)(?:\/>|>([\s\S]*?)<\/manifest:file-entry>)/g)) {
    const path = attrsOf(m[1]!)["manifest:full-path"];
    if (!path) continue;
    const tags = [...(m[2] ?? "").matchAll(/<manifest:tag>([^<]*)<\/manifest:tag>/g)].map((t) => unesc(t[1]!).trim()).filter(Boolean);
    out.set(path.replace(/^\//, ""), tags);
  }
  return out;
}
