/**
 * The Fill tool's options and the selection tools' options, with the original's names, ranges and defaults, kept for the workspace;
 * and the rows Tool Options shows for them.
 */
import { BLEND_MODES, type BlendMode } from "./engine";
import type { PaintSection, PaintSetting } from "./tool-options";

export type Reference = "current" | "all" | "labeled";

/** The Fill tool's options. */
export interface FillOptions {
  /** What a click fills: the selection (or all of the layer), the region like the clicked pixel, or every region of a similar colour. */
  mode: "selection" | "contiguous" | "similar";
  /** The foreground or the background colour. */
  source: "fg" | "bg";
  customBlend: boolean;
  /** 0 to 100. */
  opacity: number;
  blend: BlendMode;
  reference: Reference;
  /** The colour labels of the layers it looks at (1 to 8), with Reference: labeled layers. */
  labels: number[];
  useActive: boolean;
  /** The region like the clicked pixel, or every region up to the boundary colour. */
  region: "flood" | "boundary";
  boundary: string;
  threshold: number;
  spread: number;
  closeGap: number;
  selectionBoundary: boolean;
  antiAlias: boolean;
  grow: number;
  stopAtDarkest: boolean;
  feather: number;
  /** A drag fills more regions: none, any region, or only regions like the first. */
  drag: "off" | "any" | "similar";
}

export const FILL_DEFAULTS: FillOptions = { mode: "contiguous", source: "fg", customBlend: false, opacity: 100, blend: "normal", reference: "current", labels: [], useActive: false, region: "flood", boundary: "#000000", threshold: 8, spread: 100, closeGap: 0, selectionBoundary: true, antiAlias: false, grow: 0, stopAtDarkest: false, feather: 0, drag: "any" };

/** A selection tool's own options (its action is shared by all of them). */
export interface SelectToolOptions {
  antiAlias: boolean;
  grow: number;
  stopAtDarkest: boolean;
  feather: number;
  reference: Reference;
  labels: number[];
  region: "flood" | "boundary";
  boundary: string;
  threshold: number;
  spread: number;
  closeGap: number;
  selectionBoundary: boolean;
}
export type SelectTool = "rect" | "ellipse" | "polygonal" | "lasso" | "contiguous" | "similar" | "bezierSelect" | "magnetic";
export const SELECT_TOOLS: readonly SelectTool[] = ["rect", "ellipse", "polygonal", "lasso", "contiguous", "similar", "bezierSelect", "magnetic"];
export const selectDefaults = (t: SelectTool): SelectToolOptions => ({ antiAlias: true, grow: 0, stopAtDarkest: false, feather: 0, reference: "current", labels: [], region: "flood", boundary: "#000000", threshold: t === "similar" ? 20 : 8, spread: 100, closeGap: 0, selectionBoundary: false });

const HEX = /^#[0-9a-f]{6}$/i;
const int = (v: unknown, lo: number, hi: number, def: number): number => (typeof v === "number" && Number.isFinite(v) ? Math.max(lo, Math.min(hi, Math.round(v))) : def);
const pick = <T extends string>(v: unknown, of: readonly T[], def: T): T => ((of as readonly unknown[]).includes(v) ? (v as T) : def);
const labelsOf = (v: unknown): number[] => (Array.isArray(v) ? [...new Set(v.filter((x): x is number => Number.isInteger(x) && x >= 1 && x <= 8))].sort() : []);

/** Fill options as kept, each value checked (an unknown one is its default). */
export function cleanFill(o: Partial<Record<keyof FillOptions, unknown>> | undefined): FillOptions {
  const d = FILL_DEFAULTS, v = o ?? {};
  return {
    mode: pick(v.mode, ["selection", "contiguous", "similar"], d.mode),
    source: pick(v.source, ["fg", "bg"], d.source),
    customBlend: v.customBlend === true,
    opacity: int(v.opacity, 0, 100, d.opacity),
    blend: pick(v.blend, BLEND_MODES, d.blend),
    reference: pick(v.reference, ["current", "all", "labeled"], d.reference),
    labels: labelsOf(v.labels),
    useActive: v.useActive === true,
    region: pick(v.region, ["flood", "boundary"], d.region),
    boundary: typeof v.boundary === "string" && HEX.test(v.boundary) ? v.boundary.toLowerCase() : d.boundary,
    threshold: int(v.threshold, 1, 100, d.threshold),
    spread: int(v.spread, 0, 100, d.spread),
    closeGap: int(v.closeGap, 0, 32, d.closeGap),
    selectionBoundary: v.selectionBoundary !== false,
    antiAlias: v.antiAlias === true,
    grow: int(v.grow, -400, 400, d.grow),
    stopAtDarkest: v.stopAtDarkest === true,
    feather: int(v.feather, 0, 400, d.feather),
    drag: pick(v.drag, ["off", "any", "similar"], d.drag),
  };
}

/** A selection tool's options as kept. */
export function cleanSelect(t: SelectTool, o: Partial<Record<keyof SelectToolOptions, unknown>> | undefined): SelectToolOptions {
  const d = selectDefaults(t), v = o ?? {};
  return {
    antiAlias: v.antiAlias !== false,
    grow: int(v.grow, -400, 400, d.grow),
    stopAtDarkest: v.stopAtDarkest === true,
    feather: int(v.feather, 0, 400, d.feather),
    reference: pick(v.reference, ["current", "all", "labeled"], d.reference),
    labels: labelsOf(v.labels),
    region: pick(v.region, ["flood", "boundary"], d.region),
    boundary: typeof v.boundary === "string" && HEX.test(v.boundary) ? v.boundary.toLowerCase() : d.boundary,
    threshold: int(v.threshold, 1, 100, d.threshold),
    spread: int(v.spread, 0, 100, d.spread),
    closeGap: int(v.closeGap, 0, 32, d.closeGap),
    selectionBoundary: v.selectionBoundary === true,
  };
}

// ---- their rows in Tool Options

const REFERENCE_NAMES: ReadonlyArray<readonly [Reference, string]> = [["current", "Active layer"], ["all", "All layers"], ["labeled", "Labeled layers"]];
const REGION_NAMES: ReadonlyArray<readonly [string, string]> = [["flood", "Similar to clicked"], ["boundary", "Up to a colour"]];
const range = (k: string, label: string, min: number, max: number, def: number, tip: string, when?: readonly string[]): PaintSetting => ({ k, t: "range", label, min, max, step: 1, def, usual: [min, max], tip, ...(when ? { when } : {}) });

/** The Fill tool's sections, as the original's: Fill mode, Fill source, Reference, Fill extent, Adjustments, Drag-fill mode. */
export function fillSections(o: FillOptions, blendNames: Readonly<Record<BlendMode, string>>): PaintSection[] {
  const d = FILL_DEFAULTS, out: PaintSection[] = [];
  out.push({ title: "Fill mode", items: [{ k: "mode", t: "choice", label: "Fill", opts: [["selection", "Selection"], ["contiguous", "Contiguous region"], ["similar", "Similar regions"]], def: d.mode, tip: "The active selection or the entire canvas, a contiguous region, or all regions of a similar colour" }] });
  out.push({
    title: "Fill source",
    items: [
      { k: "source", t: "choice", label: "Fill with", opts: [["fg", "Foreground colour"], ["bg", "Background colour"]], def: d.source },
      { k: "customBlend", t: "toggle", label: "Use custom blending options", def: false, tip: "Set custom blending options instead of using the brush ones" },
      range("opacity", "Opacity", 0, 100, 100, "Set a custom opacity for the fill", ["customBlend", "true"]),
      { k: "blend", t: "choice", label: "Blending mode", opts: BLEND_MODES.map((b) => [b, blendNames[b]] as const), def: "normal", dropdown: true, tip: "Set a custom blend mode for the fill", when: ["customBlend", "true"] },
    ],
  });
  if (o.mode === "selection") return out;
  out.push({ title: "Reference", items: [{ k: "reference", t: "choice", label: "Layers", opts: REFERENCE_NAMES, def: d.reference, tip: "Fill regions found from the active layer, the merging of all layers, or of layers with specific colour labels" }, { k: "useActive", t: "toggle", label: "Use active layer", def: false, tip: "Includes the active layer in regions found from merging of layers with specific colour labels", when: ["reference", "labeled"] }] });
  const contiguous = o.mode === "contiguous";
  out.push({
    title: "Fill extent",
    items: [
      ...(contiguous ? [{ k: "region", t: "choice", label: "Region", opts: REGION_NAMES, def: d.region, tip: "Fill regions similar in colour to the clicked region, or all regions until a specific boundary colour" } as PaintSetting] : []),
      range("threshold", "Threshold", 1, 100, d.threshold, "Set the colour similarity tolerance of the fill. Increasing threshold increases the range of similar colours to be filled."),
      range("spread", "Spread", 0, 100, d.spread, "Set the extent of the opaque portion of the fill. Decreasing spread decreases opacity of fill areas depending on colour similarity."),
      ...(contiguous ? [range("closeGap", "Close gap", 0, 32, 0, "Close gaps in lines up to the set amount"), { k: "selectionBoundary", t: "toggle", label: "Use selection as boundary", def: true, tip: "Set if the contour of the active selection should be treated as a boundary when filling the region" } as PaintSetting] : []),
    ],
  });
  out.push({ title: "Adjustments", items: adjustRows(false) });
  if (contiguous) out.push({ title: "Drag-fill mode", items: [{ k: "drag", t: "choice", label: "Dragging", opts: [["off", "Off"], ["any", "Any region"], ["similar", "Similar regions"]], def: d.drag, tip: "Dragging fills no other regions, regions of any colour, or only regions similar in colour to the first (useful for filling line art)" }] });
  return out;
}

const adjustRows = (selection: boolean): PaintSetting[] => [
  { k: "antiAlias", t: "toggle", label: "Anti-aliasing", def: selection, tip: selection ? "Smooths the edges of the selection" : "Smooths the edges of the fill" },
  range("grow", "Grow", -400, 400, 0, selection ? "Grow or shrink the selection by the set amount" : "Grow or shrink the fill by the set amount"),
  range("feather", "Feather", 0, 400, 0, selection ? "Blur the selection by the set amount" : "Blur the fill by the set amount"),
];

/** A selection tool's sections after its Action, as the original's: Reference and the region (the two colour tools), Adjustments. */
export function selectSections(t: SelectTool): PaintSection[] {
  const d = selectDefaults(t), out: PaintSection[] = [];
  if (t === "contiguous" || t === "similar") {
    out.push({ title: "Reference", items: [{ k: "reference", t: "choice", label: "Layers", opts: REFERENCE_NAMES, def: d.reference, tip: "Select regions found from the active layer, the merging of all layers, or of layers with specific colour labels" }] });
    out.push({
      title: t === "contiguous" ? "Selection extent" : "Colour similarity",
      items: [
        ...(t === "contiguous" ? [{ k: "region", t: "choice", label: "Region", opts: REGION_NAMES, def: d.region, tip: "Select regions similar in colour to the clicked region, or all regions until a specific boundary colour" } as PaintSetting] : []),
        range("threshold", "Threshold", 1, 100, d.threshold, "Set the colour similarity tolerance of the selection. Increasing threshold increases the range of similar colours to be selected."),
        range("spread", "Spread", 0, 100, d.spread, "Set the extent of the opaque portion of the selection. Decreasing spread decreases opacity of selection areas depending on colour similarity."),
        ...(t === "contiguous" ? [range("closeGap", "Close gap", 0, 32, 0, "Close gaps in lines up to the set amount"), { k: "selectionBoundary", t: "toggle", label: "Use selection as boundary", def: false, tip: "Set if the contour of the active selection should be treated as a boundary when making a new selection" } as PaintSetting] : []),
      ],
    });
  }
  out.push({ title: "Adjustments", items: adjustRows(true) });
  return out;
}
