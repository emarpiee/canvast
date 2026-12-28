/**
 * A colour picker with no dependencies: OKHSL, OKHSV or OKLCH, in four layouts (a hue ring around a box, a plane with a hue bar,
 * sliders, or the ring with sliders under it), with optional transparency, hex / rgb() / oklch() text, an eyedropper, a contrast
 * readout and colour harmonies. It imports only `./colour` and `./style`, so the folder can be copied into another project as it is.
 * Everything it looks like comes from `--cp-*` custom properties, everything it says from `labels`, and it never touches storage:
 * the host keeps the model, the layout and the recent colours if it wants them (onModel, onView, onFormat, onChange).
 *
 *   const picker = createColourPicker({ value: "#2563eb", alpha: true, onInput: (c) => preview(c), onChange: (c) => save(c) });
 *   container.append(picker.el);
 *
 * A colour is "#rrggbb", or "#rrggbbaa" when `alpha` is on and the colour is not opaque. `onInput` fires on every step of a drag or
 * key press (at most as often as the hands move), `onChange` once when the gesture ends.
 * Speed: see docs/performance.md. Drawing a box costs about 1.4 ms and only when the hue or the model changes; the ring and the
 * slider tracks are CSS gradients, so a drag does no pixel work except the box.
 */
import { copyToClipboard, flashCopied, onLongPress } from "./press";
import {
  CHROMA_REF,
  HARMONIES,
  MODELS,
  TEXT_FORMATS,
  colourToHex,
  contrastRatio,
  convert,
  formatColour,
  fromRgb,
  oklchEdge,
  paintPlane,
  parseColour,
  rgbToHex,
  toRgb,
  MODEL_LETTERS,
  turned,
  type Colour,
  type Harmony,
  type Model,
  type Rgb,
  type TextFormat,
  type Triple,
} from "./colour";
import { ensureStyles } from "./style";
import { blendSample, pagePicture, pickFromPicture, type Rgba, type ScreenPicture } from "./eyedropper";
import { scrubNumbers } from "./scrub";

/** A channel of the triple by its place: 0 the hue, 1 the saturation (or chroma), 2 the value (or lightness). */
export type Axis = 0 | 1 | 2;
/** The square with the hue on its ring or slider: saturation across and value up ("sv"), or tints and shades ("tints": the top edge
 *  from white to the colour, the bottom from black to it), as the original's second saturation-value square. */
export type SquareKind = "sv" | "tints";
export type View = "wheel" | "triangle" | "circle" | "plane" | "sliders" | "mixer";
/** The layouts offered. ("mixer", the wheel with its sliders, is still taken: it is the wheel and square with Sliders on.) */
export const VIEWS: readonly View[] = ["wheel", "triangle", "circle", "plane", "sliders"];

export interface Labels {
  models: Record<Model, string>;
  views: Record<View, string>;
  /** Names of the three channels per model: [hue, second, third]. */
  channels: Record<Model, readonly [string, string, string]>;
  /** Each channel's letter beside its slider and its number, as the model's own name spells it (HSY' is H, S, Y: Y for luma). */
  letters: Record<Model, readonly [string, string, string]>;
  /** Each model in a few words (shown after its name in the list), then what it is good for (shown when the pointer rests on it). */
  modelHelp: Record<Model, readonly [string, string]>;
  formats: Record<TextFormat, string>;
  harmonies: Record<Harmony, string>;
  modelGroup: string;
  layout: string;
  format: string;
  hue: string;
  box: string;
  plane: string;
  alpha: string;
  text: string;
  eyedropper: string;
  /** The button that shows the picker's settings, and their names. */
  settings: string;
  sampler: string;
  radius: string;
  blend: string;
  update: string;
  /** The settings row that says which channel the square's or the disc's slider sets. */
  axis: string;
  square: string;
  squares: Record<SquareKind, string>;
  squareOff: string;
  /** The switch that shows the three channels' sliders under any layout. */
  sliders: string;
  /** The button that sets the shape and the hues back to upright. */
  turnReset: string;
  /** What the circle round the shape says when the pointer rests on it (short): how to turn it. */
  turnHint: string;
  /** What the disc says when the pointer rests on it (short): how to turn its hues. */
  spinHint: string;
  before: string;
  after: string;
  /** The grade of a contrast ratio below every WCAG level. */
  fail: string;
  /** The contrast line: "4.52:1", the grade ("AA"), the colour compared with. */
  contrast: (ratio: string, grade: string, against: string) => string;
  /** The name of a field for a screen reader, from the channel's name. */
  field: (name: string) => string;
}

/**
 * The eyedropper's settings, as the original's colour sampler: the pixels within `radius` px are mixed (1: one pixel); `blend` % of the
 * sample is mixed into the current colour (100: the sample alone); `update`: a sample sets the colour (off: it only goes to `onSample`).
 */
export interface SamplerSettings {
  radius: number;
  blend: number;
  update: boolean;
}
export const SAMPLER_DEFAULTS: SamplerSettings = { radius: 1, blend: 100, update: true };

/** A row the host adds to the picker's settings: a switch, or a choice of several. */
/** One setting the picker hands to a host that draws its settings itself (`settingsUi`): its key, name, value and usual value; `off` says why it does nothing now. */
export type PickerSetting = { key: string; name: string; hint?: string; off?: string; onChange: (v: number | string | boolean) => void } & (
  | { type: "number"; value: number; def: number; min: number; max: number; step: number; /** A slider beside its number. */ slider: boolean }
  | { type: "switch"; value: boolean; def: boolean }
  | { type: "choice"; value: string; def: string; choices: ReadonlyArray<readonly [value: string, label: string]> }
);
/** A group of the picker's settings, under its title. */
export interface PickerSettingGroup { title: string; rows: readonly PickerSetting[] }

export type SettingRow = { name: string; hint?: string; /** Its usual value (a Reset puts it back); left out: none. */ def?: boolean | string } & (
  | { type: "switch"; value: boolean; onChange: (on: boolean) => void }
  | { type: "choice"; value: string; choices: ReadonlyArray<readonly [value: string, label: string]>; onChange: (value: string) => void }
);

export interface SwatchGroup {
  label: string;
  colours: readonly string[];
}

/**
 * A limit on the colour disc (a painter's gamut mask): what may be taken, drawn over the disc. Places are in the disc's own units, -1 to 1
 * across it from its middle (y down), with hue 0 along +x and the hues going clockwise: the picker turns the limit with the disc's hues,
 * so it always covers the same colours.
 */
/**
 * The place nearest to (`ux`, `uy`) (-1 to 1 across the disc, as shown) that `limit` allows, the disc shown turned by `a` radians from the
 * limit's own: the point itself when allowed; else a coarse search over the disc, then a fine one round the best place. Null: it allows none.
 */
function nearestAllowed(limit: DiscLimit, ux: number, uy: number, a: number): [number, number] | null {
  const c = Math.cos(a), s = Math.sin(a), ok = (x: number, y: number): boolean => limit.allows(x * c - y * s, x * s + y * c);
  if (ok(ux, uy)) return [ux, uy];
  let best: [number, number] | null = null, bd = Infinity;
  const look = (r: number, t: number): void => {
    if (r < 0 || r > 1) return;
    const x = r * Math.cos(t), y = r * Math.sin(t), dd = (x - ux) ** 2 + (y - uy) ** 2;
    if (dd < bd && ok(x, y)) (bd = dd), (best = [x, y]);
  };
  for (let i = 0; i <= 24; i++) for (let j = 0; j < 72; j++) look(i / 24, (j / 72) * 2 * Math.PI);
  if (!best) return null;
  const [bx, by] = best as [number, number], br = Math.hypot(bx, by), bt = Math.atan2(by, bx);
  for (let i = -4; i <= 4; i++) for (let j = -10; j <= 10; j++) look(br + i / 96, bt + ((j / 10) * 5 * Math.PI) / 180);
  return best;
}

export interface DiscLimit {
  /** Whether the colour at this place may be taken. */
  allows(ux: number, uy: number): boolean;
  /** Draw the limit over the disc on a square canvas `px` wide (its middle at px / 2, the disc's edge at px / 2 from it). */
  draw(g: CanvasRenderingContext2D, px: number): void;
}

export interface PickerOptions {
  value?: string;
  model?: Model;
  view?: View;
  /** The layouts the switch offers (default all four). */
  views?: readonly View[];
  /** Offer transparency: a fourth slider, and values like "#2563eb80" (default false: colours are opaque). */
  alpha?: boolean;
  /** How the text field shows the colour (default "hex"); any format is accepted when typing. */
  format?: TextFormat;
  /** A button that picks a colour from the window, by the picker's own eyedropper (default true): a crosshair, the colour under it, a magnifier while Ctrl is held. */
  eyedropper?: boolean;
  /** The picture the eyedropper picks from (default: the page's canvases, pictures and videos, `pagePicture`); a host that can take a picture of its whole window gives it here. */
  screen?: () => Promise<ScreenPicture>;
  /** The eyedropper's settings (default SAMPLER_DEFAULTS), shown under the settings button; changed there, `onSampler` hears it. */
  sampler?: Partial<SamplerSettings>;
  onSampler?: (s: SamplerSettings) => void;
  /** The host's own picture under a point of the window (a painting there): its colour within the radius, or null to read the window's. */
  sample?: (x: number, y: number, radius: number) => Rgba | null;
  /** Every colour the eyedropper takes ("#rrggbb", blended), whether or not it sets the colour. */
  onSample?: (hex: string) => void;
  /** More rows of the settings, the host's own (under the eyedropper's). */
  settings?: readonly SettingRow[];
  /** The host draws the settings with its own rows (as its other panels'): it fills the box with these groups, and calls each row's
   *  onChange; called again whenever they change. Left out: the picker draws them itself. */
  settingsUi?: (box: HTMLElement, groups: readonly PickerSettingGroup[]) => void;
  /** Show the WCAG contrast of the colour against this one ("#ffffff"). */
  contrast?: string;
  /** Show these colour harmonies of the current colour, as swatches that follow it. */
  harmony?: readonly Harmony[];
  /** Side of the hue ring in CSS px (default 232); every layout is this wide. */
  size?: number;
  /**
   * Fill a box (a panel), sized and laid out by its room: the picker takes the box's width, its ring as large as the room left lets it be
   * shown whole, and in a box too short for that, the ring beside the other parts. Give the box, or a function that finds it once the
   * picker is in the page. Other things in the box keep their room. `size` is then only the first size.
   */
  fit?: HTMLElement | (() => HTMLElement | null);
  /** A place outside the picker for its tool buttons (sliders, eyedropper, settings), as a corner of the panel it is in that its bar
   *  would leave empty; they keep working there. Left out: in its bar. */
  tools?: HTMLElement | null | undefined;
  /** A place outside the picker for its bar's lists (the model and the layout), as a row of the panel that has room beside what it holds
   *  (the panel's colour squares); they keep working there. Left out: in its bar, above the ring. */
  bar?: HTMLElement | null | undefined;
  /** With `tools`: the class its buttons take there, to look as the host's own buttons beside them (its panel's title buttons). */
  toolClass?: string | undefined;
  groups?: readonly SwatchGroup[];
  labels?: Partial<Labels>;
  /** "light" or "dark" whatever the system prefers (default "auto": it follows `prefers-color-scheme`). The same as `data-cp-theme` on the picker or on anything around it. */
  theme?: "auto" | "light" | "dark";
  /** The CSS colour to show a stored colour as (a host that maps one colour to a theme colour does it here). */
  display?: (hex: string) => string;
  onInput?: (hex: string) => void;
  onChange?: (hex: string) => void;
  onModel?: (model: Model) => void;
  onView?: (view: View) => void;
  /** Show the three channels' sliders under the layout (default false; always shown with "sliders"). */
  sliders?: boolean;
  /**
   * The channel on the slider of the square and of the disc (0 hue, 1 saturation or chroma, 2 value or lightness), the other two on the
   * shape, as painting programs offer them; the disc's angle is always the hue (0 there means 2). Default 0 for the square, 2 for the disc.
   */
  axis?: Axis;
  onAxis?: (axis: Axis) => void;
  /** The square's kind, with the hue on its ring or slider and a model with a value channel (HSV, OKHSV); default "sv". */
  square?: SquareKind;
  onSquare?: (kind: SquareKind) => void;
  onSliders?: (on: boolean) => void;
  /** A limit on the colour disc (default none): only the colours it allows are taken there, and it is drawn over the disc. */
  discLimit?: DiscLimit | null;
  /** How far the shape inside the wheel (the square, the triangle) and the hues are turned, in degrees clockwise (default 0, 0). */
  turn?: { shape: number; hue: number };
  onTurn?: (turn: { shape: number; hue: number }) => void;
  onFormat?: (format: TextFormat) => void;
  /** A swatch was long-pressed, right-clicked or copied with Ctrl/Cmd+C: its colour (`#RRGGBB`) is on the clipboard and was not chosen. */
  onCopy?: (text: string) => void;
  /** Add the stylesheet to the document (default true); a host that includes PICKER_CSS itself passes false. */
  injectStyles?: boolean;
}

export interface ColourPicker {
  readonly el: HTMLElement;
  /** The current colour, "#rrggbb" or "#rrggbbaa". */
  readonly value: string;
  /** Show a colour from outside (does not fire onInput/onChange). `asOriginal` also makes it the "before" half of the preview. */
  setValue(text: string, asOriginal?: boolean): void;
  /** The eyedropper's settings from outside (does not fire onSampler). */
  setSampler(s: Partial<SamplerSettings>): void;
  /** The host's own rows of the settings, drawn again. */
  setSettings(rows: readonly SettingRow[]): void;
  setModel(model: Model): void;
  setView(view: View): void;
  setSliders(on: boolean): void;
  setFormat(format: TextFormat): void;
  setGroups(groups: readonly SwatchGroup[]): void;
  /** A new side for the hue ring, in CSS px (at least 120): every layout is laid out and painted again at it (for a picker that fills a panel). */
  setSize(px: number): void;
  /** A limit on the colour disc from outside (null: none), drawn again at once. */
  setDiscLimit(limit: DiscLimit | null): void;
  destroy(): void;
}

/** The layouts' names, as painting programs name them: a hue wheel with a square or a triangle inside, a colour disc, a square with a hue slider. */
export const VIEW_LABELS: Labels["views"] = { wheel: "Wheel and square", triangle: "Wheel and triangle", circle: "Colour disc", plane: "Square and slider", sliders: "Sliders", mixer: "Wheel and sliders" };

const DEFAULT_LABELS: Labels = {
  models: { okhsl: "OKHSL", okhsv: "OKHSV", oklch: "OKLCH", hsv: "HSV", hsl: "HSL", hsi: "HSI", hsy: "HSY'" },
  views: VIEW_LABELS,
  channels: { okhsl: ["Hue", "Saturation", "Lightness"], okhsv: ["Hue", "Saturation", "Value"], oklch: ["Hue", "Chroma", "Lightness"], hsv: ["Hue", "Saturation", "Value"], hsl: ["Hue", "Saturation", "Lightness"], hsi: ["Hue", "Saturation", "Intensity"], hsy: ["Hue", "Saturation", "Luma"] },
  letters: MODEL_LETTERS,
  modelHelp: {
    okhsl: ["Even lightness", "Lightness looks the same in every hue: change the hue and a value study keeps its values."],
    okhsv: ["Even and vivid", "As HSV, but hues look evenly bright; full saturation is the strongest colour at each value. A good everyday choice."],
    oklch: ["Chroma as seen", "Lightness, chroma (how colourful) and hue as the eye sees them; a colour no screen can show is brought back inside."],
    hsv: ["Classic value", "The classic picker: value 100 is the brightest a hue gets. Hues at one value can look very different in brightness."],
    hsl: ["Classic lightness", "Lightness 50 is the pure hue, 0 black and 100 white. Simple, but a yellow and a blue at one lightness look far apart."],
    hsi: ["Average brightness", "Intensity is the plain average of red, green and blue: every pure hue has the same intensity."],
    hsy: ["Luma brightness", "Y is luma: brightness weighted as the eye sees red, green and blue, so it follows a colour's value. Good for choosing colours by value."],
  },
  formats: { hex: "HEX", rgb: "RGB", oklch: "OKLCH" },
  harmonies: { complementary: "Complement", split: "Split", triad: "Triad", analogous: "Analogous", tetrad: "Tetrad" },
  modelGroup: "Colour model",
  layout: "Layout",
  format: "Text format",
  hue: "Hue",
  box: "Colour area",
  plane: "Colour plane",
  alpha: "Opacity",
  text: "Colour",
  eyedropper: "Pick a colour from the window (hold Ctrl to magnify)",
  sliders: "Show the sliders",
  settings: "Settings",
  sampler: "Eyedropper",
  radius: "Radius",
  blend: "Blend",
  update: "Update colour",
  axis: "Slider channel",
  square: "Square kind",
  squares: { sv: "Saturation and value", tints: "Tints and shades" },
  squareOff: "Tints and shades need a value channel: HSV or OKHSV",
  turnReset: "Set the shape and the hues upright",
  turnHint: "Drag to turn (Ctrl: hues)",
  spinHint: "Ctrl-drag to turn hues",
  before: "Before: click to go back to it",
  after: "Now",
  fail: "Fail",
  contrast: (ratio, grade, against) => `Contrast with ${against}: ${ratio}:1 ${grade}`,
  field: (name) => name,
};

const esc = (s: string): string => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
const clamp = (v: number, lo: number, hi: number): number => (v < lo ? lo : v > hi ? hi : v);
const css = (rgb: readonly number[]): string => `rgb(${rgb[0]},${rgb[1]},${rgb[2]})`;

// What the ring and the hue slider show for each model: hue at a fixed second and third channel.
const HUE_REF: Record<Model, readonly [number, number]> = { okhsl: [0.9, 0.65], okhsv: [0.85, 0.95], oklch: [0.3, 0.72], hsv: [1, 1], hsl: [1, 0.5], hsi: [1, 0.45], hsy: [1, 0.75] };
const RING = 0.1; // the ring's thickness, as a fraction of the size
const MIN_SIZE = 120; // the smallest ring, CSS px
const FIT_MIN = 80; // the smallest ring when it fits a box (a short panel), CSS px
const SIDE_FIT = 220; // with `fit`, the least width of the parts beside the ring, CSS px (its fields and colour code whole)
const GAP = 0.025; // between the ring and the box
const BOX_PX = 80; // the ring's box is painted at this many pixels a side and stretched
const SHAPE_MAX = 192; // the triangle and the disc are painted at up to this many pixels a side (their colours, smooth when stretched); their edges are drawn by the browser, crisp
const TURN_SNAP = 15; // degrees: a turn with Shift goes in these steps
const PLANE_W = 104; // the plane is painted at this size and stretched
const PLANE_H = 64;
const PLANE_RATIO = 0.62; // its height as a fraction of its width
const STOPS = 13;
const RING_STEP = 4; // degrees between the ring's gradient stops

const SLIDERS = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10 5H3"/><path d="M12 19H3"/><path d="M14 3v4"/><path d="M16 17v4"/><path d="M21 12h-9"/><path d="M21 19h-5"/><path d="M21 5h-7"/><path d="M8 10v4"/><path d="M8 12H3"/></svg>';
const UNDO_TURN = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/></svg>';
const GEAR = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9.671 4.136a2.34 2.34 0 0 1 4.659 0 2.34 2.34 0 0 0 3.319 1.915 2.34 2.34 0 0 1 2.33 4.033 2.34 2.34 0 0 0 0 3.831 2.34 2.34 0 0 1-2.33 4.033 2.34 2.34 0 0 0-3.319 1.915 2.34 2.34 0 0 1-4.659 0 2.34 2.34 0 0 0-3.32-1.915 2.34 2.34 0 0 1-2.33-4.033 2.34 2.34 0 0 0 0-3.831A2.34 2.34 0 0 1 6.35 6.051a2.34 2.34 0 0 0 3.319-1.915"/><circle cx="12" cy="12" r="3"/></svg>';
const EYE = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m12 9-8.414 8.414A2 2 0 0 0 3 18.828v1.344a2 2 0 0 1-.586 1.414A2 2 0 0 1 3.828 21h1.344a2 2 0 0 0 1.414-.586L15 12"/><path d="m18 9 .4.4a1 1 0 1 1-3 3l-3.8-3.8a1 1 0 1 1 3-3l.4.4 3.4-3.4a1 1 0 1 1 3 3z"/><path d="m2 22 .414-.414"/></svg>';

const grade = (r: number, fail: string): string => (r >= 7 ? "AAA" : r >= 4.5 ? "AA" : r >= 3 ? "AA large" : fail);

/** One colour's swatch, as every list of colours of the picker draws it (`shown`: the colour it is drawn in, when not the colour itself). */
export const swatchHtml = (c: string, shown = c): string =>
  `<button type="button" class="cp-swatch" data-c="${esc(c.toLowerCase())}" title="${esc(c.toUpperCase())}" aria-label="${esc(c.toUpperCase())}" style="background:${esc(shown)}"></button>`;
/** A list of swatches copied as the picker's are: a long press, a right click or Ctrl/Cmd+C copies one (as #RRGGBB), and does not choose it. */
export function copySwatches(area: HTMLElement, onCopy?: (text: string) => void): () => void {
  return onLongPress(area, "[data-c]", (b) => {
    const text = `#${b.dataset["c"]!.replace("#", "").toUpperCase()}`;
    void copyToClipboard(text).then((ok) => {
      if (!ok) return;
      flashCopied(b);
      onCopy?.(text);
    });
  });
}

export function createColourPicker(options: PickerOptions = {}): ColourPicker {
  if (options.injectStyles !== false) ensureStyles();
  const L: Labels = { ...DEFAULT_LABELS, ...options.labels };
  let size = options.size ?? 232;
  const display = options.display ?? ((h: string) => h);
  const useAlpha = options.alpha === true;
  const views = (options.views?.length ? options.views : VIEWS).filter((v) => VIEWS.includes(v));
  const harmony = options.harmony ?? [];
  const contrastWith = options.contrast ? parseColour(options.contrast) : null;
  const eye = options.eyedropper !== false && typeof window !== "undefined";

  let model: Model = options.model ?? "okhsv";
  let view: View = views.includes(options.view ?? "wheel") ? (options.view ?? "wheel") : options.view === "mixer" && views.includes("wheel") ? "wheel" : views[0]!;
  let withSliders = options.sliders === true || options.view === "mixer";
  let axis: Axis = options.axis === 1 || options.axis === 2 ? options.axis : 0;
  let square: SquareKind = options.square === "tints" ? "tints" : "sv";
  /** The channel the slider sets in this view (the disc's angle is the hue, so it never takes it). */
  const axisNow = (): Axis => (view === "circle" && axis === 0 ? 2 : axis);
  /** The two channels on the shape, in order (the first across or round, the second up or out). */
  const freeOf = (k: Axis): [Axis, Axis] => (k === 0 ? [1, 2] : k === 1 ? [0, 2] : [0, 1]);
  /** A square of the hue now (the wheel's, or the plain one with the hue on its slider) that can be one of tints and shades. */
  const hueSquare = (): boolean => view === "wheel" || (view === "plane" && axisNow() === 0);
  const tints = (): boolean => square === "tints" && (model === "okhsv" || model === "hsv") && hueSquare();
  /** A share across and up the square as saturation and value; and back: how far up a colour sits. */
  const svOf = (u: number, up: number): { s: number; x: number } => (tints() ? { s: u, x: u + (1 - u) * up } : { s: u, x: up });
  const upOf = (sat: number, x: number): number => (!tints() ? x : sat >= 1 ? 0.5 : clamp((x - sat) / (1 - sat), 0, 1));
  const turn = { shape: options.turn?.shape ?? 0, hue: options.turn?.hue ?? 0 };
  let format: TextFormat = options.format ?? "hex";
  let groups = options.groups ?? [];
  let tri: Triple = { h: 200, s: 0.7, x: 0.7 };
  let alpha = 1;
  let original = "#000000";
  let hex = "#000000";
  let emitted = "";
  let committed = "";
  let destroyed = false;

  const start = parseColour(options.value ?? "#2563eb") ?? { rgb: [37, 99, 235] as Rgb, alpha: 1 };
  alpha = useAlpha ? start.alpha : 1;
  hex = colourToHex({ rgb: start.rgb, alpha });
  original = hex;
  tri = fromRgb(model, start.rgb[0], start.rgb[1], start.rgb[2], 200);

  const root = document.createElement("div");
  root.className = "cp";
  if (options.theme === "light" || options.theme === "dark") root.dataset["cpTheme"] = options.theme;
  root.style.setProperty("--cp-size", `${size}px`);
  root.dataset["view"] = view;
  root.dataset["axis"] = String(axisNow());
  if (withSliders) root.dataset["sliders"] = "";
  root.dataset["alpha"] = String(useAlpha);

  const row = (i: number): string =>
    `<div class="cp-field" data-row="${i}"><label data-label="${i}"></label><input type="range" class="cp-slider" data-slider="${i}" min="0" max="${i === 0 ? 360 : 100}" step="1"><input type="number" class="cp-num" data-num="${i}" min="0" max="${i === 0 ? 360 : 100}" step="1" inputmode="numeric"></div>`;
  root.innerHTML = `
    <div class="cp-bar">
      <div class="cp-row cp-bar-row">
        <select class="cp-select cp-model" data-model-select aria-label="${esc(L.modelGroup)}" title="${esc(L.modelGroup)}">${MODELS.map((m) => `<option value="${m}" data-hint="${esc(L.modelHelp[m][0])}" title="${esc(L.modelHelp[m][1])}" data-title="${esc(L.modelHelp[m][1])}">${esc(L.models[m])}</option>`).join("")}</select>
        <select class="cp-select cp-view" data-view-select aria-label="${esc(L.layout)}">${views.map((v) => `<option value="${v}">${esc(L.views[v])}</option>`).join("")}</select>
        <span class="cp-tools"><button type="button" class="cp-tool" data-sliders-toggle aria-pressed="${withSliders}" title="${esc(L.sliders)}" aria-label="${esc(L.sliders)}">${SLIDERS}</button>
        ${eye ? `<button type="button" class="cp-tool" data-eye title="${esc(L.eyedropper)}" aria-label="${esc(L.eyedropper)}">${EYE}</button>` : ""}
        <button type="button" class="cp-tool" data-settings-toggle aria-expanded="false" title="${esc(L.settings)}" aria-label="${esc(L.settings)}">${GEAR}</button></span>
      </div>
    </div>
    <div class="cp-settings" data-settings hidden></div>
    <div class="cp-wheel" data-wheel>
      <button type="button" class="cp-turn-reset" data-turn-reset hidden title="${esc(L.turnReset)}" aria-label="${esc(L.turnReset)}">${UNDO_TURN}</button>
      <div class="cp-ring" data-ring></div>
      <div class="cp-turn-zone" data-turn-zone title="${esc(L.turnHint)}"></div>
      <canvas class="cp-box" data-box width="${BOX_PX}" height="${BOX_PX}"></canvas>
      <div class="cp-area" data-area tabindex="0" role="application" aria-roledescription="${esc(L.box)}" aria-label="${esc(L.box)}"></div>
      <div class="cp-hue" data-hue tabindex="0" role="slider" aria-label="${esc(L.hue)}" aria-valuemin="0" aria-valuemax="360"></div>
      <span class="cp-thumb" data-hue-thumb></span>
      <span class="cp-thumb" data-area-thumb></span>
      <canvas class="cp-tri" data-tri width="${SHAPE_MAX}" height="${SHAPE_MAX}"></canvas>
      <span class="cp-thumb" data-tri-thumb></span>
    </div>
    <div class="cp-disc" data-disc title="${esc(L.spinHint)}">
      <button type="button" class="cp-turn-reset" data-turn-reset hidden title="${esc(L.turnReset)}" aria-label="${esc(L.turnReset)}">${UNDO_TURN}</button>
      <canvas class="cp-disc-box" data-disc-box width="${SHAPE_MAX}" height="${SHAPE_MAX}"></canvas>
      <canvas class="cp-disc-limit" data-disc-limit hidden></canvas>
      <span class="cp-thumb" data-disc-thumb></span>
    </div>
    <div class="cp-plane" data-plane>
      <canvas class="cp-plane-box" data-plane-box width="${PLANE_W}" height="${PLANE_H}"></canvas>
      <div class="cp-area" data-plane-area tabindex="0" role="application" aria-roledescription="${esc(L.plane)}" aria-label="${esc(L.plane)}"></div>
      <span class="cp-thumb" data-plane-thumb></span>
    </div>
    <div class="cp-fields">${[0, 1, 2].map(row).join("")}</div>
    <div class="cp-nums">${[0, 1, 2].map((i) => `<label class="cp-numcell"><span data-nlabel="${i}"></span><input type="number" class="cp-num" data-strip="${i}" min="0" max="${i === 0 ? 360 : 100}" step="1" inputmode="numeric"></label>`).join("")}</div>
    <div class="cp-field cp-alpha"><label data-alpha-label title="${esc(L.alpha)}">A</label><input type="range" class="cp-slider" data-alpha-slider min="0" max="100" step="1" aria-label="${esc(L.alpha)}"><input type="number" class="cp-num" data-alpha-num min="0" max="100" step="1" inputmode="numeric" aria-label="${esc(L.alpha)}"></div>
    <div class="cp-value">
      <div class="cp-preview"><button type="button" class="cp-before" data-before title="${esc(L.before)}" aria-label="${esc(L.before)}"></button><span class="cp-after" title="${esc(L.after)}"></span></div>
      <label class="cp-hex" data-joined><span data-hash aria-hidden="true">#</span><input type="text" data-hex spellcheck="false" autocomplete="off" aria-label="${esc(L.text)}"></label>
      <select class="cp-select cp-fmt" data-format aria-label="${esc(L.format)}">${TEXT_FORMATS.map((f) => `<option value="${f}">${esc(L.formats[f])}</option>`).join("")}</select>
    </div>
    <div class="cp-contrast" data-contrast></div>
    <div class="cp-groups" data-harmony></div>
    <div class="cp-groups" data-groups></div>`;

  scrubNumbers(root);
  const q = <T extends HTMLElement>(sel: string): T => root.querySelector<T>(sel)!;
  const wheel = q<HTMLElement>("[data-wheel]");
  const ring = q<HTMLElement>("[data-ring]");
  const box = q<HTMLCanvasElement>("[data-box]");
  const area = q<HTMLElement>("[data-area]");
  const hueEl = q<HTMLElement>("[data-hue]");
  const hueThumb = q<HTMLElement>("[data-hue-thumb]");
  const areaThumb = q<HTMLElement>("[data-area-thumb]");
  const triBox = q<HTMLCanvasElement>("[data-tri]");
  const triThumb = q<HTMLElement>("[data-tri-thumb]");
  const resets = [...root.querySelectorAll<HTMLButtonElement>("[data-turn-reset]")];
  // (shown while something is turned; out of the picker with its tools, only while a view that turns is shown)
  const syncResets = (): void => {
    const turned = !!turn.shape || !!turn.hue, turns = view === "wheel" || view === "triangle" || view === "circle";
    for (const b of resets) b.hidden = !turned || (!!options.tools && !turns);
  };
  const slidersBtn = q<HTMLButtonElement>("[data-sliders-toggle]");
  const disc = q<HTMLElement>("[data-disc]");
  const discBox = q<HTMLCanvasElement>("[data-disc-box]");
  const discThumb = q<HTMLElement>("[data-disc-thumb]");
  const discLimitBox = q<HTMLCanvasElement>("[data-disc-limit]");
  let discLimit: DiscLimit | null = options.discLimit ?? null;
  /** The disc's limit drawn over it, as finely as the screen shows it (again when the disc is sized or the limit changes). */
  const paintDiscLimit = (): void => {
    discLimitBox.hidden = !discLimit;
    if (!discLimit) return;
    const px = Math.max(32, Math.round(size * (typeof devicePixelRatio === "number" ? devicePixelRatio : 1)));
    if (discLimitBox.width !== px) discLimitBox.width = discLimitBox.height = px;
    const g = discLimitBox.getContext("2d");
    if (!g) return;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, px, px);
    // (turned with the hues, about the middle)
    g.translate(px / 2, px / 2);
    g.rotate((turn.hue * Math.PI) / 180);
    g.translate(-px / 2, -px / 2);
    discLimit.draw(g, px);
  };
  const plane = q<HTMLElement>("[data-plane]");
  const planeBox = q<HTMLCanvasElement>("[data-plane-box]");
  const planeArea = q<HTMLElement>("[data-plane-area]");
  const planeThumb = q<HTMLElement>("[data-plane-thumb]");
  const sliders = [0, 1, 2].map((i) => q<HTMLInputElement>(`[data-slider="${i}"]`));
  const rowNums = [0, 1, 2].map((i) => q<HTMLInputElement>(`[data-num="${i}"]`));
  const stripNums = [0, 1, 2].map((i) => q<HTMLInputElement>(`[data-strip="${i}"]`));
  const labels = [0, 1, 2].map((i) => q<HTMLLabelElement>(`[data-label="${i}"]`));
  const stripLabels = [0, 1, 2].map((i) => q<HTMLElement>(`[data-nlabel="${i}"]`));
  const alphaSlider = q<HTMLInputElement>("[data-alpha-slider]");
  const alphaNum = q<HTMLInputElement>("[data-alpha-num]");
  const hexInput = q<HTMLInputElement>("[data-hex]");
  const hash = q<HTMLElement>("[data-hash]");
  const formatSel = q<HTMLSelectElement>("[data-format]");
  const viewSel = q<HTMLSelectElement>("[data-view-select]");
  const modelSel = q<HTMLSelectElement>("[data-model-select]");
  const beforeBtn = q<HTMLButtonElement>("[data-before]");
  const afterEl = q<HTMLElement>(".cp-after");
  const contrastEl = q<HTMLElement>("[data-contrast]");
  const harmonyEl = q<HTMLElement>("[data-harmony]");
  const groupsEl = q<HTMLElement>("[data-groups]");

  // ---- Geometry --------------------------------------------------------------------------------------------------------------
  const boxSide = (): number => Math.floor((0.5 - RING - GAP) * 2 * Math.SQRT1_2 * size);
  // (in a panel the square with its slider is a square, as painting programs' selectors are: it takes the panel's height too)
  // (with `fit`, the plane fills the room it is given, as the original's square and slider: as wide as the panel, as tall as what is left)
  let planeTall = 0;
  const planeH = (): number => Math.round(options.fit && planeTall ? planeTall : size * (options.fit ? 1 : PLANE_RATIO));
  const place = (): void => {
    const side = boxSide();
    const off = (size - side) / 2;
    for (const el of [box, area]) {
      el.style.left = `${off}px`;
      el.style.top = `${off}px`;
      el.style.width = `${side}px`;
      el.style.height = `${side}px`;
    }
    const r = innerR();
    Object.assign(triBox.style, { left: `${size / 2 - r}px`, top: `${size / 2 - r}px`, width: `${2 * r}px`, height: `${2 * r}px` });
    for (const el of [box, area]) el.style.transform = turn.shape ? `rotate(${turn.shape}deg)` : "";
    // (the triangle's edge is the browser's, crisp at any pixel ratio: its colours are painted past it and cut along it)
    const { H, W, B } = corners();
    const at = (p: [number, number]): string => `${p[0] - (size / 2 - r)}px ${p[1] - (size / 2 - r)}px`;
    triBox.style.clipPath = `polygon(${at(H)}, ${at(W)}, ${at(B)})`;
    syncResets();
    plane.style.height = `${planeH()}px`;
    paintRing();
  };
  // The triangle, inside the ring (as painters' HSV triangles): its corners the hue at full strength (s 1, x 1), white (s 0, x 1) and black
  // (x 0); a point is black + x·(white − black) + x·s·(hue − white). In px of the picker, from its top left.
  const innerR = (): number => (0.5 - RING - GAP) * size;
  /** A point of the picker turned about its middle by `deg` degrees (clockwise on screen). */
  const turnedBy = (p: readonly [number, number], deg: number): [number, number] => {
    if (!deg) return [p[0], p[1]];
    const a = (deg * Math.PI) / 180, c = size / 2, dx = p[0] - c, dy = p[1] - c;
    return [c + dx * Math.cos(a) - dy * Math.sin(a), c + dx * Math.sin(a) + dy * Math.cos(a)];
  };
  const corners = (): { H: [number, number]; W: [number, number]; B: [number, number] } => {
    const c = size / 2, r = innerR(), k = r * Math.cos(Math.PI / 6);
    return { H: turnedBy([c, c - r], turn.shape), W: turnedBy([c + k, c + r / 2], turn.shape), B: turnedBy([c - k, c + r / 2], turn.shape) };
  };
  /** A hue's direction on screen (radians), and the hue in a direction: the ring and the disc turned by `turn.hue`. */
  const hueRad = (h: number): number => ((h + turn.hue) * Math.PI) / 180;
  const hueFrom = (dx: number, dy: number): number => ((((Math.atan2(dy, dx) * 180) / Math.PI - turn.hue) % 360) + 360) % 360;
  const triAt = (s: number, x: number): [number, number] => {
    const { H, W, B } = corners();
    return [B[0] + x * (W[0] - B[0]) + x * s * (H[0] - W[0]), B[1] + x * (W[1] - B[1]) + x * s * (H[1] - W[1])];
  };
  /** The saturation and value at a point (clamped into the triangle): `inside` says whether it was in it. */
  const triOf = (px: number, py: number): { s: number; x: number; inside: boolean } => {
    const { H, W, B } = corners();
    const u = [W[0] - B[0], W[1] - B[1]], v = [H[0] - W[0], H[1] - W[1]], d = [px - B[0], py - B[1]];
    const det = u[0]! * v[1]! - u[1]! * v[0]!;
    const a = (d[0]! * v[1]! - d[1]! * v[0]!) / det, b = (u[0]! * d[1]! - u[1]! * d[0]!) / det;
    const x = clamp(a, 0, 1);
    return { s: x > 0 ? clamp(b / x, 0, 1) : 0, x, inside: a >= 0 && a <= 1 && b >= 0 && b <= a };
  };

  /** The ring is one CSS conic gradient: crisp at any pixel ratio and nothing to paint when the hue moves. */
  function paintRing(): void {
    const [s, x] = HUE_REF[model];
    const stops: string[] = [];
    for (let h = 0; h <= 360; h += RING_STEP) stops.push(`${css(toRgb(model, h, s, x))} ${h}deg`);
    ring.style.background = `conic-gradient(from ${90 + turn.hue}deg, ${stops.join(", ")})`;
  }

  // The boxes are painted by paintPlane into one reused buffer; only when the hue (to a quarter degree) or the model changed.
  const boxData = new ImageData(BOX_PX, BOX_PX);
  let shapeData: ImageData | null = null;
  /**
   * The triangle (at this hue) or the disc (hue round it, the second channel out from its middle, at this third one). Its colours are painted
   * as finely as the screen shows them (up to SHAPE_MAX a side) and a little past its edge; the edge itself is the browser's (the triangle's
   * clip-path, the disc's round corners), so it is smooth at any pixel ratio, never stepped.
   */
  function paintShape(): void {
    const target = view === "triangle" ? triBox : discBox, r = innerR();
    const across = view === "triangle" ? 2 * r : size;
    const n = Math.max(32, Math.min(SHAPE_MAX, Math.round(across * (typeof devicePixelRatio === "number" ? devicePixelRatio : 1))));
    if (target.width !== n) target.width = target.height = n;
    if (shapeData?.width !== n) shapeData = new ImageData(n, n);
    const px = shapeData.data, scale = across / n, half = n / 2, pad = 2 / n; // (pad: a pixel or two past the edge, so the cut never shows the ground)
    for (let j = 0; j < n; j++) {
      for (let i = 0; i < n; i++) {
        const o = (j * n + i) * 4;
        let rgb: Rgb | null = null;
        if (view === "triangle") {
          const t = triOf(size / 2 - r + (i + 0.5) * scale, size / 2 - r + (j + 0.5) * scale);
          rgb = toRgb(model, tri.h, t.s, t.x); // (clamped into the triangle: past its edge, the colour of the edge)
        } else {
          const dx = i + 0.5 - half, dy = j + 0.5 - half, d = Math.hypot(dx, dy) / half;
          if (d <= 1 + 2 * pad) rgb = axisNow() === 2 ? toRgb(model, hueFrom(dx, dy), Math.min(1, d), tri.x) : toRgb(model, hueFrom(dx, dy), tri.s, Math.min(1, d));
        }
        px[o] = rgb ? rgb[0] : 0;
        px[o + 1] = rgb ? rgb[1] : 0;
        px[o + 2] = rgb ? rgb[2] : 0;
        px[o + 3] = rgb ? 255 : 0;
      }
    }
    target.getContext("2d")?.putImageData(shapeData, 0, 0);
  }
  const planeData = new ImageData(PLANE_W, PLANE_H);
  let boxFrame = 0;
  let boxKey = "";
  function paintBoxes(): void {
    boxFrame = 0;
    const k = view === "circle" || view === "plane" ? axisNow() : 0;
    const key = `${model}:${view}:${k}:${tints()}:${Math.round([tri.h / 360, tri.s, tri.x][k]! * 1440)}`;
    if (key === boxKey) return;
    boxKey = key;
    if (view === "triangle" || view === "circle") return paintShape();
    const active = view === "plane" ? planeBox : box;
    const data = view === "plane" ? planeData : boxData;
    if (k === 0 && !tints()) paintPlane(model, tri.h, data.width, data.height, data.data);
    else if (k === 0) {
      // (tints and shades: each pixel by its saturation across and its place between the shade and the tint up)
      const { width: w, height: h, data: px } = data;
      for (let j = 0; j < h; j++)
        for (let i = 0; i < w; i++) {
          const t = svOf(i / Math.max(1, w - 1), 1 - j / Math.max(1, h - 1)), c = toRgb(model, tri.h, t.s, t.x), o = (j * w + i) * 4;
          px[o] = c[0];
          px[o + 1] = c[1];
          px[o + 2] = c[2];
          px[o + 3] = 255;
        }
    } else {
      // (a square without the hue on its slider: the hue across, the other channel up; each pixel exactly, as the plane is small)
      const { width: w, height: h, data: px } = data;
      for (let j = 0; j < h; j++)
        for (let i = 0; i < w; i++) {
          const u = (i / Math.max(1, w - 1)) * 360, v = 1 - j / Math.max(1, h - 1), c = k === 1 ? toRgb(model, u, tri.s, v) : toRgb(model, u, v, tri.x), o = (j * w + i) * 4;
          px[o] = c[0];
          px[o + 1] = c[1];
          px[o + 2] = c[2];
          px[o + 3] = 255;
        }
    }
    active.getContext("2d")?.putImageData(data, 0, 0);
  }
  const scheduleBox = (): void => {
    if (!boxFrame) boxFrame = requestAnimationFrame(paintBoxes);
  };

  // ---- Showing the state -----------------------------------------------------------------------------------------------------
  const tracks = ["", "", "", ""];
  const setTrack = (i: number, el: HTMLInputElement, value: string): void => {
    if (tracks[i] === value) return;
    tracks[i] = value;
    el.style.setProperty("--cp-track", value);
  };
  const ramp = (at: (t: number) => Rgb): string => {
    const stops: string[] = [];
    for (let k = 0; k < STOPS; k++) {
      const t = k / (STOPS - 1);
      stops.push(`${css(at(t))} ${Math.round(t * 100)}%`);
    }
    return `linear-gradient(to right, ${stops.join(", ")})`;
  };

  const colour = (): Colour => ({ rgb: toRgb(model, tri.h, tri.s, tri.x), alpha });

  /** What changes only with the model: the channel names, the ring. */
  function showModel(): void {
    const names = L.channels[model];
    for (let i = 0; i < 3; i++) {
      labels[i]!.textContent = stripLabels[i]!.textContent = L.letters[model][i]!;
      labels[i]!.title = names[i]!;
      for (const el of [sliders[i]!, rowNums[i]!, stripNums[i]!]) el.setAttribute("aria-label", L.field(names[i]!));
    }
    // The chroma controls: a percent, or for OKLCH the chroma itself (0 to 0.4, to three places).
    for (const el of [sliders[1]!, rowNums[1]!, stripNums[1]!]) {
      el.max = model === "oklch" ? String(CHROMA_REF) : "100";
      el.step = model === "oklch" ? "0.001" : "1";
      if (el instanceof HTMLInputElement && el.type === "number") el.inputMode = model === "oklch" ? "decimal" : "numeric";
    }
    modelSel.value = model;
    tracks.fill("");
  }

  // OKLCH keeps the chroma asked for, but shows (and draws) the most sRGB can show at that lightness and hue; the other models always fit.
  const effS = (): number => (model === "oklch" ? Math.min(tri.s, oklchEdge(tri.h, tri.x)) : tri.s);
  /** What the chroma field shows for a share of the slider: a percent, or for OKLCH the chroma itself (0 to CHROMA_REF). */
  const cScale = (): number => (model === "oklch" ? CHROMA_REF : 100);
  const fieldText = (i: number, v: number): string => (i === 1 && model === "oklch" ? v.toFixed(3) : String(Math.round(v)));

  function show(skip?: HTMLElement): void {
    const c = colour();
    hex = useAlpha ? colourToHex(c) : rgbToHex(c.rgb);
    const shown = display(hex);
    const solid = css(c.rgb);
    const values = [tri.h, effS() * cScale(), tri.x * 100];
    const rgbHex = rgbToHex(c.rgb);
    for (let i = 0; i < 3; i++) {
      const v = fieldText(i, values[i]!);
      sliders[i]!.value = v;
      if (document.activeElement !== rowNums[i]) rowNums[i]!.value = v;
      if (document.activeElement !== stripNums[i]) stripNums[i]!.value = v;
      sliders[i]!.style.setProperty("--cp-thumb-fill", solid);
    }
    // A track is rewritten only when what it shows changed (the hue track with the model; the others with the other channels).
    setTrack(0, sliders[0]!, ramp((t) => toRgb(model, t * 360, HUE_REF[model][0], HUE_REF[model][1])));
    setTrack(1, sliders[1]!, ramp((t) => toRgb(model, tri.h, t, tri.x)));
    setTrack(2, sliders[2]!, ramp((t) => toRgb(model, tri.h, tri.s, t)));
    if (useAlpha) {
      const a = String(Math.round(alpha * 100));
      alphaSlider.value = a;
      if (document.activeElement !== alphaNum) alphaNum.value = a;
      setTrack(3, alphaSlider, `linear-gradient(to right, rgba(${c.rgb[0]},${c.rgb[1]},${c.rgb[2]},0), ${solid}), var(--cp-check)`);
      alphaSlider.style.setProperty("--cp-thumb-fill", shown);
    }
    if (skip !== hexInput) {
      const text = formatColour(c.alpha < 1 && !useAlpha ? { rgb: c.rgb, alpha: 1 } : c, format);
      hexInput.value = format === "hex" ? text.slice(1).toUpperCase() : text;
    }
    afterEl.style.background = shown;
    beforeBtn.style.background = display(original);
    root.style.setProperty("--cp-current", shown);

    const rad = hueRad(tri.h);
    const rMid = (0.5 - RING / 2) * size;
    hueThumb.style.transform = `translate(${size / 2 + Math.cos(rad) * rMid}px, ${size / 2 + Math.sin(rad) * rMid}px)`;
    hueThumb.style.background = css(toRgb(model, tri.h, HUE_REF[model][0], HUE_REF[model][1]));
    const side = boxSide();
    const off = (size - side) / 2;
    const [ax, ay] = turnedBy([off + effS() * side, off + (1 - upOf(effS(), tri.x)) * side], turn.shape);
    areaThumb.style.transform = `translate(${ax}px, ${ay}px)`;
    areaThumb.style.background = solid;
    const [tx, ty] = triAt(effS(), tri.x);
    triThumb.style.transform = `translate(${tx}px, ${ty}px)`;
    triThumb.style.background = solid;
    const dr = ((axisNow() === 2 ? effS() : tri.x) * size) / 2;
    discThumb.style.transform = `translate(${size / 2 + Math.cos(rad) * dr}px, ${size / 2 + Math.sin(rad) * dr}px)`;
    discThumb.style.background = solid;
    const vals = [tri.h / 360, effS(), upOf(effS(), tri.x)], [pu, pv] = freeOf(axisNow());
    planeThumb.style.transform = `translate(${vals[pu]! * size}px, ${(1 - vals[pv]!) * planeH()}px)`;
    planeThumb.style.background = solid;
    hueEl.setAttribute("aria-valuenow", String(Math.round(tri.h)));
    hueEl.setAttribute("aria-valuetext", `${Math.round(tri.h)}°`);
    const names = L.channels[model];
    const text = `${names[1]} ${model === "oklch" ? (effS() * CHROMA_REF).toFixed(3) : `${Math.round(tri.s * 100)}%`}, ${names[2]} ${Math.round(tri.x * 100)}%`;
    area.setAttribute("aria-valuetext", text);
    planeArea.setAttribute("aria-valuetext", text);
    scheduleBox();
    for (const b of groupsEl.querySelectorAll<HTMLElement>("[data-c]")) b.classList.toggle("is-on", b.dataset["c"] === hex);
    if (contrastWith) {
      const bg = contrastWith.rgb;
      const over: Rgb = [0, 1, 2].map((i) => Math.round(c.rgb[i]! * alpha + bg[i]! * (1 - alpha))) as unknown as Rgb;
      const r = contrastRatio(over, bg);
      contrastEl.textContent = L.contrast((Math.round(r * 100) / 100).toString(), grade(r, L.fail), rgbToHex(bg));
    }
    if (harmony.length) scheduleHarmony(rgbHex);
  }

  let harmonyFrame = 0;
  let harmonyBase = "";
  /** Repaint the harmonies on the next frame, for the colour of the last call before it (not the first). */
  function scheduleHarmony(base: string): void {
    harmonyBase = base;
    if (harmonyFrame) return;
    harmonyFrame = requestAnimationFrame(() => {
      harmonyFrame = 0;
      const base = harmonyBase;
      const rgb = parseColour(base)!.rgb;
      const wanted = harmony.map((k) => ({ k, colours: HARMONIES[k].map((d) => rgbToHex(turned(rgb, d, tri.h))) }));
      if (harmonyEl.childElementCount !== wanted.length) {
        harmonyEl.innerHTML = wanted.map((w) => `<div class="cp-group" data-k="${w.k}"><div class="cp-group-h">${esc(L.harmonies[w.k])}</div><div class="cp-swatches"></div></div>`).join("");
      }
      wanted.forEach((w, gi) => {
        const wrap = harmonyEl.children[gi]!.querySelector(".cp-swatches")!;
        const all = [base, ...w.colours];
        while (wrap.childElementCount < all.length) {
          const b = document.createElement("button");
          b.type = "button";
          b.className = "cp-swatch";
          wrap.append(b);
        }
        all.forEach((c, i) => {
          const b = wrap.children[i] as HTMLElement;
          b.dataset["c"] = c;
          b.title = b.ariaLabel = c.toUpperCase();
          b.style.background = display(c);
        });
      });
    });
  }

  function renderGroups(): void {
    groupsEl.innerHTML = groups
      .filter((g) => g.colours.length)
      .map(
        (g) => `<div class="cp-group"><div class="cp-group-h">${esc(g.label)}</div><div class="cp-swatches">${g.colours
          .map((c) => swatchHtml(c, display(c.toLowerCase())))
          .join("")}</div></div>`,
      )
      .join("");
  }

  // ---- Changing the colour ---------------------------------------------------------------------------------------------------
  function input(skip?: HTMLElement): void {
    show(skip);
    if (hex !== emitted) {
      emitted = hex;
      options.onInput?.(hex);
    }
  }
  function commit(): void {
    if (hex === committed) return;
    committed = hex;
    options.onChange?.(hex);
  }
  const setTriple = (t: Partial<Triple>, skip?: HTMLElement): void => {
    tri = { h: clamp(t.h ?? tri.h, 0, 360), s: clamp(t.s ?? tri.s, 0, 1), x: clamp(t.x ?? tri.x, 0, 1) };
    if (tri.h === 360) tri.h = 0;
    input(skip);
  };
  const setAlpha = (a: number, skip?: HTMLElement): void => {
    alpha = clamp(a, 0, 1);
    input(skip);
  };
  function setText(text: string, skip?: HTMLElement): boolean {
    const c = parseColour(text);
    if (!c) return false;
    tri = fromRgb(model, c.rgb[0], c.rgb[1], c.rgb[2], tri.h);
    if (useAlpha && !/^#?[0-9a-f]{3}$|^#?[0-9a-f]{6}$/i.test(text.trim())) alpha = c.alpha;
    input(skip);
    return true;
  }

  // ---- Pointer and key handling ----------------------------------------------------------------------------------------------
  type Mode = "hue" | "area" | "tri" | "disc" | "turn" | "spin";
  let mode: Mode | null = null;
  let activeArea: HTMLElement = area;
  /** A point of the event in the picker's own px (it may be shown scaled), from the top left of `el`. */
  const localOf = (e: { clientX: number; clientY: number }, el: HTMLElement): [number, number] => {
    const r = el.getBoundingClientRect(), k = size / r.width;
    return [(e.clientX - r.left) * k, (e.clientY - r.top) * k];
  };
  /** Where in the wheel's square a point is (0 to 1 each way), the square being turned with the shape. */
  const inSquare = (p: [number, number]): [number, number] => {
    const side = boxSide(), off = (size - side) / 2, [x, y] = turnedBy(p, -turn.shape);
    return [(x - off) / side, (y - off) / side];
  };
  // Turning (the shape, or the hues): the angle the drag started at and the turn then.
  let grab = { a0: 0, t0: 0 };
  const angleOf = (p: [number, number]): number => (Math.atan2(p[1] - size / 2, p[0] - size / 2) * 180) / Math.PI;
  const setTurn = (shape: number, hue: number, notify: boolean): void => {
    turn.shape = ((shape % 360) + 360) % 360;
    turn.hue = ((hue % 360) + 360) % 360;
    boxKey = "";
    place();
    scheduleBox();
    show();
    paintDiscLimit();
    if (notify) options.onTurn?.({ ...turn });
  };
  const apply = (e: PointerEvent): void => {
    if (mode === "turn" || mode === "spin") {
      const p = localOf(e, mode === "spin" && view === "circle" ? disc : wheel);
      let t = grab.t0 + angleOf(p) - grab.a0;
      if (e.shiftKey) t = Math.round(t / TURN_SNAP) * TURN_SNAP;
      if (mode === "turn") setTurn(t, turn.hue, false);
      else setTurn(turn.shape, t, false);
    } else if (mode === "hue") {
      const r = wheel.getBoundingClientRect();
      const dx = e.clientX - (r.left + r.width / 2);
      const dy = e.clientY - (r.top + r.height / 2);
      setTriple({ h: hueFrom(dx, dy) });
    } else if (mode === "tri") {
      const r = wheel.getBoundingClientRect(), k = size / r.width; // (the picker may be shown scaled)
      const t = triOf((e.clientX - r.left) * k, (e.clientY - r.top) * k);
      setTriple({ s: t.s, x: t.x });
    } else if (mode === "disc") {
      const r = disc.getBoundingClientRect();
      const dx = e.clientX - (r.left + r.width / 2), dy = e.clientY - (r.top + r.height / 2);
      let out = Math.min(1, Math.hypot(dx, dy) / (r.width / 2)), hx = dx, hy = dy;
      // (a limit on the disc: the pick follows the pointer anywhere, held to the nearest place the limit allows, so a drag outside it slides
      // along its edge rather than stopping)
      if (discLimit) {
        const d = Math.hypot(dx, dy) || 1, near = nearestAllowed(discLimit, (dx / d) * out, (dy / d) * out, (-turn.hue * Math.PI) / 180);
        if (!near) return;
        [hx, hy] = near;
        out = Math.min(1, Math.hypot(hx, hy));
      }
      setTriple(axisNow() === 2 ? { h: hueFrom(hx, hy), s: out } : { h: hueFrom(hx, hy), x: out });
    } else if (mode === "area" && activeArea === area) {
      const [u, v] = inSquare(localOf(e, wheel));
      setTriple(svOf(clamp(u, 0, 1), 1 - clamp(v, 0, 1)));
    } else if (mode === "area") {
      const a = activeArea.getBoundingClientRect();
      setTriple(onShape(clamp((e.clientX - a.left) / a.width, 0, 1), clamp(1 - (e.clientY - a.top) / a.height, 0, 1)));
    }
  };
  /** The plane's two shares (across, up) as the channels they set. */
  const onShape = (u: number, v: number): Partial<Triple> => {
    if (axisNow() === 0) return svOf(clamp(u, 0, 1), clamp(v, 0, 1));
    const [a, b] = freeOf(axisNow()), t: Partial<Triple> = {};
    for (const [k, val] of [[a, u], [b, v]] as const) {
      if (k === 0) t.h = clamp(val, 0, 1) * 360;
      else if (k === 1) t.s = clamp(val, 0, 1);
      else t.x = clamp(val, 0, 1);
    }
    return t;
  };
  /** What a press at `p` (picker px) on the wheel does: pick a hue on the ring (Ctrl: turn the hues), a colour in the shape, or turn the shape round it. */
  const wheelModeAt = (p: [number, number], ctrl: boolean): Mode => {
    // The ring is the outer 10%; the grab zone reaches into the gap, so a thin ring is easy to hit.
    if (Math.hypot(p[0] - size / 2, p[1] - size / 2) >= innerR()) return ctrl ? "spin" : "hue";
    if (view === "triangle") return triOf(p[0], p[1]).inside ? "tri" : "turn";
    const [u, v] = inSquare(p);
    return u >= 0 && u <= 1 && v >= 0 && v <= 1 ? "area" : "turn";
  };
  const startTurn = (e: PointerEvent, el: HTMLElement): void => {
    grab = { a0: angleOf(localOf(e, el)), t0: mode === "turn" ? turn.shape : turn.hue };
    el.setPointerCapture(e.pointerId);
    e.preventDefault();
  };
  // view-state: (a chooser's own control: what it picks goes to the command of what opened it)
  wheel.addEventListener("pointerdown", (e) => {
    if (e.button !== 0 || (e.target as HTMLElement).closest("[data-turn-reset]")) return;
    mode = wheelModeAt(localOf(e, wheel), e.ctrlKey || e.metaKey);
    if (mode === "turn" || mode === "spin") return startTurn(e, wheel);
    if (mode === "tri") {
      wheel.setPointerCapture(e.pointerId);
      e.preventDefault();
      return apply(e);
    }
    activeArea = area;
    wheel.setPointerCapture(e.pointerId);
    (mode === "hue" ? hueEl : area).focus({ preventScroll: true });
    e.preventDefault();
    apply(e);
  });
  // view-state: (a chooser's own control: what it picks goes to the command of what opened it)
  plane.addEventListener("pointerdown", (e) => {
    if (e.button !== 0) return;
    mode = "area";
    activeArea = planeArea;
    plane.setPointerCapture(e.pointerId);
    planeArea.focus({ preventScroll: true });
    e.preventDefault();
    apply(e);
  });
  // view-state: (a chooser's own control: what it picks goes to the command of what opened it)
  disc.addEventListener("pointerdown", (e) => {
    if (e.button !== 0 || (e.target as HTMLElement).closest("[data-turn-reset]")) return;
    // (Ctrl: the disc's hues turn round it; the disc is its hues, so that is its turn)
    if (e.ctrlKey || e.metaKey) {
      mode = "spin";
      return startTurn(e, disc);
    }
    mode = "disc";
    disc.setPointerCapture(e.pointerId);
    e.preventDefault();
    apply(e);
  });
  for (const el of [wheel, plane, disc]) {
    el.addEventListener("pointermove", (e) => {
      if (mode) apply(e);
    });
    const end = (): void => {
      if (!mode) return;
      const was = mode;
      mode = null;
      if (was === "turn" || was === "spin") options.onTurn?.({ ...turn });
      else commit();
    };
    // (the pointer says what a press there does: a hand round the shape, where it turns)
    // view-state: (only the pointer's look)
    el.addEventListener("pointermove", (e) => {
      if (mode || el !== wheel) return;
      wheel.style.cursor = wheelModeAt(localOf(e, wheel), e.ctrlKey || e.metaKey) === "turn" || e.ctrlKey || e.metaKey ? "grab" : "";
    });
    // A double-click where a drag turns sets that turn back (round the shape: the shape; Ctrl on the ring or the disc: the hues).
    // view-state: (a chooser's own control: what it picks goes to the command of what opened it)
    el.addEventListener("dblclick", (e) => {
      if (el === plane) return;
      const ctrl = e.ctrlKey || e.metaKey;
      const m = el === disc ? (ctrl ? "spin" : null) : wheelModeAt(localOf(e, wheel), ctrl);
      if (m === "turn" && turn.shape) setTurn(0, turn.hue, true);
      else if (m === "spin" && turn.hue) setTurn(turn.shape, 0, true);
    });
    // view-state: (a chooser's own control: what it picks goes to the command of what opened it)
    el.addEventListener("pointerup", end);
    // view-state: (a chooser's own control: what it picks goes to the command of what opened it)
    el.addEventListener("pointercancel", end);
  }

  const step = (e: KeyboardEvent, unit: number): number => (e.shiftKey ? unit * 10 : e.altKey ? unit / 10 : unit);
  // view-state: (a chooser's own control: what it picks goes to the command of what opened it)
  hueEl.addEventListener("keydown", (e) => {
    const dir = e.key === "ArrowRight" || e.key === "ArrowUp" ? 1 : e.key === "ArrowLeft" || e.key === "ArrowDown" ? -1 : e.key === "PageUp" ? 15 : e.key === "PageDown" ? -15 : 0;
    if (!dir) return;
    e.preventDefault();
    setTriple({ h: (tri.h + dir * (Math.abs(dir) === 15 ? 1 : step(e, 1)) + 360) % 360 });
    commit();
  });
  for (const el of [area, planeArea]) {
    // view-state: (a chooser's own control: what it picks goes to the command of what opened it)
    el.addEventListener("keydown", (e) => {
      const dx = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
      const dy = e.key === "ArrowUp" ? 1 : e.key === "ArrowDown" ? -1 : 0;
      if (!dx && !dy) return;
      e.preventDefault();
      const u = step(e, 0.01);
      if (el === area) setTriple({ s: effS() + dx * u, x: tri.x + dy * u });
      else {
        const vals = [tri.h / 360, effS(), tri.x], [a, b] = freeOf(axisNow());
        setTriple(onShape(vals[a]! + dx * u, vals[b]! + dy * u));
      }
      commit();
    });
  }

  sliders.forEach((s, i) => {
    // view-state: (a chooser's own control: what it picks goes to the command of what opened it)
    s.addEventListener("input", () => setTriple(i === 0 ? { h: Number(s.value) } : i === 1 ? { s: Number(s.value) / cScale() } : { x: Number(s.value) / 100 }));
    // view-state: (a chooser's own control: what it picks goes to the command of what opened it)
    s.addEventListener("change", commit);
  });
  [rowNums, stripNums].forEach((set) =>
    set.forEach((n, i) => {
      // view-state: (a chooser's own control: what it picks goes to the command of what opened it)
      n.addEventListener("input", () => {
        const v = Number(n.value);
        if (n.value === "" || !Number.isFinite(v)) return;
        setTriple(i === 0 ? { h: v % 360 } : i === 1 ? { s: v / cScale() } : { x: v / 100 }, n);
      });
      // view-state: (a chooser's own control: what it picks goes to the command of what opened it)
      n.addEventListener("change", () => {
        show();
        commit();
      });
      // view-state: (a chooser's own control: what it picks goes to the command of what opened it)
      n.addEventListener("blur", () => show());
    }),
  );
  // view-state: (a chooser's own control: what it picks goes to the command of what opened it)
  alphaSlider.addEventListener("input", () => setAlpha(Number(alphaSlider.value) / 100));
  // view-state: (a chooser's own control: what it picks goes to the command of what opened it)
  alphaSlider.addEventListener("change", commit);
  // view-state: (a chooser's own control: what it picks goes to the command of what opened it)
  alphaNum.addEventListener("input", () => {
    if (alphaNum.value !== "" && Number.isFinite(Number(alphaNum.value))) setAlpha(Number(alphaNum.value) / 100, alphaNum);
  });
  // view-state: (a chooser's own control: what it picks goes to the command of what opened it)
  alphaNum.addEventListener("change", () => {
    show();
    commit();
  });

  // view-state: (a chooser's own control: what it picks goes to the command of what opened it)
  hexInput.addEventListener("input", () => {
    const v = hexInput.value.trim();
    if (v && parseColour(format === "hex" && /^[0-9a-f]+$/i.test(v) ? `#${v}` : v)) setText(v, hexInput);
  });
  // The # is in front of the field, not in it: a copy of the whole value takes it along, a paste leaves it out.
  const whole = (): boolean => hexInput.selectionStart === 0 && hexInput.selectionEnd === hexInput.value.length && /^[0-9a-f]+$/i.test(hexInput.value);
  for (const kind of ["copy", "cut"] as const)
    // view-state: (a chooser's own control: what it picks goes to the command of what opened it)
    hexInput.addEventListener(kind, (e) => {
      if (format !== "hex" || !whole()) return;
      e.clipboardData?.setData("text/plain", `#${hexInput.value.toUpperCase()}`);
      e.preventDefault();
      if (kind === "cut") {
        hexInput.value = "";
        hexInput.dispatchEvent(new Event("input"));
      }
    });
  // view-state: (a chooser's own control: what it picks goes to the command of what opened it)
  hexInput.addEventListener("paste", (e) => {
    const text = (e.clipboardData?.getData("text/plain") ?? "").trim();
    if (format !== "hex" || !/^#[0-9a-f]{3,8}$/i.test(text)) return;
    e.preventDefault();
    hexInput.setRangeText(text.slice(1).toUpperCase(), hexInput.selectionStart ?? 0, hexInput.selectionEnd ?? 0, "end");
    hexInput.dispatchEvent(new Event("input"));
  });
  // view-state: (a chooser's own control: what it picks goes to the command of what opened it)
  hexInput.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      if (setText(hexInput.value)) commit();
      else show();
    }
  });
  // view-state: (a chooser's own control: what it picks goes to the command of what opened it)
  hexInput.addEventListener("blur", () => {
    if (!setText(hexInput.value)) show();
    else commit();
  });
  const syncFormat = (): void => {
    formatSel.value = format;
    root.dataset["format"] = format;
    hash.hidden = format !== "hex";
    hexInput.classList.toggle("is-long", format !== "hex");
  };
  // view-state: (a chooser's own control: what it picks goes to the command of what opened it)
  formatSel.addEventListener("change", () => {
    format = formatSel.value as TextFormat;
    syncFormat();
    show();
    options.onFormat?.(format);
  });

  // view-state: (a chooser's own control: what it picks goes to the command of what opened it)
  beforeBtn.addEventListener("click", () => {
    if (setText(original)) commit();
  });
  const pickSwatch = (e: Event): void => {
    const b = (e.target as HTMLElement).closest<HTMLElement>("[data-c]");
    if (b && setText(b.dataset["c"]!)) commit();
  };
  // A swatch is copied (as #RRGGBB) by a long press, a right click or Ctrl/Cmd+C, and is not chosen.
  for (const area of [groupsEl, harmonyEl]) copySwatches(area, options.onCopy);
  // view-state: (a chooser's own control: what it picks goes to the command of what opened it)
  groupsEl.addEventListener("click", pickSwatch);
  // view-state: (a chooser's own control: what it picks goes to the command of what opened it)
  harmonyEl.addEventListener("click", pickSwatch);
  // view-state: (a chooser's own control: what it picks goes to the command of what opened it)
  root.querySelector("[data-eye]")?.addEventListener("click", async () => {
    try {
      const was = hex, mix = (c: Rgba): string => blendSample(was.slice(0, 7), c, sampler.blend);
      const c = await pickFromPicture(options.screen ? await options.screen() : pagePicture(), root, { radius: sampler.radius, ...(options.sample ? { sample: options.sample } : {}), show: mix });
      if (!c || destroyed || c[3] === 0) return;
      const got = mix(c);
      options.onSample?.(got);
      if (sampler.update && setText(got)) commit();
    } catch {
      // (no picture to pick from: nothing is chosen)
    }
  });

  // The settings: the eyedropper's (as the original's colour sampler), then the host's own rows.
  let sampler: SamplerSettings = { ...SAMPLER_DEFAULTS, ...options.sampler };
  const settingsEl = q<HTMLElement>("[data-settings]"), settingsBtn = q<HTMLButtonElement>("[data-settings-toggle]");
  /** The settings as groups of rows, for a host that draws them (`settingsUi`). */
  const settingGroups = (): PickerSettingGroup[] => {
    const groups: PickerSettingGroup[] = [], first: PickerSetting[] = [], k = axisNow(), names = L.channels[model];
    if (view === "circle" || view === "plane") {
      const ks = view === "circle" ? [2, 1] : [0, 1, 2];
      first.push({ key: "axis", name: L.axis, type: "choice", value: String(k), def: String(ks[0]), choices: ks.map((i) => [String(i), names[i]!] as const), onChange: (v) => setAxis(Number(v) as Axis, true) });
    }
    if (hueSquare()) {
      const off = !(model === "okhsv" || model === "hsv");
      first.push({ key: "square", name: L.square, ...(off ? { off: L.squareOff } : {}), type: "choice", value: square, def: "sv", choices: (["sv", "tints"] as const).map((q) => [q, L.squares[q]] as const), onChange: (v) => {
        square = v === "tints" ? "tints" : "sv";
        boxKey = "";
        show();
        options.onSquare?.(square);
      } });
    }
    if (first.length) groups.push({ title: L.settings, rows: first });
    const setSampler = (key: "radius" | "blend" | "update", v: number | string | boolean): void => {
      sampler = { ...sampler, [key]: key === "update" ? v === true : clamp(Math.round(Number(v) || 0), key === "radius" ? 1 : 0, key === "radius" ? 900 : 100) };
      options.onSampler?.(sampler);
    };
    const hostRows = (options.settings ?? []).map((r, i): PickerSetting => r.type === "switch"
      ? { key: `host${i}`, name: r.name, ...(r.hint ? { hint: r.hint } : {}), type: "switch", value: r.value, def: typeof r.def === "boolean" ? r.def : r.value, onChange: (v) => r.onChange(v === true) }
      : { key: `host${i}`, name: r.name, ...(r.hint ? { hint: r.hint } : {}), type: "choice", value: r.value, def: typeof r.def === "string" ? r.def : r.value, choices: r.choices, onChange: (v) => r.onChange(String(v)) });
    if (eye) groups.push({ title: L.sampler, rows: [
      { key: "radius", name: L.radius, type: "number", value: sampler.radius, def: SAMPLER_DEFAULTS.radius, min: 1, max: 900, step: 1, slider: false, onChange: (v) => setSampler("radius", v) },
      { key: "blend", name: L.blend, type: "number", value: sampler.blend, def: SAMPLER_DEFAULTS.blend, min: 0, max: 100, step: 1, slider: true, onChange: (v) => setSampler("blend", v) },
      { key: "update", name: L.update, type: "switch", value: sampler.update, def: SAMPLER_DEFAULTS.update, onChange: (v) => setSampler("update", v) },
      ...hostRows,
    ] });
    else if (hostRows.length) groups.push({ title: L.settings, rows: hostRows });
    return groups;
  };
  const drawSettings = (): void => {
    if (options.settingsUi) {
      const groups = settingGroups();
      options.settingsUi(settingsEl, groups);
      settingsBtn.hidden = !groups.length;
      return;
    }
    const host = (options.settings ?? []).map((r, i) => {
      const name = `<span class="cp-set-name"${r.hint ? ` title="${esc(r.hint)}"` : ""}>${esc(r.name)}</span>`;
      return r.type === "switch"
        ? `<label class="cp-opt-row">${name}<input type="checkbox" data-set-host="${i}"${r.value ? " checked" : ""}></label>`
        : `<label class="cp-opt-row">${name}<select class="cp-select" data-set-host="${i}">${r.choices.map(([v, l]) => `<option value="${esc(v)}"${v === r.value ? " selected" : ""}>${esc(l)}</option>`).join("")}</select></label>`;
    });
    const k = axisNow(), names = L.channels[model];
    const axisRow = view === "circle" || view === "plane"
      ? `<label class="cp-opt-row"><span class="cp-set-name">${esc(L.axis)}</span><select class="cp-select" data-set="axis">${(view === "circle" ? [2, 1] : [0, 1, 2]).map((i) => `<option value="${i}"${i === k ? " selected" : ""}>${esc(names[i]!)}</option>`).join("")}</select></label>`
      : "";
    const off = !(model === "okhsv" || model === "hsv");
    const squareRow = hueSquare()
      ? `<label class="cp-opt-row"${off ? ` title="${esc(L.squareOff)}"` : ""}><span class="cp-set-name">${esc(L.square)}</span><select class="cp-select" data-set="square"${off ? " disabled" : ""}>${(["sv", "tints"] as const).map((q) => `<option value="${q}"${q === square ? " selected" : ""}>${esc(L.squares[q])}</option>`).join("")}</select></label>`
      : "";
    settingsEl.innerHTML = `${axisRow}${squareRow}${eye ? `<p class="cp-set-head">${esc(L.sampler)}</p>
      <label class="cp-opt-row"><span class="cp-set-name">${esc(L.radius)}</span><input type="number" class="cp-num" data-set="radius" min="1" max="900" step="1" value="${sampler.radius}"></label>
      <div class="cp-opt-row cp-field"><span class="cp-set-name">${esc(L.blend)}</span><input type="range" class="cp-slider" data-set="blend" min="0" max="100" step="1" value="${sampler.blend}" aria-label="${esc(L.blend)}"><input type="number" class="cp-num" data-set="blend" min="0" max="100" step="1" value="${sampler.blend}" aria-label="${esc(L.blend)}"></div>
      <label class="cp-opt-row"><span class="cp-set-name">${esc(L.update)}</span><input type="checkbox" data-set="update"${sampler.update ? " checked" : ""}></label>` : ""}${host.join("")}`;
    settingsBtn.hidden = !settingsEl.innerHTML.trim();
  };
  drawSettings();
  // view-state: (the settings' fold: only what is shown)
  settingsBtn.addEventListener("click", () => {
    settingsEl.hidden = !settingsEl.hidden;
    settingsBtn.setAttribute("aria-expanded", String(!settingsEl.hidden));
    // (open, the settings take the picker's place, so a small panel shows them whole)
    if (settingsEl.hidden) delete root.dataset["showSettings"];
    else root.dataset["showSettings"] = "";
  });
  // view-state: (a chooser's own settings: what they set goes to onSampler and the host's rows)
  settingsEl.addEventListener("input", (e) => {
    const t = e.target as HTMLInputElement | HTMLSelectElement, k = t.dataset["set"], h = t.dataset["setHost"];
    if (k === "axis") return setAxis(Number(t.value) as Axis, true);
    if (k === "square") {
      square = t.value === "tints" ? "tints" : "sv";
      boxKey = "";
      show();
      return options.onSquare?.(square);
    }
    if (k === "radius" || k === "blend") {
      const v = clamp(Math.round(Number(t.value) || 0), k === "radius" ? 1 : 0, k === "radius" ? 900 : 100);
      sampler = { ...sampler, [k]: v };
      for (const o of settingsEl.querySelectorAll<HTMLInputElement>(`[data-set="${k}"]`)) if (o !== t) o.value = String(v);
      options.onSampler?.(sampler);
    } else if (k === "update") {
      sampler = { ...sampler, update: (t as HTMLInputElement).checked };
      options.onSampler?.(sampler);
    } else if (h !== undefined) {
      const r = options.settings?.[Number(h)];
      if (r?.type === "switch") r.onChange((t as HTMLInputElement).checked);
      else if (r?.type === "choice") r.onChange(t.value);
    }
  });

  const setModel = (m: Model, notify = false): void => {
    if (m === model) return;
    tri = convert(model, m, tri);
    model = m;
    boxKey = "";
    paintRing();
    showModel();
    drawSettings();
    show();
    if (notify) options.onModel?.(m);
  };
  const setSliders = (on: boolean, notify = false): void => {
    if (on === withSliders) return;
    withSliders = on;
    if (on) root.dataset["sliders"] = "";
    else delete root.dataset["sliders"];
    slidersBtn.setAttribute("aria-pressed", String(on));
    show();
    if (notify) options.onSliders?.(on);
  };
  const setAxis = (k: Axis, notify = false): void => {
    if (k === axisNow()) return;
    axis = k;
    root.dataset["axis"] = String(axisNow());
    boxKey = "";
    show();
    if (notify) options.onAxis?.(k);
  };
  const setView = (v: View, notify = false): void => {
    if (v === "mixer" && views.includes("wheel")) {
      setSliders(true, notify);
      v = "wheel";
    }
    if (v === view || !views.includes(v)) return;
    view = v;
    root.dataset["view"] = v;
    root.dataset["axis"] = String(axisNow());
    viewSel.value = v;
    syncResets();
    boxKey = "";
    drawSettings();
    show();
    if (notify) options.onView?.(v);
  };
  // view-state: (a chooser's own control: what it picks goes to the command of what opened it)
  viewSel.addEventListener("change", () => setView(viewSel.value as View, true));
  // view-state: (a chooser's own control: what it picks goes to the command of what opened it)
  modelSel.addEventListener("change", () => setModel(modelSel.value as Model, true));
  // view-state: (a chooser's own control: what it picks goes to the command of what opened it)
  root.addEventListener("click", (e) => {
    const t = e.target as HTMLElement;
    if (t.closest("[data-sliders-toggle]")) setSliders(!withSliders, true);
    if (t.closest("[data-turn-reset]")) setTurn(0, 0, true);
  });
  if (options.tools) {
    // (the tool buttons where the host asked: their own clicks, as they are no longer in the picker)
    const tools = root.querySelector<HTMLElement>(".cp-tools")!;
    options.tools.append(tools);
    // (the button that turns the square back goes with them, first, out of the way of the ring: one for every view that turns)
    const back = resets[0]!;
    for (const b of resets.splice(1)) b.remove();
    back.classList.replace("cp-turn-reset", "cp-tool");
    tools.prepend(back);
    if (options.toolClass) for (const b of tools.querySelectorAll<HTMLElement>(".cp-tool")) b.className = options.toolClass;
    // view-state: (turning back what was turned: how the picker is shown, its choice goes to onTurn like the one in the ring)
    back.addEventListener("click", () => setTurn(0, 0, true));
    syncResets();
    // view-state: (the sliders' switch: what is shown in the picker; its choice goes to onSliders like the one in the bar)
    slidersBtn.addEventListener("click", () => setSliders(!withSliders, true));
  }
  // (after the tools: they leave the row first, wherever they go)
  if (options.bar) {
    // (the lists where the host asked, the bar gone from above the ring: their own listeners go with them)
    const row = root.querySelector<HTMLElement>(".cp-bar-row")!;
    row.classList.add("cp-bar-out");
    options.bar.append(row);
    root.querySelector(".cp-bar")?.remove();
  }

  // Unique ids so a slider's label can name it.
  const uid = `cp${Math.random().toString(36).slice(2, 8)}`;
  // (a name is for the number, so dragging the number scrubs it (scrub.ts); the slider is named by the label too)
  const alphaLabel = q<HTMLLabelElement>("[data-alpha-label]");
  rowNums.forEach((n, i) => {
    n.id = `${uid}-n${i}`;
    labels[i]!.htmlFor = n.id;
    labels[i]!.id = `${uid}-l${i}`;
    sliders[i]!.setAttribute("aria-labelledby", labels[i]!.id);
  });
  alphaNum.id = `${uid}-an`;
  alphaLabel.htmlFor = alphaNum.id;


  place();
  renderGroups();
  syncFormat();
  viewSel.value = view;
  showModel();
  show();
  emitted = committed = hex;

  const resize = (px: number, least: number): void => {
    const n = Math.max(least, Math.round(px));
    if (n === size || !Number.isFinite(n)) return;
    size = n;
    root.style.setProperty("--cp-size", `${size}px`);
    place();
    boxKey = "";
    show();
    paintDiscLimit();
  };
  // ---- fit: the box's room decides the ring's size and whether the other parts are under it or beside it
  let fitBox: HTMLElement | null = null, fitSeen: ResizeObserver | null = null;
  // (the layouts tried at this size of the box: one tried before coming back means its parts keep changing each other's room, a wrapped
  // row making the ring smaller and back, so the smaller of them is kept until the box itself is sized again; never laid out non-stop)
  let fitKey = "", fitTried: Array<{ flow: string; px: number; tall: number }> = [], fitSettled = false;
  const fitNow = (): void => {
    const box = fitBox ?? (typeof options.fit === "function" ? options.fit() : options.fit) ?? null;
    if (!box || !root.isConnected) return;
    if (box !== fitBox) { fitBox = box; fitSeen?.observe(box); }
    const ring = [...root.children].find((k): k is HTMLElement => k instanceof HTMLElement && /\bcp-(wheel|disc|plane)\b/.test(k.className) && k.offsetWidth > 0);
    // (a layout with no ring, as the sliders: its parts under each other)
    if (!ring) return void (root.dataset["flow"] = "column");
    const cs = getComputedStyle(box), gap = parseFloat(getComputedStyle(root).rowGap) || 0;
    // (never wider than the place it is put in: something beside it in the box, as a strip of colours, keeps its room)
    const within = root.parentElement && root.parentElement !== box ? root.parentElement.clientWidth || Infinity : Infinity;
    // (less the picker's own padding: the ring and its parts sit inside it)
    const rs = getComputedStyle(root), padX = (parseFloat(rs.paddingLeft) || 0) + (parseFloat(rs.paddingRight) || 0);
    const w = Math.min(within, box.clientWidth - (parseFloat(cs.paddingLeft) || 0) - (parseFloat(cs.paddingRight) || 0)) - padX;
    const h = box.clientHeight - (parseFloat(cs.paddingTop) || 0) - (parseFloat(cs.paddingBottom) || 0) - (parseFloat(rs.paddingTop) || 0) - (parseFloat(rs.paddingBottom) || 0);
    if (w <= 0 || h <= 0) return;
    // (the layouts tried are this shape's at this size: another shape (the disc, its slider under it) has other parts, so coming back to the
    // wheel never keeps the size the disc settled on)
    // (what else the box holds above or under the picker: from the picker up to the box, each part beside its way that shares its columns,
    // with the gap after it; a part at its side, as a standing strip of colours, takes none of its height. Measured from the parts: the
    // picker's own place may be given a fixed height, so its height or a scroll height cannot say how much room is left)
    let others = 0;
    for (let node: HTMLElement = root; node !== box && node.parentElement; node = node.parentElement) {
      const parent = node.parentElement, at = node.getBoundingClientRect(), pg = parseFloat(getComputedStyle(parent).rowGap) || 0;
      for (const sib of parent.children) {
        // (each part around it watched too: a strip of colours that appears or grows later, its colours filled in a moment after, makes the
        // ring fit again, so the box never has to scroll)
        if (sib !== node && sib instanceof HTMLElement) fitSeen?.observe(sib);
        if (sib === node || !(sib instanceof HTMLElement) || !sib.offsetHeight) continue;
        const r = sib.getBoundingClientRect();
        if (r.left < at.right - 1 && r.right > at.left + 1) others += r.height + pg;
      }
    }
    // (the room it had last time is part of the shape: what is around it changing is a new size to fit)
    const key = `${Math.round(w)}x${Math.round(h)}|${Math.round(others)}|${ring.className}|${[...root.children].filter((k) => k instanceof HTMLElement && k.offsetHeight > 0).length}`;
    if (key !== fitKey) (fitKey = key), (fitTried = []), (fitSettled = false);
    if (fitSettled) return;
    const room = h - others;
    const parts = [...root.children].filter((k): k is HTMLElement => k !== ring && k instanceof HTMLElement && k.offsetHeight > 0);
    const isPlane = /\bcp-plane\b/.test(ring.className);
    const tall = isPlane ? 1 : ring.offsetHeight / ring.offsetWidth || 1, under = parts.reduce((a, k) => a + k.offsetHeight + gap, 0);
    // (beside: the bar across the top, the ring under it, the other parts in a column of at least SIDE_FIT at its right; whichever way
    // gives the larger ring is taken, so a short or a wide panel puts them beside it, a narrow or a tall one under it)
    // (the rows across the top, over the ring and its column: the bar and the settings, when they are the picker's own)
    const barH = [...root.children].reduce((a, k) => (k instanceof HTMLElement && /\bcp-(bar|settings)\b/.test(k.className) && k.offsetHeight ? a + k.offsetHeight + (parseFloat(getComputedStyle(k).marginBottom) || gap) : a), 0);
    const col = Math.min(w, (room - under) / tall);
    // (across, the gap between the ring and its column is the column gap: the row gap may be none when they stand beside each other)
    const across = parseFloat(getComputedStyle(root).columnGap) || gap;
    const row = Math.min(w - SIDE_FIT - across, (room - barH) / tall);
    // (beside only where the ring is at least its smallest there: else under each other, the panel scrolling what does not fit)
    const beside = row > col && row >= FIT_MIN;
    // (the plane is no square: the whole width left by the column beside it, or the panel's; the height left by the bar, or by the parts)
    let pick = isPlane
      ? { flow: beside ? "row" : "column", px: Math.max(FIT_MIN, Math.floor(beside ? w - SIDE_FIT - across : w)), tall: Math.max(FIT_MIN, Math.floor(beside ? room - barH : room - under)) }
      : { flow: beside ? "row" : "column", px: Math.max(FIT_MIN, Math.floor(beside ? row : col)), tall: 0 };
    const same = (a: typeof pick, b: typeof pick): boolean => a.flow === b.flow && a.px === b.px && a.tall === b.tall;
    const last = fitTried[fitTried.length - 1];
    if (last && same(last, pick)) return;
    if (fitTried.some((t) => same(t, pick))) {
      pick = fitTried.reduce((a, t) => (t.px * Math.max(1, t.tall) < a.px * Math.max(1, a.tall) ? t : a));
      fitSettled = true;
    } else fitTried.push(pick);
    root.dataset["flow"] = pick.flow;
    if (pick.tall !== planeTall) {
      planeTall = pick.tall;
      if (pick.px === size) { place(); boxKey = ""; show(); }
    }
    resize(pick.px, FIT_MIN);
  };
  if (options.fit) {
    root.dataset["fit"] = "";
    fitSeen = new ResizeObserver(() => fitNow());
    fitSeen.observe(root);
  }

  paintDiscLimit();
  const api: ColourPicker = {
    el: root,
    setSampler(s) {
      sampler = { ...sampler, ...s };
      drawSettings();
    },
    setSettings(rows) {
      options.settings = rows;
      drawSettings();
    },
    get value() {
      return hex;
    },
    setValue(text, asOriginal = false) {
      const c = parseColour(text);
      if (!c) return;
      const next = colourToHex({ rgb: c.rgb, alpha: useAlpha ? c.alpha : 1 });
      if (asOriginal) original = next;
      if (next !== hex) {
        tri = fromRgb(model, c.rgb[0], c.rgb[1], c.rgb[2], tri.h);
        alpha = useAlpha ? c.alpha : 1;
        emitted = next;
      }
      committed = next;
      show();
    },
    setModel: (m) => setModel(m),
    setView: (v) => setView(v),
    setSliders: (on) => setSliders(on),
    setFormat(f) {
      format = f;
      syncFormat();
      show();
    },
    setGroups(g) {
      groups = g;
      renderGroups();
      show();
    },
    setSize: (px) => resize(px, MIN_SIZE),
    setDiscLimit(limit) {
      discLimit = limit;
      paintDiscLimit();
    },
    destroy() {
      if (destroyed) return;
      destroyed = true;
      fitSeen?.disconnect();
      if (boxFrame) cancelAnimationFrame(boxFrame);
      if (harmonyFrame) cancelAnimationFrame(harmonyFrame);
      root.remove();
    },
  };
  return api;
}

export { MODELS, TEXT_FORMATS, type Model, type TextFormat, type Harmony } from "./colour";
