import { PEN_NAMES, TAPER_NAMES } from "./pen-names";
import { mountSharing } from "./share-panel";
import { VIEWS, VIEW_LABELS } from "../colour-picker";
import { integrated, type IntegrationId } from "../integrations";
import { confirmDialog, listDialog, promptDialog } from "./confirm";
import { EXPORT_WORDS } from "./export-words";
import type { SettingRow } from "./share-panel";
import { DOCK_PANEL_IDS } from "../settings/panels";
import type { SettingKey, SettingValue, SettingsStore } from "../settings/settings";
import { openColourPopover } from "./colour-popover";
import { swatchBackground } from "../render/ink";
import { NAME_STYLES } from "../app/screenshot";
import { SETTINGS, refusedToAgents } from "../settings/settings";
import { packageOn, type PackageId } from "../app/packages";
import { FIXED_SHORTCUTS } from "../settings/shortcuts";
import { KEY_COMMANDS, type Keymap, type KeyCommand, comboOfEvent, displayCombo, judge } from "../settings/keymap";
import { esc } from "./format";
import { plural } from "../doc/plural";
import { bindContextMenu } from "./context-menu";
import type { MenuItem } from "./more-menu";
import { syncScroll } from "./bar";
declare const __CANVAST_VERSION__: string;
import NOTICES from "../../THIRD_PARTY_NOTICES.md";
import { capabilities, clearErrorLog, diagnosticReport, errorLog, onErrorLog } from "../app/diagnostics";
import { ICONS } from "./icons";
import { logoSvg } from "./brand";
import { desktopBridge } from "../storage/desktop-bridge";
import { commands, pressCommand, runCommand } from "../commands/registry";
import type { Command, OptionSpec, Risk } from "../commands/types";
import { markCommands } from "../commands/from-bars";
import { injectStyles, renderMarkdown } from "../markdown-editor";
import { DOC_CSS } from "../markdown-editor/style";

const errorLine = (e: { at: number; what: string }): string => `<li><time>${new Date(e.at).toLocaleTimeString()}</time> ${esc(e.what)}</li>`;
/** This session's errors, the newest first (the About page's list; also the painting's Help › Show canvast log). */
export function errorsDialog(): void {
  listDialog({ title: "Errors this session", testid: "about-errors-dialog", lines: ["The newest first."], body: () => `<ul class="set-errors">${[...errorLog()].reverse().map(errorLine).join("") || "<li>None</li>"}</ul>` });
}

/** The desktop build (ADR 0177): the workspace is a folder, so what Settings says about storage, privacy and the page differs. */
/** A row for something that is not a stored setting (Sharing's), with the settings rows' look. */
export const plainRowHtml: SettingRow = (o) =>
  `<div class="set-row is-plain"><div class="set-words"><label${o.id ? ` for="${o.id}"` : ""}><span class="set-label">${o.label}</span><span class="set-help">${o.help}</span></label></div><div class="set-control">${o.control}</div></div>`;
const DESKTOP = !!desktopBridge();
/** How many pies of your own there are (the painting's quick keys, kept in their setting). */
function madePies(raw: unknown): number {
  try {
    const q = JSON.parse(String(raw ?? "")) as { pies?: Array<{ made?: boolean }> };
    return (q.pies ?? []).filter((p) => p.made).length;
  } catch {
    return 0;
  }
}
/** How many quick keys of your own there are (held, cycling, tracking or dial keys). */
function madeKeys(raw: unknown): number {
  try {
    return ((JSON.parse(String(raw ?? "")) as { keys?: unknown[] }).keys ?? []).length;
  } catch {
    return 0;
  }
}
/** Every quick key that is not a pie, the fixed ones and your own (yours edited, renamed or deleted here). */
function showKeys(): void {
  let list: Array<{ id: string; name: string; type: string; made: boolean }> = [];
  const TYPES: Record<string, string> = { held: "Held key", cycle: "Cycling key", tracker: "Cursor tracker", rotation: "Rotation dial", temporary: "Held key", preview: "Preview", under: "Panel" };
  const load = (refresh: () => void): void => void runCommand("painting.keyList").then((r) => {
    if (r.ok && Array.isArray(r.value)) (list = r.value as typeof list), refresh();
  });
  const d = listDialog({
    title: "Quick keys",
    testid: "keys-dialog",
    lines: ["The fixed keys first, then yours. Give a key a shortcut in Settings > Shortcuts; yours are set up with Edit."],
    body: () => list.map((k) => plainRowHtml({ label: esc(k.name), help: `${esc(TYPES[k.type] ?? k.type)}${k.made ? " · yours" : " · fixed"}`, control: k.made ? `<button type="button" class="set-reset" data-key-edit="${esc(k.id)}" aria-label="Edit ${esc(k.name)}" title="Edit">${ICONS.settings}</button><button type="button" class="set-reset" data-key-rename="${esc(k.id)}" aria-label="Rename ${esc(k.name)}" title="Rename">${ICONS.textCursorInput}</button><button type="button" class="set-reset" data-key-del="${esc(k.id)}" aria-label="Delete ${esc(k.name)}" title="Delete">${ICONS.trash2}</button>` : "" })).join(""),
    onClick: (target, refresh) => {
      const ed = target.closest<HTMLElement>("[data-key-edit]"), ren = target.closest<HTMLElement>("[data-key-rename]"), del = target.closest<HTMLElement>("[data-key-del]");
      const k = list.find((x) => x.id === (ed?.dataset["keyEdit"] ?? ren?.dataset["keyRename"] ?? del?.dataset["keyDel"]));
      if (!k) return;
      if (ed) void runCommand("painting.keyEdit", { id: k.id });
      if (ren) void promptDialog({ title: "Rename quick key", lines: ["Its name, as Settings > Shortcuts shows it."], value: k.name, confirmLabel: "Rename" }).then((n) => {
        if (n?.trim()) void runCommand("painting.keyRename", { id: k.id, name: n }).then(() => load(refresh));
      });
      if (del) void confirmDialog({ title: `Delete “${k.name}”?`, lines: ["The key and its shortcut go; the fixed keys stay."], confirmLabel: "Delete", danger: true }).then((yes) => {
        if (yes) void runCommand("painting.keyDelete", { id: k.id }).then(() => load(refresh));
      });
    },
  });
  load(d.refresh);
}
/** Every pie, the fixed ones and your own (yours renamed or deleted here), in a list of its own: a list that grows is never on the page. */
function showPies(): void {
  let list: Array<{ id: string; name: string; kindName: string; made: boolean }> = [];
  const load = (refresh: () => void): void => void runCommand("painting.pieList").then((r) => {
    if (r.ok && Array.isArray(r.value)) (list = r.value as typeof list), refresh();
  });
  const d = listDialog({
    title: "Pies",
    testid: "pies-dialog",
    lines: ["The fixed pies first, then yours. Give a pie a key in Settings > Shortcuts; its values are set in the pie itself."],
    body: () => list.map((p) => plainRowHtml({ label: esc(p.name), help: `${esc(p.kindName)}${p.made ? " · yours" : " · fixed"}`, control: p.made ? `<button type="button" class="set-reset" data-pie-rename="${esc(p.id)}" aria-label="Rename ${esc(p.name)}" title="Rename">${ICONS.textCursorInput}</button><button type="button" class="set-reset" data-pie-del="${esc(p.id)}" aria-label="Delete ${esc(p.name)}" title="Delete">${ICONS.trash2}</button>` : "" })).join(""),
    onClick: (target, refresh) => {
      const ren = target.closest<HTMLElement>("[data-pie-rename]"), del = target.closest<HTMLElement>("[data-pie-del]");
      const pie = list.find((p) => p.id === (ren?.dataset["pieRename"] ?? del?.dataset["pieDel"]));
      if (!pie) return;
      if (ren) void promptDialog({ title: "Rename pie", lines: ["Its name, as Settings > Shortcuts shows it."], value: pie.name, confirmLabel: "Rename" }).then((n) => {
        if (n?.trim()) void runCommand("painting.pieRename", { id: pie.id, name: n }).then(() => load(refresh));
      });
      if (del) void confirmDialog({ title: `Delete “${pie.name}”?`, lines: ["The pie and its key go; the fixed pies stay."], confirmLabel: "Delete", danger: true }).then((yes) => {
        if (yes) void runCommand("painting.pieDelete", { id: pie.id }).then(() => load(refresh));
      });
    },
  });
  load(d.refresh);
}
/** A setting's words as the desktop build needs them (it has an app window, not a tab or an address). */
const forDesktop = (text: string): string =>
  DESKTOP ? text.replace(/until the tab closes/g, "until the app closes").replace(/until this tab is closed or reloaded/g, "until the app is closed or reloaded").replace(/ An address ending in #debug turns it on for one session\./g, "") : text;

/**
 * The Settings view (ADR 0048, engineering plan §14.40): a tabbed page, one of the three top-level views. Every row is one declared
 * setting (settings/settings.ts): its label, a control that fits its type, where it applies (scope), and a reset to the default.
 * Rows read and write the same store the toolbars use, so a change made here shows there and the other way round.
 */
type Control =
  | { kind: "toggle" }
  | { kind: "range"; min: number; max: number; step: number; unit?: string; /** A hue slider (rainbow track) with named presets, applied while dragging. */ hue?: ReadonlyArray<[name: string, degrees: number]>; /** A setting that makes the hue follow the canvas background instead (one more chip after the presets). */ adaptive?: SettingKey; /** Applied while dragging, not on release. */ live?: boolean }
  | { kind: "select"; options: ReadonlyArray<[value: string, label: string]> }
  | { kind: "colour" }
  | { kind: "text"; max: number; placeholder?: string; /** Suggests the library's folders as it is typed (a folder files into by name). */ folders?: true };

interface Row {
  readonly key: SettingKey;
  readonly label: string;
  /** One line: what it is. The rest goes in `more`. */
  readonly help?: string;
  /** The whole story, under the row's More. */
  readonly more?: string;
  readonly control: Control;
  /** Greyed out, saying why, while another setting makes it do nothing (Fixed quality while Adaptive quality is on). */
  /** Greyed out while another setting has this value (or one of these values). */
  readonly offWhen?: { readonly key: SettingKey; readonly is: unknown; readonly why: string };
}

interface Tab {
  readonly id: string;
  readonly label: string;
  readonly rows?: readonly Row[];
  /** An integration's tab: shown only in a build that carries it (src/integrations). */
  readonly integration?: IntegrationId;
  /** A package's tab: shown only while the package is on (src/app/packages.ts). */
  readonly package?: PackageId;
}

/** The Note styles card's sample: every style it sets, drawn as a note's preview is. Its look comes from the same --me-* values the settings
 *  set on every note, so a change shows at once, with nothing drawn again (the scroll stays where it is). */
const NOTE_SAMPLE = `# Heading 1
## Heading 2
### Heading 3
#### Heading 4
##### Heading 5
###### Heading 6

Words in **bold**, in *italic* and in ***bold italic***, a [[linked note]] and a [web link](https://example.com).

- A list item
- Another one
- [ ] A task
- [x] A task done

1. A numbered item
2. The next one

| Heading | Cell |
| --- | --- |
| A row | A cell |
| A row | A cell |
`;
// (its place on the card; the page itself is drawn in a shadow root of its own, `drawNoteSample`, so no rule of the Settings page (its own
// h2, h3, h4) reaches its headings: what it shows is what a note shows. The --me-* values are inherited through, from the host's `.me`.)
const noteSampleHtml = (): string => `<div class="me set-note-sample" data-testid="note-style-sample" aria-hidden="true"></div>`;
function drawNoteSample(root: ParentNode): void {
  const host = root.querySelector<HTMLElement>(".set-note-sample");
  if (!host || host.shadowRoot) return;
  injectStyles(); // (the editor's tokens on .me, before any note was opened)
  // (the app's one checkbox, as a note's task boxes have it: its rules taken from the page's stylesheet, so the sample never keeps a copy)
  host.attachShadow({ mode: "open" }).innerHTML = `<style>${DOC_CSS}\n${pageRulesWith('input[type="checkbox"]')}</style><div class="me"><div class="me-doc" inert>${renderMarkdown(NOTE_SAMPLE)}</div></div>`;
}
/** The page's style rules whose selector names `part`, as text (for a shadow root that must look as the page does). */
function pageRulesWith(part: string): string {
  const rules: string[] = [];
  for (const sheet of document.styleSheets) {
    let list: CSSRuleList;
    try { list = sheet.cssRules; } catch { continue; } // (a sheet of another origin cannot be read)
    for (const r of list) if (r instanceof CSSStyleRule && r.selectorText.includes(part)) rules.push(r.cssText);
  }
  return rules.join("\n");
}

/** Cards drawn after a tab's own cards (its Links in notes too): the long list of how notes look, at the bottom of Notes. */
const LAST_CARDS = new Set(["Note styles"]);

/** The painting cursor's icons and outline shapes, named as Settings › Cursor names them in the original (src/painting/cursor.ts draws them). */
const CURSOR_ICONS: [string, string][] = [["none", "No cursor"], ["tool", "Tool icon"], ["arrow", "Arrow"], ["circle", "Small circle"], ["crosshair", "Crosshair"], ["triangleRight", "Triangle righthanded"], ["triangleLeft", "Triangle lefthanded"], ["blackPixel", "Black pixel"], ["whitePixel", "White pixel"]];
const ERASER_ICONS: [string, string][] = [...CURSOR_ICONS, ["eraser", "Eraser"]];
const OUTLINE_SHAPES: [string, string][] = [["none", "No outline"], ["circle", "Circle outline"], ["preview", "Preview outline"], ["tilt", "Tilt outline"]];
/** What a view drag can do in the painting (Settings › Painting, as the original's Canvas Input Settings). */
const VIEW_DRAGS: ReadonlyArray<[string, string]> = [["pan", "Pan"], ["zoom", "Zoom"], ["zoomStep", "Zoom in steps"], ["turn", "Rotate"], ["turnStep", "Rotate in steps"]];
/** The keys held with a press that pick a colour in the painting (Settings › Painting, as the original's Canvas Input Settings). */
export const PICK_KEYS: ReadonlyArray<[string, string]> = [["ctrl", "Ctrl"], ["ctrlAlt", "Ctrl+Alt"], ["alt", "Alt"], ["none", "Off"]];
const SAMPLER_NOT_CIRCLE = { key: "painting.samplerShape", is: ["none", "left", "right", "above"], why: "Only for the Circle sampler shape." } as const;
const EFFECTIVE_SIZE = "Dynamically adjust outline to match the effective size of the brush. (For example, as brush size changes due to pen pressure.)";
const HISTORY_OFF = { key: "painting.historyShow", is: false, why: "Show colour history is off" } as const;
const COMMON_OFF = { key: "painting.commonShow", is: false, why: "Image colours is off" } as const;
const ERASER_OFF = { key: "painting.eraserSeparate", is: false, why: "Use separate settings for eraser is off" } as const;

/** Where a card of rows begins: a row named here starts a new card, titled so, and the rows after it stay in that card. A tab with none is one card. */
const CARD_STARTS: Partial<Record<SettingKey, string>> = {
  "painting.folder": "General",
  "painting.cursorShape": "Cursor",
  "painting.curvePreset": "Tablet",
  "painting.wheel": "Canvas input",
  "painting.gpuCanvas": "Display",
  "painting.panelRemember": "Panels at pointer",
  "painting.historyShow": "Colour history",
  "painting.commonShow": "Image colours",
  "painting.quickPress": "Quick keys",
  "pen.kind": "Drawing",
  "pen.taper": "Drawing",
  "pen.wobble": "Drawing",
  "lasso.filter": "Selecting and arranging",
  "shape.initialPaint": "Shapes",
  "eraser.diameterPx": "Eraser",
  "colour.model": "Colour picker",
  "media.volume": "Players",
  "assets.edgeWidth": "Library viewer",
  "panel.autoFold": "Panels",
  "notes.panelMode": "Editor",
  "notes.name": "New notes",
  "notes.cardShows": "Cards and previews",
  "notes.style.h1Size": "Note styles",
  "notes.writeProps": "Properties",
  "library.removeMissing": "Files in the workspace",
  "library.pasteName": "Pasted pictures",
  "nav.edgePanOn": "Dragging",
  "select.listAutoScroll": "Ctrl list",
  "nav.mode": "Step keys",
  "tour.speed": "Tours",
  "frame.format": "Extracted frames",
  "edit.format": "Edited pictures",
  "export.folder": "Exported pictures",
  "pattern.folder": "Saved patterns",
  "svg.folder": "Saved shapes",
  "shot.format": "The picture",
  "shot.folder": "Where it goes and its name",
  "shot.tagShot": "Tags",
  "ui.theme": "Colour",
  "ui.info": "Canvas and info bar",
  "ui.density": "Size and comfort",
  "ui.zen": "Focus",
  "quality.auto": "Drawing quality",
  "cache.decodedMb": "Memory",
  "ui.motion": "Animation",
  "nav.travel": "Camera travel",
};
/** Rows into cards (a title on a card only when the tab has more than one). */
function cardsOf(rows: readonly Row[]): Array<{ title: string; rows: Row[] }> {
  const cards: Array<{ title: string; rows: Row[] }> = [];
  for (const r of rows) {
    const start = CARD_STARTS[r.key];
    if (start !== undefined || cards.length === 0) cards.push({ title: start ?? "", rows: [] });
    cards[cards.length - 1]!.rows.push(r);
  }
  return cards.length > 1 ? cards : cards.map((c) => ({ ...c, title: "" }));
}

/** The tabs in the sidebar, in groups. */
/** The icon of each tab (Screenshot shares the camera of the Screenshot button). */
const TAB_ICON: Record<string, keyof typeof ICONS> = { drawing: "tabDrawing", navigation: "tabNavigation", shortcuts: "tabShortcuts", media: "tabMedia", library: "tabLibrary", notes: "tabNotes", saving: "tabSaving", screenshot: "camera", appearance: "tabAppearance", panels: "tabPanels", performance: "tabPerformance", storage: "tabStorage", sharing: "tabSharing", privacy: "tabPrivacy", agents: "tabAgents", about: "tabAbout", develop: "tabDevelop", painting: "painting" };

const TAB_GROUPS: ReadonlyArray<readonly [title: string, ids: readonly string[]]> = [
  ["Working", ["drawing", "navigation", "shortcuts", "painting"]],
  ["Library", ["notes", "saving"]],
  ["Media", ["media", "screenshot"]],
  ["Interface", ["appearance", "performance"]],
  ["App", ["storage", "sharing", "privacy", "agents", "about", "develop"]],
];

const SCOPE_LABEL = { device: "This device", workspace: "This workspace", board: "This board" } as const;

/** A pointer that can hover (a mouse, a pen over a tablet): choices that show things on hover are not offered on a touch screen alone. */
const CAN_HOVER = typeof matchMedia === "function" && matchMedia("(any-hover: hover)").matches;

const ALL_TABS: readonly Tab[] = [
  {
    id: "drawing",
    label: "Drawing and selection",
    rows: [
      { key: "pen.kind", label: "Pen", help: "The pen new strokes are drawn with.", control: { kind: "select", options: PEN_NAMES } },
      { key: "pen.taper", label: "Pen taper", help: "Thin where a stroke starts, where it ends, or both.", control: { kind: "select", options: TAPER_NAMES } },
      { key: "pen.wobble", label: "Hand-drawn", help: "How much the line shakes, as drawn by an unsteady hand.", control: { kind: "range", min: 0, max: 100, step: 1, unit: "%" } },
      { key: "pen.color", label: "Pen colour", help: "Opens the colour picker. The colours you used lately are under the picker.", control: { kind: "colour" } },
      { key: "pen.widthPx", label: "Pen size", help: "On screen, in pixels, when you draw.", control: { kind: "range", min: 0.5, max: 128, step: 0.5, unit: "px" } },
      { key: "pen.followZoom", label: "Pen follows zoom", help: "Keep the pen's size on the canvas when you zoom, instead of on the screen.", control: { kind: "toggle" } },
      { key: "pen.stabilizer.on", label: "Stabilizer", help: "Smooth the line while you draw.", control: { kind: "toggle" } },
      { key: "pen.stabilizer.strength", label: "Stabilizer strength", control: { kind: "range", min: 0, max: 100, step: 1, unit: "%" } },
      { key: "lasso.filter", label: "Lasso selects", control: { kind: "select", options: [["strokes", "Strokes only"], ["all", "Everything it contains"]] } },
      { key: "select.ignoreFilling", label: "Ignore filling objects", help: "A click on a picture or a text's empty area selects what is behind it.", control: { kind: "toggle" } },
      { key: "select.alignBox", label: "Align to selection", help: "Align and distribute against the selection's box, not each object's own bounds.", control: { kind: "toggle" } },
      { key: "arrange.gap", label: "Grid gap", help: "How far apart Arrange in a grid puts the objects, as a part of the largest object. Also in the Arrange menu.", control: { kind: "select", options: [["none", "None"], ["tight", "Tight"], ["normal", "Normal"], ["wide", "Wide"], ["wider", "Wider"]] } },
      { key: "arrange.keepTidy", label: "Arrange keeps tidy", help: "Arrange in a grid makes a sheet with auto layout that keeps the grid. Also in the Arrange menu.", more: "On: Arrange in a grid puts the objects on a new sheet with auto layout, a grid in the order chosen, which stays a grid as objects are added, removed or resized. Off (the default): the objects are put in a grid once. Also Keep it tidy in the Arrange menu.", control: { kind: "toggle" } },
      { key: "snap.enabled", label: "Snap and guides", help: "What moves or changes size snaps to other objects, to a group's box, and to the grid.", control: { kind: "toggle" } },
      { key: "snap.grid", label: "Snap to grid", help: "The lines of the canvas pattern catch too, when one is shown.", control: { kind: "toggle" } },
      { key: "drag.standInFrom", label: "Grey drag from", help: "From this many things, a drag shows one grey rectangle round them, and they are drawn once let go.", more: "Drawing tens of thousands of things for the drag held it up for a moment as it began and as it ended. With so many, the drag shows one solid grey rectangle, the box round all of them (what a sheet cuts off left out), and they are drawn in their new place once let go.", control: { kind: "range", min: 1, max: 100000, step: 1 } },
      { key: "snap.reachPx", label: "Snap distance", help: "How near, on screen, snapping catches.", control: { kind: "range", min: 2, max: 40, step: 1, unit: "px" } },
      { key: "shape.initialPaint", label: "Initial keeps paint", help: "Set and Reset also keep a shape's fill, outline, opacity and blend.", more: "When you Set or Update a shape's initial state, its fill, outline and its options, opacity and blend are saved with it (the shape, its size, rotation, points, ratio, radius and smoothing always are), and Reset puts them back. Off: only the geometry is saved and Reset leaves the paint as it is. A state saved while this was off has no paint until you Update it.", control: { kind: "toggle" } },
      { key: "shape.gapClosePx", label: "Gap closing", help: "How wide an opening Fill gaps may close, on screen. 0: only closed places.", more: "Fill gaps and Fill a gap also fill a place left open by a slit up to this wide on the screen (at the zoom you are at); the fill stops at the slit. 0: only places closed in all round.", control: { kind: "range", min: 0, max: 24, step: 1, unit: "px" } },
      { key: "eraser.diameterPx", label: "Eraser size", control: { kind: "range", min: 4, max: 128, step: 1, unit: "px" } },
      { key: "eraser.wholeGroups", label: "Erase whole groups", control: { kind: "toggle" } },
      { key: "colour.model", label: "Colour picker model", help: "All three are even to the eye; they differ in how they reach a screen's limits.", more: "OKHSL and OKHSV keep every slider inside the colours a screen can show; OKLCH is OKLab's own lightness, chroma and hue, as CSS oklch() writes them, and stops chroma where a screen cannot show more. All three are even to the eye: the same step looks like the same change of colour.", control: { kind: "select", options: [["okhsv", "OKHSV (hue, saturation, value)"], ["okhsl", "OKHSL (hue, saturation, lightness)"], ["oklch", "OKLCH (hue, chroma, lightness)"]] } },
      { key: "colour.view", label: "Colour picker layout", help: "A wheel with a square or triangle, a disc, a square and hue bar, or sliders. The Sliders button adds sliders to any.", control: { kind: "select", options: VIEWS.map((v) => [v, VIEW_LABELS[v]] as [string, string]) } },
      { key: "colour.format", label: "Colour picker text", help: "How the colour is written in the picker's text field. Any of them can be typed or pasted.", control: { kind: "select", options: [["hex", "Hex (#2563eb)"], ["rgb", "RGB (rgb(37 99 235))"], ["oklch", "OKLCH (oklch(0.55 0.19 262))"]] } },
    ],
  },
  {
    id: "painting",
    label: "Painting",
    package: "painting",
    rows: [
      { key: "painting.folder", label: "Paintings folder", help: "Where new paintings and timelapses are filed. Empty: in no folder.", control: { kind: "text", max: 60, placeholder: "Paintings", folders: true } },
      { key: "painting.resources", label: "Resource folder", help: "A library folder for brushes, bundles and patterns, each in a folder of its own inside it.", control: { kind: "text", max: 60, placeholder: "Painting resources", folders: true } },
      { key: "painting.reopenLast", label: "Reopen last painting", help: "When the painting tool starts, the painting open last opens again. Off: the start page, with no painting open.", control: { kind: "toggle" } },
      { key: "painting.width", label: "New painting width", help: "In px. 0: as wide as the screen.", control: { kind: "range", min: 0, max: 8192, step: 16, unit: "px" } },
      { key: "painting.height", label: "New painting height", help: "In px. 0: as tall as the screen.", control: { kind: "range", min: 0, max: 8192, step: 16, unit: "px" } },
      { key: "painting.paper", label: "Paper colour", help: "The bottom layer of a new painting.", control: { kind: "colour" } },
      { key: "painting.autosave", label: "Autosave every", help: "Minutes between autosave copies (name-autosave.kra, beside it). Your file changes only when you save. 0: off.", control: { kind: "range", min: 0, max: 60, step: 1, unit: "min" } },
      { key: "painting.backupOnSave", label: "Backup on saving", help: "Before a save writes over the file, the file as it was is kept beside it.", control: { kind: "toggle" } },
      { key: "painting.backupCount", offWhen: { key: "painting.backupOnSave", is: false, why: "Backup on saving is off" }, label: "Backups kept", help: "1: one backup (name~). More: numbered ones, name.1~ the newest.", control: { kind: "range", min: 1, max: 99, step: 1 } },
      { key: "painting.backupSuffix", offWhen: { key: "painting.backupOnSave", is: false, why: "Backup on saving is off" }, label: "Backup suffix", help: "Put after a backup's name.", control: { kind: "text", max: 8, placeholder: "~" } },
      { key: "painting.undoSteps", label: "Undo steps", help: "How many steps back Ctrl+Z can go (fewer when they would fill the memory).", control: { kind: "range", min: 10, max: 1000, step: 10 } },
      { key: "painting.maxBrushSize", label: "Maximum brush size", help: "The largest brush, in px.", control: { kind: "range", min: 100, max: 10000, step: 100, unit: "px" } },
      { key: "painting.renameMerged", label: "“Merged” names", help: "Merged layers get “Merged” after the name.", control: { kind: "toggle" } },
      { key: "painting.renamePasted", label: "“(pasted)” names", help: "Pasted layers get “(pasted)” after the name.", control: { kind: "toggle" } },
      { key: "painting.renameDuplicated", label: "“Copy of” names", help: "Duplicated layers get “Copy of” before the name.", control: { kind: "toggle" } },
      { key: "painting.clipTo", label: "Clipping", help: "What a layer that inherits alpha shows through.", more: "Everything under it in its group (the original's way), or only the layer right under it (as most painting programs and PSD files do).", control: { kind: "select", options: [["group", "Whole group under"], ["layer", "Layer under"]] } },
      { key: "painting.showRootLayer", label: "Show root layer", help: "A row at the top of the Layers panel for the group every layer is in.", control: { kind: "toggle" } },
      { key: "painting.selectionBar", label: "Selection bar", help: "Its buttons by the selection while there is one.", control: { kind: "toggle" } },
      { key: "painting.selectionBarPin", label: "Pinned selection bar", help: "At the bottom of the view instead of by the selection.", control: { kind: "toggle" } },
      { key: "painting.authorActive", label: "Active author", help: "Saved into each painting as its author (File › Document Information).", control: { kind: "select", options: [["anonymous", "Anonymous"], ["profile", "Author profile"]] } },
      { key: "painting.authorNickname", label: "Author nickname", control: { kind: "text", max: 200 } },
      { key: "painting.authorFirst", label: "Author first name", control: { kind: "text", max: 200 } },
      { key: "painting.authorLast", label: "Author last name", control: { kind: "text", max: 200 } },
      { key: "painting.authorInitials", label: "Author initials", control: { kind: "text", max: 200 } },
      { key: "painting.authorTitle", label: "Author title", control: { kind: "text", max: 200 } },
      { key: "painting.authorPosition", label: "Author position", control: { kind: "text", max: 200 } },
      { key: "painting.authorCompany", label: "Author company", control: { kind: "text", max: 200 } },
      { key: "painting.authorContact", label: "Author contact", control: { kind: "text", max: 200 } },
      { key: "painting.canvasMessages", label: "On-canvas messages", help: "The tools' short messages over the painting (a locked layer, a measure, the blending mode).", control: { kind: "toggle" } },
      { key: "painting.zoomMargin", label: "Zoom margin size", help: "Room round the painting when it is zoomed to fit.", control: { kind: "range", min: 0, max: 200, step: 1, unit: "px" } },
      { key: "painting.zoomSteps", label: "Zoom steps", help: "Zoom levels between each doubling (keys and buttons).", control: { kind: "range", min: 1, max: 32, step: 1 } },
      { key: "painting.zoomHorizontal", label: "Zoom drag across", help: "Dragging to zoom reads left and right, not up and down.", control: { kind: "toggle" } },
      { key: "painting.pasteTransform", label: "Transform after paste", help: "Paste picks the Transform tool on what was pasted.", control: { kind: "toggle" } },
      { key: "painting.switchSelectionCtrlAlt", label: "Swap Ctrl, Alt", help: "Selection tools: Alt starts a new selection, Ctrl takes away.", control: { kind: "toggle" } },
      { key: "painting.inputPlain", label: "View drag", help: "What Space or the middle button does while dragged on the painting.", control: { kind: "select", options: VIEW_DRAGS } },
      { key: "painting.inputCtrl", label: "View drag, Ctrl", help: "The same with Ctrl held.", control: { kind: "select", options: VIEW_DRAGS } },
      { key: "painting.inputShift", label: "View drag, Shift", help: "The same with Shift held.", control: { kind: "select", options: VIEW_DRAGS } },
      { key: "painting.inputCtrlAlt", label: "View drag, Ctrl+Alt", help: "The same with Ctrl and Alt held.", control: { kind: "select", options: VIEW_DRAGS } },
      { key: "painting.inputShiftAlt", label: "View drag, Shift+Alt", help: "The same with Shift and Alt held.", control: { kind: "select", options: VIEW_DRAGS } },
      { key: "painting.touchPainting", label: "Touch painting", help: "Auto: a finger paints until a pen is used, then it moves the view.", control: { kind: "select", options: [["auto", "Auto"], ["on", "Enabled"], ["off", "Disabled"]] } },
      { key: "painting.flowMode", label: "Brush flow mode", help: "Creamy: flow thins each dab, opacity caps the stroke. Hard: the older way, flow also lowers opacity and dabs build up.", control: { kind: "select", options: [["creamy", "Creamy"], ["hard", "Hard"]] } },
      { key: "painting.samplerShape", label: "Sampler shape", help: "What the colour sampler shows while held: the new colour beside the old one.", control: { kind: "select", options: [["none", "None"], ["circle", "Circle"], ["left", "Rectangle left"], ["right", "Rectangle right"], ["above", "Rectangle above"]] } },
      { key: "painting.samplerDiameter", offWhen: SAMPLER_NOT_CIRCLE, label: "Sampler diameter", help: "The circle's size across.", control: { kind: "range", min: 1, max: 400, step: 1, unit: "px" } },
      { key: "painting.samplerThickness", offWhen: SAMPLER_NOT_CIRCLE, label: "Sampler thickness", help: "The ring's width, a share of its size.", control: { kind: "range", min: 1, max: 50, step: 1, unit: "%" } },
      { key: "painting.samplerOutline", offWhen: SAMPLER_NOT_CIRCLE, label: "Sampler outline", help: "A thin line round the ring.", control: { kind: "toggle" } },
      { key: "painting.samplerExtra", offWhen: SAMPLER_NOT_CIRCLE, label: "Extra comparison space", help: "Two bumps inside the ring, for more of each colour.", control: { kind: "toggle" } },
      { key: "painting.canvasOnlyMenu", label: "Canvas only: menus", help: "Show Canvas Only (Tab) hides the menus.", control: { kind: "toggle" } },
      { key: "painting.canvasOnlyToolbar", label: "Canvas only: toolbar", help: "It hides the toolbar and the paintings' tabs.", control: { kind: "toggle" } },
      { key: "painting.canvasOnlyDockers", label: "Canvas only: panels", help: "It hides the toolbox and the panels.", control: { kind: "toggle" } },
      { key: "painting.canvasOnlyStatus", label: "Canvas only: status", help: "It hides the status bar.", control: { kind: "toggle" } },
      { key: "painting.canvasOnlyFull", label: "Canvas only: fullscreen", help: "It fills the screen (the window's title bar hidden).", control: { kind: "toggle" } },
      { key: "painting.cursorShape", label: "Brush cursor icon", control: { kind: "select", options: CURSOR_ICONS } },
      { key: "painting.outlineShape", label: "Brush outline shape", control: { kind: "select", options: OUTLINE_SHAPES } },
      { key: "painting.outlineWhilePainting", label: "Show outline while painting", control: { kind: "toggle" } },
      { key: "painting.outlineEffectiveSize", label: "Effective outline size", help: EFFECTIVE_SIZE, control: { kind: "toggle" } },
      { key: "painting.cursorColour", label: "Brush outline colour", control: { kind: "colour" } },
      { key: "painting.eraserSeparate", label: "Use separate settings for eraser", control: { kind: "toggle" } },
      { key: "painting.eraserCursorShape", offWhen: ERASER_OFF, label: "Eraser cursor icon", control: { kind: "select", options: ERASER_ICONS } },
      { key: "painting.eraserOutlineShape", offWhen: ERASER_OFF, label: "Eraser outline shape", control: { kind: "select", options: OUTLINE_SHAPES } },
      { key: "painting.eraserOutlineWhilePainting", offWhen: ERASER_OFF, label: "Show outline while painting with an eraser", control: { kind: "toggle" } },
      { key: "painting.eraserOutlineEffectiveSize", offWhen: ERASER_OFF, label: "Effective outline size", help: EFFECTIVE_SIZE, control: { kind: "toggle" } },
      { key: "painting.eraserCursorColour", offWhen: ERASER_OFF, label: "Eraser outline colour", control: { kind: "colour" } },
      { key: "painting.curvePreset", label: "Pressure curve", help: "How pen pressure becomes size and opacity, for every brush. Custom: drawn in Tablet Settings.", control: { kind: "select", options: [["linear", "Straight"], ["soft", "Soft (light pressure counts more)"], ["firm", "Firm (needs more pressure)"], ["custom", "Custom"]] } },
      { key: "painting.maxBrushSpeed", label: "Maximum brush speed", help: "The pen speed read as the fastest, in px per ms.", control: { kind: "range", min: 1, max: 100, step: 1 } },
      { key: "painting.speedSmoothing", label: "Brush speed smoothing", help: "How many pen moves the speed is averaged over.", control: { kind: "range", min: 3, max: 100, step: 1 } },
      { key: "painting.tiltOffset", label: "Tilt direction offset", help: "Degrees added to the pen's tilt direction.", control: { kind: "range", min: -180, max: 180, step: 1, unit: "°" } },
      { key: "painting.wheel", label: "Mouse wheel", help: "Zoom at the pointer, or move the painting (Ctrl+wheel then zooms).", control: { kind: "select", options: [["zoom", "Zoom"], ["pan", "Move"]] } },
      { key: "painting.pickMerged", label: "Pick colour", help: "Held with a press of a paint tool: the colour of the whole picture (the right button: the second colour).", control: { kind: "select", options: PICK_KEYS } },
      { key: "painting.pickLayer", label: "Pick from layer", help: "Held with a press of a paint tool: the colour of the current layer.", control: { kind: "select", options: PICK_KEYS } },
      { key: "painting.rotateStep", label: "Turn step", help: "Degrees the canvas turns for each press of 4 or 6.", control: { kind: "range", min: 1, max: 90, step: 1, unit: "°" } },
      { key: "painting.rightClick", label: "Right button", help: "Which pie a press of the right button opens on the painting.", control: { kind: "select", options: [["pie.brushes", "Brush presets"], ["pie.tools", "Tools"], ["pie.blends", "Blending modes"], ["pie.colours", "Colours"], ["pie.actions", "Actions"], ["none", "Nothing"]] } },
      { key: "painting.gpuCanvas", label: "Canvas graphics acceleration", help: "The painting shown through the graphics card. Off: drawn by the processor.", control: { kind: "toggle" } },
      { key: "painting.pixelGridFrom", label: "Pixel grid from", help: "The zoom from which it shows.", control: { kind: "range", min: 100, max: 6400, step: 100, unit: "%" } },
      { key: "painting.pixelGridColour", label: "Pixel grid colour", help: "Drawn at half opacity.", control: { kind: "colour" } },
      { key: "painting.checkerSize", label: "Checkers size", help: "The squares shown where a painting is see-through.", control: { kind: "range", min: 4, max: 128, step: 4, unit: "px" } },
      { key: "painting.checkerColour1", label: "Checkers colour 1", control: { kind: "colour" } },
      { key: "painting.checkerColour2", label: "Checkers colour 2", control: { kind: "colour" } },
      { key: "painting.checkerScroll", label: "Move checkers", help: "The squares move with the painting when it is scrolled.", control: { kind: "toggle" } },
      { key: "painting.borderColour", label: "Canvas border", help: "The colour around the painting.", control: { kind: "colour" } },
      { key: "painting.historyShow", label: "Show colour history", help: "The colours painted with last, on the Colour panel (not the eraser's).", control: { kind: "toggle" } },
      { key: "painting.historySize", offWhen: HISTORY_OFF, label: "History patches", help: "How many colours painted with last are kept.", control: { kind: "range", min: 4, max: 40, step: 1 } },
      { key: "painting.historyAlign", offWhen: HISTORY_OFF, label: "History layout", help: "Standing beside the selector, or lying under it.", control: { kind: "select", options: [["vertical", "Vertical"], ["horizontal", "Horizontal"]] } },
      { key: "painting.historyLines", offWhen: HISTORY_OFF, label: "History lines", help: "Columns when vertical, rows when horizontal.", control: { kind: "range", min: 1, max: 20, step: 1 } },
      { key: "painting.historyPatch", offWhen: HISTORY_OFF, label: "History patch size", help: "Each colour's square.", control: { kind: "range", min: 8, max: 64, step: 1, unit: "px" } },
      { key: "painting.historyScroll", offWhen: HISTORY_OFF, label: "History scrolling", help: "Off: as many lines as the patches need.", control: { kind: "toggle" } },
      { key: "painting.historyPerPainting", offWhen: HISTORY_OFF, label: "History per painting", help: "Each painting open keeps a history of its own.", control: { kind: "toggle" } },
      { key: "painting.commonShow", label: "Image colours", help: "Show the colours the painting uses most, on the Colour panel.", control: { kind: "toggle" } },
      { key: "painting.commonCount", offWhen: COMMON_OFF, label: "Image patches", help: "How many colours are taken from the painting.", control: { kind: "range", min: 2, max: 64, step: 1 } },
      { key: "painting.commonAlign", offWhen: COMMON_OFF, label: "Image layout", help: "Standing beside the selector, or lying under it.", control: { kind: "select", options: [["vertical", "Vertical"], ["horizontal", "Horizontal"]] } },
      { key: "painting.commonLines", offWhen: COMMON_OFF, label: "Image lines", help: "Columns when vertical, rows when horizontal.", control: { kind: "range", min: 1, max: 20, step: 1 } },
      { key: "painting.commonPatch", offWhen: COMMON_OFF, label: "Image patch size", help: "Each colour's square.", control: { kind: "range", min: 8, max: 64, step: 1, unit: "px" } },
      { key: "painting.commonScroll", offWhen: COMMON_OFF, label: "Image scrolling", help: "Off: as many lines as the patches need.", control: { kind: "toggle" } },
      { key: "painting.commonAuto", offWhen: COMMON_OFF, label: "Update every stroke", help: "Taken again after each stroke; slow on big paintings.", control: { kind: "toggle" } },
      { key: "painting.quickPress", label: "Long press time", help: "Seconds that tell a short press of a quick key from a long one.", control: { kind: "range", min: 0.1, max: 1, step: 0.05, unit: "s" } },
      { key: "painting.trackerSensitivity", label: "Drag sensitivity", help: "How fast keys that change a value by moving the pointer change it.", control: { kind: "range", min: 0.1, max: 4, step: 0.1, unit: "×" } },
      { key: "painting.trackerDeadzone", label: "Drag start", help: "Px the pointer moves before such a key starts to change its value.", control: { kind: "range", min: 0, max: 200, step: 1, unit: "px" } },
      { key: "painting.pieScale", label: "Pie size", help: "The size of every pie.", control: { kind: "range", min: 0.5, max: 2, step: 0.05, unit: "×" } },
      { key: "painting.pieIconScale", label: "Pie icon size", help: "The largest size of the icons in a pie.", control: { kind: "range", min: 0.5, max: 2, step: 0.05, unit: "×" } },
      { key: "painting.pieDeadzoneScale", label: "Pie centre size", help: "The middle where letting go picks nothing.", control: { kind: "range", min: 0.5, max: 2, step: 0.05, unit: "×" } },
      { key: "painting.pieAnimation", label: "Pie fade-in", help: "Seconds a pie takes to appear.", control: { kind: "range", min: 0, max: 1, step: 0.05, unit: "s" } },
      { key: "painting.pieOpacity", label: "Pie opacity", control: { kind: "range", min: 10, max: 100, step: 1, unit: "%" } },
      { key: "painting.pieLabelAnimation", label: "Highlight animation", help: "Seconds a value's highlight takes to grow in or fade out.", control: { kind: "range", min: 0, max: 1, step: 0.01, unit: "s" } },
      { key: "painting.pieFps", label: "FPS limit", help: "The most times a second pies, trackers and dials are drawn again. 0: no limit.", control: { kind: "range", min: 0, max: 200, step: 5 } },
      { key: "painting.pieTextScale", label: "Pie text size", help: "The size of the words in every pie.", control: { kind: "range", min: 0.25, max: 4, step: 0.05, unit: "×" } },
      { key: "painting.pieActiveOverride", label: "Own highlight", help: "Off: the pies use the theme's highlight.", control: { kind: "toggle" } },
      { key: "painting.pieActive", offWhen: { key: "painting.pieActiveOverride", is: false, why: "Own highlight is off" }, label: "Pie highlight", help: "The colour of the part of a pie the pointer is on.", control: { kind: "colour" } },
      { key: "painting.pieBackground", label: "Pie colour", help: "Empty: the theme's.", control: { kind: "colour" } },
      { key: "painting.panelRemember", label: "Remember pointer place", help: "A panel at the pointer comes back with the pointer where it was in it last time. Off: centred on the pointer.", control: { kind: "toggle" } },
      { key: "painting.panelKeepInside", label: "Keep inside window", help: "A panel at the pointer stays inside the window.", control: { kind: "toggle" } },
      { key: "painting.panelPutBack", label: "Return on leave", help: "A panel at the pointer goes back when the pointer leaves it; a pinned one goes back to where it is pinned.", control: { kind: "toggle" } },
    ],
  },
  {
    id: "notes",
    label: "Notes",
    rows: [
      { key: "planner.alarms", label: "Alarms", help: "Reminders of tasks and events ring while the app is open; missed ones ring when it opens.", control: { kind: "toggle" } },
      { key: "planner.sound", offWhen: { key: "planner.alarms", is: false, why: "Alarms are off" }, label: "Alarm sound", help: "A short chime with each alarm.", control: { kind: "toggle" } },
      { key: "planner.systemAlarms", offWhen: { key: "planner.alarms", is: false, why: "Alarms are off" }, label: DESKTOP ? "Desktop alarms" : "System alarms", help: DESKTOP ? "Alarms also show as the system's notifications, outside the window." : "Alarms also show as the browser's notifications (it asks once).", control: { kind: "toggle" } },
      ...(DESKTOP ? [{ key: "planner.keepRunning" as const, offWhen: { key: "planner.alarms" as const, is: false, why: "Alarms are off" }, label: "Run in background", help: "Closing the window minimizes it, so alarms still ring. Quit (File menu, Alt) ends the app.", control: { kind: "toggle" as const } }] : []),
      { key: "planner.weekStart", label: "Week starts on", help: "The first day of the calendar's weeks.", control: { kind: "select", options: [["monday", "Monday"], ["sunday", "Sunday"]] } },
      { key: "planner.inbox", label: "Inbox note", help: "Where a task added with no day note goes.", control: { kind: "text", max: 120, placeholder: "Inbox" } },
      { key: "notes.panelMode", label: "Canvas files", help: "Notes, PDFs and 3D models: a panel beside the canvas, or a window over it. Applies to the next one opened.", more: "Panel: a panel of the dock that floats or docks to a side, with the canvas usable beside it. Window: centred over the canvas, which waits until it is closed (a click beside it closes it). Applies to the next note opened.", control: { kind: "select", options: [["panel", "Panel"], ["window", "Window"]] } },
      { key: "notes.editorMode", label: "Notes open in", help: "Live: as it reads, marks where you write. Source: the Markdown as written. Preview: the page.", more: "Live shows the note as it reads while you write: its marks (#, **, a link's address) show only where the cursor is, and pictures, task boxes and tables are drawn in place. Source shows the Markdown exactly as written. Preview shows the page, to read. Each note's toolbar switches between them; so do Ctrl+E (live editing or preview, one then the other) and Ctrl+Shift+E (the source, or back), which Settings > Shortcuts can change. Plain text notes always open as text.", control: { kind: "select", options: [["live", "Live"], ["source", "Source"], ["preview", "Preview"]] } },
      { key: "notes.codeColours", label: "Code colours", help: "On: code blocks with a language are coloured. Nothing in the note changes.", more: "For the languages a code block offers. A block with no language, or of more than 200,000 characters, stays plain. Applies to the next note opened.", control: { kind: "toggle" } },
      { key: "notes.codeNumbers", label: "Code line numbers", help: "On: every code block in a note numbers its lines. Nothing in the note changes.", more: "The same switch as the button in a code block's corner, beside Copy.", control: { kind: "toggle" } },
      { key: "notes.keys", label: "Keys in notes", help: "Normal, or the keys of Vim or Helix, with their modes. Applies to the next note opened.", more: "Vim: normal, insert and visual modes, counts, registers, marks, and :w to save, :q to close, :wq or :x to save and close. Helix: select first, then act (w selects a word, d deletes it), its normal, insert and select modes, the space and goto menus, and the same :w, :q, :wq and :x. In both, Escape is the editor's: it leaves insert mode and never closes the note (close it with its × or :q). The mode shows at the bottom of the note. Not in a table's cells, which keep the usual keys.", control: { kind: "select", options: [["normal", "Normal"], ["vim", "Vim"], ["helix", "Helix"]] } },
      { key: "notes.copyProperties", label: "Copy with properties", help: "On: copying a whole note (Ctrl+A, Ctrl+C) takes its properties too, as YAML at the top. Off: its words only.", control: { kind: "toggle" } },
      { key: "notes.wrapSelection", label: "Auto-surround selected text", help: "On: a sign typed over selected text goes round it. Off: it replaces it.", more: "The signs are \" ' ( [ { < * _ ~ ` = and curly quotes: Markdown's marks go round the words as they do in the file (* twice: bold). Applies to the next note opened.", control: { kind: "toggle" } },
      { key: "notes.saveOnClose", label: "Save on close", help: "On: leaving a note with changes saves them without asking. Off (the default): it asks.", control: { kind: "toggle" } },
      { key: "notes.name", label: "New note name", help: "Words in braces are replaced. It is also the note's title.", more: "Words in braces are replaced: {board} {canvas} {workspace} {yyyy} {mm} {dd} {ddmmyyyy} {yyyymmdd} {hhmmss} {hhmm}. It is also the note's title; the extension is added.", control: { kind: "text", max: 120, placeholder: "Note {yyyy}-{mm}-{dd} {hhmmss}" } },
      { key: "notes.folder", label: "Notes folder", help: "Where new notes are filed. Empty: in no folder.", more: "New notes (the Note tool on a canvas, and New note in the library when no folder is open) are filed in this folder of the library (made the first time). Leave it empty to file them in no folder.", control: { kind: "text", max: 60, placeholder: "Notes" , folders: true } },
      { key: "notes.cardWidth", label: "Note card size", help: "How wide the Note tool makes a new note's card on the screen with a click (a box dragged sets its own).", control: { kind: "range", min: 120, max: 1200, step: 10, unit: "px" } },
      { key: "notes.cardShows", label: "Note cards show", help: "On a canvas: a card as tall as its note, or a height you set.", more: "On a canvas. Whole note: a card's height follows its note. Part: you set the height with its handles, and what does not fit fades out. Either way a side handle lays the page out at the new width, and dragging a corner evenly zooms the card.", control: { kind: "select", options: [["whole", "Whole note"], ["part", "Part"]] } },
      { key: "notes.cardProps", label: "Cards show properties", help: "Names separated by commas (status, type, tags), shown as labels on cards.", more: "Names, separated by commas (status, type, tags): their values show as small labels at the top of each note's card and library picture, as the details panel has them.", control: { kind: "text", max: 200 } },
      { key: "notes.look", label: "Preview look", help: "The paper of notes' previews (their cards on canvases and in the library): Auto follows the app's theme.", control: { kind: "select", options: [["auto", "Auto"], ["light", "Light"], ["dark", "Dark"]] } },
      { key: "notes.style.h1Size", label: "Heading 1 size", help: "How large H1 is, in times the text's size; the other headings follow it.", more: "H1 is always larger than the text. Smaller in steps: H2 to H6 come down from H1 in even steps, H6 the text's size, so each heading stays a step below the one above whatever H1's size. Same size: every heading is H1's size.", control: { kind: "range", min: 1.1, max: 3, step: 0.05, unit: "×" } },
      { key: "notes.style.headingSizes", label: "Headings 2–6", help: "Smaller in steps from H1's size, or all H1's size.", control: { kind: "select", options: [["steps", "Smaller in steps"], ["same", "Same as H1"]] } },
      { key: "notes.style.headingColours", label: "Heading colours", help: "Your own colours below, or a rainbow: red, orange, yellow, green, blue, violet from H1 to H6.", control: { kind: "select", options: [["own", "Own colours"], ["rainbow", "Rainbow"]] } },
      { key: "notes.style.h1Colour", label: "Heading 1 colour", help: "Empty: the theme's.", control: { kind: "colour" } },
      { key: "notes.style.h2Colour", label: "Heading 2 colour", help: "Empty: the theme's.", control: { kind: "colour" } },
      { key: "notes.style.h3Colour", label: "Heading 3 colour", help: "Empty: the theme's.", control: { kind: "colour" } },
      { key: "notes.style.h4Colour", label: "Heading 4 colour", help: "Empty: the theme's.", control: { kind: "colour" } },
      { key: "notes.style.h5Colour", label: "Heading 5 colour", help: "Empty: the theme's.", control: { kind: "colour" } },
      { key: "notes.style.h6Colour", label: "Heading 6 colour", help: "Empty: the theme's.", control: { kind: "colour" } },
      { key: "notes.style.paragraphGap", label: "Space between paragraphs", help: "The room after a paragraph, a list, a quote, a callout or code, in times the text's size.", more: "In preview and on a note's card. Live editing shows the blank lines of the file as they are.", control: { kind: "range", min: 0, max: 3, step: 0.05, unit: "×" } },
      { key: "notes.style.headingAbove", label: "Space above headings", help: "The room before a heading, in times the text's size: more than below, so it reads with what follows.", more: "In preview and on a note's card. The note's first heading has none above it.", control: { kind: "range", min: 0, max: 5, step: 0.1, unit: "×" } },
      { key: "notes.style.headingBelow", label: "Space below headings", help: "The room between a heading and what follows it, in times the text's size.", more: "In preview and on a note's card.", control: { kind: "range", min: 0, max: 3, step: 0.05, unit: "×" } },
      { key: "notes.style.listGap", label: "List item space", help: "The room between the items of a list or a task list, in times the text's size.", control: { kind: "range", min: 0, max: 1.2, step: 0.05, unit: "×" } },
      { key: "notes.style.boldColour", label: "Bold colour", help: "Empty: the text's.", control: { kind: "colour" } },
      { key: "notes.style.boldWeight", label: "Bold thickness", help: "How heavy bold words are.", control: { kind: "range", min: 500, max: 900, step: 100 } },
      { key: "notes.style.italicColour", label: "Italic colour", help: "Empty: the text's.", control: { kind: "colour" } },
      { key: "notes.style.boldItalicColour", label: "Bold italic colour", help: "Empty: bold's (or italic's).", control: { kind: "colour" } },
      { key: "notes.style.internalLinkColour", label: "Internal link colour", help: "Links to notes and files of the library. Empty: the accent.", control: { kind: "colour" } },
      { key: "notes.style.externalLinkColour", label: "External link colour", help: "Web addresses (a double-click copies one: the app opens nothing on the network). Empty: the accent.", control: { kind: "colour" } },
      { key: "notes.style.tableHeaderColour", label: "Table heading row", help: "Its background. Empty: the theme's.", control: { kind: "colour" } },
      { key: "notes.style.tableCellColour", label: "Table cells", help: "Their background. Empty: none.", control: { kind: "colour" } },
      { key: "notes.style.tableRowColour", label: "Striped table rows", help: "A stripe on every second row. Empty: none.", control: { kind: "colour" } },
      { key: "notes.style.tableColumnColour", label: "Table first column", help: "Its background. Empty: none.", control: { kind: "colour" } },
      { key: "notes.style.tableHeaderTextColour", label: "Table heading text", help: "The words of the heading row. Empty: the text's.", control: { kind: "colour" } },
      { key: "notes.style.tableCellTextColour", label: "Table cell text", help: "The words of the other cells. Empty: the text's.", control: { kind: "colour" } },
      { key: "notes.style.checkboxColour", label: "Checkbox colour", help: "A task's box when it is ticked. Empty: the accent.", control: { kind: "colour" } },
      { key: "notes.style.checkboxRoundness", label: "Checkbox roundness", help: "How round a task's box is in the notes editor, in px (0: square).", control: { kind: "range", min: 0, max: 9, step: 1 } },
      { key: "notes.style.bullet", label: "Bullets", help: "The mark of a bulleted list's items.", control: { kind: "select", options: [["disc", "• Disc"], ["circle", "◦ Circle"], ["square", "▪ Square"], ["dash", "– Dash"], ["arrow", "› Arrow"]] } },
      { key: "notes.style.numbering", label: "Numbering", help: "How a numbered list counts. The file keeps its numbers (1., 2.); only how they are shown changes.", control: { kind: "select", options: [["decimal", "1, 2, 3"], ["lower-alpha", "a, b, c"], ["upper-alpha", "A, B, C"], ["lower-roman", "i, ii, iii"], ["upper-roman", "I, II, III"]] } },
      { key: "notes.writeProps", label: "Write note properties", help: "On: tags and properties changed in the library also go into the note's file.", more: "On: a note's tags, description and fields changed in the library are written into its file too (its YAML), so other apps see them. Off (the default): they stay in the library and the file changes only when you save its words. What a file's own YAML says is still read into the library.", control: { kind: "toggle" } },
      { key: "notes.autoDates", label: "Automatic dates", help: "On: each save writes the modified time, and the created time when there is none.", more: "On: markdown notes always have both properties, which cannot be edited or removed in the details panel. Each save writes the time into the modified one, and into the created one when the note has none (from when it came into the library). A created pasted with a note is kept. Off: they are ordinary properties.", control: { kind: "toggle" } },
      { key: "notes.createdKey", label: "Created property", help: "Its name in the note's properties, such as created-on.", control: { kind: "text", max: 64, placeholder: "created" } },
      { key: "notes.modifiedKey", label: "Modified property", help: "Its name in the note's properties, such as updated.", control: { kind: "text", max: 64, placeholder: "modified" } },
      { key: "notes.dateFormat", label: "Date format", help: "Used for what is written from now on, such as YYYY-MM-DDTHH:mm.", more: "YYYY year, MM or MMM month, DD day, ddd weekday, HH or hh hour, mm minutes, ss seconds, A AM or PM; anything else stays as written, or put it in [brackets]. Used for what is written from now on. Sorting and date searches need the numbers in the usual order, as YYYY-MM-DDTHH:mm.", control: { kind: "text", max: 60, placeholder: "YYYY-MM-DDTHH:mm" } },
      { key: "notes.titleFrom", label: "Title", help: "First heading: each save writes the note's first H1 into its title property.", more: "First heading: each save writes the note's first H1 into its title property, which can then not be edited or removed in the details panel. A note with no H1 keeps its title. A title pasted with a note is kept for that save. Off: it is an ordinary property.", control: { kind: "select", options: [["off", "Off"], ["h1", "First heading"]] } },
      { key: "notes.titleKey", label: "Title property", help: "Its name in the note's properties.", control: { kind: "text", max: 64, placeholder: "title" } },
      { key: "notes.nameFromTitle", label: "Name from title", help: "On: each save names the note's file by its title, or its first heading.", more: "On (the default): saving a markdown note names its own file by its title property, or by its first heading when it has none, as written: only what a system refuses (/ \\ : * ? \" < > |) and what a link cannot hold (# ^ [ ]) becomes -. Only that note's file is renamed, in its own folder; links to it in other notes follow. Text files and day notes keep their names. Off: a note's file keeps the name it has.", control: { kind: "toggle" } },
    ],
  },
  {
    id: "media",
    label: "Media and playback",
    rows: [
      { key: "media.volume", label: "Starting volume", help: "Where each player starts. A player's own volume slider changes only that player.", control: { kind: "range", min: 0, max: 100, step: 1, unit: "%" } },
      { key: "media.step.video", label: "Video step", help: "Seconds the step buttons move a video.", control: { kind: "range", min: 0.5, max: 60, step: 0.5, unit: "s" } },
      { key: "media.step.audio", label: "Audio step", help: "Seconds the step buttons move an audio file.", control: { kind: "range", min: 0.5, max: 60, step: 0.5, unit: "s" } },
      { key: "media.step.gif", label: "GIF step", help: "Frames the step buttons move an animated GIF.", control: { kind: "range", min: 1, max: 100, step: 1, unit: "frames" } },
      { key: "assets.edgeWidth", label: "Viewer edges", help: "Click this much of the viewer's left or right side to go to the previous or next item (invisible). 0 turns it off.", control: { kind: "range", min: 0, max: 40, step: 1, unit: "%" } },
      { key: "assets.playerHideSeconds", label: "Hide the player", help: "Seconds the viewer's player stays after the pointer stops.", more: "Seconds the viewer's video and GIF player stays after the pointer stops moving, playing or paused; it comes back with any move.", control: { kind: "range", min: 0.5, max: 10, step: 0.5, unit: "s", live: true } },
      { key: "assets.slideSeconds", label: "Slideshow", help: "Seconds each item stays in the library slideshow (a video or audio file plays to its end first).", control: { kind: "range", min: 1, max: 60, step: 1, unit: "s", live: true } },
    ],
  },
  {
    id: "saving",
    label: "Saving to the library",
    rows: [
      ...(DESKTOP
        ? [
            { key: "library.removeMissing", label: "Forget deleted files", help: "When a file is deleted outside the app, its item leaves the library too.", more: "Off (the default): the item stays in the library's Missing list, showing where it was, so you can put the file back or remove it there with Remove missing items. On: it is removed by itself. Either way, an item used on a canvas is kept, and a file only moved within the library folder is found again, never removed.", control: { kind: "toggle" } } as const,
          ]
        : []),
      { key: "library.pasteName", label: "Pasted picture name", help: "A picture pasted with no file name of its own. Words in braces are replaced.", more: "A picture pasted from another app comes with no file name (browsers call it image.png): it is named by this instead. Words in braces are replaced: {board} {canvas} {workspace} {ddmmyyyy} {yyyymmdd} {hhmmss} {hhmm} {yyyy} {mm} {dd} {hh} {min} {ss}. The extension is added. A file copied in a file manager keeps its own name.", control: { kind: "text", max: 120, placeholder: "pasted-{yyyy}-{mm}-{dd}-{hhmmss}" } },
      { key: "frame.format", label: "Extracted frame format", help: "The picture file made by Extract frame and Extract this page. PNG is lossless; WebP and JPEG are smaller.", more: "The picture file made by Extract frame (a video or GIF) and Extract this page (a PDF). PNG is lossless; WebP and JPEG are smaller (JPEG has no transparency).", control: { kind: "select", options: [["png", "PNG"], ["webp", "WebP"], ["jpeg", "JPEG"]] } },
      { key: "frame.quality", label: "Extracted frame quality", help: "For WebP and JPEG.", control: { kind: "range", min: 10, max: 100, step: 1, unit: "%" } },
      { key: "frame.pageDpi", label: "PDF page resolution", help: "Dots an inch a PDF's page is drawn at.", more: "Dots an inch a PDF's page is drawn at by Extract this page: 300 is print quality, 150 is smaller, 600 is for fine line work (the longer side stays at most 10 000 pixels).", control: { kind: "select", options: [["150", "150 dpi"], ["300", "300 dpi"], ["600", "600 dpi"]] } },
      { key: "frame.place", label: "Place extracted frames", help: "Also put a frame or page extracted in the library viewer on the open canvas.", more: "When a frame or a PDF's page is extracted in the library viewer: also put it on the open canvas (off by default). (From a player or a PDF's card on the canvas it is always placed beside it.)", control: { kind: "toggle" } },
      { key: "frame.pageTo", label: "Extracted pages folder", help: "Pages taken out of a PDF or a comic (a ZIP): its folder, or the extracted frames' folder.", more: "Extract this page (a PDF) and Import from a ZIP or comic book: The original's folder (the default) files them in the folder the PDF or ZIP is in, or in no folder when it is in none; Extracted frames folder files them in the folder below.", control: { kind: "select", options: [["source", "The original's folder"], ["frames", "Extracted frames folder"]] } },
      { key: "frame.folder", label: "Frames folder", help: "Frames are filed in this folder of the library (made the first time). Leave it empty to file them in no folder.", control: { kind: "text", max: 60, placeholder: "Extracted frames" , folders: true } },
      { key: "frame.name", label: "Frames file name", help: "Words in braces are replaced. The extension is added.", more: "Words in braces are replaced: {name} the video's or PDF's name, {position} where in it (0m03s, frame12 for a GIF, p03 for a PDF's page), {board} {canvas} {workspace} {ddmmyyyy} {yyyymmdd} {hhmmss} {hhmm}. The extension is added.", control: { kind: "text", max: 120, placeholder: "{name}-{position}" } },
      { key: "frame.nameStyle", label: "Frames name words", help: "How the video's name and the board and canvas names are written in the file name.", control: { kind: "select", options: NAME_STYLES.map(([v, l]) => [v, l] as [string, string]) } },
      { key: "frame.tagFrame", label: "Extracted frames: tag “extracted-frame”", control: { kind: "toggle" } },
      { key: "frame.tagSource", label: "Extracted frames: tag with the file's name", control: { kind: "toggle" } },
      { key: "frame.tagInherit", label: "Frames: file tags", help: "Copy the library tags of the video, GIF or PDF onto each frame.", control: { kind: "toggle" } },
      { key: "frame.tagsCustom", label: "Frames: own tags", help: "Tags you choose, put on every extracted frame. Separate them with commas.", control: { kind: "text", max: 200, placeholder: "reference, still" } },
      { key: "edit.format", label: "Edited picture format", help: "The file made by Make a new picture. PNG is lossless; WebP and JPEG are smaller.", more: "The picture file made by Make a new picture (a picture with its crop and adjustments baked in). PNG is lossless; WebP and JPEG are smaller (JPEG has no transparency).", control: { kind: "select", options: [["png", "PNG"], ["webp", "WebP"], ["jpeg", "JPEG"]] } },
      { key: "edit.quality", label: "Edited picture quality", help: "For WebP and JPEG.", control: { kind: "range", min: 10, max: 100, step: 1, unit: "%" } },
      { key: "edit.folder", label: "Edited pictures folder", help: "Edited pictures are filed in this folder of the library (made the first time). Leave it empty to file them in no folder.", control: { kind: "text", max: 60, placeholder: "Edited pictures" , folders: true } },
      { key: "edit.name", label: "Edited file name", help: "Words in braces are replaced. The extension is added.", more: "Words in braces are replaced: {name} the file's name, {board} {canvas} {workspace} {ddmmyyyy} {yyyymmdd} {hhmmss} {hhmm}. The extension is added.", control: { kind: "text", max: 120, placeholder: "{name}-edited" } },
      { key: "edit.nameStyle", label: "Edited name words", help: "How the file's name and the board and canvas names are written in the file name.", control: { kind: "select", options: NAME_STYLES.map(([v, l]) => [v, l] as [string, string]) } },
      { key: "edit.tagEdited", label: "Edited pictures: tag “edited-picture”", control: { kind: "toggle" } },
      { key: "edit.tagSource", label: "Edited pictures: tag with the file's name", control: { kind: "toggle" } },
      { key: "edit.tagInherit", label: "Edited: file tags", help: "Copy the library tags of the file onto the new picture.", control: { kind: "toggle" } },
      { key: "edit.tagsCustom", label: "Edited: own tags", help: "Tags you choose, put on every edited picture. Separate them with commas.", control: { kind: "text", max: 200, placeholder: "edited, final" } },
      { key: "export.folder", label: "Exports: library folder", help: "Where a picture saved from Export… is filed. Empty: in no folder.", more: "A picture saved to the library from Export… is filed in this folder (made the first time). Leave it empty to file it in no folder.", control: { kind: "text", max: 60, placeholder: "Exports" , folders: true } },
      { key: "export.tags", label: "Exports: tags", help: "Tags put on every picture saved to the library from Export…. Separate them with commas; leave it empty for none.", control: { kind: "text", max: 200, placeholder: "export" } },
      { key: "export.namePattern", label: "Exports: file names", help: "How Export… names files at first: words and tokens, {name} {n} {w} {h} {canvas} {date} {format}.", more: "{name} is the object's name, {n} its number (01, 02 …), {w} and {h} its size in pixels, {canvas} the canvas, {date} today and {format} png, pdf …. The Export dialog starts with this; a format chosen there, or a name typed there, is used for those things next time. Name formats saved in the dialog are styles: they travel with the workspace's backups.", control: { kind: "text", max: 120, placeholder: "{name}" } },
      { key: "export.sizeRule", label: "Export size basis", help: "How each of several objects is sized at first in Export….", control: { kind: "select", options: [["width", "Same width"], ["height", "Same height"], ["long", "Longest side"], ["scale", "Scale of their size on the canvas"]] } },
      { key: "pattern.folder", label: "Patterns: library folder", help: "Where a saved pattern is filed. Empty: in no folder.", more: "A pattern made by the Pattern panel (a sheet or selection that holds one) saved to the library, from Export… or as SVG, is filed in this folder instead of the one for exports. Leave it empty to file it in no folder.", control: { kind: "text", max: 60, placeholder: "Patterns" , folders: true } },
      { key: "pattern.tags", label: "Patterns: tags", help: "Tags put on every saved pattern. Separate them with commas; leave it empty for none.", control: { kind: "text", max: 200, placeholder: "pattern" } },
      { key: "svg.folder", label: "Shapes: library folder", help: "Where shapes saved as SVG are filed. Empty: in no folder.", more: "Selected shapes saved to the library as an SVG are filed in this folder (made the first time). Leave it empty to file them in no folder.", control: { kind: "text", max: 60, placeholder: "Shapes" , folders: true } },
      { key: "svg.tags", label: "Shapes: tags", help: "Tags put on every SVG saved from selected shapes. Separate them with commas; leave it empty for none.", control: { kind: "text", max: 200, placeholder: "shape" } },
    ],
  },
  {
    id: "navigation",
    label: "Navigation",
    rows: [
      { key: "nav.edgePanOn", label: "Pan while dragging", help: "Dragging objects with the pointer near an edge of the view moves the view that way.", more: "On (the default): while you drag objects, bringing the pointer near an edge of the view moves the view that way, and keeps moving it while the pointer rests there. What you drag follows the pointer, so it can lie partly past the edge until the view moves. Off: the view stays where it is.", control: { kind: "toggle" } },
      { key: "nav.edgePan", label: "Drag pan speed", help: "How fast the view moves when the pointer is near its edge; the nearer the edge, the faster.", control: { kind: "range", min: 10, max: 300, step: 10, unit: "%" } },
      { key: "select.listAutoScroll", label: "Ctrl list scrolls", help: "The list beside the pointer while Ctrl is held scrolls by itself when the pointer is on its top or bottom row, or just past it.", more: "Off (the default): the wheel scrolls the list while Ctrl is held. On: holding the pointer on the list's top or bottom row scrolls it up or down, and past that edge it stays open and scrolls faster.", control: { kind: "toggle" } },
      { key: "nav.mode", label: "Next object (W A S D)", help: "How the step keys (W A S D) go from the selected object to the next.", more: "How the step keys (W A S D, changeable in Shortcuts) step from the selected object to the next. Nearest in view: the nearest object you can see at this zoom (objects too small or far larger than the window are skipped). Nearest anywhere: the nearest by position, at any zoom or depth. By layer: up and down the stacking order, top-most first. By name A to Z: in the order of the names the Layers list shows. W and A go back, S and D on; in view: only the items in the window.", control: { kind: "select", options: [["view", "Nearest in view"], ["anywhere", "Nearest anywhere"], ["layer-view", "By layer, in view"], ["layer", "By layer, anywhere"], ["az-view", "By name A to Z, in view"], ["az", "By name A to Z, anywhere"]] } },
      { key: "nav.arrive", label: "On arrival", help: "What the view does when a step key or a search takes you to an item.", more: "What the view does when a step key (or a search) takes you to an item. Focus on it: zoom so the item fills the window. Keep the zoom level: only move the view so the item is in the middle.", control: { kind: "select", options: [["focus", "Focus on the object"], ["keep", "Keep the zoom level"]] } },
      { key: "nav.travel", label: "Travel to bookmark", help: "How the view gets to a bookmark or a previous view.", more: "How the view gets to a bookmark or a previous view. Fly: glide to near places and, for far ones (another depth or frame), zoom out from here and in to there. Near only: glide to near places, cut straight to far ones. Cut: always arrive at once. Animation set to None always cuts.", control: { kind: "select", options: [["fly", "Fly (glide near, dive to far)"], ["near", "Glide near only"], ["cut", "Cut"]] } },
      { key: "nav.baseSeconds", label: "Travel time (base)", help: "How long a short trip takes. Far trips take longer when the time grows with distance (up to the longest trip below).", control: { kind: "range", min: 0.1, max: 3, step: 0.1, unit: "s" } },
      { key: "nav.respectMotion", label: "Follow reduced motion", help: "Trips cut instead of gliding when your system asks for reduced motion.", more: "When your operating system asks for reduced motion (Animation set to System), trips cut instead of gliding. Turn this off to glide anyway; Animation set to None always cuts.", control: { kind: "toggle" } },
      { key: "nav.speed", label: "Travel time", help: "Longer trips take longer, up to the limit below; or every trip the same.", more: "Distance-aware: a short hop takes the base time (Animation speed), a long trip takes longer, up to the limit below. Fixed: every trip takes the base time.", control: { kind: "select", options: [["distance", "Grows with distance"], ["fixed", "Fixed"]] } },
      { key: "nav.maxSeconds", offWhen: { key: "nav.speed", is: "fixed", why: "Every trip takes the same time" }, label: "Longest trip", help: "The most a trip may take with distance-aware time.", control: { kind: "range", min: 0.5, max: 6, step: 0.5, unit: "s" } },
      { key: "nav.ease", label: "Travel easing", help: "Smooth starts and ends slowly. Linear moves at one pace. Ease-out starts fast and settles.", control: { kind: "select", options: [["smooth", "Smooth"], ["linear", "Linear"], ["out", "Ease-out"]] } },
      { key: "nav.fade", label: "Fade far trips", help: "The canvas dips dark for a moment at the switch of a far trip.", more: "A far trip zooms out from here and in to there; the switch happens in the middle. On: the canvas dips dark for a moment around it, so the switch is not seen as a cut.", control: { kind: "toggle" } },
      { key: "tour.speed", label: "Tour: travel speed", help: "How fast a tour moves between stops, on top of the travel time. A tour always glides at least slowly enough to follow.", control: { kind: "select", options: [["slow", "Slow"], ["normal", "Normal"], ["fast", "Fast"]] } },
      { key: "tour.pause", label: "Tour stop wait", help: "A tour of the bookmarks moves on by itself after this many seconds at a stop. 0: you step with the arrow keys.", control: { kind: "range", min: 0, max: 10, step: 1, unit: "s" } },
    ],
  },
  {
    id: "screenshot",
    label: "Screenshot",
    rows: [
      { key: "shot.format", label: "Picture format", help: "WebP is small; PNG is lossless; JPEG is small with no transparency.", more: "WebP is small and keeps transparency; PNG is lossless and bigger; JPEG is small but has no transparency. If the browser cannot write WebP, PNG is used.", control: { kind: "select", options: [["webp", "WebP"], ["png", "PNG"], ["jpeg", "JPEG"]] } },
      { key: "shot.quality", label: "Quality", help: "For WebP and JPEG. Higher is sharper and bigger.", control: { kind: "range", min: 10, max: 100, step: 1, unit: "%" } },
      { key: "shot.pattern", label: "Include canvas pattern", help: "The grid or dots behind the content.", control: { kind: "toggle" } },
      { key: "shot.transparent", label: "Transparent background", help: "No background colour behind the content (WebP and PNG; JPEG is filled white). Turn the pattern off too for a clean cut-out.", control: { kind: "toggle" } },
      { key: "shot.interface", label: "Include the interface", help: "The floating bars and panels over the canvas (the toolbar, panels, info bar). Off by default: a clean picture of the canvas.", control: { kind: "toggle" } },
      { key: "shot.copy", label: "Also copy", help: "As a PNG, ready to paste into another app.", control: { kind: "toggle" } },
      { key: "shot.folder", label: "Library folder", help: "Screenshots are filed in this folder of the library (made the first time). Leave it empty to file them in no folder.", control: { kind: "text", max: 60, placeholder: "Screenshots" , folders: true } },
      { key: "shot.name", label: "File name", help: "Words in braces are replaced. The extension is added.", more: "Words in braces are replaced: {board} {canvas} {workspace} {ddmmyyyy} {yyyymmdd} {hhmmss} {hhmm} {yyyy} {mm} {dd} {hh} {min} {ss}. The extension is added.", control: { kind: "text", max: 120, placeholder: "{board}-{canvas}-{ddmmyyyy}-{hhmmss}" } },
      { key: "shot.nameStyle", label: "Name words", help: "How the board and canvas names are written in the file name.", control: { kind: "select", options: NAME_STYLES.map(([v, l]) => [v, l] as [string, string]) } },
      { key: "shot.tagShot", label: "Tag: screenshot", help: "Put the tag “screenshot” on every screenshot, to find them all.", control: { kind: "toggle" } },
      { key: "shot.tagBoard", label: "Tag: the board's name", control: { kind: "toggle" } },
      { key: "shot.tagCanvas", label: "Tag: the canvas's name", control: { kind: "toggle" } },
      { key: "shot.tagItems", label: "Tags inside", help: "The in-canvas tags of the objects in the screenshot (or in the selection).", control: { kind: "toggle" } },
      { key: "shot.tagsCustom", label: "Your own tags", help: "Tags you choose, put on every screenshot. Separate them with commas.", control: { kind: "text", max: 200, placeholder: "client, draft" } },
    ],
  },
  {
    id: "performance",
    label: "Performance",
    rows: [
      { key: "quality.auto", label: "Adaptive quality", help: "Lower the canvas resolution when frames are slow.", control: { kind: "toggle" } },
      { key: "quality.artCards", label: "Art file pictures", help: "How sharp the card of a PSD or other art file is on a canvas.", more: "Quick (the default): the small picture the file keeps for previews (a Photoshop file's is about 160 px), fast at any size of file. Full size: the file's whole merged picture, sharp however close you zoom, but slower to show and heavier in memory for a large file. Krita and OpenRaster files keep a full-size picture either way.", control: { kind: "select", options: [["quick", "Quick"], ["full", "Full size"]] } },
      { key: "quality.level", offWhen: { key: "quality.auto", is: true, why: "Adaptive quality is on" }, label: "Fixed quality", help: "The quality the canvas is held at. Balanced or Fast draw big canvases faster.", more: "The quality the canvas is held at. Full: every device pixel, nothing simplified. Balanced: at most 1.5 pixels per screen pixel and a zoom preview for busy scenes. Fast: 1 pixel per screen pixel and the preview more often. A big canvas on a slow or very sharp screen draws faster at Balanced or Fast.", control: { kind: "select", options: [["full", "Full"], ["balanced", "Balanced"], ["fast", "Fast"]] } },
      { key: "cache.decodedMb", label: "Memory for pictures", help: "Memory that pictures on screen may take. Less is kinder to a small machine.", more: "How much memory the pictures that are on screen may take once decoded. Over it, the ones nothing has asked for lately are let go and decoded again when needed (the files stay stored). More keeps more pictures ready; less is kinder to a small machine.", control: { kind: "select", options: [["128", "128 MB"], ["256", "256 MB"], ["384", "384 MB"], ["768", "768 MB"], ["1536", "1.5 GB"]] } },
      { key: "ui.motion", label: "Animation", help: "How the interface moves. System follows your operating system.", more: "How the interface moves: panels and menus fade and rise in, the floating bars fade in Zen mode, buttons change colour smoothly. System follows your operating system's reduce-motion setting (the choice that most often makes everything instant). Subtle fades only, and shorter. None changes everything at once.", control: { kind: "select", options: [["system", "System"], ["full", "Full"], ["subtle", "Subtle"], ["reduce", "None"]] } },
      { key: "ui.animSpeed", label: "Animation speed", help: "How long each animation takes. It has no effect when Animation is None.", control: { kind: "select", options: [["slow", "Slow"], ["normal", "Normal"], ["fast", "Fast"]] } },
    ],
  },
  {
    id: "appearance",
    label: "Appearance",
    rows: [
      { key: "ui.theme", label: "Theme", help: "System follows your operating system.", control: { kind: "select", options: [["system", "System"], ["light", "Light"], ["dark", "Dark"]] } },
      ...(DESKTOP ? [{ key: "ui.frame" as const, label: "Window frame", help: "Off: a title row that shows from the top edge. After a restart.", more: "System: the title bar your desktop draws. Off: no title bar, so more room; move the pointer to the very top edge and a row comes over the app, with minimize, maximize and close, and the window moves by dragging it. It shows for a moment at each start. Applies the next time the app starts.", control: { kind: "select" as const, options: [["system", "System"], ["off", "Off"]] as Array<[string, string]> } }] : []),
      ...(DESKTOP ? [{ key: "ui.rememberSize" as const, label: "Remember window size", help: "Open at the size and place it had when it closed.", more: "On: the window opens at the size and place it had when it last closed, maximized if it was (a place on a screen that is no longer there is left to the system). Off: it opens at its first size each time, and the size kept is forgotten.", control: { kind: "toggle" as const } }] : []),
      { key: "ui.hue", label: "Theme colour", help: "The hue of the accent and of every tint. Brightness and contrast do not change with it.", control: { kind: "range", min: 0, max: 360, step: 1, unit: "°", live: true, hue: [["Stone", 70], ["Viridian", 178], ["Ultramarine", 265], ["Violet", 310], ["Madder", 15], ["Ochre", 80]], adaptive: "ui.hueAdaptive" } },
      { key: "ui.vivid", label: "Saturation", help: "From grey to vivid; brightness stays the same.", control: { kind: "range", min: 0, max: 150, step: 5, unit: "%", live: true } },
      { key: "ui.info", label: "Information shown", help: "The info bar at the bottom left; the button at the bottom right cycles through these.", control: { kind: "select", options: [["simple", "Simple"], ["more", "Simple, with more"], ["technical", "Technical"], ["hidden", "Hidden"]] } },
      { key: "ui.hints", label: "Hints and tooltips", help: "The line at the bottom that explains things, and tooltips.", more: "The line at the bottom that says what the tool does and what each button is, and the tooltips (drawn by the app, so a long one by the window's edge is shown whole). All: both. Line only: no tooltips. None: neither.", control: { kind: "select", options: [["all", "All"], ["bar", "Line only"], ["off", "None"]] } },
      { key: "ui.pattern", label: "Canvas pattern", help: "What is drawn behind your content. The button at the bottom right cycles through these.", control: { kind: "select", options: [["grid", "Grid"], ["dots", "Dots"], ["scale", "Multi-scale grid"], ["none", "None"]] } },
      { key: "grid.size", label: "Grid size", help: "How big the squares are; they still halve and double as you zoom.", control: { kind: "select", options: [["fine", "Fine"], ["normal", "Normal"], ["coarse", "Coarse"]] } },
      { key: "grid.major", label: "Stronger line every", help: "A stronger line every so many squares.", control: { kind: "select", options: [["none", "None"], ["2", "2 squares"], ["4", "4 squares"], ["8", "8 squares"]] } },
      { key: "grid.opacity", label: "Grid strength", help: "How strongly the pattern shows.", control: { kind: "range", min: 10, max: 100, step: 5, unit: "%" } },
      // (the places of the Properties bar and the Actions bar, and the Actions bar's group names, are the app's own: no rows, ADR 0198)
      { key: "ui.names", label: "Object names", help: "The name above a sheet, picture or file card.", more: "The name above a sheet, picture or file card (and above any object that is selected). Always: every one. When selected: only the selected ones. Hidden: none. The button at the bottom right cycles through these.", control: { kind: "select", options: [["all", "Always"], ["picked", "When selected"], ["off", "Hidden"]] } },
      { key: "ui.density", label: "Density", help: "How much room controls take: more canvas, or larger controls.", more: "Compact (the default): smaller controls and tighter spacing, so more of the canvas shows. Dense: the smallest controls, fields, menus and spacing, for the most canvas. Comfortable: larger, roomier controls.", control: { kind: "select", options: [["dense", "Dense"], ["compact", "Compact"], ["comfortable", "Comfortable"]] } },
      { key: "ui.corners", label: "Corners", help: "The shape of every corner of the interface: round or sharp.", more: "The shape of every corner of the interface: buttons, fields, panels, menus, chips and dots, in every view. Round (the default) or sharp.", control: { kind: "select", options: [["round", "Round"], ["sharp", "Sharp"]] } },
      { key: "ui.zen", label: "Zen mode", help: "Fade the floating bars and panels; each shows again under the pointer.", more: "Fade the floating bars and panels out; each shows again while the pointer is over it. Also the leaf button beside Home, or the Zen key (Settings > Shortcuts).", control: { kind: "toggle" } },
      { key: "panel.autoFold", label: "Minimize inactive panels", help: "Side panels fold to their title bar when you use another one.", more: "The panels stacked on a side fold to their title bar when you use another one. Off: they stay as you left them. Only the active one: just the panel on top of each stack stays open. The latest few: the panels you used last stay open (set how many below). Floating panels are never folded.", control: { kind: "select", options: [["off", "Off"], ["all", "Keep only the active panel open"], ["latest", "Keep the latest few open"]] } },
      { key: "panel.keep", label: "Panels kept open", help: "How many stacked panels stay open with Keep the latest few open.", more: `Counting the active one; up to the ${DOCK_PANEL_IDS.length} panels the app has. Click a title bar to open or fold a panel yourself; drag it to float it or to stack it on the other side.`, control: { kind: "range", min: 1, max: DOCK_PANEL_IDS.length, step: 1, unit: "panels" } },
    ],
  },
  { id: "shortcuts", label: "Shortcuts" },
  { id: "storage", label: "Storage" },
  ...(desktopBridge()?.share ? [{ id: "sharing", label: "Sharing" }] : []),
  {
    id: "privacy",
    label: "Privacy",
    rows: [
      { key: "library.hiddenWord", label: "Hidden opening word", help: "Type this in the library's search box to open the items you hid. Empty: off.", more: "Type this in the library's search box to open the items you hid (it asks for the password first, if you set one). The list is not shown anywhere else. Leave it empty to turn this off. Select something that is not a word you would search for.", control: { kind: "text", max: 40, placeholder: "hidden:" } },
      ...(DESKTOP
        ? [{ key: "library.hiddenNamesOff", label: "Lock hidden names", help: "While your hidden items are locked, nobody can read what they are called.", more: "On (the default): when you lock your hidden items, or close canvast, their names, tags and notes, and their folders' names, are locked too, so someone looking through this computer cannot read them. Nothing is lost: your Hidden password brings them back. Off: the files stay locked, but their names can be read on this computer; the Hidden list opens a little faster.", control: { kind: "toggle" } } as Row]
        : []),
      { key: "library.hiddenRemember", label: "Remember Hidden password", help: "On: the password is asked once, not each time hidden mode begins.", more: "Off (the default): hidden mode asks for the password each time it begins. On: after the password is given once, hidden mode begins without it until this tab is closed or reloaded. Hidden mode itself always ends when you leave the library. Neither locks the hidden items: Lock now (Password for the Hidden items, below) does. Exporting hidden items always asks.", control: { kind: "toggle" } },
      { key: "library.hiddenCopySeconds", label: "Clear hidden copies", help: "A hidden item you copy leaves the clipboard after this long. 0: it stays.", more: "Locking the hidden items or closing the app clears it too, and something you copied since is left alone. Anything already pasted stays where you put it, and a clipboard history of your system may have kept its own copy. In a browser it clears only while the page has the focus.", control: { kind: "range", min: 0, max: 600, step: 5, unit: "s" } },
      { key: "library.hiddenStay", label: "Stay hidden outside", help: "On: hidden mode stays on after you leave the library.", more: "Off (the default): hidden mode ends when you leave the library. On: it stays on until you exit it (Exit in the status bar, or deleting the word), the hidden items are locked, or the app closes. The pin in hidden mode's status bar sets this too.", control: { kind: "toggle" } },
    ],
  },
  {
    id: "agents",
    label: "AI agents",
    rows: [
      { key: "agents.on", label: "Allow AI agents", help: "An AI agent on this computer can run canvast's commands. Off: none can.", more: "An AI agent (a program that speaks MCP, such as Claude Desktop or Claude Code) can list and run canvast's commands through the canvast tools on this computer (canvast-tools mcp), once the pairing code below is the one the tools show. Deleting, hidden items, replacing the workspace and writing files ask you first, in canvast; the password, these settings and what opens hidden items are never theirs. While it is on, canvast connects to the tools on this computer only (127.0.0.1), and nowhere else.", control: { kind: "toggle" } },
      { key: "agents.code", label: "Pairing code", help: DESKTOP ? "Empty: the code of the canvast tools on this computer." : "The code the canvast tools show (Connect an AI agent).", more: "Run the canvast tools and choose Connect an AI agent: they show a code and what to put in the agent's settings. Type the code here. A program that does not know it is not answered.", control: { kind: "text", max: 32, placeholder: "the tools' code" } },
      { key: "agents.canvases", label: "Canvases agents use", help: "They work in the background: your view and your canvas stay as they are.", more: "An AI agent works on the canvas open when it starts and on those it makes. Ask me: each other canvas is asked about once. Any: without asking. Only the open one: never in the background.", control: { kind: "select", options: [["ask", "Ask me"], ["any", "Any"], ["open", "Only the open one"]] } },
      { key: "agents.readOnly", label: "Agents read-only", help: "On: they can list, search and look, and change nothing.", control: { kind: "toggle" } },
      { key: "activity.keep", label: "Activity keeps", help: "What you and AI agents did, in the Activity list: older actions go by themselves.", control: { kind: "select", options: [["session", "Until canvast closes"], ["hour", "The last hour"], ["day", "The last day"], ["week", "The last week"]] } },
    ],
  },
  { id: "about", label: "About and diagnostics" },
  {
    id: "develop",
    label: "Develop",
    rows: [
      { key: "dev.tools", label: "Developer tools", help: "The developer panel and diagnostics. Applies after reloading.", more: "Shows the developer panel (camera numbers, frame times, jump and auto-zoom buttons) and the diagnostics under the frame-rate counter, and keeps the adaptive quality from changing so measurements stay the same. Applies after reloading. An address ending in #debug turns it on for one session.", control: { kind: "toggle" } },
    ],
  },
];

/** The tabs of this build: an integration's only where it is carried (none today). */
export const SETTINGS_TABS: readonly Tab[] = ALL_TABS.filter((t) => (!t.integration || integrated(t.integration)) && (!t.package || packageOn(t.package)));

/** The desktop app's one setting of the Storage tab, shown as a row of the Workspace folder card. */
const DELETE_TO_ROW: Row = {
  key: "storage.deleteTo",
  label: "Deleted files go",
  help: "A library item undo no longer needs, a deleted canvas or board.", more: "A library item once undo no longer needs it, a deleted canvas or board. Files in .trash travel with the folder and can be put back by hand.",
  control: { kind: "select", options: [["trash", "To .trash in the folder"], ["system", "To the system trash"], ["erase", "Deleted permanently"]] },
};

/** The desktop app: what has been in the folder's `.trash/` long enough is erased at start-up. */
const TRASH_DAYS_ROW: Row = {
  key: "storage.trashDays",
  label: "Empty .trash after",
  help: "How long .trash keeps files before they are deleted permanently.", more: "What has been in the workspace folder's .trash longer than this is deleted permanently when the app starts on this device (counted from when it went there). Never (the default): .trash only grows, until you empty it by hand.",
  control: { kind: "select", options: [["0", "Never"], ["30", "30 days"], ["90", "90 days"], ["365", "A year"]] },
};

const fmt = (n: number): string => String(Math.round(n * 100) / 100);

function controlHtml(row: Row, id: string): string {
  const c = row.control;
  // The control is named by the label alone; the help text describes it.
  const a = `aria-labelledby="${id}-l"${row.help ? ` aria-describedby="${id}-h"` : ""}`;
  if (c.kind === "toggle") return `<input type="checkbox" id="${id}" data-set="${row.key}" ${a}>`;
  if (c.kind === "colour") return `<button type="button" class="set-colour" id="${id}" data-set="${row.key}" data-colour="${row.key}" aria-haspopup="dialog" ${a}><span class="set-colour-dot"></span><span class="set-colour-hex"></span></button>`;
  if (c.kind === "text") return `<input type="text" class="set-text" id="${id}" data-set="${row.key}" maxlength="${c.max}" placeholder="${esc(c.placeholder ?? "")}" autocomplete="off" spellcheck="false"${c.folders ? ' data-suggest="set-folders"' : ""} ${a}>`;
  if (c.kind === "select") return `<select id="${id}" data-set="${row.key}" ${a}>${c.options.map(([v, l]) => `<option value="${esc(v)}">${esc(l)}</option>`).join("")}</select>`;
  const presets = c.hue ? `<span class="set-presets" role="group" aria-label="Theme colour presets">${c.hue.map(([n, d]) => `<button type="button" class="set-preset" data-preset="${row.key}" data-value="${d}" style="--p:${d}" aria-label="${esc(n)}" title="${esc(n)}"></button>`).join("")}${c.adaptive ? `<button type="button" class="set-preset set-adaptive" data-adaptive="${c.adaptive}" aria-pressed="false" aria-label="Adaptive" title="Theme takes the background's hue">${ICONS.wandSparkles}</button>` : ""}</span>` : "";
  return `<input type="range" id="${id}" data-set="${row.key}" min="${c.min}" max="${c.max}" step="${c.step}" ${c.hue ? 'class="set-hue"' : ""} ${a}><output for="${id}"></output>${presets}`;
}

/** Mount the view into `root`; returns what main needs to show and hide it. */
/** What the Storage tab needs: the save state, the library folder, and backups (the same ones the workspace menu has). */
export interface BackupHooks {
  last(): Promise<{ at: number; kind: "full" | "incremental"; fileName: string; bytes: number } | null>;
  exportFull(): Promise<void>;
  exportChanges(): Promise<void>;
  exportAdvanced(): Promise<void>;
  /** The library's folder names a folder setting can file into (ui/combobox.ts suggests them). */
  folders(): Promise<string[]>;
  exportFiles(): Promise<void>;
  importFiles(files: File[]): Promise<void>;
  readOnly(): boolean;
  /** How saving is going, in plain words, for the Saving card. */
  saving(): { state: string; error: string; lastVerified: string; role: string };
  /** Call `fn` when the save state changes. */
  onSaving(fn: () => void): void;
  /** Draw the library folder card into `host` (once), and again whenever called. */
  folder(host: HTMLElement): Promise<void>;
  /** Ask the browser to keep the data under storage pressure. */
  persist(): Promise<void>;
  /** Start from scratch: the warning, the suggestions before it, and the deletion. */
  reset(): Promise<void>;
  /** A password (of the Hidden items or of the whole workspace): whether there is one, and change it (null removes it). Resolves with a sentence to show. */
  password(kind: "hidden" | "workspace", action: "status" | "set" | "remove" | "lock" | "newkey"): Promise<{ has: boolean; text: string; open?: boolean; rekey?: boolean }>;
  /** The desktop app: how the workspace splits its library's files (16, 256 or 4,096), and splitting them another way (asks first). */
  librarySplit?: { get(): Promise<{ split: 1 | 2 | 3; items: number }>; set(split: 1 | 2 | 3): Promise<boolean> };
  /** The concealed library folders, each by its path (Privacy's Concealed folders). */
  concealedFolders?(): Promise<string[]>;
  /** Repair note links: what was written again (null: refused, said by the app). */
  repairNoteLinks?(): Promise<{ notes: number; links: number; left: number } | null>;
}

/** The desktop app: what it keeps on this computer, outside the workspace folder, and what to do for full privacy. */
const DEVICE_DATA_CARD = `<div class="set-info set-card" data-device-data><h3>What stays on this computer</h3>
             <p class="set-help">Outside the workspace folder, in the app's data folder (~/.config/canvast on Linux, %APPDATA%\\canvast on Windows, ~/Library/Application Support/canvast on a Mac):</p>
             <ul class="set-list"><li><strong>A working copy of each workspace</strong> (Partitions, library-db, library-looks): its boards, canvases and library, so the app opens fast. Hidden items' pictures and thumbnails there are encrypted; their names, tags and notes are readable there only while they are open (or with <em>Lock hidden names</em> off).</li>
             <li><strong>The list of recent workspaces</strong> (workspaces.json, partitions.json): their folders' paths.</li>
             <li><strong>Hidden items opened in another app</strong>: readable copies in the system's temporary folder (canvast-opened-…), deleted when the hidden items are locked, when the app closes, and at the next start.</li></ul>
             <p class="set-help">Working copies of workspaces this computer no longer opens are removed after a month. For full privacy:</p>
             <ul class="set-list"><li>Leave <em>Lock hidden names</em> on (above).</li><li>Leave <em>Remember the Hidden password</em> off.</li><li>Lock the hidden items (Lock now, below) before you leave the computer: leaving hidden mode does not lock them; closing the app does.</li><li>Avoid <em>Open externally</em> for hidden items: the other app may keep its own copy, thumbnail or recent-files entry.</li><li>Use your system's disk encryption: the working copy and the temporary folder are on this disk.</li><li>A backup keeps hidden items encrypted; a ZIP of files or an exported folder does not.</li></ul></div>`;

const NEW_KEY_TIP = "A new key for the hidden items, every file encrypted again with it: old copies of hidden.json and the old password then open nothing.";
const LOCK_TIP = "Lock the hidden items: nothing opens them, here or on a shared device, until the password is typed again.";
const pwCard = (kind: "hidden" | "workspace", title: string, help: string): string => `<div class="set-info set-card" data-pw-card="${kind}"><h3>${esc(title)}</h3>
             <p class="set-help">${esc(help)}</p>
             <p data-pw-state role="status">…</p>
             <div class="storage-actions"><button type="button" data-pw="set" data-kind="${kind}" data-testid="${kind}-pw-set">Set a password…</button><button type="button" data-pw="remove" data-kind="${kind}" data-testid="${kind}-pw-remove" hidden>Remove the password…</button>${kind === "hidden" ? `<button type="button" data-pw="lock" data-kind="hidden" data-testid="hidden-pw-lock" title="${esc(LOCK_TIP)}" hidden>Lock now</button><button type="button" data-pw="newkey" data-kind="hidden" data-testid="hidden-pw-newkey" title="${esc(NEW_KEY_TIP)}" hidden>New key…</button>` : ""}</div></div>`;

export function mountSettingsView(root: HTMLElement, settings: SettingsStore, keymap: Keymap, onClose: () => void, backup?: BackupHooks): { show(tab?: string): void; hide(): void } {
  const tabButton = (t: Tab): string => `<button type="button" role="tab" id="set-tab-${t.id}" aria-controls="set-panel-${t.id}" data-tab="${t.id}"><span class="set-tab-icon" aria-hidden="true">${ICONS[TAB_ICON[t.id] ?? "tabAbout"]}</span><span class="set-tab-label">${esc(t.label)}</span><span class="set-hits" aria-hidden="true"></span></button>`;
  const tabsHtml = TAB_GROUPS.filter(([, ids]) => SETTINGS_TABS.some((t) => ids.includes(t.id))).map(
    ([title, ids]) => `<div class="set-tabs-h" role="presentation">${esc(title)}</div>${ids.flatMap((id) => SETTINGS_TABS.filter((t) => t.id === id)).map(tabButton).join("")}`,
  ).join("");
  const panelsHtml = SETTINGS_TABS.map((t) => {
    const rowHtml = (r: Row): string => {
      const id = `set-${r.key.replace(/\./g, "-")}`;
      const scope = SCOPE_LABEL[SETTINGS[r.key].scope];
      return `<div class="set-row" data-row="${r.key}"><div class="set-words"><label for="${id}"><span class="set-label" id="${id}-l">${esc(forDesktop(r.label))}</span>${r.help ? `<span class="set-help" id="${id}-h">${esc(forDesktop(r.help))}</span>` : ""}</label>${r.more ? `<details class="set-more"><summary>More</summary><p>${esc(forDesktop(r.more))}</p></details>` : ""}</div>
              <div class="set-control">${controlHtml(r, id)}</div><span class="set-scope" title="Where this setting is kept">${scope}</span>
              <button type="button" class="set-reset" data-reset="${r.key}" aria-label="Reset ${esc(r.label)} to its default" title="Reset to the default">${ICONS.settingReset}</button></div>`;
    };
    // (Note styles: a Reset all at the top right of its card, every style back to its own value at once)
    const cardTitle = (title: string): string => (title === "Note styles" ? `<div class="set-card-head"><h3>${esc(title)}</h3><button type="button" class="set-reset" data-reset-styles data-testid="note-styles-reset" title="Every note style back to its own value">Reset all</button></div>` : `<h3>${esc(title)}</h3>`);
    const cardHtml = (c: { title?: string; rows: readonly Row[] }): string => `<div class="set-card">${c.title ? cardTitle(c.title) : ""}${c.title === "Note styles" ? noteSampleHtml() : ""}${c.rows.map(rowHtml).join("")}</div>`;
    const body = t.rows
      ? cardsOf(t.rows)
          .filter((c) => !LAST_CARDS.has(c.title ?? ""))
          .map(cardHtml)
          .join("") +
        (t.id === "privacy"
          ? `<div class="set-card" data-concealed-card><h3>Concealed folders</h3>${plainRowHtml({ label: "Concealed folders", help: "Their items are listed only when the folder is opened. Conceal or reveal one from its ⋯ menu in the Library.", control: `<span class="set-scope" data-concealed-n></span><button type="button" class="set-reset" data-concealed-show data-testid="concealed-show">Show…</button>` })}</div>` + (DESKTOP
              ? pwCard("workspace", "Password for the workspace", "Asked when the app opens: nothing of the workspace is shown until it is given. It keeps people at your screen out; it does not encrypt your data, so someone who can open the workspace folder, or an exported file, is not stopped. It cannot be recovered: to change or remove it you enter the old one.") +
                pwCard("hidden", "Password for the Hidden items", "Hidden items are encrypted with it in the workspace folder: their files, names, tags and notes cannot be read without it. It is asked before the Hidden items open and before an export that includes them (an exported file is not encrypted). It cannot be recovered: if it is lost, so are the hidden items. It cannot be removed while items are hidden. Unlocked, they stay unlocked until Lock now or closing the app: leaving hidden mode only takes them off this screen, and devices they are shared with can still open them.") +
                DEVICE_DATA_CARD
              : pwCard("workspace", "Password for the workspace", "Asked when the app opens: nothing of the workspace is read or shown until it is given. It keeps people at your screen out; it does not encrypt your data, so someone with access to this browser's storage or to an exported file is not stopped. It cannot be recovered: to change or remove it you enter the old one.") +
                pwCard("hidden", "Password for the Hidden items", "A password asked before the Hidden items open and before an export that includes them. The same limits apply: it does not encrypt the files. It cannot be recovered either."))
          : t.id === "notes" && backup?.repairNoteLinks
          ? `<div class="set-card"><h3>Links in notes</h3>${plainRowHtml({ label: "Repair note links", help: "Links to pictures and files that find nothing, written again to the item they meant.", control: `<button type="button" class="set-reset" data-repair-links data-testid="repair-note-links">Repair</button>` })}<p class="set-help" data-repair-note role="status" hidden></p></div>`
          : t.id === "painting"
          ? `<div class="set-card" data-pies-card><h3>Pies</h3>${plainRowHtml({ label: "Your pies", help: `<span data-pies-n></span> of your own, beside the fixed ones; a key for each in Shortcuts.`, control: `<button type="button" class="set-reset" data-pies-new data-testid="pies-new">New pie</button><button type="button" class="set-reset" data-pies-show data-testid="pies-show">Show all</button>` })}${plainRowHtml({ label: "Your quick keys", help: `<span data-keys-n></span> of your own: held, cycling, tracking or dial keys, as the original's templates.`, control: `<button type="button" class="set-reset" data-keys-new data-testid="keys-new">New key</button><button type="button" class="set-reset" data-keys-show data-testid="keys-show">Show all</button>` })}</div>`
          : t.id === "develop"
          ? `<div class="set-info set-card" data-develop><dl><dt>Version</dt><dd>${esc(document.documentElement.dataset["version"] ?? "")}</dd><dt>Build</dt><dd>${DESKTOP ? "The desktop app runs the same single file as the browser build." : "One file: this page. There is no separate debug build."}</dd></dl>
             <p class="set-note" data-dev-note role="status" hidden>Reload to apply the change. <button type="button" class="set-done" data-reload>Reload now</button></p></div>`
          : "") +
        cardsOf(t.rows).filter((c) => LAST_CARDS.has(c.title ?? "")).map(cardHtml).join("")
      : t.id === "sharing"
        ? ""
      : t.id === "shortcuts"
        ? `<div class="set-info set-keys"><p>Press a key to change it, to one key or several together (Ctrl+Shift+F); <strong>+</strong> gives a command another key, its <strong>×</strong> takes one away, Escape cancels. A key already used, or one the browser or the system may take, is asked about first. Shortcuts are kept on this device.</p>
           <div class="set-keys-bar"><div class="set-searchbox set-keys-find">${ICONS.search}<input type="search" class="set-search" data-keys-find placeholder="Find a shortcut by its name or keys" aria-label="Find a shortcut by its name or its keys" autocomplete="off" spellcheck="false"></div><button type="button" class="set-reset" data-keys-press aria-pressed="false" title="Press the keys to find what they do">${ICONS.tabShortcuts}<span>Press keys</span></button><button type="button" class="set-reset" data-keys-reset-all>Reset every shortcut</button></div>
           <div data-key-note-top></div><div data-tool-keys></div><p class="set-none" data-keys-none hidden>No shortcut has that name or those keys.</p><h3 class="set-sub">Fixed shortcuts</h3>${FIXED_SHORTCUTS.map((g) => `<div class="set-card"><h4>${esc(g.group)}</h4><dl>${g.items.map((i) => `<dt><kbd>${esc(i.keys)}</kbd></dt><dd>${esc(i.does)}</dd>`).join("")}</dl></div>`).join("")}</div>`
      : t.id === "storage"
        ? (DESKTOP
            ? `<div class="set-info set-card" data-folder-card><h3>Workspace folder</h3><div data-folder-host></div>
             <p class="set-help">Your boards, canvases and library are files in this folder: back it up, sync it or copy it like any folder.</p>
             <div class="storage-actions"><button type="button" data-switch-workspace data-testid="set-switch-workspace" aria-haspopup="menu">${ICONS.arrowLeftRight}<span>Switch workspace…</span></button></div>
             ${rowHtml(DELETE_TO_ROW)}${rowHtml(TRASH_DAYS_ROW)}
             <div class="set-row" data-row="library-split"><div class="set-words"><label for="set-library-split"><span class="set-label" id="set-library-split-l">Library files</span><span class="set-help" id="set-library-split-h">How many files hold the library's names, tags, folders and notes.</span></label><details class="set-more"><summary>More</summary><p>How .canvast/library/ splits the library's names, tags, folders and notes into files. More files: each is smaller, so a sync tool uploads less for each edit. Changing it writes them all again once. Update the app on every device first: versions before 0.52.4 read only 256. <span data-library-split-size></span></p></details></div>
              <div class="set-control"><select id="set-library-split" data-library-split data-testid="set-library-split" aria-labelledby="set-library-split-l" aria-describedby="set-library-split-h"><option value="1">16 files</option><option value="2">256 files</option><option value="3">4,096 files</option></select></div><span class="set-scope" title="Where this setting is kept">This workspace</span></div></div>
           <div class="set-info set-card" data-storage><h3>Working copy</h3><p>The app also keeps a working copy of the workspace on this device, so every change is safe at once; the folder follows a moment after editing pauses.</p>
             <dl><dt>Used</dt><dd data-used>…</dd></dl></div>`
            : `<div class="set-info set-card" data-storage><h3>Space</h3><p>Your canvases are kept in this browser's storage, on this device, unless you keep the files in a library folder (next card).</p>
             <dl><dt>Used</dt><dd data-used>…</dd><dt>Available</dt><dd data-quota>…</dd><dt>Protected from clearing</dt><dd><span data-persisted>…</span> <button type="button" data-persist hidden title="Ask the browser to keep this storage when it clears space">Protect it</button></dd></dl>
             <p><strong>Browser storage is not a backup.</strong> Clearing site data, or the browser's own clean-up, removes it. Keep a copy (Backup, below).</p></div>
           <div class="set-info set-card" data-folder-card><h3>Library folder</h3><div data-folder-host></div></div>`) +
          `<div class="set-info set-card" data-saving><h3>Saving</h3>
             <dl><dt>Status</dt><dd data-testid="storage-save-state" data-save-state>…</dd><dt>Last verified save</dt><dd data-save-verified>…</dd><dt>${DESKTOP ? "This window" : "This tab"}</dt><dd data-testid="storage-role" data-save-role>…</dd></dl>
             <p class="set-help">Every change is saved within a fraction of a second and read back to check${DESKTOP ? "; the workspace folder is written about 2 seconds after editing pauses, and when the app closes" : ""}. The indicator at the bottom shows the state; clicking it brings you here.</p></div>
           <div class="set-info set-card" data-backup><h3>Backups and exports</h3>
             <p data-testid="set-last-backup" data-last-backup>…</p>
             <div class="action-rows">
               <div class="action-row"><button type="button" data-backup-action="full" data-testid="set-export-full">${EXPORT_WORDS.backup.label}</button><span>One <code>.canvast</code> file with everything, including the files: the way back. Checked before it is handed over.</span></div>
               <div class="action-row"><button type="button" data-backup-action="changes" data-testid="set-export-changes">${EXPORT_WORDS.changes.label}</button><span>Only what changed since the last backup: small. Keep it with the full backup and the earlier ones; restoring takes them all together. Needs a full backup first.</span></div>
               <div class="action-row"><button type="button" data-backup-action="advanced" data-testid="set-export-advanced">Advanced export</button><span>A <code>.canvast</code> file of what you choose: items and folders, with or without the canvases. Not a backup.</span></div>
               <div class="action-row"><button type="button" data-backup-action="files" data-testid="set-export-files">${EXPORT_WORDS.zip("workspace").label}</button><span>Just your original files, as they are, sorted by type or by your folders.</span></div>
               <div class="action-row"><button type="button" data-backup-action="import" data-testid="set-import">${EXPORT_WORDS.import.label}</button><span>Add a backup (or a full one with its incremental ones, chosen together) to this workspace; nothing existing is replaced.</span></div>
               <input type="file" multiple accept=".canvast,.zip,application/zip" hidden data-testid="set-import-input">
             </div>
             <p class="set-help">${DESKTOP ? "Each export asks where to save the file." : "The browser does not report whether a download finished, so keep the file somewhere safe."}</p></div>` +
          (DESKTOP
            ? `<div class="set-info set-card" data-reset-card><h3>Rebuild from the folder</h3>
             <p>Clears this device's working copy and reads the workspace again from its folder, for when something looks wrong. The files in the folder are not touched, and settings stay. (To delete a workspace, delete its folder.)</p>
             <div class="storage-actions"><button type="button" data-reset-all data-testid="reset-all">Rebuild from folder…</button></div></div>`
            : `<div class="set-info set-card set-danger" data-reset-card><h3>Start from scratch</h3>
             <p>Deletes everything canvast keeps in this browser: all boards and canvases, the library, saved styles and settings. You are asked first, and offered a backup.</p>
             <div class="storage-actions"><button type="button" class="is-danger" data-reset-all data-testid="reset-all">Delete all data…</button></div></div>`)
        : t.id === "about"
          ? `<div class="set-info set-card"><h3 class="about-title"><span class="about-logo">${logoSvg()}</span>canvast <span data-testid="about-version">${esc(typeof __CANVAST_VERSION__ === "string" ? __CANVAST_VERSION__ : "dev")}</span></h3><p>${DESKTOP ? "An endless canvas that works offline: the desktop app, on a workspace folder. Drawing uses Canvas 2D." : "An endless canvas that works offline, in one file. Drawing uses the browser's Canvas 2D (the browser decides whether the graphics card helps)."}</p></div>
             <div class="set-info set-card"><h3>${DESKTOP ? "What this app can use" : "This browser"}</h3><dl data-testid="about-capabilities">${capabilities().map((c) => `<dt>${c.ok ? "✓" : "✗"} ${esc(c.name)}</dt><dd>${esc(c.note)}</dd>`).join("")}</dl></div>
             <div class="set-info set-card"><h3>Errors this session</h3><ul class="set-errors" data-testid="about-errors"></ul>
               <div class="storage-actions"><button type="button" data-about="report" data-testid="about-report">Save diagnostic report</button><button type="button" data-about="all" data-testid="about-all" hidden>Show all…</button><button type="button" data-about="clear" data-testid="about-clear">Clear the list</button></div>
               <p class="set-help">The report is a text file with the version, this browser, the numbers above and the errors. It holds no canvas content. canvast sends nothing: you send the file if you choose to.</p></div>
             <div class="set-info set-card"><h3>Licences</h3><details><summary>Software this app is built from</summary><pre class="set-licences" data-testid="about-licences">${esc(NOTICES)}</pre></details></div>`
        : `<div class="set-info set-card"><p>canvast works entirely on this device. It makes no network requests: the page is one file and its security policy refuses every connection.</p>
           <p>Nothing you draw, import or write leaves this browser unless you export it yourself.</p></div>`;
    return `<section role="tabpanel" id="set-panel-${t.id}" aria-labelledby="set-tab-${t.id}" data-panel="${t.id}" hidden><h2>${esc(t.label)}</h2>${body}</section>`;
  }).join("");
  root.innerHTML = `<div class="set-head"><h1 class="set-title">Settings</h1></div>
    <div class="set-body"><div class="set-side"><div class="set-searchbox">${ICONS.search}<input type="search" class="set-search" data-testid="settings-search" placeholder="Search settings" aria-label="Search settings" title="Search settings (press / to start)" autocomplete="off" spellcheck="false"><button type="button" class="cs-clear" data-search-clear aria-label="Clear the search" title="Clear the search" hidden>${ICONS.x}</button></div><div class="set-tabs" role="tablist" aria-label="Settings" aria-orientation="vertical" data-view-state>${tabsHtml}</div></div><div class="set-panels">${panelsHtml}<p class="set-none" data-testid="settings-none" role="status" hidden></p></div></div>`;

  drawNoteSample(root);
  const tabs = [...root.querySelectorAll<HTMLButtonElement>('[role="tab"]')];
  const searchEl = root.querySelector<HTMLInputElement>(".set-search")!;
  const clearEl = root.querySelector<HTMLButtonElement>("[data-search-clear]")!;
  const panelsEl = root.querySelector<HTMLElement>(".set-panels")!;
  // (a page of cards only, `is-cards`, is laid out in columns: marked once, as its parts are fixed)
  for (const sec of panelsEl.querySelectorAll<HTMLElement>(":scope > section")) sec.classList.toggle("is-cards", [...sec.children].every((c) => c.matches("h2, .set-card")));
  const noneEl = root.querySelector<HTMLElement>('[data-testid="settings-none"]')!;
  const panels = [...root.querySelectorAll<HTMLElement>('[role="tabpanel"]')];
  let current = "drawing";
  // A tab's panel is wired (its listeners) once; a later visit only draws it again. Wiring at every visit stacked the listeners: one press, two dialogs.
  const wired = new Map<string, () => void>();
  const once = (id: string, wire: () => () => void): (() => void) => wired.get(id) ?? (wired.set(id, wire()), wired.get(id)!);
  const select = (id: string, focus = false): void => {
    current = id;
    for (const t of tabs) {
      const on = t.dataset["tab"] === id;
      t.setAttribute("aria-selected", String(on));
      t.tabIndex = on ? 0 : -1;
      if (on && focus) t.focus();
    }
    for (const p of panels) p.hidden = p.dataset["panel"] !== id;
    cancelCapture();
    if (id === "storage") void storage();
    if (id === "sharing") {
      const host = root.querySelector<HTMLElement>('[data-panel="sharing"]');
      const share = desktopBridge()?.share;
      if (host && share) once(id, () => mountSharing(host, share, plainRowHtml))();
    }
    if (id === "privacy") for (const k of ["workspace", "hidden"] as const) void passwordCard(k, "status");
    if (id === "about") showErrors();
  };
  const showErrors = (): void => {
    const ul = root.querySelector<HTMLElement>("[data-testid=about-errors]");
    if (!ul) return;
    // (the latest only: the whole list, up to 100, opens in a dialog, so the page never grows with it)
    const latest = errorLog().at(-1);
    ul.innerHTML = latest ? errorLine(latest) : "<li>none</li>";
    const all = root.querySelector<HTMLButtonElement>("[data-about=all]");
    if (all) {
      all.hidden = errorLog().length < 2;
      all.textContent = `Show all ${errorLog().length}…`;
    }
  };
  onErrorLog(showErrors);
  // view-state: (lists to read: concealed folders, errors, about)
  root.addEventListener("click", (e) => {
    if ((e.target as HTMLElement).closest("[data-concealed-show]") && backup?.concealedFolders) {
      void backup.concealedFolders().then((names) => listDialog({ title: "Concealed folders", testid: "concealed-dialog", lines: ["Their items are listed only when the folder is opened. Reveal one from its ⋯ menu in the Library."], body: () => `<ul class="set-errors">${names.map((n) => `<li>${esc(n)}</li>`).join("") || "<li>None</li>"}</ul>` }));
      return;
    }
    const b = (e.target as HTMLElement).closest<HTMLElement>("[data-about]");
    if (!b) return;
    if (b.dataset["about"] === "clear") clearErrorLog();
    else if (b.dataset["about"] === "all") errorsDialog();
    else {
      const blob = new Blob([diagnosticReport(backup ? { "Settings changed from the defaults": settings.changedKeys() } : {})], { type: "text/plain" });
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = `canvast-diagnostics-${new Date().toISOString().slice(0, 10)}.txt`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 30_000);
    }
  });

  /**
   * Search: every word must be somewhere in a row (its name, its help, the key, the card and tab it is on). While a search is on, all the
   * tabs show together with only what matches, and each tab in the list says how many matches it has. An empty search puts it all back.
   */
  const search = (): void => {
    const words = searchEl.value.toLowerCase().split(/\s+/).filter(Boolean);
    clearEl.hidden = words.length === 0;
    panelsEl.classList.toggle("is-searching", words.length > 0);
    root.querySelector(".set-body")!.classList.toggle("is-searching", words.length > 0);
    let total = 0;
    for (const sec of panels) {
      const tabLabel = SETTINGS_TABS.find((t) => t.id === sec.dataset["panel"])!.label.toLowerCase();
      let hits = 0;
      for (const card of sec.querySelectorAll<HTMLElement>(".set-card")) {
        const title = card.querySelector(":scope > h3, :scope > h4")?.textContent?.toLowerCase() ?? "";
        const rows = [...card.querySelectorAll<HTMLElement>(".set-row")];
        const items = rows.length ? rows : [card];
        let cardHits = 0;
        for (const el of items) {
          const hit = words.every((w) => `${el.textContent} ${title} ${tabLabel}`.toLowerCase().includes(w));
          el.classList.toggle("set-miss", words.length > 0 && !hit);
          if (hit) cardHits++;
        }
        card.classList.toggle("set-miss", words.length > 0 && cardHits === 0);
        hits += words.length > 0 ? cardHits : 0;
      }
      for (const h of sec.querySelectorAll<HTMLElement>("h3.set-sub, .set-note")) h.classList.toggle("set-miss", words.length > 0);
      sec.classList.toggle("set-miss", words.length > 0 && hits === 0);
      const badge = root.querySelector<HTMLElement>(`[data-tab="${sec.dataset["panel"]}"] .set-hits`)!;
      badge.textContent = words.length > 0 && hits > 0 ? String(hits) : "";
      total += hits;
    }
    noneEl.hidden = words.length === 0 || total > 0;
    noneEl.textContent = `Nothing in Settings matches "${searchEl.value.trim()}".`;
  };
  searchEl.addEventListener("input", search); // view-state: (typing the search)
  // view-state: (clears the search)
  clearEl.addEventListener("click", () => {
    searchEl.value = "";
    search();
    searchEl.focus();
  });
  // view-state: (Escape empties the search)
  searchEl.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && searchEl.value) {
      e.stopPropagation(); // the first Escape clears the search; the next closes Settings
      searchEl.value = "";
      search();
    }
  });
  // "/" starts a search from anywhere in Settings that is not a field.
  // view-state: (/ starts a search)
  root.addEventListener("keydown", (e) => {
    const t = e.target as HTMLElement;
    if (e.key === "/" && !e.ctrlKey && !e.metaKey && !e.altKey && !t.closest("input, select, textarea")) {
      e.preventDefault();
      searchEl.focus();
    }
  });

  /** The Saving card: how saving is going. */
  const saving = (): void => {
    if (!backup) return;
    const v = backup.saving();
    const set = (sel: string, text: string): void => {
      const el = root.querySelector<HTMLElement>(sel);
      if (el) el.textContent = text;
    };
    set("[data-save-state]", v.error ? `${v.state}: ${v.error}` : v.state);
    set("[data-save-verified]", v.lastVerified);
    set("[data-save-role]", v.role);
  };
  backup?.onSaving(saving);

  const storage = async (): Promise<void> => {
    const set = (sel: string, text: string): void => {
      const el = root.querySelector<HTMLElement>(sel);
      if (el) el.textContent = text;
    };
    const mb = (n: number | undefined): string => (n === undefined ? "unknown" : n >= 1e9 ? `${(n / 1e9).toFixed(1)} GB` : `${Math.round(n / 1e6)} MB`);
    try {
      const est = await navigator.storage?.estimate?.();
      set("[data-used]", mb(est?.usage));
      set("[data-quota]", est?.quota !== undefined && est.usage !== undefined ? `${mb(est.quota)} (${Math.round((est.usage / est.quota) * 100)}% used)` : mb(est?.quota));
      const persisted = await navigator.storage?.persisted?.();
      set("[data-persisted]", persisted === undefined ? "unknown" : persisted ? "Yes" : "No (the browser may clear it when space is short)");
      const ask = root.querySelector<HTMLButtonElement>("[data-persist]");
      if (ask) ask.hidden = persisted !== false || !backup;
    } catch {
      set("[data-used]", "unknown");
      set("[data-quota]", "unknown");
      set("[data-persisted]", "unknown");
    }
    if (backup) {
      saving();
      const host = root.querySelector<HTMLElement>("[data-folder-host]");
      if (host) void backup.folder(host);
      void fillSplit();
      const last = await backup.last();
      set("[data-last-backup]", last ? `Last backup: ${new Date(last.at).toLocaleString()} (${last.kind === "incremental" ? "incremental" : "full"}), ${last.fileName}, ${mb(last.bytes)}.` : "No backup made yet.");
      const ro = backup.readOnly();
      for (const b of root.querySelectorAll<HTMLButtonElement>("[data-backup-action]")) {
        const a = b.dataset["backupAction"];
        b.disabled = (ro && a === "import") || (!last && a === "changes"); // (changes go on from a backup: none yet, none to go on from)
      }
    }
  };
  /** A password card of Privacy: show whether there is a password, or change it and show the result. */
  const pwTurn: Partial<Record<"hidden" | "workspace", number>> = {};
  const passwordCard = async (kind: "hidden" | "workspace", action: "status" | "set" | "remove" | "lock" | "newkey"): Promise<void> => {
    if (!backup) return;
    const card = root.querySelector<HTMLElement>(`[data-pw-card="${kind}"]`)!;
    if (action === "lock") {
      // (at once: locking writes what waits first, which can take a moment)
      card.querySelector<HTMLElement>('[data-pw="lock"]')!.hidden = true;
      card.querySelector<HTMLElement>("[data-pw-state]")!.textContent = "Locking: writing what waits first…";
    }
    // (only the latest call draws the card: a status asked when the tab opened may answer after a lock pressed since)
    const turn = (pwTurn[kind] = (pwTurn[kind] ?? 0) + 1);
    const r = await backup.password(kind, action);
    if (turn !== pwTurn[kind]) return;
    card.querySelector<HTMLElement>("[data-pw-state]")!.textContent = r.text;
    card.querySelector<HTMLElement>('[data-pw="set"]')!.textContent = r.has ? "Change the password…" : "Set a password…";
    card.querySelector<HTMLElement>('[data-pw="remove"]')!.hidden = !r.has;
    const lock = card.querySelector<HTMLElement>('[data-pw="lock"]');
    if (lock) lock.hidden = !r.open;
    const rekey = card.querySelector<HTMLElement>('[data-pw="newkey"]');
    if (rekey) rekey.hidden = !r.rekey;
  };
  root.addEventListener("click", (e) => {
    const pw = (e.target as HTMLElement).closest<HTMLElement>("[data-pw]");
    if (pw && backup) {
      pressCommand(`password.${pw.dataset["pw"]}`, { kind: pw.dataset["kind"]! });
      return;
    }
    if (backup && (e.target as HTMLElement).closest("[data-reset-all]")) {
      void backup.reset();
      return;
    }
    if (backup && (e.target as HTMLElement).closest("[data-persist]")) {
      void backup.persist().then(() => storage());
      return;
    }
    const b = (e.target as HTMLElement).closest<HTMLButtonElement>("[data-backup-action]");
    if (!b || !backup) return;
    const a = b.dataset["backupAction"];
    if (a === "import") root.querySelector<HTMLInputElement>("[data-testid=set-import-input]")!.click();
    else void (a === "full" ? backup.exportFull() : a === "changes" ? backup.exportChanges() : a === "advanced" ? backup.exportAdvanced() : backup.exportFiles()).then(() => storage());
  });
  /** The Library files row: the workspace's split, and about how big one file is for this library. */
  const fillSplit = async (): Promise<void> => {
    const select = root.querySelector<HTMLSelectElement>("[data-library-split]");
    const info = await backup?.librarySplit?.get().catch(() => null);
    if (!select || !info) return;
    select.value = String(info.split);
    const per = Math.ceil(info.items / 16 ** info.split) * 280; // (bytes of an item's line, typical)
    const size = root.querySelector<HTMLElement>("[data-library-split-size]");
    if (size) size.textContent = `This library: ${plural(info.items, "item")}, about ${per < 1024 ? `${per} bytes` : per < 2 ** 20 ? `${Math.round(per / 1024)} KB` : `${(per / 2 ** 20).toFixed(1)} MB`} a file.`;
  };
  root.addEventListener("change", (e) => {
    const split = (e.target as HTMLElement).closest<HTMLSelectElement>("[data-library-split]");
    if (split && backup?.librarySplit) pressCommand("settings.librarySplit", { split: split.value });
  });
  // commands: settings.importBackup (the files chosen)
  root.addEventListener("change", (e) => {
    const input = e.target as HTMLInputElement;
    if (input.dataset["testid"] !== "set-import-input" || !backup) return;
    const files = [...(input.files ?? [])];
    input.value = "";
    if (files.length) pressCommand("settings.importBackup", { files });
  });

  /** The command waiting for its keys: a key chip pressed replaces that key (`from`; none: all of them), + puts another beside them. */
  let capturing: { id: string; mode: "replace" | "add"; from?: string } | null = null;
  /** A choice that needs a word from the person first: a warning, or a key another command has. */
  let pending: { id: string; mode: "replace" | "add"; from?: string; combo: string; owners: KeyCommand[]; why: string } | null = null;
  /** What the last change of keys said, under the row it was about (null: under Reset every shortcut), with its buttons when it asks. */
  let note: { row: string | null; html: string } = { row: null, html: "" };
  const placeNote = (): void => {
    root.querySelector("[data-key-note]")?.remove();
    if (!note.html) return;
    const at = (note.row && root.querySelector<HTMLElement>(`[data-key-row="${note.row}"]`)) || root.querySelector<HTMLElement>("[data-key-note-top]");
    at?.insertAdjacentHTML("beforeend", `<div class="set-note set-key-note" data-key-note role="status">${note.html}</div>`);
  };
  const nameOf = (id: string): string => KEY_COMMANDS.find((c) => c.id === id)!.name;
  // (a painting key named as one of the app's is told apart for who hears it: the two rows stand under their own headings)
  const said = (c: (typeof KEY_COMMANDS)[number]): string => (c.id.startsWith("painting.") && KEY_COMMANDS.some((o) => o !== c && o.name === c.name) ? `${c.name} (painting)` : c.name);
  const renderKeys = (): void => {
    const host = root.querySelector<HTMLElement>("[data-tool-keys]");
    if (!host) return;
    let group = "";
    host.innerHTML = KEY_COMMANDS.map((c) => {
      const head = c.group !== group ? `${group ? "</div>" : ""}<div class="set-card"><h3>${esc(c.group)}</h3>` : "";
      group = c.group;
      // Each key a chip: pressed, it waits for the keys that replace it (the others stay); its × takes it away. Two keys read "A or B".
      const keys = keymap.bindings(c.id);
      const one = keys.length === 1;
      const chips = keys.length
        ? keys.map((b) => capturing?.id === c.id && capturing.from === b
            ? `<kbd class="set-key is-waiting">press the keys…</kbd>`
            : `<span class="set-chip"><button type="button" class="set-key" data-change-key="${c.id}" data-mode="replace" data-combo="${esc(b)}" aria-label="${one ? `Change the keys for ${esc(said(c))}` : `Change ${esc(displayCombo(b))} for ${esc(said(c))}`}" title="Change: press the new keys">${esc(displayCombo(b))}</button><button type="button" class="set-chip-x" data-key-remove="${c.id}" data-combo="${esc(b)}" aria-label="Take ${esc(displayCombo(b))} away from ${esc(said(c))}" title="Take this key away">${ICONS.x}</button></span>`).join(`<span class="set-or">or</span>`)
        : capturing?.id === c.id && capturing.mode === "replace" ? `<kbd class="set-key is-waiting">press the keys…</kbd>`
        : `<button type="button" class="set-key is-none" data-change-key="${c.id}" data-mode="replace" aria-label="Change the keys for ${esc(said(c))}" title="Give it a key: press the keys">no key</button>`;
      const adding = capturing?.id === c.id && capturing.mode === "add" ? `<span class="set-or">or</span><kbd class="set-key is-waiting">press the keys…</kbd>` : "";
      return `${head}<div class="set-row set-keyrow" data-key-row="${c.id}"><span class="set-label">${esc(said(c))}</span>
        <div class="set-control"><span class="set-chips">${chips}${adding}</span><button type="button" class="set-reset" data-change-key="${c.id}" data-mode="add" aria-label="Add a key for ${esc(said(c))}" title="Add another key">${ICONS.plus}</button><button type="button" class="set-reset" data-key-reset="${c.id}" aria-label="Reset the keys for ${esc(said(c))} to their default" title="Back to its own keys"${keymap.isDefault(c.id) ? " disabled" : ""}>${ICONS.settingReset}</button></div></div>`;
    }).join("") + "</div>";
    placeNote();
    findKeys();
  };
  /** Shortcuts' own search: a command by its name or group, or by its keys, typed (ctrl+z) or pressed (Press keys). */
  let keysPressing = false;
  /** The keys pressed to find a shortcut (Press keys): only shortcuts with those keys match, not names (a "p" is no name's "p"). */
  let keysPressed: string | null = null;
  const findKeys = (): void => {
    const input = root.querySelector<HTMLInputElement>("[data-keys-find]");
    if (!input) return;
    const q = input.value.trim().toLowerCase();
    const pressed = keysPressed;
    const combo = q.replace(/\s+/g, "");
    const keyHit = (b: string): boolean => [b, displayCombo(b)].some((k) => { const s = k.toLowerCase().replace(/\s+/g, ""); return s === combo || (combo.includes("+") && s.includes(combo)); });
    let shown = 0;
    for (const row of root.querySelectorAll<HTMLElement>("[data-key-row]")) {
      const c = KEY_COMMANDS.find((x) => x.id === row.dataset["keyRow"]);
      const hit = !q || !c || (pressed ? keymap.bindings(c.id).includes(pressed) : c.name.toLowerCase().includes(q) || c.group.toLowerCase().includes(q) || keymap.bindings(c.id).some(keyHit));
      row.hidden = !hit;
      if (hit) shown++;
    }
    for (const card of root.querySelectorAll<HTMLElement>("[data-tool-keys] > .set-card")) {
      const rows = [...card.querySelectorAll<HTMLElement>("[data-key-row]:not([hidden])")];
      card.hidden = !rows.length;
      for (const r of card.querySelectorAll<HTMLElement>("[data-key-row]")) r.classList.toggle("is-last", r === rows.at(-1));
    }
    // (the fixed shortcuts: each key and what it does)
    for (const dt of root.querySelectorAll<HTMLElement>(".set-keys > .set-card dt")) {
      const dd = dt.nextElementSibling as HTMLElement | null;
      const text = `${dt.textContent} ${dd?.textContent ?? ""}`.toLowerCase();
      const hit = !q || (pressed ? keyHit(dt.textContent ?? "") : text.includes(q) || keyHit(dt.textContent ?? ""));
      dt.hidden = !hit;
      if (dd) dd.hidden = !hit;
      if (hit && q) shown++;
    }
    for (const card of root.querySelectorAll<HTMLElement>(".set-keys > .set-card")) card.hidden = !!q && !card.querySelector("dt:not([hidden])");
    const none = root.querySelector<HTMLElement>("[data-keys-none]");
    if (none) none.hidden = !q || shown > 0;
  };
  const pressToFind = (on: boolean): void => {
    keysPressing = on;
    keymap.capturing = on || !!capturing;
    const b = root.querySelector<HTMLElement>("[data-keys-press]");
    b?.setAttribute("aria-pressed", String(on));
    const input = root.querySelector<HTMLInputElement>("[data-keys-find]");
    if (input) input.placeholder = on ? "Press the keys…" : "Find a shortcut by its name or keys";
  };
  // view-state: (the shortcuts shown: a search, not a setting)
  root.addEventListener("input", (e) => {
    if ((e.target as HTMLElement).matches?.("[data-keys-find]")) (keysPressed = null), findKeys();
  });
  // view-state: (Press keys: the next keys pressed are searched for, not run)
  root.addEventListener("click", (e) => {
    if (!(e.target as HTMLElement).closest?.("[data-keys-press]")) return;
    cancelCapture();
    pressToFind(!keysPressing);
  });
  // view-state: (the keys pressed to find a shortcut fill its search: nothing runs)
  window.addEventListener("keydown", (e) => {
    if (!keysPressing || root.hidden) return;
    e.preventDefault();
    e.stopPropagation();
    if (e.key === "Escape") return pressToFind(false);
    const combo = comboOfEvent(e);
    if (!combo) return; // (a modifier alone: wait for the key it goes with)
    const input = root.querySelector<HTMLInputElement>("[data-keys-find]");
    if (input) input.value = displayCombo(combo);
    keysPressed = combo;
    pressToFind(false);
    findKeys();
  }, true);
  const keyNote = (text: string, row: string | null = note.row): void => {
    note = { row, html: esc(text) };
    placeNote();
    pending = null;
  };
  /** Give `combo` to a command (replacing its keys, or beside them), taking it from the commands in `owners`. */
  const bind = (id: string, mode: "replace" | "add", combo: string, owners: readonly KeyCommand[], from?: string): void => {
    for (const o of owners) pressCommand("keys.set", { id: o.id, keys: keymap.bindings(o.id).filter((c) => c !== combo) });
    const now = keymap.bindings(id);
    const keys = mode === "add" ? [...now, combo] : from && now.includes(from) ? now.map((c) => (c === from ? combo : c)) : [combo];
    pressCommand("keys.set", { id, keys: [...new Set(keys)] });
  };
  // Settings' commands (ADR 0205): every row, key and button of this view runs one; an agent never gets the settings of its own link,
  // the hidden items' or a password's (refusedToAgents, and the password commands are the person's only).
  const KIND: OptionSpec = { name: "kind", type: "choice", doc: "the hidden items' password, or the workspace's", required: true, choices: ["hidden", "workspace"] };
  const setCmd = (id: string, title: string, hint: string, risk: Risk, options: readonly OptionSpec[], exec: NonNullable<Command["exec"]>, why: () => string | null = () => null): Command => ({ id, group: "Settings", kind: "settings", title, hint, risk, options, why, exec });
  commands.setProvider("settings-view", () => [
    // (settings.set and settings.reset are there from the start: commands/settings-commands.ts, settingsCore)
    setCmd("keys.set", "Set command keys", "Settings > Shortcuts", "edit", [{ name: "id", type: "text", doc: "the command (a shortcut's id)", required: true }, { name: "keys", type: "json", doc: "its keys, as text: [\"Ctrl+Shift+F\"]", required: true }], (o) => {
      const keys = o["keys"];
      if (!Array.isArray(keys) || !keys.every((k) => typeof k === "string")) return { ok: false, error: '"keys" is a list of keys as text.' };
      if (!KEY_COMMANDS.some((c) => c.id === o["id"])) return { ok: false, error: `No shortcut "${String(o["id"])}".` };
      keymap.set(String(o["id"]), keys as string[]);
    }),
    setCmd("keys.reset", "Reset command keys", "Back to its own keys", "edit", [{ name: "id", type: "text", doc: "the command (a shortcut's id)", required: true }], (o) => void keymap.reset(String(o["id"]))),
    setCmd("notes.resetStyles", "Reset note styles", "Settings > Notes > Note styles, all back to their own values", "edit", [], () => {
      for (const key of Object.keys(SETTINGS) as SettingKey[]) if (key.startsWith("notes.style.")) settings.reset(key);
    }),
    setCmd("keys.resetAll", "Reset every shortcut", "All back to their own keys", "edit", [], () => settings.reset("keys.custom" as SettingKey)),
    ...(["set", "remove", "lock", "newkey"] as const).map((action) => setCmd(`password.${action}`, { set: "Set a password", remove: "Remove a password", lock: "Lock now", newkey: "A new key" }[action], { set: "Of the hidden items or the workspace", remove: "Of the hidden items or the workspace", lock: "Nothing opens until the password is typed", newkey: "Encrypt again with a new key" }[action], action === "lock" ? "edit" : "refused", [KIND], (o) => passwordCard(o["kind"] as "hidden" | "workspace", action), () => (backup ? null : "Not in this build."))),
    setCmd("settings.librarySplit", "Split library index", "Into more, smaller files", "edit", [{ name: "split", type: "choice", doc: "1, 2 or 3", required: true, choices: ["1", "2", "3"] }], (o) => backup?.librarySplit?.set(Number(o["split"]) as 1 | 2 | 3).then(() => fillSplit()), () => (backup?.librarySplit ? null : "Not in this build.")),
    setCmd("settings.importBackup", EXPORT_WORDS.import.label, EXPORT_WORDS.import.hint, "confirm", [{ name: "files", type: "json", doc: "the files chosen (in the page); none: the file picker opens" }], (o) => {
      if (o["files"] === undefined) return void root.querySelector<HTMLInputElement>('[data-testid="set-import-input"]')?.click();
      const files = o["files"];
      if (!Array.isArray(files) || !files.every((f) => f instanceof File)) return { ok: false, error: '"files" is a list of files (in the page).' };
      return backup?.importFiles(files).then(() => storage());
    }, () => (backup ? null : "Not in this build.")),
    setCmd("notes.repairLinks", "Repair note links", "Broken links written again to the items they meant", "edit", [], async () => {
      const r = await backup?.repairNoteLinks?.();
      const note = root.querySelector<HTMLElement>("[data-repair-note]");
      if (!r) return { ok: false, error: "The links were not repaired." };
      const text = r.links ? `${plural(r.links, "link")} repaired in ${plural(r.notes, "note")}.` : "No broken link had an item to point to.";
      const left = r.left ? ` ${plural(r.left, "link")} ${r.left === 1 ? "has" : "have"} two or more items it may mean, or none: left as ${r.left === 1 ? "it is" : "they are"}.` : "";
      if (note) {
        note.hidden = false;
        note.textContent = text + left;
      }
      return { ok: true, result: r };
    }, () => (backup?.repairNoteLinks ? null : "Not in this build.")),
  ]);
  const askNote = (text: string, yes: string): void => {
    note = { row: note.row, html: `<span>${esc(text)}</span> <button type="button" class="set-reset" data-key-yes>${esc(yes)}</button> <button type="button" class="set-reset" data-key-no>Cancel</button>` };
    placeNote();
  };
  const all = [...SETTINGS_TABS.flatMap((t) => t.rows ?? []), ...(DESKTOP ? [DELETE_TO_ROW, TRASH_DAYS_ROW] : [])];
  /** Show the stored values in the controls (never while one is being typed into: only called on a change). */
  /** Each control of Settings and the command it runs (ADR 0205). */
  const SETTINGS_CONTROLS: ReadonlyArray<readonly [string, string]> = [["[data-set]", "settings.set"], ["[data-colour]", "settings.set"], ["[data-adaptive]", "settings.set"], ["[data-preset]", "settings.set"], ["[data-reset]", "settings.reset"], ["[data-change-key]", "keys.set"], ["[data-key-remove]", "keys.set"], ["[data-key-yes]", "keys.set"], ["[data-key-reset]", "keys.reset"], ["[data-keys-reset-all]", "keys.resetAll"], ["[data-reset-styles]", "notes.resetStyles"], ["[data-pw]", "password.set"], ["[data-library-split]", "settings.librarySplit"], ["[data-repair-links]", "notes.repairLinks"], ["[data-switch-workspace]", "workspace.switch"]];
  // The folder names a folder setting suggests (one list for all of them), read again each time Settings opens.
  const folderList = document.createElement("datalist");
  folderList.id = "set-folders";
  root.append(folderList);
  const fillFolders = async (): Promise<void> => {
    const names = (await backup?.folders().catch(() => [])) ?? [];
    folderList.replaceChildren(...names.map((n) => Object.assign(document.createElement("option"), { value: n, textContent: n })));
  };
  const refresh = (): void => {
    markCommands(root, SETTINGS_CONTROLS);
    for (const b of root.querySelectorAll<HTMLElement>("[data-key-no], [data-concealed-show], [data-about], [data-reload]")) b.dataset["viewState"] = "";
    renderKeys();
    search();
    // Privacy › Concealed folders: how many, and the list (a list that grows opens in a dialog, never on the page).
    const nConcealed = (JSON.parse(settings.get("library.concealed")) as string[]).length;
    const nEl = root.querySelector<HTMLElement>("[data-concealed-n]");
    if (nEl) nEl.textContent = nConcealed ? plural(nConcealed, "folder") : "None";
    // Painting › Pies: how many of your own (the list opens in a dialog)
    const piesEl = root.querySelector<HTMLElement>("[data-pies-n]");
    if (piesEl) piesEl.textContent = plural(madePies(settings.get("painting.quick")), "pie");
    const keysEl = root.querySelector<HTMLElement>("[data-keys-n]");
    if (keysEl) keysEl.textContent = plural(madeKeys(settings.get("painting.quick")), "key");
    const showEl = root.querySelector<HTMLButtonElement>("[data-concealed-show]");
    if (showEl) showEl.disabled = !nConcealed || !backup?.concealedFolders;
    for (const r of all) {
      const el = root.querySelector<HTMLInputElement | HTMLSelectElement>(`[data-set="${r.key}"]`);
      if (!el) continue;
      const v = settings.get(r.key) as SettingValue<typeof r.key>;
      if (r.control.kind === "colour") {
        (el.querySelector(".set-colour-dot") as HTMLElement).style.background = swatchBackground(String(v));
        el.querySelector(".set-colour-hex")!.textContent = String(v).toUpperCase();
      } else if (r.control.kind === "toggle") (el as HTMLInputElement).checked = v === true;
      else el.value = String(v);
      const out = el.parentElement?.querySelector("output");
      if (out && r.control.kind === "range") out.textContent = `${fmt(Number(v))} ${r.control.unit ?? ""}`.trim();
      if (r.control.kind === "range" && r.control.adaptive) {
        const on = settings.get(r.control.adaptive) === true;
        root.querySelector(`[data-adaptive="${r.control.adaptive}"]`)?.setAttribute("aria-pressed", String(on));
        (el as HTMLInputElement).disabled = on;
      }
      if (r.offWhen) {
        const v = settings.get(r.offWhen.key), is = r.offWhen.is, off = Array.isArray(is) ? is.includes(v) : v === is;
        el.disabled = off;
        el.title = off ? r.offWhen.why : "";
      }
      const reset = root.querySelector<HTMLButtonElement>(`[data-reset="${r.key}"]`);
      if (reset) reset.disabled = v === SETTINGS[r.key].default;
    }
  };

  root.addEventListener("input", (e) => {
    const t = e.target as HTMLInputElement;
    const key = t.dataset?.["set"] as SettingKey | undefined;
    if (!key) return;
    const row = all.find((r) => r.key === key)!;
    if (row.control.kind === "range") {
      const out = t.parentElement?.querySelector("output");
      if (out) out.textContent = `${fmt(Number(t.value))} ${row.control.unit ?? ""}`.trim();
      if (row.control.live) pressCommand("settings.set", { key, value: Number(t.value) });
    }
  });
  root.addEventListener("change", (e) => {
    const t = e.target as HTMLInputElement | HTMLSelectElement;
    const key = t.dataset?.["set"] as SettingKey | undefined;
    if (!key) return;
    const row = all.find((r) => r.key === key)!;
    const value = row.control.kind === "toggle" ? (t as HTMLInputElement).checked : row.control.kind === "range" ? Number(t.value) : t.value;
    // A value the setting refuses puts the control back to what is stored.
    void runCommand("settings.set", { key, value }).then((r) => !r.ok && refresh());
  });
  root.addEventListener("click", (e) => {
    const t = e.target as HTMLElement;
    const tab = t.closest<HTMLElement>("[data-tab]");
    if (tab) {
      select(tab.dataset["tab"]!);
      // While searching every tab shows: the one chosen scrolls into view.
      if (panelsEl.classList.contains("is-searching")) panels.find((p) => p.dataset["panel"] === tab.dataset["tab"])?.scrollIntoView({ block: "start", behavior: "smooth" });
      return;
    }
    const swatch = t.closest<HTMLElement>("[data-colour]");
    if (swatch) {
      const key = swatch.dataset["colour"] as SettingKey;
      const label = all.find((r) => r.key === key)?.label ?? "Colour";
      return openColourPopover(swatch, { name: label, value: String(settings.get(key)), onInput: (hex) => void pressCommand("settings.set", { key, value: hex }) });
    }
    const adaptive = t.closest<HTMLElement>("[data-adaptive]");
    if (adaptive) return void pressCommand("settings.set", { key: adaptive.dataset["adaptive"]!, value: !settings.get(adaptive.dataset["adaptive"] as SettingKey) });
    const preset = t.closest<HTMLElement>("[data-preset]");
    if (preset) return void pressCommand("settings.set", { key: preset.dataset["preset"]!, value: Number(preset.dataset["value"]) });
    const change = t.closest<HTMLElement>("[data-change-key]");
    if (change) {
      if (keysPressing) pressToFind(false);
      capturing = { id: change.dataset["changeKey"]!, mode: change.dataset["mode"] === "add" ? "add" : "replace", ...(change.dataset["combo"] ? { from: change.dataset["combo"] } : {}) };
      keymap.capturing = true;
      keyNote("", capturing.id);
      renderKeys();
      root.querySelector<HTMLElement>(`[data-change-key="${capturing.id}"][data-mode="add"]`)?.focus();
      return;
    }
    const drop = t.closest<HTMLElement>("[data-key-remove]");
    if (drop) {
      const id = drop.dataset["keyRemove"]!;
      pressCommand("keys.set", { id, keys: keymap.bindings(id).filter((c) => c !== drop.dataset["combo"]) });
      return keyNote(`${nameOf(id)}: ${displayCombo(drop.dataset["combo"]!)} taken away.${keymap.bindings(id).length ? "" : " It has no key now."}`, id);
    }
    const resetKey = t.closest<HTMLElement>("[data-key-reset]");
    if (resetKey) {
      pressCommand("keys.reset", { id: resetKey.dataset["keyReset"]! });
      return keyNote(`${nameOf(resetKey.dataset["keyReset"]!)}: back to its own keys.`, resetKey.dataset["keyReset"]!);
    }
    if (t.closest("[data-keys-reset-all]")) {
      pressCommand("keys.resetAll");
      return keyNote("Every shortcut is back to its own keys.", null);
    }
    if (t.closest("[data-key-yes]") && pending) {
      const p = pending;
      bind(p.id, p.mode, p.combo, p.owners, p.from);
      return keyNote(`${nameOf(p.id)}: ${displayCombo(p.combo)}.${p.owners.length ? ` ${p.owners.map((o) => o.name).join(" and ")} has no longer that key.` : ""}`);
    }
    if (t.closest("[data-key-no]")) return keyNote("Cancelled: nothing changed.");
    const reset = t.closest<HTMLElement>("[data-reset]");
    if (reset) return void pressCommand("settings.reset", { key: reset.dataset["reset"]! });
    if (t.closest("[data-reset-styles]"))
      return void confirmDialog({ title: "Reset note styles?", lines: ["Headings, colours, lists, tables and checkboxes all go back to their own values. Your notes are not changed."], confirmLabel: "Reset them", danger: false }).then((yes) => void (yes && pressCommand("notes.resetStyles")));
    if (t.closest("[data-reload]")) location.reload();
    if (t.closest<HTMLButtonElement>("[data-repair-links]")) pressCommand("notes.repairLinks");
    // commands: painting.pieNew (a pie of your own: its kind and name asked)
    if (t.closest<HTMLButtonElement>("[data-pies-new]")) pressCommand("painting.pieNew", { ask: true });
    // commands: painting.keyNew (a quick key of your own: its type, what it changes and its name asked)
    if (t.closest<HTMLButtonElement>("[data-keys-new]")) pressCommand("painting.keyNew", { ask: true });
    // view-state: (every quick key listed; editing, renaming and deleting one runs its command)
    if (t.closest<HTMLButtonElement>("[data-keys-show]")) showKeys();
    // view-state: (every pie listed; renaming and deleting one runs its command)
    if (t.closest<HTMLButtonElement>("[data-pies-show]")) showPies();
    if (t.closest<HTMLElement>("[data-switch-workspace]")) pressCommand("workspace.switch");
  });
  /** Stop waiting for keys (focus moved away, another tab, or the view closed): nothing changes. */
  const cancelCapture = (): void => {
    if (!capturing) return;
    capturing = null;
    keymap.capturing = false;
    renderKeys();
  };
  // view-state: (a press elsewhere stops waiting for keys)
  root.addEventListener("pointerdown", (e) => {
    if (capturing && !(e.target as HTMLElement).closest(`[data-change-key="${capturing.id}"]`)) cancelCapture();
  });
  // While waiting for keys every key press is for the command being changed, wherever the focus is (a click elsewhere cancels).
  // commands: keys.set (bind presses it)
  window.addEventListener(
    "keydown",
    (e) => {
      if (!capturing || root.hidden) return;
      e.preventDefault();
      e.stopPropagation();
      if (e.key === "Escape") {
        cancelCapture();
        keyNote("Cancelled: nothing changed.");
        return;
      }
      const combo = comboOfEvent(e);
      if (!combo) return; // (a modifier alone: wait for the key it goes with)
      const { id, mode, from } = capturing;
      capturing = null;
      keymap.capturing = false;
      const v = judge(combo, id);
      const owners = keymap.owners(combo, id);
      const shown = displayCombo(combo);
      if (v.level === "refuse") keyNote(v.why);
      else if (v.level === "warn" || owners.length) {
        keyNote("");
        const why = [v.level === "warn" ? v.why : "", owners.length ? `${shown} is already the key for ${owners.map((o) => o.name).join(" and ")}.` : ""].filter(Boolean).join(" ");
        pending = { id, mode, ...(from ? { from } : {}), combo, owners, why };
        askNote(why, owners.length ? "Use it here" : "Use it anyway");
      } else {
        bind(id, mode, combo, [], from);
        keyNote(`${nameOf(id)}: ${shown}.${v.level === "note" ? " " + v.why : ""}`);
      }
      renderKeys();
      root.querySelector<HTMLElement>(`[data-change-key="${id}"][data-mode="add"]`)?.focus();
    },
    true,
  );
  // view-state: (the tabs' arrow keys)
  root.addEventListener("keydown", (e) => {
    const tab = (e.target as HTMLElement).closest<HTMLElement>('[role="tab"]');
    if (tab && (e.key === "ArrowDown" || e.key === "ArrowUp" || e.key === "Home" || e.key === "End")) {
      const i = tabs.indexOf(tab as HTMLButtonElement);
      const n = tabs.length;
      const next = e.key === "Home" ? 0 : e.key === "End" ? n - 1 : (i + (e.key === "ArrowDown" ? 1 : n - 1)) % n;
      select(tabs[next]!.dataset["tab"]!, true);
      e.preventDefault();
      e.stopPropagation();
    } else if (e.key === "Escape") {
      e.stopPropagation();
      onClose();
    }
  });
  settings.subscribe((key) => {
    if (key === "dev.tools") root.querySelector<HTMLElement>("[data-dev-note]")!.hidden = false;
  });
  // (once for many changes made together: a backup's settings restored, or the workspace's taken, tell every setting in a row, and
  // drawing the whole page each time made an import wait for seconds once the Painting view's shortcuts were listed)
  let refreshing = false;
  settings.subscribe(() => {
    if (refreshing) return;
    refreshing = true;
    queueMicrotask(() => {
      refreshing = false;
      refresh();
    });
  });
  select(current);
  refresh();
  const tabRow = root.querySelector<HTMLElement>(".set-tabs")!;
  window.addEventListener("resize", () => syncScroll(tabRow));
  // The context menu (right click, long touch): on a setting its reset, on a shortcut its key actions: the row's own buttons, pressed.
  const ROW_ACTIONS: ReadonlyArray<readonly [selector: string, label: string, icon: string, hint: string]> = [
    ["[data-reset]", "Reset to the default", ICONS.settingReset, "As the app came"],
    ['[data-change-key][data-mode="replace"]', "Change the keys…", ICONS.tabShortcuts, "Press new ones"],
    ['[data-change-key][data-mode="add"]', "Add a key…", ICONS.plus, "One more for this"],
    ["[data-key-reset]", "Reset the keys", ICONS.settingReset, "As the app came"],
  ];
  bindContextMenu(root, {
    label: "Setting actions",
    active: () => !root.hidden,
    build: ({ target }) => {
      const row = target.closest<HTMLElement>(".set-row");
      if (!row) return null;
      const items = ROW_ACTIONS.flatMap(([sel, label, icon, hint]): MenuItem[] => {
        const b = row.querySelector<HTMLButtonElement>(sel);
        return b ? [{ label, hint, icon, disabled: b.disabled, command: b.dataset["reset"] ? "settings.reset" : "settings.set", run: () => b.click() }] : []; // (the row's own button, which runs its command)
      });
      return items.length ? items : null;
    },
  });

  return {
    show(tab?: string) {
      root.hidden = false;
      void fillFolders();
      refresh();
      select(tab && tabs.some((t) => t.dataset["tab"] === tab) ? tab : current);
      root.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]')?.focus();
      syncScroll(tabRow);
    },
    hide() {
      cancelCapture();
      root.hidden = true;
    },
  };
}
