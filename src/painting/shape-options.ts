/**
 * The shape tools' options, as the original's: what fills a shape and what outlines it (the brush in the foreground or background
 * colour), a rectangle's or ellipse's fixed width, height or ratio and a rectangle's rounded corners (the rectangle and ellipse
 * selections have the same), and the Line tool's sensors, preview and guideline. Kept for the workspace.
 */
import type { PaintSection, PaintSetting } from "./tool-options";

export type ShapeTool = "line" | "rectangle" | "oval" | "polygon" | "polyline" | "bezier" | "path" | "rect" | "ellipse";
export const SHAPE_TOOLS: readonly ShapeTool[] = ["line", "rectangle", "oval", "polygon", "polyline", "bezier", "path", "rect", "ellipse"];

export interface ShapeOptions {
  fill: "none" | "fg" | "bg";
  outline: "none" | "brush" | "bg";
  lockRatio: boolean;
  ratio: number;
  lockWidth: boolean;
  width: number;
  lockHeight: boolean;
  height: number;
  roundX: number;
  roundY: number;
  /** Round X and Round Y kept the same. */
  roundLinked: boolean;
  /** The Line tool: the pen's pressure along the drag; the line painted as it is dragged; a guide line while it is. */
  sensors: boolean;
  preview: boolean;
  guideline: boolean;
  /** The Line tool: its ends snap to the assistants, erasing too (Snap Eraser, only while snapping is on). */
  snap: boolean;
  snapEraser: boolean;
  /** The Bezier Curve tool: a corner's handles made from its neighbours; the line from the last point snapped to steps of `angleDelta`°. */
  autosmooth: boolean;
  angleSnap: boolean;
  angleDelta: number;
  /** The Freehand Path tool: the line kept as drawn, fitted with curves within `exactness` px, or straight runs joined within `combineAngle`°. */
  precision: "raw" | "curve" | "straight";
  optimizeRaw: boolean;
  optimizeCurve: boolean;
  exactness: number;
  combineAngle: number;
}

export const SHAPE_DEFAULTS: ShapeOptions = { fill: "none", outline: "brush", lockRatio: false, ratio: 0, lockWidth: false, width: 0, lockHeight: false, height: 0, roundX: 0, roundY: 0, roundLinked: true, sensors: true, preview: true, guideline: true, snap: false, snapEraser: false, autosmooth: false, angleSnap: false, angleDelta: 15, precision: "curve", optimizeRaw: false, optimizeCurve: false, exactness: 5, combineAngle: 15 };

const num = (v: unknown, lo: number, hi: number, def: number, step = 1): number => (typeof v === "number" && Number.isFinite(v) ? Math.max(lo, Math.min(hi, Math.round(v / step) * step)) : def);
const pick = <T extends string>(v: unknown, of: readonly T[], def: T): T => ((of as readonly unknown[]).includes(v) ? (v as T) : def);

export function cleanShape(o: Partial<Record<keyof ShapeOptions, unknown>> | undefined): ShapeOptions {
  const d = SHAPE_DEFAULTS, v = o ?? {};
  const fill = pick(v.fill, ["none", "fg", "bg"], d.fill);
  let outline = pick(v.outline, ["none", "brush", "bg"], d.outline);
  // (with neither a fill nor an outline nothing would be painted: the outline is the brush, as the original makes it)
  if (fill === "none" && outline === "none") outline = "brush";
  return {
    fill,
    outline,
    lockRatio: v.lockRatio === true,
    ratio: num(v.ratio, 0, 10000, d.ratio, 0.01),
    lockWidth: v.lockWidth === true,
    width: num(v.width, 0, 99999, d.width),
    lockHeight: v.lockHeight === true,
    height: num(v.height, 0, 99999, d.height),
    roundX: num(v.roundX, 0, 99999, 0),
    roundY: num(v.roundY, 0, 99999, 0),
    roundLinked: v.roundLinked !== false,
    sensors: v.sensors !== false,
    preview: v.preview !== false,
    guideline: v.guideline !== false,
    snap: v.snap === true,
    snapEraser: v.snapEraser === true,
    autosmooth: v.autosmooth === true,
    angleSnap: v.angleSnap === true,
    angleDelta: num(v.angleDelta, 1, 360, d.angleDelta),
    precision: pick(v.precision, ["raw", "curve", "straight"], d.precision),
    optimizeRaw: v.optimizeRaw === true,
    optimizeCurve: v.optimizeCurve === true,
    exactness: num(v.exactness, 0, 400, d.exactness, 0.5),
    combineAngle: num(v.combineAngle, 0, 360, d.combineAngle, 0.5),
  };
}

const range = (k: string, label: string, min: number, max: number, step: number, def: number, tip?: string, usual: readonly [number, number] = [min, max], exp?: number): PaintSetting => ({ k, t: "range", label, min, max, step, def, usual, ...(tip ? { tip } : {}), ...(exp ? { exp } : {}) });

/** The sections a shape tool shows (a selection tool's Size rows come after its own). */
export const SIZE_KEYS: ReadonlySet<string> = new Set(["width", "height", "ratio", "roundX", "roundY", "roundLinked", "lockWidth", "lockHeight", "lockRatio"]);

export function shapeSections(t: ShapeTool): PaintSection[] {
  const out: PaintSection[] = [];
  if (t === "line") return [{ title: "Line", items: [{ k: "sensors", t: "toggle", label: "Use sensors", def: true }, { k: "preview", t: "toggle", label: "Show preview", def: true }, { k: "guideline", t: "toggle", label: "Show guideline", def: true }, { k: "snap", t: "toggle", label: "Snap to Assistants", def: false }, { k: "snapEraser", t: "toggle", label: "Snap Eraser", def: false }] }];
  if (t !== "rect" && t !== "ellipse") {
    const items: PaintSetting[] = [];
    if (t !== "polyline") items.push({ k: "fill", t: "choice", label: "Fill", opts: [["none", "Not filled"], ["fg", "Foreground colour"], ["bg", "Background colour"]], def: "none", dropdown: true });
    items.push({ k: "outline", t: "choice", label: "Outline", opts: [["none", "No outline"], ["brush", "Brush"], ["bg", "Brush (background colour)"]], def: "brush", dropdown: true });
    out.push({ title: "Geometry options", items });
  }
  if (t === "path")
    out.push({
      title: "Pencil",
      items: [
        { k: "precision", t: "choice", label: "Precision", opts: [["raw", "Raw"], ["curve", "Curve"], ["straight", "Straight"]], def: "curve", dropdown: true },
        { k: "optimizeRaw", t: "toggle", label: "Optimize", def: false, when: ["precision", "raw"] },
        { k: "optimizeCurve", t: "toggle", label: "Optimize", def: false, when: ["precision", "curve"] },
        { ...range("exactness", "Exactness", 0, 400, 0.5, 5, "Exactness", [0, 50]), when: ["precision", "curve"] },
        { ...range("combineAngle", "Combine angle", 0, 360, 0.5, 15, undefined, [0, 90]), when: ["precision", "straight"] },
      ],
    });
  if (t === "bezier") out.push({ title: "Path options", items: [{ k: "autosmooth", t: "toggle", label: "Autosmooth curve", def: false }, { k: "angleSnap", t: "toggle", label: "Activate angle snap", def: false }, range("angleDelta", "Angle", 1, 360, 1, 15, undefined, [1, 360])] });
  if (t === "rectangle" || t === "oval" || t === "rect" || t === "ellipse") {
    // (typing a size fixes it, as the original's; while a shape is dragged the sizes not fixed follow it)
    const items: PaintSetting[] = [range("width", "Width", 0, 99999, 1, 0, "Width", [0, 4000], 3), range("height", "Height", 0, 99999, 1, 0, "Height", [0, 4000], 3), range("ratio", "Ratio", 0, 10000, 0.01, 0, "Aspect ratio", [0, 10], 3)];
    if (t === "rectangle" || t === "rect") items.push(range("roundX", "Round X", 0, 99999, 1, 0, "Horizontal radius of rectangle corners", [0, 500], 3), range("roundY", "Round Y", 0, 99999, 1, 0, "Vertical radius of rectangle corners", [0, 500], 3));
    out.push({ title: "Size", items });
  }
  return out;
}
