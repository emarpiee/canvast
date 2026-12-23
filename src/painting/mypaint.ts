/**
 * The MyPaint brush model (the libmypaint brush format, version 3, as the original links it in), made here from its published behaviour:
 * every setting is a base value plus, for each input the pen gives (pressure, speed, direction…), a line through points; a stroke steps
 * from dab to dab, updating its states (speeds, direction, the stroke's length…), and each dab is prepared (radius, opacity, colour,
 * offsets, smudge) and laid by a surface. The brush is read from a brush file's JSON; the colour is the paint colour.
 */

/** The inputs, in the format's order. */
export const MYPAINT_INPUTS = ["pressure", "speed1", "speed2", "random", "stroke", "direction", "tilt_declination", "tilt_ascension", "custom", "direction_angle", "attack_angle", "tilt_declinationx", "tilt_declinationy", "gridmap_x", "gridmap_y", "viewzoom", "barrel_rotation", "brush_radius"] as const;
export type MyPaintInput = (typeof MYPAINT_INPUTS)[number];

/** Each setting: its id, its default, its range (for the editor) and whether it ignores the inputs. */
export const MYPAINT_SETTINGS: ReadonlyArray<readonly [id: string, def: number, min: number, max: number, constant: boolean]> = [
  ["opaque", 1, 0, 2, false], ["opaque_multiply", 0, 0, 2, false], ["opaque_linearize", 0.9, 0, 2, true], ["radius_logarithmic", 2, -2, 6, false],
  ["hardness", 0.8, 0, 1, false], ["anti_aliasing", 1, 0, 5, false], ["dabs_per_basic_radius", 0, 0, 200, false], ["dabs_per_actual_radius", 2, 0, 200, false],
  ["dabs_per_second", 0, 0, 200, false], ["radius_by_random", 0, 0, 1.5, false], ["speed1_slowness", 0.04, 0, 0.2, false], ["speed2_slowness", 0.8, 0, 3, false],
  ["speed1_gamma", 4, -8, 8, true], ["speed2_gamma", 4, -8, 8, true], ["offset_by_random", 0, 0, 25, false], ["offset_by_speed", 0, -3, 3, false],
  ["offset_by_speed_slowness", 1, 0, 15, false], ["slow_tracking", 0, 0, 10, true], ["slow_tracking_per_dab", 0, 0, 10, false], ["tracking_noise", 0, 0, 12, true],
  ["color_h", 0, 0, 1, true], ["color_s", 0, -0.5, 1.5, true], ["color_v", 0, -0.5, 1.5, true], ["restore_color", 0, 0, 1, true],
  ["change_color_h", 0, -2, 2, false], ["change_color_l", 0, -2, 2, false], ["change_color_hsl_s", 0, -2, 2, false], ["change_color_v", 0, -2, 2, false],
  ["change_color_hsv_s", 0, -2, 2, false], ["smudge", 0, 0, 1, false], ["smudge_length", 0.5, 0, 1, false], ["smudge_radius_log", 0, -1.6, 1.6, false],
  ["eraser", 0, 0, 1, false], ["stroke_threshold", 0, 0, 0.5, true], ["stroke_duration_logarithmic", 4, -1, 14, false], ["stroke_holdtime", 0, 0, 10, false],
  ["custom_input", 0, -5, 5, false], ["custom_input_slowness", 0, 0, 10, false], ["elliptical_dab_ratio", 1, 1, 10, false], ["elliptical_dab_angle", 90, 0, 180, false],
  ["direction_filter", 2, 0, 10, false], ["lock_alpha", 0, 0, 1, false], ["colorize", 0, 0, 1, false], ["snap_to_pixel", 0, 0, 1, false],
  ["pressure_gain_log", 0, -1.8, 1.8, true], ["gridmap_scale", 0, -10, 10, false], ["gridmap_scale_x", 1, 0, 10, false], ["gridmap_scale_y", 1, 0, 10, false],
  ["smudge_length_log", 0, 0, 20, false], ["smudge_bucket", 0, 0, 255, false], ["smudge_transparency", 0, -1, 1, false], ["offset_y", 0, -40, 40, false],
  ["offset_x", 0, -40, 40, false], ["offset_angle", 0, -40, 40, false], ["offset_angle_asc", 0, -40, 40, false], ["offset_angle_view", 0, -40, 40, false],
  ["offset_angle_2", 0, 0, 40, false], ["offset_angle_2_asc", 0, 0, 40, false], ["offset_angle_2_view", 0, 0, 40, false], ["offset_angle_adj", 0, -180, 180, false],
  ["offset_multiplier", 0, -2, 3, false], ["posterize", 0, 0, 1, false], ["posterize_num", 0.05, 0.01, 1.28, false], ["paint_mode", 1, 0, 1, false],
];
const SETTING_INDEX = new Map(MYPAINT_SETTINGS.map((s, i) => [s[0], i]));

/** Where a brush lays its dabs and reads colours: the painting's layer. Colours 0 to 1. */
export interface MyPaintSurface {
  drawDab(x: number, y: number, radius: number, r: number, g: number, b: number, opaque: number, hardness: number, alphaEraser: number, ratio: number, angle: number, lockAlpha: number, colorize: number): boolean;
  getColor(x: number, y: number, radius: number): [number, number, number, number];
}

/** A setting: its base value and, per input, its points (x, y). */
interface Mapping {
  base: number;
  inputs: Array<Array<[number, number]> | null>;
}
const used = (m: Mapping): boolean => m.inputs.some((p) => !!p && p.length > 0);

/** A setting's value for these inputs: its base plus, for each input it follows, the line through its points there. */
export function mappingValue(m: Mapping, inputs: ArrayLike<number>): number {
  let r = m.base;
  for (let j = 0; j < m.inputs.length; j++) {
    const p = m.inputs[j];
    if (!p || p.length === 0) continue;
    const x = inputs[j]!;
    let [x0, y0] = p[0]!, [x1, y1] = p[1] ?? p[0]!;
    for (let i = 2; i < p.length && x > x1; i++) ((x0 = x1), (y0 = y1), ([x1, y1] = p[i]!));
    r += x0 === x1 || y0 === y1 ? y0 : (y1 * (x - x0) + y0 * (x1 - x)) / (x1 - x0);
  }
  return r;
}

/** The brush's settings read from a brush file's JSON (version 3); what it leaves out keeps the format's default. Null if it is not one. */
export function myPaintMappings(json: string): Mapping[] | null {
  let doc: unknown;
  try {
    doc = JSON.parse(json);
  } catch {
    return null;
  }
  const d = doc as { version?: unknown; settings?: Record<string, { base_value?: unknown; inputs?: Record<string, unknown> }> };
  if (!d || typeof d !== "object" || Number(d.version) !== 3 || !d.settings || typeof d.settings !== "object") return null;
  const maps: Mapping[] = MYPAINT_SETTINGS.map(([, def]) => ({ base: def, inputs: MYPAINT_INPUTS.map(() => null) }));
  for (const [name, s] of Object.entries(d.settings)) {
    const i = SETTING_INDEX.get(name);
    if (i === undefined || !s || typeof s !== "object" || typeof s.base_value !== "number") continue;
    maps[i]!.base = s.base_value;
    for (const [inp, pts] of Object.entries(s.inputs ?? {})) {
      const j = MYPAINT_INPUTS.indexOf(inp as MyPaintInput);
      if (j < 0 || !Array.isArray(pts)) continue;
      const list = pts.filter((q): q is [number, number] => Array.isArray(q) && typeof q[0] === "number" && typeof q[1] === "number").slice(0, 64);
      maps[i]!.inputs[j] = list.length ? list : null;
    }
  }
  return maps;
}

/** The brush's JSON with one setting's base value changed (the editor's rows). */
export function myPaintSetBase(json: string, id: string, value: number): string {
  let d: { version?: number; settings?: Record<string, { base_value: number; inputs: Record<string, unknown> }> };
  try {
    d = JSON.parse(json);
  } catch {
    d = {};
  }
  if (!d || typeof d !== "object") d = {};
  d.version ??= 3;
  d.settings ??= {};
  d.settings[id] = { inputs: {}, ...d.settings[id], base_value: value };
  return JSON.stringify(d);
}
/** One setting's base value in the brush's JSON, or its default. */
export function myPaintBase(json: string, id: string): number {
  const i = SETTING_INDEX.get(id);
  return myPaintMappings(json)?.[i ?? -1]?.base ?? MYPAINT_SETTINGS[i ?? 0]![1];
}
/** The JSON of a brush with the format's defaults (opacity following pressure, as the format's own). */
export const MYPAINT_DEFAULT_JSON = JSON.stringify({ version: 3, settings: { opaque_multiply: { base_value: 0, inputs: { pressure: [[0, 0], [1, 1]] } } } });

const RAD = Math.PI / 180, DEG = 180 / Math.PI, R_MIN = 0.2, R_MAX = 1000, GRID = 256;
const clamp = (v: number, a: number, b: number): number => (v < a ? a : v > b ? b : v);
const mod = (a: number, n: number): number => a - n * Math.floor(a / n);
const angleDiff = (a: number, b: number): number => {
  let d = mod(b - a + 180, 360) - 180;
  d += d > 180 ? -360 : d < -180 ? 360 : 0;
  return d;
};
const decay = (T: number, t: number): number => (T <= 0.001 ? 0 : Math.exp(-t / T));

export function rgbToHsv(r: number, g: number, b: number): [number, number, number] {
  (r = clamp(r, 0, 1)), (g = clamp(g, 0, 1)), (b = clamp(b, 0, 1));
  const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
  if (d <= 0.0001) return [0, 0, max];
  let h = r === max ? (g - b) / d : g === max ? 2 + (b - r) / d : 4 + (r - g) / d;
  if (r === max && h < 0) h += 6;
  return [h / 6, d / max, max];
}
export function hsvToRgb(h: number, s: number, v: number): [number, number, number] {
  h -= Math.floor(h);
  (s = clamp(s, 0, 1)), (v = clamp(v, 0, 1));
  if (s === 0) return [v, v, v];
  const hue = (h === 1 ? 0 : h) * 6, i = Math.trunc(hue), f = hue - i, w = v * (1 - s), q = v * (1 - s * f), t = v * (1 - s * (1 - f));
  return ([[v, t, w], [q, v, w], [w, v, t], [w, q, v], [t, w, v], [v, w, q]] as const)[i]!.slice() as [number, number, number];
}
export function rgbToHsl(r: number, g: number, b: number): [number, number, number] {
  (r = clamp(r, 0, 1)), (g = clamp(g, 0, 1)), (b = clamp(b, 0, 1));
  const max = Math.max(r, g, b), min = Math.min(r, g, b), l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const s = l <= 0.5 ? (max - min) / (max + min) : (max - min) / (2 - max - min), d = max - min || 1;
  let h = (r === max ? (g - b) / d : g === max ? 2 + (b - r) / d : 4 + (r - g) / d) / 6;
  if (h < 0) h += 1;
  return [h, s, l];
}
export function hslToRgb(h: number, s: number, l: number): [number, number, number] {
  h -= Math.floor(h);
  (s = clamp(s, 0, 1)), (l = clamp(l, 0, 1));
  if (s === 0) return [l, l, l];
  const m2 = l <= 0.5 ? l * (1 + s) : l + s - l * s, m1 = 2 * l - m2;
  const val = (n1: number, n2: number, hue: number): number => {
    if (hue > 6) hue -= 6;
    else if (hue < 0) hue += 6;
    return hue < 1 ? n1 + (n2 - n1) * hue : hue < 3 ? n2 : hue < 4 ? n1 + (n2 - n1) * (4 - hue) : n1;
  };
  return [val(m1, m2, h * 6 + 2), val(m1, m2, h * 6), val(m1, m2, h * 6 - 2)];
}

type State = Record<
  | "x" | "y" | "pressure" | "partial_dabs" | "actual_radius" | "smudge_ra" | "smudge_ga" | "smudge_ba" | "smudge_a" | "last_r" | "last_g" | "last_b" | "last_a" | "last_recentness"
  | "actual_x" | "actual_y" | "norm_dx_slow" | "norm_dy_slow" | "norm_speed1_slow" | "norm_speed2_slow" | "stroke" | "stroke_started" | "custom_input"
  | "ratio" | "angle" | "direction_dx" | "direction_dy" | "declination" | "ascension" | "viewzoom" | "viewrotation" | "direction_angle_dx" | "direction_angle_dy"
  | "flip" | "gridmap_x" | "gridmap_y" | "declinationx" | "declinationy" | "dabs_per_basic_radius" | "dabs_per_actual_radius" | "dabs_per_second" | "barrel_rotation",
  number
>;
const freshState = (): State => {
  const s = {} as State;
  for (const k of ["x", "y", "pressure", "partial_dabs", "actual_radius", "smudge_ra", "smudge_ga", "smudge_ba", "smudge_a", "last_r", "last_g", "last_b", "last_a", "last_recentness", "actual_x", "actual_y", "norm_dx_slow", "norm_dy_slow", "norm_speed1_slow", "norm_speed2_slow", "stroke", "stroke_started", "custom_input", "ratio", "angle", "direction_dx", "direction_dy", "declination", "ascension", "viewzoom", "viewrotation", "direction_angle_dx", "direction_angle_dy", "flip", "gridmap_x", "gridmap_y", "declinationx", "declinationy", "dabs_per_basic_radius", "dabs_per_actual_radius", "dabs_per_second", "barrel_rotation"] as const) s[k] = 0;
  s.flip = -1;
  return s;
};

/** One brush through a stroke: its settings, its states, and its surface. Painted through `strokeTo` with the pen's points. */
export class MyPaintBrush {
  private readonly maps: Mapping[];
  private readonly val: Float64Array;
  private s = freshState();
  private gamma = [0, 0];
  private sm = [0, 0];
  private sq = [0, 0];
  private randomInput = 0;
  private skip = 0;
  private skipX = 0;
  private skipY = 0;
  private skipDt = 0;
  private resetAsked = true;
  private paintingTime = 0;
  private idlingTime = 0;

  constructor(maps: Mapping[], private readonly rand: () => number) {
    this.maps = maps.map((m) => ({ base: m.base, inputs: m.inputs.slice() }));
    this.val = new Float64Array(maps.length);
    this.baseChanged();
  }
  private base(id: string): number {
    return this.maps[SETTING_INDEX.get(id)!]!.base;
  }
  /** A setting's base value. */
  baseOf(id: string): number {
    return this.base(id);
  }
  /** Whether the pen presses past the stroke's threshold now. */
  get started(): boolean {
    return this.s.stroke_started !== 0;
  }
  setBase(id: string, v: number): void {
    this.maps[SETTING_INDEX.get(id)!]!.base = v;
    if (id === "speed1_gamma" || id === "speed2_gamma") this.baseChanged();
  }
  private set(id: string): number {
    return this.val[SETTING_INDEX.get(id)!]!;
  }
  private isConstant(id: string): boolean {
    return !used(this.maps[SETTING_INDEX.get(id)!]!);
  }
  private baseChanged(): void {
    for (let i = 0; i < 2; i++) {
      const g = Math.exp(this.base(i ? "speed2_gamma" : "speed1_gamma")), c1 = Math.log(45 + g), m = 0.015 * (45 + g);
      (this.gamma[i] = g), (this.sm[i] = m), (this.sq[i] = 0.5 - m * c1);
    }
  }
  private gauss(): number {
    return (this.rand() + this.rand() + this.rand() + this.rand()) * 1.73205080757 - 3.46410161514;
  }

  private offsets(baseRadius: number): [number, number] {
    const s = this.s, mult = Math.exp(this.set("offset_multiplier"));
    if (!Number.isFinite(mult)) return [0, 0];
    let dx = this.set("offset_x"), dy = this.set("offset_y");
    const adj = this.set("offset_angle_adj"), flip = Math.trunc(s.flip), ang = (Math.atan2(s.direction_angle_dy, s.direction_angle_dx) * DEG - 90) % 360, vr = s.viewrotation;
    const add = (a: number, f: number): void => void ((dx += Math.cos(a) * f), (dy += Math.sin(a) * f));
    const oa = this.set("offset_angle");
    if (oa) add((ang + adj) * RAD, oa);
    const asc = this.set("offset_angle_asc");
    if (asc) add((s.ascension - vr + adj) * RAD, asc);
    const view = this.set("offset_angle_view");
    if (view) add(-(vr + adj) * RAD, view);
    const m2 = Math.max(0, this.set("offset_angle_2"));
    if (m2) add((ang + adj * flip) * RAD, m2 * flip);
    const a2 = Math.max(0, this.set("offset_angle_2_asc"));
    if (a2) add((s.ascension - vr + adj * flip) * RAD, flip * a2);
    const v2 = Math.max(0, this.set("offset_angle_2_view"));
    if (v2) add(-(vr + adj) * RAD, flip * v2);
    const bm = baseRadius * mult;
    return [clamp(dx * bm, -3240, 3240), clamp(dy * bm, -3240, 3240)];
  }

  private update(ddab: number, dx: number, dy: number, dp: number, ddec: number, dasc: number, dt: number, zoom: number, rot: number, ddecx: number, ddecy: number, dbarrel: number): void {
    const s = this.s;
    if (dt <= 0) dt = 0.001;
    (s.x += dx), (s.y += dy), (s.pressure += dp);
    s.dabs_per_basic_radius = this.set("dabs_per_basic_radius");
    s.dabs_per_actual_radius = this.set("dabs_per_actual_radius");
    s.dabs_per_second = this.set("dabs_per_second");
    (s.declination += ddec), (s.ascension += dasc), (s.declinationx += ddecx), (s.declinationy += ddecy);
    s.viewzoom = zoom;
    const vr = mod(rot * DEG + 180, 360) - 180;
    s.viewrotation = vr;
    {
      const scale = Math.exp(this.set("gridmap_scale")), size = scale * GRID;
      s.gridmap_x = (mod(Math.abs(s.actual_x * this.set("gridmap_scale_x")), size) / size) * GRID;
      s.gridmap_y = (mod(Math.abs(s.actual_y * this.set("gridmap_scale_y")), size) / size) * GRID;
      if (s.actual_x < 0) s.gridmap_x = GRID - s.gridmap_x;
      if (s.actual_y < 0) s.gridmap_y = GRID - s.gridmap_y;
    }
    const baseRadius = Math.exp(this.base("radius_logarithmic"));
    s.barrel_rotation += dbarrel;
    if (s.pressure <= 0) s.pressure = 0;
    const pressure = s.pressure, th = this.base("stroke_threshold");
    if (!s.stroke_started && pressure > th + 0.0001) (s.stroke_started = 1), (s.stroke = 0);
    else if (s.stroke_started && pressure <= th * 0.9 + 0.0001) s.stroke_started = 0;
    const ndx = (dx / dt) * s.viewzoom, ndy = (dy / dt) * s.viewzoom, nspeed = Math.hypot(ndx, ndy), ndist = Math.hypot(dx / dt / baseRadius, dy / dt / baseRadius) * dt;
    const inp = new Float64Array(MYPAINT_INPUTS.length);
    inp[0] = pressure * Math.exp(this.base("pressure_gain_log"));
    inp[1] = Math.log(this.gamma[0]! + s.norm_speed1_slow) * this.sm[0]! + this.sq[0]!;
    inp[2] = Math.log(this.gamma[1]! + s.norm_speed2_slow) * this.sm[1]! + this.sq[1]!;
    inp[3] = this.randomInput;
    inp[4] = Math.min(s.stroke, 1);
    inp[5] = mod(Math.atan2(s.direction_dy, s.direction_dx) * DEG + vr + 180, 180);
    const dir360 = Math.atan2(s.direction_angle_dy, s.direction_angle_dx);
    inp[9] = (dir360 * DEG + vr + 360) % 360;
    inp[6] = s.declination;
    inp[7] = mod(s.ascension + vr + 180, 360) - 180;
    inp[15] = this.base("radius_logarithmic") - Math.log(baseRadius / s.viewzoom);
    inp[10] = angleDiff(s.ascension, mod(dir360 * DEG + 90, 360));
    inp[17] = this.base("radius_logarithmic");
    inp[13] = clamp(s.gridmap_x, 0, GRID);
    inp[14] = clamp(s.gridmap_y, 0, GRID);
    inp[11] = s.declinationx;
    inp[12] = s.declinationy;
    inp[8] = s.custom_input;
    inp[16] = mod(s.barrel_rotation, 360);
    for (let i = 0; i < this.maps.length; i++) this.val[i] = mappingValue(this.maps[i]!, inp);
    {
      const f = 1 - decay(this.set("slow_tracking_per_dab"), ddab);
      s.actual_x += (s.x - s.actual_x) * f;
      s.actual_y += (s.y - s.actual_y) * f;
    }
    s.norm_speed1_slow += (nspeed - s.norm_speed1_slow) * (1 - decay(this.set("speed1_slowness"), dt));
    s.norm_speed2_slow += (nspeed - s.norm_speed2_slow) * (1 - decay(this.set("speed2_slowness"), dt));
    {
      const tc = Math.max(0.002, Math.exp(this.set("offset_by_speed_slowness") * 0.01) - 1), f = 1 - decay(tc, dt);
      s.norm_dx_slow += (ndx - s.norm_dx_slow) * f;
      s.norm_dy_slow += (ndy - s.norm_dy_slow) * f;
    }
    {
      let ddx = dx * s.viewzoom, ddy = dy * s.viewzoom;
      const f = 1 - decay(Math.exp(this.set("direction_filter") * 0.5) - 1, Math.hypot(ddx, ddy)), ox = s.direction_dx, oy = s.direction_dy;
      s.direction_angle_dx += (ddx - s.direction_angle_dx) * f;
      s.direction_angle_dy += (ddy - s.direction_angle_dy) * f;
      if ((ox - ddx) ** 2 + (oy - ddy) ** 2 > (ox + ddx) ** 2 + (oy + ddy) ** 2) (ddx = -ddx), (ddy = -ddy);
      s.direction_dx += (ddx - s.direction_dx) * f;
      s.direction_dy += (ddy - s.direction_dy) * f;
    }
    s.custom_input += (this.set("custom_input") - s.custom_input) * (1 - decay(this.set("custom_input_slowness"), 0.1));
    {
      const freq = Math.exp(-this.set("stroke_duration_logarithmic")), st = Math.max(0, s.stroke + ndist * freq), wrap = 1 + Math.max(0, this.set("stroke_holdtime"));
      s.stroke = st >= wrap && wrap > 10.9 ? 1 : st >= wrap ? st % wrap : st;
    }
    s.actual_radius = clamp(Math.exp(this.set("radius_logarithmic")), R_MIN, R_MAX);
    s.ratio = this.set("elliptical_dab_ratio");
    s.angle = mod(this.set("elliptical_dab_angle") - vr + 180, 180) - 180;
  }

  private smudgeUpdate(surface: MyPaintSurface, length: number, px: number, py: number, radius: number): boolean {
    const s = this.s;
    let f = Math.max(0.01, length);
    const rec = s.last_recentness * f;
    s.last_recentness = rec;
    let r: number, g: number, b: number, a: number;
    if (rec < Math.min(1, Math.pow(0.5 * f, this.set("smudge_length_log")) + 1e-16)) {
      if (rec === 0) f = 0;
      s.last_recentness = 1;
      [r, g, b, a] = surface.getColor(px, py, clamp(radius * Math.exp(this.set("smudge_radius_log")), R_MIN, R_MAX));
      const lim = this.set("smudge_transparency");
      if ((lim > 0 && a < lim) || (lim < 0 && a > -lim)) return true;
      (s.last_r = r), (s.last_g = g), (s.last_b = b), (s.last_a = a);
    } else (r = s.last_r), (g = s.last_g), (b = s.last_b), (a = s.last_a);
    const fo = f, fn = (1 - f) * a;
    s.smudge_ra = fo * s.smudge_ra + fn * r;
    s.smudge_ga = fo * s.smudge_ga + fn * g;
    s.smudge_ba = fo * s.smudge_ba + fn * b;
    s.smudge_a = clamp(fo * s.smudge_a + fn, 0, 1);
    return false;
  }

  private dab(surface: MyPaintSurface, colour: readonly [number, number, number]): boolean {
    const s = this.s;
    let opaque = clamp(Math.max(0, this.set("opaque")) * this.set("opaque_multiply"), 0, 1);
    const lin = this.base("opaque_linearize");
    if (lin) {
      let dpp = (this.base("dabs_per_actual_radius") + this.base("dabs_per_basic_radius")) * 2;
      if (dpp < 1) dpp = 1;
      dpp = 1 + lin * (dpp - 1);
      opaque = 1 - Math.pow(1 - opaque, 1 / dpp);
    }
    let x = s.actual_x, y = s.actual_y;
    const baseRadius = Math.exp(this.base("radius_logarithmic")), [ox, oy] = this.offsets(baseRadius);
    (x += ox), (y += oy);
    const obs = this.set("offset_by_speed");
    if (obs) (x += (s.norm_dx_slow * obs * 0.1) / s.viewzoom), (y += (s.norm_dy_slow * obs * 0.1) / s.viewzoom);
    const obr = this.set("offset_by_random");
    if (obr) {
      const amp = Math.max(0, obr);
      x += this.gauss() * amp * baseRadius;
      y += this.gauss() * amp * baseRadius;
    }
    let radius = s.actual_radius;
    const rbr = this.set("radius_by_random");
    if (rbr) {
      radius = clamp(Math.exp(this.set("radius_logarithmic") + this.gauss() * rbr), R_MIN, R_MAX);
      const corr = (s.actual_radius / radius) ** 2;
      if (corr <= 1) opaque *= corr;
    }
    let [cr, cg, cb] = colour;
    const length = this.set("smudge_length");
    if (length < 1 && (this.set("smudge") !== 0 || !this.isConstant("smudge")) && this.smudgeUpdate(surface, length, Math.round(x), Math.round(y), radius)) return false;
    let alphaEraser = 1;
    const smudge = this.set("smudge");
    if (smudge > 0) {
      const f = Math.min(1, smudge);
      alphaEraser = clamp(1 - f + f * s.smudge_a, 0, 1);
      if (alphaEraser > 0) {
        const k = 1 - f;
        cr = (f * s.smudge_ra + k * cr) / alphaEraser;
        cg = (f * s.smudge_ga + k * cg) / alphaEraser;
        cb = (f * s.smudge_ba + k * cb) / alphaEraser;
      } else [cr, cg, cb] = [1, 0, 0];
    }
    if (this.set("eraser")) alphaEraser *= 1 - this.set("eraser");
    const dh = this.set("change_color_h"), dhs = this.set("change_color_hsv_s"), dv = this.set("change_color_v"), dl = this.set("change_color_l"), dls = this.set("change_color_hsl_s");
    if (dh || dhs || dv) {
      let [h, sv, v] = rgbToHsv(cr, cg, cb);
      h += dh;
      sv += sv * v * dhs;
      v += dv;
      [cr, cg, cb] = hsvToRgb(h, sv, v);
    }
    if (dl || dls) {
      let [h, sl, l] = rgbToHsl(cr, cg, cb);
      l += dl;
      sl += sl * Math.min(Math.abs(1 - l), Math.abs(l)) * 2 * dls;
      [cr, cg, cb] = hslToRgb(h, sl, l);
    }
    let hardness = clamp(this.set("hardness"), 0, 1);
    const fade = radius * (1 - hardness), minFade = this.set("anti_aliasing");
    if (fade < minFade) {
      const optical = radius - ((1 - hardness) * radius) / 2, hn = (optical - minFade / 2) / (optical + minFade / 2);
      radius = minFade / (1 - hn);
      hardness = hn;
    }
    const snap = this.set("snap_to_pixel");
    if (snap > 0) {
      x += (Math.floor(x) + 0.5 - x) * snap;
      y += (Math.floor(y) + 0.5 - y) * snap;
      let sr = Math.max(0.5, Math.round(radius * 2) / 2);
      if (snap > 0.9999) sr -= 0.0001;
      radius += (sr - radius) * snap;
    }
    return surface.drawDab(x, y, radius, cr, cg, cb, opaque, hardness, alphaEraser, s.ratio, s.angle, this.set("lock_alpha"), this.set("colorize"));
  }

  private count(x: number, y: number, dt: number): number {
    const s = this.s, baseRadius = clamp(Math.exp(this.base("radius_logarithmic")), R_MIN, R_MAX);
    if (s.actual_radius === 0) s.actual_radius = baseRadius;
    const dx = x - s.x, dy = y - s.y;
    let dist: number;
    if (s.ratio > 1) {
      const a = s.angle * RAD, c = Math.cos(a), sn = Math.sin(a), yr = (dy * c - dx * sn) * s.ratio, xr = dy * sn + dx * c;
      dist = Math.hypot(yr, xr);
    } else dist = Math.hypot(dx, dy);
    return (dist / s.actual_radius) * this.base("dabs_per_actual_radius") + (dist / baseRadius) * this.base("dabs_per_basic_radius") + dt * this.base("dabs_per_second");
  }

  /** The pen to (x, y) after `dtime` seconds, with its pressure and tilt; the dabs between laid on `surface` in `colour`. True when the
   *  stroke may be split there (as the format says). */
  strokeTo(surface: MyPaintSurface, colour: readonly [number, number, number], x: number, y: number, pressure: number, xtilt: number, ytilt: number, dtime: number): boolean {
    const s = this.s;
    let asc = 0, dec = 90, decx = 90, decy = 90;
    if (xtilt !== 0 || ytilt !== 0) {
      (xtilt = clamp(xtilt, -1, 1)), (ytilt = clamp(ytilt, -1, 1));
      asc = Math.atan2(-xtilt, ytilt) * DEG;
      dec = 90 - Math.hypot(xtilt, ytilt) * 60;
      (decx = xtilt * 60), (decy = ytilt * 60);
    }
    if (pressure <= 0) pressure = 0;
    if (!Number.isFinite(x) || !Number.isFinite(y) || Math.abs(x) > 1e8 || Math.abs(y) > 1e8) return false;
    if (dtime <= 0) dtime = 0.0001;
    if (dtime > 0.1 && pressure && s.pressure === 0) {
      this.strokeTo(surface, colour, x, y, 0, 90, 0, dtime - 0.0001);
      dtime = 0.0001;
    }
    if (this.skip > 0.001) {
      const d = Math.hypot(this.skipX - x, this.skipY - y);
      (this.skipX = x), (this.skipY = y), (this.skipDt += dtime), (this.skip -= d);
      dtime = this.skipDt;
      if (this.skip > 0.001 && !(dtime > 5 || this.resetAsked)) return false;
      this.skip = this.skipX = this.skipY = this.skipDt = 0;
    }
    if (this.base("tracking_noise")) {
      const noise = Math.exp(this.base("radius_logarithmic")) * this.base("tracking_noise");
      if (noise > 0.001) {
        (this.skip = 0.5 * noise), (this.skipX = x), (this.skipY = y);
        x += noise * this.gauss();
        y += noise * this.gauss();
      }
    }
    {
      const f = 1 - decay(this.base("slow_tracking"), 100 * dtime);
      x = s.x + (x - s.x) * f;
      y = s.y + (y - s.y) * f;
    }
    if (dtime > 5 || this.resetAsked) {
      this.resetAsked = false;
      this.s = freshState();
      this.skip = this.skipX = this.skipY = this.skipDt = 0;
      this.randomInput = this.rand();
      const n = this.s;
      (n.x = x), (n.y = y), (n.pressure = pressure), (n.actual_x = x), (n.actual_y = y), (n.stroke = 1);
      return true;
    }
    let painted: boolean | null = null, left = dtime, moved = s.partial_dabs, todo = this.count(x, y, dtime);
    let dpress = 0;
    while (moved + todo >= 1) {
      const ddab = moved > 0 ? 1 - moved : 1;
      moved = 0;
      const f = ddab / todo;
      dpress = f * (pressure - this.s.pressure);
      const dt = f * left;
      this.update(ddab, f * (x - this.s.x), f * (y - this.s.y), dpress, f * (dec - this.s.declination), f * angleDiff(this.s.ascension, asc), dt, 1, 0, f * (decx - this.s.declinationx), f * (decy - this.s.declinationy), f * angleDiff(this.s.barrel_rotation, 0));
      this.s.flip *= -1;
      if (this.dab(surface, colour)) painted = true;
      else if (painted === null) painted = false;
      this.randomInput = this.rand();
      left -= dt;
      todo = this.count(x, y, left);
    }
    const n = this.s;
    dpress = pressure - n.pressure;
    this.update(todo, x - n.x, y - n.y, dpress, dec - n.declination, angleDiff(n.ascension, asc), left, 1, 0, decx - n.declinationx, decy - n.declinationy, angleDiff(n.barrel_rotation, 0));
    this.s.partial_dabs = moved + todo;
    if (painted === null) painted = !(this.idlingTime > 0 || this.paintingTime === 0);
    if (painted) {
      this.paintingTime += dtime;
      this.idlingTime = 0;
      return this.paintingTime > 4 + 3 * pressure && dpress >= 0;
    }
    this.idlingTime += dtime;
    return this.paintingTime === 0 ? this.idlingTime > 1 : this.paintingTime + this.idlingTime > 0.9 + 5 * pressure;
  }
}

/** A dab's alpha at a pixel (its top-left corner at px, py), as the format's surface draws it: the ellipse's distance (anti-aliased for
 *  a radius under 3 px), then the hardness's two straight parts. */
export function dabAlpha(px: number, py: number, x: number, y: number, radius: number, hardness: number, ratio: number, angle: number): number {
  const r2 = 1 / (radius * radius), a = angle * RAD, cs = Math.cos(a), sn = Math.sin(a);
  hardness = clamp(hardness, 0, 1);
  ratio = Math.max(1, ratio);
  let rr: number;
  if (radius < 3) {
    let aa = Math.max(0, radius - 1);
    aa = (aa * aa) / ratio;
    const rs = (qx: number, qy: number): number => {
      const yr = (qy * cs - qx * sn) * ratio, xr = qy * sn + qx * cs;
      return yr * yr + xr * xr;
    };
    const right = x - px, bottom = y - py, ccx = right - 0.5, ccy = bottom - 0.5, left = right - 1, top = bottom - 1;
    let nx = 0, ny = 0, rrNear = 0;
    if (!(left < 0 && right > 0 && top < 0 && bottom > 0)) {
      const t = (ccx * cs + ccy * sn) / (cs * cs + sn * sn);
      nx = clamp(cs * t, left, right);
      ny = clamp(sn * t, top, bottom);
      rrNear = rs(nx, ny) * r2;
    }
    if (rrNear > 1) rr = rrNear;
    else {
      const sign = (ccx - cs) * sn - cs * (ccy + sn), k = Math.sqrt(1 / Math.PI);
      const fx = sign < 0 ? nx - sn * k : nx + sn * k, fy = sign < 0 ? ny + cs * k : ny - cs * k, rFar = rs(fx, fy), rrFar = rFar * r2;
      rr = rFar < aa ? (rrFar + rrNear) * 0.5 : 1 - (1 - rrNear) / (1 + rrFar - rrNear);
    }
  } else {
    const yy = py + 0.5 - y, xx = px + 0.5 - x, yr = (yy * cs - xx * sn) * ratio, xr = yy * sn + xx * cs;
    rr = (yr * yr + xr * xr) * r2;
  }
  if (rr > 1) return 0;
  const s1 = -(1 / hardness - 1), s2 = -hardness / (1 - hardness);
  return rr <= hardness ? 1 + rr * s1 : rr * s2 - s2;
}
