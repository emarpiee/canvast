import type { Command, Options, OptionSpec, Result, Risk } from "../commands/types";
import { REASON } from "../commands/types";
import { EXPORT_WORDS } from "../ui/export-words";
import { isPaint, type Paint } from "../doc/paint";
import type { DashChoice } from "../doc/stroke-look";
import { PAINT_WORDS, SHEET, madeByName } from "./draw-words";
import { keepStage } from "../canvas/focus";

/**
 * The commands of the canvas (ADR 0205): tools, edit, arrange, shape, mask, path, export, view, panels, go to and workspace. Each has a
 * fixed id (the keymap's id when it has a key), a hint, a risk, its options and a reason when it cannot run. What it does is the app's,
 * reached through `CanvasActions`: this file draws nothing and imports no part of the interface, so every command works without its button.
 */
export type Panel = "adjust" | "layers" | "bookmarks" | "pattern" | "styles" | "tags";

/** One item as an outside caller reads it: `box` is its place on the view in px (null when it is off the view). */
export interface ItemRow {
  id: string; kind: string; name: string; box: { x: number; y: number; w: number; h: number } | null; selected: boolean; hidden?: boolean; locked?: boolean;
  /** A shape's or a sheet's paint (a colour, a gradient), null for none. */
  fill?: Paint | null; stroke?: Paint | null;
  /** What made a pattern's piece: its generator, settings, and how many px of the view one unit of its settings is now (a Pixel Grid's cell: size × unitPx). */
  pattern?: { generator: string; settings: Readonly<Record<string, number | string | boolean>>; unitPx: number };
}
export const ITEMS_MAX = 1000;
/** Which items `read.items` starts from: what is asked of a sheet is all that is on it. */
const listed = (o: Options): "all" | "view" => (o["all"] === true || o["sheet"] !== undefined ? "all" : "view");
export const MAKE_KINDS = ["rect", "ellipse", "line", "polygon", "star", "sheet", "text"] as const;
export type MakeKind = (typeof MAKE_KINDS)[number];

/** What a made item has beside its shape and paint: the sheet it goes on, its layer name, and a text's font and size. */
export interface MakeOwn { sheet?: string; name?: string; opacity?: number; assetId?: string | null; sizePx?: number; /** The saved styles its fill and outline follow. */ styles?: Record<string, string>; /** A text as wide as its words. */ autoWidth?: true }

export interface CanvasActions {
  onCanvas(): boolean;
  selectionSize(): number;
  selectedIds(): readonly string[];
  readOnly(): boolean;
  select(ids: readonly string[]): void;
  /** Select these items, or add them to the selection (`add`); entering the groups they are in when they are inside one. */
  selectItems(ids: readonly string[], add: boolean): void;
  /** Show (unhide) or unlock these items. */
  clearFlagOn(ids: readonly string[], flag: "hidden" | "locked"): void;
  /** These library files, in the Library. */
  revealInLibrary(hashes: readonly string[]): void;
  /** Every item id on the canvas now (what a command made is told from it). */
  itemIds(): ReadonlySet<string>;
  /** The keys of a command now (Settings > Shortcuts). */
  keys(id: string): string;
  /** The items on the view, every item of the canvas (at most `ITEMS_MAX`), or the selected ones, as an outside caller reads them. */
  items(which: "view" | "all" | "selection", /** Only some of them: on a sheet, of a kind, named so; from which one, and how many. */ only?: Options): { rows: ItemRow[]; total: number };
  /** The view's size in px (where `item.create` places things). */
  viewSize(): { width: number; height: number };
  /** Make a shape, a sheet or a text in the box `b` (px of the view), as its tool makes it, selected. Whether it could. */
  make(kind: MakeKind, b: { x: number; y: number; w: number; h: number }, text: string, paint: { fill?: Paint | null; stroke?: Paint | null }, outline?: { widthPx?: number; dash?: DashChoice }, own?: MakeOwn): boolean;
  /** `fn` with px measured from this sheet's corner at 100% (and its size), instead of the view's: what it gives, or null when it is no sheet. */
  /** Made by `make`, then put over, under or inside another item and turned: one undo step, or nothing of it when one of them cannot be. */
  placedSo(make: () => Result, so: { above?: string; below?: string; clipTo?: string; rotation?: number }): Result;
  /** The free place nearest beside an item or group, for something this big, in px of the canvas at 100%. */
  freePlace(near: string, side: "right" | "left" | "below" | "above", gap: number, w: number, h: number): { x: number; y: number } | null;
  onSheet<T>(id: string, fn: (size: { width: number; height: number }) => T): T | null;
  /** The font a text is set in by a name: its id (null: the one built in), or what is wrong. */
  fontId(name: string): Promise<{ id: string | null } | { error: string }>;
  /** The options with a fill and a stroke given as saved styles ({ style }) as their paints, and the links to those; a sentence when one is no style. */
  styledPaints(o: Options): Promise<{ options: Options; links?: Record<string, string> } | string>;
  /** A fill asked for as a pattern, whole and checked (see doc/texture.ts), or what is wrong with it. */
  pattern(v: Readonly<Record<string, unknown>>): Paint | { error: string };
  /** Px of the view for one of the canvas at 100%. */
  scale(): number;
  /** The size of a sheet at 100%. */
  sheetSize(id: string): { w: number; h: number } | null;
  /** Move items (their box together) to a place of the view or by px: an error, or null when done. */
  moveItems(ids: readonly string[], to: { x?: number; y?: number; dx?: number; dy?: number }): string | null;
  /** Give items (their box together, from its top left) a width and a height in px of the view; one alone keeps the proportions. An error, or null. */
  /** The selected items and all in them, `k` times as big about their middle; why not, if they cannot be. */
  scaleSelected(k: number): string | null;
  sizeItems(ids: readonly string[], w?: number, h?: number): string | null;
  tools: ReadonlyArray<{ id: string; title: string; use(): void }>;

  undo(): void;
  redo(): void;
  canUndo(): boolean;
  canRedo(): boolean;
  /** With the copy event of the keys (it takes what is copied), or without (it asks the browser for one). */
  copy(e?: ClipboardEvent): void;
  copyFile: (() => Promise<void>) | null;
  canCopyFile(): boolean;
  cut(e?: ClipboardEvent): void;
  paste(): Promise<void>;
  duplicate(): void;
  /** Why it could not be made, or null. */
  linkedCopy(): string | null;
  /** `cells`: it repeats after this many motifs; `at`: its top left in px of the view. */
  seamlessTile(cells?: number, at?: { x: number; y: number; sheet?: string }): string | null;
  canRename(): boolean;
  rename(): Promise<void>;
  canDeleteEverywhere(): boolean;
  deleteEverywhere(): Promise<void>;
  /** What to say of it, when not all was deleted. */
  deleteSelection(): string | null;
  anyHidden(): boolean;
  showHidden(): void;
  anyLocked(): boolean;
  unlockAll(): void;
  selectAll(): void;
  /** Isolate the selection (with what is on it), or show everything again. */
  isolate(): void;
  isolated(): boolean;
  /** Select the things lying exactly on an identical one, and say how many. */
  selectCopies(): void;
  canRecolour(): boolean;
  recolour(): Promise<void>;

  group(): void;
  ungroup(): void;
  sheet(): void;
  autoLayout(): void;
  canReleaseSheet(): boolean;
  /** What was lost with it, or null. */
  releaseSheet(): string | null;
  canFlip(): boolean;
  flip(axis: "x" | "y"): void;
  arrange(to: "front" | "back"): void;
  canDetach(): boolean;
  detach(): void;

  canNetwork(): boolean;
  network(): void;
  canReleaseNetwork(): boolean;
  releaseNetwork(): void;
  canDivide(): boolean;
  divide(): void;
  shapeBuilder(): void;
  canFillGaps(): boolean;
  fillGaps(): void;
  fillGap(): void;

  canMask(): boolean;
  clippingMask(): void;
  mask(kind: "alpha" | "luminance"): void;
  maskEditing(): boolean;
  /** Perspective by hand: taken up, in hand now, applied or left. */
  perspective(near?: "left" | "right" | "top" | "bottom"): void;
  inPerspective(): boolean;
  perspectiveEnd(apply: boolean): void;
  startPaintedMask(showAll: boolean): void;
  paintMask(mode: "show" | "hide" | "done"): void;
  canReleaseMask(): boolean;
  selectMask(): void;
  invertMask(): void;
  releaseMask(): void;

  canOutline(): boolean;
  outline(): void;
  widthProfile(profile: "taper" | "taper-start" | "taper-end" | "swell" | null): void;

  canSvg(): boolean;
  copySvg(): Promise<void>;
  canExport(): boolean;
  openExport(): void;
  /** Export with these choices and no dialog (as Export again): format, background, quality, padding, and what is done with it. */
  exportNow(change: Readonly<Record<string, unknown>>, ids?: readonly string[]): void;
  svgToLibrary(): Promise<void>;

  zoom(levels: number): void;
  pan(dir: "left" | "right" | "up" | "down", far: boolean): void;
  step(dir: "left" | "right" | "up" | "down"): void;
  focus(): void;
  flatten(): void;
  search(prefix: "" | "#" | "@"): void;
  searchLibrary(): void;
  palette(): void;
  bookmarkStep(by: 1 | -1): boolean;
  bookmarkGo(index: number): boolean;
  home(): void;
  fit(what: "selection" | "all"): void;
  canBack(): boolean;
  back(): void;
  canForward(): boolean;
  forward(): void;
  randomView(): void;
  toggleZen(): void;
  screenshot(): Promise<void>;
  bookmarkCount(): number;
  tour(): void;
  bookmarkSelection(): Promise<void> | void;
  togglePanel(p: Panel): void;
  goTo(view: "canvas" | "assets"): void;
  showShortcuts(): void;

  canvasOpen(): boolean;
  newCanvas(): Promise<void>;
  newBoard(): Promise<void>;
  backup(): Promise<void>;
  switchWorkspace: (() => void) | null;
  checkLibraryFiles: ((quick: boolean) => void) | null;
  hidden: { isOpen(): boolean; lock(): Promise<void> } | null;
}

const IDS: OptionSpec = { name: "ids", type: "ids", doc: "the items to act on, or groups by their ids (default: the selection)" };
const LEVELS: OptionSpec = { name: "levels", type: "number", doc: "how far: one level is twice as close (default 1)", min: 0.01, max: 60 };

export function canvasCommands(a: CanvasActions): Command[] {
  const canvas = (): string | null => (a.onCanvas() ? null : REASON.notOnCanvas);
  // (a run given `ids` has its targets: onItems selects them first, so nothing need be selected before)
  const picked = (o?: Options): string | null => canvas() ?? (a.selectionSize() > 0 || (Array.isArray(o?.["ids"]) && o["ids"].length > 0) ? null : REASON.noSelection);
  const when = (base: (o?: Options) => string | null, ok: () => boolean, no: string) => (o?: Options): string | null => base(o) ?? (ok() ? null : no);
  const writable = (base: (o?: Options) => string | null) => (o?: Options): string | null => base(o) ?? (a.readOnly() ? REASON.readOnly : null);

  /** A command on the selected items: `ids` picks them first; what it made is told by the ids that are new after it. */
  const onItems = (fn: () => void | Promise<void>) => async (o: Options): Promise<Result> => {
    const ids = o["ids"] as string[] | undefined;
    if (ids) {
      const there = a.itemIds();
      const gone = ids.filter((id) => !there.has(id));
      if (gone.length) return { ok: false, error: `No item ${gone.slice(0, 3).map((g) => `"${g}"`).join(", ")} on this canvas.` };
      a.select(ids);
    }
    const before = a.itemIds();
    await fn();
    const made = [...a.itemIds()].filter((id) => !before.has(id));
    return made.length ? { ok: true, made } : { ok: true };
  };
  const cmd = (id: string, group: string, title: string, hint: string, risk: Risk, why: NonNullable<Command["why"]>, exec: NonNullable<Command["exec"]>, extra: Partial<Command> = {}): Command => {
    const keys = a.keys(id);
    return { id, group, title, hint, risk, why, exec, ...(keys ? { keys } : {}), ...extra };
  };
  /** The keys' copy or cut event, in the page (an outside caller has none: the browser is asked for one). */
  const CLIP_EVENT: OptionSpec = { name: "event", type: "json", doc: "the copy event of the keys (in the page)" };
  const clipEvent = (o: Options): ClipboardEvent | undefined => (typeof ClipboardEvent !== "undefined" && o["event"] instanceof ClipboardEvent ? o["event"] : undefined);
  const item = (id: string, group: string, title: string, hint: string, fn: () => void | Promise<void>, why: () => string | null = picked, extra: Partial<Command> = {}): Command =>
    cmd(id, group, title, hint, "edit", why, onItems(fn), { options: [IDS], ...extra });

  const FROM_SHEET: OptionSpec = { name: "sheet", type: "id", doc: "measure from this sheet's corner, in its px at 100%, instead of the view; or \"canvas\": the canvas itself at 100%, from a point that never moves" };
  const onSheetOf = (o: Options, fn: () => string | null): string | null => {
    if (typeof o["sheet"] !== "string") return fn();
    const r = a.onSheet(o["sheet"], () => ({ error: fn() }));
    return r ? r.error : `"${o["sheet"]}" is not a sheet on this canvas.`;
  };
  /** What `item.create` makes, in a space of `v` px (the view's, or a sheet's). */
  const makeItem = (o: Options, v: { width: number; height: number }, own: MakeOwn): Result => {
    const kind = o["kind"] as MakeKind;
    const full = o["units"] === "full" ? a.scale() : 1; // (its size at 100%, as px of the view now)
    const w = (typeof o["w"] === "number" ? o["w"] : kind === "text" ? 320 : 240) * full;
    const h = (typeof o["h"] === "number" ? o["h"] : kind === "line" ? 0 : 160) * full;
    const x = typeof o["x"] === "number" ? o["x"] : (v.width - w) / 2;
    const y = typeof o["y"] === "number" ? o["y"] : (v.height - h) / 2;
    const text = typeof o["text"] === "string" ? o["text"].trim() : "";
    if (kind === "text" && !text) return { ok: false, error: "A text needs its words (text)." };
    if (kind !== "text" && Math.hypot(w, h) < 4) return { ok: false, error: "Too small to make: give w and h of a few px at least." };
    const paint: { fill?: Paint | null; stroke?: Paint | null } = {};
    for (const k of ["fill", "stroke"] as const) {
      const v = o[k];
      if (v === undefined) continue;
      if (typeof v === "object" && madeByName(v)) {
        const p = a.pattern(v as Record<string, unknown>);
        if (typeof p === "object" && "error" in p) return { ok: false, error: p.error };
        paint[k] = p;
        continue;
      }
      if (v !== null && !isPaint(v)) return { ok: false, error: `${k} is a colour (#rrggbb), a gradient, an objects fill (see paint.set) or null for none.` };
      paint[k] = v as Paint | null;
    }
    const outline: { widthPx?: number; dash?: DashChoice } = {};
    if (typeof o["width"] === "number") outline.widthPx = o["width"];
    if (typeof o["dash"] === "string") outline.dash = o["dash"] as DashChoice;
    const before = a.itemIds();
    if (!a.make(kind, { x, y, w, h }, text, paint, outline, own)) return { ok: false, error: "Nothing could be made now (a tool is in use, or the canvas cannot be changed)." };
    const made = [...a.itemIds()].filter((id) => !before.has(id));
    if (!made.length) return { ok: false, error: "Nothing was made." };
    // (a sheet's size at 100%: what its own px are, for what is put on it next)
    const size = kind === "sheet" ? a.sheetSize(made[0]!) : null;
    return { ok: true, made, ...(size ? { value: { size } } : {}) };
  };

  const list: Command[] = [
    ...a.tools.map((t) => cmd(t.id, "Tool", t.title, `Use the ${t.title.replace(/ \(.*\)$/, "").toLowerCase()} tool`, "edit", canvas, () => t.use())),
    cmd("edit.undo", "Edit", "Undo", "Take back the last change", "edit", when(canvas, a.canUndo, "Nothing to undo: the history starts when the app is opened."), () => a.undo(), { keys: a.keys("edit.undo") || "Ctrl+Z", words: "back revert" }),
    cmd("edit.redo", "Edit", "Redo", "Do it again", "edit", when(canvas, a.canRedo, "Nothing to redo."), () => a.redo(), { keys: a.keys("edit.redo") || "Ctrl+Shift+Z", words: "again" }),
    cmd("edit.recolourOldInk", "Edit", "Update old ink", "Old near-black drawings readable again", "edit", when(canvas, a.canRecolour, "Nothing has the old default ink."), () => a.recolour(), { words: "recolour near-black dark outline theme light old drawings readable" }),
    cmd("edit.copy", "Edit", "Copy", "To paste elsewhere", "edit", picked, (o) => (o["event"] !== undefined && !clipEvent(o) ? { ok: false, error: '"event" is the keys\' copy event.' } : onItems(() => a.copy(clipEvent(o)))(o)), { options: [IDS, CLIP_EVENT], keys: a.keys("edit.copy") ?? "Ctrl+C" }),
    ...(a.copyFile ? [item("edit.copyFile", "Edit", "Copy file", "The real file, for a file manager", () => a.copyFile!(), when(picked, a.canCopyFile, "No library file is selected."), { words: "real file clipboard file manager"})] : []),
    cmd("edit.cut", "Edit", "Cut", "Copy, then remove", "edit", picked, (o) => (o["event"] !== undefined && !clipEvent(o) ? { ok: false, error: '"event" is the keys\' cut event.' } : onItems(() => a.cut(clipEvent(o)))(o)), { options: [IDS, CLIP_EVENT], keys: a.keys("edit.cut") ?? "Ctrl+X" }),
    cmd("edit.paste", "Edit", "Paste", "From the clipboard", "edit", canvas, onItems(() => a.paste()), { keys: "Ctrl+V" }),
    item("edit.duplicate", "Edit", "Duplicate", "A copy beside it", () => a.duplicate(), picked, { words: "copy" }),
    cmd("edit.linkedCopy", "Edit", "Linked copy", "A copy that follows the original", "edit", writable(picked), async (o) => {
      let error: string | null = null;
      const r = await onItems(() => void (error = a.linkedCopy()))(o);
      return error ? { ok: false, error } : r;
    }, { options: [IDS], words: "instance clone symbol component live duplicate" }),
    cmd("fill.makeTile", "Edit", "Seamless tile", "One repeat of its objects fill, in the free room beside it, to export", "edit", writable(picked), async (o) => {
      let error: string | null = null;
      const [x, y, sheet] = [o["x"], o["y"], o["sheet"]], cells = typeof o["cells"] === "number" ? Math.round(o["cells"]) : undefined;
      if ((sheet !== undefined || y !== undefined) && x === undefined) return { ok: false, error: "Give x and y, its top left corner, to say where it goes." };
      const at = typeof x === "number" ? { x, y: typeof y === "number" ? y : 0, ...(typeof sheet === "string" ? { sheet } : {}) } : undefined;
      const r = await onItems(() => void (error = onSheetOf(o, () => a.seamlessTile(cells, at))))(o);
      return error ? { ok: false, error } : r;
    }, { options: [IDS, { name: "cells", type: "number", doc: "the tile repeats after this many motifs at most across and down: a small tile of a pattern mixed at random, which needs 16 or more by itself (default: the fewest at which it comes round exactly)", min: 1, max: 64 }, { name: "x", type: "number", doc: "its left, in px of the view, or of the sheet (default: the free room to the right of the shape)", min: -1e6, max: 1e6 }, { name: "y", type: "number", doc: "its top", min: -1e6, max: 1e6 }, SHEET], words: "pattern objects fill repeat print fabric export texture" }),
    item("edit.rename", "Edit", "Rename", "Give it a new name", () => a.rename(), writable(when(canvas, a.canRename, "No picture is selected.")), { words: "file name picture image library layer" }),
    cmd("edit.deleteEverywhere", "Edit", "Delete everywhere", "From every canvas and the library", "confirm", writable(when(picked, a.canDeleteEverywhere, "No library file is selected.")), onItems(() => a.deleteEverywhere()), { options: [IDS], words: "remove erase library every canvas file", asks: true }),
    cmd("edit.delete", "Edit", "Delete the selection", "From this canvas", "confirm", picked, async (o) => {
      let note: string | null = null;
      const r = await onItems(() => void (note = a.deleteSelection()))(o);
      return r.ok && note ? { ...r, note } : r;
    }, { undoable: true, options: [IDS], words: "remove erase" }),
    cmd("edit.showHidden", "Edit", "Show all hidden", "Items hidden on this canvas", "edit", when(canvas, a.anyHidden, "Nothing is hidden on this canvas."), () => a.showHidden(), { words: "unhide reveal eye" }),
    cmd("edit.unlockAll", "Edit", "Unlock all", "So they can be moved", "edit", when(canvas, a.anyLocked, "Nothing is locked."), () => a.unlockAll(), { words: "unlock locked" }),
    cmd("select.items", "Edit", "Select items", "These items, or add them to the selection", "edit", canvas, (o) => {
      const ids = o["ids"] as string[];
      const there = a.itemIds();
      const gone = ids.filter((id) => !there.has(id));
      if (gone.length) return { ok: false, error: `No item ${gone.slice(0, 3).map((g) => `"${g}"`).join(", ")} on this canvas.` };
      a.selectItems(ids, o["add"] === true);
      return { ok: true };
    }, { options: [{ name: "ids", type: "ids", doc: "the items, or groups by their ids", required: true }, { name: "add", type: "boolean", doc: "add them to what is selected" }] }),
    ...(["hidden", "locked"] as const).map((flag) => cmd(flag === "hidden" ? "item.unhide" : "item.unlock", "Edit", flag === "hidden" ? "Show items" : "Unlock items", flag === "hidden" ? "Hidden items on this canvas, shown again" : "So they can be moved", "edit", canvas, (o) => a.clearFlagOn(o["ids"] as string[], flag), { options: [{ name: "ids", type: "ids", doc: "the items, or groups by their ids", required: true }] })),
    cmd("library.reveal", "Go to", "Show in Library", "These files, in the Library", "edit", () => null, (o) => a.revealInLibrary(o["hashes"] as string[]), { options: [{ name: "hashes", type: "ids", doc: "the library files", required: true }] }),
    cmd("edit.selectAll", "Edit", "Select everything", "All on this canvas", "edit", canvas, () => a.selectAll(), { words: "all"}),
    cmd("select.copies", "Edit", "Select hidden copies", "Things lying exactly on an identical one", "edit", canvas, () => a.selectCopies(), { words: "duplicates doubles stacked same place twins find" }),
    cmd("select.none", "Edit", "Select nothing", "Nothing stays selected", "edit", canvas, () => a.select([]), { words: "deselect clear none" }),
    cmd("item.create", "Edit", "Make an item", "A shape, a sheet or a text, at a place on the view", "edit", writable(canvas), async (o) => {
      const own: MakeOwn = {}, here = keepStage(); // (styles and fonts are read first: then on the same canvas)
      const styled = await a.styledPaints(o);
      if (typeof styled === "string") return { ok: false, error: styled };
      o = styled.options;
      if (styled.links) own.styles = styled.links;
      if (typeof o["name"] === "string" && o["name"].trim()) own.name = o["name"].trim().slice(0, 200);
      if (typeof o["opacity"] === "number") own.opacity = o["opacity"];
      if (o["kind"] === "text") {
        if (typeof o["size"] === "number") own.sizePx = o["size"];
        if (typeof o["font"] === "string") {
          const f = await a.fontId(o["font"]);
          if ("error" in f) return { ok: false, error: f.error };
          own.assetId = f.id;
        }
      } else if (o["font"] !== undefined || o["size"] !== undefined) return { ok: false, error: "font and size are a text's." };
      // (a text given no width is as wide as its words: a box much wider turned about a middle far from them)
      if (o["kind"] === "text" && o["w"] === undefined) own.autoWidth = true;
      const after = Object.fromEntries(["above", "below", "clipTo", "rotation"].filter((k) => o[k] !== undefined).map((k) => [k, o[k]]));
      let sheet = typeof o["sheet"] === "string" ? o["sheet"] : undefined;
      if (typeof o["near"] === "string") {
        if (sheet !== undefined || o["x"] !== undefined || o["y"] !== undefined) return { ok: false, error: "near finds the place: leave out sheet, x and y." };
        const near = o["near"], w = typeof o["w"] === "number" ? o["w"] : o["kind"] === "text" ? 320 : 240, h = typeof o["h"] === "number" ? o["h"] : 160;
        const at = here(() => a.freePlace(near, (o["side"] as "right") ?? "right", typeof o["gap"] === "number" ? o["gap"] : 80, Math.abs(w), Math.abs(h)));
        if (!at) return { ok: false, error: `No item or group "${near}" on this canvas.` };
        o = { ...o, ...at, w, h, units: "full" };
        sheet = "canvas";
      }
      const make = (): Result => (sheet === undefined ? makeItem(o, a.viewSize(), own) : a.onSheet(sheet, (size) => makeItem(o, size, { ...own, sheet: sheet! })) ?? { ok: false, error: `"${sheet}" is not a sheet on this canvas.` });
      return here((): Result => (Object.keys(after).length ? a.placedSo(make, after as Parameters<typeof a.placedSo>[1]) : make()));
    }, { options: [
      { name: "kind", type: "choice", doc: "what to make", choices: MAKE_KINDS, required: true },
      { name: "x", type: "number", doc: "its left, in px of the view, or of the sheet (default: centred)", min: -1e9, max: 1e9 },
      { name: "y", type: "number", doc: "its top, in px of the view, or of the sheet (default: centred)", min: -1e9, max: 1e9 },
      { name: "w", type: "number", doc: "its width in px (default 240; a line goes from x, y to x + w, y + h)", min: -100000, max: 100000 },
      { name: "h", type: "number", doc: "its height in px (default 160)", min: -100000, max: 100000 },
      { name: "units", type: "choice", doc: "what w and h are: view (default: px as the view is zoomed now) or full (px at 100%, whatever the zoom)", choices: ["view", "full"] },
      { name: "text", type: "text", doc: "a text's words (Markdown: a line break alone joins two lines, an empty line between them starts a new one)" },
      { name: "fill", type: "json", doc: `its fill: a colour (#rrggbb), null for none, a saved style it then follows ({"style": id}), or ${PAINT_WORDS} (default: the shape tool's, a sheet's white); a text's: the colour of its words` },
      { name: "stroke", type: "json", doc: "its outline: a colour, a gradient, or null for none (default: the shape tool's; a sheet's none)" },
      { name: "width", type: "number", doc: "its outline's width in px (default: the shape tool's)", min: 0.5, max: 128 },
      { name: "dash", type: "choice", doc: "its outline solid, dashed or dotted (default: the shape tool's)", choices: ["solid", "dashed", "dotted"] },
      { name: "font", type: "text", doc: "a text's font by its family or name (read.fonts)" },
      { name: "size", type: "number", doc: "a text's letter size in px (default: the Text tool's)", min: 1, max: 2000 },
      SHEET,
      { name: "above", type: "id", doc: "put it just over this item or group, on its sheet (default: on top of everything)" }, { name: "below", type: "id", doc: "or just under this one" }, { name: "clipTo", type: "id", doc: "shown only inside this closed shape, which stays as it is" }, { name: "rotation", type: "number", doc: "turned by this many degrees, clockwise, about its own middle", min: -360, max: 360 },
      { name: "near", type: "id", doc: "in the free room nearest beside this item, sheet or group, over nothing, in place of x and y (w and h are then px at 100%)" }, { name: "side", type: "choice", doc: "which side of it (default right)", choices: ["right", "left", "below", "above"] }, { name: "gap", type: "number", doc: "px between them at 100% (default 80)", min: 0, max: 100000 },
      { name: "name", type: "text", doc: "its layer name" },
      { name: "opacity", type: "number", doc: "0.01 to 1 (default 1)", min: 0.01, max: 1 },
    ], words: "add new draw create shape rectangle ellipse line star sheet frame text" }),
    cmd("item.move", "Edit", "Move items", "To a place on the view, or by a distance", "edit", writable(canvas), (o) => {
      const to: { x?: number; y?: number; dx?: number; dy?: number } = {};
      for (const k of ["x", "y", "dx", "dy"] as const) if (typeof o[k] === "number") to[k] = o[k];
      if (!Object.keys(to).length) return { ok: false, error: "Give where (x, y) or how far (dx, dy)." };
      const error = onSheetOf(o, () => a.moveItems(o["ids"] as string[], to));
      return error ? { ok: false, error } : { ok: true };
    }, { options: [
      { name: "ids", type: "ids", doc: "the items, or groups by their ids", required: true },
      { name: "x", type: "number", doc: "their box's left, in px of the view", min: -1e9, max: 1e9 },
      { name: "y", type: "number", doc: "their box's top, in px of the view", min: -1e9, max: 1e9 },
      { name: "dx", type: "number", doc: "or how far right, in px", min: -1e9, max: 1e9 },
      { name: "dy", type: "number", doc: "or how far down, in px", min: -1e9, max: 1e9 },
      FROM_SHEET,
    ], words: "move place position put drag left top" }),
    cmd("item.size", "Edit", "Size items", "A width and a height on the view", "edit", writable(canvas), (o) => {
      const w = typeof o["w"] === "number" ? o["w"] : undefined;
      const h = typeof o["h"] === "number" ? o["h"] : undefined;
      if (w === undefined && h === undefined) return { ok: false, error: "Give a width (w), a height (h) or both." };
      const error = onSheetOf(o, () => a.sizeItems(o["ids"] as string[], w, h));
      return error ? { ok: false, error } : { ok: true };
    }, { options: [
      { name: "ids", type: "ids", doc: "the items, or groups by their ids", required: true },
      { name: "w", type: "number", doc: "their box's width in px (alone: the height follows)", min: 1, max: 100000 },
      { name: "h", type: "number", doc: "their box's height in px (alone: the width follows)", min: 1, max: 100000 },
      FROM_SHEET,
    ], words: "resize scale size width height bigger smaller" }),
    cmd("item.scale", "Edit", "Scale items", "Everything in them too, by a percentage", "edit", writable(picked), async (o) => {
      let error: string | null = null;
      const r = await onItems(() => void (error = a.scaleSelected((o["percent"] as number) / 100)))(o);
      return error ? { ok: false, error } : r;
    }, { options: [IDS, { name: "percent", type: "number", doc: "how big (200: twice)", required: true, min: 1, max: 10000 }], words: "resize size bigger smaller enlarge" }),
    cmd("read.items", "Read", "List the items", "Their id, kind, name and place on the view", "read", canvas, (o) => {
      const { rows, total } = a.items(listed(o), o), from = Number(o["offset"] ?? 0);
      return { ok: true, value: { items: o["brief"] === true ? rows.map(({ id, kind, name }) => ({ id, kind, name })) : rows, total }, ...(rows.length < total ? { note: rows.length ? `${from + 1} to ${from + rows.length} of ${total}${from + rows.length < total ? `: the next from offset ${from + rows.length}` : ""}.` : `There are only ${total}.` } : {}) };
    }, { unlisted: true, files: (o) => a.items(listed(o), o).rows.some((r) => r.kind === "image"), options: [{ name: "all", type: "boolean", doc: `every item of the canvas, not only those on the view (at most ${ITEMS_MAX.toLocaleString()} at once)` }, { name: "sheet", type: "id", doc: "only what is on this sheet, on the sheets on it too; \"canvas\": only what is on no sheet, each with its boxOnCanvas, in px of the canvas at 100%" }, { name: "kind", type: "text", doc: "only this kind: text, stroke, path, image, sheet, rect, ellipse, line, polygon, star" }, { name: "filter", type: "text", doc: "only those with all these words in their name" }, { name: "limit", type: "number", doc: `how many at most (default ${ITEMS_MAX.toLocaleString()})`, min: 1, max: ITEMS_MAX }, { name: "offset", type: "number", doc: "from which one, for the next part of a long list (default 0)", min: 0, max: 1e7 }, { name: "brief", type: "boolean", doc: "only id, kind and name" }] }),
    cmd("read.selection", "Read", "List selected items", "Their id, kind, name and place on the view", "read", canvas, () => {
      const { rows, total } = a.items("selection");
      return { ok: true, value: { items: rows, total } };
    }, { unlisted: true, files: () => a.items("selection").rows.some((r) => r.kind === "image") }),

    item("edit.group", "Arrange", "Group", "Move them as one", () => a.group()),
    item("edit.ungroup", "Arrange", "Ungroup", "Separate them again", () => a.ungroup()),
    item("edit.sheet", "Arrange", "Put the selection on a sheet", "A frame around them", () => a.sheet(), picked, { words: "frame wrap", keys: a.keys("edit.sheet") || "Ctrl+Alt+G" }),
    item("edit.autoLayout", "Arrange", "Auto layout", "Lay them out in a row, a column or a grid", () => a.autoLayout(), picked, { words: "flow row column wrap grid hug gap padding flex" }),
    cmd("edit.releaseSheet", "Arrange", "Release the sheet", "Its items stay where they are", "edit", when(canvas, a.canReleaseSheet, "No sheet is selected."), async (o) => {
      let note: string | null = null;
      const r = await onItems(() => void (note = a.releaseSheet()))(o);
      return r.ok && note ? { ...r, note } : r;
    }, { options: [IDS], words: "unframe ungroup" }),
    item("edit.flipH", "Arrange", "Flip horizontally", "Mirror left to right", () => a.flip("x"), when(canvas, a.canFlip, "Nothing that flips is selected."), { words: "mirror reverse" }),
    item("edit.flipV", "Arrange", "Flip vertically", "Mirror top to bottom", () => a.flip("y"), when(canvas, a.canFlip, "Nothing that flips is selected."), { words: "mirror upside down" }),
    item("edit.flatten", "Arrange", "Flatten", "Text to paths, a boolean group to one path", () => a.flatten()),
    item("edit.front", "Arrange", "Bring to front", "Above everything", () => a.arrange("front")),
    item("edit.back", "Arrange", "Send to back", "Behind everything", () => a.arrange("back")),
    item("edit.detach", "Arrange", "Detach from what it follows", "It stays where it is", () => a.detach(), when(canvas, a.canDetach, "Nothing selected follows another item.")),

    item("shape.network", "Shape", "Vector network", "Join paths into one network", () => a.network(), when(canvas, a.canNetwork, "Select paths to join."), { words: "join paths regions graph" }),
    item("shape.releaseNetwork", "Shape", "Release the network", "Back to separate paths", () => a.releaseNetwork(), when(canvas, a.canReleaseNetwork, "No network is selected."), { words: "paths edges" }),
    item("shape.divide", "Shape", "Divide into regions", "Cut overlapping shapes apart", () => a.divide(), when(canvas, a.canDivide, "Select overlapping shapes."), { words: "pathfinder cut overlap" }),
    item("shape.builder", "Shape", "Shape builder", "Merge or delete regions by clicking", () => a.shapeBuilder(), when(canvas, a.canDivide, "Select overlapping shapes."), { words: "merge regions overlap unite delete" }),
    item("shape.fillGaps", "Shape", "Fill gaps", "Fill every enclosed space", () => a.fillGaps(), when(canvas, a.canFillGaps, "Select drawn lines around a space."), { words: "holes empty space between enclosed paint bucket" }),
    item("shape.fillGap", "Shape", "Fill a gap", "Click the space to fill", () => a.fillGap(), when(canvas, a.canFillGaps, "Select drawn lines around a space."), { words: "hole empty space between enclosed paint bucket click" }),

    item("mask.clip", "Mask", "Clipping mask", "Show the pictures only inside the top shape", () => a.clippingMask(), when(canvas, a.canMask, "Select a shape over pictures."), { words: "clip cut shape" }),
    item("mask.alpha", "Mask", "Mask by opacity", "The top item's opacity hides the rest", () => a.mask("alpha"), when(canvas, a.canMask, "Select a shape over pictures."), { words: "alpha cut transparent" }),
    item("mask.luminance", "Mask", "Mask by brightness", "The top item's brightness hides the rest", () => a.mask("luminance"), when(canvas, a.canMask, "Select a shape over pictures."), { words: "luminance greyscale light dark cut" }),
    item("mask.paintedShow", "Mask", "Painted mask: show everything, paint black to hide", "Then paint to hide", () => a.startPaintedMask(true), when(picked, () => !a.maskEditing(), "A mask is being painted."), { words: "paint erase reveal" }),
    item("mask.paintedHide", "Mask", "Painted mask: hide everything, paint white to show", "Then paint to show", () => a.startPaintedMask(false), when(picked, () => !a.maskEditing(), "A mask is being painted."), { words: "paint reveal" }),
    cmd("mask.paintWhite", "Mask", "Paint mask white", "Paint to show", "edit", when(canvas, a.maskEditing, "No mask is being painted."), () => a.paintMask("show"), { words: "show reveal" }),
    cmd("mask.paintBlack", "Mask", "Paint mask black", "Paint to hide", "edit", when(canvas, a.maskEditing, "No mask is being painted."), () => a.paintMask("hide"), { words: "hide" }),
    cmd("mask.paintDone", "Mask", "Finish mask", "Keep the painted mask", "edit", when(canvas, a.maskEditing, "No mask is being painted."), () => a.paintMask("done"), { words: "finish stop" }),
    cmd("item.perspective", "Edit", "Perspective", "Drag its corners, sides and vanishing points", "edit", picked, (o) => a.perspective(o["near"] as "left" | undefined), { options: [{ name: "near", type: "choice", doc: "begin as a wall whose left or right side is near, a floor (bottom) or a ceiling (top); none: as it is", choices: ["left", "right", "bottom", "top"] }], words: "distort corners wall floor ceiling plane vanishing point tilt 3d free transform" }),
    cmd("item.perspectiveApply", "Edit", "Apply perspective", "One undo step", "edit", when(canvas, a.inPerspective, "Nothing is being put in perspective."), () => a.perspectiveEnd(true), { words: "finish done keep" }),
    cmd("item.perspectiveCancel", "Edit", "Cancel perspective", "Back to how it was", "edit", when(canvas, a.inPerspective, "Nothing is being put in perspective."), () => a.perspectiveEnd(false), { words: "leave stop discard" }),
    item("mask.select", "Mask", "Select the mask", "To move or edit it", () => a.selectMask(), when(canvas, a.canReleaseMask, "No masked item is selected."), { words: "select edit move"}),
    item("mask.invert", "Mask", "Invert the mask", "Swap what shows and what hides", () => a.invertMask(), when(canvas, a.canReleaseMask, "No masked item is selected."), { words: "swap show hide" }),
    item("mask.release", "Mask", "Release the mask", "Everything shows again", () => a.releaseMask(), when(canvas, a.canReleaseMask, "No masked item is selected."), { words: "remove unmask" }),

    item("path.outline", "Path", "Outline stroke", "Turn the line into a shape", () => a.outline(), when(canvas, a.canOutline, "Select a path with an outline, or a pen stroke."), { words: "stroke to shape expand" }),
    ...(["taper", "taper-start", "taper-end", "swell"] as const).map((p) => item(`path.width-${p}`, "Path", `Width: ${p.replace("-", " ")}`, "A line that changes width", () => a.widthProfile(p), when(canvas, a.canOutline, "Select a path with an outline, or a pen stroke."), { words: "variable width thin thick shape" })),
    item("path.width-even", "Path", "Width: even", "One width all along", () => a.widthProfile(null), when(canvas, a.canOutline, "Select a path with an outline, or a pen stroke."), { words: "variable width taper remove" }),

    item("export.copySvg", "Export", "Copy the selection as SVG", "Vector text to paste", () => a.copySvg(), when(canvas, a.canSvg, "Select shapes or paths."), { words: "vector clipboard text"}),
    cmd("export.open", "Export", "Export… (choose a size)", "Save as a picture file", "edit", when(canvas, a.canExport, "Select what to export, or open a canvas."), () => a.openExport(), { words: "picture png jpeg webp size dpi print sheet image save"}),
    cmd("export.picture", "Export", "Export selection picture", "With these choices, no dialog", "confirm", (o) => canvas() ?? (o?.["ids"] !== undefined || o?.["sheet"] !== undefined || a.canExport() ? null : "Select what to export, or open a canvas."), (o) => {
      const change: Record<string, unknown> = {};
      if (o["format"]) change["format"] = o["format"];
      if (o["background"]) change["bg"] = o["background"];
      if (o["quality"] !== undefined) change["quality"] = o["quality"];
      if (o["padding"] !== undefined) change["pad"] = o["padding"];
      if (o["action"]) change["action"] = o["action"];
      const ids = Array.isArray(o["ids"]) ? (o["ids"] as string[]) : typeof o["sheet"] === "string" ? [o["sheet"]] : null;
      if (!ids) return a.exportNow(change);
      const there = a.itemIds(), gone = ids.filter((id) => !there.has(id));
      if (!ids.length || gone.length) return { ok: false, error: gone.length ? `No item "${gone[0]}" on this canvas.` : "ids is empty." };
      a.exportNow(change, ids);
      return { ok: true };
    }, { options: [
      { name: "format", type: "choice", doc: "the file's kind", choices: ["png", "webp", "jpeg", "svg", "pdf"] },
      { name: "background", type: "text", doc: "transparent, white, black or #rrggbb" },
      { name: "quality", type: "number", doc: "JPEG and WebP quality", min: 10, max: 100 },
      { name: "padding", type: "number", doc: "room around it, in px", min: 0, max: 1000 },
      { name: "ids", type: "ids", doc: "these items, or groups by their ids (default: the selection, which stays as it is)" },
      { name: "sheet", type: "id", doc: "or this sheet, with what is on it" },
      { name: "action", type: "choice", doc: "download it, copy it, or put it in the library", choices: ["download", "copy", "library"] },
    ] }),
    item("export.svgToLibrary", "Export", "Save the selection to the library as SVG", "A new library item", () => a.svgToLibrary(), when(canvas, a.canSvg, "Select shapes or paths."), { words: "vector assets" }),

    cmd("view.zoomIn", "View", "Zoom in", "Closer", "edit", canvas, (o) => a.zoom(Number(o["levels"] ?? 1)), { keys: a.keys("view.zoomIn") || "+", options: [LEVELS] }),
    cmd("view.zoomOut", "View", "Zoom out", "Further away", "edit", canvas, (o) => a.zoom(-Number(o["levels"] ?? 1)), { keys: a.keys("view.zoomOut") || "−", options: [LEVELS] }),
    ...(["left", "right", "up", "down"] as const).map((d) =>
      cmd(`view.pan${d[0]!.toUpperCase()}${d.slice(1)}`, "View", `Pan ${d}`, `Move the view ${d}`, "edit", canvas, (o) => a.pan(d, o["far"] === true), { options: [{ name: "far", type: "boolean", doc: "half the view at once, not an eighth" }] }),
    ),
    ...(["up", "left", "down", "right"] as const).map((d) => cmd(`nav.${d}`, "View", `Step ${d}`, `To the nearest item ${d === "up" || d === "down" ? (d === "up" ? "above" : "below") : `on the ${d}`}`, "edit", canvas, () => a.step(d))),
    cmd("find.canvas", "Find", "Search the canvas", "By file or layer name", "read", canvas, () => a.search(""), { words: "find name layer file" }),
    cmd("find.tag", "Find", "Search by tag", "Items with a tag", "read", canvas, () => a.search("#"), { words: "find tag" }),
    cmd("find.bookmark", "Find", "Search bookmarks", "Go to a bookmark by name", "read", canvas, () => a.search("@"), { words: "find bookmark" }),
    cmd("find.library", "Find", "Search the library", "Go to the Library and search it", "read", () => null, () => a.searchLibrary(), { words: "find assets files" }),
    cmd("find.palette", "Find", "The command palette", "Every command, by name", "read", () => null, () => a.palette(), { words: "commands" }),
    cmd("bookmark.prev", "View", "Previous bookmark", "The bookmark before", "edit", when(canvas, () => a.bookmarkCount() > 0, "There are no bookmarks."), () => (a.bookmarkStep(-1) ? { ok: true } : { ok: false, error: "That bookmark's place no longer exists." })),
    ...[1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => cmd(`bookmark.${n}`, "View", `Go to bookmark ${n}`, `The bookmark at place ${n} in the list`, "edit", when(canvas, () => a.bookmarkCount() >= n, `There is no bookmark ${n}.`), () => (a.bookmarkGo(n - 1) ? { ok: true } : { ok: false, error: "That bookmark's place no longer exists." }))),
    cmd("bookmark.next", "View", "Next bookmark", "The bookmark after", "edit", when(canvas, () => a.bookmarkCount() > 0, "There are no bookmarks."), () => (a.bookmarkStep(1) ? { ok: true } : { ok: false, error: "That bookmark's place no longer exists." })),
    cmd("view.home", "View", "Return to origin", "Back to the start", "edit", canvas, () => a.home(), { keys: a.keys("view.home") || "0", words: "home reset"}),
    cmd("view.focus", "View", "Fit selection", "Again: everything visible", "edit", canvas, () => a.focus(), { keys: a.keys("view.focus") || "F"}),
    cmd("view.fitAll", "View", "Fit all", "Zoom to see it all", "edit", canvas, () => a.fit("all")),
    cmd("view.isolate", "View", "Isolate selection", "Only it shows, the rest faded; again shows all", "edit", () => (a.isolated() ? null : picked()), () => a.isolate(), { keys: "Shift+I", words: "solo focus alone only hide others" }),
    cmd("view.fitSelection", "View", "Zoom to selection", "The selected items fill the view", "edit", picked, () => a.fit("selection")),
    cmd("view.back", "View", "Previous view", "Where the view was before", "edit", when(canvas, a.canBack, "There is no earlier view."), () => a.back(), { words: "back camera"}),
    cmd("view.forward", "View", "Next view", "Where the view went next", "edit", when(canvas, a.canForward, "There is no later view."), () => a.forward(), { words: "forward camera"}),
    cmd("view.random", "View", "Random empty view", "Somewhere far away and empty", "edit", canvas, () => a.randomView(), { words: "dice random far away"}),
    cmd("view.zen", "View", "Zen mode", "Hide the bars, or show them", "edit", () => null, () => a.toggleZen(), { keys: a.keys("view.zen"), words: "focus hide bars" }),
    cmd("view.screenshot", "View", "Take a screenshot", "A picture of the view, to the library", "edit", canvas, () => a.screenshot(), { words: "picture capture" }),
    cmd("view.tour", "View", "Play bookmark tour", "One bookmark after another", "edit", when(canvas, () => a.bookmarkCount() > 0, "There are no bookmarks."), () => a.tour(), { words: "present"}),
    item("bookmark.selection", "View", "Bookmark the selected objects", "A bookmark that frames them", () => a.bookmarkSelection(), picked, { words: "save view selection" }),
    ...(["adjust", "layers", "bookmarks", "pattern", "styles", "tags"] as const).map((p) =>
      cmd(`panel.${p}`, "Panel", p[0]!.toUpperCase() + p.slice(1), `Show or hide the ${p} panel`, "edit", canvas, () => a.togglePanel(p), { words: "toggle show hide"}),
    ),
    cmd("go.canvas", "Go to", "Canvas view", "The endless canvas", "edit", () => null, () => a.goTo("canvas")),
    cmd("go.library", "Go to", "Library", "Every file of the workspace", "edit", () => null, () => a.goTo("assets"), { words: "assets files pictures"}),
    cmd("find.help", "Go to", "Shortcuts", "The list of keys", "edit", () => null, () => a.showShortcuts(), { keys: a.keys("find.help") || "?", words: "keys keyboard help"}),

    cmd("workspace.newCanvas", "Workspace", "New canvas", "On this board", "edit", () => (a.canvasOpen() ? null : REASON.noCanvas), () => a.newCanvas(), { words: "add" }),
    cmd("workspace.newBoard", "Workspace", "New board", "With its first canvas", "edit", () => null, () => a.newBoard(), { words: "add" }),
    cmd("workspace.backup", "Workspace", EXPORT_WORDS.backup.label, EXPORT_WORDS.backup.hint, "confirm", () => null, () => a.backup(), { words: "save archive", job: true }),
  ];
  if (a.switchWorkspace) {
    const sw = a.switchWorkspace;
    list.push(cmd("workspace.switch", "Workspace", "Switch workspace…", "Open another workspace folder", "confirm", () => null, () => sw(), { words: "open folder new recent workspace change"}));
  }
  if (a.checkLibraryFiles) {
    const check = a.checkLibraryFiles;
    list.push(
      cmd("workspace.checkFiles", "Workspace", "Check library files", "Find damaged or missing files", "read", () => null, () => check(false), { words: "verify damaged corrupt missing integrity hash folder", job: true }),
      cmd("workspace.checkFilesQuick", "Workspace", "Check library files (quick)", "Find missing files by size", "read", () => null, () => check(true), { words: "verify damaged missing size fast folder", job: true }),
    );
  }
  if (a.hidden) {
    const h = a.hidden;
    list.push(cmd("hidden.lock", "Workspace", "Lock hidden items", "Hide them again behind the password", "edit", () => (h.isOpen() ? null : REASON.hiddenLocked), () => h.lock(), { words: "encrypt password hide close" }));
  }
  // (`ids` are what a command of the selection acts on, so what it needs is asked of them, not of what was selected before: they are
  // selected first, and what was selected comes back when it cannot run)
  return list.map((c): Command => {
    if (!c.options?.includes(IDS)) return c;
    const why = c.why, exec = c.exec!;
    return {
      ...c,
      why: (o) => (Array.isArray(o?.["ids"]) ? canvas() : (why?.(o) ?? null)),
      exec: (o, ctx) => {
        const ids = o["ids"];
        if (!Array.isArray(ids)) return exec(o, ctx);
        const there = a.itemIds(), gone = (ids as string[]).filter((id) => !there.has(id));
        if (!ids.length || gone.length) return { ok: false, error: gone.length ? `No item ${gone.slice(0, 3).map((g) => `"${g}"`).join(", ")} on this canvas.` : "ids is empty: name at least one item." };
        const was = a.selectedIds();
        a.select(ids as string[]);
        const no = why?.(o) ?? null;
        if (no === null) return exec(o, ctx);
        a.select(was);
        return { ok: false, error: no };
      },
    };
  });
}

/** The ids the canvas commands had before they had fixed ones (made from kind and title): old macros still find them. */
export const OLD_CANVAS_IDS: Readonly<Record<string, string>> = {
  "edit:undo": "edit.undo", "edit:redo": "edit.redo", "edit:copy": "edit.copy", "edit:copy-file": "edit.copyFile", "edit:cut": "edit.cut", "edit:paste": "edit.paste",
  "edit:duplicate": "edit.duplicate", "edit:rename": "edit.rename", "edit:delete-everywhere": "edit.deleteEverywhere", "edit:delete-the-selection": "edit.delete",
  "edit:show-all-hidden": "edit.showHidden", "edit:unlock-all": "edit.unlockAll", "edit:select-everything": "edit.selectAll",
  "arrange:group": "edit.group", "arrange:ungroup": "edit.ungroup", "arrange:put-the-selection-on-a-sheet": "edit.sheet", "arrange:auto-layout": "edit.autoLayout",
  "arrange:release-the-sheet": "edit.releaseSheet", "arrange:flip-horizontally": "edit.flipH", "arrange:flip-vertically": "edit.flipV", "arrange:bring-to-front": "edit.front",
  "arrange:send-to-back": "edit.back", "arrange:detach-from-what-it-follows": "edit.detach", "shape:vector-network": "shape.network", "shape:release-the-network": "shape.releaseNetwork",
  "shape:divide-into-regions": "shape.divide", "shape:shape-builder": "shape.builder", "shape:fill-gaps": "shape.fillGaps", "shape:fill-a-gap": "shape.fillGap",
  "mask:clipping-mask": "mask.clip", "mask:mask-by-opacity": "mask.alpha", "mask:mask-by-brightness": "mask.luminance", "mask:select-the-mask": "mask.select",
  "mask:invert-the-mask": "mask.invert", "mask:release-the-mask": "mask.release", "path:outline-stroke": "path.outline",
  "export:copy-the-selection-as-svg": "export.copySvg", "export:save-the-selection-to-the-library-as-svg": "export.svgToLibrary",
  "find:find-canvas": "find.canvas", "view:zoom-in": "view.zoomIn", "view:zoom-out": "view.zoomOut", "view:return-to-the-origin": "view.home", "view:fit-the-selection-in-view": "view.focus",
  "view:fit-everything-in-view": "view.fitAll", "view:previous-view": "view.back", "view:next-view": "view.forward", "view:go-to-a-random-empty-view": "view.random",
  "view:zen-mode": "view.zen", "view:take-a-screenshot": "view.screenshot", "view:play-the-bookmarks-as-a-tour": "view.tour", "view:bookmark-the-selected-objects": "bookmark.selection",
  "panel:adjust": "panel.adjust", "panel:layers": "panel.layers", "panel:bookmarks": "panel.bookmarks", "panel:pattern": "panel.pattern", "panel:styles": "panel.styles", "panel:tags": "panel.tags",
  "go:canvas-view": "go.canvas", "go:library": "go.library", "go:shortcuts": "find.help", "workspace:new-canvas": "workspace.newCanvas", "workspace:new-board": "workspace.newBoard",
  "workspace:export-a-backup-canvast": "workspace.backup", "workspace:lock-hidden-items": "hidden.lock",
};
