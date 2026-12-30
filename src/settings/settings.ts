/**
 * Settings and their scopes (ADR 0017, engineering plan §14.40).
 *
 * Every setting is declared once, with its scope, a validated default and
 * when a change takes effect. Stored values are untrusted: anything that
 * fails its validator falls back to the default, so a damaged or hand-edited
 * value can never break the app.
 *
 *   device     this browser only; never shared. Stored in localStorage (and in a backup's settings).
 *   workspace  shared by the whole workspace (the workspace's storage: `workspace.json` in the desktop build) and included in its
 *              backups. A copy stays in localStorage, so a workspace that cannot be read still has its last values.
 *   board      overrides the workspace value for one board. Declared, no backend yet.
 *
 * Instance-specific state (a video's pause position, an image's adjustments)
 * is not a setting: it lives in the object itself.
 */
import { PEN_KINDS, type PenKind, TAPERS, type Taper } from "../doc/pen-line";
import { edited, internal } from "../commands/guard";
import { localWrote } from "./local-copy";
import { DOCK_PANEL_IDS } from "./panels";
import { paintFromText } from "../doc/paint";
import { validPropTypes } from "../notes/prop-types";
import { validSaved } from "../search/saved";

/** The ways W A S D step to the next item (interaction/item-navigation.ts), in the order Settings lists them. */
export const NAV_MODES = ["view", "anywhere", "layer-view", "layer", "az-view", "az"] as const;
export type NavMode = (typeof NAV_MODES)[number];

export type Scope = "device" | "workspace" | "board";

export interface Def<T> {
  readonly scope: Scope;
  readonly default: T;
  /** The value if `v` is acceptable, otherwise undefined. */
  readonly validate: (v: unknown) => T | undefined;
  /** "restart": the value is read once at start-up. */
  readonly effect: "immediate" | "restart";
}

const oneOf = <T extends string>(...allowed: T[]) => (v: unknown): T | undefined => (allowed.includes(v as T) ? (v as T) : undefined);
const bool = (v: unknown): boolean | undefined => (typeof v === "boolean" ? v : undefined);
const range = (lo: number, hi: number) => (v: unknown): number | undefined => (typeof v === "number" && Number.isFinite(v) && v >= lo && v <= hi ? v : undefined);
const letter = (v: unknown): string | undefined => (typeof v === "string" && /^[a-z]$/.test(v) ? v : undefined);
const text = (max: number) => (v: unknown): string | undefined => (typeof v === "string" && v.length <= max ? v : undefined);
/** A JSON list of up to 2000 ids. */
const idList = (v: unknown): string | undefined => {
  if (typeof v !== "string" || v.length > 200_000) return undefined;
  try {
    const a: unknown = JSON.parse(v);
    return Array.isArray(a) && a.length <= 2000 && a.every((x) => typeof x === "string") ? v : undefined;
  } catch {
    return undefined;
  }
};
/** A JSON list of at most `max` objects, each passing `ok`, of at most 500 kB (a list kept in the settings: the Pins windows, the old moodboards). */
const objectList = (max: number, ok: (x: Record<string, unknown>) => boolean) => (v: unknown): string | undefined => {
  if (typeof v !== "string" || v.length > 500_000) return undefined;
  try {
    const a: unknown = JSON.parse(v);
    return Array.isArray(a) && a.length <= max && a.every((x) => typeof x === "object" && x !== null && ok(x as Record<string, unknown>)) ? v : undefined;
  } catch {
    return undefined;
  }
};
const finiteN = (x: unknown): boolean => typeof x === "number" && Number.isFinite(x);
const colour = (v: unknown): string | undefined => (typeof v === "string" && /^#[0-9a-f]{6}$/i.test(v) ? v : undefined);
/** A colour, or "" for the theme's. */
const colourOrTheme = (v: unknown): string | undefined => (v === "" ? "" : colour(v));

/** Up to eight "#rrggbb" colours, newest first, written as one comma-separated text. */
const colourList = (v: unknown): string | undefined => (typeof v === "string" && v.length <= 8 * 10 && (v === "" || v.split(",").every((c) => /^#[0-9a-f]{6}([0-9a-f]{2})?$/.test(c))) ? v : undefined);

/** A shape's fill or outline as text: "none", "#rrggbb" / "#rrggbbaa", or a gradient as JSON (doc/paint.ts). */
const paint = (v: unknown): string | undefined => (typeof v === "string" && v.length <= 4000 && paintFromText(v) !== undefined ? v : undefined);

/**
 * The memory tier (Phase 8, ADR 0155): how much decoded-picture memory a device gets by default, from the memory it says it has
 * (`navigator.deviceMemory` in GB, Chromium only; elsewhere the usual 384 MB). A phone with 2 GB or less starts at 128 MB, one with 4 GB at 256 MB.
 * Settings > Performance still changes it.
 */
export function decodedMbFor(gb: number | undefined): "128" | "256" | "384" {
  return gb !== undefined && gb <= 2 ? "128" : gb !== undefined && gb <= 4 ? "256" : "384";
}

/** The privacy settings that stay out of a backup unless the person chooses to include them when exporting. */
export const PRIVACY_KEYS: readonly string[] = ["library.hiddenWord", "library.hiddenRemember", "library.hiddenStay", "search.saved.hidden"];
/** Settings no outside caller may change (ADR 0205): the agents' own, and what opens or shows hidden items. */
export const refusedToAgents = (key: string): boolean => key.startsWith("agents.") || key.startsWith("library.hidden") || PRIVACY_KEYS.includes(key);

export const SETTINGS = {
  "dev.tools": { scope: "device", default: false, validate: (v: unknown) => (typeof v === "boolean" ? v : undefined), effect: "restart" } as Def<boolean>,
  "library.hiddenWord": { scope: "device", default: "hidden:", validate: text(40), effect: "immediate" } as Def<string>,
  "library.hiddenRemember": { scope: "device", default: false, validate: bool, effect: "immediate" } as Def<boolean>,
  /** Hidden mode stays on when the library is left (it still ends with Exit, the word deleted, locking, or closing the app). */
  "library.hiddenCopySeconds": { scope: "device", default: 30, validate: range(0, 3600), effect: "immediate" } as Def<number>,
  "library.hiddenStay": { scope: "device", default: false, validate: bool, effect: "immediate" } as Def<boolean>,
  /** AI agents (ADR 0205): an MCP client may run canvast's commands through the canvast tools on this computer. Off until the person turns it on. */
  "agents.on": { scope: "device", default: false, validate: bool, effect: "immediate" } as Def<boolean>,
  /** The pairing code the canvast tools show: only a program that knows it is answered. */
  "agents.code": { scope: "device", default: "", validate: text(32), effect: "immediate" } as Def<string>,
  /** The canvases agents may change: any they made, and others once the person allows each; any at all; or only the one open. */
  "agents.canvases": { scope: "device", default: "ask", validate: oneOf("ask", "any", "open"), effect: "immediate" } as Def<"ask" | "any" | "open">,
  /** Agents may only read (list, search, look): every other command is refused to them. */
  "agents.readOnly": { scope: "device", default: false, validate: bool, effect: "immediate" } as Def<boolean>,
  /** How long the Activity list keeps what was done: until the app closes, or an hour, a day, a week of it (older entries go by themselves). */
  "activity.keep": { scope: "device", default: "session", validate: oneOf("session", "hour", "day", "week"), effect: "immediate" } as Def<"session" | "hour" | "day" | "week">,
  /** The desktop build (ADR 0177): where a file the app deletes from the workspace folder goes. */
  "storage.deleteTo": { scope: "workspace", default: "trash", validate: oneOf("trash", "system", "erase"), effect: "immediate" } as Def<"trash" | "system" | "erase">,
  // The desktop app: a file deleted from the library leaves the folder at once, even while undo on the open canvas could still bring an instance back.
  "storage.trashDays": { scope: "workspace", default: "0", validate: oneOf("0", "30", "90", "365"), effect: "immediate" } as Def<"0" | "30" | "90" | "365">,
  /** Items whose file is gone from the workspace folder (moved out of it or deleted outside the app) leave the library by themselves; off by default. */
  "library.removeMissing": { scope: "workspace", default: false, validate: bool, effect: "immediate" } as Def<boolean>,
  "library.pasteName": { scope: "workspace", default: "pasted-{yyyy}-{mm}-{dd}-{hhmmss}", validate: text(120), effect: "immediate" } as Def<string>,
  "library.hiddenNamesOff": { scope: "device", default: true, validate: bool, effect: "immediate" } as Def<boolean>,
  "storage.autoIndex": { scope: "device", default: true, validate: (v: unknown) => (typeof v === "boolean" ? v : undefined), effect: "immediate" } as Def<boolean>,
  "ui.patternTab": { scope: "device", default: "patterns", validate: oneOf("patterns", "guides"), effect: "immediate" } as Def<"patterns" | "guides">,
  "ui.view": { scope: "device", default: "canvas", validate: oneOf("canvas", "assets", "notes", "painting"), effect: "restart" } as Def<"canvas" | "assets" | "notes" | "painting">,
  "pen.color": { scope: "device", default: "#1f2329", validate: colour, effect: "immediate" } as Def<string>,
  // The colour picker (ADR 0098): which colour model and layout it opens in, and the colours picked lately.
  "colour.model": { scope: "device", default: "okhsv", validate: (v: unknown) => (v === "okhcl" ? "oklch" : oneOf("okhsl", "okhsv", "oklch", "hsv", "hsl", "hsi", "hsy")(v)), effect: "immediate" } as Def<"okhsl" | "okhsv" | "oklch" | "hsv" | "hsl" | "hsi" | "hsy">,
  "colour.view": { scope: "device", default: "wheel", validate: (v: unknown) => (v === "mixer" ? "wheel" : oneOf("wheel", "triangle", "circle", "plane", "sliders")(v)), effect: "immediate" } as Def<"wheel" | "triangle" | "circle" | "plane" | "sliders" | "mixer">,
  // The picker's Sliders switch, and how far its shape and its hues are turned (degrees), as last left (dragged in the picker itself)
  "colour.sliders": { scope: "device", default: false, validate: bool, effect: "immediate" } as Def<boolean>,
  "colour.axis": { scope: "device", default: 0, validate: (v: unknown) => (v === 0 || v === 1 || v === 2 ? v : undefined), effect: "immediate" } as Def<0 | 1 | 2>,
  "colour.square": { scope: "device", default: "sv", validate: (v: unknown) => (v === "sv" || v === "tints" ? v : undefined), effect: "immediate" } as Def<"sv" | "tints">,
  "colour.turnShape": { scope: "device", default: 0, validate: range(0, 360), effect: "immediate" } as Def<number>,
  "colour.turnHue": { scope: "device", default: 0, validate: range(0, 360), effect: "immediate" } as Def<number>,
  // The picker's eyedropper, as the original's colour sampler (set in the picker's own settings): the radius mixed, the blend into the
  // current colour, whether a sample sets the colour
  "colour.sampleRadius": { scope: "device", default: 1, validate: range(1, 900), effect: "immediate" } as Def<number>,
  "colour.sampleBlend": { scope: "device", default: 100, validate: range(0, 100), effect: "immediate" } as Def<number>,
  "colour.sampleUpdate": { scope: "device", default: true, validate: bool, effect: "immediate" } as Def<boolean>,
  "colour.format": { scope: "device", default: "hex", validate: oneOf("hex", "rgb", "oklch"), effect: "immediate" } as Def<"hex" | "rgb" | "oklch">,
  "colour.recent": { scope: "device", default: "#1f2329,#2563eb,#dc2626,#16a34a", validate: colourList, effect: "immediate" } as Def<string>,
  // Saved searches (search/saved.ts): the library's and the canvas search's own lists, as JSON. Not shown in Settings: the search boxes manage them.
  "search.saved.library": { scope: "workspace", default: "[]", validate: validSaved, effect: "immediate" } as Def<string>,
  /** Saved searches made with the Hidden items open: on this device only, never in the workspace folder (their words may name hidden things). */
  "search.saved.hidden": { scope: "device", default: "[]", validate: validSaved, effect: "immediate" } as Def<string>,
  /** Library folders pinned to the top of the Folders list, by id. */
  "library.pinned": { scope: "workspace", default: "[]", validate: idList, effect: "immediate" } as Def<string>,
  /** The moodboards of the reference windows (ADR 0207), from before Pins: read once and made canvases of a board "Pins" (pins/migrate.ts), then emptied. */
  "reference.boards": { scope: "workspace", default: "[]", validate: objectList(100, (b) => typeof b["id"] === "string" && typeof b["name"] === "string" && Array.isArray(b["items"]) && (b["items"] as unknown[]).length <= 1000 && (b["items"] as Array<Record<string, unknown>>).every((i) => typeof i === "object" && i !== null && typeof i["h"] === "string" && finiteN(i["x"]) && finiteN(i["y"]) && finiteN(i["w"]))), effect: "immediate" } as Def<string>,
  /** The Pins windows open on this device, to open again: what each shows (`c`), its opacity (`o`), clicks through it (`t`); the dock keeps where each is. */
  "pins.windows": { scope: "device", default: "[]", validate: objectList(12, (w) => typeof w["c"] === "string" && (w["o"] === undefined || (typeof w["o"] === "number" && w["o"] >= 0.2 && w["o"] <= 1)) && (w["t"] === undefined || typeof w["t"] === "boolean")), effect: "immediate" } as Def<string>,
  /** Concealed library folders, by id: their items are listed only when one of them is opened (a view filter: the folders and items are not changed). */
  "library.concealed": { scope: "workspace", default: "[]", validate: idList, effect: "immediate" } as Def<string>,
  /** Names left as they are in the Library's name check (`id` and the name, a line apart): it does not ask about them by itself again. No row: kept as the check is answered. */
  "library.namesLeft": { scope: "workspace", default: "[]", validate: idList, effect: "immediate" } as Def<string>,
  /** What the name check last used for the characters other systems refuse: `-`, `_`, or `o:` and a character. No row: kept as the check is answered. */
  "library.nameSwap": { scope: "device", default: "-", validate: text(6), effect: "immediate" } as Def<string>,
  "search.saved.canvas": { scope: "workspace", default: "[]", validate: validSaved, effect: "immediate" } as Def<string>,
  /** Saved lists of commands (macros, ADR 0205): the workspace's, so they move with it and its archives; the person and an agent read,
   *  edit and run them by commands (commands/macros.ts). Not shown in Settings: the macro commands manage them. */
  "macros.list": { scope: "workspace", default: "[]", validate: objectList(500, (m) => typeof m["name"] === "string" && (m["name"] as string).length <= 120 && Array.isArray(m["steps"]) && (m["steps"] as unknown[]).length <= 256 && (m["steps"] as Array<Record<string, unknown>>).every((st) => typeof st === "object" && st !== null && typeof st["id"] === "string")), effect: "immediate" } as Def<string>,
  // Shapes and paths (ADR 0099): what the Shape and Path tools make. The outline is not remembered: every session starts with none.
  "shape.kind": { scope: "device", default: "rect", validate: oneOf("rect", "ellipse", "line", "polygon", "star"), effect: "immediate" } as Def<"rect" | "ellipse" | "line" | "polygon" | "star">,
  "shape.fill": { scope: "device", default: "#2563eb", validate: paint, effect: "immediate" } as Def<string>,
  "balloon.fill": { scope: "device", default: "#ffffff", validate: paint, effect: "immediate" } as Def<string>,
  "balloon.stroke": { scope: "device", default: "#000000", validate: paint, effect: "immediate" } as Def<string>,
  "shape.widthPx": { scope: "device", default: 2, validate: range(0.5, 128), effect: "immediate" } as Def<number>,
  "shape.join": { scope: "device", default: "default", validate: oneOf("default", "miter", "round", "bevel"), effect: "immediate" } as Def<"default" | "miter" | "round" | "bevel">,
  "shape.cap": { scope: "device", default: "round", validate: oneOf("butt", "round", "square"), effect: "immediate" } as Def<"butt" | "round" | "square">,
  "shape.dash": { scope: "device", default: "solid", validate: oneOf("solid", "dashed", "dotted"), effect: "immediate" } as Def<"solid" | "dashed" | "dotted">,
  "shape.gapClosePx": { scope: "device", default: 4, validate: range(0, 24), effect: "immediate" } as Def<number>,
  "shape.initialPaint": { scope: "device", default: true, validate: (v: unknown) => (typeof v === "boolean" ? v : undefined), effect: "immediate" } as Def<boolean>,
  "shape.lockRadius": { scope: "device", default: false, validate: (v: unknown) => (typeof v === "boolean" ? v : undefined), effect: "immediate" } as Def<boolean>,
  "shape.align": { scope: "device", default: "centre", validate: oneOf("inside", "centre", "outside"), effect: "immediate" } as Def<"inside" | "centre" | "outside">,
  "shape.sides": { scope: "device", default: 6, validate: (v: unknown) => (Number.isInteger(v) && (v as number) >= 3 && (v as number) <= 24 ? (v as number) : undefined), effect: "immediate" } as Def<number>,
  "shape.tips": { scope: "device", default: 5, validate: (v: unknown) => (Number.isInteger(v) && (v as number) >= 3 && (v as number) <= 24 ? (v as number) : undefined), effect: "immediate" } as Def<number>,
  "balloon.look": { scope: "device", default: "", validate: text(2000), effect: "immediate" } as Def<string>,
  "key.shape": { scope: "device", default: "u", validate: letter, effect: "immediate" } as Def<string>,
  "key.sheet": { scope: "device", default: "c", validate: letter, effect: "immediate" } as Def<string>,
  "key.path": { scope: "device", default: "b", validate: letter, effect: "immediate" } as Def<string>,
  "key.node": { scope: "device", default: "n", validate: letter, effect: "immediate" } as Def<string>,
  "pen.kind": { scope: "device", default: "fine", validate: oneOf(...PEN_KINDS), effect: "immediate" } as Def<PenKind>,
  "pen.taper": { scope: "device", default: "none", validate: oneOf("none", ...TAPERS), effect: "immediate" } as Def<Taper | "none">,
  "pen.wobble": { scope: "device", default: 0, validate: range(0, 100), effect: "immediate" } as Def<number>,
  "pen.widthPx": { scope: "device", default: 3, validate: range(0.5, 128), effect: "immediate" } as Def<number>,
  "pen.stabilizer.on": { scope: "device", default: false, validate: bool, effect: "immediate" } as Def<boolean>,
  "pen.stabilizer.strength": { scope: "device", default: 50, validate: range(0, 100), effect: "immediate" } as Def<number>,
  "pen.followZoom": { scope: "device", default: false, validate: bool, effect: "immediate" } as Def<boolean>,
  "select.ignoreFilling": { scope: "device", default: false, validate: bool, effect: "immediate" } as Def<boolean>,
  "ui.info": { scope: "device", default: "simple", validate: oneOf("simple", "more", "technical", "hidden"), effect: "immediate" } as Def<"simple" | "more" | "technical" | "hidden">,
  "quality.auto": { scope: "device", default: true, validate: bool, effect: "immediate" } as Def<boolean>,
  // An art file's card on a canvas (PSD, Krita, OpenRaster…): "quick" fills it from the small picture the file keeps (a Photoshop file's
  // is about 160 px), "full" from its whole merged picture: sharp at its size, slower and heavier for a large file.
  "quality.artCards": { scope: "device", default: "quick", validate: oneOf("quick", "full"), effect: "immediate" } as Def<"quick" | "full">,
  "quality.level": { scope: "device", default: "full", validate: oneOf("full", "balanced", "fast"), effect: "immediate" } as Def<"full" | "balanced" | "fast">,
  "cache.decodedMb": { scope: "device", default: decodedMbFor(typeof navigator === "undefined" ? undefined : (navigator as { deviceMemory?: number }).deviceMemory), validate: oneOf("128", "256", "384", "768", "1536"), effect: "immediate" } as Def<"128" | "256" | "384" | "768" | "1536">,
  "panel.autoFold": { scope: "device", default: "off", validate: oneOf("off", "all", "latest"), effect: "immediate" } as Def<"off" | "all" | "latest">,
  "panel.keep": { scope: "device", default: 2, validate: range(1, DOCK_PANEL_IDS.length), effect: "immediate" } as Def<number>,
  "ui.dock": { scope: "device", default: "", validate: (v: unknown) => (typeof v === "string" && v.length <= 8000 ? v : undefined), effect: "immediate" } as Def<string>,
  // The painting tool (src/painting/, its link src/ui/painting-host.ts). Everything it keeps is the workspace's: on every device that opens
  // it, in its backups. (Switched on or off as a whole in the code: src/app/packages.ts.)
  /** Its brushes and their settings, colours, pressure curve, stabilizer and recorder settings (the package's own JSON). */
  "painting.prefs": { scope: "workspace", default: "", validate: text(200_000), effect: "immediate" } as Def<string>,
  /** Where its panels are, and the saved layouts (the package's own JSON). */
  "painting.dock": { scope: "workspace", default: "", validate: text(40_000), effect: "immediate" } as Def<string>,
  /** Workspaces of the Painting view: named layouts of its panels the person saved (JSON: name → layout). */
  "painting.workspaces": { scope: "workspace", default: "", validate: text(200_000), effect: "immediate" } as Def<string>,
  "painting.workspacesOff": { scope: "workspace", default: "", validate: text(20_000), effect: "immediate" } as Def<string>,
  /** Its pies, cycling keys, held keys and the rest of its quick keys, as they were edited (the package's own JSON). */
  "painting.quick": { scope: "workspace", default: "", validate: text(100_000), effect: "immediate" } as Def<string>,
  /** The painting shortcuts the person changed, as JSON: command id → keys (settings/keymap.ts keeps the app's in keys.custom). */
  "painting.keys": { scope: "workspace", default: "{}", validate: (v: unknown) => { try { return typeof v === "string" && typeof JSON.parse(v) === "object" ? v : undefined; } catch { return undefined; } }, effect: "immediate" } as Def<string>,
  "painting.folder": { scope: "workspace", default: "Paintings", validate: text(60), effect: "immediate" } as Def<string>,
  /** The library folder that holds brush presets, bundles, tip pictures and patterns, in folders of their own (bundles, brushes…). */
  "painting.resources": { scope: "workspace", default: "Painting resources", validate: text(60), effect: "immediate" } as Def<string>,
  /** A new painting's size in px; 0: the screen's. */
  "painting.width": { scope: "workspace", default: 0, validate: (v: unknown) => (v === 0 ? 0 : range(16, 8192)(v)), effect: "immediate" } as Def<number>,
  "painting.height": { scope: "workspace", default: 0, validate: (v: unknown) => (v === 0 ? 0 : range(16, 8192)(v)), effect: "immediate" } as Def<number>,
  "painting.paper": { scope: "workspace", default: "#ffffff", validate: colour, effect: "immediate" } as Def<string>,
  /** The New Document window as Create left it (resolution, units, background, layers), the documents made last and the saved presets (JSON). */
  "painting.newImage": { scope: "workspace", default: "", validate: text(60_000), effect: "immediate" } as Def<string>,
  /** Minutes between saves while a painting has changes (0: only when you save, close or leave). */
  "painting.autosave": { scope: "workspace", default: 7, validate: range(0, 60), effect: "immediate" } as Def<number>,
  "painting.backupOnSave": { scope: "workspace", default: true, validate: bool, effect: "immediate" } as Def<boolean>,
  "painting.backupCount": { scope: "workspace", default: 1, validate: range(1, 99), effect: "immediate" } as Def<number>,
  "painting.backupSuffix": { scope: "workspace", default: "~", validate: (v: unknown) => (typeof v === "string" && /^[^/\\\s]{1,8}$/.test(v) ? v : undefined), effect: "immediate" } as Def<string>,
  /** How many steps undo keeps. */
  "painting.undoSteps": { scope: "workspace", default: 200, validate: range(10, 1000), effect: "immediate" } as Def<number>,
  /** The painting open last (its library item), opened again when the view is. */
  "painting.sessions": { scope: "workspace", default: "[]", validate: objectList(100, (x) => typeof x["name"] === "string" && x["name"].length <= 200 && Array.isArray(x["items"]) && x["items"].every((h) => typeof h === "string")), effect: "immediate" } as Def<string>,
  "painting.recent": { scope: "workspace", default: "[]", validate: idList, effect: "immediate" } as Def<string>,
  "painting.last": { scope: "workspace", default: "", validate: text(200), effect: "immediate" } as Def<string>,
  /** Whether the painting open last opens again when the view starts (as the original asks what it does when it starts); off: the start page. */
  "painting.reopenLast": { scope: "workspace", default: false, validate: bool, effect: "immediate" } as Def<boolean>,
  /** The selection's bar of actions, shown while there is a selection; pinned: at the bottom of the view. */
  "painting.selectionBar": { scope: "workspace", default: true, validate: bool, effect: "immediate" } as Def<boolean>,
  /** What Show Canvas Only (Tab) hides, as the original's Canvas-only settings: the menus, the toolbar, the panels and toolbox, the
   *  status bar; and whether it goes full screen (the original's title bar). */
  /** The original's General › Tools: zoom levels between powers of two, the drag-zoom read across, the Transform tool after pasting,
   *  and the selection tools' Ctrl and Alt swapped. */
  "painting.zoomSteps": { scope: "workspace", default: 2, validate: range(1, 32), effect: "immediate" } as Def<number>,
  "painting.zoomHorizontal": { scope: "workspace", default: false, validate: bool, effect: "immediate" } as Def<boolean>,
  "painting.pasteTransform": { scope: "workspace", default: false, validate: bool, effect: "immediate" } as Def<boolean>,
  "painting.maxBrushSpeed": { scope: "workspace", default: 30, validate: range(1, 100), effect: "immediate" } as Def<number>,
  "painting.speedSmoothing": { scope: "workspace", default: 3, validate: range(3, 100), effect: "immediate" } as Def<number>,
  "painting.tiltOffset": { scope: "workspace", default: 0, validate: range(-180, 180), effect: "immediate" } as Def<number>,
  "painting.showRootLayer": { scope: "workspace", default: false, validate: bool, effect: "immediate" } as Def<boolean>,
  "painting.clipTo": { scope: "workspace", default: "group", validate: oneOf("group", "layer"), effect: "immediate" } as Def<"group" | "layer">,
  "painting.flowMode": { scope: "workspace", default: "creamy", validate: oneOf("creamy", "hard"), effect: "immediate" } as Def<"creamy" | "hard">,
  "painting.canvasMessages": { scope: "workspace", default: true, validate: bool, effect: "immediate" } as Def<boolean>,
  "painting.zoomMargin": { scope: "workspace", default: 24, validate: range(0, 200), effect: "immediate" } as Def<number>,
  "painting.inputPlain": { scope: "workspace", default: "pan", validate: oneOf("pan", "zoom", "zoomStep", "turn", "turnStep"), effect: "immediate" } as Def<"pan" | "zoom" | "zoomStep" | "turn" | "turnStep">,
  "painting.inputCtrl": { scope: "workspace", default: "zoom", validate: oneOf("pan", "zoom", "zoomStep", "turn", "turnStep"), effect: "immediate" } as Def<"pan" | "zoom" | "zoomStep" | "turn" | "turnStep">,
  "painting.inputShift": { scope: "workspace", default: "turn", validate: oneOf("pan", "zoom", "zoomStep", "turn", "turnStep"), effect: "immediate" } as Def<"pan" | "zoom" | "zoomStep" | "turn" | "turnStep">,
  "painting.inputCtrlAlt": { scope: "workspace", default: "zoomStep", validate: oneOf("pan", "zoom", "zoomStep", "turn", "turnStep"), effect: "immediate" } as Def<"pan" | "zoom" | "zoomStep" | "turn" | "turnStep">,
  "painting.inputShiftAlt": { scope: "workspace", default: "turnStep", validate: oneOf("pan", "zoom", "zoomStep", "turn", "turnStep"), effect: "immediate" } as Def<"pan" | "zoom" | "zoomStep" | "turn" | "turnStep">,
  "painting.pickMerged": { scope: "workspace", default: "ctrl", validate: oneOf("ctrl", "ctrlAlt", "alt", "none"), effect: "immediate" } as Def<"ctrl" | "ctrlAlt" | "alt" | "none">,
  "painting.pickLayer": { scope: "workspace", default: "ctrlAlt", validate: oneOf("ctrl", "ctrlAlt", "alt", "none"), effect: "immediate" } as Def<"ctrl" | "ctrlAlt" | "alt" | "none">,
  "painting.touchPainting": { scope: "workspace", default: "auto", validate: oneOf("auto", "on", "off"), effect: "immediate" } as Def<"auto" | "on" | "off">,
  "painting.maxBrushSize": { scope: "workspace", default: 1000, validate: range(100, 10000), effect: "immediate" } as Def<number>,
  "painting.renameMerged": { scope: "workspace", default: true, validate: bool, effect: "immediate" } as Def<boolean>,
  "painting.renamePasted": { scope: "workspace", default: true, validate: bool, effect: "immediate" } as Def<boolean>,
  "painting.renameDuplicated": { scope: "workspace", default: true, validate: bool, effect: "immediate" } as Def<boolean>,
  "painting.switchSelectionCtrlAlt": { scope: "workspace", default: false, validate: bool, effect: "immediate" } as Def<boolean>,
  /** The colour sampler's preview while it is held, as the original's Color Sampler Shape: none, a ring (its diameter in screen px, its
   *  thickness a share of it, an outline, two bumps inside for more room to compare), or a box left, right or above the pointer. */
  "painting.samplerShape": { scope: "workspace", default: "circle", validate: oneOf("none", "circle", "left", "right", "above"), effect: "immediate" } as Def<string>,
  "painting.samplerDiameter": { scope: "workspace", default: 180, validate: range(1, 400), effect: "immediate" } as Def<number>,
  "painting.samplerThickness": { scope: "workspace", default: 12, validate: range(1, 50), effect: "immediate" } as Def<number>,
  "painting.samplerOutline": { scope: "workspace", default: true, validate: bool, effect: "immediate" } as Def<boolean>,
  "painting.samplerExtra": { scope: "workspace", default: true, validate: bool, effect: "immediate" } as Def<boolean>,
  /** The author profile saved into paintings as their author (Document Information), as the original's; Anonymous saves none. */
  "painting.authorActive": { scope: "workspace", default: "anonymous", validate: oneOf("anonymous", "profile"), effect: "immediate" } as Def<string>,
  "painting.authorNickname": { scope: "workspace", default: "", validate: text(200), effect: "immediate" } as Def<string>,
  "painting.authorFirst": { scope: "workspace", default: "", validate: text(200), effect: "immediate" } as Def<string>,
  "painting.authorLast": { scope: "workspace", default: "", validate: text(200), effect: "immediate" } as Def<string>,
  "painting.authorInitials": { scope: "workspace", default: "", validate: text(200), effect: "immediate" } as Def<string>,
  "painting.authorTitle": { scope: "workspace", default: "", validate: text(200), effect: "immediate" } as Def<string>,
  "painting.authorPosition": { scope: "workspace", default: "", validate: text(200), effect: "immediate" } as Def<string>,
  "painting.authorCompany": { scope: "workspace", default: "", validate: text(200), effect: "immediate" } as Def<string>,
  "painting.authorContact": { scope: "workspace", default: "", validate: text(200), effect: "immediate" } as Def<string>,
  "painting.canvasOnlyMenu": { scope: "workspace", default: true, validate: bool, effect: "immediate" } as Def<boolean>,
  "painting.canvasOnlyToolbar": { scope: "workspace", default: true, validate: bool, effect: "immediate" } as Def<boolean>,
  "painting.canvasOnlyDockers": { scope: "workspace", default: true, validate: bool, effect: "immediate" } as Def<boolean>,
  "painting.canvasOnlyStatus": { scope: "workspace", default: true, validate: bool, effect: "immediate" } as Def<boolean>,
  "painting.canvasOnlyFull": { scope: "workspace", default: true, validate: bool, effect: "immediate" } as Def<boolean>,
  "painting.selectionBarPin": { scope: "workspace", default: false, validate: bool, effect: "immediate" } as Def<boolean>,
  // cursor (the cursor icon the system draws over the painting, the brush outline the view draws; the eraser's when separate)
  "painting.cursorShape": { scope: "workspace", default: "none", validate: oneOf("none", "tool", "arrow", "circle", "crosshair", "triangleRight", "triangleLeft", "blackPixel", "whitePixel"), effect: "immediate" } as Def<"none" | "tool" | "arrow" | "circle" | "crosshair" | "triangleRight" | "triangleLeft" | "blackPixel" | "whitePixel">,
  "painting.outlineShape": { scope: "workspace", default: "preview", validate: oneOf("none", "circle", "preview", "tilt"), effect: "immediate" } as Def<"none" | "circle" | "preview" | "tilt">,
  "painting.outlineWhilePainting": { scope: "workspace", default: true, validate: bool, effect: "immediate" } as Def<boolean>,
  /** The outline follows the size the pen's pressure gives each dab while painting (off: always the brush's full size). */
  "painting.outlineEffectiveSize": { scope: "workspace", default: true, validate: bool, effect: "immediate" } as Def<boolean>,
  "painting.cursorColour": { scope: "workspace", default: "#ff00ff", validate: colour, effect: "immediate" } as Def<string>,
  "painting.eraserSeparate": { scope: "workspace", default: false, validate: bool, effect: "immediate" } as Def<boolean>,
  "painting.eraserCursorShape": { scope: "workspace", default: "eraser", validate: oneOf("none", "tool", "arrow", "circle", "crosshair", "triangleRight", "triangleLeft", "blackPixel", "whitePixel", "eraser"), effect: "immediate" } as Def<"none" | "tool" | "arrow" | "circle" | "crosshair" | "triangleRight" | "triangleLeft" | "blackPixel" | "whitePixel" | "eraser">,
  "painting.eraserOutlineShape": { scope: "workspace", default: "preview", validate: oneOf("none", "circle", "preview", "tilt"), effect: "immediate" } as Def<"none" | "circle" | "preview" | "tilt">,
  "painting.eraserOutlineWhilePainting": { scope: "workspace", default: true, validate: bool, effect: "immediate" } as Def<boolean>,
  "painting.eraserOutlineEffectiveSize": { scope: "workspace", default: true, validate: bool, effect: "immediate" } as Def<boolean>,
  "painting.eraserCursorColour": { scope: "workspace", default: "#80ff80", validate: colour, effect: "immediate" } as Def<string>,
  // tablet
  /** The pressure curve every brush goes through: a preset, or the one drawn in Tool options (custom). */
  "painting.curvePreset": { scope: "workspace", default: "linear", validate: oneOf("linear", "soft", "firm", "custom"), effect: "immediate" } as Def<"linear" | "soft" | "firm" | "custom">,
  // canvas input
  "painting.wheel": { scope: "workspace", default: "zoom", validate: oneOf("zoom", "pan"), effect: "immediate" } as Def<"zoom" | "pan">,
  /** Degrees the canvas turns for each press of 4 or 6. */
  "painting.rotateStep": { scope: "workspace", default: 15, validate: range(1, 90), effect: "immediate" } as Def<number>,
  /** What a press of the right button on the canvas opens: one of the pies (its quick key's id) or nothing. */
  "painting.rightClick": { scope: "workspace", default: "pie.brushes", validate: text(60), effect: "immediate" } as Def<string>,
  // display
  /** The zoom (%) from which the pixel grid shows. */
  "painting.pixelGridFrom": { scope: "workspace", default: 2400, validate: range(100, 6400), effect: "immediate" } as Def<number>,
  "painting.pixelGridColour": { scope: "workspace", default: "#ffffff", validate: colour, effect: "immediate" } as Def<string>,
  "painting.checkerSize": { scope: "workspace", default: 32, validate: range(4, 128), effect: "immediate" } as Def<number>,
  "painting.checkerColour1": { scope: "workspace", default: "#dcdcdc", validate: colour, effect: "immediate" } as Def<string>,
  "painting.checkerColour2": { scope: "workspace", default: "#ffffff", validate: colour, effect: "immediate" } as Def<string>,
  "painting.checkerScroll": { scope: "workspace", default: false, validate: bool, effect: "immediate" } as Def<boolean>,
  /** The painting shown through the graphics card (WebGL2); off, or where it cannot, drawn in 2D. */
  "painting.gpuCanvas": { scope: "workspace", default: true, validate: bool, effect: "immediate" } as Def<boolean>,
  "painting.borderColour": { scope: "workspace", default: "#808080", validate: colour, effect: "immediate" } as Def<string>,
  // colour
  "painting.historySize": { scope: "workspace", default: 20, validate: range(4, 40), effect: "immediate" } as Def<number>,
  // the colour history and the colours from the picture, strips of squares on the Colour panel (the original's colour selector's)
  "painting.historyShow": { scope: "workspace", default: true, validate: bool, effect: "immediate" } as Def<boolean>,
  "painting.historyAlign": { scope: "workspace", default: "vertical", validate: oneOf("vertical", "horizontal"), effect: "immediate" } as Def<"vertical" | "horizontal">,
  "painting.historyLines": { scope: "workspace", default: 1, validate: range(1, 20), effect: "immediate" } as Def<number>,
  "painting.historyPatch": { scope: "workspace", default: 16, validate: range(8, 64), effect: "immediate" } as Def<number>,
  "painting.historyScroll": { scope: "workspace", default: true, validate: bool, effect: "immediate" } as Def<boolean>,
  "painting.historyPerPainting": { scope: "workspace", default: false, validate: bool, effect: "immediate" } as Def<boolean>,
  "painting.commonShow": { scope: "workspace", default: true, validate: bool, effect: "immediate" } as Def<boolean>,
  "painting.commonAlign": { scope: "workspace", default: "horizontal", validate: oneOf("vertical", "horizontal"), effect: "immediate" } as Def<"vertical" | "horizontal">,
  "painting.commonLines": { scope: "workspace", default: 1, validate: range(1, 20), effect: "immediate" } as Def<number>,
  "painting.commonCount": { scope: "workspace", default: 12, validate: range(2, 64), effect: "immediate" } as Def<number>,
  "painting.commonPatch": { scope: "workspace", default: 16, validate: range(8, 64), effect: "immediate" } as Def<number>,
  "painting.commonScroll": { scope: "workspace", default: true, validate: bool, effect: "immediate" } as Def<boolean>,
  "painting.commonAuto": { scope: "workspace", default: false, validate: bool, effect: "immediate" } as Def<boolean>,
  // quick keys (pies, cursor trackers, cycling and held keys)
  /** Seconds that tell a short press from a long one. */
  "painting.quickPress": { scope: "workspace", default: 0.3, validate: range(0.1, 1), effect: "immediate" } as Def<number>,
  "painting.trackerSensitivity": { scope: "workspace", default: 1, validate: range(0.1, 4), effect: "immediate" } as Def<number>,
  /** Px the pointer moves before a tracker starts to change its value. */
  "painting.trackerDeadzone": { scope: "workspace", default: 0, validate: range(0, 200), effect: "immediate" } as Def<number>,
  "painting.pieScale": { scope: "workspace", default: 1, validate: range(0.5, 2), effect: "immediate" } as Def<number>,
  "painting.pieIconScale": { scope: "workspace", default: 1, validate: range(0.5, 2), effect: "immediate" } as Def<number>,
  "painting.pieDeadzoneScale": { scope: "workspace", default: 1, validate: range(0.5, 2), effect: "immediate" } as Def<number>,
  /** Seconds the pies take to fade in. */
  "painting.pieAnimation": { scope: "workspace", default: 0.2, validate: range(0, 1), effect: "immediate" } as Def<number>,
  "painting.pieOpacity": { scope: "workspace", default: 75, validate: range(10, 100), effect: "immediate" } as Def<number>,
  /** Seconds a value's highlight takes to grow in or fade out. */
  "painting.pieLabelAnimation": { scope: "workspace", default: 0.2, validate: range(0, 1), effect: "immediate" } as Def<number>,
  /** The most times a second the pies, trackers and dials are drawn again (0: no limit). */
  "painting.pieFps": { scope: "workspace", default: 60, validate: range(0, 200), effect: "immediate" } as Def<number>,
  /** The size of the pies' words, on top of each pie's own. */
  "painting.pieTextScale": { scope: "workspace", default: 1, validate: range(0.25, 4), effect: "immediate" } as Def<number>,
  /** The pies' highlight is Pie highlight (off: the theme's). */
  "painting.pieActiveOverride": { scope: "workspace", default: true, validate: bool, effect: "immediate" } as Def<boolean>,
  "painting.pieActive": { scope: "workspace", default: "#6496e6", validate: colour, effect: "immediate" } as Def<string>,
  /** The pies' colour; empty: the theme's. */
  "painting.pieBackground": { scope: "workspace", default: "", validate: (v: unknown) => (v === "" ? "" : colour(v)), effect: "immediate" } as Def<string>,
  // panels under the pointer
  /** The pointer's place in a panel kept for the next time it floats (off: the panel is centred on the pointer). */
  "painting.panelRemember": { scope: "workspace", default: false, validate: bool, effect: "immediate" } as Def<boolean>,
  /** A floating panel kept inside the window. */
  "painting.panelKeepInside": { scope: "workspace", default: false, validate: bool, effect: "immediate" } as Def<boolean>,
  /** A floating panel put back (a pinned one back to its place) when the pointer leaves it. */
  "painting.panelPutBack": { scope: "workspace", default: false, validate: bool, effect: "immediate" } as Def<boolean>,
  "ui.stylesOpen": { scope: "device", default: false, validate: bool, effect: "immediate" } as Def<boolean>,
  "ui.tagsOpen": { scope: "device", default: false, validate: bool, effect: "immediate" } as Def<boolean>,
  "ui.bookmarksOpen": { scope: "device", default: false, validate: bool, effect: "immediate" } as Def<boolean>,
  "ui.layersOpen": { scope: "device", default: false, validate: bool, effect: "immediate" } as Def<boolean>,
  "select.alignBox": { scope: "device", default: false, validate: bool, effect: "immediate" } as Def<boolean>,
  "snap.enabled": { scope: "device", default: true, validate: bool, effect: "immediate" } as Def<boolean>,
  "snap.grid": { scope: "device", default: true, validate: bool, effect: "immediate" } as Def<boolean>,
  "snap.reachPx": { scope: "device", default: 8, validate: range(2, 40), effect: "immediate" } as Def<number>,
  "drag.standInFrom": { scope: "device", default: 500, validate: range(1, 100_000), effect: "immediate" } as Def<number>,
  "grid.size": { scope: "device", default: "normal", validate: oneOf("fine", "normal", "coarse"), effect: "immediate" } as Def<"fine" | "normal" | "coarse">,
  "grid.major": { scope: "device", default: "none", validate: oneOf("none", "2", "4", "8"), effect: "immediate" } as Def<"none" | "2" | "4" | "8">,
  "grid.opacity": { scope: "device", default: 100, validate: range(10, 100), effect: "immediate" } as Def<number>,
  "eraser.diameterPx": { scope: "device", default: 16, validate: range(4, 128), effect: "immediate" } as Def<number>,
  "eraser.parts": { scope: "device", default: false, validate: bool, effect: "immediate" } as Def<boolean>,
  "eraser.wholeGroups": { scope: "device", default: true, validate: bool, effect: "immediate" } as Def<boolean>,
  "media.volume": { scope: "device", default: 100, validate: (v: unknown) => (Number.isInteger(v) && (v as number) >= 0 && (v as number) <= 100 ? (v as number) : undefined), effect: "immediate" } as Def<number>,
  "media.step.video": { scope: "device", default: 3, validate: range(0.1, 600), effect: "immediate" } as Def<number>,
  "media.step.audio": { scope: "device", default: 1, validate: range(0.1, 600), effect: "immediate" } as Def<number>,
  "media.step.gif": { scope: "device", default: 1, validate: (v: unknown) => (Number.isInteger(v) && (v as number) >= 1 && (v as number) <= 1000 ? (v as number) : undefined), effect: "immediate" } as Def<number>,
  "ui.theme": { scope: "device", default: "system", validate: oneOf("system", "light", "dark"), effect: "immediate" } as Def<"system" | "light" | "dark">,
  "key.hand": { scope: "device", default: "h", validate: letter, effect: "immediate" } as Def<string>,
  "key.select": { scope: "device", default: "v", validate: letter, effect: "immediate" } as Def<string>,
  "key.pen": { scope: "device", default: "p", validate: letter, effect: "immediate" } as Def<string>,
  "key.lasso": { scope: "device", default: "l", validate: letter, effect: "immediate" } as Def<string>,
  "key.text": { scope: "device", default: "t", validate: letter, effect: "immediate" } as Def<string>,
  "key.note": { scope: "device", default: "m", validate: letter, effect: "immediate" } as Def<string>,
  "key.eraser": { scope: "device", default: "e", validate: letter, effect: "immediate" } as Def<string>,
  // Stepping the selection between items (ADR 0058, 0072): W A S D by default.
  "key.navUp": { scope: "device", default: "w", validate: letter, effect: "immediate" } as Def<string>,
  "key.navLeft": { scope: "device", default: "a", validate: letter, effect: "immediate" } as Def<string>,
  "key.navDown": { scope: "device", default: "s", validate: letter, effect: "immediate" } as Def<string>,
  "key.navRight": { scope: "device", default: "d", validate: letter, effect: "immediate" } as Def<string>,
  "ui.frame": { scope: "device", default: "system", validate: oneOf("system", "off"), effect: "restart" } as Def<"system" | "off">,
  "ui.rememberSize": { scope: "device", default: true, validate: bool, effect: "restart" } as Def<boolean>,
  "ui.hueAdaptive": { scope: "device", default: false, validate: bool, effect: "immediate" } as Def<boolean>,
  "ui.hue": { scope: "device", default: 70, validate: range(0, 360), effect: "immediate" } as Def<number>,
  "ui.vivid": { scope: "device", default: 20, validate: range(0, 150), effect: "immediate" } as Def<number>,
  "ui.pattern": { scope: "device", default: "grid", validate: oneOf("grid", "dots", "scale", "none"), effect: "immediate" } as Def<"grid" | "dots" | "scale" | "none">,
  /** The colour behind the canvas as #rrggbb; empty is the app's own (it follows the theme and the hue dials). */
  "ui.background": { scope: "device", default: "", validate: (v: unknown) => (typeof v === "string" && (v === "" || /^#[0-9a-f]{6}$/.test(v)) ? v : undefined), effect: "immediate" } as Def<string>,
  "ui.corners": { scope: "device", default: "round", validate: oneOf("round", "sharp"), effect: "immediate" } as Def<"round" | "sharp">,
  "ui.density": { scope: "device", default: "compact", validate: oneOf("comfortable", "compact", "dense"), effect: "immediate" } as Def<"comfortable" | "compact" | "dense">,
  // The Notes view (notes, tasks, boards, calendars: src/planner): whether it is offered, and its alarms
  "planner.alarms": { scope: "device", default: true, validate: bool, effect: "immediate" } as Def<boolean>,
  "planner.sound": { scope: "device", default: true, validate: bool, effect: "immediate" } as Def<boolean>,
  "planner.systemAlarms": { scope: "device", default: true, validate: bool, effect: "immediate" } as Def<boolean>,
  "planner.keepRunning": { scope: "device", default: false, validate: bool, effect: "immediate" } as Def<boolean>,
  "planner.weekStart": { scope: "device", default: "monday", validate: oneOf("monday", "sunday"), effect: "immediate" } as Def<"monday" | "sunday">,
  // (the Notes page with only its note: the sidebar and the notes list hidden, kept for the next time)
  "planner.focus": { scope: "device", default: false, validate: (v: unknown) => (typeof v === "boolean" ? v : undefined), effect: "immediate" } as Def<boolean>,
  "planner.calView": { scope: "device", default: "month", validate: oneOf("month", "week", "agenda"), effect: "immediate" } as Def<"month" | "week" | "agenda">,
  "planner.inbox": { scope: "workspace", default: "Inbox", validate: text(120), effect: "immediate" } as Def<string>,
  /** The alarms rung and snoozed, and when they were last looked for (JSON, written by the alarms themselves). */
  "planner.alarmState": { scope: "device", default: "", validate: text(200_000), effect: "immediate" } as Def<string>,
  /** The page of the Notes view open last (Notes, Tasks, Boards, Calendar). */
  // The Notes view's panels' widths, by panel (dragged by their edges).
  "planner.widths": { scope: "device", default: {}, validate: (v: unknown) => (v && typeof v === "object" && !Array.isArray(v) && Object.values(v).every((n) => typeof n === "number" && n >= 0 && n <= 4000) ? (v as Record<string, number>) : undefined), effect: "immediate" } as Def<Record<string, number>>,
  /** The notes open in the Notes view: its tabs and splits (NoteTabs). */
  "planner.tabs": { scope: "device", default: "", validate: text(20000), effect: "immediate" } as Def<string>,
  "planner.tab": { scope: "device", default: "notes", validate: oneOf("notes", "tasks", "boards", "calendar"), effect: "immediate" } as Def<"notes" | "tasks" | "boards" | "calendar">,
  "notes.writeProps": { scope: "workspace", default: false, validate: bool, effect: "immediate" } as Def<boolean>,
  "notes.codeColours": { scope: "device", default: true, validate: bool, effect: "immediate" } as Def<boolean>,
  "notes.codeNumbers": { scope: "device", default: false, validate: bool, effect: "immediate" } as Def<boolean>,
  "notes.wrapSelection": { scope: "device", default: true, validate: bool, effect: "immediate" } as Def<boolean>,
  "notes.copyProperties": { scope: "device", default: false, validate: bool, effect: "immediate" } as Def<boolean>,
  // (off: whatever changes what is typed by itself ships off)
  "notes.saveOnClose": { scope: "device", default: false, validate: bool, effect: "immediate" } as Def<boolean>,
  "notes.cardShows": { scope: "workspace", default: "whole", validate: oneOf("part", "whole"), effect: "immediate" } as Def<"part" | "whole">,
  "library.propTypes": { scope: "workspace", default: "{}", validate: validPropTypes, effect: "immediate" } as Def<string>,
  "notes.autoDates": { scope: "workspace", default: false, validate: bool, effect: "immediate" } as Def<boolean>,
  "notes.createdKey": { scope: "workspace", default: "created", validate: text(64), effect: "immediate" } as Def<string>,
  "notes.modifiedKey": { scope: "workspace", default: "modified", validate: text(64), effect: "immediate" } as Def<string>,
  "notes.dateFormat": { scope: "workspace", default: "YYYY-MM-DDTHH:mm", validate: text(60), effect: "immediate" } as Def<string>,
  "notes.titleKey": { scope: "workspace", default: "title", validate: text(64), effect: "immediate" } as Def<string>,
  "notes.titleFrom": { scope: "workspace", default: "off", validate: oneOf("off", "h1"), effect: "immediate" } as Def<"off" | "h1">,
  /** A save names a note's own file by its title (or first heading), as written; on by default (the owner's choice). Never another file. */
  "notes.nameFromTitle": { scope: "workspace", default: true, validate: bool, effect: "immediate" } as Def<boolean>,
  "notes.cardProps": { scope: "workspace", default: "", validate: text(200), effect: "immediate" } as Def<string>,
  "notes.name": { scope: "workspace", default: "Note {yyyy}-{mm}-{dd} {hhmmss}", validate: text(120), effect: "immediate" } as Def<string>,
  "notes.cardWidth": { scope: "workspace", default: 320, validate: range(120, 1200), effect: "immediate" } as Def<number>,
  "notes.folder": { scope: "workspace", default: "Notes", validate: text(60), effect: "immediate" } as Def<string>,
  "notes.look": { scope: "device", default: "auto", validate: oneOf("auto", "light", "dark"), effect: "immediate" } as Def<"auto" | "light" | "dark">,
  "notes.panelMode": { scope: "device", default: "panel", validate: oneOf("panel", "window"), effect: "immediate" } as Def<"panel" | "window">,
  /** The keys notes are written with: the usual ones, or a modal editor's (Vim, Helix). Was `notes.vim` (on: "vim"). */
  "notes.keys": { scope: "device", default: "normal", validate: oneOf("normal", "vim", "helix"), effect: "immediate" } as Def<"normal" | "vim" | "helix">,
  // Note styles (Settings > Notes): what the note's words, links, tables and headings look like in the editor, its preview and its card;
  // a colour left empty is the theme's.
  "notes.outline": { scope: "device", default: "off", validate: oneOf("off", "left", "right"), effect: "immediate" } as Def<"off" | "left" | "right">,
  "ui.chipsGap": { scope: "device", default: 0, validate: range(0, 240), effect: "immediate" } as Def<number>,
  "notes.propertiesInNote": { scope: "device", default: false, validate: bool, effect: "immediate" } as Def<boolean>,
  "notes.style.boldWeight": { scope: "device", default: 700, validate: range(500, 900), effect: "immediate" } as Def<number>,
  "notes.style.headingColours": { scope: "device", default: "own", validate: oneOf("own", "rainbow"), effect: "immediate" } as Def<"own" | "rainbow">,
  "notes.style.h1Size": { scope: "device", default: 1.9, validate: range(1.1, 3), effect: "immediate" } as Def<number>,
  "notes.style.listGap": { scope: "device", default: 0.3, validate: range(0, 1.2), effect: "immediate" } as Def<number>,
  "notes.style.paragraphGap": { scope: "device", default: 1, validate: range(0, 3), effect: "immediate" } as Def<number>,
  "notes.style.headingAbove": { scope: "device", default: 2, validate: range(0, 5), effect: "immediate" } as Def<number>,
  "notes.style.headingBelow": { scope: "device", default: 0.5, validate: range(0, 3), effect: "immediate" } as Def<number>,
  "notes.style.headingSizes": { scope: "device", default: "steps", validate: oneOf("steps", "same"), effect: "immediate" } as Def<"steps" | "same">,
  "notes.style.boldColour": { scope: "device", default: "", validate: colourOrTheme, effect: "immediate" } as Def<string>,
  "notes.style.italicColour": { scope: "device", default: "", validate: colourOrTheme, effect: "immediate" } as Def<string>,
  "notes.style.boldItalicColour": { scope: "device", default: "", validate: colourOrTheme, effect: "immediate" } as Def<string>,
  "notes.style.internalLinkColour": { scope: "device", default: "", validate: colourOrTheme, effect: "immediate" } as Def<string>,
  "notes.style.externalLinkColour": { scope: "device", default: "", validate: colourOrTheme, effect: "immediate" } as Def<string>,
  "notes.style.tableHeaderColour": { scope: "device", default: "", validate: colourOrTheme, effect: "immediate" } as Def<string>,
  "notes.style.tableCellColour": { scope: "device", default: "", validate: colourOrTheme, effect: "immediate" } as Def<string>,
  "notes.style.tableRowColour": { scope: "device", default: "", validate: colourOrTheme, effect: "immediate" } as Def<string>,
  "notes.style.tableColumnColour": { scope: "device", default: "", validate: colourOrTheme, effect: "immediate" } as Def<string>,
  "notes.style.tableHeaderTextColour": { scope: "device", default: "", validate: colourOrTheme, effect: "immediate" } as Def<string>,
  "notes.style.tableCellTextColour": { scope: "device", default: "", validate: colourOrTheme, effect: "immediate" } as Def<string>,
  "notes.style.checkboxColour": { scope: "device", default: "", validate: colourOrTheme, effect: "immediate" } as Def<string>,
  "notes.style.checkboxRoundness": { scope: "device", default: 4, validate: range(0, 9), effect: "immediate" } as Def<number>,
  "notes.style.bullet": { scope: "device", default: "disc", validate: oneOf("disc", "circle", "square", "dash", "arrow"), effect: "immediate" } as Def<"disc" | "circle" | "square" | "dash" | "arrow">,
  "notes.style.numbering": { scope: "device", default: "decimal", validate: oneOf("decimal", "lower-alpha", "upper-alpha", "lower-roman", "upper-roman"), effect: "immediate" } as Def<"decimal" | "lower-alpha" | "upper-alpha" | "lower-roman" | "upper-roman">,
  "notes.style.h1Colour": { scope: "device", default: "", validate: colourOrTheme, effect: "immediate" } as Def<string>,
  "notes.style.h2Colour": { scope: "device", default: "", validate: colourOrTheme, effect: "immediate" } as Def<string>,
  "notes.style.h3Colour": { scope: "device", default: "", validate: colourOrTheme, effect: "immediate" } as Def<string>,
  "notes.style.h4Colour": { scope: "device", default: "", validate: colourOrTheme, effect: "immediate" } as Def<string>,
  "notes.style.h5Colour": { scope: "device", default: "", validate: colourOrTheme, effect: "immediate" } as Def<string>,
  "notes.style.h6Colour": { scope: "device", default: "", validate: colourOrTheme, effect: "immediate" } as Def<string>,
  "notes.editorMode": { scope: "device", default: "preview", validate: oneOf("live", "source", "preview"), effect: "immediate" } as Def<"live" | "source" | "preview">,
  "assets.edgeWidth": { scope: "device", default: 15, validate: (v: unknown) => (Number.isInteger(v) && (v as number) >= 0 && (v as number) <= 40 ? (v as number) : undefined), effect: "immediate" } as Def<number>,
  "assets.playerHideSeconds": { scope: "device", default: 1.5, validate: (v: unknown) => (typeof v === "number" && v >= 0.5 && v <= 10 ? v : undefined), effect: "immediate" } as Def<number>,
  "assets.slideSeconds": { scope: "device", default: 5, validate: (v: unknown) => (Number.isInteger(v) && (v as number) >= 1 && (v as number) <= 120 ? (v as number) : undefined), effect: "immediate" } as Def<number>,
  "ui.motion": { scope: "device", default: "system", validate: oneOf("system", "reduce", "subtle", "full"), effect: "immediate" } as Def<"system" | "reduce" | "subtle" | "full">,
  "ui.animSpeed": { scope: "device", default: "normal", validate: oneOf("slow", "normal", "fast"), effect: "immediate" } as Def<"slow" | "normal" | "fast">,
  "ui.hints": { scope: "device", default: "all", validate: oneOf("all", "bar", "off"), effect: "immediate" } as Def<"all" | "bar" | "off">,
  /** Where the names of the Actions bar's groups show (ADR 0197): under or over the buttons, always or while the pointer is on the bar, or not at all. */
  "ui.groupNames": { scope: "device", default: "top", validate: oneOf("top", "bottom", "top-hover", "bottom-hover", "off"), effect: "immediate" } as Def<"top" | "bottom" | "top-hover" | "bottom-hover" | "off">,
  "ui.actions": { scope: "device", default: "bottom", validate: oneOf("bottom", "follow"), effect: "immediate" } as Def<"bottom" | "follow">,
  /** How the options of the tool or of what is selected show (ADR 0198): the bar at the top, or value chips just above the selection. */
  /** The bars' places as the app now has them were put in once (1): a value set since (the debug hook, a test) is kept. */
  "ui.barPlaces": { scope: "device", default: 0, validate: range(0, 1), effect: "immediate" } as Def<number>,
  "ui.properties": { scope: "device", default: "near", validate: oneOf("bar", "near"), effect: "immediate" } as Def<"bar" | "near">,
  "ui.names": { scope: "device", default: "all", validate: oneOf("all", "picked", "off"), effect: "immediate" } as Def<"all" | "picked" | "off">,
  "ui.zen": { scope: "device", default: false, validate: (v: unknown) => (typeof v === "boolean" ? v : undefined), effect: "immediate" } as Def<boolean>,
  /** Every shortcut the person changed, as JSON: command id → keys (settings/keymap.ts). Empty: all as they were. */
  "keys.custom": { scope: "device", default: "{}", validate: (v: unknown) => { try { return typeof v === "string" && typeof JSON.parse(v) === "object" ? v : undefined; } catch { return undefined; } }, effect: "immediate" } as Def<string>,
  "key.zen": { scope: "device", default: "z", validate: letter, effect: "immediate" } as Def<string>,
  /** Arrange in a grid makes the grid a sheet with auto layout that keeps it (ADR 0194). Off: a grid once, as before. */
  "arrange.keepTidy": { scope: "device", default: false, validate: (v: unknown) => (typeof v === "boolean" ? v : undefined), effect: "immediate" } as Def<boolean>,
  "arrange.gap": { scope: "device", default: "normal", validate: oneOf("none", "tight", "normal", "wide", "wider"), effect: "immediate" } as Def<"none" | "tight" | "normal" | "wide" | "wider">,
  // Screenshots (ADR 0080).
  "shot.format": { scope: "workspace", default: "webp", validate: oneOf("webp", "png", "jpeg"), effect: "immediate" } as Def<"webp" | "png" | "jpeg">,
  "shot.quality": { scope: "workspace", default: 90, validate: range(10, 100), effect: "immediate" } as Def<number>,
  "shot.pattern": { scope: "device", default: true, validate: (v: unknown) => (typeof v === "boolean" ? v : undefined), effect: "immediate" } as Def<boolean>,
  "shot.interface": { scope: "device", default: false, validate: (v: unknown) => (typeof v === "boolean" ? v : undefined), effect: "immediate" } as Def<boolean>,
  "shot.transparent": { scope: "device", default: false, validate: (v: unknown) => (typeof v === "boolean" ? v : undefined), effect: "immediate" } as Def<boolean>,
  "shot.folder": { scope: "workspace", default: "Screenshots", validate: text(60), effect: "immediate" } as Def<string>,
  "shot.name": { scope: "workspace", default: "{board}-{canvas}-{ddmmyyyy}-{hhmmss}", validate: text(120), effect: "immediate" } as Def<string>,
  "shot.nameStyle": { scope: "workspace", default: "snake", validate: oneOf("snake", "kebab", "camel", "pascal", "keep", "underscores"), effect: "immediate" } as Def<"snake" | "kebab" | "camel" | "pascal" | "keep" | "underscores">,
  "shot.tagsCustom": { scope: "workspace", default: "", validate: text(200), effect: "immediate" } as Def<string>,
  // Edited pictures (ADR 0118): "Make a new picture" of a picture as it looks with its crop and adjustments.
  "edit.format": { scope: "workspace", default: "png", validate: oneOf("webp", "png", "jpeg"), effect: "immediate" } as Def<"webp" | "png" | "jpeg">,
  "edit.quality": { scope: "workspace", default: 92, validate: range(10, 100), effect: "immediate" } as Def<number>,
  "edit.folder": { scope: "workspace", default: "Edited pictures", validate: text(60), effect: "immediate" } as Def<string>,
  "edit.name": { scope: "workspace", default: "{name}-edited", validate: text(120), effect: "immediate" } as Def<string>,
  "edit.nameStyle": { scope: "workspace", default: "keep", validate: oneOf("snake", "kebab", "camel", "pascal", "keep", "underscores"), effect: "immediate" } as Def<"snake" | "kebab" | "camel" | "pascal" | "keep" | "underscores">,
  "edit.tagEdited": { scope: "workspace", default: true, validate: (v: unknown) => (typeof v === "boolean" ? v : undefined), effect: "immediate" } as Def<boolean>,
  "edit.tagSource": { scope: "workspace", default: false, validate: (v: unknown) => (typeof v === "boolean" ? v : undefined), effect: "immediate" } as Def<boolean>,
  "edit.tagInherit": { scope: "workspace", default: true, validate: (v: unknown) => (typeof v === "boolean" ? v : undefined), effect: "immediate" } as Def<boolean>,
  "edit.tagsCustom": { scope: "workspace", default: "", validate: text(200), effect: "immediate" } as Def<string>,
  // Extracted frames (ADR 0081).
  "frame.format": { scope: "workspace", default: "png", validate: oneOf("webp", "png", "jpeg"), effect: "immediate" } as Def<"webp" | "png" | "jpeg">,
  "frame.quality": { scope: "workspace", default: 92, validate: range(10, 100), effect: "immediate" } as Def<number>,
  /** How finely a PDF's page is drawn when extracted, in dots an inch. */
  "frame.pageDpi": { scope: "workspace", default: "300", validate: oneOf("150", "300", "600"), effect: "immediate" } as Def<"150" | "300" | "600">,
  "frame.folder": { scope: "workspace", default: "Extracted frames", validate: text(60), effect: "immediate" } as Def<string>,
  /** Where pages taken out of a PDF or a ZIP (a comic) go: the original's folder, or the extracted frames' folder. */
  "frame.pageTo": { scope: "workspace", default: "source", validate: (v: unknown) => (v === "source" || v === "frames" ? v : undefined), effect: "immediate" } as Def<"source" | "frames">,
  "frame.name": { scope: "workspace", default: "{name}-{position}", validate: text(120), effect: "immediate" } as Def<string>,
  "frame.nameStyle": { scope: "workspace", default: "keep", validate: oneOf("snake", "kebab", "camel", "pascal", "keep", "underscores"), effect: "immediate" } as Def<"snake" | "kebab" | "camel" | "pascal" | "keep" | "underscores">,
  "frame.tagFrame": { scope: "workspace", default: true, validate: (v: unknown) => (typeof v === "boolean" ? v : undefined), effect: "immediate" } as Def<boolean>,
  "frame.tagSource": { scope: "workspace", default: false, validate: (v: unknown) => (typeof v === "boolean" ? v : undefined), effect: "immediate" } as Def<boolean>,
  "frame.tagInherit": { scope: "workspace", default: false, validate: (v: unknown) => (typeof v === "boolean" ? v : undefined), effect: "immediate" } as Def<boolean>,
  "frame.tagsCustom": { scope: "workspace", default: "", validate: text(200), effect: "immediate" } as Def<string>,
  // What is saved to the library from the canvas, each in a folder and with tags of its own: a picture from Export… (ADR 0147), a pattern made by
  // the Pattern panel (ADR 0162, saved by Export… or as SVG) and picked shapes saved as an SVG.
  "export.folder": { scope: "workspace", default: "Exports", validate: text(60), effect: "immediate" } as Def<string>,
  "export.tags": { scope: "workspace", default: "export", validate: text(200), effect: "immediate" } as Def<string>,
  "export.namePattern": { scope: "workspace", default: "{name}", validate: text(120), effect: "immediate" } as Def<string>,
  "export.sizeRule": { scope: "workspace", default: "width", validate: oneOf("width", "height", "long", "scale"), effect: "immediate" } as Def<"width" | "height" | "long" | "scale">,
  "pattern.folder": { scope: "workspace", default: "Patterns", validate: text(60), effect: "immediate" } as Def<string>,
  "pattern.tags": { scope: "workspace", default: "pattern", validate: text(200), effect: "immediate" } as Def<string>,
  "svg.folder": { scope: "workspace", default: "Shapes", validate: text(60), effect: "immediate" } as Def<string>,
  "svg.tags": { scope: "workspace", default: "shape", validate: text(200), effect: "immediate" } as Def<string>,
  "frame.place": { scope: "device", default: false, validate: (v: unknown) => (typeof v === "boolean" ? v : undefined), effect: "immediate" } as Def<boolean>,
  "shot.tagShot": { scope: "workspace", default: true, validate: (v: unknown) => (typeof v === "boolean" ? v : undefined), effect: "immediate" } as Def<boolean>,
  "shot.tagBoard": { scope: "workspace", default: false, validate: (v: unknown) => (typeof v === "boolean" ? v : undefined), effect: "immediate" } as Def<boolean>,
  "shot.tagCanvas": { scope: "workspace", default: false, validate: (v: unknown) => (typeof v === "boolean" ? v : undefined), effect: "immediate" } as Def<boolean>,
  "shot.tagItems": { scope: "workspace", default: false, validate: (v: unknown) => (typeof v === "boolean" ? v : undefined), effect: "immediate" } as Def<boolean>,
  "shot.copy": { scope: "device", default: false, validate: (v: unknown) => (typeof v === "boolean" ? v : undefined), effect: "immediate" } as Def<boolean>,
  "nav.edgePanOn": { scope: "device", default: true, validate: bool, effect: "immediate" } as Def<boolean>,
  "select.listAutoScroll": { scope: "device", default: false, validate: bool, effect: "immediate" } as Def<boolean>,
  "nav.edgePan": { scope: "device", default: 100, validate: range(10, 300), effect: "immediate" } as Def<number>,
  "nav.mode": { scope: "device", default: "view", validate: oneOf(...NAV_MODES), effect: "immediate" } as Def<NavMode>,
  "nav.arrive": { scope: "device", default: "focus", validate: oneOf("focus", "keep"), effect: "immediate" } as Def<"focus" | "keep">,
  // Camera travel (ADR 0163): how the view moves to a bookmark or a previous view.
  "nav.travel": { scope: "device", default: "fly", validate: oneOf("fly", "near", "cut"), effect: "immediate" } as Def<"fly" | "near" | "cut">,
  "nav.speed": { scope: "device", default: "distance", validate: oneOf("distance", "fixed"), effect: "immediate" } as Def<"distance" | "fixed">,
  "nav.ease": { scope: "device", default: "smooth", validate: oneOf("smooth", "linear", "out"), effect: "immediate" } as Def<"smooth" | "linear" | "out">,
  "nav.maxSeconds": { scope: "device", default: 3, validate: range(0.5, 6), effect: "immediate" } as Def<number>,
  "nav.baseSeconds": { scope: "device", default: 0.5, validate: range(0.1, 3), effect: "immediate" } as Def<number>,
  "nav.respectMotion": { scope: "device", default: true, validate: bool, effect: "immediate" } as Def<boolean>,
  "nav.fade": { scope: "device", default: true, validate: bool, effect: "immediate" } as Def<boolean>,
  "tour.speed": { scope: "device", default: "normal", validate: oneOf("slow", "normal", "fast"), effect: "immediate" } as Def<"slow" | "normal" | "fast">,
  "tour.pause": { scope: "device", default: 0, validate: range(0, 10), effect: "immediate" } as Def<number>,
  "lasso.filter": { scope: "device", default: "strokes", validate: oneOf("strokes", "all"), effect: "immediate" } as Def<"strokes" | "all">,
};

export type SettingKey = keyof typeof SETTINGS;
export type SettingValue<K extends SettingKey> = (typeof SETTINGS)[K]["default"];

const DEVICE_KEY = "canvast.settings";
/** When a workspace setting last changed on this device, or the time of the workspace's settings it last took (ms). */
const WS_AT_KEY = "canvast.settings.wsAt";
/** The time of a workspace's settings, as kept with them. */
export const WS_AT = "@at";
const LEGACY_VIEW_KEY = "canvast.view";

export class SettingsStore {
  private readonly values = new Map<string, unknown>();
  private readonly listeners = new Set<(key: SettingKey) => void>();
  private wsAt = 0;
  /** Nothing was stored yet (a new browser, or after Start from scratch): the bars are in the app's own places already (ADR 0198). */
  readonly fresh: boolean = true;
  /** The page was just wiped (Start from scratch): what the page before it wrote last, told late, is not taken back. */
  wiped = false;

  constructor(private readonly storage: Pick<Storage, "getItem" | "setItem" | "removeItem"> | null = safeLocalStorage()) {
    let raw: Record<string, unknown> = {};
    try {
      const text = storage?.getItem(DEVICE_KEY);
      this.fresh = !text;
      const parsed: unknown = text ? JSON.parse(text) : {};
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) raw = parsed as Record<string, unknown>;
      // Before settings existed, the last view was stored on its own.
      // (Vim keys were a switch before: on is "vim")
      if (raw["notes.keys"] === undefined && raw["notes.vim"] === true) raw["notes.keys"] = "vim";
      if (raw["ui.view"] === undefined) {
        const legacy = storage?.getItem(LEGACY_VIEW_KEY);
        if (legacy) raw["ui.view"] = legacy;
      }
    } catch {
      // unreadable or unavailable: defaults
    }
    for (const key of Object.keys(SETTINGS) as SettingKey[]) {
      const v = (SETTINGS[key] as Def<unknown>).validate(raw[key]);
      if (v !== undefined) this.values.set(key, v);
    }
    try {
      const at = Number(storage?.getItem(WS_AT_KEY));
      if (Number.isFinite(at) && at > 0) this.wsAt = at;
    } catch {
      // none
    }
    if (storage && typeof window !== "undefined" && storage === safeLocalStorage()) {
      // view-state: another document's write of the stored settings (another tab, or the page this one was reloaded from), taken as it is
      window.addEventListener("storage", (e) => {
        if (e.storageArea === storage && e.key === DEVICE_KEY) this.takeOutside(e.oldValue, e.newValue);
      });
    }
  }

  /**
   * Another document of canvast wrote the settings: the keys it changed (between what it had and what it wrote) are taken. On a reload,
   * the leaving page's last write can reach the browser's storage after this page read it (Chromium): without this, a setting changed just
   * before the reload came back as it was (B24). Keys this page changed since are not in that diff, so they are kept.
   */
  takeOutside(before: string | null, after: string | null): void {
    if (after === null || this.wiped) return; // (cleared: Start from scratch, which reloads)
    const parse = (t: string | null): Record<string, unknown> => {
      try {
        const v: unknown = t ? JSON.parse(t) : {};
        return v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
      } catch {
        return {};
      }
    };
    const was = parse(before), now = parse(after);
    const taken: SettingKey[] = [];
    for (const key of Object.keys(SETTINGS) as SettingKey[]) {
      const def = SETTINGS[key] as Def<unknown>;
      if (def.scope === "board" || JSON.stringify(was[key]) === JSON.stringify(now[key])) continue;
      const v = def.validate(now[key]);
      const next = v === undefined || v === def.default ? undefined : v;
      if (next === (this.values.has(key) ? this.values.get(key) : undefined)) continue;
      if (next === undefined) this.values.delete(key);
      else this.values.set(key, next);
      taken.push(key);
    }
    if (!taken.length) return;
    internal("settings another page of canvast stored (another tab, or the page before a reload)", () => {
      for (const key of taken) this.touched(key);
      this.save(taken);
      for (const key of taken) for (const fn of this.listeners) fn(key);
    });
  }

  /** A workspace setting changed here: its time, so this device's newer values are not covered by older ones read back. */
  private touched(key: SettingKey): void {
    if ((SETTINGS[key] as Def<unknown>).scope !== "workspace" || this.adopting) return;
    // (always after the time last taken: a change in the same millisecond, or a workspace stamped by a clock ahead, is never covered by it)
    this.setWsAt(Math.max(Date.now(), this.wsAt + 1));
  }

  private setWsAt(at: number): void {
    this.wsAt = at;
    try {
      this.storage?.setItem(WS_AT_KEY, String(at));
    } catch {
      // kept for this session
    }
  }

  /** When this device's workspace settings last changed, or the time of the workspace's it last took. */
  workspaceAt(): number {
    return this.wsAt;
  }

  /** The settings whose value is not the default, as "key = value" (the diagnostic report lists them). */
  changedKeys(): string[] {
    return [...this.values].filter(([k, v]) => v !== (SETTINGS[k as SettingKey] as Def<unknown>).default).map(([k, v]) => `${k} = ${typeof v === "string" && k.startsWith("ui.dock") ? "(layout)" : JSON.stringify(v)}`);
  }

  /** What differs from the defaults, to travel in a backup (ADR 0160). */
  snapshot(): Record<string, unknown> {
    return Object.fromEntries(this.values);
  }

  /** The settings of a backup this device has not set itself: a setting changed here is never overridden. Returns how many were taken. */
  restore(from: unknown): number {
    if (!from || typeof from !== "object" || Array.isArray(from)) return 0;
    let n = 0;
    const taken: SettingKey[] = [];
    for (const key of Object.keys(SETTINGS) as SettingKey[]) {
      if (this.values.has(key) || !(key in from)) continue;
      const v = (SETTINGS[key] as Def<unknown>).validate((from as Record<string, unknown>)[key]);
      if (v === undefined || v === (SETTINGS[key] as Def<unknown>).default) continue;
      this.values.set(key, v);
      this.touched(key);
      taken.push(key);
      n++;
    }
    if (n) {
      this.save(taken);
      for (const key of Object.keys(SETTINGS) as SettingKey[]) for (const fn of this.listeners) fn(key);
    }
    return n;
  }

  /** How many settings `restore` would take. */
  restorable(from: unknown): number {
    if (!from || typeof from !== "object" || Array.isArray(from)) return 0;
    return (Object.keys(SETTINGS) as SettingKey[]).filter((k) => !this.values.has(k) && k in from && (SETTINGS[k] as Def<unknown>).validate((from as Record<string, unknown>)[k]) !== undefined).length;
  }

  /** Whether a value is stored (not the default): lets a build choose its own default. */
  isSet(key: SettingKey): boolean {
    return this.values.has(key);
  }

  get<K extends SettingKey>(key: K): SettingValue<K> {
    return (this.values.has(key) ? this.values.get(key) : SETTINGS[key].default) as SettingValue<K>;
  }

  /** Set a value. An invalid value is rejected (returns false); an unchanged one is not written. */
  set<K extends SettingKey>(key: K, value: SettingValue<K>): boolean {
    const def = SETTINGS[key] as Def<unknown>;
    if (def.scope === "board") throw new Error(`setting ${key} has scope "${def.scope}", which has no storage yet`);
    const v = def.validate(value);
    if (v === undefined) return false;
    if (this.get(key) === v) return true;
    edited(`settings: ${key}`);
    this.values.set(key, v);
    this.touched(key);
    this.save([key]);
    for (const fn of this.listeners) fn(key);
    return true;
  }

  /** Back to the default (a stored value is removed). */
  reset(key: SettingKey): void {
    if (!this.values.delete(key)) return;
    edited(`settings: ${key}`);
    this.touched(key);
    this.save([key]);
    for (const fn of this.listeners) fn(key);
  }

  /** The workspace's settings that are not the default, to keep in the workspace. */
  workspaceValues(): Record<string, unknown> {
    return { ...Object.fromEntries([...this.values].filter(([k]) => (SETTINGS[k as SettingKey] as Def<unknown>).scope === "workspace")), [WS_AT]: this.wsAt };
  }

  /** True while `adoptWorkspace` tells its changes: they came from the workspace, nothing needs writing back. */
  adopting = false;

  /**
   * The workspace's settings as kept there: each takes its value, or its default when the workspace has none. Device settings are untouched.
   * Returns the keys that changed.
   */
  adoptWorkspace(from: Record<string, unknown>): SettingKey[] {
    const at = from[WS_AT];
    this.setWsAt(typeof at === "number" && Number.isFinite(at) ? at : 0);
    const changed: SettingKey[] = [];
    for (const key of Object.keys(SETTINGS) as SettingKey[]) {
      const def = SETTINGS[key] as Def<unknown>;
      if (def.scope !== "workspace") continue;
      const v = def.validate(from[key]);
      const next = v === undefined || v === def.default ? undefined : v;
      if (next === (this.values.has(key) ? this.values.get(key) : undefined)) continue;
      if (next === undefined) this.values.delete(key);
      else this.values.set(key, next);
      changed.push(key);
    }
    if (!changed.length) return changed;
    this.save(changed);
    this.adopting = true;
    try {
      for (const key of changed) for (const fn of this.listeners) fn(key);
    } finally {
      this.adopting = false;
    }
    return changed;
  }

  subscribe(fn: (key: SettingKey) => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  /**
   * Write `keys` (the ones changed here) into what is stored, and nothing else: a value another tab of canvast (or anything else) stored
   * meanwhile is kept, never covered by this tab's older copy of it (B24). A key stored nowhere yet is written too.
   */
  private save(keys: readonly SettingKey[]): void {
    try {
      let stored: Record<string, unknown> = {};
      try {
        const parsed: unknown = JSON.parse(this.storage?.getItem(DEVICE_KEY) || "{}");
        if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) stored = parsed as Record<string, unknown>;
      } catch {
        // unreadable: written whole again
      }
      for (const [k, v] of this.values) if (!(k in stored)) stored[k] = v;
      for (const k of keys) {
        if (this.values.has(k)) stored[k] = this.values.get(k);
        else delete stored[k];
      }
      // (a fresh start's first save says its bars were never elsewhere: nothing to move at the next start)
      this.storage?.setItem(DEVICE_KEY, JSON.stringify({ ...(this.fresh ? { "ui.barPlaces": 1 } : {}), ...stored }));
      this.storage?.removeItem(LEGACY_VIEW_KEY);
      if (this.storage) localWrote(DEVICE_KEY, this.storage); // (and a copy in the workspace's database: local-copy.ts)
    } catch {
      // storage full or blocked: the value stays for this session
    }
  }
}

function safeLocalStorage(): Storage | null {
  try {
    return localStorage;
  } catch {
    return null;
  }
}
