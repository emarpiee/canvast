import { TAPER_NAMES } from "./pen-names";
import { keepStage } from "../canvas/focus";
import { MANY_SELECTED, calmly } from "./redraw";
import { PAGE_LAYOUTS } from "../app/comic";
import type { ComicOptions } from "../app/comic";
import { mountBalloonBar, type BalloonActions } from "./balloon-bar";
import { finishScrub, scrubNumbers, stepper } from "../colour-picker/scrub";
import { RATIO_PRESETS, formatRatio, parseRatio } from "../app/export-size";
import { esc } from "./format";
import { FONT_LIST, fontOption, fontSample, type FontChoice } from "./font-choice";
import { type FontRow, PAINT_WORDS, fontNamed, madeByName, noFont } from "../app/draw-words";
import { refreshCombobox } from "./combobox";
import { openMoreMenu } from "./more-menu";
import { commands, pressCommand } from "../commands/registry";
import { markCommands } from "../commands/from-bars";
import { REASON } from "../commands/types";
import type { Command, Options, OptionSpec, Result } from "../commands/types";
import type { MenuItem } from "./more-menu";
import { createBar, isOff, syncGroups, syncScroll } from "./bar";
import { assignSections } from "./bar-sections";
import { liveNumber } from "./live";
import { isContainer } from "../doc/containers";
import type { CanvasObject, LayoutPatch, SheetLayout } from "../doc/model";
import { LAYOUT_FLOWS } from "../doc/model";
import type { TextLook, lookOf } from "../text/text-style";
import type { AlignChoice, CapChoice, DashChoice, JoinChoice } from "../doc/stroke-look";
import type { EditorState, Tool } from "../app/editor-state";
import { PEN_WIDTHS } from "../app/editor-state";
import type { InLayoutPatch, InLayoutState, PaintPatch } from "../app/actions";
import { layoutTimes } from "../doc/edit-ops";
import { SHAPE_KINDS } from "../doc/path";
import type { Paint } from "../doc/paint";
import { isGradient, isPaint, paintCss } from "../doc/paint";
import { isTexture, showsItself } from "../doc/texture";
import type { Arrow, ShapeKind } from "../doc/path";
import type { GradientStop } from "../doc/paint";
import { openColourPopover, openFontOptionsPopover, openOutlinePopover, openPaintPopover, openTextBoxPopover, openTracksPopover } from "./colour-popover";
import { fontFor } from "../text/fonts";
import type { Adjust } from "../doc/adjust";
import { setAdjustPreviewing } from "../render/adjust-image";
import type { DocumentStore } from "../doc/document-store";
import type { LayoutCommand } from "../app/actions";
import type { AlignKey, SortKey } from "../doc/arrange";
import type { PenKind } from "../interaction/pens";
import { ICONS } from "./icons";
import { brushOptions } from "../doc/brush";
import { SYMMETRY_MOST } from "../doc/symmetry";
import type { Frame } from "../core/frames";
import type { WorldPoint } from "../core/camera";
import { TOOL_COMMAND, TOOL_ORDER } from "../settings/shortcuts";
import { newInk, swatchBackground } from "../render/ink";
import { penFromSlider, sliderFromPen } from "../interaction/pen-width";

export interface ToolbarActions {
  importFiles(files: File[]): Promise<unknown> | void;
  /** Save a screenshot of the canvas to the library (ADR 0080). */
  screenshot(): void;
  /** Open the canvas search (ADR 0060). */
  openSearch(prefix?: string): void;
  undo(): void;
  redo(): void;
  /** Current zoom level, for the thickness lock. */
  depth(): { levels: bigint; frac: number };
  clearFlag(flag: "hidden" | "locked"): void;
  /** Set the thickness (screen px at this zoom) of the selected strokes and paths: one undo step. */
  setSelectedWidth(px: number, final?: boolean, /** Px of the sheet at 100%, not as seen now. */ full?: boolean): void;
  /** The fill and outline of the first selected path, or null when no path is selected. */
  /** A sheet is selected with what is on it: Fill is the sheet's. */
  sheetWithContents(): boolean;
  selectedPaint(): { fill: Paint | null; stroke: Paint | null } | null;
  /** Show (final false: while the picker is dragged) or store (final true) a new fill or outline on the selected paths. */
  /** `link`: the saved style the paint comes from, which it follows. */
  paintSelected(patch: PaintPatch, final: boolean, link?: string): void;
  /** A saved style's name by a link to it; null: it is gone. */
  styleName(link: string): string | null;
  /** A paint with saved styles in the place of colours in it, as colours that follow them; a sentence when one is none. */
  withStyles(v: unknown): Promise<unknown>;
  /** A paint given as a saved style, with the link to it; a sentence when it is none; null when it was not given so. */
  stylePaint(v: unknown): Promise<{ paint: Paint; link: string } | string | null>;
  /** The corners, ends and place of the first selected path's outline and its width in px at this zoom; null when no path is selected. */
  selectedOutline(): { join: JoinChoice; cap: CapChoice; align: AlignChoice; dash: DashChoice; closed: boolean; widthPx: number | null } | null;
  /** The paints the picked shapes use (each once, gradients included) and how many shapes are picked. */
  selectionPaints(): { count: number; items: Array<{ paint: Paint; fills: number; strokes: number; ids: string[] }> };
  /** Change one paint to another everywhere the picked shapes use it. */
  recolourSelected(from: Paint, to: Paint | null, final: boolean): void;
  /** The first picked polygon or star whose numbers can still be changed (null: none): its sides, points and star ratio (0-1). */
  /** How the first picked object on a sheet follows it (null: none is on one), and changing it (ADR 0108). */
  selectedPin(): { h: string; v: string } | null;
  /** The look of the text being edited, else of the Text tool (when it is the tool), else of the first picked text (null: none), and changing it (ADR 0126). */
  selectedTextStyle(): ReturnType<typeof lookOf> | null;
  /** The words of the selected text, on one line ("" for none): the font list shows each font in them. */
  selectedTextWords(): string;
  setTextStyle(look: TextLook, final?: boolean, full?: boolean): void;
  /** The fonts in the library a text can be set in (ADR 0127), and importing a font file into it (null: it was refused, and the person was told why). */
  fonts(): Promise<FontChoice[]>;
  /** The same, with each one's family, for a font asked for by name. */
  fontNames(): Promise<FontRow[]>;
  /** An objects fill as a command gives it, made whole, or what is wrong with it. */
  pattern(v: Readonly<Record<string, unknown>>): Paint | { error: string };
  importFont(file: File): Promise<string | null>;
  setPin(patch: { h?: string; v?: string }): void;
  /** The shape (width ÷ height) of the one picked sheet, and giving it another, keeping its area (ADR 0147). */
  /** The width ÷ height of the one selected sheet or shape (not a line), or null. */
  sheetRatio(): number | null;
  /** The mode of the selected sheet, and those saved styles have; null: no sheet. */
  sheetMode(): { now: string | null; modes: readonly string[] } | null;
  /** Whether that one is a sheet. */
  ratioOfSheet(): boolean;
  /** The workspace's custom ratios (saved styles of the kind "ratio"), in their order. */
  customRatios(): ReadonlyArray<{ name: string; ratio: number }>;
  /** Save a custom ratio: typed, or a size in px; the selected one's ratio is offered. */
  saveRatio(): void;
  /** Open the custom ratios in the Styles panel (rename, change, update, delete). */
  manageRatios(): void;
  setSheetRatio(ratio: number, final?: boolean): void;
  /** Where the one picked object on a sheet is and how big, in per cent of the sheet (null: none is), and moving or resizing it. */
  boxOnSheet(): { x: number; y: number; w: number; h: number; resizable: boolean; /** The sheet, in px at 100%. */ sheet: { w: number; h: number } } | null;
  moveOnSheet(x: number, y: number, final?: boolean): void;
  /** Several items on one sheet, a group, put there as one; why not, or null. */
  placeOnSheet(x: number, y: number, percent: boolean): string | null;
  /** Whether the picked sheet scales what is on it when it is resized, and the switch for it (a property of the sheet). */
  sheetScale(): boolean;
  /** Auto layout (ADR 0186) of the one picked sheet (null: none, or it has none), with the screen px per unit of the sheet (its lengths are shown in px), and changing it. */
  autoLayout(): { layout: SheetLayout; ppu: number; /** How many items it lays out, and how many columns a grid or masonry has now. */ items: number; columns: number; /** Whether what is on it runs past its edge, across and down (ADR 0196). */ overflow: readonly [boolean, boolean] } | null;
  setAutoLayout(patch: LayoutPatch, final?: boolean): void;
  /** Saved layout styles (lengths in px as seen when saved), and saving one (ADR 0193). */
  layoutStyles(): ReadonlyArray<{ name: string; summary: string; data: SheetLayout }>;
  saveLayoutStyle(layoutPx: SheetLayout): void;
  /** How the first picked thing on a sheet with auto layout takes part in it (null: none is), and changing it. */
  inLayout(): InLayoutState | null;
  setInLayout(patch: InLayoutPatch): void;
  setSheetScale(on: boolean): void;
  resizeOnSheet(w: number, h: number, final?: boolean): void;
  /** Pictures (ADR 0118): crop the picked still, show it whole, and the adjustments of the picked pictures. */
  croppable(): boolean;
  cropped(): boolean;
  uncrop(): void;
  /** Flip the picked pictures (stills, video, GIF) in their boxes, and back. */
  selectedFlip(): { x: boolean; y: boolean } | null;
  flip(axis: "x" | "y"): void;
  unflip(): void;
  selectedAdjust(): { adjust: Adjust; stills: boolean; count: number } | null;
  /** The saved adjustments, and saving the numbers as one (ADR 0120). */
  adjustStyles(): { save(name: string, a: Adjust): Promise<void>; gradients(): Array<{ name: string; stops: readonly GradientStop[] }> };
  previewAdjust(a: Adjust): void;
  commitAdjust(a: Adjust, label: string): void;
  copyAdjust(): void;
  pasteAdjust(): void;
  canPasteAdjust(): boolean;
  copyRendered(): void;
  bake(): void;
  /** A speech balloon's options and a text in a shape's, as groups of this bar (ADR 0198; once a panel). */
  balloon: BalloonActions;
  /** The Panel tool's options (ADR 0206): what the next comic page takes, and the selected page too. */
  comic: {
    options(): ComicOptions;
    selected(): boolean;
    setOption(name: keyof ComicOptions, value: string | number): boolean;
    /** The chosen gutter's width (per cent of the page's shorter side), or null. */
    chosenGutter(): number | null;
    /** The comic page styles saved, by id and name (the Layout list offers them after the built-in layouts). */
    styles(): Array<[id: string, name: string]>;
    /** The selected page into the Styles panel. */
    saveStyle(): void;
  };
  selectedShape(): { shape: "polygon" | "star"; sides: number; tips: number; inner: number } | null;
  /** Change the sides, points or ratio of the picked polygons and stars: one undo step. */
  shapeSelected(change: { sides?: number; tips?: number; inner?: number }, final?: boolean): void;
  /** The corner radius (px at this zoom) of the first picked path that has corners to round; `perCorner`: a rectangle, which takes one per corner. */
  /** The corner smoothing (0 to 100) of the first picked rounded shape; null when none. */
  selectedSmoothing(): number | null;
  setSmoothing(pct: number, final?: boolean): void;
  selectedCorners(): { radiusPx: number[]; nodes: number; mixed: boolean } | null;
  /** Round the corners of the picked paths: one value, or one for every corner (four for a rectangle: top left, top right, bottom right, bottom left). */
  cornersSelected(px: number[], final?: boolean, full?: boolean): void;
  /** Store a new corner style, end style or position on the selected paths' outlines (one undo step). */
  /** Dash length, gap and start (in widths) of the first picked dashed path; null: none. */
  selectedDashNumbers(): { len: number; gap: number; offset: number } | null;
  /** The arrow heads (start, end) of the first picked open path; null: none picked. */
  selectedArrows(): { start: Arrow | "none"; end: Arrow | "none" } | null;
  setArrows(patch: { start?: Arrow | "none"; end?: Arrow | "none" }): void;
  /** The angle below which a sharp corner is cut (degrees), of the first picked path; null when none is picked. */
  selectedMiterAngle(): number | null;
  setMiterAngle(deg: number | null): void;
  /** Paint the brush mask in white (shows) or black (hides), or finish it. */
  paintMask(ink: "show" | "hide" | "done"): void;
  setDashNumbers(n: { len?: number; gap?: number; offset?: number }): void;
  /** A place of the canvas under a point of the view (px; left out: its middle). */
  placeOnCanvas(x?: number, y?: number): { frame: Frame; at: WorldPoint };
  strokeSelected(patch: { widthPx?: number; join?: JoinChoice; cap?: CapChoice; align?: AlignChoice; dash?: DashChoice; dashPx?: readonly [number, number]; colour?: string }): { error?: string; note?: string };
  outlineSelected(patch: { join?: JoinChoice; cap?: CapChoice; align?: AlignChoice; dash?: DashChoice }): void;
}

const TOOLS: Array<{ tool: Tool; icon: string; label: string; key: string }> = [
  { tool: "hand", icon: ICONS.hand, label: "Hand (pan)", key: "H" },
  { tool: "select", icon: ICONS.pointer, label: "Select", key: "V" },
  { tool: "node", icon: ICONS.nodeTool, label: "Edit nodes", key: "N" },
  { tool: "pen", icon: ICONS.pencil, label: "Pen", key: "P" },
  { tool: "shape", icon: ICONS.shapeTool, label: "Shape and path", key: "U" },
  { tool: "balloon", icon: ICONS.speechBalloon, label: "Speech balloon", key: "Q" },
  { tool: "panel", icon: ICONS.comicPanel, label: "Comic panel", key: "J" },
  { tool: "sheet", icon: ICONS.sheetTool, label: "Sheet", key: "C" },
  { tool: "lasso", icon: ICONS.lasso, label: "Lasso", key: "L" },
  { tool: "text", icon: ICONS.type, label: "Text", key: "T" },
  { tool: "note", icon: ICONS.stickyNote, label: "Note", key: "M" },
  { tool: "eraser", icon: ICONS.eraser, label: "Object eraser", key: "E" },
  { tool: "reshape", icon: ICONS.reshape, label: "Reshape", key: "R" },
];

/** An own brush's choices: how far apart, off the line, turned, and how the sizes and opacities differ. */
const BRUSH_SLIDERS = [["spacing", "Brush spacing", 400], ["scatter", "Scatter", 300], ["turn", "Random turn", 180], ["vary", "Sizes differ", 95], ["fade", "Opacities differ", 95]] as const;
const PEN_MENU: Array<{ id: PenKind; label: string; title: string; icon: string }> = [
  { id: "fine", label: "Fine pen", title: "Fine pen: a clean line of one width", icon: ICONS.penTool },
  { id: "pencil", label: "Pencil", title: "Pencil: grainy, darker where pressed", icon: ICONS.pencilLine },
  { id: "ink", label: "Ink pen", title: "Ink pen: thick across its nib, thin along it", icon: ICONS.penLine },
  { id: "brush", label: "Brush", title: "Brush: thin to thick by pressure, tapered ends", icon: ICONS.penBrush },
  { id: "marker", label: "Marker", title: "Marker: broad, darkens what is under it", icon: ICONS.penMarker },
  { id: "highlighter", label: "Highlighter", title: "Highlighter: a flat tip that keeps words readable", icon: ICONS.highlighter },
  { id: "crayon", label: "Crayon", title: "Crayon: coarse grain, rough edges", icon: ICONS.penCrayon },
  { id: "watercolour", label: "Watercolour", title: "Watercolour: see-through, darker at its edges", icon: ICONS.penWatercolour },
  { id: "dashed", label: "Dashed pen", title: "Dashed pen: a line of dashes", icon: ICONS.penDashed },
];

const SHAPE_MENU: Array<{ id: ShapeKind; label: string; title: string; icon: string }> = [
  { id: "rect", label: "Rectangle", title: "Rectangle: drag; Shift for a square, Alt to draw from the centre", icon: ICONS.rectangleHorizontal },
  { id: "ellipse", label: "Ellipse", title: "Ellipse: drag; Shift for a circle, Alt to draw from the centre", icon: ICONS.ellipseShape },
  { id: "line", label: "Line", title: "Line: drag; Shift for steps of 45 degrees, Alt to draw from the middle", icon: ICONS.lineShape },
  { id: "polygon", label: "Polygon", title: "Polygon: drag; the number of sides is set beside it", icon: ICONS.polygonShape },
  { id: "star", label: "Star", title: "Star: drag; the number of points is set beside it", icon: ICONS.starShape },
];
void SHAPE_KINDS;

/**
 * The icon a tool shows on the rail (a shape tool: the kind of shape; a pen: the kind of pen): what its cursor carries too. Null for the tools
 * whose cursor is the system's own (the arrow, the hand, the text cursor).
 */
export function toolIcon(tool: Tool, shapeKind: string, penKind: string): string | null {
  if (tool === "select" || tool === "hand" || tool === "text" || tool === "note") return null;
  if (tool === "shape") return SHAPE_MENU.find((s) => s.id === shapeKind)?.icon ?? ICONS.shapeTool;
  if (tool === "pen") return PEN_MENU.find((s) => s.id === penKind)?.icon ?? ICONS.pencil;
  if (tool === "path") return ICONS.pathTool;
  return TOOLS.find((t) => t.tool === tool)?.icon ?? null;
}

export const LAYOUT_MENU: Array<{ head: string; items: Array<{ id: string; label: string; icon: string; hint: string }> }> = [
  {
    head: "Arrange in a grid",
    items: [
      { id: "grid:name-asc", label: "Name A–Z", hint: "In a grid, by name", icon: ICONS.arrowDownAZ },
      { id: "grid:name-desc", label: "Name Z–A", hint: "In a grid, by name", icon: ICONS.arrowDownZA },
      { id: "grid:date", label: "Newest first", hint: "In a grid, by date", icon: ICONS.calendarDays },
      { id: "grid:size", label: "Largest first", hint: "In a grid, by size", icon: ICONS.rulerIcon },
      { id: "grid:type", label: "By type", hint: "In a grid, by kind", icon: ICONS.fileType },
      { id: "grid:stack", label: "In stacking order", hint: "In a grid, front to back", icon: ICONS.chevronsUpDown },
    ],
  },
  {
    head: "Align",
    items: [
      { id: "align:left", hint: "Line up the left edges", label: "Left", icon: ICONS.alignHStart },
      { id: "align:centre", hint: "Line up the centres, left to right", label: "Centre", icon: ICONS.alignHCenter },
      { id: "align:right", hint: "Line up the right edges", label: "Right", icon: ICONS.alignHEnd },
      { id: "align:top", hint: "Line up the top edges", label: "Top", icon: ICONS.alignVStart },
      { id: "align:middle", hint: "Line up the centres, top to bottom", label: "Middle", icon: ICONS.alignVCenter },
      { id: "align:bottom", hint: "Line up the bottom edges", label: "Bottom", icon: ICONS.alignVEnd },
    ],
  },
  {
    head: "Distribute (3 or more)",
    items: [
      { id: "distribute:x", hint: "Even gaps from side to side", label: "Horizontally", icon: ICONS.distH },
      { id: "distribute:y", hint: "Even gaps from top to bottom", label: "Vertically", icon: ICONS.distV },
    ],
  },
];

const TEXT_ALIGNS = [
  { id: "left", label: "Align left", icon: ICONS.textAlignLeft },
  { id: "center", label: "Align centre", icon: ICONS.textAlignCenter },
  { id: "right", label: "Align right", icon: ICONS.textAlignRight },
  { id: "justify", label: "Justify", icon: ICONS.textAlignJustify },
] as const;
const TEXT_FITS = [
  { id: "width", label: "Auto width", title: "Auto width: the box is as wide as its text (a click makes one)", icon: ICONS.textAutoWidth },
  { id: "fixed", label: "Fixed width", title: "Fixed width: the text wraps at the box's width (drag a box to make one)", icon: ICONS.textFixedWidth },
] as const;

const KIND_LABEL: Record<string, string> = { all: "All", sheet: "Sheet", shape: "Shape", text: "Text", picture: "Picture", stroke: "Stroke" };
/** Each kind's icon: the one it has everywhere (the tool that makes it), so "Sheet" here is the Sheet tool's icon. */
const KIND_ICON: Record<string, string> = { all: ICONS.shapes, sheet: ICONS.sheetTool, shape: ICONS.shapeTool, text: ICONS.type, picture: ICONS.image, stroke: ICONS.pencil };
/** The kind of picked item the Properties bar sorts its controls by. */
/** (a comic page's panel is a shape here: its fill and border are the Appearance's, not a sheet's, ADR 0206) */
const kindOf = (o: CanvasObject, get?: (id: string) => CanvasObject | undefined): string => (isContainer(o) && !(get && o.parent !== undefined && (get(o.parent) as { container?: { comic?: unknown } } | undefined)?.container?.comic) ? "sheet" : o.kind === "path" ? "shape" : o.kind === "image" ? "picture" : o.kind);

/** The features of a font worth offering, with the words that name them (a font only shows the ones it has). */
const FONT_FEATURES: Record<string, string> = { liga: "Ligatures", dlig: "Discretionary ligatures", smcp: "Small capitals", c2sc: "Capitals to small capitals", tnum: "Tabular numbers", pnum: "Proportional numbers", onum: "Old-style numbers", lnum: "Lining numbers", frac: "Fractions", zero: "Slashed zero", case: "Case-sensitive forms", sups: "Superscript", subs: "Subscript", titl: "Titling forms", swsh: "Swashes", salt: "Stylistic alternates", ordn: "Ordinals" };

/** The Properties bar, for the ways it can be shown (ui/properties-layout.ts): the bar and its row, a call after every update, and an update. */
export interface PropertiesBar {
  bar: HTMLElement;
  row: HTMLElement;
  /** The bar of the colours of a selection of several shapes (under the Properties bar). */
  colours: HTMLElement;
  onUpdate(fn: () => void): void;
  refresh(): void;
  /** Press one of the bar's buttons from elsewhere: what it opens stands by `anchor` (a section's button shown by the selection). */
  press(control: HTMLElement, anchor: HTMLElement): void;
}

/** Each control of the bars and the command it runs (ADR 0205: markCommands). */
const BAR_COMMANDS: ReadonlyArray<readonly [string, string]> = [
  ...TOOL_ORDER.map((t) => [`[data-tool="${t}"]`, TOOL_COMMAND[t]] as const),
  ["[data-scale-tool]", "tool.scale"], ["[data-scale-by]", "item.scale"],
  ["[data-bookmarks]", "panel.bookmarks"], ["[data-styles]", "panel.styles"], ["[data-tags]", "panel.tags"], ["[data-layers]", "panel.layers"], ["[data-pattern-panel]", "panel.pattern"], ["[data-adjust-panel]", "panel.adjust"],
  ["[data-size]", "tools.set"], ["[data-shape-width]", "tools.set"], ["[data-sides]", "tools.set"], ["[data-comic-opt]", "comic.setOption"], ["[data-comic-save]", "comic.saveStyle"], ["[data-tips]", "tools.set"], ["[data-width]", "tools.set"], ["[data-eraser-size]", "tools.set"], ["[data-reshape-size]", "tools.set"], ["[data-brush]", "tools.set"], ["[data-brush-follow]", "tools.toggle"], ["[data-reshape-strength]", "tools.set"], ["[data-reshape]", "tools.choose"], ["[data-perspective=apply]", "item.perspectiveApply"], ["[data-perspective=cancel]", "item.perspectiveCancel"], ["[data-strength]", "tools.set"],
  ["[data-stab]", "tools.toggle"], ["[data-pen-taper]", "tools.choose"], ["[data-pen-wobble-on]", "tools.set"], ["[data-pen-wobble]", "tools.set"], ["[data-erase-parts]", "tools.toggle"], ["[data-erase-groups]", "tools.toggle"], ["[data-box-axis]", "tools.toggle"], ["[data-ignore-fill]", "tools.toggle"], ["[data-snap]", "tools.toggle"], ["[data-follow]", "tools.toggle"], ["[data-lock-radius]", "tools.toggle"], ["[data-lock]", "tools.toggle"],
  ["[data-pen-kind]", "tools.choose"], ["[data-shape-kind]", "tools.choose"], ["[data-color]", "tools.choose"], ["[data-colour-open]", "tools.choose"], ["[data-filter]", "tools.choose"],
  ["[data-mask-ink=show]", "mask.paintWhite"], ["[data-mask-ink=hide]", "mask.paintBlack"], ["[data-mask-ink=done]", "mask.paintDone"],
  ["[data-text-font]", "text.setStyle"], ["[data-text-size]", "text.setStyle"], ["[data-text-align]", "text.setStyle"], ["[data-text-fit]", "text.setStyle"], ["[data-text-colour]", "text.setStyle"], ["[data-text-outline]", "text.setStyle"], ["[data-text-outline-w]", "text.setStyle"], ["[data-text-font-options]", "text.setStyle"], ["[data-text-box]", "text.setStyle"], ["[data-text-line]", "text.setStyle"], ["[data-text-track]", "text.setStyle"],
  ["[data-pin-h]", "item.setPin"], ["[data-pin-v]", "item.setPin"], ["[data-on-x]", "item.moveOnSheet"], ["[data-on-y]", "item.moveOnSheet"], ["[data-on-w]", "item.resizeOnSheet"], ["[data-on-h]", "item.resizeOnSheet"],
  ["[data-sheet-ratio]", "sheet.setRatio"], ["[data-sheet-preset]", "sheet.setRatio"], ["[data-sheet-turn]", "sheet.turn"], ["[data-sheet-mode]", "sheet.setMode"], ["[data-sheet-scale]", "sheet.toggleScale"],
  ["[data-auto-layout] input, [data-auto-layout] select, [data-layout-flow], [data-layout-overflow], [data-layout-tracks]", "sheet.setLayout"], ["[data-layout-styles]", "layout.applyStyle"], ["[data-layout-pad-each]", "sheet.setLayout"], ["[data-layout-link]", "sheet.setLayout"],
  ["[data-in-span], [data-in-min], [data-in-max], [data-in-fill], [data-in-free]", "item.setInLayout"],
  ["[data-crop]", "picture.crop"], ["[data-uncrop]", "picture.uncrop"], ["[data-flip=x]", "edit.flipH"], ["[data-flip=y]", "edit.flipV"], ["[data-unflip]", "item.unflip"],
  ["[data-sel-radius]", "shape.setCorners"], ["[data-sel-sides], [data-sel-tips], [data-sel-inner]", "shape.set"], ["[data-sel-smooth]", "path.setSmoothing"],
  ["[data-paint]", "paint.set"], ["[data-outline-options]", "paint.set"], ["[data-sel-colour]", "paint.replace"], ["[data-sel-more]", "paint.replace"],
  ['[data-action="import"]', "canvas.importFiles"], ['[data-action="search"]', "find.canvas"], ['[data-action="screenshot"]', "view.screenshot"], ['[data-action="undo"]', "edit.undo"], ['[data-action="redo"]', "edit.redo"],
];

export function mountToolbar(root: HTMLElement, editor: EditorState, doc: DocumentStore, actions: ToolbarActions): PropertiesBar {
  root.innerHTML = `
    <div class="rail" data-cmd-group="Tools">
      <!-- What a tool with kinds offers while it is the tool: beside its button, not in the Properties bar -->
      <div class="rail-fly" data-fly="shape" hidden role="radiogroup" aria-label="Shape or path">
        ${SHAPE_MENU.map((k) => `<button type="button" role="radio" class="shape-kind" data-shape-kind="${k.id}" aria-label="${k.label}" title="${k.title}">${k.icon}</button>`).join("")}
        <button type="button" role="radio" class="shape-kind" data-tool="path" aria-label="Path (curves)" title="Path: click corners, drag curves (B)">${ICONS.pathTool}</button>
      </div>
      <div class="rail-fly" data-fly="pen" hidden role="radiogroup" aria-label="Pen">
        ${PEN_MENU.map((k) => `<button type="button" role="radio" class="pen-kind" data-pen-kind="${k.id}" aria-label="${k.label}" title="${k.title}">${k.icon}</button>`).join("")}
      </div>
      <div class="rail-tools" role="group" aria-label="History">
        <button type="button" data-action="undo" aria-label="Undo" title="Undo (Ctrl+Z)">${ICONS.undo}</button>
        <button type="button" data-action="redo" aria-label="Redo" title="Redo (Ctrl+Shift+Z)">${ICONS.redo}</button>
      </div>
      <span class="rail-sep" role="separator"></span>
      <div class="rail-tools" role="radiogroup" aria-label="Tool" aria-orientation="vertical">
      ${TOOLS.map(
        // (Import sits with the tools that put something on the canvas: after the Note tool)
        (t) => `<button type="button" role="radio" data-tool="${t.tool}"${t.tool === "shape" || t.tool === "pen" ? ' aria-haspopup="true" aria-expanded="false"' : ""} aria-label="${t.label}" title="${t.label} (${t.key})">${t.icon}</button>${t.tool === "select" ? `<button type="button" role="radio" data-scale-tool aria-label="Scale" title="Scale everything together (K)">${ICONS.scaleTool}</button>` : t.tool === "note" ? `<button type="button" data-action="import" aria-label="Import files" title="Import files">${ICONS.arrowDownToLine}</button>` : ""}`,
      ).join("")}
      </div>
      <span class="rail-sep" role="separator"></span>
      <div class="rail-tools" role="group" aria-label="Screenshot and search">
        <button type="button" data-action="screenshot" aria-label="Screenshot" title="Screenshot to the library">${ICONS.camera}</button>
        <button type="button" data-action="search" aria-label="Search the canvas" title="Search the canvas (Ctrl+F; # tag, @ bookmark)">${ICONS.search}</button>
      </div>
      <input type="file" multiple hidden data-testid="import-input">
    </div>
    <div class="dock" data-cmd-group="Dock" role="toolbar" aria-label="Panels">
      <div class="tb-group">
        <button type="button" class="layers-toggle" data-adjust-panel aria-pressed="false" aria-label="Adjust panel" title="Adjust: light and colour">${ICONS.slidersVertical}</button>
        <button type="button" class="layers-toggle" data-layers aria-pressed="false" aria-label="Layers panel" title="Layers: show or hide the floating Layers panel">${ICONS.layers}</button>
        <button type="button" class="layers-toggle" data-tags aria-pressed="false" aria-label="Tags panel" title="Tags: tag objects on this canvas, and rename or delete a tag">${ICONS.tag}</button>
        <button type="button" class="layers-toggle" data-styles aria-pressed="false" aria-label="Styles panel" title="Styles: saved looks">${ICONS.swatchBook}</button>
        <button type="button" class="layers-toggle" data-pattern-panel aria-pressed="false" aria-label="Pattern panel" title="Pattern: waves, tiles, blobs…">${ICONS.mountainSnow}</button>
        <button type="button" class="layers-toggle" data-bookmarks aria-pressed="false" aria-label="Bookmarks panel" title="Bookmarks: saved places and zooms on this canvas">${ICONS.bookmark}</button>
      </div>
    </div>
    <div class="toolbar" data-cmd-group="Properties" role="toolbar" aria-label="Tool options" hidden>
      <div class="tb-options-row">
      <div class="tb-group tb-options tb-subject" data-for="select node" role="radiogroup" data-name="Kind to edit" aria-label="Edit which kind of object" hidden></div>
      <div class="tb-group tb-options" data-for="" data-mask-paint role="group" aria-label="Paint the mask">
        <button type="button" data-mask-ink="show" aria-label="Paint mask white: the Pen shows" title="Paint mask white: the Pen shows">${ICONS.sun}</button>
        <button type="button" data-mask-ink="hide" aria-label="Paint mask black: the Pen hides" title="Paint mask black: the Pen hides">${ICONS.moon}</button>
        <button type="button" data-mask-ink="done" aria-label="Finish mask" title="Finish mask">${ICONS.check}</button>
      </div>
      <div class="tb-group tb-options" data-for="pen" role="group" aria-label="Colour">
        <button type="button" class="swatch swatch-current" data-colour-open aria-haspopup="dialog" aria-expanded="false" aria-label="Pen colour" title="Pen colour"><span data-colour-chip></span></button>
      </div>
      <div class="tb-group tb-options" data-for="panel" data-comic role="group" aria-label="Comic page">
        <label class="tb-count">Layout <select data-comic-opt="layout" data-name="Layout" aria-label="Layout"></select></label>
        <label class="tb-count" title="Gutter between panels (%)">Gutter <input type="number" data-comic-opt="gutter" data-default="1.4" data-name="Gutter" min="0" max="20" step="0.1" inputmode="decimal" aria-label="Gutter (per cent of the page's shorter side)"></label>
        <label class="tb-count" title="Round the panels, in per cent of the page's shorter side">Margin <input type="number" data-comic-opt="margin" data-default="4" data-name="Margin" min="0" max="30" step="0.1" inputmode="decimal" aria-label="Margin (per cent of the page's shorter side)"></label>
        <button type="button" data-comic-save aria-label="Save the page as a style" title="Save the page as a style">${ICONS.save}</button>
      </div>
      <div class="tb-group tb-options" data-for="shape">
        <label class="tb-count" data-sides-wrap hidden>Sides <input type="number" data-sides data-default="6" min="3" max="24" step="1" inputmode="numeric" aria-label="Polygon sides"></label>
        <label class="tb-count" data-tips-wrap hidden>Points <input type="number" data-tips data-default="5" min="3" max="24" step="1" inputmode="numeric" aria-label="Star points"></label>
      </div>
      <div class="tb-group tb-options" data-for="select node" data-shape-props>
        <label class="tb-count" data-kind="shape picture sheet all" data-scrub="radius" data-sel-radius-wrap hidden title="Drag the field left or right to change it">Radius <input type="text" data-sel-radius data-default="0" size="8" inputmode="decimal" aria-label="Corner radius (px)" title="Corner radius (px; one per corner)"></label>
        <label class="tb-count" data-kind="shape" data-scrub="smooth" data-sel-smooth-wrap hidden title="Drag the field left or right to change it">Smooth <input type="number" data-sel-smooth data-default="0" min="0" max="100" step="5" inputmode="numeric" aria-label="Corner smoothing (%)" title="Corner smoothing"></label>
        <label class="tb-count" data-kind="shape" data-scrub="sides" data-sel-sides-wrap hidden title="Drag the field left or right to change it">Sides <input type="number" data-sel-sides data-default="6" min="3" max="24" step="1" inputmode="numeric" aria-label="Polygon sides"></label>
        <label class="tb-count" data-kind="shape" data-scrub="tips" data-sel-tips-wrap hidden title="Drag the field left or right to change it">Points <input type="number" data-sel-tips data-default="5" min="3" max="24" step="1" inputmode="numeric" aria-label="Star points"></label>
        <label class="tb-count" data-kind="any" data-pin-wrap hidden title="How it follows its sheet when the sheet is resized">Pin
          <select data-pin-h aria-label="Pin horizontally: how it follows the sheet's width"><option value="left">Left</option><option value="right">Right</option><option value="both">Left and right</option><option value="center">Centre</option><option value="scale">Scale</option></select>
          <select data-pin-v aria-label="Pin vertically: how it follows the sheet's height"><option value="top">Top</option><option value="bottom">Bottom</option><option value="both">Top and bottom</option><option value="center">Middle</option><option value="scale">Scale</option></select></label>
        <button type="button" data-kind="picture" data-crop hidden aria-pressed="false" aria-label="Crop the picture" title="Crop (Enter to finish)">${ICONS.crop}</button>
        <button type="button" data-kind="picture" data-uncrop hidden aria-label="Show the whole picture" title="Show the whole picture again (the crop is removed)">${ICONS.fullscreen}</button>
        <button type="button" data-kind="picture shape" data-flip="x" hidden aria-pressed="false" aria-label="Flip horizontally" title="Flip horizontally (Shift+H)">${ICONS.flipHorizontal}</button>
        <button type="button" data-kind="picture shape" data-flip="y" hidden aria-pressed="false" aria-label="Flip vertically" title="Flip vertically (Shift+V)">${ICONS.flipVertical}</button>
        <button type="button" data-kind="picture" data-unflip hidden aria-label="Reset flip" title="Reset flip: show the picture the right way round again">${ICONS.resetFlip}</button>
        <span class="tb-count" data-kind="any" data-scale-wrap hidden><label>Scale <input type="number" data-scale-by data-default="100" data-name="Scale, %" min="1" max="10000" step="any" value="100" inputmode="decimal" aria-label="Scale the selection (per cent)" title="Scale (%): 200 is twice as big"></label></span>
        <span class="tb-count" data-kind="any" data-on-sheet hidden title="Place on its sheet (%)">On sheet
          <label>X <input type="number" data-on-x data-name="Left, % of the sheet" step="any" inputmode="decimal" aria-label="Position from the left of the sheet (per cent of its width)"></label> <label>Y <input type="number" data-on-y data-name="Top, % of the sheet" step="any" inputmode="decimal" aria-label="Position from the top of the sheet (per cent of its height)"></label>
          <span data-on-size><label>W <input type="number" data-on-w data-name="Width, % of the sheet" min="0" step="any" inputmode="decimal" aria-label="Width (per cent of the sheet's width)"></label> <label>H <input type="number" data-on-h data-name="Height, % of the sheet" min="0" step="any" inputmode="decimal" aria-label="Height (per cent of the sheet's height)"></label></span> %</span>
        <span class="tb-count" data-kind="sheet shape" data-sheet-size hidden title="Ratio: width ÷ height">
          <label>Ratio <input type="text" data-sheet-ratio data-name="Ratio" size="11" spellcheck="false" autocomplete="off" inputmode="text" aria-label="Shape: width to height, like 16:9, 1.5 or A4" title="A ratio: 16:9, A4, 2000x1920…"></label>
          <select data-sheet-preset data-name="Common ratios" aria-label="Shape preset" title="Common ratios"><option value="">Shapes…</option><optgroup label="Custom" data-custom-ratios></optgroup>${["Basic", "Screen", "Paper", "Social"].map((g) => `<optgroup label="${g}">${RATIO_PRESETS.filter((r) => r.group === g).map((r) => `<option value="${r.ratio}">${r.label}</option>`).join("")}</optgroup>`).join("")}</select>
          <button type="button" data-sheet-turn aria-label="Turn it on its side: swap its width and height" title="Turn it on its side: portrait ⇄ landscape (the same area)">${ICONS.arrowRightLeft}</button>
          <button type="button" data-sheet-scale aria-pressed="false" aria-label="Scale contents with the sheet" title="Scale contents with the sheet">${ICONS.sheetScale}</button>
          <select data-sheet-mode data-name="Mode" aria-label="Mode" title="Its saved styles in a mode, such as Night" hidden></select></span>
        <span class="tb-count" data-kind="sheet" data-auto-layout hidden title="Auto layout (px at this zoom)">
          <span class="seg" role="radiogroup" aria-label="Flow">${[["row", "Row: objects left to right", ICONS.flowRow], ["column", "Column: objects top to bottom", ICONS.flowColumn], ["wrap", "Wrap: rows that break at the sheet's width", ICONS.flowWrap], ["grid", "Grid: columns and rows", ICONS.flowGrid], ["masonry", "Masonry: columns of one width, each object in the shortest", ICONS.flowMasonry], ["justified", "Justified rows: each row one height, as wide as the sheet", ICONS.flowJustified]].map(([v, t, i]) => `<button type="button" role="radio" data-layout-flow="${v}" aria-checked="false" aria-label="${t}" title="${t}">${i}</button>`).join("")}</span>
          <label>Gap <input type="number" data-layout-gap="0" data-default="0" data-name="Gap between objects" step="any" inputmode="decimal" aria-label="Gap between objects along the flow (px)" title="Gap between objects along the flow"></label><label><input type="number" data-layout-gap="1" data-default="0" step="any" inputmode="decimal" aria-label="Gap between lines (px)" title="Gap between lines (a wrap or a grid)"></label>
          <label>Pad <input type="number" data-layout-pad="h" data-default="0" data-name="Padding at the sides" min="0" step="any" inputmode="decimal" aria-label="Padding left and right (px)" title="Padding left and right"></label><label><input type="number" data-layout-pad="v" data-default="0" min="0" step="any" inputmode="decimal" aria-label="Padding top and bottom (px)" title="Padding top and bottom"></label>
          <span data-layout-pad-sides hidden>${[["t", "top"], ["r", "right"], ["b", "bottom"], ["l", "left"]].map(([k, n]) => `<label>${n!.charAt(0).toUpperCase()} <input type="number" data-layout-pad="${k}" data-default="0" min="0" step="any" inputmode="decimal" aria-label="Padding ${n} (px)" title="Padding ${n}"></label>`).join("")}</span>
          <button type="button" data-layout-pad-each aria-pressed="false" aria-label="Padding of each side" title="Padding of each side: top, right, bottom, left">${ICONS.maximize}</button>
          <button type="button" data-layout-link="gap" aria-pressed="false" aria-label="Same gaps" title="Same gaps">${ICONS.lock}</button>
          <button type="button" data-layout-link="pad" aria-pressed="false" aria-label="Same padding" title="Same padding">${ICONS.lock}</button>
          <select data-layout-align data-name="Align objects" aria-label="Items across the flow" title="Align across the flow"><option value="start">Start</option><option value="centre">Centre</option><option value="end">End</option></select>
          <select data-layout-justify data-name="Pack objects" aria-label="Items along the flow" title="Align along the flow"><option value="start">Pack start</option><option value="centre">Pack centre</option><option value="end">Pack end</option><option value="between">Spread</option></select>
          <label title="Sheet size: fit or set">Size <select data-layout-size aria-label="Sheet size"><option value="fit">Fits contents</option><option value="w">Set width</option><option value="h">Set height</option><option value="fixed">Set size</option></select></label>
          <button type="button" data-layout-overflow hidden data-name="Fit the sheet to what is on it" aria-label="Some of what is on the sheet is cut off at its edge: fit the sheet to it" title="Cut off: click to fit">${ICONS.shrink}</button>
          <label data-layout-columns-wrap hidden>Columns <input type="number" data-layout-columns data-default="" min="1" max="1024" step="1" inputmode="numeric" placeholder="auto" aria-label="Columns" title="Columns (empty: automatic)"></label>
          <select data-layout-colsby data-name="Automatic columns" hidden aria-label="Columns when none are set" title="Automatic columns by"><option value="count">Auto: by count</option><option value="shape">Auto: by shape</option></select>
          <button type="button" data-layout-tracks hidden aria-haspopup="dialog" aria-expanded="false" aria-label="Columns and rows" title="Column and row sizes">${ICONS.layoutTracks}</button>
          <label data-layout-rowh-wrap hidden>Row <input type="number" data-layout-rowh data-name="Row height" min="1" step="any" inputmode="decimal" aria-label="Row height aimed at (px)" title="Row height it aims at"></label>
          <select data-layout-sort data-name="Order" aria-label="Order of the objects" title="Order of the objects"><option value="">Stacking order</option><option value="name-asc">Name A–Z</option><option value="name-desc">Name Z–A</option><option value="date">Newest first</option><option value="size">Largest first</option><option value="type">By kind</option></select>
          <button type="button" data-layout-styles aria-haspopup="menu" aria-label="Layout styles" title="Layout styles: your saved layouts, and save this one">${ICONS.layoutStyles}</button></span>
        <span class="tb-count" data-kind="any" data-in-layout hidden title="How it takes part in its sheet's auto layout">In layout
          <select data-in-fill aria-label="Size in the layout: its own, or stretched to the room" title="Its size in the layout"><option value="none">Own size</option><option value="x">Fill width</option><option value="y">Fill height</option><option value="both">Fill both</option></select>
          <button type="button" data-in-free aria-pressed="false" aria-label="Keep out of the layout" title="Keep out of the layout">${ICONS.layoutFree}</button>
          <span data-in-span-wrap hidden>Span <input type="number" data-in-span="0" data-default="1" min="1" max="1024" step="1" inputmode="numeric" aria-label="Columns it spans" title="Columns it spans"><input type="number" data-in-span="1" data-default="1" min="1" max="1024" step="1" inputmode="numeric" aria-label="Rows it spans" title="Rows it spans"></span>
          <span data-in-limits hidden>${[["0", "W"], ["1", "H"]].map(([i, a]) => `<span data-in-limit-axis="${i}"><label>Min ${a} <input type="number" data-in-min="${i}" min="0" max="100" step="1" inputmode="numeric" aria-label="Least ${a === "W" ? "width" : "height"}, % of the room" title="Its least ${a === "W" ? "width" : "height"} as it fills, in % of the room inside the sheet (0: none)"></label><label>Max ${a} <input type="number" data-in-max="${i}" min="0" max="100" step="1" inputmode="numeric" aria-label="Most ${a === "W" ? "width" : "height"}, % of the room" title="Its most ${a === "W" ? "width" : "height"} as it fills, in % of the room inside the sheet (0: none)"></label></span>`).join("")}</span></span>
        <label class="tb-count" data-kind="shape" data-scrub="inner" data-sel-inner-wrap hidden title="Drag the field left or right to change it">Ratio <input type="number" data-sel-inner data-default="45" min="5" max="95" step="1" inputmode="numeric" aria-label="Star ratio (percent)" title="Inner radius as a percent of the outer one"></label>
      </div>
      <div class="tb-group tb-options" data-for="text note select node" data-kind="text">
        <button type="button" data-text-box data-text-wrap hidden aria-haspopup="dialog" aria-expanded="false" aria-label="Paragraph and box options" title="Paragraph and box">${ICONS.textBox}</button>
        <button type="button" class="swatch swatch-paint" data-text-colour data-text-wrap hidden aria-haspopup="dialog" aria-expanded="false" aria-label="Text colour" title="Text colour: open the colour picker (with transparency)"><span data-paint-chip></span></button>
        <label class="tb-count" data-text-wrap hidden title="Font"><select data-text-font data-search="${FONT_LIST.search}" data-keep-open aria-label="Font"></select></label>
        <button type="button" data-text-font-options data-text-wrap hidden aria-haspopup="dialog" aria-expanded="false" aria-label="Font options" title="Font options">${ICONS.fontOptions}</button>
        <input type="file" hidden accept=".ttf,.otf,.woff,.woff2" data-testid="font-input">
        <label class="tb-count" data-text-wrap hidden title="Text size, in px at this zoom. Drag the field to change it.">Size <input type="number" data-text-size min="1" max="2000" step="any" inputmode="decimal" aria-label="Text size (px at this zoom)"></label>
        <button type="button" class="swatch swatch-paint" data-text-outline data-text-wrap hidden aria-haspopup="dialog" aria-expanded="false" aria-label="Text outline" title="Text outline"><span data-paint-chip></span></button>
        <label class="tb-count" data-text-wrap hidden title="Outline width, in px at this zoom (0: none)">Outline <input type="number" data-text-outline-w data-default="0" min="0" max="2000" step="any" inputmode="decimal" aria-label="Text outline width (px at this zoom)"></label>
        <label class="tb-count" data-text-wrap hidden title="Line height (× size)">Line <input type="number" data-text-line data-default="1.3" min="0.5" max="5" step="0.05" aria-label="Line height"></label>
        <label class="tb-count" data-text-wrap hidden title="Letter spacing (× size)">Letters <input type="number" data-text-track data-default="0" min="-50" max="200" step="1" aria-label="Letter spacing (percent of the text size)"></label>
      </div>
      <div class="tb-group tb-options" data-for="text note select node" data-kind="text" role="radiogroup" aria-label="Text alignment">
        ${TEXT_ALIGNS.map((a) => `<button type="button" role="radio" class="shape-kind" data-text-wrap hidden data-text-align="${a.id}" aria-label="${a.label}" title="${a.label}">${a.icon}</button>`).join("")}
      </div>
      <div class="tb-group tb-options" data-for="text note select node" data-kind="text" role="radiogroup" aria-label="Text width">
        ${TEXT_FITS.map((a) => `<button type="button" role="radio" class="shape-kind" data-text-wrap hidden data-text-fit="${a.id}" aria-label="${a.label}" title="${a.title}">${a.icon}</button>`).join("")}
      </div>
      <div class="tb-group tb-options" data-for="select node" data-sel-colours data-no-command hidden role="group" aria-label="Colours of the selection"></div>
      <div class="tb-group tb-options" data-for="shape balloon panel path select node" data-kind="shape sheet picture">
        <button type="button" class="swatch swatch-paint" data-kind="shape sheet" data-paint="fill" aria-haspopup="dialog" aria-expanded="false" aria-label="Fill" title="Fill colour: open the colour picker"><span data-paint-chip></span><b class="swatch-name">Fill</b></button>
        <button type="button" class="swatch swatch-paint" data-paint="stroke" aria-haspopup="dialog" aria-expanded="false" aria-label="Outline" title="Outline colour: open the colour picker"><span data-paint-chip></span><b class="swatch-name">Outline</b></button>
      <button type="button" class="swatch swatch-outline" data-outline-options aria-haspopup="dialog" aria-expanded="false" aria-label="Outline options" title="Outline options">${ICONS.outlineOptions}</button>
      </div>
      <div class="tb-group tb-options" data-for="shape balloon panel path">
        <input type="range" class="size" data-shape-width min="0" max="100" step="1" aria-label="Outline width" title="Outline width (px; left: none)">
        <span class="size-out" data-shape-out></span>
      </div>
      <div class="tb-group tb-options" data-for="pen select" data-kind="stroke tool" role="group" aria-label="Size">
        ${PEN_WIDTHS.map(
          (w) => `<button type="button" class="width" data-pen-only data-width="${w}" aria-label="Pen size ${w} px" title="Pen size ${w} px"><span style="height:${Math.max(2, w)}px"></span></button>`,
        ).join("")}
        <input type="range" class="size" data-size min="0" max="100" step="1" aria-label="Pen size" title="Pen size (px)">
        <span class="size-out" data-size-out></span>
      </div>
      <div class="tb-group tb-options" data-for="pen" role="group" aria-label="Line">
        <select data-pen-taper aria-label="Taper" title="Thin ends">${TAPER_NAMES.map(([v, l]) => `<option value="${v}">${v === "none" ? "No taper" : l}</option>`).join("")}</select>
        <button type="button" class="stab" data-pen-wobble-on aria-pressed="false" aria-label="Hand-drawn" title="Hand-drawn: the line shakes a little">${ICONS.penWobble}</button>
        <input type="range" class="size" data-pen-wobble min="1" max="100" step="1" aria-label="Hand-drawn strength" title="How much it shakes" hidden>
      </div>
      <div class="tb-group tb-options" data-for="pen" data-own-brush role="group" aria-label="Brush">
        ${BRUSH_SLIDERS.map(([k, label, max]) => `<input type="range" class="size" data-brush="${k}" min="${k === "spacing" ? 5 : 0}" max="${max}" step="1" aria-label="${label}" title="${label}">`).join("")}
        <button type="button" class="stab" data-brush-follow aria-pressed="true" aria-label="Follow the line" title="Turned with the line">${ICONS.route}</button>
      </div>
      <div class="tb-group tb-options" data-for="pen shape path" role="group" aria-label="Symmetry">
        <button type="button" class="stab" data-symmetry data-view-state aria-haspopup="menu" aria-expanded="false" aria-pressed="false" aria-label="Symmetry" title="Draw with symmetry">${ICONS.symmetry}</button>
      </div>
      <div class="tb-group tb-options" data-for="pen" role="group" aria-label="Smooth">
        <button type="button" class="stab" data-stab aria-pressed="false" aria-label="Stabilizer" title="Stabilizer: smooths wobble">${ICONS.waves}</button>
        <input type="range" class="size" data-strength min="1" max="100" step="1" aria-label="Stabilizer strength" title="Stabilizer strength (rope length)" hidden>
      </div>
      <div class="tb-group tb-options" data-for="pen select" data-kind="stroke shape tool" role="group" aria-label="Keep size">
        <button type="button" class="follow" data-kind="stroke tool" data-pen-only data-follow aria-pressed="false" aria-label="Pen follows zoom" title="Pen follows zoom">${ICONS.scaling}</button>
        <button type="button" class="lock" data-kind="shape" data-lock-radius aria-pressed="false" hidden aria-label="Lock corner radius" title="Lock corner radius">${ICONS.squareRoundCorner}</button>
        <button type="button" class="lock" data-kind="stroke tool" data-lock aria-pressed="false" aria-label="Lock pen size" title="Lock pen size">${ICONS.lock}</button>
      </div>
      <div class="tb-group tb-options" data-for="select node" role="group" aria-label="Selection options">
        <button type="button" class="snap" data-kind="any" data-snap aria-pressed="true" aria-label="Snap to other objects" title="Snap to objects">${ICONS.magnet}</button>
        <button type="button" class="snap" data-kind="any" data-box-axis aria-pressed="false" aria-label="Axis-aligned selection box" title="Upright selection box">${ICONS.boxSelect}</button>
      </div>
      <div class="tb-group tb-options" data-for="select node" role="group" aria-label="Select options">
        <button type="button" class="snap" data-kind="tool" data-ignore-fill aria-pressed="false" aria-label="Ignore the object that fills the view" title="Ignore what fills the view">${ICONS.pointerBan}</button>
      </div>
      <div class="tb-group tb-options" data-for="eraser" role="group" aria-label="Size">
        <input type="range" class="size" data-eraser-size min="4" max="128" step="1" aria-label="Eraser size" title="Eraser diameter (screen px)">
        <span class="size-out" data-eraser-out></span>
        <button type="button" class="snap" data-erase-parts aria-pressed="false" aria-label="Erase parts of strokes" title="Erase parts of strokes">${ICONS.scissors}</button>
        <button type="button" class="snap" data-erase-groups aria-pressed="true" aria-label="Erase whole groups" title="Erase whole groups">${ICONS.shapes}</button>
      </div>
      <div class="tb-group tb-options" data-for="reshape" role="radiogroup" aria-label="Reshape by">
        <button type="button" role="radio" data-reshape="push" aria-label="Push" title="Push: drag shapes out of shape">${ICONS.push}</button>
        <button type="button" role="radio" data-reshape="grid" aria-label="Warp grid" title="Warp grid: drag its points over the selection">${ICONS.warpGrid}</button>
        <button type="button" role="radio" data-reshape="perspective" aria-label="Perspective" title="Perspective: drag its corners, sides, vanishing points">${ICONS.perspective}</button>
        <button type="button" role="radio" data-reshape="smudge" aria-label="Smudge" title="Smudge: pull the colours along">${ICONS.smudge}</button>
        <button type="button" role="radio" data-reshape="soften" aria-label="Soften" title="Soften: blur what the brush goes over">${ICONS.droplets}</button>
      </div>
      <div class="tb-group tb-options" data-for="reshape" data-perspective-end role="group" aria-label="Finish">
        <button type="button" data-perspective="apply" aria-label="Apply perspective" title="Apply perspective (Enter)">${ICONS.check}</button>
        <button type="button" data-perspective="cancel" aria-label="Cancel perspective" title="Cancel perspective (Esc)">${ICONS.x}</button>
      </div>
      <div class="tb-group tb-options" data-for="reshape" data-reshape-brush role="group" aria-label="Brush">
        <input type="range" class="size" data-reshape-size min="8" max="400" step="2" aria-label="Brush size" title="Brush size (screen px)">
        <span class="size-out" data-reshape-out></span>
        <input type="range" class="size" data-reshape-strength min="1" max="100" step="1" aria-label="Strength" title="How strongly it works">
      </div>
      <div class="tb-group tb-options" data-for="lasso" role="radiogroup" aria-label="Lasso selects">
        <button type="button" role="radio" data-filter="strokes" title="Lasso selects strokes only">Strokes</button>
        <button type="button" role="radio" data-filter="all" title="Lasso selects strokes and fully enclosed media">All</button>
      </div>
      </div>
    </div>
  `;
  // The Properties bar may be placed outside this root (in a chip's popover, the Properties panel or beside the selection: ui/properties-layout.ts):
  // its controls are found, and its events heard, wherever it is.
  // (the same holds for the bar of the colours of a selection, made just below: `own` lists both)
  const barEl = root.querySelector<HTMLElement>(".toolbar")!;
  const barRow = barEl.querySelector<HTMLElement>(".tb-options-row")!;
  // (its parts that may be shown elsewhere and still work as here: the Properties bar, the tools' rail (a painting's toolbox))
  const own: HTMLElement[] = [barEl, root.querySelector<HTMLElement>(":scope > .rail")!];
  const away = (): HTMLElement[] => own.filter((el) => !root.contains(el));
  function q<E extends Element = Element>(sel: string): E | null {
    return root.querySelector<E>(sel) ?? away().map((el) => el.querySelector<E>(sel)).find((e) => e) ?? null;
  }
  function qa<E extends Element = Element>(sel: string): E[] {
    return [...root.querySelectorAll<E>(sel), ...away().flatMap((el) => [...el.querySelectorAll<E>(sel)])];
  }
  function listen<K extends keyof HTMLElementEventMap>(type: K, fn: (e: HTMLElementEventMap[K]) => void, capture = false): void {
    // commands: (the helper that adds the bar's listeners: each one given, listen(…), says what it runs where it is written)
    root.addEventListener(type, fn, capture);
    // commands: (the same listeners, on the bar's own controls shown elsewhere: listen)
    for (const el of own) el.addEventListener(type, (e) => { if (!root.contains(el)) fn(e); }, capture);
  }
  // Each control's section (ADR 0198), for the ways the bar can be shown (value chips, the Properties panel, beside the selection): a control's
  // own, else its group's.
  // A speech balloon's options and a text in a shape's, after Look: four groups, four chips (they were the Speech balloon panel).
  const balloonBar = mountBalloonBar(q<HTMLElement>('.tb-group[data-for="shape balloon panel path select node"][data-kind]')!, actions.balloon);
  assignSections(barRow, [
    ['[data-bl-group="body"]', "balloon"],
    ['[data-bl-group="tail"]', "tail"],
    ['[data-bl-group="text"]', "shapetext"],
    ['[data-bl-group="link"]', "connector"],
    ["[data-sel-radius-wrap], [data-sel-smooth-wrap], [data-sel-sides-wrap], [data-sel-tips-wrap], [data-sel-inner-wrap]", "shape"],
    ["[data-pin-wrap], [data-on-sheet]", "position"],
    ["[data-crop], [data-uncrop]", "picture"],
    ["[data-flip], [data-unflip]", "flip"],
    ["[data-sheet-size], [data-scale-wrap]", "size"],
    ["[data-auto-layout] > label:has([data-layout-gap]), [data-auto-layout] > label:has([data-layout-pad]), [data-layout-pad-sides], [data-layout-pad-each], [data-layout-link]", "spacing"],
    ["[data-layout-columns-wrap], [data-layout-colsby], [data-layout-tracks], [data-layout-rowh-wrap], [data-layout-sort]", "columns"],
    ["[data-auto-layout]", "layout"],
    ["[data-in-layout]", "inlayout"],
    [".tb-subject", "kind"],
    ["[data-mask-paint]", "mask"],
    ['.tb-group[data-for="pen"][aria-label="Colour"]', "look"],
    ['.tb-group[data-for="shape"]', "shape"],
    ["[data-comic]", "comic"],
    // (Text is as a shape is: Appearance, its colour and outline at once; Text, the font, its size and the outline's width; the paragraph)
    ["[data-text-colour], [data-text-outline]", "look"],
    ["label:has([data-text-outline-w])", "text"],
    ['label:has([data-text-line]), label:has([data-text-track]), [data-text-box], .tb-group[data-kind="text"][role="radiogroup"]', "paragraph"],
    ['.tb-group[data-kind="text"]', "text"],
    ['.tb-group[data-for="shape balloon panel path select node"]', "look"],
    ['.tb-group[data-for="shape balloon panel path"]', "look"],
    ['.tb-group[aria-label="Size"][data-for="pen select"], .tb-group[aria-label="Line"][data-for="pen"], .tb-group[aria-label="Smooth"], .tb-group[aria-label="Keep size"]', "brush"],
    ['.tb-group[data-for="eraser"]', "eraser"],
    ['.tb-group[aria-label="Symmetry"]', "symmetry"],
    ['.tb-group[data-for="reshape"]', "reshape"],
    ["[data-own-brush]", "ownbrush"],
    ['.tb-group[data-for="lasso"]', "lasso"],
  ]);
  // The colours of a selection are a second bar of their own, just under this one (the same bar component, ADR 0128).
  const colourBar = createBar("Colours of the selection", "Colours");
  own.push(colourBar.el);
  colourBar.row.append(q("[data-sel-colours]")!);
  // The Outline options button sits beside the Outline colour: in this bar, after the chips, when several shapes are picked.
  const outlineBtn = q<HTMLElement>("[data-outline-options]")!;
  const outlineHome = outlineBtn.parentElement!;
  barEl.after(colourBar.el);
  // On a phone the colours of the selection share the row of the Properties bar (one row less at the top); wider, they are a bar of their own under it.
  const phoneWidth = window.matchMedia("(max-width: 640px)");
  const placeColours = (): void => {
    const group = q<HTMLElement>("[data-sel-colours]")!;
    const home = phoneWidth.matches ? barRow : colourBar.row;
    if (group.parentElement !== home) home.append(group);
  };
  placeColours();
  // The corner-radius lock, snap and the axis-aligned box are a bar of their own beside the Actions bar. It joins that bar's wrapper (the same parent, so the
  // two line up) in `update`, once the Actions bar exists (it is mounted after this one); its clicks are handled here.
  const pickBar = createBar("Selection options", "Selection");
  const pickGroup = q<HTMLElement>('.tb-group[aria-label="Selection options"]')!;
  pickGroup.prepend(q("[data-lock-radius]")!); // (the lock of the corner radius is one of them: it is about how a shape resizes)
  pickBar.row.append(pickGroup);
  const pq = (sel: string): HTMLElement => pickGroup.querySelector<HTMLElement>(sel)!;
  const input = q<HTMLInputElement>("input[type=file]")!;

  // The Properties bar's commands (ADR 0205): every field, button and chip of it runs one, so the palette, a macro and an outside caller set
  // the same properties. `live` is a step while a field is dragged or typed (not an undo step, not recorded); without it the change is kept.
  const sel = (): string | null => (editor.selection.size ? null : REASON.noSelection);
  const LIVE: OptionSpec = { name: "live", type: "boolean", doc: "a step while dragging: not kept as an undo step" };
  const num = (name: string, doc: string, min?: number, max?: number): OptionSpec => ({ name, type: "number", doc, required: true, ...(min !== undefined ? { min } : {}), ...(max !== undefined ? { max } : {}) });
  const kept = (o: Options): boolean => o["live"] !== true;
  const patchOf = (o: Options, name: string, keys: readonly string[]): Record<string, unknown> | string => {
    const v = o[name];
    if (!v || typeof v !== "object" || Array.isArray(v)) return `"${name}" is a set of named values.`;
    const bad = Object.keys(v).filter((k) => !keys.includes(k));
    return bad.length ? `"${name}" has no ${bad.map((k) => `"${k}"`).join(", ")}; it takes ${keys.join(", ")}.` : (v as Record<string, unknown>);
  };
  const withPatch = (name: string, keys: readonly string[], apply: (patch: never, o: Options) => void) => (o: Options): Result => {
    const p = patchOf(o, name, keys);
    if (typeof p === "string") return { ok: false, error: p };
    apply(p as never, o);
    return { ok: true };
  };
  const TEXT_KEYS = ["decoration", "emphasis", "list", "trim", "assetId", "sizePx", "align", "autoWidth", "color", "gradient", "outline", "lineHeight", "tracking", "kerning", "features", "axes", "paraGap", "indent", "caps", "maxLines", "heightPx", "valign", "card", "pathOpts", "shapeOpts"] as const;
  const TEXT_STYLE_DOC = [
    'what to change, such as {"font": "Caveat", "sizePx": 48, "align": "center"}. font: a family or name (read.fonts; or assetId: its id, null for Inter)', "sizePx: px as seen now", "color: #rrggbb", `gradient: null, or ${PAINT_WORDS}`,
    'outline: null or {"c": "#rrggbb", "w": em}', "align: left, center, right or justify", "valign: top, middle or bottom (with heightPx)", "lineHeight: times the size, 0.5 to 5 (1.3)", "tracking: em between letters, -0.5 to 2 (0)",
    "paraGap: em between paragraphs, 0 to 5 (0.6)", "indent: em, -20 to 20", "caps: upper, lower, title, small or null", 'emphasis: {"k": "bold", "italic" or "underline", "on": true}', "autoWidth: true for one line as wide as its words", "heightPx: px or null",
    "maxLines: a number or null", "trim, kerning: true or false", 'features: ["liga"]', 'axes: {"wght": 600}', 'card: null or {"fill": "#rrggbb", "pad": em, "radius": em}', "list, decoration, pathOpts, shapeOpts: as the text bar sets them",
  ].join("; ");
  const LAYOUT_KEYS = ["flow", "gap", "pad", "align", "justify", "hug", "columns", "cols", "rows", "columnsBy", "rowHeight", "sort"] as const;
  const TOOL_OPTIONS = ["penWidth", "penWobble", "shapeWidth", "sides", "tips", "eraser", "reshapeSize", "reshapeStrength", "brushSpacing", "brushScatter", "brushTurn", "brushVary", "brushFade", "stabilizer"] as const;
  const TOGGLES = ["stabilizer", "eraseParts", "eraseGroups", "alignBox", "ignoreFill", "snap", "followZoom", "lockRadius", "lockWidth", "brushFollow"] as const;
  const setToolOption = (name: (typeof TOOL_OPTIONS)[number], v: number, keep: boolean): void => {
    if (name === "penWidth") {
      editor.penWidthPx = v;
      if (editor.lock) editor.lock = { ...actions.depth(), px: editor.penWidthPx };
      if (editor.tool === "select") actions.setSelectedWidth(editor.penWidthPx, keep); // (the selected strokes follow it)
    } else if (name === "penWobble") editor.penWobble = Math.min(100, Math.round(v));
    else if (name === "shapeWidth") {
      if (v === 0) editor.shapeStroke = null;
      else {
        editor.shapeWidthPx = v;
        if (editor.shapeStroke === null && editor.shapeKind !== "line") editor.shapeStroke = "#1f2329";
      }
    } else if (name === "sides" || name === "tips") {
      if (!(v >= 3 && v <= 24)) return;
      if (name === "sides") editor.shapeSides = Math.round(v);
      else editor.shapeTips = Math.round(v);
    } else if (name === "eraser") editor.eraserPx = v;
    else if (name.startsWith("brush")) { if (editor.ownBrush) editor.ownBrush = { ...editor.ownBrush, set: brushOptions({ ...editor.ownBrush.set, [name.slice(5).toLowerCase()]: v }) }; }
    else if (name === "reshapeSize") editor.reshapePx = Math.min(1000, Math.max(4, v));
    else if (name === "reshapeStrength") editor.reshapeStrength = Math.min(100, Math.max(1, v));
    else editor.stabilizer = { ...editor.stabilizer, strength: v };
    editor.changed();
  };
  // (what the bar changes is the selection's, or the tool's for what it makes next: the bar's own code knows which, so no reason by default)
  const prop = (id: string, title: string, hint: string, options: readonly OptionSpec[], exec: NonNullable<Command["exec"]>, why: () => string | null = () => null): Command => ({ id, group: "Properties", kind: "selection", title, hint, risk: "edit", options, why, exec });
  const setStyle = withPatch("style", TEXT_KEYS, (p, o) => actions.setTextStyle(p as TextLook, kept(o), o["unit"] === "px"));
  /** Lengths as seen now change with the zoom; these do not. */
  const AT_FULL: OptionSpec = { name: "unit", type: "choice", doc: "seen (default: px as the view is zoomed now) or px (of the sheet at 100%, whatever the zoom)", choices: ["seen", "px"] };
  const UNIT: OptionSpec = { name: "unit", type: "choice", doc: "px of its sheet at 100% (default), or percent of the sheet's width and height", choices: ["px", "percent"] };
  /** Two lengths on the sheet, across and down, in percent of it. */
  const inPercent = (o: Options, across: string, down: string): [number, number] => {
    const b = actions.boxOnSheet(), x = Number(o[across]), y = Number(o[down]);
    return o["unit"] === "percent" || !b ? [x, y] : [(x / b.sheet.w) * 100, (y / b.sheet.h) * 100];
  };
  /** Why what is selected has no place (or size: `sized`) of its own on a sheet, as an answer; null when it has. */
  const oneOnSheet = (sized = false): Result | null => {
    const b = actions.boxOnSheet();
    return b && (!sized || b.resizable) ? null : { ok: false, error: b ? "Its width and height cannot be set apart: a stroke, a text and what is turned scale as a whole (item.size)." : "This is for one item that is on a sheet (several: item.size and item.move, with sheet)." };
  };
  const setPaintOf = (o: Options): Result | Promise<Result> | void => {
    let p = o["paint"] ?? null;
    if (typeof p === "object" && p !== null && "style" in p) {
      const here = keepStage(), ids = [...editor.selection], which = o["which"] as "fill" | "stroke";
      if (!ids.length) return { ok: false, error: REASON.noSelection };
      return actions.stylePaint(p).then((got) => here((): Result => {
        if (!got || typeof got === "string") return { ok: false, error: got ?? "That is no saved style." };
        const was = [...editor.selection];
        editor.select(ids);
        actions.paintSelected({ [which]: got.paint }, true, got.link);
        if (was.join() !== ids.join()) editor.select(was);
        return { ok: true };
      }));
    }
    if (typeof p === "object" && p !== null && madeByName(p)) {
      const whole = actions.pattern(p as Record<string, unknown>);
      if (typeof whole === "object" && "error" in whole) return { ok: false, error: whole.error };
      p = whole;
      const stroke = o["which"] === "stroke", on = editsSelection() ? [...editor.selection].map((id) => doc.get(id)) : [];
      if (isTexture(p) && p.src.kind === "asset" && (stroke || (on.length && on.every((x) => x?.kind === "text")))) return { ok: false, error: "A library picture fills shapes only: an outline and a text's letters take a colour, a gradient or an objects fill." };
      if (on.length && on.every((x) => x?.kind === "stroke" || (stroke && x?.kind === "text"))) return { ok: false, error: `${on[0]!.kind === "text" ? "The line round a text's letters" : "A pen stroke"} is one colour (#rrggbb).${on[0]!.kind === "stroke" ? " path.strokeToPath makes it a path, whose outline takes an objects fill." : ""}` };
      if (isTexture(p) && showsItself((id) => doc.get(id), p, [...editor.selection])) return { ok: false, error: "A shape cannot be filled with itself, nor with the sheet it is on or with what is filled with it: choose other objects." };
    } else if (p !== null && !isPaint(p)) return { ok: false, error: "paint is a colour (#rrggbb), a gradient, an objects fill or null for none; a gradient has two stops or more, in order from 0 to 1." };
    return editsSelection() && !editor.selection.size ? { ok: false, error: `${REASON.noSelection} With the Select tool the paint goes on what is selected; a new shape takes its own (item.create's fill and stroke).` } : setPaint(o["which"] as "fill" | "stroke", p as Paint | null, kept(o));
  };
  commands.setProvider("properties", () => [
    prop("tools.set", "Set tool option", "A pen width, a shape's sides or points, the eraser", [{ name: "name", type: "choice", doc: "which option", required: true, choices: TOOL_OPTIONS }, num("value", "its value (px for widths)", 0, 100000), LIVE], (o) => setToolOption(o["name"] as (typeof TOOL_OPTIONS)[number], Number(o["value"]), kept(o)), () => null),
    prop("tools.toggle", "Toggle tool option", "The stabilizer, snapping, erasing parts, a locked width and more", [{ name: "name", type: "choice", doc: "which option", required: true, choices: TOGGLES }], (o) => {
      const n = o["name"] as (typeof TOGGLES)[number];
      if (n === "stabilizer") editor.stabilizer = { ...editor.stabilizer, on: !editor.stabilizer.on };
      else if (n === "lockWidth") editor.lock = editor.lock ? null : { ...actions.depth(), px: editor.penWidthPx }; // (a new size is the new reference)
      else if (n === "brushFollow") { if (editor.ownBrush) editor.ownBrush = { ...editor.ownBrush, set: { ...editor.ownBrush.set, follow: !editor.ownBrush.set.follow } }; }
      else if (n === "eraseGroups") editor.eraseWholeGroups = !editor.eraseWholeGroups;
      else if (n === "ignoreFill") editor.ignoreFilling = !editor.ignoreFilling;
      else editor[n] = !editor[n];
      editor.changed();
    }, () => null),
    prop("comic.saveStyle", "Save page style", "Its shape, panels, gutter and border, in Styles", [], () => actions.comic.saveStyle(), () => (actions.comic.selected() ? null : "Select a comic page.")),
    prop("comic.setOption", "Set page option", "The layout, gutter or margin of the next page, and of the selected one (its chosen gutter alone)", [{ name: "name", type: "choice", doc: "which option", required: true, choices: ["layout", "gutter", "margin"] }, { name: "value", type: "text", doc: "a layout id, or a number in thousandths of the page's shorter side", required: true }], (o) => {
      const name = o["name"] as keyof ComicOptions, raw = o["value"];
      const value = name === "gutter" || name === "margin" ? Number(raw) : String(raw);
      return actions.comic.setOption(name, value) ? { ok: true } : { ok: false, error: `That is not a value for "${name}".` };
    }, () => null),
    prop("tools.setSymmetry", "Set symmetry", "What is drawn is drawn again, turned or mirrored", [{ name: "parts", type: "number", doc: "how many times round, 1 (only mirrored) to 32; 0: off", required: true, min: 0, max: SYMMETRY_MOST }, { name: "mirror", type: "boolean", doc: "each mirrored too (default with 1 part)" }, { name: "x", type: "number", doc: "its middle, in px of the view (default: the middle of the view)" }, { name: "y", type: "number", doc: "the same, down" }], (o) => {
      const parts = Math.round(Number(o["parts"])), mirror = (o["mirror"] as boolean | undefined) ?? parts === 1, was = editor.symmetry;
      if (parts < 1 || (parts === 1 && !mirror)) editor.symmetry = null;
      // (another kind keeps the middle it has, unless one is given)
      else editor.symmetry = { parts, mirror, ...(was && o["x"] === undefined ? { frame: was.frame, at: was.at } : actions.placeOnCanvas(o["x"] as number | undefined, o["y"] as number | undefined)) };
      editor.changed();
      return { ok: true };
    }, () => null),
    prop("tools.choose", "Choose tool kind", "The pen's kind or colour, the shape's kind, what the lasso takes", [{ name: "name", type: "choice", doc: "which choice", required: true, choices: ["penKind", "penTaper", "penColour", "shapeKind", "lassoFilter", "reshape"] }, { name: "value", type: "text", doc: "a pen kind, a colour (#rrggbb), a shape kind, or strokes or all", required: true }], (o) => {
      const v = String(o["value"]);
      if (o["name"] === "penKind") {
        if (!PEN_MENU.some((k) => k.id === v)) return { ok: false, error: `"value" is one of ${PEN_MENU.map((k) => k.id).join(", ")}.` };
        editor.penKind = v as PenKind;
        editor.ownBrush = null;
      } else if (o["name"] === "penTaper") {
        if (!TAPER_NAMES.some(([k]) => k === v)) return { ok: false, error: `"value" is one of ${TAPER_NAMES.map(([k]) => k).join(", ")}.` };
        editor.penTaper = v === "none" ? null : (v as typeof editor.penTaper);
      }
      else if (o["name"] === "penColour") {
        if (!/^#[0-9a-f]{3,8}$/i.test(v)) return { ok: false, error: '"value" is a colour (#rrggbb).' };
        editor.penColor = v;
      } else if (o["name"] === "shapeKind") {
        if (!SHAPE_KINDS.some((k) => k === v)) return { ok: false, error: `"value" is one of ${SHAPE_KINDS.join(", ")}.` };
        editor.shapeKind = v as typeof editor.shapeKind;
        editor.made.clear(); // (another kind: the next shape is being prepared, its options are the tool's: ADR 0198)
        if (editor.tool === "path") editor.setTool("shape");
      } else if (o["name"] === "reshape") {
        if (v !== "push" && v !== "grid" && v !== "perspective" && v !== "smudge" && v !== "soften") return { ok: false, error: '"value" is push, grid, perspective, smudge or soften.' };
        editor.reshapeMode = v;
        editor.reshape = null;
      } else {
        if (v !== "strokes" && v !== "all") return { ok: false, error: '"value" is strokes or all.' };
        editor.lassoFilter = v;
      }
      editor.changed();
      return { ok: true };
    }, () => null),
    prop("text.setStyle", "Set text style", "The font, size, colour, alignment and more of the selected text", [{ name: "style", type: "json", doc: TEXT_STYLE_DOC, required: true }, AT_FULL, LIVE], (o) => {
      const named = (o["style"] as { font?: unknown } | null)?.font;
      if (named === undefined) return setStyle(o);
      // (a font by its name: an AI agent's way; the bar gives its id)
      if (typeof named !== "string") return { ok: false, error: '"font" is a font\'s family or name (read.fonts).' };
      const here = keepStage(); // (the fonts are read first: then on the same canvas)
      return actions.fontNames().then((fonts): Result => here((): Result => {
        const f = fontNamed(fonts, named);
        if (!f) return { ok: false, error: noFont(named, fonts) };
        const { font: _font, ...style } = o["style"] as Record<string, unknown>;
        return setStyle({ ...o, style: { ...style, assetId: f.id } });
      }));
    }),
    ...(["bold", "italic", "underline"] as const).map((k) => prop(`text.${k}`, k[0]!.toUpperCase() + k.slice(1), `Every word of the selected texts, on or off (Ctrl+${k[0]!.toUpperCase()})`, [], () => void textStyle({ emphasis: { k } }), () => sel() ?? (actions.selectedTextStyle() ? null : "Select a text."))),
    prop("item.setPin", "Pin to sheet", "Where it stays when its sheet is resized", [{ name: "h", type: "text", doc: "left, right, both, centre or scale" }, { name: "v", type: "text", doc: "top, bottom, both, centre or scale" }], (o) => actions.setPin({ ...(typeof o["h"] === "string" ? { h: o["h"] } : {}), ...(typeof o["v"] === "string" ? { v: o["v"] } : {}) })),
    prop("item.moveOnSheet", "Place on sheet", "One item or a group, in px or percent", [num("x", "from the left"), num("y", "from the top"), UNIT, LIVE], (o) => { if (actions.boxOnSheet()) return actions.moveOnSheet(...inPercent(o, "x", "y"), kept(o)); const why = actions.placeOnSheet(Number(o["x"]), Number(o["y"]), o["unit"] === "percent"); return why ? { ok: false, error: why } : { ok: true }; }),
    prop("item.resizeOnSheet", "Size on sheet", "Its width and height, in px or percent", [num("w", "width", 0), num("h", "height", 0), UNIT, LIVE], (o) => oneOnSheet(true) ?? actions.resizeOnSheet(...inPercent(o, "w", "h"), kept(o))),
    prop("sheet.setRatio", "Set sheet shape", "Its width over its height (16:9 is 1.778)", [num("ratio", "width over height", 0.01, 100)], (o) => actions.setSheetRatio(Number(o["ratio"]), true), () => sel() ?? (actions.sheetRatio() === null ? "Select a sheet." : null)),
    prop("sheet.turn", "Turn sheet", "Portrait to landscape, or back", [], () => { const now = actions.sheetRatio(); if (now !== null) actions.setSheetRatio(1 / now, true); }, () => sel() ?? (actions.sheetRatio() === null ? "Select a sheet." : null)),
    prop("sheet.toggleScale", "Scale sheet contents", "What is on it grows and shrinks with it, or stays", [], () => actions.setSheetScale(!actions.sheetScale())),
    prop("sheet.saveRatio", "Save this ratio", "Keep the sheet's shape in the list", [], () => actions.saveRatio(), () => sel() ?? (actions.sheetRatio() === null ? "Select a sheet." : null)),
    prop("sheet.manageRatios", "Manage custom ratios", "Rename or remove saved ratios", [], () => actions.manageRatios(), () => null),
    prop("sheet.setLayout", "Set auto layout", "The flow, gaps, padding, alignment and columns of the selected sheet", [{ name: "layout", type: "json", doc: `what to change: ${LAYOUT_KEYS.join(", ")}`, required: true }, LIVE], withPatch("layout", LAYOUT_KEYS, (p, o) => actions.setAutoLayout(p as LayoutPatch, kept(o))), () => sel() ?? (actions.autoLayout() ? null : "Select a sheet with auto layout.")),
    prop("item.setInLayout", "Set layout place", "Its span, its limits, how it fills, or free of the layout", [{ name: "patch", type: "json", doc: "what to change: span, min, max, fill, free", required: true }], withPatch("patch", ["span", "min", "max", "fill", "free"], (p) => actions.setInLayout(p as InLayoutPatch)), () => sel() ?? (actions.inLayout() ? null : "Select something an auto layout places.")),
    prop("layout.applyStyle", "Apply layout style", "A saved layout style on the selected sheet", [{ name: "name", type: "text", doc: "the style's name", required: true }], (o) => {
      const al = actions.autoLayout();
      const st = actions.layoutStyles().find((x) => x.name === o["name"]);
      if (!al || !st) return { ok: false, error: `No layout style "${String(o["name"])}".` };
      actions.setAutoLayout(layoutTimes(st.data, 1 / al.ppu, 1 / al.ppu));
      return { ok: true };
    }, () => sel() ?? (actions.autoLayout() ? null : "Select a sheet with auto layout.")),
    prop("layout.saveStyle", "Save layout style", "Kept in Styles, for any sheet", [], () => { const al = actions.autoLayout(); if (al) actions.saveLayoutStyle(layoutTimes(al.layout, al.ppu, al.ppu)); }, () => sel() ?? (actions.autoLayout() ? null : "Select a sheet with auto layout.")),
    prop("shape.setCorners", "Set corner radius", "One radius, or one for each corner, in px as seen now", [{ name: "radii", type: "json", doc: "a list of numbers: one, or one per corner", required: true }, AT_FULL, LIVE], (o) => {
      const r = o["radii"];
      if (!Array.isArray(r) || !r.length || !r.every((v) => typeof v === "number" && Number.isFinite(v) && v >= 0)) return { ok: false, error: '"radii" is a list of numbers of 0 or more.' };
      if (r.length !== 1 && r.length !== actions.selectedCorners()?.nodes) return { ok: false, error: `Give one radius, or ${actions.selectedCorners()?.nodes ?? "one per corner"}.` };
      actions.cornersSelected(r as number[], kept(o), o["unit"] === "px");
      return { ok: true };
    }),
    prop("shape.set", "Set shape numbers", "A polygon's sides, a star's points and depth, a corner radius", [{ name: "shape", type: "json", doc: "what to change: sides, tips, inner, radiusPx", required: true }, LIVE], withPatch("shape", ["sides", "tips", "inner", "radiusPx"], (p, o) => actions.shapeSelected(p, kept(o)))),
    prop("path.setSmoothing", "Set the smoothing", "How smooth the selected paths' corners are", [num("value", "percent", 0, 100), LIVE], (o) => actions.setSmoothing(Number(o["value"]), kept(o))),
    prop("item.setStroke", "Set line style", "Width, ends, corners, dashes, place on the edge", [
      { name: "width", type: "number", doc: "px of the sheet at 100%, whatever the zoom", min: 0.01, max: 100000 },
      { name: "cap", type: "choice", doc: "its ends: round, butt (cut straight at the end) or square", choices: ["round", "butt", "square"] }, { name: "join", type: "choice", doc: "its corners: round, miter (sharp) or bevel", choices: ["round", "miter", "bevel"] },
      { name: "color", type: "colour", doc: "#rrggbb (left out: as it is; one with no outline gets the canvas's ink, and the answer says so)" }, { name: "dash", type: "json", doc: 'solid, dashed, dotted (dots have round ends), or [dash, gap] in px of the sheet at 100%' }, { name: "align", type: "choice", doc: "where it lies on a closed shape's edge", choices: ["centre", "inside", "outside"] },
    ], (o) => {
      const { width, dash, cap, join, align, color } = o, lengths = Array.isArray(dash) && dash.length === 2 && dash.every((v) => typeof v === "number" && v >= 0 && v <= 1e6) && dash[0] + dash[1] > 0;
      if ([width, dash, cap, join, align, color].every((v) => v === undefined)) return { ok: false, error: "Say what to set: width, color, cap, join, dash or align." };
      if (dash !== undefined && !lengths && !["solid", "dashed", "dotted"].includes(String(dash))) return { ok: false, error: "dash is solid, dashed, dotted, or [dash, gap] in px." };
      const why = actions.strokeSelected({ ...(typeof color === "string" ? { colour: color.toLowerCase() } : {}), ...(typeof width === "number" ? { widthPx: width } : {}), ...(cap ? { cap: cap as CapChoice } : {}), ...(join ? { join: join as JoinChoice } : {}), ...(align ? { align: align as AlignChoice } : {}), ...(lengths ? { dashPx: dash as [number, number] } : dash !== undefined ? { dash: dash as DashChoice } : {}) });
      return why.error ? { ok: false, error: why.error } : { ok: true, ...(why.note ? { note: why.note } : {}) };
    }),
    prop("item.setStrokeWidth", "Set line width", "The selected lines' width, in px as seen now", [num("px", "width", 0, 100000), AT_FULL, LIVE], (o) => actions.setSelectedWidth(Number(o["px"]), kept(o), o["unit"] === "px")),
    prop("paint.set", "Set fill/outline", "A colour, a gradient or an objects fill, on the selection or the next shape", [{ name: "which", type: "choice", doc: "fill or outline", required: true, choices: ["fill", "stroke"] }, { name: "paint", type: "json", doc: `a colour (#rrggbb), null for none, a saved style it then follows ({"style": id}, of a palette {"style": id, "index": which colour from 0}), or ${PAINT_WORDS}` }, LIVE], (o) => {
      const given = o["paint"] ?? null;
      // (saved colours inside a gradient or an objects fill: read first, then the rest on the same canvas and items)
      if (given && typeof given === "object" && !("style" in given) && /"style"\s*:/.test(JSON.stringify(given))) {
        const here = keepStage(), ids = [...editor.selection];
        return actions.withStyles(given).then((paint) => here((): Result | Promise<Result> => {
          if (typeof paint === "string") return { ok: false, error: paint };
          const was = [...editor.selection];
          editor.select(ids);
          const r = setPaintOf({ ...o, paint });
          if (was.join() !== ids.join()) editor.select(was);
          return r ?? { ok: true };
        }));
      }
      return setPaintOf(o);
    }, () => null),
    prop("paint.replace", "Replace selection colour", "Every use of one colour in the selected becomes another", [{ name: "from", type: "json", doc: "the colour (#rrggbb) or paint to replace, as the selection uses it", required: true }, { name: "paint", type: "json", doc: "what it becomes; null for none" }, LIVE], (o) => {
      const from = o["from"] as Paint;
      if (!actions.selectionPaints().items.some((it) => JSON.stringify(it.paint) === JSON.stringify(from))) return { ok: false, error: "The selection does not use that colour." };
      actions.recolourSelected(from, (o["paint"] ?? null) as Paint | null, kept(o));
      return { ok: true };
    }),
    prop("picture.crop", "Crop", "Start cropping the selected picture, or finish", [], () => { const id = [...editor.selection][0]; editor.cropId = editor.cropId ? null : (id ?? null); editor.changed(); }),
    prop("picture.uncrop", "Uncrop", "The whole picture again", [], () => actions.uncrop()),
    prop("item.unflip", "Unflip", "Not mirrored any more", [], () => actions.unflip()),
    prop("canvas.importFiles", "Import files", "Pictures, fonts, notes and more: into the library and onto the canvas", [{ name: "files", type: "json", doc: "the files chosen (in the page); none: the file picker opens" }], async (o) => {
      if (o["files"] === undefined) return void input.click();
      const files = o["files"];
      if (!Array.isArray(files) || !files.every((f) => f instanceof File)) return { ok: false, error: '"files" is a list of files (in the page).' };
      await actions.importFiles(files);
    }, () => null),
    prop("text.importFont", "Add font file", "Import a font and set the text in it", [{ name: "file", type: "json", doc: "the font file chosen (in the page); none: the file picker opens" }], async (o) => {
      if (o["file"] === undefined) return void fontInput.click();
      if (!(o["file"] instanceof File)) return { ok: false, error: '"file" is a font file (in the page).' };
      const hash = await actions.importFont(o["file"]);
      if (hash) pressCommand("text.setStyle", { style: { assetId: hash } });
      askFonts();
    }),
  ]);
  // (the file picker of canvas.importFiles: the files chosen are imported by the same command)
  input.addEventListener("change", () => {
    if (input.files?.length) pressCommand("canvas.importFiles", { files: [...input.files] });
    input.value = "";
  });

  // Continuous pen size: a new size is the new lock reference, like a preset.
  q<HTMLInputElement>("[data-size]")!.addEventListener("input", (e) => {
    pressCommand("tools.set", { name: "penWidth", value: penFromSlider(Number((e.target as HTMLInputElement).value)), live: true }); // (live: the selected strokes follow the slider)
  });

  // On Select the slider also sets the selected strokes' thickness, once on release (one undo step).
  q<HTMLInputElement>("[data-size]")!.addEventListener("change", () => {
    pressCommand("tools.set", { name: "penWidth", value: editor.penWidthPx });
  });

  scrubNumbers(barEl); // (the bar's own: it works wherever the bar is placed)
  // As the Width field of the outline options: the far left is no outline (the width is kept), any other place a width that turns one on.
  q<HTMLInputElement>("[data-shape-width]")!.addEventListener("input", (e) => {
    const v = Number((e.target as HTMLInputElement).value);
    pressCommand("tools.set", { name: "shapeWidth", value: v === 0 ? 0 : penFromSlider(v) });
  });
  q<HTMLButtonElement>("[data-comic-save]")!.addEventListener("click", () => void pressCommand("comic.saveStyle"));
  for (const el of qa<HTMLInputElement | HTMLSelectElement>("[data-comic-opt]")) {
    const name = el.dataset["comicOpt"]!;
    // (a number is per cent here, thousandths of the page's shorter side in the options)
    el.addEventListener("change", () => void pressCommand("comic.setOption", { name, value: el instanceof HTMLInputElement ? String(Math.round(Number(el.value) * 10)) : el.value }));
  }
  q<HTMLInputElement>("[data-sides]")!.addEventListener("input", (e) => void pressCommand("tools.set", { name: "sides", value: Math.round(Number((e.target as HTMLInputElement).value)) }));
  q<HTMLInputElement>("[data-tips]")!.addEventListener("input", (e) => void pressCommand("tools.set", { name: "tips", value: Math.round(Number((e.target as HTMLInputElement).value)) }));

  // The fill and outline chips: the colours the next shape gets (Shape and Path tools), or those of the selected paths.
  const editsSelection = (): boolean => editor.editsSelection;
  const paintNow = (which: "fill" | "stroke"): Paint | null => (editsSelection() ? (actions.selectedPaint()?.[which] ?? null) : which === "fill" ? editor.shapeFill : editor.shapeStroke);
  const setPaint = (which: "fill" | "stroke", value: Paint | null, final: boolean): void => {
    if (editsSelection()) actions.paintSelected({ [which]: value }, final);
    // (what the tool has just made is edited, and its colour is also the tool's for the next one: ADR 0198)
    if (editsSelection() && !(final && editor.editsMade)) return;
    {
      if (which === "fill") editor.shapeFill = value;
      else editor.shapeStroke = value;
      editor.changed();
    }
  };
  /** The saved style the first selected item's fill or outline follows, with how to take the selection off it. */
  const styleOn = (which: "fill" | "stroke"): { name: string; detach(): void } | null => {
    const link = [...editor.selection].map((id) => doc.get(id)?.styles?.[which]).find((l) => l !== undefined), name = link && actions.styleName(link);
    return name ? { name, detach: () => void pressCommand("style.detach", { part: which }) } : null;
  };
  const openPaint = (anchor: HTMLElement, which: "fill" | "stroke"): void => {
    editor.gradientFocus = which; // the handles on the canvas are this paint's
    editor.changed(); // (the hint line says whose gradient they are)
    openPaintPopover(anchor, {
      name: which === "fill" ? "Fill" : "Outline",
      paint: paintNow(which),
      style: editsSelection() ? styleOn(which) : null,
      noneLabel: which === "fill" ? "No fill" : "No outline",
      // a picture or objects fill the picked shapes, objects their outline too (ADR 0154)
      ...(editsSelection() ? { modes: ["none", "solid", "linear", "radial", "angular", ...(which === "fill" ? (["image"] as const) : []), "objects"] as const } : {}),
      onInput: (p) => pressCommand("paint.set", { which, paint: p, live: true }),
      onChange: (p) => pressCommand("paint.set", { which, paint: p }),
      onClose: () => {
        if (editsSelection()) actions.paintSelected({}, true); // drop a preview that was never stored
      },
    });
  };

  // The numbers of the picked shape (a polygon's sides, a star's points and ratio, a corner radius): changed after the shape is drawn.
  const shapeInput = (sel: string, apply: (v: number) => { sides?: number; tips?: number; inner?: number; radiusPx?: number } | null): void => {
    liveNumber(q<HTMLInputElement>(sel)!, (v, final) => {
      const change = apply(v);
      if (change) pressCommand("shape.set", { shape: change, live: !final });
    });
  };
  // (one value, or one for every corner)
  const radiusInput = q<HTMLInputElement>("[data-sel-radius]")!;
  const radiusApply = (final: boolean): void => {
    const parts = radiusInput.value.trim().split(/[\s,]+/).map(Number);
    if (parts.every((v) => Number.isFinite(v) && v >= 0) && (parts.length === 1 || parts.length === actions.selectedCorners()?.nodes)) pressCommand("shape.setCorners", { radii: parts, live: !final });
  };
  radiusInput.addEventListener("input", () => radiusApply(false)); // view-state: (runs shape.setCorners, above)
  radiusInput.addEventListener("change", () => radiusApply(true)); // view-state: (runs shape.setCorners, above)
  // The font list is read from the library when the menu is opened (and after an import); the selected font is always shown.
  const fontSelect = q<HTMLSelectElement>("[data-text-font]")!;
  const fontInput = q<HTMLInputElement>("[data-testid=font-input]")!;
  let fontList: FontChoice[] = [];
  /** The library's fonts have been read once: until then a font not in the list is still being read, not missing. */
  let fontsRead = false;
  let fontHtml = "";
  const paintFonts = (): void => {
    fontSelect.dataset["sample"] = fontSample(actions.selectedTextWords());
    const now = actions.selectedTextStyle()?.assetId ?? "";
    const known = new Set(fontList.map((f) => f.hash));
    const html = [fontOption("", null)]
      .concat(fontList.map((f) => fontOption(f.hash, f.unusable ? { ...f, name: `${f.name} (cannot be read)` } : f, !!f.unusable)))
      .concat(now && !known.has(now) ? [`<option value="${esc(now)}">${fontsRead ? "A font that is not in this library" : "Reading the fonts…"}</option>`] : [])
      .concat(fontsRead ? [] : [`<option value="__reading" disabled>Reading the fonts of the library…</option>`])
      .concat([`<option value="__import">Add font file…</option>`])
      .join("");
    if (html !== fontHtml) {
      fontSelect.innerHTML = fontHtml = html;
      fontSelect.value = now;
      refreshCombobox(fontSelect); // (a list already open shows the fonts read meanwhile: one just added, or all of them at start)
    } else fontSelect.value = now;
  };
  const askedFor = new Set<string>();
  const askFonts = (): void => void actions.fonts().then((l) => {
    fontList = l;
    fontsRead = true;
    askedFor.add("");
    paintFonts();
  });
  // The list is read before the menu opens (a menu already open is not rebuilt under the pointer): the first time a text is shown, when the
  // font it is set in is not in the list yet, and when the pointer comes near.
  const wantFonts = (now: string): void => {
    if (askedFor.has("") && (!now || fontList.some((f) => f.hash === now) || askedFor.has(now))) return;
    askedFor.add(now);
    askFonts();
  };
  fontSelect.addEventListener("pointerenter", askFonts);
  // view-state: (the fonts are asked for when the list opens)
  fontSelect.addEventListener("pointerdown", askFonts);
  fontSelect.addEventListener("focus", askFonts);
  fontSelect.addEventListener("change", () => {
    if (fontSelect.value === "__import") {
      fontSelect.value = actions.selectedTextStyle()?.assetId ?? "";
      pressCommand("text.importFont");
    } else if (fontSelect.value !== "__reading") pressCommand("text.setStyle", { style: { assetId: fontSelect.value || null } });
  });
  // view-state: (the file picker of text.importFont)
  // commands: text.importFont (the file chosen)
  fontInput.addEventListener("change", () => {
    const f = fontInput.files?.[0];
    fontInput.value = "";
    if (f) pressCommand("text.importFont", { file: f });
  });
  const textStyle = (style: TextLook, final = true): boolean => pressCommand("text.setStyle", { style, live: !final });
  liveNumber(q<HTMLInputElement>("[data-text-size]")!, (v, final) => v > 0 && textStyle({ sizePx: v }, final));
  // (these buttons keep the focus where it is, so a text being edited stays open and takes the change)
  // view-state: (keeps the focus in the text)
  for (const b of qa<HTMLElement>("[data-text-align], [data-text-fit]")) b.addEventListener("mousedown", (e) => e.preventDefault());
  for (const b of qa<HTMLElement>("[data-text-align]")) b.addEventListener("click", () => void pressCommand("text.setStyle", { style: { align: b.dataset["textAlign"] } }));
  for (const b of qa<HTMLElement>("[data-text-fit]")) b.addEventListener("click", () => void pressCommand("text.setStyle", { style: { autoWidth: b.dataset["textFit"] === "width" } }));
  // view-state: (opens the colour chooser; what it picks runs text.setStyle)
  q<HTMLElement>("[data-text-colour]")!.addEventListener("click", (e) => {
    const anchor = e.currentTarget as HTMLElement;
    openPaintPopover(anchor, {
      name: "Text colour",
      paint: actions.selectedTextStyle()?.gradient ?? actions.selectedTextStyle()?.color ?? null,
      noneLabel: "No colour",
      // (objects are selected on the canvas, so not while the words are being typed)
      modes: ["solid", "linear", "radial", ...(editor.editsSelection && !document.querySelector(".text-editor") ? (["objects"] as const) : [])],
      onInput: (p) => p !== null && textStyle(typeof p === "string" ? { color: p, gradient: null } : { gradient: p }, false),
      onChange: (p) => p !== null && textStyle(typeof p === "string" ? { color: p, gradient: null } : { gradient: p }),
    });
  });
  // The line round the letters: its colour here, its width beside it (px at this zoom, kept as a share of the size).
  const outlineWidthEm = (px: number): number => {
    const size = actions.selectedTextStyle()?.sizePx;
    return size ? px / size : 0.05;
  };
  // view-state: (opens the colour chooser; what it picks runs text.setStyle)
  q<HTMLElement>("[data-text-outline]")!.addEventListener("click", (e) => {
    const t = actions.selectedTextStyle();
    openPaintPopover(e.currentTarget as HTMLElement, {
      name: "Text outline",
      paint: t?.outline?.c ?? null,
      noneLabel: "No outline",
      modes: ["none", "solid"],
      onInput: (p) => textStyle({ outline: typeof p === "string" ? { c: p, w: actions.selectedTextStyle()?.outline?.w ?? 0.05 } : null }, false),
      onChange: (p) => textStyle({ outline: typeof p === "string" ? { c: p, w: actions.selectedTextStyle()?.outline?.w ?? 0.05 } : null }),
    });
  });
  liveNumber(q<HTMLInputElement>("[data-text-outline-w]")!, (v, final) => {
    const t = actions.selectedTextStyle();
    textStyle({ outline: v > 0 ? { c: t?.outline?.c ?? t?.color ?? "#000000", w: outlineWidthEm(v) } : null }, final);
  });
  // view-state: (opens the font options; what they change runs text.setStyle)
  q<HTMLElement>("[data-text-font-options]")!.addEventListener("click", (e) => {
    const t = actions.selectedTextStyle();
    if (!t) return;
    const font = fontFor(t.assetId ?? undefined);
    const have = new Set(font.features());
    const offered = [...have].filter((tag) => FONT_FEATURES[tag] || /^ss(0[1-9]|1\d|20)$/.test(tag) || /^cv\d\d$/.test(tag));
    openFontOptionsPopover(e.currentTarget as HTMLElement, {
      decoration: t.decoration, caps: t.caps, list: t.list, paraGap: t.paraGap, indent: t.indent, maxLines: t.maxLines, trim: t.trim,
      family: font.names.family,
      style: font.names.style,
      kerning: t.kerning,
      features: offered.map((tag) => ({ tag, label: FONT_FEATURES[tag] ?? (tag.startsWith("ss") ? `Stylistic set ${Number(tag.slice(2))}` : `Character variant ${Number(tag.slice(2))}`), on: t.features.includes(tag) })),
      axes: font.axes.map((a) => ({ ...a, value: t.axes?.[a.tag] ?? a.def })),
      onChange: (patch, final) => textStyle({ ...patch, ...(patch.axes && Object.keys(patch.axes).length === 0 ? { axes: null } : {}) }, final),
    });
  });
  // view-state: (opens the text box options; what they change runs text.setStyle)
  q<HTMLElement>("[data-text-box]")!.addEventListener("click", (e) => {
    const t = actions.selectedTextStyle();
    if (!t) return;
    openTextBoxPopover(e.currentTarget as HTMLElement, {
      heightPx: t.heightPx, valign: t.valign, card: t.card, pathOpts: t.pathOpts, shapeOpts: t.shapeOpts,
      onChange: (patch, final) => textStyle(patch, final),
    });
  });
  liveNumber(q<HTMLInputElement>("[data-text-line]")!, (v, final) => textStyle({ lineHeight: v }, final));
  liveNumber(q<HTMLInputElement>("[data-text-track]")!, (v, final) => textStyle({ tracking: v / 100 }, final));
  q<HTMLSelectElement>("[data-pin-h]")!.addEventListener("change", (e) => void pressCommand("item.setPin", { h: (e.target as HTMLSelectElement).value }));
  q<HTMLSelectElement>("[data-pin-v]")!.addEventListener("change", (e) => void pressCommand("item.setPin", { v: (e.target as HTMLSelectElement).value }));
  q<HTMLInputElement>("[data-scale-by]")!.addEventListener("change", (e) => {
    const f = e.target as HTMLInputElement, percent = Number(f.value);
    f.value = "100";
    if (percent > 0 && percent !== 100) pressCommand("item.scale", { percent });
  });
  const sheetField = (sel: string): HTMLInputElement => q<HTMLInputElement>(sel)!;
  const onSheet = (sel: string): HTMLInputElement => q<HTMLInputElement>(sel)!;
  for (const f of ["[data-on-x]", "[data-on-y]"]) liveNumber(onSheet(f), (_v, final) => pressCommand("item.moveOnSheet", { x: Number(onSheet("[data-on-x]").value), y: Number(onSheet("[data-on-y]").value), unit: "percent", live: !final }));
  for (const f of ["[data-on-w]", "[data-on-h]"]) liveNumber(onSheet(f), (_v, final) => pressCommand("item.resizeOnSheet", { w: Number(onSheet("[data-on-w]").value), h: Number(onSheet("[data-on-h]").value), unit: "percent", live: !final }));
  // The shape of a sheet: typed (16:9, A4 portrait …), picked from the shapes, or turned on its side. Anything else keeps what it was.
  const ratioField = sheetField("[data-sheet-ratio]");
  const showRatio = (): void => {
    const r = actions.sheetRatio();
    if (r !== null && document.activeElement !== ratioField) ratioField.value = formatRatio(r);
  };
  const commitRatio = (): void => {
    const r = parseRatio(ratioField.value);
    ratioField.toggleAttribute("aria-invalid", r === null);
    if (r === null) {
      editor.message = `“${ratioField.value}” is not a shape. Try 16:9, 3/2, 1.5, A4 or square.`;
      editor.changed();
      ratioField.value = formatRatio(actions.sheetRatio() ?? 1);
      ratioField.removeAttribute("aria-invalid");
      return;
    }
    pressCommand("sheet.setRatio", { ratio: r });
    ratioField.value = formatRatio(actions.sheetRatio() ?? r);
  };
  ratioField.addEventListener("change", commitRatio); // view-state: (commitRatio runs sheet.setRatio)
  ratioField.addEventListener("keydown", (e) => {
    if (e.key === "Enter") ratioField.blur();
    else if (e.key === "Escape") {
      ratioField.value = formatRatio(actions.sheetRatio() ?? 1);
      ratioField.blur();
      e.stopPropagation();
    }
  });
  // The custom ratios lead the list, with saving one and managing them; the built-in ones follow as they are.
  const customGroup = q<HTMLOptGroupElement>("[data-custom-ratios]")!;
  const showCustom = (): void => {
    const list = actions.customRatios();
    const html = `${list.map((c) => `<option value="c:${c.ratio}">${esc(c.name)} ${esc(formatRatio(c.ratio))}</option>`).join("")}<option value="save">Save this ratio…</option>${list.length ? `<option value="manage">Manage custom ratios…</option>` : ""}`;
    if (customGroup.dataset["html"] !== html) {
      customGroup.dataset["html"] = html;
      customGroup.innerHTML = html;
    }
  };
  sheetField("[data-sheet-preset]").addEventListener("change", (e) => {
    const sel = e.target as HTMLSelectElement;
    const pick = sel.value;
    sel.value = "";
    if (pick === "save") return void pressCommand("sheet.saveRatio");
    if (pick === "manage") return void pressCommand("sheet.manageRatios");
    // (a custom ratio is given as it was saved, upright or on its side)
    if (pick.startsWith("c:")) return void pressCommand("sheet.setRatio", { ratio: Number(pick.slice(2)) });
    const r = Number(pick);
    const now = actions.sheetRatio();
    if (r > 0 && now !== null) pressCommand("sheet.setRatio", { ratio: now < 1 ? 1 / r : r }); // (a sheet on its side stays on its side)
  });
  q<HTMLSelectElement>("[data-sheet-mode]")!.addEventListener("change", (e) => void pressCommand("sheet.setMode", { mode: (e.target as HTMLSelectElement).value }));
  q<HTMLElement>("[data-sheet-turn]")!.addEventListener("click", () => void pressCommand("sheet.turn"));
  q<HTMLElement>("[data-sheet-scale]")!.addEventListener("click", () => void pressCommand("sheet.toggleScale"));
  // Auto layout (ADR 0186): the flow, the gap and padding (typed in px as seen now, kept in the sheet's units), the alignment, hugging, columns.
  const layoutEl = <T extends HTMLElement>(sel: string): T => q<T>(`[data-auto-layout] ${sel}`)!;
  const toUnits = (px: number): number => { const al = actions.autoLayout(); return al && al.ppu > 0 && al.ppu < Infinity ? px / al.ppu : NaN; }; // (a gap may be less than nothing: the items overlap)
  const setLayout = (layout: LayoutPatch, final = true): boolean => pressCommand("sheet.setLayout", { layout, live: !final });
  // commands: (setLayout runs sheet.setLayout)
  for (const b of qa<HTMLElement>("[data-layout-flow]")) b.addEventListener("click", () => void setLayout({ flow: b.dataset["layoutFlow"] as SheetLayout["flow"] }));
  const linked = (k: "gap" | "pad"): boolean => layoutEl<HTMLElement>(`[data-layout-link="${k}"]`).getAttribute("aria-pressed") === "true";
  for (const i of [0, 1] as const) liveNumber(layoutEl(`[data-layout-gap="${i}"]`), (v, final) => { const al = actions.autoLayout(), u = toUnits(v); if (al && Number.isFinite(u)) setLayout({ gap: linked("gap") ? [u, u] : i === 0 ? [u, al.layout.gap[1]] : [al.layout.gap[0], u] }, final); });
  const PAD: Record<string, number[]> = { t: [0], r: [1], b: [2], l: [3], h: [1, 3], v: [0, 2] };
  for (const [k, at] of Object.entries(PAD)) liveNumber(layoutEl(`[data-layout-pad="${k}"]`), (v, final) => {
    const al = actions.autoLayout(), u = toUnits(v);
    if (!al || !Number.isFinite(u)) return;
    const pad = [...al.layout.pad] as [number, number, number, number];
    for (const i of linked("pad") ? [0, 1, 2, 3] : at) pad[i] = Math.max(0, u);
    setLayout({ pad }, final);
  });
  // commands: (setLayout runs sheet.setLayout) — a pair made the same (the first field's value), then kept the same while it is on
  for (const b of qa<HTMLElement>("[data-layout-link]")) b.addEventListener("click", () => {
    const on = b.getAttribute("aria-pressed") !== "true";
    b.setAttribute("aria-pressed", String(on));
    const al = actions.autoLayout();
    if (!on || !al) return void editor.changed();
    const l = al.layout;
    if (b.dataset["layoutLink"] === "gap") return void setLayout({ gap: [l.gap[0], l.gap[0]] });
    const p = layoutEl<HTMLElement>("[data-layout-pad-each]").getAttribute("aria-pressed") === "true" ? l.pad[0] : l.pad[3];
    setLayout({ pad: [p, p, p, p] });
  });
  // view-state: (shows a field for each side, or one for all)
  layoutEl<HTMLElement>("[data-layout-pad-each]").addEventListener("click", (e) => {
    const b = e.currentTarget as HTMLElement;
    b.setAttribute("aria-pressed", String(b.getAttribute("aria-pressed") !== "true"));
    editor.changed(); // (the bar is drawn again: the fields of each side show or go)
  });
  // commands: (setLayout runs sheet.setLayout)
  layoutEl<HTMLSelectElement>("[data-layout-align]").addEventListener("change", (e) => void setLayout({ align: (e.target as HTMLSelectElement).value as SheetLayout["align"] }));
  // commands: (setLayout runs sheet.setLayout)
  layoutEl<HTMLSelectElement>("[data-layout-justify]").addEventListener("change", (e) => void setLayout({ justify: (e.target as HTMLSelectElement).value as SheetLayout["justify"] }));
  layoutEl<HTMLSelectElement>("[data-layout-size]").addEventListener("change", (e) => {
    const v = (e.target as HTMLSelectElement).value;
    pressCommand("sheet.setLayout", { layout: { hug: v === "fit" ? [true, true] : v === "w" ? [false, true] : v === "h" ? [true, false] : [false, false] } });
  });
  layoutEl<HTMLElement>("[data-layout-overflow]").addEventListener("click", () => {
    const al = actions.autoLayout();
    if (al) pressCommand("sheet.setLayout", { layout: { hug: [al.layout.hug[0] || al.overflow[0], al.layout.hug[1] || al.overflow[1]] } });
  });
  liveNumber(layoutEl("[data-layout-columns]"), (v, final) => { if (final) setLayout(Number.isFinite(v) && v >= 1 ? { columns: Math.round(v) } : { columns: undefined, cols: undefined }); }, Number, true);
  layoutEl<HTMLSelectElement>("[data-layout-colsby]").addEventListener("change", (e) => void pressCommand("sheet.setLayout", { layout: { columnsBy: (e.target as HTMLSelectElement).value } }));
  liveNumber(layoutEl("[data-layout-rowh]"), (v, final) => { const u = toUnits(v); if (Number.isFinite(u) && u > 0) setLayout({ rowHeight: u }, final); });
  layoutEl<HTMLSelectElement>("[data-layout-sort]").addEventListener("change", (e) => { const v = (e.target as HTMLSelectElement).value; pressCommand("sheet.setLayout", { layout: { sort: v || undefined } }); });
  // view-state: (opens the tracks editor; what it changes runs sheet.setLayout)
  layoutEl<HTMLElement>("[data-layout-tracks]").addEventListener("click", (e) => {
    const al = actions.autoLayout();
    if (!al) return;
    const n = al.layout.cols?.length || al.layout.columns || al.columns;
    openTracksPopover(e.currentTarget as HTMLElement, {
      cols: al.layout.cols ?? Array.from({ length: Math.max(1, n) }, () => ({ size: "hug" as const })),
      rows: al.layout.rows ?? [],
      ppu: al.ppu,
      onChange: (cols, rows, final) => setLayout({ cols, columns: cols.length, ...(rows.length ? { rows } : { rows: undefined }) }, final),
    });
  });
  // Layout styles (ADR 0193): kept in px as seen when saved, given in px as seen now, as the numbers of the bar are.
  // view-state: (opens the menu of layout styles; its rows are commands)
  layoutEl<HTMLElement>("[data-layout-styles]").addEventListener("click", (e) => {
    const al = actions.autoLayout();
    if (!al || !(al.ppu > 0 && al.ppu < Infinity)) return;
    const saved = actions.layoutStyles();
    openMoreMenu(e.currentTarget as HTMLElement, [
      ...saved.map((st): MenuItem => ({ label: st.name, hint: st.summary, icon: ICONS.layoutStyles, command: "layout.applyStyle", run: () => void pressCommand("layout.applyStyle", { name: st.name }) })),
      ...(saved.length ? [] : [{ label: "No layout styles", hint: "Save this one with the row below", icon: ICONS.layoutStyles, disabled: true, command: "layout.applyStyle", run: () => undefined } satisfies MenuItem]),
      { label: "Save layout style", hint: "Kept in Styles, for any sheet", icon: ICONS.save, sep: true, command: "layout.saveStyle", run: () => void pressCommand("layout.saveStyle") },
    ], "Layout styles");
  });
  for (const i of [0, 1] as const) liveNumber(q<HTMLInputElement>(`[data-in-span="${i}"]`)!, (v, final) => {
    const il = actions.inLayout();
    if (!final || !il || !(v >= 1)) return;
    pressCommand("item.setInLayout", { patch: { span: i === 0 ? [Math.round(v), il.span[1]] : [il.span[0], Math.round(v)] } });
  });
  for (const k of ["min", "max"] as const) for (const i of [0, 1] as const) liveNumber(q<HTMLInputElement>(`[data-in-${k}="${i}"]`)!, (v, final) => {
    const il = actions.inLayout();
    if (!final || !il || !(v >= 0)) return;
    const pair = [...il[k]] as [number, number];
    pair[i] = Math.min(100, v) / 100;
    pressCommand("item.setInLayout", { patch: { [k]: pair } });
  });
  q<HTMLSelectElement>("[data-in-fill]")!.addEventListener("change", (e) => void pressCommand("item.setInLayout", { patch: { fill: (e.target as HTMLSelectElement).value } }));
  q<HTMLElement>("[data-in-free]")!.addEventListener("click", () => { const il = actions.inLayout(); if (il) pressCommand("item.setInLayout", { patch: { free: !il.free } }); });
  q<HTMLElement>("[data-crop]")!.addEventListener("click", () => void pressCommand("picture.crop"));
  q<HTMLElement>("[data-uncrop]")!.addEventListener("click", () => void pressCommand("picture.uncrop"));
  for (const b of qa<HTMLElement>("[data-flip]")) b.addEventListener("click", () => void pressCommand(b.dataset["flip"] === "y" ? "edit.flipV" : "edit.flipH"));
  q<HTMLElement>("[data-unflip]")!.addEventListener("click", () => void pressCommand("item.unflip"));
  shapeInput("[data-sel-sides]", (v) => (v >= 3 && v <= 24 ? { sides: Math.round(v) } : null));
  shapeInput("[data-sel-tips]", (v) => (v >= 3 && v <= 24 ? { tips: Math.round(v) } : null));
  liveNumber(q<HTMLInputElement>("[data-sel-smooth]")!, (v, final) => v >= 0 && v <= 100 && pressCommand("path.setSmoothing", { value: v, live: !final }));
  shapeInput("[data-sel-inner]", (v) => (v >= 5 && v <= 95 ? { inner: v / 100 } : null));

  // Drag a number's field to change it, live (one undo step when released): the quick way to a radius, a count, a ratio. Each runs the field's own command.
  const scrubs: Record<string, { to(start: number, dx: number): number; apply(v: number, final: boolean): void }> = {
    radius: { to: (v, dx) => Math.max(0, v + dx), apply: (v, f) => void pressCommand("shape.setCorners", { radii: [v], live: !f }) },
    smooth: { to: (v, dx) => Math.max(0, Math.min(100, Math.round(v + dx / 2))), apply: (v, f) => void pressCommand("path.setSmoothing", { value: v, live: !f }) },
    sides: { to: (v, dx) => Math.max(3, Math.min(24, Math.round(v + dx / 12))), apply: (v, f) => void pressCommand("shape.set", { shape: { sides: v }, live: !f }) },
    tips: { to: (v, dx) => Math.max(3, Math.min(24, Math.round(v + dx / 12))), apply: (v, f) => void pressCommand("shape.set", { shape: { tips: v }, live: !f }) },
    inner: { to: (v, dx) => Math.max(5, Math.min(95, Math.round(v + dx / 2))), apply: (v, f) => void pressCommand("shape.set", { shape: { inner: v / 100 }, live: !f }) },
  };
  let scrub: { label: HTMLElement; input: HTMLInputElement; key: string; start: number; x: number; moved: boolean; last: number; steps: ReturnType<typeof stepper> } | null = null;
  listen("pointerdown", (e) => {
    finishScrub();
    const label = (e.target as HTMLElement).closest<HTMLElement>("[data-scrub]");
    if (!label || e.button !== 0 || (e.target as HTMLElement).tagName !== "INPUT") return; // (the field scrubs, under a finger too; its name is only a label, so a bar that scrolls sideways scrolls from it)
    const input = label.querySelector<HTMLInputElement>("input")!;
    if ((e.target as HTMLElement).tagName === "INPUT" && document.activeElement === input) return; // (being typed in)
    const key = label.dataset["scrub"]!;
    const sc = { label, input, key, start: parseFloat(input.value) || 0, x: e.clientX, moved: false, last: NaN } as NonNullable<typeof scrub>;
    // (one step a frame toward the pointer's value: a fast swipe counts through every value, never skipping one)
    sc.steps = stepper((v) => {
      sc.last = v;
      sc.input.value = String(Math.round(v * 100) / 100);
      scrubs[key]!.apply(v, false);
    });
    scrub = sc;
    label.setPointerCapture(e.pointerId);
    e.preventDefault();
  });
  listen("pointermove", (e) => {
    if (!scrub) return;
    const dx = e.clientX - scrub.x;
    if (!scrub.moved && Math.abs(dx) < 3) return;
    scrub.moved = true;
    document.documentElement.dataset["scrubbing"] = ""; // (the chips stay under the pointer until it is let go: scrubbing())
    scrub.steps.to(scrub.start, scrubs[scrub.key]!.to(scrub.start, dx), 1);
  });
  const endScrub = (e: PointerEvent, cancelled: boolean): void => {
    const sc = scrub;
    scrub = null;
    if (!sc) return;
    if (sc.label.hasPointerCapture(e.pointerId)) sc.label.releasePointerCapture(e.pointerId);
    if (sc.moved && !cancelled) {
      // (lands where the pointer is, then the one stored change)
      sc.steps.finish((v) => {
        delete document.documentElement.dataset["scrubbing"];
        if (Number.isNaN(v)) v = sc.last;
        if (Number.isNaN(v)) { editor.preview = { kind: "none" }; editor.changed(); } else scrubs[sc.key]!.apply(v, true);
      });
      return;
    }
    sc.steps.stop();
    delete document.documentElement.dataset["scrubbing"];
    if (!sc.moved) {
      sc.input.focus(); // a plain click goes to the field
      sc.input.select();
      return;
    }
    if (cancelled || Number.isNaN(sc.last)) {
      editor.preview = { kind: "none" };
      editor.changed();
    } else scrubs[sc.key]!.apply(sc.last, true);
  };
  // (the click that ends a drag on a name would focus its field: not after a drag)
  let dragged = false;
  listen("click", (e) => {
    if (dragged && (e.target as HTMLElement).closest("[data-scrub]") && (e.target as HTMLElement).tagName !== "INPUT") e.preventDefault();
    dragged = false;
  }, true);
  listen("pointerup", (e) => {
    dragged = scrub?.moved ?? false;
    endScrub(e, false);
  });
  listen("pointercancel", (e) => endScrub(e, true));

  /** The tool whose kinds were closed by pressing its own button (until the tool changes). */
  let flyShut: "shape" | "pen" | null = null;
  let colourEditing = false;
  // The first colours of the selection have a chip each; the others are one button, "+N", that opens them as a list (so the row stays short, and none is lost).
  const SEL_CHIPS = 7;
  const chipPaint = (p: Paint): string => (typeof p === "string" ? `linear-gradient(${swatchBackground(p)}, ${swatchBackground(p)})` : paintCss(p));
  const paintName = (p: Paint): string => (typeof p === "string" ? p.toUpperCase() : isTexture(p) ? (p.src.kind === "asset" ? "Picture" : "Objects") : "Gradient");
  const usage = (it: { fills: number; strokes: number }): string =>
    [it.fills ? `${it.fills} ${it.fills === 1 ? "fill" : "fills"}` : "", it.strokes ? `${it.strokes} ${it.strokes === 1 ? "outline" : "outlines"}` : ""].filter(Boolean).join(" and ");
  // Change a colour everywhere the picked shapes use it: the paint chooser, shown on the colour's chip.
  const editColour = (anchor: HTMLElement, index: number): void => {
    const item = actions.selectionPaints().items[index];
    if (!item) return;
    let current: Paint = item.paint;
    colourEditing = true;
    openPaintPopover(anchor, {
      name: "Selection colour",
      paint: item.paint,
      noneLabel: "No colour",
      // a pen stroke has one flat colour: no gradient to offer when strokes are all that is picked
      ...([...editor.selection].every((id) => doc.get(id)?.kind === "stroke") ? { modes: ["solid"] as const } : {}),
      onInput: (p) => pressCommand("paint.replace", { from: current, paint: p, live: true }),
      onChange: (p) => {
        pressCommand("paint.replace", { from: current, paint: p });
        if (p !== null) current = p;
      },
      onClose: () => {
        colourEditing = false;
        editor.preview = { kind: "none" };
        editor.changed();
      },
    });
  };
  // Pointing at a colour lights up the shapes that use it.
  const light = (e: Event): void => {
    const b = (e.target as HTMLElement).closest<HTMLElement>("[data-sel-colour]");
    editor.highlight = b ? new Set(actions.selectionPaints().items[Number(b.dataset["selColour"])]?.ids ?? []) : null;
    editor.changed();
  };
  listen("pointerover", (e) => { if ((e.target as HTMLElement).closest("[data-sel-colour]")) light(e); });
  listen("pointerout", (e) => { if ((e.target as HTMLElement).closest("[data-sel-colour]") && editor.highlight) { editor.highlight = null; editor.changed(); } });
  listen("focusin", (e) => { if ((e.target as HTMLElement).closest("[data-sel-colour]")) light(e); });
  listen("focusout", () => { if (editor.highlight) { editor.highlight = null; editor.changed(); } });
  const openOutline = (anchor: HTMLElement): void => {
    const sel = editsSelection() ? actions.selectedOutline() : null;
    if (editsSelection() && !sel) return;
    openOutlinePopover(anchor, {
      widthPx: sel ? sel.widthPx : editor.shapeStroke === null && editor.shapeKind !== "line" ? 0 : editor.shapeWidthPx,
      join: sel ? sel.join : (editor.shapeJoin ?? "miter"),
      cap: sel ? sel.cap : editor.shapeCap,
      align: sel ? sel.align : editor.shapeAlign,
      dash: sel ? sel.dash : editor.shapeDash,
      dashNumbers: sel ? actions.selectedDashNumbers() ?? { len: 3, gap: 2, offset: 0 } : null,
      onDashNumbers: (n) => actions.setDashNumbers(n),
      miterAngle: sel ? actions.selectedMiterAngle() : null,
      onMiterAngle: (deg) => actions.setMiterAngle(deg),
      arrows: sel ? actions.selectedArrows() : null,
      onArrows: (patch) => actions.setArrows(patch),
      closed: sel ? sel.closed : editor.tool === "shape" && editor.shapeKind !== "line",
      onWidth: (px, final) => {
        if (sel) actions.setSelectedWidth(px, final);
        else {
          // 0 is no outline for the next shape (the width is kept for when it is turned on); a width turns one on
          if (px === 0) editor.shapeStroke = null;
          else {
            editor.shapeWidthPx = px;
            if (editor.shapeStroke === null && editor.shapeKind !== "line") editor.shapeStroke = "#1f2329";
          }
          editor.changed();
        }
      },
      onStyle: (patch) => {
        if (sel) pressCommand("item.setStroke", patch);
        else {
          if (patch.join) editor.shapeJoin = patch.join;
          if (patch.cap) editor.shapeCap = patch.cap;
          if (patch.align) editor.shapeAlign = patch.align;
          if (patch.dash) {
            editor.shapeDash = patch.dash;
            if (patch.dash === "dotted") editor.shapeCap = "round"; // (a dot needs round ends)
          }
          editor.changed();
        }
      },
    });
  };

  for (const [k] of BRUSH_SLIDERS) q<HTMLInputElement>(`[data-brush="${k}"]`)!.addEventListener("input", (e) => void pressCommand("tools.set", { name: `brush${k[0]!.toUpperCase()}${k.slice(1)}`, value: Number((e.target as HTMLInputElement).value) }));
  for (const [sel, name] of [["[data-reshape-size]", "reshapeSize"], ["[data-reshape-strength]", "reshapeStrength"]] as const) q<HTMLInputElement>(sel)!.addEventListener("input", (e) => void pressCommand("tools.set", { name, value: Number((e.target as HTMLInputElement).value) }));
  q<HTMLInputElement>("[data-eraser-size]")!.addEventListener("input", (e) => void pressCommand("tools.set", { name: "eraser", value: Number((e.target as HTMLInputElement).value) }));
  q<HTMLSelectElement>("[data-pen-taper]")!.addEventListener("change", (e) => void pressCommand("tools.choose", { name: "penTaper", value: (e.target as HTMLSelectElement).value }));
  q<HTMLElement>("[data-pen-wobble-on]")!.addEventListener("click", () => void pressCommand("tools.set", { name: "penWobble", value: editor.penWobble ? 0 : 30 }));
  q<HTMLInputElement>("[data-pen-wobble]")!.addEventListener("input", (e) => void pressCommand("tools.set", { name: "penWobble", value: Number((e.target as HTMLInputElement).value) }));
  q<HTMLInputElement>("[data-strength]")!.addEventListener("input", (e) => void pressCommand("tools.set", { name: "stabilizer", value: Number((e.target as HTMLInputElement).value) }));

  /** Where what a control opens stands, when the control is pressed from elsewhere (its section's buttons shown by the selection): `press`. */
  let pressAnchor: HTMLElement | null = null;
  const onClick = (e: Event): void => {
    const b = (e.target as HTMLElement).closest("button");
    if (!b) return;
    const d = b.dataset;
    // (each choice runs a command, ADR 0205; what only opens a chooser or picks the kind the bar shows is the bar's own)
    if (d["subject"]) {
      editor.subject = d["subject"]; // view-state: (which kind of the selection the bar shows)
      editor.changed();
    } else if (d["maskInk"]) {
      pressCommand(d["maskInk"] === "show" ? "mask.paintWhite" : d["maskInk"] === "hide" ? "mask.paintBlack" : "mask.paintDone");
    } else if (d["penKind"]) {
      pressCommand("tools.choose", { name: "penKind", value: d["penKind"] });
    } else if (d["scaleTool"] !== undefined) {
      pressCommand(editor.scaling ? "tool.select" : "tool.scale");
    } else if (d["tool"]) {
      // the button of a tool with kinds (Shape, Pen), pressed while it is the tool, closes its kinds; pressed again, opens them
      const t = d["tool"] as Tool;
      const fam = t === "shape" ? "shape" : t === "pen" ? "pen" : null;
      const same = fam !== null && !!b.closest(".rail") && (fam === "shape" ? editor.tool === "shape" || editor.tool === "path" : editor.tool === "pen");
      flyShut = same ? (flyShut === fam ? null : fam) : null;
      pressCommand(TOOL_COMMAND[t]);
      editor.changed();
    } else if (d["color"]) {
      pressCommand("tools.choose", { name: "penColour", value: d["color"] });
    } else if (d["shapeKind"]) {
      pressCommand("tools.choose", { name: "shapeKind", value: d["shapeKind"] });
    } else if (d["selColour"] !== undefined) {
      editColour(pressAnchor ?? b, Number(d["selColour"]));
    } else if (d["selMore"] !== undefined) {
      // the colours past the chips, as a list: each opens the paint chooser, on this button (what it picks is a command)
      const rest = actions.selectionPaints().items.slice(SEL_CHIPS);
      openMoreMenu(b, rest.map((it, j): MenuItem => ({ label: paintName(it.paint), hint: usage(it), icon: `<span class="menu-swatch" style="--paint:${chipPaint(it.paint)}"></span>`, aria: `${paintName(it.paint)}, used by ${usage(it)}: change it`, command: "paint.replace", run: () => editColour(b, SEL_CHIPS + j) })), "More colours of the selection", { compact: true });
    } else if (d["outlineOptions"] !== undefined) {
      openOutline(pressAnchor ?? b);
    } else if (d["paint"]) {
      openPaint(pressAnchor ?? b, d["paint"] as "fill" | "stroke");
    } else if (d["colourOpen"] !== undefined) {
      openColourPopover(b, {
        name: "Pen colour",
        value: editor.penColor,
        onInput: (hex) => void pressCommand("tools.choose", { name: "penColour", value: hex }),
        onChange: () => editor.changed(), // the recent colours changed
      });
    } else if (d["width"]) {
      pressCommand("tools.set", { name: "penWidth", value: Number(d["width"]) });
    } else if (d["stab"] !== undefined) {
      pressCommand("tools.toggle", { name: "stabilizer" });
    } else if (d["bookmarks"] !== undefined) {
      pressCommand("panel.bookmarks");
    } else if (d["styles"] !== undefined) {
      pressCommand("panel.styles");
    } else if (d["tags"] !== undefined) {
      pressCommand("panel.tags");
    } else if (d["layers"] !== undefined) {
      pressCommand("panel.layers");
    } else if (d["patternPanel"] !== undefined) {
      pressCommand("panel.pattern");
    } else if (d["adjustPanel"] !== undefined) {
      pressCommand("panel.adjust");
    } else if (d["eraseParts"] !== undefined) {
      pressCommand("tools.toggle", { name: "eraseParts" });
    } else if (d["eraseGroups"] !== undefined) {
      pressCommand("tools.toggle", { name: "eraseGroups" });
    } else if (d["boxAxis"] !== undefined) {
      pressCommand("tools.toggle", { name: "alignBox" });
    } else if (d["ignoreFill"] !== undefined) {
      pressCommand("tools.toggle", { name: "ignoreFill" });
    } else if (d["snap"] !== undefined) {
      pressCommand("tools.toggle", { name: "snap" });
    } else if (d["follow"] !== undefined) {
      pressCommand("tools.toggle", { name: "followZoom" });
    } else if (d["lockRadius"] !== undefined) {
      pressCommand("tools.toggle", { name: "lockRadius" });
    } else if (d["lock"] !== undefined) {
      pressCommand("tools.toggle", { name: "lockWidth" });
    } else if (d["filter"]) {
      pressCommand("tools.choose", { name: "lassoFilter", value: d["filter"] });
    } else if (d["symmetry"] !== undefined) {
      // view-state: (opens the list; each row is the command)
      const rows = (): MenuItem[] => ([[0, false, "Off", "Drawn once"], [1, true, "Mirror", "Left and right alike"], [2, true, "Four corners", "Mirrored both ways"], [3, false, "Three turns", "Round the middle"], [4, false, "Four turns", "Round the middle"], [6, false, "Six turns", "Round the middle"], [6, true, "Snowflake", "Six turns, each mirrored"], [8, true, "Mandala", "Eight turns, each mirrored"], [12, true, "Fine mandala", "Twelve turns, each mirrored"]] as const).map(([parts, mirror, label, hint]): MenuItem => ({
        label, hint, icon: parts === 1 ? ICONS.mirrorView : parts ? ICONS.symmetry : ICONS.x, command: "tools.setSymmetry", id: `symmetry:${label}`, checked: parts ? editor.symmetry?.parts === parts && editor.symmetry.mirror === mirror : !editor.symmetry, run: () => void pressCommand("tools.setSymmetry", { parts, mirror }),
      }));
      openMoreMenu(b, rows(), "Symmetry", { keepOpen: true, refresh: rows });
    } else if (d["brushFollow"] !== undefined) {
      pressCommand("tools.toggle", { name: "brushFollow" });
    } else if (d["perspective"]) {
      pressCommand(d["perspective"] === "apply" ? "item.perspectiveApply" : "item.perspectiveCancel");
    } else if (d["reshape"]) {
      pressCommand("tools.choose", { name: "reshape", value: d["reshape"] });
    } else if (d["action"] === "import") pressCommand("canvas.importFiles");
    else if (d["action"] === "search") pressCommand("find.canvas");
    else if (d["action"] === "screenshot") pressCommand("view.screenshot");
    else if (d["action"] === "undo") pressCommand("edit.undo");
    else if (d["action"] === "redo") pressCommand("edit.redo");
  };
  listen("click", onClick);
  pickGroup.addEventListener("click", onClick); // commands: (onClick runs the bar's commands)

  // (the bar's parts may stand elsewhere: Settings > Appearance places them. Marked again only once something was added to the page: it is
  // looked through whole, and this runs on every change)
  let unmarked: ParentNode[] = [document];
  let whole = true;
  // (only what was added is looked through: some text of the interface changes at nearly every frame of a line being drawn)
  new MutationObserver((list) => { for (const m of list) for (const n of m.addedNodes) if (!whole && n instanceof HTMLElement) unmarked.push(n);
    // (many: the page is looked through once, and none of them is held on to: parts come and go by the thousand)
    if (unmarked.length > 50) (unmarked = [document]), (whole = true);
  }).observe(document.body, { childList: true, subtree: true });
  const update = (): void => {
    if (unmarked.length) {
      const added = unmarked;
      (unmarked = []), (whole = false);
      for (const n of added) if (n.isConnected) markCommands(n, BAR_COMMANDS);
    }
    for (const b of qa<HTMLElement>("[data-subject]")) b.dataset["viewState"] = ""; // (which kind of the selection the bar shows)
    balloonBar.sync(); // (before the groups are sorted: what applies is shown)
    for (const b of qa<HTMLElement>("[data-tool]")) {
      // (Shape and Path are one place on the rail: the Shape button stays lit on the Path tool, which is chosen in the options beside the shapes)
      const on = (b.dataset["tool"] === editor.tool && !editor.scaling) || (b.dataset["tool"] === "shape" && editor.tool === "path" && !b.closest(".tb-options"));
      b.setAttribute("aria-checked", String(on));
    }
    q<HTMLElement>("[data-scale-tool]")!.setAttribute("aria-checked", String(editor.scaling));
    // The tools with kinds: their kinds open beside the button while the tool is active, and the button wears the icon of the kind in use.
    const flyAt = (name: "shape" | "pen", tool: string, on: boolean, icon: string): void => {
      const fly = q<HTMLElement>(`[data-fly="${name}"]`)!;
      const btn = q<HTMLElement>(`.rail [data-tool="${tool}"]`)!;
      if (!on && flyShut === name) flyShut = null; // (another tool: the kinds open again next time)
      fly.hidden = !on || flyShut === name;
      if (!fly.hidden) fly.style.top = `${btn.offsetTop + (btn.offsetHeight - fly.offsetHeight) / 2}px`; // (centred on its button, whatever the bar's own padding)
      btn.setAttribute("aria-expanded", String(!fly.hidden)); // (the same state a menu button reports)
      if (btn.dataset["icon"] !== icon) {
        btn.dataset["icon"] = icon;
        btn.innerHTML = icon;
      }
    };
    flyAt("shape", "shape", editor.tool === "shape" || editor.tool === "path", editor.tool === "path" ? ICONS.pathTool : (SHAPE_MENU.find((k) => k.id === editor.shapeKind)?.icon ?? ICONS.shapeTool));
    flyAt("pen", "pen", editor.tool === "pen", editor.ownBrush ? ICONS.ownBrush : PEN_MENU.find((k) => k.id === editor.penKind)?.icon ?? ICONS.pencil);
    for (const b of qa<HTMLElement>("[data-pen-kind]")) b.setAttribute("aria-checked", String(!editor.ownBrush && b.dataset["penKind"] === editor.penKind));
    q<HTMLElement>("[data-colour-chip]")!.style.background = newInk(editor.penColor);
    for (const b of qa<HTMLElement>("[data-shape-kind]")) b.setAttribute("aria-checked", String(editor.tool === "shape" && b.dataset["shapeKind"] === editor.shapeKind));
    const sides = q<HTMLInputElement>("[data-sides]")!;
    const tips = q<HTMLInputElement>("[data-tips]")!;
    q<HTMLElement>("[data-sides-wrap]")!.hidden = editor.shapeKind !== "polygon";
    q<HTMLElement>("[data-tips-wrap]")!.hidden = editor.shapeKind !== "star";
    if (document.activeElement !== sides) sides.value = String(editor.shapeSides);
    if (document.activeElement !== tips) tips.value = String(editor.shapeTips);
    if (editor.sourcePick) return; // (what is selected now is for the fill: the options stay the shape's, hidden meanwhile)
    const pick = editor.editsSelection;
    const still = !editor.gesturing;
    // (a field is left as it is while it is typed in, and while a value from one is being shown: the document has the old number until it is settled)
    const free = (el: Element): boolean => document.activeElement !== el && editor.preview.kind !== "replace"; // (not while something is being dragged: the numbers wait for it to end)
    const shp = pick && still ? actions.selectedShape() : null;
    const crn = pick && still ? actions.selectedCorners() : null;
    const smoothing = pick && still ? actions.selectedSmoothing() : null;
    const round2 = (v: number): string => String(Math.round(v * 100) / 100);
    const fields: Array<[string, boolean, string]> = [
      ["radius", !!crn, crn && !crn.mixed ? round2(crn.radiusPx[0] ?? 0) : ""],
      ["smooth", smoothing !== null, String(smoothing ?? 0)],
      ["sides", shp?.shape === "polygon", String(shp?.sides ?? 0)],
      ["tips", shp?.shape === "star", String(shp?.tips ?? 0)],
      ["inner", shp?.shape === "star", String(shp ? Math.round(shp.inner * 100) : 0)],
    ];
    const txt = (pick && still) || editor.editingText || editor.tool === "text" ? actions.selectedTextStyle() : null;
    for (const w of qa<HTMLElement>("[data-text-wrap]")) w.hidden = !txt;
    if (txt) {
      wantFonts(txt.assetId ?? "");
      if (free(fontSelect)) paintFonts();
      const size = q<HTMLInputElement>("[data-text-size]")!;
      if (free(size)) size.value = txt.sizePx === null ? "" : String(Math.round(txt.sizePx * 100) / 100);
      for (const b of qa<HTMLButtonElement>("[data-text-align]")) {
        b.setAttribute("aria-checked", String(b.dataset["textAlign"] === txt.align));
        // (justify spreads wrapped lines: with an auto width no line wraps, so it would do nothing)
        const off = b.dataset["textAlign"] === "justify" && txt.autoWidth;
        if (b.disabled !== off) b.disabled = off;
        b.title = off ? "Justify needs a fixed width" : b.getAttribute("aria-label")!;
      }
      for (const b of qa<HTMLElement>("[data-text-fit]")) b.setAttribute("aria-checked", String((b.dataset["textFit"] === "width") === txt.autoWidth));
      q<HTMLElement>("[data-text-colour] [data-paint-chip]")!.style.background = txt.gradient ? paintCss(txt.gradient) : swatchBackground(txt.color);
      q<HTMLElement>("[data-text-outline] [data-paint-chip]")!.style.background = txt.outline ? swatchBackground(txt.outline.c) : "transparent";
      q<HTMLElement>("[data-text-outline]")!.classList.toggle("is-none", !txt.outline);
      const ow = q<HTMLInputElement>("[data-text-outline-w]")!;
      if (free(ow)) ow.value = txt.outline && txt.sizePx !== null ? String(Math.round(txt.outline.w * txt.sizePx * 100) / 100) : "0";
      const line = q<HTMLInputElement>("[data-text-line]")!, track = q<HTMLInputElement>("[data-text-track]")!;
      if (free(line)) line.value = String(Math.round(txt.lineHeight * 100) / 100);
      if (free(track)) track.value = String(Math.round(txt.tracking * 100));
    }
    const pin = pick && still ? actions.selectedPin() : null;
    q<HTMLElement>("[data-pin-wrap]")!.hidden = !pin;
    if (pin) {
      const h = q<HTMLSelectElement>("[data-pin-h]")!, v = q<HTMLSelectElement>("[data-pin-v]")!;
      if (free(h)) h.value = pin.h;
      if (free(v)) v.value = pin.v;
    }
    const crop = q<HTMLElement>("[data-crop]")!;
    crop.hidden = !(pick && still && actions.croppable());
    crop.setAttribute("aria-pressed", String(editor.cropId !== null));
    // A dot on the button says the picture already has it (and the label says so for a screen reader).
    const cropped = pick && still && actions.cropped();
    crop.classList.toggle("is-applied", cropped);
    crop.setAttribute("aria-label", cropped ? "Crop the picture (cropped)" : "Crop the picture");
    q<HTMLElement>("[data-uncrop]")!.hidden = !(pick && still && actions.cropped());
    const flip = pick && still ? actions.selectedFlip() : null;
    for (const b of qa<HTMLElement>("[data-flip]")) {
      b.hidden = !flip;
      b.setAttribute("aria-pressed", String(!!flip?.[b.dataset["flip"] as "x" | "y"]));
    }
    q<HTMLElement>("[data-unflip]")!.hidden = !(flip && (flip.x || flip.y));
    q<HTMLElement>("[data-scale-wrap]")!.hidden = !(pick && still && editor.scaling);
    const on = pick && still ? actions.boxOnSheet() : null;
    q<HTMLElement>("[data-on-sheet]")!.hidden = !on;
    if (on) {
      q<HTMLElement>("[data-on-size]")!.hidden = !on.resizable;
      for (const f of ["[data-on-x]", "[data-on-y]", "[data-on-w]", "[data-on-h]"]) onSheet(f).dataset["scrubStep"] = "0.1"; // (a dragged pixel is a tenth of a per cent)
      for (const [f, v] of [["[data-on-x]", on.x], ["[data-on-y]", on.y], ["[data-on-w]", on.w], ["[data-on-h]", on.h]] as const) {
        const el = onSheet(f);
        if (free(el)) el.value = String(Math.round(v * 100) / 100);
      }
    }
    // Auto layout (ADR 0186): the picked sheet's, in px as seen now
    const al = pick && still ? actions.autoLayout() : null;
    q<HTMLElement>("[data-auto-layout]")!.hidden = !al;
    if (al) {
      const l = al.layout, px = (u: number): string => String(Math.round(u * al.ppu * 10) / 10);
      for (const b of qa<HTMLElement>("[data-layout-flow]")) b.setAttribute("aria-checked", String(b.dataset["layoutFlow"] === l.flow));
      for (const i of [0, 1] as const) { const f = layoutEl<HTMLInputElement>(`[data-layout-gap="${i}"]`); if (free(f)) f.value = px(l.gap[i]); }
      // (each side when they differ, or when asked)
      const eachBtn = layoutEl<HTMLElement>("[data-layout-pad-each]");
      const uneven = l.pad[0] !== l.pad[2] || l.pad[1] !== l.pad[3];
      const each = uneven || eachBtn.getAttribute("aria-pressed") === "true";
      layoutEl<HTMLElement>("[data-layout-pad-sides]").hidden = !each;
      for (const k of ["h", "v"]) layoutEl<HTMLElement>(`[data-layout-pad="${k}"]`).parentElement!.hidden = each;
      eachBtn.setAttribute("aria-pressed", String(each));
      // (a pair shown as the same only while it is: another sheet with different values shows it off)
      if (l.gap[0] !== l.gap[1]) layoutEl<HTMLElement>('[data-layout-link="gap"]').setAttribute("aria-pressed", "false");
      if (l.pad.some((x) => x !== l.pad[0])) layoutEl<HTMLElement>('[data-layout-link="pad"]').setAttribute("aria-pressed", "false");
      for (const [k, v] of [["t", l.pad[0]], ["r", l.pad[1]], ["b", l.pad[2]], ["l", l.pad[3]], ["h", l.pad[3]], ["v", l.pad[0]]] as const) { const f = layoutEl<HTMLInputElement>(`[data-layout-pad="${k}"]`); if (free(f)) f.value = px(v); }
      layoutEl<HTMLSelectElement>("[data-layout-align]").value = l.align;
      layoutEl<HTMLSelectElement>("[data-layout-justify]").value = l.justify;
      // (the size: fits, one side set (the width, or a column's height), or both set; the other one-side choice only when it is the sheet's)
      const sizeSel = layoutEl<HTMLSelectElement>("[data-layout-size]");
      sizeSel.value = l.hug[0] && l.hug[1] ? "fit" : !l.hug[0] && !l.hug[1] ? "fixed" : l.hug[1] ? "w" : "h";
      for (const o of sizeSel.options) if (o.value === "w" || o.value === "h") o.hidden = o.value !== sizeSel.value && (o.value === "w") === (l.flow === "column");
      layoutEl<HTMLElement>("[data-layout-overflow]").hidden = !(al.overflow[0] || al.overflow[1]);
      layoutEl<HTMLElement>("[data-layout-columns-wrap]").hidden = l.flow !== "grid" && l.flow !== "masonry";
      layoutEl<HTMLElement>("[data-layout-tracks]").hidden = l.flow !== "grid";
      const colsBy = layoutEl<HTMLSelectElement>("[data-layout-colsby]");
      colsBy.hidden = (l.flow !== "grid" && l.flow !== "masonry") || !!(l.cols?.length || l.columns);
      colsBy.value = l.columnsBy ?? "count";
      layoutEl<HTMLElement>("[data-layout-rowh-wrap]").hidden = l.flow !== "justified";
      const rowh = layoutEl<HTMLInputElement>("[data-layout-rowh]");
      if (free(rowh)) rowh.value = l.rowHeight === undefined ? "" : px(l.rowHeight);
      const sortSel = layoutEl<HTMLSelectElement>("[data-layout-sort]");
      sortSel.value = l.sort ?? "";
      const cols = layoutEl<HTMLInputElement>("[data-layout-columns]");
      if (free(cols)) cols.value = l.cols?.length ? String(l.cols.length) : l.columns === undefined ? "" : String(l.columns);
      // (packing along the flow needs room along it: a sheet that fits its contents that way has none, and neither have a masonry's
      // columns, which fill the width: then the choice is not shown, as other choices that do not apply)
      layoutEl<HTMLSelectElement>("[data-layout-justify]").hidden = l.flow === "masonry" || l.hug[l.flow === "column" ? 1 : 0];
      void LAYOUT_FLOWS;
    }
    const il = pick && still ? actions.inLayout() : null;
    q<HTMLElement>("[data-in-layout]")!.hidden = !il;
    if (il) {
      const fill = q<HTMLSelectElement>("[data-in-fill]")!;
      fill.value = il.fill;
      fill.disabled = !il.stretch;
      // (a picture keeps its shape: it fills the room as far as its shape allows, so only Own size and Fill the room are offered)
      for (const o of fill.options) if (o.value === "x" || o.value === "y") o.hidden = il.keepShape && o.value !== il.fill;
      fill.querySelector<HTMLOptionElement>('option[value="both"]')!.textContent = il.keepShape ? "Fill the room" : "Fill both";
      q<HTMLElement>("[data-in-free]")!.setAttribute("aria-pressed", String(il.free));
      q<HTMLElement>("[data-in-span-wrap]")!.hidden = !il.grid || il.free;
      for (const i of [0, 1] as const) { const f = q<HTMLInputElement>(`[data-in-span="${i}"]`)!; if (free(f)) f.value = String(il.span[i]); }
      const fills = [il.fill === "x" || il.fill === "both", il.fill === "y" || il.fill === "both"];
      q<HTMLElement>("[data-in-limits]")!.hidden = il.free || !fills.some(Boolean);
      for (const i of [0, 1] as const) {
        q<HTMLElement>(`[data-in-limit-axis="${i}"]`)!.hidden = !fills[i];
        for (const k of ["min", "max"] as const) { const f = q<HTMLInputElement>(`[data-in-${k}="${i}"]`)!; if (free(f)) f.value = String(Math.round(il[k][i] * 100)); }
      }
    }
    const ratio = pick && still ? actions.sheetRatio() : null;
    q<HTMLElement>("[data-sheet-size]")!.hidden = ratio === null;
    const modes = pick && still ? actions.sheetMode() : null, modeSelect = q<HTMLSelectElement>("[data-sheet-mode]")!;
    modeSelect.hidden = !modes?.modes.length;
    if (modes) {
      const html = `<option value="">No mode</option>${modes.modes.map((m) => `<option value="${esc(m)}">${esc(m)}</option>`).join("")}`;
      if (modeSelect.innerHTML !== html) modeSelect.innerHTML = html;
      modeSelect.value = modes.now ?? "";
    }
    if (ratio !== null) {
      showRatio();
      showCustom();
      const scale = q<HTMLElement>("[data-sheet-scale]")!;
      scale.hidden = !actions.ratioOfSheet(); // (what is on a sheet: a shape holds nothing)
      scale.setAttribute("aria-pressed", String(actions.sheetScale()));
    }
    for (const [key, shown, value] of fields) {
      if (!still && pick) continue;
      q<HTMLElement>(`[data-sel-${key}-wrap]`)!.hidden = !shown;
      const input = q<HTMLInputElement>(`[data-sel-${key}]`)!;
      if (shown && free(input)) input.value = value;
      if (key === "radius") input.placeholder = crn?.mixed ? "Mixed" : "";
    }
    // The colours the picked shapes use, as chips (several shapes picked): one change reaches every shape that uses that colour or gradient.
    const colours = q<HTMLElement>("[data-sel-colours]")!;
    if (pick && still && !colourEditing) {
      const used = actions.selectionPaints();
      // (a pen stroke alone has no Fill or Outline button, so its colour is a chip too)
      const oneStroke = used.count === 1 && [...editor.selection].every((id) => doc.get(id)?.kind === "stroke");
      const all = used.count >= 2 || oneStroke ? used.items : [];
      const items = all.slice(0, SEL_CHIPS);
      const key = JSON.stringify(all.map((it) => [it.paint, it.fills, it.strokes]));
      if (colours.dataset["list"] !== key) {
        colours.dataset["list"] = key;
        colours.innerHTML =
          items
            .map((it, i) => {
              return `<button type="button" class="swatch swatch-paint" data-sel-colour="${i}"${it.fills ? "" : " data-ring"} aria-haspopup="dialog" aria-expanded="false" aria-label="${paintName(it.paint)}, used by ${usage(it)}" title="${paintName(it.paint)}: used by ${usage(it)}; change it everywhere in the selection"><span data-paint-chip style="--paint:${chipPaint(it.paint)}"></span></button>`;
            })
            .join("") + (all.length > items.length ? `<button type="button" class="tb-chip" data-sel-more aria-haspopup="menu" aria-expanded="false" aria-label="${all.length - items.length} more colours of the selection" title="${all.length - items.length} more colours of the selection: choose one to change it">+${all.length - items.length}</button>` : "");
      }
    }
    const sw = q<HTMLInputElement>("[data-shape-width]")!;
    const noOutline = editor.shapeStroke === null && editor.shapeKind !== "line"; // (a line gets the ink when it has no outline)
    if (free(sw)) sw.value = noOutline ? "0" : String(Math.max(1, sliderFromPen(editor.shapeWidthPx)));
    q<HTMLElement>("[data-shape-out]")!.textContent = noOutline ? "None" : `${editor.shapeWidthPx} px`;
    // The paint chips show the next shape's colours, or the selected paths' (and are there only when something has them).
    const sel = editor.editsSelection ? actions.selectedPaint() : null;
    const several = editor.editsSelection && !editor.gesturing ? actions.selectionPaints().count >= 2 : false;
    // (beside the colours of the selection when several shapes are picked; near the selection the outline stays in Look, its own section)
    const outlineAt = several && !barEl.hasAttribute("data-parked") ? q<HTMLElement>("[data-sel-colours]")! : outlineHome;
    if (outlineBtn.parentElement !== outlineAt) outlineAt.append(outlineBtn);
    outlineBtn.hidden = editor.editsSelection && !sel;
    for (const b of qa<HTMLButtonElement>("[data-paint]")) {
      const which = b.dataset["paint"] as "fill" | "stroke";
      const value = sel ? sel[which] : which === "fill" ? editor.shapeFill : editor.shapeStroke;
      // (several: their colours are chips instead. Fill stays for a sheet selected with what is on it, and while none of them has a fill, or
      // nothing was left to give one with; and while it is open)
      const keeps = which === "fill" && (b.getAttribute("aria-expanded") === "true" || (several && (actions.sheetWithContents() || (!!sel && !actions.selectionPaints().items.some((it) => it.fills) && [...editor.selection].some((id) => doc.get(id)?.kind === "path")))));
      b.hidden = editor.editsSelection && (!sel || (several && !keeps));
      b.classList.toggle("is-none", value === null);
      (b.querySelector("[data-paint-chip]") as HTMLElement).style.setProperty("--paint", value === null ? "linear-gradient(transparent, transparent)" : typeof value === "string" ? `linear-gradient(${sel ? value : newInk(value)}, ${sel ? value : newInk(value)})` : paintCss(value)); // (what the next shape gets is the colour it will have)
    }
    for (const b of qa<HTMLElement>("[data-width]")) b.classList.toggle("is-on", Number(b.dataset["width"]) === editor.penWidthPx);
    for (const b of qa<HTMLElement>("[data-pen-only]")) b.hidden = editor.tool !== "pen"; // (the pen's own presets and zoom behaviour: not for strokes already drawn)
    const size = q<HTMLInputElement>("[data-size]")!;
    if (free(size)) size.value = String(sliderFromPen(editor.penWidthPx));
    q<HTMLElement>("[data-size-out]")!.textContent = `${editor.penWidthPx} px`;
    q<HTMLSelectElement>("[data-pen-taper]")!.value = editor.penTaper ?? "none";
    q<HTMLElement>("[data-pen-wobble-on]")!.setAttribute("aria-pressed", String(editor.penWobble > 0));
    const wobble = q<HTMLInputElement>("[data-pen-wobble]")!;
    wobble.hidden = !editor.penWobble;
    if (editor.penWobble && document.activeElement !== wobble) wobble.value = String(editor.penWobble);
    q<HTMLElement>("[data-stab]")!.setAttribute("aria-pressed", String(editor.stabilizer.on));
    const strength = q<HTMLInputElement>("[data-strength]")!;
    strength.hidden = !editor.stabilizer.on;
    if (free(strength)) strength.value = String(editor.stabilizer.strength);
    const es = q<HTMLInputElement>("[data-eraser-size]")!;
    if (free(es)) es.value = String(editor.eraserPx);
    q<HTMLElement>("[data-eraser-out]")!.textContent = `${editor.eraserPx} px`;
    q<HTMLElement>("[data-symmetry]")!.setAttribute("aria-pressed", String(!!editor.symmetry));
    const brush = editor.ownBrush;
    if (brush) {
      for (const [k] of BRUSH_SLIDERS) { const r = q<HTMLInputElement>(`[data-brush="${k}"]`)!; if (free(r)) r.value = String(brush.set[k]); }
      q<HTMLElement>("[data-brush-follow]")!.setAttribute("aria-pressed", String(brush.set.follow));
    }
    const rs = q<HTMLInputElement>("[data-reshape-size]")!, rk = q<HTMLInputElement>("[data-reshape-strength]")!;
    if (free(rs)) rs.value = String(editor.reshapePx);
    if (free(rk)) rk.value = String(editor.reshapeStrength);
    q<HTMLElement>("[data-reshape-out]")!.textContent = `${editor.reshapePx} px`;
    for (const b of qa<HTMLElement>("[data-reshape]")) b.setAttribute("aria-checked", String(b.dataset["reshape"] === editor.reshapeMode));
    q<HTMLElement>("[data-erase-groups]")!.setAttribute("aria-pressed", String(editor.eraseWholeGroups));
    q<HTMLElement>("[data-erase-parts]")!.setAttribute("aria-pressed", String(editor.eraseParts));
    q<HTMLElement>("[data-bookmarks]")!.setAttribute("aria-pressed", String(editor.bookmarksOpen));
    q<HTMLElement>("[data-layers]")!.setAttribute("aria-pressed", String(editor.layersOpen));
    q<HTMLElement>("[data-adjust-panel]")!.setAttribute("aria-pressed", String(editor.adjustOpen));
    q<HTMLElement>("[data-pattern-panel]")!.setAttribute("aria-pressed", String(editor.patternOpen));
    q<HTMLElement>("[data-tags]")!.setAttribute("aria-pressed", String(editor.tagsOpen));
    q<HTMLElement>("[data-styles]")!.setAttribute("aria-pressed", String(editor.stylesOpen));
    pq("[data-snap]").setAttribute("aria-pressed", String(editor.snap));
    pq("[data-box-axis]").setAttribute("aria-pressed", String(editor.alignBox));
    q<HTMLElement>("[data-ignore-fill]")!.setAttribute("aria-pressed", String(editor.ignoreFilling));
    q<HTMLElement>("[data-follow]")!.setAttribute("aria-pressed", String(editor.followZoom));
    q<HTMLElement>("[data-lock]")!.setAttribute("aria-pressed", String(editor.lock !== null));
    const lockR = pq("[data-lock-radius]");
    lockR.setAttribute("aria-pressed", String(editor.lockRadius));
    if (!editor.gesturing) lockR.hidden = !(editor.editsSelection && editor.tool !== "node" && actions.selectedCorners() !== null); // (there when a picked shape has corners)
    for (const b of qa<HTMLElement>("[data-filter]")) {
      b.setAttribute("aria-checked", String(b.dataset["filter"] === editor.lassoFilter));
    }
    q<HTMLButtonElement>('[data-action="undo"]')!.disabled = !doc.canUndo && !editor.perspective?.past.length;
    q<HTMLButtonElement>('[data-action="redo"]')!.disabled = !doc.canRedo;
    // On Select the pen-size slider sets the thickness of selected strokes: with only shapes (or pictures, text) picked it is not theirs to set
    // (a shape's width is in Outline options), so it is not offered.
    // The Panel tool's options: the next page's, and the selected page's too (with the Select tool as well)
    const comicGroup = q<HTMLElement>("[data-comic]")!;
    comicGroup.dataset["for"] = actions.comic.selected() ? "panel select node" : "panel";
    const co = actions.comic.options(), oneGutter = actions.comic.chosenGutter();
    // (the Layout list: the built-in layouts, then the comic page styles saved, drawn again only when they change)
    const layoutSel = q<HTMLSelectElement>('[data-comic-opt="layout"]')!, saved = actions.comic.styles();
    const layoutHtml = PAGE_LAYOUTS.map(([v, l]) => `<option value="${v}">${esc(l)}</option>`).join("") + (saved.length ? `<optgroup label="Saved">${saved.map(([id, n]) => `<option value="style:${esc(id)}">${esc(n)}</option>`).join("")}</optgroup>` : "");
    if (layoutSel.dataset["html"] !== layoutHtml) {
      layoutSel.dataset["html"] = layoutHtml;
      layoutSel.innerHTML = layoutHtml;
    }
    q<HTMLButtonElement>("[data-comic-save]")!.hidden = !actions.comic.selected();
    for (const el of qa<HTMLInputElement | HTMLSelectElement>("[data-comic-opt]")) {
      if (document.activeElement === el) continue;
      const k = el.dataset["comicOpt"] as keyof ComicOptions;
      el.value = k === "gutter" && oneGutter !== null ? String(oneGutter) : el instanceof HTMLInputElement ? String(Number(co[k]) / 10) : String(co[k]);
    }
    const penSize = q<HTMLElement>("[data-size]")!.closest<HTMLElement>(".tb-options")!;
    penSize.dataset["for"] = editor.tool === "select" && editor.selection.size > 0 && ![...editor.selection].some((id) => doc.get(id)?.kind === "stroke") ? "pen" : "pen select";
    // One row, one kind at a time (ADR 0128): when the picked items are of different kinds, chips at the start choose which kind's
    // properties the row shows; what is for another kind is switched off, never moved into a menu.
    const picking = editor.editsSelection && !editor.gesturing;
    const kinds = picking ? [...new Set([...editor.selection].flatMap((id) => { const o = doc.get(id); return o ? [kindOf(o, (x) => doc.get(x))] : []; }))] : [];
    // (`all`, chosen by its chip, shows only what is for any kind in this row; the Actions bar below follows the same choice)
    const chosen = editor.subject === "all" && kinds.length > 1 ? "all" : kinds.includes(editor.subject ?? "") ? editor.subject! : (kinds[0] ?? null);
    const chips = q<HTMLElement>(".tb-subject")!;
    const chipHtml = kinds.length > 1 ? ["all", ...kinds].map((k) => `<button type="button" role="radio" class="tb-chip" data-subject="${k}" aria-checked="${k === chosen}" title="${k === "all" ? "Everything selected: the tools for all of it" : `Edit the ${KIND_LABEL[k]!.toLowerCase()} properties of the selection`}">${KIND_ICON[k]}${KIND_LABEL[k]}</button>`).join("") : "";
    if (chips.dataset["html"] !== chipHtml) {
      chips.dataset["html"] = chipHtml;
      chips.innerHTML = chipHtml;
    }
    chips.hidden = !chipHtml;
    if (picking) {
      for (const el of [...qa<HTMLElement>(".toolbar [data-kind]"), ...pickGroup.querySelectorAll<HTMLElement>("[data-kind]")]) {
        const ks = el.dataset["kind"]!.split(" ");
        el.toggleAttribute("data-off", !(ks.includes("any") || (chosen ? ks.includes(chosen) : ks.includes("tool"))));
      }
    } else for (const el of [...qa<HTMLElement>(".toolbar [data-off]"), ...pickGroup.querySelectorAll<HTMLElement>("[data-off]")]) el.removeAttribute("data-off");
    // (an own brush's choices only while one is in use; the warp grid has no brush)
    if (editor.tool === "pen") q<HTMLElement>("[data-own-brush]")!.toggleAttribute("data-off", !editor.ownBrush);
    if (editor.tool === "reshape") q<HTMLElement>("[data-reshape-brush]")!.toggleAttribute("data-off", editor.reshapeMode === "grid" || editor.reshapeMode === "perspective"), q<HTMLElement>("[data-perspective-end]")!.toggleAttribute("data-off", !editor.perspective);
    // The bar shows what the current tool offers and is gone when there is nothing to show.
    const row = barRow;
    q<HTMLElement>("[data-mask-paint]")!.dataset["for"] = editor.maskEdit ? "pen" : ""; // (only while a brush mask is painted)
    for (const b of qa<HTMLElement>("[data-mask-ink]")) b.setAttribute("aria-pressed", String(b.dataset["maskInk"] !== "done" && editor.maskEdit?.ink === (b.dataset["maskInk"] === "show" ? "#ffffff" : "#000000")));
    // (while a text is typed in, the bar offers the text's options, whatever tool is active; while what a tool has just made is selected, its
    // options, as with the Select tool: ADR 0198)
    const rowTool = editor.editingText ? "text" : editor.editsMade ? "select" : editor.tool;
    syncGroups(row, (g) => g.dataset["for"]!.split(" ").includes(rowTool));
    barEl.hidden = ![...row.querySelectorAll<HTMLElement>(":scope > .tb-group")].some((g) => !g.hidden);
    syncScroll(row);
    syncGroups(colourBar.row, (g) => g.dataset["for"]!.split(" ").includes(rowTool));
    colourBar.el.hidden = ![...colourBar.row.querySelectorAll<HTMLElement>(":scope > .tb-group")].some((g) => !g.hidden);
    syncScroll(colourBar.row);
    const wrap = document.querySelector(".ctx-wrap");
    if (wrap && pickBar.el.parentElement !== wrap) wrap.append(pickBar.el);
    pickGroup.hidden = ![...pickGroup.children].some((c) => !isOff(c as HTMLElement));
    pickBar.el.hidden = !(rowTool === "select" || rowTool === "node") || editor.selection.size === 0 || pickGroup.hidden;
    for (const fn of afterUpdate) fn();
  };
  const afterUpdate: Array<() => void> = [];
  const follow = calmly(update, () => editor.selection.size > MANY_SELECTED);
  editor.subscribe(follow);
  doc.subscribe(follow);
  // view-state: (the bar's layout on a narrow screen)
  phoneWidth.addEventListener("change", () => {
    placeColours();
    update();
  });
  update();
  const press = (control: HTMLElement, anchor: HTMLElement): void => {
    pressAnchor = anchor;
    try {
      control.click(); // (a real click: the button's own listener runs, Crop and Flip too, not only the bar's shared one)
    } finally {
      pressAnchor = null;
    }
  };
  return { bar: barEl, row: barRow, colours: colourBar.el, onUpdate: (fn) => void afterUpdate.push(fn), refresh: update, press };
}
