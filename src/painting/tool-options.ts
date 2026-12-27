import type { PaintingAction } from "./actions";
import type { SelectMode } from "./engine";
import type { MultiOptions, MultiType } from "./hands";
import type { DynaOptions } from "./dyna";
import type { MagneticOptions } from "./magnetic";
import { DEFAULT_SMOOTHING, type SmoothingOptions } from "./smoothing";
import { encloseSections, fillSections, selectSections, SELECT_TOOLS, type EncloseOptions, type FillOptions, type SelectTool, type SelectToolOptions } from "./fill-options";
import { TARGETS_WITH_COLOUR } from "./enclose";
import type { SmartPatchOptions } from "./inpaint";
import type { ColorizeMeta } from "./colorize";
import type { BlendMode } from "./engine";
import { GRADIENT_ROWS, type GradientOptions } from "./gradient-options";
import { shapeSections, SHAPE_TOOLS, SIZE_KEYS, type ShapeOptions, type ShapeTool } from "./shape-options";
import { CROP_ROWS, type CropOptions, type IRect } from "./crop";
import { ASSISTANT_KINDS, EDITOR_BUTTONS, LOCAL_KINDS, type AssistantKind, type AssistShared, type EditorButton } from "./assistants";

/**
 * The Tool Options panel: the options of the tool in use, as the original shows them, in the app's own rows of settings. The freehand
 * brush: its smoothing (None, Basic, Weighted, Stabilizer, Pixel) and each kind's own settings. The selection tools: what a new selection
 * does to the one there (replace, add, subtract, intersect, symmetric difference; Shift and Alt still change it for one drag), and their
 * adjustments; the colour selections and the Fill tool: the original's sections. The shape tools: what fills and outlines a shape, a rectangle's or ellipse's fixed sizes; the Line tool: its sensors, preview and guideline; the Gradient tool: its shape, repeat, anti-alias threshold, reverse and dither; the Zoom tool: in or out; the Crop tool: its rectangle (with its locks), Center, Grow, what it applies to and its decoration. The other tools have none.
 */

/** A row of settings as the app's rows draw them (a range, a tick, a choice), and their groups. */
export type PaintSetting = { readonly k: string; readonly label: string; readonly tip?: string; readonly when?: readonly string[]; /** The group title it is shown under (a filter's rows, as the original groups them). */ readonly section?: string } & (
  | { readonly t: "range"; readonly min: number; readonly max: number; readonly step: number; readonly def: number; readonly usual: readonly [number, number]; readonly exp?: number; /** A number alone, no slider (a size in pixels, a resolution). */ readonly field?: true; /** A switch at the end of its row (another setting's on or off: an icon button held down while on). */ readonly switch?: { readonly k: string; readonly label: string; readonly icon: string } }
  | { readonly t: "choice"; readonly opts: readonly (readonly [string, string, string?])[]; readonly def: string; readonly dropdown?: true }
  | { readonly t: "toggle"; readonly def: boolean }
  | { readonly t: "colour"; readonly def: string }
  | { readonly t: "text"; readonly def: string; readonly max?: number }
);
export interface PaintSection {
  readonly title: string;
  readonly items: readonly PaintSetting[];
}
/** The app's rows of settings in `el`: what they show, what a change or a reset does, and what goes beside a name. */
export interface SettingRowsOptions {
  sections(): readonly PaintSection[];
  get(k: string): number | string | boolean;
  set(k: string, v: number | string | boolean): void;
  reset(keys: readonly PaintSetting[]): void;
  extra?(s: PaintSetting): string;
  /** After a row is made (to turn a control off). */
  bound?(r: HTMLElement, s: PaintSetting): void;
  namesOver?: boolean;
  noHeads?: boolean;
}

/** One chip of the options bar: a section of the tool's options, its name, an icon, what it is set to. */
/** A group's chip in the options bar: a short name (the popover keeps the group's full one) and its icon, as the canvas view's chips. */
const CHIP_NAMES: Readonly<Record<string, readonly [string, string]>> = {
  Adjustments: ["Adjust", "slidersHorizontal"],
  "Control Widget Options": ["Widget", "settings"],
  "Drag-fill mode": ["Drag fill", "move"],
  "Enclosing method": ["Method", "encloseFill"],
  "Fill extent": ["Extent", "maximize"],
  "Fill mode": ["Mode", "paintBucket"],
  "Fill source": ["Source", "palette"],
  "Geometry options": ["Geometry", "shapes"],
  "Path options": ["Path", "pathTool"],
  "Selection extent": ["Extent", "maximize"],
  "Colour similarity": ["Similarity", "droplets"],
  "Target regions": ["Regions", "target"],
  "Free Transform": ["Transform", ""],
  Reference: ["Reference", "layers"],
  Line: ["Line", "lineShape"],
  Pencil: ["Pencil", "pencil"],
  Size: ["Size", "rulerDimension"],
};
export interface OptionChip { id: string; label: string; icon: string; value: string; title: string; /** Buttons shown at once instead of a chip that opens rows (the tool's own buttons). */ parts?: readonly { html: string; label: string; title: string; popup: boolean; pressed: string | null; disabled?: boolean }[] }
/** The app's value chips (the canvas view's Properties bar): drawn in a bar, each opening its own popover. */
export interface OptionChips {
  /** A bar of chips made as the canvas view's own (its look, its groups' names), put where it is wanted; `sync` shows these chips in it. */
  bar(label: string): { el: HTMLElement; sync(chips: readonly OptionChip[]): void };
  open(anchor: HTMLElement, label: string, content: (pop: HTMLElement) => void, onClose: () => void): void;
  /** The chips were drawn again: an open popover follows its chip (this one), or closes (null). */
  follow(chip: HTMLElement | null): void;
}

export interface ToolOptionsCtx {
  el: HTMLElement;
  /** The options bar over the painting (as the canvas view's): each section of the tool's options a chip, shown whenever it is on. */
  bar?: { el: HTMLElement; sync(chips: readonly OptionChip[]): void; on(): boolean; chips: OptionChips };
  /** The tool's own buttons (the Tool Options panel's action bar: Apply, Crop, add a reference image, ...), shown in the options bar too. */
  actions?: HTMLElement;
  /** The tool in use, its name and its icon's name. */
  tool(): { id: string; name: string; icon: string };
  /** A vector layer is edited: its tools are the app's own, with their options in its own bar. */
  vector(): boolean;
  smoothing(): SmoothingOptions;
  selectAction(): SelectMode;
  /** The Fill tool's options, and a selection tool's own. */
  fill(): FillOptions;
  enclose(): EncloseOptions;
  smartPatch(): SmartPatchOptions;
  /** The active colorize mask's options (null: no colorize mask is active), and the foreground colour. */
  colorize(): { meta: ColorizeMeta | null; colour: string };
  selectOptions(t: SelectTool): SelectToolOptions;
  /** A shape tool's options (and the rectangle and ellipse selections' sizes). */
  shapeOptions(t: ShapeTool): ShapeOptions;
  /** The Gradient tool's options. */
  gradient(): GradientOptions;
  /** The Zoom tool's mode: in or out. */
  zoomMode(): "in" | "out";
  /** The Magnetic Selection tool's options. */
  magnetic(): MagneticOptions;
  /** The Dynamic Brush tool's options. */
  dyna(): DynaOptions;
  /** The Color Sampler's options. */
  /** The Multibrush tool's options. */
  multibrush(): MultiOptions;
  /** The Measure tool's line: its length (painting px) and its angle from the base line; the unit chosen and the painting's ppi. */
  measure(): { distance: number; angle: number; unit: MeasureUnit; ppi: number };
  /** The Crop tool's options, its rectangle and locks, and whether what it applies to cannot be chosen (the image only). */
  crop(): { options: CropOptions; rect: IRect; ratio: number; locks: { width: boolean; height: boolean; ratio: boolean }; typeOff: boolean };
  /** The Assistant tool's: the kind a click adds, Limit assistant to area, the assistants' colour (#rrggbbaa), the assistant picked
   *  (its kind and values), the editors' buttons shown. */
  assistant(): { type: AssistantKind; local: boolean; colour: string; picked: { kind: AssistantKind; sh: AssistShared } | null; buttons: Readonly<Record<EditorButton, boolean>> };
  /** The Reference Images tool's: the picked images' values (null: none picked), each value or null where they differ, and whether
   *  every one picked came from a library item (only then can it be linked). */
  references(): { opacity: number | null; saturation: number | null; keepAspect: boolean | null; link: boolean; linkable: boolean } | null;
  /** The Freehand Brush's or the Multibrush's Snap to Assistants. */
  assistSnap(): { on: boolean; magnetism: number; singleLine: boolean; eraser: boolean };
  /** The Transform tool's values as its fields show them (null: no box yet), and its switches. */
  transform(): { values: Record<string, number> | null; keepAspect: boolean; aroundPivot: boolean; pivot: number; mode: TransformMode; warp: { warpType: string; alpha: number; density: number; custom: boolean; granularity: number; previewGranularity: number }; cage: { ready: boolean; editing: boolean }; liquify: LiquifyOptions & { mode: string }; mesh: MeshValues };
  blendNames: Readonly<Record<BlendMode, string>>;
  labelColours: readonly string[];
  /** The app's colour popover, for the boundary colour. */
  chooseColour(anchor: HTMLElement, name: string, value: string, pick: (hex: string) => void): void;
  run(action: PaintingAction, options?: Record<string, unknown>): void;
  icon(name: string): string;
  rows(el: HTMLElement, o: SettingRowsOptions): { build(): void; sync(): void };
}

/** The Transform tool's modes, as the original's buttons (the others come later). */
export const TRANSFORM_MODES = ["free", "perspective", "warp", "cage", "liquify", "mesh"] as const;
/** The Mesh mode's values, by their rows' keys: its size in patches and how its handles move. */
export type MeshValues = { meshColumns: number; meshRows: number; meshShowHandles: boolean; meshSymmetrical: boolean; meshScaleHandles: boolean };
/** The Liquify brush's settings, kept for each of its modes, as the original's. */
export type LiquifyOptions = { size: number; amount: number; spacing: number; flow: number; sizePressure: boolean; amountPressure: boolean; reverse: boolean; wash: boolean };
export const LIQUIFY_DEFAULTS: LiquifyOptions = { size: 60, amount: 0.05, spacing: 0.2, flow: 0.2, sizePressure: false, amountPressure: false, reverse: false, wash: false };
/** Liquify settings from saved data: each one checked, the original's default where it is missing or wrong. */
export function cleanLiquify(v: unknown): LiquifyOptions {
  const o = (v && typeof v === "object" ? v : {}) as Record<string, unknown>, d = LIQUIFY_DEFAULTS;
  const n = (k: keyof LiquifyOptions, lo: number, hi: number): number => (typeof o[k] === "number" && Number.isFinite(o[k]) ? Math.min(hi, Math.max(lo, o[k] as number)) : (d[k] as number));
  const b = (k: keyof LiquifyOptions): boolean => (typeof o[k] === "boolean" ? (o[k] as boolean) : (d[k] as boolean));
  return { size: n("size", 5, 1000), amount: n("amount", 0, 5), spacing: n("spacing", 0, 3), flow: n("flow", 0, 1), sizePressure: b("sizePressure"), amountPressure: b("amountPressure"), reverse: b("reverse"), wash: b("wash") };
}
/** The Cage mode's grid steps, px (the original's granularity). */
export const GRANULARITIES: readonly number[] = [4, 8, 16, 32];
export const WARP_TYPES = ["affine", "rigid", "similitude"] as const;
export type TransformMode = (typeof TRANSFORM_MODES)[number];
const MODE_ROW: PaintSetting = { k: "mode", t: "choice", label: "Mode", def: "free", opts: [["free", "Free"], ["perspective", "Perspective"], ["warp", "Warp"], ["cage", "Cage"], ["liquify", "Liquify"], ["mesh", "Mesh"]], dropdown: true, tip: "How the box changes the paint" };
/** The Mesh mode's rows, as the original's: its size, and whether handles show, turn together and scale with their node. */
const MESH_ROWS: readonly PaintSetting[] = [
  { k: "meshColumns", t: "range", label: "Columns", min: 1, max: 999, step: 1, def: 1, usual: [1, 20], tip: "Patches across" },
  { k: "meshRows", t: "range", label: "Rows", min: 1, max: 999, step: 1, def: 1, usual: [1, 20], tip: "Patches down" },
  { k: "meshShowHandles", t: "toggle", label: "Show handles", def: true },
  { k: "meshSymmetrical", t: "toggle", label: "Lock handles symmetrically", def: true, tip: "A handle turns its opposite with it (Shift swaps)" },
  { k: "meshScaleHandles", t: "toggle", label: "Scale handles proportionally", def: false, tip: "A moved node scales its curves' handles" },
];
const BRUSHING = ["liquifyMode", "move", "rotate", "scale", "offset"];
/** The Liquify mode's rows, as the original's: what the brush does, its size, amount and spacing, and how it builds up. */
const LIQUIFY_ROWS: readonly PaintSetting[] = [
  { k: "liquifyMode", t: "choice", label: "Brush mode", def: "move", dropdown: true, opts: [["move", "Move"], ["rotate", "Rotate"], ["scale", "Scale"], ["offset", "Offset"], ["undo", "Undo"]] },
  { k: "size", t: "range", label: "Size", min: 5, max: 1000, step: 1, def: 60, usual: [5, 300], exp: 3, tip: "Size of the deformation brush" },
  { k: "sizePressure", t: "toggle", label: "Size pressure", def: false, tip: "Scale Size by stylus pressure" },
  { k: "amount", t: "range", label: "Amount", min: 0, max: 5, step: 0.01, def: 0.05, usual: [0, 1], tip: "Amount of the deformation you get" },
  { k: "amountPressure", t: "toggle", label: "Amount pressure", def: false, tip: "Scale Amount by stylus pressure" },
  { k: "buildUp", t: "choice", label: "Build mode", def: "build", opts: [["build", "Build Up"], ["wash", "Wash"]], when: BRUSHING },
  { k: "flow", t: "range", label: "Flow", min: 0, max: 1, step: 0.01, def: 0.2, usual: [0, 1], when: ["buildUp", "wash"], tip: "Wash: how fast the deformation limit is reached" },
  { k: "reverse", t: "toggle", label: "Reverse", def: false, when: BRUSHING, tip: "Reverse direction of the current deformation tool" },
  { k: "spacing", t: "range", label: "Spacing", min: 0, max: 3, step: 0.01, def: 0.2, usual: [0, 1], exp: 3, tip: "Space between two applications of the deformation" },
];
const GRAIN_OPTS = GRANULARITIES.map((g) => [String(g), String(g)] as const);
/** The Cage mode's rows, as the original's: placing the cage or bending with it (once it has three points), and its grid steps. */
const CAGE_ROWS: readonly PaintSetting[] = [
  { k: "cageEdit", t: "choice", label: "Cage", def: "edit", dropdown: true, opts: [["edit", "Add/Edit Anchor Points"], ["deform", "Deform Selection"]], when: ["cageReady", "yes"], tip: "Switch between editing and deforming cage" },
  { k: "previewGranularity", t: "choice", label: "Preview granularity", def: "16", dropdown: true, opts: GRAIN_OPTS, tip: "Grid step while dragging, px" },
  { k: "granularity", t: "choice", label: "Real granularity", def: "8", dropdown: true, opts: GRAIN_OPTS, tip: "Grid step when kept, px" },
];
/** The Warp mode's rows, as the original's: how the points pull, how strongly, and a grid of points or points placed by hand. */
const WARP_ROWS: readonly PaintSetting[] = [
  { k: "warpType", t: "choice", label: "Warp type", def: "rigid", dropdown: true, opts: [["affine", "Default (Affine)"], ["rigid", "Strong (Rigid)"], ["similitude", "Strongest (Similitude)"]] },
  { k: "alpha", t: "range", label: "Anchor Strength", min: 0, max: 10, step: 0.1, def: 1, usual: [0, 10] },
  { k: "custom", t: "choice", label: "Anchor Points", def: "grid", opts: [["grid", "Subdivide"], ["draw", "Draw"]], tip: "A grid of points, or points placed by clicking" },
  { k: "density", t: "range", label: "Subdivide", min: 2, max: 30, step: 1, def: 3, usual: [2, 30], when: ["custom", "grid"] },
];
/** The Transform tool's free transform fields, as the original's (its rotation about X and Y, a perspective, is not here). */
const PIVOT_NAMES: ReadonlyArray<readonly [string, string]> = [["8", "Centre"], ["0", "Right"], ["1", "Top right"], ["2", "Top"], ["3", "Top left"], ["4", "Left"], ["5", "Bottom left"], ["6", "Bottom"], ["7", "Bottom right"], ["-1", "Elsewhere"]];
const TRANSFORM_ROWS: readonly PaintSetting[] = [
  { k: "aroundPivot", t: "toggle", label: "Around pivot", def: false, tip: "Transform around pivot point (Alt)" },
  { k: "pivot", t: "choice", label: "Pivot point", def: "8", opts: PIVOT_NAMES },
  { k: "x", t: "range", label: "Position X", min: -10000, max: 10000, step: 1, def: 0, usual: [0, 4000], tip: "Horizontal Translation", exp: 3 },
  { k: "y", t: "range", label: "Position Y", min: -10000, max: 10000, step: 1, def: 0, usual: [0, 4000], tip: "Vertical Translation", exp: 3 },
  { k: "rotationX", t: "range", label: "Rotation X", min: 0, max: 360, step: 0.01, def: 0, usual: [0, 360], tip: "Rotate around X-Axis (Ctrl and a drag)" },
  { k: "rotationY", t: "range", label: "Rotation Y", min: 0, max: 360, step: 0.01, def: 0, usual: [0, 360], tip: "Rotate around Y-Axis (Ctrl and a drag)" },
  { k: "rotation", t: "range", label: "Rotation", min: 0, max: 360, step: 0.01, def: 0, usual: [0, 360], tip: "Rotate around Z-Axis" },
  { k: "camera", t: "range", label: "Camera height", min: 1, max: 20000, step: 1, def: 1024, usual: [100, 4000], exp: 3, tip: "Z-coordinate of the camera position over the scene" },
  { k: "width", t: "range", label: "Width", min: -10000, max: 10000, step: 1, def: 100, usual: [1, 400], tip: "Horizontal Scale", exp: 3 },
  { k: "height", t: "range", label: "Height", min: -10000, max: 10000, step: 1, def: 100, usual: [1, 400], tip: "Vertical Scale", exp: 3 },
  { k: "keepAspect", t: "toggle", label: "Keep Aspect Ratio", def: false, tip: "Keep Aspect Ratio" },
  { k: "shearX", t: "range", label: "Shear X", min: -500, max: 500, step: 0.01, def: 0, usual: [-100, 100], tip: "Horizontal Shear" },
  { k: "shearY", t: "range", label: "Shear Y", min: -500, max: 500, step: 0.01, def: 0, usual: [-100, 100], tip: "Vertical Shear" },
];
const MULTI_TYPES: ReadonlyArray<readonly [MultiType, string]> = [["symmetry", "Symmetry"], ["mirror", "Mirror"], ["translate", "Translate"], ["snowflake", "Snowflake"], ["copy", "Copy Translate"], ["intervals", "Copy Translate at Intervals"]];
/** The Multibrush tool's rows, as the original's (each shown for the types it is for). */
const MULTI_ROWS: readonly PaintSetting[] = [
  { k: "multiType", t: "choice", label: "Type", opts: MULTI_TYPES, def: "symmetry", dropdown: true },
  { k: "showOrigin", t: "toggle", label: "Show Origin", def: false },
  { k: "angle", t: "range", label: "Rotation", min: 0, max: 90, step: 0.1, def: 0, usual: [0, 90], when: ["multiType", "symmetry", "mirror", "translate", "snowflake", "copy"] },
  { k: "count", t: "range", label: "Brushes", min: 1, max: 50, step: 1, def: 4, usual: [1, 50], when: ["multiType", "symmetry", "translate", "snowflake"] },
  { k: "horizontal", t: "toggle", label: "Horizontal", def: false, when: ["multiType", "mirror"] },
  { k: "vertical", t: "toggle", label: "Vertical", def: false, when: ["multiType", "mirror"] },
  { k: "radius", t: "range", label: "Radius", min: 0, max: 200, step: 1, def: 0, usual: [0, 200], when: ["multiType", "translate"] },
  { k: "intervalX", t: "range", label: "Interval X", min: 0, max: 2000, step: 1, def: 0, usual: [0, 2000], when: ["multiType", "intervals"] },
  { k: "intervalY", t: "range", label: "Interval Y", min: 0, max: 2000, step: 1, def: 0, usual: [0, 2000], when: ["multiType", "intervals"] },
];
/** The Magnetic Selection tool's path rows, as the original's. */
const MAGNETIC_ROWS: readonly PaintSetting[] = [
  { k: "filterRadius", t: "range", label: "Filter Radius", min: 2.5, max: 100, step: 0.01, def: 3, usual: [2.5, 100], tip: "Radius of the filter for detecting edges" },
  { k: "threshold", t: "range", label: "Threshold", min: 1, max: 255, step: 1, def: 100, usual: [1, 255], tip: "Minimum intensity of the edges" },
  { k: "searchRadius", t: "range", label: "Search Radius", min: 20, max: 200, step: 1, def: 30, usual: [20, 200], tip: "Extra area to be searched" },
  { k: "anchorGap", t: "range", label: "Anchor Gap", min: 20, max: 200, step: 1, def: 20, usual: [20, 200], tip: "Gap between 2 anchors in interactive mode" },
];
const MAGNETIC_KEYS = new Set(MAGNETIC_ROWS.map((r) => r.k));
/** The Dynamic Brush tool's rows, as the original's. */
/** The Smart Patch tool's, as the original's: Accuracy from low (fast) to high (slow), and the patches' radius. */
const SMART_PATCH_ROWS: readonly PaintSetting[] = [
  { k: "accuracy", t: "range", label: "Accuracy", min: 0, max: 99, step: 1, def: 50, usual: [0, 99], tip: "Low is fast, high is slow" },
  { k: "patchRadius", t: "range", label: "Patch Radius", min: 2, max: 8, step: 1, def: 4, usual: [2, 8] },
];
/** The Colorize mask tool's, as the original's (its Update is at the bottom, its key strokes after these). */
const COLORIZE_ROWS: readonly PaintSetting[] = [
  { k: "edit", t: "toggle", label: "Edit key strokes", def: true },
  { k: "showColoring", t: "toggle", label: "Show output", def: true },
  { k: "limit", t: "toggle", label: "Limit to layer bounds", def: false },
  { k: "edgeSize", t: "range", label: "Edge detection", min: 0, max: 100, step: 1, def: 4, usual: [0, 100], exp: 2, tip: "Activate for images with vast solid areas: the thinnest lines' width" },
  { k: "gapClose", t: "range", label: "Gap close hint", min: 0, max: 1000, step: 1, def: 30, usual: [0, 1000], exp: 3, tip: "Closes contours with gaps smaller than this" },
  { k: "cleanUp", t: "range", label: "Clean up", min: 0, max: 100, step: 1, def: 70, usual: [0, 100], tip: "Removes key strokes outside closed contours" },
];
/** Snap to Assistants under the brush's smoothing, as the original's: its other rows only while it is on. */
const SNAP_ROWS: readonly PaintSetting[] = [
  { k: "assistSnap", t: "toggle", label: "Snap to Assistants", def: false, tip: "You need to add Assistants before this tool will work." },
  { k: "magnetism", t: "range", label: "Magnetism", min: 0, max: 1000, step: 1, def: 1000, usual: [0, 1000], tip: "Assistant Magnetism", when: ["assistSnap", "true"] },
  { k: "singleLine", t: "toggle", label: "Snap to Single Line", def: true, tip: "Snap to one assistant line only", when: ["assistSnap", "true"] },
  { k: "snapEraser", t: "toggle", label: "Snap Eraser", def: false, tip: "Enable snapping when using erasers", when: ["assistSnap", "true"] },
];
const SNAP_KEYS: Readonly<Record<string, string>> = { assistSnap: "on", magnetism: "magnetism", singleLine: "singleLine", snapEraser: "eraser" };
/** The Assistant tool's rows, as the original's: the kind a click adds; the picked assistant's own values (a vanishing point's density, a
 *  ruler's marks and fixed length); the assistants' colour, the picked one's own; the editors' buttons. */
function assistantSections(a: ReturnType<ToolOptionsCtx["assistant"]>): PaintSection[] {
  const rows: PaintSetting[] = [{ k: "type", t: "choice", label: "Add", opts: ASSISTANT_KINDS, def: ASSISTANT_KINDS[0]![0], dropdown: true }];
  if ((LOCAL_KINDS as readonly string[]).includes(a.type)) rows.push({ k: "local", t: "toggle", label: "Limit assistant to area", def: false, tip: "Two more points describe the area it works in" });
  const k = a.picked?.kind;
  if (k === "vanishingPoint") rows.push({ k: "density", t: "range", label: "Density", min: 1, max: 180, step: 1, def: 15, usual: [1, 180] });
  if (k === "twoPoint")
    rows.push(
      { k: "gridDensity", t: "range", label: "Density", min: 0.1, max: 4, step: 0.1, def: 1, usual: [0.1, 4] },
      { k: "vertical", t: "toggle", label: "Enable vertical ruler", def: true, tip: "Assistance for lines up and down, across the horizon" },
    );
  // (a perspective's grid lines each way: it keeps at least one)
  if (k === "perspective") rows.push({ k: "subdivisions", t: "range", label: "Subdivisions", min: 1, max: 100, step: 1, def: 8, usual: [1, 20] });
  if (k === "ruler" || k === "infiniteRuler") {
    rows.push(
      { k: "subdivisions", t: "range", label: "Subdivisions", min: 0, max: 100, step: 1, def: 0, usual: [0, 20] },
      { k: "minorSubdivisions", t: "range", label: "Minor Subdivisions", min: 1, max: 5, step: 1, def: 1, usual: [1, 5] },
      { k: "fixed", t: "toggle", label: "Fixed Length", def: false },
    );
    if (a.picked!.sh.fixed) rows.push({ k: "fixedLength", t: "range", label: "Length", min: 0, max: 10000, step: 0.01, def: 0, usual: [0, 4000], exp: 3 });
  }
  rows.push({ k: "opacity", t: "range", label: "Global colour", min: 0, max: 100, step: 1, def: 100, usual: [0, 100] });
  if (a.picked) {
    rows.push({ k: "custom", t: "toggle", label: "Custom colour", def: false });
    if (a.picked.sh.custom) rows.push({ k: "customOpacity", t: "range", label: "Custom opacity", min: 0, max: 100, step: 1, def: 100, usual: [0, 100] });
  }
  return [
    { title: "Assistant", items: rows },
    { title: "Control Widget Options", items: EDITOR_BUTTONS.map(([b, label]) => ({ k: `show:${b}`, t: "toggle", label, def: true }) as PaintSetting) },
  ];
}
/** The Reference Images tool's rows for the picked images, as the original's (Link to Image only for images from the library). */
const REF_ROWS = (linkable: boolean): PaintSetting[] => [
  { k: "opacity", t: "range", label: "Opacity", min: 0, max: 100, step: 1, def: 100, usual: [0, 100] },
  { k: "saturation", t: "range", label: "Saturation", min: 0, max: 100, step: 1, def: 100, usual: [0, 100] },
  { k: "keepAspect", t: "toggle", label: "Keep aspect ratio", def: true },
  { k: "location", t: "choice", label: "Save Location", opts: linkable ? [["embed", "Embed in File"], ["link", "Link to Image"]] : [["embed", "Embed in File"]], def: "embed", dropdown: true },
];
/** The Measure tool's units, as the original's list (in its order) and names. */
export const MEASURE_UNITS = [["mm", "Millimeters (mm)"], ["cm", "Centimeters (cm)"], ["dm", "Decimeters (dm)"], ["in", "Inches (in)"], ["pi", "Pica (pi)"], ["cc", "Cicero (cc)"], ["pt", "Points (pt)"], ["px", "Pixels (px)"]] as const;
export type MeasureUnit = (typeof MEASURE_UNITS)[number][0];
/** One point in each unit, the original's factors. */
const PER_POINT: Readonly<Record<Exclude<MeasureUnit, "px">, number>> = { mm: 0.352777167, cm: 0.0352777167, dm: 0.00352777167, in: 0.01388888888889, pi: 0.083333333, cc: 0.077880997, pt: 1 };
/** A length of `px` pixels in a unit, at the painting's resolution (pixels an inch; a point is 1/72 inch). */
export const lengthIn = (px: number, unit: MeasureUnit, ppi: number): number => (unit === "px" ? px : (px / (ppi / 72)) * PER_POINT[unit]);

/** The Color Sampler's options, as the original's: where it samples, the area mixed, how much of the sample is taken, and where it goes. */
export interface SamplerOptions {
  from: "merged" | "layer";
  radius: number;
  blend: number;
  update: boolean;
  palette: boolean;
}
export const SAMPLER_DEFAULTS: SamplerOptions = { from: "merged", radius: 1, blend: 100, update: true, palette: false };
export function cleanSampler(v: unknown): SamplerOptions {
  const o = (v && typeof v === "object" ? v : {}) as Partial<Record<keyof SamplerOptions, unknown>>, n = (x: unknown, lo: number, hi: number, d: number): number => (typeof x === "number" && Number.isFinite(x) ? Math.max(lo, Math.min(hi, Math.round(x))) : d);
  return { from: o.from === "layer" ? "layer" : "merged", radius: n(o.radius, 1, 900, 1), blend: n(o.blend, 0, 100, 100), update: o.update !== false, palette: o.palette === true };
}
const DYNA_ROWS: readonly PaintSetting[] = [
  { k: "mass", t: "range", label: "Mass", min: 0, max: 1, step: 0.01, def: 0.01, usual: [0, 1] },
  { k: "drag", t: "range", label: "Drag", min: 0, max: 1, step: 0.01, def: 0.98, usual: [0, 1] },
];
const SMOOTHING_NAMES: ReadonlyArray<readonly [SmoothingOptions["type"], string]> = [["none", "None"], ["basic", "Basic"], ["weighted", "Weighted"], ["stabilizer", "Stabilizer"], ["pixel", "Pixel"]];
const ACTION_NAMES: ReadonlyArray<readonly [SelectMode, string]> = [["replace", "Replace"], ["intersect", "Intersect"], ["add", "Add"], ["subtract", "Subtract"], ["xor", "Symmetric difference"]];
/** The Crop tool's rows for its rectangle, the rectangle's own values, and the names its command takes them by. */
const CROP_KEYS: Readonly<Record<string, keyof IRect>> = { cropX: "x", cropY: "y", cropW: "w", cropH: "h", cropRatio: "w" };
const CROP_NAMES: Readonly<Record<string, string>> = { cropX: "x", cropY: "y", cropW: "width", cropH: "height", cropRatio: "ratio" };
const isSelectTool = (id: string): id is SelectTool => (SELECT_TOOLS as readonly string[]).includes(id);
const isShapeTool = (id: string): id is ShapeTool => (SHAPE_TOOLS as readonly string[]).includes(id);
/** Whether a key of the tool in use is one of its shape options (a shape tool's own, or a rectangle or ellipse selection's size). */
const shapeKey = (t: string, k: string): t is ShapeTool => isShapeTool(t) && (!isSelectTool(t) || SIZE_KEYS.has(k));

/** The freehand brush's rows for this kind of smoothing, with the original's names, ranges and tooltips. */
function smoothingRows(s: SmoothingOptions): PaintSetting[] {
  const rows: PaintSetting[] = [{ k: "type", t: "choice", label: "Brush smoothing", opts: SMOOTHING_NAMES, def: DEFAULT_SMOOTHING.type, dropdown: true }];
  if (s.type === "weighted" || s.type === "stabilizer") {
    // (one pair for both kinds, as in the original: distances for Weighted (to a tenth), sample counts for Stabilizer (whole); the slider
    // gives small values more room, the value growing as the cube of its place)
    const st = s.type === "stabilizer", what = st ? "Sample count" : "Distance", step = st ? 1 : 0.1;
    const pair = (k: "distanceMin" | "distanceMax", speed: string): PaintSetting => ({ k, t: "range", label: `${what} at ${speed} speed`, min: 3, max: 1000, step, def: DEFAULT_SMOOTHING[k], usual: [3, 1000], exp: 3 });
    rows.push(pair("distanceMin", "max"), pair("distanceMax", "min"));
  }
  if (s.type === "weighted")
    rows.push(
      { k: "tail", t: "range", label: "Stroke ending", min: 0, max: 1, step: 0.01, def: DEFAULT_SMOOTHING.tail, usual: [0, 1] },
      { k: "smoothPressure", t: "toggle", label: "Smooth pressure", def: DEFAULT_SMOOTHING.smoothPressure },
      { k: "scalable", t: "toggle", label: "Scalable distance", def: DEFAULT_SMOOTHING.scalable, tip: "Scalable distance takes zoom level into account and makes the distance be visually constant whatever zoom level is chosen" },
    );
  else if (s.type === "stabilizer")
    rows.push(
      // (the original's box and its radius beside it: here the radius under the box while it is on)
      { k: "delay", t: "toggle", label: "Delay", def: DEFAULT_SMOOTHING.delay, tip: "Delay the brush stroke to make the line smoother" },
      { k: "delayDistance", t: "range", label: "Delay radius", min: 0, max: 500, step: 0.1, def: DEFAULT_SMOOTHING.delayDistance, usual: [0, 500], exp: 3, tip: "Radius where the brush is blocked", when: ["delay", "true"] },
      { k: "finish", t: "toggle", label: "Finish line", def: DEFAULT_SMOOTHING.finish },
      { k: "sensors", t: "toggle", label: "Stabilize sensors", def: DEFAULT_SMOOTHING.sensors },
    );
  return rows;
}

export function createToolOptions(c: ToolOptionsCtx): { draw(): void } {
  let showing = "";
  const sections = (): PaintSection[] => {
    const t = c.tool();
    if (t.id === "brush") return [{ title: t.name, items: [...smoothingRows(c.smoothing()), ...SNAP_ROWS] }];
    if (t.id === "assistant") return assistantSections(c.assistant());
    if (t.id === "refImages") return c.references() ? [{ title: t.name, items: REF_ROWS(c.references()!.linkable) }] : [];
    if (t.id === "dyna") return [{ title: t.name, items: DYNA_ROWS }];
    if (t.id === "smartPatch") return [{ title: t.name, items: SMART_PATCH_ROWS }];
    if (t.id === "colorize") return [{ title: t.name, items: COLORIZE_ROWS }];
    if (t.id === "multibrush") return [{ title: t.name, items: [...MULTI_ROWS, ...smoothingRows(c.smoothing()), ...SNAP_ROWS] }];
    if (t.id === "fill") return fillSections(c.fill(), c.blendNames);
    if (t.id === "enclose") return encloseSections(c.blendNames);
    if (t.id === "gradient") return [{ title: t.name, items: GRADIENT_ROWS }];
    if (t.id === "crop") return [{ title: t.name, items: CROP_ROWS }];
    if (t.id === "transform") {
      const m = c.transform().mode;
      return m === "perspective" ? [{ title: "Perspective", items: [MODE_ROW] }] : m === "warp" ? [{ title: "Warp", items: [MODE_ROW, ...WARP_ROWS] }] : m === "cage" ? [{ title: "Cage", items: [MODE_ROW, ...CAGE_ROWS] }] : m === "liquify" ? [{ title: "Liquify", items: [MODE_ROW, ...LIQUIFY_ROWS] }] : m === "mesh" ? [{ title: "Mesh", items: [MODE_ROW, ...MESH_ROWS] }] : [{ title: "Free Transform", items: [MODE_ROW, ...TRANSFORM_ROWS] }];
    }
    if (t.id === "measure") return [{ title: t.name, items: [{ k: "measureUnit", t: "choice", label: "Unit", opts: MEASURE_UNITS, def: "px", dropdown: true }] }];
    if (t.id === "zoom") return [{ title: t.name, items: [{ k: "zoomMode", t: "choice", label: "Zoom", opts: [["in", "Zoom in"], ["out", "Zoom out"]], def: "in" }] }];
    if (isSelectTool(t.id)) return [{ title: "Action", items: [{ k: "selectAction", t: "choice", label: "Action", opts: ACTION_NAMES, def: "replace" }] }, ...selectSections(t.id), ...(isShapeTool(t.id) ? shapeSections(t.id) : []), ...(t.id === "magnetic" ? [{ title: "Path options", items: MAGNETIC_ROWS }] : [])];
    if (isShapeTool(t.id)) return shapeSections(t.id);
    return [];
  };
  /** A value of the tool in use. */
  const value = (k: string): number | string | boolean => {
    const t = c.tool().id;
    if (k === "selectAction") return c.selectAction();
    if (k === "zoomMode") return c.zoomMode();
    if (k === "measureUnit") return c.measure().unit;
    if ((t === "brush" || t === "multibrush") && k in SNAP_KEYS) return c.assistSnap()[SNAP_KEYS[k] as "on"];
    if (t === "assistant") {
      const a = c.assistant(), sh = a.picked?.sh;
      if (k.startsWith("show:")) return a.buttons[k.slice(5) as EditorButton];
      if (k === "type") return a.type;
      if (k === "local") return a.local;
      if (k === "opacity") return Math.round((parseInt(a.colour.slice(7, 9), 16) / 255) * 100);
      if (k === "customOpacity") return sh ? Math.ceil((parseInt(sh.customColour.slice(7, 9), 16) / 255) * 100) : 100;
      if (k === "minorSubdivisions") return Math.max(1, sh?.minorSubdivisions ?? 1);
      return sh ? (sh[k as keyof AssistShared] as number | boolean) : false;
    }
    if (t === "refImages") {
      const r = c.references();
      if (k === "location") return r?.link ? "link" : "embed";
      const v = r?.[k as "opacity" | "saturation" | "keepAspect"];
      // (where the picked images differ: the first's, as the original's slider shows one value marked as varying)
      return typeof v === "number" ? Math.round(v * 100) : typeof v === "boolean" ? v : k === "keepAspect" ? false : 100;
    }
    if (t === "dyna") return c.dyna()[k as keyof DynaOptions];
    if (t === "smartPatch") return c.smartPatch()[k as keyof SmartPatchOptions];
    if (t === "colorize") {
      const m = c.colorize().meta;
      if (!m) return COLORIZE_ROWS.find((s) => s.k === k)?.def ?? false;
      return k === "gapClose" ? Math.round(2 * m.fuzzyRadius) : k === "cleanUp" ? Math.round(m.cleanUp * 100) : (m[k as keyof ColorizeMeta] as number | boolean);
    }
    if (t === "magnetic" && MAGNETIC_KEYS.has(k)) return c.magnetic()[k as keyof MagneticOptions];
    if (t === "multibrush" && (k === "multiType" || k in c.multibrush())) return k === "multiType" ? c.multibrush().type : (c.multibrush()[k as keyof MultiOptions] as number | boolean);
    if (t === "fill") return c.fill()[k as keyof FillOptions] as number | string | boolean;
    if (t === "enclose") return c.enclose()[k as keyof EncloseOptions] as number | string | boolean;
    if (t === "gradient") return c.gradient()[k as keyof GradientOptions];
    if (t === "transform") {
      const tr = c.transform();
      if (k === "mode") return tr.mode;
      if (k === "custom") return tr.warp.custom ? "draw" : "grid";
      if (k === "cageReady") return tr.cage.ready ? "yes" : "no";
      if (k in tr.mesh) return tr.mesh[k as keyof MeshValues];
      if (k === "liquifyMode") return tr.liquify.mode;
      if (k === "buildUp") return tr.liquify.wash ? "wash" : "build";
      if (k in LIQUIFY_DEFAULTS) return tr.liquify[k as keyof LiquifyOptions];
      if (k === "cageEdit") return tr.cage.editing ? "edit" : "deform";
      if (k === "granularity" || k === "previewGranularity") return String(tr.warp[k]);
      if (k === "warpType" || k === "alpha" || k === "density") return tr.warp[k];
      if (k === "keepAspect") return tr.keepAspect;
      if (k === "aroundPivot") return tr.aroundPivot;
      if (k === "pivot") return String(tr.pivot);
      return tr.values?.[k] ?? (k === "camera" ? 1024 : 0);
    }
    if (t === "crop") {
      const cr = c.crop(), r = cr.rect;
      return k in CROP_KEYS ? (k === "cropRatio" ? Math.round(cr.ratio * 100) / 100 : r[CROP_KEYS[k]!]) : cr.options[k as keyof CropOptions];
    }
    if (shapeKey(t, k)) return c.shapeOptions(t)[k as keyof ShapeOptions];
    if (isSelectTool(t)) return c.selectOptions(t)[k as keyof SelectToolOptions] as number | string | boolean;
    return c.smoothing()[k as keyof SmoothingOptions] as number | string | boolean;
  };
  /** Change values of the tool in use, by its command. */
  const change = (o: Record<string, unknown>): void => {
    const t = c.tool().id;
    if ("selectAction" in o) c.run("selectAction", { mode: o["selectAction"] });
    if ("zoomMode" in o) c.run("zoomMode", { mode: o["zoomMode"] });
    if ("measureUnit" in o) c.run("measureUnit", { unit: o["measureUnit"] });
    let rest = Object.fromEntries(Object.entries(o).filter(([k]) => k !== "selectAction" && k !== "zoomMode" && k !== "measureUnit"));
    const shaped = Object.fromEntries(Object.entries(rest).filter(([k]) => shapeKey(t, k)));
    if (Object.keys(shaped).length) {
      c.run("shapeOptions", { tool: t, ...shaped });
      rest = Object.fromEntries(Object.entries(rest).filter(([k]) => !(k in shaped)));
    }
    if (!Object.keys(rest).length) return;
    if ((t === "brush" || t === "multibrush") && Object.keys(rest).some((k) => k in SNAP_KEYS)) {
      c.run("assistantSnap", Object.fromEntries(Object.entries(rest).filter(([k]) => k in SNAP_KEYS).map(([k, v]) => [SNAP_KEYS[k], v])));
      rest = Object.fromEntries(Object.entries(rest).filter(([k]) => !(k in SNAP_KEYS)));
      if (!Object.keys(rest).length) return;
    }
    if (t === "assistant") return c.run("assistantOptions", Object.fromEntries(Object.entries(rest).map(([k, v]) => [k.startsWith("show:") ? `show${k[5]!.toUpperCase()}${k.slice(6)}` : k, v])));
    if (t === "multibrush" && Object.keys(rest).some((k) => k === "multiType" || k in c.multibrush())) {
      const mine = Object.fromEntries(Object.entries(rest).filter(([k]) => k === "multiType" || k in c.multibrush()).map(([k, v]) => [k === "multiType" ? "type" : k, v]));
      c.run("multibrushOptions", mine);
      rest = Object.fromEntries(Object.entries(rest).filter(([k]) => !(k === "multiType" || k in c.multibrush())));
      if (!Object.keys(rest).length) return;
    }
    if (t === "refImages") return c.run("referenceOptions", Object.fromEntries(Object.entries(rest).map(([k, v]) => (k === "location" ? ["link", v === "link"] : k === "keepAspect" ? [k, v] : [k, (v as number) / 100]))));
    if (t === "dyna") return c.run("dynaOptions", rest);
    if (t === "smartPatch") return c.run("smartPatchOptions", rest);
    if (t === "colorize") return c.run("colorizeOptions", rest);
    if (t === "magnetic" && Object.keys(rest).some((k) => MAGNETIC_KEYS.has(k))) {
      c.run("magneticOptions", Object.fromEntries(Object.entries(rest).filter(([k]) => MAGNETIC_KEYS.has(k))));
      rest = Object.fromEntries(Object.entries(rest).filter(([k]) => !MAGNETIC_KEYS.has(k)));
      if (!Object.keys(rest).length) return;
    }
    if (t === "fill") c.run("fillOptions", rest);
    else if (t === "enclose") c.run("encloseOptions", rest);
    else if (t === "gradient") c.run("gradientOptions", rest);
    else if (t === "transform") c.run("transformOptions", Object.fromEntries(Object.entries(rest).map(([k, v]) => [k === "buildUp" ? "wash" : k, k === "buildUp" ? v === "wash" : k === "pivot" ? Number(v) : k === "custom" ? v === "draw" : k === "cageEdit" ? v === "edit" : k === "granularity" || k === "previewGranularity" ? Number(v) : v]).filter(([k, v]) => !(k === "pivot" && Number(v) < 0))));
    else if (t === "crop") c.run("cropOptions", Object.fromEntries(Object.entries(rest).map(([k, v]) => [CROP_NAMES[k] ?? k, v])));
    else if (isSelectTool(t)) c.run("selectOptions", { tool: t, ...rest });
    else c.run("smoothing", rest);
  };
  const make = (heads: boolean, list: () => readonly PaintSection[] = sections): { box: HTMLElement; rows: { build(): void; sync(): void } } => {
  const box = document.createElement("div");
  const rows = c.rows(box, {
    sections: list,
    namesOver: true,
    noHeads: !heads,
    // (what the Crop tool applies to, while the layer is made from others: the image only, as the original's)
    bound: (r, s) => {
      // (the Colorize mask tool's rows work on a colorize mask only; its edge size only while edge detection is on, as the original's)
      if (c.tool().id === "colorize") {
        const m = c.colorize().meta;
        if (!m || (s.k === "edgeSize" && !m.edgeDetection)) for (const b of r.querySelectorAll<HTMLInputElement>("input")) b.disabled = true;
        for (const b of r.querySelectorAll<HTMLButtonElement>("[data-cz-edge]")) b.disabled = !m;
      }
      if (c.tool().id === "assistant") {
        // (the global colour off while the picked assistant has its own; minor marks only with marks, as the original's)
        const a = c.assistant();
        if ((s.k === "opacity" && a.picked?.sh.custom) || (s.k === "minorSubdivisions" && !(a.picked?.sh.subdivisions ?? 0))) for (const b of r.querySelectorAll<HTMLInputElement | HTMLButtonElement>("input, button")) b.disabled = true;
      }
      // (the Line tool's Snap Eraser, only while it snaps, as the original's)
      if (s.k === "snapEraser" && c.tool().id === "line" && !c.shapeOptions("line").snap) for (const b of r.querySelectorAll<HTMLInputElement>("input")) b.disabled = true;
      if (s.k === "type" && c.tool().id === "crop" && c.crop().typeOff) for (const b of r.querySelectorAll<HTMLButtonElement | HTMLSelectElement>("button, select")) b.disabled = true;
    },
    get: value,
    // commands: painting.smoothing, painting.selectAction, painting.fillOptions, painting.selectOptions, painting.shapeOptions, painting.gradientOptions, painting.zoomMode, painting.measureUnit, painting.cropOptions, painting.assistantOptions, painting.assistantSnap (a row changed)
    set: (k, v) => change({ [k]: v }),
    reset: (keys) => change(Object.fromEntries(keys.map((s) => [s.k, s.def]))),
    extra: (s) => {
      const t = c.tool().id;
      // (a size's lock, as the original's; the link that keeps the corners' two roundings the same)
      if ((s.k === "width" || s.k === "height" || s.k === "ratio") && isShapeTool(t)) {
        const lk = `lock${s.k[0]!.toUpperCase()}${s.k.slice(1)}` as "lockWidth" | "lockHeight" | "lockRatio", on = c.shapeOptions(t)[lk];
        const name = `Fix the ${s.k === "ratio" ? "aspect ratio" : s.k}`;
        return ` <button type="button" class="layer-btn" data-shape-lock="${lk}" aria-pressed="${on}" aria-label="${name}" title="${name}">${c.icon(on ? "lock" : "lockOpen")}</button>`;
      }
      // (the Crop tool's locks, as the original's lock buttons beside its width, height and ratio)
      if (t === "crop" && (s.k === "cropW" || s.k === "cropH" || s.k === "cropRatio")) {
        const lk = s.k === "cropW" ? "width" : s.k === "cropH" ? "height" : "ratio", on = c.crop().locks[lk];
        const name = `Lock the ${lk === "ratio" ? "aspect ratio" : lk}`;
        return ` <button type="button" class="layer-btn" data-crop-lock="${lk}" aria-pressed="${on}" aria-label="${name}" title="${name}">${c.icon(on ? "lock" : "lockOpen")}</button>`;
      }
      if (s.k === "roundX" && isShapeTool(t)) return ` <button type="button" class="layer-btn" data-round-link aria-pressed="${c.shapeOptions(t).roundLinked}" aria-label="Keep aspect ratio" title="Keep aspect ratio">${c.icon(c.shapeOptions(t).roundLinked ? "textLink" : "unlink")}</button>`;
      // (the link that keeps the two speed values' ratio, as the original's chain button beside them)
      // (the link that keeps the two intervals in proportion, as the original's)
      if (s.k === "intervalX" && t === "multibrush") return ` <button type="button" class="layer-btn" data-multi-link aria-pressed="${c.multibrush().intervalLinked}" aria-label="Keep aspect ratio" title="Keep aspect ratio">${c.icon(c.multibrush().intervalLinked ? "textLink" : "unlink")}</button>`;
      if (s.k === "distanceMin") return `<button type="button" class="layer-btn" data-smooth-link aria-pressed="${c.smoothing().linked}" aria-label="Keep aspect ratio" title="Keep aspect ratio">${c.icon(c.smoothing().linked ? "textLink" : "unlink")}</button>`;
      // (edge detection's switch, beside its size)
      if (s.k === "edgeSize" && t === "colorize") {
        const on = c.colorize().meta?.edgeDetection === true;
        return ` <button type="button" class="layer-btn" data-cz-edge aria-pressed="${on}" aria-label="Use edge detection" title="Use edge detection">${c.icon(on ? "squareCheckBig" : "squareIcon")}</button>`;
      }
      // (the assistants' colour, and the picked one's own, beside their opacities)
      if (t === "assistant" && (s.k === "opacity" || s.k === "customOpacity")) {
        const a = c.assistant(), own = s.k === "customOpacity", col = (own ? a.picked?.sh.customColour : a.colour)?.slice(0, 7) ?? "#b0b0b0";
        return ` <button type="button" class="pg-swatch" ${own ? "data-assist-custom" : "data-assist-colour"} aria-label="${own ? "Custom colour" : "Global colour"}" title="${own ? "Custom colour" : "Global colour"}" style="background:${col}"${!own && a.picked?.sh.custom ? " disabled" : ""}></button>`;
      }
      // (beside Grow: stop at the darkest pixels, for the tools that look at colours)
      if (s.k === "grow" && (t === "fill" || t === "enclose" || t === "contiguous" || t === "similar")) {
        const on = value("stopAtDarkest") === true;
        return ` <button type="button" class="layer-btn" data-darkest aria-pressed="${on}" aria-label="Stop growing at the darkest and/or most opaque pixels" title="Stop growing at the darkest and/or most opaque pixels">${c.icon("circleSlash")}</button>`;
      }
      // (the boundary colour, while the region goes up to one)
      // (the region colour, for the targets that look at one)
      if (s.k === "target" && (TARGETS_WITH_COLOUR as readonly unknown[]).includes(value("target"))) return ` <button type="button" class="pg-swatch" data-region-colour aria-label="Region colour" title="Region colour" style="background:${String(value("colour"))}"></button>`;
      if (s.k === "region" && value("region") === "boundary") return ` <button type="button" class="pg-swatch" data-boundary aria-label="Boundary colour" title="Boundary colour" style="background:${String(value("boundary"))}"></button>`;
      // (the colour labels, while regions come from labeled layers)
      if (s.k === "reference" && value("reference") === "labeled") {
        const on = new Set((t === "fill" ? c.fill().labels : t === "enclose" ? c.enclose().labels : isSelectTool(t) ? c.selectOptions(t).labels : []) as number[]);
        return ` <span class="pt-labels" role="group" aria-label="Colour labels">${c.labelColours.map((col, i) => (i ? `<button type="button" class="pt-label-chip" data-ref-label="${i}" aria-pressed="${on.has(i)}" aria-label="Colour label ${i}" style="--pt-label:${col}"></button>` : "")).join("")}</span>`;
      }
      return "";
    },
  });
  return { box, rows };
  };
  // (the brush's and the gradient's rows have no heads; the other tools' sections have the original's heads, each with its Reset)
  const plain = make(false), headed = make(true);

  // ---- the options bar, as the canvas view's: each section a chip with its first value, opening that section's own rows under it
  /** A chip's group: its full title (the chip shows a short name), from its id (the tool's, then the group's). */
  const groupOf = (chip: HTMLElement): string => (chip.dataset["vchip"] ?? "").replace(/^[^/]*\//, "");
  let barOpen: { title: string; rows: { build(): void; sync(): void }; pop: HTMLElement } | null = null;
  /** The tool's own buttons now (those of the Tool Options panel's action bar, while it is the tool's). */
  const actionButtons = (): HTMLButtonElement[] => (c.actions && !c.actions.hidden ? [...c.actions.querySelectorAll<HTMLButtonElement>("button")] : []);
  const shownValue = (s: PaintSetting | undefined): string => {
    if (!s) return "";
    const v = value(s.k);
    if (s.t === "choice") return s.opts.find((o) => o[0] === String(v))?.[1] ?? String(v);
    if (s.t === "toggle") return v ? "On" : "Off";
    if (s.t === "range") return typeof v === "number" && !Number.isInteger(v) ? String(Math.round(v * 100) / 100) : String(v);
    if (s.t === "colour") return "";
    return String(v);
  };
  const escText = (t: string): string => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  function drawBar(): void {
    const b = c.bar;
    if (!b) return;
    const t = c.tool(), list = !b.on() || c.vector() ? [] : sections(), acts = !b.on() || c.vector() ? [] : actionButtons();
    // (the Measure tool's chip says what it measured, its Unit under it, as the panel's rows)
    const m = t.id === "measure" ? c.measure() : null, measured = m ? `${lengthIn(m.distance, m.unit, m.ppi).toFixed(1)} ${m.unit}, ${m.angle.toFixed(1)}°` : "";
    const chips: OptionChip[] = list.map((s, i) => {
      const [name, icon] = CHIP_NAMES[s.title] ?? [s.title, ""];
      return { id: `${t.id}/${s.title}`, label: name, icon: c.icon(icon || (i ? "slidersHorizontal" : t.icon)), value: escText(m ? measured : shownValue(s.items[0])), title: `${s.title}: its options` };
    });
    // (the tool's own buttons, as the panel's bottom row: each pressed at once from the bar)
    if (acts.length) chips.push({ id: `${t.id}/actions`, label: "Actions", icon: "", value: "", title: "The tool's actions", parts: acts.map((a) => ({ html: a.innerHTML, label: a.getAttribute("aria-label") ?? "", title: a.title, popup: a.hasAttribute("aria-haspopup"), pressed: a.getAttribute("aria-pressed"), disabled: a.disabled })) });
    b.el.hidden = !chips.length;
    b.sync(chips);
    const chip = barOpen ? [...b.el.querySelectorAll<HTMLElement>("[data-vchip]")].find((x) => groupOf(x) === barOpen!.title) ?? null : null;
    if (barOpen) b.chips.follow(chip);
    barOpen?.rows.sync();
    if (barOpen && t.id === "colorize") keyStrokes(barOpen.pop);
  }
  // (the panel's buttons change as the tool's state does: the bar follows them)
  if (c.actions) new MutationObserver(() => drawBar()).observe(c.actions, { childList: true, subtree: true, attributes: true, attributeFilter: ["hidden", "disabled", "aria-pressed"] });
  // commands: painting.<action>, painting.referenceAdd, painting.referenceRemove, painting.assistants (a button of the tool's own pressed from the bar; a chip opens its section's rows, which run the tool's commands)
  c.bar?.el.addEventListener("click", (e) => {
    const chip = (e.target as HTMLElement).closest<HTMLElement>("[data-vchip]");
    if (!chip || !c.bar) return;
    // (a button of the tool's own: the panel's button pressed, whose command it runs)
    if (chip.dataset["part"] !== undefined) return void actionButtons()[Number(chip.dataset["part"])]?.click();
    const title = groupOf(chip);
    c.bar.chips.open(chip, title, (pop) => {
      const m = make(false, () => sections().filter((s) => s.title === title));
      m.box.className = "pt-rows";
      m.box.setAttribute("role", "group");
      m.box.setAttribute("aria-label", `${title} options`);
      pop.append(m.box);
      m.rows.build();
      // commands: painting.smoothing, painting.shapeOptions, painting.cropOptions, painting.colour (the panel's own click: its locks, links and colours)
      pop.addEventListener("click", onClick);
      barOpen = { title, rows: m.rows, pop };
      if (c.tool().id === "colorize") keyStrokes(pop);
    }, () => (barOpen = null));
  });

  function draw(): void {
    drawBar();
    if (c.vector()) {
      showing = "";
      c.el.innerHTML = `<p class="op-note">A vector layer's tools show their options in the bar over the painting.</p>`;
      return;
    }
    const t = c.tool(), list = sections();
    if (t.id === "measure") {
      // (the original's: the length and the angle, read only)
      const m = c.measure(), dist = `${lengthIn(m.distance, m.unit, m.ppi).toFixed(1)} ${m.unit}`, ang = `${m.angle.toFixed(1)}°`;
      const box = c.el.querySelector<HTMLElement>("[data-measure]");
      if (box) {
        box.querySelector("[data-distance]")!.textContent = dist;
        box.querySelector("[data-angle]")!.textContent = ang;
        box.querySelector<HTMLSelectElement>("[data-measure-unit]")!.value = m.unit;
        return;
      }
      showing = "";
      // (the unit list beside the distance, as the original's)
      c.el.innerHTML = `<div class="pt-rows" role="group" aria-label="Measure options" data-measure><div class="adj-group is-names-over"><div class="adj-row pg-line"><span class="adj-label">Distance</span><output data-distance aria-label="Distance">${dist}</output></div><div class="adj-row pg-line"><span class="adj-label">Unit</span><select data-measure-unit aria-label="Unit">${MEASURE_UNITS.map(([u, n]) => `<option value="${u}"${u === m.unit ? " selected" : ""}>${n}</option>`).join("")}</select></div><div class="adj-row pg-line"><span class="adj-label">Angle</span><output data-angle aria-label="Angle">${ang}</output></div></div></div>`;
      // commands: painting.measureUnit
      c.el.querySelector("[data-measure-unit]")!.addEventListener("change", (e) => c.run("measureUnit", { unit: (e.target as HTMLSelectElement).value }));
      return;
    }
    if (!list.length) {
      showing = "";
      // (the Reference Images tool with nothing picked, as the original's)
      c.el.innerHTML = `<p class="op-note">${t.id === "refImages" ? "Add/Select an image to show options" : `${t.name} has no options.`}</p>`;
      return;
    }
    // (made again when the tool, its kind of smoothing or the link changes; otherwise only the values follow, so a slider in use keeps following the pointer)
    // (and when what goes beside a name changes: the boundary colour, the colour labels, the stop at the darkest pixels)
    const o = t.id === "fill" ? c.fill() : isSelectTool(t.id) ? c.selectOptions(t.id) : null;
    const en = t.id === "enclose" ? c.enclose() : null;
    const sh = isShapeTool(t.id) ? c.shapeOptions(t.id) : null;
    const extras = (o ? JSON.stringify([o.region, o.boundary, o.reference, o.labels, o.stopAtDarkest]) : "") + (en ? JSON.stringify([en.target, en.colour, en.reference, en.labels, en.stopAtDarkest]) : "") + (sh ? JSON.stringify([sh.lockWidth, sh.lockHeight, sh.lockRatio, sh.roundLinked]) : "");
    const cz = t.id === "colorize" ? c.colorize().meta : null;
    const as = t.id === "assistant" ? c.assistant() : null;
    const asKey = as ? JSON.stringify([as.type, as.picked?.kind, as.picked?.sh.custom, as.picked?.sh.fixed, as.picked?.sh.subdivisions === 0, as.picked?.sh.customColour, as.colour]) : "";
    const refKey = t.id === "refImages" ? String(c.references()?.linkable) : "";
    const what = `${refKey}${asKey}${t.id === "line" ? String(c.shapeOptions("line").snap) : ""}${t.id}|${c.smoothing().type}|${c.smoothing().linked}|${extras}${t.id === "colorize" ? `|${!!cz}|${cz?.edgeDetection}` : ""}${t.id === "multibrush" ? `|${c.multibrush().intervalLinked}` : ""}`;
    const cr = t.id === "crop" ? c.crop() : null;
    const what2 = cr ? `${what}|${JSON.stringify(cr.locks)}|${cr.typeOff}` : what;
    const { box, rows } = t.id === "brush" || t.id === "multibrush" || t.id === "dyna" || t.id === "gradient" || t.id === "zoom" || t.id === "crop" || t.id === "transform" ? plain : headed;
    if (!box.isConnected || what2 !== showing) {
      showing = what2;
      box.className = "pt-rows";
      box.setAttribute("role", "group");
      box.setAttribute("aria-label", `${t.name} options`);
      c.el.replaceChildren(box);
      rows.build();
    } else rows.sync();
    if (t.id === "colorize") keyStrokes();
  }
  /** The Colorize mask tool's key strokes, as the original's: their colours (a click picks one), Transparent and Remove for the picked one. */
  function keyStrokes(into: HTMLElement = c.el): void {
    const { meta, colour } = c.colorize(), list = meta?.strokes ?? [], at = list.findIndex((s) => s.colour === colour.toLowerCase());
    const html = `<div class="adj-group-head"><h4>Key Strokes</h4></div><div class="adj-row pg-line"><span class="pt-labels" role="group" aria-label="Key strokes">${list.map((s) => `<button type="button" class="pt-label-chip" data-cz-key="${s.colour}" aria-pressed="${s.colour === colour.toLowerCase()}"${s.transparent ? " data-transparent" : ""} aria-label="${s.colour}${s.transparent ? " (transparent)" : ""}" title="${s.colour}${s.transparent ? " (transparent)" : ""}" style="--pt-label:${s.colour}"></button>`).join("")}</span> <button type="button" class="layer-btn" data-cz-transparent aria-pressed="${at >= 0 && list[at]!.transparent}" aria-label="Transparent" title="Transparent"${at < 0 ? " disabled" : ""}>${c.icon("eyeOff")}</button><button type="button" class="layer-btn" data-cz-remove aria-label="Remove" title="Remove"${at < 0 ? " disabled" : ""}>${c.icon("trash")}</button></div>`;
    let box = into.querySelector<HTMLElement>("[data-cz-keys]");
    if (!box) {
      box = document.createElement("div");
      box.className = "adj-group is-names-over";
      box.dataset["czKeys"] = "";
      into.append(box);
    }
    if (box.innerHTML !== html) box.innerHTML = html;
  }

  // (the link between the two speed values; stop at the darkest pixels, a colour label, the boundary colour)
  // commands: painting.smoothing, painting.fillOptions, painting.selectOptions, painting.shapeOptions, painting.cropOptions, painting.colour, painting.colorizeOptions, painting.colorizeKeyStroke, painting.assistantOptions
  function onClick(e: MouseEvent): void {
    const el = e.target as HTMLElement, t = c.tool().id;
    if (t === "colorize") {
      const key = el.closest<HTMLElement>("[data-cz-key]");
      if (key) return c.run("colour", { hex: key.dataset["czKey"] });
      if (el.closest("[data-cz-edge]")) return c.run("colorizeOptions", { edgeDetection: c.colorize().meta?.edgeDetection !== true });
      const tr = el.closest<HTMLElement>("[data-cz-transparent]");
      if (tr) return c.run("colorizeKeyStroke", { transparent: tr.getAttribute("aria-pressed") !== "true" });
      if (el.closest("[data-cz-remove]")) return c.run("colorizeKeyStroke", { remove: true });
    }
    if (el.closest("[data-multi-link]") && t === "multibrush") {
      c.run("multibrushOptions", { intervalLinked: !c.multibrush().intervalLinked });
      return;
    }
    const cropLock = el.closest<HTMLElement>("[data-crop-lock]");
    if (cropLock && t === "crop") {
      const k = cropLock.dataset["cropLock"] as "width" | "height" | "ratio";
      c.run("cropOptions", { [`lock${k[0]!.toUpperCase()}${k.slice(1)}`]: !c.crop().locks[k] });
      return;
    }
    const lock = el.closest<HTMLElement>("[data-shape-lock]");
    if (lock && isShapeTool(t)) {
      const k = lock.dataset["shapeLock"] as "lockWidth" | "lockHeight" | "lockRatio";
      change({ [k]: !c.shapeOptions(t)[k] });
    } else if (el.closest("[data-round-link]") && isShapeTool(t)) change({ roundLinked: !c.shapeOptions(t).roundLinked });
    else if (el.closest("[data-smooth-link]")) {
      e.preventDefault();
      c.run("smoothing", { linked: !c.smoothing().linked });
    } else if (el.closest("[data-darkest]")) change({ stopAtDarkest: value("stopAtDarkest") !== true });
    else if (el.closest("[data-ref-label]")) {
      const n = Number(el.closest<HTMLElement>("[data-ref-label]")!.dataset["refLabel"]);
      const now = (t === "fill" ? c.fill().labels : t === "enclose" ? c.enclose().labels : isSelectTool(t) ? c.selectOptions(t).labels : []) as number[];
      change({ labels: now.includes(n) ? now.filter((x) => x !== n) : [...now, n] });
    } else if (t === "assistant" && el.closest("[data-assist-colour], [data-assist-custom]")) {
      const b = el.closest<HTMLElement>("[data-assist-colour], [data-assist-custom]")!, own = b.hasAttribute("data-assist-custom"), a = c.assistant();
      const now = (own ? a.picked?.sh.customColour : a.colour)?.slice(0, 7) ?? "#b0b0b0";
      c.chooseColour(b, own ? "Custom colour" : "Global colour", now, (hex) => c.run("assistantOptions", own ? { customColour: hex } : { colour: hex }));
    } else if (el.closest("[data-region-colour]")) {
      const b = el.closest<HTMLElement>("[data-region-colour]")!;
      c.chooseColour(b, "Region colour", String(value("colour")), (hex) => change({ colour: hex }));
    } else if (el.closest("[data-boundary]")) {
      const b = el.closest<HTMLElement>("[data-boundary]")!;
      c.chooseColour(b, "Boundary colour", String(value("boundary")), (hex) => change({ boundary: hex }));
    }
  }
  // commands: painting.smoothing, painting.shapeOptions, painting.cropOptions, painting.colour (its locks, links and colours)
  c.el.addEventListener("click", onClick);
  draw();
  return { draw };
}
