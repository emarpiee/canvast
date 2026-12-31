/**
 * Quick keys: the pies, the keys that cycle through values, the keys that change a value while the pointer moves (trackers), the keys
 * that switch something on while held, the previews, the rotation dial, and the panels that open under the pointer. Every one is held on
 * a key the person chooses (Settings > Shortcuts), works while the key is down, and acts when it comes up.
 *
 * A pie opens under the pointer while its key is held: moving toward a value lights its part of the ring, and letting go of the key picks
 * it; in the middle (the dead zone) letting go does what the pie is set to (nothing, the top value, or the value picked before). Its
 * settings button (bottom right) turns on edit mode: the pie stays, its values can be dragged around, out (removed) or in from the list
 * beside it, and the tick in the middle keeps the changes. The person can make pies of their own from any pie.
 *
 * It owns no state of the painting: what it reads and changes goes through `QuickHost`. What it keeps (the pies as edited) goes to the
 * host as one JSON (the workspace's setting).
 */

import { tagLabel } from "./brushes";
import type { PaintSetting, SettingRowsOptions } from "./tool-options";

export type PieKind = "brush" | "tool" | "blend" | "layerBlend" | "action" | "colour" | "opacity" | "size" | "flow" | "layerOpacity" | "layerMode" | "layer" | "zoom" | "rotation" | "brushAngle";
/** The kinds of pie, by name, for a new one (each its own catalogue of values, as the original plugin's controllers). */
export const PIE_KINDS: ReadonlyArray<[PieKind, string]> = [["brush", "Brush presets"], ["tool", "Tools"], ["blend", "Blending modes"], ["layerBlend", "New layer with blending"], ["action", "Actions"], ["colour", "Colours"], ["opacity", "Opacity"], ["size", "Brush size"], ["flow", "Brush flow"], ["layerOpacity", "Layer opacity"], ["layerMode", "Layer blending"], ["layer", "Active layer"], ["zoom", "Canvas zoom"], ["rotation", "Canvas rotation"], ["brushAngle", "Brush rotation"]];
/** Which layers a layer pie or a layer tracker goes through, as the original's: all, only the shown ones, or those shown or hidden as the active one is. */
export type LayerPick = "all" | "visible" | "current";
export const LAYER_PICKS: ReadonlyArray<[LayerPick, string]> = [["all", "All"], ["visible", "Visible"], ["current", "Current visibility"]];
/** What a held key or a key's step can switch, as the original's toggles (soft proofing and onion skins are not here). */
export type QuickToggle = "eraser" | "alphaLock" | "mirror" | "isolate" | "references" | "assistants" | "previews" | "grid" | "rulers" | "snapAssistants" | "snapGrid";
export const QUICK_TOGGLES: ReadonlyArray<[QuickToggle, string]> = [["eraser", "Eraser"], ["alphaLock", "Preserve alpha"], ["mirror", "Mirror canvas"], ["isolate", "Isolate layer"], ["references", "View reference images"], ["assistants", "View assistants"], ["previews", "View assistant previews"], ["grid", "View grid"], ["rulers", "View ruler"], ["snapAssistants", "Snap to assistants"], ["snapGrid", "Snap to grid"]];
/**
 * What a key of your own does as well, as the original's instructions: a toggle on or off when pressed, or on or off while held; the
 * brush tool where the tool in use cannot paint; one undo when pressed; the active layer, or the layers above it, hidden while held.
 */
export type KeyStep = `${"on" | "off" | "tempOn" | "tempOff"}:${QuickToggle}` | "paintable" | "undo" | "hideActive" | "hideAbove";
/** The kinds of keys of your own, as the original's templates. */
export type KeyType = "held" | "cycle" | "tracker" | "rotation";
export const KEY_TYPES: ReadonlyArray<[KeyType, string, string]> = [
  ["held", "Held key", "On while held; a short press switches it"],
  ["cycle", "Cycling key", "The next value each press; a long press goes back"],
  ["tracker", "Cursor tracker", "A value follows the pointer while held"],
  ["rotation", "Rotation dial", "An angle picked round the pointer"],
];
type Deadzone = "nothing" | "top" | "previous";

export interface Pie {
  id: string;
  name: string;
  kind: PieKind;
  values: string[];
  deadzone: Deadzone;
  /** Its own size and icon size, times the global ones. */
  scale: number;
  iconScale: number;
  /** Its own colours instead of the theme's (`override`): the ring and the lit part; and how opaque it is (the global one when unset). */
  override?: boolean;
  bg?: string;
  active?: string;
  opacity?: number;
  /** How a value's name shows when it has no picture: so many lines (a word each), so many letters, cut with a "." or not. */
  lines: number;
  signs: number;
  dot: boolean;
  /** A brush pie that follows a tag: its values are the brushes with it (their order kept in `values`), none added or taken away. */
  tag?: string;
  /** Its values kept with the painting open, not with the workspace (each painting has its own). */
  local?: boolean;
  /** A pie the person made (it can be renamed and deleted). */
  made?: boolean;
  /** A layer pie's layers. */
  strategy?: LayerPick;
}

/** One value a pie can hold, as it shows. */
export interface QuickItem {
  value: string;
  label: string;
  icon?: string;
  pic?: () => HTMLElement;
  swatch?: string;
  text?: string;
  /** A brush's tags (a tag pie shows the brushes with its tag). */
  tags?: readonly string[];
  /** The group it is listed under in a pie's list (an action's), and more words the list's search finds it by. */
  group?: string;
  words?: string;
}

export type QuickNumber = "size" | "opacity" | "zoom" | "angle" | "brushAngle" | "flow" | "layerOpacity";

export interface QuickHost {
  /** Where the pies and dials are shown (positioned; their places are in its own px). */
  root: HTMLElement;
  icon(name: string): string;
  /** A global setting (pieScale, quickPress, trackerSensitivity…). */
  setting(name: string): unknown;
  catalogue(kind: PieKind): QuickItem[];
  current(kind: PieKind): string;
  pick(kind: PieKind, value: string): void;
  get(n: QuickNumber): number;
  set(n: QuickNumber, v: number, done: boolean): void;
  /** Undo `steps` (redo when negative). */
  undo(steps: number): void;
  /** Every node to scroll through, bottom first (masks and what is in an open group included), as `pick` says, and the active one. */
  layers(pick?: LayerPick): string[];
  activeLayer(): string;
  pickLayer(id: string): void;
  isolate(on: boolean): void;
  flag(f: "eraser" | "alphaLock"): boolean;
  setFlag(f: "eraser" | "alphaLock", on: boolean): void;
  /** A toggle's state, and it switched on or off. */
  toggle(t: QuickToggle): boolean;
  setToggle(t: QuickToggle, on: boolean): void;
  preview(what: "active" | "above", on: boolean): void;
  /** The app's colour popover at `anchor`, showing `value`; `pick` is told each colour chosen. */
  chooseColour(anchor: HTMLElement, name: string, value: string, pick: (hex: string) => void): void;
  /** The values of the pies kept with the painting open (pie id → values), and new ones to keep with it. */
  localValues(): Record<string, string[]>;
  keepLocal(values: Record<string, string[]>): void;
  /**
   * A panel floated at the pointer (the dock's own floating window, or null), placed by `panelTo` (its top left, client px); its window as
   * drawn now (null once the person docked or closed it), a mark on it, put back where it was, and whether it shows in its place.
   */
  panelUnder(id: string): HTMLElement | null;
  panelTo(id: string, left: number, top: number): void;
  panelWindow(id: string): HTMLElement | null;
  panelMark(id: string, pin: string | null): void;
  panelBack(id: string): void;
  panelShown(id: string): boolean;
  stored(): string;
  keep(json: string): void;
  /** The pies the person made changed: their keys are listed again. */
  piesChanged(): void;
  say(text: string): void;
  /** The app's own rows of settings (a pie's preferences and where it is kept). */
  rows(el: HTMLElement, o: SettingRowsOptions): { build(): void; sync(): void };
}

/** The tools that paint with the brush, as the original counts them: picking a brush or a blend mode in another switches to the brush tool. */
const PAINTABLE: ReadonlySet<string> = new Set(["brush", "line", "oval", "dyna", "rectangle", "multibrush", "polyline"]);

/** What a key of your own has besides (a fixed key has none): it was made by the person, its steps, and a layer tracker's layers. */
interface Own { made?: true; steps?: KeyStep[]; strategy?: LayerPick }
/** A quick key that is not a pie: what it is and what it changes. */
export type Fixed = Own & (
  | { id: string; name: string; type: "cycle"; what: PieKind; values: string[]; first: string; tag?: string }
  | { id: string; name: string; type: "tracker"; x?: Axis; y?: Axis; press?: "undo" | "isolate" }
  | { id: string; name: string; type: "temporary"; flag: "eraser" | "alphaLock" | "move" }
  | { id: string; name: string; type: "preview"; what: "active" | "above" }
  | { id: string; name: string; type: "rotation"; what: "angle" | "brushAngle"; ccw: boolean; offset: number; divisions: number }
  | { id: string; name: string; type: "under"; panel: string }
  /** A held key of your own: `high` while held (a toggle on), `low` after (empty: the value before the key). */
  | { id: string; name: string; type: "held"; what: PieKind | "toggle"; toggle?: QuickToggle; high: string; low: string });
/** The kinds a tracker of your own can follow, each as the fixed trackers' axes. */
export const TRACK_KINDS: ReadonlyArray<[Axis["what"], string]> = [["size", "Brush size"], ["opacity", "Opacity"], ["flow", "Brush flow"], ["layerOpacity", "Layer opacity"], ["zoom", "Canvas zoom"], ["angle", "Canvas rotation"], ["brushAngle", "Brush rotation"], ["undo", "Undo stack"], ["layers", "Active layer"]];
const AXES: Record<Axis["what"], Axis> = {
  size: { what: "size", min: 1, max: Infinity, exponent: 2, scale: 2 },
  opacity: { what: "opacity", min: 10, max: 100, scale: 10 },
  flow: { what: "flow", min: 1, max: 100, scale: 10 },
  layerOpacity: { what: "layerOpacity", min: 0, max: 100, scale: 10 },
  zoom: { what: "zoom", min: 0, max: Infinity, exponent: 3, scale: 0.7 },
  angle: { what: "angle", min: -Infinity, max: Infinity, scale: 10 },
  brushAngle: { what: "brushAngle", min: -Infinity, max: Infinity, scale: 10 },
  undo: { what: "undo", min: -Infinity, max: Infinity, deadzone: 100 },
  layers: { what: "layers", min: 0, max: 0 },
};
/** A held key's value after it is let go, as the original's controllers' defaults ("": the value before the key). */
const LOW: Partial<Record<PieKind, string>> = { opacity: "100", flow: "100", layerOpacity: "100", zoom: "100", rotation: "0", brushAngle: "0", blend: "normal", layerMode: "normal", tool: "brush" };
const STEP_RE = /^(?:(?:on|off|tempOn|tempOff):(?:eraser|alphaLock|mirror|isolate|references|assistants|previews|grid|rulers|snapAssistants|snapGrid)|paintable|undo|hideActive|hideAbove)$/;

/** The keys the person made (each kept as the fixed keys are described), checked. */
export function readOwnKeys(raw: string): Fixed[] {
  const out: Fixed[] = [];
  try {
    const list = (JSON.parse(raw || "{}") as { keys?: unknown }).keys;
    if (!Array.isArray(list)) return out;
    const kinds = new Set(PIE_KINDS.map(([k]) => k)), toggles = new Set(QUICK_TOGGLES.map(([t]) => t)), tracks = new Set(TRACK_KINDS.map(([t]) => t));
    for (const o of list as Array<Record<string, unknown>>) {
      if (!o || typeof o.id !== "string" || !/^key\.made\d+$/.test(o.id) || out.some((k) => k.id === o.id) || out.length >= 24) continue;
      const base = { id: o.id, name: typeof o.name === "string" && o.name.trim() ? o.name.slice(0, 60) : o.id, made: true as const, steps: (Array.isArray(o.steps) ? o.steps : []).filter((x): x is KeyStep => typeof x === "string" && STEP_RE.test(x)).slice(0, 24), ...(o.strategy === "visible" || o.strategy === "current" ? { strategy: o.strategy as LayerPick } : {}) };
      const str = (v: unknown): string => (typeof v === "string" ? v.slice(0, 200) : "");
      if (o.type === "held") {
        const what = o.what === "toggle" || kinds.has(o.what as PieKind) ? (o.what as PieKind | "toggle") : "toggle";
        out.push({ ...base, type: "held", what, ...(what === "toggle" ? { toggle: toggles.has(o.toggle as QuickToggle) ? (o.toggle as QuickToggle) : "eraser" } : {}), high: str(o.high), low: str(o.low) });
      } else if (o.type === "cycle" && kinds.has(o.what as PieKind)) {
        out.push({ ...base, type: "cycle", what: o.what as PieKind, values: (Array.isArray(o.values) ? o.values : []).filter((v): v is string => typeof v === "string").slice(0, 24), first: str(o.first) });
      } else if (o.type === "tracker") {
        const ax = (v: unknown): Axis | undefined => (typeof v === "string" && tracks.has(v as Axis["what"]) ? { ...AXES[v as Axis["what"]] } : undefined);
        const x = ax(o.x), y = ax(o.y);
        out.push({ ...base, type: "tracker", ...(x ? { x } : {}), ...(y ? { y } : {}), ...(!x && !y ? { x: { ...AXES.size } } : {}) });
      } else if (o.type === "rotation") {
        const what = o.what === "brushAngle" ? "brushAngle" : "angle";
        out.push({ ...base, type: "rotation", what, ccw: what === "brushAngle", offset: what === "brushAngle" ? 90 : 0, divisions: 24 });
      }
    }
  } catch {
    // (none kept)
  }
  return out;
}
/** A key of your own as it is kept (its axes by their kind alone). */
const keptKey = (k: Fixed): Record<string, unknown> => (k.type === "tracker" ? { ...k, x: k.x?.what, y: k.y?.what } : { ...k });

/**
 * What a cursor tracker changes along one axis. The pointer's move is read in px; `50 / (sensitivity × scale)` px change the value by one
 * unit, where the value is `v^(1/exponent)` (so the unit grows with the value when exponent > 1). At `min` or `max` it stops, and moving
 * back changes it at once. Before it starts, the pointer moves `deadzone` px (the global setting when not given).
 */
interface Axis {
  what: QuickNumber | "undo" | "layers";
  min: number;
  max: number;
  exponent?: number;
  scale?: number;
  deadzone?: number;
}

const NUMS = (list: number[]): string[] => list.map(String);

/** The three coloured pies' own colours (ring, lit part). */
const TINTS = {
  red: { bg: "rgb(95 65 65 / 0.75)", active: "rgb(200 70 70)" },
  green: { bg: "rgb(65 95 65 / 0.75)", active: "rgb(70 200 70)" },
  blue: { bg: "rgb(70 70 105 / 0.75)", active: "rgb(110 160 235)" },
} as const;

/** The pies as they come, before the person changes them. */
/** The tags the brush pies followed before the default brushes were the original's presets, and the original's tag each follows now. */
const OLD_PIE_TAGS: Record<string, string> = { paint: "★ My Favorites", sketch: "Sketch", smudge: "Paint" };

export function defaultPies(): Pie[] {
  const p = (id: string, name: string, kind: PieKind, values: string[], more: Partial<Pie> = {}): Pie => ({ id, name, kind, values, deadzone: "nothing", scale: 1, iconScale: 1, lines: 2, signs: 8, dot: true, ...more });
  const red = { override: true, bg: TINTS.red.bg, active: TINTS.red.active }, green = { override: true, bg: TINTS.green.bg, active: TINTS.green.active }, blue = { override: true, bg: TINTS.blue.bg, active: TINTS.blue.active };
  return [
    // (as the original plugin's fixed pies, in its order)
    p("pie.misc", "Pick misc tools", "tool", ["crop", "refImages", "gradient", "multibrush", "assistant"], { scale: 0.9 }),
    p("pie.actions", "Activate action (red)", "action", ["mirrorX", "wrapAround", "eraser", "alphaLock", "mirror"], red),
    p("pie.actions2", "Activate action (green)", "action", ["record"], green),
    p("pie.actions3", "Activate action (blue)", "action", ["layerNew", "layerVisible", "layerInherit", "alphaLock", "layerLock"], blue),
    p("pie.blends", "Pick painting blending modes", "blend", ["normal", "overlay", "color", "multiply", "add", "screen", "darken", "lighten"], { deadzone: "top", lines: 1, signs: 3, dot: false }),
    p("pie.layerBlends", "Create painting layer with blending mode", "layerBlend", ["normal", "erase", "overlay", "color", "multiply", "add", "screen", "darken", "lighten"], { lines: 1, signs: 4, dot: false }),
    p("pie.brushes", "Pick brush presets (red)", "brush", [], { deadzone: "previous", tag: "★ My Favorites", ...red }),
    p("pie.brushes2", "Pick brush presets (green)", "brush", [], { deadzone: "previous", tag: "Sketch", ...green }),
    p("pie.brushes3", "Pick brush presets (blue)", "brush", [], { deadzone: "previous", tag: "Paint", ...blue }),
    p("pie.brushesLocal", "Pick local brush presets", "brush", [], { deadzone: "previous", local: true, override: true, active: "rgb(234 172 0)" }),
    p("pie.transformModes", "Pick transform tool modes", "action", ["transform.free", "transform.perspective", "transform.warp", "transform.cage", "transform.liquify", "transform.mesh"]),
    p("pie.colours", "Pick foreground colour", "colour", [], { local: true }),
  ];
}

/** The quick keys that are not pies. */
export const FIXED: readonly Fixed[] = [
  { id: "cycle.opacity", name: "Cycle painting opacity", type: "cycle", what: "opacity", values: NUMS([70, 50, 30, 100]), first: "100" },
  { id: "cycle.selection", name: "Cycle selection tools", type: "cycle", what: "tool", values: ["lasso", "rect", "contiguous"], first: "brush" },
  { id: "cycle.brushes", name: "Cycle brush presets", type: "cycle", what: "brush", values: [], tag: "Erasers", first: "file:e)_Marker_Details.kpp" },
  { id: "track.undo", name: "Scroll undo stack", type: "tracker", press: "undo", x: { what: "undo", min: -Infinity, max: Infinity, deadzone: 100 } },
  { id: "track.layers", name: "Scroll isolated layers", type: "tracker", press: "isolate", y: { what: "layers", min: 0, max: 0 } },
  { id: "track.sizeOpacity", name: "Scroll brush size or opacity", type: "tracker", x: { what: "size", min: 1, max: Infinity, exponent: 2, scale: 2 }, y: { what: "opacity", min: 10, max: 100, scale: 10 } },
  { id: "track.zoomRotate", name: "Scroll canvas zoom or rotation", type: "tracker", x: { what: "angle", min: -Infinity, max: Infinity, scale: 10 }, y: { what: "zoom", min: 0, max: Infinity, exponent: 3, scale: 0.7 } },
  { id: "preview.active", name: "Preview current layer visibility", type: "preview", what: "active" },
  { id: "preview.below", name: "Preview projection below", type: "preview", what: "above" },
  { id: "temp.move", name: "Temporary move tool", type: "temporary", flag: "move" },
  { id: "temp.eraser", name: "Temporary eraser", type: "temporary", flag: "eraser" },
  { id: "temp.alpha", name: "Temporary preserve alpha", type: "temporary", flag: "alphaLock" },
  { id: "rot.canvas", name: "Rotate canvas", type: "rotation", what: "angle", ccw: false, offset: 0, divisions: 24 },
  { id: "rot.brush", name: "Rotate brush", type: "rotation", what: "brushAngle", ccw: true, offset: 90, divisions: 24 },
];


/** A value's name as a pie shows it: a word a line, so many lines, each cut to so many letters (with a "." when it is cut, if set). */
export function abbreviate(text: string, pie: Pick<Pie, "lines" | "signs" | "dot">): string[] {
  return text.split(/\s+/).filter(Boolean).slice(0, pie.lines).map((w) => (w.length <= pie.signs ? w : pie.dot ? `${w.slice(0, Math.max(1, pie.signs - 1))}.` : w.slice(0, pie.signs)));
}

/** A colour as #rrggbb (for a colour field), from #rgb, #rrggbb or rgb(r g b / a); undefined when it is none of those. */
function toHex(c: string | undefined): string | undefined {
  if (!c) return undefined;
  const h = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(c.trim());
  if (h) return h[1]!.length === 3 ? `#${[...h[1]!].map((x) => x + x).join("")}` : c.trim().toLowerCase();
  const m = /^rgba?\(\s*(\d+)[\s,]+(\d+)[\s,]+(\d+)/i.exec(c.trim());
  return m ? `#${[m[1], m[2], m[3]].map((x) => clamp(Number(x), 0, 255).toString(16).padStart(2, "0")).join("")}` : undefined;
}

const esc = (s: string): string => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));
const KINDS: readonly PieKind[] = PIE_KINDS.map(([k]) => k);

/** The pies kept, checked (a broken or old list gives the defaults back for what is missing). */
export function readPies(raw: string, defaults: Pie[]): Pie[] {
  let list: unknown;
  try {
    list = JSON.parse(raw || "{}");
  } catch {
    list = {};
  }
  const kept = new Map<string, Pie>();
  const arr = (list as { pies?: unknown }).pies;
  if (Array.isArray(arr)) {
    for (const o of arr as Array<Record<string, unknown>>) {
      if (!o || typeof o.id !== "string" || !KINDS.includes(o.kind as PieKind) || !Array.isArray(o.values)) continue;
      const d = defaults.find((x) => x.id === o.id);
      kept.set(o.id, {
        id: o.id,
        name: typeof o.name === "string" ? o.name.slice(0, 60) : o.id,
        kind: o.kind as PieKind,
        // (the Colour sampler tool left the toolbox, its eyedropper now the Colour panel's: a pie kept with it drops it)
        values: (o.values as unknown[]).filter((v): v is string => typeof v === "string" && !(o.kind === "tool" && v === "picker")).slice(0, 24),
        deadzone: o.deadzone === "top" || o.deadzone === "previous" ? o.deadzone : "nothing",
        scale: typeof o.scale === "number" ? clamp(o.scale, 0.5, 2) : 1,
        iconScale: typeof o.iconScale === "number" ? clamp(o.iconScale, 0.5, 2) : 1,
        // (a field it does not hold is the default pie's: kept before the field was there)
        lines: typeof o.lines === "number" ? clamp(Math.round(o.lines), 1, 4) : (d?.lines ?? 2),
        signs: typeof o.signs === "number" ? clamp(Math.round(o.signs), 1, 20) : (d?.signs ?? 8),
        dot: typeof o.dot === "boolean" ? o.dot : (d?.dot ?? true),
        ...((typeof o.override === "boolean" ? o.override : d?.override) ? { override: true } : {}),
        ...(typeof o.bg === "string" ? { bg: o.bg.slice(0, 40) } : d?.bg ? { bg: d.bg } : {}),
        ...(typeof o.active === "string" ? { active: o.active.slice(0, 40) } : d?.active ? { active: d.active } : {}),
        ...(typeof o.opacity === "number" ? { opacity: clamp(o.opacity, 10, 100) } : {}),
        ...("tag" in o ? (typeof o.tag === "string" && o.tag ? { tag: OLD_PIE_TAGS[o.tag] ?? o.tag.slice(0, 40) } : {}) : d?.tag ? { tag: d.tag } : {}),
        ...((typeof o.local === "boolean" ? o.local : d?.local) ? { local: true } : {}),
        ...(o.made === true ? { made: true } : {}),
        ...(o.strategy === "visible" || o.strategy === "current" ? { strategy: o.strategy } : {}),
      });
    }
  }
  const out = defaults.map((d) => kept.get(d.id) ?? d);
  for (const p of kept.values()) if (p.made && out.length < 40) out.push(p);
  return out;
}

/** A cycling key's values (a brush one may follow a tag: its brushes, in the order kept), and its value after a long press. */
interface Cycle { values: string[]; first: string; tag?: string }
/** A pie's values as the person set them as its own default (Reset values goes back to them), with the tag it followed. */
interface OwnDefault { values: string[]; tag?: string }

/** The pies' own defaults, as the person set them. */
function readOwnDefaults(raw: string): Record<string, OwnDefault> {
  const out: Record<string, OwnDefault> = {};
  try {
    const d = (JSON.parse(raw || "{}") as { defaults?: Record<string, { values?: unknown; tag?: unknown }> }).defaults;
    for (const [id, o] of Object.entries(d ?? {})) {
      if (!o || !Array.isArray(o.values) || Object.keys(out).length >= 64) continue;
      out[id] = { values: o.values.filter((v): v is string => typeof v === "string").slice(0, 24) };
      if (typeof o.tag === "string" && o.tag) out[id]!.tag = o.tag.slice(0, 40);
    }
  } catch {
    // (none kept)
  }
  return out;
}
/** The value each pie picked before the last, kept from one session to the next. */
function readPrevious(raw: string): Map<string, string> {
  const out = new Map<string, string>();
  try {
    const p = (JSON.parse(raw || "{}") as { previous?: Record<string, unknown> }).previous;
    for (const [id, v] of Object.entries(p ?? {})) if (typeof v === "string" && out.size < 64) out.set(id, v.slice(0, 200));
  } catch {
    // (none kept)
  }
  return out;
}

/** A rotation dial's settings, as the original's (Settings: Rotate canvas…). */
export interface DialConfig {
  /** No dial shown: the value changes all the same (a button at the top left opens these settings). */
  hidden: boolean;
  /** In the middle: keep the change, go back to the value before the key, or 0. */
  deadzone: "keep" | "discard" | "zero";
  /** The exact zone first, the steps outside it. */
  inverse: boolean;
  /** Steps in the zone of steps (1 to 360). */
  divisions: number;
  /** The middle's size (0: none) and the zone of steps' (0: none), on top of the screen's. */
  deadScale: number;
  innerScale: number;
  /** The colour of the angle picked ("": the theme's). */
  active: string;
  /** 0 to 100 (%): the outlines. */
  outline: number;
  ccw: boolean;
  /** Where 0° is, clockwise from the top (0 to 360). */
  offset: number;
}
const dialDefaults = (f: Extract<Fixed, { type: "rotation" }>): DialConfig => ({ hidden: false, deadzone: "keep", inverse: false, divisions: f.divisions, deadScale: 1, innerScale: 1, active: "", outline: 75, ccw: f.ccw, offset: f.offset });
function readDials(raw: string, keys: readonly Fixed[] = FIXED): Record<string, DialConfig> {
  const out: Record<string, DialConfig> = {};
  try {
    const d = (JSON.parse(raw || "{}") as { dials?: Record<string, Partial<Record<keyof DialConfig, unknown>>> }).dials;
    for (const f of keys) {
      const o = d?.[f.id];
      if (f.type !== "rotation" || !o) continue;
      const c = dialDefaults(f), n = (v: unknown, lo: number, hi: number, def: number): number => (typeof v === "number" && Number.isFinite(v) ? clamp(v, lo, hi) : def);
      out[f.id] = {
        hidden: o.hidden === true,
        deadzone: o.deadzone === "discard" || o.deadzone === "zero" ? o.deadzone : "keep",
        inverse: o.inverse === true,
        divisions: Math.round(n(o.divisions, 1, 360, c.divisions)),
        deadScale: n(o.deadScale, 0, 4, 1),
        innerScale: n(o.innerScale, 0, 4, 1),
        active: typeof o.active === "string" && /^#[0-9a-f]{6}$/i.test(o.active) ? o.active : "",
        outline: Math.round(n(o.outline, 0, 100, 75)),
        ccw: typeof o.ccw === "boolean" ? o.ccw : c.ccw,
        offset: Math.round(n(o.offset, 0, 360, c.offset)),
      };
    }
  } catch {
    // (none kept: the defaults)
  }
  return out;
}

/** The cycling keys as the person set them. */
function readCycles(raw: string, keys: readonly Fixed[] = FIXED): Record<string, Cycle> {
  const out: Record<string, Cycle> = {};
  try {
    const c = (JSON.parse(raw || "{}") as { cycles?: Record<string, { values?: unknown; first?: unknown; tag?: unknown }> }).cycles;
    for (const f of keys) {
      const o = c?.[f.id];
      if (f.type === "cycle" && o && Array.isArray(o.values) && typeof o.first === "string") {
        out[f.id] = { values: o.values.filter((v): v is string => typeof v === "string").slice(0, 24), first: o.first };
        if (f.what === "brush" && typeof o.tag === "string" && o.tag) out[f.id]!.tag = o.tag.slice(0, 40);
      }
    }
  } catch {
    // (none kept: the defaults)
  }
  return out;
}

export interface Quick {
  readonly pies: readonly Pie[];
  /** A pie of the person's own: a copy of a pie, or an empty one of a kind; its error in words. */
  makePie(from: Pie | PieKind, name?: string): Pie | string;
  /** A pie of the person's own deleted, or renamed; false for a fixed pie or an unknown one. */
  removePie(id: string): boolean;
  renamePie(id: string, name: string): boolean;
  /** Every key that is not a pie: the fixed ones, then the person's own. */
  readonly fixed: readonly Fixed[];
  /** A key of your own (up to 24): its type and what it changes, or its error in words; renamed, deleted, or its settings opened. */
  makeKey(type: KeyType, kind: string, name?: string): Fixed | string;
  removeKey(id: string): boolean;
  renameKey(id: string, name: string): boolean;
  editKey(id: string): boolean;
  /** A quick key was pressed (`down`) or let go, with the pointer at x, y (client px). Answers whether it was one. */
  key(id: string, down: boolean, x: number, y: number): boolean;
  /** A panel floated under a button (its right edge at the point), or put back when it already floats, as its key does. */
  float(id: string, x: number, y: number): void;
  /** The right button (or a long press) opens a pie at the pointer; letting go picks. */
  openPie(id: string, x: number, y: number): void;
  release(): void;
  /** What is shown: a pie's id, "rotation", "tracker", a panel's id… or "". */
  showing(): string;
  close(): void;
  /** For tests: the pie shown, its values and the one under the pointer. */
  state(): Record<string, unknown>;
}

export function createQuick(h: QuickHost): Quick {
  const defaults = defaultPies();
  let pies = readPies(h.stored(), defaults);
  /** The cycling keys' values and their value after a long press, as the person set them (the defaults otherwise). */
  /** The keys: the fixed ones, then the person's own. */
  let keys: Fixed[] = [...FIXED, ...readOwnKeys(h.stored())];
  const cycles = readCycles(h.stored(), keys);
  /** Each pie's own default, where the person set one (Set as default). */
  const ownDefaults = readOwnDefaults(h.stored());
  /** The value each pie picked before the last, for "the one before" (kept from one session to the next, as the original's). */
  const previous = readPrevious(h.stored());
  /** The rotation dials' settings, as the person set them. */
  const dials = readDials(h.stored(), keys);
  const dialOf = (f: Extract<Fixed, { type: "rotation" }>): DialConfig => dials[f.id] ?? dialDefaults(f);
  const keep = (): void => h.keep(JSON.stringify({ v: 1, pies, cycles, defaults: ownDefaults, previous: Object.fromEntries(previous), dials, keys: keys.filter((k) => k.made).map(keptKey) }));
  /** A cycling key's values as they cycle: a brush one that follows a tag goes through the brushes with it, in the order kept. */
  const cycleOf = (f: Extract<Fixed, { type: "cycle" }>): Cycle => {
    const c: Cycle = cycles[f.id] ?? { values: f.values.slice(), first: f.first, ...(f.tag ? { tag: f.tag } : {}) };
    if (!c.tag) return c;
    const tagged = h.catalogue("brush").filter((i) => i.tags?.includes(c.tag!)).map((i) => i.value);
    const order = c.values.filter((v) => tagged.includes(v));
    return { ...c, values: [...order, ...tagged.filter((v) => !order.includes(v))].slice(0, 24) };
  };
  const num = (n: string, d: number): number => {
    const v = h.setting(n);
    return typeof v === "number" && Number.isFinite(v) ? v : d;
  };
  const base = (): number => Math.max(0.6, Math.max(screen.width || 1920, screen.height || 1080) / 2560);
  const pressTime = (): number => num("quickPress", 0.3) * 1000;

  // ---- the pie on the screen
  let open: {
    /** The pie as it shows (a tag or local pie's values filled in), and the one kept. */
    pie: Pie;
    real: Pie;
    x: number;
    y: number;
    el: HTMLElement;
    R: number;
    W: number;
    dead: number;
    hover: number;
    edit: boolean;
    items: QuickItem[];
    /** Its sizes as drawn last (the highlights' animation draws with them). */
    g?: ReturnType<typeof geometry>;
    /** A cycling key's values, edited as a pie, and its value after a long press. */
    cycle?: { def: Extract<Fixed, { type: "cycle" }>; first: string };
  } | null = null;
  let held: { id: string; at: number } | null = null;
  /** While a value is dragged in edit mode: the pie shows it where it would land (`dropAt`, -1 off the pie), its panel left as it is. */
  let dragging = false, dropAt = -1;

  const rootXY = (x: number, y: number): [number, number] => {
    const r = h.root.getBoundingClientRect();
    return [x - r.left, y - r.top];
  };
  const itemOf = (pie: Pie, v: string): QuickItem => h.catalogue(pie.kind).find((i) => i.value === v) ?? { value: v, label: v, text: v };

  function geometry(pie: Pie): { R: number; iconR: number; W: number; dead: number; area: number; border: number } {
    const b = base(), n = Math.max(1, pie.values.length);
    const R = Math.round(165 * b * num("pieScale", 1) * pie.scale);
    const want = Math.round(50 * b * num("pieIconScale", 1) * pie.iconScale);
    const iconR = Math.min(want, Math.round((R * Math.PI) / n));
    const border = Math.max(1, Math.round(50 * b * num("pieIconScale", 1) * 0.05));
    return { R, iconR, W: R + want + border * 2, dead: Math.round(40 * b * num("pieDeadzoneScale", 1)), area: Math.round(R * 0.4), border };
  }
  /** The ring's part for one value: from the inner edge to the outside, `span` degrees round its angle (0 at the top, clockwise). */
  function wedge(cx: number, cy: number, r0: number, r1: number, mid: number, span: number): string {
    const a = ((mid - span / 2 - 90) * Math.PI) / 180, b = ((mid + span / 2 - 90) * Math.PI) / 180;
    const big = span > 180 ? 1 : 0, f = (r: number, t: number): string => `${(cx + r * Math.cos(t)).toFixed(2)} ${(cy + r * Math.sin(t)).toFixed(2)}`;
    if (span >= 359.9) return `M${f(r1, 0)}A${r1} ${r1} 0 1 1 ${f(r1, Math.PI)}A${r1} ${r1} 0 1 1 ${f(r1, 0)}ZM${f(r0, 0)}A${r0} ${r0} 0 1 0 ${f(r0, Math.PI)}A${r0} ${r0} 0 1 0 ${f(r0, 0)}Z`;
    return `M${f(r1, a)}A${r1} ${r1} 0 ${big} 1 ${f(r1, b)}L${f(r0, b)}A${r0} ${r0} 0 ${big} 0 ${f(r0, a)}Z`;
  }

  function drawPie(): void {
    if (!open) return;
    const { pie } = open;
    const g = geometry(pie), n = pie.values.length, W = g.W, span = n ? 360 / n : 360;
    open.R = g.R;
    open.W = W;
    open.g = g;
    open.dead = g.dead;
    open.items = pie.values.map((v) => itemOf(pie, v));
    const el = open.el;
    // (its own colours when it overrides the theme; otherwise the global ones, or the theme's)
    const bg = (pie.override && pie.bg) || String(h.setting("pieBackground") ?? "");
    const active = (pie.override && pie.active) || (h.setting("pieActiveOverride") === false ? "" : String(h.setting("pieActive") ?? ""));
    el.style.setProperty("--pie-opacity", String((pie.opacity ?? num("pieOpacity", 75)) / 100));
    if (active) el.style.setProperty("--pie-active", active);
    else el.style.removeProperty("--pie-active");
    if (bg) el.style.setProperty("--pie-bg", bg);
    else el.style.removeProperty("--pie-bg");
    el.style.width = el.style.height = `${W * 2}px`;
    el.style.setProperty("--pie-border", `${g.border}px`);
    el.style.setProperty("--pie-text-scale", String(num("pieTextScale", 1)));
    const cur = h.current(pie.kind);
    const hov = open.hover;
    const inner = g.R - g.area;
    // (while a value is dragged, the panel beside the pie stays as it is, scrolled where it was)
    const keepSet = dragging ? el.querySelector<HTMLElement>(".pt-pie-set") : null, keepTop = keepSet?.scrollTop ?? 0;
    el.innerHTML = `<svg class="pt-pie-wheel" viewBox="0 0 ${W * 2} ${W * 2}" aria-hidden="true">
        <circle class="pt-pie-base" cx="${W}" cy="${W}" r="${g.R - g.area / 2}" stroke-width="${g.area + g.border / 2}"></circle>
        <circle class="pt-pie-edge" cx="${W}" cy="${W}" r="${inner}" stroke-width="${g.border}"></circle>
        <circle class="pt-pie-deco" cx="${W}" cy="${W}" r="${inner + g.border * 2}" stroke-width="${g.border * 4}"></circle>
        <g class="pt-pie-ons">${glowHtml()}</g>
        ${open.edit ? "" : `<circle class="pt-pie-dead-a" cx="${W}" cy="${W}" r="${g.dead}"></circle><circle class="pt-pie-dead-b" cx="${W}" cy="${W}" r="${g.dead - 1}"></circle>`}
      </svg>
      ${open.items.map((it, i) => {
        const a = ((i * span - 90) * Math.PI) / 180, x = W + g.R * Math.cos(a), y = W + g.R * Math.sin(a);
        return `<div class="pt-pie-tile${it.value === cur ? " is-current" : ""}${i === hov ? " is-hover" : ""}${dragging && i === dropAt ? " is-drop" : ""}" data-pie-i="${i}" title="${esc(it.label)}" aria-label="${esc(it.label)}" style="left:${(x - g.iconR).toFixed(1)}px;top:${(y - g.iconR).toFixed(1)}px;width:${g.iconR * 2}px;height:${g.iconR * 2}px">${it.icon ? h.icon(it.icon) : it.swatch ? `<span class="pt-pie-swatch" style="--pt-swatch:${it.swatch}"></span>` : it.pic ? "" : `<span class="pt-pie-text">${abbreviate(it.text ?? it.label, pie).map(esc).join("<br>")}</span>`}</div>`;
      }).join("")}
      ${open.edit
        ? `<button type="button" class="pt-pie-accept" data-pie-accept aria-label="Keep the changes" title="Keep the changes" style="left:${W - g.dead}px;top:${W - g.dead}px;width:${g.dead * 2}px;height:${g.dead * 2}px">${h.icon("check")}</button>`
        : `<button type="button" class="pt-pie-gear" data-pie-gear aria-label="Edit the pie" title="Edit the pie">${h.icon("settings")}</button>`}`;
    open.items.forEach((it, i) => {
      if (!it.pic) return;
      const c = it.pic();
      c.classList.add("pt-pie-pic");
      el.querySelector(`[data-pie-i="${i}"]`)?.append(c);
    });
    const gear = el.querySelector<HTMLElement>("[data-pie-gear]");
    if (gear) {
      const s = Math.round(30 * base() * num("pieScale", 1) * pie.scale) * 2;
      Object.assign(gear.style, { width: `${s}px`, height: `${s}px`, left: `${W * 2 - s}px`, top: `${W * 2 - s}px` });
    }
    if (keepSet) {
      el.append(keepSet);
      keepSet.scrollTop = keepTop;
    }
    if (open.edit && !dragging) drawSettings();
  }

  // ---- the highlight under the pointer grows in and fades out over Pie label animation, each value on its own, as the original's
  // labels: 15% of the ring thicker and from the darker highlight to the highlight once fully on; redrawn at most FPS limit times a second
  const glow = new Map<number, { v: number; from: number; t0: number; up: boolean }>();
  let glowTimer = 0;
  /** Ms between two redraws: FPS limit's (0: no limit). */
  const sleep = (): number => {
    const f = num("pieFps", 60);
    return f > 0 ? Math.round(1000 / f) : 1;
  };
  function glowTo(i: number, up: boolean): void {
    if (i < 0) return;
    const a = glow.get(i) ?? { v: 0, from: 0, t0: 0, up };
    Object.assign(a, { from: a.v, t0: performance.now(), up });
    glow.set(i, a);
    if (!glowTimer) glowTick();
  }
  function glowTick(): void {
    glowTimer = 0;
    if (!open) return glow.clear();
    const d = num("pieLabelAnimation", 0.2) * 1000;
    let running = false;
    for (const [i, a] of glow) {
      const k = d ? (performance.now() - a.t0) / d : Infinity;
      a.v = a.up ? Math.min(1, a.from + k) : Math.max(0, a.from - k);
      if (a.up ? a.v < 1 : a.v > 0) running = true;
      else if (!a.up) glow.delete(i);
    }
    const ons = open.el.querySelector(".pt-pie-ons");
    if (ons) ons.innerHTML = glowHtml();
    if (running) glowTimer = window.setTimeout(glowTick, sleep());
  }
  function glowStop(): void {
    clearTimeout(glowTimer);
    glowTimer = 0;
    glow.clear();
  }
  function glowHtml(): string {
    if (!open?.g || open.edit) return "";
    const g = open.g, n = open.pie.values.length, W = g.W, span = n ? 360 / n : 360, inner = g.R - g.area;
    let out = "";
    for (const [i, a] of glow) {
      if (a.v <= 0 || i >= n) continue;
      const out1 = g.R + Math.round(0.15 * a.v * g.area);
      out += `<path class="pt-pie-on" style="--on:${a.v.toFixed(3)}" d="${wedge(W, W, inner, out1, i * span, span)}"></path><path class="pt-pie-on-edge" d="${wedge(W, W, out1 - g.border, out1, i * span, span)}"></path>`;
    }
    return out;
  }

  /** A pie as it shows: a tag pie's values are the brushes with its tag (in the order kept), a local one's are the painting's. */
  function shownPie(pie: Pie): Pie {
    if (pie.kind === "layer") return { ...pie, values: h.layers(pie.strategy ?? "all").slice().reverse().slice(0, 24) }; // (the layers as they are now, top first)
    if (pie.local) return { ...pie, values: (h.localValues()[pie.id] ?? []).slice(0, 24) };
    if (pie.tag) {
      const tagged = h.catalogue("brush").filter((i) => i.tags?.includes(pie.tag!)).map((i) => i.value);
      const order = pie.values.filter((v) => tagged.includes(v));
      return { ...pie, values: [...order, ...tagged.filter((v) => !order.includes(v))].slice(0, 24) };
    }
    return pie;
  }
  /** Edit mode's changes kept: a local pie's values with the painting, the rest (and its own settings) with the workspace. */
  function keepPie(): void {
    if (!open) return;
    if (open.cycle) {
      cycles[open.cycle.def.id] = { values: open.pie.values.slice(), first: open.cycle.first, ...(open.pie.tag ? { tag: open.pie.tag } : {}) };
      return keep();
    }
    const { pie, real } = open;
    if (pie !== real) {
      const { values, ...rest } = pie;
      Object.assign(real, rest);
      if (pie.local) h.keepLocal({ ...h.localValues(), [pie.id]: values.slice() });
      else real.values = values.slice();
    }
    keep();
  }
  function openPieAt(id: string, x: number, y: number): void {
    const real = pies.find((p) => p.id === id);
    if (!real) return;
    openPie(real, shownPie(real), x, y);
  }
  function openPie(real: Pie, pie: Pie, x: number, y: number): void {
    closeAll();
    const el = document.createElement("div");
    el.className = "pt-pie";
    el.dataset["testid"] = "painting-pie";
    el.dataset["pie"] = real.id;
    el.style.setProperty("--pie-fade", `${num("pieAnimation", 0.2)}s`);
    h.root.append(el);
    const [rx, ry] = rootXY(x, y);
    open = { pie, real, x, y, el, R: 0, W: 0, dead: 0, hover: -1, edit: false, items: [] };
    drawPie();
    el.style.left = `${rx - open.W}px`;
    el.style.top = `${ry - open.W}px`;
    requestAnimationFrame(() => el.classList.add("is-shown"));
  }
  function hoverAt(x: number, y: number): void {
    if (!open || open.edit) return;
    const dx = x - open.x, dy = y - open.y, n = open.pie.values.length;
    let i = -1;
    if (n && Math.hypot(dx, dy) >= open.dead) {
      const deg = ((Math.atan2(dx, -dy) * 180) / Math.PI + 360) % 360;
      i = Math.round(deg / (360 / n)) % n;
    }
    if (i !== open.hover) {
      glowTo(open.hover, false);
      open.hover = i;
      glowTo(i, true);
      drawPie();
    }
  }
  /** Let go of the key: the value under the pointer, or what the dead zone does. Edit mode keeps the pie. */
  function pickNow(): void {
    followPointer(); // (a move not followed yet: the value where the pointer is now)
    if (!open || open.edit) return;
    const { pie, hover } = open;
    let v: string | undefined;
    if (hover >= 0) v = pie.values[hover];
    else if (pie.deadzone === "top") v = pie.values[0];
    else if (pie.deadzone === "previous") v = previous.get(pie.id);
    const now = h.current(pie.kind);
    closePie();
    if (v === undefined) return;
    if (now && now !== v) {
      previous.set(pie.id, now);
      keep();
    }
    if (pie.kind === "brush" || pie.kind === "blend") paintable(); // (picked to paint with: the brush tool where the tool in use cannot paint)
    h.pick(pie.kind, v);
  }
  function closePie(): void {
    glowStop();
    dragEnd();
    open?.el.remove();
    open = null;
  }

  // ---- edit mode: the pie's own settings beside it, values dragged in, out and round
  let tab: "values" | "prefs" | "save" = "values";
  /** The tag a brush pie followed last (switching back to tag mode picks it). */
  let lastTag = "paint";
  let find = "";
  let setKey = "", pieRowsNow: { build(): void; sync(): void } | null = null;
  function drawSettings(): void {
    if (!open) return;
    const { pie } = open;
    let set = open.el.querySelector<HTMLElement>(".pt-pie-set");
    if (!set) {
      set = document.createElement("div");
      set.className = "pt-pie-set";
      set.dataset["testid"] = "painting-pie-settings";
      open.el.append(set);
    }
    // (its preferences and where it is kept, shown already: only their values follow, so a slider being dragged keeps its place)
    const key = `${pie.id}|${tab}|${!!open.cycle}|${pie.made}|${pie.override}|${sameDefault(pie)}|${!!ownDefaults[pie.id]}`;
    if (tab !== "values" && key === setKey && pieRowsNow && set.firstChild) {
      pieRowsNow.sync();
      return placeSettings(set);
    }
    setKey = key;
    const all = h.catalogue(pie.kind).filter((i) => (!pie.tag || i.tags?.includes(pie.tag)) && (!find || `${i.label} ${i.words ?? ""} ${i.group ?? ""}`.toLowerCase().includes(find.toLowerCase())));
    const tags = pie.kind === "brush" ? [...new Set(h.catalogue("brush").flatMap((i) => i.tags ?? []))] : [];
    // (a cycling key's settings are its values alone, and the value its long press goes back to)
    const cyc = open.cycle;
    if (cyc) tab = "values";
    const tabsHtml = (cyc ? ([["values", "Action values"]] as const) : ([["values", "Action values"], ["prefs", "Preferences"], ["save", "Save location"]] as const)).map(([k, l]) => `<button type="button" role="tab" data-pie-tab="${k}" aria-selected="${tab === k}">${l}</button>`).join("");
    set.innerHTML = `<div class="seg" role="tablist">${tabsHtml}</div>
      ${tab === "values"
        ? `${pie.kind === "brush" ? `<div class="pt-pie-tagrow"><select data-pie-tag aria-label="Tag">${tags.map((t) => `<option value="${esc(t)}"${t === (pie.tag ?? lastTag) ? " selected" : ""}>${esc(tagLabel(t))}</option>`).join("")}</select><button type="button" data-pie-mode aria-pressed="${!!pie.tag}" title="${pie.tag ? "The pie follows the tag: switch to picking its brushes by hand" : "Brushes picked by hand: switch to following a tag"}">${pie.tag ? "Tag mode" : "Manual mode"}</button></div>` : ""}
           <input type="search" class="pt-pie-find" data-pie-find placeholder="Search" aria-label="Search the values" value="${esc(find)}">
           <div class="pt-pie-list">${all.map((it, i) => `${it.group && it.group !== all[i - 1]?.group ? `<p class="pt-pie-group">${esc(it.group)}</p>` : ""}<div class="pt-pie-tile is-small${pie.values.includes(it.value) ? " is-used" : ""}" data-pie-add="${esc(it.value)}" title="${esc(it.label)}" aria-label="${esc(it.label)}">${it.icon ? h.icon(it.icon) : it.swatch ? `<span class="pt-pie-swatch" style="--pt-swatch:${it.swatch}"></span>` : it.pic ? "" : `<span class="pt-pie-text">${esc((it.text ?? it.label).slice(0, 8))}</span>`}</div>`).join("")}</div>
           ${cyc ? `<div data-pie-rows></div>` : ""}
           <p class="pt-hint">${pie.tag ? "The pie shows the brushes with this tag: drag them round it to change their order." : "Drag a value into the pie; drag one out of it to take it away."}</p>`
        : tab === "prefs"
        ? `${pie.made ? `<div class="adj-row pt-pie-name-row"><label class="adj-label" for="pt-pie-name">Name</label><input type="text" id="pt-pie-name" class="prompt-input" data-pie-name maxlength="60" autocomplete="off" spellcheck="false" value="${esc(pie.name)}"></div>` : `<p class="pt-pie-name">${esc(pie.name)}</p>`}
           <div data-pie-rows></div>
           <div class="pt-pie-btns"><button type="button" data-pie-reset${pie.made && !ownDefaults[pie.id] ? " disabled" : ""}>Reset values</button><button type="button" data-pie-default${sameDefault(pie) ? " disabled" : ""}>Set as default</button><button type="button" data-pie-new>New pie</button>${pie.made ? `<button type="button" data-pie-delete>Delete pie</button>` : ""}</div>`
        : `<p class="pt-hint">Where this pie's values are kept.</p><div data-pie-rows></div>`}`;
    // (its preferences, where it is kept and a cycling key's long press: the app's own rows)
    const rowsEl = set.querySelector<HTMLElement>("[data-pie-rows]");
    pieRowsNow = rowsEl ? h.rows(rowsEl, { sections: () => [{ title: pie.name, items: pieRows(pie, tab, cyc) }], noHeads: true, get: (k) => pieGet(pie, k, cyc), set: (k, v) => pieSet(pie, k, v, cyc), reset: (keys) => keys.forEach((st) => pieSet(pie, st.k, st.def, cyc)) }) : null;
    pieRowsNow?.build();
    if (tab === "values") all.forEach((it) => it.pic && set!.querySelector(`[data-pie-add="${CSS.escape(it.value)}"]`)?.append(Object.assign(it.pic(), { className: "pt-pie-pic" })));
    placeSettings(set);
  }
  /** Whether a pie's values (and the tag it follows) are its default already: Set as default would change nothing. */
  function sameDefault(pie: Pie): boolean {
    const d = ownDefaults[pie.id] ?? defaults.find((x) => x.id === pie.id);
    if (!d) return false;
    if (pie.tag || d.tag) return (pie.tag ?? "") === (d.tag ?? "");
    return d.values.length === pie.values.length && d.values.every((v, i) => pie.values[i] === v);
  }
  /** The settings beside the pie: on its right where there is room, else on its left. */
  function placeSettings(set: HTMLElement): void {
    if (!open) return;
    const r = open.el.getBoundingClientRect(), room = h.root.getBoundingClientRect();
    const right = r.right + 300 < room.right;
    set.style.left = right ? `${open.W * 2 + 8}px` : "";
    set.style.right = right ? "" : `${open.W * 2 + 8}px`;
  }
  /** A pie's rows, as its tab shows them. */
  function pieRows(pie: Pie, which: typeof tab, cyc: { first: string; def: { values: readonly string[] } } | null | undefined): PaintSetting[] {
    if (cyc) return [{ k: "first", t: "choice", label: "After a long press", opts: h.catalogue(pie.kind).map((i) => [i.value, i.label] as const), def: cyc.def.values[0] ?? "", dropdown: true, tip: "The value a long press goes back to" }];
    if (which === "save") return [{ k: "local", t: "choice", label: "Kept in", opts: [["workspace", "The workspace"], ["local", "This painting"]], def: "workspace" }];
    return [
      { k: "scale", t: "range", label: "Pie scale", min: 0.5, max: 2, step: 0.05, def: defaultPies().find((d) => d.id === pie.id)?.scale ?? 1, usual: [0.5, 2] },
      { k: "iconScale", t: "range", label: "Icon scale", min: 0.5, max: 2, step: 0.05, def: 1, usual: [0.5, 2] },
      { k: "deadzone", t: "choice", label: "Middle", opts: [["nothing", "Do nothing"], ["top", "Pick the top value"], ["previous", "Pick the one before"]], def: "nothing", dropdown: true, tip: "What letting go in the middle does" },
      { k: "override", t: "toggle", label: "Own colours", def: false },
      { k: "bg", t: "colour", label: "Background", def: "#4a4a4c", when: ["override", "true"] } as unknown as PaintSetting,
      { k: "active", t: "colour", label: "Highlight", def: "#6496e6", when: ["override", "true"] } as unknown as PaintSetting,
      { k: "opacity", t: "range", label: "Pie opacity", min: 10, max: 100, step: 1, def: num("pieOpacity", 75), usual: [10, 100] },
      { k: "lines", t: "range", label: "Text lines", min: 1, max: 4, step: 1, def: 2, usual: [1, 4] },
      { k: "signs", t: "range", label: "Letters a line", min: 1, max: 20, step: 1, def: 8, usual: [1, 20] },
      { k: "dot", t: "toggle", label: "Cut with dot", def: false },
      ...(pie.kind === "layer" ? [{ k: "strategy", t: "choice", label: "Layers", opts: LAYER_PICKS, def: "all", dropdown: true, tip: "Which layers the pie shows" } as PaintSetting] : []),
    ];
  }
  function pieGet(pie: Pie, k: string, cyc: { first: string; def: { values: readonly string[] } } | null | undefined): number | string | boolean {
    if (cyc && k === "first") return cyc.first;
    if (k === "local") return pie.local ? "local" : "workspace";
    if (k === "bg") return toHex(pie.bg) ?? "#4a4a4c";
    if (k === "active") return toHex(pie.active) ?? "#6496e6";
    if (k === "opacity") return pie.opacity ?? num("pieOpacity", 75);
    if (k === "override") return !!pie.override;
    if (k === "dot") return !!pie.dot;
    if (k === "strategy") return pie.strategy ?? "all";
    return (pie as unknown as Record<string, number | string>)[k] ?? 0;
  }
  // (a row changed: the pie follows, as its controls did)
  function pieSet(pie: Pie, k: string, v: number | string | boolean, cyc: { first: string; def: { values: readonly string[] } } | null | undefined): void {
    if (cyc && k === "first") cyc.first = String(v);
    else if (k === "local") {
      // (moved: its values as they are now go with it)
      pie.local = v === "local";
      if (pie.local) delete pie.tag;
    } else if (k === "scale" || k === "iconScale") pie[k] = Number(v);
    else if (k === "deadzone") pie.deadzone = v as Deadzone;
    else if (k === "override" || k === "dot") pie[k] = v === true;
    else if (k === "bg" || k === "active") pie[k] = String(v);
    else if (k === "opacity") pie.opacity = Number(v);
    else if (k === "lines") pie.lines = clamp(Math.round(Number(v)), 1, 4);
    else if (k === "signs") pie.signs = clamp(Math.round(Number(v)), 1, 20);
    else if (k === "strategy") {
      if (v === "visible" || v === "current") pie.strategy = v;
      else delete pie.strategy;
      if (open?.pie === pie) pie.values = shownPie(pie).values;
    }
    if (!cyc) drawPie();
  }
  function editOn(): void {
    if (!open) return;
    // (a pie being edited is held no more: its key let go while a field or button of it has the focus never reaches here, so a pie still
    // counted as held closed on the next blur, before it was done)
    held = null;
    open.edit = true;
    open.hover = -1;
    glowStop();
    open.el.classList.add("is-edit");
    drawPie();
  }
  function accept(): void {
    keepPie();
    closePie();
  }
  let drag: { value: string; from: number; ghost: HTMLElement; moved: boolean; x0: number; y0: number; orig: string[]; rest: string[] } | null = null;
  /** Where a dragged value would go: its place among the pie's others with it put in (n + 1 places), -1 off the pie. */
  function dropSlot(x: number, y: number, n: number): number {
    if (!open) return -1;
    const r = open.el.getBoundingClientRect(), cx = r.left + open.W, cy = r.top + open.W;
    if (Math.hypot(x - cx, y - cy) > open.W) return -1;
    if (!n) return 0;
    const deg = ((Math.atan2(x - cx, -(y - cy)) * 180) / Math.PI + 360) % 360;
    return Math.round(deg / (360 / (n + 1))) % (n + 1);
  }
  /** A drag let go of: its copy gone, the pie drawn as it is (one left unfinished, as when let go outside the window, ends so too). */
  function dragEnd(): boolean {
    if (!drag) return false;
    const d = drag;
    drag = null;
    d.ghost.remove();
    const was = dragging;
    dragging = false;
    dropAt = -1;
    return d.moved && was;
  }
  /** The pie as it would be with the dragged value dropped here: in its place, marked, or (off the pie) taken out, as the drop will leave it. */
  function dragShow(x: number, y: number): void {
    if (!drag || !open) return;
    const fixed = !!open.pie.tag || open.pie.kind === "layer"; // (a tag's or the layers' pie: only moved round, none taken away)
    const at = dropSlot(x, y, drag.rest.length);
    const vals = at >= 0 ? [...drag.rest.slice(0, at), drag.value, ...drag.rest.slice(at)] : fixed ? [...drag.orig] : [...drag.rest];
    drag.ghost.classList.toggle("is-out", at < 0 && drag.from >= 0 && !fixed);
    if (at === dropAt && vals.join("\n") === open.pie.values.join("\n")) return;
    dropAt = at >= 0 ? at : fixed ? drag.from : -1;
    open.pie.values = vals;
    drawPie();
  }
  // view-state: (edit mode: buttons, tabs, and the start of a drag of a value)
  h.root.addEventListener("pointerdown", (e) => {
    if (!open) return;
    const t = e.target as HTMLElement;
    if (!open.el.contains(t)) {
      if (open.edit && !t.closest(".pt-pie")) accept();
      return;
    }
    if (t.closest("[data-pie-gear]")) {
      e.preventDefault();
      return editOn();
    }
    if (t.closest("[data-pie-accept]")) {
      e.preventDefault();
      return accept();
    }
    if (!open.edit) return;
    const tabBtn = t.closest<HTMLElement>("[data-pie-tab]");
    if (tabBtn) {
      tab = tabBtn.dataset["pieTab"] as typeof tab;
      return drawSettings();
    }
    const tile = t.closest<HTMLElement>("[data-pie-i], [data-pie-add]");
    if (!tile) return;
    const from = tile.dataset["pieI"] !== undefined ? Number(tile.dataset["pieI"]) : -1;
    const value = from >= 0 ? open.pie.values[from]! : tile.dataset["pieAdd"]!;
    if (from < 0 && (open.pie.values.includes(value) || open.pie.tag || open.pie.kind === "layer")) return; // (a tag pie's brushes come from the tag)
    const ghost = tile.cloneNode(true) as HTMLElement;
    ghost.classList.remove("is-current", "is-hover", "is-used");
    ghost.classList.add("pt-pie-ghost");
    // (under the pointer, out of the page's flow, in the pie's own colours, which it leaves behind once outside the pie)
    const b = tile.getBoundingClientRect(), [gx, gy] = rootXY(b.left, b.top), look = getComputedStyle(open.el);
    for (const v of ["--pie-bg", "--pie-fg", "--pie-line", "--pie-border", "--pie-active", "--pie-text-scale"]) ghost.style.setProperty(v, look.getPropertyValue(v));
    Object.assign(ghost.style, { left: `${gx}px`, top: `${gy}px`, width: `${b.width}px`, height: `${b.height}px` });
    ghost.hidden = true;
    h.root.append(ghost);
    dragEnd();
    const orig = [...open.pie.values];
    drag = { value, from, ghost, moved: false, x0: e.clientX, y0: e.clientY, orig, rest: from >= 0 ? orig.filter((_, i) => i !== from) : orig };
    e.preventDefault();
  });
  let pointerAt: { x: number; y: number } | null = null, moveTimer = 0;
  /** The pie, a tracker or a dial follows the pointer's last place. */
  function followPointer(): void {
    clearTimeout(moveTimer);
    moveTimer = 0;
    const p = pointerAt;
    pointerAt = null;
    if (!p) return;
    hoverAt(p.x, p.y);
    if (tracking) track(p.x, p.y);
    if (dial) turnDial(p.x, p.y);
  }
  // view-state: (a value dragged in edit mode follows the pointer)
  document.addEventListener("pointermove", (e) => {
    if (drag && drag.moved && e.buttons === 0) {
      // (let go where no release was heard, as outside the window: dropped where it was last shown, the pointer's way back not counted)
      if (dragEnd() && open) drawPie();
      return;
    }
    if (drag) {
      if (!drag.moved && Math.hypot(e.clientX - drag.x0, e.clientY - drag.y0) < 4) return;
      drag.moved = true;
      dragging = true;
      drag.ghost.hidden = false;
      // (kept inside the view, so a drag near its edge never makes the page longer)
      const [gx, gy] = rootXY(e.clientX, e.clientY), w = drag.ghost.offsetWidth, R = h.root.getBoundingClientRect();
      const clamp = (v: number, max: number): number => Math.max(0, Math.min(v, max - w));
      Object.assign(drag.ghost.style, { left: `${clamp(gx - w / 2, R.width)}px`, top: `${clamp(gy - w / 2, R.height)}px` });
      dragShow(e.clientX, e.clientY);
      return;
    }
    // (a tracker's axis is picked by the first move past 25 px, each move counted; the rest at most FPS limit times a second, as the
    // original's: the last place counts)
    if (tracking) trackStart(tracking, e.clientX, e.clientY);
    pointerAt = { x: e.clientX, y: e.clientY };
    if (!moveTimer) moveTimer = window.setTimeout(followPointer, sleep());
  });
  // view-state: (a dragged value dropped: into its place, or out of the pie)
  document.addEventListener("pointerup", (e) => {
    if (!drag || !open) return;
    if (drag.moved) dragShow(e.clientX, e.clientY); // (the pie already shows the drop: it stays so)
    if (dragEnd()) drawPie();
  });
  // view-state: (a drag cut short by the system: the pie as it was)
  document.addEventListener("pointercancel", () => {
    if (!drag) return;
    const orig = drag.orig;
    if (dragEnd() && open) {
      open.pie.values = orig;
      drawPie();
    }
  });
  // view-state: (edit mode's fields)
  h.root.addEventListener("input", (e) => {
    if (!open?.edit) return;
    const t = e.target as HTMLInputElement;
    if (t.matches("[data-pie-find]")) {
      find = t.value;
      // (the list follows the words; the search made again keeps its cursor where it was, a key typed in the middle stays there)
      const at = [t.selectionStart ?? find.length, t.selectionEnd ?? find.length] as const;
      drawSettings();
      const f = open.el.querySelector<HTMLInputElement>("[data-pie-find]");
      f?.focus();
      f?.setSelectionRange(at[0], at[1]);
    } else if (t.matches("[data-pie-name]")) open.pie.name = t.value.slice(0, 60) || open.pie.name;
  });
  // view-state: (edit mode's choices and buttons)
  h.root.addEventListener("change", (e) => {
    const t = e.target as HTMLSelectElement;
    const pie = open?.edit ? open.pie : null;
    if (pie && t.matches("[data-pie-tag]")) {
      lastTag = t.value;
      if (pie.tag) {
        pie.tag = t.value;
        pie.values = shownPie({ ...pie, local: false }).values;
      }
      drawPie();
    }
    if (open?.edit && t.matches("[data-pie-name]")) h.piesChanged();
  });
  // view-state: (edit mode's buttons: reset, a new pie like this one, delete a pie the person made)
  h.root.addEventListener("click", (e) => {
    if (!open?.edit) return;
    const t = e.target as HTMLElement;
    const pie = open.pie;
    if (t.closest("[data-pie-mode]") && pie.kind === "brush") {
      if (pie.tag) delete pie.tag;
      else {
        pie.tag = lastTag;
        pie.local = false;
        pie.values = shownPie({ ...pie }).values;
      }
      drawPie();
    } else if (t.closest("[data-pie-reset]")) {
      // (its own default where one was set, else the app's; with the tag the default followed)
      const own = ownDefaults[pie.id], d = own ?? defaults.find((x) => x.id === pie.id) ?? (open.cycle ? { values: open.cycle.def.values.slice(), tag: open.cycle.def.tag } : undefined);
      if (d) {
        pie.values = d.values.slice();
        if (pie.kind === "brush" && d.tag) pie.tag = d.tag;
        else delete pie.tag;
        if (pie.tag) pie.values = shownPie({ ...pie, local: false }).values;
      }
      drawPie();
    } else if (t.closest("[data-pie-default]")) {
      // (the values as they are now, and the tag it follows, are what Reset values goes back to)
      ownDefaults[pie.id] = { values: pie.values.slice(), ...(pie.tag ? { tag: pie.tag } : {}) };
      keep();
      h.say(`“${pie.name}”: these values are its default now.`);
      drawPie();
    } else if (t.closest("[data-pie-new]")) {
      const made = makePie(pie);
      if (typeof made === "string") return h.say(made);
      const { x, y } = open;
      closePie();
      openPieAt(made.id, x, y);
      editOn();
      tab = "prefs";
      drawSettings();
      h.say(`“${made.name}” made: give it a key in Settings > Shortcuts.`);
    } else if (t.closest("[data-pie-delete]") && pie.made) {
      closePie();
      removePie(pie.id);
      h.say(`“${pie.name}” deleted.`);
    }
  });

  /** A pie of the person's own (up to 24): a copy of `from` (its kind, values and look), or an empty one of `kind`; its error in words. */
  function makePie(from: Pie | PieKind, name?: string): Pie | string {
    let i = 1;
    while (pies.some((p) => p.id === `pie.made${i}`)) i++;
    if (i > 24) return "There are already 24 pies of your own.";
    const base: Pie = typeof from === "string" ? { id: "", name: "", kind: from, values: [], deadzone: "nothing", scale: 1, iconScale: 1, lines: 2, signs: 8, dot: true } : { ...from, values: from.values.slice() };
    const made: Pie = { ...base, id: `pie.made${i}`, name: name?.trim().slice(0, 60) || `My pie ${i}`, made: true };
    delete made.tag;
    delete made.local;
    pies.push(made);
    keep();
    h.piesChanged();
    return made;
  }
  function removePie(id: string): boolean {
    const pie = pies.find((p) => p.id === id);
    if (!pie?.made) return false;
    pies = pies.filter((p) => p !== pie);
    keep();
    h.piesChanged();
    return true;
  }
  function renamePie(id: string, name: string): boolean {
    const pie = pies.find((p) => p.id === id);
    if (!pie?.made || !name.trim()) return false;
    pie.name = name.trim().slice(0, 60);
    keep();
    h.piesChanged();
    return true;
  }

  // ---- keys of your own, as the original's templates: a held key, a cycling key, a cursor tracker or a rotation dial, each with steps
  function makeKey(type: KeyType, kind: string, name?: string): Fixed | string {
    let i = 1;
    while (keys.some((k) => k.id === `key.made${i}`)) i++;
    if (i > 24) return "There are already 24 keys of your own.";
    const id = `key.made${i}`, nm = name?.trim().slice(0, 60) || `My key ${i}`;
    const kinds = PIE_KINDS.map(([k]) => k as string);
    let made: Fixed;
    if (type === "held") {
      if (kind === "toggle" || QUICK_TOGGLES.some(([t]) => t === kind)) made = { id, name: nm, made: true, steps: [], type: "held", what: "toggle", toggle: kind === "toggle" ? "eraser" : (kind as QuickToggle), high: "", low: "" };
      else if (kinds.includes(kind)) {
        const k = kind as PieKind, first = h.catalogue(k)[0]?.value ?? "";
        made = { id, name: nm, made: true, steps: [], type: "held", what: k, high: first, low: LOW[k] ?? "" };
      } else return `"kind" is toggle, one of the toggles (${QUICK_TOGGLES.map(([t]) => t).join(", ")}) or a pie's kind.`;
    } else if (type === "cycle") {
      if (!kinds.includes(kind)) return `"kind" is a pie's kind: ${kinds.join(", ")}.`;
      made = { id, name: nm, made: true, steps: [], type: "cycle", what: kind as PieKind, values: [], first: LOW[kind as PieKind] ?? "" };
    } else if (type === "tracker") {
      const a = TRACK_KINDS.find(([t]) => t === kind)?.[0];
      if (!a) return `"kind" is one of ${TRACK_KINDS.map(([t]) => t).join(", ")}.`;
      made = { id, name: nm, made: true, steps: [], type: "tracker", x: { ...AXES[a] } };
    } else if (type === "rotation") {
      if (kind !== "angle" && kind !== "brushAngle") return '"kind" is angle (the canvas) or brushAngle.';
      made = { id, name: nm, made: true, steps: [], type: "rotation", what: kind, ccw: kind === "brushAngle", offset: kind === "brushAngle" ? 90 : 0, divisions: 24 };
    } else return '"type" is held, cycle, tracker or rotation.';
    keys.push(made);
    keep();
    h.piesChanged();
    return made;
  }
  function removeKey(id: string): boolean {
    const k = keys.find((x) => x.id === id);
    if (!k?.made) return false;
    keys = keys.filter((x) => x !== k);
    delete cycles[id];
    delete dials[id];
    keep();
    h.piesChanged();
    return true;
  }
  function renameKey(id: string, name: string): boolean {
    const k = keys.find((x) => x.id === id);
    if (!k?.made || !name.trim()) return false;
    k.name = name.trim().slice(0, 60);
    keep();
    h.piesChanged();
    return true;
  }
  /** A key of your own's settings in a window: what it changes and its steps; a cycle's values and a dial's own settings from its buttons. */
  let keySet: HTMLElement | null = null;
  function editKey(id: string): boolean {
    const k = keys.find((x) => x.id === id);
    if (!k?.made) return false;
    closeAll();
    keySet?.remove();
    const draft = JSON.parse(JSON.stringify(keptKey(k))) as Record<string, unknown>;
    const steps = new Set<string>((k.steps ?? []) as string[]);
    const el = document.createElement("div");
    el.className = "pt-pie-set pt-dial-set";
    el.dataset["testid"] = "painting-key-window";
    const more = k.type === "cycle" ? `<button type="button" data-key-values>Edit values</button>` : k.type === "rotation" ? `<button type="button" data-key-dial>Dial settings</button>` : "";
    el.innerHTML = `<p class="pt-pie-name">${esc(k.name)}</p><div data-key-rows></div><div class="pt-pie-btns">${more}<button type="button" data-key-cancel>Cancel</button><button type="button" data-key-ok>OK</button></div>`;
    h.root.append(el);
    keySet = el;
    const opts = (kind: PieKind): Array<readonly [string, string]> => h.catalogue(kind).slice(0, 400).map((i) => [i.value, i.label] as const);
    const rows: PaintSetting[] = [];
    if (k.type === "held") {
      if (k.what === "toggle") rows.push({ k: "toggle", t: "choice", label: "Toggle", opts: QUICK_TOGGLES, def: "eraser", dropdown: true, tip: "On while the key is held" });
      else {
        rows.push({ k: "high", t: "choice", label: "While held", opts: opts(k.what), def: opts(k.what)[0]?.[0] ?? "", dropdown: true });
        rows.push({ k: "low", t: "choice", label: "After", opts: [["", "The value before"], ...opts(k.what)], def: LOW[k.what] ?? "", dropdown: true, tip: "What letting go goes back to" });
      }
    } else if (k.type === "tracker") {
      const none: Array<readonly [string, string]> = [["", "Nothing"], ...TRACK_KINDS];
      rows.push({ k: "x", t: "choice", label: "Across", opts: none, def: "size", dropdown: true }, { k: "y", t: "choice", label: "Up and down", opts: none, def: "", dropdown: true });
    }
    if (k.type === "tracker") rows.push({ k: "strategy", t: "choice", label: "Layers", opts: LAYER_PICKS, def: "all", dropdown: true, tip: "Which layers a layer key goes through" });
    for (const [t, n] of QUICK_TOGGLES) rows.push({ k: `step:${t}`, t: "choice", label: n, opts: [["", "Leave it"], ["on", "On when pressed"], ["off", "Off when pressed"], ["tempOn", "On while held"], ["tempOff", "Off while held"]], def: "", dropdown: true, section: "Steps" });
    rows.push(
      { k: "paintable", t: "toggle", label: "Brush on non-paint tools", def: false, section: "Steps", tip: "The brush tool where the tool cannot paint" },
      { k: "undo", t: "toggle", label: "Undo when pressed", def: false, section: "Steps" },
      { k: "hideActive", t: "toggle", label: "Hide active layer", def: false, section: "Steps", tip: "While held" },
      { k: "hideAbove", t: "toggle", label: "Hide layers above", def: false, section: "Steps", tip: "While held" },
    );
    const stepOf = (t: string): string => [...steps].find((x) => x.endsWith(`:${t}`))?.split(":")[0] ?? "";
    const r = h.rows(el.querySelector<HTMLElement>("[data-key-rows]")!, {
      sections: () => [{ title: k.name, items: rows }],
      noHeads: true,
      get: (key) => (key.startsWith("step:") ? stepOf(key.slice(5)) : key === "paintable" || key === "undo" || key === "hideActive" || key === "hideAbove" ? steps.has(key) : key === "strategy" ? String(draft["strategy"] ?? "all") : String(draft[key] ?? "")),
      set: (key, v) => {
        if (key.startsWith("step:")) {
          const t = key.slice(5);
          for (const x of [...steps]) if (x.endsWith(`:${t}`)) steps.delete(x);
          if (v) steps.add(`${String(v)}:${t}`);
        } else if (key === "paintable" || key === "undo" || key === "hideActive" || key === "hideAbove") {
          if (v === true) steps.add(key);
          else steps.delete(key);
        } else draft[key] = v;
      },
      reset: () => undefined,
    });
    r.build();
    const save = (): void => {
      const i = keys.findIndex((x) => x.id === id);
      const kept = readOwnKeys(JSON.stringify({ keys: [{ ...draft, steps: [...steps] }] }))[0];
      if (i >= 0 && kept) keys[i] = kept;
      keep();
    };
    // view-state: (the key's window: OK keeps its settings, Cancel leaves them; a cycle's values and a dial's settings open from here)
    el.addEventListener("click", (e) => {
      const t = e.target as HTMLElement;
      if (t.closest("[data-key-ok]")) {
        save();
        closeKeySet();
        h.say(`“${k.name}” kept.`);
      } else if (t.closest("[data-key-cancel]")) closeKeySet();
      else if (t.closest("[data-key-values]")) {
        save();
        closeKeySet();
        const f = keys.find((x) => x.id === id);
        if (f?.type === "cycle") editCycle(f);
      } else if (t.closest("[data-key-dial]")) {
        save();
        closeKeySet();
        const f = keys.find((x) => x.id === id);
        if (f?.type === "rotation") editDial(f);
      }
    });
    return true;
  }
  function closeKeySet(): void {
    keySet?.remove();
    keySet = null;
  }

  // ---- cursor trackers
  // With two axes, the first move of more than 25 px picks the one that moved more; that axis alone changes then. The value follows the
  // pointer from where it was once the dead zone is passed (`Axis`). Undo counts its own steps from 0: going left undoes, right redoes.
  interface Track { def: Extract<Fixed, { type: "tracker" }>; x: number; y: number; start: Partial<Record<QuickNumber, number>>; axis: Axis | null; vertical: boolean; from: number; origin: number | null; first: number; layers: string[] }
  let tracking: Track | null = null;
  let undoAt = 0;
  const unitPx = (a: Axis): number => {
    const sens = num("trackerSensitivity", 1) * (a.scale ?? 1);
    return sens > 0 ? Math.round(50 / sens) : Infinity;
  };
  /** A value as the tracker counts it, and back. */
  const toUnits = (a: Axis, v: number): number => (a.what === "layers" || a.what === "undo" ? v : Math.pow(v, 1 / (a.exponent ?? 1)));
  const fromUnits = (a: Axis, u: number): number => (a.what === "layers" || a.what === "undo" ? u : Math.pow(u, a.exponent ?? 1));
  const valueNow = (t: Track, a: Axis): number => {
    if (a.what === "undo") return undoAt;
    if (a.what === "layers") return Math.max(0, t.layers.indexOf(h.activeLayer()));
    if (a.what === "opacity" || a.what === "flow" || a.what === "layerOpacity") return Math.round(h.get(a.what) * 100);
    if (a.what === "zoom") return Math.round(h.get("zoom") * 100);
    if (a.what === "size") return Math.round(h.get("size"));
    return h.get(a.what);
  };
  const bounds = (t: Track, a: Axis): [number, number] => (a.what === "layers" ? [-0.49, t.layers.length - 0.51] : [a.min, a.max]);
  function setFromUnits(t: Track, a: Axis, u: number): void {
    if (a.what === "undo") {
      const to = Math.round(u);
      if (to !== undoAt) h.undo(undoAt - to); // (fewer undoes, more redoes)
      undoAt = to;
    } else if (a.what === "layers") {
      const id = t.layers[Math.round(u)];
      if (id && id !== h.activeLayer()) {
        h.pickLayer(id);
        h.isolate(true);
      }
    } else {
      const v = fromUnits(a, u);
      if (a.what === "opacity" || a.what === "flow" || a.what === "layerOpacity") h.set(a.what, Math.round(v) / 100, false);
      else if (a.what === "zoom") h.set("zoom", Math.max(1, Math.round(v)) / 100, false);
      else if (a.what === "size") h.set("size", Math.max(1, Math.round(v)), false);
      else h.set(a.what, a.what === "angle" || a.what === "brushAngle" ? ((v % 360) + 360) % 360 : v, false);
    }
  }
  /**
   * Where a tracker starts, at each move of the pointer (before the FPS limit, so no move is lost): the axis picked by the first move past
   * 25 px, then its start once the dead zone is passed. False while it has not started.
   */
  function trackStart(t: Track, x: number, y: number): boolean {
    if (!t.axis) {
      const dx = Math.abs(x - t.x), dy = Math.abs(y - t.y);
      if (dx <= 25 && dy <= 25) return false;
      startAxis(t, dx > dy ? t.def.x! : t.def.y!, !(dx > dy), x, y);
    }
    const a = t.axis!;
    // (a vertical axis is read upward: the screen's y grows downward)
    const m = t.vertical ? -y : x;
    if (t.origin === null) {
      if (Math.abs(m - t.from) <= (a.deadzone ?? num("trackerDeadzone", 0))) return false;
      t.origin = m;
      t.first = toUnits(a, valueNow(t, a));
    }
    return true;
  }
  function track(x: number, y: number): void {
    const t = tracking!;
    if (!trackStart(t, x, y) || t.origin === null) return;
    const a = t.axis!;
    const m = t.vertical ? -y : x;
    const ppu = unitPx(a);
    const [lo, hi] = bounds(t, a);
    const raw = t.first + (m - t.origin) / ppu;
    const u = Math.min(hi, Math.max(lo, raw));
    if (u !== raw) t.origin -= Math.round((u - raw) * ppu); // (past the end: moving back changes it at once)
    setFromUnits(t, a, u);
  }
  function startAxis(t: Track, a: Axis, vertical: boolean, x: number, y: number): void {
    t.axis = a;
    t.vertical = vertical;
    t.from = vertical ? -y : x;
    t.origin = null;
  }

  // ---- the rotation dial
  // The original's rotation selector: a middle (the dead zone), a zone of steps (Divisions) and, past it, the exact angle in whole
  // degrees; with Inverse zones the exact zone comes first. The value is sign × (angle − offset); in the middle it is kept, goes back
  // to the value before the key, or is 0. A step picked grows in over Pie label animation, the one before fades out.
  let dial: { def: Extract<Fixed, { type: "rotation" }>; c: DialConfig; x: number; y: number; el: HTMLElement; start: number; dead: number; inner: number; border: number; pad: number; value: number; zone: "dead" | "steps" | "exact"; angle: number; glow: Map<number, { v: number; from: number; t0: number; up: boolean }>; timer: number; gear?: HTMLElement } | null = null;
  /** A dial's sizes, as the original's: the middle 100 px and the zone of steps 75 px more on a 2560 px screen, each by its scale. */
  function dialSizes(c: DialConfig): { dead: number; inner: number; border: number; pad: number } {
    const b = base(), dead = Math.round(100 * c.deadScale * b);
    return { dead, inner: Math.round(dead + 75 * c.innerScale * b), border: Math.max(1, Math.round(2 * b)), pad: Math.round(15 * b) };
  }
  function drawDial(): void {
    if (!dial) return;
    const { dead, inner, el, c, pad, border } = dial, W = inner + pad;
    const step = Math.floor(360 / c.divisions), deco = Math.floor((inner - dead) / 4), thick = inner - dead + 2;
    // (an indicator at `angle` on the screen, `span` wide, `v` of the way in)
    // (a ring `t` thick inside radius `out`, `span` degrees round `angle`)
    const ring = (out: number, t: number, angle: number, span: number): string => wedge(W, W, Math.max(0, out - t), Math.max(0, out), angle, span);
    // (an indicator at `angle`, `span` wide, `v` of the way in: two outlines, its base, its darker band and its top border, as the original's)
    const pieAt = (angle: number, span: number, v: number): string => {
      const grow = Math.round((1 - v) * pad), out = inner + grow;
      return `<g style="--on:${v.toFixed(3)}" class="pt-dial-on">
        <path class="pt-dial-on-a" d="${ring(out - 2, thick + grow - 2, angle, span + 4)}"></path>
        <path class="pt-dial-on-b" d="${ring(out, thick + grow, angle, span + 2)}"></path>
        <path class="pt-dial-on-base" d="${ring(out, thick + grow + 2, angle, span)}"></path>
        <path class="pt-dial-on-deco" d="${ring(out, deco, angle, span)}"></path>
        <path class="pt-dial-on-top" d="${ring(out + 1, border, angle, span)}"></path></g>`;
    };
    let ons = "";
    for (const [a, g] of dial.glow) if (g.v > 0) ons += pieAt(a, step, g.v);
    if (dial.zone === "exact") ons += pieAt(dial.angle, 10, 1);
    el.style.width = el.style.height = `${W * 2}px`;
    el.style.setProperty("--dial-outline", String(c.outline / 100));
    if (c.active) el.style.setProperty("--dial-active", c.active);
    else el.style.removeProperty("--dial-active");
    el.innerHTML = `<svg viewBox="0 0 ${W * 2} ${W * 2}" aria-hidden="true">
      ${dead ? `<circle class="pt-dial-ring-a" cx="${W}" cy="${W}" r="${dead - 1}"></circle><circle class="pt-dial-ring-b" cx="${W}" cy="${W}" r="${dead - 3}"></circle>` : ""}
      ${inner !== dead ? `<circle class="pt-dial-ring-b" cx="${W}" cy="${W}" r="${inner - 1}"></circle><circle class="pt-dial-ring-a" cx="${W}" cy="${W}" r="${inner - 3}"></circle>` : ""}
      ${ons}
      <text class="pt-dial-value" x="${W}" y="${W}" text-anchor="middle" dominant-baseline="central">${Math.round(dial.value)}°</text>
    </svg>`;
    if (dial.gear) el.append(dial.gear);
  }
  /** The value at a screen angle: sign × (angle − offset), as the original's. */
  const dialValue = (c: DialConfig, angle: number): number => (((c.ccw ? -1 : 1) * (angle - c.offset)) % 360 + 360) % 360;
  function turnDial(x: number, y: number): void {
    const d = dial!, c = d.c, dx = x - d.x, dy = y - d.y, dist = Math.hypot(dx, dy);
    const zone = dist < d.dead ? "dead" : dist < d.inner ? (c.inverse ? "exact" : "steps") : c.inverse ? "steps" : "exact";
    let angle = Math.round(((Math.atan2(dx, -dy) * 180) / Math.PI + 360) % 360) % 360;
    const step = Math.floor(360 / c.divisions);
    if (zone === "steps") angle = (Math.floor((angle + Math.floor(step / 2)) / step) * step) % 360;
    d.zone = zone;
    if (zone !== "dead" && angle !== d.angle) {
      // (the step picked grows in, the one before fades out)
      const now = performance.now();
      const fade = d.glow.get(d.angle);
      if (fade) Object.assign(fade, { from: fade.v, t0: now, up: false });
      if (zone === "steps") {
        const g = d.glow.get(angle) ?? { v: 0, from: 0, t0: now, up: true };
        Object.assign(g, { from: g.v, t0: now, up: true });
        d.glow.set(angle, g);
      }
      d.angle = angle;
      if (!d.timer) dialTick();
    }
    let v = d.value;
    if (zone !== "dead") v = dialValue(c, angle);
    else if (c.deadzone === "discard") v = d.start;
    else if (c.deadzone === "zero") v = 0;
    if (Math.abs(v - d.value) >= 0.01) {
      d.value = v;
      h.set(d.def.what, v, false);
    }
    drawDial();
  }
  function dialTick(): void {
    if (!dial) return;
    dial.timer = 0;
    const dur = num("pieLabelAnimation", 0.2) * 1000;
    let running = false;
    for (const [a, g] of dial.glow) {
      const k = dur ? (performance.now() - g.t0) / dur : Infinity;
      g.v = g.up ? Math.min(1, g.from + k) : Math.max(0, g.from - k);
      if (g.up ? g.v < 1 : g.v > 0) running = true;
      else if (!g.up) dial.glow.delete(a);
    }
    drawDial();
    if (running) dial.timer = window.setTimeout(dialTick, sleep());
  }
  function openDial(f: Extract<Fixed, { type: "rotation" }>, x: number, y: number): void {
    closeAll();
    const c = dialOf(f), el = document.createElement("div");
    el.className = "pt-dial";
    el.dataset["testid"] = "painting-dial";
    el.hidden = c.hidden;
    h.root.append(el);
    const v = h.get(f.what);
    dial = { def: f, c, x, y, el, start: v, ...dialSizes(c), value: v, zone: "dead", angle: -1, glow: new Map(), timer: 0 };
    // (its settings: a button at its bottom right, or at the top left of the painting when it is hidden, as the original's)
    const gear = document.createElement("button");
    gear.type = "button";
    gear.className = c.hidden ? "pt-cycle-gear" : "pt-dial-gear";
    gear.dataset["testid"] = "painting-dial-settings";
    gear.title = `Settings of “${f.name}”`;
    gear.setAttribute("aria-label", gear.title);
    gear.innerHTML = h.icon("settings");
    // commands: (opens the dial's own settings: nothing changes until they are kept)
    gear.addEventListener("pointerdown", (e) => {
      e.preventDefault();
      e.stopPropagation();
      editDial(f);
    });
    if (c.hidden) h.root.append(gear);
    else dial.gear = gear;
    drawDial();
    const [rx, ry] = rootXY(x, y), W = dial.inner + dial.pad;
    el.style.left = `${rx - W}px`;
    el.style.top = `${ry - W}px`;
  }
  function closeDial(keepValue: boolean): void {
    if (!dial) return;
    if (keepValue) h.set(dial.def.what, dial.value, true);
    clearTimeout(dial.timer);
    dial.el.remove();
    dial.gear?.remove();
    if (dial.c.hidden) h.root.querySelector("[data-testid=painting-dial-settings]")?.remove();
    dial = null;
  }
  /** A dial's settings in a window of their own, as the original's: OK keeps them, Reset puts the defaults back. */
  let dialSet: { el: HTMLElement; f: Extract<Fixed, { type: "rotation" }>; c: DialConfig } | null = null;
  function editDial(f: Extract<Fixed, { type: "rotation" }>): void {
    const c = { ...dialOf(f) };
    closeDial(true);
    dialSet?.el.remove();
    const el = document.createElement("div");
    el.className = "pt-pie-set pt-dial-set";
    el.dataset["testid"] = "painting-dial-window";
    el.innerHTML = `<p class="pt-pie-name">Settings: ${esc(f.name)}</p><div data-dial-rows></div><div class="pt-pie-btns"><button type="button" data-dial-reset>Reset</button><button type="button" data-dial-cancel>Cancel</button><button type="button" data-dial-ok>OK</button></div>`;
    h.root.append(el);
    dialSet = { el, f, c };
    const rows: PaintSetting[] = [
      { k: "hidden", t: "toggle", label: "Hide widget", def: false, tip: "The value changes with no dial shown" },
      { k: "deadzone", t: "choice", label: "On deadzone", opts: [["keep", "Keep change"], ["discard", "Discard change"], ["zero", "Set to zero"]], def: "keep", dropdown: true, section: "Behaviour", tip: "What the middle does" },
      { k: "inverse", t: "toggle", label: "Inverse zones", def: false, section: "Behaviour", tip: "The exact zone before the zone of steps" },
      { k: "divisions", t: "range", label: "Divisions", min: 1, max: 360, step: 1, def: f.divisions, usual: [1, 360], field: true, section: "Behaviour", tip: "Steps in the zone of steps" },
      { k: "deadScale", t: "range", label: "Deadzone scale", min: 0, max: 4, step: 0.05, def: 1, usual: [0, 4], section: "Size", tip: "0 turns it off" },
      { k: "innerScale", t: "range", label: "Inner zone scale", min: 0, max: 4, step: 0.05, def: 1, usual: [0, 4], section: "Size", tip: "0 turns it off" },
      { k: "active", t: "colour", label: "Active colour", def: "", section: "Style", tip: "The angle picked; empty: the theme's" },
      { k: "outline", t: "range", label: "Outline opacity", min: 0, max: 100, step: 1, def: 75, usual: [0, 100], section: "Style" },
      { k: "ccw", t: "toggle", label: "Counterclockwise", def: f.ccw, section: "Values" },
      { k: "offset", t: "range", label: "Offset", min: 0, max: 360, step: 1, def: f.offset, usual: [0, 360], field: true, section: "Values", tip: "Where 0° is, clockwise from the top" },
    ];
    const at = el.querySelector<HTMLElement>("[data-dial-rows]")!;
    const r = h.rows(at, {
      sections: () => [{ title: f.name, items: rows }],
      noHeads: true,
      get: (k) => (dialSet!.c as unknown as Record<string, number | string | boolean>)[k] ?? "",
      set: (k, v) => {
        const cc = dialSet!.c as unknown as Record<string, number | string | boolean>;
        cc[k] = typeof cc[k] === "number" ? Number(v) : v;
      },
      reset: (keys) => keys.forEach((st) => ((dialSet!.c as unknown as Record<string, unknown>)[st.k] = st.def)),
    });
    r.build();
    // view-state: (the window's buttons: OK keeps the settings, Cancel leaves them, Reset puts the defaults in the rows)
    el.addEventListener("click", (e) => {
      const t = e.target as HTMLElement;
      if (!dialSet) return;
      if (t.closest("[data-dial-reset]")) {
        dialSet.c = dialDefaults(f);
        r.sync();
      } else if (t.closest("[data-dial-ok]")) {
        dials[f.id] = readDials(JSON.stringify({ dials: { [f.id]: dialSet.c } }), keys)[f.id]!;
        keep();
        closeDialSet();
        h.say(`“${f.name}” settings kept.`);
      } else if (t.closest("[data-dial-cancel]")) closeDialSet();
    });
  }
  function closeDialSet(): void {
    dialSet?.el.remove();
    dialSet = null;
  }

  // ---- panels under the pointer
  // Each panel's key floats it at the pointer: a hidden panel is shown there, a docked one taken out of its place. The same key again
  // puts it back as it was (hidden, or docked). Held for longer than a moment, letting go of the key puts it back too. A pinned panel
  // (the pin key, the pointer over it) stays where it is: its key brings it to the pointer and takes it back to its pinned place.
  // Three settings: the pointer's place in the panel remembered for the next time; the panel kept inside the window; the panel put
  // back (or back to its pinned place) when the pointer leaves it.
  interface Floating { id: string; pinned: boolean; away: boolean; pinAt: { x: number; y: number } | null; under?: boolean; entered?: boolean }
  const floats = new Map<string, Floating>();
  /** The pointer's place in each panel, when it is remembered. */
  const offsets = new Map<string, { x: number; y: number }>();
  /** The panel key held now, and since when (a hold longer than HOLD_MS puts the panel back when the key is let go). */
  let dockHeld: { id: string; at: number } | null = null;
  const HOLD_MS = 300;
  const on = (n: string): boolean => h.setting(n) === true;
  /** A panel's window as drawn now (the dock draws its windows again on each change). */
  const win = (f: Floating): HTMLElement | null => h.panelWindow(f.id);
  const live = (id: string): Floating | undefined => {
    const f = floats.get(id);
    if (f && !win(f)) floats.delete(id); // (docked, stacked or closed by the person: it is theirs now; a pin ends with it)
    return floats.get(id);
  };
  const rect = (f: Floating): DOMRect | null => win(f)?.getBoundingClientRect() ?? null;
  const inside = (f: Floating, x: number, y: number): boolean => {
    const r = rect(f);
    return !!r && x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;
  };
  const place = (f: Floating, left: number, top: number): void => {
    const r = rect(f);
    if (r && on("panelKeepInside")) {
      left = Math.max(0, Math.min(innerWidth - r.width, left));
      top = Math.max(0, Math.min(innerHeight - r.height, top));
    }
    h.panelTo(f.id, left, top);
  };
  const placedAt = (f: Floating): { x: number; y: number } => {
    const r = rect(f);
    return { x: r?.left ?? 0, y: r?.top ?? 0 };
  };
  const toPointer = (f: Floating, x: number, y: number): void => {
    // (a place remembered is used only while Remember pointer place is on)
    const off = on("panelRemember") ? offsets.get(f.id) : undefined;
    const r = rect(f);
    if (!r) return;
    // (from a button: hanging under it, its right edge at the point; from a key: centred on the pointer)
    if (f.under) place(f, x - r.width, y);
    else place(f, off ? x - off.x : x - r.width / 2, off ? y - off.y : y - r.height / 2);
  };
  const remember = (f: Floating, x: number, y: number): void => {
    if (!on("panelRemember")) return;
    const r = rect(f);
    if (r && inside(f, x, y)) offsets.set(f.id, { x: x - r.left, y: y - r.top });
    else if (!on("panelPutBack")) offsets.delete(f.id);
  };
  const marks = (f: Floating): void => h.panelMark(f.id, f.pinned ? (f.away ? "away" : "on") : null);
  function putBack(f: Floating, x: number, y: number): void {
    remember(f, x, y);
    floats.delete(f.id);
    h.panelBack(f.id);
  }
  /** A pinned panel to the pointer, or back to its pinned place. */
  function swapPinned(f: Floating, x: number, y: number): void {
    if (f.away) {
      remember(f, x, y);
      if (f.pinAt) place(f, f.pinAt.x, f.pinAt.y);
      f.away = false;
    } else {
      f.pinAt = placedAt(f);
      f.away = true;
      toPointer(f, x, y);
    }
    marks(f);
  }
  function toggleUnder(id: string, x: number, y: number, under = false): void {
    const f = live(id);
    if (f) return f.pinned ? swapPinned(f, x, y) : putBack(f, x, y);
    if (!h.panelUnder(id)) return;
    const g: Floating = { id, pinned: false, away: false, pinAt: null, under };
    floats.set(id, g);
    toPointer(g, x, y);
  }
  // view-state: (with Return on leave on, a panel floated at the pointer goes back once the pointer leaves it after being in it, but not
  // while a button is held: a drag)
  window.addEventListener("pointermove", (e) => {
    if (!floats.size || !on("panelPutBack")) return;
    // (a menu, a list, a popover or a dialog open, as one the panel opened: the panel stays while it is, the pointer gone to it; it goes
    // back at the first move outside once it closes)
    if (popupOpen()) return;
    for (const id of [...floats.keys()]) {
      const f = live(id);
      if (!f) continue;
      if (inside(f, e.clientX, e.clientY)) f.entered = true;
      else if (f.entered && e.buttons === 0) {
        f.entered = false;
        if (!f.pinned) putBack(f, e.clientX, e.clientY);
        else if (f.away) swapPinned(f, e.clientX, e.clientY);
      }
    }
  });
  /** Whether a menu, a dropdown's list, a popover or a window asking for an answer is open: what a panel opens is part of it while it is (a
   *  window left open beside the work is not). */
  function popupOpen(): boolean {
    for (const el of document.querySelectorAll<HTMLElement>(".pop-menu, .colour-pop, .vchip-pop, dialog:modal")) if (el.isConnected && el.getClientRects().length) return true;
    return false;
  }
  /** The pin key: the floating panel under the pointer pinned where it is, or unpinned. */
  function pinUnder(x: number, y: number): void {
    for (const id of [...floats.keys()]) {
      const f = live(id);
      if (!f || !inside(f, x, y)) continue;
      if (f.pinned) Object.assign(f, { pinned: false, away: false, pinAt: null });
      else {
        Object.assign(f, { pinned: true, away: false, pinAt: placedAt(f) });
      }
      marks(f);
      return;
    }
  }

  // ---- held keys
  const holds = new Map<string, { at: number; was?: boolean; before?: string }>();
  function closeAll(): void {
    closePie();
    closeDial(false);
    if (tracking) endTracking();
  }
  function endTracking(): void {
    if (tracking?.def.press === "isolate") h.isolate(false);
    if (tracking) for (const n of ["size", "opacity", "zoom", "angle", "brushAngle", "flow", "layerOpacity"] as QuickNumber[]) if (tracking.start[n] !== undefined && h.get(n) !== tracking.start[n]) h.set(n, h.get(n), true);
    tracking = null;
  }

  function key(id: string, down: boolean, x: number, y: number): boolean {
    const pie = pies.find((p) => p.id === id);
    if (pie) {
      if (down) {
        if (open?.pie.id === id) return true;
        held = { id, at: Date.now() };
        openPieAt(id, x, y);
      } else if (held?.id === id) {
        held = null;
        pickNow();
      }
      return true;
    }
    if (id === "dock.pin") {
      if (down) pinUnder(x, y);
      return true;
    }
    if (id.startsWith("dock.")) {
      const panel = id.slice(5);
      if (down) {
        if (dockHeld) return true; // (the key repeating while held, or another panel's key during the hold)
        dockHeld = { id, at: Date.now() };
        toggleUnder(panel, x, y);
      } else if (dockHeld?.id === id) {
        const long = Date.now() - dockHeld.at > HOLD_MS;
        dockHeld = null;
        if (long) toggleUnder(panel, x, y);
      }
      return true;
    }
    const f = keys.find((q) => q.id === id);
    if (!f) return false;
    if (down) {
      if (holds.has(id)) return true;
      holds.set(id, { at: Date.now() });
      runSteps(f, true);
      if (f.type === "cycle") {
        // the next value, or the first when the one in use is not among them; held a moment, a button to change them shows
        const { values } = cycleOf(f);
        if (f.id === "cycle.opacity") paintable(); // (the original's opacity cycle alone switches to the brush; a key of your own by its steps)
        const cur = f.what === "opacity" ? String(Math.round(h.get("opacity") * 100)) : h.current(f.what);
        // (an action has no value to read: the next after the one this key ran last)
        const at = values.includes(cur) ? values.indexOf(cur) : (cycleAt.get(id) ?? -1);
        if (values.length) {
          const i = (at + 1) % values.length;
          cycleAt.set(id, i);
          applyCycle(f, values[i]!);
        }
        cycleButton = { id, timer: setTimeout(() => showCycleButton(f), 500) };
      } else if (f.type === "temporary") {
        // on: the brush tool where the tool in use cannot paint, and the other of eraser and preserve alpha off
        const was = f.flag === "move" ? h.current("tool") === "move" : h.flag(f.flag);
        holds.get(id)!.was = was;
        if (f.flag !== "move") {
          paintable();
          h.setFlag(f.flag === "eraser" ? "alphaLock" : "eraser", false);
        }
        if (!was) setTemporary(f.flag, true);
      } else if (f.type === "held") {
        // (the original's temporary key: the high value while held; a short press from it goes back to the low one)
        const hold = holds.get(id)!;
        hold.was = heldHigh(f);
        if (f.what !== "toggle" && f.low === "") hold.before = h.current(f.what);
        if (!hold.was) heldSet(f, true);
      } else if (f.type === "preview") h.preview(f.what, true);
      else if (f.type === "tracker") {
        closeAll();
        const start: Partial<Record<QuickNumber, number>> = {};
        for (const a of [f.x, f.y]) if (a && a.what !== "undo" && a.what !== "layers") start[a.what] = h.get(a.what);
        undoAt = 0;
        tracking = { def: f, x, y, start, axis: null, vertical: false, from: 0, origin: null, first: 0, layers: h.layers(f.strategy ?? "all") };
        if (!(f.x && f.y)) startAxis(tracking, (f.x ?? f.y)!, !f.x, x, y);
        if (f.press === "undo") h.undo(1);
        if (f.press === "isolate") h.isolate(true);
      } else if (f.type === "rotation") openDial(f, x, y);
      return true;
    }
    followPointer(); // (a move not followed yet counts before the key is let go)
    const hold = holds.get(id);
    holds.delete(id);
    const long = !!hold && Date.now() - hold.at > pressTime();
    if (hold) runSteps(f, false);
    if (f.type === "held" && hold) {
      if (long || hold.was) heldSet(f, false, hold.before);
      return true;
    }
    if (f.type === "cycle") hideCycleButton();
    if (f.type === "cycle" && long) applyCycle(f, cycleOf(f).first);
    // (a short press leaves it on, or turns it off when it was on; a long one always ends off)
    else if (f.type === "temporary" && (long || hold?.was)) setTemporary(f.flag, false);
    else if (f.type === "preview") h.preview(f.what, false);
    else if (f.type === "tracker" && tracking?.def.id === id) endTracking();
    else if (f.type === "rotation" && dial?.def.id === id) closeDial(true);
    return true;
  }
  // ---- a cycling key's own settings: held for a moment, a button shows at the top left of the painting; pressed, its values open as a
  // pie in edit mode, with the value a long press goes back to
  let cycleButton: { id: string; timer: ReturnType<typeof setTimeout>; el?: HTMLElement } | null = null;
  function showCycleButton(f: Extract<Fixed, { type: "cycle" }>): void {
    if (!cycleButton || cycleButton.id !== f.id) return;
    const el = document.createElement("button");
    el.type = "button";
    el.className = "pt-cycle-gear";
    el.dataset["testid"] = "painting-cycle-settings";
    el.title = `Change the values of “${f.name}”`;
    el.setAttribute("aria-label", el.title);
    el.innerHTML = h.icon("settings");
    // commands: (opens the cycling key's own settings: nothing changes until they are kept)
    el.addEventListener("pointerdown", (e) => {
      e.preventDefault();
      e.stopPropagation();
      hideCycleButton();
      editCycle(f);
    });
    h.root.append(el);
    cycleButton.el = el;
  }
  function hideCycleButton(): void {
    if (!cycleButton) return;
    clearTimeout(cycleButton.timer);
    cycleButton.el?.remove();
    cycleButton = null;
  }
  function editCycle(f: Extract<Fixed, { type: "cycle" }>): void {
    const c = cycleOf(f);
    const kind: PieKind = f.what === "opacity" ? "opacity" : f.what;
    const pie: Pie = { id: f.id, name: f.name, kind, values: c.values.slice(), deadzone: "nothing", scale: 1, iconScale: 1, lines: 2, signs: 8, dot: true, ...(c.tag ? { tag: c.tag } : {}) };
    closeAll();
    const r = h.root.getBoundingClientRect();
    openPie(pie, pie, r.left + r.width / 2, r.top + r.height / 2);
    open!.cycle = { def: f, first: c.first };
    editOn();
  }
  /** The brush tool, where the tool in use cannot paint (the original's paintable tools: freehand, line, ellipse, dynamic, rectangle, multi and polyline). */
  function paintable(): void {
    if (!PAINTABLE.has(h.current("tool"))) h.pick("tool", "brush");
  }
  function setTemporary(flag: Extract<Fixed, { type: "temporary" }>["flag"], on: boolean): void {
    if (flag === "move") h.pick("tool", on ? "move" : "brush");
    else h.setFlag(flag, on);
  }
  function applyCycle(f: Extract<Fixed, { type: "cycle" }>, v: string): void {
    if (f.what === "opacity") h.set("opacity", Number(v) / 100, true);
    else h.pick(f.what, v);
  }
  /** Where each cycling key of actions is (an action has no value to read back). */
  const cycleAt = new Map<string, number>();
  /** A held key's state is its high value (a toggle on). */
  function heldHigh(f: Extract<Fixed, { type: "held" }>): boolean {
    return f.what === "toggle" ? h.toggle(f.toggle ?? "eraser") : h.current(f.what) === f.high;
  }
  function heldSet(f: Extract<Fixed, { type: "held" }>, high: boolean, before?: string): void {
    if (f.what === "toggle") return h.setToggle(f.toggle ?? "eraser", high);
    const v = high ? f.high : f.low || before || "";
    if (v) h.pick(f.what, v);
  }
  /** A key's own steps, as the original's instructions: when pressed (`down`) and when let go. */
  function runSteps(f: Fixed, down: boolean): void {
    for (const st of f.steps ?? []) {
      if (st === "paintable") down && paintable();
      else if (st === "undo") down && h.undo(1);
      else if (st === "hideActive" || st === "hideAbove") h.preview(st === "hideActive" ? "active" : "above", down);
      else {
        const [how, t] = st.split(":") as [string, QuickToggle];
        if (how === "on" || how === "off") down && h.setToggle(t, how === "on");
        else h.setToggle(t, (how === "tempOn") === down);
      }
    }
  }
  // view-state: (keys held when the window loses the focus are let go: nothing stays switched on)
  window.addEventListener("blur", () => {
    for (const id of [...holds.keys()]) key(id, false, 0, 0);
    if (held) {
      held = null;
      if (!open?.edit) closePie(); // (one being edited stays until it is accepted)
    }
  });

  return {
    get pies() {
      return pies;
    },
    get fixed() {
      return keys;
    },
    makeKey,
    removeKey,
    renameKey,
    editKey,
    key,
    makePie,
    removePie,
    renamePie,
    float: (id, x, y) => toggleUnder(id, x, y, true),
    openPie(id, x, y) {
      held = { id, at: Date.now() };
      openPieAt(id, x, y);
    },
    release() {
      dockHeld = null;
      if (held) {
        held = null;
        pickNow();
      }
    },
    showing() {
      return open ? open.pie.id : dial ? "rotation" : tracking ? "tracker" : [...floats.keys()].filter((id) => live(id)).join(" ");
    },
    close() {
      if (open?.edit) accept();
      closeAll(); // (floating panels stay: only their keys put them back)
    },
    state() {
      return open ? { pie: open.pie.id, values: open.pie.values.slice(), hover: open.hover, edit: open.edit } : { pie: "", under: [...floats.keys()].filter((id) => live(id)).join(" "), pinned: [...floats.values()].filter((f) => f.pinned).map((f) => `${f.id}${f.away ? "*" : ""}`).join(" "), dial: dial ? Math.round(dial.value) : null };
    },
  };
}
