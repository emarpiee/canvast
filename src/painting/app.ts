import { BRUSH_THUMB, PAINTING_ACTIONS, type PaintingAction } from "./actions";
import { pieActions } from "./pie-actions";
import { closestSwatch, colourStep } from "./colour-steps";
import { openColourPopup } from "./colour-popups";
import { drawCurve as paintCurve, editCurve } from "./curve-view";
import { FIRST_BRUSH, OLD_BRUSH_IDS, STARTER_BRUSHES, addBrushes, allBrushes, brushById, isEngineDefault, withPressure, type Brush, tagLabel } from "./brushes";
import { ENGINE_DEFAULTS, ENGINE_NAMES } from "./brush-pages";
import { edgePath, flowMode, outline, rgbOf } from "./raster";
import { DEFAULT_CURVE, cleanCurve, curveAt, type Curve } from "./curve";
import { LAYER_BLEND_OPTS } from "./composite-ops";
import { CUMULATIVE_DEFAULTS, type CumulativeUndo } from "./engine";
import { DOC_INFO_TEXTS, BLEND_MODES, BLEND_NAMES, knownLayerBlend, layerBlendName, LAYER_INFO, MAX_SIDE, Painting, filterSig, resourceRead, ctxOf, makeCanvas, setPictureLoader, onCanvasRestored, type BlendMode, type Box, type Canvas, type LayerMeta, type SelectMode, type StrokeSession, type StrokeStyle, SELECT_MODES, SELECTION_NODE, unite } from "./engine";
import * as ops from "./ops";
import { type FilmOptions, FILM_DEFAULTS, Recorder, cleanFilm } from "./recorder";
import { cleanPoints, type StrokePoint } from "./stroke";
import { SMOOTHING_TYPES, Smoother, cleanSmoothing, penSettings, type SmoothingOptions } from "./smoothing";
import { cleanSampler, createToolOptions, lengthIn, MEASURE_UNITS, SAMPLER_DEFAULTS, type MeasureUnit, type PaintSetting, type SamplerOptions, type SettingRowsOptions, type OptionChips, cleanLiquify, GRANULARITIES, type LiquifyOptions, TRANSFORM_MODES, type TransformMode, WARP_TYPES } from "./tool-options";
import { createHistoryPanel } from "./history-panel";
import { createPatternsPanel } from "./patterns-panel";
import { cleanPresetHistory, createPresetHistoryPanel, usePreset, type PresetHistory } from "./preset-history";
import { GlView, channelShow, checkLook } from "./gl-view";
import { crossCursor, cursorCss, cursorName, moveCursor, pictureCursor, rotateCursor, samplerCursor, tiltMark, tipEdge, viewCursorCss, type CursorIcon, type OutlineShape, type ViewMode } from "./cursor";
import type { CursorPicture } from "./cursor-pictures";
import { type Done } from "./ops";
import { dabHelpers, dabPool } from "./dab-pool";
import { createQuick, type Quick, type QuickItem, type QuickToggle } from "./quick";
import { createLayersPanel, cleanLook, INFO_STYLES, LABEL_COLOURS, type LayersLook, type PaintMenuRow } from "./layers-panel";
import type { Pixels } from "./fill";
import { FILTERS, FILTER_IDS, GENERATOR_DEFS, GENERATOR_IDS, applyFilter, asks, cleanValues, filterIdOf, setFilterResources, type FilterRun } from "./filters";
import { filterMenuRows, openFilterWindow, FILTER_RESOURCE_READY, type FilterFieldsCtx, type FilterWindowCtx } from "./filter-window";
import type { FilterImage, FilterPalette } from "./filter-kit";

/** A filter layer's or mask's filter as a command gives it ({ id, values }), checked against the filters: by the original's id (an older id
 *  of canvast's is read as the original's, with its defaults), its values kept where they fit. Undefined when it names no filter. */
function filterOf(v: unknown): LayerMeta["filter"] | undefined {
  const f = v && typeof v === "object" ? (v as { id?: unknown; values?: unknown }) : null;
  const id = filterIdOf(f?.id);
  return id ? { id, values: cleanValues(id, id === f!.id ? f!.values : undefined) } : undefined;
}
/** A fill layer's generator from an option: `{id: "gen:<id>", values}`. */
function genOf(v: unknown): LayerMeta["gen"] | undefined {
  const g = v && typeof v === "object" ? (v as { id?: unknown; values?: unknown }) : null;
  return typeof g?.id === "string" && GENERATOR_DEFS[g.id] ? { id: g.id, values: cleanValues(g.id, g.values) } : undefined;
}
import { openSelectWindow, type SelectWindow } from "./select-window";
import * as imageOps from "./image-ops";
import { COLOR_RANGES, COLOR_RANGE_NAMES, type ColorRange } from "./color-range";
import { labOf } from "./lab";
import * as editOps from "./edit-ops";
import { openAsk, openCumulativeUndo, openTabletSettings, openTimelapseExport, openTabletTester, openSavePreset, openDocInfo, openImageBackground, openImageProperties, openImageSplit, openSeparateImage, openWaveletDecompose, openStrokeSelection, openOffsetImage, openResizeCanvas, openRotateImage, openScaleImage, openColorRange, openSplitLayer, openClonesArray, openSaveGroups, openExportLayers, openExportAdvanced, openShearImage, openNewImage, type ImageWindowCtx, type NewImageKept } from "./image-windows";
import { autoFilter, exactBounds, filterById } from "./resample";
import type { FillDrag } from "./ops";
import { BoxDrag, addLinePoint, moveLineTo, outline as figureOutline, straightLine, type LinePoint } from "./shapes";
import { BUILTIN_GRADIENTS, bake, colourAt as gradientColourAt, readGradientFile, type Gradient, type Rgba } from "./gradient";
import { cleanGradientOptions, GRADIENT_DEFAULTS, type GradientOptions } from "./gradient-options";
import { brushArea } from "./enclose";
import type { ColorizeMeta } from "./colorize";
import { cleanSmartPatch, SMART_PATCH_DEFAULTS, type SmartPatchOptions } from "./inpaint";
import { cleanShape, SHAPE_DEFAULTS, SHAPE_TOOLS, type ShapeOptions, type ShapeTool } from "./shape-options";
import { cleanEnclose, cleanFill, cleanSelect, ENCLOSE_DEFAULTS, FILL_DEFAULTS, SELECT_TOOLS, selectDefaults, type EncloseOptions, type FillOptions, type SelectTool, type SelectToolOptions } from "./fill-options";
import { type LayerClip } from "./ops";
import { KEY_GROUPS, PANELS, keyList, type PaintKey, type PanelId } from "./keys";
import { ConstrainedRect, CROP_DEFAULTS, cleanCrop, decorationLines, handleAt, handleCentres, qRound, type CropOptions, type Handle, type IRect } from "./crop";
import { exactBox } from "./select-filters";
import { addPatternFile, addTipFile, brushFromPreset } from "./brush-file";
import { hasTipPicture } from "./tip";
import { presetOf, type PresetSettings } from "./preset";
import { openBrushEditor } from "./brush-editor";
import { Scratchpad } from "./scratchpad";
import * as tfm from "./transform";
import { cageMap, insidePoly, LIQUIFY_MODES, liquifyDab, liquifyGrid, liquifyMap, liquifyMoved, warpFnAt, warpGrid, warpPicked, warpPoint, warpStep, type LiquifyGrid, type LiquifyMode, type WarpFn, type WarpType } from "./grid-warp";
import { cloneMesh, makeMesh, mapNode, meshBounds, meshCells, meshHover, meshPatchDrag, meshSplit, moveNode, nodeAt, nodeKey, offsetSegment, reshapeMesh, segPoints, segments, smartMove, type Mesh, type MeshHover } from "./mesh";
import { angleSnap, flatten, makeSmooth, cleanNodes, type BezierNode } from "./bezier";
import { combinePoints, fitCurve } from "./fit";
import { cleanMagnetic, greyOf, MagneticWorker, MAGNETIC_DEFAULTS, type MagneticOptions } from "./magnetic";
import { cleanDyna, Dyna, DYNA_DEFAULTS, type DynaOptions } from "./dyna";
import { cleanMulti, handsFor, intervalPlaces, MULTI_DEFAULTS, type Hand, type MultiOptions } from "./hands";
import { hasPattern, patternNames, patternPicture } from "./resources";
import { assistantsXml, readAssistantsXml } from "./assistant-file";
import { picturePng } from "./file";
import { readReferencesXml, referencesXml } from "./ref-file";
import { ASSISTANT_KINDS, SHARED_DEFAULTS, Snapper, cleanShared, drawAssistant, ensureLength, placed, readAssistants, writeAssistants, type AssistantKind, type EditorButton, type Placed, type Pt } from "./assistants";
import { createAssistantTool } from "./assistant-tool";
import { createRefTool, type RefGizmo } from "./ref-tool";
import { createGuidesView } from "./guides-view";
import { createOverview } from "./overview-panel";
import { createHistogram } from "./histogram-panel";
import { ALL_CHANNELS, CHANNEL_NAMES, channelView, createChannels, showChannels, type ChannelFlags } from "./channels-panel";
import { createPalettePanel, openNewPalette, openPaletteEditor, openRemoveGroup, openSwatchWindow, type PalettePlace } from "./palette-panel";
import { addSwatch, cleanPaletteDoc, colourCount, newPalette, paletteParts, removeGroup, removeSwatch, setColumns, setSwatch, swatchAt, swatchesOf, type PaletteDoc } from "./palette-file";
import { applyVisibility, createCompositionsPanel, differs, nextName, storeComposition } from "./compositions";
import { createSnapshotsPanel, snapshotsOf } from "./snapshots";
import { createTouchPanel } from "./touch-panel";
import { cleanMixer, createMixer, mixerStart, mixesOf, type MixerState } from "./mixer-panel";
import { cleanHud, createBrushHud, hudShown } from "./brush-hud";
import { openBundleManager } from "./bundle-manager";
import { BAR_DEFAULT, cleanBar, openToolbarConfig, SEPARATOR } from "./toolbar-config";
import type { BundleInfo } from "./brush-file";
import { openResourceManager, type ResourceItem, type ResourceType } from "./resource-manager";
import { artHex, artisticStart, cleanArtistic, createArtistic, type ArtisticState } from "./artistic-panel";
import { cleanGamut, createGamutPanel, maskBarHtml, maskThumb, gamutStart, syncMaskBar, wireMaskBar, type GamutState, type MaskItem } from "./gamut-panel";
import { type GamutMask, type MaskShape, drawMask, maskClear, maskShapesOf, maskSvg, readMaskSvg } from "./gamut-mask";
import { cleanTaskSets, createTaskSets, type TaskAction, type TaskSet } from "./task-sets";
import { MIRROR_DEFAULTS, combineHands, createMirrorAxes, wrapHands, wrapTiles, type MirrorConfig, type WrapDirection } from "./mirror-axes";
import { GRID_DEFAULTS, GRID_LOOK, GUIDES_LOOK, PIXEL_GRID_FROM, SNAP_DEFAULTS, guidesTitle, stageMid, type GridLook, type GuidesLook, type LineType, type SnapConfig } from "./guides";
import { newRef, readRefs, reordered, transformed, type RefImage, type TransformAction, type OrderAction } from "./ref-images";
import { cleanStyle, hasEffects, type LayerStyle } from "./layer-style";
/** A command's "style" option: the style, or what is wrong with it (a part it does not have, or not a style at all). */
function styleOption(v: unknown): LayerStyle | string {
  const style = cleanStyle(v);
  const unknown = style && typeof v === "object" ? Object.keys(v as object).filter((k) => !(k in style)) : [];
  return style && !unknown.length ? style : `"style" is {"on": true, "dropShadow": {"on": true, …}, …}${unknown.length ? `: no such part as ${unknown.join(", ")}` : ""}.`;
}
import { openLayerStyle, type LayerStyleWindowCtx } from "./layer-style-window";
import { readAsl, writeAsl, type NamedStyle } from "./asl";

/**
 * The painting tool's view and panels. It knows nothing of the app around it: what it needs of its host is in `PaintingHost` (icons,
 * the colour picker, where its settings are kept, and running its actions). Every button, key, pie slice and stroke sends an action to
 * the host (`runCommand`), which runs it as the command `painting.<action>` and calls `act` back: so what the person does and what a
 * macro or an outside caller does is the same thing.
 */
export { PANELS, type PanelId } from "./keys";

/** What the colour picker's eyedropper needs of the painting: its colour under a point, the sampler's settings and its own rows. */
export interface PickerEye {
  sample(x: number, y: number, radius: number): readonly [number, number, number, number] | null;
  sampler(): { radius: number; blend: number; update: boolean };
  onSampler(s: { radius: number; blend: number; update: boolean }): void;
  onSample(hex: string): void;
  rows(): ReadonlyArray<{ name: string; hint: string } & ({ type: "switch"; value: boolean; onChange: (on: boolean) => void } | { type: "choice"; value: string; choices: ReadonlyArray<readonly [string, string]>; onChange: (v: string) => void })>;
}

/** A box along one axis, for equal spacing: where it starts and ends on it, and on the other axis. */
export interface GapSpan { min: number; max: number; lo: number; hi: number }
/** A gap to show: along the axis from `a` to `b`, at `at` on the other. */
export interface GapMarkAt { a: number; b: number; at: number }
/** A catch of equal spacing: what to add to the moving box along the axis, how far that is, and the gaps now the same (the rest is the host's). */
export interface GapCatch { move: number; dist: number; marks: readonly GapMarkAt[] }
/** canvast's equal spacing (the host's interaction/gap-snap.ts): one rule for the canvas's Select tool and the painting's Move and Transform tools. */
export interface GapSnapper {
  /** How near it catches, in screen px (Settings > Drawing). */
  reach(): number;
  best(m: GapSpan, targets: readonly GapSpan[], reach: number, held: GapCatch | null): GapCatch | null;
  /** The marks drawn on `ctx` (in its px, after `map` takes a mark's points there), with the gap's size by each when given; in the canvas's colours. */
  draw(ctx: CanvasRenderingContext2D, along: "x" | "y", marks: readonly GapMarkAt[], size: string | null, map: (x: number, y: number) => readonly [number, number]): void;
}
/** Equal spacing during one Move or Transform drag: the box of what moves at the start, the other layers' boxes, the catches held and the marks shown. */
interface MoveGap { box: Box; targets: Box[]; marks: { x?: readonly GapMarkAt[]; y?: readonly GapMarkAt[]; xs?: string; ys?: string } | null; heldX: GapCatch | null; heldY: GapCatch | null }

/** A limit on the Colour panel's disc (the gamut mask): places -1 to 1 across it, hue 0 along +x, hues clockwise. */
export interface DiscLimit {
  allows(ux: number, uy: number): boolean;
  draw(g: CanvasRenderingContext2D, px: number): void;
}
export interface PaintingHost {
  /** Run an action as its command (`painting.<action>`); it comes back to `act`. */
  runCommand(action: PaintingAction, options?: Record<string, unknown>): void;
  /** The app's command palette opened, to find any action by its name (the original's action search). */
  findCommand(): void;
  /** The panels' title bars shown, hidden, or (undefined) turned the other way (the workspace's Docker title bars). */
  panelTitles(on?: boolean): void;
  /** An icon's markup, by its name. */
  icon(name: string): string;
  /** The app's value chips, as the canvas view's Properties bar: the options bar's. */
  chips: OptionChips;
  /** The app's own rows of settings in `el` (a range and its number, a tick, a choice), as its other panels of settings draw them. */
  settingRows(el: HTMLElement, o: SettingRowsOptions): { build(): void; sync(): void };
  /** The app's own dialog with this markup, shown without holding the rest of the window, gone from the page once closed. */
  dialog(o: { className: string; testid: string; titleId: string; html: string; /** Left open beside the work (painting goes on under it); else it holds the rest until it is closed. */ free?: true }): HTMLDialogElement;
  /** The app's tree: a row's guide lines, and the arrow of a row that folds (or its room). */
  treeGuides(depth: number, last: boolean, conts: readonly boolean[]): string;
  treeSlot(at: { hasKids: boolean; open: boolean }, attrs: string): string;
  /**
   * The colour picker, in `el`, showing `value`; `pick` is told the colour chosen. Its eyedropper reads the painting through `eye` (where
   * the painting is under the pointer) and keeps its settings there. Gives back a way to show another colour in it, and to draw its
   * settings again.
   */
  /** `tools`: where the picker's own buttons go (the Colour panel's title bar, as every panel's own buttons). */
  colourPicker(el: HTMLElement, value: string, pick: (hex: string) => void, eye: PickerEye, tools: HTMLElement): { show(hex: string): void; refresh(): void; limit(l: DiscLimit | null): void };
  /** A sampled colour mixed into `current` as the original's colour sampler does: `blend` % of it, by its alpha (the picker's own maths). */
  blendSample(current: string, c: readonly [number, number, number, number], blend: number): string;
  /** The main colours of a picture's pixels, the most common first (for the Colour panel's colours from the image). */
  mainColours(rgba: Uint8ClampedArray, count: number): string[];
  /** A colour's swatch as the colour picker draws it, and a list of them copied as its own are (long press, right click, Ctrl+C). */
  swatchHtml(hex: string): string;
  copySwatches(area: HTMLElement): void;
  /** The app's colour popover at `anchor` (named `name`), showing `value`; `pick` is told each colour as it changes. */
  chooseColour(anchor: HTMLElement, name: string, value: string, pick: (hex: string) => void): void;
  /** canvast's selection box (its look, its round turn handle, the tag naming a handle), for the reference images. */
  gizmo: RefGizmo;
  /** canvast's equal spacing (its catch and its marks, as on the canvas), for the Move and Transform tools. */
  gaps: GapSnapper;
  /** A menu at `anchor`: each row runs its action (`painting.<action>`) with its options. */
  /** `again`: the menu stays open after a pick, its rows read anew (a settings menu). */
  menu(anchor: HTMLElement, title: string, rows: readonly PaintMenuRow[], again?: () => readonly PaintMenuRow[]): void;
  /** A picture of the library, chosen in a list at `anchor` (null: none chosen). */
  pickPicture(anchor: HTMLElement): Promise<{ hash: string; name: string } | null>;
  /** A library picture's pixels (null when it cannot be read). */
  loadPicture(hash: string): Promise<ImageBitmap | null>;
  /** A panel floated at the pointer (the dock's own floating window, placed by the caller with `panelTo`), or null. */
  panelHere(id: PanelId): HTMLElement | null;
  /** A floating panel's window to a place of the page (its top left, client px). */
  panelTo(id: PanelId, left: number, top: number): void;
  /** The window of a panel floated at the pointer, as drawn now; null once the person docked or closed it. */
  panelWindow(id: PanelId): HTMLElement | null;
  /** A mark on its window: pinned ("on"), away from its pinned place ("away"), or none. */
  panelMark(id: PanelId, pin: string | null): void;
  /** A floating panel put back where it was (all of them: no id). */
  putBack(id?: PanelId): void;
  /** Whether a panel shows in its place (not hidden, not floating). */
  panelShown(id: PanelId): boolean;
  /** A setting of the tool kept by the host (`pieScale`, `quickPress`, `wheel`… without "painting."), and being told when one changes. */
  setting(name: string): unknown;
  onSetting(fn: (name: string) => void): void;
  /** The tool's keys changed (a pie was made or deleted): the host lists them again. */
  keysChanged(): void;
  /** Keep the quick keys as edited (the pies). */
  keepQuick(json: string): void;
  /** Change one of the tool's settings (the pressure curve becomes Custom when it is drawn). */
  keepSetting(name: string, value: unknown): void;
  /** What the tool keeps between sessions (its brushes, colours, curve), and keeping it. */
  prefs(): string;
  keepPrefs(json: string): void;
  /** Read a brought-in brush listed from the resource index, when it is picked (the error, or null once it can be used). */
  loadBrush(id: string): Promise<string | null>;
  /** The gradients of the resource folder (and its bundles): each one's id, name, file name, and its bytes when wanted. */
  /** What comes with the app, by kind (each by the id its list uses): never deleted. */
  builtIns(): Promise<Record<"presets" | "patterns" | "gradients" | "palettes" | "gamutmasks", string[]>>;
  gradientFiles(): Promise<Array<{ id: string; name: string; file: string; bytes: () => Promise<Uint8Array | null> }>>;
  /** The patterns of the resource folder (and its bundles): each one's id, file name, and its bytes when wanted. */
  patternFiles(): Promise<Array<{ id: string; name: string; bytes: () => Promise<Uint8Array | null> }>>;
  /** The app's theme (Settings › Themes). */
  theme(): string;
  /** The workspace files of the resource folder (Manage Resources' Workspaces), each deleted from the lists or not. */
  workspaceFiles(): Promise<Array<{ name: string; file: string; off: boolean }>>;
  /** A workspace deleted from the lists or put back (the command painting.workspace). */
  workspaceActive(name: string, on: boolean): void;
  /** File › Open Recent: the paintings opened or saved lately, newest first, with their names now. */
  recentPaintings(): Promise<Array<{ hash: string; name: string }>>;
  /** The resource folder's tip pictures (brush tip files and pictures), by name, each read when asked. */
  tipFiles(): Promise<Array<{ name: string; bytes: () => Promise<Uint8Array | null> }>>;
  /** The palettes of the resource folder (and its bundles): each one's id, name, file name, and its colours when wanted. */
  paletteFiles(): Promise<Array<{ id: string; name: string; file: string; read: () => Promise<FilterPalette | null>; doc: () => Promise<PaletteDoc | null>; own: boolean }>>;
  /** A palette's files saved into the resource folder's palettes (a new version of its own file there when it has one); an error, or null. */
  savePalette(file: string, parts: ReadonlyArray<readonly [string, string]>): Promise<string | null>;
  /** A palette's file downloaded to the device; whether it was. */
  exportPalette(file: string): Promise<boolean>;
  /** The layer style libraries (.asl) of the resource folder (and its bundles): each one's file name, whether it is its own file there, and its bytes. */
  styleFiles(): Promise<Array<{ file: string; own: boolean; bytes: () => Promise<Uint8Array | null> }>>;
  /** A layer style library saved into the resource folder's asl folder (a new version of its own file there); an error, or null. */
  saveStyles(file: string, bytes: Uint8Array): Promise<string | null>;
  /** Bytes downloaded to the device as a file; whether they were. */
  download(file: string, bytes: Uint8Array): boolean;
  /** The gamut masks of the resource folder (and its bundles): each one's file name, title, and its SVG when wanted. */
  gamutMaskFiles(): Promise<MaskItem[]>;
  /** A gamut mask's files zipped into the resource folder's gamutmasks (a new version of its own file there when it has one); an error, or null. */
  saveGamutMask(file: string, parts: ReadonlyArray<readonly [string, Blob]>): Promise<string | null>;
  /** The resource folder's files of a kind (its subfolder) shown in the Library; an error, or null. */
  showResources(kind: string): Promise<string | null>;
  /** The bundles of the resource folder, off ones too: each one's file name and its facts when wanted. */
  bundleFiles(): Promise<Array<{ file: string; info: () => Promise<BundleInfo | null> }>>;
  /** The resource folder read again (after a bundle is turned on or off). */
  rereadResources(): Promise<void>;
  /** One of these chosen in the app's picker of library items, by its picture and name; null when it is closed. */
  pickResource(anchor: HTMLElement, items: ReadonlyArray<{ id: string; name: string; thumb: () => Promise<Blob | undefined> }>, noun: [string, string]): Promise<string | null>;
  /** A whole number asked for in a small window (`title`, the line `label`), from `min` to `max`; null when it is closed. */
  askNumber(title: string, label: string, value: number, min: number, max: number): Promise<number | null>;
  /** A line of text asked for in the app's own dialog (null: cancelled). */
  askText(title: string, label: string, value: string): Promise<string | null>;
  /** A line for the person (a notice). */
  say(text: string): void;
  /** A PNG put on the system clipboard, as the app copies pictures (false: it could not be). */
  writeClipboard(png: Blob): Promise<boolean>;
  /** A vector layer's items (the app's JSON) drawn the painting's size, from its top left (null: they cannot be drawn). */
  vectorPicture?(items: string, width: number, height: number): Promise<Canvas | null>;
  /** The items with the selection's outline added as a path (Convert to Shape), or null when it has none. */
  vectorShape?(items: string, alpha: Uint8Array, width: number, height: number, colour: string): string | null;
  /** A vector layer's items as an SVG page of that size (null: nothing to draw). */
  vectorSvg?(items: string, width: number, height: number): string | null;
  /** The app's own tools on a vector layer's items, over the stage, seen as the painting is (null: they cannot be shown). */
  vectorEdit?(o: VectorEditOptions): VectorEditor | null;
}

/** What the app's tools on a vector layer are given: the items, where the painting is seen, and where their changes go. */
export interface VectorEditOptions {
  stage: HTMLElement;
  items: string;
  width: number;
  height: number;
  pose: ViewPose;
  /** Where the app's own tools go while it is edited: the toolbox (one set of tools, as the original's toolbox on a vector layer). */
  tools: HTMLElement;
  /** The items as a change left them, and its name: one undo step of the painting. */
  commit(items: unknown[], title: string): void;
  undo(): void;
  redo(): void;
  /** The view was moved, zoomed or turned by the app's tools. */
  posed(p: ViewPose): void;
  /** The selection there changed: the first selected shape's plain fill, #rrggbb. */
  picked(hex: string): void;
  /** What its magnet catches on besides its own items, in the painting's pixels: the painting's edges, the other layers' content. */
  snapBoxes(): ReadonlyArray<{ x0: number; y0: number; x1: number; y1: number }>;
}
export interface VectorEditor {
  /** The painting is seen from elsewhere now. */
  pose(p: ViewPose): void;
  /** The items changed outside it (undo, redo). */
  items(json: string): void;
  /** Whether the app's tools have the keys; with a key, whether they take that one (a key none of their tools listens for is left to the
   *  painting's view, while no text is typed there). */
  keys(e?: KeyboardEvent): boolean;
  /** The selected shapes filled with a colour, by the app's own fill (false: nothing is selected there). */
  fill(hex: string): boolean;
  /** For tests: the tool in use there and how many items it holds. */
  info?(): { tool: string; items: number; box?: { x0: number; y0: number; x1: number; y1: number } | null };
  close(): void;
}

/** The view's own choices, kept with the host's settings. */
interface Prefs {
  /** 2: the stabilizer off and the curve straight by default (the first version's were 15 % and a bent curve). */
  v: number;
  brush: string;
  sizes: Record<string, number>;
  opacities: Record<string, number>;
  colour: string;
  second: string;
  recent: string[];
  curve: Curve;
  /** The freehand brush's smoothing (Tool Options). */
  smoothing: SmoothingOptions;
  /** What a new selection does to the one there, when no key changes it (Tool Options of the selection tools). */
  selectAction: SelectMode;
  every: number;
  /** The timelapse's pictures: their size (0 whole, 1 half, 2 a quarter) and quality (1 to 100), as the original's Recorder. */
  recRes: number;
  recQuality: number;
  /** How a timelapse is exported (the original's Recorder export), its kind and the Library folder it goes to ("": the paintings' folder). */
  film: FilmOptions & { format: "gif" | "video"; folder: string };
  /** Each brush's blending mode and tip turn, when not the default. */
  /** Each brush's blending mode picked: one of the brush bar's, or any of the layer's modes (a pie of the original's 129). */
  blends: Record<string, string>;
  angles: Record<string, number>;
  /** The brush chosen before this one (/ goes back to it). */
  last: string;
  /** Each brush's pressure switches, when changed: at no pressure, the part of the size or opacity left (null: off). */
  pressure: Record<string, { size?: number | null; opacity?: number | null }>;
  /** The brushes panel's tag ("": all). */
  tag: string;
  /** Brush tags of your own, as the original's: each its brushes by id (a bundle's tag, once changed, is one of these, by its name). */
  ownTags: Array<{ name: string; brushes: string[] }>;
  /** Bundles' tags deleted. */
  hiddenTags: string[];
  /** The current pattern (the Patterns panel's pick), by its file name ("grain": the app's own paper grain). */
  pattern: string;
  /** How far the selection bar was dragged from its place, px. */
  barAt: { dx: number; dy: number };
  /** The brushes listed as pictures alone (the original's Thumbnails) or with their names (Details). */
  brushView: "thumbnails" | "details";
  /** The brush list's pictures, px. */
  brushThumb: number;
  /** Brush Preset History: the brushes used last, how they move, how many are kept. */
  presetHistory: PresetHistory;
  /** Cumulative undo (the Undo History panel's menu), off as the original starts. */
  cumulative: CumulativeUndo & { on: boolean };
  /** How the Layers panel shows its rows (its settings menu). */
  layers: LayersLook;
  /** The filter window: its list of filters shown, and the painting previewing the filter. */
  filterList: boolean;
  filterPreview: boolean;
  /** The toolbox: its icon size, px (0: by the screen's width), and the way its rows fill (auto: from the side it is docked on). */
  toolbox: { icon: number; dir: "auto" | "ltr" | "rtl" };
  /** The Fill tool's options, and each selection tool's own (Tool Options). */
  fill: FillOptions;
  selectTools: Record<SelectTool, SelectToolOptions>;
  /** Each shape tool's options, and the rectangle and ellipse selections' sizes (their locks and sizes are not kept, as the original's). */
  shapes: Record<ShapeTool, ShapeOptions>;
  /** The Gradient tool's options, and the gradient in use. */
  gradientTool: GradientOptions;
  /** The Crop tool's Center, Grow, decoration and what it applies to (its rectangle's locks are not kept, as the original's). */
  crop: CropOptions;
  /** The brush editor's three switches, as the original's: the eraser keeps its own size, its own opacity; a brush's changes are kept
   * while another brush is used (Temporarily Save Tweaks To Presets). */
  editorSwitches: { eraserSize: boolean; eraserOpacity: boolean; tweaks: boolean };
  /** Each brush's size and opacity kept for the brush and for the eraser, while the eraser switches are on. */
  eraserSaved: Record<string, { bs?: number; es?: number; bo?: number; eo?: number }>;
  /** The brush editor's side panels shown (the original keeps them shown at first). */
  editorPanels: { scratchpad: boolean; presets: boolean; engine: string };
  /** Brushes taken out of the lists (Delete preset, as the original's: its file is kept). */
  removed: string[];
  /** The Transform tool's switches: scale keeps its ratio; scale and the like go about the pivot (Alt the other way). */
  transformTool: { keepAspect: boolean; aroundPivot: boolean; mode: TransformMode; warpType: WarpType; alpha: number; density: number; custom: boolean; granularity: number; previewGranularity: number; liquifyMode: LiquifyMode; liquify: Record<LiquifyMode, LiquifyOptions>; meshShowHandles: boolean; meshSymmetrical: boolean; meshScaleHandles: boolean };
  multibrush: MultiOptions;
  dyna: DynaOptions;
  magnetic: MagneticOptions;
  /** The Enclose and Fill tool's options. */
  enclose: EncloseOptions;
  smartPatch: SmartPatchOptions;
  /** The Assistant tool's kind a click adds, and Limit assistant to area. */
  assistTool: { type: AssistantKind; local: boolean };
  /** How the grid and the guides look, what else snaps, the rulers and the pixel grid (the original keeps these for the whole program). */
  gridLook: GridLook;
  guidesLook: GuidesLook;
  snap: SnapConfig;
  rulers: { show: boolean; track: boolean; pixelGrid: boolean };
  /** The Overview panel's Pin navigation controls (the original keeps it for the whole program). */
  overviewPin: boolean;
  /** View › Show Status Bar (on at first, as the original's). */
  statusBar: boolean;
  /** The Layer Styles window's page shown last (kept for next time, as the original's). */
  stylePage: string;
  /** The palette the Palette panel shows, by its name (as the original keeps its default palette), and the palettes taken out of the lists. */
  palette: string;
  palettesRemoved: string[];
  /** The Digital Colors Mixer's colours and sliders (the original keeps them with the workspace). */
  mixer: MixerState;
  /** The Task Sets panel's kept sets. */
  taskSets: TaskSet[];
  artistic: ArtisticState;
  gamut: GamutState;
  /** The On-Canvas Brush Editor's properties chosen per engine (an engine left out: the original's choice). */
  hud: Record<string, string[]>;
  /** Bundles turned off (by file name): their resources are not read. */
  bundlesOff: string[];
  /** The Color Sampler's options. */
  sampler: SamplerOptions;
  /** The Measure tool's unit. */
  measureUnit: MeasureUnit;
  /** The painting bar's items in order, as Configure Toolbars leaves them (null: as it comes). */
  toolbar: string[] | null;
  /** Patterns (by name) and gradients (by id) deleted in Manage Resources: out of the lists, their files kept. */
  resRemoved: { patterns: string[]; gradients: string[] };
  /** The original's switches that only an action changes (each from a pie of actions): Instant Preview (on as the original starts), the
   *  brush outline's shape before Toggle Brush Outline turned it off, the selection shown as a mask, Force Palette Colours, Use Pen
   *  Pressure, the Move tool's coordinates, the panel the Docker Box showed last, the file and brush toolbars shown, and the eraser end's
   *  own brush and the pen's (Eraser Preset). */
  instantPreview: boolean;
  lastOutline: string;
  selMask: boolean;
  forcePalette: boolean;
  usePressure: boolean;
  moveCoords: boolean;
  dockerBox: string;
  bars: { fileBar: boolean; brushBar: boolean };
  devices: { pen: string; eraser: string };
}
/** The colour picker's smallest ring when it fits a short panel (as its own FIT_MIN). */
const COLOUR_RING_MIN = 80;
/** The pressure curves Settings > Painting offers; Custom is the one drawn in Tool options. */
const CURVES: Record<string, Curve> = {
  linear: DEFAULT_CURVE,
  soft: [[0, 0], [0.25, 0.45], [0.6, 0.82], [1, 1]],
  firm: [[0, 0], [0.4, 0.2], [0.75, 0.55], [1, 1]],
};
/** Strings of a kept list (anything else dropped). */
const strList = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string").slice(0, 5000) : []);
/** Kept cumulative undo settings, each within the original's limits (ms, and a count). */
function cleanCumulative(o: unknown): Prefs["cumulative"] {
  const c = (o ?? {}) as Record<string, unknown>, d = CUMULATIVE_DEFAULTS;
  const n = (v: unknown, lo: number, hi: number, def: number): number => (typeof v === "number" && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : def);
  return { on: c["on"] === true, timeout: n(c["timeout"], 3000, 600000, d.timeout), exclude: Math.round(n(c["exclude"], 1, 1000, d.exclude)), separation: n(c["separation"], 300, 60000, d.separation), duration: n(c["duration"], 300, 600000, d.duration) };
}
/** The largest Maximum brush size can be set to (the original's). */
const MAX_BRUSH_SIZE = 10000;
/** The kept export options of the timelapse, cleaned. */
function cleanFilmPrefs(v: unknown): Prefs["film"] {
  const o = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
  return { ...cleanFilm(o), format: o["format"] === "gif" ? "gif" : "video", folder: typeof o["folder"] === "string" ? o["folder"].trim().slice(0, 60) : "" };
}
const DEFAULT_PREFS: Prefs = { v: 2, ownTags: [], hiddenTags: [], brush: FIRST_BRUSH, sizes: {}, opacities: {}, colour: "#24242a", second: "#f2efe8", recent: [], curve: DEFAULT_CURVE, smoothing: cleanSmoothing(undefined), selectAction: "replace", every: 4, recRes: 0, recQuality: 80, film: { ...FILM_DEFAULTS, format: "video", folder: "" }, blends: {}, angles: {}, last: "round-soft", pressure: {}, tag: "", pattern: "grain", barAt: { dx: 0, dy: 0 }, filterList: false, filterPreview: true, brushView: "thumbnails", brushThumb: BRUSH_THUMB.def, layers: cleanLook(undefined), presetHistory: { ids: [], order: "static", limit: 10 }, cumulative: { on: false, ...CUMULATIVE_DEFAULTS }, toolbox: { icon: 0, dir: "auto" }, fill: FILL_DEFAULTS, selectTools: Object.fromEntries(SELECT_TOOLS.map((t) => [t, selectDefaults(t)])) as Record<SelectTool, SelectToolOptions>, shapes: Object.fromEntries(SHAPE_TOOLS.map((t) => [t, SHAPE_DEFAULTS])) as Record<ShapeTool, ShapeOptions>, gradientTool: GRADIENT_DEFAULTS, crop: CROP_DEFAULTS, editorSwitches: { eraserSize: false, eraserOpacity: false, tweaks: true }, eraserSaved: {}, editorPanels: { scratchpad: true, presets: true, engine: "all" }, removed: [], transformTool: { keepAspect: false, aroundPivot: false, mode: "free", warpType: "rigid", alpha: 1, density: 3, custom: false, granularity: 8, previewGranularity: 16, liquifyMode: "move", liquify: Object.fromEntries(LIQUIFY_MODES.map((m) => [m, cleanLiquify(undefined)])) as Record<LiquifyMode, LiquifyOptions>, meshShowHandles: true, meshSymmetrical: true, meshScaleHandles: false }, multibrush: MULTI_DEFAULTS, dyna: DYNA_DEFAULTS, magnetic: MAGNETIC_DEFAULTS, enclose: ENCLOSE_DEFAULTS, smartPatch: SMART_PATCH_DEFAULTS, assistTool: { type: ASSISTANT_KINDS[0]![0], local: false }, gridLook: GRID_LOOK, guidesLook: GUIDES_LOOK, snap: SNAP_DEFAULTS, rulers: { show: false, track: true, pixelGrid: true }, overviewPin: true, statusBar: true, stylePage: "dropShadow", palette: "", palettesRemoved: [], mixer: mixerStart(), taskSets: [], artistic: artisticStart(), gamut: gamutStart(), hud: {}, bundlesOff: [], sampler: SAMPLER_DEFAULTS, measureUnit: "px", toolbar: null, resRemoved: { patterns: [], gradients: [] }, instantPreview: true, lastOutline: "", selMask: false, forcePalette: false, usePressure: true, moveCoords: false, dockerBox: "", bars: { fileBar: true, brushBar: true }, devices: { pen: "", eraser: "" } };
const HEX = /^#[0-9a-f]{6}$/i;

/** A brush the preferences may name: a starter brush, or one brought in from a file (read a moment after the view opens). */
const knownBrush = (id: string): boolean => !!brushById(id) || id.startsWith("file:");

/** A line's look kept in the workspace: its colour and type where they can be read, the default's otherwise. */
function lineOf<L extends { colour: string; type: LineType }>(v: unknown, d: L, types: readonly L["type"][]): L {
  const x = (v && typeof v === "object" ? v : {}) as { colour?: unknown; type?: unknown };
  return { colour: typeof x.colour === "string" && /^#[0-9a-f]{6}$/i.test(x.colour) ? x.colour.toLowerCase() : d.colour, type: types.includes(x.type as L["type"]) ? (x.type as L["type"]) : d.type } as L;
}
/** Saved settings with the app's first brushes' ids put as the presets that took their place (its brush, and what is kept by brush). */
function newBrushIds(o: Record<string, unknown>): void {
  const id = (v: unknown): unknown => (typeof v === "string" ? (OLD_BRUSH_IDS[v] ?? v) : v);
  const keys = (r: unknown): unknown => (r && typeof r === "object" && !Array.isArray(r) ? Object.fromEntries(Object.entries(r).map(([k, v]) => [id(k) as string, v])) : r);
  o["brush"] = id(o["brush"]);
  o["last"] = id(o["last"]);
  for (const k of ["sizes", "opacities", "blends", "angles", "pressure"]) o[k] = keys(o[k]);
  if (Array.isArray(o["removed"])) o["removed"] = o["removed"].map(id);
  const h = o["presetHistory"] as { ids?: unknown } | undefined;
  if (h && Array.isArray(h.ids)) h.ids = h.ids.map(id);
  if (Array.isArray(o["ownTags"])) for (const t of o["ownTags"] as Array<{ brushes?: unknown }>) if (t && Array.isArray(t.brushes)) t.brushes = t.brushes.map(id);
}
function readPrefs(raw: string): Prefs {
  try {
    const o = JSON.parse(raw || "{}") as Partial<Prefs>;
    newBrushIds(o as Record<string, unknown>);
    const nums = (r: unknown, lo: number, hi: number): Record<string, number> => Object.fromEntries(Object.entries(typeof r === "object" && r ? r : {}).filter(([k, v]) => knownBrush(k) && typeof v === "number" && v >= lo && v <= hi)) as Record<string, number>;
    const old = o.v !== 2; // (kept by the first version: its stabilizer and curve made short strokes late and light ones thin)
    return {
      v: 2,
      brush: typeof o.brush === "string" && knownBrush(o.brush) ? o.brush : DEFAULT_PREFS.brush,
      sizes: nums(o.sizes, 1, MAX_BRUSH_SIZE),
      opacities: nums(o.opacities, 0.01, 1),
      colour: typeof o.colour === "string" && HEX.test(o.colour) ? o.colour : DEFAULT_PREFS.colour,
      second: typeof o.second === "string" && HEX.test(o.second) ? o.second : DEFAULT_PREFS.second,
      recent: Array.isArray(o.recent) ? o.recent.filter((c): c is string => typeof c === "string" && HEX.test(c)).slice(0, 40) : [],
      curve: (old ? null : cleanCurve(o.curve)) ?? DEFAULT_CURVE,
      smoothing: cleanSmoothing(o.smoothing as Partial<Record<keyof SmoothingOptions, unknown>> | undefined),
      selectAction: (SELECT_MODES as readonly unknown[]).includes(o.selectAction) ? (o.selectAction as SelectMode) : "replace",
      every: typeof o.every === "number" && o.every >= 1 && o.every <= 64 ? Math.round(o.every) : DEFAULT_PREFS.every,
      recRes: o.recRes === 1 || o.recRes === 2 ? o.recRes : 0,
      recQuality: typeof o.recQuality === "number" && o.recQuality >= 1 && o.recQuality <= 100 ? Math.round(o.recQuality) : 80,
      film: cleanFilmPrefs(o.film),
      blends: Object.fromEntries(Object.entries(typeof o.blends === "object" && o.blends ? o.blends : {}).filter(([k, v]) => knownBrush(k) && v !== "erase" && knownLayerBlend(v))) as Record<string, string>,
      angles: nums(o.angles, 0, 360),
      last: typeof o.last === "string" && knownBrush(o.last) ? o.last : DEFAULT_PREFS.last,
      tag: typeof o.tag === "string" ? o.tag.slice(0, 80) : "",
      ownTags: Array.isArray(o.ownTags) ? o.ownTags.filter((t): t is { name: string; brushes: string[] } => !!t && typeof t.name === "string" && Array.isArray(t.brushes)).slice(0, 500).map((t) => ({ name: t.name.slice(0, 80), brushes: t.brushes.filter((x): x is string => typeof x === "string").slice(0, 5000) })) : [],
      hiddenTags: Array.isArray(o.hiddenTags) ? o.hiddenTags.filter((x): x is string => typeof x === "string").slice(0, 500) : [],
      pattern: typeof o.pattern === "string" && o.pattern ? o.pattern.slice(0, 200) : "grain",
      filterList: o.filterList === true,
      brushView: o.brushView === "details" ? "details" : "thumbnails",
      brushThumb: typeof o.brushThumb === "number" && Number.isFinite(o.brushThumb) ? Math.round(clamp(o.brushThumb, BRUSH_THUMB.min, BRUSH_THUMB.max)) : BRUSH_THUMB.def,
      presetHistory: cleanPresetHistory(o.presetHistory, knownBrush),
      cumulative: cleanCumulative(o.cumulative),
      layers: cleanLook(o.layers as Partial<Record<keyof LayersLook, unknown>> | undefined),
      filterPreview: o.filterPreview !== false,
      toolbox: { icon: toolIconOk(o.toolbox?.icon) ? o.toolbox!.icon : 0, dir: o.toolbox?.dir === "ltr" || o.toolbox?.dir === "rtl" ? o.toolbox.dir : "auto" },
      fill: cleanFill(o.fill as Partial<Record<keyof FillOptions, unknown>> | undefined),
      selectTools: Object.fromEntries(SELECT_TOOLS.map((t) => [t, cleanSelect(t, (o.selectTools as Record<string, Partial<Record<keyof SelectToolOptions, unknown>>> | undefined)?.[t])])) as Record<SelectTool, SelectToolOptions>,
      shapes: Object.fromEntries(
        SHAPE_TOOLS.map((t) => {
          const { lockRatio: _r, ratio: _a, lockWidth: _w, width: _x, lockHeight: _h, height: _y, ...kept } = (o.shapes as Record<string, Partial<Record<keyof ShapeOptions, unknown>>> | undefined)?.[t] ?? {};
          return [t, cleanShape(kept)];
        }),
      ) as Record<ShapeTool, ShapeOptions>,
      gradientTool: cleanGradientOptions(o.gradientTool as Partial<Record<keyof GradientOptions, unknown>> | undefined),
      crop: cleanCrop(o.crop as Partial<Record<keyof CropOptions, unknown>> | undefined),
      editorPanels: { scratchpad: o.editorPanels?.scratchpad !== false, presets: o.editorPanels?.presets !== false, engine: typeof o.editorPanels?.engine === "string" && (o.editorPanels.engine === "all" || o.editorPanels.engine in ENGINE_NAMES) ? o.editorPanels.engine : "all" },
      transformTool: { keepAspect: o.transformTool?.keepAspect === true, aroundPivot: o.transformTool?.aroundPivot === true, mode: (TRANSFORM_MODES as readonly unknown[]).includes(o.transformTool?.mode) ? o.transformTool!.mode! : "free", warpType: (WARP_TYPES as readonly unknown[]).includes(o.transformTool?.warpType) ? o.transformTool!.warpType! : "rigid", alpha: typeof o.transformTool?.alpha === "number" && Number.isFinite(o.transformTool.alpha) ? clamp(o.transformTool.alpha, 0, 10) : 1, density: typeof o.transformTool?.density === "number" && Number.isFinite(o.transformTool.density) ? Math.round(clamp(o.transformTool.density, 2, 30)) : 3, custom: o.transformTool?.custom === true, granularity: GRANULARITIES.includes(o.transformTool?.granularity as number) ? o.transformTool!.granularity! : 8, previewGranularity: GRANULARITIES.includes(o.transformTool?.previewGranularity as number) ? o.transformTool!.previewGranularity! : 16, liquifyMode: LIQUIFY_MODES.includes(o.transformTool?.liquifyMode as LiquifyMode) ? o.transformTool!.liquifyMode! : "move", liquify: Object.fromEntries(LIQUIFY_MODES.map((m) => [m, cleanLiquify(o.transformTool?.liquify?.[m])])) as Record<LiquifyMode, LiquifyOptions>, meshShowHandles: o.transformTool?.meshShowHandles !== false, meshSymmetrical: o.transformTool?.meshSymmetrical !== false, meshScaleHandles: o.transformTool?.meshScaleHandles === true },
      magnetic: cleanMagnetic(o.magnetic as Partial<Record<keyof MagneticOptions, unknown>> | undefined),
      enclose: cleanEnclose(o.enclose as Partial<Record<keyof EncloseOptions, unknown>> | undefined),
      smartPatch: cleanSmartPatch(o.smartPatch as Partial<Record<keyof SmartPatchOptions, unknown>> | undefined),
      assistTool: { type: ASSISTANT_KINDS.some((k) => k[0] === o.assistTool?.type) ? o.assistTool!.type : ASSISTANT_KINDS[0]![0], local: o.assistTool?.local === true },
      gridLook: ((): GridLook => {
        const g = (o.gridLook ?? {}) as Partial<Record<keyof GridLook, unknown>>, t3 = ["solid", "dashed", "dotted"] as const;
        return { main: lineOf(g.main, GRID_LOOK.main, t3), sub: lineOf(g.sub, GRID_LOOK.sub, t3), vertical: lineOf(g.vertical, GRID_LOOK.vertical, [...t3, "none"]) };
      })(),
      guidesLook: lineOf(o.guidesLook, GUIDES_LOOK, ["solid", "dashed", "dotted"]),
      snap: { imageBounds: o.snap?.imageBounds === true, imageCenter: o.snap?.imageCenter === true, toPixel: o.snap?.toPixel === true },
      rulers: { show: o.rulers?.show === true, track: o.rulers?.track !== false, pixelGrid: o.rulers?.pixelGrid !== false },
      overviewPin: o.overviewPin !== false,
      statusBar: o.statusBar !== false,
      stylePage: typeof o.stylePage === "string" && o.stylePage.length < 40 ? o.stylePage : "dropShadow",
      palette: typeof o.palette === "string" ? o.palette.slice(0, 200) : "",
      palettesRemoved: Array.isArray(o.palettesRemoved) ? o.palettesRemoved.filter((x): x is string => typeof x === "string").slice(0, 5000) : [],
      mixer: cleanMixer(o.mixer),
      taskSets: cleanTaskSets(o.taskSets, (a) => a in PAINTING_ACTIONS),
      artistic: cleanArtistic(o.artistic),
      gamut: cleanGamut(o.gamut),
      hud: cleanHud(o.hud),
      bundlesOff: strList(o.bundlesOff),
      sampler: cleanSampler(o.sampler),
      measureUnit: MEASURE_UNITS.some(([k]) => k === o.measureUnit) ? (o.measureUnit as MeasureUnit) : "px",
      toolbar: cleanBar(o.toolbar),
      resRemoved: { patterns: strList((o.resRemoved as { patterns?: unknown } | undefined)?.patterns), gradients: strList((o.resRemoved as { gradients?: unknown } | undefined)?.gradients) },
      instantPreview: o.instantPreview !== false,
      lastOutline: typeof o.lastOutline === "string" ? o.lastOutline.slice(0, 20) : "",
      selMask: o.selMask === true,
      forcePalette: o.forcePalette === true,
      usePressure: o.usePressure !== false,
      moveCoords: o.moveCoords === true,
      dockerBox: typeof o.dockerBox === "string" ? o.dockerBox.slice(0, 40) : "",
      bars: { fileBar: (o.bars as { fileBar?: unknown } | undefined)?.fileBar !== false, brushBar: (o.bars as { brushBar?: unknown } | undefined)?.brushBar !== false },
      devices: { pen: typeof o.devices?.pen === "string" && knownBrush(o.devices.pen) ? o.devices.pen : "", eraser: typeof o.devices?.eraser === "string" && knownBrush(o.devices.eraser) ? o.devices.eraser : "" },
      dyna: cleanDyna(o.dyna as Partial<Record<keyof DynaOptions, unknown>> | undefined),
      multibrush: cleanMulti(o.multibrush as Partial<Record<keyof MultiOptions, unknown>> | undefined),
      removed: Array.isArray(o.removed) ? o.removed.filter((x): x is string => typeof x === "string").slice(0, 5000) : [],
      editorSwitches: { eraserSize: o.editorSwitches?.eraserSize === true, eraserOpacity: o.editorSwitches?.eraserOpacity === true, tweaks: o.editorSwitches?.tweaks !== false },
      eraserSaved: Object.fromEntries(
        Object.entries(typeof o.eraserSaved === "object" && o.eraserSaved ? o.eraserSaved : {})
          .filter(([k, v]) => knownBrush(k) && v && typeof v === "object")
          .map(([k, v]) => [k, Object.fromEntries(Object.entries(v as Record<string, unknown>).filter(([kk, vv]) => ["bs", "es", "bo", "eo"].includes(kk) && typeof vv === "number" && vv > 0 && vv <= 1000))]),
      ),
      barAt: o.barAt && typeof o.barAt === "object" && Number.isFinite(o.barAt.dx) && Number.isFinite(o.barAt.dy) ? { dx: Math.max(-4000, Math.min(4000, o.barAt.dx)), dy: Math.max(-4000, Math.min(4000, o.barAt.dy)) } : { dx: 0, dy: 0 },
      pressure: Object.fromEntries(
        Object.entries(typeof o.pressure === "object" && o.pressure ? o.pressure : {})
          .filter(([k, v]) => knownBrush(k) && typeof v === "object" && v)
          .map(([k, v]) => {
            const part = (x: unknown): number | null | undefined => (x === null ? null : typeof x === "number" && x >= 0 && x <= 1 ? x : undefined);
            const s = part((v as Record<string, unknown>)["size"]), op = part((v as Record<string, unknown>)["opacity"]);
            return [k, { ...(s !== undefined ? { size: s } : {}), ...(op !== undefined ? { opacity: op } : {}) }];
          }),
      ),
    };
  } catch {
    return { ...DEFAULT_PREFS };
  }
}

/** The zoom levels the zoom box and its slider step through, in percent. */
const ZOOM_LEVELS = [1, 2, 3, 4, 5, 6, 8, 10, 12.5, 16.67, 20, 25, 33.33, 50, 66.67, 100, 133.33, 200, 300, 400, 600, 800, 1200, 1600, 2400, 3200];
const pct = (v: number): string => `${Math.round(v * 100) / 100}%`;

export type Tool = "brush" | "line" | "rectangle" | "oval" | "polygon" | "polyline" | "gradient" | "fill" | "enclose" | "smartPatch" | "colorize" | "multibrush" | "dyna" | "bezier" | "path" | "zoom" | "pan" | "measure" | "assistant" | "refImages" | "move" | "transform" | "crop" | "rect" | "ellipse" | "polygonal" | "lasso" | "contiguous" | "similar" | "bezierSelect" | "magnetic";
/**
 * The zoom levels the zoom keys and the wheel step through, as the original's: two to each doubling, with the thirds among them (…,
 * 50 %, 66.7 %, 100 %, 133 %, 200 % …), from `lo` to `hi`.
 */
export function zoomLevels(lo: number, hi: number, steps = 2): number[] {
  let k = steps / Math.LN2;
  const first = Math.ceil(Math.log(lo) * k), size = Math.floor(Math.log(hi) * k) - first + 1;
  if (size < 1) return [lo];
  const levels = new Array<number>(size).fill(0), snap = new Array<number>(steps).fill(0);
  if (steps > 1) {
    const third = Math.log(4 / 3) * k, i = Math.round(third);
    snap[(((i - first) % steps) + steps) % steps] = third - i;
  }
  k = 1 / k;
  for (let i = 0; i < steps; i++) {
    let f = Math.exp((i + first + snap[i]!) * k);
    f = Math.floor(f * 2 ** 48 + 0.5) / 2 ** 48;
    for (let j = i; j < size; j += steps, f *= 2) levels[j] = f;
  }
  return levels;
}
/** The next level up from `z` (`z` itself past the last), and the next one down. */
export const nextZoom = (z: number, levels: readonly number[]): number => {
  let i = 0;
  while (i < levels.length - 1 && z > levels[i]! - 1e-5) i++;
  return Math.max(z, levels[i]!);
};
export const prevZoom = (z: number, levels: readonly number[]): number => {
  let i = levels.length - 1;
  while (i > 0 && z < levels[i]! + 1e-5) i--;
  return Math.min(z, levels[i]!);
};

/** The toolbox's sections, in the original's order: each starts a new row, a line between two. */
const TOOL_SECTIONS = ["shape", "transform", "fill", "view", "select", "navigation"] as const;
/** The tools: each in its section of the toolbox, in the order of its place there (as the original's). */
const TOOLS: ReadonlyArray<{ id: Tool; name: string; icon: string; key: string; section: (typeof TOOL_SECTIONS)[number]; place: number }> = [
  { id: "brush", name: "Freehand brush", icon: "penBrush", key: "B", section: "shape", place: 0 },
  { id: "line", name: "Line", icon: "lineShape", key: "", section: "shape", place: 1 },
  { id: "rectangle", name: "Rectangle", icon: "rectangleHorizontal", key: "", section: "shape", place: 2 },
  { id: "oval", name: "Ellipse", icon: "ellipseShape", key: "", section: "shape", place: 3 },
  { id: "polygon", name: "Polygon", icon: "polygonShape", key: "", section: "shape", place: 4 },
  { id: "polyline", name: "Polyline", icon: "activity", key: "", section: "shape", place: 5 },
  { id: "bezier", name: "Bezier curve", icon: "spline", key: "", section: "shape", place: 6 },
  { id: "path", name: "Freehand path", icon: "pencilLine", key: "", section: "shape", place: 7 },
  { id: "dyna", name: "Dynamic brush", icon: "penLine", key: "", section: "shape", place: 10 },
  { id: "multibrush", name: "Multibrush", icon: "snowflake", key: "Q", section: "shape", place: 11 },
  { id: "gradient", name: "Gradient", icon: "paintLinear", key: "G", section: "fill", place: 1 },
  { id: "colorize", name: "Colourize mask", icon: "colorize", key: "", section: "fill", place: 3 },
  { id: "smartPatch", name: "Smart patch", icon: "smartPatch", key: "", section: "fill", place: 4 },
  { id: "fill", name: "Fill", icon: "paintBucket", key: "F", section: "fill", place: 14 },
  { id: "enclose", name: "Enclose and fill", icon: "encloseFill", key: "", section: "fill", place: 15 },
  { id: "zoom", name: "Zoom", icon: "zoomIn", key: "", section: "navigation", place: 0 },
  { id: "pan", name: "Pan", icon: "hand", key: "Space", section: "navigation", place: 2 },
  { id: "assistant", name: "Assistant", icon: "draftingCompass", key: "", section: "view", place: 0 },
  { id: "measure", name: "Measure", icon: "rulerIcon", key: "", section: "view", place: 1 },
  { id: "refImages", name: "Reference Images", icon: "images", key: "", section: "view", place: 2 },
  { id: "transform", name: "Transform", icon: "scaling", key: "Ctrl+T", section: "transform", place: 2 },
  { id: "move", name: "Move", icon: "move", key: "T", section: "transform", place: 3 },
  { id: "crop", name: "Crop", icon: "crop", key: "C", section: "transform", place: 11 },
  { id: "rect", name: "Rectangular selection", icon: "boxSelect", key: "Ctrl+R", section: "select", place: 0 },
  { id: "ellipse", name: "Elliptical selection", icon: "circleDashed", key: "J", section: "select", place: 1 },
  { id: "polygonal", name: "Polygonal selection", icon: "vectorPolygon", key: "", section: "select", place: 2 },
  { id: "lasso", name: "Freehand selection", icon: "lassoSelect", key: "", section: "select", place: 3 },
  { id: "contiguous", name: "Contiguous selection", icon: "wandSparkles", key: "", section: "select", place: 4 },
  { id: "similar", name: "Similar colour selection", icon: "droplets", key: "", section: "select", place: 5 },
  { id: "bezierSelect", name: "Bezier curve selection", icon: "penTool", key: "", section: "select", place: 6 },
  { id: "magnetic", name: "Magnetic selection", icon: "magnet", key: "", section: "select", place: 7 },
];
/**
 * Tools of one family sharing one button in the toolbox, as the canvas view's Shape: the button shows the family's tool last picked
 * (at first its first tool here) and picks it; the bar of its tools beside it (the canvas's look) opens only from the button, never by
 * itself (at start, or from a key), and closes when another tool is picked. The selection tools are one family, as the original's
 * toolbox keeps them in one section; the freehand lasso is the one it starts on.
 */
const TOOL_FAMILIES: ReadonlyArray<{ id: string; name: string; tools: readonly Tool[] }> = [
  { id: "brushes", name: "Brushes", tools: ["brush", "dyna", "multibrush"] },
  { id: "shapes", name: "Shapes", tools: ["line", "rectangle", "oval", "polygon", "polyline", "bezier", "path"] },
  { id: "fills", name: "Fills", tools: ["fill", "enclose"] },
  { id: "selections", name: "Selections", tools: ["lasso", "rect", "ellipse", "polygonal", "contiguous", "similar", "bezierSelect", "magnetic"] },
];
/** The tools that show the brush outline at the pointer (as the original's); Enclose and fill too, with its Brush method (its circle). */
const OUTLINE_TOOLS: ReadonlySet<Tool> = new Set(["brush", "multibrush", "dyna", "line", "rectangle", "oval", "smartPatch", "colorize"]);
/** The tools that paint freehand strokes with the brush. */
/** The shape tools that paint their outline with the brush (Shift and a drag before one is begun sizes it). */
const BRUSH_SHAPES: ReadonlySet<Tool> = new Set<Tool>(["line", "rectangle", "oval", "polygon", "polyline", "bezier", "path"]);
const freehand = (t: Tool): boolean => t === "brush" || t === "multibrush" || t === "dyna" || t === "colorize";
/** The toolbox's icon size, px (its right-click menu's slider), from the original's smallest to its largest; a button is its icon and 10 px. */
const TOOL_ICON_MIN = 12, TOOL_ICON_MAX = 64;
const toolIconOk = (v: unknown): v is number => typeof v === "number" && Number.isInteger(v) && v >= TOOL_ICON_MIN && v <= TOOL_ICON_MAX;
/** The toolbox's icon size at first, by the screen's width, as the original's. */
const defaultToolIcon = (w: number): number => (w <= 1024 ? 12 : w <= 1377 ? 14 : w <= 1920 ? 16 : 22);
/** The actions a pie of actions can hold: the Transform tool in each of its modes (the tool, then its mode, as the original's transform mode
 *  actions), then every other one of the list (`pieActions`): what each is called, its group, its icon, and the command it runs. */
const PIE_ACTIONS: ReadonlyArray<{ id: string; name: string; group: string; icon: string; words: string; does: [PaintingAction, Record<string, unknown>?]; then?: [PaintingAction, Record<string, unknown>]; /** a menu at the pointer in place of the command (the original's Themes menu) */ menu?: "themes" }> = [
  ...([["free", "Free", "scaling"], ["perspective", "Perspective", "perspective"], ["warp", "Warp", "warpGrid"], ["cage", "Cage", "cage"], ["liquify", "Liquify", "push"], ["mesh", "Mesh", "bezierMesh"]] as const).map(
    ([mode, name, icon]) => ({ id: `transform.${mode}`, name, group: "Transform modes", icon, words: `transform ${mode}`, does: ["tool", { tool: "transform" }] as [PaintingAction, Record<string, unknown>], then: ["transformOptions", { mode }] as [PaintingAction, Record<string, unknown>] }),
  ),
  ...pieActions().map((x) => ({ id: x.id, name: x.name, group: x.group, icon: x.icon, words: x.words, does: [x.run, x.opts] as [PaintingAction, Record<string, unknown>?], ...(x.id === "theme:menu=true" ? { menu: "themes" as const } : {}) })),
];

/** The app's themes, as the original's Settings › Themes lists its own. */
const THEMES = [["system", "System", "As your computer"], ["light", "Light", "Light colours"], ["dark", "Dark", "Dark colours"]] as const;
const esc = (s: string): string => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v));
const fail = (error: string): Done => ({ ok: false, error });
/** The first option given that is not of the kind its cleaned setting is (an object for a list, a word for a number), as a reason; null: all fit. */
const misfit = (given: Record<string, unknown>, cleaned: object): string | null => {
  const kind = (v: unknown): string => (Array.isArray(v) ? "list" : v === null ? "null" : typeof v);
  for (const [k, v] of Object.entries(given)) if (k in cleaned && kind(v) !== kind((cleaned as Record<string, unknown>)[k])) return `"${k}" is a ${kind((cleaned as Record<string, unknown>)[k])}.`;
  return null;
};
const ok: Done = { ok: true };

/** Where the painting is on the screen: the painting's point at the stage's centre, the zoom, the turn and whether it is mirrored. */
export interface ViewPose {
  cx: number;
  cy: number;
  zoom: number;
  angle: number;
  mirror: boolean;
}

/** A menu row as a command palette entry: its name, the menus it is in, and what it does. */
export interface PaletteRow {
  title: string;
  hint: string;
  icon: string;
  /** The menus it is in ("View › Snap To"). */
  path: string;
  does: readonly [PaintingAction, Record<string, unknown>?];
  /** Why it cannot run now. */
  off?: string;
}

export interface PaintingApp {
  readonly root: HTMLElement;
  /** A command used from the interface (the host tells): the Task Sets panel keeps it while Record is on. */
  taskSeen(a: PaintingAction, o: Record<string, unknown>): void;
  /** Every row of the menu bar that runs an action, as it is now: the command palette lists each (as the original's action search). */
  paletteRows(): readonly PaletteRow[];
  /** The values an action's option takes, with their names (each tool, brush, blending mode): one palette entry each; null: none. */
  choicesOf(a: PaintingAction, option: string): readonly { value: string; label: string }[] | null;
  readonly panels: Readonly<Record<PanelId, HTMLElement>>;
  /** The panels' action bars, for those that have one. */
  readonly bars: Readonly<Partial<Record<PanelId, HTMLElement>>>;
  /** The panels' own buttons for their title bars, for those that have them. */
  readonly tools: Readonly<Partial<Record<PanelId, HTMLElement>>>;
  /** What a panel shows under its action bar (the Layers panel's checkpoints, while its button shows them). */
  readonly extras: Readonly<Partial<Record<PanelId, HTMLElement>>>;
  /** The toolbox's smallest size and the width it takes at first (two columns, as the original's), px. */
  toolbox: { min(across: boolean): { w: number; h: number }; fit(across: boolean): number };
  /** A panel's smallest size where its own parts say it (its content never cut): the Colour panel, its ring at its smallest. */
  readonly mins: Readonly<Partial<Record<PanelId, () => { w: number; h: number }>>>;
  readonly painting: Painting | null;
  readonly recorder: Recorder;
  /** The host's note on the painting shown (its library item), kept with it while other paintings are open beside it. */
  tag: string | null;
  /** Whether a painting is open with this tag (its tab is then shown). */
  showTag(tag: string): boolean;
  /** The tabs drawn again, and with no painting open the start page (the view started with none). */
  showHome(): void;
  /** The library items of the open paintings, in their tabs' order (those never saved left out). */
  openTags(): string[];
  /** What was last cut or copied here, as one picture for the system clipboard (null: nothing, or nothing in it). */
  clipPicture(): HTMLCanvasElement | null;
  /** What was last cut or copied here, as itself: another one once something else is (null: nothing yet). */
  clipKey(): object | null;
  /** The painting flattened, at a size (Export Advanced's Resize: scaled after it is flattened, by a filter's id). */
  exportPicture(w: number, h: number, filter: string): HTMLCanvasElement;
  /** The tip of a layer's row, as the original's: its name, its picture and its switches (false: no such layer). */
  layerTip(id: string, box: HTMLElement): boolean;
  /** Whether it has changes not saved. */
  readonly unsaved: boolean;
  /** Whether the painting shown has another view open (closing this one then loses nothing). */
  readonly otherView: boolean;
  /** The quick keys: the pies, made, renamed and deleted by their own code. */
  readonly quick: Quick;
  /** The pies' values kept with this painting (its own pies: pie id → values). */
  localPies: Record<string, string[]>;
  /** Run an action (the command's `exec`). File actions are the host's: this answers false for them. */
  act(action: PaintingAction, options: Record<string, unknown>, allowPaint: boolean): Done;
  /** Show this painting in a tab of its own, beside the paintings open (the tab picked). */
  /** Opens a painting in a tab of its own; `changed`: not in the library yet (a copy), so it is saved before it is lost. */
  show(p: Painting, name: string, changed?: boolean): void;
  /** The painting was saved (as `name`). */
  saved(name: string): void;
  /** Its file was renamed to `name` (its changes not saved stay so). */
  retitle(name: string): void;
  /** Mark it as having changes not saved (an autosave copy opened in its file's place). */
  unsavedNow(): void;
  /** Its view is shown or hidden (pointer and keys are its own while shown). */
  visible(on: boolean): void;
  /** For tests and the debug hook. */
  state(): Record<string, unknown>;
  /** Export Images: each composition ticked for export, its name and the painting as it shows with it (null: no painting). */
  compositionPictures(): Array<{ name: string; canvas: Canvas }> | null;
  /** The timelapse's export options, with what is given here kept for next time (its folder "": the paintings' folder). */
  filmOptions(o: Record<string, unknown>): Prefs["film"];
  /** A small picture of a brush's stroke. */
  brushPreview(b: Brush, w: number, h: number): Canvas;
  /** The brush in use as the brush editor shows it (as changed), and its settings as a preset file would keep them. */
  presetNow(): { brush: Brush; settings: PresetSettings };
  /** The Save New Brush Preset window (name and thumbnail), as the original's; its OK runs brushSave with them. */
  openSavePreset(name: string): void;
  /** The Create New Document window, as the original's, showing what was kept; its Create runs new with what it shows. */
  openNewImage(kept: NewImageKept): void;
  /** The brush in use as its file has it, without its changes. */
  presetClean(): { brush: Brush; settings: PresetSettings };
  /** A brush's changes carried over to it under its new name (from one id to another where its file is a new one). */
  renamed(from: string, to: string, name: string): void;
  /** Brushes were brought in or taken away: the panels list them again. */
  brushesChanged(): void;
  /** Bundles turned off in Manage Resource Libraries (by file name): their resources are not read. */
  bundlesOff(): readonly string[];
  /** The painting's reference images as the original's reference images file's parts (its xml, then each picture); null when none. */
  referencesFile(): Promise<{ xml: string; parts: Array<[string, Blob]> } | null>;
  /** The painting's assistants as the original's assistants file; null when it has none. */
  assistantsXml(): string | null;
  readonly name: string;
  /** For tests: the RGBA of a pixel of a layer (or of the whole picture), and how much of the painting is selected (0 to 1). */
  pixel(x: number, y: number, layer?: string): number[] | null;
  /** For tests: the view's pixel over a point of the painting, as it is drawn now (through the graphics card or in 2D). */
  shownPixel(x: number, y: number): number[] | null;
  /** For tests: the picture's pixels that differ from it made again from the layers (`Painting.staleness`), once every stroke is kept. */
  staleness(): { pixels: number; box: Box | null } | null;
  /**
   * For tests: the points painted with a brush (`size` px) on the layer picked, in one go and a point and a square of a dab at a time as
   * the pen's queue paints them (shown now and then, in bands), each stroke thrown away after: how many of the layer's bytes differ between the two (null: it
   * could not paint).
   */
  strokePieces(points: number[][], brush: string, size: number, helpers?: boolean): number | null;
  /**
   * For tests: the strokes `before` painted in full, then `points` painted on a big brush's preview copy (`size` px) and in full: how far
   * apart the two look (the mean difference of the layer's colours, 0 to 255, where either has paint, the full one made as small as the
   * copy) and both pictures (PNG), each stroke thrown away after (null: it could not paint or has no preview).
   */
  previewLook(points: number[][], brush: string, size: number, before?: number[][][]): { diff: number; preview: string; full: string } | null;
  /** For tests: strokes on the graphics card even where the browser only imitates one. */
  selected(): number;
}

export function createPainting(host: PaintingHost): PaintingApp {
  const prefs = readPrefs(host.prefs());
  let kept = JSON.stringify(prefs);
  /** The preferences kept, only when they changed (not at every stroke: keeping them tells the whole app). */
  const keep = (): void => {
    const json = JSON.stringify(prefs);
    if (json === kept) return;
    kept = json;
    host.keepPrefs(json);
  };
  const I = (n: string): string => host.icon(n);
  // ---- gradients: the two the app always has, and those of the resource folder, each read when it is first chosen
  const gradientsRead = new Map<string, Gradient>(BUILTIN_GRADIENTS.map((g, i) => [`builtin:${i}`, g]));
  /** The gradient in use (null while it is being read, or when it cannot be). */
  const gradientNow = (): Gradient | null => gradientsRead.get(prefs.gradientTool.gradient) ?? null;
  const rgbaOf = (hex: string): Rgba => {
    const [r, g, b] = rgbOf(hex);
    return [r / 255, g / 255, b / 255, 1];
  };
  /** The gradient with the colours of the moment. */
  const gradientBaked = (g: Gradient): Gradient => bake(g, rgbaOf(prefs.colour), rgbaOf(prefs.second));
  /** Read a gradient of the resource folder (once): the error, or null. */
  async function readGradient(id: string): Promise<string | null> {
    if (gradientsRead.has(id)) return null;
    const f = (await host.gradientFiles()).find((x) => x.id === id);
    if (!f) return "That gradient is not in the resource folder.";
    const bytes = await f.bytes(), g = bytes ? readGradientFile(f.file, bytes) : null;
    if (!g) return `The gradient “${f.name}” could not be read.`;
    gradientsRead.set(id, { ...g, name: f.name });
    return null;
  }
  /** A gradient as CSS, `n` colours along it. */
  const gradientCss = (g: Gradient, n = 16): string => {
    const b = gradientBaked(g);
    return `linear-gradient(90deg, ${Array.from({ length: n }, (_, i) => {
      const c = gradientColourAt(b, i / (n - 1)) ?? [0, 0, 0, 0];
      return `rgba(${Math.round(c[0] * 255)}, ${Math.round(c[1] * 255)}, ${Math.round(c[2] * 255)}, ${Math.round(c[3] * 1000) / 1000}) ${Math.round((i / (n - 1)) * 1000) / 10}%`;
    }).join(", ")})`;
  };
  let gradientShown = "";
  /** The bar's gradient button shows the gradient in use, in the colours now. */
  function showGradient(): void {
    const b = root.querySelector<HTMLElement>("[data-gradient-btn]"), g = gradientNow();
    const css = g ? gradientCss(g) : "";
    if (!b || css === gradientShown) return;
    gradientShown = css;
    b.style.background = css;
    b.title = `Gradient: ${g?.name.replace(/^\d+\. /, "") ?? "being read"}`;
  }
  /** A gradient's picture for the list it is chosen from. */
  const gradientThumb = (g: Gradient): Promise<Blob | undefined> => {
    const c = makeCanvas(96, 24), x = ctxOf(c), b = gradientBaked(g);
    for (let i = 0; i < 96; i++) {
      const k = gradientColourAt(b, i / 95) ?? [0, 0, 0, 0];
      x.fillStyle = `rgba(${Math.round(k[0] * 255)}, ${Math.round(k[1] * 255)}, ${Math.round(k[2] * 255)}, ${k[3]})`;
      x.fillRect(i, 0, 1, 24);
    }
    return new Promise((res) => c.toBlob((blob) => res(blob ?? undefined)));
  };

  // ---- what filters' widgets name: gradients (baked with the colours of the moment), palettes, Library pictures and patterns, each read
  // when first wanted; once read, the painting and an open filter window draw again
  const palettesRead = new Map<string, FilterPalette | null>(), imagesRead = new Map<string, FilterImage | null>(), resNames = new Map<string, string>();
  /** A pattern's pixels by its name, as the Patterns panel knows it now (null: not known, as before its file is read). */
  const patternPixels = (name: string): FilterImage | null => {
    const pic = hasPattern(name) ? patternPicture(name) : null;
    if (!pic) return null;
    const d = ctxOf(pic).getImageData(0, 0, pic.width, pic.height);
    return { data: d.data, width: d.width, height: d.height };
  };
  /** A pattern made known by its name, read from its file in the resource folder the first time (as the Patterns panel reads it). */
  const ensurePattern = async (name: string): Promise<boolean> => {
    if (hasPattern(name)) return true;
    const it = (await host.patternFiles().catch(() => [])).find((i) => i.name === name);
    const b = it ? await it.bytes().catch(() => null) : null;
    return !!b && (await addPatternFile(name, b));
  };
  const resReading = new Set<string>();
  const resourceReady = (): void => {
    resourceRead();
    painting?.recompose(null);
    document.dispatchEvent(new Event(FILTER_RESOURCE_READY));
  };
  const readOnce = (key: string, work: () => Promise<unknown>): void => {
    if (resReading.has(key)) return;
    resReading.add(key);
    void work().then(resourceReady, () => undefined);
  };
  setFilterResources((kind, id) => {
    if (!id) return null;
    if (kind === "pattern") {
      const img = patternPixels(id);
      if (!img) readOnce(`t:${id}`, () => ensurePattern(id));
      return img;
    }
    if (kind === "gradient") {
      const g = gradientsRead.get(id);
      if (g) return gradientBaked(g);
      readOnce(`g:${id}`, () => readGradient(id));
      return null;
    }
    if (kind === "palette") {
      if (palettesRead.has(id)) return palettesRead.get(id);
      readOnce(`p:${id}`, async () => {
        const f = (await host.paletteFiles()).find((x) => x.id === id);
        palettesRead.set(id, f ? await f.read() : null);
      });
      return null;
    }
    if (imagesRead.has(id)) return imagesRead.get(id);
    readOnce(`i:${id}`, async () => {
      const bmp = await host.loadPicture(id);
      if (!bmp) return void imagesRead.set(id, null);
      const c = makeCanvas(bmp.width, bmp.height), x = ctxOf(c);
      x.drawImage(bmp, 0, 0);
      bmp.close();
      const d = x.getImageData(0, 0, c.width, c.height);
      imagesRead.set(id, { data: d.data, width: d.width, height: d.height });
    });
    return null;
  });
  /** A palette's picture for the list it is chosen from: its colours side by side. */
  const paletteThumb = async (read: () => Promise<FilterPalette | null>): Promise<Blob | undefined> => {
    const pl = await read();
    if (!pl?.colours.length) return undefined;
    const n = Math.min(48, pl.colours.length), c = makeCanvas(96, 24), x = ctxOf(c);
    for (let i = 0; i < n; i++) {
      const [r, g, b] = pl.colours[i]!;
      x.fillStyle = `rgb(${r}, ${g}, ${b})`;
      x.fillRect(Math.floor((i * 96) / n), 0, Math.ceil(96 / n), 24);
    }
    return new Promise((res) => c.toBlob((blob) => res(blob ?? undefined)));
  };
  /** What a filter's settings need of the app (the filter window's and a filter layer's properties). */
  const filterFields: FilterFieldsCtx = {
    rows: (el, o) => host.settingRows(el, o),
    icon: I,
    chooseColour: (anchor, n, v, pick) => host.chooseColour(anchor, n, v, pick),
    pick: async (kind, anchor) => {
      if (kind === "pattern") {
        const files = (await host.patternFiles().catch(() => [])).filter((f, k, all) => all.findIndex((j) => j.name === f.name) === k && !prefs.resRemoved.patterns.includes(f.name));
        // (the app's own paper grain first, as the Patterns panel lists them; each shown from its picture once read)
        const items = [{ id: "grain", name: "grain" }, ...files].map((f) => ({
          id: f.name,
          name: f.name,
          thumb: async (): Promise<Blob | undefined> => {
            const pic = (await ensurePattern(f.name)) ? patternPicture(f.name) : null;
            return pic ? new Promise((res) => pic.toBlob((blob) => res(blob ?? undefined))) : undefined;
          },
        }));
        return host.pickResource(anchor, items, ["pattern", "patterns"]);
      }
      if (kind === "image") {
        const got = await host.pickPicture(anchor);
        if (got) resNames.set(got.hash, got.name);
        return got?.hash ?? null;
      }
      if (kind === "gradient") {
        const files = (await host.gradientFiles()).filter((f) => !prefs.resRemoved.gradients.includes(f.id));
        for (const f of files) resNames.set(f.id, f.name);
        const items = [...BUILTIN_GRADIENTS.map((g, i) => ({ id: `builtin:${i}`, name: g.name, thumb: () => gradientThumb(g) })), ...files.map((f) => ({ id: f.id, name: f.name, thumb: async () => ((await readGradient(f.id)) ? undefined : gradientThumb(gradientsRead.get(f.id)!)) }))];
        return host.pickResource(anchor, items, ["gradient", "gradients"]);
      }
      const files = await host.paletteFiles();
      if (!files.length) {
        host.say("No palettes in the resource folder yet: bring in .kpl or .gpl palettes.");
        return null;
      }
      for (const f of files) resNames.set(f.id, f.name);
      return host.pickResource(anchor, files.map((f) => ({ id: f.id, name: f.name, thumb: () => paletteThumb(f.read) })), ["palette", "palettes"]);
    },
    nameOf: (kind, id) => (kind === "gradient" ? gradientsRead.get(id)?.name : kind === "palette" ? palettesRead.get(id)?.name : undefined) ?? resNames.get(id) ?? "",
    dialog: (o) => host.dialog(o),
    source: () => {
      const p = painting, c = p && (p.sourceOf(p.active) ?? p.comp);
      return c ? ctxOf(c).getImageData(0, 0, c.width, c.height) : null;
    },
  };

  /** Each open painting's own timelapse. */
  const newRecorder = (): Recorder => {
    const r = new Recorder();
    r.every = prefs.every;
    r.resolution = prefs.recRes;
    r.quality = prefs.recQuality;
    r.onFrames = () => {
      if (r === recorder && !playTimer) drawRecorder();
    };
    return r;
  };
  let recorder = newRecorder();

  let painting: Painting | null = null;
  let name = "";
  let unsaved = false;
  /** The step of the history last saved or opened (the painting and its revision), as the original's clean state: its tab's mark goes when
   * undo or redo comes back to it. null: none can be reached (a change outside the history since, or not saved yet). */
  let savedAt: { p: Painting; rev: object } | null = null;
  /** Whether the shown painting is at the step it was saved or opened at. */
  const atSaved = (): boolean => !!painting && savedAt?.p === painting && savedAt.rev === painting.revision;
  /** A change undo does not reach (a setting kept in the file): the saved step is no longer what is in the file. */
  const outside = (): void => {
    unsaved = true;
    savedAt = null;
  };
  /** Before undo or redo: changes were made at the saved step outside the history, so coming back to it no longer means saved. */
  const beforeMove = (): void => {
    if (unsaved && atSaved()) savedAt = null;
  };
  /** Whether the shown painting's tab has its modified mark now. */
  let markShown = false;
  /** The pies whose values are kept with this painting (pie id → values): read from its file, written with it. */
  let localPies: Record<string, string[]> = {};
  /** The paintings open, each in a tab above the painting: the one shown is `painting`; the others wait as they were left. */
  interface Doc { p: Painting; name: string; unsaved: boolean; savedAt: { p: Painting; rev: object } | null; localPies: Record<string, string[]>; recorder: Recorder; pose: ViewPose; tag: string | null }
  /** Each painting's own colour history, when History per painting is on (the original's per-document history). */
  const ownHistory = new WeakMap<Painting, string[]>();
  const docs: Doc[] = [];
  /** The tab shown (two tabs may show one painting: views of it, as the original's New View). */
  let current: Doc | null = null;
  /** The other tabs showing this tab's painting. */
  const viewsOf = (d: Doc): Doc[] => docs.filter((x) => x !== d && x.p === d.p);
  let tag: string | null = null;
  let tool: Tool = "brush";
  let eraser = false;
  /** Each freehand tool's Snap to Assistants (the original keeps them for the session only): on, how strongly (0 to 1000), one
   *  assistant's line a stroke, erasing too. */
  const assistSnap: Record<"brush" | "multibrush", { on: boolean; magnetism: number; singleLine: boolean; eraser: boolean }> = {
    brush: { on: false, magnetism: 1000, singleLine: true, eraser: false },
    multibrush: { on: false, magnetism: 1000, singleLine: true, eraser: false },
  };
  /** Show Painting Assistants and Show Assistant Previews (the view's, as the original's), and the editors' buttons shown. */
  const assistView = { assistants: true, previews: true, references: true };
  const assistButtons: Record<EditorButton, boolean> = { move: true, snap: true, lock: true, duplicate: true, delete: true };
  let selectMode: SelectMode = "replace";
  let pose: ViewPose = { cx: 0, cy: 0, zoom: 1, angle: 0, mirror: false };
  let shown = false;
  // ---- the Crop tool's rectangle, as the original's: made by a drag, its handles or inside dragged, applied by a double-click, Enter or
  // Crop; `cropHave` while there is one to apply, `cropDrag` while a handle is dragged (its snapped start, the pointer's distance from
  // the handle, the rectangle at the press, and whether the press began a new rectangle)
  const cropBox = new ConstrainedRect();
  let cropHave = false;
  let cropDrag: { handle: Handle; start: [number, number]; offset: [number, number]; initial: IRect; resetting: boolean } | null = null;
  let cropHover: Handle = "none";
  let cropLastUp = { t: 0, x: 0, y: 0 };
  let cropMenuPress = false;
  /** The right button pressed with the Reference Images tool away from a corner: its menu opens when it is let go. */
  let refMenuPress = false;
  /** The right button pressed with a selection tool: its menu opens when the button is let go. */
  let selectMenuPress = false;
  let transformMenuPress = false;
  /** Layer crops by their undo step (their layer and rectangle, to take up again by a click, as the original's). */
  const layerCrops = new WeakMap<object, { node: string; rect: IRect }>();
  /** Whether a crop can apply to the layer: a layer of pixels (a group's or a clone's are made from others, as the original's). */
  const cropTypeSelectable = (): boolean => {
    const p = painting, k = p?.find(p.active)?.node.kind;
    return !!p && k !== "group" && k !== "clone" && k !== "file" && p.canvases.has(p.active);
  };

  /** The brush, with its pressure switches as they were set (Tool options). */
  /** Brushes being read from their files (each once at a time). */
  const reading = new Set<string>();
  const readBrush = (id: string): void => {
    if (reading.has(id)) return;
    reading.add(id);
    void host.loadBrush(id).then((err) => {
      reading.delete(id);
      if (err) host.say(err);
      else if (prefs.brush === id) {
        for (const k of [...previews.keys()]) if (k.startsWith(`${id}|`)) previews.delete(k);
        // (only its own pictures drawn again, in place: the list never blinks nor loses its scroll when a brush is read on its first pick)
        for (const c of root.querySelectorAll<HTMLElement>(`[data-pic="${CSS.escape(id)}"]`)) {
          c.replaceChildren();
          drawPic(c);
        }
        syncValues();
      }
    });
  };
  /** Brushes changed in the brush editor: their settings now, and the brush they make (kept for this session, as the original keeps
   *  a changed preset until it is reloaded or saved). */
  const edited = new Map<string, { settings: PresetSettings; brush: Brush }>();
  /** A brush's settings now: as changed, as its file has them, or (a brush of the app's own) written as a file would keep them. */
  const settingsOf = (b: Brush): PresetSettings => edited.get(b.id)?.settings ?? b.preset ?? presetOf(b);
  const brush = (): Brush => {
    let b = edited.get(prefs.brush)?.brush ?? brushById(prefs.brush) ?? STARTER_BRUSHES[0]!;
    // (a listed brush not read yet: read now; the first brush paints meanwhile)
    if (b.stub) {
      readBrush(b.id);
      b = STARTER_BRUSHES[0]!;
    }
    const pr = prefs.pressure[b.id];
    return pr ? withPressure(b, pr.size, pr.opacity) : b;
  };
  /** The largest brush, as Settings › Painting's Maximum brush size says (the original's, 1000 px at first). */
  const maxSize = (): number => Math.min(MAX_BRUSH_SIZE, Math.max(100, Number(host.setting("maxBrushSize")) || 1000));
  const sizeOf = (b: Brush): number => Math.min(maxSize(), prefs.sizes[b.id] ?? b.size);
  const opacityOf = (b: Brush): number => prefs.opacities[b.id] ?? b.opacity;

  // ---- the view's parts
  const root = document.createElement("div");
  root.className = "pt-view";
  root.dataset["testid"] = "painting-view";
  root.tabIndex = -1;
  /** What's This (Shift+F1): the next press on the painting's view says what the control under it does and presses nothing, as the original's. */
  let whatsThis = false;
  // view-state: (What's This: a press tells what a control does, changes nothing; its click is swallowed too)
  root.addEventListener("pointerdown", (e) => {
    if (!whatsThis) return;
    e.preventDefault();
    e.stopPropagation();
    whatsThis = false;
    root.classList.remove("is-whats-this");
    const el = (e.target as HTMLElement).closest<HTMLElement>("[title], [aria-label]");
    host.say(el ? el.title || el.getAttribute("aria-label")! : "Nothing to tell here.");
    // view-state: (the press's own click, swallowed)
    root.addEventListener("click", (c) => (c.preventDefault(), c.stopPropagation()), { capture: true, once: true });
  }, true);
  const toolBtn = (t: (typeof TOOLS)[number]): string => `<button type="button" class="pt-btn" data-tool="${t.id}" aria-pressed="false" aria-label="${t.name}${t.key ? ` (${t.key})` : ""}" title="${t.name}${t.key ? ` (${t.key})` : ""}">${I(t.icon)}</button>`;
  /** A group of the bar shown, as the file and brush toolbars are (Hide File Toolbar, Hide Brushes and Stuff Toolbar). */
  const barShown = (g: string): boolean => (g === "file" || g === "history" || g === "menus" ? prefs.bars.fileBar : g === "brush" || g === "mirror" || g === "values" ? prefs.bars.brushBar : true);
  /** The bar laid out as Configure Toolbars left it: its groups in their places, actions added in groups between separators. */
  function layoutBar(): void {
    const bar = root.querySelector<HTMLElement>(".pt-bar")!, fill = bar.querySelector<HTMLElement>(".pt-bar-fill")!;
    bar.querySelectorAll("[data-tb-custom]").forEach((n) => n.remove());
    bar.querySelectorAll<HTMLElement>("[data-tb]").forEach((g) => (g.hidden = true));
    let group: HTMLElement | null = null;
    for (const it of prefs.toolbar ?? BAR_DEFAULT) {
      if (it === SEPARATOR) group = null;
      else if (it.startsWith("g:")) {
        const g = bar.querySelector<HTMLElement>(`[data-tb="${it.slice(2)}"]`);
        if (g) (g.hidden = !barShown(it.slice(2))), bar.insertBefore(g, fill);
        group = null;
      } else {
        if (!group) {
          group = document.createElement("div");
          group.className = "pt-group";
          group.dataset["tbCustom"] = "";
          group.setAttribute("role", "group");
          group.setAttribute("aria-label", "Added actions");
          bar.insertBefore(group, fill);
        }
        group.insertAdjacentHTML("beforeend", actBtn(it.slice(2) as PaintingAction));
      }
    }
  }
  const actBtn = (a: PaintingAction, extra = "", /** A panel's title bar's buttons are `layer-btn`, the bars' `pt-btn`. */ cls = "pt-btn"): string => {
    const s = PAINTING_ACTIONS[a];
    const tip = `${s.title}${"keys" in s && s.keys ? ` (${s.keys})` : ""}`;
    return `<button type="button" class="${cls}" data-act="${a}" ${extra} aria-label="${esc(tip)}" title="${esc(tip)}">${I(s.icon)}</button>`;
  };
  root.innerHTML = `
    <div class="pt-bar" role="toolbar" aria-label="Painting">
      <div class="pt-group pt-file" data-tb="file">${actBtn("new")}${actBtn("open")}${actBtn("save")}<button type="button" class="pt-btn pt-arrow" data-arrow-only data-save-menu aria-label="File options" title="Save As, versions, a copy, Close All">${I("chevronDown")}</button>${actBtn("place")}</div>
      <div class="pt-group" role="group" aria-label="History" data-tb="history">${actBtn("undo")}${actBtn("redo")}</div>
      <div class="pt-group pt-menus" role="group" aria-label="Menus" data-tb="menus"><button type="button" class="pt-btn" data-edit-menu aria-haspopup="menu" aria-label="Edit" title="Edit: cut, copy, paste, fill, stroke selection">${I("clipboardList")}</button><button type="button" class="pt-btn" data-image-menu aria-haspopup="menu" aria-label="Image" title="Image: turn, mirror, scale, canvas size, trims">${I("image")}</button><button type="button" class="pt-btn" data-select-menu aria-haspopup="menu" aria-label="Select" title="Select: all, none, opaque; grow, shrink, border, feather">${I("boxSelect")}</button><button type="button" class="pt-btn" data-filter-menu aria-haspopup="menu" aria-label="Filter" title="Filter: adjust, blur, enhance (Ctrl+F applies the last again)">${I("slidersHorizontal")}</button><button type="button" class="pt-btn" data-view-menu aria-haspopup="menu" aria-label="View" title="View: assistants, their previews, reference images">${I("eye")}</button><button type="button" class="pt-btn" data-settings-menu aria-haspopup="menu" aria-label="Settings" title="Settings: configure, reset">${I("settings")}</button><button type="button" class="pt-btn" data-help-menu aria-haspopup="menu" aria-label="Help" title="Help: about canvast, system information">${I("tabAbout")}</button></div>
      <div class="pt-group" role="group" aria-label="Brush" data-tb="brush">
        ${actBtn("brushEditor", 'data-brush-editor aria-pressed="false"')}
        <button type="button" class="pg-swatch" data-gradient-btn aria-label="Gradient" title="Gradient: the one the Gradient tool paints"></button>
        <label class="pt-value"><span>Blending</span><select data-brush-blend aria-label="Blending mode of the brush">${BLEND_MODES.map((m) => `<option value="${m}">${BLEND_NAMES[m]}</option>`).join("")}</select></label>
        ${actBtn("eraser", 'data-eraser aria-pressed="false"')}
      </div>
      <div class="pt-group" role="group" aria-label="Mirror painting" data-tb="mirror">
        ${actBtn("mirrorX", 'aria-pressed="false"')}<button type="button" class="pt-btn pt-arrow" data-arrow-only data-mirror-menu="x" aria-label="Horizontal mirror options" title="Hide, lock or centre the line">${I("chevronDown")}</button>
        ${actBtn("mirrorY", 'aria-pressed="false"')}<button type="button" class="pt-btn pt-arrow" data-arrow-only data-mirror-menu="y" aria-label="Vertical mirror options" title="Hide, lock or centre the line">${I("chevronDown")}</button>
        ${actBtn("wrapAround", 'aria-pressed="false"')}
      </div>
      <div class="pt-group pt-values" data-tb="values">
        <div class="pt-value pt-press-value" data-press-value="opacity"><button type="button" class="pt-btn" data-press="opacity" aria-pressed="false" aria-label="Pressure for opacity" title="Pressure for opacity: the slider splits in two, the opacity and the lightest opacity at the lightest pressure">${I("chartSpline")}</button><label class="pt-value" title="Brush opacity (O)"><span>Opacity</span><input type="range" data-opacity min="1" max="100" step="1" aria-label="Brush opacity"></label><output data-opacity-out></output><input type="range" data-opacity-min min="0" max="100" step="1" aria-label="Lightest opacity" hidden><output data-opacity-min-out hidden></output></div>
        <div class="pt-value pt-press-value" data-press-value="size"><button type="button" class="pt-btn" data-press="size" aria-pressed="false" aria-label="Pressure for size" title="Pressure for size: the slider splits in two, the size and the smallest size at the lightest pressure">${I("chartSpline")}</button><label class="pt-value" title="Brush size ([ and ], or Shift and drag)"><span>Size</span><input type="range" data-size min="0" max="1000" step="1" aria-label="Brush size"></label><output data-size-out></output><input type="range" data-size-min min="0" max="100" step="1" aria-label="Smallest size" hidden><output data-size-min-out hidden></output></div>
      </div>
      <span class="pt-bar-fill"></span>
    </div>
    <div class="pt-docs" role="tablist" aria-label="Open paintings" data-docs></div>
    <div class="pt-stage" data-stage>
      <div class="pt-home" data-home hidden></div>
      <canvas class="pt-surface" data-surface tabindex="0" aria-label="Painting. Paint with the pen or the mouse; Space and drag to move, the wheel to zoom, right-click for a pie."></canvas>
      <canvas class="pt-over" data-over aria-hidden="true"></canvas>
      <span class="pt-menu-at" data-menu-at aria-hidden="true"></span>
      <div class="pt-assist-layer" data-assist-layer hidden></div>
      <div class="pt-mode" data-mode hidden></div>
      <div class="pt-selbar" role="toolbar" aria-label="Selection actions" data-selbar hidden>
        ${actBtn("selectAll")}${actBtn("selectInvert")}${actBtn("selectNone")}${actBtn("fill")}${actBtn("clear")}${actBtn("layerFromSelection")}${actBtn("cropToSelection")}
        <button type="button" class="pt-btn" data-selbar-pin aria-pressed="false" aria-label="Pin the selection bar" title="Pin the selection bar">${I("pin")}</button>
        <span class="pt-selbar-grip" data-selbar-grip role="button" tabindex="-1" aria-label="Drag to move the selection bar" title="Drag to move; right-click for more">${I("gripVertical")}</span>
      </div>
    </div>
    <div class="pt-touch" role="toolbar" aria-label="Touch controls">
      ${actBtn("undo")}${actBtn("redo")}
      <button type="button" class="pt-btn" data-hold-erase aria-label="Hold to erase" title="Hold to erase">${I("eraser")}</button>
      <label class="pt-value"><span>Size</span><input type="range" data-size min="0" max="1000" step="1" aria-label="Brush size"></label>
      <label class="pt-value"><span>Opacity</span><input type="range" data-opacity min="1" max="100" step="1" aria-label="Brush opacity"></label>
      <button type="button" class="pt-btn" data-touch-pie aria-label="Brush pie" title="Brush pie: slide to a brush and lift">${I("penBrush")}</button>
    </div>
    <div class="pt-status" data-status>
      <span class="pt-status-size" data-status-brush title="The brush now"></span>
      <span class="pt-status-size" data-status-size></span>
      <span class="pt-status-fill"></span>
      <span class="pt-angle" data-angle title="The view's turn, clockwise. Right-click: reset the angle, flip it">
        <canvas class="pt-gauge" data-gauge width="44" height="44" aria-label="Turn the view: drag round, double-click to reset" role="slider" aria-valuemin="-360" aria-valuemax="360"></canvas>
        <input type="number" class="pt-angle-in" data-angle-in min="-360" max="360" step="1" aria-label="View angle"><span aria-hidden="true">°</span>
      </span>
      <span class="pt-zoom">
        <input type="text" class="pt-zoom-in" data-zoom-in list="pt-zoom-levels" aria-label="Zoom level" title="Zoom level">
        <datalist id="pt-zoom-levels">${["Fit Page", "Fit Page Width", "Fit Page Height", ...ZOOM_LEVELS.map(pct)].map((v) => `<option value="${v}"></option>`).join("")}</datalist>
        <input type="range" class="pt-zoom-slider" data-zoom-slider min="0" max="${ZOOM_LEVELS.length - 1}" step="1" aria-label="Zoom" title="Zoom">
      </span>
    </div>`;
  layoutBar();
  const surface = root.querySelector<HTMLCanvasElement>("[data-surface]")!;
  const stage = root.querySelector<HTMLElement>("[data-stage]")!;
  const modeLine = root.querySelector<HTMLElement>("[data-mode]")!;
  const sx = surface.getContext("2d")!;
  /** What moves without the painting changing (the brush outline, the selection's edge, a shape being drawn) is drawn on a sheet of its
   *  own over it, so a move of the pointer never draws the painting again. */
  const over = root.querySelector<HTMLCanvasElement>("[data-over]")!;
  const ox = over.getContext("2d")!;
  /** The brush outline, on two sheets of its own: the first takes what is under it away from white, the second multiplies that by the
   *  outline's colour, so each pixel of the line is the colour times the inverse of the painting there (magenta: black on white, magenta
   *  on black), as the original draws it. */
  const outA = document.createElement("canvas"), outB = document.createElement("canvas");
  outA.className = "pt-outline is-edge";
  outB.className = "pt-outline is-tint";
  // (as big as the outline and moved with it, hidden when there is none: as big as the view, every move of the pointer blended the whole
  // view again with them, the processor kept busy by a still brush hovering)
  for (const c of [outA, outB]) c.setAttribute("aria-hidden", "true"), (c.hidden = true);
  over.after(outA, outB);
  const oa = outA.getContext("2d")!, ob = outB.getContext("2d")!;
  // the grid, the guides, the pixel grid and the rulers (src/painting/guides-view.ts)
  const guidesView = createGuidesView({
    stage,
    painting: () => painting,
    matrix: () => matrix(),
    pose: () => pose,
    look: () => ({ grid: prefs.gridLook, guides: prefs.guidesLook, snap: prefs.snap, rulers: prefs.rulers.show, track: prefs.rulers.track, pixelGrid: prefs.rulers.pixelGrid,
      pixelFrom: (Number(host.setting("pixelGridFrom")) || PIXEL_GRID_FROM * 100) / 100, pixelColour: String(host.setting("pixelGridColour") ?? "#ffffff") }),
    commit: (h, v, show) => host.runCommand("guides", { h, v, ...(show ? { show: true } : {}) }),
    redrawOver: () => redrawOver(),
    say: (t) => host.say(t),
    placeCursor: () => placeCursor(),
  });
  /** Mirror painting: what is on, locked and hidden (the brush's, as the original's canvas resources); where the lines are, each painting's. */
  const mirrorCfg: MirrorConfig = { ...MIRROR_DEFAULTS };
  const mirrorAxes = createMirrorAxes({
    stage,
    painting: () => painting,
    matrix: () => matrix(),
    config: () => mirrorCfg,
    commit: (axis, at) => host.runCommand(axis === "x" ? "mirrorX" : "mirrorY", { at }),
    redrawOver: () => redrawOver(),
    placeCursor: () => placeCursor(),
    say: (t) => host.say(t),
  });
  /** Show Canvas Only: the bars and panels hidden, the window full screen (as the original's Canvas-only settings start); `full`: it made the window full screen. */
  const canvasOnly = { on: false, full: false };
  /** What Canvas only hides, as Settings › Painting says (the original's Canvas-only settings). */
  const canvasOnlyParts = (): void => {
    root.classList.toggle("is-canvas-only", canvasOnly.on);
    root.classList.toggle("no-status", !prefs.statusBar);
    for (const [k, c] of [["canvasOnlyMenu", "co-menu"], ["canvasOnlyToolbar", "co-toolbar"], ["canvasOnlyDockers", "co-dockers"], ["canvasOnlyStatus", "co-status"]] as const) root.classList.toggle(c, canvasOnly.on && host.setting(k) !== false);
  };
  canvasOnlyParts();
  /** Show Dockers (the original's Settings menu): off hides every panel, the toolbox too; on shows them again where they were. */
  let dockersShown = true;
  const fullScreen = (on: boolean): Promise<void> => {
    // (the browser allows it only from a key or a press; when it refuses, the rest still happens)
    const d = document;
    if (on === !!d.fullscreenElement) return Promise.resolve();
    return (on ? d.documentElement.requestFullscreen() : d.exitFullscreen()).catch(() => undefined);
  };
  /** View Print Size: zoom 100% is the painting at its printed size (its resolution against the screen's 96 px an inch), as the original's mode. */
  let printSize = false;
  const zoomUnit = (): number => (printSize && painting ? 96 / painting.resolution : 1);
  /** Display Selection: the selection's outline shown (the view's, as the original's). */
  let selShown = true;
  /** Wrap Around Mode and its direction (the view's, as the original's). */
  const wrap: { on: boolean; dir: WrapDirection } = { on: false, dir: "both" };
  /** A stroke's copies: a Multibrush's (`base`), each mirrored by the mirror lines, each wrapped round the painting's edges. */
  const copies = (start: readonly [number, number], base?: Hand[]): Hand[] | undefined => {
    const mirrored = mirrorAxes.hands();
    let hs = base && mirrored ? combineHands(base, mirrored) : (base ?? mirrored);
    if (wrap.on && painting) {
      const w = wrapHands(start, painting.width, painting.height, wrap.dir), all = hs ? combineHands(hs, w) : w;
      // shortcut: past 200 copies (a large Multibrush) the stroke is not wrapped; wrapping the pixels themselves would lift the limit
      if (all.length <= 200) hs = all;
    }
    return hs;
  };
  const copiesPart = (start: readonly [number, number]): { hands?: Hand[] } => {
    const h = copies(start);
    return h ? { hands: h } : {};
  };
  /** The painting shown through the graphics card when it can (WebGL2): the 2D sheet under the pointer then stays clear. */
  const glCanvas = document.createElement("canvas");
  glCanvas.className = "pt-gl";
  glCanvas.setAttribute("aria-hidden", "true");
  surface.before(glCanvas);
  let gl: GlView | null = null;
  /** The ratio of the two weighted distances while they are linked (taken when they were linked, or when first moved). */
  let linkRatio: number | null = null;
  /** Settings › Painting › Canvas graphics acceleration: the graphics card shows the painting, or (off, or when it cannot) the 2D view. */
  const glOn = (): void => {
    const want = host.setting("gpuCanvas") !== false;
    if (want && !gl) {
      if (!glCanvas.isConnected) surface.before(glCanvas);
      gl = GlView.on(glCanvas);
      glDirty = "all";
    } else if (!want && gl) gl = null;
    if (!gl) glCanvas.remove();
    drawnAt = "";
  };
  /** What of the painting the graphics card does not have yet: all of it, a box, or nothing. */
  let glDirty: Box | "all" | null = "all";
  /**
   * The 2D view's own smaller copies of the painting's picture, each half the one before (a box of four pixels made one, as the browser
   * makes its own for a smooth shrink), made again only where the picture changed: the view zoomed out draws the one nearest its size.
   * The browser made its smaller copies of the whole picture again at every frame that changed it, the frame's main work on a big file.
   */
  let mips: { of: Canvas; w: number; h: number; levels: Canvas[] } | null = null;
  let mipDirty: Box | "all" | null = "all";
  /** The smaller copy `k` halvings down of `pic`, brought up to date where it changed. */
  function mipOf(pic: Canvas, k: number): Canvas {
    if (!mips || mips.of !== pic || mips.w !== pic.width || mips.h !== pic.height) {
      for (const c of mips?.levels ?? []) (c.width = 0), (c.height = 0);
      mips = { of: pic, w: pic.width, h: pic.height, levels: [] };
      mipDirty = "all";
    }
    const m = mips;
    for (let j = m.levels.length; j < k; j++) {
      const c = makeCanvas(Math.max(1, Math.ceil(pic.width / 2 ** (j + 1))), Math.max(1, Math.ceil(pic.height / 2 ** (j + 1))));
      m.levels.push(c);
      halve(j === 0 ? pic : m.levels[j - 1]!, c, null);
    }
    if (mipDirty)
      for (let j = 0; j < m.levels.length; j++) {
        const f = 2 ** (j + 1), d = mipDirty === "all" ? null : { x0: Math.floor(mipDirty.x0 / f) - 1, y0: Math.floor(mipDirty.y0 / f) - 1, x1: Math.ceil(mipDirty.x1 / f) + 1, y1: Math.ceil(mipDirty.y1 / f) + 1 };
        halve(j === 0 ? pic : m.levels[j - 1]!, m.levels[j]!, d);
      }
    mipDirty = null;
    return k ? m.levels[k - 1]! : pic;
  }
  /** `to` made `from` halved (where `b` says, in `to`'s pixels; null: all of it), each pixel the mean of the four under it. */
  function halve(from: Canvas, to: Canvas, b: Box | null): void {
    const x = ctxOf(to), r = b ? { x0: Math.max(0, b.x0), y0: Math.max(0, b.y0), x1: Math.min(to.width, b.x1), y1: Math.min(to.height, b.y1) } : { x0: 0, y0: 0, x1: to.width, y1: to.height };
    if (r.x1 <= r.x0 || r.y1 <= r.y0) return;
    x.save();
    // (only the box: `copy` empties the rest of the copy, so a stroke's box made again left only it shown, the paper and every
    // stroke before it gone, zoomed out)
    x.beginPath();
    x.rect(r.x0, r.y0, r.x1 - r.x0, r.y1 - r.y0);
    x.clip();
    x.globalCompositeOperation = "copy";
    x.imageSmoothingEnabled = true;
    x.imageSmoothingQuality = "low";
    x.drawImage(from, r.x0 * 2, r.y0 * 2, (r.x1 - r.x0) * 2, (r.y1 - r.y0) * 2, r.x0, r.y0, r.x1 - r.x0, r.y1 - r.y0);
    x.restore();
  }
  let glOf: Painting | null = null;
  let drawnAt = "";
  glOn();

  // ---- the size slider: even steps to the eye (1 px to the largest brush on a curve)
  const toSlider = (px: number): number => Math.round((Math.log(px) / Math.log(maxSize())) * 1000);
  const fromSlider = (v: number): number => Math.max(1, Math.round(maxSize() ** (v / 1000) * 10) / 10);

  // ---- panels
  const panel = (id: PanelId): HTMLElement => {
    const el = document.createElement("div");
    el.className = `pt-panel pt-panel-${id}`;
    el.dataset["testid"] = `painting-${id}`;
    return el;
  };
  const panels: Record<PanelId, HTMLElement> = { tools: panel("tools"), brushes: panel("brushes"), colour: panel("colour"), layers: panel("layers"), versions: panel("versions"), recorder: panel("recorder"), history: panel("history"), presetHistory: panel("presetHistory"), patterns: panel("patterns"), gridGuides: panel("gridGuides"), overview: panel("overview"), compositions: panel("compositions"), histogram: panel("histogram"), channels: panel("channels"), palette: panel("palette"), snapshot: panel("snapshot"), mixer: panel("mixer"), artistic: panel("artistic"), gamut: panel("gamut"), brushHud: panel("brushHud"), taskSets: panel("taskSets"), touch: panel("touch") };
  /** A panel's action bar: fixed under its content, the whole width of the panel, for its important buttons (the original's bottom row). */
  const actionBar = (id: PanelId, label: string): HTMLElement => {
    const el = document.createElement("footer");
    el.className = "panel-foot pt-actionbar";
    el.setAttribute("role", "group");
    el.setAttribute("aria-label", label);
    el.dataset["testid"] = `painting-${id}-bar`;
    return el;
  };
  const bars: Partial<Record<PanelId, HTMLElement>> = { layers: actionBar("layers", "Layer actions"), brushes: actionBar("brushes", "Find brushes"), versions: actionBar("versions", "Checkpoint actions"), recorder: actionBar("recorder", "Timelapse actions"), patterns: actionBar("patterns", "Pattern actions"), gridGuides: actionBar("gridGuides", "Guide actions"), overview: actionBar("overview", "View controls"), compositions: actionBar("compositions", "Composition actions"), palette: actionBar("palette", "Palette actions"), snapshot: actionBar("snapshot", "Snapshot actions"), taskSets: actionBar("taskSets", "Task set actions"), artistic: actionBar("artistic", "Selector settings"), gamut: actionBar("gamut", "Mask actions"), brushHud: actionBar("brushHud", "Brush preset") };
  /** The tool's own buttons (Apply, Crop, add a reference image, ...), made here as the tool's state changes and shown in the options bar. */
  const toolActions = Object.assign(document.createElement("div"), { hidden: true });
  /** Panels' own buttons in their title bars (the Layers panel's filter and settings). */
  const tools: Partial<Record<PanelId, HTMLElement>> = {
    layers: Object.assign(document.createElement("span"), { className: "pt-title-tools" }),
    colour: Object.assign(document.createElement("span"), { className: "pt-title-tools" }),
    brushes: Object.assign(document.createElement("span"), { className: "pt-title-tools" }),
  };
  for (const t of Object.values(tools)) t.dataset["titleTools"] = "";
  // (the brush editor opens from the Brushes panel too, as from the top bar: the same button, held down while it is open)
  tools.brushes!.innerHTML = actBtn("brushEditor", 'data-brush-editor aria-pressed="false"', "layer-btn");

  // brushes
  const previews = new Map<string, Canvas>();
  // (the browser gave a canvas back empty, its pixels taken when the graphics card ran short: the brushes' pictures, the layers' and the
  // view are drawn again; the painting draws its own layers again)
  let healing = 0;
  onCanvasRestored(() => {
    cancelAnimationFrame(healing);
    healing = requestAnimationFrame(() => {
      previews.clear();
      thumbs.clear();
      drawBrushes();
      if (painting) refresh();
      else redraw();
    });
  });
  /** A brush's picture, painted once and kept; each caller gets its own copy (a canvas put in one place leaves the last one it was in). */
  function brushPreview(b: Brush, w: number, h: number): Canvas {
    const had = previews.get(`${b.id}|${w}|${h}|${prefs.colour}`) ?? paintPreview(b, w, h), out = makeCanvas(w, h);
    ctxOf(out).drawImage(had, 0, 0);
    return out;
  }
  function paintPreview(b: Brush, w: number, h: number): Canvas {
    const key = `${b.id}|${w}|${h}|${prefs.colour}`;
    const p = Painting.blank(w, h, "#00000000");
    // (a smudge or blur brush needs paint to push: two strokes of colour under it; a sketch brush paints its own)
    if (b.kind === "smudge" || b.kind === "blur") {
      const under = p.begin({ brush: brushById("round-hard")!, size: h * 0.35, opacity: 1, colour: prefs.colour, erase: false, curve: DEFAULT_CURVE });
      if (typeof under !== "string") p.change("", () => (under.add([[w * 0.2, h * 0.35, 1], [w * 0.5, h * 0.35, 1]]), under.add([[w * 0.5, h * 0.7, 1], [w * 0.85, h * 0.6, 1]]), under.end()));
      const more = p.begin({ brush: brushById("round-hard")!, size: h * 0.3, opacity: 1, colour: prefs.second === "#f2efe8" ? "#c8553d" : prefs.second, erase: false, curve: DEFAULT_CURVE });
      if (typeof more !== "string") p.change("", () => (more.add([[w * 0.55, h * 0.3, 1], [w * 0.8, h * 0.45, 1]]), more.end()));
    }
    const s = p.begin({ brush: b, size: Math.min(b.size, h * 0.55), opacity: b.opacity, colour: prefs.colour, erase: false, curve: DEFAULT_CURVE });
    if (typeof s !== "string") {
      const pts: StrokePoint[] = [];
      for (let i = 0; i <= 40; i++) {
        const t = i / 40;
        pts.push([w * (0.08 + 0.84 * t), h * (0.5 + 0.28 * Math.sin(t * Math.PI * 2)), Math.sin(t * Math.PI) * 0.9 + 0.1]);
      }
      p.change("", () => (s.add(pts), s.end()));
    }
    const out = makeCanvas(w, h);
    ctxOf(out).drawImage(p.comp, 0, 0);
    p.dispose();
    previews.set(key, out);
    return out;
  }

  /** The brushes panel's search (not kept). */
  let brushFind = "";
  /** Every tag a brush has, in order of first use. */
  /** The brushes the lists show: not an engine's own preset, not one taken out with Delete preset. */
  // (the app's first brushes are not listed: the original's own presets took their place)
  const listedBrushes = (): Brush[] => allBrushes().filter((x) => !isEngineDefault(x.id) && !STARTER_BRUSHES.includes(x) && !prefs.removed.includes(x.id));
  /** A brush's tags: its bundle's (those not deleted, nor made your own) and yours. */
  const tagsOf = (b: Brush): string[] => [...b.tags.filter((t) => !prefs.hiddenTags.includes(t) && !prefs.ownTags.some((o) => o.name === t)), ...prefs.ownTags.filter((o) => o.brushes.includes(b.id)).map((o) => o.name)];
  /** Every tag, in order of first use (yours with no brush yet too). */
  const brushTags = (): string[] => [...new Set([...listedBrushes().flatMap(tagsOf), ...prefs.ownTags.map((o) => o.name)])];
  /** Whether a brush is shown in the tag chosen. */
  const inTag = (b: Brush): boolean => !prefs.tag || tagsOf(b).includes(prefs.tag);
  const shownBrushes = (): Brush[] => {
    const q = brushFind.trim().toLowerCase();
    return listedBrushes().filter((x) => inTag(x) && (!q || x.name.toLowerCase().includes(q)));
  }
  /** A tag as one of your own (a bundle's tag taken over with its brushes), to be changed. */
  const ownTag = (name: string): { name: string; brushes: string[] } => {
    let t = prefs.ownTags.find((o) => o.name === name);
    if (!t) prefs.ownTags.push((t = { name, brushes: listedBrushes().filter((b) => tagsOf(b).includes(name)).map((b) => b.id) }));
    return t;
  };
  /** The tag deleted last (Undo deletion), not kept. */
  let tagDeleted: { name: string; brushes: string[] } | null = null;
  /** The tag button's menu, as the original's tag tool. */
  function tagMenu(anchor: HTMLElement): void {
    const t = prefs.tag, off = t ? {} : { off: "Choose a tag first" };
    host.menu(anchor, "Tags", [
      { name: "New tag…", icon: "tagPlus", hint: "A tag of your own", does: ["brushTagNew", { ask: true }] },
      { name: "Rename tag…", icon: "textCursorInput", hint: "The tag shown", does: ["brushTagRename", { ask: true }], ...off },
      { name: "Delete tag", icon: "tagX", hint: "The tag only: its brushes stay", does: ["brushTagDelete", {}], ...(builtInWhy("tags", t) ? { off: BUILT_IN } : off) },
      { name: "Undo deletion", icon: "undo", hint: tagDeleted ? `“${tagDeleted.name}” back` : "The tag deleted last", does: ["brushTagUndo", {}], ...(tagDeleted ? {} : { off: "No tag deleted yet" }) },
    ]);
  }
  /** A brush's menu (right-click in a list), as the original's: Assign to tag, Remove from this tag. */
  function brushCardMenu(anchor: HTMLElement, id: string): void {
    const b = brushById(id);
    if (!b) return;
    const has = tagsOf(b);
    const assign = (tag: string): PaintMenuRow => ({ name: tag, icon: "tag", hint: has.includes(tag) ? "In it already" : "Put it in this tag", does: ["brushTagAssign", { tag, brush: id }], ...(has.includes(tag) ? { off: "In it already" } : {}) });
    host.menu(anchor, b.name, [
      { name: "Assign to tag", icon: "tag", hint: "Put it in a tag", sub: [...brushTags().map(assign), { name: "New tag…", icon: "tagPlus", hint: "A new tag with this brush", does: ["brushTagNew", { ask: true, brush: id }], sep: true }] },
      ...(prefs.tag && has.includes(prefs.tag) ? [{ name: "Remove from this tag", icon: "tagX", hint: `Out of “${prefs.tag}”`, does: ["brushTagAssign", { tag: prefs.tag, brush: id, remove: true }] } as PaintMenuRow] : []),
    ]);
  };
  /** Brush pictures drawn as they come into sight (a long list of brushes is not painted all at once). */
  const picWatch = typeof IntersectionObserver === "function"
    ? new IntersectionObserver((seen) => {
        for (const e of seen) {
          if (!e.isIntersecting) continue;
          picWatch!.unobserve(e.target);
          drawPic(e.target as HTMLElement);
        }
      })
    : null;
  /** A brush's picture wherever it is shown (the Brushes panel, the pies): a preset's own, as its file holds it, or else its stroke. */
  function brushPicture(x: Brush, w: number, h: number): HTMLElement {
    if (x.icon) {
      const img = document.createElement("img");
      img.className = "pt-brush-icon";
      img.alt = "";
      img.src = x.icon;
      return img;
    }
    const pic = brushPreview(x, w, h);
    pic.className = "pt-brush-canvas";
    return pic;
  }
  function drawPic(c: HTMLElement): void {
    const x = brushById(c.dataset["pic"]!);
    if (!x || c.firstChild) return;
    c.append(brushPicture(x, 120, 40));
  }
  /** A list of brushes as the Brushes panel shows them (the brush editor's presets too), their pictures drawn as they come into sight. */
  const brushCards = (list: readonly Brush[], empty: string): string =>
    list.length
      ? list.map((x) => `<button type="button" role="option" class="pt-brush" data-brush="${esc(x.id)}" aria-selected="${x.id === brush().id}" title="${esc(x.name)}"><span class="pt-brush-pic" data-pic="${esc(x.id)}"></span><span class="pt-brush-name">${esc(x.name)}</span></button>`).join("")
      : `<p class="op-note">${esc(empty)}</p>`;
  function watchPics(grid: HTMLElement): void {
    for (const c of grid.querySelectorAll<HTMLElement>("[data-pic]")) {
      if (picWatch) picWatch.observe(c);
      else drawPic(c);
    }
  }
  function drawBrushGrid(): void {
    const grid = panels.brushes.querySelector<HTMLElement>("[data-brush-grid]");
    if (!grid) return;
    const top = grid.scrollTop;
    grid.innerHTML = brushCards(shownBrushes(), `No brush has that name${prefs.tag ? " in this tag" : ""}.`);
    watchPics(grid);
    grid.scrollTop = top;
  }
  function drawBrushes(): void {
    const b = brush();
    const el = panels.brushes;
    const tags = brushTags(), top = el.querySelector<HTMLElement>("[data-brush-grid]")?.scrollTop ?? 0;
    el.innerHTML = `
      <div class="pt-brush-head"><select data-brush-tag aria-label="Brush tag"><option value="">All brushes</option>${tags.map((t) => `<option value="${esc(t)}"${t === prefs.tag ? " selected" : ""}>${esc(tagLabel(t))}</option>`).join("")}</select><button type="button" class="pt-btn" data-tag-menu aria-haspopup="menu" aria-label="Tags" title="Tags: new, rename, delete">${I("tag")}</button><button type="button" class="pt-btn" data-brush-menu aria-haspopup="menu" aria-label="Brush list settings" title="Brush list settings: thumbnails or details">${I("list")}</button>${actBtn("brushesImport")}</div>
      <div class="pt-brush-grid" role="listbox" aria-label="Brushes" data-brush-grid data-view="${prefs.brushView}" style="--pt-card: ${prefs.brushThumb}px"></div>`;
    // (the action bar: the search, as the original's under its list; drawn once, so a search being typed keeps its place)
    if (!bars.brushes!.firstChild) bars.brushes!.innerHTML = `<input type="search" class="pt-brush-find" data-brush-find placeholder="Search" aria-label="Find brushes by name">`;
    bars.brushes!.querySelector<HTMLInputElement>("[data-brush-find]")!.value = brushFind;
    drawBrushGrid();
    // (drawn again, the list stays where it was scrolled to)
    const grid = el.querySelector<HTMLElement>("[data-brush-grid]");
    if (grid) grid.scrollTop = top;
    syncValues();
  }
  // (the brush's size and opacity, and its pressure switches each with the part left at the lightest pressure: the app's own rows; made
  // again when a switch shows or hides its value, otherwise only their values follow, so a slider being dragged keeps its place)
  // view-state: (the brushes found by name as it is typed)
  bars.brushes!.addEventListener("input", (e) => {
    const t = e.target as HTMLElement;
    if (!t.matches("[data-brush-find]")) return;
    brushFind = (t as HTMLInputElement).value;
    drawBrushGrid();
  });
  // commands: painting.brushTag (the brushes of one tag)
  panels.brushes.addEventListener("change", (e) => {
    const t = e.target as HTMLElement;
    if (t.matches("[data-brush-tag]")) host.runCommand("brushTag", { tag: (t as HTMLSelectElement).value });
  });

  // commands: painting.brush (a brush picked on its press, as the original's list: not when it is let go)
  panels.brushes.addEventListener("pointerdown", (e) => {
    if (e.button !== 0) return;
    const b = (e.target as HTMLElement).closest<HTMLElement>("[data-brush]");
    if (b && b.dataset["brush"] !== prefs.brush) host.runCommand("brush", { id: b.dataset["brush"] });
  });
  // commands: painting.brush (a brush picked with the keys: Enter or Space on it)
  panels.brushes.addEventListener("click", (e) => {
    const t = e.target as HTMLElement;
    const b = t.closest<HTMLElement>("[data-brush]");
    if (b && e.detail === 0) host.runCommand("brush", { id: b.dataset["brush"] });
    const bm = t.closest<HTMLElement>("[data-brush-menu]");
    if (bm) brushListMenu(bm);
    const tm = t.closest<HTMLElement>("[data-tag-menu]");
    if (tm) tagMenu(tm);
  });
  // commands: painting.brushTagAssign (a brush's menu: Assign to tag, Remove from this tag)
  panels.brushes.addEventListener("contextmenu", (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>("[data-brush]");
    if (!b) return;
    e.preventDefault();
    brushCardMenu(b, b.dataset["brush"]!);
  });
  /**
   * Ctrl+wheel over a panel of pictures sizes them, as its menu's slider: while the wheel turns only their size on the screen follows it
   * (as a splitter's drag), and the size is set by its command once the wheel rests, the pictures drawn again and the setting kept then.
   * Each notch drawing every layer's picture again and saving the settings made it slow.
   */
  const WHEEL_REST_MS = 160;
  let wheeling: { kind: "brushes" | "layers" | "tools"; value: number; timer: number } | null = null;
  const thumbPreview = (kind: "brushes" | "layers" | "tools", v: number): void => {
    if (kind === "brushes") for (const g of document.querySelectorAll<HTMLElement>("[data-brush-grid], [data-b-presets]")) g.style.setProperty("--pt-card", `${v}px`);
    else if (kind === "layers") for (const ul of panels.layers.querySelectorAll<HTMLElement>(".pt-layers")) {
      ul.style.setProperty("--pt-thumb", `${v}px`);
      ul.style.setProperty("--pt-indent", `${Math.max(8, Math.round((prefs.layers.indent * (v + 8)) / 100))}px`);
    }
    else fitToolbox(v);
  };
  // commands: painting.brushView, painting.layersView, painting.toolbox (thumbWheel: the size set by its command when the wheel rests)
  const thumbWheel = (e: WheelEvent): void => {
    if (!e.ctrlKey || !e.deltaY) return;
    const t = e.target as Node;
    // (anywhere in a panel whose pictures have a size: the Brushes panel and the brush editor's presets, the Layers panel, the toolbox)
    const kind = (t as HTMLElement).closest?.("[data-b-presets]") || panels.brushes.contains(t) ? "brushes" : panels.layers.contains(t) ? "layers" : panels.tools.contains(t) ? "tools" : null;
    if (!kind) return;
    e.preventDefault();
    const way = e.deltaY < 0 ? 1 : -1;
    if (wheeling && wheeling.kind !== kind) settleWheel();
    const now = wheeling?.value ?? (kind === "brushes" ? prefs.brushThumb : kind === "layers" ? prefs.layers.thumb : toolIcon());
    const value = kind === "brushes" ? clamp(now + way * BRUSH_THUMB.step, BRUSH_THUMB.min, BRUSH_THUMB.max) : kind === "layers" ? clamp(now + way * 4, 20, 80) : clamp(now + way * 2, TOOL_ICON_MIN, TOOL_ICON_MAX);
    if (wheeling) clearTimeout(wheeling.timer);
    wheeling = { kind, value, timer: window.setTimeout(settleWheel, WHEEL_REST_MS) };
    thumbPreview(kind, value);
  };
  function settleWheel(): void {
    const w = wheeling;
    if (!w) return;
    clearTimeout(w.timer);
    wheeling = null;
    if (w.kind === "brushes") host.runCommand("brushView", { size: w.value });
    else if (w.kind === "layers") host.runCommand("layersView", { thumb: w.value });
    else host.runCommand("toolbox", { icon: w.value });
  }
  // commands: painting.brushView, painting.layersView, painting.toolbox (thumbWheel: only over the Brushes, Layers or toolbox panels, or the brush editor's presets)
  document.addEventListener("wheel", thumbWheel, { passive: false });
  /** The brush list's menu (the Brushes panel's and the brush editor's presets'). */
  function brushListMenu(bm: HTMLElement): void {
      host.menu(bm, "Brush list", [
        { name: "Thumbnails", icon: "layoutGrid", hint: "Each brush by its picture", checked: prefs.brushView === "thumbnails", does: ["brushView", { view: "thumbnails" }] },
        { name: "Details", icon: "list", hint: "Each brush by its picture and name", checked: prefs.brushView === "details", does: ["brushView", { view: "details" }] },
        { name: "Thumbnail size", icon: "image", hint: "The brushes' pictures; Ctrl+wheel too", does: ["brushView"], range: { min: BRUSH_THUMB.min, max: BRUSH_THUMB.max, step: BRUSH_THUMB.step, value: prefs.brushThumb, default: BRUSH_THUMB.def, option: "size" } },
      ]);
  }

  // colour
  panels.colour.classList.add("pt-colour-panel");
  panels.colour.innerHTML = `<div class="pt-colours"><button type="button" class="pt-swatch is-main" data-swatch="main" aria-label="Paint colour" title="Paint colour"></button><button type="button" class="pt-swatch is-second" data-swatch="second" aria-label="Second colour: swap (X)" title="Second colour: swap (X)"></button>${actBtn("swap")}</div><div class="pt-colour-mask" data-colour-mask>${maskBarHtml(I)}</div><div class="pt-colour-main"><div class="pt-picker" data-picker></div><div class="pt-strip" data-strip="history" role="group" aria-label="Colour history"><div class="pt-strip-cells"></div>${actBtn("historyClear")}</div><div class="pt-strip" data-strip="common" role="group" aria-label="Colours from image"><div class="pt-strip-cells"></div>${actBtn("commonColours")}</div></div>`;
  // (its eyedropper, as the original's colour sampler: the painting under the pointer, all visible layers or the current one; elsewhere
  // in the window, the window's picture)
  const pickerEye: PickerEye = {
    sample: (x, y, radius) => {
      const under = document.elementsFromPoint(x, y).find((e) => !e.closest(".cp-eye-layer"));
      if (!painting || !under || !stage.contains(under)) return null;
      const [px, py] = toPainting(x, y);
      return painting.sampleAt(px, py, radius, prefs.sampler.from === "layer" ? painting.active ?? undefined : undefined);
    },
    sampler: () => prefs.sampler,
    onSampler: (s) => host.runCommand("samplerOptions", { radius: s.radius, blend: s.blend, update: s.update }),
    onSample: (hex) => {
      if (prefs.sampler.palette && palDoc) host.runCommand("paletteAdd", { group: palDoc.groups[0]?.name ?? "", colour: hex });
    },
    rows: () => [
      { name: "Sample", hint: "All visible layers, or only the current one", type: "choice", value: prefs.sampler.from, def: SAMPLER_DEFAULTS.from, choices: [["merged", "All visible layers"], ["layer", "Current layer"]], onChange: (v) => host.runCommand("samplerOptions", { from: v }) },
      { name: "Add to palette", hint: "Each sample to the Palette panel's palette", type: "switch", value: prefs.sampler.palette, def: SAMPLER_DEFAULTS.palette, onChange: (on) => host.runCommand("samplerOptions", { palette: on }) },
    ],
  };
  for (const cells of panels.colour.querySelectorAll<HTMLElement>(".pt-strip-cells")) host.copySwatches(cells);
  const pickerView = host.colourPicker(panels.colour.querySelector<HTMLElement>("[data-picker]")!, prefs.colour, (hex) => host.runCommand("colour", { hex }), pickerEye, tools.colour!);
  // commands: painting.swap, painting.colour (the second colour, a colour used lately)
  panels.colour.addEventListener("click", (e) => {
    const t = e.target as HTMLElement;
    if (t.closest('[data-swatch="second"]')) host.runCommand("swap");
    // (a strip's swatch, as the picker's own: its swatches it chooses itself)
    const r = t.closest<HTMLElement>(".pt-strip [data-c]");
    if (r) host.runCommand("colour", { hex: r.dataset["c"] });
  });
  // ---- the Artistic Color Selector panel (src/painting/artistic-panel.ts): its settings kept with the painting's preferences
  // ---- the Gamut Masks panel (src/painting/gamut-panel.ts): the mask picked, read from its file, is the one the selector uses
  let gamutMask: GamutMask | null = null;
  /** The mask being edited, as the original's: its file ("" until saved), its painting, its title and description, and its shapes previewed. */
  let maskEdit: { file: string; title: string; description: string; p: Painting; preview: GamutMask | null } | null = null;
  const gamutPanel = createGamutPanel({ el: panels.gamut, bar: bars.gamut!, list: () => host.gamutMaskFiles(), kept: (file) => builtInWhy("gamutmasks", file), state: () => prefs.gamut, run: (o) => host.runCommand("gamutMask", o), edit: (o) => host.runCommand("gamutMaskEdit", o), editing: () => maskEdit, icon: I });
  /** The mask the selectors show: the one being edited (its preview), else the one picked, with its switch and turn. */
  const maskShown = (): { mask: GamutMask | null; on: boolean; rotation: number; preview?: MaskShape[] } =>
    maskEdit?.preview ? { mask: maskEdit.preview, on: true, rotation: turning ?? prefs.gamut.rotation } : { mask: gamutMask, on: prefs.gamut.on, rotation: turning ?? prefs.gamut.rotation };
  /** The mask's turn while its field is dragged (null: as kept), drawn at most once a frame. */
  let turning: number | null = null, turnFrame = 0;
  const turnMask = (deg: number | null): void => {
    turning = deg;
    if (deg === null) return;
    if (!turnFrame) turnFrame = requestAnimationFrame(() => ((turnFrame = 0), gamutChanged()));
  };
  const colourMaskBar = panels.colour.querySelector<HTMLElement>("[data-colour-mask]")!;
  wireMaskBar(colourMaskBar, () => prefs.gamut.on, (o) => host.runCommand("gamutMask", o), (d) => turnMask(d));
  /**
   * The mask over the Colour panel's disc, as the original's over its colour wheel (its toolbar shown with the disc only): only the colours
   * inside it are taken there. Its hues start at the left as the original's wheel's, half a turn from the disc's own.
   */
  const syncDiscMask = (): void => {
    const gm = maskShown(), m = gm.on ? gm.mask : null, turn = gm.rotation + 180;
    syncMaskBar(colourMaskBar, gm);
    pickerView.limit(m ? { allows: (ux, uy) => maskClear(m, turn, ux, uy, gm.preview), draw: (g, px) => drawMask(g, m, turn, px / 2, px / 2, px / 2, gm.preview) } : null);
  };
  /** The mask changed (picked, switched, turned, previewed): every selector that shows it drawn again. */
  const gamutChanged = (): void => {
    artisticPanel.draw();
    syncDiscMask();
  };
  const loadGamut = async (): Promise<void> => {
    const f = prefs.gamut.file;
    gamutMask = f ? await gamutPanel.mask(f) : null;
    gamutChanged();
  };
  const brushHud = createBrushHud({
    el: panels.brushHud,
    bar: bars.brushHud!,
    brush: () => {
      const b = brush(), st = settingsOf(b);
      return { id: b.id, name: b.name, engine: st.engine, params: st.params, size: sizeOf(b), opacity: opacityOf(b), angle: prefs.angles[prefs.brush] ?? 0, edited: edited.has(b.id) };
    },
    chosen: () => prefs.hud,
    rows: (el, o) => host.settingRows(el, o),
    run: (a, o) => host.runCommand(a, o),
    menu: (at, t, rows) => host.menu(at, t, rows(), rows),
    pic: (el) => drawPic(el),
    icon: (n) => I(n),
  });
  const artisticPanel = createArtistic({ el: panels.artistic, bar: bars.artistic!, turnMask: (d) => turnMask(d), state: () => prefs.artistic, colours: () => ({ fg: prefs.colour, bg: prefs.second }), run: (a, o) => host.runCommand(a, o), menu: (at, t, rows) => host.menu(at, t, rows(), rows), icon: (n) => I(n), gamut: maskShown });
  /** The mask's page in the editor, in px (its SVG's units). */
  const MASK_PAGE = 600;
  /**
   * The editor's painting, as the original's template: the selector's wheel (hues round, saturation out, at the value taken) on grey, and
   * over it the vector layer maskShapesLayer holding the mask's shapes, white.
   */
  function maskTemplate(mask: GamutMask | null): Painting {
    const W = MASK_PAGE, a = prefs.artistic, x = artisticPanel.picked().x;
    const p = new Painting(W, W, (q) => {
      const n = q.addPaintNode("Wheel"), c = ctxOf(q.canvases.get(n.id)!), img = c.createImageData(W, W);
      for (let j = 0; j < W; j++)
        for (let i = 0; i < W; i++) {
          const dx = (i + 0.5) / (W / 2) - 1, dy = (j + 0.5) / (W / 2) - 1, r = Math.hypot(dx, dy), k = (j * W + i) * 4;
          const hx = r > 1 ? "#808080" : artHex(a.model, (((Math.atan2(-dy, -dx) / (Math.PI * 2)) % 1) + 1) % 1, r, x, a.luma);
          img.data[k] = parseInt(hx.slice(1, 3), 16);
          img.data[k + 1] = parseInt(hx.slice(3, 5), 16);
          img.data[k + 2] = parseInt(hx.slice(5, 7), 16);
          img.data[k + 3] = 255;
        }
      c.putImageData(img, 0, 0);
      q.touched(n.id, { x0: 0, y0: 0, x1: W, y1: W });
      q.active = n.id;
    });
    // (the mask's shapes as the layer's shape: drawn on the page and made a shape, as Convert to Shape makes one)
    let items = "[]";
    if (mask?.shapes.length && host.vectorShape) {
      const c = makeCanvas(W, W), g = ctxOf(c);
      g.scale(W / mask.size, W / mask.size);
      for (const sh of mask.shapes) g.fill(sh.path, sh.rule);
      const px = g.getImageData(0, 0, W, W).data, alpha = new Uint8Array(W * W);
      for (let i = 0; i < alpha.length; i++) alpha[i] = px[i * 4 + 3]!;
      items = host.vectorShape("[]", alpha, W, W, "#ffffff") ?? "[]";
    }
    ops.addKindLayer(p, "vector", { name: "maskShapesLayer", vector: items }, "Add Layer");
    return p;
  }
  /** The shapes of the editor's maskShapesLayer as a mask's SVG (null: no such layer or no shapes on it). */
  function maskFromEditor(title: string, description: string): { svg: string; mask: GamutMask } | null {
    const e = maskEdit, layer = e?.p.all().find((n) => n.kind === "vector" && n.name === "maskShapesLayer");
    const page = layer && host.vectorSvg ? host.vectorSvg(layer.vector ?? "[]", e!.p.width, e!.p.height) : null;
    const shapes = page ? maskShapesOf(page) : "";
    if (!shapes) return null;
    const svg = maskSvg(title, description, e!.p.width, shapes), mask = readMaskSvg(svg);
    return mask?.shapes.length ? { svg, mask } : null;
  }
  /** The editor closed: its painting too, unless it was closed already. */
  function endMaskEdit(): void {
    const e = maskEdit;
    maskEdit = null;
    const i = e ? docs.findIndex((d) => d.p === e.p) : -1;
    if (i >= 0) act("docClose", { index: i, discard: true }, true);
    void gamutPanel.draw().then(loadGamut);
  }
  void gamutPanel.draw().then(loadGamut);
  function drawColours(): void {
    const m = panels.colour.querySelector<HTMLElement>('[data-swatch="main"]')!, s = panels.colour.querySelector<HTMLElement>('[data-swatch="second"]')!;
    artisticPanel.draw();
    m.style.setProperty("--pt-sw", prefs.colour);
    s.style.setProperty("--pt-sw", prefs.second);
    strip("history", colourHistory());
    strip("common", common);
  }
  /** The colour history now: the painting's own, or the one for all of them. */
  const colourHistory = (): string[] => (host.setting("historyPerPainting") === true && current ? (ownHistory.get(current.p) ?? []) : prefs.recent);
  const setHistory = (list: string[]): void => {
    if (host.setting("historyPerPainting") === true && current) ownHistory.set(current.p, list);
    else prefs.recent = list;
  };
  /** A colour painted with (never the eraser's) goes first in the history, as the original's. */
  const used = (hex: string): void => {
    setHistory([hex, ...colourHistory().filter((c) => c !== hex)].slice(0, Number(host.setting("historySize") ?? 20) || 20));
    drawColours();
  };
  /** The painting's main colours, taken by Colours from image (and after each stroke with Update every stroke). */
  let common: string[] = [];
  const takeCommon = (): void => {
    if (!current) return;
    const pic = current.p.picture(256), d = ctxOf(pic).getImageData(0, 0, pic.width, pic.height).data;
    common = host.mainColours(d, Number(host.setting("commonCount") ?? 12) || 12);
    drawColours();
  };
  /** A strip of colour squares as the original's colour selector's: shown or not, standing or lying, its lines, square size and scrolling. */
  function strip(k: "history" | "common", list: readonly string[]): void {
    const el = panels.colour.querySelector<HTMLElement>(`[data-strip="${k}"]`)!, cells = el.querySelector<HTMLElement>(".pt-strip-cells")!;
    const set = (n: string): unknown => host.setting(`${k}${n}`);
    el.hidden = set("Show") === false;
    const vertical = set("Align") === "vertical", lines = Math.max(1, Number(set("Lines") ?? 1) || 1);
    el.dataset["align"] = vertical ? "vertical" : "horizontal";
    el.classList.toggle("is-fixed", set("Scroll") === false);
    el.style.setProperty("--pt-patch", `${Number(set("Patch") ?? 16) || 16}px`);
    el.style.setProperty("--pt-lines", String(lines));
    const html = list.map((c) => host.swatchHtml(c)).join("");
    if (cells.innerHTML !== html) cells.innerHTML = html;
  }

  // layers (src/painting/layers-panel.ts)
  /** The layers' own clipboard (Cut, Copy, Paste layer). */
  let layerClip: LayerClip | null = null;
  /** Isolate: only the active layer, or its group, shows (the rest hidden for a while, not changed). */
  let isolated: { group: boolean } | null = null;
  const modeOf = (e: MouseEvent): SelectMode => (e.shiftKey && e.altKey ? "intersect" : e.shiftKey ? "add" : e.altKey ? "subtract" : "replace");
  /** What a selection tool's press does, by its keys as the original's: Ctrl a new one, Shift adds, Alt takes away, Shift and Alt only where both are, Ctrl and Alt where only one is; else its Action. */
  const pressMode = (e: MouseEvent): SelectMode => {
    // (Swap Ctrl and Alt in Settings: the two keys trade their parts, as the original's)
    const swap = host.setting("switchSelectionCtrlAlt") === true, ctrl = e.ctrlKey || e.metaKey, c = swap ? e.altKey : ctrl, alt = swap ? ctrl : e.altKey;
    return c && alt && !e.shiftKey ? "xor" : c && !alt && !e.shiftKey ? "replace" : e.shiftKey && alt && !c ? "intersect" : e.shiftKey && !c ? "add" : alt && !c ? "subtract" : prefs.selectAction;
  };
  const thumbs = new Map<string, Canvas>();
  /** The layer style copied last (Copy Layer Style), for Paste Layer Style; it goes on the system clipboard as text too, as the original's. */
  let styleClip: LayerStyle | null = null;
  /** The active node when it can have a style (a layer, not a mask), else null. */
  const styleTarget = (): LayerMeta | null => {
    const n = painting?.find(painting.active)?.node;
    return n && n.kind !== "mask" ? n : null;
  };
  const activeStyle = (): LayerStyle | undefined => styleTarget()?.style;
  /** The open Layer Styles window's list of saved styles, drawn again when the resource folder is read. */
  const styleWatch = new Set<() => void>();
  /** The saved styles of each layer style library of the resource folder (one that cannot be read lists none). */
  const styleLibraries = async (): Promise<Array<{ file: string; styles: NamedStyle[] }>> =>
    Promise.all(
      (await host.styleFiles().catch(() => [])).map(async (f) => {
        const b = await f.bytes().catch(() => null);
        let styles: NamedStyle[] = [];
        try {
          styles = b ? readAsl(b) : [];
        } catch {
          /* (not a library: listed empty) */
        }
        return { file: f.file, styles };
      }),
    );
  const styleCtx: LayerStyleWindowCtx = {
    libraries: styleLibraries,
    watch: (fn) => {
      styleWatch.add(fn);
      return () => void styleWatch.delete(fn);
    },
    dialog: (o) => host.dialog(o),
    rows: (el, o) => host.settingRows(el, o),
    run: (a, o) => host.runCommand(a, o),
    pick: (kind, anchor) => filterFields.pick(kind, anchor),
    nameOf: (kind, id) => filterFields.nameOf(kind, id),
    // (shown as it changes, kept by nothing: OK keeps it as one undo step, Cancel puts back the style before)
    preview: (layer, style) => {
      const n = painting?.find(layer)?.node;
      if (!n) return;
      if (style) n.style = style;
      else delete n.style;
      painting!.recompose(null);
      redraw();
    },
    page: () => prefs.stylePage,
    keepPage: (id) => {
      prefs.stylePage = id;
      keep();
    },
  };
  const layersPanel = createLayersPanel({
    el: panels.layers,
    rootShown: () => host.setting("showRootLayer") === true,
    bar: bars.layers!,
    tools: tools.layers!,
    root,
    painting: () => painting,
    run: (a, o) => host.runCommand(a, o),
    icon: I,
    menu: (anchor, title, rows, again) => host.menu(anchor, title, rows, again),
    chooseColour: (anchor, n, v, pick) => host.chooseColour(anchor, n, v, pick),
    pickPicture: (anchor) => host.pickPicture(anchor),
    isolated: () => !!isolated,
    rows: (el, o) => host.settingRows(el, o),
    dialog: (o) => host.dialog(o),
    filterFields,
    styleCopied: () => !!styleClip,
    pattern: () => prefs.pattern,
    thumb: (slot, id, size) => {
      const t = layerShot(id, size, thumbs.get(id));
      if (!t) return;
      thumbs.set(id, t);
      if (t.parentElement !== slot) slot.replaceChildren(t);
    },
    shot: (id, size) => layerShot(id, size),
  });
  layersPanel.setLook(prefs.layers);
  /** The pixels' change count each layer picture was drawn at (a picture is drawn again only when they changed). */
  const shotRev = new WeakMap<HTMLCanvasElement, string>();
  /** A layer's picture `size` px at most a side (its pixels, or what it shows), drawn into `into` when that is the right size. */
  function layerShot(id: string, size: number, into?: HTMLCanvasElement): HTMLCanvasElement | null {
    const p = painting, n = p?.find(id)?.node;
    if (!p || !n) return null;
    const k = Math.min(1, size / Math.max(p.width, p.height));
    const same = into?.width === Math.max(1, Math.round(p.width * k));
    // (a pixel layer's picture drawn again only when its pixels changed, from its squares: never every layer's whole picture again)
    // (a group, fill, filter or other layer: drawn again only when it or anything in it changed, its look or a pixel: a group's whole
    // picture made at every change of anything was the slow part of a painting of many layers, and its memory too)
    let revs = 0, outside = false;
    const visit = (m: LayerMeta): void => {
      revs += p.revOf(m.id);
      // (a filter or a clone shows other layers too: then every layer's changes count)
      if (m.kind === "filter" || m.kind === "clone") outside = true;
      for (const c of [...(m.masks ?? []), ...(m.children ?? [])]) visit(c);
    };
    if (!n.tiles) visit(n);
    if (outside) for (const m of p.nodes) visit(m);
    const rev = n.tiles ? `${p.revOf(id)}` : `${revs}|${JSON.stringify(outside ? p.nodes : n, (k, v: unknown) => (k === "tiles" ? undefined : v))}`;
    if (same && rev !== null && shotRev.get(into!) === rev) return into!;
    const src = n.tiles ? null : p.layerPictureSmall(id, k);
    if (!n.tiles && !src) return null;
    const t = same ? into! : makeCanvas(Math.max(1, p.width * k), Math.max(1, p.height * k));
    const x = ctxOf(t);
    x.clearRect(0, 0, t.width, t.height);
    if (src) x.drawImage(src, 0, 0, t.width, t.height);
    else if (!p.drawSmall(id, x, t.width / p.width)) return null;
    shotRev.set(t, rev);
    return t;
  }
  /** What a vector layer's shapes snap to besides one another: the painting's edges, and each other visible layer where it has anything
   *  (a paint layer by its pixels, another vector layer by its picture, kept until its items change). */
  const vectorBoxes = new Map<string, { items: string; box: { x0: number; y0: number; x1: number; y1: number } | null }>();
  function snapBoxesOf(p: Painting, editing: string | ReadonlySet<string>): Array<{ x0: number; y0: number; x1: number; y1: number }> {
    const out = [{ x0: 0, y0: 0, x1: p.width, y1: p.height }];
    const skip = (id: string): boolean => (typeof editing === "string" ? id === editing : editing.has(id));
    const walk = (list: readonly LayerMeta[]): void => {
      for (const n of list) {
        if (!n.visible || skip(n.id)) continue;
        if (n.kind === "clone") {
          // (a clone by its source's pixels, where it is placed)
          const b = seenBox(p, n);
          if (b) out.push(b);
        } else if (n.kind === "paint") {
          const b = p.contentBox(n.id);
          if (b) out.push(b);
        } else if (n.kind === "vector") {
          const items = n.vector ?? "[]", had = vectorBoxes.get(n.id);
          if (had?.items !== items) {
            const b = exactBounds(imageOps.devOfCanvas(p.layerPicture(n.id)));
            vectorBoxes.set(n.id, { items, box: b && { x0: b.x, y0: b.y, x1: b.x + b.w, y1: b.y + b.h } });
          }
          const b = vectorBoxes.get(n.id)!.box;
          if (b) out.push(b);
        } else if (n.kind === "group" && n.children) walk(n.children);
      }
    };
    walk(p.nodes);
    return out;
  }
  /** The vector layer edited by the app's own tools now (Tool Options reads it from its first drawing). */
  let vectorEd: { p: Painting; id: string; ed: VectorEditor; items: string } | null = null;
  const closeVectorEd = (): void => {
    if (!vectorEd) return;
    vectorEd.p.vectorEditing = null;
    vectorEd.p.recompose(null);
    vectorEd.ed.close();
    vectorEd = null;
  };
  /** A document's painting closed: the vector editor on it first (it draws the painting as it goes), then its pictures given back. */
  const closePainting = (p: Painting): void => {
    if (vectorEd?.p === p) closeVectorEd();
    p.dispose();
  };
  // (the options bar, the canvas view's own chips bar: over the painting at the top, in the middle, as the canvas's)
  const optBar = host.chips.bar("Tool options");
  optBar.el.classList.add("pt-optbar");
  optBar.el.dataset["optbar"] = "";
  stage.append(optBar.el);
  const toolOptions = createToolOptions({
    tool: () => {
      const t = TOOLS.find((x) => x.id === tool)!;
      return { id: tool, name: t.name, icon: t.icon };
    },
    bar: { ...optBar, chips: host.chips },
    actions: toolActions,
    vector: () => !!vectorEd,
    smoothing: () => prefs.smoothing,
    selectAction: () => prefs.selectAction,
    fill: () => prefs.fill,
    enclose: () => prefs.enclose,
    smartPatch: () => prefs.smartPatch,
    colorize: () => ({ meta: painting?.find(painting.active)?.node.colorize ?? null, colour: prefs.colour }),
    selectOptions: (t) => prefs.selectTools[t],
    shapeOptions: (t) => prefs.shapes[t],
    gradient: () => prefs.gradientTool,
    zoomMode: () => zoomMode,
    multibrush: () => prefs.multibrush,
    dyna: () => prefs.dyna,
    magnetic: () => prefs.magnetic,
    measure: () => ({ ...measured(), unit: prefs.measureUnit, ppi: painting?.resolution ?? 72 }),
    transform: () => {
      const t = tf, tt = prefs.transformTool;
      const cage = t && caging() ? warpOf(t) : null, cageState = { ready: !!cage && cage.orig.length >= 3, editing: !cage || cage.editing };
      const mesh = { meshColumns: t?.mesh ? t.mesh.w - 1 : 1, meshRows: t?.mesh ? t.mesh.h - 1 : 1, meshShowHandles: tt.meshShowHandles, meshSymmetrical: tt.meshSymmetrical, meshScaleHandles: tt.meshScaleHandles };
      if (!t) return { values: null, keepAspect: tt.keepAspect, aroundPivot: tt.aroundPivot, pivot: 8, mode: tt.mode, warp: tt, cage: cageState, liquify: { ...liqOptions(), mode: tt.liquifyMode }, mesh };
      const a = t.args, [x, y] = tfm.positionOf(a), r2 = (v: number): number => Math.round(v * 100) / 100;
      const hw = (t.bounds.x1 - t.bounds.x0) / 2, hh = (t.bounds.y1 - t.bounds.y0) / 2;
      const pivot = tfm.PIVOT_DIRS.findIndex(([dx, dy]) => Math.abs(dx * hw - a.pivot[0]) < 1e-6 && Math.abs(dy * hh - a.pivot[1]) < 1e-6);
      const deg = ((((a.az * 180) / Math.PI) % 360) + 360) % 360, degOf = (v: number | undefined): number => r2(((((v ?? 0) * 180) / Math.PI) % 360 + 360) % 360);
      return { values: { x: Math.round(x), y: Math.round(y), rotation: r2(deg), rotationX: degOf(a.ax), rotationY: degOf(a.ay), camera: Math.round(a.cam ?? 1024), width: Math.round(a.sx * 100), height: Math.round(a.sy * 100), shearX: r2(a.shx * 100), shearY: r2(a.shy * 100) }, keepAspect: tt.keepAspect, aroundPivot: tt.aroundPivot, pivot, mode: tt.mode, warp: tt, cage: cageState, liquify: { ...liqOptions(), mode: tt.liquifyMode }, mesh };
    },
    crop: () => ({ options: prefs.crop, rect: cropBox.rect, locks: { width: cropBox.widthLocked, height: cropBox.heightLocked, ratio: cropBox.ratioLocked }, ratio: cropBox.ratio, typeOff: !cropTypeSelectable() }),
    references: () => {
      const p = painting, sel = p ? p.refImages.filter((r) => refTool.picked().includes(r.id)) : [];
      if (!sel.length) return null;
      const same = <T,>(f: (r: RefImage) => T): T | null => (sel.every((r) => f(r) === f(sel[0]!)) ? f(sel[0]!) : null);
      return { opacity: same((r) => r.opacity) ?? sel[0]!.opacity, saturation: same((r) => r.saturation) ?? sel[0]!.saturation, keepAspect: same((r) => r.keepAspect), link: sel.every((r) => r.link), linkable: sel.every((r) => !!r.file) };
    },
    assistant: () => {
      const p = painting, id = tool === "assistant" ? assistTool.selected() : null, a = id ? p?.assists.list.find((x) => x.id === id) : undefined;
      return { type: prefs.assistTool.type, local: prefs.assistTool.local, colour: p?.assistColour ?? "#b0b0b0ff", picked: a && p ? { kind: a.kind, sh: p.assistShared.get(a.id) ?? SHARED_DEFAULTS } : null, buttons: assistButtons };
    },
    assistSnap: () => assistSnap[tool === "multibrush" ? "multibrush" : "brush"],
    blendNames: BLEND_NAMES,
    labelColours: LABEL_COLOURS,
    chooseColour: (anchor, name, value, pick) => host.chooseColour(anchor, name, value, pick),
    run: (a, o) => host.runCommand(a, o),
    icon: (n) => I(n),
    rows: (el, o) => host.settingRows(el, o),
  });
  /** Cumulative undo as set, for a painting (null: off). */
  const cumulativeNow = (): CumulativeUndo | null => {
    const { on, ...c } = prefs.cumulative;
    return on ? c : null;
  };
  const history = createHistoryPanel({
    el: panels.history,
    cumulative: () => prefs.cumulative.on,
    menu: (at, rows) => host.menu(at, "Undo History", rows),
    steps: () => painting?.history ?? null,
    run: (a, o) => host.runCommand(a, o),
    picture: () => {
      const p = painting;
      if (!p) return null;
      const k = Math.min(32 / p.width, 32 / p.height), c = makeCanvas(Math.max(1, Math.round(p.width * k)), Math.max(1, Math.round(p.height * k)));
      // (as shown: a kept result still drawn in bands shows its preview, the same at this size)
      ctxOf(c).drawImage(p.shownComp, 0, 0, c.width, c.height);
      return c;
    },
  });
  /** Brush Preset History: the brushes marked to rise (Bubble Up on Repeated Use), for this session as in the original. */
  const bubbling = new Set<string>();
  // ---- the Grid and Guides panel, as the original's docker: the grid's rows as its type has them, then the guides', in the app's own rows
  const STYLES = [["solid", "Lines"], ["dashed", "Dashed"], ["dotted", "Dots"]] as const;
  const ON = new Set(["xActive", "yActive", "spacingLocked", "angleLeftActive", "angleRightActive", "angleLocked", "offsetLocked"]);
  const gridRow = (k: string, label: string, tip: string, when?: readonly string[]): PaintSetting => ({ k, t: "toggle", label, def: ON.has(k), tip, ...(when ? { when } : {}) });
  const ANGLES = ["type", "isoLegacy", "iso"] as const, SUBS = ["type", "rectangle", "iso"] as const, RECT = ["type", "rectangle"] as const;
  const gridPanel = host.settingRows(panels.gridGuides, {
    sections: () => [
      { title: "Grid", items: [
        gridRow("show", "Show grid", "Show the grid over the painting"),
        gridRow("snap", "Snap to grid", "Shapes, lines and gradients snap to it", RECT),
        { k: "type", t: "choice", label: "Type", opts: [["rectangle", "Rectangle"], ["isoLegacy", "Isometric (Legacy)"], ["iso", "Isometric"]], def: "rectangle", dropdown: true, tip: "The grid's kind" },
        gridRow("xActive", "Use X spacing", "Draw the lines down", RECT),
        { k: "x", t: "range", label: "X spacing", min: 1, max: 10000, step: 1, def: 16, usual: [1, 500], tip: "Between the lines down, px", when: RECT },
        gridRow("yActive", "Use Y spacing", "Draw the lines across", RECT),
        { k: "y", t: "range", label: "Y spacing", min: 1, max: 10000, step: 1, def: 16, usual: [1, 500], tip: "Between the lines across, px", when: RECT },
        gridRow("spacingLocked", "Lock spacing", "X and Y spacing keep their ratio", RECT),
        gridRow("angleLeftActive", "Use left angle", "Draw the lines at the left angle", ANGLES),
        { k: "angleLeft", t: "range", label: "Left Angle", min: 0, max: 89, step: 1, def: 45, usual: [0, 89], tip: "Degrees", when: ANGLES },
        gridRow("angleRightActive", "Use right angle", "Draw the lines at the right angle", ANGLES),
        { k: "angleRight", t: "range", label: "Right Angle", min: 0, max: 89, step: 1, def: 45, usual: [0, 89], tip: "Degrees", when: ANGLES },
        gridRow("angleLocked", "Lock angles", "Both angles stay the same", ANGLES),
        { k: "cellSpacing", t: "range", label: "Cell Spacing", min: 10, max: 1000, step: 1, def: 30, usual: [10, 200], tip: "Between the lines, px", when: ["type", "isoLegacy"] },
        { k: "cellSize", t: "range", label: "Cell Size", min: 1, max: 500, step: 1, def: 30, usual: [1, 200], tip: "A cell's side, px", when: ["type", "iso"] },
        { k: "subdivision", t: "range", label: "Subdivision", min: 1, max: 10, step: 1, def: 2, usual: [1, 10], tip: "Cells between two main lines", when: SUBS },
        { k: "mainType", t: "choice", label: "Main Style", opts: STYLES, def: "solid", dropdown: true, tip: "The main lines" },
        { k: "mainColour", t: "colour", label: "Main colour", def: GRID_LOOK.main.colour, tip: "The main lines' colour" },
        { k: "subType", t: "choice", label: "Subdivision Style", opts: STYLES, def: "dashed", dropdown: true, tip: "The lines between", when: SUBS },
        { k: "subColour", t: "colour", label: "Subdivision colour", def: GRID_LOOK.sub.colour, tip: "The lines between: their colour", when: SUBS },
        { k: "verticalType", t: "choice", label: "Vertical Style", opts: [...STYLES, ["none", "None"]], def: "solid", dropdown: true, tip: "The upright lines", when: ["type", "iso"] },
        { k: "verticalColour", t: "colour", label: "Vertical colour", def: GRID_LOOK.vertical.colour, tip: "The upright lines' colour", when: ["type", "iso"] },
        gridRow("offsetActive", "Grid Offset", "Move the grid from the top left"),
        { k: "offsetX", t: "range", label: "X", min: -10000, max: 10000, step: 1, def: 0, usual: [0, 500], tip: "Offset across, px", when: ["offsetActive", "true"] },
        { k: "offsetY", t: "range", label: "Y", min: -10000, max: 10000, step: 1, def: 0, usual: [0, 500], tip: "Offset down, px", when: ["offsetActive", "true"] },
        gridRow("offsetLocked", "Lock offset", "X and Y offset keep their ratio", ["offsetActive", "true"]),
      ] },
      { title: "Guides", items: [
        gridRow("guidesShow", "Show guides", "Show the guides"),
        gridRow("guidesSnap", "Snap to guides", "Shapes, lines and gradients snap to them"),
        gridRow("guidesLock", "Lock guides", "Guides cannot be moved"),
        gridRow("rulers", "Show rulers", "Rulers along the view's top and left"),
        { k: "guidesType", t: "choice", label: "Guides", opts: STYLES, def: "solid", dropdown: true, tip: "The guides' lines" },
        { k: "guidesColour", t: "colour", label: "Guides colour", def: GUIDES_LOOK.colour, tip: "The guides' colour" },
      ] },
    ],
    get: (k) => {
      const g = painting?.grid, d = painting?.guides, L = prefs.gridLook;
      switch (k) {
        case "x": return g?.spacing[0] ?? 16;
        case "y": return g?.spacing[1] ?? 16;
        case "offsetX": return g?.offset[0] ?? 0;
        case "offsetY": return g?.offset[1] ?? 0;
        case "mainType": case "subType": case "verticalType": return L[k.slice(0, -4) as keyof GridLook].type;
        case "mainColour": case "subColour": case "verticalColour": return L[k.slice(0, -6) as keyof GridLook].colour;
        case "guidesShow": return d?.show ?? false;
        case "guidesSnap": return d?.snap ?? false;
        case "guidesLock": return d?.lock ?? false;
        case "rulers": return prefs.rulers.show;
        case "guidesType": return prefs.guidesLook.type;
        case "guidesColour": return prefs.guidesLook.colour;
        default: return (g?.[k as keyof typeof g] as number | string | boolean | undefined) ?? false;
      }
    },
    // commands: painting.grid, painting.guides, painting.rulers (each row of the panel)
    set: (k, v) => {
      if (k === "rulers") return void host.runCommand("rulers", { show: v === true });
      if (k.startsWith("guides")) {
        const key = k.slice(6).toLowerCase();
        return void host.runCommand("guides", { [key]: v });
      }
      host.runCommand("grid", { [k]: v });
    },
    reset: (keys) => keys.forEach((st) => (st.k === "rulers" ? host.runCommand("rulers", { show: false }) : st.k.startsWith("guides") ? host.runCommand("guides", { [st.k.slice(6).toLowerCase()]: st.def }) : host.runCommand("grid", { [st.k]: st.def }))),
  });
  gridPanel.build();
  bars.gridGuides!.innerHTML = `<button type="button" class="pt-btn" data-guides-clear aria-label="Delete all guides" title="Delete all guides">${I("trash2")}</button>`;
  // commands: painting.guides (the panel's Delete all guides)
  bars.gridGuides!.addEventListener("click", (e) => {
    if ((e.target as HTMLElement).closest("[data-guides-clear]")) host.runCommand("guides", { h: [], v: [] });
  });
  // ---- the Overview panel (src/painting/overview-panel.ts)
  const overview = createOverview({
    el: panels.overview,
    bar: bars.overview!,
    painting: () => painting,
    matrix: () => matrix(),
    stage: () => {
      const r = stage.getBoundingClientRect();
      return { width: r.width, height: r.height };
    },
    pose: () => pose,
    panBy: (dx, dy) => {
      pose = { ...pose, cx: pose.cx + dx, cy: pose.cy + dy };
      redraw();
    },
    centre: (q) => {
      pose = { ...pose, cx: q[0], cy: q[1] };
      redraw();
    },
    run: (a, o) => host.runCommand(a, o),
    rows: (el, o) => host.settingRows(el, o),
    icon: (n) => I(n),
    pinned: () => prefs.overviewPin,
    zoomLimits: () => zoomLimits(),
  });
  let overviewAt = "";
  // ---- the Histogram panel (src/painting/histogram-panel.ts)
  const histogram = createHistogram({ el: panels.histogram, painting: () => painting });
  // ---- the Channels panel (src/painting/channels-panel.ts): which channels the view shows, for each open painting (not saved, as the view's)
  const shownChannels = new WeakMap<Painting, ChannelFlags>();
  const channelsOf = (p: Painting | null): ChannelFlags => (p && shownChannels.get(p)) || ALL_CHANNELS;
  const channelsPanel = createChannels({ el: panels.channels, painting: () => painting, flags: () => channelsOf(painting), run: (a, o) => host.runCommand(a, o) });
  /** The 2D view's picture with only the channels shown (made again after a change: the graphics card's view does it as it draws). */
  let channelPic: { of: Painting; key: string; pic: Canvas } | null = null;
  const channelPicOf = (p: Painting): Canvas => {
    const f = channelsOf(p), key = f.join();
    if (channelPic?.of === p && channelPic.key === key) return channelPic.pic;
    const pic = makeCanvas(p.width, p.height), x = ctxOf(pic), img = ctxOf(p.shownComp).getImageData(0, 0, p.width, p.height);
    showChannels(img.data, f);
    x.putImageData(img, 0, 0);
    channelPic = { of: p, key, pic };
    return pic;
  };
  // ---- the Palette panel (src/painting/palette-panel.ts): the palette shown is the workspace's (by its name); its changes are kept in
  // memory, each palette with its own undo, until saved into its file (Save, or another palette loaded, as the original)
  type PalFile = Awaited<ReturnType<PaintingHost["paletteFiles"]>>[number];
  let palFiles: PalFile[] = [], palDoc: PaletteDoc | null = null, palFile = "", palSel: PalettePlace | null = null;
  const palHistory = new Map<string, { undo: string[]; redo: string[] }>(), palModified = new Set<string>(), palLocked = new Set<string>();
  const palHist = (): { undo: string[]; redo: string[] } => {
    let h = palHistory.get(palFile);
    if (!h) palHistory.set(palFile, (h = { undo: [], redo: [] }));
    return h;
  };
  const palettePanel = createPalettePanel({
    el: panels.palette,
    bar: bars.palette!,
    state: () => ({ doc: palDoc, selected: palSel, modified: palModified.has(palFile), locked: palLocked.has(palFile), canUndo: !!palDoc && palHist().undo.length > 0, canRedo: !!palDoc && palHist().redo.length > 0 }),
    actBtn: (a, extra) => actBtn(a, extra),
    run: (a, o) => host.runCommand(a, o),
    menu: (at, title, rows) => host.menu(at, title, rows),
    dialog: (o) => host.dialog(o),
    rows: (el, o) => host.settingRows(el, o),
  });
  palettePanel.draw();
  const palWindows = { dialog: (o: Parameters<PaintingHost["dialog"]>[0]) => host.dialog(o), rows: (el: HTMLElement, o: SettingRowsOptions) => host.settingRows(el, o) };
  /** The palettes of the lists (those taken out left out), read again. */
  const listPalettes = async (): Promise<PalFile[]> => (palFiles = (await host.paletteFiles().catch(() => [])).filter((f) => !prefs.palettesRemoved.includes(f.name)));
  /** A change of the palette shown, as one step of its own undo; `f` says why it cannot be made, or nothing. */
  const palChange = (f: (d: PaletteDoc) => string | void): Done => {
    if (!palDoc) return fail("Load a palette first.");
    if (palLocked.has(palFile)) return fail(`“${palDoc.name}” is locked.`);
    const was = JSON.stringify(palDoc), next = JSON.parse(was) as PaletteDoc, why = f(next);
    if (why) return fail(why);
    if (JSON.stringify(next) === was) return ok;
    const h = palHist();
    h.undo.push(was);
    if (h.undo.length > 200) h.undo.shift();
    h.redo = [];
    palDoc = next;
    palModified.add(palFile);
    palettePanel.draw();
    return ok;
  };
  /** The palette shown saved into its file when it has changes. */
  const palSave = async (): Promise<Done> => {
    if (!palDoc || !palModified.has(palFile)) return { ok: true, what: "Not changed" };
    const err = await host.savePalette(palFile, paletteParts(palDoc));
    if (err) return fail(err);
    palModified.delete(palFile);
    await listPalettes();
    palettePanel.draw();
    return { ok: true, what: palDoc.name };
  };
  /** A palette shown, by its name (the one before saved first when it has changes, as the original). */
  let palSeq = 0;
  const palLoad = async (name: string): Promise<Done> => {
    // (only the last load asked for is shown, when two overlap)
    const me = ++palSeq;
    const saved = await palSave();
    if (!saved.ok) return saved;
    const f = (await listPalettes()).find((x) => x.name === name);
    const d = f ? await f.doc().catch(() => null) : null;
    if (me !== palSeq) return { ok: true, what: name };
    if (!f || !d) return fail(`There is no palette “${name}” in the resource folder.`);
    palDoc = d;
    palFile = f.file;
    palSel = null;
    if (prefs.palette !== name) {
      prefs.palette = name;
      keep();
    }
    palettePanel.draw();
    return { ok: true, what: name };
  };
  if (prefs.palette) void palLoad(prefs.palette);
  const palGroup = (d: PaletteDoc, o: { group?: unknown }): PaletteDoc["groups"][number] | undefined => d.groups.find((g) => g.name === (typeof o.group === "string" ? o.group : (palSel?.group ?? "")));
  const palPlace = (o: Record<string, unknown>): PalettePlace | null =>
    o["column"] !== undefined || o["row"] !== undefined ? { group: str(o["group"]) ?? "", col: Math.trunc(num(o["column"]) ?? -1), row: Math.trunc(num(o["row"]) ?? -1) } : palSel;

  // ---- the Compositions panel (src/painting/compositions.ts)
  const compositionsPanel = createCompositionsPanel({
    el: panels.compositions,
    bar: bars.compositions!,
    painting: () => painting,
    run: (o) => host.runCommand("composition", o),
    exportAll: () => host.runCommand("compositionsExport"),
    menu: (at, title, rows) => host.menu(at, title, rows),
    icon: (n) => I(n),
  });
  // ---- the Digital Colors Mixer panel (src/painting/mixer-panel.ts): its colours kept with the painting's preferences
  const mixerPanel = createMixer({ el: panels.mixer, state: () => prefs.mixer, colour: () => prefs.colour, run: (a, o) => host.runCommand(a, o), chooseColour: (at, n, v, pick) => host.chooseColour(at, n, v, pick) });
  // ---- the Task Sets panel (src/painting/task-sets.ts): what Record caught, run again by a press; sets kept with the preferences
  const tasks: { on: boolean; list: TaskAction[]; skip: PaintingAction[] } = { on: false, list: [], skip: [] };
  const taskPanel = createTaskSets({
    el: panels.taskSets,
    bar: bars.taskSets!,
    list: () => tasks.list,
    recording: () => tasks.on,
    titleOf: (a) => PAINTING_ACTIONS[a].title,
    iconOf: (a) => PAINTING_ACTIONS[a].icon,
    icon: (n) => I(n),
    actBtn: (a, extra) => actBtn(a, extra),
    run: (a, o) => host.runCommand(a, o),
  });
  /** A command used from the interface (the host tells): kept while Record is on, as the original's (not its own, nor strokes or reading). */
  const taskSeen = (a: PaintingAction, o: Record<string, unknown>): void => {
    const k = tasks.skip.indexOf(a);
    if (k >= 0) return void tasks.skip.splice(k, 1);
    if (!tasks.on || a.startsWith("task") || PAINTING_ACTIONS[a].kind === "paint" || PAINTING_ACTIONS[a].kind === "read" || tasks.list.length >= 500) return;
    tasks.list.push({ a, o: JSON.parse(JSON.stringify(o)) as Record<string, unknown> });
    taskPanel.draw();
  };
  // ---- the Touch panel (src/painting/touch-panel.ts)
  createTouchPanel(panels.touch, (a, o) => host.runCommand(a, o), (n) => I(n));
  // ---- the Snapshot panel (src/painting/snapshots.ts)
  const snapshotsPanel = createSnapshotsPanel({ el: panels.snapshot, bar: bars.snapshot!, painting: () => painting, run: (o) => host.runCommand("snapshot", o), icon: (n) => I(n) });
  const patternsPanel = createPatternsPanel({
    el: panels.patterns,
    bar: bars.patterns!,
    list: async () => (await host.patternFiles()).filter((f) => !prefs.resRemoved.patterns.includes(f.name)),
    current: () => prefs.pattern,
    pick: (name) => host.runCommand("pattern", { name }),
    importButton: () => actBtn("patternsImport"),
  });
  void patternsPanel.draw();
  const presetHistory = createPresetHistoryPanel({
    el: panels.presetHistory,
    history: () => prefs.presetHistory,
    current: () => prefs.presetHistory.ids.indexOf(prefs.brush),
    name: (id) => brushById(id)?.name ?? id,
    picture: (id) => {
      const b = brushById(id);
      return b ? brushPicture(b, 48, 48) : document.createElement("span");
    },
    run: (a, o) => host.runCommand(a, o),
    menu: (anchor, rows) => host.menu(anchor, "Brush Preset History", rows),
  });
  // (the brush in use at the start counts as used, as the original adds the preset it opens with)
  usePreset(prefs.presetHistory, prefs.brush, bubbling);
  presetHistory.draw();
  /** The Select menu, in the original's order: what it can do here (its vector selections are not here yet). */
  const selectMenuRows = (): PaintMenuRow[] => {
    const has = !!painting?.selection, none = has ? {} : { off: "Nothing is selected" };
    const row = (a: PaintingAction, name: string, o?: Record<string, unknown>, extra: Partial<PaintMenuRow> = {}): PaintMenuRow => {
      const s = PAINTING_ACTIONS[a];
      return { name, icon: s.icon, hint: "keys" in s && s.keys ? s.keys : s.hint, does: o ? [a, o] : [a], ...extra };
    };
    return [
      row("selectAll", "Select all"),
      row("selectNone", "Deselect", undefined, none),
      row("reselect", "Reselect", undefined, painting?.lastSel ? {} : { off: "Nothing was deselected" }),
      row("selectInvert", "Invert selection"),
      {
        name: "Select opaque", icon: PAINTING_ACTIONS.selectOpaque.icon, hint: "Where the active layer has paint", sep: true,
        sub: [
          row("selectOpaque", "Select opaque (replace)", { mode: "replace" }),
          row("selectOpaque", "Select opaque (add)", { mode: "add" }, { sep: true }),
          row("selectOpaque", "Select opaque (subtract)", { mode: "subtract" }),
          row("selectOpaque", "Select opaque (intersect)", { mode: "intersect" }),
        ],
      },
      row("selectFeather", "Feather selection…", { ask: true }, { sep: true, ...none }),
      row("selectGrow", "Grow selection…", { ask: true }, none),
      row("selectShrink", "Shrink selection…", { ask: true }, none),
      row("selectBorder", "Border selection…", { ask: true }, none),
      row("selectSmooth", "Smooth", undefined, none),
      row("selectColorRange", "Colour Range…", { ask: true }, { sep: true }),
      row("selectDisplay", "Display Selection", { on: !selShown }, { sep: true, checked: selShown }),
      row("selectGlobalMask", "Show Global Selection Mask", { on: !painting?.showGlobalSelection }, { checked: !!painting?.showGlobalSelection }),
      row("selectScale", "Scale…", { ask: true }, none),
      row("selectToShape", "Convert to Shape", undefined, none),
      row("selectionBar", "Enable selection actions bar", { on: host.setting("selectionBar") === false }, { sep: true, checked: host.setting("selectionBar") !== false }),
    ];
  };
  /** The Edit menu, in the original's order (what it lists that has no use here is off, saying why). */
  const editMenuRows = (): PaintMenuRow[] => {
    const row = (a: PaintingAction, name: string, o?: Record<string, unknown>, extra: Partial<PaintMenuRow> = {}): PaintMenuRow => {
      const s = PAINTING_ACTIONS[a];
      return { name, icon: s.icon, hint: "keys" in s && s.keys ? s.keys : s.hint, does: o ? [a, o] : [a], ...extra };
    };
    const off = (name: string, icon: string, why: string, extra: Partial<PaintMenuRow> = {}): PaintMenuRow => ({ name, icon, hint: "", off: why, ...extra });
    const p = painting, has = !!p?.selection, noSel = has ? {} : { off: "Nothing is selected" };
    const eyedrop = typeof (window as { EyeDropper?: unknown }).EyeDropper === "function";
    return [
      row("undo", "Undo", undefined, p?.canUndo ? { hint: `Undo ${p.canUndo}` } : { off: "Nothing to undo" }),
      row("redo", "Redo", undefined, p?.canRedo ? { hint: `Redo ${p.canRedo}` } : { off: "Nothing to redo" }),
      row("editCut", "Cut", undefined, { sep: true }),
      row("editCopy", "Copy"),
      row("editCut", "Cut (sharp)", { sharp: true }, { icon: "scissorsLineDashed", ...noSel }),
      row("editCopy", "Copy (sharp)", { sharp: true }, { icon: "copy", ...noSel }),
      row("editCopyMerged", "Copy merged"),
      row("layerStyleCopy", "Copy Layer Style", undefined, activeStyle() ? {} : { off: "The active layer has no layer style" }),
      row("editPaste", "Paste"),
      row("editPaste", "Paste at Cursor", { at: true }, { hint: "Ctrl+Alt+V" }),
      row("editPasteInto", "Paste into Active Layer", undefined, { hint: "Ctrl+Shift+V" }),
      row("editPasteNew", "Paste into New Image"),
      row("referenceAdd", "Paste as Reference Image", { from: "clipboard", tool: true }, { hint: "Ctrl+Shift+R" }),
      off("Paste Shape Style", "clipboardPaste", "Vector layers use the canvas's own styles"),
      row("layerStylePaste", "Paste Layer Style", undefined, !styleClip ? { off: "No layer style was copied" } : !styleTarget() ? { off: "A mask has no layer style" } : {}),
      row("clear", "Clear", undefined, { sep: true }),
      row("fill", "Fill with Foreground Colour", undefined, { sep: true, hint: "Shift+Backspace" }),
      row("fill", "Fill with Background Colour", { second: true }, { hint: "Backspace" }),
      row("fill", "Fill with Pattern", { pattern: true }),
      {
        name: "Fill Special", icon: PAINTING_ACTIONS.fill.icon, hint: "At the brush's opacity",
        sub: [
          row("fill", "Fill with Foreground Colour (Opacity)", { opacity: true }, { hint: "Ctrl+Shift+Backspace" }),
          row("fill", "Fill with Background Colour (Opacity)", { second: true, opacity: true }, { hint: "Ctrl+Backspace" }),
          row("fill", "Fill with Pattern (Opacity)", { pattern: true, opacity: true }),
        ],
      },
      off("Stroke selected shapes", "penLine", "Vector layers use the canvas's own styles", { sep: true }),
      row("strokeSelection", "Stroke Selection…", { ask: true }, has ? {} : { off: "Nothing is selected" }),
      row("sampleScreen", "Sample Screen Colour", undefined, { sep: true, ...(eyedrop ? {} : { off: "This browser cannot sample the screen" }) }),
      off("Sample Screen Colour (Sample Real Canvas)", "pipette", "The browser's screen sampler does not say where it sampled"),
    ];
  };
  /** The Image menu, in the original's order (what it lists that has no use here is off, saying why). */
  const imageMenuRows = (): PaintMenuRow[] => {
    const row = (a: PaintingAction, name: string, o?: Record<string, unknown>, extra: Partial<PaintMenuRow> = {}): PaintMenuRow => {
      const s = PAINTING_ACTIONS[a];
      return { name, icon: s.icon, hint: "keys" in s && s.keys ? s.keys : s.hint, does: o ? [a, o] : [a], ...extra };
    };
    const has = !!painting?.selection;
    const off = (name: string, icon: string, why: string, extra: Partial<PaintMenuRow> = {}): PaintMenuRow => ({ name, icon, hint: "", off: why, ...extra });
    return [
      row("imageProperties", "Properties…"),
      row("imageBackground", "Image Background Colour and Transparency…", { ask: true }),
      off("Convert Image Colour Space…", "droplets", "Paintings here are 8-bit sRGB; colour spaces come with colour management"),
      off("Trim to Image Size", "crop", "Layers here hold nothing outside the image", { sep: true }),
      row("imageTrimLayer", "Trim to Current Layer"),
      row("cropToSelection", "Trim to Selection", undefined, has ? {} : { off: "Nothing is selected" }),
      off("Purge Unused Image Data", "trash2", "Clear squares are never kept here"),
      {
        name: "Rotate", icon: PAINTING_ACTIONS.imageRotate.icon, hint: "The whole image", sep: true,
        sub: [
          row("imageRotate", "Rotate Image…", { ask: true }),
          row("imageRotate", "Rotate Image 90° to the Right", { angle: 90 }, { icon: "rotateCwSquare", sep: true }),
          row("imageRotate", "Rotate Image 90° to the Left", { angle: -90 }, { icon: "rotateCcw" }),
          row("imageRotate", "Rotate Image 180°", { angle: 180 }, { icon: "iterationCcw" }),
        ],
      },
      row("imageShear", "Shear Image…", { ask: true }),
      row("imageMirror", "Mirror Image Horizontally", { axis: "horizontal" }, { sep: true }),
      row("imageMirror", "Mirror Image Vertically", { axis: "vertical" }, { icon: "flipVertical" }),
      row("imageScale", "Scale Image To New Size…", { ask: true }, { sep: true }),
      row("imageOffset", "Offset Image…", { ask: true }),
      row("imageCanvasSize", "Resize Canvas…", { ask: true }),
      row("imageSplit", "Image Split…", { ask: true }, { sep: true }),
      row("imageWavelet", "Wavelet Decompose…", { ask: true }),
      row("imageSeparate", "Separate Image…", { ask: true }),
    ];
  };
  const autoFilterOf = (p: Painting, w: number, h: number) => autoFilter({ w: p.width, h: p.height }, { w, h });
  /**
   * What the Fill and Enclose tools paint with: a colour, or the current pattern repeated from the painting's corner, turned and
   * scaled as the original's (rotate, then scale); null while the pattern is being read.
   */
  const fillInk = (f: { source: string; patternScale: number; patternRotate: number }): string | CanvasPattern | null => {
    if (f.source !== "pattern") return f.source === "bg" ? prefs.second : prefs.colour;
    const pic = patternPicture(prefs.pattern);
    if (!pic) {
      void patternsPanel.ensure(prefs.pattern);
      return null;
    }
    const pat = ctxOf(makeCanvas(1, 1)).createPattern(pic, "repeat")!, k = Math.max(1e-4, f.patternScale / 100);
    pat.setTransform(new DOMMatrix().rotate(f.patternRotate).scale(k));
    return pat;
  };
  /** A sample taken as the original's Color Sampler takes it: mixed into the foreground by Blend (100: the sample itself), each by its opacity. */
  const sampledHex = (c: readonly [number, number, number, number], blend: number): string => host.blendSample(prefs.colour, c, blend);
  /** Manage Resources while open (drawn again after a change). */
  let resMan: { again(): void } | null = null;
  /** The resources of a type as Manage Resources lists them, deleted ones too. */
  const picInto = (el: HTMLElement, blob: Promise<Blob | undefined>): void => {
    void blob.then((b) => {
      if (!b || !el.isConnected) return;
      const img = document.createElement("img");
      img.className = "pt-brush-icon";
      img.alt = "";
      img.src = URL.createObjectURL(b);
      img.onload = () => URL.revokeObjectURL(img.src);
      el.replaceChildren(img);
    });
  };
  /** What comes with the app, by kind (read again whenever the brushes are listed): never deleted, as the original's own resources. */
  let builtIns: Record<string, ReadonlySet<string>> = {};
  const BUILT_IN = "Built in: comes with the app";
  /** Why a resource cannot be deleted (it comes with the app), or null. One rule for every delete: the panels, menus and Manage Resources. */
  const builtInWhy = (type: string, id: string | undefined): string | null => {
    if (!id) return null;
    // (a tag is the app's own when a brush that comes with the app carries it in its file)
    if (type === "tags") return allBrushes().some((b) => builtIns["presets"]?.has(b.id) && b.tags.includes(id) && !ownTag(id).brushes.includes(b.id)) ? BUILT_IN : null;
    return builtIns[type]?.has(id) ? BUILT_IN : null;
  };
  const fileParts = (from: string | undefined): { file: string; location: string } => {
    if (!from) return { file: "", location: "Built in" };
    const b = /^(.*?\.bundle)/i.exec(from);
    return { file: from.split(/[\/#]/).pop() ?? from, location: b ? b[1]! : "Resource folder" };
  };
  /** Manage Resources' list of a kind: what comes with the app says so, and cannot be deleted. */
  async function resourceList(t: ResourceType): Promise<ResourceItem[]> {
    return (await resourceListOf(t)).map((i) => {
      const kept = builtInWhy(t, i.id);
      return kept ? { ...i, kept, location: "Built in" } : i;
    });
  }
  async function resourceListOf(t: ResourceType): Promise<ResourceItem[]> {
    if (t === "presets")
      return allBrushes()
        .filter((b) => !isEngineDefault(b.id))
        .map((b) => ({ id: b.id, name: b.name, ...fileParts(b.from), tags: tagsOf(b), tagsEditable: true, removed: prefs.removed.includes(b.id), about: ENGINE_NAMES[settingsOf(b).engine] ?? settingsOf(b).engine, thumb: (el: HTMLElement) => ((el.dataset["pic"] = b.id), drawPic(el)) }));
    if (t === "patterns")
      return (await host.patternFiles().catch(() => [])).filter((f, k, all) => all.findIndex((j) => j.name === f.name) === k).map((f) => ({
        id: f.name, name: f.name, file: f.name, location: "Resource folder", tags: [], removed: prefs.resRemoved.patterns.includes(f.name),
        thumb: (el: HTMLElement) => picInto(el, ensurePattern(f.name).then((got) => { const pic = got ? patternPicture(f.name) : null; return pic ? new Promise<Blob | undefined>((res) => pic.toBlob((x) => res(x ?? undefined))) : undefined; })),
      }));
    if (t === "gradients")
      return (await host.gradientFiles().catch(() => [])).map((f) => ({ id: f.id, name: f.name, file: f.file, location: "Resource folder", tags: [], removed: prefs.resRemoved.gradients.includes(f.id), thumb: (el: HTMLElement) => picInto(el, readGradient(f.id).then((err) => (err ? undefined : gradientThumb(gradientsRead.get(f.id)!)))) }));
    if (t === "workspaces") return (await host.workspaceFiles().catch(() => [])).map((f) => ({ id: f.name, name: f.name, file: f.file, location: "Resource folder", tags: [], removed: f.off, about: "The panels' layout" }));
    if (t === "palettes") return (await host.paletteFiles().catch(() => [])).map((f) => ({ id: f.name, name: f.name, file: f.file, location: f.own ? "Resource folder" : "Bundle", tags: [], removed: prefs.palettesRemoved.includes(f.name) }));
    return Promise.all((await host.gamutMaskFiles().catch(() => [])).map(async (f) => {
      const m = await gamutPanel.mask(f.file);
      return { id: f.file, name: m?.title || f.name, file: f.file, location: "Resource folder", tags: [], removed: prefs.gamut.removed.includes(f.file), ...(m?.description ? { about: m.description } : {}), thumb: (el: HTMLElement) => { if (!m) return; const c = document.createElement("canvas"); c.width = c.height = 96; maskThumb(c, m); el.replaceChildren(c); } };
    }));
  }
  const imageCtx: ImageWindowCtx = { dialog: (o) => host.dialog(o), rows: (el, o) => host.settingRows(el, o), run: (a, o) => host.runCommand(a, o), icon: I };
  const selectCtx = { dialog: (o: Parameters<PaintingHost["dialog"]>[0]) => host.dialog(o), rows: (el: HTMLElement, o: SettingRowsOptions) => host.settingRows(el, o), run: (a: PaintingAction, o?: Record<string, unknown>) => host.runCommand(a, o) };
  /** The last filter run (Apply filter again), and what the filter window needs. */
  /** The resource folder's tip pictures, by name (the brush editor's Predefined list), listed again when the brushes are. */
  let tipNames: string[] = [];
  let lastFilter: FilterRun | null = null;
  const filterCtx: FilterWindowCtx = {
    ...filterFields,
    painting: () => painting,
    run: (a, o) => host.runCommand(a, o),
    listShown: () => prefs.filterList,
    previewOn: () => prefs.filterPreview,
    quick: (filter, again) => {
      const q = FILTERS[filter]?.lod ? toolCopy(toolScale("filter"), again) : null;
      return q ? (toolShown++, { copy: q.c, k: q.k }) : null;
    },
    keep: (what, on) => {
      prefs[what] = on;
      keep();
    },
    dialog: (o) => host.dialog(o),
    treeGuides: (d, l, c) => host.treeGuides(d, l, c),
    treeSlot: (at, attrs) => host.treeSlot(at, attrs),
  };
  const drawLayers = (): void => layersPanel.draw();
  const drawThumbs = (): void => (layersPanel.thumbs(), history.capture());
  /** The layers isolation hides, from the active layer (its group's layers too, with `group`). */
  function isolateNow(): void {
    const p = painting;
    if (!p) return;
    if (!isolated) {
      p.peek = new Set();
      return p.recompose(null);
    }
    const keep = new Set<string>();
    let f = p.find(p.active);
    if (f?.node.kind === "mask" && f.parent) f = p.find(f.parent.id);
    const top = isolated.group && f?.parent ? f.parent : f?.node;
    const add = (n: LayerMeta): void => void (keep.add(n.id), n.children?.forEach(add), n.masks?.forEach(add));
    if (top) add(top);
    for (let g = top ? p.find(top.id) : null; g?.parent; g = p.find(g.parent.id)) keep.add(g.parent.id);
    p.peek = new Set(p.all().filter((n) => !keep.has(n.id)).map((n) => n.id));
    p.recompose(null);
  }
  /**
   * Pictures that came in late (a file layer's, a vector layer's), shown together: one full redraw a frame for all of them. Each one made
   * the whole picture again at once, and a big file's many such layers made it again as many times while it opened, each a long stop.
   */
  let lateFor: Painting | null = null;
  function lateRecompose(p: Painting): void {
    if (lateFor === p) return;
    lateFor = p;
    requestAnimationFrame(() => {
      lateFor = null;
      if (painting !== p) return;
      p.recompose(null);
      redraw();
      drawThumbs();
    });
  }
  /** A file layer's picture, read from the library (drawn the painting's size, from the top left), marked with what it is of. */
  async function filePicture(p: Painting, want: string): Promise<Canvas | null> {
    const bm = await host.loadPicture(want);
    if (!bm) return null;
    const c = makeCanvas(p.width, p.height) as Canvas & { from?: string };
    ctxOf(c).drawImage(bm, 0, 0);
    c.from = want;
    return c;
  }
  /** A vector layer's picture of its items, drawn by the app, marked with what it is of. */
  async function vectorPicture(p: Painting, want: string): Promise<Canvas | null> {
    const c = host.vectorPicture ? await host.vectorPicture(want, p.width, p.height) : null;
    if (c) (c as Canvas & { from?: string }).from = want;
    return c;
  }
  const pictureFor = (p: Painting, id: string): string | undefined => (p.images.get(id) as (Canvas & { from?: string }) | undefined)?.from;
  // (an opened file's file and vector layers' pictures, all made before it is first drawn)
  setPictureLoader(async (p) => {
    await Promise.all(p.all().map(async (n) => {
      const want = n.kind === "file" ? n.file : n.kind === "vector" ? (n.vector ?? "[]") : undefined;
      if (!want || pictureFor(p, n.id) === want) return;
      const c = await (n.kind === "file" ? filePicture(p, want) : vectorPicture(p, want));
      if (c) p.images.set(n.id, c);
    }));
  });
  /** File layers' pictures, read from the library once each. */
  function loadFiles(): void {
    const p = painting;
    if (!p) return;
    for (const n of p.all()) {
      if (n.kind !== "file" || !n.file || pictureFor(p, n.id) === n.file) continue;
      void filePicture(p, n.file).then((c) => {
        if (!c || painting !== p) return;
        p.images.set(n.id, c);
        lateRecompose(p);
      });
    }
  }

  /** Vector layers' pictures, drawn by the app from their items (again whenever the items change), and the app's tools on the active one. */
  const vectorWant = new Map<string, string>();
  function syncVectors(): void {
    const p = painting;
    if (p && host.vectorPicture)
      for (const n of p.all()) {
        if (n.kind !== "vector") continue;
        const want = n.vector ?? "[]";
        if (pictureFor(p, n.id) === want || vectorWant.get(n.id) === want) continue;
        vectorWant.set(n.id, want);
        void vectorPicture(p, want).then((c) => {
          if (painting !== p || vectorWant.get(n.id) !== want) return;
          vectorWant.delete(n.id);
          if (!c) return;
          p.images.set(n.id, c);
          lateRecompose(p);
        });
      }
    // (the active vector layer, shown and not locked, is edited by the app's own tools over the stage)
    const n = p?.find(p.active)?.node;
    const id = shown && p && n?.kind === "vector" && n.visible && !n.locked && host.vectorEdit ? n.id : null;
    if (vectorEd && (vectorEd.id !== id || vectorEd.p !== p)) closeVectorEd();
    if (p && n && id && !vectorEd) {
      const items = n.vector ?? "[]";
      const ed = host.vectorEdit!({
        stage, items, width: p.width, height: p.height, pose: { ...pose }, tools: panels.tools,
        commit: (list, title) => {
          if (!vectorEd || painting !== p) return;
          vectorEd.items = JSON.stringify(list); // (the same text the command keeps: not sent back to the tools as a change from elsewhere)
          host.runCommand("vectorItems", { layer: id, items: list, title });
        },
        undo: () => host.runCommand("undo"),
        redo: () => host.runCommand("redo"),
        // (a selected shape's fill shown as the colour here)
        picked: (hex) => void act("colour", { hex }, true),
        snapBoxes: () => snapBoxesOf(p, id),
        posed: (q) => {
          const [lo, hi] = zoomLimits();
          pose = { ...q, zoom: clamp(q.zoom, lo, hi), angle: ((q.angle % 360) + 360) % 360 };
          redraw();
        },
      });
      if (ed) (vectorEd = { p, id, ed, items }), fitToolbox();
    } else if (vectorEd && n && (n.vector ?? "[]") !== vectorEd.items) {
      vectorEd.items = n.vector ?? "[]";
      vectorEd.ed.items(vectorEd.items);
    }
    // (a vector layer: the app's own tools stand in the toolbox, and what only paints steps aside: its bars, its options)
    if ((root.dataset["vector"] !== undefined) !== !!vectorEd) {
      if (vectorEd) root.dataset["vector"] = "";
      else delete root.dataset["vector"];
      toolOptions.draw();
    }
    if (p && p.vectorEditing !== (vectorEd?.id ?? null)) {
      p.vectorEditing = vectorEd?.id ?? null;
      p.recompose(null);
      redraw();
    }
  }

  // checkpoints: the picked layer's, under the layers in the Layers panel (its button beside the filter splits the panel in two)
  const cpSplit = document.createElement("section");
  cpSplit.className = "pt-split";
  cpSplit.setAttribute("aria-label", "Checkpoints");
  cpSplit.dataset["testid"] = "painting-checkpoints";
  cpSplit.innerHTML = `<header class="pt-split-head"><span>Checkpoints</span></header>`;
  cpSplit.append(panels.versions, bars.versions!);
  function showCheckpoints(): void {
    cpSplit.hidden = !prefs.layers.checkpoints;
    if (!cpSplit.hidden) drawVersions();
  }
  function drawVersions(): void {
    if (cpSplit.hidden) return;
    const el = panels.versions, p = painting;
    bars.versions!.hidden = !p;
    if (!p) return void (el.innerHTML = "");
    const n = p.find(p.active)?.node, list = (p.checkpoints.get(p.active) ?? []).slice().reverse();
    bars.versions!.innerHTML = actBtn("checkpoint");
    el.innerHTML = `<p class="pt-ver-head">${n ? esc(n.name) : ""}</p>
      ${list.length ? `<ul class="pt-versions">${list.map((c) => `<li class="pt-version" data-cp="${c.id}"><span class="pt-ver-pic" data-cp-pic="${c.id}"></span><span class="pt-ver-name">${esc(c.name)}<small>${new Date(c.at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</small></span><button type="button" class="pt-btn" data-cp-back aria-label="Back to ${esc(c.name)}" title="Back to this checkpoint (undo comes back)">${I("history")}</button><button type="button" class="pt-btn" data-cp-del aria-label="Delete ${esc(c.name)}" title="Delete the checkpoint">${I("trash")}</button></li>`).join("")}</ul>` : `<p class="pt-empty">Save a checkpoint of the layer to come back to it later. Checkpoints share what has not changed, so they cost little.</p>`}`;
    for (const slot of el.querySelectorAll<HTMLElement>("[data-cp-pic]")) {
      const c = list.find((x) => x.id === slot.dataset["cpPic"]);
      if (c) slot.append(p.checkpointPicture(c, 56));
    }
  }
  // commands: painting.checkpointBack, painting.checkpointDelete
  panels.versions.addEventListener("click", (e) => {
    const t = e.target as HTMLElement, id = t.closest<HTMLElement>("[data-cp]")?.dataset["cp"];
    if (!id) return;
    if (t.closest("[data-cp-back]")) host.runCommand("checkpointBack", { id });
    if (t.closest("[data-cp-del]")) host.runCommand("checkpointDelete", { id });
  });
  showCheckpoints();

  // the recorder
  let playTimer = 0, playAt = 0;
  function drawRecorder(): void {
    const el = panels.recorder, n = recorder.count;
    el.innerHTML = `<div class="pt-rec-rows" data-rec-rows role="group" aria-label="Timelapse settings"></div>
      <div class="pt-film"><canvas data-film width="240" height="150" aria-label="The timelapse"></canvas>
        <p class="pt-film-line" data-film-line>${n ? `${n} ${n === 1 ? "picture" : "pictures"}, ${(n / prefs.film.fps).toFixed(1)} s` : recorder.on ? "Paint: a picture is taken every few strokes." : "Off. Turn it on to keep a picture every few strokes."}</p></div>
`;
    bars.recorder!.innerHTML = `<button type="button" class="pt-btn" data-play aria-label="Play the timelapse" title="Play">${I(playTimer ? "pause" : "play")}</button>${actBtn("exportTimelapse", n ? "" : "disabled")}${actBtn("recordClear", n ? "" : "disabled")}`;
    // (its settings on the app's own rows: recording, and how many strokes between two pictures)
    host.settingRows(el.querySelector<HTMLElement>("[data-rec-rows]")!, {
      sections: () => [{ title: "", items: [
        { k: "on", t: "toggle", label: "Record", def: false, tip: "Record a timelapse" },
        { k: "every", t: "choice", label: "Every", opts: [1, 2, 4, 8, 16].map((k) => [String(k), k === 1 ? "Stroke" : `${k} strokes`] as const), def: "4", dropdown: true, tip: "Strokes between pictures" },
        { k: "resolution", t: "choice", label: "Resolution", opts: [["0", "Original"], ["1", "Half"], ["2", "Quarter"]], def: "0", dropdown: true, tip: "The pictures' size, of the painting's" },
        { k: "quality", t: "range", label: "Quality", min: 1, max: 100, step: 1, def: 80, usual: [1, 100], tip: "Smaller files below, finer pictures above" },
      ] }],
      get: (k) => (k === "on" ? recorder.on : k === "resolution" ? String(prefs.recRes) : k === "quality" ? prefs.recQuality : String(recorder.every)),
      // commands: painting.record (on and off, how often, the pictures' size and quality)
      set: (k, v) => host.runCommand("record", k === "on" ? { on: v === true } : { [k]: Number(v) }),
      reset: (keys) => keys.forEach((st) => host.runCommand("record", st.k === "on" ? { on: false } : { [st.k]: st.k === "every" ? 4 : st.k === "quality" ? 80 : 0 })),
      noHeads: true,
    }).build();
    void showFilm(Math.max(0, n - 1));
  }
  async function showFilm(i: number): Promise<void> {
    const c = panels.recorder.querySelector<HTMLCanvasElement>("[data-film]");
    if (!c) return;
    const x = c.getContext("2d")!;
    x.clearRect(0, 0, c.width, c.height);
    const pic = recorder.count ? await recorder.picture(i) : null;
    if (!pic) return;
    const w = (pic as ImageBitmap).width, h = (pic as ImageBitmap).height, k = Math.min(c.width / w, c.height / h);
    x.drawImage(pic, (c.width - w * k) / 2, (c.height - h * k) / 2, w * k, h * k);
  }
  // view-state: (Play shows the timelapse in its panel)
  bars.recorder!.addEventListener("click", (e) => {
    if (!(e.target as HTMLElement).closest("[data-play]")) return;
    if (playTimer) {
      clearInterval(playTimer);
      playTimer = 0;
      return drawRecorder();
    }
    const idx = recorder.pick(300);
    playAt = 0;
    playTimer = window.setInterval(() => {
      if (playAt >= idx.length) {
        clearInterval(playTimer);
        playTimer = 0;
        return drawRecorder();
      }
      void showFilm(idx[playAt++]!);
    }, 100);
    drawRecorder();
  });


  // ---- the menu bar: its rows, for its menus and for the command palette (every row is an action, as the original's)
  /** Open Recent's list as last read. */
  let lastRecent: readonly { name: string; hash: string }[] = [];
  /** The original's File menu's saves. */
  const fileRows = (recent: readonly { name: string; hash: string }[]): PaintMenuRow[] => {
    const off = painting ? {} : { off: "Open a painting first" };
    return [
      { name: "Open Recent", icon: "folderClock", hint: "Paintings opened lately", ...(recent.length ? {} : { off: "Nothing opened yet" }), sub: [
        ...recent.map((r) => ({ name: r.name, icon: "folderClock", hint: "Open it again", does: ["open", { hash: r.hash }] as [PaintingAction, Record<string, unknown>] })),
        { name: "Clear", icon: "listX", hint: "Empty this list", does: ["recentClear", {}] as [PaintingAction, Record<string, unknown>], sep: true },
      ] },
      { name: "Sessions…", icon: "sessions", hint: "Sets of open paintings", does: ["sessions", {}] },
      { name: "New From Template…", icon: "templateFile", hint: "A copy of a template", does: ["docOpenCopy", { templates: true }] },
      { name: "Open existing Document as Untitled Document…", icon: "openAsNew", hint: "Save makes a new file", does: ["docOpenCopy"] },
      { name: "Reload", icon: "reloadFile", hint: "As last saved", does: ["docReload"], ...(painting && tag ? {} : { off: "It was never saved" }) },
      { name: "Rename…", icon: "textCursorInput", hint: "Its file, by a new name", does: ["docRename"], ...off },
      { name: "Save As…", icon: "save", hint: "Ctrl+Shift+S", does: ["saveAs"], sep: true, ...off },
      { name: "Save Incremental Version", icon: "save", hint: "As name_001, then _002", does: ["saveVersion"], ...off },
      { name: "Save Incremental Backup", icon: "save", hint: "F4", does: ["saveBackup"], ...off },
      { name: "Export", icon: "imageDown", hint: "As a PNG in the Library", does: ["docExport"], sep: true, ...off },
      { name: "Export Advanced…", icon: "imageDown", hint: "Its type and options first", does: ["docExport", { ask: true }], ...off },
      { name: "Create Template From Image…", icon: "templateFile", hint: "Kept as a starting point", does: ["docTemplate"], sep: true, ...off },
      { name: "Create Copy From Current Image", icon: "copyPlus", hint: "In a new tab, not saved", does: ["docCopy"], sep: true, ...off },
      { name: "Document Information", icon: "info", hint: "Its title, dates and author", does: ["docInfo", { ask: true }], sep: true, ...off },
      { name: "Close All", icon: "x", hint: "Ctrl+Shift+W", does: ["docCloseAll"], ...off },
      { name: "Quit", icon: "quit", hint: "Ctrl+Q", does: ["quit"], sep: true },
    ];
  };
  // (the original's View menu rows this app has: the assistants and their previews, ticked; it stays open as they are ticked)
  const viewRows = (): PaintMenuRow[] => [
    { name: "New View", icon: "newView", hint: "Another tab of this painting", does: ["docNewView", {}], sep: true },
    { name: "Wrap Around Mode", icon: "wrapAround", hint: "Shift+W", checked: wrap.on, does: ["wrapAround", { on: !wrap.on }] },
    {
      name: "Wrap Around Mode Direction", icon: "wrapAround", hint: "",
      sub: ([["both", "Wrap Around Both Directions"], ["horizontal", "Wrap Around Horizontally"], ["vertical", "Wrap Around Vertically"]] as const).map(([d, name]) => ({ name, icon: "wrapAround", hint: "", checked: wrap.dir === d, does: ["wrapAround", { direction: d }] }) as PaintMenuRow),
    },
    { name: "Show Canvas Only", icon: "canvasOnly", hint: "Tab", checked: canvasOnly.on, does: ["canvasOnly", { on: !canvasOnly.on }] },
    { name: "Full Screen Mode", icon: "maximize", hint: "Ctrl+Shift+F", checked: !!document.fullscreenElement, does: ["fullScreen", {}] },
    { name: "Show Dockers", icon: "tabPanels", hint: "Every panel, the toolbox too", checked: dockersShown, does: ["dockersShow", { on: !dockersShown }] },
    {
      name: "Zoom, Rotate, and Mirror", icon: "mirrorView", hint: "",
      sub: [
        { name: "Mirror View", icon: "mirrorView", hint: "M", checked: pose.mirror, does: ["mirror", {}] },
        { name: "Mirror View Around Cursor", icon: "mirrorView", hint: "Alt+M", checked: pose.mirror, does: ["mirror", { around: "cursor" }] },
        { name: "Mirror View Around Canvas", icon: "mirrorView", hint: "", checked: pose.mirror, does: ["mirror", { around: "canvas" }] },
        { name: "Reset Display", icon: "straighten", hint: "Zoom, rotation and mirroring as they start", does: ["viewReset"], sep: true },
        { name: "View Print Size", icon: "printSize", hint: "100% is its printed size", checked: printSize, does: ["printSize", { on: !printSize }] },
      ],
    },
    { name: "Show Status Bar", icon: "info", hint: "The bar under the painting", checked: prefs.statusBar, does: ["statusBar", { on: !prefs.statusBar }] },
    { name: "Show Rulers", icon: "rulerDimension", hint: "", checked: prefs.rulers.show, does: ["rulers", { show: !prefs.rulers.show }] },
    { name: "Rulers Track Pointer", icon: "rulerDimension", hint: "", checked: prefs.rulers.track, does: ["rulers", { track: !prefs.rulers.track }] },
    { name: "Show Guides", icon: "rulerIcon", hint: "", checked: !!painting?.guides.show, does: ["guides", { show: !painting?.guides.show }], ...(painting ? {} : { off: "Open a painting first" }) },
    { name: "Lock Guides", icon: "lock", hint: "", checked: !!painting?.guides.lock, does: ["guides", { lock: !painting?.guides.lock }], ...(painting ? {} : { off: "Open a painting first" }) },
    { name: "Show Grid", icon: "grid3x3", hint: "Ctrl+Shift+'", checked: !!painting?.grid.show, does: ["grid", { show: !painting?.grid.show }], ...(painting ? {} : { off: "Open a painting first" }) },
    { name: "Show Pixel Grid", icon: "grid3x3", hint: "", checked: prefs.rulers.pixelGrid, does: ["rulers", { pixelGrid: !prefs.rulers.pixelGrid }] },
    {
      name: "Snap To", icon: "magnet", hint: "",
      sub: [
        { name: "Snap to Guides", icon: "magnet", hint: "", checked: !!painting?.guides.snap, does: ["guides", { snap: !painting?.guides.snap }], ...(painting ? {} : { off: "Open a painting first" }) },
        { name: "Snap To Grid", icon: "magnet", hint: "Ctrl+Shift+;", checked: !!painting?.grid.snap && painting.grid.type === "rectangle", does: ["grid", { snap: !painting?.grid.snap }], ...(!painting ? { off: "Open a painting first" } : painting.grid.type !== "rectangle" ? { off: "A rectangular grid only" } : {}) },
        { name: "Snap Pixel", icon: "magnet", hint: "", checked: prefs.snap.toPixel, does: ["snapTo", { pixel: !prefs.snap.toPixel }] },
        { name: "Snap Image Bounds", icon: "magnet", hint: "", checked: prefs.snap.imageBounds, does: ["snapTo", { imageBounds: !prefs.snap.imageBounds }] },
        { name: "Snap Image Centre", icon: "magnet", hint: "", checked: prefs.snap.imageCenter, does: ["snapTo", { imageCenter: !prefs.snap.imageCenter }] },
      ],
    },
    { name: "Show Painting Assistants", icon: "draftingCompass", hint: "", sep: true, checked: assistView.assistants, does: ["assistantView", { assistants: !assistView.assistants }] },
    { name: "Show Assistant Previews", icon: "eye", hint: "", checked: assistView.previews, does: ["assistantView", { previews: !assistView.previews }] },
    { name: "Show Reference Images", icon: "images", hint: "", checked: assistView.references, does: ["assistantView", { references: !assistView.references }] },
  ];
  /** The original's Settings menu rows this app has; its dockers are the Panels menu, Show Dockers is in View. */
  const settingsRows = (): PaintMenuRow[] => [
    { name: "Configure Toolbars…", icon: "layoutGrid", hint: "Actions on the painting's bar", does: ["toolbars", {}] },
    { name: "Manage Resource Libraries…", icon: "library", hint: "Bundles: their facts, on or off", does: ["bundles", {}] },
    { name: "Manage Resources…", icon: "library", hint: "List, delete and bring in resources", does: ["resources", {}] },
    { name: "Configure canvast…", icon: "settings", hint: "The Painting page of Settings", does: ["settingsOpen", {}] },
    { name: "Tablet Settings…", icon: "tabletTest", hint: "The pressure curve for every brush", does: ["tabletSettings", {}] },
    { name: "Tablet Tester…", icon: "tabletTest", hint: "What the pen and mouse report", does: ["tabletTester", {}] },
    { name: "Themes", icon: "tabAppearance", hint: "The app's colours", sub: THEMES.map(([v, name, hint]): PaintMenuRow => ({ name, icon: "tabAppearance", hint, checked: host.theme() === v, does: ["theme", { theme: v }] })) },
    {
      name: "Active Author Profile", icon: "userPen", hint: "Saved into paintings",
      sub: [
        { name: "Anonymous", icon: "userPen", hint: "No author saved", checked: host.setting("authorActive") !== "profile", does: ["authorProfile", { profile: "anonymous" }] },
        { name: String(host.setting("authorNickname") || "Your profile"), icon: "userPen", hint: "Settings › Painting › Author", checked: host.setting("authorActive") === "profile", does: ["authorProfile", { profile: "profile" }] },
      ],
    },
    { name: "Reset All Settings", icon: "settingReset", hint: "Asked first", does: ["prefsReset", {}], sep: true },
  ];
  /** The original's Help menu rows this app has: both open its About and diagnostics page, which saves the report. */
  const helpRows = (): PaintMenuRow[] => [
    { name: "What's This?", icon: "circleHelp", hint: "Shift+F1", does: ["helpWhatsThis", {}] },
    { name: "Tip of the Day", icon: "graduationCap", hint: "A tip on painting here", does: ["helpTip", {}], sep: true },
    { name: "Show system information for bug reports", icon: "tabAbout", hint: "Saved as a diagnostic report", does: ["helpAbout", {}] },
    { name: "Show canvast log for bug reports", icon: "circleAlert", hint: "This session's errors", does: ["helpLog", {}] },
    { name: "Show colour management information", icon: "info", hint: "How colours are kept", does: ["helpColour", {}] },
    { name: "Show crash log for bug reports", icon: "circleAlert", hint: "Not in a browser", off: "A browser keeps no crash log: the errors are in the log above" },
    { name: "About canvast", icon: "tabAbout", hint: "Its version and licences", does: ["helpAbout", {}], sep: true },
  ];
  /** Every menu of the bar with its rows, as they are now. */
  const menuBar = (): readonly (readonly [string, readonly PaintMenuRow[]])[] => [["File", fileRows(lastRecent)], ["Edit", editMenuRows()], ["View", viewRows()], ["Image", imageMenuRows()], ["Select", selectMenuRows()], ["Filter", filterMenuRows(lastFilter)], ["Settings", settingsRows()], ["Help", helpRows()]];

  // ---- the bar and the touch bar
  // commands: painting.<action> (every button of the bars and panels that names one), painting.tool, painting.filter (the Filter menu), painting.select… (the Select menu), painting.image… (the Image menu), painting.edit… (the Edit menu), painting.assistantView (the View menu), painting.gradientPick, painting.mirrorX, painting.mirrorY (their menus)
  root.addEventListener("click", (e) => {
    const t = e.target as HTMLElement;
    // (a vector layer's floating toolbar is the canvas's: its buttons run the canvas's own commands, never the painting's tools)
    if (t.closest(".pt-vector")) return;
    const mm = t.closest<HTMLElement>("[data-mirror-menu]");
    if (mm) {
      // (the original's menu on each mirror button: hide its line, lock it, move it to the canvas center)
      const ax = mm.dataset["mirrorMenu"] === "y" ? "Y" : "X", cmd = ax === "X" ? "mirrorX" : "mirrorY", lock = mirrorCfg[`lock${ax}`], hide = mirrorCfg[`hide${ax}`];
      host.menu(mm, `${ax === "X" ? "Horizontal" : "Vertical"} mirror`, [
        { name: `Hide Mirror ${ax} Line`, icon: "eyeOff", hint: "It still mirrors", checked: hide, does: [cmd, { hide: !hide }] },
        { name: `Lock ${ax} Line`, icon: "lock", hint: "Its handle hidden", checked: lock, does: [cmd, { lock: !lock }] },
        { name: `Move to Canvas Centre ${ax}`, icon: "locateFixed", hint: "", does: [cmd, { center: true }], ...(painting ? {} : { off: "Open a painting first" }) },
      ]);
    }
    const svm = t.closest<HTMLElement>("[data-save-menu]");
    if (svm) {
      // (Open Recent's list read first: the menu opens with it)
      void host.recentPaintings().then((recent) => {
        lastRecent = recent;
        host.menu(svm, "File", fileRows(recent));
      });
    }
    const fm = t.closest<HTMLElement>("[data-filter-menu]");
    if (fm) host.menu(fm, "Filter", filterMenuRows(lastFilter));
    const em = t.closest<HTMLElement>("[data-edit-menu]");
    if (em) host.menu(em, "Edit", editMenuRows());
    const im = t.closest<HTMLElement>("[data-image-menu]");
    if (im) host.menu(im, "Image", imageMenuRows());
    const sm = t.closest<HTMLElement>("[data-select-menu]");
    if (sm) host.menu(sm, "Select", selectMenuRows());
    const vm = t.closest<HTMLElement>("[data-view-menu]");
    if (vm) host.menu(vm, "View", viewRows(), viewRows);
    const stm = t.closest<HTMLElement>("[data-settings-menu]");
    if (stm) host.menu(stm, "Settings", settingsRows());
    const hm = t.closest<HTMLElement>("[data-help-menu]");
    if (hm) host.menu(hm, "Help", helpRows());
    if (t.closest("[data-gradient-btn]")) host.runCommand("gradientPick", { pick: true });
    // (a panel's or a bar's own buttons are theirs: judged by where the click was, as a bar can draw its buttons again before it gets here)
    if (e.composedPath().some((n) => n instanceof Element && n.matches(".pt-panel, .pt-actionbar"))) return;
    const a = t.closest<HTMLElement>("[data-act]");
    if (a) host.runCommand(a.dataset["act"] as PaintingAction);
    const tl = t.closest<HTMLElement>("[data-tool]");
    if (tl) host.runCommand("tool", { tool: tl.dataset["tool"] });
  });
  // commands: painting.blend (the brush's blending mode, from the bar)
  root.addEventListener("change", (e) => {
    const t = e.target as HTMLSelectElement;
    if (t.matches("[data-brush-blend]")) host.runCommand("blend", { mode: t.value });
  });
  // the toolbox, as the original's: its tools in sections, each starting a row with a line above it, its buttons in as many columns as the
  // panel's width holds (laid across, docked below or in a window wider than tall: as many rows as its height holds)
  const toolIcon = (): number => prefs.toolbox.icon || defaultToolIcon(screen.availWidth);
  // (a family's tools are one button, and the bar beside it, in the place of its first tool in the section; the bar in the family's order)
  const sectionHtml = (l: ReadonlyArray<(typeof TOOLS)[number]>): string =>
    l.map((t) => {
      const fam = TOOL_FAMILIES.find((f) => f.tools.includes(t.id));
      if (!fam) return toolBtn(t);
      if (l.find((x) => fam.tools.includes(x.id)) !== t) return "";
      const kinds = fam.tools.map((id) => l.find((x) => x.id === id)).filter((x): x is (typeof TOOLS)[number] => !!x);
      return `<button type="button" class="pt-btn" data-family="${fam.id}" aria-pressed="false" aria-haspopup="true" aria-expanded="false" aria-label="${fam.name}" title="${fam.name}">${I(t.icon)}</button><div class="rail-fly" data-tfly="${fam.id}" hidden role="group" aria-label="${fam.name}">${kinds.map(toolBtn).join("")}</div>`;
    }).join("");
  panels.tools.innerHTML = `<div class="pt-toolbox" role="group" aria-label="Tools">${TOOL_SECTIONS.map((sec) => TOOLS.filter((t) => t.section === sec).sort((a, b) => a.place - b.place)).filter((l) => l.length).map((l) => `<div class="pt-tsec">${sectionHtml(l)}</div>`).join("")}</div>`;
  /** Each family's tool last picked, and the families whose bar was opened by their button (view-state: what the toolbox shows). */
  const familyPick = new Map<string, Tool>(), flyOpen = new Set<string>();
  /** The bars beside the toolbox's buttons (a family's tools; on a vector layer the canvas's Shape and Pen kinds) placed beside them, out
   *  of the panel, as the canvas view's: to its side away from the edge it is docked at, or above or below when it is laid across. */
  function placeFlys(): void {
    const panel = panels.tools.getBoundingClientRect();
    if (!panel.width) return;
    const near = parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--near")) || 8;
    const across = !!panels.tools.closest(".pt-area.is-bottom, .pt-area.is-top, .pt-float.is-wide"), right = !!panels.tools.closest(".pt-area.is-right");
    for (const fly of panels.tools.querySelectorAll<HTMLElement>(".rail-fly:not([hidden])")) {
      const btn = fly.dataset["tfly"] ? panels.tools.querySelector<HTMLElement>(`[data-family="${fly.dataset["tfly"]}"]`) : panels.tools.querySelector<HTMLElement>(`.rail-tools [data-tool="${fly.dataset["fly"]}"]`);
      if (!btn) continue;
      const b = btn.getBoundingClientRect(), f = fly.getBoundingClientRect();
      let x: number, y: number;
      if (across) {
        x = b.left + b.width / 2 - f.width / 2;
        y = panels.tools.closest(".pt-area.is-top") ? panel.bottom + near : panel.top - near - f.height;
      } else {
        x = right ? panel.left - near - f.width : panel.right + near;
        y = b.top + b.height / 2 - f.height / 2;
      }
      fly.style.left = `${Math.round(Math.min(Math.max(near, x), innerWidth - near - f.width))}px`;
      fly.style.top = `${Math.round(Math.min(Math.max(near, y), innerHeight - near - f.height))}px`;
    }
  }
  /** The families' buttons as the tool says: pressed while one of theirs is the tool, showing the one last picked, their bar beside. */
  function syncFamilies(): void {
    for (const fam of TOOL_FAMILIES) {
      const btn = panels.tools.querySelector<HTMLElement>(`[data-family="${fam.id}"]`), fly = panels.tools.querySelector<HTMLElement>(`[data-tfly="${fam.id}"]`);
      if (!btn || !fly) continue;
      const mine = fam.tools.includes(tool);
      if (mine) familyPick.set(fam.id, tool);
      else flyOpen.delete(fam.id);
      const pick = TOOLS.find((t) => t.id === (familyPick.get(fam.id) ?? fam.tools[0]))!;
      if (btn.dataset["shows"] !== pick.id) {
        btn.dataset["shows"] = pick.id;
        btn.innerHTML = I(pick.icon);
        btn.title = `${fam.name}: ${pick.name}${pick.key ? ` (${pick.key})` : ""}`;
      }
      btn.setAttribute("aria-pressed", String(mine));
      fly.hidden = !mine || !flyOpen.has(fam.id);
      btn.setAttribute("aria-expanded", String(!fly.hidden));
    }
    placeFlys();
  }
  /** What the toolbox's panel takes round its buttons, px: its padding and its group's frame (an estimate before it is shown). */
  const toolboxRoom = (): { w: number; h: number; strip: number } => {
    const px = (el: Element | null, ...keys: string[]): number => {
      if (!el) return 0;
      const cs = getComputedStyle(el) as unknown as Record<string, string>;
      return keys.reduce((n, k) => n + (parseFloat(cs[k] ?? "") || 0), 0);
    };
    // (before the panels are on the page their style cannot be read: then the space tokens their styles give them, --s-2 a side and a line)
    const s2 = parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--s-2")) || 4;
    const group = root.querySelector(".pt-dgroup"), strip = root.querySelector<HTMLElement>(".pt-dstrip"), on = !!group?.isConnected;
    const frame = on ? px(group, "marginLeft", "marginRight", "borderLeftWidth", "borderRightWidth") : 2 * s2 + 2;
    const frameV = on ? px(group, "marginTop", "marginBottom", "borderTopWidth", "borderBottomWidth") : 2 * s2 + 2;
    // (its own padding, docked, is --s-2 a side)
    return { w: 2 * s2 + frame, h: 2 * s2 + frameV, strip: strip ? Math.min(strip.offsetWidth, strip.offsetHeight) || 12 : 12 };
  };
  /** The toolbox laid out at its icon size (`icon`: another, shown only for now, as Ctrl+wheel does while it turns). */
  function fitToolbox(icon = toolIcon()): void {
    const el = panels.tools, box = el.firstElementChild as HTMLElement | null;
    if (!box) return;
    const btn = icon + 10, cs = getComputedStyle(el);
    const across = !!el.closest(".pt-area.is-bottom, .pt-area.is-top, .pt-float.is-wide");
    const room = across ? el.clientHeight - (parseFloat(cs.paddingTop) || 0) - (parseFloat(cs.paddingBottom) || 0) : el.clientWidth - (parseFloat(cs.paddingLeft) || 0) - (parseFloat(cs.paddingRight) || 0);
    const side = el.closest(".pt-area.is-right") ? "rtl" : "ltr";
    // (on a vector layer the canvas's tools stand in its place: laid out by the same settings)
    for (const b of [box, el.querySelector<HTMLElement>(":scope > .rail")]) {
      if (!b) continue;
      b.style.setProperty("--pt-ticon", `${icon}px`);
      b.style.setProperty("--pt-tbtn", `${btn}px`);
      b.style.setProperty("--pt-tn", String(Math.max(1, Math.floor(room / btn))));
      b.classList.toggle("is-across", across);
      b.dir = prefs.toolbox.dir === "auto" ? side : prefs.toolbox.dir;
    }
  }
  new ResizeObserver(() => (fitToolbox(), placeFlys())).observe(panels.tools);
  // view-state: (the bars beside the toolbox follow it as its panel scrolls or the window changes)
  panels.tools.addEventListener("scroll", placeFlys, { passive: true });
  // view-state: (as above)
  addEventListener("resize", placeFlys);
  // (on a vector layer, the canvas's Shape and Pen kinds, shown and hidden by its own rail, placed beside the toolbox as a family's bar)
  new MutationObserver(placeFlys).observe(panels.tools, { subtree: true, attributes: true, attributeFilter: ["hidden"] });
  // view-state: (a right-click on the toolbox: its icon size and its layout, as the original's)
  panels.tools.addEventListener("contextmenu", (e) => {
    e.preventDefault();
    const icon = toolIcon(), d = prefs.toolbox.dir;
    host.menu((e.target as HTMLElement).closest<HTMLElement>("button") ?? panels.tools, "Toolbox", [
      // (a size is a slider, never a list of sizes; a double-click on it puts back the size the screen's width gives, the original's Default)
      { name: "Icon size", icon: "imageUpscale", hint: "Its icons, px", does: ["toolbox"], range: { min: TOOL_ICON_MIN, max: TOOL_ICON_MAX, step: 1, value: icon, default: defaultToolIcon(screen.availWidth), option: "icon" } },
      { name: "Layout", icon: "arrowLeftRight", hint: "", does: ["toolbox"], heading: true, sep: true },
      { name: "Automatic", icon: "arrowLeftRight", hint: "From the side it is docked on", does: ["toolbox", { dir: "auto" }], checked: d === "auto" },
      { name: "Left-to-right", icon: "arrowLeftRight", hint: "Its rows fill from the left", does: ["toolbox", { dir: "ltr" }], checked: d === "ltr" },
      { name: "Right-to-left", icon: "arrowLeftRight", hint: "Its rows fill from the right", does: ["toolbox", { dir: "rtl" }], checked: d === "rtl" },
    ]);
  });
  for (const el of [...Object.values(panels), ...Object.values(bars), toolActions]) {
    // commands: painting.<action>, painting.tool, painting.assistants (a panel's buttons and its action bar's that name one; the toolbox's tools)
    el.addEventListener("click", (e) => {
      // (the canvas's tools, in the toolbox on a vector layer, are the canvas's own: never the painting's tool list)
      // (a family's button: its tool last picked, its bar opened; pressed again while it is the tool, its bar closed or opened again)
      const fam = TOOL_FAMILIES.find((f) => f.id === (e.target as HTMLElement).closest<HTMLElement>("[data-family]")?.dataset["family"]);
      if (fam) {
        if (!fam.tools.includes(tool)) {
          flyOpen.add(fam.id);
          return host.runCommand("tool", { tool: familyPick.get(fam.id) ?? fam.tools[0] });
        }
        if (flyOpen.has(fam.id)) flyOpen.delete(fam.id);
        else flyOpen.add(fam.id);
        return syncFamilies();
      }
      const tl = (e.target as HTMLElement).closest<HTMLElement>("[data-tool]");
      if (tl && !tl.closest(".rail")) return host.runCommand("tool", { tool: tl.dataset["tool"] });
      if (tl) return;
      // (the Assistant tool's All: every assistant taken away, one step to undo, as the original's)
      if ((e.target as HTMLElement).closest("[data-assist-clear]")) return host.runCommand("assistants", { assistants: { points: [], list: [] }, title: "Edit Assistants" });
      // (the Reference Images tool's buttons, as the original's: add one four ways, delete the picked or all)
      const ref = (e.target as HTMLElement).closest<HTMLElement>("[data-ref-add], [data-ref-remove]");
      if (ref) return ref.dataset["refAdd"] ? host.runCommand("referenceAdd", { from: ref.dataset["refAdd"] }) : host.runCommand("referenceRemove", { which: ref.dataset["refRemove"] });
      const a = (e.target as HTMLElement).closest<HTMLElement>("[data-act]");
      if (!a) return;
      const act = a.dataset["act"] as PaintingAction;
      host.runCommand(act, act === "selectOpaque" ? { mode: modeOf(e) } : {});
    });
  }
  const valueInputs = (): HTMLInputElement[] => [...root.querySelectorAll<HTMLInputElement>("[data-size], [data-opacity]")].filter((i) => !panels.brushes.contains(i));
  const onValueInput = (e: Event): void => {
    const t = e.target as HTMLInputElement;
    // (each slider's number stands right after it: a pressure's half has its own)
    const half = t.matches("[data-size-min], [data-opacity-min]");
    const out = half ? t.nextElementSibling : (t.closest(".pt-press-value") ?? t.parentElement)?.querySelector("output");
    if (!(out instanceof HTMLOutputElement)) return;
    out.textContent = half ? `${t.value} %` : t.matches("[data-size]") ? `${fromSlider(Number(t.value))} px` : `${t.value} %`;
  };
  const onValueChange = (e: Event): void => {
    const t = e.target as HTMLInputElement;
    if (t.matches("[data-size]")) host.runCommand("size", { px: fromSlider(Number(t.value)) });
    else if (t.matches("[data-opacity]")) host.runCommand("opacity", { value: Number(t.value) / 100 });
    else if (t.matches("[data-size-min], [data-opacity-min]")) host.runCommand("brushPressure", { what: t.matches("[data-size-min]") ? "size" : "opacity", on: true, min: Number(t.value) / 100 });
  };
  // (the top bar's pressure switches, beside Opacity and Size as the original's: on, the slider splits in two at its own width, the value and
  // the part left at the lightest pressure)
  // commands: painting.brushPressure (a pressure switch)
  root.querySelector("[data-tb=values]")?.addEventListener("click", (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>("[data-press]");
    if (b) host.runCommand("brushPressure", { what: b.dataset["press"] === "size" ? "size" : "opacity", on: b.getAttribute("aria-pressed") !== "true" });
  });
  for (const box of [root]) {
    // view-state: (a value shown as it is dragged; it is kept on change)
    box.addEventListener("input", onValueInput);
    // commands: painting.size, painting.opacity, painting.stabilizer (onValueChange)
    box.addEventListener("change", onValueChange);
  }
  // ---- the brush editor
  let editor: ReturnType<typeof openBrushEditor> | null = null;
  let editorFrame = 0;
  /** The brush in use as the editor shows it: as changed, without the Brushes panel's pen switches. */
  /** The brush editor's scratchpad, made when first shown and kept while the app runs. */
  let pad: Scratchpad | null = null;
  /** The Save window's thumbnail area (its own pad, 200 px square, kept while the app runs). */
  let thumbPad: Scratchpad | undefined;
  const scratchpad = (): Scratchpad => {
    pad ??= new Scratchpad();
    // (at the painting's zoom, as the original links it)
    pad.scale = painting ? pose.zoom / zoomUnit() : 1;
    return pad;
  };
  const baseBrush = (): Brush => edited.get(prefs.brush)?.brush ?? brushById(prefs.brush) ?? STARTER_BRUSHES[0]!;
  /** The editor shows the brush as it is now (once a frame). */
  function refreshEditor(): void {
    for (const b of root.querySelectorAll("[data-brush-editor]")) b.setAttribute("aria-pressed", String(!!editor?.isOpen()));
    if (!editor?.isOpen() || editorFrame) return;
    editorFrame = requestAnimationFrame(() => {
      editorFrame = 0;
      editor?.refresh();
    });
  }
  function syncValues(): void {
    showGradient();
    brushHud.draw();
    refreshEditor();
    const b = brush();
    const own = brushById(b.id) ?? b;
    for (const i of valueInputs()) {
      // (a double-click on a slider or its name puts back the brush's own value: the app's shared reset reads data-default)
      if (i.matches("[data-size]")) {
        i.value = String(toSlider(sizeOf(b)));
        i.dataset["default"] = String(toSlider(own.size));
      }
      if (i.matches("[data-opacity]")) {
        i.value = String(Math.round(opacityOf(b) * 100));
        i.dataset["default"] = String(Math.round(own.opacity * 100));
      }
      const out = (i.closest(".pt-press-value") ?? i.parentElement)?.querySelector("output");
      if (out) out.textContent = i.matches("[data-size]") ? `${sizeOf(b)} px` : i.matches("[data-opacity]") ? `${Math.round(opacityOf(b) * 100)} %` : `${i.value} %`;
    }
    for (const box of root.querySelectorAll<HTMLElement>("[data-press-value]")) {
      const size = box.dataset["pressValue"] === "size", p = size ? b.sizePressure : b.opacityPressure, on = p !== null && p !== undefined;
      box.toggleAttribute("data-split", on);
      box.querySelector("[data-press]")?.setAttribute("aria-pressed", String(on));
      const half = box.querySelector<HTMLInputElement>("[data-size-min], [data-opacity-min]")!;
      half.hidden = !on;
      if (document.activeElement !== half) half.value = String(Math.round((p ?? 0) * 100));
      half.title = `${size ? "Smallest size" : "Lightest opacity"}: ${half.value} %`;
      const halfOut = half.nextElementSibling;
      if (halfOut instanceof HTMLOutputElement) {
        halfOut.hidden = !on;
        halfOut.textContent = `${half.value} %`;
      }
    }
    for (const x of [...root.querySelectorAll<HTMLElement>("[data-tool]"), ...panels.tools.querySelectorAll<HTMLElement>("[data-tool]")]) x.setAttribute("aria-pressed", String(x.dataset["tool"] === tool));
    syncFamilies();
    const bb = root.querySelector<HTMLSelectElement>("[data-brush-blend]");
    if (bb) {
      // (a layer mode picked from a pie shows too: an option of its own while it is picked)
      const m = strokeBlendOf(b);
      bb.querySelector("[data-extra]")?.remove();
      if (![...bb.options].some((x) => x.value === m)) {
        const extra = Object.assign(document.createElement("option"), { value: m, textContent: layerBlendName(m) });
        extra.dataset["extra"] = "";
        bb.append(extra);
      }
      bb.value = m;
    }
    root.querySelector("[data-eraser]")?.setAttribute("aria-pressed", String(eraser));
    root.querySelector('[data-act="mirrorX"]')?.setAttribute("aria-pressed", String(mirrorCfg.x));
    root.querySelector('[data-act="mirrorY"]')?.setAttribute("aria-pressed", String(mirrorCfg.y));
    root.querySelector('[data-act="wrapAround"]')?.setAttribute("aria-pressed", String(wrap.on));
    root.querySelector('[data-act="mirror"]')?.setAttribute("aria-pressed", String(pose.mirror));
    for (const x of panels.brushes.querySelectorAll<HTMLElement>("[data-brush]")) x.setAttribute("aria-selected", String(x.dataset["brush"] === b.id));
    const p = painting;
    for (const [a, can] of [["undo", p?.canUndo], ["redo", p?.canRedo]] as const) {
      for (const x of root.querySelectorAll<HTMLButtonElement>(`[data-act="${a}"]`)) {
        x.disabled = !can;
        x.title = can ? `${a === "undo" ? "Undo" : "Redo"} ${can}` : `Nothing to ${a}`;
      }
    }
    for (const x of root.querySelectorAll<HTMLButtonElement>('[data-act="selectNone"], [data-act="selectInvert"]')) x.disabled = !p?.selection && x.dataset["act"] === "selectNone";
    modeLine.hidden = !(eraser || p?.selection || tool !== "brush");
    modeLine.textContent = [eraser ? "Eraser" : "", tool !== "brush" ? `${TOOLS.find((t) => t.id === tool)!.name}${selectMode !== "replace" ? `, ${selectMode}` : ""}` : "", p?.selection ? "Painting inside the selection" : ""].filter(Boolean).join(" · ");
  }

  // ---- drawing the view
  let frame = 0;
  let cursor: { x: number; y: number } | null = null;
  let shape: { kind: Tool; pts: Array<[number, number]> } | null = null;
  /** The Enclose and Fill tool's brush area being drawn: its points, each with its pressure. */
  let encBrush: Array<[number, number, number]> | null = null;
  /** The Smart Patch tool's painted-over part being drawn: a disc at each place the pointer reports, as the original's. */
  let patchPts: Array<[number, number]> | null = null;
  /**
   * A shape being drawn, as the original's tools draw one: a line dragged out (its points with the pen's pressure, painted as it goes
   * when Show preview is on), a rectangle or ellipse dragged out (a shape tool's or a selection's), or a polygon's or polyline's points
   * clicked one by one (a point where each click lets go; double-click, Enter or Shift+click ends it, Escape drops it).
   */
  type Figure =
    | { kind: "line"; start: [number, number]; end: [number, number]; pts: LinePoint[]; altHeld: boolean; preview: StrokeSession | null; shownAt: [number, number]; frame: number; origin: [number, number] }
    | { kind: "box"; tool: "rectangle" | "oval" | "rect" | "ellipse"; drag: BoxDrag; held: { shift: boolean; alt: boolean; ctrl: boolean } }
    | { kind: "gradient"; start: [number, number]; end: [number, number] }
    | { kind: "zoom"; start: [number, number]; end: [number, number]; out: boolean }
    | { kind: "measure"; choosing: boolean }
    | { kind: "freepath"; pts: Array<[number, number]> }
    | { kind: "bezier"; select: boolean; nodes: BezierNode[]; dragged: boolean; prevDragged: boolean; finishAfter: boolean; dragStart: [number, number]; overFirst: boolean; snapOn: boolean; snapFrom: [number, number]; lastDown: { t: number; x: number; y: number } }
    | { kind: "points"; tool: "polygon" | "polyline" | "polygonal"; pts: Array<[number, number]>; hover: [number, number]; closing: boolean; down: boolean; lastUp: { t: number; x: number; y: number } };
  let figure: Figure | null = null;
  // ---- the Magnetic Selection tool, as the original's: anchors clicked (and laid every Anchor Gap px while dragging) joined by the
  // cheapest path along the picture's edges; a click on the first anchor closes it, a second one selects; anchors can be dragged
  let mag: { worker: MagneticWorker; anchors: Array<[number, number]>; edges: Array<Array<[number, number]>>; complete: boolean; selected: number; press: [number, number]; cursor: [number, number]; lastAnchor: [number, number]; lastCalc: number; timer: number; continued: boolean; down: boolean } | null = null;
  const magPoints = (): Array<[number, number]> => (mag ? mag.edges.flat() : []);
  const magEdge = (a: readonly [number, number], b: readonly [number, number]): Array<[number, number]> => {
    const o = prefs.magnetic;
    return mag!.worker.edge(o.searchRadius, a, b, o.filterRadius);
  };
  /** The side of an anchor's square, in painting px (10 screen px, as the original's). */
  const magSide = (): number => Math.ceil(10 / pose.zoom);
  const onAnchor = (q: readonly [number, number], a: readonly [number, number]): boolean => Math.abs(q[0] - a[0]) <= magSide() / 2 && Math.abs(q[1] - a[1]) <= magSide() / 2;
  function magPress(e: PointerEvent): void {
    const p = painting;
    if (!p) return;
    const q = at(e), qi: [number, number] = [Math.round(q[0]), Math.round(q[1])];
    if (qi[0] < 0 || qi[1] < 0 || qi[0] >= p.width || qi[1] >= p.height) return;
    if (!mag) {
      const px = ctxOf(p.comp).getImageData(0, 0, p.width, p.height).data;
      mag = { worker: new MagneticWorker(greyOf(px, p.width, p.height), p.width, p.height), anchors: [], edges: [], complete: false, selected: -1, press: q, cursor: q, lastAnchor: qi, lastCalc: 0, timer: 0, continued: false, down: false };
    }
    const m = mag;
    m.press = q;
    m.cursor = q;
    m.down = true;
    m.selected = -1;
    for (let i = m.anchors.length - 1; i >= 0; i--) if (onAnchor(q, m.anchors[i]!)) (m.selected = i), (i = -1);
    if (m.complete || m.selected >= 0) return void syncMagBar();
    if (m.anchors.length) m.edges.push(magEdge(m.anchors[m.anchors.length - 1]!, qi));
    m.lastAnchor = qi;
    m.anchors.push(qi);
    syncMagBar();
    redrawOver();
  }
  function magMove(e: PointerEvent): void {
    const m = mag!, q = at(e);
    m.cursor = q;
    if (e.buttons & 1) {
      if (m.selected >= 0) m.anchors[m.selected] = [Math.round(q[0]), Math.round(q[1])];
      else if (!m.complete && Math.hypot(q[0] - m.press[0], q[1] - m.press[1]) >= prefs.magnetic.anchorGap) {
        // (anchors laid as the pointer moves, at most every 100 ms, as the original's)
        const wait = 100 - (performance.now() - m.lastCalc);
        if (wait <= 0) magCalc();
        else if (!m.timer) m.timer = window.setTimeout(magCalc, wait);
      }
    }
    redrawOver();
  }
  /** The path from the last anchor to the pointer, with anchors laid along it where it finds edges. */
  function magCalc(): void {
    const m = mag;
    if (!m) return;
    window.clearTimeout(m.timer);
    m.timer = 0;
    m.lastCalc = performance.now();
    const c: [number, number] = [Math.round(m.cursor[0]), Math.round(m.cursor[1])];
    if (c[0] < 0 || c[1] < 0 || c[0] >= m.worker.w || c[1] >= m.worker.h) return;
    if (Math.hypot(c[0] - m.lastAnchor[0], c[1] - m.lastAnchor[1]) < prefs.magnetic.anchorGap) return;
    magCheckPoints(magEdge(m.lastAnchor, c));
    redrawOver();
  }
  /** Anchors laid along a path: past twice the gap, at the first strong edge after the gap, else before it, else at the gap. */
  function magCheckPoints(points: Array<[number, number]>): void {
    const m = mag!, gap = prefs.magnetic.anchorGap, th = prefs.magnetic.threshold;
    let total = 0, check = 0, fin = 2, mid = 1, min = 0;
    const d = (a: readonly [number, number], b: readonly [number, number]): number => Math.hypot(a[0] - b[0], a[1] - b[1]);
    for (; fin < points.length; fin++) {
      total += d(points[fin]!, points[fin - 1]!);
      if (total <= gap / 3) min = fin;
      if (total <= gap) mid = fin;
      if (total > 2 * gap) break;
    }
    if (total > 2 * gap) {
      const lay = (i: number, run: Array<[number, number]>): void => {
        m.lastAnchor = [Math.round(points[i]![0]), Math.round(points[i]![1])];
        m.anchors.push(m.lastAnchor);
        m.edges.push(run);
        check = i;
      };
      let found = false;
      for (let i = mid; i < fin && !found; i++) if (m.worker.intensity(points[i]![0], points[i]![1]) >= th) (lay(i, points.slice(0, i + 1)), (found = true));
      for (let i = mid - 1; i >= min && !found; i--) if (m.worker.intensity(points[i]![0], points[i]![1]) >= th) (lay(i, points.slice(i, mid)), (found = true));
      if (!found) lay(mid, points.slice(0, mid + 1));
    }
    total = 0;
    for (; fin < points.length; fin++) {
      total += d(points[fin]!, points[check]!);
      if (total > 2 * gap) {
        magCheckPoints(points.slice(check + 1));
        break;
      }
    }
  }
  function magUp(e: PointerEvent): void {
    const m = mag;
    if (!m || e.button !== 0) return;
    m.down = false;
    const q = at(e);
    if (m.selected >= 0 && (q[0] !== m.press[0] || q[1] !== m.press[1])) {
      const a = m.anchors[m.selected]!;
      if (a[0] < 0 || a[1] < 0 || a[0] >= m.worker.w || a[1] >= m.worker.h) magDeleteAnchor(m.selected);
      else magUpdateAnchor(m.selected);
    } else if (m.selected >= 0) {
      // (a click on the first anchor: the path closed; a second click there selects)
      if (onAnchor(q, m.anchors[0]!) && m.anchors.length > 1) {
        if (m.complete) return magFinish();
        m.edges.push(magEdge(m.anchors[m.anchors.length - 1]!, [Math.round(q[0]), Math.round(q[1])]));
        m.complete = true;
      }
    }
    if (m.timer) magCalc();
    m.selected = -1;
    redrawOver();
  }
  function magUpdateAnchor(i: number): void {
    const m = mag!, a = m.anchors, n = a.length;
    if (n <= 1) return;
    if (i > 0) m.edges[i - 1] = magEdge(a[i - 1]!, a[i]!);
    if (i < n - 1) m.edges[i] = magEdge(a[i]!, a[i + 1]!);
    if (m.complete && (i === 0 || i === n - 1)) m.edges[m.edges.length - 1] = magEdge(a[n - 1]!, a[0]!);
    if (i === n - 1) m.lastAnchor = a[i]!;
  }
  function magDeleteAnchor(i: number): void {
    const m = mag!, a = m.anchors;
    if (a.length <= 1) return magCancel();
    if (i === 0) {
      a.shift();
      m.edges.shift();
    } else if (i === a.length - 1) {
      a.pop();
      m.edges.pop();
    } else {
      a.splice(i, 1);
      m.edges.splice(i, 1);
      m.edges[i - 1] = magEdge(a[i - 1]!, a[i]!);
    }
    if (m.complete) m.edges[m.edges.length - 1] = magEdge(a[a.length - 1]!, a[0]!);
    if (m.complete && a.length < 3) {
      m.complete = false;
      m.edges.pop();
    }
    m.lastAnchor = a[a.length - 1]!;
  }
  /** The path selected (Complete, Enter, or a second click on the first anchor), by its command. */
  function magFinish(): void {
    const m = mag;
    if (!m || m.anchors.length < 2) return;
    const pts = magPoints();
    magCancel();
    if (pts.length > 2) host.runCommand("select", { shape: { kind: "magnetic", points: pts }, mode: selectMode });
    selectMode = "replace";
  }
  function magCancel(): void {
    if (mag) window.clearTimeout(mag.timer);
    mag = null;
    syncMagBar();
    redrawOver();
  }
  /** Complete and Discard at the bottom of Tool Options, there while a path is being made. */
  /** The colorize update running in slices (how far it is), or null. */
  let czRun: { at: number; cancel: boolean } | null = null;
  /** The Colorize mask tool's Update at the bottom of Tool Options: on while the colouring is out of date. */
  function syncColorizeBar(): void {
    const bar = toolActions;
    if (tool !== "colorize" || !bar) return;
    const p = painting, id = p?.active ?? "", on = !!p && p.find(id)?.node.mask === "colorize" && ops.colorizeNeedsUpdate(p, id), key = `colorize|${on}|${!!czRun}`;
    // (while it updates, as the original's: how far it is, and Cancel)
    const prog = bar.querySelector<HTMLProgressElement>("[data-cz-progress]");
    if (prog && czRun) prog.value = czRun.at;
    if (bar.dataset["for"] === key) return;
    bar.dataset["for"] = key;
    bar.innerHTML = czRun ? `<progress class="pt-cz-progress" data-cz-progress max="1" value="${czRun.at}" aria-label="Updating the colours"></progress>${actBtn("colorizeCancel")}` : actBtn("colorizeUpdate", on ? "" : "disabled");
  }
  /** While key strokes are edited, the prefiltered layer made again a second after its layer or options change, as the original's. */
  let czTimer = 0;
  function colorizeSoon(): void {
    clearTimeout(czTimer);
    czTimer = window.setTimeout(() => {
      const p = painting, f = p?.find(p.active), cz = f?.node.colorize;
      if (!p || !f || !cz?.edit || !f.parent || tool !== "colorize" || live) return;
      const st = p.colorizing.get(f.node.id);
      if (st?.filtered && st.filterRev === p.revOf(f.parent.id) && st.filterSig === filterSig(cz)) return;
      ops.colorizePrefilter(p, f.node.id);
      redraw();
    }, 1000);
  }
  function syncMagBar(): void {
    const bar = toolActions;
    if (tool !== "magnetic" || !bar) return;
    const on = !!mag?.anchors.length, key = `magnetic|${on}`;
    if (bar.dataset["for"] === key) return;
    bar.dataset["for"] = key;
    bar.innerHTML = actBtn("magneticComplete", on ? "" : "disabled") + actBtn("magneticDiscard", on ? "" : "disabled");
  }
  /** The path so far (with a line to the pointer while Ctrl is held), and the anchors, lit under the pointer. */
  function drawMagnetic(): void {
    const m = mag;
    if (tool !== "magnetic" || !m || !m.anchors.length) return;
    const z = pose.zoom, path = new Path2D(), pts = magPoints();
    pts.forEach((q, i) => (i ? path.lineTo(q[0], q[1]) : path.moveTo(q[0], q[1])));
    if (m.continued && pts.length) path.lineTo(m.cursor[0], m.cursor[1]);
    ox.save();
    ox.lineWidth = 1.5 / z;
    ox.setLineDash([6 / z, 4 / z]);
    ox.strokeStyle = "#ffffff";
    ox.stroke(path);
    ox.lineDashOffset = 6 / z;
    ox.strokeStyle = "#1b1b1f";
    ox.stroke(path);
    ox.setLineDash([]);
    ox.lineWidth = 1 / z;
    const r = 4 / z;
    for (const a of m.anchors) {
      ox.fillStyle = onAnchor(m.cursor, a) ? "#f2c14e" : "#ffffff";
      ox.fillRect(a[0] - r, a[1] - r, 2 * r, 2 * r);
      ox.strokeRect(a[0] - r, a[1] - r, 2 * r, 2 * r);
    }
    ox.restore();
  }

  // ---- the Bezier Curve tool, as the original's: a click adds a corner, a drag pulls its handles (Alt: the one being dragged alone)
  const grabPx = 8;
  /** Where the pointer is, snapped to the angle steps from the last point while angle snap is on. */
  function bezierSnap(f: Extract<Figure, { kind: "bezier" }>, q: [number, number]): [number, number] {
    if (!f.snapOn) return q;
    return angleSnap(f.snapFrom, q, prefs.shapes.bezier.angleDelta, 10 / pose.zoom) ?? q;
  }
  function bezierPress(e: PointerEvent): void {
    const q = at(e);
    const f = figure?.kind === "bezier" ? figure : null;
    if (f) {
      // (a second click in place: the path ends at the click before, as the original's double-click)
      const dbl = e.timeStamp - f.lastDown.t < 500 && Math.abs(e.clientX - f.lastDown.x) + Math.abs(e.clientY - f.lastDown.y) < 6;
      f.lastDown = { t: e.timeStamp, x: e.clientX, y: e.clientY };
      if (dbl) return endFigure();
      const first = f.nodes[0]!, active = f.nodes[f.nodes.length - 1]!;
      const overFirst = Math.hypot(q[0] - first.p[0], q[1] - first.p[1]) * pose.zoom <= grabPx;
      // (the selection's Shift is its own: no Shift+click to end or close it, as the original's)
      const closing = !f.select && f.nodes.length > 2 && e.shiftKey;
      if (closing && !overFirst) return endFigure();
      f.finishAfter = false;
      if (overFirst) {
        active.p = [first.p[0], first.p[1]];
        if (closing) {
          // (Shift+click on the first point: closed at once)
          f.nodes.pop();
          figure = null;
          redraw();
          return bezierPaint(f.nodes, true, f.select);
        }
        f.finishAfter = true;
      } else active.p = bezierSnap(f, q);
      f.dragStart = q;
      f.snapFrom = [active.p[0], active.p[1]];
    } else {
      figure = { kind: "bezier", select: tool === "bezierSelect" || tool === "enclose", nodes: [{ p: q }], dragged: false, prevDragged: false, finishAfter: false, dragStart: q, overFirst: false, snapOn: prefs.shapes.bezier.angleSnap, snapFrom: q, lastDown: { t: e.timeStamp, x: e.clientX, y: e.clientY } };
    }
    redrawOver();
  }
  function bezierMove(e: PointerEvent): void {
    const f = figure as Extract<Figure, { kind: "bezier" }>, q = at(e), first = f.nodes[0]!, active = f.nodes[f.nodes.length - 1]!;
    f.overFirst = Math.hypot(q[0] - first.p[0], q[1] - first.p[1]) * pose.zoom <= grabPx;
    const s = bezierSnap(f, q);
    if (e.buttons & 1) {
      if (f.dragged || Math.hypot(q[0] - f.dragStart[0], q[1] - f.dragStart[1]) * pose.zoom > grabPx) {
        f.dragged = true;
        const off = [s[0] - active.p[0], s[1] - active.p[1]];
        active.c2 = [active.p[0] + off[0]!, active.p[1] + off[1]!];
        if (!e.altKey) active.c1 = [active.p[0] - off[0]!, active.p[1] - off[1]!];
      }
    } else {
      active.p = s;
      const n = f.nodes.length;
      if (!f.prevDragged && prefs.shapes.bezier.autosmooth && n > 1) {
        // (Autosmooth curve: the corner before takes handles a third of the way to its neighbours, as the original's)
        const prev = f.nodes[n - 2]!, pp = n > 2 ? f.nodes[n - 3]! : null;
        if (pp) prev.c1 = [prev.p[0] + 0.3 * (pp.p[0] - prev.p[0]), prev.p[1] + 0.3 * (pp.p[1] - prev.p[1])];
        prev.c2 = [prev.p[0] + 0.3 * (active.p[0] - prev.p[0]), prev.p[1] + 0.3 * (active.p[1] - prev.p[1])];
        active.c1 = [active.p[0] + 0.3 * (prev.p[0] - active.p[0]), active.p[1] + 0.3 * (prev.p[1] - active.p[1])];
        makeSmooth(prev);
      }
    }
    redrawOver();
  }
  function bezierUp(e: PointerEvent): void {
    const f = figure as Extract<Figure, { kind: "bezier" }>;
    if (e.button !== 0) return;
    f.prevDragged = f.dragged;
    f.dragged = false;
    const last = f.nodes[f.nodes.length - 1]!;
    if (f.finishAfter) {
      // (let go on the first point: closed, the first point taking the handle pulled there)
      const first = f.nodes[0]!;
      if (last.c1) first.c1 = last.c1;
      else delete first.c1;
      f.nodes.pop();
      if (!f.prevDragged && prefs.shapes.bezier.autosmooth) makeSmooth(first);
      figure = null;
      redraw();
      return bezierPaint(f.nodes, true, f.select);
    }
    f.nodes.push({ p: at(e) });
    // (once a point has handles, angle snap stops for this path, as the original's)
    if (last.c2) f.snapOn = false;
    redrawOver();
  }
  /** The right button: the point before the one following the pointer taken away (the first stays). */
  function bezierRemoveLast(): void {
    const f = figure as Extract<Figure, { kind: "bezier" }>;
    if (f.nodes.length > 2) f.nodes.splice(f.nodes.length - 2, 1);
    redrawOver();
  }
  /** The Freehand Path tool's points made into its path, as its Precision says, and painted by its command. */
  function freePathPaint(raw: Array<[number, number]>, closed: boolean): void {
    if (raw.length < 2) return;
    const o = prefs.shapes.path;
    const pts = o.precision === "straight" || (o.precision === "raw" ? o.optimizeRaw : o.optimizeCurve) ? combinePoints(raw, o.precision === "straight" ? o.combineAngle : 0.5) : raw;
    const nodes: BezierNode[] = o.precision === "curve" ? fitCurve(pts, o.exactness) : pts.map((p) => ({ p }));
    const r2 = (v: number): number => Math.round(v * 100) / 100, pt = (q: [number, number]): [number, number] => [r2(q[0]), r2(q[1])];
    host.runCommand("shape", { kind: "path", closed, nodes: nodes.map((n) => ({ p: pt(n.p), ...(n.c1 ? { c1: pt(n.c1) } : {}), ...(n.c2 ? { c2: pt(n.c2) } : {}) })) });
  }
  /** The path painted by its command, as Tool Options say. */
  function bezierPaint(nodes: BezierNode[], closed: boolean, select = false): void {
    if (nodes.length < 2) return;
    const r2 = (v: number): number => Math.round(v * 100) / 100, pt = (q: [number, number]): [number, number] => [r2(q[0]), r2(q[1])];
    const list = nodes.map((n) => ({ p: pt(n.p), ...(n.c1 ? { c1: pt(n.c1) } : {}), ...(n.c2 ? { c2: pt(n.c2) } : {}) }));
    if (tool === "enclose") encloseRun({ shape: { kind: "bezier", nodes: list } });
    else if (select) {
      // (the Bezier curve selection: always closed, as the original's)
      host.runCommand("select", { shape: { kind: "bezier", nodes: list }, mode: selectMode });
      selectMode = "replace";
    } else host.runCommand("shape", { kind: "bezier", closed, nodes: list });
  }
  /** The path being drawn, the handles of the point being placed, and the first point (lit while a click there would close it). */
  function drawBezier(f: Extract<Figure, { kind: "bezier" }>): void {
    const z = pose.zoom, path = new Path2D(), pts = flatten(f.nodes, false);
    pts.forEach((q, i) => (i ? path.lineTo(q[0], q[1]) : path.moveTo(q[0], q[1])));
    const marks = new Path2D(), r = 3.5 / z, active = f.nodes[f.nodes.length - 1]!, first = f.nodes[0]!;
    const dot = (q: [number, number]): void => {
      marks.moveTo(q[0] + r, q[1]);
      marks.arc(q[0], q[1], r, 0, 2 * Math.PI);
    };
    if (f.dragged || f.nodes.length === 1) {
      for (const c of [active.c1, active.c2]) {
        if (!c) continue;
        marks.moveTo(active.p[0], active.p[1]);
        marks.lineTo(c[0], c[1]);
        dot(c);
      }
    }
    ox.save();
    ox.lineWidth = 1.5 / z;
    ox.setLineDash([6 / z, 4 / z]);
    ox.strokeStyle = "#ffffff";
    ox.stroke(path);
    ox.lineDashOffset = 6 / z;
    ox.strokeStyle = "#1b1b1f";
    ox.stroke(path);
    ox.setLineDash([]);
    ox.lineWidth = 1 / z;
    ox.strokeStyle = "#1b1b1f";
    ox.stroke(marks);
    ox.fillStyle = f.overFirst ? "#f2c14e" : "#ffffff";
    ox.fillRect(first.p[0] - r, first.p[1] - r, 2 * r, 2 * r);
    ox.strokeRect(first.p[0] - r, first.p[1] - r, 2 * r, 2 * r);
    ox.restore();
  }

  /**
   * The Multibrush tool's origin (the painting's middle until moved, as the original's), the points added for Copy Translate, and
   * whether a press now moves the origin (Move) or adds a point (Add), or a drag is moving it.
   */
  const multi: { origin: [number, number] | null; subs: Array<[number, number]>; picking: boolean; adding: boolean; drag: boolean } = { origin: null, subs: [], picking: false, adding: false, drag: false };
  const multiOrigin = (): [number, number] => multi.origin ?? [(painting?.width ?? 0) / 2, (painting?.height ?? 0) / 2];
  /** The box Copy Translate at Intervals fills: the selection's, or the painting's. */
  const multiBox = (): { x: number; y: number; w: number; h: number } => {
    const p = painting, a = p?.selectionAlpha(), b = p && a ? exactBox({ w: p.width, h: p.height, a }) : null;
    return b ? { x: b.x0, y: b.y0, w: b.x1 - b.x0, h: b.y1 - b.y0 } : { x: 0, y: 0, w: p?.width ?? 0, h: p?.height ?? 0 };
  };
  /** A press of the Multibrush tool that moves its origin or adds a point, not a stroke (true: taken). */
  function multiPress(e: PointerEvent): boolean {
    const q = at(e);
    if (multi.picking || (multi.adding && prefs.multibrush.type === "copy" && e.shiftKey)) {
      multi.origin = q;
      multi.drag = true;
      sayOrigin();
      redrawOver();
      return true;
    }
    if (multi.adding && prefs.multibrush.type === "copy") {
      host.runCommand("multibrushAdd", { x: Math.round(q[0] * 100) / 100, y: Math.round(q[1] * 100) / 100 });
      return true;
    }
    return false;
  }
  /** The Multibrush tool's buttons at the bottom of Tool Options: its origin's (but for intervals), and Copy Translate's points'. */
  /** The Transform tool's buttons at the bottom of Tool Options: with Warp's Draw, Clear Points and Lock Points first, as the original's. */
  function syncTransformBar(): void {
    const bar = toolActions;
    if (tool !== "transform" || !bar) return;
    const tt = prefs.transformTool, draw = tt.mode === "warp" && tt.custom, locked = !!tf && draw && !warpOf(tf).editing, key = `transform|${draw}|${locked}`;
    if (bar.dataset["for"] === key) return;
    bar.dataset["for"] = key;
    bar.innerHTML = (draw ? actBtn("transformWarpClear") + actBtn("transformWarpLock", `aria-pressed="${locked}"`) : "") + actBtn("transformApply") + actBtn("transformReset");
  }
  function syncMultiBar(): void {
    const bar = toolActions;
    if (tool !== "multibrush" || !bar) return;
    const t = prefs.multibrush.type, key = `multi|${t}|${multi.picking}|${multi.adding}`;
    if (bar.dataset["for"] === key) return;
    bar.dataset["for"] = key;
    bar.innerHTML = (t !== "intervals" ? actBtn("multibrushOrigin", `aria-pressed="${multi.picking}"`) + actBtn("multibrushOriginReset") : "") + (t === "copy" ? actBtn("multibrushAdd", `aria-pressed="${multi.adding}"`) + actBtn("multibrushRemoveAll") : "");
  }
  /** The origin's place, as the original's message while it moves. */
  const sayOrigin = (): void => {
    const [x, y] = multiOrigin();
    flash(`X: ${x.toFixed(1)} px, Y: ${y.toFixed(1)} px`);
  };
  /** The origin's lines (when Show Origin is on), the points added, and its dot, as the original draws them. */
  function drawMultibrush(): void {
    if (tool !== "multibrush" || !painting) return;
    const o = prefs.multibrush, [ox0, oy0] = multiOrigin(), z = pose.zoom, path = new Path2D();
    const len = painting.width + painting.height, a = (-o.angle * Math.PI) / 180;
    const axis = (t: number): void => {
      path.moveTo(ox0 - len * Math.cos(t), oy0 - len * Math.sin(t));
      path.lineTo(ox0 + len * Math.cos(t), oy0 + len * Math.sin(t));
    };
    const ring = (x: number, y: number): void => {
      path.moveTo(x + 10, y);
      path.ellipse(x, y, 10, 10, 0, 0, 2 * Math.PI);
    };
    if (o.showOrigin) {
      if (o.count > 1 && (o.type === "symmetry" || o.type === "snowflake")) {
        const n = o.type === "symmetry" ? o.count : o.count * 2;
        for (let i = 0; i < n; i++) {
          const t = ((i * 360) / n) * (Math.PI / 180) + a;
          path.moveTo(ox0 + Math.sin(t) * 20, oy0 - Math.cos(t) * 20);
          path.lineTo(ox0 + Math.sin(t) * len, oy0 - Math.cos(t) * len);
        }
      } else if (o.type === "mirror") {
        if (o.horizontal) axis(a + Math.PI / 2);
        if (o.vertical) axis(a);
      } else if (o.type === "copy") {
        ring(ox0, oy0);
        for (const s of multi.subs) ring(s[0], s[1]);
        axis(a);
        axis(a + Math.PI / 2);
      } else if (o.type === "intervals") {
        for (const s of intervalPlaces(o, multiBox())) ring(s[0], s[1]);
      } else {
        axis(a);
        axis(a + Math.PI / 2);
      }
    } else if (o.type === "copy" && multi.adding) for (const s of multi.subs) ring(s[0], s[1]);
    ox.save();
    ox.lineWidth = 1 / z;
    ox.strokeStyle = "rgba(100, 100, 100, 0.59)";
    ox.stroke(path);
    if (o.showOrigin && o.type !== "intervals") {
      // (a white dot with a grey one beside it, so it shows on any colour)
      const r = 4 / z;
      ox.fillStyle = "#ffffff";
      ox.beginPath();
      ox.arc(ox0 + r * 0.25, oy0 + r * 0.25, r / 2, 0, 2 * Math.PI);
      ox.fill();
      ox.fillStyle = "#787878";
      ox.beginPath();
      ox.arc(ox0 - r * 0.25, oy0 - r * 0.25, r / 2, 0, 2 * Math.PI);
      ox.fill();
    }
    ox.restore();
  }
  /** The Measure tool's line, kept after the drag (as the original's), and the line its angle is measured from. */
  let mline: { start: [number, number]; end: [number, number]; base: [number, number] } | null = null;
  /** The line's length (painting px) and its angle from the base line (0 to 90°, as the original's). */
  const measured = (): { distance: number; angle: number } => {
    if (!mline) return { distance: 0, angle: 0 };
    const dx = mline.end[0] - mline.start[0], dy = mline.end[1] - mline.start[1], d = Math.hypot(dx, dy);
    if (!d) return { distance: 0, angle: 0 };
    const dot = (dx / d) * mline.base[0] + (dy / d) * mline.base[1];
    return { distance: d, angle: (Math.acos(Math.min(1, Math.abs(dot))) * 180) / Math.PI };
  };
  /** A length in the Measure tool's unit, as the original shows it: one decimal, then the unit. */
  const measuredText = (px: number): string => `${lengthIn(px, prefs.measureUnit, painting?.resolution ?? 72).toFixed(1)} ${prefs.measureUnit}`;
  /** Its length and angle shown as the original's message on the painting does: "123.4 px", then the angle. */
  let sayFrame = 0;
  function sayMeasure(): void {
    cancelAnimationFrame(sayFrame);
    sayFrame = requestAnimationFrame(() => {
      const m = measured();
      flash(`${measuredText(m.distance)}, ${m.angle.toFixed(1)}°`);
    });
  }
  /** The Zoom tool's mode (in at first each time, as the original's), and whether Ctrl was held at the last move (it swaps the cursor). */
  let zoomMode: "in" | "out" = "in";
  let ctrlHeld = false;
  /** The keys held now pick (the cursor shows the picker until they are let go). */
  let pickHeld = false;
  let ants: { of: Uint8Array; path: Path2D } | null = null;
  /** The selection as a mask (Toggle Selection Display Mode): red at half opacity where nothing is selected, as the original's, made at
   *  most 2000 px on its longer side (as the original's preview) and made again when the selection changes. */
  let maskOverlay: { of: Uint8Array; canvas: HTMLCanvasElement } | null = null;
  function selectionMask(a: Uint8Array, w: number, h: number): HTMLCanvasElement {
    if (maskOverlay?.of === a) return maskOverlay.canvas;
    const k = Math.min(1, 2000 / Math.max(w, h)), cw = Math.max(1, Math.round(w * k)), ch = Math.max(1, Math.round(h * k));
    const c = document.createElement("canvas");
    c.width = cw;
    c.height = ch;
    const g = c.getContext("2d")!, img = g.createImageData(cw, ch);
    for (let y = 0; y < ch; y++) {
      const sy = Math.min(h - 1, Math.floor(y / k)) * w;
      for (let x = 0; x < cw; x++) {
        const v = a[sy + Math.min(w - 1, Math.floor(x / k))]!, o = (y * cw + x) * 4;
        img.data[o] = 255;
        img.data[o + 3] = Math.trunc((255 - v) * (128 / 255));
      }
    }
    g.putImageData(img, 0, 0);
    maskOverlay = { of: a, canvas: c };
    return c;
  }
  /** The Move tool's drag: where it began, how far, and the layers as they were. */
  /** A move dragged: where it began, how far, the layers as they were, the top layer moved (`root`), and with a selection its part of
   *  each layer, cut out once (each step draws that part where it is now: never the whole layer copied again). */
  let moving: { x0: number; y0: number; dx: number; dy: number; /** where what moves began, its box's top left (Show Coordinates says where it is) */ at0?: { x: number; y: number }; copies: Map<string, Canvas>; /** Paint layers' whole pictures, their pixels outside the painting with them, and their corners. */ wholes?: Map<string, { pic: Canvas; x0: number; y0: number }>; root: string; parts: Map<string, Canvas> | null; outside: Map<string, string | null>; /** Clone and file layers moved by their place, from where they were. */ placed: Array<{ n: LayerMeta; was: { x: number; y: number } | null; at: { x: number; y: number } }>; /** The global selection moved: as it was. */ sel?: Canvas; /** Equal spacing (interaction/gap-snap.ts): the box of what moves, the boxes of the other layers seen, and the catches shown. */ gap?: MoveGap; /** Shown from the small copy while dragged (Instant Preview): it, its scale, its layers' and the selection's small pictures as they were. */ small?: SmallMove } | null = null;
  type SmallMove = { c: Painting; k: number; copies: Map<string, Canvas>; parts: Map<string, Canvas> | null; sel: Canvas | null; shown: boolean };
  /** What the next frame draws: the painting (all of it, or the box that changed) and the sheet over it. */
  let need: { base: "all" | Box | null; over: boolean; /** only what follows the pointer: the brush outline and the rulers' marks */ pointer?: boolean } = { base: null, over: false };
  /** The time spent drawing, for the speed test: frames, and the milliseconds they took. */
  const drawn = { frames: 0, ms: 0, overs: 0, overMs: 0, /** frames that drew only what follows the pointer */ pointers: 0 };
  const schedule = (): void => {
    if (frame || !shown) return;
    frame = requestAnimationFrame(() => {
      frame = 0;
      const n = need;
      need = { base: null, over: false };
      if (n.base) {
        const t0 = performance.now();
        paint(n.base === "all" ? null : n.base);
        drawn.frames++;
        drawn.ms += performance.now() - t0;
      }
      if (n.over || n.base === "all") {
        const t0 = performance.now();
        paintOver();
        drawn.overs++;
        drawn.overMs += performance.now() - t0;
      } else if (n.pointer) {
        guidesView.rulers(cursor);
        drawOutline();
        drawn.pointers++;
      }
    });
  };
  /** Draw the whole view again (the pose or the painting changed). */
  const redraw = (): void => {
    need = { base: "all", over: true };
    schedule();
  };
  /** Draw only what is over the painting again (the pointer moved, the ants march). */
  const redrawOver = (): void => {
    need.over = true;
    schedule();
  };
  /** Draw again only what follows the pointer, where nothing else over the painting does: the sheet over it is left as it is (drawn again
   *  whole at every move of a brush, as big as the view, the processor was kept busy by the pointer alone). */
  const redrawPointer = (): void => {
    if (!OUTLINE_TOOLS.has(tool) || tf || (painting && (painting.assists.list.length || assistTool.making))) return redrawOver();
    // (the outline is the pointer's own picture, the same wherever the pointer is, and no ruler marks where it is: a move draws nothing,
    // not even a frame; a frame at every move kept a tenth of a core busy while the pointer only hovered)
    if (outlineCursor !== null && !(prefs.rulers.show && painting) && !need.base && !need.over) return;
    need.pointer = true;
    schedule();
  };
  /** Draw again the part of the painting in a box (a stroke's dabs). */
  const redrawBox = (b: Box): void => {
    if (need.base !== "all") need.base = need.base ? { x0: Math.min(need.base.x0, b.x0), y0: Math.min(need.base.y0, b.y0), x1: Math.max(need.base.x1, b.x1), y1: Math.max(need.base.y1, b.y1) } : b;
    schedule();
  };
  const fitSurface = (): void => {
    const dpr = window.devicePixelRatio || 1, r = stage.getBoundingClientRect();
    const w = Math.max(1, Math.round(r.width * dpr)), h = Math.max(1, Math.round(r.height * dpr));
    if (surface.width !== w || surface.height !== h) {
      surface.width = w;
      surface.height = h;
      need.base = "all";
    }
    for (const c of [over])
      if (c.width !== w || c.height !== h) {
        c.width = w;
        c.height = h;
      }
  };
  /** Painting px → the stage's CSS px. */
  const matrix = (): DOMMatrix => {
    const r = stage.getBoundingClientRect();
    const [mx, my] = stageMid(r);
    return new DOMMatrix().translate(mx, my).rotate(pose.angle).scale(pose.zoom * (pose.mirror ? -1 : 1), pose.zoom).translate(-pose.cx, -pose.cy);
  };
  const toPainting = (clientX: number, clientY: number): [number, number] => {
    const r = stage.getBoundingClientRect();
    const q = matrix().inverse().transformPoint(new DOMPoint(clientX - r.left, clientY - r.top));
    return [q.x, q.y];
  };
  // (drawnAt: the pose the painting was last drawn at in full; a box is drawn again on its own only while it holds)
  function paint(box: Box | null): void {
    vectorEd?.ed.pose(pose);
    fitSurface();
    const dpr = window.devicePixelRatio || 1, p = painting;
    if (gl && gl.lost) {
      // (the graphics card gave the view up: drawn in 2D from now on)
      gl = null;
      glCanvas.remove();
      box = null;
    }
    // (Wrap Around Mode is drawn in 2D: the painting's copies round it)
    glCanvas.hidden = wrap.on;
    if (gl && !wrap.on) {
      if (glCanvas.width !== surface.width || glCanvas.height !== surface.height) {
        glCanvas.width = surface.width;
        glCanvas.height = surface.height;
      }
      if (drawnAt !== "gl") {
        sx.setTransform(1, 0, 0, 1, 0, 0);
        sx.clearRect(0, 0, surface.width, surface.height);
        drawnAt = "gl";
      }
      if (!p) return gl.draw(new DOMMatrix(), 1, 1, 1, false);
      const toDevice = new DOMMatrix().scale(dpr, dpr).multiply(matrix());
      Object.assign(channelShow, channelView(channelsOf(p)));
      // (one picture, the layers put together only where they changed: a frame costs the same whatever the size or the layers;
      // putting every layer together at every frame made painting lag with each layer added)
      // (only what changed is sent to the graphics card; the frame is drawn there whole, at the screen's size)
      if (glOf !== p) glDirty = "all";
      if (glDirty === "all") gl.setAll(p.shownComp);
      else if (glDirty) gl.setBox(p.shownComp, glDirty);
      glDirty = null;
      glOf = p;
      gl.draw(toDevice, surface.width, surface.height, pose.zoom, !!live);
      return;
    }
    const at = `${pose.cx},${pose.cy},${pose.zoom},${pose.angle},${pose.mirror},${surface.width},${surface.height},${p?.width},${p?.height},${wrap.on},${wrap.dir}`;
    if (at !== drawnAt || wrap.on) box = null;
    sx.setTransform(1, 0, 0, 1, 0, 0);
    if (!p) {
      sx.clearRect(0, 0, surface.width, surface.height);
      drawnAt = "";
      return;
    }
    const m = matrix();
    sx.save();
    if (box) {
      // only the box's place on the screen (its corners through the view's turn and zoom), a pixel wider
      const v = new DOMMatrix().scale(dpr, dpr).multiply(m);
      const c = [[box.x0, box.y0], [box.x1, box.y0], [box.x1, box.y1], [box.x0, box.y1]].map(([x, y]) => v.transformPoint(new DOMPoint(x, y)));
      const l = Math.floor(Math.min(...c.map((q) => q.x))) - 2, t = Math.floor(Math.min(...c.map((q) => q.y))) - 2;
      const r = Math.ceil(Math.max(...c.map((q) => q.x))) + 2, b = Math.ceil(Math.max(...c.map((q) => q.y))) + 2;
      sx.beginPath();
      sx.rect(l, t, r - l, b - t);
      sx.clip();
      sx.clearRect(l, t, r - l, b - t);
    } else sx.clearRect(0, 0, surface.width, surface.height);
    sx.setTransform(new DOMMatrix().scale(dpr, dpr).multiply(m));
    sx.imageSmoothingEnabled = pose.zoom < 6; // (smooth when zoomed in; past 600 % each pixel shows as a square, to work on single pixels)
    sx.imageSmoothingQuality = pose.zoom < 1 ? "medium" : "low";
    if (!box) {
      // the painting's edge: a thin line, not a blurred shadow (a shadow is blurred again at every frame, and that is what made the
      // computer work hard while painting)
      sx.lineWidth = 1 / pose.zoom;
      sx.strokeStyle = "rgba(0,0,0,.35)";
      sx.strokeRect(-0.5 / pose.zoom, -0.5 / pose.zoom, p.width + 1 / pose.zoom, p.height + 1 / pose.zoom);
    }
    const pic = channelsOf(p) === ALL_CHANNELS ? p.shownComp : channelPicOf(p);
    if (wrap.on) {
      const inv = m.inverse(), r = stage.getBoundingClientRect(), c = [[0, 0], [r.width, 0], [0, r.height], [r.width, r.height]].map(([x, y]) => inv.transformPoint(new DOMPoint(x, y)));
      for (const [dx, dy] of wrapTiles({ x0: Math.min(...c.map((q) => q.x)), y0: Math.min(...c.map((q) => q.y)), x1: Math.max(...c.map((q) => q.x)), y1: Math.max(...c.map((q) => q.y)) }, p.width, p.height, wrap.dir)) {
        sx.save();
        sx.translate(dx, dy);
        drawChecks(p);
        sx.drawImage(pic, 0, 0);
        sx.restore();
      }
    } else {
      drawChecks(p);
      // (zoomed out: the smaller copy nearest the view's size, a half to a whole of it, drawn shrunk the rest of the way)
      const k = pose.zoom < 1 ? Math.max(0, Math.floor(Math.log2(1 / pose.zoom))) : 0;
      if (k > 0 && pic === p.shownComp) sx.drawImage(mipOf(pic, k), 0, 0, pic.width / 2 ** k, pic.height / 2 ** k, 0, 0, pic.width, pic.height);
      else sx.drawImage(pic, 0, 0);
    }
    sx.restore();
    drawnAt = at;
  }
  // ---- the selection bar: by the selection (below it, inside the view), or pinned at the view's bottom; only while there is one
  const selBar = stage.querySelector<HTMLElement>("[data-selbar]")!;
  /** While its grip is dragged: where the drag began and the offset then. */
  let barDrag: { x: number; y: number; dx: number; dy: number; pointer: number } | null = null;
  function placeSelBar(): void {
    const p = painting, box = p?.selectionBox() ?? null;
    const on = host.setting("selectionBar") !== false && !!box && !live;
    selBar.hidden = !on;
    if (!on || !box) return;
    const pinned = host.setting("selectionBarPin") === true;
    selBar.querySelector("[data-selbar-pin]")?.setAttribute("aria-pressed", String(pinned));
    const r = stage.getBoundingClientRect(), w = selBar.offsetWidth, h = selBar.offsetHeight, m = matrix();
    const off = barDrag ? { dx: barDrag.dx, dy: barDrag.dy } : prefs.barAt;
    let x: number, y: number;
    if (pinned) {
      x = (r.width - w) / 2;
      y = r.height - h - 5;
    } else {
      // (the box's corners on the screen, the view turned as it is: the bar under the middle of their lowest edge, 30 px below)
      const pts = [[box.x0, box.y0], [box.x1, box.y0], [box.x0, box.y1], [box.x1, box.y1]].map(([a, b]) => m.transformPoint(new DOMPoint(a, b)));
      const left = Math.min(...pts.map((q) => q.x)), right = Math.max(...pts.map((q) => q.x)), bottom = Math.max(...pts.map((q) => q.y));
      x = (left + right) / 2 - w / 2;
      y = bottom + 30;
    }
    x = Math.max(5, Math.min(r.width - w - 5, x + off.dx));
    y = Math.max(5, Math.min(r.height - h - 5, y + off.dy));
    selBar.style.left = `${Math.round(x)}px`;
    selBar.style.top = `${Math.round(y)}px`;
  }
  // commands: painting.selectionBar (the pin; the grip's drag, kept when let go; its menu)
  selBar.addEventListener("click", (e) => {
    if ((e.target as HTMLElement).closest("[data-selbar-pin]")) host.runCommand("selectionBar", { pin: host.setting("selectionBarPin") !== true });
  });
  // view-state: (the grip held: the bar follows until let go, then painting.selectionBar keeps its place)
  selBar.addEventListener("pointerdown", (e) => {
    const g = (e.target as HTMLElement).closest("[data-selbar-grip]");
    if (!g || e.button !== 0) return;
    e.preventDefault();
    (g as HTMLElement).setPointerCapture(e.pointerId);
    barDrag = { x: e.clientX, y: e.clientY, dx: prefs.barAt.dx, dy: prefs.barAt.dy, pointer: e.pointerId };
  });
  // view-state: (the bar follows the grip while it is held)
  selBar.addEventListener("pointermove", (e) => {
    if (!barDrag || e.pointerId !== barDrag.pointer) return;
    barDrag = { ...barDrag, dx: prefs.barAt.dx + e.clientX - barDrag.x, dy: prefs.barAt.dy + e.clientY - barDrag.y, x: barDrag.x, y: barDrag.y };
    placeSelBar();
  });
  const endBarDrag = (e: PointerEvent): void => {
    if (!barDrag || e.pointerId !== barDrag.pointer) return;
    const { dx, dy } = barDrag;
    barDrag = null;
    host.runCommand("selectionBar", { dx: Math.round(dx), dy: Math.round(dy) });
  };
  // commands: painting.selectionBar (the place it was let go at)
  selBar.addEventListener("pointerup", endBarDrag);
  // commands: painting.selectionBar (the place it was at when the pointer was lost)
  selBar.addEventListener("pointercancel", endBarDrag);
  // commands: painting.selectionBar (its grip's menu: turn it off)
  selBar.addEventListener("contextmenu", (e) => {
    const g = (e.target as HTMLElement).closest<HTMLElement>("[data-selbar-grip]");
    if (!g) return;
    e.preventDefault();
    host.menu(g, "Selection bar", [{ name: "Turn off", icon: "eyeOff", hint: "Settings > Painting turns it on again", does: ["selectionBar", { on: false }] }]);
  });

  // ---- the status bar: the brush, the painting's size, the view's angle (a dial and a box) and its zoom (a box and a slider)
  const status = root.querySelector<HTMLElement>("[data-status]")!;
  const gauge = status.querySelector<HTMLCanvasElement>("[data-gauge]")!;
  const angleIn = status.querySelector<HTMLInputElement>("[data-angle-in]")!;
  const zoomIn = status.querySelector<HTMLInputElement>("[data-zoom-in]")!;
  const zoomSlider = status.querySelector<HTMLInputElement>("[data-zoom-slider]")!;
  /** The view's angle as the box shows it: -180 to 180, clockwise. */
  const viewAngle = (): number => {
    const a = ((pose.angle % 360) + 360) % 360;
    return Math.round((a > 180 ? a - 360 : a) * 100) / 100;
  };
  let statusAt = "";
  /** Bytes as the app writes them (the app's fmtBytes: this folder imports only itself). */
  const bytes = (n: number): string => (n >= 2 ** 30 ? `${(n / 2 ** 30).toFixed(1)} GiB` : n >= 2 ** 20 ? `${(n / 2 ** 20).toFixed(1)} MiB` : n >= 1024 ? `${Math.round(n / 1024)} KiB` : `${n} B`);
  function drawStatus(): void {
    const p = painting, a = viewAngle(), z = (pose.zoom / zoomUnit()) * 100;
    const named = (edited.get(prefs.brush)?.brush ?? brushById(prefs.brush) ?? STARTER_BRUSHES[0]!).name;
    const key = `${p?.width}|${p?.height}|${p?.canvases.size}|${a}|${z}|${named}`;
    if (key === statusAt) return;
    statusAt = key;
    status.querySelector<HTMLElement>("[data-status-brush]")!.textContent = p ? named : "";
    // (and its memory, as the original's: the layers' pixels and the picture put together, four bytes a pixel)
    const sizeEl = status.querySelector<HTMLElement>("[data-status-size]")!, px = p ? p.width * p.height * 4 : 0;
    sizeEl.textContent = p ? `${p.width} × ${p.height} px (${bytes(px * (p.canvases.size + 1))})` : "";
    sizeEl.title = p ? `Image size: ${bytes(px * (p.canvases.size + 1))}\n  layers: ${bytes(px * p.canvases.size)}\n  projection: ${bytes(px)}` : "";
    if (document.activeElement !== angleIn) angleIn.value = String(a);
    gauge.setAttribute("aria-valuenow", String(a));
    if (document.activeElement !== zoomIn) zoomIn.value = pct(z);
    // (the slider at the level nearest the zoom)
    let best = 0;
    ZOOM_LEVELS.forEach((v, i) => Math.abs(Math.log(v / z)) < Math.abs(Math.log(ZOOM_LEVELS[best]! / z)) && (best = i));
    zoomSlider.value = String(best);
    const g = gauge.getContext("2d")!, w = gauge.width, r = w / 2 - 3, rad = (a * Math.PI) / 180;
    g.clearRect(0, 0, w, w);
    g.lineWidth = 2;
    g.strokeStyle = getComputedStyle(status).color || "#888";
    g.beginPath();
    g.arc(w / 2, w / 2, r, 0, Math.PI * 2);
    g.stroke();
    g.beginPath();
    g.moveTo(w / 2, w / 2);
    g.lineTo(w / 2 + Math.cos(rad) * r, w / 2 + Math.sin(rad) * r);
    g.stroke();
  }
  /** The angle at a point of the dial (clockwise from the right): near its middle, or with Ctrl, in steps of 15°; Shift: free. */
  const gaugeAngle = (e: PointerEvent): number => {
    const b = gauge.getBoundingClientRect(), dx = e.clientX - (b.left + b.width / 2), dy = e.clientY - (b.top + b.height / 2);
    let a = (Math.atan2(dy, dx) * 180) / Math.PI;
    const near = dx * dx + dy * dy < Math.max(40 * 40, (b.width / 2) ** 2 * 4);
    if (e.ctrlKey && e.shiftKey) a = Math.round(a);
    else if (!e.shiftKey && (e.ctrlKey || near)) a = Math.round(a / 15) * 15;
    return a;
  };
  let gaugeDrag: number | null = null;
  // view-state: (the dial turned: the view follows; the angle is kept with painting.viewAngle when it is let go)
  gauge.addEventListener("pointerdown", (e) => {
    if (e.button !== 0) return;
    e.preventDefault();
    gauge.setPointerCapture(e.pointerId);
    gaugeDrag = e.pointerId;
    pose.angle = gaugeAngle(e);
    redraw();
  });
  // view-state: (the view follows the dial while it is held)
  gauge.addEventListener("pointermove", (e) => {
    if (gaugeDrag !== e.pointerId) return;
    pose.angle = gaugeAngle(e);
    redraw();
  });
  // commands: painting.viewAngle (the dial let go)
  gauge.addEventListener("pointerup", (e) => {
    if (gaugeDrag !== e.pointerId) return;
    gaugeDrag = null;
    host.runCommand("viewAngle", { degrees: viewAngle() });
  });
  // commands: painting.viewAngle (a double-click on the dial: the angle reset)
  gauge.addEventListener("dblclick", () => host.runCommand("viewAngle", { degrees: 0 }));
  // commands: painting.viewAngle (the wheel over the dial: a degree, or with Ctrl to the next 15°)
  gauge.addEventListener("wheel", (e) => {
    e.preventDefault();
    const a = viewAngle(), up = e.deltaY < 0;
    host.runCommand("viewAngle", { degrees: e.ctrlKey ? (up ? Math.floor(a / 15 + 1) * 15 : Math.ceil(a / 15 - 1) * 15) : a + (up ? 1 : -1) });
  }, { passive: false });
  // commands: painting.viewAngle (the angle typed)
  angleIn.addEventListener("change", () => {
    const v = Number(angleIn.value);
    if (Number.isFinite(v)) host.runCommand("viewAngle", { degrees: v });
  });
  // commands: painting.viewAngle (the dial's and the box's menu: flips and the reset)
  status.querySelector<HTMLElement>("[data-angle]")!.addEventListener("contextmenu", (e) => {
    e.preventDefault();
    host.menu(e.currentTarget as HTMLElement, "View angle", [
      { name: "Flip the angle horizontally", icon: "flipHorizontal", hint: "Around the up-down line", does: ["viewAngle", { flip: "horizontal" }] },
      { name: "Flip the angle vertically", icon: "flipVertical", hint: "Around the left-right line", does: ["viewAngle", { flip: "vertical" }] },
      { name: "Flip horizontally and vertically", icon: "refresh", hint: "Half a turn", does: ["viewAngle", { flip: "both" }] },
      { name: "Reset angle", icon: "straighten", hint: "Back to upright", sep: true, does: ["viewAngle", { degrees: 0 }] },
    ]);
  });
  // commands: painting.viewZoom (a level typed or chosen: a percentage, or Fit Page, Fit Page Width, Fit Page Height)
  zoomIn.addEventListener("change", () => {
    const t = zoomIn.value.trim().toLowerCase();
    if (t === "fit page") return host.runCommand("viewZoom", { fit: "page" });
    if (t === "fit page width") return host.runCommand("viewZoom", { fit: "width" });
    if (t === "fit page height") return host.runCommand("viewZoom", { fit: "height" });
    const v = parseFloat(t);
    if (Number.isFinite(v) && v > 0) host.runCommand("viewZoom", { percent: v });
    else drawStatus();
  });
  // commands: painting.viewZoom (the slider: the next level up or down)
  zoomSlider.addEventListener("input", () => host.runCommand("viewZoom", { percent: ZOOM_LEVELS[Number(zoomSlider.value)] ?? 100 }));

  // ---- painting assistants, as the original's
  const snapper = new Snapper();
  const assistList = (): Placed[] => {
    const p = painting;
    return p ? p.assists.list.map((a) => placed(p.assists, a, p.assistShared.get(a.id) ?? SHARED_DEFAULTS)) : [];
  };
  const erasing = (): boolean => eraser || brush().blend === "erase";
  const toStage = (q: Pt): Pt => {
    const v = matrix().transformPoint(new DOMPoint(q[0], q[1]));
    return [v.x, v.y];
  };
  /** A freehand stroke's point as the assistants take it, as the original's: moved toward where they put it by the magnetism. */
  const snapPoint = (q: Pt, begin: Pt): Pt => {
    const o = tool === "brush" || tool === "multibrush" ? assistSnap[tool] : null;
    if (!o?.on || !painting?.assists.list.length || (!o.eraser && erasing())) return q;
    const ap = snapper.adjust(assistList(), q, begin, 4 / pose.zoom, o.singleLine), m = Math.exp(o.magnetism / 1000) / Math.E;
    const fp: Pt = [(1 - m) * q[0] + m * ap[0], (1 - m) * q[1] + m * ap[1]];
    snapper.adjusted = fp;
    return fp;
  };
  const assistLayer = stage.querySelector<HTMLElement>("[data-assist-layer]")!;
  const assistTool = createAssistantTool({
    painting: () => painting,
    toPainting,
    toStage,
    zoom: () => pose.zoom,
    layer: assistLayer,
    kind: () => prefs.assistTool.type,
    local: () => prefs.assistTool.local,
    buttons: () => assistButtons,
    run: (a, o) => host.runCommand(a, o),
    icon: (n) => I(n),
    redraw: () => redrawOver(),
    picked: () => toolOptions.draw(),
  });
  const refTool = createRefTool({
    painting: () => painting,
    toPainting,
    toStage,
    zoom: () => pose.zoom,
    run: (a, o) => host.runCommand(a, o),
    redraw: () => redrawOver(),
    picked: () => toolOptions.draw(),
    gizmo: host.gizmo,
    snap: (q, off) => guidesView.snap([q[0], q[1]], off) as [number, number],
  });
  /** Each reference image's picture as it shows at its saturation, made once for each (a grey picture under the colour one at the
   *  saturation's opacity, as the original's). */
  const refLooks = new Map<string, { sat: number; pic: CanvasImageSource }>();
  function refLook(r: RefImage, pic: Canvas | ImageBitmap): CanvasImageSource {
    if (r.saturation >= 1) return pic;
    const k = `${r.key}`, have = refLooks.get(`${k}:${r.saturation}`);
    if (have) return have.pic;
    const c = makeCanvas(pic.width, pic.height), x = ctxOf(c);
    x.filter = "grayscale(1)";
    x.drawImage(pic, 0, 0);
    x.filter = "none";
    if (r.saturation > 0) {
      x.globalAlpha = r.saturation;
      x.drawImage(pic, 0, 0);
    }
    if (refLooks.size > 64) refLooks.clear();
    refLooks.set(`${k}:${r.saturation}`, { sat: r.saturation, pic: c });
    return c;
  }
  /** The reference images over the painting (Show Reference Images), the last on top, as the original's decoration. */
  function drawRefs(): void {
    const p = painting;
    if (!p || !assistView.references || !p.refImages.length) return;
    for (const r of p.refImages) {
      const got = p.refPictures.get(r.key);
      if (!got) continue;
      ox.save();
      ox.transform(...r.m);
      ox.globalAlpha = r.opacity;
      ox.imageSmoothingQuality = "high";
      ox.beginPath();
      ox.rect(0, 0, r.w, r.h);
      ox.clip();
      ox.drawImage(refLook(r, got.pic), 0, 0, r.w, r.h);
      ox.restore();
    }
  }
  /** Linked reference images' pictures, read from the library when the painting is opened. */
  function loadRefPictures(p: Painting): void {
    for (const r of p.refImages) {
      if (p.refPictures.has(r.key) || !r.file) continue;
      const k = r.key;
      void host.loadPicture(r.file).then((bm) => {
        if (!bm || p.refPictures.has(k)) return;
        p.refPictures.set(k, { pic: bm, png: null });
        redrawOver();
      });
    }
  }
  /** The assistants on the view, as the original's decoration: the lines, and while the Assistant tool is in use, their handles. */
  function drawAssists(): void {
    const p = painting;
    if (!p || (!p.assists.list.length && !assistTool.making)) return;
    const dpr = window.devicePixelRatio || 1, r = stage.getBoundingClientRect();
    const editing = tool === "assistant";
    const m = matrix();
    const view = {
      toView: toStage,
      matrix: m,
      pointer: cursor ? ((): Pt => { const q = m.inverse().transformPoint(new DOMPoint(cursor!.x, cursor!.y)); return [q.x, q.y]; })() : null,
      width: r.width,
      height: r.height,
      editing,
      assistantVisible: assistView.assistants,
      previewVisible: assistView.previews && !editing && (freehand(tool) || tool === "line"),
      brush: (a: Placed): Pt | null => (snapper.adjusted && snapper.following.has(a.item.id) ? toStage(snapper.adjusted) : cursor ? [cursor.x, cursor.y] : null),
      colour: p.assistColour,
    };
    ox.save();
    ox.setTransform(dpr, 0, 0, dpr, 0, 0);
    for (const a of assistList()) drawAssistant(ox, a, view);
    assistTool.draw(ox, view);
    ox.restore();
  }

  /** Equal spacing's marks while the Move or Transform tool catches a gap: in the view's px, along the painting's axes however it is turned. */
  function drawGaps(): void {
    const g = moving?.gap?.marks ?? tf?.gap?.marks;
    if (!g) return;
    const dpr = window.devicePixelRatio || 1;
    ox.save();
    ox.setTransform(dpr, 0, 0, dpr, 0, 0);
    const map = (x: number, y: number): Pt => toStage([x, y]);
    if (g.x) host.gaps.draw(ox, "x", g.x, g.xs ?? null, map);
    if (g.y) host.gaps.draw(ox, "y", g.y, g.ys ?? null, map);
    ox.restore();
  }
  /** The sheet over the painting: the selection's edge, the shape being drawn, the brush outline. */
  function paintOver(): void {
    const dpr = window.devicePixelRatio || 1, p = painting;
    ox.setTransform(1, 0, 0, 1, 0, 0);
    ox.clearRect(0, 0, over.width, over.height);
    placeSelBar();
    drawStatus();
    if (!p) return;
    ox.setTransform(new DOMMatrix().scale(dpr, dpr).multiply(matrix()));
    drawRefs();
    guidesView.draw(ox, dpr);
    mirrorAxes.draw(ox, dpr);
    guidesView.rulers(cursor);
    // (the Overview's outline, when the view moved)
    const ovAt = `${pose.cx},${pose.cy},${pose.zoom},${pose.angle},${pose.mirror},${over.width},${over.height}`;
    if (ovAt !== overviewAt) (overviewAt = ovAt), overview.draw();
    // (hidden while the Transform tool holds the selected pixels, as the original's: the selection moves with them when kept)
    if (p.selection && selShown && !tf) {
      // the edge as marching ants, a screen pixel wide at any zoom, made again when the selection changes
      const a = p.selectionAlpha()!;
      const z = pose.zoom, phase = (performance.now() / 120) % 8;
      ox.save();
      // (while the Move tool drags the selected pixels, their selection goes with them, as it is when let go)
      if (moving) ox.translate(moving.dx, moving.dy);
      if (prefs.selMask) {
        ox.imageSmoothingEnabled = false;
        ox.drawImage(selectionMask(a, p.width, p.height), 0, 0, p.width, p.height);
        ox.restore();
      }
      if (!ants || ants.of !== a) ants = { of: a, path: edgePath(outline(a, p.width, p.height)) };
      if (!prefs.selMask) {
      ox.lineWidth = 1 / z;
      ox.setLineDash([4 / z, 4 / z]);
      ox.strokeStyle = "#1b1b1f";
      ox.lineDashOffset = -phase / z;
      ox.stroke(ants.path);
      ox.strokeStyle = "#ffffff";
      ox.lineDashOffset = (4 - phase) / z;
      ox.stroke(ants.path);
      ox.restore();
      }
    }
    if (shape && shape.pts.length) {
      ox.save();
      ox.lineWidth = 1.5 / pose.zoom;
      ox.setLineDash([6 / pose.zoom, 4 / pose.zoom]);
      ox.strokeStyle = "#ffffff";
      tracePath(shape);
      ox.stroke();
      ox.lineDashOffset = 6 / pose.zoom;
      ox.strokeStyle = "#1b1b1f";
      ox.stroke();
      ox.restore();
    }
    if (patchPts) {
      // (the painted-over part so far, in magenta, as the original shows it)
      const r = sizeOf(brush()) / 2;
      ox.save();
      ox.fillStyle = "#ff00ff";
      ox.beginPath();
      for (const q of patchPts) {
        ox.moveTo(q[0] + r, q[1]);
        ox.arc(q[0], q[1], r, 0, Math.PI * 2);
      }
      ox.fill();
      ox.restore();
    }
    if (encBrush) {
      // (the brush area so far, filled, as the original's preview)
      ox.save();
      ox.globalAlpha = 0.5;
      ox.fillStyle = prefs.colour;
      brushArea(ox, encBrush, sizeOf(brush()));
      ox.restore();
    }
    drawAssists();
    if (tool === "refImages") {
      ox.save();
      ox.setTransform(dpr, 0, 0, dpr, 0, 0);
      refTool.draw(ox);
      ox.restore();
    }
    assistTool.placeEditors();
    drawCrop();
    drawTransform();
    drawGaps();
    drawFigure();
    drawMeasure();
    drawMultibrush();
    drawMagnetic();
    drawSampler();
    drawOutline();
  }
  /** The colour sampler's preview while held, as the original's Color Sampler Shape: a ring by the pointer, the new colour on its top
   *  half and the one before below (two bumps inside for more room, a thin outline), or a box of the two left, right or above it. */
  function drawSampler(): void {
    const sh = String(host.setting("samplerShape") ?? "circle");
    if (!sampling || sh === "none") return;
    const { x, y, cur, base } = sampling, dpr = window.devicePixelRatio || 1;
    ox.save();
    ox.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (sh !== "circle") {
      const S = 48, O = 32, w = S * 2;
      const [bx, by] = sh === "left" ? [-(O + w), O] : sh === "right" ? [O, O] : [-w / 2, -(O * 1.5 + S)];
      // (the new colour first, on the side the painting's left is: swapped when the view is mirrored)
      const [l, r] = pose.mirror ? [base, cur] : [cur, base];
      ox.fillStyle = l;
      ox.fillRect(x + bx, y + by, S + 1, S);
      ox.fillStyle = r;
      ox.fillRect(x + bx + S, y + by, S, S);
      return ox.restore();
    }
    const d = Number(host.setting("samplerDiameter")) || 180, t = (Number(host.setting("samplerThickness")) || 12) / 100;
    const outline = host.setting("samplerOutline") !== false, pen = d > 100 ? 2 : 1, R = d / 2 - pen;
    const ring = makeCanvas(Math.ceil(d * dpr), Math.ceil(d * dpr)), g = ctxOf(ring);
    g.scale(dpr, dpr);
    const outer = new Path2D();
    outer.ellipse(d / 2, d / 2, R, R, 0, 0, Math.PI * 2);
    g.save();
    g.beginPath();
    g.rect(0, 0, d, d / 2 + 1);
    g.clip();
    g.fillStyle = cur;
    g.fill(outer);
    g.restore();
    if (cur !== base) {
      g.save();
      g.beginPath();
      g.rect(0, d / 2, d, d / 2);
      g.clip();
      g.fillStyle = base;
      g.fill(outer);
      g.restore();
    }
    // (the hole: an ellipse inset by the thickness on each side; with the bumps, two circles at its sides stay coloured)
    const ri = (d * (1 - 2 * t)) / 2, inner = new Path2D(), bumps = new Path2D(), hole = new Path2D();
    inner.ellipse(d / 2, d / 2, Math.max(0, ri), Math.max(0, ri), 0, 0, Math.PI * 2);
    if (t < 0.5 && host.setting("samplerExtra") !== false) {
      const m = 0.1 * t * ri * 2, rc = t * d;
      bumps.ellipse(d / 2 - ri - m, d / 2, rc, rc, 0, 0, Math.PI * 2);
      bumps.moveTo(d / 2 + ri + m + rc, d / 2);
      bumps.ellipse(d / 2 + ri + m, d / 2, rc, rc, 0, 0, Math.PI * 2);
    }
    hole.addPath(inner);
    hole.addPath(bumps);
    g.save();
    g.clip(inner);
    g.globalCompositeOperation = "destination-out";
    g.fill(hole, "evenodd");
    g.restore();
    if (outline) {
      // (the hole's own edge: the inner ellipse where no bump is, the bumps' arcs inside it)
      g.lineWidth = pen;
      g.strokeStyle = "rgba(128, 128, 128, 0.5)";
      g.stroke(outer);
      const notBumps = new Path2D();
      notBumps.rect(0, 0, d, d);
      notBumps.addPath(bumps);
      g.save();
      g.clip(notBumps, "evenodd");
      g.stroke(inner);
      g.restore();
      g.save();
      g.clip(inner);
      g.stroke(bumps);
      g.restore();
    }
    ox.drawImage(ring, x - d / 2, y - d / 2, d, d);
    ox.restore();
  }
  /** The Measure tool's line, its elbow along the base line and the arc between them, as the original draws them. */
  function drawMeasure(): void {
    if (tool !== "measure" || !mline) return;
    const z = pose.zoom, { start: a, end: b, base } = mline, path = new Path2D();
    const R = 50; // (the arc's radius, painting px, as the original's)
    const off: [number, number] = [Math.round(base[0] * R), Math.round(base[1] * R)];
    const diff: [number, number] = [b[0] - a[0], b[1] - a[1]];
    const sw = diff[0] * off[0] + diff[1] * off[1] > 0;
    path.moveTo(b[0], b[1]);
    path.lineTo(a[0], a[1]);
    const elbow: [number, number] = sw ? [a[0] + off[0], a[1] + off[1]] : [a[0] - off[0], a[1] - off[1]];
    path.lineTo(elbow[0], elbow[1]);
    if (Math.hypot(diff[0], diff[1]) >= R) {
      // (from the elbow's end round to the line, the short way)
      const from = Math.atan2(elbow[1] - a[1], elbow[0] - a[0]), to = Math.atan2(diff[1], diff[0]);
      let span = to - from;
      while (span > Math.PI) span -= 2 * Math.PI;
      while (span < -Math.PI) span += 2 * Math.PI;
      path.arc(a[0], a[1], R, from, from + span, span < 0);
    }
    ox.save();
    ox.lineWidth = 1.5 / z;
    ox.setLineDash([6 / z, 4 / z]);
    ox.strokeStyle = "#ffffff";
    ox.stroke(path);
    ox.lineDashOffset = 6 / z;
    ox.strokeStyle = "#1b1b1f";
    ox.stroke(path);
    ox.restore();
  }
  /** Settings › Painting › Cursor for the brush, or for the eraser when it has its own and the brush erases. */
  const cursorSet = (): { icon: CursorIcon; shape: OutlineShape; whilePainting: boolean; effective: boolean; colour: string } => {
    const er = host.setting("eraserSeparate") === true && (eraser || brush().blend === "erase");
    const get = (n: string): unknown => host.setting(er ? `eraser${n[0]!.toUpperCase()}${n.slice(1)}` : n);
    return {
      icon: String(get("cursorShape") ?? (er ? "eraser" : "none")) as CursorIcon,
      shape: String(get("outlineShape") ?? "preview") as OutlineShape,
      whilePainting: get("outlineWhilePainting") !== false,
      effective: get("outlineEffectiveSize") !== false,
      colour: String(get("cursorColour") ?? (er ? "#80ff80" : "#ff00ff")),
    };
  };
  /** A drag of the view: where it began, the view then, and what it does (`steps`: the zoom levels taken; `snapped`: a stepped turn
   *  past its first half step). */
  let pan: { x: number; y: number; cx: number; cy: number; mode: ViewMode; zoom: number; steps: number; a0: number; angle: number; snapped: boolean } | null = null;
  /** What a held Space or middle button does with these keys (Pan with neither, as the Pan tool). */
  const viewMode = (e: { ctrlKey: boolean; shiftKey: boolean; altKey: boolean; metaKey?: boolean }, held: boolean): ViewMode => {
    if (!held) return "pan";
    // (as the original's Canvas Input Settings: each held key's drag chosen in Settings › Painting)
    const ctrl = e.ctrlKey || !!e.metaKey;
    const which = ctrl ? (e.altKey ? "inputCtrlAlt" : "inputCtrl") : e.shiftKey ? (e.altKey ? "inputShiftAlt" : "inputShift") : "inputPlain";
    const m = host.setting(which);
    return m === "pan" || m === "zoom" || m === "zoomStep" || m === "turn" || m === "turnStep" ? m : "pan";
  };
  /** Space held now, with the keys held with it: the view's mode, shown by the cursor before the drag begins. */
  let spaceMode: ViewMode | null = null;
  /** The pen's lean at the pointer, for the tilt outline (a mouse: none). */
  let cursorTilt: [number, number] = [0, 0];
  /** The modifier keys held now (a key down or up, or a move, tells): the cursors that say what a press would do follow them. */
  const keysNow = { ctrlKey: false, metaKey: false, altKey: false, shiftKey: false };
  /** The colour sampler's source while its keys are held (pickHeld). */
  let pickFrom: "merged" | "layer" = "merged";
  /** Whether a paint tool may change the active layer, as the original's editable node: it and the groups it is in shown and unlocked
   *  (the selection's own row: always). A tool that cannot shows the forbidden cursor, as the original's. */
  const activeEditable = (): boolean => {
    const p = painting;
    if (!p || p.onSelection) return true;
    for (let f = p.find(p.active); f; f = f.parent ? p.find(f.parent.id) : null) if (f.node.locked || !f.node.visible) return false;
    return true;
  };
  /** The tools that show the forbidden cursor over a layer they cannot change (the original's tools that override their cursor then). */
  const FORBID_TOOLS: ReadonlySet<Tool> = new Set<Tool>(["brush", "multibrush", "dyna", "line", "rectangle", "oval", "polygon", "polyline", "bezier", "path", "gradient", "fill", "enclose", "transform"]);
  /** Each selection tool's cursor pictures, as the original's: one for the tool, one more for each action but Replace (the action its
   *  keys pick, or its Action). Bezier curve selection has the polygonal one's, as the original's path selection. */
  const SELECT_CURSOR: Record<SelectTool, [string, [number, number]]> = { rect: ["rectangular", [6, 6]], ellipse: ["elliptical", [6, 6]], polygonal: ["polygonal", [6, 6]], bezierSelect: ["polygonal", [6, 6]], lasso: ["outline", [5, 5]], contiguous: ["contiguous", [6, 6]], similar: ["similar", [6, 6]], magnetic: ["magnetic", [6, 6]] };
  const SELECT_SUFFIX: Record<SelectMode, string> = { replace: "", add: "_add", subtract: "_sub", intersect: "_inter", xor: "_symdiff" };
  const selectCursor = (t: SelectTool): string => {
    // (while a selection is drawn, the action its press took: the keys no longer change it, as the original's)
    const drawing = !!figure || !!shape || (t === "magnetic" && !!mag);
    const [name, hot] = SELECT_CURSOR[t];
    return pictureCursor(`tool_${name}_selection_cursor${SELECT_SUFFIX[drawing ? selectMode : pressMode(keysNow as MouseEvent)]}` as CursorPicture, hot, "crosshair");
  };
  /** A shape or fill tool's own picture, or its eraser one while the eraser is in use, as the original's. */
  const paintPicture = (name: string): string => pictureCursor(`tool_${name}${erasing() ? "_eraser" : ""}_cursor` as CursorPicture, [6, 6], "crosshair");
  /** The brush tools' cursor, as Settings › Painting › Cursor sets it (the original's freehand tools'): `own` the tool icon's. */
  const brushCursor = (own: string, set = cursorSet()): string => {
    let icon = set.icon;
    // (the brush with the stabilizer's delay and no cursor: the small round one, so the pointer's real place shows, as the original's)
    if (icon === "none" && (tool === "brush" || tool === "multibrush") && prefs.smoothing.type === "stabilizer" && prefs.smoothing.delay) icon = "circle";
    return cursorCss(icon, own);
  };
  /** The Move tool has nothing to move here: the forbidden cursor, as the original's (no selection to move, or no unlocked pixels). */
  const moveBlocked = (): boolean => {
    const p = painting;
    if (!p) return true;
    if (p.onSelection) return !p.selection;
    const f = p.find(p.active);
    return !f || (!ops.pixelNodes(p, [f.node]).length && !ops.placedNodes([f.node]).length);
  };
  const toolCursorNow = (): string => {
    if (FORBID_TOOLS.has(tool) && !activeEditable()) return "not-allowed";
    if (multi.picking) return crossCursor();
    if (freehand(tool)) {
      // (Colourize on a layer: the hand, a press makes its mask, as the original's)
      if (tool === "colorize" && painting?.find(painting.active)?.node.mask !== "colorize") return "pointer";
      return outlineCursor ?? brushCursor(pictureCursor("tool_freehand_cursor", [2, 2], "crosshair"));
    }
    if ((SELECT_TOOLS as readonly string[]).includes(tool)) return selectCursor(tool as SelectTool);
    switch (tool) {
      case "line":
      case "rectangle":
      case "polygon":
      case "polyline":
      case "gradient":
      case "fill":
        return paintPicture(tool);
      case "oval":
        return paintPicture("ellipse");
      // (the Bezier curve and Freehand path tools: the arrow, the eraser's while it erases, as the original's path and pencil tools)
      case "bezier":
      case "path":
        return erasing() ? pictureCursor("cursor-eraser", [2, 2]) : "default";
      case "enclose": {
        // (the enclosing method's own, as the original's subtools: the selection tools' pictures, or the brush's cursor)
        const m = prefs.enclose.method;
        if (m === "brush") return erasing() ? pictureCursor("cursor-eraser", [2, 2]) : cursorCss(String(host.setting("cursorShape") ?? "none") as CursorIcon, pictureCursor("tool_freehand_cursor", [2, 2], "crosshair"));
        const [name, hot] = SELECT_CURSOR[m === "rect" ? "rect" : m === "ellipse" ? "ellipse" : m === "path" ? "polygonal" : "lasso"];
        return pictureCursor(`tool_${name}_selection_${erasing() ? "enclose_eraser_" : ""}cursor` as CursorPicture, hot, "crosshair");
      }
      case "zoom": {
        // (Ctrl alone swaps it, a drag the way it zooms, as the original's)
        const onlyCtrl = (keysNow.ctrlKey || keysNow.metaKey) && !keysNow.shiftKey && !keysNow.altKey;
        const out = figure?.kind === "zoom" ? figure.out : (zoomMode === "out") !== onlyCtrl;
        return pictureCursor(out ? "zoom_out_cursor" : "zoom_in_cursor", [4, 4], out ? "zoom-out" : "zoom-in");
      }
      case "crop":
        return cropCursor();
      case "transform":
        return transformCursor();
      case "move":
        return moveBlocked() ? "not-allowed" : moveCursor();
      case "refImages":
        return refTool.cursor();
      case "measure":
        return crossCursor();
      case "smartPatch":
        return "none";
      case "assistant":
        return "default";
    }
    return "";
  };
  let cursorWas = "";
  /** The cursor over the painting: the view's while a key moves it, the colour sampler's while its keys are held, a guide's or a mirror
   *  line's under the pointer, else the tool's own (the brush's as set, the same for the mouse and the pen), as the original's. */
  const placeCursor = (): void => {
    const view = pan ? viewCursorCss(pan.mode, true) : spaceMode ? viewCursorCss(spaceMode, false) : tool === "pan" ? viewCursorCss("pan", false) : "";
    const sampler = sampling ? samplerCursor(sampling.from ?? prefs.sampler.from, !!sampling.second) : pickHeld ? samplerCursor(pickFrom, false) : "";
    const v = view || sampler || mirrorAxes.cursor() || guidesView.cursor() || toolCursorNow();
    if (v === cursorWas) return;
    cursorWas = v;
    surface.dataset["cursor"] = cursorName(v);
    if (v) surface.style.setProperty("--pt-cursor", v);
    else surface.style.removeProperty("--pt-cursor");
  };
  /** The brush outline at the pointer, as the original's: shown while the pen hovers, and while it paints if Show outline is on (always
   *  while Shift and a drag change the size); its tip's shape, a circle round it, or that circle with the pen's lean; at the size each
   *  dab paints while painting (Use effective outline size), else the brush's own. */
  function drawOutline(): void {
    outlineCursor = null;
    drawOutlineNow();
    placeCursor();
  }
  /** The outline as the pointer itself, while hovering: a small outline drawn once as the cursor's picture, which the system moves with
   *  the pointer, so a move draws nothing (the outline on its sheets made a frame at every move, about a fifth of a core while hovering,
   *  where the original's takes next to none). Null: drawn on the sheets. */
  let outlineCursor: string | null = null;
  const outlinePics = new Map<string, string>();
  const outlineIds = new WeakMap<object, number>();
  let outlineIdNext = 0;
  function drawOutlineNow(): void {
    const dpr = window.devicePixelRatio || 1;
    if (!outA.hidden) {
      for (const x of [oa, ob]) {
        x.setTransform(1, 0, 0, 1, 0, 0);
        x.clearRect(0, 0, outA.width, outA.height);
      }
      outA.hidden = outB.hidden = true;
    }
    // (a quick pick held or the keys for it down: the pipette alone, never the brush's outline)
    // (Enclose and fill's Brush method: its brush's circle, as the original's basic brush)
    const encloseBrush = tool === "enclose" && prefs.enclose.method === "brush";
    if (!cursor || pickHeld || sampling || !(OUTLINE_TOOLS.has(tool) || encloseBrush) || !painting || (tool === "colorize" && painting.find(painting.active)?.node.mask !== "colorize")) return;
    const set = cursorSet(), painting_ = !!live || !!encBrush, patch = tool === "smartPatch" || encloseBrush;
    // (Smart patch always shows its circle, the brush's size across, as the original's)
    if (!patch && !sizing && (set.shape === "none" || (painting_ && !set.whilePainting))) return;
    // (a stroke waiting its turn: its preview's dab)
    const ls = live?.s ?? live?.pre;
    const b = brush(), full = sizeOf(b), size = painting_ && set.effective && !sizing && ls ? full * ls.lastScale : full;
    const turn = painting_ && !sizing && ls ? ls.lastTurn : -(((b.tip.type === "auto" ? b.tip.angle : 0) + (angleOf(b) * Math.PI) / 180));
    const edge = tipEdge(b.tip, size, pose.zoom >= 2);
    let path = edge.path;
    if (patch) {
      path = new Path2D();
      path.ellipse(0, 0, full / 2, full / 2, 0, 0, Math.PI * 2);
    } else if (set.shape === "circle" || set.shape === "tilt") {
      // (the circle round the tip's own box: its bounding ellipse)
      path = new Path2D();
      path.ellipse(0, 0, edge.w / 2, edge.h / 2, 0, 0, Math.PI * 2);
    }
    const m = matrix(), at = m.inverse().transformPoint(new DOMPoint(cursor.x, cursor.y));
    const toView = new DOMMatrix().multiply(m).translate(at.x, at.y).rotate((turn * 180) / Math.PI);
    const shown = new Path2D();
    const across = (edge.w + edge.h) * pose.zoom, r = stage.getBoundingClientRect();
    if (across < 1) shown.ellipse(cursor.x, cursor.y, 0.5, 0.5, 0, 0, Math.PI * 2); // (smaller than a screen pixel: a dot of one)
    else shown.addPath(path, toView);
    if (set.shape === "tilt" && !patch) shown.addPath(tiltMark(cursorTilt[0], cursorTilt[1], edge.w), new DOMMatrix().multiply(m).translate(at.x, at.y));
    if (across > r.width + r.height) {
      // (bigger than the view, where its edge may not show: a cross at its middle)
      shown.moveTo(cursor.x, cursor.y - 7);
      shown.lineTo(cursor.x, cursor.y + 7);
      shown.moveTo(cursor.x - 7, cursor.y);
      shown.lineTo(cursor.x + 7, cursor.y);
    }
    // (its sheets where it is, in the view's pixels: round the tip's widest reach (and the lean's mark), a pixel more for the line, inside
    // the view)
    const W = Math.max(1, Math.round(r.width * dpr)), H = Math.max(1, Math.round(r.height * dpr));
    const reach = (Math.max(Math.hypot(edge.w, edge.h) / 2, set.shape === "tilt" && !patch ? Math.max(edge.w * 0.5, 50) : 0, full / 2) * pose.zoom + 9) * dpr;
    const hex = /^#[0-9a-f]{6}$/i.test(set.colour) ? set.colour : "#000000";
    const light = 0.2126 * parseInt(hex.slice(1, 3), 16) + 0.7152 * parseInt(hex.slice(3, 5), 16) + 0.0722 * parseInt(hex.slice(5, 7), 16) > 140;
    const lines = [[light ? "rgba(0,0,0,0.75)" : "rgba(255,255,255,0.85)", 3], [set.colour, 1]] as const;
    // (hovering with no cursor icon of its own, an outline that fits the system's cursor (128 px at most), its lean not shown: the cursor's
    // picture, made once for this brush, size, turn and view)
    const side = 2 * Math.ceil(reach / dpr) + 2;
    // (over a layer it cannot paint on, the forbidden cursor shows and the outline stays on its sheets)
    if (freehand(tool) && !painting_ && !sizing && set.shape !== "tilt" && set.icon === "none" && side * dpr <= 128 && across <= r.width + r.height && (tool === "colorize" || activeEditable()) && brushCursor("none", set) === "none") {
      let id = outlineIds.get(edge);
      if (id === undefined) outlineIds.set(edge, (id = ++outlineIdNext));
      const key = JSON.stringify([id, patch ? full : 0, set.shape, set.colour, turn, pose.zoom, pose.angle, pose.mirror, dpr]);
      let css = outlinePics.get(key);
      if (!css) {
        const c = document.createElement("canvas"), hot = side / 2;
        c.width = c.height = Math.round(side * dpr);
        const x = c.getContext("2d")!;
        // (drawn round its middle, not where the pointer is: the same picture wherever it is made, to the last pixel)
        const pic = new Path2D();
        if (across < 1) pic.ellipse(hot, hot, 0.5, 0.5, 0, 0, Math.PI * 2);
        else pic.addPath(path, new DOMMatrix().translate(hot, hot).multiply(new DOMMatrix([m.a, m.b, m.c, m.d, 0, 0])).rotate((turn * 180) / Math.PI));
        x.setTransform(dpr, 0, 0, dpr, 0, 0);
        for (const [colour, width] of lines) {
          x.lineWidth = width;
          x.lineJoin = "round";
          x.strokeStyle = colour;
          x.stroke(pic);
        }
        const url = c.toDataURL("image/png");
        css = dpr === 1 ? `url("${url}") ${hot} ${hot}, crosshair` : `image-set(url("${url}") ${dpr}x) ${hot} ${hot}, crosshair`;
        if (outlinePics.size > 16) outlinePics.delete(outlinePics.keys().next().value!);
        outlinePics.set(key, css);
      }
      outlineCursor = css;
      return;
    }
    const x0 = clamp(Math.floor(cursor.x * dpr - reach), 0, W), y0 = clamp(Math.floor(cursor.y * dpr - reach), 0, H);
    const x1 = clamp(Math.ceil(cursor.x * dpr + reach), 0, W), y1 = clamp(Math.ceil(cursor.y * dpr + reach), 0, H);
    if (x1 <= x0 || y1 <= y0) return;
    // (made bigger only, in steps, or smaller once far too big: never made again at every move)
    const grow = (have: number, need: number): number => (have < need || have > 4 * need + 256 ? Math.ceil(need / 64) * 64 : have);
    const cw = grow(outA.width, x1 - x0), ch = grow(outA.height, y1 - y0);
    for (const c of [outA, outB]) {
      if (c.width !== cw || c.height !== ch) {
        c.width = cw;
        c.height = ch;
        c.style.width = `${cw / dpr}px`;
        c.style.height = `${ch / dpr}px`;
      }
      c.style.transform = `translate(${x0 / dpr}px, ${y0 / dpr}px)`;
      c.hidden = false;
    }
    // (a plain outline: the line in its colour over a wider edge in the colour that stands out from it (dark or light), so it shows on
    // any painting. No blending with the painting under it: blended, every move of the pointer made the view composite again, about a
    // quarter of a core while hovering)
    for (const [x, [colour, width]] of [[oa, lines[0]], [ob, lines[1]]] as const) {
      x.setTransform(dpr, 0, 0, dpr, -x0, -y0);
      x.lineWidth = width;
      x.lineJoin = "round";
      x.strokeStyle = colour;
      x.stroke(shown);
    }
  }
  // ---- the checkerboard under see-through paint and the colour around the painting, as Settings › Painting › Display sets them (the
  // original's); one look for both views (checkLook, src/painting/gl-view.ts)
  const unitRgb = (hex: unknown, def: string): [number, number, number] => {
    const h = typeof hex === "string" && /^#[0-9a-f]{6}$/i.test(hex) ? hex : def;
    return [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255) as [number, number, number];
  };
  const displayLook = (): void => {
    Object.assign(checkLook, {
      size: Number(host.setting("checkerSize")) || 32,
      c1: unitRgb(host.setting("checkerColour1"), "#dcdcdc"),
      c2: unitRgb(host.setting("checkerColour2"), "#ffffff"),
      scroll: host.setting("checkerScroll") === true,
    });
    const border = host.setting("borderColour");
    stage.style.background = typeof border === "string" && /^#[0-9a-f]{6}$/i.test(border) ? border : "";
    checks = null;
  };
  let checks: { pattern: CanvasPattern; size: number } | null = null;
  function drawChecks(p: Painting): void {
    const L = checkLook, n = Math.max(1, Math.round(L.size * (window.devicePixelRatio || 1)));
    if (!checks || checks.size !== n) {
      const c = makeCanvas(2 * n, 2 * n), x = ctxOf(c), css = (q: readonly number[]): string => `rgb(${q.map((v) => Math.round(v * 255)).join(",")})`;
      x.fillStyle = css(L.c2);
      x.fillRect(0, 0, 2 * n, 2 * n);
      x.fillStyle = css(L.c1);
      x.fillRect(0, 0, n, n);
      x.fillRect(n, n, n, n);
      const pattern = sx.createPattern(c, "repeat");
      if (!pattern) return;
      checks = { pattern, size: n };
    }
    // (its squares in screen px: from the view's corner, or the painting's when they scroll with it)
    const t = sx.getTransform();
    checks.pattern.setTransform(t.inverse().translate(L.scroll ? t.e : 0, L.scroll ? t.f : 0));
    sx.fillStyle = checks.pattern;
    sx.fillRect(0, 0, p.width, p.height);
  }
  displayLook();
  function tracePath(s: { kind: Tool; pts: Array<[number, number]> }): void {
    const sx = ox;
    sx.beginPath();
    const a = s.pts[0]!;
    sx.moveTo(a[0], a[1]);
    for (const q of s.pts) sx.lineTo(q[0], q[1]);
    sx.closePath();
  }
  let fitted = false;
  /** A tool's short message over the painting, as the original's floating messages (Show on-canvas popup messages turns them off). */
  function flash(t: string): void {
    if (host.setting("canvasMessages") !== false) host.say(t);
  }
  function fit(how: "page" | "width" | "height" = "page"): void {
    const p = painting;
    if (!p) return;
    const r = stage.getBoundingClientRect();
    if (r.width < 8 || r.height < 8) return; // (not on the screen yet: fitted when it is)
    fitted = true;
    // (the panels are docked beside the stage, not over it: the painting is fitted to the stage)
    const left = r.left, right = r.right;
    // (Zoom Margin Size, as the original's: the room on each side)
    const m = 2 * Math.max(0, Number(host.setting("zoomMargin") ?? 24));
    const kw = (right - left - m) / p.width, kh = (r.height - m) / p.height;
    const k = how === "width" ? kw : how === "height" ? kh : Math.min(kw, kh);
    pose = { ...pose, cx: p.width / 2, cy: p.height / 2, zoom: clamp(Number.isFinite(k) && k > 0 ? k : 1, 0.02, 32) };
    const d = (left + right) / 2 - (r.left + r.width / 2);
    if (Math.abs(d) > 1) [pose.cx, pose.cy] = toPainting(r.left + stageMid(r)[0] - d, r.top + stageMid(r)[1]);
    redraw();
  }
  /** How far the view zooms, as the original's: out until the painting's shorter side is 100 px (10 % at least), in to 9000 %. */
  const zoomLimits = (): [number, number] => [Math.min(100 / Math.max(1, Math.min(painting?.width ?? 1000, painting?.height ?? 1000)), 0.1), 90];
  const zoomAt = (k: number, clientX?: number, clientY?: number): void => {
    const r = stage.getBoundingClientRect();
    const cx = clientX ?? r.left + stageMid(r)[0], cy = clientY ?? r.top + stageMid(r)[1];
    const [bx, by] = toPainting(cx, cy), [lo, hi] = zoomLimits();
    pose.zoom = clamp(pose.zoom * k, lo, hi);
    const [ax, ay] = toPainting(cx, cy);
    pose.cx += bx - ax;
    pose.cy += by - ay;
    redraw();
  };
  /** A level of the original's zoom levels in (1) or out (-1), at a point of the screen (the view's middle when none). */
  /** How far a drag to zoom went: up, or right with Zoom drag across in Settings (as the original's). */
  const zoomDrag = (e: PointerEvent): number => (host.setting("zoomHorizontal") === true ? e.clientX - pan!.x : pan!.y - e.clientY);
  const zoomStep = (dir: 1 | -1, at?: { x: number; y: number }): void => {
    const [lo, hi] = zoomLimits(), levels = zoomLevels(lo, hi, Number(host.setting("zoomSteps")) || 2), z = dir > 0 ? nextZoom(pose.zoom, levels) : prevZoom(pose.zoom, levels);
    if (Math.abs(z - pose.zoom) < 1e-9) return;
    zoomAt(z / pose.zoom, at?.x, at?.y);
  };
  new ResizeObserver(() => (fitted ? redraw() : fit())).observe(stage);
  // view-state: (the marching ants march while there is a selection, as long as nothing is being drawn)
  window.setInterval(() => shown && painting?.selection && !live && redrawOver(), 125);

  // ---- painting with the pen
  /** (begin: where the stroke began, unsnapped, as the assistants snap from it) */
  type Live = { /** the stroke in full (null: begun while one before still paints, until that one is kept) */ s: StrokeSession | null; style: StrokeStyle; /** its quick preview, on the small copy (null: none) */ pre: StrokeSession | null; /** every point given, for a preview begun late */ fed: StrokePoint[]; /** where its preview shows, in the painting's px */ preBox: Box | null; /** its preview's stroke ended (the pen lifted) */ preEnded: boolean; smooth: Smoother; ticker: number; airTimer: number; hands: Hand[] | undefined; dyna: Dyna | null; token: string; pointer: number; last: StrokePoint; begin: Pt; queue: StrokePoint[]; /** when each waiting point came */ came: number[]; /** when the point being laid came */ layingCame: number; /** its points laid in full so far */ laid: number; /** when its preview began, when its dabs were last laid, and the ms they took */ preAt?: number; preLast?: number; preMs?: number; /** pixels shown a ms, measured */ showRate: number; frame: number };
  let live: Live | null = null;
  /**
   * The pen's points wait in the stroke's queue, painted once a frame for at most this long, a dab at a time, then shown once: however
   * big the brush and however slow its dabs, the view keeps drawing and the pen keeps being read (the paint catches up; what it paints is
   * the same, dab for dab). Behind the pen, a frame paints longer, up to `PAINT_MOST` (half as long as the oldest point has waited), so
   * the paint catches up at 30 frames a second rather than trailing further at 60: 8 ms a frame alone left a brush whose dabs took
   * longer than that ever further behind the pen, finishing seconds after it lifted.
   */
  const PAINT_MS = 8;
  const PAINT_MOST = 22;
  /** The time of a frame for showing what was painted (more behind the pen, up to `SHOW_MOST`), and the fewest pixels shown at a frame
   *  (how many showing makes a ms is measured). */
  const SHOW_MS = 6;
  const SHOW_MOST = 10;
  const SHOW_LEAST = 64 * 64;
  /** The stroke lifted, painting what waited of it after the pen went up (null: none). */
  let finishing: Live | null = null;
  /**
   * A stroke's next part of painting as soon as the app is free (a message to itself, `l.frame` below 0), not at the next frame: the
   * browser still draws and reads the pen between parts. For a stroke shown by its preview, out of sight: a frame's part at a time, a
   * brush whose dab took longer than the part laid one dab a frame, its pen-up wait as long as its dabs times a frame (Wet Smear 1000
   * px: 376 s where painting it at once took 190 s).
   */
  const soonPort = new MessageChannel(), soonTasks = new Map<number, () => void>();
  let soonId = 0;
  soonPort.port1.onmessage = (e: MessageEvent<number>): void => {
    const f = soonTasks.get(e.data);
    if (f) (soonTasks.delete(e.data), f());
  };
  const paintSoon = (f: () => void): number => {
    soonTasks.set(++soonId, f);
    soonPort.port2.postMessage(soonId);
    return -soonId;
  };
  /** A stroke's next part of painting (a frame or a task) called off. */
  const cancelPaint = (l: Live): void => {
    if (l.frame > 0) cancelAnimationFrame(l.frame);
    else if (l.frame < 0) soonTasks.delete(-l.frame);
    l.frame = 0;
  };
  /** The pen's points to the live stroke's queue, painted at the next frame. */
  function feed(l: Live, pts: readonly StrokePoint[]): void {
    if (!pts.length) return;
    enqueue(l, pts);
    for (const q of pts) l.fed.push(q);
    if (l.pre) preview(l, pts);
    if (l.s && !l.frame) l.frame = requestAnimationFrame(() => paintQueue(l));
  }
  /**
   * The quick preview of a big brush (as the original's Instant Preview): when the stroke falls behind the pen, it is painted at once on a
   * copy of the painting a half, a quarter or an eighth its size, a dab there as quick as the pen, and shown over the picture; the stroke
   * in full goes on behind it and replaces it once it is all painted. Strokes begun meanwhile are previewed there too, in turn.
   */
  let pv: { p: Painting; k: number; /** the scale asked for (`k` is smaller when the painting's copy would take too much) */ want: number; /** made finer than the brush's own scale (`previewScaleNow`) */ fine: boolean; changed: Box | null; frame: number; ready: boolean; /** its picture made (`ready`) */ done?: Promise<void>; stale?: boolean } | null = null;
  /** Commands given while strokes still paint, each run once the stroke before it is kept (`after`), before the strokes begun after it. */
  const afterStrokes: Array<{ after: Live; run: () => void }> = [];
  let runningAfter = false;
  /**
   * Clear on the whole layer given while strokes still paint there: they stop at once and are kept as steps made later (`changeLater`),
   * painted from their points only if an undo goes back past the Clear; the Clear is done at once. Finishing them first held the app,
   * then dropped its frames for seconds, for paint nobody sees. False: it waits its turn (a selection, another layer, a pen still down).
   */
  function clearAtOnce(id: string): boolean {
    const p = painting;
    if (!p || id !== p.active || p.selectionAlpha() || live || afterStrokes.length) return false;
    const list = turns.splice(0);
    finishing = null;
    let box: Box | null = null;
    for (const l of list) {
      cancelPaint(l);
      l.s?.cancel();
      if (l.preBox) box = unite(box, l.preBox);
      dropPreview(l);
    }
    // (the small copy holds their previews, never kept in full: made again)
    dropCopy();
    if (box) p.recompose(box);
    for (const l of list) {
      const pts = l.fed.slice(), style = l.style;
      p.changeLater("Stroke", () => {
        const was = p.active;
        p.active = id;
        try {
          const s = p.begin(style);
          if (typeof s !== "string") (s.add(pts), s.end());
        } finally {
          p.active = was;
        }
      }, 1);
    }
    return true;
  }
  function runAfter(l: Live): void {
    for (let i = 0; i < afterStrokes.length; ) {
      const c = afterStrokes[i]!;
      if (c.after !== l) {
        i++;
        continue;
      }
      afterStrokes.splice(i, 1);
      runningAfter = true;
      try {
        c.run();
      } finally {
        runningAfter = false;
      }
    }
  }
  /** The strokes kept in turn: the one being painted in full first (`finishing` or `live`), then those begun while it paints. */
  const turns: Live[] = [];
  /** A brush big enough for a preview, and its scale (none under 48 px: small brushes keep up). */
  const previewScale = (size: number): number => (prefs.instantPreview === false || size < 48 ? 0 : size > 1280 ? 1 / 8 : size > 320 ? 1 / 4 : 1 / 2);
  /**
   * The small copy's scale for a brush in the view as it is: the brush's own, or twice as fine where the view shows the painting finer
   * than that (up to half the painting's size): its preview then as sharp as the view, begun at once (`paintQueue`). Not for a brush
   * whose previews that fine were seen too slow to keep up at this size or smaller (`slowFine`): its dabs cost too much there.
   */
  const previewScaleNow = (size: number, id: string): number => {
    const k = previewScale(size);
    return k && k < 1 / 2 && k < pose.zoom * (window.devicePixelRatio || 1) && size <= (fastFine.get(id) ?? 0) && size < (slowFine.get(id) ?? Infinity) ? 2 * k : k;
  };
  /**
   * By brush, the biggest size whose preview was seen cheap enough for a copy twice as fine (four times its pixels: its dabs' time four
   * times as long, within `PREVIEW_SHARE` of its stroke's time). Until then the brush's own scale: a brush whose dabs are slow (a wet
   * smear at 1000 px) on a copy made finer at once spent each pen move's time on its preview, the pen and the view stopped.
   */
  const fastFine = new Map<string, number>();
  /** By brush, the smallest size whose preview on a copy made finer took more than `PREVIEW_SHARE` of its stroke's time. */
  const slowFine = new Map<string, number>();
  /** The share of a stroke's time its preview's dabs may take (more: it cannot keep up with the pen and the rest of the app). */
  const PREVIEW_SHARE = 0.4;
  const PREVIEW_AFTER_MS = 120;
  const scaledPts = (pts: readonly StrokePoint[], k: number): StrokePoint[] => pts.map((q) => {
    const c = [...q] as unknown as number[];
    c[0] = c[0]! * k;
    c[1] = c[1]! * k;
    return c as unknown as StrokePoint;
  });
  /** A stroke's style for its preview on a copy `k` times the painting's size: all it measures in pixels made as small (`scale`). */
  const previewStyle = (style: StrokeStyle, k: number): StrokeStyle => {
    const t = style.brush.texture;
    const brush = t ? { ...style.brush, texture: { ...t, scale: t.scale * k, offset: [t.offset[0] * k, t.offset[1] * k] as const } } : style.brush;
    return { ...style, brush, size: style.size * k, zoom: (style.zoom ?? 1) / k, scale: k };
  };
  /** The stroke's preview begun (its points so far painted there at once), where it can have one. */
  function startPreview(l: Live): void {
    const p = painting;
    // (every stroke waiting its turn is shown by the preview too, or none is: the preview's picture is the small copy, so a stroke painted
    // in full but missing there was covered by the copy's older picture wherever another stroke's preview showed)
    const cannot = (t: Live): boolean => !!t.style.hands?.length || !!t.style.clone;
    if (l.pre || !p || cannot(l) || turns.some(cannot) || p.onSelection) return;
    // (a copy no longer the painting as it is and not in use: let go; never made while a stroke paints, as it would hold the stroke's first
    // dabs: it is made before the pen goes down, `copyBefore`)
    if (pv && (pv.stale || !p.follows(pv.p))) dropCopy();
    if (!pv?.ready) return;
    // (in the order they were drawn, so they lie over each other there as they will in full)
    for (const t of turns) if (!t.pre) beginPreview(t);
    if (!l.pre) beginPreview(l);
  }
  /** A stroke's preview begun on the small copy, its points so far painted there; one whose pen is already up ended there too. */
  function beginPreview(l: Live): void {
    const v = pv;
    if (!v) return;
    const pre = v.p.begin(previewStyle(l.style, v.k));
    if (typeof pre === "string") return;
    pre.holdShow = true;
    l.pre = pre;
    previewsMade++;
    if (l === live) previewLate = l.laid;
    l.preAt = performance.now();
    l.preMs = 0;
    preview(l, l.fed);
    if (l !== live) {
      v.p.change("Preview", () => void pre.end(), 1);
      l.preEnded = true;
    }
  }
  /** The small copy let go (marked to be, while another stroke's preview is still on it). */
  function dropCopy(): void {
    if (!pv) return;
    if (turns.some((t) => t.pre)) return void (pv.stale = true);
    if (pv.frame) cancelAnimationFrame(pv.frame);
    pv.p.dispose();
    pv = null;
  }
  /**
   * The small copy made ready before the pen goes down (the pen over the painting with a big brush, then at the latest as it goes down):
   * kept the same as the painting from stroke to stroke (`Painting.follows`), each stroke's preview begins with its first dabs. Made again
   * at each stroke, as it was, every big brush's stroke began late by as long as the copy took.
   */
  function copyBefore(): void {
    const p = painting, tk = toolCopyScale();
    // (never let go while a tool's preview is shown from it)
    // (nor begun while Move or a Transform handle is dragged: that drag's preview was settled as the pen went down, and a copy begun then
    // (the look at the painting asked while the pen was over it, done at once when the app stayed busy) stopped the drag's first frame
    // for as long as it took, the longest stall of a move)
    if (!p || live || turns.length || p.onSelection || moving || tfDragged() || tf?.small || (tk === null && brush().kind === "clone")) return;
    const k = tk ?? previewScaleNow(sizeOf(brush()), brush().id);
    if (pv && !pv.stale && p.follows(pv.p) && (pv.want === k || !k)) return;
    dropCopy();
    if (!k) return;
    // (its picture made while the app is free, a band at a time: until it is, a stroke goes on without a preview, as a small brush's
    // does; a big file's copy made at once stopped the app for as long as its picture took)
    const made = p.previewCopyLater(k);
    const copy = made.copy, v = { p: copy, k: made.k, want: k, fine: k > previewScale(sizeOf(brush())), changed: null as Box | null, frame: 0, ready: false };
    pv = v;
    copiesMade++;
    // (only what previews paint there is shown over the picture: the copy following the painting while no stroke is previewed shows
    // nothing, as the picture already is what it was brought to)
    copy.onChange = (b) => void (turns.some((t) => t.pre) && (v.changed = b ? (v.changed ? unite(v.changed, b) : b) : { x0: 0, y0: 0, x1: copy.width, y1: copy.height }));
    (v as NonNullable<typeof pv>).done = made.ready.then(() => void (v.ready = true));
  }
  // ---- quick previews of the tools that move, bend or filter pixels (Move, Transform, the Filter window), as the original's Instant Preview:
  // shown from the brushes' small copy while dragged or changed, the result in full after (the same pixels as with no preview)
  /** The view's level of detail, as the original's (`KisLodTransform::scaleToLod`): 0 at 100 % or closer, one more at each halving, 4 at most. */
  const viewLod = (): number => Math.min(4, Math.max(0, Math.floor(Math.log2(1 / Math.max(1e-9, pose.zoom * (window.devicePixelRatio || 1))))));
  /**
   * The scale of the small copy a tool's preview is shown from (1: none), as the original's: Move at the view's level while Instant Preview
   * is on; the Filter window at the view's level, on by itself; the Transform tool on by itself, at least at the level that brings the
   * painting's long side to 2000 px (`calculatePreferredLevelOfDetail`).
   */
  function toolScale(kind: "move" | "transform" | "filter"): number {
    const p = painting;
    if (!p || (kind === "move" && !prefs.instantPreview)) return 1;
    const lod = kind === "transform" ? Math.max(viewLod(), Math.ceil(Math.log2(Math.max(p.width, p.height) / 2000))) : viewLod();
    return 2 ** -Math.min(4, Math.max(0, lod));
  }
  /** The scale a small copy is made at for the tool chosen (0: none), or null for the brushes' own. */
  let toolWant: number | null = null;
  /** How many tool previews were shown from the small copy since the painting view opened (the tests read it). */
  let toolShown = 0;
  function toolCopyScale(): number | null {
    if (toolWant !== null) return toolWant;
    if (tool !== "move" && tool !== "transform") return null;
    const k = toolScale(tool);
    return k < 1 ? k : 0;
  }
  /**
   * The small copy asked at scale `k` for a tool's preview (the brushes' own, shared), its selection the painting's, and its own scale (`k`
   * or smaller, for a painting whose copy would take too much): when it is ready and is the painting as it is now, else null (then made while the app is free, `again` called once it is ready).
   */
  function toolCopy(k: number, again?: () => void): { c: Painting; k: number } | null {
    const p = painting;
    if (!p || k >= 1 || live || turns.length || p.onSelection) return null;
    const v = pv;
    if (v && v.ready && !v.stale && v.want === k && p.follows(v.p)) {
      // (the copy follows the layers' pixels, not the selection: made small from the painting's)
      const c = v.p;
      if (smallSel.get(c) !== p.selection) {
        smallSel.set(c, p.selection);
        if (p.selection) {
          const s = makeCanvas(c.width, c.height);
          ctxOf(s).drawImage(p.selection, 0, 0, c.width, c.height);
          c.selection = s;
        } else c.selection = null;
      }
      return { c, k: v.k };
    }
    if (again) {
      toolWant = k;
      try {
        copyBefore();
      } finally {
        toolWant = null;
      }
      void pv?.done?.then(() => pv?.want === k && again());
    }
    return null;
  }
  /** A Transform handle (of any mode) is dragged now. */
  const tfDragged = (): boolean => !!(tf && (tf.drag || tf.pdrag || tf.wdrag || tf.ldrag || tf.mdrag));
  /** The painting's selection each small copy's was last made from. */
  const smallSel = new WeakMap<Painting, Canvas | null>();
  let copySoon = 0;
  /** `copyBefore` once the app is free (the pen moving over the painting). */
  let copyLooked = { at: -Infinity, key: "" };
  function copyWhenFree(): void {
    // (looked at once a second at most while the pen moves over the painting and nothing it is made for changed (the painting, the brush,
    // its size): the stroke's sheets are let go 3 s after the last look; looked at after every move, it was work at every move)
    const key = `${painting?.strokes ?? ""}|${brush().id}|${sizeOf(brush())}|${tool}`;
    if (copySoon || (key === copyLooked.key && performance.now() - copyLooked.at < 1000)) return;
    copyLooked = { at: performance.now(), key };
    const idle = (globalThis as { requestIdleCallback?: (f: () => void, o?: { timeout: number }) => number }).requestIdleCallback;
    // (and the stroke's two sheets kept while the pen is over the painting: let go after a rest and made again as the pen went down, every
    // stroke after a rest began late)
    // (only the brushes' strokes paint on those sheets: Move and Transform never take them)
    const run = (): void => void ((copySoon = 0), copyBefore(), !live && !turns.length && freehand(tool) && painting?.scratch());
    copySoon = idle ? idle(run, { timeout: 500 }) : (setTimeout(run, 50) as unknown as number);
  }
  /** Points painted on the preview, shown at the next frame. */
  function preview(l: Live, pts: readonly StrokePoint[]): void {
    const v = pv;
    if (!v || !l.pre) return;
    const t0 = performance.now();
    l.pre.add(scaledPts(pts, v.k));
    l.preLast = performance.now();
    l.preMs = (l.preMs ?? 0) + l.preLast - t0;
    if (!v.frame) v.frame = requestAnimationFrame(showPreview);
  }
  let showingPreview = false;
  /** Previews begun since the painting opened, and small copies made for them (the tests read them). */
  let previewsMade = 0;
  let copiesMade = 0;
  /** The points the pen's stroke had laid in full when its preview began (the last one begun: 0, from its first point). */
  let previewLate = 0;
  /** What the previews painted since the last frame, shown over the picture. */
  function showPreview(): void {
    const v = pv, p = painting;
    if (!v || !p) return;
    v.frame = 0;
    for (const l of turns) if (l.pre && !l.preEnded) l.pre.present();
    const c = v.changed;
    v.changed = null;
    if (!c || !turns.some((t) => t.pre)) return;
    const box = { x0: c.x0 / v.k, y0: c.y0 / v.k, x1: c.x1 / v.k, y1: c.y1 / v.k };
    showingPreview = true;
    try {
      // (kept as shown, a little wider than what changed for its smoothing: all of it is made again when the stroke shows in full)
      const shown = p.showSmall(v.p.comp, box, v.k);
      if (shown) for (const l of turns) if (l.pre) l.preBox = unite(l.preBox, shown);
    } finally {
      showingPreview = false;
    }
  }
  /** The picture made again in a box (a stroke shown in full, anything else): the previews still waiting there shown over it again. */
  function keepPreviews(box: Box | null): void {
    const v = pv, p = painting;
    if (!v || !p || showingPreview) return;
    showingPreview = true;
    try {
      for (const l of turns) {
        if (!l.pre || !l.preBox) continue;
        const b = box ? { x0: Math.max(box.x0, l.preBox.x0), y0: Math.max(box.y0, l.preBox.y0), x1: Math.min(box.x1, l.preBox.x1), y1: Math.min(box.y1, l.preBox.y1) } : l.preBox;
        // (what it shows reaches a little past the box, for its smoothing: kept as its own, to be drawn again when it shows in full)
        const shown = b.x1 > b.x0 && b.y1 > b.y0 ? p.showSmall(v.p.comp, b, v.k) : null;
        if (shown) l.preBox = unite(l.preBox, shown);
      }
    } finally {
      showingPreview = false;
    }
  }
  /** The preview of a stroke shown in full let go (the small copy is kept: it follows the painting). */
  function dropPreview(l: Live): void {
    // (a preview on a copy made finer that took too much of its stroke's time: that brush's next copies at its own scale)
    // (its time from its preview's beginning to its last dabs there: the pen's, not the stroke in full's catching up after)
    const took = l.preAt === undefined || l.preLast === undefined ? 0 : l.preLast - l.preAt, share = (globalThis as { __paintingPreviewShare?: number }).__paintingPreviewShare ?? PREVIEW_SHARE;
    const id = l.style.brush.id, cost = (l.preMs ?? 0) * (pv?.fine ? 1 : 4);
    if (l.pre && pv && took > 100) {
      if (cost <= share * took) fastFine.set(id, Math.max(l.style.size, fastFine.get(id) ?? 0));
      else if (pv.fine) slowFine.set(id, Math.min(l.style.size, slowFine.get(id) ?? Infinity));
    }
    delete l.preAt;
    delete l.preLast;
    l.pre = null;
    l.preBox = null;
    // (the last one: what it painted there and was not shown yet is never shown, no stroke's box holding it to be drawn again)
    if (pv && !turns.some((t) => t.pre)) {
      if (pv.frame) cancelAnimationFrame(pv.frame);
      pv.frame = 0;
      pv.changed = null;
    }
  }
  function enqueue(l: Live, pts: readonly StrokePoint[]): void {
    const now = performance.now();
    l.queue.push(...pts);
    for (let i = 0; i < pts.length; i++) l.came.push(now);
  }
  /** Paint the queue's points in turn for at most `PAINT_MS`, longer behind the pen (all of them with `all`), then show what changed. */
  function paintQueue(l: Live, all = false): void {
    cancelPaint(l);
    if (!l.s) return;
    const t0 = performance.now(), came = l.s.busy ? l.layingCame : l.came[0], waited = came === undefined ? 0 : t0 - came;
    // (behind the pen: the preview shows it at once; while the pen draws, the stroke in full keeps to a short part of each frame)
    // (at once when the copy is ready and as sharp as the view shows the painting: it then looks as the stroke in full; else only once
    // behind the pen. Begun only once behind, every big brush's stroke began late by that wait)
    const after = (globalThis as { __paintingPreviewAfterMs?: number }).__paintingPreviewAfterMs ?? (pv?.ready && pv.k >= pose.zoom * (window.devicePixelRatio || 1) ? 0 : PREVIEW_AFTER_MS);
    if (!l.pre && waited >= after) startPreview(l);
    // (with a preview showing it, the stroke in full is out of sight: a short part of each frame always, the view kept smooth; it has
    // no one waiting on it but a command, which waits its turn)
    const paintMs = l.pre ? PAINT_MS : clamp(waited / 2, PAINT_MS, PAINT_MOST), showMs = clamp((paintMs * SHOW_MOST) / PAINT_MOST, SHOW_MS, SHOW_MOST);
    const stop = all ? undefined : (): boolean => performance.now() - t0 >= paintMs;
    // (the dabs of points already given first, then the next points, each laid a dab at a time while the frame's time lasts)
    l.s.resume(stop);
    let n = 0;
    while (!l.s.busy && n < l.queue.length && !stop?.()) l.s.add(l.queue.slice(n, ++n), stop);
    if (n) (l.layingCame = l.came[n - 1]!), (l.laid += n);
    l.queue.splice(0, n);
    l.came.splice(0, n);
    // (shown in what is left of the frame's time: as many pixels as showing has been seen to make in it, the rest at the next frames;
    // a big brush's box no longer takes a frame or more to show at each step)
    // (with a preview, the stroke in full is shown only once it is all painted)
    // (all painted, lifted, no preview, under a filter layer reading all: the rest shown at once, not at its next turn to draw all again)
    const last = !l.pre && finishing === l && !l.queue.length && !l.s.busy && l.s.drawsAll;
    const s0 = performance.now(), px = all || last ? l.s.present() : l.pre ? 0 : l.s.present(Math.max(SHOW_LEAST, l.showRate * showMs));
    const took = performance.now() - s0;
    if (px > SHOW_LEAST && took > 0.5) l.showRate = 0.7 * l.showRate + 0.3 * (px / took);
    if ((l.queue.length || l.s.busy || (l.s.unseen && !l.pre)) && (live === l || finishing === l)) l.frame = l.pre ? paintSoon(() => paintQueue(l)) : requestAnimationFrame(() => paintQueue(l));
    else if (finishing === l) keepStroke(l);
  }
  /** The stroke just lifted, painted already, until its command keeps it (commands run a moment later). */
  let lifted: { s: StrokeSession; token: string } | null = null;
  let strokeCount = 0;
  let penSeen = 0;
  /** A pen has sent a pressure above 0 since the painting opened: until then its 0 is no reading, as a pen pressed on a system that
   *  passes no pressure to the browser sends (it painted nothing then); full pressure, as a mouse's. */
  let penPressure = false;
  const pressureOf = (e: PointerEvent): number => {
    if (e.pointerType !== "pen" || prefs.usePressure === false) return 1;
    if (e.pressure > 0) penPressure = true;
    return penPressure ? clamp(e.pressure, 0, 1) : 1;
  };
  const curveNow = (): Curve => CURVES[String(host.setting("curvePreset") ?? "linear")] ?? prefs.curve;
  /** The gradient in use with the colours of the moment, for a brush whose colour comes from it. */
  const brushGradient = (b: Brush): Gradient | null => {
    // (a brush whose colours come from the current gradient, or a pixel brush's texture in Gradient Map mode)
    if (b.colourSource !== "gradient" && !(b.kind === "paint" && b.texture?.mode === "gradient")) return null;
    const g = gradientNow();
    return g ? gradientBaked(g) : null;
  };
  const styleNow = (): Parameters<Painting["begin"]>[0] => ({ brush: brush(), size: sizeOf(brush()), opacity: opacityOf(brush()), colour: prefs.colour, second: prefs.second, pattern: prefs.pattern, gradient: brushGradient(brush()), erase: eraser, curve: curveNow(), blend: strokeBlendOf(brush()), angle: angleOf(brush()), zoom: pose.zoom, view: pose.angle });
  /** What a pen says besides its place and pressure: ms since the stroke began, its tilt, twist and wheel (a mouse: the time alone). */
  let strokeT0 = 0;
  const penRest = (e: PointerEvent): number[] => {
    const t = Math.max(0, Math.round(e.timeStamp - strokeT0));
    return e.pointerType === "pen" ? [t, e.tiltX || 0, e.tiltY || 0, e.twist || 0, e.tangentialPressure || 0] : [t];
  };

  // ---- the shape tools (and the rectangle, ellipse and polygonal selections)
  /** The point where a pointer is, in the painting's px. */
  const at = (e: { clientX: number; clientY: number }): [number, number] => toPainting(e.clientX, e.clientY);
  /** The tools whose points snap to the grid, the guides and the rest (Shift: none), as the original's: the shapes, the line, the
   *  rectangle, ellipse and polygonal selections, the gradient. */
  const SNAPS = new Set(["rectangle", "oval", "rect", "ellipse", "polygon", "polyline", "polygonal", "line", "gradient"]);
  const snapAt = (e: PointerEvent): [number, number] => {
    const q = at(e);
    return SNAPS.has(tool) ? (guidesView.snap(q, e.shiftKey) as [number, number]) : q;
  };
  /** A shape being drawn thrown away (its preview too). */
  function dropFigure(): void {
    if (figure?.kind === "line") {
      cancelAnimationFrame(figure.frame);
      figure.preview?.cancel();
    }
    figure = null;
    redraw();
  }
  /** The line painted as it is now (Show preview), at most once a frame. */
  function previewLine(): void {
    const f = figure;
    if (f?.kind !== "line" || !prefs.shapes.line.preview) return;
    cancelAnimationFrame(f.frame);
    f.frame = requestAnimationFrame(() => {
      if (figure !== f) return;
      f.preview?.cancel();
      f.preview = null;
      if (f.pts.length < 2 || (f.start[0] === f.end[0] && f.start[1] === f.end[1])) return redraw();
      const s = painting?.begin({ ...styleNow(), colour: prefs.colour, ...copiesPart([f.pts[0]![0], f.pts[0]![1]]) });
      if (!s || typeof s === "string") return;
      s.add(f.pts.map((q) => [q[0], q[1], q[2]] as StrokePoint));
      f.preview = s;
      f.shownAt = [f.end[0], f.end[1]];
      redraw();
    });
  }
  /** A press of a shape tool, or of the rectangle, ellipse or polygonal selection. */
  /** A press of the Enclose and Fill tool: the area drawn as its Enclosing method says, as the original's. */
  function enclosePress(e: PointerEvent): void {
    const why = painting?.whyNotPaint();
    if (why) return flash(why);
    const m = prefs.enclose.method, q = at(e);
    if (m === "path") return bezierPress(e);
    if (figure) return;
    if (m === "rect" || m === "ellipse") figure = { kind: "box", tool: m, drag: new BoxDrag(q, SHAPE_DEFAULTS), held: { shift: false, alt: false, ctrl: false } };
    else if (m === "lasso") shape = { kind: "lasso", pts: [q] };
    else encBrush = [[q[0], q[1], pressureOf(e)]];
    redrawOver();
  }
  /** The enclosing area made, filled by its command. */
  function encloseRun(area: Record<string, unknown>): void {
    host.runCommand("encloseFill", area);
  }
  function startFigure(e: PointerEvent): void {
    const q = snapAt(e);
    if (tool === "bezier" || tool === "bezierSelect") return bezierPress(e);
    if (tool === "path") {
      figure = { kind: "freepath", pts: [q] };
      return redrawOver();
    }
    if (tool === "measure") {
      // (a new line each press; across is the base line until Ctrl picks one, as the original's)
      mline = { start: q, end: q, base: [1, 0] };
      figure = { kind: "measure", choosing: false };
      toolOptions.draw();
    } else if (tool === "zoom") {
      // (the right button, or Ctrl alone, the other way, as the original's)
      const onlyCtrl = (e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey;
      figure = { kind: "zoom", start: q, end: q, out: (zoomMode === "out") !== (e.button === 2 || onlyCtrl) };
    } else if (tool === "gradient") {
      figure = { kind: "gradient", start: q, end: q };
    } else if (tool === "line") {
      const why = painting?.whyNotPaint();
      if (why) return flash(why);
      const pressure = prefs.shapes.line.sensors ? pressureOf(e) : 1;
      figure = { kind: "line", start: q, end: q, pts: [[q[0], q[1], pressure]], altHeld: e.altKey, preview: null, shownAt: q, frame: 0, origin: q };
      snapper.end();
    } else if (tool === "rectangle" || tool === "oval" || tool === "rect" || tool === "ellipse") {
      // (a selection's keys at the press choose what it does: they count for its shape only once let go and pressed again)
      const sel = tool === "rect" || tool === "ellipse";
      figure = { kind: "box", tool, drag: new BoxDrag(q, prefs.shapes[tool]), held: sel ? { shift: e.shiftKey, alt: e.altKey, ctrl: e.ctrlKey || e.metaKey } : { shift: false, alt: false, ctrl: false } };
    } else if (tool === "polygon" || tool === "polyline" || tool === "polygonal") {
      const f = figure?.kind === "points" ? figure : null;
      if (!f) {
        figure = { kind: "points", tool, pts: [], hover: q, closing: false, down: true, lastUp: { t: 0, x: 0, y: 0 } };
        return;
      }
      // (a click on the first point closes it; a double-click or Shift+click ends it)
      if (f.closing) {
        f.pts.push(f.pts[0]!);
        return endFigure();
      }
      const dbl = e.timeStamp - f.lastUp.t < 500 && Math.abs(e.clientX - f.lastUp.x) + Math.abs(e.clientY - f.lastUp.y) < 6;
      if (dbl || e.shiftKey) return endFigure();
      f.down = true;
    }
    redrawOver();
  }
  /** The keys a selection's box goes by now: those pressed since the press, or pressed again. */
  const boxKeys = (f: Extract<Figure, { kind: "box" }>, e: PointerEvent): { shift: boolean; alt: boolean; ctrl: boolean } => {
    const now = { shift: e.shiftKey, alt: e.altKey, ctrl: e.ctrlKey || e.metaKey };
    for (const k of ["shift", "alt", "ctrl"] as const) if (!now[k]) f.held[k] = false;
    return { shift: now.shift && !f.held.shift, alt: now.alt && !f.held.alt, ctrl: now.ctrl && !f.held.ctrl };
  };
  function moveFigure(e: PointerEvent): void {
    const f = figure!;
    const q = snapAt(e);
    if (f.kind === "line") {
      // (Alt held at the press does not move the line until it is let go and pressed again, as the original's)
      if (f.altHeld && !e.altKey) f.altHeld = false;
      const alt = e.altKey && !f.altHeld, shift = e.shiftKey, ctrl = e.ctrlKey || e.metaKey;
      const pressure = prefs.shapes.line.sensors ? pressureOf(e) : 1;
      if (alt && !shift && !ctrl) {
        const dx = q[0] - f.end[0], dy = q[1] - f.end[1];
        for (const p of f.pts) (p[0] += dx), (p[1] += dy);
        f.start = [f.start[0] + dx, f.start[1] + dy];
        f.origin = [f.origin[0] + dx, f.origin[1] + dy];
        f.end = q;
      } else if (shift && !alt && !ctrl) {
        const s = straightLine(f.start, q);
        addLinePoint(f.pts, [s[0], s[1], pressure]);
        f.end = s;
      } else {
        // (Snap to Assistants: both ends to the assistant's line, from where the line first began, as the original's)
        let to = q;
        const lo = prefs.shapes.line;
        if (lo.snap && painting?.assists.list.length && (lo.snapEraser || !erasing())) {
          const [a, b] = snapper.adjustLine(assistList(), q, f.origin);
          snapper.adjusted = a;
          f.start = b;
          to = a;
        }
        addLinePoint(f.pts, [to[0], to[1], pressure]);
        moveLineTo(f.pts, f.start, to);
        f.end = to;
      }
      // (painted again once it has moved a screen pixel)
      if (Math.abs(f.end[0] - f.shownAt[0]) + Math.abs(f.end[1] - f.shownAt[1]) > 1 / pose.zoom) previewLine();
    } else if (f.kind === "zoom") {
      f.end = q;
    } else if (f.kind === "bezier") {
      return bezierMove(e);
    } else if (f.kind === "freepath") {
      const l = f.pts[f.pts.length - 1]!;
      if (e.buttons & 1 && (q[0] !== l[0] || q[1] !== l[1])) f.pts.push(q);
    } else if (f.kind === "measure") {
      // (Alt moves the whole line; Shift keeps it to steps of 15°; Ctrl held makes the line as it is now the base, as the original's)
      if (!mline) return;
      if (e.altKey) {
        const dx = q[0] - mline.end[0], dy = q[1] - mline.end[1];
        mline.start = [mline.start[0] + dx, mline.start[1] + dy];
        mline.end = q;
      } else mline.end = e.shiftKey ? straightLine(mline.start, q) : q;
      if (!(e.ctrlKey || e.metaKey)) f.choosing = false;
      else if (!f.choosing) {
        f.choosing = true;
        const dx = mline.end[0] - mline.start[0], dy = mline.end[1] - mline.start[1], d = Math.hypot(dx, dy);
        mline.base = d ? [dx / d, dy / d] : [0, 0];
      }
      toolOptions.draw();
      sayMeasure();
    } else if (f.kind === "gradient") {
      // (Shift: in steps of 15°, as the original's)
      f.end = e.shiftKey ? straightLine(f.start, q) : q;
    } else if (f.kind === "box") {
      f.drag.move(q, f.tool === "rect" || f.tool === "ellipse" ? boxKeys(f, e) : { shift: e.shiftKey, alt: e.altKey, ctrl: e.ctrlKey || e.metaKey });
      // (the sizes not fixed follow the shape, as the original's Size rows do)
      const b = f.drag.box(), o = prefs.shapes[f.tool];
      prefs.shapes[f.tool] = { ...o, width: o.lockWidth ? o.width : b.w, height: o.lockHeight ? o.height : b.h, ratio: o.lockRatio || !b.h ? o.ratio : Math.round((b.w / b.h) * 100) / 100 };
      toolOptions.draw();
    } else {
      f.hover = q;
      // (the first point snaps it closed within 10 screen px, with two points or more)
      const a = f.pts[0];
      f.closing = !!a && f.pts.length > 1 && (Math.abs(a[0] - q[0]) + Math.abs(a[1] - q[1])) * pose.zoom < 10;
    }
    redrawOver();
  }
  /** The press of a polygon's or polyline's click let go (its point added), or a line's or box's drag finished. */
  function upFigure(e: PointerEvent): void {
    const f = figure!;
    // (Ctrl held when it is let go swaps it once more, as the original's)
    if (f.kind === "zoom" && (e.ctrlKey || e.metaKey)) f.out = !f.out;
    if (f.kind === "bezier") return bezierUp(e);
    if (f.kind === "freepath") {
      // (let go: the point there added; Shift held closes the path, as the original's)
      const q = at(e), l = f.pts[f.pts.length - 1]!;
      if (q[0] !== l[0] || q[1] !== l[1]) f.pts.push(q);
      figure = null;
      redraw();
      return freePathPaint(f.pts, e.shiftKey);
    }
    if (f.kind === "points") {
      if (f.down) {
        f.pts.push(snapAt(e));
        f.hover = snapAt(e);
        f.down = false;
        f.lastUp = { t: e.timeStamp, x: e.clientX, y: e.clientY };
      }
      return redrawOver();
    }
    endFigure();
  }
  /** The shape drawn: painted, or (a selection's) selected, by its command. */
  function endFigure(): void {
    const f = figure;
    if (!f) return;
    figure = null;
    if (f.kind === "measure") {
      // (the line stays until the next press)
      redrawOver();
    } else if (f.kind === "bezier") {
      // (Enter, a double-click or Shift+click: the path ends where the last click put it, as the original's)
      f.nodes.pop();
      redraw();
      bezierPaint(f.nodes, false, f.select);
    } else if (f.kind === "line") {
      cancelAnimationFrame(f.frame);
      f.preview?.cancel();
      snapper.end();
      redraw();
      if (f.start[0] === f.end[0] && f.start[1] === f.end[1]) return;
      const r2 = (v: number): number => Math.round(v * 100) / 100;
      host.runCommand("shape", { kind: "line", points: f.pts.map((q) => [r2(q[0]), r2(q[1]), Math.round(q[2] * 1000) / 1000]) });
    } else if (f.kind === "zoom") {
      redraw();
      const r2 = (v: number): number => Math.round(v * 100) / 100;
      host.runCommand("zoomTool", { x0: r2(f.start[0]), y0: r2(f.start[1]), x1: r2(f.end[0]), y1: r2(f.end[1]), out: f.out });
    } else if (f.kind === "gradient") {
      redraw();
      if (f.start[0] !== f.end[0] || f.start[1] !== f.end[1]) {
        const r2 = (v: number): number => Math.round(v * 100) / 100;
        host.runCommand("gradient", { x0: r2(f.start[0]), y0: r2(f.start[1]), x1: r2(f.end[0]), y1: r2(f.end[1]) });
      }
    } else if (f.kind === "box") {
      redraw();
      const b = f.drag.box(), r2 = (v: number): number => Math.round(v * 100) / 100, box = { x: r2(b.x), y: r2(b.y), w: b.w, h: b.h, angle: Math.round(b.angle * 1e5) / 1e5 };
      if (f.tool === "rectangle" || f.tool === "oval") {
        if (b.w || b.h) host.runCommand("shape", { kind: f.tool, box });
      } else if (tool === "enclose") {
        if (b.w > 1 && b.h > 1) encloseRun({ shape: { kind: f.tool, ...box } });
      } else {
        if (b.w > 1 && b.h > 1) host.runCommand("select", { shape: { kind: f.tool, ...box }, mode: selectMode });
        else if (selectMode === "replace" && painting?.selection) host.runCommand("selectNone");
        selectMode = "replace";
      }
    } else if (f.kind === "freepath") {
      redraw();
      freePathPaint(f.pts, false);
    } else {
      redraw();
      if (f.pts.length < 2) return;
      const pts = f.pts.map((q) => [Math.round(q[0] * 100) / 100, Math.round(q[1] * 100) / 100]);
      if (f.tool === "polygonal") {
        if (f.pts.length > 2) host.runCommand("select", { shape: { kind: "polygon", points: pts }, mode: selectMode });
        selectMode = "replace";
      } else host.runCommand("shape", { kind: f.tool, points: pts });
    }
  }
  /** The shape being drawn, on the view: a line's guideline, a box with marks at its start and middle, a polygon's points so far. */
  function drawFigure(): void {
    const f = figure;
    if (!f || f.kind === "measure") return;
    if (f.kind === "bezier") return drawBezier(f);
    if (f.kind === "freepath") {
      const path = new Path2D(), z = pose.zoom;
      f.pts.forEach((q, i) => (i ? path.lineTo(q[0], q[1]) : path.moveTo(q[0], q[1])));
      ox.save();
      ox.lineWidth = 1.5 / z;
      ox.setLineDash([6 / z, 4 / z]);
      ox.strokeStyle = "#ffffff";
      ox.stroke(path);
      ox.lineDashOffset = 6 / z;
      ox.strokeStyle = "#1b1b1f";
      ox.stroke(path);
      ox.restore();
      return;
    }
    const z = pose.zoom, path = new Path2D();
    if (f.kind === "line" || f.kind === "gradient") {
      if (f.kind === "line" && !prefs.shapes.line.guideline) return;
      path.moveTo(f.start[0], f.start[1]);
      path.lineTo(f.end[0], f.end[1]);
    } else if (f.kind === "zoom") {
      path.rect(Math.min(f.start[0], f.end[0]), Math.min(f.start[1], f.end[1]), Math.abs(f.end[0] - f.start[0]), Math.abs(f.end[1] - f.start[1]));
    } else if (f.kind === "box") {
      const b = f.drag.box(), round = f.tool === "rectangle" || f.tool === "rect" ? prefs.shapes[f.tool] : null;
      const pts = figureOutline(f.tool === "oval" || f.tool === "ellipse" ? "ellipse" : "rect", b, round?.roundX ?? 0, round?.roundY ?? 0);
      pts.forEach((q, i) => (i ? path.lineTo(q[0], q[1]) : path.moveTo(q[0], q[1])));
      const r = 5 / z;
      for (const c of [f.drag.start, f.drag.centre]) {
        path.moveTo(c[0] - r, c[1] - r);
        path.lineTo(c[0] + r, c[1] + r);
        path.moveTo(c[0] - r, c[1] + r);
        path.lineTo(c[0] + r, c[1] - r);
      }
    } else {
      if (!f.pts.length) return;
      f.pts.forEach((q, i) => (i ? path.lineTo(q[0], q[1]) : path.moveTo(q[0], q[1])));
      path.lineTo(f.hover[0], f.hover[1]);
      if (f.closing) {
        const a = f.pts[0]!;
        path.moveTo(a[0] + 8 / z, a[1]);
        path.ellipse(a[0], a[1], 8 / z, 8 / z, 0, 0, Math.PI * 2);
      }
    }
    ox.save();
    ox.lineWidth = 1.5 / z;
    ox.setLineDash([6 / z, 4 / z]);
    ox.strokeStyle = "#ffffff";
    ox.stroke(path);
    ox.lineDashOffset = 6 / z;
    ox.strokeStyle = "#1b1b1f";
    ox.stroke(path);
    ox.restore();
  }

  // ---- the Crop tool
  const imageRect = (): IRect => ({ x: 0, y: 0, w: painting?.width ?? 0, h: painting?.height ?? 0 });
  /** The Crop tool taken up: its rectangle the selection's exact box when there is one, as the original's (none until a drag else). */
  function cropActivate(): void {
    cropBox.crop = imageRect();
    cropBox.centered = prefs.crop.center;
    cropBox.canGrow = prefs.crop.grow;
    cropHave = false;
    cropDrag = null;
    const p = painting, a = p?.selectionAlpha();
    const b = p && a ? exactBox({ w: p.width, h: p.height, a }) : null;
    if (b) {
      cropHave = true;
      cropBox.setRectInitial({ x: b.x0, y: b.y0, w: b.x1 - b.x0, h: b.y1 - b.y0 });
    }
    // (a layer that is made from others cannot be cropped alone: the crop applies to the image, and stays so, as the original's)
    if (p && !cropTypeSelectable() && prefs.crop.type === "layer") {
      prefs.crop = { ...prefs.crop, type: "image" };
      keep();
    }
  }
  /** The handle under a point of the painting (each a 13 px square on the screen), or none while there is no rectangle. */
  const cropHandleAt = (q: readonly [number, number]): Handle => (cropHave ? handleAt(cropBox.rect, q[0], q[1], 13 / pose.zoom) : "none");
  /** The rectangle's size while a handle is dragged (its place while it is moved), as the original says it over the painting. */
  let cropSaid = "";
  const cropSay = (handle: Handle): void => {
    const r = cropBox.rect, t = handle === "inside" ? `X: ${r.x}, Y: ${r.y}` : `Width: ${r.w}, Height: ${r.h}`;
    if (t === cropSaid) return;
    cropSaid = t;
    host.say(t);
  };
  function cropPress(e: PointerEvent): void {
    if (!painting) return;
    // (a double-click crops, as the original's)
    if (cropHave && e.timeStamp - cropLastUp.t < 500 && Math.abs(e.clientX - cropLastUp.x) + Math.abs(e.clientY - cropLastUp.y) < 6) {
      cropLastUp = { t: 0, x: 0, y: 0 };
      host.runCommand("crop");
      return;
    }
    cropBox.crop = imageRect();
    const q = at(e);
    let handle = cropHandleAt(q);
    // (a handle's drag counts from the handle itself, wherever in its square it was pressed)
    const snap = handle !== "none" ? cropBox.snapPoint(handle, q) : q;
    const offset: [number, number] = [snap[0] - q[0], snap[1] - q[1]];
    const start: [number, number] = [qRound(q[0] + offset[0]), qRound(q[1] + offset[1])];
    let initial = cropBox.rect, resetting = false;
    if (!cropHave || handle === "none") {
      // (a new rectangle from the press, a pixel wide and high unless its width or height is fixed)
      initial = { x: start[0], y: start[1], w: cropBox.widthLocked ? initial.w : 1, h: cropBox.heightLocked ? initial.h : 1 };
      cropBox.setRectInitial(initial);
      handle = "creation";
      resetting = true;
    }
    cropDrag = { handle, start, offset, initial, resetting };
    placeCursor();
    redrawOver();
  }
  function cropMove(e: PointerEvent): void {
    const d = cropDrag!, q = at(e);
    // (the handle's place snaps as a point does, as the original's)
    const s = guidesView.snap([q[0] + d.offset[0], q[1] + d.offset[1]], e.shiftKey);
    cropBox.moveHandle(d.handle, [qRound(s[0]) - d.start[0], qRound(s[1]) - d.start[1]], d.initial);
    cropSay(d.handle);
    toolOptions.draw();
    redrawOver();
  }
  function cropUp(e: PointerEvent): void {
    const d = cropDrag!;
    cropDrag = null;
    cropLastUp = { t: e.timeStamp, x: e.clientX, y: e.clientY };
    const r = cropBox.rect, valid = r.w * pose.zoom > 13 && r.h * pose.zoom > 13;
    if (!cropHave && !valid) {
      // (a click with no rectangle: the last crop taken up again to change it, or else the whole image, as the original's)
      host.runCommand("cropOptions", { resume: true });
    } else if (d.resetting && !valid) cropHave = false;
    else cropHave = true;
    cropBox.normalize();
    cropHover = cropHandleAt(at(e));
    placeCursor();
    toolOptions.draw();
    redrawOver();
  }
  /** The cursor over the rectangle: a resize arrow on a handle, the move cursor inside (as the original's). */
  const CROP_CURSORS: Partial<Record<Handle, string>> = { upperLeft: "nwse-resize", lowerRight: "nwse-resize", lowerLeft: "nesw-resize", upperRight: "nesw-resize", upper: "ns-resize", lower: "ns-resize", left: "ew-resize", right: "ew-resize", inside: "move" };
  const cropCursor = (): string => CROP_CURSORS[cropDrag?.handle ?? cropHover] ?? (cropHave ? "default" : pictureCursor("tool_crop_cursor", [6, 6], "crosshair"));
  /** The rectangle on the view, as the original's: outside it darkened, its eight handles, and the decoration's guides inside it. */
  function drawCrop(): void {
    const p = painting;
    if (tool !== "crop" || !p || !(cropHave || cropDrag)) return;
    const z = pose.zoom, r = cropBox.rect, hs = 13 / z;
    ox.save();
    const dim = new Path2D();
    dim.rect(0, 0, p.width, p.height);
    dim.rect(r.x, r.y, r.w, r.h);
    ox.fillStyle = "rgba(0, 0, 0, 0.784)";
    ox.fill(dim, "evenodd");
    const hp = new Path2D();
    for (const [cx, cy] of handleCentres(r)) hp.rect(cx - hs / 2, cy - hs / 2, hs, hs);
    ox.fillStyle = "rgba(200, 200, 200, 0.784)";
    ox.fill(hp, "nonzero");
    ox.lineWidth = 1 / z;
    ox.strokeStyle = "#000000";
    ox.stroke(hp);
    const lines = decorationLines(prefs.crop.decoration, r);
    if (lines.length) {
      const clip = new Path2D();
      clip.rect(r.x, r.y, r.w, r.h);
      ox.clip(clip);
      const dp = new Path2D();
      for (const [x0, y0, x1, y1] of lines) {
        dp.moveTo(x0, y0);
        dp.lineTo(x1, y1);
      }
      // (in the handles' pen: a black line a screen pixel wide)
      ox.stroke(dp);
    }
    ox.restore();
  }
  /** The tool's menu on a right-click, as the original's: Crop (while there is a rectangle), Center, Grow and the three locks. */
  function cropMenu(e: PointerEvent): void {
    const at0 = stage.querySelector<HTMLElement>("[data-menu-at]")!, r = stage.getBoundingClientRect();
    at0.style.setProperty("--pt-at-x", `${e.clientX - r.left}px`);
    at0.style.setProperty("--pt-at-y", `${e.clientY - r.top}px`);
    const rows = (): PaintMenuRow[] => [
      ...(cropHave ? [{ name: "Crop", icon: "crop", hint: "", does: ["crop"] } as PaintMenuRow] : []),
      { name: "Centre", icon: "focus", hint: "", does: ["cropOptions", { center: !prefs.crop.center }], checked: prefs.crop.center, sep: cropHave },
      { name: "Grow", icon: "maximize", hint: "", does: ["cropOptions", { grow: !prefs.crop.grow }], checked: prefs.crop.grow },
      { name: "Lock Width", icon: "lock", hint: "", does: ["cropOptions", { lockWidth: !cropBox.widthLocked }], checked: cropBox.widthLocked, sep: true },
      { name: "Lock Height", icon: "lock", hint: "", does: ["cropOptions", { lockHeight: !cropBox.heightLocked }], checked: cropBox.heightLocked },
      { name: "Lock Ratio", icon: "lock", hint: "", does: ["cropOptions", { lockRatio: !cropBox.ratioLocked }], checked: cropBox.ratioLocked },
    ];
    host.menu(at0, "Crop Tool Actions", rows());
  }

  // ---- the Transform tool, as the original's free transform: a box round the layer's paint (or the selection), its handles dragged,
  // shown as it goes; Enter, Apply or another tool keeps it as one step, Escape or Reset takes it back
  // (Perspective mode: its projective matrix, after the free transform's; its handles and drag of their own, as the original's strategies)
  type Tf = { /** The layer (or group) it transforms, whichever is picked meanwhile. */ root: string; ids: string[]; copies: Map<string, Canvas>; /** Paint layers' whole pictures, their pixels outside the painting with them, and their corners. */ wholes?: Map<string, { pic: Canvas; x0: number; y0: number }>; /** Each mask's colour outside what it holds (ops.outsideOf). */ outside?: Map<string, string | null>; /** A transform mask edited: its id and its move as it was. */ mask?: { id: string; was: tfm.MaskMove }; /** The global selection transformed: as it was. */ selEdit?: Canvas; sel: Canvas | null; paste?: Canvas; bounds: Box; args: tfm.FreeArgs; start: tfm.FreeArgs; drag: { fn: tfm.Handle; from: tfm.Pt; click: tfm.FreeArgs } | null; hover: tfm.Handle | null; persp: tfm.Projective; pdrag: { fn: tfm.PerspHandle; from: tfm.Pt; click: tfm.Projective } | null; phover: tfm.PerspHandle | null; warp?: Warp; wdrag?: { fn: WarpFn; last: tfm.Pt; at0: tfm.Pt } | null; whover?: WarpFn | null; liq?: LiquifyGrid; ldrag?: { last: tfm.Pt; left: number; painted: boolean; resize?: { x0: number; size0: number } } | null; lhover?: tfm.Pt | null; mesh?: Mesh; mdrag?: { h: NonNullable<MeshHover>; last: tfm.Pt; click: tfm.Pt; start: Mesh; center: tfm.Pt; size: number } | null; mhover?: MeshHover; msel?: string[]; /** What the last preview changed (the painting's px): with the next one's, all that is drawn again. */ shown?: Box; /** Equal spacing while the whole picture is dragged (Free and Perspective modes), for the drag it was made for. */ gap?: MoveGap | null; gapFor?: object; /** Shown from the small copy while a handle is dragged (as the original's): it, its scale, its layers' and the selection's small pictures as they were, and whether the painting shows it now. */ small?: { c: Painting; k: number; copies: Map<string, Canvas>; sel: Canvas | null; rough: boolean } | null };
  /** The Warp mode's points, as the original's: where each started and where it is now, the picked ones, and whether points are being placed. */
  type Warp = { orig: tfm.Pt[]; transf: tfm.Pt[]; sel: number[]; editing: boolean };
  let tf: Tf | null = null;
  /** The whole transform: the free one, then the perspective. */
  const tfFinal = (t: Tf): tfm.Projective => tfm.mulP(t.persp, tfm.fullOf(t.args));
  const liquifying = (): boolean => prefs.transformTool.mode === "liquify";
  const meshing = (): boolean => prefs.transformTool.mode === "mesh";
  /** The Mesh mode's mesh, made when first needed: one patch over the box, as the original's. */
  const meshOf = (t: Tf): Mesh => (t.mesh ??= makeMesh(t.bounds));
  const meshOptions = (): { showHandles: boolean; symmetrical: boolean; scaleHandles: boolean } => ({ showHandles: prefs.transformTool.meshShowHandles, symmetrical: prefs.transformTool.meshSymmetrical, scaleHandles: prefs.transformTool.meshScaleHandles });
  const liqOf = (t: Tf): LiquifyGrid => (t.liq ??= liquifyGrid(t.bounds));
  const liqOptions = (): LiquifyOptions => prefs.transformTool.liquify[prefs.transformTool.liquifyMode];
  const tfChanged = (t: Tf): boolean => t.mask ? JSON.stringify(maskMoveOf(t)) !== JSON.stringify(t.mask.was) : meshing() ? meshCells(meshOf(t), 32).some(([a, b]) => a.some((q, i) => Math.abs(q[0] - b[i]![0]) + Math.abs(q[1] - b[i]![1]) > 0.01)) : liquifying() ? liquifyMoved(liqOf(t)) > 0 : (warping() ? warpOf(t).transf.some((q, i) => q[0] !== warpOf(t).orig[i]![0] || q[1] !== warpOf(t).orig[i]![1]) : !tfm.isIdentity(t.args) || !tfm.isPIdentity(t.persp));
  const warping = (): boolean => prefs.transformTool.mode === "warp" || prefs.transformTool.mode === "cage";
  const caging = (): boolean => prefs.transformTool.mode === "cage";
  /** The Warp mode's points, made when first needed: a grid of Subdivide by Subdivide over the box, or none to place (Draw). */
  const freshWarp = (b: Box): Warp => {
    // (a cage starts with no points: three or more clicked round what is to be bent)
    const tt = prefs.transformTool, draw = tt.custom || caging(), pts = draw ? [] : warpGrid(tt.density, b);
    return { orig: pts, transf: pts.map((q) => [q[0], q[1]] as tfm.Pt), sel: [], editing: draw };
  };
  const warpOf = (t: Tf): Warp => (t.warp ??= freshWarp(t.bounds));
  /** What the transform does to the pixels: the Warp mode's bend, or the matrix. */
  const tfMap = (t: Tf, preview = false): ops.AnyMatrix => {
    if (liquifying()) return { box: t.bounds, fn: liquifyMap(liqOf(t)) };
    if (meshing()) {
      const m = cloneMesh(meshOf(t));
      return { cells: () => meshCells(m) };
    }
    if (!warping()) return tfFinal(t);
    const w = warpOf(t), tt = prefs.transformTool, orig = w.orig.slice(), transf = w.transf.slice();
    if (!caging()) return { box: t.bounds, fn: (x, y) => warpPoint(tt.warpType, [x, y], orig, transf, tt.alpha) };
    // (the Cage mode's: only the cage's inside bent, on a grid of its granularity; a rough one while dragging, as the original's preview)
    if (orig.length < 3 || w.editing) return tfm.P_IDENTITY;
    const xs = orig.map((q) => q[0]), ys = orig.map((q) => q[1]), b = t.bounds;
    const box = { x0: Math.max(b.x0, Math.floor(Math.min(...xs))), y0: Math.max(b.y0, Math.floor(Math.min(...ys))), x1: Math.min(b.x1, Math.ceil(Math.max(...xs))), y1: Math.min(b.y1, Math.ceil(Math.max(...ys))) };
    return { box, fn: cageMap(orig, transf), clip: orig, inside: (x, y) => insidePoly(orig, x, y), step: preview ? tt.previewGranularity : tt.granularity };
  };
  /** Where a point is before the perspective: the free transform's handles work there. */
  const prePersp = (t: Tf, q: tfm.Pt): tfm.Pt => (tfm.isPIdentity(t.persp) ? q : (tfm.applyP(tfm.invertP(t.persp) ?? tfm.P_IDENTITY, q) ?? q));
  /** What a press there drags in Perspective mode: the nearest handle or vanishing point within reach, inside the box a move, else nothing. */
  function perspHandleAt(t: Tf, q: tfm.Pt, r: number): tfm.PerspHandle | null {
    const h = tfFinal(t), v = tfm.vanishing(h), src = tfm.perspSrc(t.bounds);
    let best: tfm.PerspHandle | null = null, bd = r * r;
    const near = (p: [number, number] | null, fn: tfm.PerspHandle): void => {
      const d = p ? (p[0] - q[0]) ** 2 + (p[1] - q[1]) ** 2 : Infinity;
      if (d < bd) (bd = d), (best = fn);
    };
    near(v.x, { kind: "vanish", axis: "x" });
    near(v.y, { kind: "vanish", axis: "y" });
    src.forEach((s, i) => near(tfm.applyP(h, s), { kind: "handle", i }));
    if (best) return best;
    const poly = [0, 1, 3, 2].map((i) => tfm.applyP(h, src[i]!));
    if (poly.some((p) => !p)) return null;
    let inside = false;
    for (let i = 0, j = 3; i < 4; j = i++) {
      const a = poly[i]!, b = poly[j]!;
      if (a[1] > q[1] !== b[1] > q[1] && q[0] < ((b[0] - a[0]) * (q[1] - a[1])) / (b[1] - a[1]) + a[0]) inside = !inside;
    }
    return inside ? { kind: "move" } : null;
  }
  /** What the Transform tool takes: the active layer's paint (a group's paint layers'), within the selection if there is one. */
  function transformStart(paste?: Canvas): boolean {
    const p = painting, f = p?.find(p.active);
    ops.forgetPreviewSources();
    if (!p || !f) return false;
    if (paste) {
      // (Paste into Active Layer, as the original's: the pasted picture, the painting's size, is what the tool takes, over the layer as it is)
      if (f.node.kind !== "paint") return flash("Paste into a paint layer."), false;
      if (f.node.locked) return flash(`“${f.node.name}” is locked.`), false;
      const box = exactBox({ w: p.width, h: p.height, a: Uint8Array.from(ctxOf(paste).getImageData(0, 0, p.width, p.height).data.filter((_, i) => i % 4 === 3)) });
      if (!box) return flash("There is nothing to paste."), false;
      const copy = makeCanvas(p.width, p.height);
      ctxOf(copy).drawImage(p.canvases.get(f.node.id)!, 0, 0);
      const args = tfm.freeArgs(box);
      tf = { root: f.node.id, ids: [f.node.id], copies: new Map([[f.node.id, copy]]), sel: null, paste, bounds: box, args, start: args, drag: null, hover: null, persp: tfm.P_IDENTITY, pdrag: null, phover: null };
      return true;
    }
    if (p.onSelection) {
      // (the global selection itself, its row picked: transformed as the original's global selection mask is)
      if (!p.selection) return flash("Nothing is selected."), false;
      const box = exactBox({ w: p.width, h: p.height, a: p.selectionAlpha()! });
      if (!box) return flash("Nothing is selected."), false;
      const copy = makeCanvas(p.width, p.height);
      ctxOf(copy).drawImage(p.selection, 0, 0);
      const args = tfm.freeArgs(box);
      tf = { root: SELECTION_NODE.id, ids: [], copies: new Map(), sel: null, bounds: box, args, start: args, drag: null, hover: null, persp: tfm.P_IDENTITY, pdrag: null, phover: null, selEdit: copy };
      return true;
    }
    if (f.node.mask === "transform" && f.parent) return maskTransformStart(p, f.node, f.parent);
    // (as the original's: the layer, its masks and, in a group, all it holds; a mask alone; not a colorize mask's key strokes alone)
    if (f.node.mask === "colorize") return flash(`“${f.node.name}” cannot be transformed.`), false;
    const ids = ops.pixelNodes(p, [f.node]);
    if (!ids.length) return flash(ops.whyNoPixels(f.node, "transformed")), false;
    const sel = p.selection;
    let box: Box | null = null;
    // (the box round what the layers hold; a layer's masks, white or black over all of it, only when a mask is what is transformed)
    const layers = ids.filter((id) => p.find(id)?.node.kind !== "mask");
    // (a paint layer with pixels past the painting's edge: the box round all of them, as the original's, not only what is inside)
    const wholes = new Map(sel ? [] : ids.flatMap((id) => { const w = p.find(id)?.node.kind === "paint" ? p.whole(id) : null; return w ? [[id, w] as const] : []; }));
    for (const id of layers.length ? layers : ids) {
      const w = wholes.get(id);
      if (w) {
        const wd = ctxOf(w.pic).getImageData(0, 0, w.pic.width, w.pic.height).data, wa = new Uint8Array(w.pic.width * w.pic.height);
        for (let i = 0; i < wa.length; i++) wa[i] = wd[i * 4 + 3]!;
        const b = exactBox({ w: w.pic.width, h: w.pic.height, a: wa });
        if (b) {
          const o = { x0: b.x0 + w.x0, y0: b.y0 + w.y0, x1: b.x1 + w.x0, y1: b.y1 + w.y0 };
          box = box ? { x0: Math.min(box.x0, o.x0), y0: Math.min(box.y0, o.y0), x1: Math.max(box.x1, o.x1), y1: Math.max(box.y1, o.y1) } : o;
        }
        continue;
      }
      const d = ctxOf(p.canvases.get(id)!).getImageData(0, 0, p.width, p.height).data, a = new Uint8Array(p.width * p.height);
      const mask = !layers.length && p.find(id)?.node.mask !== "selection";
      // (a mask's pixels: how much it shows, its grey times its alpha; black is what it holds nothing in)
      for (let i = 0; i < a.length; i++) a[i] = mask ? Math.round((Math.max(d[i * 4]!, d[i * 4 + 1]!, d[i * 4 + 2]!) * d[i * 4 + 3]!) / 255) : d[i * 4 + 3]!;
      const b = exactBox({ w: p.width, h: p.height, a });
      if (b) box = box ? { x0: Math.min(box.x0, b.x0), y0: Math.min(box.y0, b.y0), x1: Math.max(box.x1, b.x1), y1: Math.max(box.y1, b.y1) } : b;
    }
    // (nothing there: the original says it cannot transform an empty layer)
    if (!box) return flash("Cannot transform empty layer "), false;
    // (with a selection, the box is the selection's own, as the original's: what is selected moves, painted or not)
    if (sel) {
      const box2 = exactBox({ w: p.width, h: p.height, a: p.selectionAlpha()! });
      if (box2) box = box2;
    }
    const copies = new Map<string, Canvas>();
    for (const id of ids) {
      const c = makeCanvas(p.width, p.height);
      ctxOf(c).drawImage(p.canvases.get(id)!, 0, 0);
      copies.set(id, c);
    }
    let selCopy: Canvas | null = null;
    if (sel) {
      selCopy = makeCanvas(p.width, p.height);
      ctxOf(selCopy).drawImage(sel, 0, 0);
    }
    const args = tfm.freeArgs(box), outside = new Map(ids.map((id) => [id, sel ? null : ops.outsideOf(p, id)]));
    tf = { root: f.node.id, ids, copies, ...(wholes.size ? { wholes } : {}), outside, sel: selCopy, bounds: box, args, start: args, drag: null, hover: null, persp: tfm.P_IDENTITY, pdrag: null, phover: null };
    return true;
  }
  /**
   * The Transform tool on a transform mask, as the original's: its box round the layer's own picture, the mask's move as it was to go on
   * from, shown on the mask as it changes and kept in it as one step. A transform mask keeps a free transform and a perspective.
   */
  function maskTransformStart(p: Painting, m: LayerMeta, owner: LayerMeta): boolean {
    if (m.locked) return flash(`“${m.name}” is locked.`), false;
    const mode = prefs.transformTool.mode;
    if (mode !== "free" && mode !== "perspective") return flash("A transform mask keeps a free or perspective transform: pick Free."), false;
    const t0: tfm.MaskMove = m.transform ? { ...m.transform } : { dx: 0, dy: 0, sx: 1, sy: 1, angle: 0 };
    if (t0.br) return flash(`“${m.name}” has a turned box; change it in its properties (F3).`), false;
    // (the box round what the layer shows under this mask)
    const shown = m.visible;
    m.visible = false;
    let pic: Canvas;
    try {
      pic = p.layerPicture(owner.id);
    } finally {
      m.visible = shown;
    }
    const d = ctxOf(pic).getImageData(0, 0, p.width, p.height).data, a = new Uint8Array(p.width * p.height);
    for (let i = 0; i < a.length; i++) a[i] = d[i * 4 + 3]!;
    const box = exactBox({ w: p.width, h: p.height, a });
    if (!box) return flash("Cannot transform empty layer "), false;
    const w = p.width, h = p.height, oc: tfm.Pt = t0.oc ? [t0.oc[0], t0.oc[1]] : [w / 2, h / 2], tc: tfm.Pt = [w / 2 + t0.dx, h / 2 + t0.dy];
    const persp = t0.persp?.length === 9;
    const args: tfm.FreeArgs = {
      oc, tc, sx: t0.sx, sy: t0.sy, shx: t0.shx ?? 0, shy: t0.shy ?? 0, az: persp ? 0 : (t0.angle * Math.PI) / 180,
      pivot: [(box.x0 + box.x1) / 2 - oc[0], (box.y0 + box.y1) / 2 - oc[1]],
      ...(!persp && (t0.ax || t0.ay) ? { ax: t0.ax ?? 0, ay: t0.ay ?? 0, cam: t0.cam ?? 1024 } : {}),
    };
    // (its perspective is kept after its move: seen by the tool, before it)
    const P = persp ? tfm.mulP([1, 0, tc[0], 0, 1, tc[1], 0, 0, 1], tfm.mulP(t0.persp as unknown as tfm.Projective, [1, 0, -tc[0], 0, 1, -tc[1], 0, 0, 1])) : tfm.P_IDENTITY;
    tf = { root: m.id, ids: [], copies: new Map(), sel: null, bounds: box, args, start: args, drag: null, hover: null, persp: P, pdrag: null, phover: null, mask: { id: m.id, was: t0 } };
    return true;
  }
  /** The transform mask's move the tool shows now (the reverse of maskTransformStart). */
  function maskMoveOf(t: Tf): tfm.MaskMove {
    const p = painting!, w = p.width, h = p.height, a = t.args;
    const out: tfm.MaskMove = { dx: a.tc[0] - w / 2, dy: a.tc[1] - h / 2, sx: a.sx, sy: a.sy, angle: (a.az * 180) / Math.PI };
    if (a.shx) out.shx = a.shx;
    if (a.shy) out.shy = a.shy;
    if (a.oc[0] !== w / 2 || a.oc[1] !== h / 2) out.oc = [a.oc[0], a.oc[1]];
    if (!tfm.isPIdentity(t.persp)) {
      // (the turns and the perspective as one, after the move: what moveMatrix puts in place of its turn)
      out.persp = [...tfm.mulP([1, 0, -a.tc[0], 0, 1, -a.tc[1], 0, 0, 1], tfm.mulP(t.persp, tfm.mulP([1, 0, a.tc[0], 0, 1, a.tc[1], 0, 0, 1], tfm.turnOf(a))))];
      out.angle = 0;
    } else if (a.ax || a.ay) Object.assign(out, { ax: a.ax ?? 0, ay: a.ay ?? 0, cam: a.cam ?? 1024 });
    return out;
  }
  /** A Mesh mode drag, as the original's: a handle or node, a side (its two handles), a patch, or the picked nodes (else all) moved, turned or scaled. */
  function meshDragTo(t: Tf, q: tfm.Pt): void {
    const d = t.mdrag!, h = d.h, m = meshOf(t), o = meshOptions(), off: tfm.Pt = [q[0] - d.last[0], q[1] - d.last[1]];
    const picked = (t.msel ?? []).map((k) => k.split(",").map(Number) as [number, number]), each = (f: (n: ReturnType<typeof nodeAt>) => void): void => (picked.length > 1 ? picked.forEach(([c, r]) => f(nodeAt(m, c, r))) : m.nodes.forEach(f));
    const about = (f: (p: tfm.Pt) => tfm.Pt) => (n: ReturnType<typeof nodeAt>): void => mapNode(n, (p) => f(p) as [number, number]);
    if (h.mode === "point" || h.mode === "pointSym" || h.mode === "node") smartMove(m, h.ctl!, off, h.mode === "pointSym", o.scaleHandles);
    else if (h.mode === "segment" || h.mode === "segmentSym") {
      const [a, b] = offsetSegment(h.t!, off), s = h.seg!, sym = h.mode === "segmentSym";
      smartMove(m, { c: s.c, r: s.r, k: s.horiz ? "r" : "b" }, a, sym, o.scaleHandles);
      smartMove(m, s.horiz ? { c: s.c + 1, r: s.r, k: "l" } : { c: s.c, r: s.r + 1, k: "t" }, b, sym, o.scaleHandles);
    } else if (h.mode === "patch" || h.mode === "patchLocked") t.mesh = meshPatchDrag(m, d.start, h, d.click, q, o.scaleHandles);
    else if (h.mode === "move" || h.mode === "nodeLine") each((n) => moveNode(n, off));
    else if (h.mode === "scale") {
      const k = 1 - off[1] / d.size, [cx, cy] = d.center;
      each(about(([x, y]) => [cx + (x - cx) * k, cy + (y - cy) * k]));
    } else if (h.mode === "rotate") {
      const [cx, cy] = d.center, a = Math.atan2(q[1] - cy, q[0] - cx) - Math.atan2(d.last[1] - cy, d.last[0] - cx), co = Math.cos(a), si = Math.sin(a);
      each(about(([x, y]) => [cx + (x - cx) * co - (y - cy) * si, cy + (x - cx) * si + (y - cy) * co]));
    }
    d.last = q;
  }
  /**
   * The transform's small copy (taken once a transform, at the first drag step it is ready for): as the original's, every mode is shown from it while a handle
   * is dragged, the Transform tool's own level (`toolScale`). None for a paste, a transform mask or the global selection (shown in full).
   */
  function tfSmall(t: Tf): NonNullable<Tf["small"]> | null {
    if (t.small) return painting?.follows(t.small.c) ? t.small : null;
    // (none yet: looked for again at the next drag step, as the copy may be made ready meanwhile)
    const q = t.paste || t.mask || t.selEdit ? null : toolCopy(toolScale("transform"));
    if (!q) return null;
    const { c, k } = q;
    const copies = new Map<string, Canvas>();
    for (const id of t.ids) {
      const from = c.canvases.get(id);
      if (!from) return null;
      const s = makeCanvas(c.width, c.height);
      ctxOf(s).drawImage(from, 0, 0);
      copies.set(id, s);
    }
    let sel: Canvas | null = null;
    if (t.sel) {
      sel = makeCanvas(c.width, c.height);
      ctxOf(sel).drawImage(t.sel, 0, 0, c.width, c.height);
    }
    return (t.small = { c, k, copies, sel, rough: false });
  }
  /** The small copy as it was before the transform (it is the painting as it is, for the brushes' previews too). */
  function tfSmallBack(t: Tf): void {
    const s = t.small;
    delete t.small;
    if (!s || !painting?.follows(s.c)) return;
    s.c.hold(null);
    for (const [id, copy] of s.copies) {
      const x = ctxOf(s.c.canvases.get(id)!);
      x.clearRect(0, 0, s.c.width, s.c.height);
      x.drawImage(copy, 0, 0);
    }
    s.c.recompose({ x0: 0, y0: 0, x1: s.c.width, y1: s.c.height }, false);
  }
  /** The layers shown as the transform would leave them: from the small copy while a handle is dragged (`quick`), else in full. */
  function transformPreview(quick = false): void {
    const p = painting, t = tf;
    if (!p || !t) return;
    if (t.selEdit) {
      // (the global selection as the tool has it now, nothing kept yet)
      p.selection = ops.transformedCopy(t.selEdit, tfMap(t, true));
      redraw();
      toolOptions.draw();
      return;
    }
    if (t.mask) {
      // (a transform mask: its move as the tool has it now, nothing kept yet)
      const n = p.find(t.mask.id)?.node;
      if (n) n.transform = maskMoveOf(t);
      p.recompose({ x0: 0, y0: 0, x1: p.width, y1: p.height }, false);
      redraw();
      toolOptions.draw();
      return;
    }
    if (tfSoon) cancelAnimationFrame(tfSoon), (tfSoon = 0);
    const m = tfMap(t, true), s = quick ? tfSmall(t) : null;
    if (s) {
      // (its layers transformed on the small copy, the map made as small, and the whole painting shown from it)
      const c = s.c, mk = ops.smallMatrix(m, s.k);
      c.hold(t.root, s.copies.keys());
      for (const [id, copy] of s.copies) ops.transformPixels(c.canvases.get(id)!, s.sel, mk, copy, t.outside?.get(id) ?? null);
      c.recompose({ x0: 0, y0: 0, x1: c.width, y1: c.height }, false);
      p.leavePending();
      s.rough = !!p.showSmall(c.comp, { x0: 0, y0: 0, x1: p.width, y1: p.height }, s.k) || s.rough;
      toolShown++;
      redraw();
      toolOptions.draw();
      return;
    }
    // (only its layers change: what is under them is kept, as for a stroke, and each step draws them and those over them; the same pixels)
    p.hold(t.root, t.copies.keys());
    // (and only where the picture was and is now: the box through the transform, with the box the last step drew; a bend, or a mask's
    // colour outside what it holds, everywhere. The whole painting drawn again at every move kept a core busy while dragging)
    const full = { x0: 0, y0: 0, x1: p.width, y1: p.height }, now = previewBoxOf(t, m, p), was = t.shown ?? t.bounds;
    const u = now ? unite(now, was) : full, box = { x0: Math.max(0, u.x0), y0: Math.max(0, u.y0), x1: Math.min(p.width, u.x1), y1: Math.min(p.height, u.y1) };
    t.shown = now ?? full;
    for (const [id, copy] of t.copies) {
      if (!t.paste) {
        // (a paint layer with pixels outside the painting: they come in as it is transformed, but under a bend, which is drawn as kept)
        const w = Array.isArray(m) ? t.wholes?.get(id) : undefined;
        ops.transformPixels(p.canvases.get(id)!, t.sel, m, w?.pic ?? copy, t.outside?.get(id) ?? null, w ? [w.x0, w.y0] : [0, 0], now ? box : undefined);
        continue;
      }
      const cx = ctxOf(p.canvases.get(id)!);
      cx.clearRect(0, 0, p.width, p.height);
      cx.drawImage(copy, 0, 0);
      cx.drawImage(ops.transformedCopy(t.paste, m), 0, 0);
    }
    p.recompose(box, false);
    // (and in full wherever the small copy's preview still shows)
    if (t.small?.rough) (p.settle(), (t.small.rough = false));
    redraw();
    toolOptions.draw();
  }
  /** The preview once a frame while a handle is dragged (from the small copy): a mouse's moves come faster than frames, and each drew the
   *  picture again. */
  let tfSoon = 0;
  function transformPreviewSoon(): void {
    if (!tfSoon) tfSoon = requestAnimationFrame(() => ((tfSoon = 0), transformPreview(true)));
  }
  /** Where the transformed picture lies (the painting's px, two more round it), or null when that cannot be told by its corners. */
  function previewBoxOf(t: Tf, m: ReturnType<typeof tfMap>, p: Painting): Box | null {
    if (t.paste || [...(t.outside?.values() ?? [])].some(Boolean)) return null;
    // (a warp, a cage, a liquify or a mesh: where its cells land)
    if (!Array.isArray(m)) return ops.bendBox(m as ops.Bend, p.width, p.height);
    const b = t.bounds;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const pt of [[b.x0, b.y0], [b.x1, b.y0], [b.x0, b.y1], [b.x1, b.y1]] as const) {
      let q: readonly [number, number] | null;
      if (m.length === 9) q = tfm.applyP(m as tfm.Projective, [pt[0], pt[1]]);
      else q = [m[0]! * pt[0] + m[2]! * pt[1] + m[4]!, m[1]! * pt[0] + m[3]! * pt[1] + m[5]!];
      if (!q || !Number.isFinite(q[0]) || !Number.isFinite(q[1])) return null;
      (x0 = Math.min(x0, q[0])), (y0 = Math.min(y0, q[1])), (x1 = Math.max(x1, q[0])), (y1 = Math.max(y1, q[1]));
    }
    return { x0: Math.max(0, Math.floor(x0) - 2), y0: Math.max(0, Math.floor(y0) - 2), x1: Math.min(p.width, Math.ceil(x1) + 2), y1: Math.min(p.height, Math.ceil(y1) + 2) };
  }
  /**
   * The Liquify brush along the pointer, as the original's: a dab every Spacing times a third of its size, each going the way the pointer
   * goes; `Ctrl` reverses it while held. With no move at all, one dab where it was let go.
   */
  function liquifyTo(e: PointerEvent, q: tfm.Pt, last: boolean): void {
    const t = tf!, d = t.ldrag!, g = liqOf(t), mode = prefs.transformTool.liquifyMode, o = liqOptions();
    const pr = e.pointerType === "mouse" || !e.pressure ? 1 : e.pressure, sigma = ((o.sizePressure ? pr : 1) * o.size) / 3;
    const amount = (o.amountPressure ? pr : 1) * o.amount * (mode !== "undo" && o.reverse !== (e.ctrlKey || e.metaKey) ? -1 : 1);
    const step = Math.max(0.5, o.spacing * sigma), dx = q[0] - d.last[0], dy = q[1] - d.last[1], len = Math.hypot(dx, dy);
    if (len > 0) {
      const dir: tfm.Pt = [dx / len, dy / len];
      let at = step - d.left;
      for (; at <= len; at += step) liquifyDab(g, mode, [d.last[0] + dir[0] * at, d.last[1] + dir[1] * at], dir, sigma, amount, o.wash, o.flow), (d.painted = true);
      d.left = len - (at - step);
      d.last = q;
    }
    if (last && !d.painted) liquifyDab(g, mode, q, [1, 0], sigma, amount, o.wash, o.flow);
  }
  /** The layers put back as they were (the transform not kept). */
  function transformRestore(): void {
    const p = painting, t = tf;
    if (!p || !t) return;
    const n = t.mask ? p.find(t.mask.id)?.node : undefined;
    if (n) n.transform = { ...t.mask!.was };
    if (t.selEdit) p.selection = t.selEdit;
    tfSmallBack(t);
    p.hold(null);
    for (const [id, copy] of t.copies) {
      const cx = ctxOf(p.canvases.get(id)!);
      cx.clearRect(0, 0, p.width, p.height);
      cx.drawImage(copy, 0, 0);
    }
    p.recompose(null);
  }
  /** Kept as one step (nothing kept when nothing changed). */
  function transformEnd(): Done {
    const t = tf;
    if (!t) return ok;
    // (the layers put back and the transform kept with the picture drawn in full in bands after: it shows the result already, in full or
    // from the small copy, as the original keeps it while its worker threads finish)
    const keep = (): Done => {
      transformRestore();
      tf = null;
      return t.paste ? ops.pasteInto(painting!, t.ids[0]!, t.paste, tfMap(t)) : !tfChanged(t) ? ok : t.mask ? ops.setLayer(painting!, t.mask.id, { transform: maskMoveOf(t) }) : ops.transformLayer(painting!, t.root, tfMap(t)); // (t.root: the selection's id too)
    };
    const r = painting && !t.selEdit && (t.paste || tfChanged(t)) ? painting.drawingLater(keep) : keep();
    if (r.ok && (t.paste || tfChanged(t))) changed();
    redraw();
    return r;
  }
  /**
   * The tools' work under way on the layers (a transform, a move being dragged) finished and kept: before anything else changes the
   * painting (`Painting.beforeEdit`), or before another painting is shown.
   */
  function finishTools(): void {
    if (moving) endMove();
    if (tf) transformEnd();
  }
  /** A painting told what the tools are doing on it: finished before it is changed, and their layers' pictures kept. */
  function hookTools(p: Painting): void {
    p.beforeEdit = () => void (painting === p && finishTools());
    p.inUse = () => (painting !== p ? [] : [...(tf?.ids ?? []), ...(moving?.copies.keys() ?? [])]);
  }
  /** The box, its eight handles and the pivot, as the original draws them: a wide light grey pen under a thin black one, faint while dragged. */
  function drawTransform(): void {
    const t = tf;
    if (tool !== "transform" || !t || !painting) return;
    if (prefs.transformTool.mode === "perspective") return drawPerspective(t);
    if (warping()) return drawWarp(t);
    if (liquifying()) return drawLiquify(t);
    if (meshing()) return drawMesh(t);
    // (canvast's one selection box: its outline, square handles, round turn handle and the turn point; a press outside it turns it, so the
    // round handle turns it too)
    const b = t.bounds, map = (q: tfm.Pt): Pt => toStage(tfm.applyP(t.persp, tfm.mapA(t.args, q)) ?? [0, 0]);
    const quad = [map([b.x0, b.y0]), map([b.x1, b.y0]), map([b.x1, b.y1]), map([b.x0, b.y1])] as const;
    ox.save();
    ox.setTransform(window.devicePixelRatio || 1, 0, 0, window.devicePixelRatio || 1, 0, 0);
    // (shown whole while dragged, as the canvas's box; with a tag at the pointer: the angle while turning, the size in px while sizing, as
    // the canvas's tags (the painting has a size of its own, so px, where the endless canvas shows a ratio))
    host.gizmo.draw(ox, quad, t.drag ? null : host.gizmo.turnAt(quad), tfm.handles(b).map(([, q]) => map(q)));
    host.gizmo.mark(ox, map(tfm.pivotAt(t.args)));
    const fn = t.drag?.fn;
    if (fn && cursor && fn !== "move" && fn !== "pivot" && !fn.endsWith("Shear")) {
      const deg = ((((t.args.az * 180) / Math.PI) % 360) + 360) % 360;
      const text = fn === "rotate" || fn === "perspective" ? `${Number(deg.toFixed(1))}°` : `${Math.round(Math.abs((b.x1 - b.x0) * t.args.sx))} × ${Math.round(Math.abs((b.y1 - b.y0) * t.args.sy))} px`;
      host.gizmo.tag(ox, [cursor.x, cursor.y], text);
    }
    ox.restore();
  }
  /** Perspective mode's box, its eight handles (squares in the painting, bent with it) and its vanishing points (red), as the original's. */
  function drawPerspective(t: Tf): void {
    const z = pose.zoom, h = tfFinal(t), b = t.bounds, path = new Path2D();
    const map = (q: tfm.Pt): [number, number] => tfm.applyP(h, q) ?? [0, 0];
    const poly = (pts: tfm.Pt[]): void => {
      pts.forEach((q, i) => (i ? path.lineTo(...map(q)) : path.moveTo(...map(q))));
      path.closePath();
    };
    poly([[b.x0, b.y0], [b.x1, b.y0], [b.x1, b.y1], [b.x0, b.y1]]);
    for (const [hx, hy] of tfm.perspSrc(b)) {
      // (as big on screen as the free transform's, measured where the handle lands)
      const at = map([hx, hy]), dx = map([hx + 1, hy]), dy = map([hx, hy + 1]);
      const sx = Math.hypot(dx[0] - at[0], dx[1] - at[1]) * z || 1, sy = Math.hypot(dy[0] - at[0], dy[1] - at[1]) * z || 1, rx = 6 / sx, ry = 6 / sy;
      poly([[hx - rx, hy - ry], [hx + rx, hy - ry], [hx + rx, hy + ry], [hx - rx, hy + ry]]);
    }
    ox.save();
    if (t.pdrag) ox.globalAlpha = 0.1;
    ox.lineWidth = 2 / z;
    ox.strokeStyle = "#c0c0c0";
    ox.stroke(path);
    ox.lineWidth = 1 / z;
    ox.strokeStyle = "#000000";
    ox.stroke(path);
    ox.restore();
    const v = tfm.vanishing(h), dots = new Path2D();
    for (const p of [v.x, v.y]) if (p) dots.ellipse(p[0], p[1], 6 / z, 6 / z, 0, 0, Math.PI * 2);
    ox.save();
    ox.fillStyle = "#ff0000";
    ox.fill(dots);
    ox.lineWidth = 2 / z;
    ox.strokeStyle = "#c0c0c0";
    ox.stroke(dots);
    ox.lineWidth = 1 / z;
    ox.strokeStyle = "#000000";
    ox.stroke(dots);
    ox.restore();
  }
  /**
   * The Warp mode's points, as the original draws them: a black ring in a white one at each, the picked ones filled (red when more than
   * one), and with Subdivide the grid's lines between them.
   */
  function drawWarp(t: Tf): void {
    const z = pose.zoom, w = warpOf(t), lines = new Path2D(), rings = new Path2D(), inner = new Path2D(), fill = new Path2D();
    const n = Math.round(Math.sqrt(w.transf.length));
    if (caging() && w.transf.length > 1)
      w.transf.forEach((q, i) => {
        if (i === w.transf.length - 1 && w.editing) return;
        lines.moveTo(q[0], q[1]);
        lines.lineTo(...w.transf[(i + 1) % w.transf.length]!);
      });
    else if (!w.editing && !prefs.transformTool.custom && n * n === w.transf.length)
      w.transf.forEach((q, i) => {
        if (i % n !== n - 1) (lines.moveTo(q[0], q[1]), lines.lineTo(...w.transf[i + 1]!));
        if (i + n < w.transf.length) (lines.moveTo(q[0], q[1]), lines.lineTo(...w.transf[i + n]!));
      });
    const picked = new Set(warpPicked(w.transf, w.sel));
    w.transf.forEach(([x, y], i) => {
      rings.moveTo(x + 5 / z, y);
      rings.ellipse(x, y, 5 / z, 5 / z, 0, 0, Math.PI * 2);
      inner.moveTo(x + 4 / z, y);
      inner.ellipse(x, y, 4 / z, 4 / z, 0, 0, Math.PI * 2);
      if (picked.has(i)) (fill.moveTo(x + 4 / z, y), fill.ellipse(x, y, 4 / z, 4 / z, 0, 0, Math.PI * 2));
    });
    ox.save();
    ox.lineWidth = 1 / z;
    if (caging()) {
      // (the cage's sides as marching ants: white under black dashes)
      ox.strokeStyle = "#ffffff";
      ox.stroke(lines);
      ox.setLineDash([4 / z, 4 / z]);
    }
    ox.strokeStyle = "#000000";
    ox.stroke(lines);
    ox.setLineDash([]);
    ox.strokeStyle = "#ffffff";
    ox.stroke(rings);
    ox.strokeStyle = "#000000";
    ox.stroke(inner);
    ox.fillStyle = picked.size > 1 ? "#ff0000" : "#000000";
    ox.fill(fill);
    ox.restore();
  }
  /** The mesh, as the original draws it: its curved sides, its nodes (filled when picked) and, when shown, the handles on their lines. */
  function drawMesh(t: Tf): void {
    const z = pose.zoom, m = meshOf(t), sides = new Path2D(), lines = new Path2D(), rings = new Path2D(), small = new Path2D(), fill = new Path2D();
    const h = t.mdrag?.h ?? t.mhover, sel = new Set(t.msel ?? []);
    for (const s of segments(m)) {
      const [p0, p1, p2, p3] = segPoints(m, s);
      sides.moveTo(p0[0], p0[1]);
      sides.bezierCurveTo(p1[0], p1[1], p2[0], p2[1], p3[0], p3[1]);
    }
    const dot = (path: Path2D, q: readonly [number, number], r: number): void => (path.moveTo(q[0] + r / z, q[1]), path.ellipse(q[0], q[1], r / z, r / z, 0, 0, Math.PI * 2));
    for (let r = 0; r < m.h; r++)
      for (let c = 0; c < m.w; c++) {
        const n = nodeAt(m, c, r), on = (k: string): boolean => !!h?.ctl && h.ctl.c === c && h.ctl.r === r && h.ctl.k === k;
        dot(rings, n.n, 5);
        if (sel.has(nodeKey(c, r)) || on("n")) dot(fill, n.n, 4);
        if (!prefs.transformTool.meshShowHandles) continue;
        for (const [k, ok] of [["l", c > 0], ["r", c < m.w - 1], ["t", r > 0], ["b", r < m.h - 1]] as const) {
          if (!ok) continue;
          lines.moveTo(n.n[0], n.n[1]);
          lines.lineTo(n[k][0], n[k][1]);
          dot(small, n[k], 3);
          if (on(k)) dot(fill, n[k], 3);
        }
      }
    ox.save();
    ox.lineWidth = 3 / z;
    ox.strokeStyle = "#ffffff";
    ox.stroke(sides);
    ox.lineWidth = 1 / z;
    ox.strokeStyle = "#000000";
    ox.stroke(sides);
    ox.stroke(lines);
    ox.fillStyle = "#ffffff";
    ox.fill(rings);
    ox.fill(small);
    ox.stroke(rings);
    ox.stroke(small);
    ox.fillStyle = "#000000";
    ox.fill(fill);
    ox.restore();
  }
  /** The Liquify brush's outline at the pointer, as the original's: a circle of its size (with Rotate a mark of the way it turns). */
  function drawLiquify(t: Tf): void {
    const q = t.ldrag && !t.ldrag.resize ? t.ldrag.last : t.lhover;
    if (!q) return;
    const z = pose.zoom, r = liqOptions().size / 2, path = new Path2D();
    path.ellipse(q[0], q[1], r, r, 0, 0, Math.PI * 2);
    if (prefs.transformTool.liquifyMode === "rotate") {
      const k = liqOptions().reverse ? -1 : 1, s = Math.min(1, (2 * r) / 15);
      path.moveTo(q[0] + r - 3 * s, q[1] + 4 * s * k);
      path.lineTo(q[0] + r, q[1]);
      path.lineTo(q[0] + r + 3 * s, q[1] + 4 * s * k);
    }
    ox.save();
    ox.lineWidth = 2 / z;
    ox.strokeStyle = "#ffffff";
    ox.stroke(path);
    ox.lineWidth = 1 / z;
    ox.strokeStyle = "#000000";
    ox.stroke(path);
    ox.restore();
  }
  /** The cursor over the box: what a press would drag, as each of the original's transform modes says. Before a transform is begun, the
   *  pointing hand (a press begins it). */
  const transformCursor = (): string => {
    if (!tf) return "pointer";
    // (Liquify: none, its brush's circle is the pointer)
    if (liquifying()) return "none";
    if (meshing()) {
      const h = tf.mdrag?.h ?? tf.mhover, k = h?.mode;
      if (k === "split") return h!.seg ? (h!.seg.horiz ? "col-resize" : "row-resize") : h!.ctl && (h!.ctl.r === 0 || h!.ctl.r === meshOf(tf).h - 1) ? "col-resize" : "row-resize";
      // (a node, a handle or a side alone: the free mesh cursor; symmetric, a whole line or a patch: the locked one)
      if (k === "point" || k === "node" || k === "segment") return pictureCursor("mesh_cursor_free", [5, 5], "pointer");
      if (k === "pointSym" || k === "nodeLine" || k === "segmentSym" || k === "patch" || k === "patchLocked") return pictureCursor("mesh_cursor_locked", [5, 5], "pointer");
      return k === "multi" ? crossCursor() : k === "move" ? moveCursor() : k === "rotate" ? rotateCursor() : k === "scale" ? "ns-resize" : "default";
    }
    if (warping()) {
      const k = (tf.wdrag?.fn ?? tf.whover)?.kind;
      return k === "point" ? "pointer" : k === "multi" ? crossCursor() : k === "move" ? moveCursor() : k === "rotate" ? rotateCursor() : k === "scale" ? "ns-resize" : "default";
    }
    if (prefs.transformTool.mode === "perspective") {
      const ph = tf.pdrag?.fn ?? tf.phover;
      return !ph ? "default" : ph.kind === "move" ? moveCursor() : "pointer";
    }
    const h = tf.drag?.fn ?? tf.hover ?? null;
    if (!h) return "default";
    if (h === "move") return moveCursor();
    if (h === "pivot") return "pointer";
    // (turned in the plane, or about X and Y with Ctrl: the original's turn cursor both)
    if (h === "rotate" || h === "perspective") return rotateCursor();
    const b = tf.bounds, pt = (fx: number, fy: number): [number, number] => {
      const q = matrix().transformPoint(new DOMPoint(...tfm.mapA(tf!.args, tfm.handlePoint(b, fx, fy))));
      return [q.x, q.y];
    };
    if (h.endsWith("Shear")) {
      // (the slant cursor along the side it slants, turned as the side is on the screen, as the original's)
      const ends: Record<string, [[number, number], [number, number]]> = { bottomShear: [[0, 1], [1, 1]], rightShear: [[1, 1], [1, 0]], topShear: [[1, 0], [0, 0]], leftShear: [[0, 0], [0, 1]] };
      const [f0, f1] = ends[h]!, p0 = pt(...f0), p1 = pt(...f1);
      return pictureCursor("shear_cursor", null, "move", (Math.atan2(p1[1] - p0[1], p1[0] - p0[0]) * 180) / Math.PI);
    }
    // (a scale handle: the resize arrow from the box's middle toward it on the screen, in eighths, as the original's)
    const at: Record<string, [number, number]> = { top: [0.5, 0], bottom: [0.5, 1], left: [0, 0.5], right: [1, 0.5], topLeft: [0, 0], topRight: [1, 0], bottomLeft: [0, 1], bottomRight: [1, 1] };
    const c = pt(0.5, 0.5), q = pt(...at[h]!);
    const ang = (Math.atan2(q[1] - c[1], q[0] - c[0]) + 2 * Math.PI) % (2 * Math.PI);
    const oct = Math.round((ang * 4) / Math.PI) % 8;
    return ["ew-resize", "nwse-resize", "ns-resize", "nesw-resize"][oct % 4]!;
  };
  /** The Reference Images tool's menu at the pointer, as the original's Reference Image Actions. */
  function refMenu(e: PointerEvent): void {
    const at0 = stage.querySelector<HTMLElement>("[data-menu-at]")!, r = stage.getBoundingClientRect();
    at0.style.setProperty("--pt-at-x", `${e.clientX - r.left}px`);
    at0.style.setProperty("--pt-at-y", `${e.clientY - r.top}px`);
    host.menu(at0, "Reference Image Actions", refTool.menuRows());
  }
  function transformMenu(e: PointerEvent): void {
    const at0 = stage.querySelector<HTMLElement>("[data-menu-at]")!, r = stage.getBoundingClientRect();
    at0.style.setProperty("--pt-at-x", `${e.clientX - r.left}px`);
    at0.style.setProperty("--pt-at-y", `${e.clientY - r.top}px`);
    host.menu(at0, "Transform Tool Actions", [
      { name: "Free", icon: "scaling", hint: "", checked: prefs.transformTool.mode === "free", does: ["transformOptions", { mode: "free" }] },
      { name: "Perspective", icon: "perspective", hint: "", checked: prefs.transformTool.mode === "perspective", does: ["transformOptions", { mode: "perspective" }] },
      { name: "Warp", icon: "warpGrid", hint: "", checked: prefs.transformTool.mode === "warp", does: ["transformOptions", { mode: "warp" }] },
      { name: "Cage", icon: "cage", hint: "", checked: caging(), does: ["transformOptions", { mode: "cage" }] },
      { name: "Liquify", icon: "push", hint: "", checked: liquifying(), does: ["transformOptions", { mode: "liquify" }] },
      { name: "Mesh", icon: "bezierMesh", hint: "", checked: meshing(), does: ["transformOptions", { mode: "mesh" }] },
      // (the free transform's own rows only in Free mode, as the original's)
      ...(prefs.transformTool.mode !== "free"
        ? []
        : [
            { name: "Mirror Horizontal", icon: "flipHorizontal", hint: "", sep: true, does: ["transformOptions", { flip: "x" }] as const },
            { name: "Mirror Vertical", icon: "flipVertical", hint: "", does: ["transformOptions", { flip: "y" }] as const },
            { name: "Rotate 90 degrees Clockwise", icon: "rotateCwSquare", hint: "", does: ["transformOptions", { turn: "cw" }] as const },
            { name: "Rotate 90 degrees CounterClockwise", icon: "rotateCcw", hint: "", does: ["transformOptions", { turn: "ccw" }] as const },
            { name: "Keep Aspect Ratio", icon: "lock", hint: "", sep: true, checked: prefs.transformTool.keepAspect, does: ["transformOptions", { keepAspect: !prefs.transformTool.keepAspect }] as const },
          ]),
      { name: "Apply", icon: "check", hint: "", sep: true, does: ["transformApply"] },
      { name: "Reset", icon: "rotateCcw", hint: "", does: ["transformReset"] },
    ]);
  }

  /** The selection tools' menu, as the original's Selection Actions: only the rows this app does (the rest are on the checklist). */
  function selectMenu(e: PointerEvent): void {
    const at0 = stage.querySelector<HTMLElement>("[data-menu-at]")!, r = stage.getBoundingClientRect();
    at0.style.setProperty("--pt-at-x", `${e.clientX - r.left}px`);
    at0.style.setProperty("--pt-at-y", `${e.clientY - r.top}px`);
    const has = !!painting?.selectionAlpha(), act = (a: PaintingAction): string => PAINTING_ACTIONS[a].icon;
    const rows: PaintMenuRow[] = [
      { name: "Select all", icon: act("selectAll"), hint: "", does: ["selectAll"] },
      { name: "Deselect", icon: act("selectNone"), hint: "", does: ["selectNone"] },
      { name: "Reselect", icon: act("reselect"), hint: "", does: ["reselect"] },
      { name: "Invert selection", icon: act("selectInvert"), hint: "", does: ["selectInvert"] },
      { name: "Cut selection to new layer", icon: act("layerFromSelection"), hint: "", does: ["layerFromSelection", { cut: true }], sep: true },
      { name: "Copy selection to new layer", icon: act("layerFromSelection"), hint: "", does: ["layerFromSelection", { cut: false }] },
      ...(has
        ? [{
            name: "Transform", icon: "scaling", hint: "", sep: true,
            sub: [
              { name: "Grow selection…", icon: act("selectGrow"), hint: "", does: ["selectGrow", { ask: true }] },
              { name: "Shrink selection…", icon: act("selectShrink"), hint: "", does: ["selectShrink", { ask: true }] },
              { name: "Border selection…", icon: act("selectBorder"), hint: "", does: ["selectBorder", { ask: true }] },
              { name: "Smooth", icon: act("selectSmooth"), hint: "", does: ["selectSmooth"] },
              { name: "Feather selection…", icon: act("selectFeather"), hint: "", does: ["selectFeather", { ask: true }] },
            ],
          } as PaintMenuRow]
        : []),
      { name: "Trim to selection", icon: act("cropToSelection"), hint: "", does: ["cropToSelection"], sep: true, ...(has ? {} : { off: "There is no selection." }) },
    ];
    host.menu(at0, "Selection Actions", rows);
  }

  /** The clone brush's source point (Ctrl+click), the layer it was picked on, and the offset taken at the first stroke after it. */
  let clone: { at: readonly [number, number]; layer: string; offset: readonly [number, number]; stale: boolean } | null = null;
  /** The clone brush's source for a stroke beginning at (x, y), its offset taken now when the source is new or reset each stroke, as the
   *  original's; another brush: none. */
  const cloneFor = (b: Brush, x: number, y: number): StrokeStyle["clone"] | string => {
    if (b.kind !== "clone") return undefined;
    if (!clone) return "Ctrl+click where the clone brush copies from first.";
    if (clone.stale || b.clone?.resetSource) clone = { ...clone, offset: [x - clone.at[0], y - clone.at[1]], stale: false };
    return { offset: clone.offset, at: clone.at, layer: clone.layer };
  };
  function startStroke(e: PointerEvent): void {
    // (begun while the last stroke still paints its rest: it waits its turn, its pen read as it comes and previewed at once; painting
    // that rest first held the app)
    const behind = turns.length > 0;
    if (!behind) settle();
    const p = painting;
    if (!p) return;
    if (lifted) {
      // (its command did not take it: thrown away)
      lifted.s.cancel();
      lifted = null;
    }
    const [hx, hy] = toPainting(e.clientX, e.clientY);
    const multiHands = tool === "multibrush" ? handsFor(prefs.multibrush, multiOrigin(), { subs: multi.subs, box: multiBox(), start: [hx, hy], rand: Math.random }) : undefined;
    // (the mirror lines mirror each of the Multibrush's copies too)
    const hands = copies([hx, hy], multiHands);
    const cloneFrom = cloneFor(brush(), hx, hy);
    if (typeof cloneFrom === "string") return flash(cloneFrom);
    const style: StrokeStyle = { ...styleNow(), ...(hands ? { hands } : {}), ...(cloneFrom ? { clone: cloneFrom } : {}) };
    // (the small copy for the preview, of the painting before this stroke)
    if (!behind) copyBefore();
    const why = behind ? null : p.begin(style);
    if (typeof why === "string") return flash(why);
    const s = why;
    // (the line calmed as Tool Options say; the stabilizer samples on a clock while the pen is down, so the line catches up when it rests)
    // (the Dynamic Brush smooths as the original's own defaults, not as the freehand brush's Tool Options say)
    const smooth = new Smoother(tool === "dyna" ? cleanSmoothing(undefined) : prefs.smoothing, pose.zoom);
    // (snapped to the assistants where Snap to Assistants is on, as the original's: from where the stroke began)
    const begin = toPainting(e.clientX, e.clientY);
    snapper.end();
    const [x, y] = snapPoint(begin, begin);
    const dyna = tool === "dyna" ? new Dyna(prefs.dyna, p.width, p.height, x, y) : null;
    strokeT0 = e.timeStamp;
    const pt = [x, y, pressureOf(e), ...penRest(e)] as unknown as StrokePoint;
    const ticker = smooth.ticking ? window.setInterval(() => live?.smooth === smooth && feed(live, smooth.tick(performance.now())), 15) : 0;
    // (an airbrush paints while the pen rests: the pen's last point again, at the time now, twice as often as its rate, as the original)
    const air = brush().airbrush;
    const airTimer = air
      ? window.setInterval(() => {
          if (live?.smooth !== smooth) return;
          const q = [...live.last] as unknown as StrokePoint;
          (q as unknown as number[])[3] = Math.max(0, Math.round(performance.now() - strokeT0));
          feed(live, smooth.push(q, performance.now()));
        }, Math.max(1, Math.floor((1000 / Math.max(1, air.rate)) * 0.5)))
      : 0;
    live = { s, style, pre: null, fed: [], preBox: null, preEnded: false, smooth, ticker, airTimer, hands, dyna, token: `s${++strokeCount}${Date.now().toString(36)}`, pointer: e.pointerId, last: pt, begin, queue: [], came: [], layingCame: 0, laid: 0, showRate: 1e6, frame: 0 };
    if (s) s.holdShow = true;
    turns.push(live);
    if (behind) startPreview(live);
    feed(live, smooth.start(pt, performance.now()));
    redraw();
  }
  function moveStroke(e: PointerEvent): void {
    if (!live || e.pointerId !== live.pointer) return;
    const evs = typeof e.getCoalescedEvents === "function" ? e.getCoalescedEvents() : [];
    const pts: StrokePoint[] = [], now = performance.now();
    for (const ev of evs.length ? evs : [e]) {
      let [x, y] = snapPoint(toPainting(ev.clientX, ev.clientY), live.begin);
      if (live.dyna) {
        // (the stroke goes where the weight is pulled to, and not at all while it does not move)
        const w = live.dyna.push(x, y);
        if (!w) continue;
        [x, y] = w;
      }
      const q = [x, y, pressureOf(ev), ...penRest(ev)] as unknown as StrokePoint;
      live.last = q;
      pts.push(...live.smooth.push(q, now));
    }
    feed(live, pts); // (painted at the next frame; its box drawn again when the painting says it changed)
  }
  /** How long the last lift took, in ms: the command reaching the view, the stroke kept, the preferences, the panels (for the speed test). */
  let lift = { sent: 0, stroke: 0, prefs: 0, panels: 0 };
  let liftAt = 0;
  /** The colorize mask's switch turned the other way while a stroke is painted (Ctrl+Shift, Alt+Shift), put back when it ends. */
  let czFlip: { cz: ColorizeMeta; key: "edit" | "showColoring"; was: boolean } | null = null;
  function endStroke(e: PointerEvent | null): void {
    try {
      strokeEnd(e);
    } finally {
      // (put back after the stroke is kept: one painted with Edit key strokes turned on is kept as a key stroke)
      if (czFlip) {
        czFlip.cz[czFlip.key] = czFlip.was;
        czFlip = null;
        colorizeSoon();
        redraw();
      }
    }
  }
  function strokeEnd(e: PointerEvent | null): void {
    if (!live) return;
    const l = live;
    window.clearInterval(l.ticker);
    window.clearInterval(l.airTimer);
    const [x, y] = e ? (l.dyna ? [l.last[0], l.last[1]] : snapPoint(toPainting(e.clientX, e.clientY), l.begin)) : [0, 0];
    // (what waits is painted now, then the last points, and shown: the stroke kept is all of it)
    // (what still waits is painted frame by frame as while painting, the view going on; the stroke is kept once it is all painted, or
    // at once when anything else is done first: `settle`)
    feed(l, l.smooth.finish(e ? ([x, y, l.last[2], ...penRest(e)] as unknown as StrokePoint) : null, performance.now()));
    snapper.end();
    liftAt = performance.now();
    live = null;
    // (its preview's stroke ended there, for the next one's to see it)
    const v = pv;
    if (l.pre && v) {
      const pre = l.pre;
      v.p.change("Preview", () => void pre.end(), 1);
      l.preEnded = true;
      if (!v.frame) v.frame = requestAnimationFrame(showPreview);
    }
    // (one that waits its turn is painted once the ones before it are kept)
    if (!l.s) return;
    finishing = l;
    paintQueue(l);
  }
  /** The lifted stroke painted to its end now, and kept: before anything else reads or changes the painting. */
  function settle(): void {
    // (and the strokes that waited for it, each begun as the one before is kept: they are all painted as they were drawn)
    for (let guard = 0; finishing && guard < 1000; guard++) paintQueue(finishing, true);
  }
  /** The lifted stroke, all painted, kept by its command: its points, and the token that says this view painted it already. */
  function keepStroke(l: Live): void {
    finishing = null;
    if (!l.s) return;
    lifted = { s: l.s, token: l.token };
    // (its preview let go first: the stroke shown in full replaces it, the picture made again where the preview was)
    const was = l.preBox;
    turns.splice(turns.indexOf(l), 1);
    dropPreview(l);
    // (made again while the stroke still stands in for its layer: only its layer and those over it drawn there, the rest from what is
    // kept under it; made again once it was kept, every layer was drawn there)
    if (was) l.s.showIn(was);
    const r2 = (v: number | undefined): number => Math.round((v ?? 0) * 100) / 100;
    host.runCommand("stroke", { points: l.s.points.map((q) => (q.length > 3 ? [r2(q[0]), r2(q[1]), Math.round(q[2] * 1000) / 1000, ...q.slice(3).map(r2)] : [r2(q[0]), r2(q[1]), Math.round(q[2] * 1000) / 1000])), token: l.token, ...(l.hands ? { hands: l.hands } : {}), ...(l.dyna ? { dynamic: true } : {}) });
    // (its command did not keep it: the picture made again there as it is)
    if (was && lifted?.token === l.token) painting?.recompose(was);
    runAfter(l);
    nextTurn();
  }
  /** The next stroke that waited its turn begun in full, its points so far painted from the next frame (at once when settling). */
  function nextTurn(): void {
    const p = painting;
    while (turns.length) {
      const l = turns[0]!, s = p?.begin(l.style);
      if (s && typeof s !== "string") {
        s.holdShow = true;
        l.s = s;
        if (l === live) l.frame = requestAnimationFrame(() => paintQueue(l));
        else (finishing = l), paintQueue(l);
        return;
      }
      // (it cannot be painted now: the layer was locked or hidden meanwhile)
      if (typeof s === "string") flash(s);
      turns.shift();
      const box = l.preBox;
      if (l === live) cancelStroke();
      // (its preview stays on the small copy, the stroke never kept: the copy made again)
      if (l.pre) (dropPreview(l), dropCopy());
      dropPreview(l);
      if (box) p?.recompose(box);
      runAfter(l);
    }
  }
  /** A lifted stroke not kept yet (painting in full, or waiting its turn) thrown away, its preview with it; the next one begun. */
  function takeBackStroke(l: Live): Done {
    turns.splice(turns.indexOf(l), 1);
    const was = finishing === l;
    if (was) finishing = null;
    cancelPaint(l);
    l.s?.cancel();
    const box = l.preBox;
    // (what its preview painted on the small copy: the copy made again)
    if (l.pre) (dropPreview(l), dropCopy());
    dropPreview(l);
    if (box) painting?.recompose(box);
    runAfter(l);
    if (was) nextTurn();
    redraw();
    return { ok: true, what: "Stroke" };
  }
  function cancelStroke(): void {
    if (!live) return;
    const l = live;
    window.clearInterval(l.ticker);
    window.clearInterval(l.airTimer);
    cancelPaint(l);
    l.s?.cancel();
    live = null;
    const box = l.preBox;
    if (turns.includes(l)) turns.splice(turns.indexOf(l), 1);
    if (l.pre) {
      l.pre.cancel();
      // (what its preview painted on the small copy: the copy made again)
      dropPreview(l);
      dropCopy();
    }
    dropPreview(l);
    if (box) painting?.recompose(box);
    runAfter(l);
    if (l.s) nextTurn();
    redraw();
  }

  // ---- pointers
  let sizing: { x: number; size: number } | null = null;
  /** The colour sampler held down: where (the stage's px, and the painting's), the colour there and the one before (shown side by side). */
  /** A held quick pick: where, the colour under it and the one before; `from` and `second` only for the Ctrl keys (else the Color
   *  Sampler's own options, into the foreground). */
  let sampling: { x: number; y: number; px: number; py: number; cur: string; base: string; /** The colour the last sample was blended into: the drag's samples before it. */ mix: string; from?: "merged" | "layer"; second?: boolean } | null = null;
  const sampleAt = (e: PointerEvent, how?: { from: "merged" | "layer"; second: boolean }): void => {
    const r = stage.getBoundingClientRect(), [px, py] = toPainting(e.clientX, e.clientY);
    const so = prefs.sampler, from = how?.from ?? sampling?.from ?? so.from, second = how?.second ?? sampling?.second ?? false;
    const got = painting?.sampleAt(px, py, so.radius, from === "layer" ? painting.active ?? undefined : undefined);
    // (dragged, each sample blends into the colour the ones before it made, as the original's: a low Blend gathers the colours passed over)
    // (where nothing is painted the drag's colour stays, and the point taken at the end is still the last one with a colour)
    const base = sampling?.base ?? (second ? prefs.second : prefs.colour), mix = sampling?.cur ?? base, hit = !!(got && got[3]) || !sampling;
    const cur = got && got[3] ? host.blendSample(mix, got, so.blend) : mix;
    sampling = { x: e.clientX - r.left, y: e.clientY - r.top, px: hit ? px : sampling!.px, py: hit ? py : sampling!.py, cur, base, mix: hit ? mix : sampling!.mix, ...(how ? { from: how.from, second: how.second } : sampling?.from ? { from: sampling.from, second: !!sampling.second } : {}) };
    redrawOver();
  };
  /** The tools a quick pick works on, as the original's paint tools: the brushes, the shapes, Fill and Gradient. */
  const picksColour = (t: Tool): boolean => freehand(t) || BRUSH_SHAPES.has(t) || t === "fill" || t === "gradient";
  /** What the keys held pick with a press of a paint tool, as Settings › Painting binds them (the original's Canvas Input Settings:
   *  Ctrl the whole picture, Ctrl+Alt the current layer); null when they pick nothing, or the tool does not pick. */
  const pickFor = (e: { ctrlKey: boolean; altKey: boolean; shiftKey: boolean; metaKey?: boolean }): "merged" | "layer" | null => {
    if (e.shiftKey || !picksColour(tool)) return null;
    const ctrl = e.ctrlKey || !!e.metaKey, held = ctrl ? (e.altKey ? "ctrlAlt" : "ctrl") : e.altKey ? "alt" : "";
    if (!held || (ctrl && freehand(tool) && brush().kind === "clone")) return null; // (the clone brush's Ctrl sets its source)
    return host.setting("pickLayer") === held ? "layer" : (host.setting("pickMerged") ?? "ctrl") === held ? "merged" : null;
  };
  const notePickKeys = (e: { ctrlKey: boolean; altKey: boolean; shiftKey: boolean; metaKey?: boolean }): void => {
    const keysWere = `${+keysNow.ctrlKey}${+keysNow.metaKey}${+keysNow.altKey}${+keysNow.shiftKey}`;
    keysNow.ctrlKey = e.ctrlKey;
    keysNow.metaKey = !!e.metaKey;
    keysNow.altKey = e.altKey;
    keysNow.shiftKey = e.shiftKey;
    const from = pickFor(e), now = !space && !figure && from !== null;
    if (now === pickHeld && (!now || from === pickFrom)) {
      // (the keys changed what a press would do: a selection's action, the zoom's way)
      if (keysWere !== `${+keysNow.ctrlKey}${+keysNow.metaKey}${+keysNow.altKey}${+keysNow.shiftKey}`) placeCursor();
      return;
    }
    pickHeld = now;
    if (from) pickFrom = from;
    drawOutline(); // (the outline hidden while they are held, back when let go; it places the cursor)
  };
  let space = false;
  const touches = new Map<number, { x: number; y: number }>();
  let pinch: { d: number; a: number; mx: number; my: number; zoom: number; angle: number; cx: number; cy: number; at: number; moved: boolean } | null = null;
  let hold = 0;

  // commands: painting.stroke, painting.select, painting.pickColour, painting.size (each at the end of its gesture)
  // commands: painting.referenceTransform (a double-click on a reference image's round turn handle: straight again, as on the canvas)
  surface.addEventListener("dblclick", (e) => {
    if (tool === "refImages") refTool.double(e);
  });
  surface.addEventListener("pointerdown", (e) => {
    surface.focus({ preventScroll: true });
    if (e.pointerType === "pen") penSeen = Date.now();
    // (the pen's eraser end down: its own brush, the pen's tip again: the pen's, as the original's eraser preset; buttons 32 is the eraser)
    if (e.pointerType === "pen" && ((e.buttons & 32) !== 0) !== onEraserEnd) host.runCommand("eraserPreset", {});
    if (e.pointerType === "touch") {
      // (Settings › Painting › Touch painting, as the original's: Auto paints with a finger until a pen is used, then a finger moves the view)
      const touchPaints = host.setting("touchPainting");
      if (touchPaints === "off" || (touchPaints !== "on" && penSeen > 0)) return touchNav(e);
      touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (touches.size === 2) {
        cancelStroke();
        clearTimeout(hold);
        startPinch();
        return;
      }
      if (touches.size > 2) return;
      // a long press with one finger: the brush pie (lifting the finger picks)
      hold = window.setTimeout(() => {
        if (live && (live.s?.points.length ?? 0) + live.queue.length < 4) {
          cancelStroke();
          quick.openPie("pie.brushes", e.clientX, e.clientY);
        }
      }, 550);
    }
    if (e.button === 2 && figure?.kind === "bezier") {
      // (the right button takes the last point back while a path is drawn, as the original's; the pie only before)
      e.preventDefault();
      bezierRemoveLast();
      return;
    }
    if (e.button === 2 && tool === "zoom") {
      capture(e.pointerId);
      e.preventDefault();
      return startFigure(e);
    }
    if (e.button === 2 && tool === "transform" && !space) {
      // (the Transform tool's own menu in place of the pie, as the original's: it opens when the button is let go)
      e.preventDefault();
      capture(e.pointerId);
      transformMenuPress = true;
      return;
    }
    if (tool === "refImages" && !space && (e.button === 0 || e.button === 2)) {
      // (the Reference Images tool: a press picks, moves, sizes, turns or slants; the right button turns round the hot point on a
      // corner, and elsewhere opens its menu when let go, as the original's)
      e.preventDefault();
      capture(e.pointerId);
      refTool.press(e);
      if (e.button === 2 && !refTool.busy) refMenuPress = true;
      return;
    }
    if (e.button === 2 && tool === "crop" && !space) {
      // (the Crop tool's own menu in place of the pie, as the original's: it opens when the button is let go)
      e.preventDefault();
      capture(e.pointerId);
      cropMenuPress = true;
      return;
    }
    if (e.button === 2 && figure?.kind !== "points" && (SELECT_TOOLS as readonly string[]).includes(tool) && !space) {
      // (a selection tool's own menu in place of the pie, as the original's Selection Actions: it opens when the button is let go)
      e.preventDefault();
      capture(e.pointerId);
      selectMenuPress = true;
      return;
    }
    if (e.button === 2 && figure?.kind === "points") {
      // (while a polygon or polyline is drawn the right button takes its last point back, as the original's)
      e.preventDefault();
      host.runCommand("shapeUndoPoint");
      return;
    }
    const picks = (e.button === 0 || e.button === 2) && !space && !figure ? pickFor(e) : null;
    if (picks) {
      // (as the original's default keys, set in Settings › Painting: Ctrl and a press takes the colour of the whole picture, with Alt the
      // current layer's; the right button sets the second colour; held, it samples where it goes, taken when let go)
      capture(e.pointerId);
      sampleAt(e, { from: picks, second: e.button === 2 });
      e.preventDefault();
      return;
    }
    if (e.button === 2) {
      // the right button: the pie Settings > Painting names, at the pointer; letting go of the button picks
      const id = String(host.setting("rightClick") ?? "pie.brushes");
      if (id !== "none") quick.openPie(id, e.clientX, e.clientY);
      capture(e.pointerId);
      return;
    }
    if (e.button === 1 || space || (tool === "pan" && e.button === 0)) {
      // (the original's: Space or the middle button moves the view; with Ctrl it zooms at the press, Ctrl and Alt a level at a time;
      // with Shift it turns, Shift and Alt 15 degrees at a time)
      const mode = viewMode(e, e.button === 1 || space);
      const m = stageMidOnPage();
      pan = { x: e.clientX, y: e.clientY, cx: pose.cx, cy: pose.cy, mode, zoom: pose.zoom, steps: 0, a0: Math.atan2(e.clientY - m.y, e.clientX - m.x), angle: pose.angle, snapped: false };
      capture(e.pointerId);
      placeCursor();
      e.preventDefault();
      return;
    }
    if (e.button !== 0) return;
    capture(e.pointerId);
    // (a guide within reach is taken hold of, whatever the tool, as the original's)
    // (a mirror line's handle first, whatever the tool, as the original's decoration takes the press before the tool)
    if (mirrorAxes.press(e)) return;
    if (guidesView.press(e)) return;
    if (tool === "assistant") return assistTool.press(e);
    if (tool === "colorize" && painting?.find(painting.active)?.node.mask !== "colorize") {
      // (on a layer, as the original's: a press makes its colorize mask, or picks the one it has)
      host.runCommand("colorizeMask");
      return;
    }
    if (freehand(tool) && brush().kind === "clone" && (e.ctrlKey || e.metaKey)) {
      const [x, y] = toPainting(e.clientX, e.clientY);
      host.runCommand("cloneSource", { x, y, keepLayer: e.altKey });
      return;
    }
    if (freehand(tool) && e.altKey && !e.shiftKey) {
      // (as the original's: held down it samples where it goes, its preview by the pointer; the colour is taken when let go)
      capture(e.pointerId);
      sampleAt(e);
      return;
    }
    if (tool === "multibrush" && multiPress(e)) return;
    if (tool === "colorize" && e.shiftKey && (e.ctrlKey || e.metaKey || e.altKey)) {
      // (as the original's: Ctrl+Shift paints with Edit key strokes turned the other way, Alt+Shift with Show output, until let go;
      // only the view: nothing is kept)
      const cz = painting?.find(painting.active)?.node.colorize;
      if (cz) {
        const key = e.altKey ? "showColoring" : "edit";
        // (Edit key strokes turned off while painting: the stroke starts first, as one may only start on key strokes shown)
        const after = key === "edit" && cz.edit;
        const flip = (): void => {
          czFlip = { cz, key, was: cz[key] };
          cz[key] = !cz[key];
          colorizeSoon();
          redraw();
        };
        if (!after) flip();
        startStroke(e);
        if (after && live) flip();
        return;
      }
    }
    // (Shift held as the press begins sizes the brush, as the original's, on the tools that paint with it: the brushes and, before a shape is
    // begun, the shape tools; Shift pressed during a shape's drag still keeps it square or straight)
    if (e.shiftKey && (freehand(tool) || (BRUSH_SHAPES.has(tool) && !figure))) {
      sizing = { x: e.clientX, size: sizeOf(brush()) };
      surface.classList.add("is-sizing");
      return;
    }
    // (a stroke begun while the last one still paints its rest waits for it, its pen kept: finishing that rest at once held the app)
    if (freehand(tool)) return startStroke(e);
    if (tool === "move") return startMove(e);
    if (tool === "transform" && e.button === 0) {
      if (!tf && !transformStart()) return;
      if (meshing()) {
        const t = tf!, m = meshOf(t), q = at(e), mods = { shift: e.shiftKey, ctrl: e.ctrlKey || e.metaKey, alt: e.altKey }, sel = (t.msel ??= []);
        const h = meshHover(m, q, 8 / pose.zoom, mods, meshOptions(), sel);
        if (!h) return;
        if (h.mode === "split") {
          meshSplit(m, h, q, 8 / pose.zoom);
          t.msel = [];
          transformPreview();
          return redrawOver();
        }
        if (h.mode === "multi") {
          // (Ctrl and a click picks nodes, or a side's two, or lets them go, as the original's)
          const keys = h.ctl ? [nodeKey(h.ctl.c, h.ctl.r)] : [nodeKey(h.seg!.c, h.seg!.r), h.seg!.horiz ? nodeKey(h.seg!.c + 1, h.seg!.r) : nodeKey(h.seg!.c, h.seg!.r + 1)];
          t.msel = keys.every((k) => sel.includes(k)) ? sel.filter((k) => !keys.includes(k)) : [...new Set([...sel, ...keys])];
          return redrawOver();
        }
        if ((h.mode === "node" || h.mode === "point" || h.mode === "pointSym") && !(sel.length > 1 && sel.includes(nodeKey(h.ctl!.c, h.ctl!.r)))) t.msel = [nodeKey(h.ctl!.c, h.ctl!.r)];
        if (h.mode === "nodeLine") {
          const { c, r } = h.ctl!, down = r === 0 || r === m.h - 1;
          t.msel = down ? Array.from({ length: m.h }, (_, i) => nodeKey(c, i)) : Array.from({ length: m.w }, (_, i) => nodeKey(i, r));
        }
        // (moved, turned or scaled about the picked nodes when there are several, else the whole mesh)
        const picked = (t.msel ?? []).map((k) => k.split(",").map(Number) as [number, number]);
        const box = picked.length > 1 ? (() => { const ps = picked.map(([c, r]) => nodeAt(m, c, r).n); return { x0: Math.min(...ps.map((p) => p[0])), y0: Math.min(...ps.map((p) => p[1])), x1: Math.max(...ps.map((p) => p[0])), y1: Math.max(...ps.map((p) => p[1])) }; })() : meshBounds(m);
        t.mdrag = { h, last: q, click: q, start: cloneMesh(m), center: [(box.x0 + box.x1) / 2, (box.y0 + box.y1) / 2], size: Math.max(1, box.x1 - box.x0, box.y1 - box.y0) };
      } else if (liquifying()) {
        // (Shift and a drag sizes the brush, as the original's)
        tf!.ldrag = e.shiftKey ? { last: at(e), left: 0, painted: false, resize: { x0: e.clientX, size0: liqOptions().size } } : { last: at(e), left: Math.max(0.5, (liqOptions().spacing * liqOptions().size) / 3), painted: false };
      } else if (warping()) {
        const t = tf!, w = warpOf(t), q = at(e), fn = warpFnAt(w.transf, w.editing, q, 8 / pose.zoom, e.ctrlKey || e.metaKey);
        if (!fn) return;
        if (fn.kind === "add") {
          // (a new point, kept inside the box, as the original's)
          const b = t.bounds, np: tfm.Pt = caging() ? q : [Math.min(b.x1, Math.max(b.x0, q[0])), Math.min(b.y1, Math.max(b.y0, q[1]))];
          w.orig.push(np);
          w.transf.push([np[0], np[1]]);
          t.wdrag = { fn: { kind: "point", i: w.orig.length - 1 }, last: q, at0: np };
        } else {
          if (fn.kind === "point") w.sel = [fn.i];
          else if (fn.kind === "multi") w.sel = w.sel.includes(fn.i) ? w.sel.filter((i) => i !== fn.i) : [...w.sel, fn.i];
          t.wdrag = { fn, last: q, at0: q };
        }
      } else if (prefs.transformTool.mode === "perspective") {
        const q = at(e), fn = perspHandleAt(tf!, q, 8 / pose.zoom);
        if (!fn) return;
        tf!.pdrag = { fn, from: q, click: tf!.persp };
      } else {
        // (Ctrl and a drag turns it about X and Y, as the original's)
        const q = prePersp(tf!, at(e)), fn: tfm.Handle = e.ctrlKey || e.metaKey ? "perspective" : tfm.handleAt(tf!.args, tf!.bounds, q, 8 / pose.zoom);
        tf!.drag = { fn, from: q, click: tf!.args };
      }
      capture(e.pointerId);
      placeCursor();
      return redrawOver();
    }
    if (tool === "crop") return cropPress(e);
    if (tool === "enclose") return enclosePress(e);
    if (tool === "smartPatch") {
      const why = painting?.whyNotPaint();
      if (why) return flash(why);
      patchPts = [at(e)];
      return redrawOver();
    }
    if (tool === "line" || tool === "rectangle" || tool === "oval" || tool === "polygon" || tool === "polyline" || tool === "gradient" || tool === "zoom" || tool === "measure" || tool === "bezier" || tool === "path") return startFigure(e);
    // (a polygonal selection's keys count at its first click only: later Shift+clicks end it)
    if (!((tool === "polygonal" || tool === "bezierSelect") && figure) && !(tool === "magnetic" && mag)) selectMode = pressMode(e);
    if (tool === "rect" || tool === "ellipse" || tool === "polygonal" || tool === "bezierSelect") return startFigure(e);
    if (tool === "magnetic") {
      capture(e.pointerId);
      return magPress(e);
    }
    if (tool === "fill") {
      // (as the original's: Shift fills similar regions (or, when that is the mode, the selection), Alt a contiguous region (or the selection))
      const m = prefs.fill.mode, mode = e.shiftKey && !e.altKey ? (m === "similar" ? "selection" : "similar") : e.altKey && !e.shiftKey ? (m === "contiguous" ? "selection" : "contiguous") : m;
      const [x, y] = toPainting(e.clientX, e.clientY);
      fillPress = { x: e.clientX, y: e.clientY, mode, dragging: false };
      host.runCommand("floodFill", { x, y, mode });
      return;
    }
    if (tool === "contiguous" || tool === "similar") {
      const [x, y] = toPainting(e.clientX, e.clientY);
      host.runCommand(tool === "contiguous" ? "selectContiguous" : "selectSimilar", { x, y, mode: selectMode });
      selectMode = "replace";
      return;
    }
    if (tool !== "lasso") return;
    shape = { kind: tool, pts: [toPainting(e.clientX, e.clientY)] };
    syncValues();
  });
  /** A press of the Fill tool: where it began, the fill it makes, and whether it is a drag yet. */
  let fillPress: { x: number; y: number; mode: FillOptions["mode"]; dragging: boolean } | null = null;
  /** What a drag of the Fill tool keeps: the reference pixels it began with, the regions filled, the first colour, its undo step. */
  let fillRun: { ref: Pixels; drag: FillDrag; key: string } | null = null;
  // ---- the move tool: the active layer's pixels (or the selected ones) follow the drag; let go, it is one step to undo
  /** The box of what a layer shows (a paint, fill or adjustment layer by its pixels, a clone by its source's where it is placed, a group by
   *  all it holds that is seen), for equal spacing as it moves; null when nothing is there. */
  function seenBox(p: Painting, n: LayerMeta): Box | null {
    let b: Box | null = null;
    if (n.kind === "clone") {
      const s = n.source ? p.contentBox(n.source) : null, at = n.cloneAt ?? { x: 0, y: 0 };
      if (s) b = { x0: s.x0 + at.x, y0: s.y0 + at.y, x1: s.x1 + at.x, y1: s.y1 + at.y };
    } else if (n.kind !== "group") b = p.contentBox(n.id);
    for (const c of n.children ?? []) {
      if (!c.visible) continue;
      const cb = seenBox(p, c);
      if (cb) b = unite(b, cb);
    }
    return b;
  }
  /** What equal spacing needs for one move: the moving box at its start, the others (the painting's edges, the layers seen but those that move). */
  function moveGapOf(p: Painting, box: Box, own: ReadonlySet<string>): MoveGap {
    return { box, targets: snapBoxesOf(p, own), marks: null, heldX: null, heldY: null };
  }
  /** The move (whole painting px) caught by equal spacing, as the canvas's Select tool catches (Ctrl: no catch); the gaps it shows kept for the sheet over the painting. */
  function gapMove(g: MoveGap, dx: number, dy: number, off: boolean, whole = true): [number, number] {
    g.marks = null;
    if (off) return [dx, dy];
    const b = g.box, reach = host.gaps.reach() / pose.zoom;
    const sx = g.targets.map((t) => ({ min: t.x0, max: t.x1, lo: t.y0, hi: t.y1 })), sy = g.targets.map((t) => ({ min: t.y0, max: t.y1, lo: t.x0, hi: t.x1 }));
    const cx = (g.heldX = host.gaps.best({ min: b.x0 + dx, max: b.x1 + dx, lo: b.y0 + dy, hi: b.y1 + dy }, sx, reach, g.heldX));
    const cy = (g.heldY = host.gaps.best({ min: b.y0 + dy, max: b.y1 + dy, lo: b.x0 + dx, hi: b.x1 + dx }, sy, reach, g.heldY));
    // (in whole pixels: a middle between two that falls on half a pixel goes to the nearer whole one, and its gaps differ by one)
    const r = (v: number): number => (whole ? Math.round(v) : v);
    const nx = cx ? dx + r(cx.move) : dx, ny = cy ? dy + r(cy.move) : dy;
    if (cx || cy) {
      // (the marks again where the box now is on both axes)
      const fx = cx && host.gaps.best({ min: b.x0 + nx, max: b.x1 + nx, lo: b.y0 + ny, hi: b.y1 + ny }, sx, 1, null);
      const fy = cy && host.gaps.best({ min: b.y0 + ny, max: b.y1 + ny, lo: b.x0 + nx, hi: b.x1 + nx }, sy, 1, null);
      const size = (c: GapCatch): string => String(Math.round(Math.abs(c.marks[0]!.b - c.marks[0]!.a)));
      g.marks = { ...(fx ? { x: fx.marks, xs: size(fx) } : {}), ...(fy ? { y: fy.marks, ys: size(fy) } : {}) };
    }
    return [nx, ny];
  }
  /** Equal spacing for a Transform drag that moves the whole picture: its box through the transform when the drag began (`args`, `persp`), the
   *  other layers seen; made once a drag. */
  function tfGap(t: Tf, drag: object, args: tfm.FreeArgs, persp: tfm.Projective): MoveGap | null {
    if (t.gapFor === drag) return t.gap ?? null;
    t.gapFor = drag;
    t.gap = null;
    const p = painting, f = p?.find(t.root);
    if (!p || !f) return null;
    const b = t.bounds, flat = tfm.isPIdentity(persp);
    const pts = ([[b.x0, b.y0], [b.x1, b.y0], [b.x1, b.y1], [b.x0, b.y1]] as tfm.Pt[]).map((q) => (flat ? tfm.mapA(args, q) : tfm.applyP(persp, tfm.mapA(args, q))));
    if (pts.some((q) => !q)) return null;
    const xs = pts.map((q) => q![0]), ys = pts.map((q) => q![1]);
    const own = new Set<string>(t.ids);
    const mark = (n: LayerMeta): void => void (own.add(n.id), n.children?.forEach(mark), n.masks?.forEach(mark));
    mark(f.node);
    t.gap = moveGapOf(p, { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) }, own);
    return t.gap;
  }
  function startMove(e: PointerEvent): void {
    const p = painting;
    if (p?.onSelection) {
      // (the global selection itself, its row picked: moved as the original's global selection mask is)
      if (!p.selection) return flash("Nothing is selected.");
      const copy = makeCanvas(p.width, p.height);
      ctxOf(copy).drawImage(p.selection, 0, 0);
      const [sx, sy] = toPainting(e.clientX, e.clientY);
      const sb = p.selectionBox();
      moving = { x0: sx, y0: sy, dx: 0, dy: 0, copies: new Map(), root: p.active, parts: null, outside: new Map(), placed: [], sel: copy, ...(sb ? { gap: moveGapOf(p, sb, new Set()), at0: { x: sb.x0, y: sb.y0 } } : {}) };
      return;
    }
    const f = p?.find(p.active);
    if (!p || !f) return;
    // (as the original's: the layer, its masks and, in a group, all it holds; a mask alone)
    const ids = ops.pixelNodes(p, [f.node]), placed = ops.placedNodes([f.node]).map((n) => ({ n, was: n.cloneAt ? { ...n.cloneAt } : null, at: { x: Math.round(n.cloneAt?.x ?? 0), y: Math.round(n.cloneAt?.y ?? 0) } }));
    if (!ids.length && !placed.length) return flash(ops.whyNoPixels(f.node, "moved"));
    const copies = new Map<string, Canvas>(), outside = new Map<string, string | null>();
    let wholes: Map<string, { pic: Canvas; x0: number; y0: number }> | undefined;
    for (const id of ids) {
      const c = makeCanvas(p.width, p.height);
      ctxOf(c).drawImage(p.canvases.get(id)!, 0, 0);
      copies.set(id, c);
      outside.set(id, p.selection ? null : ops.outsideOf(p, id));
      const w = p.selection ? null : p.whole(id);
      if (w) (wholes ??= new Map()).set(id, w);
    }
    const [x0, y0] = toPainting(e.clientX, e.clientY);
    let parts: Map<string, Canvas> | null = null;
    if (p.selection) {
      parts = new Map();
      for (const [id, c] of copies) {
        const part = makeCanvas(p.width, p.height), px = ctxOf(part);
        px.drawImage(c, 0, 0);
        px.globalCompositeOperation = "destination-in";
        px.drawImage(p.selection, 0, 0);
        parts.set(id, part);
      }
    }
    // (what moves is seen by its pixels, or only the selected part of them; masks move along but are not what is seen)
    const shown = p.selection ? p.selectionBox() : seenBox(p, f.node);
    const own = new Set<string>();
    const mark = (n: LayerMeta): void => void (own.add(n.id), n.children?.forEach(mark), n.masks?.forEach(mark));
    mark(f.node);
    // (a clone of what moves goes with it)
    const follow = (list: readonly LayerMeta[]): void => list.forEach((n) => (n.kind === "clone" && n.source && own.has(n.source) && own.add(n.id), n.children && follow(n.children)));
    follow(p.nodes);
    const small = smallMove(p, f.node, ids);
    moving = { x0, y0, dx: 0, dy: 0, copies, ...(wholes ? { wholes } : {}), ...(shown ? { gap: moveGapOf(p, shown, own) } : {}), root: f.node.id, parts, outside, placed, ...(shown ? { at0: { x: shown.x0, y: shown.y0 } } : {}), ...(small ? { small } : {}) };
  }
  /** The layers a move draws where they go on `p` (the painting, or its small copy): each from its copy as it was, moved by `dx`, `dy` of
   *  `p`'s px; with a selection only its part; a mask's colour outside what it holds where the move uncovers it. */
  function drawMoved(p: Painting, copies: ReadonlyMap<string, Canvas>, parts: ReadonlyMap<string, Canvas> | null, sel: Canvas | null, outsides: ReadonlyMap<string, string | null>, wholes: ReadonlyMap<string, { pic: Canvas; x0: number; y0: number }> | undefined, dx: number, dy: number): void {
    for (const [id, copy] of copies) {
      const cx = ctxOf(p.canvases.get(id)!), part = parts?.get(id), outside = outsides.get(id);
      cx.clearRect(0, 0, p.width, p.height);
      if (part && sel) {
        cx.drawImage(copy, 0, 0);
        cx.globalCompositeOperation = "destination-out";
        cx.drawImage(sel, 0, 0);
        cx.globalCompositeOperation = "source-over";
        cx.drawImage(part, dx, dy);
        continue;
      }
      // (a mask's colour outside what it holds where the move uncovers it, as ops.shiftPixels)
      if (outside) (cx.fillStyle = outside), cx.fillRect(0, 0, p.width, p.height), cx.clearRect(dx, dy, p.width, p.height);
      // (a paint layer with pixels outside the painting: they come in as it moves, as the original shows them)
      const w = wholes?.get(id);
      if (w) cx.drawImage(w.pic, w.x0 + dx, w.y0 + dy);
      else cx.drawImage(copy, dx, dy);
    }
  }
  /**
   * A move shown from the small copy while it is dragged, as the original's Instant Preview (`supportsLodMoves`): none at 100 % or closer,
   * with Instant Preview off, or when what moves holds a vector layer, a transform mask or a selection mask.
   */
  function smallMove(p: Painting, n: LayerMeta, ids: readonly string[]): SmallMove | undefined {
    const refuses = (x: LayerMeta): boolean => x.kind === "vector" || (x.kind === "mask" && (x.mask === "transform" || x.mask === "selection")) || !!x.children?.some(refuses) || !!x.masks?.some(refuses);
    const want = toolScale("move"), q = want < 1 && !refuses(n) ? toolCopy(want) : null;
    if (!q) return undefined;
    const { c, k } = q;
    const copies = new Map<string, Canvas>();
    for (const id of ids) {
      const from = c.canvases.get(id);
      if (!from) return undefined;
      const s = makeCanvas(c.width, c.height);
      ctxOf(s).drawImage(from, 0, 0);
      copies.set(id, s);
    }
    let parts: Map<string, Canvas> | null = null;
    if (c.selection) {
      parts = new Map();
      for (const [id, s] of copies) {
        const part = makeCanvas(c.width, c.height), px = ctxOf(part);
        px.drawImage(s, 0, 0);
        px.globalCompositeOperation = "destination-in";
        px.drawImage(c.selection, 0, 0);
        parts.set(id, part);
      }
    }
    return { c, k, copies, parts, sel: c.selection, shown: false };
  }
  /** The small copy as it was before the move (it is the painting as it is, for the brushes' previews too). */
  function smallMoveBack(m: NonNullable<typeof moving>): void {
    const s = m.small;
    if (!s || !painting?.follows(s.c)) return;
    s.c.hold(null);
    for (const [id, copy] of s.copies) {
      const x = ctxOf(s.c.canvases.get(id)!);
      x.clearRect(0, 0, s.c.width, s.c.height);
      x.drawImage(copy, 0, 0);
    }
    for (const { n, was } of m.placed) {
      const cn = s.c.find(n.id)?.node;
      if (!cn) continue;
      if (was) cn.cloneAt = { x: was.x * s.k, y: was.y * s.k };
      else delete cn.cloneAt;
    }
    s.c.recompose({ x0: 0, y0: 0, x1: s.c.width, y1: s.c.height }, false);
  }
  function dragMove(e: PointerEvent): void {
    const p = painting, m = moving;
    if (!p || !m) return;
    const [x, y] = toPainting(e.clientX, e.clientY);
    let dx = Math.round(x - m.x0), dy = Math.round(y - m.y0);
    if (m.gap) [dx, dy] = gapMove(m.gap, dx, dy, host.gizmo.keys(e).noSnap);
    if (dx === m.dx && dy === m.dy) return redrawOver();
    m.dx = dx;
    m.dy = dy;
    // (Show Coordinates: where its top left is now, as the original's floating message)
    if (prefs.moveCoords && m.at0) flash(`X: ${(m.at0.x + dx).toLocaleString()} px, Y: ${(m.at0.y + dy).toLocaleString()} px`);
    if (m.sel) {
      // (the selection shown where it goes, nothing kept yet)
      const c = makeCanvas(p.width, p.height);
      ctxOf(c).drawImage(m.sel, dx, dy);
      p.selection = c;
      return redraw();
    }
    const s = m.small;
    if (s && p.follows(s.c)) {
      // (on the small copy, its layers moved as far there and the whole painting shown from it: a fraction of the pixels to draw again)
      const c = s.c;
      c.hold(m.root, s.copies.keys());
      drawMoved(c, s.copies, s.parts, s.sel, m.outside, undefined, dx * s.k, dy * s.k);
      for (const { n, at } of m.placed) {
        const cn = c.find(n.id)?.node;
        if (cn) cn.cloneAt = { x: (at.x + dx) * s.k, y: (at.y + dy) * s.k };
      }
      c.recompose({ x0: 0, y0: 0, x1: c.width, y1: c.height }, false);
      p.leavePending();
      s.shown = !!p.showSmall(c.comp, { x0: 0, y0: 0, x1: p.width, y1: p.height }, s.k) || s.shown;
      toolShown++;
      return redraw();
    }
    // (only its layers change: what is under them is kept, as for a stroke; the same pixels as moving the layer itself)
    p.hold(m.root, m.copies.keys());
    drawMoved(p, m.copies, m.parts, p.selection, m.outside, m.wholes, dx, dy);
    // (clone and file layers by their place, nothing kept yet)
    for (const { n, at } of m.placed) n.cloneAt = { x: at.x + dx, y: at.y + dy };
    p.recompose({ x0: 0, y0: 0, x1: p.width, y1: p.height }, false);
    redraw();
  }
  function endMove(): void {
    const p = painting, m = moving;
    moving = null;
    if (!p || !m) return;
    if (m.sel) {
      p.selection = m.sel;
      if (m.dx || m.dy) host.runCommand("layerShift", { layer: SELECTION_NODE.id, dx: m.dx, dy: m.dy });
      else redraw();
      return;
    }
    p.hold(null);
    if (m.small) {
      // (shown from the small copy: the copy as it was, the painting's layers never changed; the move kept in full, then drawn in full
      // wherever the preview still shows)
      smallMoveBack(m);
      // (drawn in full in bands after, the preview shown meanwhile, as the original finishes it on its worker threads: no stop as the pen lifts)
      p.drawingLater(() => {
        if (m.dx || m.dy) host.runCommand("layerShift", { dx: m.dx, dy: m.dy });
        if (m.small!.shown) p.settle();
      });
      return;
    }
    // (the layers as they were, then the move as one change)
    for (const { n, was } of m.placed) if (was) n.cloneAt = was;
    else delete n.cloneAt;
    for (const [id, copy] of m.copies) {
      const cx = ctxOf(p.canvases.get(id)!);
      cx.clearRect(0, 0, p.width, p.height);
      cx.drawImage(copy, 0, 0);
    }
    if (m.dx || m.dy) host.runCommand("layerShift", { dx: m.dx, dy: m.dy });
    else p.recompose(null);
  }
  /** Keep the pointer's moves while it is down (a pointer the browser does not know, as a test's, is followed without). */
  const capture = (id: number): void => {
    try {
      surface.setPointerCapture(id);
    } catch {
      // (nothing to capture)
    }
  };
  const stageMidOnPage = (): { x: number; y: number } => {
    const r = stage.getBoundingClientRect();
    return { x: r.left + stageMid(r)[0], y: r.top + stageMid(r)[1] };
  };
  surface.addEventListener("pointermove", (e) => {
    const r = stage.getBoundingClientRect();
    // (while Shift and a drag change the size, the brush outline stays where the drag began and grows or shrinks there)
    if (!sizing) cursor = { x: e.clientX - r.left, y: e.clientY - r.top };
    if (!e.buttons && !live && (freehand(tool) || tool === "move" || tool === "transform")) copyWhenFree();
    cursorTilt = e.pointerType === "pen" ? [e.tiltX || 0, e.tiltY || 0] : [0, 0];
    ctrlHeld = e.ctrlKey || e.metaKey;
    notePickKeys(e);
    if (!pan && mirrorAxes.move(e)) return;
    if (!pan && guidesView.move(e)) return;
    if (e.pointerType === "touch" && touches.has(e.pointerId)) {
      touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pinch) return movePinch();
      if (live && Math.hypot(e.movementX, e.movementY) > 2) clearTimeout(hold);
    }
    if (pan) {
      if (pan.mode === "turn" || pan.mode === "turnStep") {
        const m = stageMidOnPage(), a = Math.atan2(e.clientY - m.y, e.clientX - m.x);
        let turn = ((a - pan.a0) * 180) / Math.PI;
        if (pan.mode === "turnStep") {
          // (as the original's: no step until half of one is turned; the steps fall on multiples of 15 degrees from the angle it began at)
          const snap = pan.angle - Math.trunc(pan.angle / 15) * 15;
          if (Math.abs(turn) > 7.5 || pan.snapped) {
            pan.snapped = true;
            turn = Math.round((turn + snap) / 15) * 15 - snap;
          } else turn = 0;
        }
        pose.angle = (((pan.angle + turn) % 360) + 360) % 360;
      } else if (pan.mode === "zoom") {
        // (up zooms in, twice as much every 100 px, at the point pressed)
        zoomAt((pan.zoom * 2 ** (zoomDrag(e) / 100)) / pose.zoom, pan.x, pan.y);
        return;
      } else if (pan.mode === "zoomStep") {
        // (a level every 50 px)
        const want = Math.trunc(zoomDrag(e) / 50);
        while (pan.steps !== want) {
          const d = want > pan.steps ? 1 : -1;
          zoomStep(d, { x: pan.x, y: pan.y });
          pan.steps += d;
        }
        return;
      } else {
        const k = new DOMMatrix().rotate(pose.angle).scale(pose.zoom * (pose.mirror ? -1 : 1), pose.zoom).inverse();
        const d = k.transformPoint(new DOMPoint(e.clientX - pan.x, e.clientY - pan.y));
        const o = k.transformPoint(new DOMPoint(0, 0));
        pose.cx = pan.cx - (d.x - o.x);
        pose.cy = pan.cy - (d.y - o.y);
      }
      return redraw();
    }
    if (moving) return dragMove(e);
    if (tool === "assistant") {
      if (!assistTool.move(e) && !e.buttons) assistTool.hover(e);
      return;
    }
    if (tool === "refImages") {
      if (!refTool.move(e) && !e.buttons) refTool.hover(e);
      return;
    }
    if (tool === "magnetic" && mag) return magMove(e);
    if (multi.drag) {
      multi.origin = at(e);
      sayOrigin();
      return redrawOver();
    }
    if (tf?.drag) {
      const d = tf.drag;
      const keys = host.gizmo.keys(e);
      // (the point dragged snaps as a shape's does, to the grid, the guides and the image's bounds and centre; Ctrl: no snapping, canvast's
      // one key rule for a selection box, as Shift keeps its shape there; a turn, a slant and perspective never snap)
      const to = d.fn === "rotate" || d.fn === "perspective" || d.fn.endsWith("Shear") ? at(e) : (guidesView.snap(at(e), keys.noSnap) as [number, number]);
      tf.args = tfm.drag(d.fn, d.click, tf.bounds, d.from, prePersp(tf, to), { shift: e.shiftKey, alt: e.altKey, turnStep: keys.turnStep ?? 15 }, prefs.transformTool);
      // (the whole picture dragged catches equal spacing, as a layer moved by the Move tool does; in the painting's own px while no perspective bends it)
      if (d.fn === "move" && tfm.isPIdentity(tf.persp)) {
        const g = tfGap(tf, d, d.click, tf.persp);
        if (g) {
          const [nx, ny] = gapMove(g, tf.args.tc[0] - d.click.tc[0], tf.args.tc[1] - d.click.tc[1], !!keys.noSnap, false);
          tf.args = { ...tf.args, tc: [d.click.tc[0] + nx, d.click.tc[1] + ny] };
        }
      }
      transformPreviewSoon();
      return redrawOver();
    }
    if (tf?.ldrag) {
      const d = tf.ldrag;
      if (d.resize) {
        liqOptions().size = Math.min(1000, Math.max(5, d.resize.size0 + (e.clientX - d.resize.x0) / pose.zoom));
        toolOptions.draw();
      } else {
        liquifyTo(e, at(e), false);
        transformPreviewSoon();
      }
      return redrawOver();
    }
    if (tf?.mdrag) {
      meshDragTo(tf, at(e));
      transformPreviewSoon();
      return redrawOver();
    }
    if (tool === "transform" && tf && meshing()) {
      const h = meshHover(meshOf(tf), at(e), 8 / pose.zoom, { shift: e.shiftKey, ctrl: e.ctrlKey || e.metaKey, alt: e.altKey }, meshOptions(), tf.msel ?? []);
      if (JSON.stringify(h) !== JSON.stringify(tf.mhover ?? null)) {
        tf.mhover = h;
        placeCursor();
        redrawOver();
      }
    }
    if (tool === "transform" && tf && liquifying()) {
      tf.lhover = at(e);
      redrawOver();
    }
    if (tf?.wdrag) {
      const d = tf.wdrag, w = warpOf(tf), q = at(e);
      if (d.fn.kind === "point") {
        // (while points are placed, a dragged point moves where it starts too)
        const b = tf.bounds, np: tfm.Pt = w.editing && !caging() ? [Math.min(b.x1, Math.max(b.x0, q[0])), Math.min(b.y1, Math.max(b.y0, q[1]))] : q;
        if (w.editing) w.orig[d.fn.i] = np;
        w.transf[d.fn.i] = [np[0], np[1]];
      } else if (d.fn.kind === "move" || d.fn.kind === "rotate" || d.fn.kind === "scale") {
        const xs = w.orig.map((p) => p[0]), ys = w.orig.map((p) => p[1]);
        w.transf = warpStep(d.fn.kind, w.transf, w.sel, d.last, q, Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)));
      }
      d.last = q;
      if (!w.editing) transformPreviewSoon();
      return redrawOver();
    }
    if (tf?.pdrag) {
      const d = tf.pdrag;
      const to = at(e);
      tf.persp = tfm.perspDrag(d.fn, d.click, tf.bounds, d.from, to);
      if (d.fn.kind === "move") {
        const g = tfGap(tf, d, tf.args, d.click);
        if (g) {
          const [nx, ny] = gapMove(g, to[0] - d.from[0], to[1] - d.from[1], !!host.gizmo.keys(e).noSnap, false);
          tf.persp = tfm.mulP([1, 0, nx, 0, 1, ny, 0, 0, 1], d.click);
        }
      }
      transformPreviewSoon();
      return redrawOver();
    }
    if (tool === "transform" && tf && warping()) {
      const w = warpOf(tf), h = warpFnAt(w.transf, w.editing, at(e), 8 / pose.zoom, e.ctrlKey || e.metaKey);
      if (JSON.stringify(h) !== JSON.stringify(tf.whover ?? null)) {
        tf.whover = h;
        placeCursor();
      }
    } else if (tool === "transform" && tf && prefs.transformTool.mode === "perspective") {
      const h = perspHandleAt(tf, at(e), 8 / pose.zoom);
      if (JSON.stringify(h) !== JSON.stringify(tf.phover)) {
        tf.phover = h;
        placeCursor();
      }
    } else if (tool === "transform" && tf) {
      const h: tfm.Handle = e.ctrlKey || e.metaKey ? "perspective" : tfm.handleAt(tf.args, tf.bounds, prePersp(tf, at(e)), 8 / pose.zoom);
      if (h !== tf.hover) {
        tf.hover = h;
        placeCursor();
      }
    }
    if (fillPress) {
      // (a drag fills more regions, once it has gone 4 px, as the original's)
      if (fillPress.mode !== "contiguous" || prefs.fill.drag === "off") return;
      if (!fillPress.dragging && (e.clientX - fillPress.x) ** 2 + (e.clientY - fillPress.y) ** 2 < 16) return;
      fillPress.dragging = true;
      const [x, y] = toPainting(e.clientX, e.clientY);
      host.runCommand("floodFill", { x, y, mode: fillPress.mode, drag: true });
      return;
    }
    if (sampling) return sampleAt(e);
    if (sizing) {
      const px = clamp(Math.round((sizing.size + (e.clientX - sizing.x) / Math.max(0.05, pose.zoom)) * 10) / 10, 1, maxSize());
      prefs.sizes[prefs.brush] = px; // (shown as it is dragged; kept by painting.size when let go)
      syncValues();
      return redrawOver();
    }
    if (shape) {
      shape.pts.push(toPainting(e.clientX, e.clientY));
      return redrawOver();
    }
    if (patchPts) {
      patchPts.push(toPainting(e.clientX, e.clientY));
      return redrawOver();
    }
    if (encBrush) {
      const q = toPainting(e.clientX, e.clientY);
      encBrush.push([q[0], q[1], pressureOf(e)]);
      return redrawOver();
    }
    if (figure) {
      return moveFigure(e);
    }
    if (cropDrag) return cropMove(e);
    if (tool === "crop" && painting) {
      // (the cursor says what a press on the rectangle would drag)
      const h = cropHandleAt(at(e));
      if (h !== cropHover) {
        cropHover = h;
        placeCursor();
      }
    }
    redrawPointer();
    if (live) moveStroke(e);
  });
  /** A held quick pick let go: its colour taken (into the second colour with the right button). */
  const takeSample = (): void => {
    const { px, py, from, second, mix } = sampling!;
    sampling = null;
    redrawOver();
    host.runCommand("pickColour", { x: px, y: py, mix, ...(from ? { from, update: true } : {}), ...(second ? { into: "background" } : {}) });
  };
  const up = (e: PointerEvent): void => {
    clearTimeout(hold);
    // (a finger let go is gone at once, whatever the tool does with its lift: one left behind made the next press a pinch and two more
    // made every press be ignored, as a tablet that reports its pen as a finger found)
    const wasPinch = e.pointerType === "touch" ? pinch : null;
    if (e.pointerType === "touch") touches.delete(e.pointerId);
    if (mirrorAxes.up(e)) return;
    if (guidesView.up(e)) return;
    if (e.button === 2 && figure?.kind === "zoom") return upFigure(e);
    if (e.button === 2 && refMenuPress) {
      refMenuPress = false;
      return refMenu(e);
    }
    if (e.button === 2 && cropMenuPress) {
      cropMenuPress = false;
      return cropMenu(e);
    }
    if (e.button === 2 && transformMenuPress) {
      transformMenuPress = false;
      return transformMenu(e);
    }
    if (e.button === 2 && selectMenuPress) {
      selectMenuPress = false;
      return selectMenu(e);
    }
    if (e.button === 2 && sampling) return takeSample(); // (Ctrl and the right button: the second colour, never the pie)
    if (e.button === 2 || (e.pointerType === "touch" && quick.showing().startsWith("pie."))) {
      // (the right button or the finger let go over a pie: it picks)
      quick.release();
      if (e.button === 2) return;
    }
    if (moving) return endMove();
    if (tool === "magnetic" && mag && e.button === 0) return magUp(e);
    if (multi.drag) {
      // (let go: the origin kept by its command; Move is done, as the original's)
      multi.drag = false;
      const [x, y] = multiOrigin();
      host.runCommand("multibrushOrigin", { x: Math.round(x * 100) / 100, y: Math.round(y * 100) / 100 });
      return;
    }
    if (tf?.wdrag && caging()) {
      // (a click on the cage's first point, not dragged, closes it: three points or more, as the original's)
      const d = tf.wdrag, w = warpOf(tf), q = at(e), r = 8 / pose.zoom;
      if (w.editing && d.fn.kind === "point" && d.fn.i === 0 && w.orig.length > 2 && Math.hypot(q[0] - d.at0[0], q[1] - d.at0[1]) <= r) {
        w.editing = false;
        w.transf = w.orig.map((p) => [p[0], p[1]] as tfm.Pt);
        toolOptions.draw();
      } else if (w.orig.length === 3 && w.editing) toolOptions.draw();
    }
    if (tf?.ldrag) {
      if (tf.ldrag.resize) keep();
      else (liquifyTo(e, at(e), true), painting ? painting.drawingLater(() => transformPreview()) : transformPreview());
      tf.ldrag = null;
      return redrawOver();
    }
    if (tf?.drag || tf?.pdrag || tf?.wdrag || tf?.mdrag) {
      tf.gap = null;
      tf.mdrag = null;
      tf.drag = null;
      tf.pdrag = null;
      tf.wdrag = null;
      // (the handle let go: the picture in full, as it rests, drawn in bands after, the preview shown meanwhile)
      if (tf.small?.rough || tfSoon) painting ? painting.drawingLater(() => transformPreview()) : transformPreview();
      placeCursor();
      return redrawOver();
    }
    if (fillPress) {
      fillPress = null;
      return;
    }
    if (e.pointerType === "touch") {
      if (wasPinch) {
        if (touches.size < 2) {
          pinch = null;
          // a quick tap with two fingers: undo
          if (!wasPinch.moved && Date.now() - wasPinch.at < 300) host.runCommand("undo");
        }
        return;
      }
    }
    if (pan) {
      pan = null;
      placeCursor();
      return;
    }
    if (tool === "assistant" && assistTool.up()) return;
    if (tool === "refImages" && refTool.up()) return;
    if (sizing) {
      sizing = null;
      surface.classList.remove("is-sizing");
      host.runCommand("size", { px: sizeOf(brush()) });
      return;
    }
    if (sampling) return takeSample();
    if (figure) return upFigure(e);
    if (cropDrag) return cropUp(e);
    if (patchPts) {
      const q = toPainting(e.clientX, e.clientY), pts = [...patchPts, q].map((v) => [Math.round(v[0] * 100) / 100, Math.round(v[1] * 100) / 100]);
      patchPts = null;
      redraw();
      host.runCommand("smartPatch", { points: pts });
      return;
    }
    if (encBrush) {
      const r2 = (v: number): number => Math.round(v * 100) / 100, pts = encBrush.map((q) => [r2(q[0]), r2(q[1]), Math.round(q[2] * 1000) / 1000]);
      encBrush = null;
      redraw();
      encloseRun({ brush: pts });
      return;
    }
    if (shape && tool === "enclose") {
      const s = shape;
      shape = null;
      redraw();
      if (s.pts.length > 2) encloseRun({ shape: { kind: "lasso", points: s.pts.map((q) => [Math.round(q[0] * 100) / 100, Math.round(q[1] * 100) / 100]) } });
      return;
    }
    if (shape) {
      const s = shape;
      shape = null;
      const geo = { kind: "lasso", points: s.pts.map((q) => [Math.round(q[0]), Math.round(q[1])]) };
      if (s.pts.length > 2) host.runCommand("select", { shape: geo, mode: selectMode });
      else if (selectMode === "replace" && painting?.selection) host.runCommand("selectNone");
      selectMode = "replace";
      redraw();
      return;
    }
    endStroke(e);
  };
  // commands: painting.stroke, painting.select, painting.size, painting.undo (the gesture's end: `up`)
  surface.addEventListener("pointerup", up);
  // view-state: (a stroke the system took away, a palm or a gesture of its own, is thrown away)
  surface.addEventListener("pointercancel", (e) => {
    mirrorAxes.cancel();
    guidesView.cancel();
    touches.delete(e.pointerId);
    pinch = null;
    pan = null;
    sizing = null;
    sampling = null;
    surface.classList.remove("is-sizing");
    shape = null;
    encBrush = null;
    patchPts = null;
    if (figure && figure.kind !== "points") dropFigure();
    if (tool === "assistant") assistTool.up();
    if (tool === "refImages") refTool.up();
    if (cropDrag) {
      cropDrag = null;
      cropBox.normalize();
      redrawOver();
    }
    if (moving) {
      moving.dx = moving.dy = 0; // (taken away: nothing moves)
      endMove();
    }
    cancelStroke();
  });
  // view-state: (a finger whose lift never reaches the painting, its capture taken away, is gone too)
  surface.addEventListener("lostpointercapture", (e) => {
    if (e.pointerType === "touch") touches.delete(e.pointerId);
  });
  surface.addEventListener("pointerleave", () => {
    cursor = null;
    redrawOver();
  });
  /** A finger that does not paint: one moves the view, two pinch it (as the original's touch canvas). */
  function touchNav(e: PointerEvent): void {
    touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (touches.size === 1) {
      const m = stageMidOnPage();
      pan = { x: e.clientX, y: e.clientY, cx: pose.cx, cy: pose.cy, mode: viewMode(e, true), zoom: pose.zoom, steps: 0, a0: Math.atan2(e.clientY - m.y, e.clientX - m.x), angle: pose.angle, snapped: false };
      capture(e.pointerId);
    } else if (touches.size === 2) {
      pan = null;
      startPinch();
    }
  }
  function startPinch(): void {
    const [a, b] = [...touches.values()];
    if (!a || !b) return;
    pinch = { d: Math.hypot(b.x - a.x, b.y - a.y), a: Math.atan2(b.y - a.y, b.x - a.x), mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2, zoom: pose.zoom, angle: pose.angle, cx: pose.cx, cy: pose.cy, at: Date.now(), moved: false };
  }
  function movePinch(): void {
    const [a, b] = [...touches.values()];
    if (!a || !b || !pinch) return;
    const d = Math.hypot(b.x - a.x, b.y - a.y), ang = Math.atan2(b.y - a.y, b.x - a.x), mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
    if (Math.abs(d - pinch.d) > 6 || Math.hypot(mx - pinch.mx, my - pinch.my) > 6) pinch.moved = true;
    const start = { ...pose, cx: pinch.cx, cy: pinch.cy, zoom: pinch.zoom, angle: pinch.angle };
    pose = start;
    const [px, py] = toPainting(pinch.mx, pinch.my);
    pose = { ...start, zoom: clamp(pinch.zoom * (d / Math.max(1, pinch.d)), 0.02, 32), angle: pinch.angle + ((ang - pinch.a) * 180) / Math.PI };
    const [qx, qy] = toPainting(mx, my);
    pose.cx += px - qx;
    pose.cy += py - qy;
    redraw();
  }
  // (the wheel, as the original's: a level in or out at the pointer each notch; a touchpad's small moves add up to one; a pinch, which comes
  // as the wheel with Ctrl, zooms smoothly)
  let wheelSum = 0;
  // view-state: (the wheel zooms the view at the pointer, or moves it (Settings > Painting); Ctrl+wheel zooms smoothly)
  surface.addEventListener("wheel", (e) => {
    e.preventDefault();
    if (host.setting("wheel") === "pan" && !e.ctrlKey) {
      const k = new DOMMatrix().rotate(pose.angle).scale(pose.zoom * (pose.mirror ? -1 : 1), pose.zoom).inverse();
      const d = k.transformPoint(new DOMPoint(e.deltaX, e.deltaY)), o = k.transformPoint(new DOMPoint(0, 0));
      pose.cx += d.x - o.x;
      pose.cy += d.y - o.y;
      return redraw();
    }
    if (e.ctrlKey) return zoomAt(Math.exp(-clamp(e.deltaY, -120, 120) * 0.01), e.clientX, e.clientY);
    const dy = e.deltaMode === 1 ? e.deltaY * 40 : e.deltaMode === 2 ? e.deltaY * 400 : e.deltaY;
    if (!dy) return;
    if (Math.abs(dy) >= 50) {
      wheelSum = 0;
      return zoomStep(dy < 0 ? 1 : -1, { x: e.clientX, y: e.clientY });
    }
    wheelSum += dy;
    if (Math.abs(wheelSum) < 100) return;
    zoomStep(wheelSum < 0 ? 1 : -1, { x: e.clientX, y: e.clientY });
    wheelSum = 0;
  }, { passive: false });
  // view-state: (the right button opens a pie instead of the browser's menu)
  surface.addEventListener("contextmenu", (e) => e.preventDefault());
  let lastPointer = { x: 0, y: 0 };
  // view-state: (where the pointer is, for what opens at it: over the view or over a panel floating at the pointer, which is outside it)
  root.ownerDocument.addEventListener("pointermove", (e) => (lastPointer = { x: e.clientX, y: e.clientY }), { passive: true });

  // ---- the touch bar's hold-to-erase
  const holdErase = root.querySelector<HTMLElement>("[data-hold-erase]")!;
  // commands: painting.eraser (on while held)
  holdErase.addEventListener("pointerdown", () => host.runCommand("eraser", { on: true }));
  // commands: painting.eraser (off when let go)
  holdErase.addEventListener("pointerup", () => host.runCommand("eraser", { on: false }));

  // ---- quick keys: the pies, cycling keys, trackers, held keys, the rotation dial and the panels under the pointer
  /** The brush bar's mode of the brush (fills, gradients and shapes paint by it): a layer mode beyond its list counts as Normal there. */
  const blendOf = (b: Brush): BlendMode => {
    const m = prefs.blends[b.id] ?? b.blend;
    return (BLEND_MODES as readonly string[]).includes(m) && m !== "erase" ? (m as BlendMode) : "normal";
  };
  /** The mode a stroke of the brush paints by: the one picked for it, else its own, any of the original's (an Adjust preset's Colour Dodge
   *  or Linear Burn too, which the brush bar's list has not), as the original paints a preset. */
  const strokeBlendOf = (b: Brush): string => prefs.blends[b.id] ?? (b.blend !== "erase" && knownLayerBlend(b.blend) ? b.blend : "normal");
  const angleOf = (b: Brush): number => prefs.angles[b.id] ?? 0;
  const activeNode = (): LayerMeta | undefined => painting?.all().find((n) => n.id === painting?.active);
  /** The brush's flow, 0 to 1, as its settings hold it. */
  const flowNow = (): number => {
    const b = brush(), base = edited.get(b.id)?.brush ?? brushById(b.id);
    const v = base ? Number(settingsOf(base).params.get("FlowValue") ?? 1) : 1;
    return Number.isFinite(v) ? clamp(v, 0, 1) : 1;
  };
  /** The active layer's opacity before a tracker changed it (the change is one undo step once the key is let go). */
  let trackFrom: number | null = null;
  /** A toggle's state, as its command reads it. */
  const toggleOn = (t: QuickToggle): boolean => {
    switch (t) {
      case "eraser": return eraser;
      case "alphaLock": return !!activeNode()?.alphaLock;
      case "mirror": return pose.mirror;
      case "isolate": return !!isolated && !isolated.group;
      case "references": case "assistants": case "previews": return assistView[t];
      case "grid": return !!painting?.grid.show;
      case "snapGrid": return !!painting?.grid.snap;
      case "rulers": return prefs.rulers.show;
      case "snapAssistants": return assistSnap[tool === "multibrush" ? "multibrush" : "brush"].on;
    }
  };
  const quick = createQuick({
    root,
    icon: I,
    rows: (el, o) => host.settingRows(el, o),
    setting: (n) => host.setting(n),
    catalogue: (kind): QuickItem[] => {
      switch (kind) {
        case "brush":
          return listedBrushes().map((b) => ({ value: b.id, label: b.name, tags: tagsOf(b), pic: () => brushPicture(b, 64, 64) }));
        case "tool":
          return TOOLS.map((t) => ({ value: t.id, label: t.name, icon: t.icon }));
        case "blend":
          // (every mode of the original's, as its pie: the layer's list, grouped as there)
          return LAYER_BLEND_OPTS.filter(([m]) => m !== "erase").map(([m, n, g]) => ({ value: m, label: n, text: n, group: g }));
        case "layerBlend":
          return LAYER_BLEND_OPTS.map(([m, n]) => ({ value: m, label: n, text: n }));
        case "action":
          return PIE_ACTIONS.map((x) => ({ value: x.id, label: x.name, icon: x.icon, group: x.group, words: x.words }));
        case "colour":
          return [...new Set([...prefs.recent, prefs.colour, prefs.second, "#000000", "#ffffff"])].map((c) => ({ value: c, label: c, swatch: c }));
        case "opacity":
          return [100, 90, 80, 70, 60, 50, 40, 30, 20, 10, 5].map((v) => ({ value: String(v), label: `${v}%`, text: `${v}%` }));
        case "size":
          return [1, 2, 3, 5, 8, 10, 15, 20, 30, 40, 60, 80, 120, 160, 200, 300, 500, 1000, 2000, 5000, 10000].filter((v) => v <= maxSize()).map((v) => ({ value: String(v), label: `${v} px`, text: String(v) }));
        case "flow":
        case "layerOpacity":
          return [100, 90, 80, 70, 60, 50, 40, 30, 20, 10, 5].map((v) => ({ value: String(v), label: `${v}%`, text: `${v}%` }));
        case "layerMode":
          return LAYER_BLEND_OPTS.map(([m, n, g]) => ({ value: m, label: n, text: n, group: g }));
        case "layer":
          return (painting?.all() ?? []).map((n) => ({ value: n.id, label: n.name, text: n.name }));
        case "zoom":
          return [10, 25, 33, 50, 67, 100, 150, 200, 300, 400, 800, 1600].map((v) => ({ value: String(v), label: `${v}%`, text: `${v}%` }));
        case "rotation":
        case "brushAngle":
          return [0, 45, 90, 135, 180, 225, 270, 315].map((v) => ({ value: String(v), label: `${v}°`, text: `${v}°` }));
      }
    },
    current: (kind) => {
      switch (kind) {
        case "brush":
          return prefs.brush;
        case "tool":
          return tool;
        case "blend":
          return strokeBlendOf(brush());
        case "colour":
          return prefs.colour;
        case "opacity":
          return String(Math.round(opacityOf(brush()) * 100));
        case "size":
          return String(Math.round(sizeOf(brush())));
        case "flow":
          return String(Math.round(flowNow() * 100));
        case "layerOpacity":
          return activeNode() ? String(Math.round(activeNode()!.opacity * 100)) : "";
        case "layerMode":
          return activeNode()?.blend ?? "";
        case "layer":
          return painting?.active ?? "";
        case "zoom":
          return String(Math.round((pose.zoom / zoomUnit()) * 100));
        case "rotation":
          return String(Math.round(pose.angle));
        case "brushAngle":
          return String(Math.round(angleOf(brush())));
        default:
          return "";
      }
    },
    pick: (kind, v) => {
      if (kind === "brush") host.runCommand("brush", { id: v, keepTool: true }); // (a pie or a cycle: the brush tool only where the tool cannot paint, as the original's)
      else if (kind === "tool") host.runCommand("tool", { tool: v });
      else if (kind === "blend") host.runCommand("blend", { mode: v });
      else if (kind === "layerBlend") host.runCommand("layerBlendNew", { blend: v });
      else if (kind === "colour") host.runCommand("colour", { hex: v });
      else if (kind === "opacity") host.runCommand("opacity", { value: Number(v) / 100 });
      else if (kind === "size") host.runCommand("size", { px: Number(v) });
      else if (kind === "flow") host.runCommand("brushStep", { what: "flow", to: Number(v) / 100 });
      else if (kind === "layerOpacity") host.runCommand("layerSet", { opacity: Number(v) / 100 });
      else if (kind === "layerMode") host.runCommand("layerSet", { blend: v });
      else if (kind === "layer") host.runCommand("layerPick", { layer: v });
      else if (kind === "zoom") host.runCommand("viewZoom", { percent: Number(v) });
      else if (kind === "rotation") host.runCommand("viewAngle", { degrees: ((Number(v) % 360) + 360) % 360 });
      else if (kind === "brushAngle") host.runCommand("brushAngle", { degrees: Number(v) });
      else if (kind === "action") {
        const x = PIE_ACTIONS.find((q) => q.id === v);
        if (!x) return;
        if (x.menu === "themes") return host.menu(atPointer(), "Themes", THEMES.map(([t, name, hint]): PaintMenuRow => ({ name, icon: "tabAppearance", hint, checked: host.theme() === t, does: ["theme", { theme: t }] })));
        host.runCommand(x.does[0], x.does[1] ?? {});
        if (x.then) host.runCommand(x.then[0], x.then[1]);
      }
    },
    get: (n) => (n === "size" ? sizeOf(brush()) : n === "opacity" ? opacityOf(brush()) : n === "zoom" ? pose.zoom : n === "angle" ? pose.angle : n === "flow" ? flowNow() : n === "layerOpacity" ? (activeNode()?.opacity ?? 1) : angleOf(brush())),
    set: (n, v, done) => {
      if (n === "size") {
        if (done) host.runCommand("size", { px: v });
        else {
          prefs.sizes[prefs.brush] = clamp(Math.round(v * 10) / 10, 1, maxSize());
          syncValues();
          redrawOver();
        }
      } else if (n === "opacity") {
        if (done) host.runCommand("opacity", { value: v });
        else {
          prefs.opacities[prefs.brush] = clamp(v, 0.01, 1);
          syncValues();
        }
      } else if (n === "flow") host.runCommand("brushStep", { what: "flow", to: clamp(v, 0, 1) });
      else if (n === "layerOpacity") {
        // (live while the key is held; one undo step once it is let go)
        const node = activeNode();
        if (!node || !painting) return;
        if (done) {
          const now = node.opacity;
          node.opacity = trackFrom ?? now;
          trackFrom = null;
          host.runCommand("layerSet", { opacity: clamp(now, 0, 1) });
        } else {
          trackFrom ??= node.opacity;
          node.opacity = clamp(v, 0, 1);
          painting.recompose(null);
        }
      } else if (n === "zoom") zoomAt(v / pose.zoom, lastPointer.x, lastPointer.y);
      else if (n === "angle") {
        pose.angle = ((v % 360) + 360) % 360;
        redraw();
      } else if (done) host.runCommand("brushAngle", { degrees: v });
      else prefs.angles[prefs.brush] = v;
    },
    undo: (steps) => {
      for (let i = 0; i < Math.abs(steps); i++) host.runCommand(steps > 0 ? "undo" : "redo");
    },
    // (every node bottom first, as the original's: a group's layers and a layer's masks under it, but not those of one folded, unless the
    // active one is among them)
    layers: (pick = "all") => {
      const out: string[] = [];
      const go = (list: readonly LayerMeta[]): void => {
        for (const n of list) {
          const kids = [...(n.masks ?? []), ...(n.children ?? [])];
          if (kids.length && (layersPanel.isOpen(n.id) || kids.some((c) => c.id === painting?.active))) go(kids);
          out.push(n.id);
        }
      };
      if (painting) go(painting.nodes);
      // (the original's strategies: only the shown ones, or those shown or hidden as the active one is; the active one always)
      const act = activeNode(), all = painting?.all() ?? [];
      if (pick === "visible") return out.filter((id) => id === act?.id || all.find((n) => n.id === id)?.visible);
      if (pick === "current" && act) return out.filter((id) => all.find((n) => n.id === id)?.visible === act.visible);
      return out;
    },
    activeLayer: () => painting?.active ?? "",
    pickLayer: (id) => host.runCommand("layerPick", { layer: id }),
    isolate: (on) => {
      const p = painting;
      if (!p) return;
      p.peek = on ? new Set(p.all().filter((n) => n.kind === "paint" && n.id !== p.active).map((n) => n.id)) : new Set();
      p.recompose(null);
    },
    flag: (f) => (f === "eraser" ? eraser : !!activeNode()?.alphaLock),
    setFlag: (f, on) => (f === "eraser" ? host.runCommand("eraser", { on }) : host.runCommand("layerSet", { alphaLock: on })),
    toggle: (t) => toggleOn(t),
    setToggle: (t, on) => {
      if (toggleOn(t) === on) return;
      if (t === "eraser") host.runCommand("eraser", { on });
      else if (t === "alphaLock") host.runCommand("layerSet", { alphaLock: on });
      else if (t === "mirror") host.runCommand("mirror", {});
      else if (t === "isolate") host.runCommand("isolate", { on });
      else if (t === "references" || t === "assistants" || t === "previews") host.runCommand("assistantView", { [t]: on });
      else if (t === "grid" || t === "snapGrid") host.runCommand("grid", { [t === "grid" ? "show" : "snap"]: on });
      else if (t === "rulers") host.runCommand("rulers", { show: on });
      else if (t === "snapAssistants") host.runCommand("assistantSnap", { on });
    },
    preview: (what, on) => {
      const p = painting;
      if (!p) return;
      if (!on) p.peek = new Set();
      else if (what === "active") p.peek = new Set([p.active]);
      else {
        // the layers above the active one hidden: what is under it shows (painting still works)
        const order = p.all().filter((n) => n.kind === "paint").map((n) => n.id), i = order.indexOf(p.active);
        p.peek = new Set(order.slice(0, Math.max(0, i)));
      }
      p.recompose(null);
    },
    panelUnder: (id) => host.panelHere(id as PanelId),
    panelTo: (id, left, top) => host.panelTo(id as PanelId, left, top),
    panelWindow: (id) => host.panelWindow(id as PanelId),
    panelMark: (id, pin) => host.panelMark(id as PanelId, pin),
    panelBack: (id) => host.putBack(id as PanelId),
    panelShown: (id) => host.panelShown(id as PanelId),
    stored: () => host.setting("quick") as string,
    keep: (json) => host.keepQuick(json),
    piesChanged: () => host.keysChanged(),
    say: (t) => host.say(t),
    chooseColour: (anchor, n, v, pick) => host.chooseColour(anchor, n, v, pick),
    localValues: () => localPies,
    keepLocal: (m) => {
      localPies = m;
      outside();
      syncValues();
    },
  });

  /** Every key of the tool: the fixed ones, then one for each quick key (pies, the person's pies too), as the host lists them. */
  function allKeys(): PaintKey[] {
    return keyList(String(host.setting("quick") ?? ""));
  }
  let keyTable = new Map<string, PaintKey>();
  const tableKeys = (): void => void (keyTable = new Map(allKeys().map((k) => [k.key, k] as const)));
  tableKeys();
  host.onSetting((n) => n === "quick" && tableKeys());
  host.onSetting((n) => /^(checker|borderColour)/.test(n) && (displayLook(), redraw()));
  // (the pen's speed and tilt, as Settings › Painting › Tablet says)
  const penLook = (): void => void Object.assign(penSettings, { max: Number(host.setting("maxBrushSpeed")) || 30, samples: Number(host.setting("speedSmoothing")) || 3, tiltOffset: Number(host.setting("tiltOffset")) || 0 });
  const flowLook = (): void => void (flowMode.hard = host.setting("flowMode") === "hard");
  penLook();
  flowLook();
  host.onSetting((n) => (n === "maxBrushSpeed" || n === "speedSmoothing" || n === "tiltOffset") && penLook());
  host.onSetting((n) => n === "flowMode" && flowLook());
  // (clipping changed: every open painting drawn again by its new rule)
  host.onSetting((n) => {
    if (n !== "clipTo") return;
    for (const d of docs) {
      d.p.clipToLayer = host.setting("clipTo") === "layer";
      d.p.recompose(null, true);
    }
    redraw();
  });
  host.onSetting((n) => n === "showRootLayer" && layersPanel.draw());
  host.onSetting((n) => n === "maxBrushSize" && (syncValues(), toolOptions.draw()));
  host.onSetting((n) => n.startsWith("canvasOnly") && (canvasOnlyParts(), redraw()));
  host.onSetting((n) => (n === "selectionBar" || n === "selectionBarPin") && placeSelBar());
  host.onSetting((n) => n === "gpuCanvas" && (glOn(), redraw()));
  host.onSetting((n) => /^(eraser)?(cursorShape|outlineShape|outlineWhilePainting|outlineEffectiveSize|cursorColour|eraserSeparate|CursorShape|OutlineShape|OutlineWhilePainting|OutlineEffectiveSize|CursorColour)$/.test(n) && redrawOver());
  /** A key event as the keymap writes it ("Ctrl+Shift+A", "PageUp", "+"), so that a key it sends on is found in the table. */
  const comboOf = (e: KeyboardEvent): string => {
    const k = e.key;
    if (["Control", "Shift", "Alt", "Meta", "AltGraph"].includes(k)) return "";
    let key = k === " " ? "Space" : k.length === 1 ? k.toUpperCase() : k;
    if (e.altKey && /^Key[A-Z]$/.test(e.code)) key = e.code.slice(3);
    else if (e.altKey && /^Digit[0-9]$/.test(e.code)) key = e.code.slice(5);
    // (Ctrl+Shift with ' or ; : the key itself, not what Shift makes of it, as the original's Show Grid and Snap To Grid are written)
    const base = e.shiftKey && (e.ctrlKey || e.metaKey) ? ({ Quote: "'", Semicolon: ";" } as Record<string, string>)[e.code] : undefined;
    if (base) key = base;
    const shiftable = !!base || /^[A-Z0-9]$/.test(key) || key.length > 1;
    return [e.ctrlKey || e.metaKey ? "Ctrl" : "", e.altKey ? "Alt" : "", e.shiftKey && shiftable ? "Shift" : "", key].filter(Boolean).join("+");
  };
  /** Keys that repeat while held (a size, a zoom, a turn); the rest act once. */
  const REPEATS = new Set(["undo", "redo", "sizeStep", "opacityStep", "shade", "zoomIn", "zoomOut", "rotateLeft", "rotateRight", "layerStep"]);

  // ---- keys
  /** Whether a key is the view's: while it is shown, wherever the focus is but in a field, a dialog or a menu of the page's. */
  const ours = (e: KeyboardEvent): boolean => {
    // (the app's own tools on a vector layer have the keys: theirs, as on the canvas; but the painting's view keys they have no use for
    // (Tab's Show Canvas Only, Full Screen, the view's turns) stay the painting's, so the view can always be left as it was entered)
    const ved = vectorEd?.ed;
    if (ved?.keys() && (ved.keys(e) || keyTable.get(comboOf(e))?.group !== KEY_GROUPS.view)) return false;
    const t = e.target as HTMLElement | null;
    if (!shown || !t) return false;
    // (a field typed in keeps its keys; a slider or a list keeps its arrows and letters, but Ctrl+Z and the other Ctrl keys are the view's,
    // so undo works whatever was touched last)
    if (t.closest?.('textarea, [contenteditable]:not([contenteditable="false"]), input:not([type=range]):not([type=checkbox]):not([type=radio]):not([type=button]):not([type=color])')) return false;
    // (a list keeps its keys; a slider its arrows; a button, a box or a switch its Space and Enter: any other key is the view's, so Delete
    // and the tools' letters still work after a panel's button or slider was clicked, which keeps the focus)
    if (!(e.ctrlKey || e.metaKey)) {
      if (t.closest?.("select")) return false;
      if (t.closest?.("input[type=range]") && /^(Arrow|Home$|End$|Page)/.test(e.key)) return false;
      if ((e.key === " " || e.key === "Enter") && t.closest?.("input, button, summary, a[href], [role='button'], [role='menuitem'], [role='tab']")) return false;
    }
    if (t.closest?.("dialog, .pop-menu, .lib-pick")) return false;
    return root.contains(t) || t === document.body || !t.closest?.("#nav, .layers-panel, #notices, [role=dialog]");
  };
  // commands: painting.<action> (each key runs its action, as Settings > Shortcuts binds it), painting.quick (a quick key pressed)
  document.addEventListener("keydown", (e) => {
    if (!ours(e)) return;
    const k = e.key.toLowerCase(), mod = e.ctrlKey || e.metaKey;
    e.stopPropagation();
    // view-state: (the keys that pick a colour held: the cursor shows the picker at once)
    if (k === "control" || k === "alt" || k === "shift" || k === "meta") notePickKeys(e);
    // commands: find.palette (Ctrl+Enter, the original's action search: every action found by its name)
    if (k === "enter" && mod && !e.altKey && !e.shiftKey && !(e.target as HTMLElement).closest?.("input, textarea, select, [contenteditable]")) {
      e.preventDefault();
      return host.findCommand();
    }
    // view-state: (Ctrl held while a magnetic path is made: a line to the pointer; let go, the path is selected, as the original's)
    if (k === "control" && tool === "magnetic" && mag && !e.repeat) {
      mag.continued = true;
      redrawOver();
    }
    // (a key held with Space changes what a drag does, and the cursor says so at once)
    if (space && (k === "control" || k === "shift" || k === "alt" || k === "meta")) {
      spaceMode = viewMode(e, true);
      placeCursor();
      e.preventDefault();
      return;
    }
    if (k === " ") {
      space = true;
      spaceMode = viewMode(e, true);
      placeCursor();
      e.preventDefault();
      return;
    }
    // (the Reference Images tool's arrow keys, as the original's, while no field has the keys)
    if (tool === "refImages" && !mod && !(e.target as HTMLElement).closest?.("input, textarea, select, [contenteditable]") && refTool.key(e)) {
      e.preventDefault();
      return;
    }
    if (k === "escape") {
      // view-state: (Escape closes a pie or a panel under the pointer, and drops a selection being drawn)
      quick.close();
      if (shape || encBrush || patchPts) {
        shape = null;
        encBrush = null;
        patchPts = null;
        redrawOver();
      }
      if (figure) dropFigure();
      // (the assistant being made dropped, as the original's)
      if (tool === "assistant") assistTool.escape();
      // commands: painting.referencePick (Escape lets a drag go back where it began, as the original's, or else lets the picked go)
      if (tool === "refImages") refTool.escape();
      // commands: painting.magneticDiscard (Escape lets the path go, as the original's)
      if (tool === "magnetic" && mag) host.runCommand("magneticDiscard");
      // commands: painting.transformReset (Escape takes the transform back, as the original's)
      if (tool === "transform" && tf) host.runCommand("transformReset");
      if (tool === "crop" && cropHave) {
        // (the rectangle let go, as the original's)
        cropHave = false;
        placeCursor();
        redrawOver();
      }
      return;
    }
    if (k === "enter" && tool === "transform" && tf) {
      // commands: painting.transformApply (Enter keeps the transform, as the original's)
      host.runCommand("transformApply");
      e.preventDefault();
      return;
    }
    if (k === "enter" && tool === "crop" && cropHave) {
      // commands: painting.crop (Enter applies the rectangle, as the original's)
      host.runCommand("crop");
      e.preventDefault();
      return;
    }
    if (k === "enter" && tool === "colorize" && painting?.find(painting.active)?.node.mask === "colorize") {
      // commands: painting.colorizeUpdate (Enter updates the colouring, as the original's)
      host.runCommand("colorizeUpdate");
      e.preventDefault();
      return;
    }
    if (k === "enter" && tool === "magnetic" && mag) {
      // commands: painting.magneticComplete (Enter selects the path, as the original's)
      host.runCommand("magneticComplete");
      e.preventDefault();
      return;
    }
    if (k === "enter" && (figure?.kind === "points" || figure?.kind === "bezier")) {
      // view-state: (Enter ends a polygon or polyline being drawn: its command paints or selects it)
      endFigure();
      e.preventDefault();
      return;
    }
    // (Undo and Redo are the view's own keys, in Settings › Shortcuts with the rest; Ctrl+Y redoes too, and saving keeps its keys)
    if (mod && k === "y" && !e.shiftKey && !e.altKey) host.runCommand("redo");
    else if (mod && k === "s") host.runCommand(e.altKey ? "checkpoint" : e.shiftKey ? "saveAs" : "save");
    else if (k === "f4" && !mod && !e.shiftKey && !e.altKey) host.runCommand("saveBackup");
    else {
      const pk = keyTable.get(comboOf(e));
      if (!pk) return;
      if (e.repeat && !(pk.action && REPEATS.has(pk.action))) return void e.preventDefault();
      // (the Reference Images tool takes the painting's Select All, Deselect, Cut, Copy, Paste and Delete for its images, as the original's)
      const took = pk.action && tool === "refImages" ? refTool.takes(pk.action) : null;
      if (took) host.runCommand(took[0], took[1]);
      else if (pk.action) host.runCommand(pk.action, { ...(pk.options ?? {}) });
      else {
        held.add(pk.id);
        host.runCommand("quick", { id: pk.id, down: true });
      }
    }
    e.preventDefault();
  });
  // commands: painting.quick (a quick key let go: a pie picks, a held key lets go)
  document.addEventListener("keyup", (e) => {
    if (!shown) return;
    if (tool === "magnetic" && mag?.continued && (e.key === "Control" || !e.ctrlKey)) {
      mag.continued = false;
      // commands: painting.magneticComplete (Ctrl let go between clicks: the path selected)
      if (magPoints().length > 1 && !mag.down) host.runCommand("magneticComplete");
      else redrawOver();
    }
    // view-state: (the keys that pick let go: the tool's own cursor again)
    if (["Control", "Shift", "Alt", "Meta"].includes(e.key)) notePickKeys(e);
    if (e.key === " ") {
      space = false;
      spaceMode = null;
      placeCursor();
    } else if (space && ["Control", "Shift", "Alt", "Meta"].includes(e.key)) {
      spaceMode = viewMode(e, true);
      placeCursor();
    }
    // (a key let go is found by its key alone: the modifiers may have come up first)
    const c = comboOf(e);
    const pk = keyTable.get(c) ?? [...keyTable.values()].find((x) => !x.action && x.key.split("+").pop() === c.split("+").pop() && (quick.showing() !== "" || held.has(x.id)));
    if (pk && !pk.action && held.has(pk.id)) {
      held.delete(pk.id);
      host.runCommand("quick", { id: pk.id, down: false });
    }
  });
  /** The quick keys down now (a key let go after the modifiers still finds its own). */
  const held = new Set<string>();
  // view-state: (keys held when the window loses focus are let go)
  window.addEventListener("blur", () => {
    space = false;
    spaceMode = null;
    held.clear();
    if (pickHeld) (pickHeld = false), placeCursor();
  });

  // ---- the touch bar's brush pie: pressed, slid to a brush, lifted
  const touchPie = root.querySelector<HTMLElement>("[data-touch-pie]")!;
  // commands: painting.brush (the brush slid to, when the finger is lifted)
  touchPie.addEventListener("pointerdown", (e) => {
    e.preventDefault();
    quick.openPie("pie.brushes", e.clientX, e.clientY);
    const lift = (): void => {
      document.removeEventListener("pointerup", lift, true);
      quick.release();
    };
    // commands: painting.brush (the finger lifted picks the brush slid to)
    document.addEventListener("pointerup", lift, true);
  });

  // ---- drawing the parts when the painting changes
  let thumbTimer = 0;
  function onPainting(box: Box | null): void {
    keepPreviews(box);
    glDirty = box === null || glDirty === "all" ? "all" : glDirty ? { x0: Math.min(glDirty.x0, box.x0), y0: Math.min(glDirty.y0, box.y0), x1: Math.max(glDirty.x1, box.x1), y1: Math.max(glDirty.y1, box.y1) } : box;
    mipDirty = box === null || mipDirty === "all" ? "all" : mipDirty ? { x0: Math.min(mipDirty.x0, box.x0), y0: Math.min(mipDirty.y0, box.y0), x1: Math.max(mipDirty.x1, box.x1), y1: Math.max(mipDirty.y1, box.y1) } : box;
    if (box === null) {
      ants = null;
      redraw();
    } else redrawBox(box);
    clearTimeout(thumbTimer);
    thumbTimer = window.setTimeout(drawThumbs, 250);
  }
  function refresh(): void {
    syncVectors();
    mixerPanel.draw();
    taskPanel.draw();
    gridPanel.sync();
    overview.changed();
    histogram.changed();
    channelsPanel.changed();
    channelPic = null;
    compositionsPanel.draw();
    snapshotsPanel.draw();
    syncColorizeBar();
    colorizeSoon();
    if (tool === "colorize") toolOptions.draw();
    syncValues();
    history.draw();
    drawLayers();
    drawVersions();
    drawColours();
    // (the tab's modified mark follows a change at once, as the original's)
    if (unsaved !== markShown) drawDocs();
    redraw();
  }

  // ---- the paintings open, as tabs
  /** The painting shown, kept as it is in its tab (to come back to it as it was left). */
  function stash(): void {
    // (a transform under way is kept before another painting is shown, as the original ends its stroke)
    if (tf) transformEnd();
    const d = current;
    if (!d) return;
    Object.assign(d, { name, unsaved, savedAt, localPies, recorder, pose: { ...pose }, tag });
    // (what belongs to the painting, not the view, is the same in every tab of it)
    for (const v of viewsOf(d)) Object.assign(v, { name, unsaved, savedAt, localPies, recorder, tag });
  }
  /** Paintings a crop made, and the paintings before and after them (to undo and redo the crop). */
  const crops = new WeakMap<Painting, { before: Painting | null; after: Painting | null; rect?: IRect; title?: string }>();
  /** The painting shown, swapped for another in its tab (a crop, or a crop undone), seen whole. */
  function replacePainting(next: Painting): void {
    stash();
    const d = current;
    if (!d) return;
    d.p.onChange = () => undefined;
    for (const v of viewsOf(d)) v.p = next;
    d.p = next;
    load(d);
    fit();
  }
  /** Show an open painting as it was left. */
  function load(d: Doc): void {
    settle();
    finishTools();
    cancelStroke();
    current = d;
    lifted = null;
    painting = d.p;
    hookTools(d.p);
    name = d.name;
    unsaved = d.unsaved;
    savedAt = d.savedAt;
    localPies = d.localPies;
    recorder = d.recorder;
    tag = d.tag;
    pose = { ...d.pose };
    thumbs.clear();
    ants = null;
    isolated = null;
    d.p.peek = new Set();
    d.p.onChange = onPainting;
    // (the Crop tool starts again on another painting, as the original's on another view)
    if (tool === "crop") cropActivate();
    drawRecorder();
    refresh();
    loadFiles();
    drawDocs();
  }
  /** With no painting open, the start page: a new painting, one to open, and the paintings opened lately. */
  function drawHome(): void {
    const home = root.querySelector<HTMLElement>("[data-home]")!;
    const left = !home.hidden && docs.length > 0;
    home.hidden = docs.length > 0;
    // (the start page alone, as the original's welcome page: no tools, dockers, options or status for a painting that is not there)
    root.classList.toggle("is-home", !home.hidden);
    if (home.hidden) {
      home.replaceChildren();
      // (the first painting opened from the start page takes the keys: left on the view's tab up top, none of them would reach it)
      if (left && shown && !document.activeElement?.closest("dialog, input, textarea, select")) surface.focus({ preventScroll: true });
      return;
    }
    const button = (a: PaintingAction, words: string): string => `<button type="button" class="pt-home-btn" data-act="${a}" title="${esc(PAINTING_ACTIONS[a].title)}">${I(PAINTING_ACTIONS[a].icon)}<span>${esc(words)}</span></button>`;
    home.innerHTML = `<div class="pt-home-card"><h2>No painting open</h2><div class="pt-home-acts">${button("new", "New painting")}${button("open", "Open painting")}</div><div data-home-recent></div></div>`;
    void host.recentPaintings().then((recent) => {
      const at = home.querySelector<HTMLElement>("[data-home-recent]");
      if (!at || !recent.length) return;
      at.innerHTML = `<div class="pt-home-head"><h3>Opened lately</h3><button type="button" class="pt-home-btn" data-home-clear title="${esc(PAINTING_ACTIONS.recentClear.hint)}">${I(PAINTING_ACTIONS.recentClear.icon)}<span>Clear</span></button></div><ul class="pt-home-recent">${recent.slice(0, 8).map((r) => `<li><button type="button" data-home-open="${esc(r.hash)}" title="Open it again">${I("folderClock")}<span>${esc(r.name)}</span></button></li>`).join("")}</ul>`;
    });
  }
  // commands: painting.open, painting.recentClear (a painting opened lately, or the list emptied, from the start page)
  root.querySelector<HTMLElement>("[data-home]")!.addEventListener("click", (e) => {
    const r = (e.target as HTMLElement).closest<HTMLElement>("[data-home-open]");
    if (r) host.runCommand("open", { hash: r.dataset["homeOpen"] });
    if ((e.target as HTMLElement).closest("[data-home-clear]")) {
      host.runCommand("recentClear", {});
      root.querySelector("[data-home-recent]")?.replaceChildren();
    }
  });
  function drawDocs(): void {
    const el = root.querySelector<HTMLElement>("[data-docs]")!;
    // (a tab for every open painting, one alone too: its name is shown there once, and its × closes it)
    el.hidden = docs.length === 0;
    markShown = unsaved;
    drawHome();
    el.innerHTML = docs.map((d, i) => {
      const on = d === current, n = on ? name : d.name, dirty = on ? unsaved : d.unsaved;
      return `<span class="pt-doc${on ? " is-on" : ""}"><button type="button" role="tab" class="pt-doc-tab" data-doc="${i}" aria-selected="${on}" title="${esc(n)}">${esc(n.replace(/\.ora$/i, ""))}${dirty ? " *" : ""}</button><button type="button" class="pt-btn pt-doc-x" data-doc-close="${i}" aria-label="Close ${esc(n)}" title="Close ${esc(n)}">${I("x")}</button></span>`;
    }).join("");
  }
  // commands: painting.docPick, painting.docClose (a painting's tab picked or closed)
  root.querySelector<HTMLElement>("[data-docs]")!.addEventListener("click", (e) => {
    const t = e.target as HTMLElement;
    const x = t.closest<HTMLElement>("[data-doc-close]");
    if (x) return host.runCommand("docClose", { index: Number(x.dataset["docClose"]) });
    const b = t.closest<HTMLElement>("[data-doc]");
    if (b) host.runCommand("docPick", { index: Number(b.dataset["doc"]) });
  });

  // ---- actions
  const str = (v: unknown): string | undefined => (typeof v === "string" ? v : undefined);
  const num = (v: unknown): number | undefined => (typeof v === "number" && Number.isFinite(v) ? v : undefined);
  /** The layer active before this one (; goes back to it). */
  let lastActive = "";
  /** Toggle Zoom Fit To Page: the view before it fitted, and the fitted view (still that: back to the one before). */
  let beforeFit: { cx: number; cy: number; zoom: number; fitted: string } | null = null;
  /** The menu anchor where the pointer is (the stage's middle when it has not moved yet), for a menu or window the original opens there. */
  function atPointer(): HTMLElement {
    const at0 = stage.querySelector<HTMLElement>("[data-menu-at]")!, r = stage.getBoundingClientRect();
    const at = lastPointer.x || lastPointer.y ? lastPointer : stageMidOnPage();
    at0.style.setProperty("--pt-at-x", `${at.x - r.left}px`);
    at0.style.setProperty("--pt-at-y", `${at.y - r.top}px`);
    return at0;
  }
  /** Force Palette Colours: a colour chosen in a colour window made the loaded palette's nearest swatch, as the original's. */
  const forced = (hex: string): string => (prefs.forcePalette && palDoc ? closestSwatch(hex, swatchesOf(palDoc).map(({ s: w }) => w.hex)) : hex);
  /** Painting with the pen's eraser end (Eraser Preset): each end keeps the brush used with it last, the eraser's at first the original's. */
  let onEraserEnd = false;
  const ERASER_BRUSH = "file:a)_Eraser_Circle.kpp";
  function useDevice(eraserEnd: boolean): Done {
    prefs.devices[onEraserEnd ? "eraser" : "pen"] = prefs.brush;
    onEraserEnd = eraserEnd;
    const want = prefs.devices[eraserEnd ? "eraser" : "pen"] || (eraserEnd ? ERASER_BRUSH : prefs.brush);
    keep();
    const id = brushById(want) ? want : prefs.brush;
    if (id !== prefs.brush) act("brush", { id }, false);
    return { ok: true, what: eraserEnd ? "Eraser preset" : "Brush preset" };
  }
  /** The file and brush toolbars shown or hidden (Hide File Toolbar, Hide Brushes and Stuff Toolbar). */
  const showBars = (): void => layoutBar();

  const layerArg = (o: Record<string, unknown>): string => str(o["layer"]) ?? painting?.active ?? "";
  /** A shape selection tool's adjustments (Tool Options): anti-aliasing, grow or shrink, feather. */
  const shapeAdjust = (t: "rect" | "ellipse" | "polygonal" | "lasso" | "bezierSelect" | "magnetic"): { antiAlias: boolean; grow: number; feather: number; stopAtDarkest: boolean } => {
    const so = prefs.selectTools[t];
    return { antiAlias: so.antiAlias, grow: so.grow, feather: so.feather, stopAtDarkest: false };
  };
  const changed = (): void => {
    unsaved = true;
    painting?.editTick();
    recorder.afterStroke(painting!);
    refresh();
  };

  /** The view's commands that read the painting's pixels or change which layer or painting is shown or painted on: a stroke still
   *  finishing is finished first for them too. */
  const SEES_PAINTING: ReadonlySet<PaintingAction> = new Set<PaintingAction>(["pickColour", "sampleScreen", "editCopy", "layerClipCopy", "layerPick", "layersPick", "docPick", "cloneSource"]);
  function act(a: PaintingAction, o: Record<string, unknown>, allowPaint: boolean): Done {
    // (a stroke still painting after the pen went up is finished and kept first: every command that changes or reads the painting sees it
    // with it. One that only changes the view or the panels leaves it to finish frame by frame: finishing a long stroke's rest at once,
    // for a zoom or a panel opened, held the app for seconds)
    // (strokes that wait are painted first for any command: one that changed the brush would paint them with the new one)
    if (PAINTING_ACTIONS[a].kind !== "view" || SEES_PAINTING.has(a)) {
      // (while strokes still paint, it waits its turn behind them, the app going on: a Delete or an Undo right after a big stroke finished
      // that stroke at once, holding the app for seconds; a stroke begun after it waits for it)
      const last = turns.at(-1);
      // (Undo while the last stroke is still painted in full after its preview: that stroke taken back at once, as the original cancels a
      // stroke still being worked out; it was painted to its end first, 15 to 30 s for a big textured brush)
      if (a === "undo" && last && last !== live && !runningAfter) return takeBackStroke(last);
      if (last && a !== "stroke" && !runningAfter && SEES_PAINTING.has(a) === false) {
        if (!(a === "clear" && clearAtOnce(str(o["layer"]) ?? painting?.active ?? ""))) {
          return { ok: true, wait: new Promise<Done>((done) => afterStrokes.push({ after: last, run: () => done(act(a, o, allowPaint)) })) };
        }
      }
      settle();
    }
    const p = painting;
    const needs = (): Done | null => (p ? null : fail("No painting is open."));
    switch (a) {
      case "stroke": {
        if (!allowPaint) return fail("Painting strokes is for people; AI agents may paint only in a test setup.");
        const n = needs();
        if (n) return n;
        const pts = cleanPoints(o["points"]);
        if (!pts) return fail('"points" is a list of [x, y, pressure] in the painting\'s px (then, if known: ms since the start, tilt across, tilt down, twist, wheel).');
        const token = str(o["token"]);
        const t0 = performance.now();
        const hs = o["hands"];
        if (hs !== undefined && (!Array.isArray(hs) || hs.length > 200 || !hs.every((m) => Array.isArray(m) && m.length === 6 && m.every((v) => typeof v === "number" && Number.isFinite(v))))) return fail('"hands" is a list of [a, b, c, d, e, f] transforms.');
        const hands = hs as Hand[] | undefined, onKeys = p!.find(p!.active)?.node.mask === "colorize", label = onKeys ? "Colourize Mask Key Stroke" : hands ? "Multibrush Stroke" : o["dynamic"] === true ? "Dynamic Brush Stroke" : "Stroke";
        // (a stroke on a colorize mask: its colour a key stroke, in the same step)
        const keyed = (colour: string, erase: boolean): void => void (onKeys && ops.colorizeAfterStroke(p!, p!.active, colour, erase));
        if (token && lifted?.token === token) {
          const l = lifted;
          lifted = null;
          p!.change(label, () => (l.s.end(), keyed(prefs.colour, eraser)), 1);
        } else {
          const b = str(o["brush"]) ? brushById(str(o["brush"])!) : brush();
          if (!b) return fail(`There is no brush “${str(o["brush"])}”. The brushes: ${allBrushes().map((x) => x.id).join(", ")}.`);
          const colour = str(o["colour"]);
          if (colour !== undefined && !HEX.test(colour)) return fail('"colour" is #rrggbb.');
          const cloneFrom = pts.length ? cloneFor(b, pts[0]![0], pts[0]![1]) : undefined;
          if (typeof cloneFrom === "string") return fail(cloneFrom);
          const s = p!.begin({ ...(cloneFrom ? { clone: cloneFrom } : {}), brush: b, size: clamp(num(o["size"]) ?? sizeOf(b), 1, maxSize()), opacity: clamp(num(o["opacity"]) ?? opacityOf(b), 0, 1), colour: colour ?? prefs.colour, second: prefs.second, gradient: brushGradient(b), erase: o["erase"] === undefined ? eraser : o["erase"] === true, curve: curveNow(), blend: strokeBlendOf(b), ...(hands ? { hands } : {}) });
          if (typeof s === "string") return fail(s);
          p!.change(label, () => (s.add(pts), s.end(), keyed(colour ?? prefs.colour, o["erase"] === undefined ? eraser : o["erase"] === true)), 1);
        }
        const t1 = performance.now();
        if (!eraser) used(prefs.colour);
        if (host.setting("commonAuto") === true && host.setting("commonShow") !== false) takeCommon();
        keep();
        const t2 = performance.now();
        changed();
        lift = { stroke: Math.round(t1 - t0), prefs: Math.round(t2 - t1), panels: Math.round(performance.now() - t2), sent: Math.round(t0 - liftAt) };
        return ok;
      }
      case "palettesImport":
        return fail("Palette files are brought in by the app's Import.");
      case "paletteLoad": {
        const name = str(o["name"]);
        if (name) return { ok: true, what: name, wait: palLoad(name) };
        // (as the original's palette chooser: the palettes, then add, import, remove and export)
        const at = bars.palette!.querySelector<HTMLElement>('[data-act="paletteLoad"]') ?? panels.palette;
        void listPalettes().then((files) => {
          const cur = palDoc?.name;
          host.menu(at, "Palettes", [
            ...files.map((f): PaintMenuRow => ({ name: f.name, icon: "palette", hint: f.file, does: ["paletteLoad", { name: f.name }], checked: f.name === cur })),
            { name: "Add new palette", icon: "squarePlus", hint: "An empty palette", does: ["paletteNew"], sep: files.length > 0 },
            { name: "Import palette", icon: "arrowDownToLine", hint: "Palette files into resources", does: ["palettesImport"] },
            ...(cur ? [{ name: "Remove palette", icon: "x", hint: "Out of the lists (its file is kept)", does: ["paletteDelete", { name: cur }], ...(builtInWhy("palettes", cur) ? { off: BUILT_IN } : {}) } as PaintMenuRow, { name: "Export palette", icon: "download", hint: "Its file, downloaded", does: ["paletteExport", { name: cur }] } as PaintMenuRow] : []),
          ]);
        });
        return { ok: true, what: "Palettes" };
      }
      case "paletteNew": {
        const name = str(o["name"])?.trim();
        if (!name) {
          openNewPalette(palWindows, (n, gpl) => host.runCommand("paletteNew", { name: n, type: gpl ? "gpl" : "kpl" }));
          return { ok: true, what: "New Palette" };
        }
        const d = newPalette(name.slice(0, 200), o["type"] === "gpl");
        const file = `${d.name.split(" ").join("_")}${d.gpl ? ".gpl" : ".kpl"}`;
        if (palFiles.some((f) => f.name === d.name)) return fail(`There is a palette “${d.name}” already.`);
        return {
          ok: true,
          what: d.name,
          wait: (async (): Promise<Done> => {
            const err = await host.savePalette(file, paletteParts(d));
            if (err) return fail(err);
            prefs.palettesRemoved = prefs.palettesRemoved.filter((x) => x !== d.name);
            return palLoad(d.name);
          })(),
        };
      }
      case "paletteDelete": {
        const name = str(o["name"]) ?? palDoc?.name;
        if (!name) return fail("Load a palette first.");
        const kept = builtInWhy("palettes", name);
        if (kept) return fail(kept);
        if (!prefs.palettesRemoved.includes(name)) prefs.palettesRemoved = [...prefs.palettesRemoved, name];
        keep();
        if (palDoc?.name === name) {
          palDoc = null;
          palFile = "";
          palSel = null;
          prefs.palette = "";
        }
        palettePanel.draw();
        return { ok: true, what: name, wait: listPalettes().then(() => ({ ok: true, what: name }) as Done) };
      }
      case "paletteExport": {
        const name = str(o["name"]) ?? palDoc?.name;
        const f = palFiles.find((x) => x.name === name);
        if (!f) return fail("Load a palette first.");
        return { ok: true, what: f.file, wait: host.exportPalette(f.file).then((done): Done => (done ? { ok: true, what: f.file } : fail("The palette's file could not be read."))) };
      }
      case "paletteSave":
        if (palDoc && palLocked.has(palFile)) return fail(`“${palDoc.name}” is locked.`);
        return { ok: true, wait: palSave() };
      case "paletteLock": {
        if (!palDoc) return fail("Load a palette first.");
        const on = typeof o["on"] === "boolean" ? o["on"] : !palLocked.has(palFile);
        if (on) palLocked.add(palFile);
        else palLocked.delete(palFile);
        palettePanel.draw();
        return { ok: true, what: on ? "Locked" : "Unlocked" };
      }
      case "paletteUndo":
      case "paletteRedo": {
        if (!palDoc) return fail("Load a palette first.");
        if (palLocked.has(palFile)) return fail(`“${palDoc.name}” is locked.`);
        const h = palHist(), [from, to] = a === "paletteUndo" ? [h.undo, h.redo] : [h.redo, h.undo];
        const back = from.pop();
        if (!back) return { ok: true, what: "Nothing to undo" };
        to.push(JSON.stringify(palDoc));
        palDoc = JSON.parse(back) as PaletteDoc;
        palModified.add(palFile);
        palettePanel.draw();
        return ok;
      }
      case "paletteSwatch": {
        if (!palDoc) return fail("Load a palette first.");
        const at = palPlace(o), g = at && palDoc.groups.find((x) => x.name === at.group);
        if (!at || !g) return fail("There is no such group.");
        if (at.col === -1 && at.row === -1) {
          palSel = at;
          palettePanel.draw();
          return { ok: true, what: g.name };
        }
        if (at.col < 0 || at.col >= palDoc.columns || at.row < 0) return fail("That place is outside the palette.");
        const s = swatchAt(g, at.col, at.row);
        palSel = at;
        if (o["pick"] === false) return palettePanel.draw(), ok;
        // (a swatch: the foreground colour; an empty place: the foreground colour put there, as the original's)
        if (s) {
          palettePanel.draw();
          return act("colour", { hex: s.hex }, allowPaint);
        }
        const n = colourCount(palDoc) + 1;
        const r = palChange((d) => setSwatch(palGroup(d, at)!, at.col, at.row, { hex: prefs.colour, name: `Colour ${n}`, id: String(n), spot: false }));
        if (!r.ok) palettePanel.draw();
        return r;
      }
      case "paletteAdd": {
        if (!palDoc) return fail("Load a palette first.");
        const n = colourCount(palDoc) + 1, hex = (str(o["colour"]) ?? prefs.colour).toLowerCase();
        if (!HEX.test(hex)) return fail('"colour" is #rrggbb.');
        if (str(o["group"]) === undefined) {
          if (palLocked.has(palFile)) return fail(`“${palDoc.name}” is locked.`);
          openSwatchWindow(palWindows, palDoc.groups.map((g) => g.name), { hex, name: `Colour ${n}`, id: String(n), spot: false }, (s, group) => host.runCommand("paletteAdd", { group, colour: s.hex, name: s.name, id: s.id, spot: s.spot }));
          return { ok: true, what: "Add a new Colour Swatch" };
        }
        return palChange((d) => {
          const g = palGroup(d, o);
          if (!g) return "There is no such group.";
          const [col, row] = addSwatch(d, g, { hex, name: str(o["name"]) ?? `Colour ${n}`, id: str(o["id"]) ?? String(n), spot: o["spot"] === true });
          palSel = { group: g.name, col, row };
        });
      }
      case "paletteModify": {
        if (!palDoc) return fail("Load a palette first.");
        const at = palPlace(o), g = at && palDoc.groups.find((x) => x.name === at.group);
        if (!at || !g) return fail("Pick a swatch or a group first.");
        if (palLocked.has(palFile)) return fail(`“${palDoc.name}” is locked.`);
        const asked = o["colour"] === undefined && o["name"] === undefined && o["id"] === undefined && o["spot"] === undefined;
        if (at.col === -1 && at.row === -1) {
          // (a group: its name, as the original's rename)
          if (!g.name) return fail("The palette's own group has no name.");
          if (asked) {
            void host.askText("Rename swatch group", "New swatch group name:", g.name).then((v) => v?.trim() && host.runCommand("paletteModify", { group: g.name, column: -1, row: -1, name: v.trim() }));
            return { ok: true, what: "Rename" };
          }
          const name = str(o["name"])?.trim();
          if (!name) return fail('"name" is the group\'s new name.');
          return palChange((d) => {
            if (d.groups.some((x) => x.name === name && x.name !== g.name)) return `There is a group “${name}” already.`;
            palGroup(d, at)!.name = name;
            palSel = { ...at, group: name };
          });
        }
        const s = swatchAt(g, at.col, at.row);
        if (!s) return fail("There is no swatch there.");
        if (asked) {
          openSwatchWindow(palWindows, null, s, (x) => host.runCommand("paletteModify", { group: at.group, column: at.col, row: at.row, colour: x.hex, name: x.name, id: x.id, spot: x.spot }));
          return { ok: true, what: "Edit swatch" };
        }
        const hex = (str(o["colour"]) ?? s.hex).toLowerCase();
        if (!HEX.test(hex)) return fail('"colour" is #rrggbb.');
        return palChange((d) => setSwatch(palGroup(d, at)!, at.col, at.row, { hex, name: str(o["name"]) ?? s.name, id: str(o["id"]) ?? s.id, spot: typeof o["spot"] === "boolean" ? o["spot"] : s.spot }));
      }
      case "paletteRemove": {
        if (!palDoc) return fail("Load a palette first.");
        const at = palPlace(o), g = at && palDoc.groups.find((x) => x.name === at.group);
        if (!at || !g) return fail("Pick a swatch or a group first.");
        if (at.col === -1 && at.row === -1) {
          if (!g.name) return fail("The palette's own group cannot be removed.");
          if (palLocked.has(palFile)) return fail(`“${palDoc.name}” is locked.`);
          if (typeof o["keep"] !== "boolean") {
            openRemoveGroup(palWindows, (k) => host.runCommand("paletteRemove", { group: g.name, column: -1, row: -1, keep: k }));
            return { ok: true, what: "Removing Swatch Group" };
          }
          const r = palChange((d) => void removeGroup(d, g.name, o["keep"] === true));
          if (r.ok) palSel = null;
          return r;
        }
        if (!swatchAt(g, at.col, at.row)) return fail("There is no swatch there.");
        const r = palChange((d) => void removeSwatch(palGroup(d, at)!, at.col, at.row));
        if (r.ok) (palSel = null), palettePanel.draw();
        return r;
      }
      case "paletteEdit": {
        if (!palDoc) return fail("Load a palette first.");
        if (palLocked.has(palFile)) return fail(`“${palDoc.name}” is locked.`);
        if (o["doc"] !== undefined) {
          const clean = cleanPaletteDoc(o["doc"], palDoc.gpl);
          if (!clean) return fail('"doc" is a whole palette: {"name","columns","groups":[…]}, its first group named "".');
          return palChange((d) => void Object.assign(d, clean));
        }
        if (o["name"] === undefined && o["columns"] === undefined && o["group"] === undefined) {
          openPaletteEditor({ ...palWindows, askText: (t, l, v) => host.askText(t, l, v) }, palDoc, (d) => host.runCommand("paletteEdit", { doc: d }));
          return { ok: true, what: "Palette Editor" };
        }
        return palChange((d) => {
          const name = str(o["name"])?.trim(), cols = num(o["columns"]), group = str(o["group"])?.trim();
          if (name) d.name = name.slice(0, 200);
          if (cols !== undefined) setColumns(d, cols);
          if (group) {
            if (d.gpl) return "A GIMP palette keeps no groups.";
            if (d.groups.some((g) => g.name === group)) return `There is a group “${group}” already.`;
            d.groups.push({ name: group, rows: Math.trunc(num(o["rows"]) ?? 20), cells: {} });
          }
        });
      }
      case "pattern": {
        const name = str(o["name"]);
        if (!name) return fail('"name" is the pattern\'s file name.');
        prefs.pattern = name;
        keep();
        patternsPanel.refresh();
        void patternsPanel.ensure(name).then(() => patternsPanel.refresh());
        return { ok: true, what: name };
      }
      case "fill":
      case "clear": {
        if (!allowPaint) return fail("Fill and clear are for people; AI agents may change pixels only in a test setup.");
        const n = needs();
        if (n) return n;
        const colour = str(o["colour"]) ?? (o["second"] === true ? prefs.second : prefs.colour);
        if (!HEX.test(colour)) return fail('"colour" is #rrggbb.');
        // (Fill with Pattern: the current pattern repeated from the painting's top left, as the original's)
        let fillWith: string | CanvasPattern = colour;
        if (a === "fill" && o["pattern"] === true) {
          const pic = patternPicture(prefs.pattern);
          if (!pic) {
            void patternsPanel.ensure(prefs.pattern);
            return fail("The pattern is still being read; try again in a moment.");
          }
          fillWith = ctxOf(makeCanvas(1, 1)).createPattern(pic, "repeat")!;
        }
        // (the brush's blending mode, at full opacity, or at the brush's for Fill Special, as the original's)
        const b = brush(), blend = b ? blendOf(b) : "normal";
        const r = a === "fill" ? editOps.fillSelection(p!, layerArg(o), fillWith, o["opacity"] === true && b ? opacityOf(b) : 1, blend) : ops.clear(p!, layerArg(o));
        if (r.ok) changed();
        return r;
      }
      case "undo":
      case "redo": {
        const n = needs();
        if (n) return n;
        // (undo while a transform is under way takes the transform back, as the original's)
        if (tf) {
          transformRestore();
          tf = null;
          redrawOver();
          if (a === "undo") return { ok: true, what: "Transform" };
        }
        if (live) return fail("Lift the pen first.");
        // (a crop is undone and redone by the painting before or after it, when this one has nothing of its own to undo or redo)
        const crop = crops.get(p!);
        beforeMove();
        if (a === "undo" && p!.canUndo === null && crop?.before) {
          const before = crop.before;
          crops.set(before, { ...(crops.get(before) ?? { before: null }), after: p! });
          replacePainting(before);
          unsaved = !atSaved();
          drawDocs();
          return { ok: true, what: crop.title ?? "Crop to selection" };
        }
        if (a === "redo" && p!.canRedo === null && crop?.after) {
          const after = crop.after;
          replacePainting(after);
          unsaved = !atSaved();
          drawDocs();
          return { ok: true, what: crops.get(after)?.title ?? "Crop to selection" };
        }
        const t = a === "undo" ? p!.undo() : p!.redo();
        if (!t) return fail(a === "undo" ? "Nothing to undo." : "Nothing to redo.");
        // (a change after an undone crop: the crop can no longer be redone)
        if (a === "undo" && crop) crops.set(p!, { ...crop, after: null });
        // (the mark follows the history, as the original's: back at the step saved or opened, it goes)
        unsaved = !atSaved();
        refresh();
        return { ok: true, what: t };
      }
      case "brush": {
        const b = brushById(str(o["id"]) ?? "");
        if (!b) return fail(`There is no such brush. The brushes: ${allBrushes().map((x) => x.id).join(", ")}.`);
        if (b.stub) readBrush(b.id);
        // (Temporarily Save Tweaks To Presets off: the brush left goes back to its own settings, as the original's)
        if (!prefs.editorSwitches.tweaks && b.id !== prefs.brush && edited.delete(prefs.brush)) for (const k of [...previews.keys()]) if (k.startsWith(`${prefs.brush}|`)) previews.delete(k);
        prefs.brush = b.id;
        if (!freehand(tool) && o["keepTool"] !== true) tool = "brush";
        if (o["fromHistory"] !== true) usePreset(prefs.presetHistory, b.id, bubbling);
        presetHistory.draw();
        keep();
        syncValues();
        // (a brush changes no pixel of the painting: only what is drawn over it, the brush's outline)
        redrawOver();
        return { ok: true, what: b.name };
      }
      case "size": {
        const px = num(o["px"]);
        if (px === undefined) return fail('"px" is a number.');
        prefs.sizes[prefs.brush] = clamp(Math.round(px * 10) / 10, 1, maxSize());
        keep();
        syncValues();
        redraw();
        return ok;
      }
      case "opacity": {
        const v = num(o["value"]);
        if (v === undefined) return fail('"value" is from 0 to 1.');
        prefs.opacities[prefs.brush] = clamp(v, 0.01, 1);
        keep();
        syncValues();
        return ok;
      }
      case "sizeStep": {
        const by = num(o["by"]) ?? 1, now = sizeOf(brush());
        // (steps that suit the size: about 10 % at a time, at least a pixel)
        const next = by > 0 ? Math.max(now + 1, now * 1.1) : Math.min(now - 1, now / 1.1);
        prefs.sizes[prefs.brush] = clamp(Math.round(next * 10) / 10, 1, maxSize());
        keep();
        syncValues();
        redrawOver();
        return ok;
      }
      case "opacityStep": {
        const by = num(o["by"]) ?? 1;
        prefs.opacities[prefs.brush] = clamp(Math.round((opacityOf(brush()) + (by > 0 ? 0.1 : -0.1)) * 100) / 100, 0.01, 1);
        keep();
        syncValues();
        return ok;
      }
      case "blend": {
        const m = str(o["mode"]);
        if (!m || m === "erase" || !knownLayerBlend(m)) return fail(`"mode" is one of ${BLEND_MODES.filter((x) => x !== "erase").join(", ")}, or any mode of the layer's Blending Mode list.`);
        if (m === "normal") delete prefs.blends[prefs.brush];
        else prefs.blends[prefs.brush] = m;
        keep();
        syncValues();
        flash(`Blending: ${(BLEND_MODES as readonly string[]).includes(m) ? BLEND_NAMES[m as BlendMode] : layerBlendName(m)}`);
        return ok;
      }
      case "blendStep": {
        const list: BlendMode[] = BLEND_MODES.filter((m) => m !== "erase"), i = list.indexOf(blendOf(brush()));
        return act("blend", { mode: list[(i + ((num(o["by"]) ?? 1) > 0 ? 1 : list.length - 1)) % list.length] }, allowPaint);
      }
      case "brushAngle": {
        const d = num(o["degrees"]);
        if (d === undefined) return fail('"degrees" is a number from 0 to 360.');
        const v = ((d % 360) + 360) % 360;
        if (v === 0) delete prefs.angles[prefs.brush];
        else prefs.angles[prefs.brush] = v;
        keep();
        return ok;
      }
      case "presetStep": {
        const by = num(o["by"]) ?? 1, ids = quick.pies.find((q) => q.id === "pie.brushes")?.values ?? listedBrushes().map((b) => b.id);
        if (by === 0) return act("brush", { id: prefs.last }, allowPaint);
        const i = ids.indexOf(prefs.brush), next = ids[(i + (by > 0 ? 1 : ids.length - 1) + ids.length) % ids.length] ?? ids[0];
        return next ? act("brush", { id: next }, allowPaint) : fail("There are no favourite brushes.");
      }
      case "shade":
        // (Make Brush Colour Lighter and Darker: the original's step of the lightness)
        return act("colourStep", { what: "lightness", by: num(o["by"]) ?? 1 }, allowPaint);
      case "colourStep": {
        const what = str(o["what"]), by = num(o["by"]) ?? 1;
        if (what !== "lightness" && what !== "saturation" && what !== "hue" && what !== "red" && what !== "blue") return fail('"what" is lightness, saturation, hue, red or blue.');
        return act("colour", { hex: colourStep(prefs.colour, what, by >= 0 ? 1 : -1) }, allowPaint);
      }
      case "brushStep": {
        // (as the original's Increase and Decrease Flow, Fade and Scatter: a tenth a step, written into the brush's own settings, as its
        // canvas resources write them into its preset; a brush with none of it is left as it is)
        const what = str(o["what"]), by = (num(o["by"]) ?? 1) >= 0 ? 0.1 : -0.1, to = num(o["to"]);
        if (what !== "flow" && what !== "fade" && what !== "scatter") return fail('"what" is flow, fade or scatter.');
        const next = (now: number, hi: number): number => clamp(to ?? now + by, 0, hi);
        const b = brush(), base = edited.get(b.id)?.brush ?? brushById(b.id);
        if (!base) return fail("There is no brush in use.");
        const params = settingsOf(base).params;
        let set: Record<string, string> | null = null, shown = "";
        if (what === "flow") {
          const v = next(Number(params.get("FlowValue") ?? 1) || 0, 1);
          set = { FlowValue: String(v) };
          shown = `Flow: ${Math.round(v * 100)}%`;
        } else if (what === "scatter") {
          if (!params.has("PressureScatter")) return { ok: true, what: "This brush has no scatter." };
          const v = next(Number(params.get("ScatterValue") ?? 0) || 0, 5);
          set = { ScatterValue: String(v), PressureScatter: v !== 0 ? "true" : "false" };
          shown = `Scatter: ${Math.round(v * 100)}%`;
        } else {
          const def = params.get("brush_definition");
          if (!def) return { ok: true, what: "This brush has no tip to fade." };
          const doc = new DOMParser().parseFromString(def, "application/xml"), mg = doc.getElementsByTagName("MaskGenerator")[0];
          if (!mg) return { ok: true, what: "This brush's tip has no fade." };
          const now = Math.max(Number(mg.getAttribute("hfade") ?? 1) || 0, Number(mg.getAttribute("vfade") ?? 1) || 0);
          const v = next(now, 1);
          // (the original sets only the attributes there: a tip without them keeps its own)
          if (mg.hasAttribute("hfade")) mg.setAttribute("hfade", String(v));
          if (mg.hasAttribute("vfade")) mg.setAttribute("vfade", String(v));
          set = { brush_definition: new XMLSerializer().serializeToString(doc) };
          shown = `Fade: ${Math.round(v * 100) / 100}`;
        }
        const r = act("brushSettings", { set, brush: b.id }, allowPaint);
        if (r.ok) flash(shown);
        return r.ok ? { ok: true, what: shown } : r;
      }
      case "instantPreview": {
        prefs.instantPreview = typeof o["on"] === "boolean" ? o["on"] : prefs.instantPreview === false;
        if (prefs.instantPreview === false) dropCopy();
        keep();
        flash(`Instant Preview ${prefs.instantPreview === false ? "off" : "on"}`);
        return { ok: true, what: `Instant Preview ${prefs.instantPreview === false ? "off" : "on"}` };
      }
      case "brushOutline": {
        // (as the original's Toggle Brush Outline: off, the shape it had kept; on again, that shape back)
        const now = String(host.setting("outlineShape") ?? "preview");
        const on = typeof o["on"] === "boolean" ? o["on"] : now === "none";
        if (on && now === "none") host.keepSetting("outlineShape", prefs.lastOutline && prefs.lastOutline !== "none" ? prefs.lastOutline : "preview");
        else if (!on && now !== "none") {
          prefs.lastOutline = now;
          keep();
          host.keepSetting("outlineShape", "none");
        }
        redrawOver();
        return { ok: true, what: `Brush outline ${on ? "on" : "off"}` };
      }
      case "selectDisplayMode": {
        const m = str(o["mode"]);
        if (m !== undefined && m !== "ants" && m !== "mask") return fail('"mode" is ants or mask.');
        prefs.selMask = m ? m === "mask" : !prefs.selMask;
        keep();
        maskOverlay = null;
        redrawOver();
        return { ok: true, what: `Selection shown as ${prefs.selMask ? "a mask" : "marching ants"}` };
      }
      case "colourWindow": {
        // (as the original's Choose Foreground and Background Colours and its Open Foreground and Background Colour Selector: the colour's
        // window, at the pointer; with Force Palette Colours on, what it picks is the palette's nearest swatch)
        const which = str(o["which"]) ?? "foreground";
        if (which !== "foreground" && which !== "background" && which !== "both") return fail('"which" is foreground, background or both.');
        const second = which === "background";
        host.chooseColour(atPointer(), second ? "Background colour" : "Foreground colour", second ? prefs.second : prefs.colour, (hex) => host.runCommand("colour", { hex: forced(hex), ...(second ? { second: true } : {}) }));
        return { ok: true, what: second ? "Background colour" : "Foreground colour" };
      }
      case "forcePalette": {
        prefs.forcePalette = typeof o["on"] === "boolean" ? o["on"] : !prefs.forcePalette;
        keep();
        return { ok: true, what: `Force palette colours ${prefs.forcePalette ? "on" : "off"}` };
      }
      case "snapPopup": {
        // (as the original's Show Snap Options Popup: what snaps, ticked, in a menu at the pointer; those for vector shapes it has not)
        const n = needs();
        if (n) return n;
        host.menu(atPointer(), "Snap to", [
          { name: "Grid", icon: "grid3x3", hint: "Snap To Grid", checked: !!p!.grid.snap, does: ["grid", { flip: "snap" }] },
          { name: "Guides", icon: "guides", hint: "Snap To Guides", checked: !!p!.guides.snap, does: ["guides", { flip: "snap" }] },
          { name: "Pixel", icon: "grid3x3", hint: "Snap Pixel", checked: prefs.snap.toPixel, does: ["snapTo", { flip: "pixel" }] },
          { name: "Image Bounds", icon: "maximize", hint: "Snap Image Bounds", checked: prefs.snap.imageBounds, does: ["snapTo", { flip: "imageBounds" }] },
          { name: "Image Center", icon: "crosshair", hint: "Snap Image Centre", checked: prefs.snap.imageCenter, does: ["snapTo", { flip: "imageCenter" }] },
        ]);
        return { ok: true, what: "Snap to" };
      }
      case "dockerBox": {
        // (as the original's Docker Box: a panel chosen in a list, shown under the pointer; the one chosen last is checked)
        const id = str(o["panel"]);
        if (id) {
          if (!PANELS.some((x) => x.id === id)) return fail(`"panel" is one of ${PANELS.map((x) => x.id).join(", ")}.`);
          prefs.dockerBox = id;
          keep();
          const at = lastPointer.x || lastPointer.y ? lastPointer : stageMidOnPage();
          quick.key(`dock.${id}`, true, at.x, at.y);
          quick.key(`dock.${id}`, false, at.x, at.y);
          return { ok: true, what: PANELS.find((x) => x.id === id)!.title };
        }
        host.menu(atPointer(), "Docker box", PANELS.filter((x) => x.id !== "tools" && x.id !== "touch").map((x): PaintMenuRow => ({ name: x.title, icon: "panelRight", hint: "Under the pointer", checked: prefs.dockerBox === x.id, does: ["dockerBox", { panel: x.id }] })));
        return { ok: true, what: "Docker box" };
      }
      case "colourPopup": {
        const what = str(o["what"]);
        if (what !== "mypaint" && what !== "minimal" && what !== "history") return fail('"what" is mypaint, minimal or history.');
        const at = lastPointer.x || lastPointer.y ? lastPointer : stageMidOnPage();
        openColourPopup(root, what, at.x, at.y, prefs.colour, colourHistory(), (hex, second) => host.runCommand("colour", { hex, ...(second ? { second: true } : {}) }));
        return { ok: true, what: what === "history" ? "Colour history" : what === "mypaint" ? "MyPaint shade selector" : "Minimal shade selector" };
      }
      case "brushSlider": {
        // (as the original's Brush Option Slider 1 to 5: the slider the toolbar holds there, opacity, size or flow as it comes, in a menu at
        // the pointer)
        const i = Math.round(num(o["index"]) ?? 0);
        if (i < 1 || i > 5) return fail('"index" is 1 to 5.');
        const b = brush();
        if (i === 1) host.menu(atPointer(), "Opacity", [{ name: "Opacity", icon: "blend", hint: "The brush's opacity", does: ["opacity", {}], range: { min: 0.01, max: 1, step: 0.01, value: opacityOf(b), option: "value" } }]);
        else if (i === 2) host.menu(atPointer(), "Size", [{ name: "Size", icon: "penBrush", hint: "The brush's size, px", does: ["size", {}], range: { min: 1, max: Math.min(maxSize(), 1000), value: Math.round(sizeOf(b)), option: "px" } }]);
        else {
          const base = edited.get(b.id)?.brush ?? brushById(b.id);
          const flow = Number(base ? (settingsOf(base).params.get("FlowValue") ?? 1) : 1) || 0;
          host.menu(atPointer(), "Flow", [{ name: "Flow", icon: "droplets", hint: "The brush's flow", does: ["brushStep", { what: "flow" }], range: { min: 0, max: 1, step: 0.01, value: flow, option: "to" } }]);
        }
        return { ok: true, what: i === 1 ? "Opacity" : i === 2 ? "Size" : "Flow" };
      }
      case "layerRename": {
        const n = needs();
        if (n) return n;
        const id = layerArg(o), node = p!.find(id)?.node;
        if (!node) return fail("There is no such layer.");
        const name = str(o["name"]);
        if (name !== undefined) return act("layerSet", { layer: id, name }, allowPaint);
        void host.askText("Rename layer", "Name", node.name).then((t) => t?.trim() && host.runCommand("layerRename", { layer: id, name: t.trim() }));
        return { ok: true, what: "Rename layer" };
      }
      case "layerSolo": {
        const n = needs();
        if (n) return n;
        const r = ops.soloLayer(p!, layerArg(o));
        if (r.ok) {
          unsaved = true;
          refresh();
          redraw();
        }
        return r;
      }
      case "groupSwitch": {
        const n = needs();
        if (n) return n;
        const r = ops.switchGroup(p!, (num(o["by"]) ?? 1) >= 0 ? 1 : -1);
        if (r.ok) {
          unsaved = true;
          if (isolated) isolateNow();
          refresh();
          redraw();
        }
        return r;
      }
      case "docStep": {
        if (docs.length < 2 || !current) return ok;
        const i = docs.indexOf(current), by = (num(o["by"]) ?? 1) >= 0 ? 1 : -1;
        return act("docPick", { index: (i + by + docs.length) % docs.length }, allowPaint);
      }
      case "commandPalette":
        host.findCommand();
        return ok;
      case "panelTitles":
        host.panelTitles(typeof o["on"] === "boolean" ? o["on"] : undefined);
        return ok;
      case "barShow": {
        const bar = str(o["bar"]);
        if (bar !== "file" && bar !== "brush") return fail('"bar" is file or brush.');
        const k = bar === "file" ? "fileBar" : "brushBar";
        prefs.bars[k] = typeof o["on"] === "boolean" ? o["on"] : !prefs.bars[k];
        keep();
        showBars();
        return { ok: true, what: `${bar === "file" ? "File" : "Brush"} toolbar ${prefs.bars[k] ? "shown" : "hidden"}` };
      }
      case "moveCoordinates": {
        prefs.moveCoords = typeof o["on"] === "boolean" ? o["on"] : !prefs.moveCoords;
        keep();
        return { ok: true, what: `Move coordinates ${prefs.moveCoords ? "shown" : "hidden"}` };
      }
      case "eraserPreset": {
        // (as the original's eraser preset: the pen and its eraser end each keep their own brush; Eraser Preset turns from one to the other,
        // Select Eraser and Select Brush Preset pick one with the Freehand Brush tool)
        const pick = str(o["pick"]);
        if (pick !== undefined && pick !== "eraser" && pick !== "brush") return fail('"pick" is eraser or brush.');
        if (pick) act("tool", { tool: "brush" }, allowPaint);
        return useDevice(pick ? pick === "eraser" : !onEraserEnd);
      }
      case "resetColours": {
        prefs.colour = "#000000";
        prefs.second = "#ffffff";
        pickerView.show(prefs.colour);
        keep();
        drawColours();
        return ok;
      }
      case "colour": {
        const hex = str(o["hex"])?.toLowerCase();
        if (!hex || !HEX.test(hex)) return fail('"hex" is #rrggbb.');
        if (o["second"] === true) {
          prefs.second = hex;
          keep();
          drawColours();
          return ok;
        }
        prefs.colour = hex;
        pickerView.show(hex);
        previews.clear();
        keep();
        drawColours();
        if (tool === "colorize") toolOptions.draw();
        // (on a vector layer, the colour picked here fills the selected shapes too, by the app's own fill)
        vectorEd?.ed.fill(hex);
        return ok;
      }
      case "historyClear":
        setHistory([]);
        keep();
        drawColours();
        return ok;
      case "commonColours":
        takeCommon();
        return ok;
      case "swap": {
        [prefs.colour, prefs.second] = [prefs.second, prefs.colour];
        pickerView.show(prefs.colour);
        keep();
        drawColours();
        return ok;
      }
      case "cloneSource": {
        const n = needs();
        if (n) return n;
        let x = num(o["x"]), y = num(o["y"]);
        // (Set Copy From: where the pointer is)
        if (x === undefined && y === undefined && o["here"] === true && (lastPointer.x || lastPointer.y)) [x, y] = toPainting(lastPointer.x, lastPointer.y);
        if (x === undefined || y === undefined) return fail('"x" and "y" are numbers.');
        // (as the original's: the layer it is picked on, unless Ctrl+Alt keeps the one picked before; the offset is taken at the next stroke)
        clone = { at: [x, y], layer: o["keepLayer"] === true && clone && p!.find(clone.layer) ? clone.layer : p!.active, offset: clone?.offset ?? [0, 0], stale: true };
        return { ok: true };
      }
      case "pickColour": {
        const n = needs();
        if (n) return n;
        const x = num(o["x"]), y = num(o["y"]);
        if (x === undefined || y === undefined) return fail('"x" and "y" are numbers.');
        // (the Color Sampler's own options, from its tool or held over another; given ones win)
        const so = prefs.sampler, radius = num(o["radius"]) ?? so.radius, blend = num(o["blend"]) ?? so.blend, fromLayer = (str(o["from"]) ?? so.from) === "layer";
        const got = p!.sampleAt(x, y, radius, fromLayer ? p!.active ?? undefined : undefined);
        if (!got || got[3] === 0) return fail("There is no colour there.");
        // (a drag's samples, as the original's: each blended into the colour the ones before made)
        const mix = str(o["mix"]), hex = mix && /^#[0-9a-f]{6}$/i.test(mix) ? host.blendSample(mix, got, blend) : sampledHex(got, blend);
        if (str(o["into"]) === "background") {
          prefs.second = hex;
          keep();
          drawColours();
        } else if (o["update"] ?? so.update) {
          prefs.colour = hex;
          pickerView.show(hex);
          keep();
          drawColours();
        }
        if ((o["palette"] ?? so.palette) && palDoc) act("paletteAdd", { group: palDoc.groups[0]?.name ?? "", colour: hex }, allowPaint);
        return { ok: true, what: hex };
      }
      case "layerImport": {
        const n = needs();
        if (n) return n;
        const as = str(o["as"]) ?? "paint", file = str(o["file"]);
        if (!file) {
          void host.pickPicture(panels.layers).then((got) => {
            if (got) host.runCommand("layerImport", { as, file: got.hash, name: got.name });
          });
          return { ok: true, what: "Choose the picture" };
        }
        const p0 = p!;
        const wait = (async (): Promise<Done> => {
          const bm = await host.loadPicture(file);
          if (!bm) return { ok: false, error: "That picture could not be read." };
          if (painting !== p0) return { ok: false, error: "The painting changed before the picture was read." };
          const pic = makeCanvas(p0.width, p0.height);
          ctxOf(pic).drawImage(bm, 0, 0);
          const stem = (str(o["name"]) ?? "").replace(/\.[^.]+$/, "");
          const r = as === "paint" ? ops.importLayer(p0, pic, stem) : ops.addMask(p0, as as ops.NewMask, { from: pic, ...(as === "filter" ? { filter: { id: "levels", values: cleanValues("levels", undefined) } } : {}) });
          if (r.ok) changed();
          return r;
        })();
        return { ok: true, wait };
      }
      case "selectToShape": {
        // (as the original's Convert to Shape: the selection's outline as a path, a 1 px outline of the foreground colour, on the active
        // vector layer, or a new one above the active layer)
        const n = needs();
        if (n) return n;
        if (!p!.selection) return fail("Select something first.");
        if (!host.vectorShape) return fail("Vector layers are not in this build.");
        const f = p!.find(p!.active), onVector = f?.node.kind === "vector";
        const items = host.vectorShape(onVector ? f!.node.vector ?? "[]" : "[]", p!.selectionAlpha()!, p!.width, p!.height, prefs.colour);
        if (!items) return fail("The selection has no outline.");
        const r = onVector ? ops.setVector(p!, f!.node.id, items, "Convert to Shape") : ops.addKindLayer(p!, "vector", { vector: items }, "Convert to Shape");
        if (!r.ok) return fail(r.error);
        changed();
        return { ok: true, what: "Convert to Shape" };
      }
      case "layerToFile": {
        // (the picture saved by the host first, which gives its library item here)
        const n = needs();
        if (n) return n;
        const r = ops.toFileLayer(p!, str(o["layer"]) ?? p!.active, str(o["file"]) ?? "");
        if (!r.ok) return fail(r.error);
        loadFiles();
        changed();
        return { ok: true, what: "Convert to a file layer" };
      }
      case "layerInfo": {
        // (as the original's Edit metadata: the layer's Dublin Core fields; an empty one is taken away)
        const n = needs();
        if (n) return n;
        const f = p!.find(str(o["layer"]) ?? p!.active);
        if (!f) return fail("There is no such layer.");
        const info = { ...(f.node.info ?? {}) };
        for (const k of LAYER_INFO) if (typeof o[k] === "string") (o[k] as string).trim() ? (info[k] = (o[k] as string).trim().slice(0, 2000)) : delete info[k];
        p!.change("Edit metadata", () => {
          if (Object.keys(info).length) f.node.info = info;
          else delete f.node.info;
        });
        changed();
        return { ok: true, what: "Edit metadata" };
      }
      case "docExport": {
        // (only Export Advanced's window here: the file is made by the host)
        const n = needs();
        if (n) return n;
        // (what a flat file loses, as the original's warning: the layers merged, the assistants, the reference images, the grid)
        const many = (list: readonly { children?: unknown }[]): number => list.reduce((n, l) => n + 1 + many((l.children ?? []) as typeof list), 0);
        const loses = [
          ...(many(p!.nodes) > 1 ? ["The layers are merged into one picture."] : []),
          ...(p!.assists.list.length ? ["The assistants are not kept."] : []),
          ...(p!.refImages.length ? ["The reference images are not kept."] : []),
          ...(JSON.stringify(p!.grid) !== JSON.stringify(GRID_DEFAULTS) ? ["The grid is not kept."] : []),
        ];
        openExportAdvanced(imageCtx, name.replace(/\.ora$/i, ""), { w: p!.width, h: p!.height, res: p!.resolution }, loses);
        return { ok: true, what: "Asked" };
      }
      case "groupsSave": {
        // (only its window here: the files are saved by the host)
        const n = needs();
        if (n) return n;
        openSaveGroups(imageCtx, name.replace(/\.ora$/i, ""));
        return { ok: true, what: "Asked" };
      }
      case "layersExport": {
        // (only its window here: the files are saved by the host)
        const n = needs();
        if (n) return n;
        openExportLayers(imageCtx, name.replace(/\.ora$/i, ""));
        return { ok: true, what: "Asked" };
      }
      case "clonesArray": {
        const n = needs();
        if (n) return n;
        const id = str(o["layer"]) ?? p!.active, size = imageOps.shownSize(p!, id);
        if (o["ask"] === true) {
          openClonesArray(imageCtx, size);
          return { ok: true, what: "Asked" };
        }
        const k = (name: string, d: number): number => Math.round(num(o[name]) ?? d);
        const r = ops.clonesArray(p!, id, { negCols: k("negCols", 0), posCols: k("posCols", 2), negRows: k("negRows", 0), posRows: k("posRows", 2), colX: k("colX", size.w), colY: k("colY", 0), rowX: k("rowX", 0), rowY: k("rowY", size.h), columnsFirst: o["columnsFirst"] === true });
        if (!r.ok) return fail(r.error);
        changed();
        return { ok: true, what: r.what ?? "Create Clones Array" };
      }
      case "layerSplit": {
        const n = needs();
        if (n) return n;
        if (live) return fail("Lift the pen first.");
        if (o["ask"] === true) {
          openSplitLayer(imageCtx);
          return { ok: true, what: "Asked" };
        }
        const id = str(o["layer"]) ?? p!.active;
        // (each colour named by the nearest swatch of the Palette panel's palette, as the original names them by its chosen palette)
        const sw = palDoc ? palDoc.groups.flatMap((g) => Object.values(g.cells)).map((s) => ({ name: s.name, lab: labOf(...rgbOf(s.hex)) })) : [];
        const name = (c: readonly number[]): string | null => {
          if (!sw.length) return null;
          const l = labOf(c[0]!, c[1]!, c[2]!);
          return sw.reduce((b, s) => (Math.hypot(s.lab[0] - l[0], s.lab[1] - l[1], s.lab[2] - l[2]) < Math.hypot(b.lab[0] - l[0], b.lab[1] - l[1], b.lab[2] - l[2]) ? s : b)).name;
        };
        const bool = (k: string, d: boolean): boolean => (typeof o[k] === "boolean" ? (o[k] as boolean) : d);
        const r = ops.splitLayer(p!, id, { masks: bool("masks", false), fuzziness: Math.round(clamp(num(o["fuzziness"]) ?? 20, 0, 200)), group: bool("group", true), separate: bool("separate", false), alphaLock: bool("alphaLock", true), hideOriginal: bool("hideOriginal", false), sort: bool("sort", true), disregardOpacity: bool("disregardOpacity", true), name });
        if (!r.ok) return fail(r.error);
        changed();
        return { ok: true, what: r.what ?? "Split Layer" };
      }
      case "selectColorRange": {
        const n = needs();
        if (n) return n;
        if (live) return fail("Lift the pen first.");
        if (o["ask"] === true) {
          openColorRange(imageCtx, COLOR_RANGES.map((r) => [r, COLOR_RANGE_NAMES[r]] as const));
          return { ok: true, what: "Asked" };
        }
        const mode = str(o["mode"]) === "subtract" ? "subtract" : "add";
        const r = ops.selectColorRange(p!, (str(o["range"]) ?? "reds") as ColorRange, Math.round(clamp(num(o["fuzziness"]) ?? 100, 0, 200)), o["invert"] === true, mode);
        if (!r.ok) return fail(r.error);
        changed();
        return { ok: true, what: "Colour Range Selection" };
      }
      case "helpWhatsThis":
        whatsThis = typeof o["on"] === "boolean" ? o["on"] : !whatsThis;
        root.classList.toggle("is-whats-this", whatsThis);
        return { ok: true, what: whatsThis ? "Press a control to see what it does" : "What's This off" };
      case "selectGlobalMask": {
        const n = needs();
        if (n) return n;
        if (live) return fail("Lift the pen first.");
        p!.showGlobalSelection = typeof o["on"] === "boolean" ? o["on"] : !p!.showGlobalSelection;
        if (!p!.showGlobalSelection) p!.onSelection = false;
        drawLayers();
        return { ok: true, what: `Global selection mask ${p!.showGlobalSelection ? "shown" : "hidden"}` };
      }
      case "selectMaskEdit": {
        const n = needs();
        if (n) return n;
        if (live) return fail("Lift the pen first.");
        if (!p!.showGlobalSelection) return fail("Show the global selection mask first (Select menu).");
        p!.onSelection = true;
        drawLayers();
        return { ok: true, what: "Painting on the selection" };
      }
      case "selectDisplay": {
        selShown = typeof o["on"] === "boolean" ? o["on"] : !selShown;
        redrawOver();
        return { ok: true, what: `Selection ${selShown ? "shown" : "hidden"}` };
      }
      case "selectScale": {
        const n = needs();
        if (n) return n;
        if (live) return fail("Lift the pen first.");
        const s = imageOps.selectionSize(p!);
        if (!s) return fail("Nothing is selected.");
        if (o["ask"] === true) {
          openScaleImage(imageCtx, { w: s.w, h: s.h, res: p!.resolution }, { target: "selection", all: false, count: 1, caption: "Scale Selection", command: "selectScale" });
          return { ok: true, what: "Asked" };
        }
        const fid = str(o["filter"]), r = imageOps.scaleSelection(p!, num(o["width"]) ?? s.w, num(o["height"]) ?? s.h, filterById(fid ?? "Bicubic"));
        if (!r.ok) return fail(r.error);
        changed();
        return { ok: true, what: r.what ?? r.title };
      }
      case "canvasOnly": {
        canvasOnly.on = typeof o["on"] === "boolean" ? o["on"] : !canvasOnly.on;
        canvasOnlyParts();
        let wait: Promise<void>;
        if (canvasOnly.on && !document.fullscreenElement && host.setting("canvasOnlyFull") !== false) {
          canvasOnly.full = true;
          wait = fullScreen(true);
        } else {
          wait = canvasOnly.full && !canvasOnly.on ? fullScreen(false) : Promise.resolve();
          if (!canvasOnly.on) canvasOnly.full = false;
        }
        refresh();
        redraw();
        const what = `Canvas only ${canvasOnly.on ? "on" : "off"}`;
        return { ok: true, what, wait: wait.then(() => ({ ok: true as const, what })) };
      }
      case "dockersShow": {
        dockersShown = typeof o["on"] === "boolean" ? o["on"] : !dockersShown;
        root.classList.toggle("is-dockers-hidden", !dockersShown);
        refresh();
        redraw();
        return { ok: true, what: `Dockers ${dockersShown ? "shown" : "hidden"}` };
      }
      case "fullScreen": {
        const on = typeof o["on"] === "boolean" ? o["on"] : !document.fullscreenElement, what = `Full screen ${on ? "on" : "off"}`;
        return { ok: true, what, wait: fullScreen(on).then(() => ({ ok: true as const, what })) };
      }
      case "wrapAround": {
        const d = str(o["direction"]);
        if (d) wrap.dir = d as WrapDirection;
        if (typeof o["on"] === "boolean" || !d) wrap.on = typeof o["on"] === "boolean" ? o["on"] : !wrap.on;
        refresh();
        redraw();
        return { ok: true, what: `Wrap Around Mode ${wrap.on ? "on" : "off"}` };
      }
      case "mirrorX":
      case "mirrorY": {
        const ax = a === "mirrorX" ? "x" : "y", up = ax === "x" ? "X" : "Y", lock = `lock${up}` as const, hide = `hide${up}` as const;
        const set = ["at", "center", "lock", "hide", "flip"].some((k) => o[k] !== undefined);
        if (o["flip"] === "lock") mirrorCfg[lock] = !mirrorCfg[lock];
        if (o["flip"] === "hide") mirrorCfg[hide] = !mirrorCfg[hide];
        if (typeof o["on"] === "boolean" || !set) mirrorCfg[ax] = typeof o["on"] === "boolean" ? o["on"] : !mirrorCfg[ax];
        if (typeof o["lock"] === "boolean") mirrorCfg[lock] = o["lock"];
        if (typeof o["hide"] === "boolean") mirrorCfg[hide] = o["hide"];
        if (o["center"] === true || o["at"] !== undefined) {
          const n = needs();
          if (n) return n;
          const [x, y] = mirrorAxes.at(p!), v = o["center"] === true ? (ax === "x" ? p!.width : p!.height) / 2 : num(o["at"])!;
          if (!Number.isFinite(v) || Math.abs(v) > 1e6) return fail('"at" is a place in painting px.');
          mirrorAxes.setAt(p!, ax === "x" ? v : x, ax === "y" ? v : y);
        }
        refresh();
        redrawOver();
        return { ok: true, what: `${ax === "x" ? "Horizontal" : "Vertical"} mirror ${mirrorCfg[ax] ? "on" : "off"}` };
      }
      case "eraser": {
        const was = eraser;
        eraser = typeof o["on"] === "boolean" ? o["on"] : !eraser;
        // (the eraser switches, as the original's: the size and opacity of the brush and of the eraser kept apart, each taken up again)
        const sw = prefs.editorSwitches, id = prefs.brush, kept = (prefs.eraserSaved[id] ??= {});
        if (was !== eraser && sw.eraserSize) {
          const now = sizeOf(brush());
          if (eraser) (kept.bs = now), (kept.es ??= now);
          else (kept.es = now), (kept.bs ??= now);
          prefs.sizes[id] = eraser ? kept.es! : kept.bs!;
        }
        if (was !== eraser && sw.eraserOpacity) {
          const now = opacityOf(brush());
          if (eraser) (kept.bo = now), (kept.eo ??= now);
          else (kept.eo = now), (kept.bo ??= now);
          prefs.opacities[id] = eraser ? kept.eo! : kept.bo!;
        }
        if (was !== eraser && (sw.eraserSize || sw.eraserOpacity)) keep();
        if (!freehand(tool)) tool = "brush";
        syncValues();
        redrawOver(); // (the eraser may have a cursor of its own)
        return ok;
      }
      case "curve": {
        const raw = o["points"];
        const c = Array.isArray(raw) && raw.length === 0 ? DEFAULT_CURVE : cleanCurve(raw);
        if (!c) return fail('"points" is a list of 2 to 8 [pressure, value] pairs from 0 to 1.');
        prefs.curve = c;
        if (host.setting("curvePreset") !== "custom") host.keepSetting("curvePreset", "custom");
        keep();
        return ok;
      }
      case "tabletSettings":
        openTabletSettings(imageCtx, { get: () => prefs.curve, keep: (points) => host.runCommand("curve", { points }), reset: () => host.runCommand("curve", { points: [] }) });
        return ok;
      case "brushPressure": {
        if (o["what"] === "all") {
          // (Use Pen Pressure: off, every brush paints at full pressure, as the original's)
          prefs.usePressure = typeof o["on"] === "boolean" ? o["on"] : prefs.usePressure === false;
          keep();
          flash(`Pen pressure ${prefs.usePressure === false ? "off" : "on"}`);
          return { ok: true, what: `Pen pressure ${prefs.usePressure === false ? "off" : "on"}` };
        }
        const what = str(o["what"]);
        if (what !== "size" && what !== "opacity") return fail('"what" is size or opacity.');
        const b = brush(), now = what === "size" ? b.sizePressure : b.opacityPressure;
        const on = typeof o["on"] === "boolean" ? o["on"] : now === null;
        const min = num(o["min"]);
        const def = what === "size" ? (brushById(b.id)!.sizePressure ?? 0.15) : (brushById(b.id)!.opacityPressure ?? 0);
        const part = on ? clamp(min ?? now ?? def, 0, 1) : null;
        const kept = { ...(prefs.pressure[b.id] ?? {}), [what]: part };
        const base = brushById(b.id)!;
        // (back to the brush's own: nothing kept)
        if (kept.size === base.sizePressure) delete kept.size;
        if (kept.opacity === base.opacityPressure) delete kept.opacity;
        if (Object.keys(kept).length) prefs.pressure[b.id] = kept;
        else delete prefs.pressure[b.id];
        keep();
        // (its rows follow; a slider being dragged keeps its place)
        syncValues();
        return ok;
      }
      case "smoothing": {
        const keys = ["type", "distanceMin", "distanceMax", "linked", "tail", "smoothPressure", "scalable", "delay", "delayDistance", "finish", "sensors"] as const;
        const given: Record<string, unknown> = Object.fromEntries(keys.filter((k) => o[k] !== undefined).map((k) => [k, o[k]]));
        if (!Object.keys(given).length) return fail(`Give one of ${keys.join(", ")}.`);
        if (given["type"] !== undefined && !(SMOOTHING_TYPES as readonly string[]).includes(String(given["type"]))) return fail(`"type" is ${SMOOTHING_TYPES.join(", ")}.`);
        // (the two weighted distances linked: one moved, the other keeps the ratio they had when they were linked)
        const was = prefs.smoothing, clampD = (v: number): number => Math.max(3, Math.min(1000, v));
        if (given["linked"] === true && !was.linked) linkRatio = null;
        const linked = given["linked"] !== undefined ? given["linked"] === true : was.linked;
        if (linked && (typeof given["distanceMin"] === "number") !== (typeof given["distanceMax"] === "number")) {
          const k = (linkRatio ??= was.distanceMin > 0 && was.distanceMax > 0 ? was.distanceMax / was.distanceMin : 1);
          if (typeof given["distanceMin"] === "number") given["distanceMax"] = clampD(k * clampD(given["distanceMin"]));
          else given["distanceMin"] = clampD(clampD(given["distanceMax"] as number) / k);
        }
        // (the stabilizer reads them as counts: whole numbers, as its sliders round them)
        if ((given["type"] ?? was.type) === "stabilizer") for (const k of ["distanceMin", "distanceMax"] as const) given[k] = Math.round((given[k] as number | undefined) ?? was[k]);
        prefs.smoothing = cleanSmoothing({ ...prefs.smoothing, ...given });
        keep();
        toolOptions.draw();
        return { ok: true, what: prefs.smoothing.type };
      }
      case "selectAction": {
        const m = str(o["mode"]) as SelectMode | undefined;
        if (!m || !SELECT_MODES.includes(m)) return fail('"mode" is replace, add, subtract, intersect or xor.');
        prefs.selectAction = m;
        keep();
        toolOptions.draw();
        return ok;
      }
      case "toolbox": {
        const icon = num(o["icon"]), dir = str(o["dir"]);
        if (icon !== undefined) {
          if (icon !== 0 && !toolIconOk(icon)) return fail(`"icon" is 0 (by the screen's width) or a whole number of px from ${TOOL_ICON_MIN} to ${TOOL_ICON_MAX}.`);
          // (as the original: Default picks the size the screen's width gives, and that size is kept)
          prefs.toolbox.icon = icon || defaultToolIcon(screen.availWidth);
        }
        if (dir !== undefined) {
          if (dir !== "auto" && dir !== "ltr" && dir !== "rtl") return fail('"dir" is auto, ltr or rtl.');
          prefs.toolbox.dir = dir;
        }
        keep();
        fitToolbox();
        return ok;
      }
      case "presetHistory": {
        const h = prefs.presetHistory, id = str(o["pick"]) ?? str(o["forget"]);
        if (id !== undefined && !h.ids.includes(id)) return fail(`That brush is not in the history. It holds: ${h.ids.join(", ") || "nothing"}.`);
        if (o["pick"] !== undefined) {
          // (as the original: the list ordered first, then the brush picked without counting as a second use)
          usePreset(h, id!, bubbling);
          return act("brush", { id, fromHistory: true }, allowPaint);
        }
        if (o["forget"] !== undefined) h.ids = h.ids.filter((x) => x !== id);
        if (o["clear"] === true) h.ids = [];
        const order = str(o["order"]);
        if (order !== undefined) {
          if (order !== "static" && order !== "top" && order !== "bubble") return fail('"order" is static, top or bubble.');
          h.order = order;
        }
        const limit = num(o["limit"]);
        if (limit !== undefined) {
          h.limit = clamp(Math.round(limit), 1, 100);
          if (h.ids.length > h.limit) h.ids.length = h.limit;
        }
        if (o["askLimit"] === true) {
          void host.askNumber("Set Number of Brushes Shown", "Number of Brushes Shown:", h.limit, 1, 100).then((n) => n !== null && n !== h.limit && host.runCommand("presetHistory", { limit: n }));
          return ok;
        }
        keep();
        presetHistory.draw();
        return ok;
      }
      case "tabletTester":
        openTabletTester(imageCtx);
        return ok;
      case "cumulativeUndo": {
        if (o["ask"] === true) {
          openCumulativeUndo(imageCtx, prefs.cumulative);
          return ok;
        }
        const c = prefs.cumulative, sec = (k: string, lo: number, hi: number, was: number): number => (num(o[k]) === undefined ? was : Math.round(Math.min(hi, Math.max(lo, num(o[k])!)) * 1000));
        prefs.cumulative = { on: typeof o["on"] === "boolean" ? (o["on"] as boolean) : c.on, timeout: sec("wait", 3, 600, c.timeout), exclude: num(o["exclude"]) === undefined ? c.exclude : Math.round(Math.min(1000, Math.max(1, num(o["exclude"])!))), separation: sec("interval", 0.3, 60, c.separation), duration: sec("duration", 0.3, 600, c.duration) };
        keep();
        for (const d of docs) d.p.cumulative = cumulativeNow();
        return ok;
      }
      case "historyStep": {
        const n = needs();
        if (n) return n;
        if (live) return fail("Lift the pen first.");
        const step = num(o["step"]), h = p!.history;
        if (step === undefined || step < 0 || step > h.titles.length) return fail(`"step" is 0 to ${h.titles.length}.`);
        const to = Math.round(step);
        beforeMove();
        while (p!.history.done > to && p!.undo());
        while (p!.history.done < to && p!.redo());
        unsaved = !atSaved();
        refresh();
        return { ok: true, what: to === 0 ? "<empty>" : h.titles[to - 1]! };
      }
      case "tool": {
        const t = str(o["tool"]) as Tool | undefined;
        if (!t || !TOOLS.some((x) => x.id === t)) return fail(`"tool" is one of ${TOOLS.map((x) => x.id).join(", ")}.`);
        if (t !== tool) dropFigure();
        // (leaving the Transform tool keeps its change, as the original's)
        if (t !== tool && tool === "transform" && tf) transformEnd();
        if (t === "gradient") void readGradient(prefs.gradientTool.gradient).then(() => showGradient());
        if (t !== tool && t === "crop") {
          tool = t;
          cropActivate();
        }
        if (t !== "crop") cropHave = false;
        const started = t === "transform" && tool !== "transform";
        tool = t;
        if (started && !tf) transformStart();
        // (the Crop tool's Crop button, at the bottom of Tool Options)
        if (t !== "multibrush") (multi.picking = false), (multi.adding = false);
        if (t !== "magnetic" && mag) magCancel();
        assistTool.setEditing(t === "assistant");
        refTool.reset();
        toolActions.hidden = t !== "crop" && t !== "transform" && t !== "multibrush" && t !== "magnetic" && t !== "colorize" && t !== "assistant" && t !== "refImages";
        const barFor = t === "crop" ? "crop" : t === "transform" ? "transform" : t === "assistant" ? "assistant" : t === "refImages" ? "refImages" : "";
        if (t === "multibrush") syncMultiBar();
        else if (t === "magnetic") syncMagBar();
        else if (t === "colorize") (syncColorizeBar(), colorizeSoon());
        else if (t === "transform") syncTransformBar();
        else if (barFor && toolActions.dataset["for"] !== barFor) {
          // (the Assistant tool's: delete them all, as the original's All button)
          const refBtn = (attr: string, icon: string, tip: string): string => `<button type="button" class="pt-btn" ${attr} aria-label="${tip}" title="${tip}">${I(icon)}</button>`;
          toolActions.innerHTML = barFor === "refImages" ? [refBtn('data-ref-add="file"', "imagePlus", "Add Reference Image From File"), refBtn('data-ref-add="clipboard"', "clipboardPaste", "Paste Reference Image From System Clipboard"), refBtn('data-ref-add="layer"', "layers", "Create Reference Image from Active Layer"), refBtn('data-ref-add="visible"', "image", "Create Reference Image from Visible Canvas"), refBtn('data-ref-remove="selected"', "trash", "Delete Selected Reference Images"), refBtn('data-ref-remove="all"', "trash2", "Delete all Reference Images"), actBtn("referencesLoad"), actBtn("referencesSave")].join("") : barFor === "crop" ? actBtn("crop") : actBtn("assistantsLoad") + actBtn("assistantsSave") + `<button type="button" class="pt-btn" data-assist-clear aria-label="Delete all assistants" title="Delete all assistants">${I("trash")}</button>`;
          toolActions.dataset["for"] = barFor;
        }
        toolOptions.draw();
        syncValues();
        redraw();
        return ok;
      }
      case "layerNew":
      case "layerGroup":
      case "layerUngroup":
      case "layerDuplicate":
      case "layerMerge":
      case "layerDelete":
      case "layerUp":
      case "layerDown":
      case "layerSet":
      case "select":
      case "selectOpaque":
      case "selectAll":
      case "selectNone":
      case "selectInvert":
      case "reselect":
      case "flatten":
      case "layerFromSelection":
      case "layerShift":
      case "layerBlendNew": {
        const n = needs();
        if (n) return n;
        const id = layerArg(o), mode = (str(o["mode"]) ?? "replace") as SelectMode;
        if (!SELECT_MODES.includes(mode)) return fail('"mode" is replace, add, subtract, intersect or xor.');
        let r: Done;
        if (a === "layerNew") r = ops.addLayer(p!, str(o["name"]));
        else if (a === "layerGroup") r = o["layer"] === undefined && layersPanel.picked().length > 1 ? ops.groupLayers(p!, layersPanel.picked()) : ops.groupLayer(p!, id);
        else if (a === "reselect") r = ops.reselect(p!);
        else if (a === "flatten") r = ops.flatten(p!);
        else if (a === "layerShift") {
          const dx = num(o["dx"]), dy = num(o["dy"]);
          if (dx === undefined || dy === undefined) return fail('"dx" and "dy" are numbers of px.');
          r = ops.shiftLayer(p!, id, dx, dy);
        }
        else if (a === "layerFromSelection") r = ops.selectionToLayer(p!, o["cut"] === true);
        else if (a === "layerBlendNew") {
          const m = str(o["blend"]);
          if (!knownLayerBlend(m)) return fail('"blend" is a mode of the layer\'s Blending Mode list (normal, multiply, erase, behind…).');
          r = ops.addLayer(p!, layerBlendName(m), m); // (one undo step: the layer comes in its mode)
        } else if (a === "layerUngroup") r = ops.ungroup(p!, p!.find(id)?.node.kind === "group" ? id : (p!.find(id)?.parent?.id ?? id));
        else if (a === "layerDuplicate") r = ops.duplicateLayer(p!, id, host.setting("renameDuplicated") !== false);
        else if (a === "layerMerge") r = o["layer"] === undefined && layersPanel.picked().length > 1 ? ops.mergeLayers(p!, layersPanel.picked(), host.setting("renameMerged") !== false) : ops.mergeDown(p!, id);
        else if (a === "layerDelete") r = o["layer"] === undefined && layersPanel.picked().length > 1 ? ops.deleteLayers(p!, layersPanel.picked()) : ops.deleteLayer(p!, id);
        else if (a === "layerUp" || a === "layerDown") r = ops.moveLayer(p!, id, a === "layerUp" ? "up" : "down");
        else if (a === "layerSet") {
          const blend = str(o["blend"]);
          if (o["gen"] !== undefined && o["gen"] !== null && !genOf(o["gen"])) return fail(`"gen" is {"id": one of ${GENERATOR_IDS.join(", ")}, "values": {…}}, or null.`);
          if (o["filter"] !== undefined && !filterOf(o["filter"])) return fail('"filter" is {"id": a filter\'s id, "values": {…}}.');
          const tf = o["transform"];
          if (tf !== undefined && (!tf || typeof tf !== "object" || Object.entries(tf).some(([k, v]) => !["dx", "dy", "sx", "sy", "angle"].includes(k) || typeof v !== "number" || !Number.isFinite(v))))
            return fail('"transform" is {"dx", "dy", "sx", "sy", "angle"}, each a number.');
          const chs = Array.isArray(o["channels"]) ? (o["channels"] as unknown[]) : undefined;
          if (o["channels"] !== undefined && !(chs && chs.length === 4 && chs.every((v) => typeof v === "boolean"))) return fail('"channels" is [red, green, blue, alpha], each true (on) or false.');
          if (chs && p!.find(id)?.node.kind === "mask") return fail("A mask has no active channels.");
          r = ops.setLayer(p!, id, {
            ...(str(o["name"]) !== undefined ? { name: str(o["name"])! } : {}),
            ...(typeof o["visible"] === "boolean" ? { visible: o["visible"] } : {}),
            ...(typeof o["locked"] === "boolean" ? { locked: o["locked"] } : {}),
            ...(typeof o["alphaLock"] === "boolean" ? { alphaLock: o["alphaLock"] } : {}),
            ...(typeof o["inherit"] === "boolean" ? { inherit: o["inherit"] } : {}),
            ...(num(o["opacity"]) !== undefined ? { opacity: num(o["opacity"])! } : {}),
            ...(blend !== undefined ? { blend } : {}),
            ...(num(o["label"]) !== undefined ? { label: Math.round(num(o["label"])!) } : {}),
            ...(str(o["fill"]) !== undefined ? { fill: str(o["fill"])! } : {}),
            ...(o["gen"] === null ? { gen: null } : genOf(o["gen"]) ? { gen: genOf(o["gen"])! } : {}),
            ...(filterOf(o["filter"]) ? { filter: filterOf(o["filter"])! } : {}),
            ...(str(o["source"]) !== undefined ? { source: str(o["source"])! } : {}),
            ...(str(o["file"]) !== undefined ? { file: str(o["file"])! } : {}),
            ...(typeof o["passThrough"] === "boolean" ? { passThrough: o["passThrough"] } : {}),
            ...(tf ? { transform: tf as LayerMeta["transform"] } : {}),
            ...(chs ? { channels: chs as boolean[] } : {}),
          });
          if (r.ok && str(o["file"]) !== undefined) loadFiles();
        } else if (a === "select") {
          const s = o["shape"] as Record<string, unknown> | undefined;
          const kind = str(s?.["kind"]);
          if (kind === "bezier") {
            const nodes = cleanNodes(s?.["nodes"]);
            if (!nodes) return fail('A Bezier curve selection has "nodes": [x, y] or {"p": [x, y], "c1": [x, y], "c2": [x, y]}, three at least.');
            r = ops.selectShape(p!, { kind: "bezier", points: flatten(nodes, true) }, mode, shapeAdjust("bezierSelect"));
          } else if (kind === "lasso" || kind === "polygon" || kind === "magnetic") {
            const pts = Array.isArray(s?.["points"]) ? (s!["points"] as unknown[]).filter((q): q is [number, number] => Array.isArray(q) && Number.isFinite(q[0]) && Number.isFinite(q[1])) : [];
            r = ops.selectShape(p!, { kind, points: pts.slice(0, kind === "magnetic" ? 200000 : 20000) }, mode, shapeAdjust(kind === "lasso" ? "lasso" : kind === "magnetic" ? "magnetic" : "polygonal"));
          } else if (kind === "rect" || kind === "ellipse") {
            const [x, y, w, h] = ["x", "y", "w", "h"].map((k) => num(s?.[k]));
            if (x === undefined || y === undefined || w === undefined || h === undefined) return fail('A rectangle or ellipse has "x", "y", "w" and "h".');
            const angle = num(s?.["angle"]) ?? 0, rx = num(s?.["rx"]) ?? (kind === "rect" ? prefs.shapes.rect.roundX : 0), ry = num(s?.["ry"]) ?? (kind === "rect" ? prefs.shapes.rect.roundY : 0);
            r = ops.selectShape(p!, kind === "rect" ? { kind, x, y, w, h, angle, rx, ry } : { kind, x, y, w, h, angle }, mode, shapeAdjust(kind));
          } else return fail('"shape" has a "kind": rect, ellipse, polygon, lasso, bezier or magnetic.');
        } else if (a === "selectOpaque") r = ops.selectOpaque(p!, id, mode);
        else if (a === "selectAll") r = ops.selectAll(p!);
        else if (a === "selectNone") r = ops.selectNone(p!);
        else r = ops.invertSelection(p!);
        if (r.ok) {
          unsaved = true;
          refresh();
        }
        return r;
      }
      case "layerKind":
      case "vectorLayerNew":
      case "vectorItems":
      case "layerGroupNew":
      case "maskNew":
      case "layerConvert":
      case "splitAlpha":
      case "clippingGroup":
      case "layerClipCut":
      case "layerClipPaste":
      case "newFromVisible":
      case "flattenLayer":
      case "layersMove":
      case "layersToggle": {
        const n = needs();
        if (n) return n;
        const id = layerArg(o);
        let r: Done;
        if (a === "layerKind") {
          const kind = str(o["kind"]) as ops.NewKind | undefined;
          if (!kind || !["fill", "filter", "clone", "file", "vector"].includes(kind)) return fail('"kind" is fill, filter, clone, file or vector.');
          if (kind === "file" && o["pick"] === true && !str(o["file"])) {
            void host.pickPicture(panels.layers).then((got) => {
              if (got) host.runCommand("layerKind", { kind: "file", file: got.hash, name: got.name });
            });
            return { ok: true, what: "Choose the picture" };
          }
          r = ops.addKindLayer(p!, kind, {
            ...(str(o["name"]) ? { name: str(o["name"])! } : {}),
            ...(kind === "fill" ? { fill: str(o["fill"]) ?? prefs.colour, ...(genOf(o["gen"]) ? { gen: genOf(o["gen"])! } : {}) } : {}),
            ...(kind === "filter" ? { filter: filterOf(o["filter"]) ?? { id: "levels", values: cleanValues("levels", undefined) } } : {}),
            ...(kind === "clone" ? { source: str(o["source"]) ?? p!.active } : {}),
            ...(kind === "file" ? { file: str(o["file"]) ?? "" } : {}),
          });
          if (r.ok && kind === "file") loadFiles();
        } else if (a === "vectorLayerNew") r = ops.addKindLayer(p!, "vector", str(o["name"]) ? { name: str(o["name"])! } : {});
        else if (a === "vectorItems") {
          if (!Array.isArray(o["items"])) return fail('"items" is a list of the app\'s items.');
          r = ops.setVector(p!, id, JSON.stringify(o["items"]), str(o["title"]));
        } else if (a === "layerGroupNew") r = ops.addGroup(p!);
        else if (a === "maskNew") {
          const m = str(o["mask"]) as ops.NewMask | undefined;
          if (!m || !(m in ops.MASK_NAMES)) return fail('"mask" is transparency, filter, colorize, overlay, transform or selection.');
          r = ops.addMask(p!, m, {
            ...(str(o["name"]) ? { name: str(o["name"])! } : {}),
            ...(m === "overlay" ? { fill: str(o["fill"]) ?? prefs.colour } : {}),
            ...(m === "filter" ? { filter: filterOf(o["filter"]) ?? { id: "levels", values: cleanValues("levels", undefined) } } : {}),
            ...(m === "transform" ? { transform: (o["transform"] && typeof o["transform"] === "object" ? o["transform"] : { dx: 0, dy: 0, sx: 1, sy: 1, angle: 0 }) as NonNullable<LayerMeta["transform"]> } : {}),
          });
        } else if (a === "layerConvert") {
          const to = str(o["to"]);
          if (to === "paint") r = ops.toPaintLayer(p!, id);
          else if (to === "transparency" || to === "filter" || to === "selection") r = ops.toMask(p!, to, id, filterOf(o["filter"]));
          else return fail('"to" is paint, transparency, filter or selection.');
        } else if (a === "splitAlpha") {
          const how = str(o["how"]);
          if (how !== "intoMask" && how !== "write") return fail('"how" is intoMask or write.');
          r = ops.splitAlpha(p!, how, id);
        } else if (a === "clippingGroup") r = ops.clippingGroup(p!, id);
        else if (a === "layerClipCut") {
          const ids = layersPanel.picked(), base = ops.clipLayers(p!, ids);
          if (!base) return fail("There is nothing to cut.");
          layerClip = editOps.layersClip(p!, base, ids);
          r = ops.deleteLayers(p!, ids);
          if (r.ok) r = { ok: true, what: "Cut layer" };
        } else if (a === "layerClipPaste") {
          if (!layerClip) return fail("Cut or copy a layer first.");
          r = ops.pasteLayers(p!, layerClip);
        } else if (a === "newFromVisible") r = ops.newFromVisible(p!);
        else if (a === "flattenLayer") r = ops.toPaintLayer(p!, id);
        else if (a === "layersMove") {
          const ids = Array.isArray(o["ids"]) ? (o["ids"] as unknown[]).filter((x): x is string => typeof x === "string") : [];
          const where = str(o["where"]), target = str(o["target"]);
          if (!ids.length || !target || (where !== "above" && where !== "below" && where !== "into")) return fail('Give "ids", a "target" and "where": above, below or into.');
          r = ops.moveLayers(p!, ids, target, where);
        } else {
          const what = str(o["what"]);
          if (what !== "visible" && what !== "locked" && what !== "inherit" && what !== "alphaLock") return fail('"what" is visible, locked, inherit or alphaLock.');
          const ids = layersPanel.picked();
          const first = p!.find(ids[0] ?? p!.active)?.node;
          const now = first ? !!first[what] : false;
          r = ops.setLayers(p!, ids, { [what]: !now });
        }
        if (r.ok) {
          unsaved = true;
          if (isolated) isolateNow();
          refresh();
          if (o["props"] === true && r.id) layersPanel.properties(r.id, true);
        }
        return r;
      }
      case "layerClipCopy": {
        const n = needs();
        if (n) return n;
        const base = ops.clipLayers(p!, layersPanel.picked());
        layerClip = base ? editOps.layersClip(p!, base, layersPanel.picked()) : null;
        return layerClip ? { ok: true, what: "Copy layer" } : fail("There is nothing to copy.");
      }
      case "layersPick": {
        const n = needs();
        if (n) return n;
        const which = str(o["which"]);
        const all = p!.all().filter((x) => x.kind !== "mask");
        const list = which === "all" ? all : which === "visible" ? all.filter((x) => x.visible) : which === "invisible" ? all.filter((x) => !x.visible) : which === "locked" ? all.filter((x) => x.locked) : which === "unlocked" ? all.filter((x) => !x.locked) : null;
        if (!list) return fail('"which" is all, visible, invisible, locked or unlocked.');
        layersPanel.pick(list.map((x) => x.id).reverse());
        drawLayers();
        return ok;
      }
      case "isolate": {
        const n = needs();
        if (n) return n;
        const group = o["group"] === true;
        const on = typeof o["on"] === "boolean" ? o["on"] : !(isolated && isolated.group === group);
        isolated = on ? { group } : null;
        isolateNow();
        drawLayers();
        redraw();
        return ok;
      }
      case "layerProperties": {
        const n = needs();
        if (n) return n;
        const id = layerArg(o);
        if (!p!.find(id)) return fail("There is no such layer.");
        layersPanel.properties(id);
        return ok;
      }
      case "layerStyle": {
        const n = needs();
        if (n) return n;
        const id = layerArg(o), node = p!.find(id)?.node;
        if (!node) return fail("There is no such layer.");
        if (node.kind === "mask") return fail("A mask has no layer style.");
        if (o["ask"] === true) {
          // (as the original's: a locked layer's style is not opened)
          if (node.locked) return fail("The layer is locked.");
          openLayerStyle(styleCtx, id, node.style);
          return ok;
        }
        if (o["style"] === undefined) return fail('"style" is the layer style, or "ask": true opens the Layer Styles window.');
        const style = styleOption(o["style"]);
        if (typeof style === "string") return fail(style);
        const r = ops.setLayerStyle(p!, id, style);
        if (r.ok) (unsaved = true), refresh();
        return r;
      }
      case "layerStylesImport":
        return fail("Layer style libraries are brought in by the app's Import.");
      case "layerStyleNew":
      case "layerStyleExport": {
        // (as the original's New Style: the style by a name, added to the user's own library CustomStyles.asl; and its Export Style:
        // the style alone in a library file of its name)
        const style = o["style"] !== undefined ? styleOption(o["style"]) : activeStyle();
        if (typeof style === "string") return fail(style);
        if (!style) return fail("The active layer has no layer style.");
        const given = str(o["name"])?.trim(), isNew = a === "layerStyleNew";
        const work = (async (): Promise<Done> => {
          const name = given || (await host.askText(isNew ? "Enter new style name" : "Export Style", "Name:", "New Style"))?.trim();
          if (!name) return ok;
          if (!isNew) return host.download(`${name}.asl`, writeAsl([{ name, style }])) ? ok : fail("The file could not be downloaded.");
          const own = (await host.styleFiles().catch(() => [])).find((f) => f.own && f.file === "CustomStyles.asl");
          const had = own ? await own.bytes() : null;
          let list: NamedStyle[] = [];
          try {
            list = had ? readAsl(had) : [];
          } catch (e) {
            // (never written over: a library that cannot be read is left as it is)
            return fail(`CustomStyles.asl could not be read (${(e as Error).message}), so the style was not added.`);
          }
          const err = await host.saveStyles("CustomStyles.asl", writeAsl([...list, { name, style }]));
          return err ? fail(err) : ok;
        })();
        return { ok: true, wait: work };
      }
      case "layerStyleCopy": {
        const n = needs();
        if (n) return n;
        const s = activeStyle();
        if (!s) return fail("The active layer has no layer style.");
        styleClip = structuredClone(s);
        // (the system clipboard gets it as text too, as the original's; a browser that refuses keeps it here only)
        void navigator.clipboard?.writeText(JSON.stringify(s)).catch(() => undefined);
        return ok;
      }
      case "layerStylePaste": {
        const n = needs();
        if (n) return n;
        if (!styleClip) return fail("No layer style was copied.");
        const id = layerArg(o), node = p!.find(id)?.node;
        if (!node) return fail("There is no such layer.");
        if (node.kind === "mask") return fail("A mask has no layer style.");
        const r = ops.setLayerStyle(p!, id, styleClip);
        if (r.ok) (unsaved = true), refresh();
        return r;
      }
      case "layersView": {
        const info = str(o["info"]);
        if (info !== undefined && !(INFO_STYLES as readonly string[]).includes(info)) return fail(`"info" is ${INFO_STYLES.join(", ")}.`);
        prefs.layers = cleanLook({ ...prefs.layers, ...Object.fromEntries((["thumb", "indent", "infoOpacity", "inline", "checkboxes", "checkpoints"] as const).filter((k) => o[k] !== undefined).map((k) => [k, o[k]])), ...(info ? { info } : {}) });
        keep();
        layersPanel.setLook(prefs.layers);
        showCheckpoints();
        return ok;
      }
      case "docNewView": {
        // (as the original's New View: another tab of the painting shown, with its own zoom, turn and place; what is painted is the same)
        if (!current || !painting) return fail("Open a painting first.");
        stash();
        const v: Doc = { ...current, pose: { ...pose } };
        docs.splice(docs.indexOf(current) + 1, 0, v);
        load(v);
        requestAnimationFrame(() => redraw());
        return { ok: true, what: name };
      }
      case "docPick": {
        const i = num(o["index"]);
        const d = i === undefined ? undefined : docs[Math.round(i)];
        if (!d) return fail(`"index" is 0 to ${docs.length - 1}: the open paintings, left to right.`);
        if (d === current) return ok;
        stash();
        load(d);
        requestAnimationFrame(() => (fitted ? redraw() : fit()));
        return { ok: true, what: d.name };
      }
      case "docClose": {
        const i = num(o["index"]) ?? (current ? docs.indexOf(current) : -1);
        const d = docs[Math.round(i)];
        if (!d) return fail(`"index" is 0 to ${docs.length - 1}: the open paintings, left to right.`);
        stash();
        // (another view of the painting stays open: only this view closes, nothing asked, as the original's)
        const others = viewsOf(d).length > 0;
        if (!others && (d === current ? unsaved : d.unsaved) && o["discard"] !== true) return fail(`“${d.name}” has changes not saved: save it first, or close it with "discard".`);
        const was = d === current;
        docs.splice(docs.indexOf(d), 1);
        if (others) {
          if (was) {
            // (the painting stays shown, in its other view)
            current = null;
            painting = null;
            load(viewsOf(d)[0]!);
          } else drawDocs();
          return { ok: true, what: `Closed a view of “${d.name}”` };
        }
        closePainting(d.p);
        // (the mask editor's painting closed: its edit is over, as the original's)
        if (maskEdit?.p === d.p) {
          maskEdit = null;
          void gamutPanel.draw().then(loadGamut);
        }
        if (was) {
          painting = null;
          current = null;
          const next = docs[Math.min(Math.round(i), docs.length - 1)];
          if (next) load(next);
          else {
            name = "";
            unsaved = false;
            tag = null;
            refresh();
            drawDocs();
          }
        } else drawDocs();
        return { ok: true, what: `Closed “${d.name}”` };
      }
      case "layerStep": {
        const n = needs();
        if (n) return n;
        const by = num(o["by"]) ?? 1;
        // (as the original's: the next layer is the one above, into a group to its lowest layer, out of one to the group; Next Sibling
        // Layer stays in its group; masks are stepped through as the layers they are on)
        const to = by === 0 ? lastActive : ops.stepNode(p!, p!.active, by > 0 ? 1 : -1, o["sibling"] === true);
        if (!to || !p!.find(to) || to === p!.active) return ok;
        return act("layerPick", { layer: to }, allowPaint);
      }
      case "layerPick": {
        const n = needs();
        if (n) return n;
        const before = p!.active;
        const r = ops.pick(p!, layerArg(o));
        if (r.ok) p!.onSelection = false;
        if (r.ok && p!.active !== before) lastActive = before;
        if (r.ok && isolated) isolateNow();
        if (r.ok) refresh();
        return r;
      }
      case "rotateLeft":
      case "rotateRight":
        pose.angle = (((pose.angle + (a === "rotateLeft" ? -15 : 15)) % 360) + 360) % 360;
        redraw();
        return ok;
      case "viewAngle": {
        const flip = str(o["flip"]), d = num(o["degrees"]);
        if (flip === undefined && d === undefined) return fail('Give "degrees" or "flip".');
        let a = d !== undefined ? clamp(d, -360, 360) : viewAngle();
        if (flip === "horizontal") a = 180 - a;
        else if (flip === "vertical") a = -a;
        else if (flip === "both") a = a + 180;
        pose.angle = ((a % 360) + 360) % 360;
        redraw();
        return { ok: true, what: `${viewAngle()}°` };
      }
      case "viewZoom": {
        const f = str(o["fit"]), v = num(o["percent"]);
        if (o["ask"] === true && v === undefined && !f) {
          // (the original's Zoom: its zoom box, here a field with the zoom as it is)
          void host.askText("Zoom", "Percent", String(Math.round((pose.zoom / zoomUnit()) * 100))).then((t) => {
            const n = Number(t?.replace("%", "").trim());
            if (Number.isFinite(n) && n > 0) host.runCommand("viewZoom", { percent: n });
          });
          return { ok: true, what: "Zoom" };
        }
        if (f === "page" || f === "width" || f === "height") fit(f);
        else if (v !== undefined) zoomAt((clamp(v, 1, 9000) / 100) * zoomUnit() / pose.zoom);
        else return fail('Give "percent" or "fit".');
        return { ok: true, what: pct((pose.zoom / zoomUnit()) * 100) };
      }
      case "rotateReset":
        pose.angle = 0;
        redraw();
        return ok;
      case "mirror": {
        // (as the original's: the view's middle stays; around the cursor, the point under it when it is on the view; around the canvas, the painting's middle)
        const around = str(o["around"]) ?? "view", r = stage.getBoundingClientRect();
        const still = around === "cursor" && cursor && cursor.x >= 0 && cursor.y >= 0 && cursor.x <= r.width && cursor.y <= r.height ? new DOMPoint(cursor.x, cursor.y) : around === "canvas" && painting ? matrix().transformPoint(new DOMPoint(painting.width / 2, painting.height / 2)) : null;
        const q = still ? matrix().inverse().transformPoint(still) : null;
        pose.mirror = !pose.mirror;
        if (still && q) {
          // (moved so that point is where it was)
          const inv = matrix().inverse(), now = matrix().transformPoint(q), a = inv.transformPoint(now), b = inv.transformPoint(still);
          pose.cx += a.x - b.x;
          pose.cy += a.y - b.y;
        }
        syncValues();
        redraw();
        return ok;
      }
      case "fit": {
        // (Toggle Zoom Fit To Page: fitted already, the view goes back to where it was before it was fitted)
        const fitPose = (): string => JSON.stringify([pose.cx, pose.cy, pose.zoom]);
        if (o["toggle"] === true && beforeFit && fitPose() === beforeFit.fitted) {
          pose = { ...pose, cx: beforeFit.cx, cy: beforeFit.cy, zoom: beforeFit.zoom };
          beforeFit = null;
          fitted = false;
          redraw();
          return ok;
        }
        const was = { cx: pose.cx, cy: pose.cy, zoom: pose.zoom };
        fit();
        if (o["toggle"] === true) beforeFit = { ...was, fitted: fitPose() };
        return ok;
      }
      case "viewReset":
        // (as the original's Reset Display: upright, not mirrored, the whole painting in view)
        pose.angle = 0;
        pose.mirror = false;
        fit();
        return ok;
      case "actualSize":
        zoomAt(zoomUnit() / pose.zoom);
        return ok;
      case "printSize": {
        // (the zoom's number kept, its meaning changed: the painting shows bigger or smaller, as the original's mode)
        const before = zoomUnit();
        printSize = typeof o["on"] === "boolean" ? o["on"] : !printSize;
        zoomAt(zoomUnit() / before);
        statusAt = "";
        return { ok: true, what: printSize ? "Print size" : "Pixel size" };
      }
      case "refreshCanvas":
        painting?.recompose(null);
        redraw();
        return ok;
      case "zoomMode": {
        const m = str(o["mode"]);
        if (m !== "in" && m !== "out") return fail('"mode" is in or out.');
        zoomMode = m;
        toolOptions.draw();
        placeCursor();
        return ok;
      }
      case "multibrushOptions": {
        const was = prefs.multibrush, next: Record<string, unknown> = { ...was };
        for (const k of Object.keys(MULTI_DEFAULTS)) if (o[k] !== undefined) next[k] = o[k];
        // (the two intervals kept in proportion while linked, as the original's lock)
        if (was.intervalLinked && (o["intervalX"] !== undefined) !== (o["intervalY"] !== undefined)) {
          const r = was.intervalX && was.intervalY ? was.intervalY / was.intervalX : 1;
          if (o["intervalX"] !== undefined) next["intervalY"] = Math.round(Number(o["intervalX"]) * r);
          else next["intervalX"] = Math.round(Number(o["intervalY"]) / r);
        }
        prefs.multibrush = cleanMulti(next);
        if (prefs.multibrush.type !== "copy") multi.adding = false;
        keep();
        toolOptions.draw();
        syncMultiBar();
        redrawOver();
        return ok;
      }
      case "samplerOptions": {
        prefs.sampler = cleanSampler({ ...prefs.sampler, ...Object.fromEntries(Object.entries(o).filter(([k]) => k in SAMPLER_DEFAULTS)) });
        keep();
        toolOptions.draw();
        pickerView.refresh();
        return ok;
      }
      case "dynaOptions": {
        prefs.dyna = cleanDyna({ ...prefs.dyna, ...(o["mass"] !== undefined ? { mass: o["mass"] } : {}), ...(o["drag"] !== undefined ? { drag: o["drag"] } : {}) });
        keep();
        toolOptions.draw();
        return ok;
      }
      case "multibrushOrigin": {
        const x = num(o["x"]), y = num(o["y"]);
        if ((x === undefined) !== (y === undefined)) return fail('"x" and "y" go together.');
        if (x !== undefined && y !== undefined) {
          multi.origin = [x, y];
          multi.picking = false;
        } else multi.picking = typeof o["pick"] === "boolean" ? (o["pick"] as boolean) : !multi.picking;
        placeCursor();
        syncMultiBar();
        redrawOver();
        return ok;
      }
      case "multibrushOriginReset": {
        multi.origin = null;
        multi.picking = false;
        placeCursor();
        syncMultiBar();
        redrawOver();
        return ok;
      }
      case "multibrushAdd": {
        const x = num(o["x"]), y = num(o["y"]);
        if ((x === undefined) !== (y === undefined)) return fail('"x" and "y" go together.');
        if (x !== undefined && y !== undefined) {
          if (multi.subs.length >= 200) return fail("That is as many points as it takes.");
          multi.subs.push([x, y]);
        } else multi.adding = typeof o["on"] === "boolean" ? (o["on"] as boolean) : !multi.adding;
        syncMultiBar();
        redrawOver();
        return ok;
      }
      case "multibrushRemoveAll": {
        multi.subs = [];
        redrawOver();
        return ok;
      }
      case "measure": {
        const [x0, y0, x1, y1] = [num(o["x0"]), num(o["y0"]), num(o["x1"]), num(o["y1"])];
        if (x0 === undefined || y0 === undefined || x1 === undefined || y1 === undefined) return fail('"x0", "y0", "x1" and "y1" are the line\'s ends, in the painting\'s px.');
        const bs = o["base"];
        let base: [number, number] = [1, 0];
        if (bs !== undefined) {
          if (!Array.isArray(bs) || bs.length !== 2 || !bs.every((v) => typeof v === "number")) return fail('"base" is [x, y].');
          const d = Math.hypot(bs[0] as number, bs[1] as number);
          if (!d) return fail('"base" is a line, not a point.');
          base = [(bs[0] as number) / d, (bs[1] as number) / d];
        }
        mline = { start: [x0, y0], end: [x1, y1], base };
        toolOptions.draw();
        redrawOver();
        const m = measured();
        return { ok: true, what: `${measuredText(m.distance)}, ${m.angle.toFixed(1)}°` };
      }
      case "measureUnit": {
        const u = str(o["unit"]);
        if (!MEASURE_UNITS.some(([k]) => k === u)) return fail(`"unit" is one of ${MEASURE_UNITS.map(([k]) => k).join(", ")}.`);
        prefs.measureUnit = u as MeasureUnit;
        keep();
        toolOptions.draw();
        sayMeasure();
        return ok;
      }
      case "zoomTool": {
        // (as the original's: out a level at the box's middle; in on the box when it is over 5 screen px each way; else in a level there)
        const [x0, y0] = [num(o["x0"]), num(o["y0"])], x1 = num(o["x1"]) ?? x0, y1 = num(o["y1"]) ?? y0;
        if (x0 === undefined || y0 === undefined || x1 === undefined || y1 === undefined) return fail('"x0" and "y0" are where it is pressed, in the painting\'s px.');
        const r = stage.getBoundingClientRect(), m = matrix();
        const corners = [[x0, y0], [x1, y0], [x0, y1], [x1, y1]].map(([x, y]) => m.transformPoint(new DOMPoint(x, y)));
        const sx0 = Math.min(...corners.map((c) => c.x)), sx1 = Math.max(...corners.map((c) => c.x)), sy0 = Math.min(...corners.map((c) => c.y)), sy1 = Math.max(...corners.map((c) => c.y));
        const mid = { x: r.left + (sx0 + sx1) / 2, y: r.top + (sy0 + sy1) / 2 };
        if (o["out"] === true) zoomStep(-1, mid);
        else if (Math.round(sx1 - sx0) > 5 && Math.round(sy1 - sy0) > 5) {
          const k = Math.min(r.width / (sx1 - sx0), r.height / (sy1 - sy0)), [lo, hi] = zoomLimits();
          pose.zoom = clamp(pose.zoom * k, lo, hi);
          [pose.cx, pose.cy] = [(x0 + x1) / 2, (y0 + y1) / 2];
          redraw();
        } else zoomStep(1, mid);
        return ok;
      }
      case "zoomIn":
      case "zoomOut":
        // (as the original's keys: a level in or out, the point under the pointer kept where it is)
        zoomStep(a === "zoomIn" ? 1 : -1, lastPointer.x || lastPointer.y ? lastPointer : undefined);
        return ok;
      case "quick": {
        const id = str(o["id"]) ?? "";
        const at = lastPointer.x || lastPointer.y ? lastPointer : stageMidOnPage();
        const known = quick.pies.some((q) => q.id === id) || quick.fixed.some((q) => q.id === id) || (id.startsWith("dock.") && (id === "dock.pin" || id.slice(5) in panels));
        if (!known) return fail(`There is no quick key "${id}".`);
        if (o["down"] !== false) quick.key(id, true, at.x, at.y);
        if (o["down"] !== true) quick.key(id, false, at.x, at.y);
        return ok;
      }
      case "checkpoint": {
        const n = needs();
        if (n) return n;
        const id = layerArg(o), node = p!.find(id)?.node;
        if (!node) return fail("Pick a layer.");
        const had = (p!.checkpoints.get(id) ?? []).slice();
        const cp = p!.checkpoint(id, str(o["name"])?.trim().slice(0, 80) || `Checkpoint ${had.length + 1}`);
        if (!cp) return fail("The layer could not be kept.");
        if (had.includes(cp)) return { ok: true, id: cp.id, what: `Nothing changed since “${cp.name}”` };
        drawVersions();
        flash(`Checkpoint of “${node.name}” saved`);
        return { ok: true, id: cp.id };
      }
      case "checkpointBack":
      case "checkpointDelete": {
        const n = needs();
        if (n) return n;
        const id = layerArg(o), cp = str(o["id"]) ?? "";
        const done = a === "checkpointBack" ? p!.restoreCheckpoint(id, cp) : p!.dropCheckpoint(id, cp);
        if (!done) return fail("There is no such checkpoint on that layer.");
        if (a === "checkpointBack") unsaved = true;
        refresh();
        return ok;
      }
      case "record": {
        const every = num(o["every"]), res = num(o["resolution"]), quality = num(o["quality"]);
        if (every !== undefined) {
          recorder.every = clamp(Math.round(every), 1, 64);
          prefs.every = recorder.every;
          keep();
        }
        // (the pictures' size and quality, for every open painting's timelapse from its next picture, as the original's Recorder)
        if (res !== undefined || quality !== undefined) {
          if (res !== undefined) prefs.recRes = clamp(Math.round(res), 0, 2);
          if (quality !== undefined) prefs.recQuality = clamp(Math.round(quality), 1, 100);
          for (const r of [recorder, ...docs.map((d) => d.recorder)]) (r.resolution = prefs.recRes), (r.quality = prefs.recQuality);
          keep();
          drawRecorder();
          return { ok: true, what: "Timelapse quality" };
        }
        if (typeof o["on"] === "boolean" || every === undefined) {
          recorder.on = typeof o["on"] === "boolean" ? o["on"] : !recorder.on;
          if (recorder.on && p) {
            recorder.reset(p);
            if (!recorder.count) recorder.take(p);
          }
        }
        drawRecorder();
        return { ok: true, what: recorder.on ? "on" : "off" };
      }
      case "exportTimelapse": {
        // (the original's Recorder Export window: asked here, made by the host)
        if (!recorder.count) return fail("The timelapse has no pictures yet.");
        openTimelapseExport(imageCtx, { ...prefs.film, folder: prefs.film.folder || String(host.setting("folder") ?? "") }, recorder.count);
        return { ok: true, what: "Asked" };
      }
      case "recordClear":
        recorder.clear();
        drawRecorder();
        return ok;
      case "info": {
        const n = needs();
        if (n) return n;
        const layers = p!.all();
        const mb = Math.round(((layers.filter((l) => l.kind === "paint").length + 2) * p!.width * p!.height * 4 + p!.kept * 256 * 256 * 4) / 1e6);
        return { ok: true, what: `${p!.width} × ${p!.height} px, ${layers.length} ${layers.length === 1 ? "layer" : "layers"}, about ${mb} MB in memory` };
      }
      case "selectionBar": {
        if (typeof o["on"] === "boolean") host.keepSetting("selectionBar", o["on"]);
        if (typeof o["pin"] === "boolean") host.keepSetting("selectionBarPin", o["pin"]);
        const dx = num(o["dx"]), dy = num(o["dy"]);
        if (dx !== undefined || dy !== undefined) {
          prefs.barAt = { dx: clamp(dx ?? prefs.barAt.dx, -4000, 4000), dy: clamp(dy ?? prefs.barAt.dy, -4000, 4000) };
          keep();
        }
        placeSelBar();
        return { ok: true, what: host.setting("selectionBar") === false ? "Selection bar off" : host.setting("selectionBarPin") === true ? "Pinned at the bottom" : "By the selection" };
      }
      case "fillOptions": {
        const next = cleanFill({ ...prefs.fill, ...o });
        const odd = misfit(o, next);
        if (odd) return fail(odd);
        if ("blend" in o && !(BLEND_MODES as readonly unknown[]).includes(o["blend"])) return fail(`"blend" is one of ${BLEND_MODES.join(", ")}.`);
        prefs.fill = next;
        keep();
        toolOptions.draw();
        return ok;
      }
      case "colorizeMask": {
        const n = needs();
        if (n) return n;
        const f = p!.find(p!.active);
        if (!f) return fail("Pick a layer.");
        if (f.node.mask === "colorize") return ok;
        const layer = f.node.kind === "mask" ? f.parent! : f.node;
        const have = layer.masks?.find((m) => m.mask === "colorize" && m.visible && !m.locked);
        if (have) {
          p!.active = have.id;
          refresh();
          return ok;
        }
        const r = ops.addMask(p!, "colorize", {}, layer.id);
        if (r.ok) changed();
        return r;
      }
      case "colorizeUpdate": {
        const n = needs();
        if (n) return n;
        if (live) return fail("Lift the pen first.");
        if (czRun) return fail("The colours are being updated already.");
        // (in slices, a few at each frame, so the view keeps moving and Cancel can stop it; nothing changes until it ends)
        const steps = ops.colorizeUpdateSteps(p!, p!.active), run = { at: 0, cancel: false };
        czRun = run;
        syncColorizeBar();
        const wait = new Promise<Done>((done) => {
          const end = (r: Done): void => {
            czRun = null;
            if (r.ok) refresh();
            syncColorizeBar();
            done(r);
          };
          const slice = (): void => {
            if (run.cancel) return end({ ok: true, what: "Update cancelled" });
            const t0 = performance.now();
            while (performance.now() - t0 < 12) {
              const n = steps.next();
              if (n.done) return end(n.value);
              run.at = n.value;
            }
            syncColorizeBar();
            setTimeout(slice, 0);
          };
          slice();
        });
        return { ok: true, wait };
      }
      case "colorizeCancel":
        if (!czRun) return fail("Nothing is being updated.");
        czRun.cancel = true;
        return ok;
      case "colorizeOptions": {
        const n = needs();
        if (n) return n;
        const cz = p!.find(p!.active)?.node.colorize;
        if (!cz) return fail("Pick a colourize mask.");
        const next: Record<string, unknown> = {};
        for (const k of ["edit", "showColoring", "limit", "edgeDetection"] as const) if (typeof o[k] === "boolean") next[k] = o[k];
        if (num(o["edgeSize"]) !== undefined) next["edgeSize"] = num(o["edgeSize"]);
        if (num(o["gapClose"]) !== undefined) next["fuzzyRadius"] = 0.5 * Math.round(clamp(num(o["gapClose"])!, 0, 1000));
        if (num(o["cleanUp"]) !== undefined) next["cleanUp"] = Math.round(clamp(num(o["cleanUp"])!, 0, 100)) / 100;
        const title = "edit" in next ? "Edit Key Strokes" : "showColoring" in next ? "Show Output" : "Colourize Mask Options";
        const r = ops.colorizeSet(p!, p!.active, title, next as Partial<ColorizeMeta>);
        if (r.ok) {
          colorizeSoon();
          changed();
          toolOptions.draw();
        }
        return r;
      }
      case "colorizeKeyStroke": {
        const n = needs();
        if (n) return n;
        const colour = (str(o["colour"]) ?? prefs.colour).toLowerCase();
        if (!HEX.test(colour)) return fail('"colour" is #rrggbb.');
        const r = ops.colorizeKeyStroke(p!, p!.active, colour, { ...(typeof o["transparent"] === "boolean" ? { transparent: o["transparent"] } : {}), ...(o["remove"] === true ? { remove: true } : {}) });
        if (r.ok) {
          changed();
          toolOptions.draw();
        }
        return r;
      }
      case "references": {
        const n = needs();
        if (n) return n;
        const r = readRefs(o["references"], new Set(p!.refPictures.keys()));
        if (typeof r === "string") return fail(r);
        const title = str(o["title"]) ?? "Move shapes";
        if (title.length > 40) return fail('"title" is a short name for the undo step.');
        p!.change(title, () => {
          p!.refImages = r;
        });
        refTool.setPicked([...refTool.picked()]);
        unsaved = true;
        redrawOver();
        toolOptions.draw();
        return ok;
      }
      case "referenceAdd": {
        const n = needs();
        if (n) return n;
        const from = str(o["from"]);
        // (a picture added as a new reference image, at the painting's top left at its own size, not picked, as the original's)
        const addPic = (pic: Canvas | ImageBitmap, png: Blob | null, file: string | null): void => {
          const pp = painting;
          if (!pp) return;
          const key = file ? `f${file.replace(/[^\w-]/g, "").slice(0, 40)}` : `r${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
          if (!pp.refPictures.has(key)) pp.refPictures.set(key, { pic, png });
          const id = `ref${Date.now().toString(36)}${pp.refImages.length}`;
          host.runCommand("references", { references: [...pp.refImages, newRef(id, key, pic.width, pic.height, file)], title: "Add reference image" });
          toolOptions.draw();
        };
        const cropped = (src: Canvas): Canvas | null => {
          // (its pixels' own box, as the original's from a layer: placed at the top left whatever the box)
          const d = ctxOf(src).getImageData(0, 0, src.width, src.height).data, a = new Uint8Array(src.width * src.height);
          for (let i = 0; i < a.length; i++) a[i] = d[i * 4 + 3]!;
          const b = exactBox({ w: src.width, h: src.height, a });
          if (!b) return null;
          const c = makeCanvas(b.x1 - b.x0, b.y1 - b.y0);
          ctxOf(c).drawImage(src, -b.x0, -b.y0);
          return c;
        };
        if (from === "layer" || from === "visible") {
          const src = from === "layer" ? p!.layerPicture(p!.active) : p!.comp;
          const c = cropped(src);
          if (!c) return fail(from === "layer" ? "The active layer is empty." : "Nothing shows.");
          addPic(c, null, null);
          return ok;
        }
        if (from === "clipboard") {
          // (the host reads the clipboard, as for Paste: its picture comes with the action)
          if (!(o["picture"] instanceof ImageBitmap)) return fail("Could not load reference image from clipboard");
          addPic(o["picture"], o["png"] instanceof Blob ? o["png"] : null, null);
          if (o["tool"] === true) act("tool", { tool: "refImages" }, allowPaint);
          return ok;
        }
        if (from === "file") {
          const use = (hash: string): void =>
            void host.loadPicture(hash).then((bm) => {
              if (bm) addPic(bm, null, hash);
              else host.say("Could not load that picture.");
            });
          const h = str(o["file"]);
          if (h) {
            use(h);
            return { ok: true, what: "Loading the picture" };
          }
          // (by the button pressed: the panel's while it is shown, else the options bar's)
          void host.pickPicture(optBar.el.hidden ? stage : optBar.el).then((got) => got && use(got.hash));
          return { ok: true, what: "Choose the picture" };
        }
        return fail('"from" is file, clipboard, layer or visible.');
      }
      case "referencesLoad": {
        // (the original's Load: a reference images file's images added over the painting's, one undo step; the host reads the file)
        const n = needs();
        if (n) return n;
        const xml = str(o["xml"]), pics = o["pictures"] as Record<string, { pic: ImageBitmap; png: Blob } | undefined> | undefined;
        if (xml === undefined || !pics || typeof pics !== "object") return fail('"xml" is the file\'s reference_images.xml; "pictures" its pictures by name.');
        const got = readReferencesXml(xml, p!.resolution);
        if (typeof got === "string") return fail(got);
        const added: RefImage[] = [], failed: string[] = [];
        for (const r of got) {
          const pic = r.embedded ? pics[r.src] : undefined;
          if (!pic) {
            failed.push(r.src);
            continue;
          }
          const key = `r${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
          p!.refPictures.set(key, pic);
          added.push({ ...newRef(`ref${Date.now().toString(36)}${p!.refImages.length + added.length}`, key, r.w, r.h, null), m: r.m, opacity: r.opacity, saturation: r.saturation, keepAspect: r.keepAspect });
        }
        if (failed.length) host.say(`The following reference images could not be loaded: ${failed.join(", ")}`);
        if (!added.length) return failed.length ? fail("No reference image could be loaded.") : ok;
        const r = act("references", { references: [...p!.refImages, ...added], title: "Add reference image" }, allowPaint);
        return r.ok ? { ok: true, what: `${added.length} loaded` } : r;
      }
      case "referenceRemove": {
        const n = needs();
        if (n) return n;
        const all = str(o["which"]) === "all", sel = refTool.picked();
        const gone = all ? p!.refImages : p!.refImages.filter((r) => sel.includes(r.id));
        if (!gone.length) return fail(all ? "There are no reference images." : "Pick a reference image first.");
        host.runCommand("references", { references: p!.refImages.filter((r) => !gone.includes(r)), title: gone.length === 1 ? "Delete shape" : "Delete shapes" });
        refTool.setPicked([]);
        return ok;
      }
      case "referencePick": {
        const n = needs();
        if (n) return n;
        const which = str(o["which"]);
        if (which !== "all" && which !== "none") return fail('"which" is all or none.');
        refTool.setPicked(which === "all" ? p!.refImages.map((r) => r.id) : []);
        redrawOver();
        return ok;
      }
      case "referenceOptions": {
        const n = needs();
        if (n) return n;
        if (o["pick"] !== undefined && !Array.isArray(o["pick"])) return fail('"pick" is the reference images to pick, by their ids.');
        if (Array.isArray(o["pick"])) refTool.setPicked((o["pick"] as unknown[]).filter((x): x is string => typeof x === "string"));
        const sel = refTool.picked();
        // (each change goes on from the one before it: the commands run later, each with the whole list)
        let cur = p!.refImages;
        const set = (title: string, f: (r: RefImage) => RefImage, undone = true): void => {
          const next = (cur = cur.map((r) => (sel.includes(r.id) ? f(r) : r)));
          if (undone) host.runCommand("references", { references: next, title });
          else {
            p!.refImages = next;
            outside();
          }
        };
        if (num(o["opacity"]) !== undefined) set("Set opacity", (r) => ({ ...r, opacity: clamp(num(o["opacity"])!, 0, 1) }));
        if (num(o["saturation"]) !== undefined) set("Set saturation", (r) => ({ ...r, saturation: clamp(num(o["saturation"])!, 0, 1) }));
        if (typeof o["keepAspect"] === "boolean") set("Keep Aspect Ratio", (r) => ({ ...r, keepAspect: o["keepAspect"] as boolean }));
        if (typeof o["link"] === "boolean") {
          // (a link only to a library picture: otherwise it stays embedded, as the original's; not an undo step)
          if (o["link"] && p!.refImages.some((r) => sel.includes(r.id) && !r.file)) return fail("Only a reference image from the library can be linked.");
          set("", (r) => ({ ...r, link: o["link"] as boolean }), false);
        }
        redrawOver();
        toolOptions.draw();
        return ok;
      }
      case "referenceTransform":
      case "referenceOrder": {
        const n = needs();
        if (n) return n;
        const sel = refTool.picked(), act = str(o["act"]) ?? "";
        if (!sel.length) return fail("Pick a reference image first.");
        if (a === "referenceOrder") {
          if (!["front", "raise", "lower", "back"].includes(act)) return fail('"act" is front, raise, lower or back.');
          host.runCommand("references", { references: reordered(p!.refImages, sel, act as OrderAction), title: "Reorder shapes" });
          return ok;
        }
        const names: Record<string, string> = { cw: "Rotate Object 90° CW", ccw: "Rotate Object 90° CCW", half: "Rotate Object 180°", mirrorX: "Mirror Object Horizontally", mirrorY: "Mirror Object Vertically", reset: "Reset Object Transformations" , straight: "Straighten"};
        if (!names[act]) return fail('"act" is cw, ccw, half, mirrorX, mirrorY, reset or straight.');
        const r = transformed(p!.refImages, sel, refTool.selT(), act as TransformAction);
        host.runCommand("references", { references: r.refs, title: names[act] });
        refTool.setSelT(r.selT);
        return ok;
      }
      case "referenceClipboard": {
        const n = needs();
        if (n) return n;
        const first = p!.refImages.find((r) => refTool.picked().includes(r.id)), got = first ? p!.refPictures.get(first.key) : undefined;
        if (!first || !got) return fail("Pick a reference image first.");
        // (its picture, at its own pixels, as the original copies it)
        const c = makeCanvas(got.pic.width, got.pic.height);
        ctxOf(c).drawImage(got.pic, 0, 0);
        void new Promise<Blob | null>((res) => c.toBlob(res, "image/png")).then(async (b) => void (b && !(await host.writeClipboard(b)) && host.say("The clipboard could not take the picture.")));
        if (str(o["act"]) === "cut") host.runCommand("referenceRemove", { which: "selected" });
        return ok;
      }
      case "assistants": {
        const n = needs();
        if (n) return n;
        const r = readAssistants(o["assistants"]);
        if (typeof r === "string") return fail(r);
        const title = str(o["title"]) ?? "Edit Assistants";
        if (!["Add Assistant", "Remove Assistant", "Edit Assistants"].includes(title)) return fail('"title" is Add Assistant, Remove Assistant or Edit Assistants.');
        // (the handles and the list are one undo step; each one's own values are kept as given, not undone, as the original's)
        p!.change(title, () => {
          p!.assists = r.layout;
        });
        // (a removed one's values are kept, so an undo brings it back as it was, as the original's undo keeps the assistant itself)
        for (const [id, v] of r.shared) p!.assistShared.set(id, v);
        if (assistTool.selected() && !r.shared.has(assistTool.selected()!)) assistTool.pick(null);
        unsaved = true;
        refresh();
        toolOptions.draw();
        return ok;
      }
      case "assistantsLoad": {
        // (the original's Load: an assistants file, its assistants added to the painting's, one undo step)
        const n = needs();
        if (n) return n;
        const xml = str(o["xml"]);
        if (xml === undefined) return fail('"xml" is the assistants file\'s text.');
        const got = readAssistantsXml(xml);
        if (typeof got === "string") return fail(got);
        const now = writeAssistants(p!.assists, p!.assistShared), k = now.points.length;
        const merged = { points: [...now.points, ...got.file.points], list: [...now.list, ...got.file.list.map((a) => ({ ...a, id: undefined, h: a.h.map((i) => i + k), side: a.side.map((i) => i + k) }))] };
        const r = act("assistants", { assistants: merged, title: "Edit Assistants" }, allowPaint);
        if (!r.ok) return r;
        if (got.errors) host.say("Errors were encountered. Not all assistants were successfully loaded.");
        return { ok: true, what: `${got.file.list.length} loaded` };
      }
      case "assistantOptions": {
        if ("type" in o) {
          if (!ASSISTANT_KINDS.some((k) => k[0] === o["type"])) return fail(`"type" is one of ${ASSISTANT_KINDS.map((k) => k[0]).join(", ")}.`);
          prefs.assistTool = { ...prefs.assistTool, type: o["type"] as AssistantKind };
        }
        if (typeof o["local"] === "boolean") prefs.assistTool = { ...prefs.assistTool, local: o["local"] };
        for (const [k, b] of [["showMove", "move"], ["showSnap", "snap"], ["showLock", "lock"], ["showDuplicate", "duplicate"], ["showDelete", "delete"]] as const) if (typeof o[k] === "boolean") assistButtons[b] = o[k] as boolean;
        if ("type" in o || "local" in o) keep();
        const p2 = painting;
        // (the assistants' colour and its opacity, kept with the painting, as the original's)
        if (p2 && (str(o["colour"]) !== undefined || num(o["opacity"]) !== undefined)) {
          const hex = str(o["colour"]);
          if (hex !== undefined && !HEX.test(hex)) return fail('"colour" is #rrggbb.');
          const a = num(o["opacity"]) !== undefined ? Math.round((clamp(num(o["opacity"])!, 0, 100) / 100) * 255) : parseInt(p2.assistColour.slice(7, 9), 16);
          p2.assistColour = `${(hex ?? p2.assistColour.slice(0, 7)).toLowerCase()}${a.toString(16).padStart(2, "0")}`;
          outside();
        }
        const own = ["snap", "locked", "custom", "customColour", "customOpacity", "density", "gridDensity", "vertical", "subdivisions", "minorSubdivisions", "fixed", "fixedLength", "offset"].filter((k) => k in o);
        if (own.length) {
          if (!p2) return fail("No painting is open.");
          const id = str(o["id"]) ?? assistTool.selected();
          const item = p2.assists.list.find((x) => x.id === id);
          if (!id || !item) return fail("Pick an assistant (or give its id).");
          const was = p2.assistShared.get(id) ?? SHARED_DEFAULTS, next: Record<string, unknown> = { ...was };
          for (const k of own) next[k] = o[k];
          if ("customColour" in o || "customOpacity" in o) {
            const hex = str(o["customColour"]);
            if (hex !== undefined && !HEX.test(hex)) return fail('"customColour" is #rrggbb.');
            const a = num(o["customOpacity"]) !== undefined ? Math.round((clamp(num(o["customOpacity"])!, 0, 100) / 100) * 255) : parseInt(was.customColour.slice(7, 9), 16);
            next["customColour"] = `${(hex ?? was.customColour.slice(0, 7)).toLowerCase()}${a.toString(16).padStart(2, "0")}`;
          }
          const sh = cleanShared(next);
          sh.local = was.local;
          // (a perspective keeps at least one grid line each way)
          if (item.kind === "perspective") sh.subdivisions = Math.max(1, sh.subdivisions);
          // (a length kept: when it is turned on, the ruler's length now, as the original's; a new length puts the second handle there)
          if (sh.fixed && !was.fixed && !("fixedLength" in o) && item.h.length >= 2) {
            const a = p2.assists.points[item.h[0]!]!, b = p2.assists.points[item.h[1]!]!;
            sh.fixedLength = Math.hypot(b[0] - a[0], b[1] - a[1]);
          }
          p2.assistShared.set(id, sh);
          if ("fixedLength" in o && sh.fixed) {
            // (the handle moved is a change of the handles: one step to undo)
            p2.change("Edit Assistants", () => ensureLength(p2.assists, item, sh));
          }
          outside();
        }
        toolOptions.draw();
        redraw();
        return ok;
      }
      case "assistantSnap": {
        // (the Freehand Brush's or the Multibrush's own, as the original's: each tool has its own; the brush's for other tools)
        const t = tool === "multibrush" ? "multibrush" : "brush", s = assistSnap[t];
        const given = ["on", "magnetism", "singleLine", "eraser"].some((k) => k in o);
        if (!given) s.on = !s.on;
        if (typeof o["on"] === "boolean") s.on = o["on"];
        if (num(o["magnetism"]) !== undefined) s.magnetism = Math.round(clamp(num(o["magnetism"])!, 0, 1000));
        if (typeof o["singleLine"] === "boolean") s.singleLine = o["singleLine"];
        if (typeof o["eraser"] === "boolean") s.eraser = o["eraser"];
        toolOptions.draw();
        return ok;
      }
      case "assistantView": {
        const f = str(o["flip"]);
        if (f === "assistants" || f === "previews" || f === "references") assistView[f] = !assistView[f];
        if (typeof o["assistants"] === "boolean") assistView.assistants = o["assistants"];
        if (typeof o["previews"] === "boolean") assistView.previews = o["previews"];
        if (typeof o["references"] === "boolean") assistView.references = o["references"];
        redraw();
        return ok;
      }
      case "grid": {
        const n = needs();
        if (n) return n;
        const g = { ...p!.grid, spacing: [...p!.grid.spacing] as [number, number], offset: [...p!.grid.offset] as [number, number] }, b = (k: string): boolean | undefined => (typeof o[k] === "boolean" ? (o[k] as boolean) : undefined);
        if (o["flip"] === "show" || o["flip"] === "snap") g[o["flip"]] = !g[o["flip"]];
        for (const k of ["show", "snap", "xActive", "yActive", "spacingLocked", "offsetActive", "offsetLocked", "angleLeftActive", "angleRightActive", "angleLocked"] as const) if (b(k) !== undefined) g[k] = b(k)!;
        if (o["type"] === "rectangle" || o["type"] === "isoLegacy" || o["type"] === "iso") g.type = o["type"];
        // (a pair kept locked moves together, as the original's: spacing and offset keep their ratio, the two angles stay the same)
        const pair = (v: [number, number], i: 0 | 1, to: number, locked: boolean, lo: number, hi: number): void => {
          const was = v[i], other = (1 - i) as 0 | 1;
          v[i] = Math.round(clamp(to, lo, hi));
          if (locked && was) v[other] = Math.round(clamp((v[other] * v[i]) / was, lo, hi));
        };
        if (num(o["x"]) !== undefined) pair(g.spacing, 0, num(o["x"])!, g.spacingLocked, 1, 10000);
        if (num(o["y"]) !== undefined) pair(g.spacing, 1, num(o["y"])!, g.spacingLocked, 1, 10000);
        if (num(o["offsetX"]) !== undefined) pair(g.offset, 0, num(o["offsetX"])!, g.offsetLocked, -10000, 10000);
        if (num(o["offsetY"]) !== undefined) pair(g.offset, 1, num(o["offsetY"])!, g.offsetLocked, -10000, 10000);
        if (num(o["angleLeft"]) !== undefined) (g.angleLeft = clamp(num(o["angleLeft"])!, 0, 89)), g.angleLocked && (g.angleRight = g.angleLeft);
        if (num(o["angleRight"]) !== undefined) (g.angleRight = clamp(num(o["angleRight"])!, 0, 89)), g.angleLocked && (g.angleLeft = g.angleRight);
        if (num(o["subdivision"]) !== undefined) g.subdivision = Math.round(clamp(num(o["subdivision"])!, 1, 10));
        if (num(o["cellSpacing"]) !== undefined) g.cellSpacing = Math.round(clamp(num(o["cellSpacing"])!, 10, 1000));
        if (num(o["cellSize"]) !== undefined) g.cellSize = Math.round(clamp(num(o["cellSize"])!, 1, 500));
        // (one of a pair's lines is always drawn: the other comes back on, as the original's)
        if (!g.xActive && !g.yActive) g[b("xActive") === false ? "yActive" : "xActive"] = true;
        if (!g.angleLeftActive && !g.angleRightActive) g[b("angleLeftActive") === false ? "angleRightActive" : "angleLeftActive"] = true;
        p!.grid = g;
        // (its look is the workspace's)
        const L = prefs.gridLook, line = (k: keyof GridLook, types: readonly LineType[]): void => {
          const c = str(o[`${k}Colour`]), t = str(o[`${k}Type`]);
          if (c && /^#[0-9a-f]{6}$/i.test(c)) L[k] = { ...L[k], colour: c.toLowerCase() };
          if (t && types.includes(t as LineType)) L[k] = { ...L[k], type: t as LineType };
        };
        line("main", ["solid", "dashed", "dotted"]);
        line("sub", ["solid", "dashed", "dotted"]);
        line("vertical", ["solid", "dashed", "dotted", "none"]);
        keep();
        outside();
        redrawOver();
        gridPanel.sync();
        return { ok: true, what: `${g.show ? "Shown" : "Hidden"}, ${g.type}, ${g.type === "rectangle" ? `${g.spacing[0]} × ${g.spacing[1]} px` : g.type === "iso" ? `cell ${g.cellSize} px` : `cell spacing ${g.cellSpacing} px`}` };
      }
      case "guides": {
        const n = needs();
        if (n) return n;
        const g = p!.guides, list = (v: unknown): number[] | null => (Array.isArray(v) && v.length <= 1000 && v.every((x) => typeof x === "number" && Number.isFinite(x)) ? (v as number[]).map((x) => Math.round(x * 100) / 100) : null);
        if (o["h"] !== undefined && !list(o["h"])) return fail('"h" is a list of y px: [120, 300].');
        if (o["v"] !== undefined && !list(o["v"])) return fail('"v" is a list of x px: [200].');
        const flagsWas = JSON.stringify([g.show, g.snap, g.lock, prefs.guidesLook]);
        if (o["flip"] === "show" || o["flip"] === "snap" || o["flip"] === "lock") g[o["flip"]] = !g[o["flip"]];
        for (const k of ["show", "snap", "lock"] as const) if (typeof o[k] === "boolean") g[k] = o[k] as boolean;
        const h = list(o["h"]) ?? g.h, v = list(o["v"]) ?? g.v;
        // (their places are one undo step, named as the original names it)
        if (h.join() !== g.h.join() || v.join() !== g.v.join()) {
          const title = guidesTitle(g, { h, v });
          p!.change(title, () => {
            p!.guides.h = [...h];
            p!.guides.v = [...v];
          });
        }
        const c = str(o["colour"]), t = str(o["type"]);
        if (c && /^#[0-9a-f]{6}$/i.test(c)) prefs.guidesLook = { ...prefs.guidesLook, colour: c.toLowerCase() };
        if (t === "solid" || t === "dashed" || t === "dotted") prefs.guidesLook = { ...prefs.guidesLook, type: t };
        keep();
        // (only their places are steps of the history)
        if (JSON.stringify([g.show, g.snap, g.lock, prefs.guidesLook]) !== flagsWas) outside();
        else unsaved = true;
        refresh();
        gridPanel.sync();
        return { ok: true, what: `${p!.guides.h.length} across, ${p!.guides.v.length} down` };
      }
      case "composition": {
        const n = needs();
        if (n) return n;
        const list = p!.compositions, what = str(o["do"]), i = num(o["index"]) ?? compositionsPanel.picked(), c = list[i];
        if (what !== "new" && !c) return fail("There is no such composition.");
        switch (what) {
          case "new": {
            const name = str(o["name"])?.trim().slice(0, 120) || nextName(list);
            list.push(storeComposition(p!, name, (id) => layersPanel.isOpen(id)));
            compositionsPanel.pick(list.length - 1);
            break;
          }
          case "update":
            list[i] = storeComposition(p!, c!.name, (id) => layersPanel.isOpen(id), c);
            break;
          case "rename": {
            const name = str(o["name"])?.trim().slice(0, 120);
            if (name) c!.name = name;
            else if (o["ask"] === true) {
              void host.askText("Rename Composition", "New Name:", c!.name).then((v) => v?.trim() && host.runCommand("composition", { do: "rename", index: i, name: v.trim() }));
              return ok;
            } else return fail('"name" is its new name.');
            break;
          }
          case "delete":
            list.splice(i, 1);
            break;
          case "up":
          case "down": {
            const j = what === "up" ? i - 1 : i + 1;
            if (j < 0 || j >= list.length) return ok;
            [list[i], list[j]] = [list[j]!, list[i]!];
            break;
          }
          case "export":
            c!.export = o["on"] !== false;
            break;
          case "apply": {
            // (each layer shown or hidden as it was kept, and the groups folded as they were, as the original's)
            if (differs(p!, c!)) p!.change("Apply Composition", () => applyVisibility(p!, c!));
            for (const [id, on] of Object.entries(c!.open)) layersPanel.setOpen(id, on);
            layersPanel.draw();
            refresh();
            break;
          }
          default:
            return fail('"do" is new, apply, update, rename, delete, up, down or export.');
        }
        // (only applying one is a step of the history; the list itself is kept in the file)
        if (what === "apply") unsaved = true;
        else outside();
        compositionsPanel.draw();
        return { ok: true, what: what === "new" ? list.at(-1)!.name : (c?.name ?? "") };
      }
      case "prefsReset": {
        if (o["sure"] !== true) return fail('Reset all settings asks first: run it with "sure".');
        Object.assign(prefs, readPrefs(""));
        tasks.list = [];
        keep();
        refresh();
        layoutBar();
        return { ok: true, what: "Reset" };
      }
      case "taskRecord":
        tasks.on = typeof o["on"] === "boolean" ? o["on"] : !tasks.on;
        taskPanel.draw();
        return { ok: true, what: tasks.on ? "Recording" : "Not recording" };
      case "taskClear":
        tasks.list = [];
        taskPanel.draw();
        return ok;
      case "taskRun": {
        const t = tasks.list[Math.round(num(o["index"]) ?? -1)];
        if (!t) return fail("There is no such command in the list.");
        // (run as from its button, and not caught again by Record)
        tasks.skip.push(t.a);
        host.runCommand(t.a, t.o);
        return { ok: true, what: PAINTING_ACTIONS[t.a].title };
      }
      case "taskSave": {
        if (!tasks.list.length) return fail("The list is empty: record some commands first.");
        const nm = str(o["name"])?.trim();
        if (!nm) {
          void host.askText("Taskset Name", "Name:", "").then((v) => v?.trim() && host.runCommand("taskSave", { name: v.trim() }));
          return { ok: true, what: "Asked" };
        }
        // (a set of that name is replaced, as the original's after asking: Save names it again)
        prefs.taskSets = [...prefs.taskSets.filter((s) => s.name !== nm), { name: nm.slice(0, 200), actions: tasks.list.map((x) => ({ a: x.a, o: { ...x.o } })) }];
        keep();
        return { ok: true, what: nm };
      }
      case "taskLoad": {
        const nm = str(o["name"]);
        if (nm === undefined) {
          if (!prefs.taskSets.length) return fail("No task set is kept yet: record some commands and Save.");
          const at = bars.taskSets!.querySelector<HTMLElement>('[data-act="taskLoad"]') ?? panels.taskSets;
          host.menu(at, "Task sets", prefs.taskSets.map((s): PaintMenuRow => ({ name: s.name, icon: "taskSet", hint: s.actions.length === 1 ? "1 command" : `${s.actions.length} commands`, does: ["taskLoad", { name: s.name }] })));
          return { ok: true, what: "Asked" };
        }
        const set = prefs.taskSets.find((s) => s.name === nm);
        if (!set) return fail(`There is no task set “${nm}”.`);
        tasks.list = set.actions.map((x) => ({ a: x.a, o: { ...x.o } }));
        taskPanel.draw();
        return { ok: true, what: nm };
      }
      case "resources": {
        const t = str(o["type"]) as ResourceType | undefined;
        resMan = openResourceManager(imageCtx, { list: resourceList, run: (a, x) => host.runCommand(a, x), tagChoices: brushTags }, t ?? "presets");
        return ok;
      }
      case "toolbars": {
        openToolbarConfig(imageCtx, prefs.toolbar ?? BAR_DEFAULT);
        return ok;
      }
      case "toolbarSet": {
        const items = o["items"] === null || o["items"] === undefined ? null : cleanBar(o["items"]);
        if (o["items"] != null && !items) return fail('"items" is a list: "g:file", "a:undo", "sep"…');
        prefs.toolbar = items && items.join() !== BAR_DEFAULT.join() ? items : null;
        keep();
        layoutBar();
        return ok;
      }
      case "bundles": {
        resMan = openBundleManager(imageCtx, { list: () => host.bundleFiles(), off: () => prefs.bundlesOff, run: (a, x) => host.runCommand(a, x) });
        return ok;
      }
      case "bundleActive": {
        // (as the original's Deactivate and Activate: a bundle off is not read, its resources leave the lists; its file is kept)
        const file = str(o["file"]), on = o["active"] === true;
        if (!file) return fail('"file" is the bundle\'s file name.');
        prefs.bundlesOff = on ? prefs.bundlesOff.filter((x) => x !== file) : prefs.bundlesOff.includes(file) ? prefs.bundlesOff : [...prefs.bundlesOff, file];
        keep();
        const wait = host.rereadResources().then((): Done => {
          resMan?.again();
          return { ok: true, what: on ? "Activated" : "Deactivated" };
        });
        return { ok: true, what: file, wait };
      }
      case "resourceActive": {
        // (as the original's Delete and Undelete Resources: out of the lists or back, the file kept)
        const t = str(o["type"]), id = str(o["id"]), on = o["active"] === true;
        if (!id) return fail('"id" is the resource\'s id.');
        const kept = on ? null : builtInWhy(t ?? "", id);
        if (kept) return fail(kept);
        const toggle = (list: string[]): string[] => (on ? list.filter((x) => x !== id) : list.includes(id) ? list : [...list, id]);
        if (t === "presets") {
          if (!brushById(id) || isEngineDefault(id)) return fail("There is no such brush preset.");
          if (!on) {
            const r = act("brushRemove", { brush: id }, allowPaint);
            resMan?.again();
            return r;
          }
          prefs.removed = toggle(prefs.removed);
          drawBrushGrid();
          refreshEditor();
        } else if (t === "patterns") {
          prefs.resRemoved.patterns = toggle(prefs.resRemoved.patterns);
          void patternsPanel.draw();
        } else if (t === "gradients") prefs.resRemoved.gradients = toggle(prefs.resRemoved.gradients);
        else if (t === "palettes") {
          prefs.palettesRemoved = toggle(prefs.palettesRemoved);
          void listPalettes().then(() => palettePanel.draw());
        } else if (t === "gamutmasks") {
          prefs.gamut = cleanGamut({ ...prefs.gamut, removed: toggle(prefs.gamut.removed), ...(!on && prefs.gamut.file === id ? { file: "", on: false } : {}) });
          void gamutPanel.draw().then(loadGamut);
        } else if (t === "workspaces") {
          host.workspaceActive(id, on);
          setTimeout(() => resMan?.again(), 300);
          return { ok: true, what: on ? "Undeleted" : "Deleted" };
        } else return fail('"type" is presets, patterns, gradients, palettes, gamutmasks or workspaces.');
        keep();
        refresh();
        resMan?.again();
        return { ok: true, what: on ? "Undeleted" : "Deleted" };
      }
      case "resourceFolder": {
        const t = str(o["type"]) ?? "presets";
        const kind = t === "presets" ? "paintoppresets" : t;
        return { ok: true, what: "Resource folder", wait: host.showResources(kind).then((err): Done => (err ? fail(err) : ok)) };
      }
      case "brushHud": {
        // (as the original's Brush HUD configuration: the properties shown for an engine, in their order)
        const eng = str(o["engine"]) ?? settingsOf(brush()).engine, ids = o["props"];
        if (!Array.isArray(ids)) return fail('"props" is the list of property ids to show.');
        const next = cleanHud({ ...prefs.hud, [eng]: ids });
        if (!next[eng]) return fail(`"engine" is one of the brush engines.`);
        prefs.hud = next;
        keep();
        brushHud.draw();
        return ok;
      }
      case "artistic": {
        const a0 = prefs.artistic, nx: Record<string, unknown> = { ...a0, luma: [...a0.luma], defaults: [...a0.defaults] };
        for (const k of ["model", "pieces", "rings", "lights", "inverse", "showBg", "numbers", "enforce"] as const) if (o[k] !== undefined) nx[k] = o[k];
        (["lumaR", "lumaG", "lumaB", "gamma"] as const).forEach((k, i) => typeof o[k] === "number" && ((nx["luma"] as number[])[i] = o[k] as number));
        (["defHue", "defSat", "defValue"] as const).forEach((k, i) => typeof o[k] === "number" && ((nx["defaults"] as number[])[i] = o[k] as number));
        if (o["reset"] === true) [nx["pieces"], nx["rings"], nx["lights"]] = a0.defaults;
        prefs.artistic = cleanArtistic(nx);
        keep();
        artisticPanel.draw();
        return ok;
      }
      case "gamutMaskEdit": {
        // (as the original's mask editing: the mask's shapes on a painting of their own; Preview shows them on the selector, Save keeps them)
        const what = str(o["do"]);
        if (what === "new" || what === "edit" || what === "duplicate") {
          if (maskEdit) return fail("A gamut mask is being edited: save it or cancel first.");
          const it = gamutPanel.items().find((x) => x.file === prefs.gamut.file);
          if (what !== "new" && !it) return fail("Pick a mask first.");
          const wait = (what === "new" ? Promise.resolve(null) : gamutPanel.mask(it!.file)).then((m): Done => {
            const title = what === "new" ? "new mask" : what === "duplicate" ? `${m?.title || it!.name} (Copy)` : m?.title || it!.name;
            maskEdit = { file: what === "edit" ? it!.file : "", title, description: m?.description ?? "", p: maskTemplate(m), preview: null };
            self.show(maskEdit.p, `${title}.ora`, false);
            void gamutPanel.draw();
            return { ok: true, what: title };
          });
          return { ok: true, what: "Mask editor", wait };
        }
        if (!maskEdit) return fail("No gamut mask is being edited.");
        if (what === "preview") {
          const got = maskFromEditor(maskEdit.title, maskEdit.description);
          if (!got) return fail("There are no shapes on the mask's vector layer (maskShapesLayer).");
          maskEdit.preview = got.mask;
          gamutChanged();
          return { ok: true, what: "Preview" };
        }
        if (what === "cancel") {
          const d = docs.find((x) => x.p === maskEdit!.p), changed = d ? (d === current ? unsaved : d.unsaved) : false;
          if (changed && o["discard"] !== true) {
            openAsk(imageCtx, "Cancel editing", `Gamut mask \u201c${maskEdit.title}\u201d has been modified. Close it without saving?`, () => host.runCommand("gamutMaskEdit", { do: "cancel", discard: true }));
            return { ok: true, what: "Asked" };
          }
          endMaskEdit();
          return { ok: true, what: "Cancel" };
        }
        if (what === "save") {
          const title = (str(o["title"]) ?? maskEdit.title).trim(), description = str(o["description"]) ?? maskEdit.description;
          // (the original's title: letters, numbers, spaces, - _ ( ))
          if (!/^[-_()\sA-Za-z0-9]+$/.test(title)) return fail("The title is letters, numbers, spaces, - _ ( ) only.");
          const got = maskFromEditor(title, description);
          if (!got) return fail("Saving of gamut mask \u201c" + title + "\u201d was aborted: there are no shapes on its vector layer (maskShapesLayer).");
          // (a title changed is a new file, the old one taken out of the list, as the original renames)
          const was = maskEdit.file, file = was && title === maskEdit.title ? was : `${title.split(" ").join("_")}.kgm`;
          const pic = maskEdit.p.picture(256);
          const wait = new Promise<Blob | null>((res) => pic.toBlob(res, "image/png")).then(async (png): Promise<Done> => {
            const parts: Array<readonly [string, Blob]> = [["mimetype", new Blob(["application/x-krita-gamutmask"])], ["gamutmask.svg", new Blob([got.svg], { type: "image/svg+xml" })], ...(png ? [["preview.png", png] as const] : [])];
            const err = await host.saveGamutMask(file, parts);
            if (err) return fail(err);
            const g = { ...prefs.gamut, file, on: true, removed: prefs.gamut.removed.filter((x) => x !== file) };
            if (was && was !== file) g.removed = [...g.removed, was];
            prefs.gamut = cleanGamut(g);
            keep();
            endMaskEdit();
            return { ok: true, what: title };
          });
          return { ok: true, what: title, wait };
        }
        return fail('"do" is new, edit, duplicate, preview, save or cancel.');
      }
      case "gamutMask": {
        // (as the original's Gamut Masks docker and the selector's mask toolbar: pick a mask, switch it on, turn it, delete it)
        const g = { ...prefs.gamut }, file = str(o["file"]), remove = str(o["remove"]);
        if (remove !== undefined) {
          const it = gamutPanel.items().find((x) => x.file === remove);
          if (!it) return fail("There is no such gamut mask.");
          const kept = builtInWhy("gamutmasks", remove);
          if (kept) return fail(kept);
          if (o["ask"] === true) {
            openAsk(imageCtx, "Delete mask", `Are you sure you want to delete mask \u201c${it.name}\u201d?`, () => host.runCommand("gamutMask", { remove }));
            return { ok: true, what: "Asked" };
          }
          g.removed = [...g.removed.filter((x) => x !== remove), remove];
          if (g.file === remove) Object.assign(g, { file: "", on: false });
        }
        if (file !== undefined) {
          if (!gamutPanel.items().some((x) => x.file === file)) return fail("There is no such gamut mask.");
          // (a mask picked is switched on, as the original's selectors take it)
          Object.assign(g, { file, on: true });
        }
        if (typeof o["on"] === "boolean") {
          if (o["on"] && !g.file) return fail("Select a mask in \u201cGamut Masks\u201d docker.");
          g.on = o["on"] as boolean;
        }
        if (typeof o["rotation"] === "number") g.rotation = o["rotation"] as number;
        prefs.gamut = cleanGamut(g);
        keep();
        const wait = (remove !== undefined ? gamutPanel.draw() : (gamutPanel.refresh(), Promise.resolve())).then(loadGamut).then((): Done => ok);
        return { ok: true, what: remove ?? file ?? "Gamut mask", wait };
      }
      case "mixer": {
        // (as the original's Digital Colors Mixer: a mix pressed is the foreground colour; its sliders and colours, and Reset)
        const what = str(o["do"]), i = Math.round(num(o["index"]) ?? -1), hex = str(o["hex"]);
        const hexOk = !!hex && /^#[0-9a-f]{6}$/i.test(hex);
        if (what === "take") {
          if (!(i >= 0 && i <= 6)) return fail('"index" is 0 to 5 for a column, 6 for the gradient.');
          const c = mixesOf(prefs.mixer, prefs.colour)[i]!;
          host.runCommand("colour", { hex: c });
          return { ok: true, what: c };
        }
        if (what === "value") {
          if (!(i >= 0 && i <= 6)) return fail('"index" is 0 to 5 for a column, 6 for the gradient.');
          prefs.mixer.values[i] = Math.max(0, Math.min(255, Math.round(num(o["value"]) ?? 125)));
        } else if (what === "colour") {
          if (!(i >= 0 && i <= 5) || !hexOk) return fail('"index" is 0 to 5 and "hex" a colour (#rrggbb).');
          prefs.mixer.colours[i] = hex!.toLowerCase();
        } else if (what === "from" || what === "to") {
          if (!hexOk) return fail('"hex" is a colour (#rrggbb).');
          prefs.mixer[what] = hex!.toLowerCase();
        } else if (what === "reset") prefs.mixer = mixerStart();
        else return fail('"do" is take, value, colour, from, to or reset.');
        keep();
        mixerPanel.draw();
        return { ok: true, what: "Mixer" };
      }
      case "snapshot": {
        const n = needs();
        if (n) return n;
        if (live) return fail("Lift the pen first.");
        const l = snapshotsOf(p!), what = str(o["do"]), i = num(o["index"]) ?? snapshotsPanel.picked(), s = l.list[i];
        if (what !== "create" && !s) return fail("There is no such snapshot.");
        switch (what) {
          case "create": {
            l.list.push({ name: `Snapshot ${l.next++}`, kept: p!.keep() });
            snapshotsPanel.pick(l.list.length - 1);
            return { ok: true, what: l.list.at(-1)!.name };
          }
          case "switch":
            p!.backTo(s!.kept, `Switch to ${s!.name}`);
            changed();
            break;
          case "remove":
            p!.letGo(s!.kept);
            l.list.splice(i, 1);
            break;
          case "rename": {
            const name = str(o["name"])?.trim().slice(0, 120);
            if (name) s!.name = name;
            else if (o["ask"] === true) {
              void host.askText("Rename snapshot", "Name:", s!.name).then((v) => v?.trim() && host.runCommand("snapshot", { do: "rename", index: i, name: v.trim() }));
              return ok;
            } else return fail('"name" is its new name.');
            break;
          }
          default:
            return fail('"do" is create, switch, remove or rename.');
        }
        snapshotsPanel.draw();
        return { ok: true, what: s!.name };
      }
      case "channels": {
        const n = needs();
        if (n) return n;
        const at = CHANNEL_NAMES.findIndex((c) => c.toLowerCase() === str(o["channel"]));
        if (at < 0) return fail('"channel" is blue, green, red or alpha.');
        const f = [...channelsOf(p)] as ChannelFlags;
        // (a double-click: that colour channel alone, as the original's; on Alpha's row no colour is left)
        if (o["only"] === true) for (let i = 0; i < 3; i++) f[i] = i === at;
        else if (typeof o["on"] === "boolean") f[at] = o["on"];
        else return fail('"on" (true or false) or "only": true.');
        if (f.every(Boolean)) shownChannels.delete(p!);
        else shownChannels.set(p!, f);
        channelPic = null;
        channelsPanel.draw();
        redraw();
        return ok;
      }
      case "overview":
        if (typeof o["pin"] !== "boolean") return fail('"pin" is true or false.');
        prefs.overviewPin = o["pin"];
        keep();
        overview.draw();
        return ok;
      case "snapTo": {
        const S = prefs.snap, map = { pixel: "toPixel", imageBounds: "imageBounds", imageCenter: "imageCenter" } as const;
        if (o["flip"] === "pixel" || o["flip"] === "imageBounds" || o["flip"] === "imageCenter") S[map[o["flip"]]] = !S[map[o["flip"]]];
        for (const k of ["pixel", "imageBounds", "imageCenter"] as const) if (typeof o[k] === "boolean") S[map[k]] = o[k] as boolean;
        keep();
        return ok;
      }
      case "statusBar": {
        prefs.statusBar = typeof o["on"] === "boolean" ? o["on"] : !prefs.statusBar;
        keep();
        canvasOnlyParts();
        return ok;
      }
      case "rulers": {
        const R = prefs.rulers;
        if (o["flip"] === "show" || o["flip"] === "track" || o["flip"] === "pixelGrid") R[o["flip"]] = !R[o["flip"]];
        for (const k of ["show", "track", "pixelGrid"] as const) if (typeof o[k] === "boolean") R[k] = o[k] as boolean;
        keep();
        redrawOver();
        gridPanel.sync();
        return ok;
      }
      case "smartPatchOptions": {
        prefs.smartPatch = cleanSmartPatch({ ...prefs.smartPatch, ...o });
        keep();
        toolOptions.draw();
        return ok;
      }
      case "smartPatch": {
        const n = needs();
        if (n) return n;
        if (live) return fail("Lift the pen first.");
        const pts = Array.isArray(o["points"]) ? (o["points"] as unknown[]).filter((q): q is [number, number] => Array.isArray(q) && Number.isFinite(q[0]) && Number.isFinite(q[1])).slice(0, 20000) : [];
        if (!pts.length) return fail('"points" is [[x, y], …]: where the brush painted over.');
        const sp = prefs.smartPatch, r = ops.smartPatch(p!, p!.active, pts, num(o["size"]) ?? sizeOf(brush()), sp.accuracy, sp.patchRadius);
        if (r.ok) changed();
        return r;
      }
      case "encloseOptions": {
        if ("blend" in o && !(BLEND_MODES as readonly unknown[]).includes(o["blend"])) return fail(`"blend" is one of ${BLEND_MODES.join(", ")}.`);
        const before = prefs.enclose.method, nextEnc = cleanEnclose({ ...prefs.enclose, ...o }), oddEnc = misfit(o, nextEnc);
        if (oddEnc) return fail(oddEnc);
        prefs.enclose = nextEnc;
        // (a new enclosing method lets the area being drawn go, as the original's new subtool)
        if (prefs.enclose.method !== before && tool === "enclose") {
          shape = null;
          encBrush = null;
          if (figure) dropFigure();
        }
        keep();
        toolOptions.draw();
        return ok;
      }
      case "encloseFill": {
        const n = needs();
        if (n) return n;
        if (live) return fail("Lift the pen first.");
        const e = prefs.enclose, b = brush();
        let area: ops.EncloseArea;
        if (o["brush"] !== undefined) {
          const pts = Array.isArray(o["brush"]) ? (o["brush"] as unknown[]).filter((q): q is [number, number, number?] => Array.isArray(q) && Number.isFinite(q[0]) && Number.isFinite(q[1])).slice(0, 20000) : [];
          if (!pts.length) return fail('"brush" is [[x, y, pressure], …].');
          area = { brush: pts.map((q) => [q[0], q[1], typeof q[2] === "number" ? clamp(q[2], 0, 1) : 1] as const), size: sizeOf(b) };
        } else {
          const s = o["shape"] as Record<string, unknown> | undefined, kind = str(s?.["kind"]);
          if (kind === "bezier") {
            const nodes = cleanNodes(s?.["nodes"]);
            if (!nodes) return fail('A Bezier curve has "nodes": [x, y] or {"p": [x, y], "c1": [x, y], "c2": [x, y]}, three at least.');
            area = { shape: { kind: "bezier", points: flatten(nodes, true) } };
          } else if (kind === "lasso") {
            const pts = Array.isArray(s?.["points"]) ? (s!["points"] as unknown[]).filter((q): q is [number, number] => Array.isArray(q) && Number.isFinite(q[0]) && Number.isFinite(q[1])).slice(0, 20000) : [];
            if (pts.length < 3) return fail("A lasso needs at least three points.");
            area = { shape: { kind: "lasso", points: pts } };
          } else if (kind === "rect" || kind === "ellipse") {
            const [x, y, w, h] = ["x", "y", "w", "h"].map((k) => num(s?.[k]));
            if (x === undefined || y === undefined || w === undefined || h === undefined) return fail('A rectangle or ellipse has "x", "y", "w" and "h".');
            area = { shape: { kind, x, y, w, h, angle: num(s?.["angle"]) ?? 0 } };
          } else return fail('Give "shape" (rect, ellipse, lasso or bezier) or "brush".');
        }
        const ink = fillInk(e);
        if (!ink) return fail("The pattern is still being read; try again in a moment.");
        const paint = { colour: ink, opacity: e.customBlend ? e.opacity / 100 : opacityOf(b), blend: e.customBlend ? e.blend : blendOf(b) };
        const r = ops.encloseFill(p!, p!.active, area, e, paint, ops.referencePixels(p!, p!.active, e.reference, e.labels, e.useActive));
        if (r.ok) changed();
        return r;
      }
      case "selectOptions": {
        const t = str(o["tool"]) as SelectTool | undefined;
        if (!t || !SELECT_TOOLS.includes(t)) return fail(`"tool" is one of ${SELECT_TOOLS.join(", ")}.`);
        const { tool: _t, ...rest } = o;
        prefs.selectTools = { ...prefs.selectTools, [t]: cleanSelect(t, { ...prefs.selectTools[t], ...rest }) };
        keep();
        toolOptions.draw();
        return ok;
      }
      case "shapeOptions": {
        const t = str(o["tool"]) as ShapeTool | undefined;
        if (!t || !SHAPE_TOOLS.includes(t)) return fail(`"tool" is one of ${SHAPE_TOOLS.join(", ")}.`);
        const { tool: _t, ...rest } = o, was = prefs.shapes[t];
        // (typing a size fixes it, as the original's; with the corners linked, Round Y keeps its ratio to Round X)
        for (const [k, lk] of [["width", "lockWidth"], ["height", "lockHeight"], ["ratio", "lockRatio"]] as const) if (k in rest && !(lk in rest)) rest[lk] = true;
        if (was.roundLinked && "roundX" in rest && !("roundY" in rest) && typeof rest["roundX"] === "number") rest["roundY"] = was.roundX > 0 ? (rest["roundX"] * was.roundY) / was.roundX : rest["roundX"];
        else if (was.roundLinked && "roundY" in rest && !("roundX" in rest) && typeof rest["roundY"] === "number") rest["roundX"] = was.roundY > 0 ? (rest["roundY"] * was.roundX) / was.roundY : rest["roundY"];
        prefs.shapes = { ...prefs.shapes, [t]: cleanShape({ ...was, ...rest }) };
        keep();
        toolOptions.draw();
        return ok;
      }
      case "gradientOptions": {
        const { gradient: _g, ...rest } = o;
        if ("shape" in rest && !["linear", "bilinear", "radial", "square", "conical", "conicalSymmetric", "spiral", "reverseSpiral", "shaped"].includes(str(rest["shape"]) ?? "")) return fail('"shape" is linear, bilinear, radial, square, conical, conicalSymmetric, spiral, reverseSpiral or shaped.');
        prefs.gradientTool = cleanGradientOptions({ ...prefs.gradientTool, ...rest });
        keep();
        toolOptions.draw();
        return ok;
      }
      case "gradientPick": {
        if (o["pick"] === true) {
          const anchor = root.querySelector<HTMLElement>("[data-gradient-btn]")!;
          void (async () => {
            const files = (await host.gradientFiles()).filter((f) => !prefs.resRemoved.gradients.includes(f.id));
            const items = [
              ...BUILTIN_GRADIENTS.map((g, i) => ({ id: `builtin:${i}`, name: g.name, thumb: () => gradientThumb(g) })),
              ...files.map((f) => ({ id: f.id, name: f.name, thumb: async () => ((await readGradient(f.id)) ? undefined : gradientThumb(gradientsRead.get(f.id)!)) })),
            ];
            const id = await host.pickResource(anchor, items, ["gradient", "gradients"]);
            if (id) host.runCommand("gradientPick", { id });
          })();
          return { ok: true, what: "Choose the gradient" };
        }
        const id = str(o["id"]);
        if (!id) return fail('"id" is builtin:0 (foreground to background), builtin:1 (foreground to transparent) or a gradient\'s id from the resource folder.');
        if (!gradientsRead.has(id)) {
          void readGradient(id).then((err) => (err ? host.say(err) : host.runCommand("gradientPick", { id })));
          return { ok: true, what: "Reading the gradient" };
        }
        prefs.gradientTool = { ...prefs.gradientTool, gradient: id };
        keep();
        showGradient();
        return { ok: true, what: gradientsRead.get(id)!.name };
      }
      case "gradient": {
        if (!allowPaint) return fail("Gradients are for people; AI agents may paint only in a test setup.");
        const n = needs();
        if (n) return n;
        if (live) return fail("Lift the pen first.");
        const [x0, y0, x1, y1] = ["x0", "y0", "x1", "y1"].map((k) => num(o[k]));
        if (x0 === undefined || y0 === undefined || x1 === undefined || y1 === undefined) return fail('A gradient has "x0", "y0", "x1" and "y1".');
        if (x0 === x1 && y0 === y1) return fail("The gradient's start and end are the same point.");
        const g = gradientNow();
        if (!g) {
          void readGradient(prefs.gradientTool.gradient).then((err) => (err ? host.say(err) : showGradient()));
          return fail("The gradient is still being read: try again in a moment.");
        }
        const gt = prefs.gradientTool;
        const r = ops.drawGradient(p!, gradientBaked(g), { shape: gt.shape, repeat: gt.repeat, antiAlias: gt.antiAlias, reverse: gt.reverse, dither: gt.dither }, [x0, y0], [x1, y1], { opacity: opacityOf(brush()), blend: eraser ? "erase" : blendOf(brush()) });
        if (!r.ok) return r;
        changed();
        return ok;
      }
      case "magneticComplete":
        magFinish();
        return ok;
      case "magneticDiscard":
        magCancel();
        return ok;
      case "magneticOptions": {
        prefs.magnetic = cleanMagnetic({ ...prefs.magnetic, ...o });
        keep();
        toolOptions.draw();
        return ok;
      }
      case "shapeUndoPoint": {
        // (the Magnetic Selection's last anchor taken back, as the original's, while its path is open)
        if (tool === "magnetic" && mag) {
          if (mag.complete) return ok;
          if (mag.anchors.length <= 1) magCancel();
          else {
            mag.anchors.pop();
            mag.edges.pop();
            mag.lastAnchor = mag.anchors[mag.anchors.length - 1]!;
            redrawOver();
          }
          return ok;
        }
        // (the last point of a polygon or polyline being drawn taken back, or, with one left, the shape dropped)
        if (!figure || figure.kind !== "points") return fail("No polygon or polyline is being drawn.");
        if (figure.pts.length > 1) figure.pts.pop();
        else figure = null;
        redrawOver();
        return ok;
      }
      case "shape": {
        if (!allowPaint) return fail("Shapes are for people; AI agents may paint only in a test setup.");
        const n = needs();
        if (n) return n;
        if (live) return fail("Lift the pen first.");
        const kind = str(o["kind"]) as "line" | "rectangle" | "oval" | "polygon" | "polyline" | "bezier" | "path" | undefined;
        if (!kind || !["line", "rectangle", "oval", "polygon", "polyline", "bezier", "path"].includes(kind)) return fail('"kind" is line, rectangle, oval, polygon, polyline, bezier or path.');
        const so = prefs.shapes[kind];
        let pts: Array<[number, number, number?]>;
        if (kind === "bezier" || kind === "path") {
          const nodes = cleanNodes(o["nodes"]);
          if (!nodes) return fail('"nodes" is a list of two points at least: [x, y] or {"p": [x, y], "c1": [x, y], "c2": [x, y]}.');
          pts = flatten(nodes, o["closed"] === true);
        } else if (kind === "rectangle" || kind === "oval") {
          const b = o["box"] as Record<string, unknown> | undefined;
          const [x, y, w, h] = ["x", "y", "w", "h"].map((k) => num(b?.[k]));
          if (x === undefined || y === undefined || w === undefined || h === undefined) return fail('"box" has "x", "y", "w" and "h" (and "angle").');
          if (w === 0 && h === 0) return fail("The shape has no size.");
          pts = figureOutline(kind === "oval" ? "ellipse" : "rect", { x, y, w: Math.abs(w), h: Math.abs(h), angle: num(b?.["angle"]) ?? 0 }, kind === "rectangle" ? so.roundX : 0, kind === "rectangle" ? so.roundY : 0).map((q) => [q[0], q[1]]);
        } else {
          const raw = Array.isArray(o["points"]) ? (o["points"] as unknown[]) : [];
          pts = raw.filter((q): q is [number, number, number?] => Array.isArray(q) && Number.isFinite(q[0]) && Number.isFinite(q[1])).slice(0, 20000).map((q) => [q[0], q[1], typeof q[2] === "number" ? clamp(q[2], 0, 1) : 1]);
          if (pts.length < 2) return fail('"points" has two points at least.');
          if (kind === "polygon" && pts.length > 2) pts.push(pts[0]!);
        }
        // (the outline the brush in the foreground colour, or the background's (when it is the fill's colours swap), as the original's)
        // (a Bezier curve is filled open or closed, as the original fills its path)
        const curve = kind === "bezier" || kind === "path";
        const closed = curve ? o["closed"] === true : kind !== "line" && kind !== "polyline";
        const swap = kind !== "line" && so.outline === "bg", fg = swap ? prefs.second : prefs.colour, bg = swap ? prefs.colour : prefs.second;
        const fillWith = (closed || curve) && so.fill !== "none" ? (so.fill === "fg" ? fg : bg) : null;
        const style = kind === "line" || so.outline !== "none" ? { ...styleNow(), colour: fg, ...copiesPart([pts[0]![0], pts[0]![1]]) } : null;
        const title = { line: "Draw line", rectangle: "Draw rectangle", oval: "Draw ellipse", polygon: "Draw polygon", polyline: "Draw polyline", bezier: "Draw Bezier Curve", path: "Draw Freehand Path" }[kind];
        const r = ops.drawFigure(p!, title, pts, closed, fillWith ? { colour: fillWith, opacity: opacityOf(brush()), blend: eraser ? "erase" : blendOf(brush()) } : null, style);
        if (!r.ok) return r;
        if (!eraser) used(fg);
        keep();
        changed();
        return ok;
      }
      case "floodFill": {
        const n = needs();
        if (n) return n;
        if (live) return fail("Lift the pen first.");
        const x = num(o["x"]), y = num(o["y"]);
        if (x === undefined || y === undefined) return fail('"x" and "y" are numbers of px.');
        const mode = (str(o["mode"]) ?? prefs.fill.mode) as FillOptions["mode"];
        if (!["selection", "contiguous", "similar"].includes(mode)) return fail('"mode" is selection, contiguous or similar.');
        const f = prefs.fill, b = brush();
        const ink = fillInk(f);
        if (!ink) return fail("The pattern is still being read; try again in a moment.");
        const paint = { colour: ink, opacity: f.customBlend ? f.opacity / 100 : opacityOf(b), blend: f.customBlend ? f.blend : blendOf(b) };
        // (a press finds its regions in the pixels it began with; a later point of its drag goes on with them, in the same undo step)
        const more = o["drag"] === true && fillRun !== null;
        if (!more) {
          const ref = ops.referencePixels(p!, p!.active, f.reference, f.labels, f.useActive);
          fillRun = { ref, drag: { filled: new Uint8Array(p!.width * p!.height), first: ops.colourAt(ref, clamp(x, 0, p!.width - 1), clamp(y, 0, p!.height - 1)) }, key: `fill:${Date.now()}:${Math.random()}` };
        }
        const run = fillRun!;
        const r = ops.floodFill(p!, p!.active, x, y, { ...f, mode }, paint, run.ref, more ? run.drag : null, run.key);
        if (r.ok) changed();
        return r;
      }
      case "selectContiguous":
      case "selectSimilar": {
        const n = needs();
        if (n) return n;
        if (live) return fail("Lift the pen first.");
        const x = num(o["x"]), y = num(o["y"]);
        if (x === undefined || y === undefined) return fail('"x" and "y" are numbers of px.');
        const mode = (str(o["mode"]) ?? prefs.selectAction) as SelectMode;
        if (!SELECT_MODES.includes(mode)) return fail('"mode" is replace, add, subtract, intersect or xor.');
        const kind = a === "selectContiguous" ? "contiguous" : "similar", so = prefs.selectTools[kind];
        const r = ops.selectRegion(p!, kind, x, y, mode, so, ops.referencePixels(p!, p!.active, so.reference, so.labels, false));
        if (r.ok) {
          unsaved = true;
          refresh();
        }
        return r;
      }
      case "selectFeather":
      case "selectGrow":
      case "selectShrink":
      case "selectBorder":
      case "selectSmooth": {
        const n = needs();
        if (n) return n;
        if (live) return fail("Lift the pen first.");
        if (!p!.selection) return fail("Nothing is selected.");
        if (o["ask"] === true && a !== "selectSmooth") {
          openSelectWindow(selectCtx, a as SelectWindow);
          return { ok: true, what: `${PAINTING_ACTIONS[a].title}: its window` };
        }
        const radius = num(o["radius"]) ?? 1;
        if (radius < 1 || radius > 100000) return fail('"radius" is 1 to 100000 px.');
        const how = ({ selectFeather: "feather", selectGrow: "grow", selectShrink: "shrink", selectBorder: "border", selectSmooth: "smooth" } as const)[a];
        const r = ops.modifySelection(p!, how, { radius, fromBorder: o["fromBorder"] !== false, antialiasing: o["antialiasing"] === true });
        if (r.ok) {
          unsaved = true;
          refresh();
        }
        return r;
      }
      case "filter":
      case "filterAgain": {
        const n = needs();
        if (n) return n;
        if (live) return fail("Lift the pen first.");
        let run: FilterRun;
        if (a === "filterAgain") {
          if (!lastFilter) return fail("No filter has been used yet.");
          run = lastFilter;
        } else {
          const id = filterIdOf(o["filter"]);
          if (!id) return fail(`"filter" is one of: ${FILTER_IDS.join(", ")}.`);
          // (an older id's own values are not the original's: its defaults)
          run = { filter: id, values: id === o["filter"] ? cleanValues(id, o["values"]) : cleanValues(id, undefined) };
        }
        const layer = layerArg(o), f = p!.find(layer);
        const why = ops.editable(p!, layer);
        if (!f || why) return fail(why === "Pick a paint layer." ? "Pick a paint layer or a mask: a filter changes its pixels." : (why ?? "There is no such layer."));
        if (o["ask"] === true && asks(run.filter)) {
          openFilterWindow(filterCtx, run, layer);
          return { ok: true, what: `${FILTERS[run.filter]!.name}: its window` };
        }
        const r = applyFilter(p!, layer, run);
        if (r.ok) {
          lastFilter = run;
          changed();
        }
        return r;
      }
      case "editCut":
      case "editCopy": {
        const n = needs();
        if (n) return n;
        if (live) return fail("Lift the pen first.");
        const cut = a === "editCut", sharp = o["sharp"] === true;
        if (cut && !allowPaint) return fail("Cutting pixels is for people; AI agents may change pixels only in a test setup.");
        const ids = layersPanel.picked().length ? layersPanel.picked() : [p!.active];
        const r = editOps.cutCopyPixels(p!, ids, { cut, sharp });
        if (r) {
          if (!r.done.ok) return r.done;
          layerClip = r.clip;
          if (cut) changed();
          return r.done;
        }
        // (nothing selected: the layers themselves, as Cut Layer and Copy Layer; sharp does nothing then, as in the original)
        if (sharp) return fail("Nothing is selected.");
        return act(cut ? "layerClipCut" : "layerClipCopy", {}, allowPaint);
      }
      case "editCopyMerged": {
        const n = needs();
        if (n) return n;
        layerClip = editOps.copyMerged(p!);
        return { ok: true, what: "Copy merged" };
      }
      case "editPasteInto": {
        const n = needs();
        if (n) return n;
        if (live) return fail("Lift the pen first.");
        // (as the original's: what was cut or copied here keeps its place, moved into the middle when it is off the painting; a picture
        // from another program goes at the top left; the selection goes; the Transform tool then holds it until it is kept)
        const pic = o["picture"] as (CanvasImageSource & { width: number; height: number }) | undefined;
        const pc = pic ? null : layerClip && "merged" in layerClip ? (layerClip as editOps.PixelClip) : null;
        if (!pic && !pc?.box) return fail("There is nothing to paste.");
        const clip = makeCanvas(p!.width, p!.height);
        if (pic) ctxOf(clip).drawImage(pic, 0, 0);
        else {
          const d = editOps.pasteOffset(p!, pc!.box, null);
          ctxOf(clip).drawImage(pc!.merged, d.dx, d.dy);
        }
        if (tf) transformEnd();
        if (p!.selection) ops.selectNone(p!);
        if (!transformStart(clip)) return fail("Paste into a paint layer that is not locked.");
        act("tool", { tool: "transform" }, allowPaint);
        transformPreview();
        refresh();
        return { ok: true, what: "Transform" };
      }
      case "editPaste":
      case "editPasteNew": {
        const n = needs();
        if (n) return n;
        if (live) return fail("Lift the pen first.");
        // (the host read the clipboard: `picture` is one from another program; otherwise what was cut or copied here)
        const pic = o["picture"] as (CanvasImageSource & { width: number; height: number }) | undefined;
        const at = o["at"] === true && (lastPointer.x || lastPointer.y) ? toPainting(lastPointer.x, lastPointer.y) : null;
        if (a === "editPasteNew") {
          const from = pic ?? (layerClip && "merged" in layerClip ? editOps.clipPicture(layerClip as editOps.PixelClip) : null);
          if (!from) return fail("There is nothing to paste.");
          const q = new Painting(from.width, from.height, (np) => {
            const l = np.addPaintNode(host.setting("renamePasted") !== false ? "Layer 1 (pasted)" : "Layer 1");
            ctxOf(np.canvases.get(l.id)!).drawImage(from, 0, 0);
            np.touched(l.id, { x0: 0, y0: 0, x1: np.width, y1: np.height });
            np.active = l.id;
          });
          q.resolution = p!.resolution;
          self.show(q, "Untitled.ora");
          return { ok: true, what: `${q.width} × ${q.height} px` };
        }
        let r: Done;
        if (pic) r = editOps.pastePicture(p!, pic, at, host.setting("renamePasted") !== false);
        else if (layerClip) r = ops.pasteLayers(p!, layerClip, editOps.pasteOffset(p!, "box" in layerClip ? (layerClip as editOps.PixelClip).box : null, at), true);
        else return fail("There is nothing to paste.");
        if (r.ok) changed();
        // (Transform after paste in Settings: the Transform tool on what was pasted, as the original's)
        if (r.ok && host.setting("pasteTransform") === true) act("tool", { tool: "transform" }, allowPaint);
        return r;
      }
      case "sampleScreen": {
        const ED = (window as { EyeDropper?: new () => { open(): Promise<{ sRGBHex: string }> } }).EyeDropper;
        if (!ED) return fail("This browser cannot sample the screen.");
        // (the colour picked becomes the foreground colour; Escape keeps the one there)
        void new ED().open().then((c) => host.runCommand("colour", { hex: c.sRGBHex.slice(0, 7) }), () => undefined);
        return { ok: true, what: "Sampling" };
      }
      case "docInfo": {
        const n = needs();
        if (n) return n;
        if (o["ask"] === true) {
          openDocInfo(imageCtx, p!.info);
          return { ok: true, what: "Document Information" };
        }
        // (as the original's: the about fields kept, no undo step; Reset starts the revision count, creation date and editing time again)
        const inf = p!.info;
        let any = false;
        for (const k of DOC_INFO_TEXTS) {
          const t = str(o[k]);
          if (t === undefined || t === inf[k]) continue;
          inf[k] = t.slice(0, k === "description" ? 4000 : 300);
          any = true;
        }
        if (o["reset"] === true) {
          Object.assign(inf, { revision: 0, created: new Date().toISOString(), editSecs: 0 });
          any = true;
        }
        if (!any) return { ok: true, what: "Unchanged" };
        changed();
        return { ok: true, what: inf.title || "Document Information" };
      }
      case "authorProfile": {
        const pr = str(o["profile"]);
        if (pr !== "anonymous" && pr !== "profile") return fail('"profile" is anonymous or profile.');
        host.keepSetting("authorActive", pr);
        return { ok: true, what: pr === "anonymous" ? "Anonymous" : String(host.setting("authorNickname") || "Your profile") };
      }
      case "imageProperties":
      case "imageBackground": {
        const n = needs();
        if (n) return n;
        const q = p!, [r, g, b, al] = q.background;
        const now = { hex: `#${[r, g, b].map((c) => c.toString(16).padStart(2, "0")).join("")}`, opacity: Math.round((al / 255) * 100) / 100 };
        if (a === "imageProperties") {
          const layers = q.all().length;
          openImageProperties(imageCtx, { w: q.width, h: q.height, res: q.resolution, layers, background: now });
          return { ok: true, what: "Image Properties" };
        }
        if (o["ask"] === true) {
          openImageBackground(imageCtx, now);
          return { ok: true, what: "Image Background Colour and Transparency" };
        }
        const hex = str(o["colour"]) ?? now.hex, op = typeof o["opacity"] === "number" ? o["opacity"] : now.opacity;
        if (!/^#[0-9a-f]{6}$/i.test(hex) || !(op >= 0 && op <= 1)) return fail('"colour" is #rrggbb and "opacity" 0 to 1.');
        const next: [number, number, number, number] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)).concat(Math.round(op * 255)) as [number, number, number, number];
        if (next.every((x, i) => x === q.background[i])) return { ok: true, what: "Unchanged" };
        // (one step while it is changed again and again, as the original merges them)
        q.change("Change projection colour", () => void (q.background = next), 0, "projection");
        changed();
        return { ok: true, what: `${hex}, ${Math.round(op * 100)}%` };
      }
      case "strokeSelection": {
        const n = needs();
        if (n) return n;
        if (live) return fail("Lift the pen first.");
        if (!p!.selection) return fail("Nothing is selected.");
        if (o["ask"] === true) {
          openStrokeSelection(imageCtx, prefs.colour, prefs.second);
          return { ok: true, what: "Stroke Selection Properties" };
        }
        if (!allowPaint) return fail("Stroking is for people; AI agents may change pixels only in a test setup.");
        const colour = str(o["colour"]) ?? prefs.colour, fillWith = str(o["fill"]) ?? null;
        if (![colour, fillWith ?? "#000000"].every((c) => /^#[0-9a-f]{6}$/i.test(c))) return fail("Colours are #rrggbb.");
        const width = typeof o["width"] === "number" ? Math.max(1, Math.trunc(o["width"])) : 1;
        const r = editOps.strokeSelection(p!, { brush: o["brush"] === true ? styleNow() : null, width, colour, fill: fillWith, opacity: opacityOf(brush()), blend: blendOf(brush()) });
        if (r.ok) changed();
        return r;
      }
      case "imageSplit": {
        const n = needs();
        if (n) return n;
        // (the window here; the pieces are saved by the host, into the library)
        openImageSplit(imageCtx, name.split(".")[0] ?? name, p!.comp, p!.guides);
        return { ok: true, what: "Image Split" };
      }
      case "imageWavelet": {
        const n = needs();
        if (n) return n;
        if (live) return fail("Lift the pen first.");
        if (o["ask"] === true) {
          openWaveletDecompose(imageCtx);
          return { ok: true, what: "Wavelet Decompose" };
        }
        const r = imageOps.waveletDecompose(p!, num(o["scales"]) ?? 5);
        if (r.ok) changed();
        return r.ok ? { ok: true, what: "Wavelet decompose" } : r;
      }
      case "imageSeparate": {
        const n = needs();
        if (n) return n;
        if (live) return fail("Lift the pen first.");
        if (o["ask"] === true) {
          openSeparateImage(imageCtx);
          return { ok: true, what: "Separate Image" };
        }
        const source = o["source"] === "all" ? "all" : "layer", alpha = (["copy", "separate"] as const).find((x) => x === o["alpha"]) ?? "discard";
        const r = imageOps.separateImage(p!, { source, alpha, toColor: o["toColor"] === true });
        if (r.ok) changed();
        return r.ok ? { ok: true, what: "Separate Image" } : r;
      }
      case "imageRotate":
      case "imageShear":
      case "imageMirror":
      case "imageOffset":
      case "imageCanvasSize":
      case "imageScale":
      case "imageTrimLayer": {
        const n = needs();
        if (n) return n;
        if (live) return fail("Lift the pen first.");
        if (tf) transformEnd();
        const facts = { w: p!.width, h: p!.height, res: p!.resolution };
        // (the Layer menu's Transform: the picked layers; Transform All Layers: every one; else the image)
        const target = str(o["target"]) ?? "image", ids: imageOps.LayerTarget = target === "all" ? null : layersPanel.picked().length ? layersPanel.picked() : [p!.active];
        if (o["ask"] === true) {
          const layer = target === "image" ? undefined : { target, all: target === "all", count: ids?.length ?? 0 };
          if (a === "imageRotate") openRotateImage(imageCtx, layer);
          else if (a === "imageShear") openShearImage(imageCtx, layer);
          else if (a === "imageOffset") openOffsetImage(imageCtx, facts, imageOps.offsetBox(p!), layer);
          else if (a === "imageCanvasSize") openResizeCanvas(imageCtx, facts);
          else if (a === "imageScale") openScaleImage(imageCtx, layer ? { ...facts, ...((s) => ({ w: s.w, h: s.h }))(imageOps.layersSize(p!, ids)) } : facts, layer);
          return { ok: true, what: "Asked" };
        }
        const number = (k: string, d: number): number => num(o[k]) ?? d;
        let r: imageOps.ImageChange;
        if (target !== "image" && (a === "imageRotate" || a === "imageShear" || a === "imageOffset" || a === "imageScale" || a === "imageMirror")) {
          if (a === "imageRotate") r = imageOps.rotateLayers(p!, ids, (clamp(number("angle", 90), -360, 360) * Math.PI) / 180);
          else if (a === "imageShear") r = imageOps.shearLayers(p!, ids, Math.trunc(clamp(number("x", 0), -45, 45)), Math.trunc(clamp(number("y", 0), -45, 45)));
          else if (a === "imageOffset") r = imageOps.offsetLayers(p!, ids, number("x", Math.trunc(imageOps.offsetBox(p!).w / 2)), number("y", Math.trunc(imageOps.offsetBox(p!).h / 2)));
          else if (a === "imageScale") {
            const s = imageOps.layersSize(p!, ids), w = Math.round(number("width", s.w)), h = Math.round(number("height", s.h)), fid = str(o["filter"]);
            r = imageOps.scaleLayers(p!, ids, w, h, fid ? filterById(fid) : filterById("Bicubic"));
          } else {
            const axis = str(o["axis"]);
            if (axis !== "horizontal" && axis !== "vertical") return fail('"axis" is horizontal or vertical.');
            r = imageOps.mirrorLayers(p!, ids, axis === "horizontal");
          }
        } else if (a === "imageRotate") r = imageOps.rotateImage(p!, (clamp(number("angle", 90), -360, 360) * Math.PI) / 180);
        else if (a === "imageShear") r = imageOps.shearImage(p!, Math.trunc(clamp(number("x", 0), -45, 45)), Math.trunc(clamp(number("y", 0), -45, 45)));
        else if (a === "imageMirror") {
          const axis = str(o["axis"]);
          if (axis !== "horizontal" && axis !== "vertical") return fail('"axis" is horizontal or vertical.');
          r = imageOps.mirrorImage(p!, axis === "horizontal");
        } else if (a === "imageOffset") {
          const b = imageOps.offsetBox(p!);
          r = imageOps.offsetImage(p!, number("x", Math.trunc(b.w / 2)), number("y", Math.trunc(b.h / 2)));
        } else if (a === "imageCanvasSize") r = imageOps.resizeCanvas(p!, number("width", p!.width), number("height", p!.height), number("x", 0), number("y", 0));
        else if (a === "imageScale") {
          const w = Math.round(number("width", p!.width)), h = Math.round(number("height", p!.height)), fid = str(o["filter"]);
          const filter = fid ? filterById(fid) : autoFilterOf(p!, w, h);
          r = imageOps.scaleImage(p!, w, h, clamp(number("resolution", p!.resolution), 0.01, 100000), filter);
        } else r = imageOps.trimToLayer(p!, layerArg(o));
        if (!r.ok) return fail(r.error);
        if (r.next) {
          crops.set(r.next, { before: p!, after: null, title: r.title });
          replacePainting(r.next);
          unsaved = true;
        } else changed();
        return { ok: true, what: r.what ?? r.title };
      }
      case "cropToSelection": {
        const n = needs();
        if (n) return n;
        if (live) return fail("Lift the pen first.");
        const box = p!.selectionBox();
        if (!box) return fail("Select what to keep first.");
        const next = p!.cropped(box);
        if (!next) return fail("The selection holds nothing of the painting.");
        // (the painting before is kept to go back to: Undo brings it back while the cropped one has no changes of its own)
        crops.set(next, { before: p!, after: null, rect: { x: box.x0, y: box.y0, w: box.x1 - box.x0, h: box.y1 - box.y0 } });
        replacePainting(next);
        unsaved = true;
        return { ok: true, what: `${next.width} × ${next.height} px` };
      }
      case "crop": {
        const n = needs();
        if (n) return n;
        if (live) return fail("Lift the pen first.");
        const x = num(o["x"]), y = num(o["y"]), w = num(o["width"]), h = num(o["height"]);
        const given = [x, y, w, h].filter((v) => v !== undefined).length;
        if (given && given < 4) return fail('Give "x", "y", "width" and "height" together, or none for the Crop tool\'s rectangle.');
        const r: IRect | null = given ? { x: Math.round(x!), y: Math.round(y!), w: Math.round(w!), h: Math.round(h!) } : cropHave ? cropBox.rect : null;
        if (!r) return fail("Drag a rectangle with the Crop tool first.");
        if (r.w <= 0 || r.h <= 0) return fail('"width" and "height" are 1 px or more.');
        const type = str(o["type"]) ?? prefs.crop.type;
        if (type !== "image" && type !== "layer") return fail('"type" is image or layer.');
        cropHave = false;
        placeCursor();
        if (type === "layer" && cropTypeSelectable()) {
          const node = p!.active, d = ops.cropLayer(p!, node, r);
          if (!d.ok) return d;
          const h2 = p!.history, step = h2.steps[h2.done - 1];
          if (step) layerCrops.set(step, { node, rect: r });
          changed();
          return d;
        }
        // (the image cut to the rectangle, or grown to it with empty pixels past its edges)
        const next = p!.cropped({ x0: r.x, y0: r.y, x1: r.x + r.w, y1: r.y + r.h }, true);
        if (!next) return fail(`The rectangle is larger than the largest painting (${MAX_SIDE} px a side).`);
        crops.set(next, { before: p!, after: null, rect: r });
        replacePainting(next);
        unsaved = true;
        return { ok: true, what: `${next.width} × ${next.height} px` };
      }
      case "cropOptions": {
        // (the last crop taken up again: a click of the Crop tool with no rectangle, as the original's; else the whole image)
        if (o["resume"] === true) {
          if (!p) return needs()!;
          const c = crops.get(p), h2 = p.history, lc = layerCrops.get(h2.steps[h2.done - 1] ?? {});
          let rect: IRect | null = null;
          if (prefs.crop.type === "image" && p.canUndo === null && c?.before && c.rect) {
            rect = c.rect;
            act("undo", {}, allowPaint);
          } else if (prefs.crop.type === "layer" && lc && lc.node === p.active) {
            rect = lc.rect;
            act("undo", {}, allowPaint);
          }
          cropBox.crop = imageRect();
          cropBox.setRectInitial(rect ?? imageRect());
          cropHave = true;
          placeCursor();
          toolOptions.draw();
          redrawOver();
          return { ok: true, what: rect ? "The last crop, to change" : "The whole image" };
        }
        const bool = (k: string): boolean | undefined => (typeof o[k] === "boolean" ? (o[k] as boolean) : undefined);
        const next = cleanCrop({ ...prefs.crop, ...Object.fromEntries(["center", "grow", "decoration", "type"].filter((k) => k in o).map((k) => [k, o[k]])) });
        if ("decoration" in o && next.decoration !== o["decoration"]) return fail('"decoration" is none, thirds, fifths, passport or crosshair.');
        if ("type" in o && next.type !== o["type"]) return fail('"type" is image or layer.');
        if (next.type === "layer" && "type" in o && painting && !cropTypeSelectable()) return fail("This layer is made from others: a crop applies to the image.");
        prefs.crop = next;
        keep();
        cropBox.centered = next.center;
        if (cropBox.canGrow !== next.grow) {
          cropBox.canGrow = next.grow;
          cropBox.crop = imageRect();
          // (no longer allowed to grow: the rectangle comes back inside the image, as the original's)
          if (!next.grow) cropBox.moveHandle("inside", [0, 0], cropBox.rect);
        }
        const lw = bool("lockWidth"), lh = bool("lockHeight"), lr = bool("lockRatio");
        if (lw !== undefined) cropBox.setWidthLocked(lw);
        if (lh !== undefined) cropBox.setHeightLocked(lh);
        if (lr !== undefined) cropBox.setRatioLocked(lr);
        // (a value typed for the rectangle makes one of the whole image first when there is none, as the original's)
        const sizes = (["x", "y", "width", "height", "ratio"] as const).filter((k) => num(o[k]) !== undefined);
        if (sizes.length && painting) {
          if (!cropHave) {
            cropBox.crop = imageRect();
            cropBox.setRectInitial(imageRect());
            cropHave = true;
          }
          const r = cropBox.rect;
          for (const k of sizes) {
            const v = num(o[k])!;
            if (k === "x" && Math.round(v) !== r.x) cropBox.setOffset(Math.round(v), cropBox.rect.y);
            else if (k === "y" && Math.round(v) !== r.y) cropBox.setOffset(cropBox.rect.x, Math.round(v));
            else if (k === "width" && Math.round(v) !== r.w) cropBox.setWidth(Math.max(0, Math.min(30000, v)));
            else if (k === "height" && Math.round(v) !== r.h) cropBox.setHeight(Math.max(0, Math.min(30000, v)));
            else if (k === "ratio" && v !== cropBox.ratio) cropBox.setRatio(Math.max(0, Math.min(99.99, v)));
          }
          cropSay(sizes.includes("x") || sizes.includes("y") ? "inside" : "creation");
        }
        toolOptions.draw();
        placeCursor();
        redrawOver();
        return ok;
      }
      case "brushEditor": {
        const want = typeof o["open"] === "boolean" ? (o["open"] as boolean) : !editor?.isOpen();
        if (!want) editor?.close();
        else if (!editor?.isOpen()) {
          editor = openBrushEditor({
            brush: baseBrush,
            settings: () => settingsOf(baseBrush()),
            dirty: () => edited.has(prefs.brush),
            kept: () => builtInWhy("presets", prefs.brush),
            size: () => sizeOf(brush()),
            opacity: () => opacityOf(brush()),
            blend: () => blendOf(brush()),
            blendNames: BLEND_NAMES,
            switches: () => prefs.editorSwitches,
            scratchpad,
            padStyle: () => ({ ...styleNow(), zoom: 1, view: 0 }),
            padShown: () => prefs.editorPanels.scratchpad,
            panels: () => prefs.editorPanels,
            tag: () => prefs.tag,
            tags: brushTags,
            menu: (anchor, title, rows) => host.menu(anchor, title, rows as readonly PaintMenuRow[]),
            listMenu: (anchor) => brushListMenu(anchor),
            presets: (grid) => {
              const eng = prefs.editorPanels.engine;
              grid.dataset["view"] = prefs.brushView;
              grid.style.setProperty("--pt-card", `${prefs.brushThumb}px`);
              grid.innerHTML = brushCards(listedBrushes().filter((x) => inTag(x) && (eng === "all" || settingsOf(x).engine === eng)), "No brush of this engine in this tag.");
              watchPics(grid);
            },
            patterns: patternNames,
            tips: () => tipNames,
            loadTip: async (name) => {
              if (hasTipPicture(name)) return true;
              const bytes = await (await host.tipFiles().catch(() => [])).find((t) => t.name === name)?.bytes();
              return !!bytes && (await addTipFile(name, bytes));
            },
            preview: (b, w, h) => brushPreview(b, w, h),
            run: (a, x) => host.runCommand(a, x),
            icon: I,
            dialog: (x) => host.dialog(x),
            rows: (el, x) => host.settingRows(el, x),
            treeGuides: (d, l, c) => host.treeGuides(d, l, c),
            treeSlot: (at0, attrs) => host.treeSlot(at0, attrs),
          });
        }
        refreshEditor();
        return { ok: true, what: editor?.isOpen() ? "Brush Editor open" : "Brush Editor closed" };
      }
      case "brushSettings": {
        const id = str(o["brush"]) ?? prefs.brush, base = edited.get(id)?.brush ?? brushById(id);
        if (!base) return fail("There is no such brush.");
        const set = o["set"];
        if (!set || typeof set !== "object" || Array.isArray(set)) return fail('"set" is the settings to change, by their keys: {"SizeValue":"0.8"}.');
        const now = settingsOf(base), params = new Map(now.params);
        for (const [k, v] of Object.entries(set as Record<string, unknown>)) {
          if (typeof v !== "string" && typeof v !== "number" && typeof v !== "boolean") return fail(`"${k}" is a string, a number or true or false.`);
          // (a setting the brush has, or one named as the original names its options: a capital first, or a path of them)
          if (!now.params.has(k) && !/^[A-Z][A-Za-z0-9_]*(\/[A-Za-z][A-Za-z0-9_]*)*$/.test(k)) return fail(`The brush has no setting "${k}".`);
          params.set(k, String(v));
        }
        const settings: PresetSettings = { name: now.name, engine: params.get("paintop") || now.engine, params };
        const made = brushFromPreset(settings, base.from ?? base.id, base.tags).brush;
        if (!made) return fail("These settings do not make a brush this app paints.");
        const b: Brush = { ...made, id: base.id, name: base.name, tags: base.tags, ...(base.from ? { from: base.from } : {}), ...(base.icon ? { icon: base.icon } : {}), ...(brushById(id)?.preset ? { preset: brushById(id)!.preset! } : {}) };
        edited.set(id, { settings, brush: b });
        for (const k of [...previews.keys()]) if (k.startsWith(`${id}|`)) previews.delete(k);
        refresh();
        syncValues();
        return { ok: true, what: Object.keys(set).join(", ") };
      }
      case "brushEditorPanels": {
        if (typeof o["scratchpad"] === "boolean") prefs.editorPanels.scratchpad = o["scratchpad"] as boolean;
        if (typeof o["presets"] === "boolean") prefs.editorPanels.presets = o["presets"] as boolean;
        const eng = str(o["engine"]);
        if (eng !== undefined) {
          if (eng !== "all" && !(eng in ENGINE_NAMES)) return fail(`"engine" is all or one of ${Object.keys(ENGINE_NAMES).join(", ")}.`);
          prefs.editorPanels.engine = eng;
        }
        keep();
        refreshEditor();
        return ok;
      }
      case "brushNew": {
        // (as the original's new preset from an engine: that engine's own preset, picked, to change and save by a new name)
        const eng = str(o["engine"]) ?? "", d = ENGINE_DEFAULTS[eng];
        if (!d) return fail(`"engine" is one of ${Object.keys(ENGINE_DEFAULTS).join(", ")}.`);
        const id = `default:${eng}`;
        if (!brushById(id)) {
          const settings: PresetSettings = { name: d.name, engine: eng, params: new Map([["paintop", eng], ...Object.entries(d.params)]) };
          const made = brushFromPreset(settings, d.name, []).brush;
          if (!made) return fail("That engine's preset could not be made.");
          addBrushes([{ ...made, id, name: d.name, tags: [], preset: settings }]);
        }
        edited.delete(id);
        return act("brush", { id }, allowPaint);
      }
      case "brushRemove": {
        // (as the original's Delete preset: taken out of the lists; its file is kept)
        const id = str(o["brush"]) ?? prefs.brush;
        if (!brushById(id) || isEngineDefault(id)) return fail("There is no such brush in the lists.");
        const kept = builtInWhy("presets", id);
        if (kept) return fail(kept);
        if (!prefs.removed.includes(id)) prefs.removed.push(id);
        edited.delete(id);
        keep();
        if (id === prefs.brush) {
          const next = listedBrushes()[0];
          if (next) act("brush", { id: next.id }, allowPaint);
        }
        refresh();
        drawBrushGrid();
        refreshEditor();
        return { ok: true, what: brushById(id)!.name };
      }
      case "transform": {
        const n = needs();
        if (n) return n;
        const mm = o["matrix"];
        if (mm === undefined) return tf ? transformEnd() : ok;
        if (!Array.isArray(mm) || mm.length !== 6 || !mm.every((v) => typeof v === "number")) return fail('"matrix" is [a, b, c, d, e, f].');
        if (tf) {
          transformRestore();
          tf = null;
        }
        const r = ops.transformLayer(p!, layerArg(o), mm as unknown as tfm.Matrix);
        if (r.ok) changed();
        return r;
      }
      case "transformApply": {
        if (!tf) return ok;
        const r = transformEnd();
        redrawOver();
        return r;
      }
      case "transformReset": {
        // (the original's: a change taken back to how it started; with no change, the box let go)
        if (!tf) return ok;
        if (!tfChanged(tf)) {
          transformRestore();
          tf = null;
        } else {
          tf.args = tf.start;
          tf.persp = tfm.P_IDENTITY;
          delete tf.warp;
          delete tf.liq;
          delete tf.mesh;
          tf.msel = [];
          transformPreview();
        }
        redrawOver();
        return ok;
      }
      case "transformWarpClear":
      case "transformWarpLock": {
        const tt = prefs.transformTool;
        if (tt.mode !== "warp" || !tt.custom) return fail("Pick Warp with Draw anchor points first.");
        if (!tf && (tool !== "transform" || !transformStart())) return fail("Pick the Transform tool with paint on the layer first.");
        const w = warpOf(tf!);
        if (a === "transformWarpClear") tf!.warp = { orig: [], transf: [], sel: [], editing: true };
        else {
          // (unlocked again: the points go back to where they started, to be moved again, as the original's)
          w.editing = !w.editing;
          if (w.editing) w.transf = w.orig.map((q) => [q[0], q[1]] as tfm.Pt);
        }
        transformPreview();
        syncTransformBar();
        redrawOver();
        return ok;
      }
      case "transformOptions": {
        const tt = prefs.transformTool;
        if (typeof o["keepAspect"] === "boolean") tt.keepAspect = o["keepAspect"] as boolean;
        if (typeof o["aroundPivot"] === "boolean") tt.aroundPivot = o["aroundPivot"] as boolean;
        const mode = str(o["mode"]);
        if (mode !== undefined && !(TRANSFORM_MODES as readonly string[]).includes(mode)) return fail(`"mode" is ${TRANSFORM_MODES.join(" or ")}.`);
        if (mode && mode !== tt.mode) {
          const fromPoints = tt.mode === "warp" || tt.mode === "cage" || tt.mode === "liquify" || tt.mode === "mesh";
          tt.mode = mode as TransformMode;
          // (into or out of Warp or Cage the transform starts again, as the original's; into Perspective the whole free transform becomes its matrix)
          if (tf && (fromPoints || warping() || liquifying() || meshing())) (tf.args = tf.start), (tf.persp = tfm.P_IDENTITY), delete tf.warp, delete tf.liq, delete tf.mesh, (tf.msel = []);
          if (mode === "cage") flash("Create 3 points on the canvas to begin");
          else if (tf && mode === "perspective") (tf.persp = tfFinal(tf)), (tf.args = tfm.freeArgs(tf.bounds));
          if (tf) transformPreview();
        }
        const wt = str(o["warpType"]);
        if (wt !== undefined && !(WARP_TYPES as readonly string[]).includes(wt)) return fail(`"warpType" is ${WARP_TYPES.join(", ")}.`);
        if (wt) tt.warpType = wt as WarpType;
        const al = num(o["alpha"]), de = num(o["density"]);
        if (al !== undefined) tt.alpha = Math.min(10, Math.max(0, al));
        if (typeof o["custom"] === "boolean" && o["custom"] !== tt.custom) {
          tt.custom = o["custom"] as boolean;
          if (tf) delete tf.warp;
        }
        if (de !== undefined) {
          tt.density = Math.round(Math.min(30, Math.max(2, de)));
          if (tf && !tt.custom) delete tf.warp;
        }
        const lm = str(o["liquifyMode"]);
        if (lm !== undefined && !(LIQUIFY_MODES as readonly string[]).includes(lm)) return fail(`"liquifyMode" is ${LIQUIFY_MODES.join(", ")}.`);
        if (lm) tt.liquifyMode = lm as LiquifyMode;
        {
          // (the brush's settings, kept for the brush mode in use; Undo's amount at most 1, as the original's)
          const lo = liqOptions(), lims = { size: [5, 1000], amount: [0, tt.liquifyMode === "undo" ? 1 : 5], spacing: [0, 3], flow: [0, 1] } as const;
          for (const k of ["size", "amount", "spacing", "flow"] as const) {
            const v = num(o[k]);
            if (v !== undefined) lo[k] = Math.min(lims[k][1], Math.max(lims[k][0], v));
          }
          for (const k of ["sizePressure", "amountPressure", "reverse", "wash"] as const) if (typeof o[k] === "boolean") lo[k] = o[k] as boolean;
        }
        for (const k of ["meshShowHandles", "meshSymmetrical", "meshScaleHandles"] as const) if (typeof o[k] === "boolean") tt[k] = o[k] as boolean;
        if (o["meshShowHandles"] === false && tf?.mhover?.ctl && tf.mhover.ctl.k !== "n") tf.mhover = null;
        for (const [k, cols] of [["meshColumns", true], ["meshRows", false]] as const) {
          // (the mesh made that many patches across or down, keeping its shape, as the original's)
          const v = num(o[k]);
          if (v === undefined) continue;
          if (!meshing()) return fail("Pick the Mesh mode first.");
          if (!tf && (tool !== "transform" || !transformStart())) return fail("Pick the Transform tool with paint on the layer first.");
          reshapeMesh(meshOf(tf!), Math.round(Math.min(999, Math.max(1, v))) + 1, cols);
          tf!.msel = [];
          transformPreview();
        }
        for (const k of ["granularity", "previewGranularity"] as const) {
          const g = num(o[k]);
          if (g !== undefined && !GRANULARITIES.includes(g)) return fail(`"${k}" is ${GRANULARITIES.join(", ")}.`);
          if (g !== undefined) tt[k] = g;
        }
        if (typeof o["cageEdit"] === "boolean") {
          // (between placing the cage's points and bending with them: the points go back to where they started, as the original's)
          if (!caging()) return fail("Pick the Cage mode first.");
          if (!tf && (tool !== "transform" || !transformStart())) return fail("Pick the Transform tool with paint on the layer first.");
          const w = warpOf(tf!);
          if (w.orig.length < 3) return fail("Create 3 points on the canvas to begin.");
          w.transf = w.orig.map((q) => [q[0], q[1]] as tfm.Pt);
          w.editing = o["cageEdit"] as boolean;
          transformPreview();
        }
        if (tf && warping() && (wt || al !== undefined || de !== undefined || typeof o["custom"] === "boolean" || num(o["granularity"]) !== undefined)) transformPreview();
        syncTransformBar();
        keep();
        const shaping = ["x", "y", "rotation", "rotationX", "rotationY", "camera", "width", "height", "shearX", "shearY", "pivot", "flip", "turn"].some((k) => o[k] !== undefined);
        if (shaping && !tf && (tool !== "transform" || !transformStart())) return fail("Pick the Transform tool with paint on the layer first.");
        if (tf) {
          let a = tf.args;
          const x = num(o["x"]), y = num(o["y"]);
          if (x !== undefined || y !== undefined) {
            const [px, py] = tfm.positionOf(a);
            a = tfm.positionTo(a, x ?? px, y ?? py);
          }
          const keepAt = (change: (v: tfm.FreeArgs) => tfm.FreeArgs): tfm.FreeArgs => {
            // (about the pivot when transforming around it, as the original's anchor holder)
            if (!tt.aroundPivot) return change(a);
            return tfm.keeping(a, tfm.pivotAt(a), change);
          };
          const rot = num(o["rotation"]);
          if (rot !== undefined) a = keepAt((v) => ({ ...v, az: (rot * Math.PI) / 180 }));
          // (the turns about X and Y, and the camera's height, about the pivot always, as the original's)
          const rx = num(o["rotationX"]), ry = num(o["rotationY"]), cam = num(o["camera"]);
          if (rx !== undefined || ry !== undefined || cam !== undefined)
            a = tfm.keeping(a, tfm.pivotAt(a), (v) => ({ ...v, ...(rx !== undefined ? { ax: (rx * Math.PI) / 180 } : {}), ...(ry !== undefined ? { ay: (ry * Math.PI) / 180 } : {}), ...(cam !== undefined ? { cam: Math.min(20000, Math.max(1, cam)) } : {}) }));
          const w = num(o["width"]), h = num(o["height"]);
          if (w !== undefined || h !== undefined) {
            a = keepAt((v) => {
              let sx = w !== undefined ? w / 100 : v.sx, sy = h !== undefined ? h / 100 : v.sy;
              if (tt.keepAspect && v.sx && v.sy) {
                if (w !== undefined && h === undefined) sy = (v.sy / v.sx) * sx;
                if (h !== undefined && w === undefined) sx = (v.sx / v.sy) * sy;
              }
              return { ...v, sx: sx || v.sx, sy: sy || v.sy };
            });
          }
          const shx = num(o["shearX"]), shy = num(o["shearY"]);
          if (shx !== undefined || shy !== undefined) a = keepAt((v) => ({ ...v, shx: shx !== undefined ? shx / 100 : v.shx, shy: shy !== undefined ? shy / 100 : v.shy }));
          const pv = num(o["pivot"]);
          if (pv !== undefined) a = tfm.pivotTo(a, tf.bounds, Math.round(pv));
          if (o["flip"] === "x" || o["flip"] === "y") a = tfm.flip(a, o["flip"], tt.aroundPivot);
          if (o["turn"] === "cw" || o["turn"] === "ccw") a = tfm.quarterTurn(a, o["turn"] === "cw", tt.aroundPivot);
          tf.args = a;
          transformPreview();
        }
        toolOptions.draw();
        redrawOver();
        return ok;
      }
      case "scratchpadFill": {
        // (as the original's scratchpad buttons; the view is the editor's, 250 by 300)
        const sp = scratchpad(), vw = 250, vh = 300, how = str(o["with"]);
        if (how === "white") sp.fillColour("#ffffff");
        else if (how === "background") sp.fillColour(prefs.second);
        else if (how === "image") {
          if (!p) return fail("No painting is open.");
          sp.fillImage(p.comp, vw, vh);
        } else if (how === "gradient") {
          const g = gradientNow();
          if (!g) {
            void readGradient(prefs.gradientTool.gradient).then((err) => err && host.say(err));
            return fail("The gradient is still being read: try again in a moment.");
          }
          sp.fillGradient(gradientBaked(g), vw, vh);
        } else if (how === "icon") {
          const b = baseBrush(), pic = b.icon?.startsWith("data:image/png;base64,") ? b.icon : null;
          if (pic) {
            const img = new Image();
            img.onload = () => (sp.fillIcon(img), refreshEditor());
            img.src = pic;
          } else sp.fillIcon(brushPreview(b, 200, 200) as CanvasImageSource);
        } else return fail('"with" is icon, image, gradient, background or white.');
        refreshEditor();
        return ok;
      }
      case "brushSwitches": {
        const sw = prefs.editorSwitches;
        for (const k of ["eraserSize", "eraserOpacity", "tweaks"] as const) if (typeof o[k] === "boolean") sw[k] = o[k] as boolean;
        keep();
        refreshEditor();
        return ok;
      }
      case "brushReload": {
        const id = str(o["brush"]) ?? prefs.brush;
        if (!edited.delete(id)) return { ok: true, what: "Not changed" };
        for (const k of [...previews.keys()]) if (k.startsWith(`${id}|`)) previews.delete(k);
        refresh();
        syncValues();
        return { ok: true, what: "Reloaded" };
      }
      case "brushView": {
        const v = o["view"] === undefined ? prefs.brushView : str(o["view"]);
        if (v !== "thumbnails" && v !== "details") return fail('"view" is thumbnails or details.');
        if (o["size"] !== undefined && (typeof o["size"] !== "number" || !Number.isFinite(o["size"]))) return fail('"size" is a number of px.');
        prefs.brushView = v;
        if (typeof o["size"] === "number") prefs.brushThumb = Math.round(clamp(o["size"], BRUSH_THUMB.min, BRUSH_THUMB.max));
        keep();
        for (const g of [panels.brushes.querySelector<HTMLElement>("[data-brush-grid]"), document.querySelector<HTMLElement>("[data-b-presets]")]) {
          g?.setAttribute("data-view", v);
          g?.style.setProperty("--pt-card", `${prefs.brushThumb}px`);
        }
        return { ok: true, what: o["size"] !== undefined ? `Pictures ${prefs.brushThumb} px` : v === "thumbnails" ? "Thumbnails" : "Details" };
      }
      case "brushTagNew": {
        // (as the original's tag tool: Create new tag; with a brush, from its menu, the brush put in it)
        if (o["ask"] === true && o["name"] === undefined) {
          const id = str(o["brush"]);
          void host.askText("New tag", "Its name:", "New tag").then((v) => v?.trim() && host.runCommand("brushTagNew", { name: v.trim(), ...(id ? { brush: id } : {}) }));
        return { ok: true, what: "New tag" };
        }
        const name = str(o["name"])?.trim();
        if (!name) return fail('"name" is the tag\'s name.');
        if (name.length > 80) return fail("A tag's name is at most 80 letters.");
        if (brushTags().includes(name)) return fail(`There is a tag “${name}” already.`);
        const id = str(o["brush"]);
        if (id && !brushById(id)) return fail(`There is no brush “${id}”.`);
        prefs.hiddenTags = prefs.hiddenTags.filter((t) => t !== name);
        prefs.ownTags.push({ name, brushes: id ? [id] : [] });
        if (!id) prefs.tag = name;
        keep();
        drawBrushes();
        refreshEditor();
        resMan?.again();
        return { ok: true, what: name };
      }
      case "brushTagRename": {
        const tag = str(o["tag"]) ?? prefs.tag;
        if (!tag || !brushTags().includes(tag)) return fail("Choose a tag first.");
        if (o["ask"] === true && o["to"] === undefined) {
          void host.askText("Rename tag", "Its new name:", tag).then((v) => v?.trim() && host.runCommand("brushTagRename", { tag, to: v.trim() }));
        return { ok: true, what: "Rename tag" };
        }
        const to = str(o["to"])?.trim();
        if (!to) return fail('"to" is the new name.');
        if (to === tag) return { ok: true };
        if (to.length > 80) return fail("A tag's name is at most 80 letters.");
        if (brushTags().includes(to)) return fail(`There is a tag “${to}” already.`);
        ownTag(tag).name = to;
        if (!prefs.hiddenTags.includes(tag) && allBrushes().some((b) => b.tags.includes(tag))) prefs.hiddenTags.push(tag);
        if (prefs.tag === tag) prefs.tag = to;
        keep();
        drawBrushes();
        refreshEditor();
        resMan?.again();
        return { ok: true, what: to };
      }
      case "brushTagDelete": {
        // (as the original's: no question asked, Undo deletion brings it back)
        const tag = str(o["tag"]) ?? prefs.tag;
        if (!tag || !brushTags().includes(tag)) return fail("Choose a tag first.");
        const kept = builtInWhy("tags", tag);
        if (kept) return fail(kept);
        tagDeleted = { ...ownTag(tag) };
        prefs.ownTags = prefs.ownTags.filter((t) => t.name !== tag);
        if (!prefs.hiddenTags.includes(tag) && allBrushes().some((b) => b.tags.includes(tag))) prefs.hiddenTags.push(tag);
        if (prefs.tag === tag) prefs.tag = "";
        keep();
        drawBrushes();
        refreshEditor();
        resMan?.again();
        return { ok: true, what: tag };
      }
      case "brushTagUndo": {
        const t = tagDeleted;
        if (!t) return fail("No tag was deleted.");
        if (brushTags().includes(t.name)) return fail(`There is a tag “${t.name}” again.`);
        tagDeleted = null;
        prefs.ownTags.push(t);
        prefs.tag = t.name;
        keep();
        drawBrushes();
        refreshEditor();
        resMan?.again();
        return { ok: true, what: t.name };
      }
      case "brushTagAssign": {
        const tag = str(o["tag"]);
        if (!tag || !brushTags().includes(tag)) return fail(`There is no tag “${tag ?? ""}”. The tags: ${brushTags().join(", ") || "none"}.`);
        const id = str(o["brush"]) ?? brush().id;
        if (!brushById(id)) return fail(`There is no brush “${id}”.`);
        const t = ownTag(tag);
        t.brushes = o["remove"] === true ? t.brushes.filter((x) => x !== id) : [...new Set([...t.brushes, id])];
        keep();
        drawBrushGrid();
        refreshEditor();
        resMan?.again();
        return { ok: true, what: tag };
      }
      case "brushTag": {
        const tag = str(o["tag"]) ?? "";
        if (tag && !brushTags().includes(tag)) return fail(`No brush has the tag “${tag}”. The tags: ${brushTags().join(", ") || "none"}.`);
        prefs.tag = tag;
        keep();
        const sel = panels.brushes.querySelector<HTMLSelectElement>("[data-brush-tag]");
        if (sel) sel.value = tag;
        drawBrushGrid();
        refreshEditor();
        return { ok: true, what: tag || "All brushes" };
      }
      default:
        return fail("That is done by the app.");
    }
  }

  const self: PaintingApp = {
    bundlesOff: () => prefs.bundlesOff,
    referencesFile: async () => {
      const p = painting;
      if (!p?.refImages.length) return null;
      const { xml, parts } = referencesXml(p.refImages, p.resolution), out: Array<[string, Blob]> = [];
      for (const [name, key] of parts) {
        const got = p.refPictures.get(key);
        if (got) out.push([name, await picturePng(got)]);
      }
      return { xml, parts: out };
    },
    assistantsXml: () => (painting ? assistantsXml(painting.assists, painting.assistShared, painting.assistColour) : null),
    root,
    panels,
    bars,
    tools,
    extras: { layers: cpSplit },
    mins: {
      // (the colour panel: all its parts at their size, the ring at its smallest, its group's tabs or title, and the strips' room)
      colour: () => {
        const el = panels.colour, ring = el.querySelector<HTMLElement>(".cp-wheel, .cp-disc, .cp-plane");
        const group = el.closest<HTMLElement>(".pt-dgroup, .pt-float"), chrome = group ? Math.max(0, group.offsetHeight - el.clientHeight) : 0;
        const ringH = ring && ring.offsetHeight ? ring.offsetHeight : 0;
        // (as wide as its title's buttons and the colour code's row need)
        return { w: 300, h: Math.ceil(chrome + el.scrollHeight - ringH + (ringH ? COLOUR_RING_MIN : 0)) };
      },
    },
    toolbox: {
      // (laid across, its strip is at its left: it takes width, not height)
      min: (across) => {
        const b = toolIcon() + 10, r = toolboxRoom();
        return across ? { w: Math.ceil(b + r.w + r.strip), h: Math.ceil(b + r.h) } : { w: Math.ceil(b + r.w), h: Math.ceil(b + r.h + r.strip) };
      },
      fit: (across) => {
        const b = toolIcon() + 10, r = toolboxRoom();
        return Math.ceil(b * 2 + (across ? r.h : r.w));
      },
    },
    get recorder() {
      return recorder;
    },
    get painting() {
      return painting;
    },
    get quick() {
      return quick;
    },
    get otherView() {
      return !!current && viewsOf(current).length > 0;
    },
    get unsaved() {
      return unsaved;
    },
    get localPies() {
      return localPies;
    },
    set localPies(m: Record<string, string[]>) {
      localPies = m;
    },
    get name() {
      return name;
    },
    taskSeen,
    paletteRows: () => {
      const out: PaletteRow[] = [];
      const walk = (rows: readonly PaintMenuRow[], path: string): void => {
        for (const r of rows) {
          if (r.heading) continue;
          if (r.sub) walk(r.sub, `${path} › ${r.name}`);
          // (the paintings of Open Recent are files, not actions)
          else if (r.does && r.does[0] !== "open") out.push({ title: r.name.replace(/…$/, ""), hint: r.hint || path, icon: r.icon, path, does: r.does, ...(r.off ? { off: r.off } : {}) });
        }
      };
      for (const [m, rows] of menuBar()) walk(rows, m);
      return out;
    },
    choicesOf: (a, option) => {
      if (a === "tool" && option === "tool") return TOOLS.map((t) => ({ value: t.id, label: t.name }));
      if (a === "brush" && option === "id") return listedBrushes().map((b) => ({ value: b.id, label: b.name }));
      if (a === "blend" && option === "mode") return BLEND_MODES.filter((m) => m !== "erase").map((m) => ({ value: m, label: BLEND_NAMES[m] }));
      if (a === "layerBlendNew" && option === "blend") return LAYER_BLEND_OPTS.map(([m, n]) => ({ value: m, label: n }));
      return null;
    },
    act,
    show(p, n, changed) {
      stash();
      // (an empty painting not changed gives its tab to the one opened; not to a gamut mask's editor, which closes again: the painting stays)
      const blank = current && maskEdit?.p !== p && !unsaved && current.p.strokes === 0 && !tag && !viewsOf(current).length ? current : undefined;
      if (blank) {
        current = null;
        docs.splice(docs.indexOf(blank), 1);
        closePainting(blank.p);
      }
      p.undoKept = Number(host.setting("undoSteps") ?? 200) || 200;
      p.clipToLayer = host.setting("clipTo") === "layer";
      p.cumulative = cumulativeNow();
      loadRefPictures(p);
      const d: Doc = { p, name: n, unsaved: changed === true, savedAt: changed === true ? null : { p, rev: p.revision }, localPies: {}, recorder: newRecorder(), pose: { ...pose }, tag: null };
      d.recorder.reset(p);
      docs.push(d);
      fitted = false;
      load(d);
      drawBrushes();
      requestAnimationFrame(() => fit());
    },
    get tag() {
      return tag;
    },
    set tag(t: string | null) {
      tag = t;
    },
    layerTip: (id, box) => layersPanel.tip(id, box),
    exportPicture(w, h, filter) {
      return imageOps.scaledComposite(painting!, w, h, filterById(filter));
    },
    clipPicture() {
      return layerClip && "merged" in layerClip ? editOps.clipPicture(layerClip as editOps.PixelClip) : null;
    },
    clipKey() {
      return layerClip;
    },
    openTags() {
      return docs.map((d) => (d === current ? tag : d.tag)).filter((t): t is string => !!t);
    },
    showHome() {
      drawDocs();
    },
    showTag(t) {
      const i = docs.findIndex((d) => (d === current ? tag : d.tag) === t);
      if (i < 0) return false;
      act("docPick", { index: i }, false);
      return true;
    },
    unsavedNow() {
      outside();
      if (current) Object.assign(current, { unsaved: true, savedAt: null });
      drawDocs();
    },
    retitle(n) {
      name = n;
      for (const v of current ? viewsOf(current) : []) v.name = n;
      syncValues();
      drawDocs();
    },
    saved(n) {
      name = n;
      unsaved = false;
      savedAt = painting ? { p: painting, rev: painting.revision } : null;
      for (const v of current ? viewsOf(current) : []) Object.assign(v, { name: n, unsaved: false, savedAt });
      localPies = {};
      syncValues();
      drawDocs();
    },
    visible(on) {
      shown = on;
      syncVectors(); // (the app's tools on a vector layer, and their toolbar, only while the view shows)
      if (!on) {
        cancelStroke();
        quick.close();
        // (hidden: each open painting keeps only itself, what is made again from it is let go, and the graphics card's copy too)
        for (const d of docs) d.p.rest();
        dropCopy();
        gl?.free();
        glDirty = "all";
      } else {
        if (!fitted) requestAnimationFrame(() => fit());
        redraw();
        surface.focus({ preventScroll: true });
      }
    },
    brushPreview,
    presetNow: () => ({ brush: baseBrush(), settings: settingsOf(baseBrush()) }),
    openNewImage: (kept) => openNewImage(imageCtx, { ...kept, second: prefs.second }),
    openSavePreset: (name) => {
      const b = baseBrush();
      type Pic = CanvasImageSource & { width: number; height: number };
      // (its existing thumbnail: the brush's own picture, or the stroke drawn for it)
      const open = (existing: Pic): void =>
        openSavePreset(imageCtx, { name, existing, scratchpad: () => scratchpad().cutout() as Pic, pad: (thumbPad ??= new Scratchpad(200, 200)), style: styleNow, pick: (hex) => host.runCommand("colour", { hex }) });
      const drawn = (): void => open(brushPreview(b, 200, 200) as Pic);
      if (!b.icon?.startsWith("data:image/")) return drawn();
      const img = new Image();
      img.onload = () => open(img);
      img.onerror = drawn;
      img.src = b.icon;
    },
    presetClean: () => {
      const b = brushById(prefs.brush) ?? STARTER_BRUSHES[0]!;
      return { brush: b, settings: b.preset ?? presetOf(b) };
    },
    renamed: (from, to, name) => {
      const e = edited.get(from);
      if (e) {
        edited.delete(from);
        edited.set(to, { brush: { ...e.brush, id: to, name }, settings: { ...e.settings, name } });
      }
      for (const k of [...previews.keys()]) if (k.startsWith(`${from}|`) || k.startsWith(`${to}|`)) previews.delete(k);
      refresh();
      refreshEditor();
    },
    brushesChanged() {
      // (a brush kept as chosen that has just been listed is read; previews of brushes gone are dropped)
      previews.clear();
      void host.builtIns().then((b) => void (builtIns = Object.fromEntries(Object.entries(b).map(([k, v]) => [k, new Set(v)])))).catch(() => undefined);
      void host.tipFiles().then((l) => void (tipNames = l.map((t) => t.name))).catch(() => undefined);
      if (brushById(prefs.brush)?.stub) readBrush(prefs.brush);
      for (const fn of styleWatch) fn();
      drawBrushes();
      void patternsPanel.draw();
      void gamutPanel.draw().then(loadGamut);
      // (the workspace's palette, once the resource folder is read)
      if (prefs.palette && !palDoc) void palLoad(prefs.palette);
      syncValues();
    },
    staleness() {
      return painting && !turns.length && !finishing ? painting.staleness() : null;
    },
    shownPixel(x, y) {
      const p = painting;
      if (!p || !shown) return null;
      paint(null);
      const dpr = window.devicePixelRatio || 1, q = new DOMMatrix().scale(dpr, dpr).multiply(matrix()).transformPoint(new DOMPoint(x + 0.5, y + 0.5));
      const px = Math.floor(q.x), py = Math.floor(q.y);
      if (px < 0 || py < 0 || px >= surface.width || py >= surface.height) return null;
      return gl ? gl.pixel(px, py, surface.height) : [...sx.getImageData(px, py, 1, 1).data];
    },
    strokePieces(points, id, size, helpers = false) {
      const p = painting, b = brushById(id), c = p?.canvases.get(p.active);
      if (!p || !b || !c) return null;
      const pts = points as unknown as StrokePoint[];
      const run = (pieces: boolean): Uint8ClampedArray | null => {
        const st = p.begin({ ...styleNow(), brush: b, size, opacity: 1 });
        if (typeof st === "string") return null;
        if (!pieces) st.add(pts);
        else {
          // (as the pen's queue lays them at its slowest: a point at a time, each dab a square at a time, shown now and then, in bands)
          st.holdShow = true;
          let k = 0;
          pts.forEach((q, i) => {
            st.add([q], () => true);
            while (st.busy) (st.resume(() => true), ++k % 2 === 0 && st.present(64 * 64));
            if (i % 3 === 2) st.present(i % 2 ? undefined : 64 * 64);
          });
        }
        st.end();
        const got = ctxOf(c).getImageData(0, 0, p.width, p.height).data;
        st.cancel();
        return got;
      };
      // (with `helpers`: laid by the dab helpers on the other cores against the page alone, both in one go)
      const was = dabPool.on;
      dabPool.on = false;
      const whole = run(false);
      dabPool.on = was;
      const pieces = run(!helpers);
      if (!whole || !pieces) return null;
      let n = 0;
      for (let i = 0; i < whole.length; i++) if (whole[i] !== pieces[i]) n++;
      return n;
    },
    previewLook(points, id, size, before = []) {
      const p = painting, b = brushById(id), c = p?.canvases.get(p.active), k = previewScale(size);
      if (!p || !b || !c || !k) return null;
      const style: StrokeStyle = { ...styleNow(), brush: b, size, opacity: 1 }, made: StrokeSession[] = [];
      const paintOn = (on: Painting, st: StrokeStyle, pts: readonly StrokePoint[]): boolean => {
        const s = on.begin(st);
        if (typeof s === "string") return false;
        s.add(pts);
        s.end();
        if (on === p) made.push(s);
        return true;
      };
      try {
        for (const pts of before) if (!paintOn(p, style, pts as unknown as StrokePoint[])) return null;
        // (the copy made as the app makes it, before the stroke: then the stroke on it and in full)
        const copy = p.previewCopy(k);
        try {
          const pts = points as unknown as StrokePoint[], cc = copy.canvases.get(p.active);
          if (!cc || !paintOn(copy, previewStyle(style, k), scaledPts(pts, k)) || !paintOn(p, style, pts)) return null;
          const w = copy.width, h = copy.height, small = makeCanvas(w, h), sx = small.getContext("2d")!;
          sx.imageSmoothingQuality = "high";
          sx.drawImage(c, 0, 0, w, h);
          const a = ctxOf(cc).getImageData(0, 0, w, h).data, f = sx.getImageData(0, 0, w, h).data;
          let sum = 0, n = 0;
          for (let i = 0; i < a.length; i += 4) {
            if (!a[i + 3] && !f[i + 3]) continue;
            for (let j = 0; j < 4; j++) sum += Math.abs(a[i + j]! - f[i + j]!);
            n += 4;
          }
          return { diff: n ? sum / n : 0, preview: cc.toDataURL("image/png"), full: small.toDataURL("image/png") };
        } finally {
          copy.dispose();
        }
      } finally {
        for (const s of made.reverse()) s.cancel();
      }
    },
    pixel(x, y, layer) {
      const p = painting, c = layer ? (p?.canvases.get(layer) ?? p?.images.get(layer)) : p?.comp;
      if (!p || !c || x < 0 || y < 0 || x >= p.width || y >= p.height) return null;
      const t = makeCanvas(1, 1), tx = t.getContext("2d", { willReadFrequently: true })!;
      tx.drawImage(c, Math.floor(x), Math.floor(y), 1, 1, 0, 0, 1, 1);
      return [...tx.getImageData(0, 0, 1, 1).data];
    },
    selected() {
      const p = painting;
      if (!p) return 0;
      const a = p.selectionAlpha();
      if (!a) return 1;
      let sum = 0;
      for (let i = 0; i < a.length; i++) sum += a[i]!;
      return sum / (a.length * 255);
    },
    filmOptions(o) {
      prefs.film = cleanFilmPrefs({ ...prefs.film, ...o });
      keep();
      return { ...prefs.film };
    },
    compositionPictures() {
      const p = painting;
      if (!p) return null;
      // (each ticked one applied for a moment, its picture taken, then the layers back as they were)
      const was = storeComposition(p, "", () => false), out: Array<{ name: string; canvas: Canvas }> = [];
      for (const c of p.compositions.filter((x) => x.export)) {
        applyVisibility(p, c);
        p.recompose(null);
        const pic = makeCanvas(p.width, p.height);
        ctxOf(pic).drawImage(p.comp, 0, 0);
        out.push({ name: c.name, canvas: pic });
      }
      applyVisibility(p, was);
      p.recompose(null);
      return out;
    },
    state() {
      const p = painting;
      return {
        open: !!p,
        name,
        docs: docs.map((d) => d.name),
        unsaved,
        localPies,
        width: p?.width ?? 0,
        height: p?.height ?? 0,
        layers: p?.all().map((n) => ({ id: n.id, name: n.name, kind: n.kind, visible: n.visible, locked: n.locked, alphaLock: n.alphaLock, opacity: n.opacity, blend: n.blend, inherit: !!n.inherit, label: n.label ?? 0, ...(hasEffects(n.style) ? { styled: true } : {}), ...(n.fill ? { fill: n.fill } : {}), ...(n.gen ? { gen: n.gen } : {}), ...(n.source ? { source: n.source } : {}), ...(n.file ? { file: n.file } : {}), ...(n.info ? { info: n.info } : {}), ...(n.passThrough ? { passThrough: true } : {}), ...(n.kind === "vector" ? { items: (JSON.parse(n.vector ?? "[]") as unknown[]).length, editing: n.id === vectorEd?.id } : {}), ...(n.masks?.length ? { masks: n.masks.map((m) => ({ id: m.id, name: m.name, mask: m.mask, visible: m.visible })) } : {}), parent: p.find(n.id)?.parent?.id ?? null })) ?? [],
        picked: layersPanel.picked(),
        isolated: !!isolated,
        active: p?.active ?? "",
        selection: !!p?.selection,
        undo: p?.canUndo ?? null,
        redo: p?.canRedo ?? null,
        strokes: p?.strokes ?? 0,
        previews: previewsMade,
        toolPreviews: toolShown,
        pendingDraw: p?.pendingBox ?? null,
        previewCopies: copiesMade,
        previewLate,
        previewScale: pv?.k ?? 0,
        previewReady: !!pv?.ready,
        dabHelpers: dabHelpers(),
        lift,
        brush: prefs.brush,
        brushes: allBrushes().map((x) => ({ id: x.id, name: x.name, tags: [...x.tags], ...(x.from || x.stub ? { read: !x.stub, picture: !!x.icon } : {}) })),
        brushView: prefs.brushView,
        brushThumb: prefs.brushThumb,
        layersView: prefs.layers,
        smoothing: prefs.smoothing,
        view: !gl ? "2d" : "graphics card",
        under: { ready: !!p?.underReady, used: p?.underUsed ?? 0, inner: p?.innerUsed ?? 0, maskedMade: p?.maskedMade ?? 0, made: p?.underMade ?? 0, sheetsOut: p?.sheetsOut ?? 0, sheetsMost: p?.sheetsMost ?? 0, drawn: p?.drawn ?? null, picsUsed: p?.picsUsed ?? 0, keptAsShown: p?.keptAsShown ?? 0, smallMade: p?.smallMade ?? 0, wide: p?.wideUsed ?? 0 },
        memory: p?.memoryParts() ?? null,
        selectAction: prefs.selectAction,
        crop: { have: cropHave, rect: cropBox.rect, options: prefs.crop },
        brushEdited: edited.has(prefs.brush),
        transform: tf ? { bounds: tf.bounds, args: tf.args, persp: tf.persp, options: prefs.transformTool, ...(warping() ? { warp: warpOf(tf) } : {}), ...(liquifying() ? { liquifyMoved: liquifyMoved(liqOf(tf)) } : {}), ...(meshing() ? { mesh: meshOf(tf) } : {}) } : null,
        dyna: prefs.dyna,
        bezier: figure?.kind === "bezier" ? figure.nodes.map((n) => n.p) : null,
        colorize: ((): Record<string, unknown> | null => {
          const f = painting?.find(painting.active), cz = f?.node.colorize;
          return cz ? { ...cz, needsUpdate: ops.colorizeNeedsUpdate(painting!, f.node.id), coloring: !!painting!.colorizing.get(f.node.id)?.coloring } : null;
        })(),
        magnetic: { ...prefs.magnetic, anchors: mag?.anchors ?? [], complete: mag?.complete ?? false, points: mag ? magPoints().length : 0 },
        compositions: painting ? painting.compositions.map((c) => ({ ...c })) : [],
        snapshots: painting ? snapshotsOf(painting).list.map((x) => x.name) : [],
        mixer: mixesOf(prefs.mixer, prefs.colour),
        artistic: { ...prefs.artistic, second: prefs.second, ...artisticPanel.picked() },
        gamut: { ...prefs.gamut, loaded: gamutMask?.title ?? null, masks: gamutPanel.items().map((x) => x.file) },
        tasks: { recording: tasks.on, list: tasks.list.map((x) => x.a), sets: prefs.taskSets.map((s) => s.name) },
        vector: vectorEd?.ed.info?.() ?? null,
        histogram: histogram.peaks(),
        channels: [...channelsOf(p ?? null)],
        grid: painting ? { ...painting.grid, look: prefs.gridLook } : null,
        guides: painting ? { ...painting.guides, look: prefs.guidesLook } : null,
        mirror: { ...mirrorCfg, at: painting ? mirrorAxes.at(painting) : null },
        wrap: { ...wrap },
        canvasOnly: canvasOnly.on,
        info: p ? { ...p.info } : null,
        dockersShown,
        snap: { ...prefs.snap },
        rulers: { ...prefs.rulers },
        references: painting ? { list: painting.refImages.map((r) => ({ ...r, m: [...r.m] })), picked: [...refTool.picked()], selT: [...refTool.selT()], pictures: [...painting.refPictures.keys()].filter((k) => painting!.refImages.some((r) => r.key === k)), view: assistView.references } : null,
        assistants: painting ? { ...writeAssistants(painting.assists, painting.assistShared), colour: painting.assistColour, selected: assistTool.selected(), making: assistTool.making, type: prefs.assistTool.type, local: prefs.assistTool.local, view: { ...assistView }, buttons: { ...assistButtons }, snap: { brush: { ...assistSnap.brush }, multibrush: { ...assistSnap.multibrush } } } : null,
        multibrush: { ...prefs.multibrush, origin: multiOrigin(), subs: multi.subs, picking: multi.picking, adding: multi.adding },
        measure: mline ? { start: mline.start, end: mline.end, base: mline.base, ...measured() } : null,
        brushTip: brush().tip,
        hud: hudShown(settingsOf(brush()).engine, prefs.hud).map((h) => h.id),
        brushSensors: Object.fromEntries(Object.entries(brush().options).map(([k, v]) => [k, v.sensors.map((x) => x.id)])),
        brushSmudge: brush().smudge ?? null,
        palette: palDoc ? { name: palDoc.name, file: palFile, modified: palModified.has(palFile), locked: palLocked.has(palFile), columns: palDoc.columns, groups: palDoc.groups.map((g) => g.name), swatches: swatchesOf(palDoc).map(({ group, col, row, s }) => ({ group, col, row, hex: s.hex, name: s.name })), selected: palSel } : null,
        brushTag: prefs.tag,
        size: sizeOf(brush()),
        opacity: opacityOf(brush()),
        colour: prefs.colour,
        eraser,
        tool,
        pose: { ...pose },
        recording: recorder.on,
        frames: recorder.count,
        film: { ...prefs.film, resolution: prefs.recRes, quality: prefs.recQuality },
        checkpoints: p ? (p.checkpoints.get(p.active) ?? []).map((c) => ({ id: c.id, name: c.name })) : [],
        kept: p?.kept ?? 0,
        drawn: { ...drawn },
        quick: { showing: quick.showing(), ...quick.state() },
      };
    },
  };
  return self;
}
