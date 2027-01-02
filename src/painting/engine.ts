import { drawStyled, hasEffects, smallStyle, styleReach, type LayerStyle } from "./layer-style";
import { LAYER_BLEND_NAMES, blendLayer } from "./composite-ops";
import { TILE, TileBank, tileDiff, tileKey, tileOf, tilesIn, type TileMap } from "./tiles";
import { type Ink, sprayDists, dabFill, dabPlot, tintInk } from "./spray";
import { type Brush, type BrushOption, type HatchingSettings, type DabInput, type DabLook, type Texture, BRISTLE_DEFAULTS, CLONE_DEFAULTS, FILTER_BRUSH_DEFAULTS, CURVE_DEFAULTS, DEFORM_DEFAULTS, GRID_BRUSH_DEFAULTS, SHAPE_DEFAULTS, TANGENT_DEFAULTS, tangentColour, HATCHING_DEFAULTS, PARTICLE_DEFAULTS, sizeLike, SKETCH_DEFAULTS, SMUDGE_DEFAULTS, SPRAY_DEFAULTS, curveLook, airbrushInterval, dabLook, dabsHaveColour, sketchLook, spacingOf } from "./brushes";
import { type Gradient, colourAt } from "./gradient";
import { type Curve, curveAt, parseCurve } from "./curve";
import { type Dab, type StrokePoint, placeDabsSteps } from "./stroke";
import { fillOutline } from "./shape-fill";
import { healPatch } from "./heal";
import { MYPAINT_DEFAULT_JSON, MyPaintBrush, type MyPaintSurface, dabAlpha, hslToRgb, myPaintMappings, rgbToHsl } from "./mypaint";
import { Coverage, type StampLook, rgbOf, sharpen } from "./raster";
import { boxKept, nativeBox, nativeTexture, type NativeTexture } from "./native-dab";
import { hsvAdjust } from "./hsv";
import { ExactPixels, type SmudgeEngine, compositeOf, dabRect, smudgeDab, sourceRect } from "./colour-smudge";
import { SpeedSmoother } from "./smoothing";
import { type Mask, maskOf, patternData, textureColour, textureFn, textureMode } from "./resources";
import { handLook, mapPoint, type Hand } from "./hands";
import { cloneRef, type RefImage } from "./ref-images";
import { cloneLayout, emptyLayout, ASSIST_COLOUR, type AssistLayout, type AssistShared } from "./assistants";
import { GRID_DEFAULTS, GUIDES_DEFAULTS, type GridConfig, type GuidesConfig } from "./guides";
import type { Composition } from "./compositions";
import { type ImageTip, type Shape, type TipPicture, autoShape, autoTip, colourTip, lightnessBy, pictureShape, tipApplication, tipFrame, tipPicture, tipPictureOf } from "./tip";
import type { ColorizeMeta } from "./colorize";
import { applyP, drawProjective, invertP, isAffine, isFullMove, moveMatrix, toAffine, type Projective } from "./transform";

/**
 * A painting: layers of pixels, a selection, and the history of what was done. Pixels are drawn with the browser's 2D canvas, which the
 * graphics card runs when there is a usable one and the processor otherwise, so the same painting looks the same everywhere. Every change
 * goes through `change()`, which keeps the squares it touched as new versions (tiles.ts): undo, redo and checkpoints hold versions, never
 * copies of whole layers.
 */
export type Canvas = HTMLCanvasElement;
/** A straight colour, 0..255 a channel. */
export type Rgba = [number, number, number, number];
export type Ctx = CanvasRenderingContext2D;

export const BLEND_MODES = ["normal", "multiply", "screen", "overlay", "darken", "lighten", "color-dodge", "color-burn", "hard-light", "soft-light", "difference", "exclusion", "hue", "saturation", "color", "luminosity", "add", "erase"] as const;
export type BlendMode = (typeof BLEND_MODES)[number];
export const BLEND_NAMES: Record<BlendMode, string> = {
  normal: "Normal", multiply: "Multiply", screen: "Screen", overlay: "Overlay", darken: "Darken", lighten: "Lighten", "color-dodge": "Colour dodge",
  "color-burn": "Colour burn", "hard-light": "Hard light", "soft-light": "Soft light", difference: "Difference", exclusion: "Exclusion", hue: "Hue",
  saturation: "Saturation", color: "Colour", luminosity: "Luminosity", add: "Addition", erase: "Erase",
};
/** `draw` with `x` cut to the box, its state as it was after (modes that clear what they do not draw then clear only in the box). */
function clipTo(x: Ctx, b: Box, draw: () => void): void {
  x.save();
  x.beginPath();
  x.rect(b.x0, b.y0, b.x1 - b.x0, b.y1 - b.y0);
  x.clip();
  draw();
  x.restore();
}
export const gco = (b: BlendMode): GlobalCompositeOperation => (b === "normal" ? "source-over" : b === "add" ? "lighter" : b === "erase" ? "destination-out" : b);
/** A layer's blending mode: one the canvas draws itself (a BlendMode), or any other of the original's list, by its id. */
export type LayerBlend = string;
export const isNativeBlend = (b: string): b is BlendMode => (BLEND_MODES as readonly string[]).includes(b);
/** A layer mode's name, as its list shows it. */
export const layerBlendName = (b: string): string => (isNativeBlend(b) ? BLEND_NAMES[b] : (LAYER_BLEND_NAMES.get(b) ?? b));
/** Whether a kept id is a layer mode this space has. */
export const knownLayerBlend = (b: unknown): b is LayerBlend => typeof b === "string" && (isNativeBlend(b) || LAYER_BLEND_NAMES.has(b));
/**
 * The layer picture `img` drawn onto `x` in the box `b` (the same place in both), at `opacity`, by the layer's mode: the canvas's own
 * where it has the mode, else pixel by pixel as the original composites a layer.
 */
export function drawBlended(x: Ctx, img: CanvasImageSource, blend: LayerBlend, opacity: number, b: Box): void {
  const w = b.x1 - b.x0, h = b.y1 - b.y0;
  if (w <= 0 || h <= 0) return;
  x.save();
  if (isNativeBlend(blend)) {
    x.globalAlpha = opacity;
    x.globalCompositeOperation = gco(blend);
    x.drawImage(img, b.x0, b.y0, w, h, b.x0, b.y0, w, h);
  } else {
    const t = makeCanvas(w, h), tx = t.getContext("2d", { willReadFrequently: true })!;
    tx.drawImage(img, b.x0, b.y0, w, h, 0, 0, w, h);
    const under = x.getImageData(b.x0, b.y0, w, h);
    blendLayer(under.data, tx.getImageData(0, 0, w, h).data, blend, opacity);
    x.putImageData(under, b.x0, b.y0);
  }
  x.restore();
}

/** The largest side of a painting, in px (one 8192 × 8192 layer is about 256 MB). */
export const MAX_SIDE = 8192;

/** What a mask does to its layer. */
export type MaskKind = "transparency" | "filter" | "overlay" | "transform" | "selection" | "colorize";
/** A filter as a layer or mask keeps it: which, and its values. */
export interface FilterSettings {
  /** The original's id of the filter. */
  id: string;
  /** Its settings: numbers, choices, ticks, colours and curves (as the original writes them). */
  values: Record<string, number | string | boolean>;
  /** A filter of the original's that canvast has not: its settings as the original wrote them (kept to be written back; it changes nothing here). */
  raw?: { xml: string; version: string };
}

/** A colorize mask's results: its colouring (and what made it), its prefiltered source shown while editing (and what made that). */
export interface ColorizeState {
  coloring: Canvas | null;
  /** The layer's and the key strokes' versions, and the options, the colouring was made from. */
  parentRev: number;
  keyRev: number;
  sig: string;
  filtered: Canvas | null;
  filterRev: number;
  filterSig: string;
}
/** What the prefiltered source depends on among a colorize mask's options. */
export const filterSig = (c: ColorizeMeta): string => `${c.edgeDetection}|${c.edgeSize}|${c.fuzzyRadius}|${c.limit}`;

/** A layer's metadata fields, as the original's Edit metadata window's Dublin Core page has them. */
export const LAYER_INFO = ["creator", "publisher", "rights", "date", "title", "description"] as const;

export interface LayerMeta {
  id: string;
  name: string;
  /**
   * paint: pixels; group: layers; fill: one colour everywhere; filter: a filter of what is under it; clone: what another layer shows;
   * file: a picture of the library; vector: the app's own vector items, drawn by the app; mask: one of a layer's masks (in its `masks`).
   */
  kind: "paint" | "group" | "fill" | "filter" | "clone" | "file" | "vector" | "mask";
  /** A fill layer's colour, or a colour overlay mask's. */
  fill?: string;
  /** A fill layer's generator in place of its colour (one of the original's: its id, as `gen:<id>`, and its settings). */
  gen?: FilterSettings;
  /** A filter layer's or filter mask's filter. */
  filter?: FilterSettings;
  /** The layer a clone layer shows. */
  source?: string;
  /** Its metadata, as the original's Dublin Core page: creator, publisher, rights, date, title, description (Edit metadata). */
  info?: Partial<Record<(typeof LAYER_INFO)[number], string>>;
  /** Its active channels, red, green, blue and alpha (the original's Active Channels); missing: all on. */
  channels?: readonly boolean[];
  /** Where a clone layer shows what it copies, or a file layer its picture, px from where it is (a Clones Array's clones, the Move tool). */
  cloneAt?: { x: number; y: number };
  /** A file layer's library item. */
  file?: string;
  /** A file layer's path from the painting, as the original's file wrote it, while its file is not in the library (written back as it was). */
  fileSource?: string;
  /** A vector layer's items, as the app keeps them (JSON the package does not read: the host draws and edits them). */
  vector?: string;
  /** A group drawn with the layers under it, not on its own first (its layers' blend modes reach what is under it). */
  passThrough?: boolean;
  /** A layer's masks, the lowest (first applied) first. */
  masks?: LayerMeta[];
  /** What this mask does (kind mask). */
  mask?: MaskKind;
  /** A colorize mask's key strokes and options (its key strokes' pixels are its own). */
  colorize?: ColorizeMeta;
  /**
   * A transform mask's move, scale and turn (degrees), about the painting's centre; as the original's free transform also its shear, its
   * turns about X and Y (radians) seen from the camera's height, its box's turn (radians), its centre before (px; the painting's centre
   * when missing) and its four-point perspective (a matrix, in place of the turns).
   */
  transform?: { dx: number; dy: number; sx: number; sy: number; angle: number; shx?: number; shy?: number; ax?: number; ay?: number; cam?: number; br?: number; oc?: readonly [number, number]; persp?: readonly number[] };
  visible: boolean;
  locked: boolean;
  /** Paint only where the layer has paint already. */
  alphaLock: boolean;
  /** Shown only where the layers under it (in its group) have paint: a clipping layer. */
  inherit?: boolean;
  /** Its layer style (effects made from its shape), as the original's. */
  style?: LayerStyle;
  /** A colour label, 1 to 8 (none: 0 or absent), to find layers by. */
  label?: number;
  opacity: number;
  blend: LayerBlend;
  /** A paint layer's squares (their versions). */
  tiles?: TileMap;
  /**
   * A paint layer's pixels outside the painting, as the original keeps a layer's pixels wherever they are: squares of `TILE` px at their
   * place (any side of the painting, the column or row it ends in too), holding only what is outside. A move, a transform or a bigger
   * canvas brings them back; a crop lets them go, as the original's.
   */
  beyond?: TileMap;
  /** A group's layers, the lowest first. */
  children?: LayerMeta[];
}

/** The state of a painting at one moment: what undo and redo go back to. */
interface Snapshot {
  nodes: LayerMeta[];
  active: string;
  selection: number | null;
  /** The painting assistants' handles and list (what the original's undo keeps of them). */
  assists: AssistLayout;
  /** The reference images (their pictures are kept apart, by key). */
  refImages: RefImage[];
  /** The guides' places (what the original's undo keeps of them: not whether they show, snap or are locked). */
  guides: { h: number[]; v: number[] };
  /** The colour under the layers. */
  background: Rgba;
  refs: number;
}

interface Step {
  title: string;
  before: Snapshot;
  after: Snapshot;
  /** Strokes it painted (the recorder counts them). */
  strokes: number;
  /** The next change with this key is merged into it. */
  merge?: string;
  /** A step not made yet (`later`): what makes it, run only when an undo goes back past what came after it. */
  later?: () => void;
  /** When it began and ended (ms; a stroke begins when it is first painted): cumulative undo groups steps by them. */
  time: number;
  end: number;
  /** The picture where the step changed it, as it was before (`before`) and after (`after`, kept when it is undone): an undo or a redo of
   *  the newest step puts it back, as nothing else changed since, instead of putting the layers together again there. */
  pics?: { before: Map<string, Canvas>; after: Map<string, Canvas> | null; /** the look's `epoch` they were kept in: another, and they are old */ epoch: number };
}

/** Cumulative undo, as the original's: older strokes merged into fewer steps (times in ms). */
export interface CumulativeUndo {
  /** Strokes older than this are merged. */
  timeout: number;
  /** The newest strokes never merged. */
  exclude: number;
  /** The most time between two strokes of one group. */
  separation: number;
  /** The longest a group lasts. */
  duration: number;
}
export const CUMULATIVE_DEFAULTS: CumulativeUndo = { timeout: 5000, exclude: 10, separation: 1000, duration: 5000 };

export interface Checkpoint {
  id: string;
  name: string;
  at: number;
  /** The layer as it was then, with all it holds: its settings, its pixels, its masks, a group's layers (their squares shared, not copied). */
  node: LayerMeta;
  /** How it looked then, small. */
  /** Its small picture, kept as pixels (a canvas the browser takes back would come back empty). */
  pic: ImageData;
}

export type SelectMode = "replace" | "add" | "subtract" | "intersect" | "xor";
export const SELECT_MODES: readonly SelectMode[] = ["replace", "add", "subtract", "intersect", "xor"];

/** What a stroke paints with. */
export interface StrokeStyle {
  brush: Brush;
  size: number;
  opacity: number;
  colour: string;
  erase: boolean;
  curve: Curve;
  /** How the stroke mixes with the layer (normal when left out): the canvas's own mode, or any other of the original's, by its id. */
  blend?: LayerBlend;
  /** A turn of the tip in degrees, counter-clockwise, added to the stroke's own direction. */
  angle?: number;
  /** The view's zoom (for the pen's speed, measured on the screen) and turn in degrees (brushes keep their angle to the screen). */
  zoom?: number;
  view?: number;
  /**
   * The painting this stroke is painted on is this many times the size of the one it stands for (a big brush's quick preview, on a small
   * copy, with its points, size and texture made as small): what the brush measures in pixels (its spacing, the distance its sensors
   * read, a masking brush's or a line's width) is made as small too, and its chances are the full painting's, so it lays the same dabs.
   */
  scale?: number;
  /** The second colour (for the brush's Mix) and the gradient in use with its colours put in (for its Source). */
  second?: string;
  gradient?: Gradient | null;
  /** The current pattern's name (for a brush whose colours come from it). */
  pattern?: string;
  /** The clone brush's source: how far the paint it copies is from where it lays it, the source point, and the layer it was picked on. */
  clone?: { offset: readonly [number, number]; at: readonly [number, number]; layer: string };
  /** The Multibrush tool's transforms: each point of the stroke painted once through each (left out: once, as it is). */
  hands?: readonly Hand[];
}


/** How many undo steps a painting keeps unless told otherwise (`undoKept`). */
const UNDO_KEPT = 200;
/**
 * The most memory undo and redo may hold, in bytes, whatever the number of steps: past it the oldest steps go first (one is always kept),
 * so painting big for a long time never fills the computer's memory.
 */
export const UNDO_BYTES = 384 * 1024 * 1024;

/** Told when the browser gave a canvas back empty after taking its pixels (the graphics card ran short): its owner draws it again. */
const restoredFns = new Set<(c: Canvas) => void>();
export const onCanvasRestored = (fn: (c: Canvas) => void): (() => void) => {
  restoredFns.add(fn);
  return () => void restoredFns.delete(fn);
};
export const makeCanvas = (w: number, h: number): Canvas => {
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.ceil(w));
  c.height = Math.max(1, Math.ceil(h));
  c.addEventListener("contextrestored", () => restoredFns.forEach((fn) => fn(c)));
  return c;
};
export const ctxOf = (c: Canvas): Ctx => c.getContext("2d", { willReadFrequently: false })!;
/** A canvas let go of: its pixels given back at once (a browser keeps them until it cleans up, long after, for a big painting gigabytes). */
const freeCanvas = (c: Canvas | null | undefined): void => {
  if (c) (c.width = 0), (c.height = 0);
};
/** All of a canvas's pixels. */
const readAll = (c: Canvas): ImageData => ctxOf(c).getImageData(0, 0, c.width, c.height);
/** A canvas holding pixels kept in memory. */
const canvasOf = (d: ImageData): Canvas => {
  const c = makeCanvas(d.width, d.height);
  ctxOf(c).putImageData(d, 0, 0);
  return c;
};
/** A picture of a painting's size cut into its squares, only those with paint (a layer read from a file, before it joins the painting). */
export function squaresOf(c: Canvas): Map<string, ImageData> {
  const out = new Map<string, ImageData>(), x = ctxOf(c);
  for (const k of tilesIn(0, 0, c.width, c.height, c.width, c.height)) {
    const [tx, ty] = tileOf(k);
    const t = x.getImageData(tx * TILE, ty * TILE, Math.min(TILE, c.width - tx * TILE), Math.min(TILE, c.height - ty * TILE));
    if (!isEmpty(t)) out.set(k, t);
  }
  return out;
}
/**
 * The squares with paint of pixels placed at (`left`, `top`) in a painting of `W` × `H` (the painting's own size and place when left
 * out), cut from them as they are: no canvas between, so nothing is rounded, and nothing of the painting's size is made.
 */
export function squaresOfImage(img: ImageData, left = 0, top = 0, W = img.width, H = img.height): Map<string, ImageData> {
  const out = new Map<string, ImageData>(), src = img.data, iw = img.width;
  const x0 = Math.max(0, left), y0 = Math.max(0, top), x1 = Math.min(W, left + iw), y1 = Math.min(H, top + img.height);
  if (x1 <= x0 || y1 <= y0) return out;
  for (const k of tilesIn(x0, y0, x1, y1, W, H)) {
    const [tx, ty] = tileOf(k), sx = tx * TILE, sy = ty * TILE, w = Math.min(TILE, W - sx), h = Math.min(TILE, H - sy);
    const t = new ImageData(w, h), d = t.data;
    const cx0 = Math.max(x0, sx), cx1 = Math.min(x1, sx + w), cy0 = Math.max(y0, sy), cy1 = Math.min(y1, sy + h);
    for (let y = cy0; y < cy1; y++) {
      const from = ((y - top) * iw + (cx0 - left)) * 4;
      d.set(src.subarray(from, from + (cx1 - cx0) * 4), ((y - sy) * w + (cx0 - sx)) * 4);
    }
    if (!isEmpty(t)) out.set(k, t);
  }
  return out;
}
const isEmpty = (d: ImageData): boolean => {
  const a = d.data;
  for (let i = 3; i < a.length; i += 4) if (a[i]) return false;
  return true;
};

const cloneMeta = (n: LayerMeta): LayerMeta => ({
  ...n,
  ...(n.tiles ? { tiles: new Map(n.tiles) } : {}),
  ...(n.beyond ? { beyond: new Map(n.beyond) } : {}),
  ...(n.children ? { children: n.children.map(cloneMeta) } : {}),
  ...(n.masks ? { masks: n.masks.map(cloneMeta) } : {}),
  ...(n.filter ? { filter: { ...n.filter, values: { ...n.filter.values } } } : {}),
  ...(n.transform ? { transform: { ...n.transform } } : {}),
  ...(n.style ? { style: structuredClone(n.style) } : {}),
  ...(n.colorize ? { colorize: { ...n.colorize, strokes: n.colorize.strokes.map((s) => ({ ...s })) } } : {}),
});
/** Whether two layers are the same: their settings, and every pixel layer in them holding the same squares. */
function sameNode(a: LayerMeta, b: LayerMeta): boolean {
  const plain = (n: LayerMeta): string => JSON.stringify(n, (k, v) => (k === "tiles" || k === "beyond" || k === "children" || k === "masks" ? undefined : v));
  if (plain(a) !== plain(b)) return false;
  const ta = a.tiles, tb = b.tiles;
  if (!!ta !== !!tb || (ta && tb && (ta.size !== tb.size || [...ta].some(([k, v]) => tb.get(k) !== v)))) return false;
  const ba = a.beyond ?? new Map(), bb = b.beyond ?? new Map();
  if (ba.size !== bb.size || [...ba].some(([k, v]) => bb.get(k) !== v)) return false;
  const kids = (x?: LayerMeta[], y?: LayerMeta[]): boolean => (x?.length ?? 0) === (y?.length ?? 0) && (x ?? []).every((n, i) => sameNode(n, y![i]!));
  return kids(a.children, b.children) && kids(a.masks, b.masks);
}
/** Every node, a layer's masks after it (what keeps pixels: paint layers, transparency and selection masks, has `tiles`). */
function* walk(nodes: readonly LayerMeta[]): Generator<LayerMeta> {
  for (const n of nodes) {
    yield n;
    if (n.masks) yield* walk(n.masks);
    if (n.children) yield* walk(n.children);
  }
}
/** A mask that keeps pixels of its own (its alpha is how much shows, or what is selected). */
/** Runs a filter on a sheet's box (set by the filters' module, which needs the painting's types: kept apart to stay one way round). */
let filterRunner: ((src: Canvas, f: FilterSettings, b: Box) => ImageData) | null = null;
export const setFilterRunner = (f: typeof filterRunner): void => void (filterRunner = f);
/** The pictures the app draws for a painting's layers (its file layers', its vector layers'), made before an opened file is first drawn. */
let pictureLoader: ((p: Painting) => Promise<void>) | null = null;
export const setPictureLoader = (f: typeof pictureLoader): void => void (pictureLoader = f);
/** Counts the resources read (a pattern, a gradient), so a generated fill layer drawn while one was missing is drawn again. */
let resourcesRead = 0;
export const resourceRead = (): void => void resourcesRead++;
/** How far round a box a filter reads (Infinity: the whole picture): set by the filters' module. */
let filterReach: (f: FilterSettings) => number = () => 0;
export const setFilterReach = (f: typeof filterReach): void => void (filterReach = f);
/** A filter's settings on a copy `k` times the painting's size (its sizes in px made as small), as the original's filters take them at a
 *  level of detail: set by the filters' module. */
let filterSmall: (f: FilterSettings, k: number) => FilterSettings = (f) => f;
export const setFilterSmall = (f: typeof filterSmall): void => void (filterSmall = f);

/** A mask kind that keeps pixels (a filter mask, where its filter shows: white everywhere, or the selection it was made with, as the original). */
/** The global selection, painted on as a selection mask (the Layers panel's Selection row). */
export const SELECTION_NODE: LayerMeta = { id: "selection", name: "Selection", kind: "mask", mask: "selection", visible: true, locked: false, alphaLock: false, opacity: 1, blend: "normal" };
export const maskHasPixels = (m: MaskKind | undefined): boolean => m === "transparency" || m === "selection" || m === "colorize" || m === "filter";

let idCounter = 0;
export const newId = (prefix: string): string => `${prefix}${Date.now().toString(36)}${(idCounter++).toString(36)}`;

/** A painting's Document Information (the original's about fields and author). Dates are ISO strings ("" when not known). */
export interface DocInfo {
  title: string;
  subject: string;
  keywords: string;
  license: string;
  description: string;
  created: string;
  modified: string;
  revision: number;
  editSecs: number;
  author: Record<string, string>;
}
export const DOC_INFO_TEXTS = ["title", "subject", "keywords", "license", "description"] as const;
export const AUTHOR_FIELDS = [["nickname", "Nickname"], ["first", "First Name"], ["last", "Last Name"], ["initials", "Initials"], ["title", "Title"], ["position", "Position"], ["company", "Company"], ["contact", "Contact"]] as const;
export const newDocInfo = (created = new Date().toISOString()): DocInfo => ({ title: "", subject: "", keywords: "", license: "", description: "", created, modified: "", revision: 0, editSecs: 0, author: {} });
/** Document Information read from a file (anything unreadable left out). */
export function readDocInfo(raw: unknown): DocInfo {
  const d = newDocInfo(""), o = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const text = (v: unknown, max: number): string => (typeof v === "string" ? v.slice(0, max) : "");
  for (const k of DOC_INFO_TEXTS) d[k] = text(o[k], k === "description" ? 4000 : 300);
  d.created = text(o["created"], 40);
  d.modified = text(o["modified"], 40);
  d.revision = Number.isInteger(o["revision"]) && (o["revision"] as number) >= 0 ? (o["revision"] as number) : 0;
  d.editSecs = typeof o["editSecs"] === "number" && o["editSecs"] >= 0 ? Math.round(o["editSecs"]) : 0;
  const a = o["author"] && typeof o["author"] === "object" ? (o["author"] as Record<string, unknown>) : {};
  for (const [k] of AUTHOR_FIELDS) if (typeof a[k] === "string" && a[k]) d.author[k] = (a[k] as string).slice(0, 200);
  return d;
}

/**
 * The most memory the layers' whole pictures may take together, in bytes. A layer's pixels are kept once, as its squares (only where it
 * has paint); its whole picture is made from them when something works on it, and let go again, the least lately used first, while they
 * take more than this. A painting of many large layers then never fills the computer's memory.
 */
// (the layers under the one painted come from one picture kept while idle, and a layer let go is drawn from its squares in one piece
// for the part needed: the layers let go cost a stroke nothing, so this stays low)
/** The size of the pieces the painting is drawn in where it is drawn a piece at a time (larger than a layer's squares: fewer draws). */
const BLOCK = 256;
/** The side of a masked layer's kept squares, px, and how many of them are kept at most (about 512 MB of RGBA): small enough that a
 *  stroke's step, which makes the squares it reaches, makes little more than it needs, and fits many layers' squares at once. */
/** The most bytes the preview's small copy's layers may take (a whole picture each): past it, the copy is made smaller again, never refused. */
const PREVIEW_MOST = 384 * 1024 * 1024;
const MASKED_SQ = 256;
const MASKED_MOST = 2048;
export const LAYER_PICS_BYTES = 128 * 1024 * 1024;
/**
 * How much the layers' whole pictures may take, from the memory the device says it has (`navigator.deviceMemory` in GB, Chromium only, 8
 * at most): 128 MB with 2 GB or less, 256 MB with 4, 1 GB with 8 or more, 512 MB where it is not told. The layers over the one painted are
 * drawn at every undo, redo and stroke step; made from their squares each time, a painting of thirty A4 layers took a third of a second a
 * step where the original takes next to none.
 */
export function layerPicsFor(gb: number | undefined): number {
  const mb = gb === undefined ? 512 : gb <= 2 ? 128 : gb <= 4 ? 256 : 1024;
  return mb * 1024 * 1024;
}

/** The layers' whole pictures by id: one let go (`cool`) is made again from its squares when it is asked for. */
/**
 * A lightness colour smudge brush's paint on a layer: its colours alone (unlit) as exact numbers, and its height (a grey and how much
 * paint, two bytes a pixel), with the layer's change count it was kept at. `fill`: a small copy's height read from the full painting's
 * where a dab first reaches (`Painting.thickInto`).
 */
interface ThickPaint {
  rev: number;
  colour: ExactPixels;
  height: Uint8ClampedArray;
  fill?: (b: Box) => void;
}
/** A colour smudge dab's coverage as exact numbers, kept for the next dab. */
let smudgeA = new Float64Array(0);
/** A colour smudge dab's shape, kept for the next dab: written again unless it is made from the same kept box (`boxKept`) the same way. */
let smudgeM = new Float32Array(0);
let smudgeFrom: { cov: Float64Array; sharp: number | null; soft: number } | null = null;

export class LayerPics extends Map<string, Canvas> {
  private readonly cold = new Set<string>();
  private readonly used = new Map<string, number>();
  private clock = 0;
  constructor(private readonly build: (id: string) => Canvas | undefined) {
    super();
  }
  override get(id: string): Canvas | undefined {
    let c = super.get(id);
    if (!c && this.cold.has(id)) {
      this.cold.delete(id);
      c = this.build(id);
      if (c) super.set(id, c);
    }
    if (c) this.used.set(id, ++this.clock);
    return c;
  }
  /** The whole picture only if it is there now (never made from the squares). */
  peek(id: string): Canvas | undefined {
    return super.get(id);
  }
  override has(id: string): boolean {
    return super.has(id) || this.cold.has(id);
  }
  override set(id: string, c: Canvas): this {
    this.cold.delete(id);
    this.used.set(id, ++this.clock);
    return super.set(id, c);
  }
  override delete(id: string): boolean {
    this.cold.delete(id);
    this.used.delete(id);
    return super.delete(id);
  }
  override clear(): void {
    this.cold.clear();
    this.used.clear();
    super.clear();
  }
  isCold(id: string): boolean {
    return this.cold.has(id);
  }
  /** Let a whole picture go: it is made again from the squares when asked for. */
  cool(id: string): void {
    if (!super.has(id)) return;
    freeCanvas(super.get(id));
    super.delete(id);
    this.used.delete(id);
    this.cold.add(id);
  }
  /** A layer whose whole picture is made from its squares only when asked for (a layer read from a file). */
  coldSet(id: string): void {
    super.delete(id);
    this.used.delete(id);
    this.cold.add(id);
  }
  /** Every layer with a picture, there now or let go. */
  ids(): string[] {
    return [...super.keys(), ...this.cold];
  }
  /** The whole pictures there now, the least lately used first. */
  byUse(): string[] {
    return [...super.keys()].sort((a, b) => (this.used.get(a) ?? 0) - (this.used.get(b) ?? 0));
  }
}

export class Painting {
  readonly width: number;
  readonly height: number;
  /** The layers, the lowest first. */
  nodes: LayerMeta[] = [];
  private activeId = "";
  /** The layer painted on. Another one picked: what is kept under it is made again while the app is idle (else the first stroke there
   *  waits for it). */
  get active(): string {
    return this.activeId;
  }
  set active(id: string) {
    if (id === this.activeId) return;
    this.activeId = id;
    if (!this.stand && !this.unready && !this.disposed) this.warmUnder();
  }
  readonly canvases: LayerPics = new LayerPics((id) => this.buildPic(id));
  layerPicsBytes = layerPicsFor(typeof navigator === "undefined" ? undefined : (navigator as { deviceMemory?: number }).deviceMemory);
  /** What is selected (its alpha), or null: everything. */
  selection: Canvas | null = null;
  /** Pixels per inch (what print sizes and the image's properties go by). */
  resolution = 72;
  /** The colour under every layer, straight RGBA 0..255 (clear at first): what the original calls the image's background colour, its projection's default pixel. */
  background: Rgba = [0, 0, 0, 0];
  /**
   * The colour profile of a .kra file it was opened from, when the file keeps 8-bit RGBA under another profile than canvast's sRGB (its
   * pixels are read as they are, so they are written back under it): its name, as the original names it, and its bytes. Null: sRGB.
   */
  profile: { name: string; icc: Uint8Array } | null = null;
  // (versions are kept as plain pixels in memory, not as canvases: the browser may throw a canvas's pixels away when the graphics card
  // runs short, and a version must never change; a layer's canvas that loses its pixels is drawn again from them)
  private readonly bank = new TileBank<ImageData>(undefined, (t) => t.data.byteLength);
  // (a selection is kept whole, the painting's size: counted in what undo holds, as the layers' squares are)
  private readonly selBank = new TileBank<ImageData>(undefined, (t) => t.data.byteLength);
  private selVersion: number | null = null;
  private head: Snapshot;
  /**
   * How many times smaller than the painting it was made from this one is (1: not a small copy): its filter layers' and masks' and its
   * layers' styles' sizes in px made as small, as the original draws them at a level of detail (kis_filter_mask.cpp, the layer style
   * filter environment), so a small copy looks as the painting does, only less sharp.
   */
  lod = 1;
  private readonly smallFx = new WeakMap<object, FilterSettings | LayerStyle>();
  /** A filter's settings as this painting draws them (made small in a small copy). */
  private fx(f: FilterSettings): FilterSettings {
    if (this.lod >= 1) return f;
    let out = this.smallFx.get(f) as FilterSettings | undefined;
    if (!out) this.smallFx.set(f, (out = filterSmall(f, this.lod)));
    return out;
  }
  /** A layer's style as this painting draws it (made small in a small copy). */
  private sty(st: LayerStyle): LayerStyle {
    if (this.lod >= 1) return st;
    let out = this.smallFx.get(st) as LayerStyle | undefined;
    if (!out) this.smallFx.set(st, (out = smallStyle(st, this.lod)));
    return out;
  }
  private readonly undoSteps: Step[] = [];
  private readonly redoSteps: Step[] = [];
  readonly checkpoints = new Map<string, Checkpoint[]>();
  /** The picture of every visible layer together (what is shown and saved). */
  private readonly compCanvas: Canvas;
  /** The whole picture, as the layers make it (what is still to be drawn in bands, `drawingLater`, drawn first). */
  get comp(): Canvas {
    this.drawPending();
    return this.compCanvas;
  }
  /**
   * The picture as it is shown now, for what follows it as it changes (the view, the panels' small pictures): where a kept result is
   * still being drawn in bands (`drawingLater`) it shows the tool's preview, each band given to them (`onChange`) as it is drawn.
   */
  get shownComp(): Canvas {
    return this.compCanvas;
  }
  /** While set (`drawingLater`): where the picture must be drawn again is left to the bands of `pending`. */
  private deferDraw = false;
  /** What is still to be drawn in full, a band at a time (`drawingLater`): the box, the layers that see the change (null: not known), the
   *  rows done so far from the top. */
  private pending: { box: Box; readers: Set<LayerMeta> | null; y: number; raw: Box | null } | null = null;
  private pendingWait = 0;
  /** For tests: where the picture is still to be drawn in bands (null: nowhere). */
  get pendingBox(): Box | null {
    const q = this.pending;
    return q ? { ...q.box, y0: Math.max(q.box.y0, q.y) } : null;
  }
  /**
   * `fn` (a tool's result kept while its preview is shown: a move let go, a transform kept) with the picture drawn again in full only
   * after it, in bands with a moment for the app between two, as the original finishes its full-size work on its worker threads while
   * the preview stays shown: the same pixels, as the layers are already what they now are. Whatever reads the picture (`comp`) first
   * draws what is left at once; a new preview shown (`showSmall`) leaves it to be drawn with that one's result.
   */
  drawingLater<T>(fn: () => T): T {
    const was = this.deferDraw;
    this.deferDraw = true;
    try {
      return fn();
    } finally {
      this.deferDraw = was;
      if (this.pending && !was && !this.pendingWait && !this.disposed) this.pendingWait = setTimeout(() => this.drawBand(), 0) as unknown as number;
    }
  }
  /** A box left to the bands (grown by what the change reaches: `b`, its `readers`). */
  private defer(b: Box, readers: ReadonlySet<LayerMeta> | null, raw: Box | null = null): void {
    const q = this.pending;
    if (!q) {
      this.pending = { box: { ...b }, readers: readers ? new Set(readers) : null, y: b.y0, raw: raw && { ...raw } };
      return;
    }
    // (what is left, with the new box, drawn from its top again)
    const box = unite({ ...q.box, y0: Math.max(q.box.y0, q.y) }, b)!;
    q.box = box;
    q.y = box.y0;
    q.readers = q.readers && readers ? new Set([...q.readers, ...readers]) : null;
    q.raw = q.raw && raw ? unite(q.raw, raw) : null;
  }
  /** One band of what is left drawn in full, the next one after a moment for the app. */
  private drawBand(): void {
    this.pendingWait = 0;
    const q = this.pending;
    if (!q || this.disposed) return;
    const t0 = performance.now();
    // (bands on the squares' rows, as many as fit in about a frame: the same pixels as all at once)
    do {
      const band = { x0: q.box.x0, y0: q.y, x1: q.box.x1, y1: Math.min(q.box.y1, (Math.floor(q.y / BLOCK) + 1) * BLOCK) };
      // (a filter reading all of what is under it: all of it at once, as it reads past any band)
      // (the change's own box with it: what is kept under such a filter drawn again only there, `drawOverWide`)
      const all = this.wide(q.readers);
      if (all) band.y1 = q.box.y1;
      this.drawComp(band, q.readers, all ? q.raw : null);
      this.onChange(band);
      q.y = band.y1;
    } while (q.y < q.box.y1 && performance.now() - t0 < 12);
    if (q.y < q.box.y1) return void (this.pendingWait = setTimeout(() => this.drawBand(), 0) as unknown as number);
    this.donePending(q);
  }
  /** All that is left of `pending` drawn now (the picture read, the view hidden). */
  drawPending(): void {
    const q = this.pending;
    if (!q) return;
    if (this.pendingWait) clearTimeout(this.pendingWait), (this.pendingWait = 0);
    if (q.y < q.box.y1) {
      const rest = { ...q.box, y0: q.y };
      this.drawComp(rest, q.readers, q.y === q.box.y0 ? q.raw : null);
      this.onChange(rest);
    }
    this.donePending(q);
  }
  /**
   * What is still to be drawn in bands left rough instead (`showSmall`'s): a tool's new preview shown over all of the painting, whose
   * result, kept, draws it in full with its own (`settle`). A band drawn meanwhile showed the picture without the preview for a frame.
   */
  leavePending(): void {
    const q = this.pending;
    if (!q) return;
    if (this.pendingWait) clearTimeout(this.pendingWait), (this.pendingWait = 0);
    this.rough = unite(this.rough, { ...q.box, y0: Math.max(q.box.y0, q.y) });
    this.pending = null;
  }
  private donePending(q: NonNullable<Painting["pending"]>): void {
    this.pending = null;
    const r = this.rough;
    if (r && r.x0 >= q.box.x0 && r.y0 >= q.box.y0 && r.x1 <= q.box.x1 && r.y1 <= q.box.y1) this.rough = null;
    if (!this.stand) this.warmUnder();
  }
  /**
   * For tests: how many pixels of the picture differ (by more than 2 in a channel) from the picture made again from the layers, and the
   * box they are in; the picture, what was kept to undo with and what it says of itself are left as they were.
   */
  staleness(): { pixels: number; box: Box | null } {
    const old = readAll(this.compCanvas), was = old.data, epoch = this.epoch, rough = this.rough, pics = this.beforePics, onChange = this.onChange;
    this.beforePics = null;
    this.onChange = () => {};
    // (made again as all the layers draw it, without what is kept under a filter layer reading all: the same pixels, or they show here)
    this.plainDraw = true;
    try {
      this.recompose(null);
    } finally {
      this.plainDraw = false;
    }
    const now = readAll(this.compCanvas).data, w = this.width;
    ctxOf(this.compCanvas).putImageData(old, 0, 0);
    this.epoch = epoch;
    this.rough = rough;
    this.beforePics = pics;
    this.onChange = onChange;
    let pixels = 0, box: Box | null = null;
    for (let i = 0; i < now.length; i += 4) {
      if (Math.abs(now[i]! - was[i]!) <= 2 && Math.abs(now[i + 1]! - was[i + 1]!) <= 2 && Math.abs(now[i + 2]! - was[i + 2]!) <= 2 && Math.abs(now[i + 3]! - was[i + 3]!) <= 2) continue;
      pixels++;
      const x = (i >> 2) % w, y = Math.floor((i >> 2) / w);
      box = unite(box, { x0: x, y0: y, x1: x + 1, y1: y + 1 });
    }
    return { pixels, box };
  }
  /** The layers, the lowest first, as they are now (for a view that puts them together itself). */
  get tree(): readonly LayerMeta[] {
    return this.nodes;
  }
  /** A pixel layer's or mask's pixels as they show now (a stroke being painted on it included). */
  sourceOf(id: string): Canvas | null {
    return (this.stand?.id === id ? this.standPic(null) : this.canvases.get(id)) ?? null;
  }
  /** How many times a layer's or mask's pixels changed (a view that keeps its own copy sends only what moved on). */
  revOf(id: string): number {
    return this.revs.get(id) ?? 0;
  }
  private readonly revs = new Map<string, number>();
  /** Each colorize mask's results, made by its Update (not undone): its colouring, its prefiltered source, and what they were made from. */
  readonly colorizing = new Map<string, ColorizeState>();
  /** A lightness colour smudge brush's paint kept between its strokes on a layer (as the original's): the colours alone and the paint's
   *  height (grey and alpha a pixel), good only while the layer is at `rev` (anything else that changes it starts them again). */
  readonly thickPaint = new Map<string, ThickPaint>();
  private bump(id: string): void {
    this.revs.set(id, (this.revs.get(id) ?? 0) + 1);
  }
  /** A sheet a stroke is shown on (it holds the layer's pixels only where the stroke went). */
  isScratch(c: Canvas | null): boolean {
    return !!c && !!this.scratchPair && (this.scratchPair[0] === c || this.scratchPair[1] === c);
  }
  /** Whether a layer is left out for now (a peek at another). */
  peeked(id: string): boolean {
    return this.peek.has(id);
  }
  /** Strokes painted and not undone (the recorder's count). */
  strokes = 0;
  /** What the painting is now: another object after every change, undo and redo (to tell whether it changed since). */
  get revision(): object {
    return this.head;
  }
  /** Called after every change with the box that changed (null: all of it). */
  onChange: (box: Box | null) => void = () => undefined;
  /** How many undo steps are kept (Settings > Painting). */
  undoKept = UNDO_KEPT;
  undoBytes = UNDO_BYTES;
  /** The bytes undo and redo hold beyond the layers as they are now. */
  /** Where the painting's memory goes, in MB: its squares (with undo's), the whole layers kept ready, and the sheets of its own size. */
  memoryParts(): { squares: number; history: number; ready: number; sheets: number; masked: number; pictures: number } {
    const mb = (b: number): number => Math.round(b / 1048576), one = this.width * this.height * 4;
    const sheets = 1 + (this.scratchPair ? 2 : 0) + (this.under ? 1 : 0) + this.inner.size + this.groupPool.length;
    let pictures = 0;
    for (const c of this.images.values()) pictures += c.width * c.height * 4;
    return { squares: mb(this.bank.bytes + this.selBank.bytes), history: mb(this.historyBytes()), ready: mb(this.canvases.size * one), sheets: mb(sheets * one), masked: mb(this.maskedCount * MASKED_SQ * MASKED_SQ * 4), pictures: mb(pictures) };
  }
  historyBytes(): number {
    let now = this.selVersion === null ? 0 : (this.selBank.get(this.selVersion)?.data.byteLength ?? 0);
    for (const n of walk(this.nodes)) if (n.tiles) now += this.bank.bytesOf(n.tiles);
    return Math.max(0, this.bank.bytes + this.selBank.bytes - now);
  }
  /** The oldest steps let go while there are more than the steps kept, or than the memory undo may hold. */
  private trimHistory(): void {
    while (this.undoSteps.length > this.undoKept) this.dropStep(this.undoSteps.shift()!);
    // (all that is kept fits: nothing to count. Else the layers as they are now are counted once; dropping steps changes only the rest)
    const all = (): number => this.bank.bytes + this.selBank.bytes;
    if (all() <= this.undoBytes) return;
    const now = all() - this.historyBytes();
    while (this.undoSteps.length > 1 && all() - now > this.undoBytes) this.dropStep(this.undoSteps.shift()!);
  }
  /** Cumulative undo, when on (the Undo History panel's menu). */
  cumulative: CumulativeUndo | null = null;
  /** When the stroke now painted began (its step's time). */
  private strokeAt: number | null = null;
  /** A layer shown in place of a layer's own pixels while a stroke is painted. */
  private stand: { id: string; canvas: Canvas; ensure?: (b: Box | null) => void } | null = null;
  /**
   * Layers a tool changes in their own pictures while it is dragged (a transform), under the top layer `top`: drawn as they are at each
   * step, never from what is kept of them, and what is under `top` kept as for a stroke, so a step draws only them and those over them.
   */
  private held: { top: string; ids: ReadonlySet<string> } | null = null;
  /** The layers a tool is changing as it is dragged (null: none now); `recompose(box, false)` then draws only from `top` up. */
  hold(top: string | null, ids: Iterable<string> = []): void {
    this.held = top ? { top, ids: new Set(ids) } : null;
  }
  /** The layer whose under-picture a compose may use: the one painted, or the top one a tool is changing. */
  private get keepId(): string | undefined {
    return this.stand?.id ?? this.held?.top;
  }
  /** The stand-in's sheet, its part `b` (null: all of it) ready to be read. */
  private standPic(b: Box | null): Canvas {
    this.stand!.ensure?.(b);
    return this.stand!.canvas;
  }
  private genPics = new Map<string, { key: string; c: Canvas }>();
  /** A generated fill layer's picture, the painting's size, as its generator paints it (kept until its settings, the painting's size or
   *  the resources read change). */
  fillPicture(n: LayerMeta): Canvas | null {
    if (!n.gen || !filterRunner) return null;
    const key = `${JSON.stringify(n.gen)}|${this.width}x${this.height}|${resourcesRead}`, had = this.genPics.get(n.id);
    if (had?.key === key) return had.c;
    const c = makeCanvas(this.width, this.height); // (a new one: the view sends a picture again when it is another)
    ctxOf(c).putImageData(filterRunner(c, n.gen, { x0: 0, y0: 0, x1: this.width, y1: this.height }), 0, 0);
    this.genPics.set(n.id, { key, c });
    return c;
  }
  /** File layers' pictures, the painting's size, by layer id (the host reads them from the library). */
  readonly images = new Map<string, Canvas>();
  /** The vector layer the app's own tools are editing now: its items are drawn by them over the painting, not here (null: none). */
  vectorEditing: string | null = null;
  /** Layers hidden for a moment (Peek). */
  peek: ReadonlySet<string> = new Set();
  private readonly dirty = new Map<string, Set<string>>();
  private groupPool: Canvas[] = [];
  private poolWait = 0;
  private scratchPair: [Canvas, Canvas] | null = null;
  /** The selection before the last Select none, for Reselect (Ctrl+Shift+D). */
  lastSel: Canvas | null = null;
  /** The painting assistants: their handles and list (undone), each one's own values (not undone, as the original's), their colour. */
  assists: AssistLayout = emptyLayout();
  readonly assistShared = new Map<string, AssistShared>();
  assistColour = ASSIST_COLOUR;
  /** The reference images over the painting, the last on top, as the original's; their pictures by key (with the PNG kept for the file
   *  when they came from no library item). */
  refImages: RefImage[] = [];
  readonly refPictures = new Map<string, { pic: Canvas | ImageBitmap; png: Blob | null }>();
  /** The painting's grid and guides, kept with it, as the original's (how they look is the workspace's); the guides' places are undone. */
  grid: GridConfig = { ...GRID_DEFAULTS, spacing: [...GRID_DEFAULTS.spacing], offset: [...GRID_DEFAULTS.offset] };
  guides: GuidesConfig = { ...GUIDES_DEFAULTS, h: [], v: [] };
  /** Named sets of which layers show (Compositions), kept with the painting, not undone (as the original's). */
  compositions: Composition[] = [];
  /** Document Information, as the original's: its about fields, dates, saves and editing time, and the author saved last. */
  info: DocInfo = newDocInfo();
  private firstMod = Date.now();
  private lastMod = this.firstMod;
  /** A change: the editing time grows as the original's counts it (a pause of more than 30 s between changes is not counted). */
  editTick(force = false): void {
    const now = Date.now(), first = Math.round((now - this.firstMod) / 1000), last = Math.round((now - this.lastMod) / 1000);
    if (last > 30) {
      this.info.editSecs += Math.round((this.lastMod - this.firstMod) / 1000);
      this.firstMod = now;
    } else if (first > 60 || force) {
      this.info.editSecs += first;
      this.firstMod = now;
    }
    this.lastMod = now;
  }
  /** Saved: one more revision, the date, the editing time so far and the active author (none when anonymous). */
  infoSaved(author: Readonly<Record<string, string>>): void {
    this.editTick(true);
    this.info.revision++;
    this.info.modified = new Date().toISOString();
    this.info.author = { ...author };
  }
  private selAlphaCache: { canvas: Canvas; version: number | null; data: Uint8Array } | null = null;
  /** The selection's alpha, a byte a pixel (null: no selection), read from its sheet once for each selection. */
  /** Painting on the global selection itself (the Layers panel's Selection row, shown by Show Global Selection Mask), not the active layer. */
  onSelection = false;
  /** The Layers panel shows the global selection as a row of its own (Show Global Selection Mask: the view's, not kept). */
  showGlobalSelection = false;
  /** A stroke on the selection runs: the selection does not hold back the stroke that changes it. */
  private paintingSelection = false;
  /** The stroke on the selection ended: the selection kept as a version (inside `change`), none when nothing is selected. */
  endSelectionStroke(keep: boolean): void {
    this.paintingSelection = false;
    if (keep && this.selection && !this.selectionAlpha()?.some((v) => v)) this.selection = null;
    if (keep) return this.keepSelection();
    // (thrown away: the selection as it was)
    this.selection = this.selVersion === null ? null : canvasOf(this.selBank.get(this.selVersion)!);
  }

  selectionAlpha(): Uint8Array | null {
    const s = this.selection;
    if (!s || this.paintingSelection) return null;
    const c = this.selAlphaCache;
    if (c && c.canvas === s && c.version === this.selVersion) return c.data;
    const data = new Uint8Array(this.width * this.height), x = ctxOf(s);
    for (let y0 = 0; y0 < this.height; y0 += 256) {
      const h = Math.min(256, this.height - y0), px = x.getImageData(0, y0, this.width, h).data;
      for (let i = 3, j = y0 * this.width; i < px.length; i += 4, j++) data[j] = px[i]!;
    }
    this.selAlphaCache = { canvas: s, version: this.selVersion, data };
    return data;
  }
  private selBoxCache: { of: Uint8Array; box: Box | null } | null = null;
  /** The box round what is selected (null: no selection, or nothing in it). */
  private readonly contentKept = new Map<string, { key: string; box: Box | null }>();
  /** Where a paint layer has a pixel (alpha above 0), from its kept squares; worked out again only when they change (vector shapes snap to it). */
  contentBox(id: string): Box | null {
    const n = this.find(id)?.node;
    if (!n?.tiles) return null;
    // (a change keeps new versions of the squares it touched: their ids say whether the layer changed)
    const key = [...n.tiles].join(";"), had = this.contentKept.get(id);
    if (had?.key === key) return had.box;
    let box: Box | null = null;
    for (const [k, tid] of n.tiles) {
      const t = this.bank.get(tid);
      if (!t) continue;
      const [tx, ty] = tileOf(k), d = t.data, w = t.width;
      let x0 = w, y0 = -1, x1 = -1, y1 = -1;
      for (let y = 0; y < t.height; y++)
        for (let x = 0; x < w; x++)
          if (d[(y * w + x) * 4 + 3]) {
            if (y0 < 0) y0 = y;
            y1 = y;
            if (x < x0) x0 = x;
            if (x > x1) x1 = x;
          }
      if (x1 >= 0) box = unite(box, { x0: tx * TILE + x0, y0: ty * TILE + y0, x1: tx * TILE + x1 + 1, y1: ty * TILE + y1 + 1 });
    }
    this.contentKept.set(id, { key, box });
    return box;
  }

  selectionBox(): Box | null {
    const a = this.selectionAlpha();
    if (!a) return null;
    if (this.selBoxCache?.of === a) return this.selBoxCache.box;
    let x0 = this.width, y0 = this.height, x1 = -1, y1 = -1;
    for (let y = 0; y < this.height; y++) {
      const row = y * this.width;
      for (let x = 0; x < this.width; x++) {
        if (a[row + x]! < 128) continue;
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        y1 = y;
      }
    }
    const box = x1 < 0 ? null : { x0, y0, x1: x1 + 1, y1: y1 + 1 };
    this.selBoxCache = { of: a, box };
    return box;
  }
  /** Two sheets of the painting's size a stroke paints on (made when a stroke needs them, cleared where it used them). */
  scratch(): [Canvas, Canvas] {
    this.scratchLater();
    return (this.scratchPair ??= [makeCanvas(this.width, this.height), makeCanvas(this.width, this.height)]);
  }
  private scratchWait = 0;
  /** The stroke's sheets given back a few seconds after the last stroke (as the spare sheets are): a still painting holds none of them. */
  private scratchLater(): void {
    clearTimeout(this.scratchWait);
    this.scratchWait = setTimeout(() => {
      if (this.stand) return this.scratchLater(); // (a stroke still painted: kept until it ends)
      for (const c of this.scratchPair ?? []) freeCanvas(c);
      this.scratchPair = null;
    }, 3000) as unknown as number;
  }

  constructor(width: number, height: number, init?: (p: Painting) => void, /** Its picture drawn by `ready` (a file opened), not at once. */ later = false) {
    this.width = Math.max(1, Math.min(MAX_SIDE, Math.round(width)));
    this.height = Math.max(1, Math.min(MAX_SIDE, Math.round(height)));
    this.compCanvas = makeCanvas(this.width, this.height);
    init?.(this);
    if (!this.active) this.active = [...walk(this.nodes)].reverse().find((n) => n.kind === "paint")?.id ?? "";
    // (only the squares that have paint are kept: an empty layer costs nothing but its canvas)
    for (const n of walk(this.nodes)) if (n.tiles && this.dirty.has(n.id)) this.commitTiles(n);
    this.head = this.snapshot();
    if (later) this.unready = true;
    else this.recompose(null);
    this.trimPics();
  }
  private unready = false;
  /**
   * The picture of a painting just read from a file drawn in bands, with a moment for the app between two, before it is shown: a big
   * file of many layers opens without stopping the app, and is seen whole, never filling in. `step`: told each band drawn (for the
   * notice that says how far opening is).
   */
  async ready(pictures = true, step?: (done: number, total: number) => void): Promise<this> {
    if (!this.unready) return this;
    const bands = Math.ceil(this.height / BLOCK);
    // (its file and vector layers' pictures first: drawn without them, a big file was drawn whole again as each one came in; a small
    // copy has its own, made small)
    if (pictures && pictureLoader) await pictureLoader(this).catch(() => undefined);
    for (let y = 0; y < this.height && !this.disposed; y += BLOCK) {
      const b: Box = { x0: 0, y0: y, x1: this.width, y1: Math.min(this.height, y + BLOCK) };
      if (this.wide()) {
        // (a filter layer or a transform reaching round: drawn whole at once, as it reads past any band)
        this.drawComp(null);
        break;
      }
      this.drawComp(b);
      step?.(Math.ceil(b.y1 / BLOCK), bands);
      await new Promise((r) => setTimeout(r, 0));
    }
    this.unready = false;
    this.onChange(null);
    this.warmUnder();
    return this;
  }

  /**
   * A new painting: a paper layer of `paper`, and an empty layer to paint on. As the original's new document: `layers` in all (the paper
   * one counted), the paper's `opacity` (0: clear), and `asCanvas`: the colour under every layer in place of a paper layer.
   */
  static blank(width: number, height: number, paper = "#ffffff", o: { layers?: number; opacity?: number; asCanvas?: boolean; resolution?: number } = {}): Painting {
    const opacity = Math.max(0, Math.min(1, o.opacity ?? 1));
    let paints = Math.max(1, Math.round(o.layers ?? 2));
    return new Painting(width, height, (p) => {
      if (o.resolution) p.resolution = o.resolution;
      if (o.asCanvas) p.background = [...[1, 3, 5].map((i) => parseInt(paper.slice(i, i + 2), 16)), Math.round(opacity * 255)] as Rgba;
      else {
        const bg = p.addPaintNode("Paper");
        const c = ctxOf(p.canvases.get(bg.id)!);
        c.globalAlpha = opacity;
        c.fillStyle = paper;
        c.fillRect(0, 0, p.width, p.height);
        c.globalAlpha = 1;
        p.touched(bg.id, { x0: 0, y0: 0, x1: p.width, y1: p.height });
        p.active = bg.id;
        paints--;
      }
      for (let i = 1; i <= paints; i++) p.active = p.addPaintNode(`Layer ${i}`).id;
    });
  }

  /** A painting of one picture (a PNG, JPEG… opened), as the original opens one: one layer holding it, at its size. */
  static fromPicture(pic: CanvasImageSource & { width: number; height: number }): Painting {
    return new Painting(pic.width, pic.height, (p) => {
      const n = p.addPaintNode("Layer 1");
      ctxOf(p.canvases.get(n.id)!).drawImage(pic, 0, 0);
      p.touched(n.id, { x0: 0, y0: 0, x1: p.width, y1: p.height });
      p.active = n.id;
    });
  }

  // ---- layers

  /** A new paint layer on top (used while building a painting: no history). */
  addPaintNode(name: string, into: LayerMeta[] = this.nodes, id = newId("l")): LayerMeta {
    const n: LayerMeta = { id, name, kind: "paint", visible: true, locked: false, alphaLock: false, opacity: 1, blend: "normal", tiles: new Map() };
    into.push(n);
    this.canvases.set(n.id, makeCanvas(this.width, this.height));
    return n;
  }

  find(id: string): { node: LayerMeta; list: LayerMeta[]; index: number; parent: LayerMeta | null } | null {
    const look = (list: LayerMeta[], parent: LayerMeta | null): ReturnType<Painting["find"]> => {
      for (let i = 0; i < list.length; i++) {
        const n = list[i]!;
        if (n.id === id) return { node: n, list, index: i, parent };
        const mi = n.masks?.findIndex((m) => m.id === id) ?? -1;
        if (mi >= 0) return { node: n.masks![mi]!, list: n.masks!, index: mi, parent: n }; // (a mask: its layer as parent)
        if (n.children) {
          const r = look(n.children, n);
          if (r) return r;
        }
      }
      return null;
    };
    return look(this.nodes, null);
  }

  /** Every layer and group (not their masks), the lowest first, a group before its layers. */
  all(): LayerMeta[] {
    return [...walk(this.nodes)].filter((n) => n.kind !== "mask");
  }
  /** The layer a mask belongs to. */
  ownerOf(maskId: string): LayerMeta | null {
    for (const n of walk(this.nodes)) if (n.masks?.some((m) => m.id === maskId)) return n;
    return null;
  }

  /** Whether a layer and every group around it are shown. */
  shown(id: string): boolean {
    for (let f = this.find(id); f; f = f.parent ? this.find(f.parent.id) : null) if (!f.node.visible) return false;
    return true;
  }

  /** Why the layer cannot be painted on, or null. */
  whyNotPaint(id = this.active): string | null {
    const f = this.find(id);
    if (!f) return "Pick a layer to paint on.";
    if (f.node.kind === "group") return "A group holds layers; pick a layer in it to paint.";
    if (f.node.mask === "colorize" && !f.node.colorize?.edit) return `“${f.node.name}” shows no key strokes; turn on Edit key strokes to paint them.`;
    // (a filter mask from an older file keeps no pixels: its filter shows everywhere)
    if (f.node.kind === "mask" && (!maskHasPixels(f.node.mask) || !f.node.tiles)) return `“${f.node.name}” has nothing to paint on; its properties (F3) change it.`;
    if (f.node.kind !== "paint" && f.node.kind !== "mask" && f.node.kind !== "fill" && f.node.kind !== "filter") return `“${f.node.name}” is not a paint layer; convert it to one to paint on it.`;
    if (f.node.locked) return `“${f.node.name}” is locked.`;
    if (!this.shown(id)) return `“${f.node.name}” is hidden.`;
    return null;
  }

  // ---- history

  private snapshot(): Snapshot {
    const nodes = this.nodes.map(cloneMeta);
    for (const n of walk(nodes)) this.holdOf(n);
    this.selBank.hold(this.selVersion ?? undefined);
    return { nodes, active: this.active, selection: this.selVersion, assists: cloneLayout(this.assists), refImages: this.refImages.map(cloneRef), guides: { h: [...this.guides.h], v: [...this.guides.v] }, background: [...this.background], refs: 1 };
  }
  private drop(s: Snapshot): void {
    if (--s.refs > 0) return;
    for (const n of walk(s.nodes)) this.letGoOf(n);
    this.selBank.release(s.selection ?? undefined);
  }

  /** A layer's pixel (RGBA 0 to 255, into `out`) as its kept squares hold it: as it was before the change now running. */
  /** A box of a layer as its kept squares hold it (as it was before the change now running), into `img` at its corner. */
  keptBox(n: LayerMeta, x0: number, y0: number, img: ImageData): void {
    img.data.fill(0);
    if (!n.tiles) return;
    const w = img.width, h = img.height;
    for (const k of tilesIn(x0, y0, x0 + w, y0 + h, this.width, this.height)) {
      const id = n.tiles.get(k), t = id === undefined ? undefined : this.bank.get(id);
      if (!t) continue;
      const [tx, ty] = tileOf(k), ax = Math.max(x0, tx * TILE), bx = Math.min(x0 + w, tx * TILE + t.width), ay = Math.max(y0, ty * TILE), by = Math.min(y0 + h, ty * TILE + t.height);
      for (let y = ay; y < by; y++) {
        const from = ((y - ty * TILE) * t.width + (ax - tx * TILE)) * 4;
        img.data.set(t.data.subarray(from, from + (bx - ax) * 4), ((y - y0) * w + (ax - x0)) * 4);
      }
    }
  }

  keptPixel(n: LayerMeta, x: number, y: number, out: number[]): void {
    out[0] = out[1] = out[2] = out[3] = 0;
    if (x < 0 || y < 0 || x >= this.width || y >= this.height || !n.tiles) return;
    const tx = Math.floor(x / TILE), ty = Math.floor(y / TILE), id = n.tiles.get(tileKey(tx, ty)), t = id === undefined ? undefined : this.bank.get(id);
    if (!t) return;
    const i = ((y - ty * TILE) * t.width + (x - tx * TILE)) * 4;
    for (let c = 0; c < 4; c++) out[c] = t.data[i + c]!;
  }

  /** Mark where a change painted on a layer (its squares become new versions when the change ends). */
  touched(id: string, box: Box): void {
    this.bump(id);
    const set = this.dirty.get(id) ?? new Set<string>();
    for (const k of tilesIn(box.x0, box.y0, box.x1, box.y1, this.width, this.height)) set.add(k);
    this.dirty.set(id, set);
  }
  /**
   * `touched` for a change that only takes pixels away (Clear): only the layer's squares holding pixels count, as an empty one stays empty.
   * A Clear of a layer holding a part of a big painting kept and drew all of the painting again (every filter layer over it too).
   */
  touchedHeld(id: string): void {
    const n = this.find(id)?.node;
    if (!n?.tiles) return this.touched(id, { x0: 0, y0: 0, x1: this.width, y1: this.height });
    this.bump(id);
    const set = this.dirty.get(id) ?? new Set<string>();
    for (const k of n.tiles.keys()) set.add(k);
    this.dirty.set(id, set);
  }

  /** The layer's touched squares kept as new versions in its tile map. */
  private commitTiles(n: LayerMeta): void {
    const c = this.canvases.get(n.id);
    if (!c || !n.tiles) return;
    const keys = [...(this.dirty.get(n.id) ?? [])];
    // (read a piece of 256 px at a time and cut into squares: a read from a canvas costs far more than copying its rows)
    const read = new Map<string, ImageData>(), x = ctxOf(c);
    for (const k of keys) {
      const [tx, ty] = tileOf(k);
      const w = Math.min(TILE, this.width - tx * TILE), h = Math.min(TILE, this.height - ty * TILE);
      const bx = Math.floor((tx * TILE) / BLOCK) * BLOCK, by = Math.floor((ty * TILE) / BLOCK) * BLOCK, bk = `${bx},${by}`;
      let piece = read.get(bk);
      if (!piece) read.set(bk, (piece = x.getImageData(bx, by, Math.min(BLOCK, this.width - bx), Math.min(BLOCK, this.height - by))));
      const t = new ImageData(w, h), pd = piece.data, ox = tx * TILE - bx, oy = ty * TILE - by;
      for (let y = 0; y < h; y++) t.data.set(pd.subarray(((oy + y) * piece.width + ox) * 4, ((oy + y) * piece.width + ox + w) * 4), y * w * 4);
      const was = n.tiles.get(k);
      // (a square left empty keeps no version)
      if (isEmpty(t)) n.tiles.delete(k);
      else n.tiles.set(k, this.bank.add(t));
      this.bank.release(was);
    }
    // (changed in place: what it holds is worked out again when next asked)
    this.tileSigs.delete(n.tiles);
    this.dirty.delete(n.id);
  }

  /**
   * One change, as one undo step: `fn` changes the layers, their pixels (with `touched`) or the selection; afterwards what it touched is
   * kept. Returns what `fn` returned.
   */
  /**
   * A tool's work under way on the layers (a transform or a move shown on them, not kept yet), finished first whenever anything else is
   * about to change the painting (a layer deleted, a command, undo history): so nothing ever changes under it. Set by the view.
   */
  beforeEdit: (() => void) | null = null;
  /** The layers such a tool shows its work on now: their pictures are never let go of (they hold what is not kept yet). */
  inUse: () => Iterable<string> = () => [];
  private finishTool(): void {
    const f = this.beforeEdit;
    if (!f) return;
    // (its own keeping is a change too: not finished again from inside)
    this.beforeEdit = null;
    try {
      f();
    } finally {
      this.beforeEdit = f;
    }
  }
  change<T>(title: string, fn: () => T, strokes = 0, /** Merged into the last step when that step has the same key (a slider dragged), as the original's. */ merge?: string): T {
    this.finishTool();
    const was = this.look(), nodesWas = this.nodes.map(cloneMeta), bgWas = this.background.join(), headWas = this.head;
    const out = fn();
    const box = this.dirtyBox(), painted = [...this.dirty.keys()];
    for (const n of walk(this.nodes)) if (n.tiles && this.dirty.has(n.id)) this.commitTiles(n);
    for (const id of this.dirty.keys()) this.dirty.delete(id);
    const after = this.snapshot(), last = this.undoSteps.at(-1);
    if (merge && last && last.merge === merge && last.after === this.head && !this.redoSteps.length) {
      // (the step keeps what was before the first of them, and now ends here)
      after.refs++;
      this.drop(last.after);
      last.after = after;
    } else {
      const now = Date.now();
      const pics = strokes && this.beforePics && !this.stand && painted.length === 1 && this.epoch === this.picsEpoch ? { before: this.beforePics, after: null, epoch: this.epoch } : undefined;
      // (only the newest step keeps its pictures: an undo past it puts the layers together as before)
      this.freeUndoPics();
      this.undoSteps.push({ title, before: this.head, after, strokes, ...(merge ? { merge } : {}), time: strokes ? (this.strokeAt ?? now) : now, end: now, ...(pics ? { pics } : {}) });
      if (pics) this.beforePics = null;
      after.refs++;
    }
    if (this.beforePics && !this.stand) this.dropBefore();
    if (strokes) this.strokeAt = null;
    this.head = after;
    for (const s of this.redoSteps.splice(0)) this.dropStep(s);
    if (strokes && this.cumulative) this.mergeOld(this.cumulative);
    this.trimHistory();
    this.strokes += strokes;
    const changed = this.look() !== was, shown = this.shownStroke;
    this.shownStroke = null;
    // (a stroke kept just as its last step showed it, its layer the only one changed: the picture is already what it now is, drawn from
    // the stroke's sheet as the layer will be; drawn again, a long stroke on a big file stopped the app as it ended)
    if (shown && !changed && box && painted.length === 1 && painted[0] === shown.id && box.x0 >= shown.box.x0 && box.y0 >= shown.box.y0 && box.x1 <= shown.box.x1 && box.y1 <= shown.box.y1) {
      this.keptAsShown++;
      this.onChange(this.grown(box, this.readersOf(shown.id)));
      if (!this.stand) this.warmUnder();
    } else this.redraw(box, changed ? this.lookBox(nodesWas, this.nodes, bgWas !== this.background.join()) : null, changed, painted);
    this.follow(headWas, box, painted, changed);
    this.trimPics();
    return out;
  }
  /** A stroke just ended, all of it shown from its sheet over its layer or on the layer itself (`StrokeSession.end`): the layer and the box shown. */
  shownStroke: { id: string; box: Box } | null = null;
  /** How many strokes were kept as their last step showed them, the picture not drawn again (for tests). */
  keptAsShown = 0;
  /** What the layers look like but their pixels (and the selection's version): when it is the same, only the squares painted on change. */
  private look(): string {
    // (a layer's squares are its pixels, not its look; whether it has pixels of its own is: a fill or filter layer painted on shows less)
    return JSON.stringify([this.nodes, this.selVersion, this.background], (k, v: unknown) => (k === "tiles" ? (v ? 1 : undefined) : v));
  }
  /** The squares touched since the last change, as one box (null: none). */
  private dirtyBox(): Box | null {
    let b: Box | null = null;
    for (const set of this.dirty.values())
      for (const k of set) {
        const [tx, ty] = tileOf(k);
        const t = { x0: tx * TILE, y0: ty * TILE, x1: Math.min(this.width, (tx + 1) * TILE), y1: Math.min(this.height, (ty + 1) * TILE) };
        b = b ? { x0: Math.min(b.x0, t.x0), y0: Math.min(b.y0, t.y0), x1: Math.max(b.x1, t.x1), y1: Math.max(b.y1, t.y1) } : t;
      }
    return b;
  }
  /** Cumulative undo: the strokes older than its wait, past the newest ones it keeps, merged with the stroke before them when both are
   * strokes of one kind, close enough in time and short enough together (the original's KUndo2Stack::push). */
  private mergeOld(c: CumulativeUndo): void {
    const st = this.undoSteps, now = st.at(-1)!.end;
    for (let i = st.length - 1 - c.exclude; i > 0; ) {
      const dst = st[i]!, src = st[i - 1]!;
      if (now - dst.end < c.timeout) {
        i--;
        continue;
      }
      if (!dst.later && !src.later && dst.strokes && src.strokes && dst.title === src.title && src.after === dst.before && dst.end - src.time <= c.duration && dst.time - src.end <= c.separation) {
        // (one step from before the first to after the second: the state between them is let go of, by both steps that held it)
        this.drop(src.after);
        this.drop(dst.before);
        this.freePics(dst);
        st.splice(i - 1, 1, { ...dst, before: src.before, time: src.time, strokes: src.strokes + dst.strokes });
        st.splice(i, 1);
      }
      i--;
    }
  }
  private dropStep(s: Step): void {
    this.freePics(s);
    this.drop(s.before);
    this.drop(s.after);
  }

  /** The painting as it is now, kept until let go (the Snapshot panel): its squares are shared with the history, not copied. */
  keep(): object {
    const s = this.head;
    s.refs++;
    return s;
  }
  /** A copy kept by `keep` let go of. */
  letGo(k: object): void {
    this.drop(k as Snapshot);
  }
  /** The painting made as a copy kept by `keep` was, as one undo step (the original switches with no undo: here undo goes back). */
  backTo(k: object, title: string): void {
    this.finishTool();
    const s = k as Snapshot, before = this.head;
    if (s === before) return;
    before.refs++;
    this.restore(s);
    s.refs++;
    this.freeUndoPics();
    this.undoSteps.push({ title, before, after: s, strokes: 0, time: Date.now(), end: Date.now() });
    for (const r of this.redoSteps.splice(0)) this.dropStep(r);
    this.trimHistory();
  }

  /** Every step that undo and redo reach, oldest first, and how many are done (the rest can be redone): the Undo History panel. */
  get history(): { titles: string[]; done: number; steps: readonly object[] } {
    const steps = [...this.undoSteps, ...this.redoSteps.slice().reverse()];
    return { titles: steps.map((s) => s.title), done: this.undoSteps.length, steps };
  }
  get canUndo(): string | null {
    return this.undoSteps.at(-1)?.title ?? null;
  }
  get canRedo(): string | null {
    return this.redoSteps.at(-1)?.title ?? null;
  }
  /**
   * A step kept to be made later (strokes a Clear came after, before they were all painted): it counts as made, the painting as it is;
   * `paint` makes it only if an undo goes back past what came after it (`undo`), so nothing is painted that is never seen.
   */
  changeLater(title: string, paint: () => void, strokes = 0): void {
    this.finishTool();
    const now = Date.now();
    this.freeUndoPics();
    this.undoSteps.push({ title, before: this.head, after: this.head, strokes, time: now, end: now, later: paint });
    this.head.refs += 2;
    for (const s of this.redoSteps.splice(0)) this.dropStep(s);
    this.trimHistory();
    this.strokes += strokes;
  }
  undo(): string | null {
    this.finishTool();
    const s = this.undoSteps.pop();
    if (!s) return null;
    if (this.undoSteps.at(-1)?.later) this.makeLater(s);
    // (the newest step undone just after it, nothing else changed: its picture from before put back)
    if (s.pics && this.head === s.after && this.picsGood(s.pics.epoch)) {
      const after = new Map<string, Canvas>();
      for (const k of s.pics.before.keys()) {
        const [x0, y0] = k.split(",").map(Number) as [number, number];
        after.set(k, this.copyPiece({ x0, y0, x1: Math.min(this.width, x0 + BLOCK), y1: Math.min(this.height, y0 + BLOCK) }));
      }
      for (const c of s.pics.after?.values() ?? []) freeCanvas(c);
      s.pics.after = after;
      if (!this.restore(s.before, s.pics.before)) this.freePics(s);
    } else {
      if (s.pics) this.freePics(s);
      this.restore(s.before);
    }
    this.redoSteps.push(s);
    this.strokes -= s.strokes;
    return s.title;
  }
  /** The steps kept for later under `s` made now, from the painting as it was before them: `s` then undoes to what they made. */
  private makeLater(s: Step): void {
    const later: Step[] = [];
    while (this.undoSteps.at(-1)?.later) later.unshift(this.undoSteps.pop()!);
    const redo = this.redoSteps.splice(0);
    this.restore(later[0]!.before);
    for (const l of later) {
      this.dropStep(l);
      this.strokes -= l.strokes;
      this.change(l.title, l.later!, l.strokes);
    }
    this.redoSteps.push(...redo);
    this.drop(s.before);
    s.before = this.head;
    this.head.refs++;
  }
  redo(): string | null {
    this.finishTool();
    const s = this.redoSteps.pop();
    if (!s) return null;
    if (s.pics?.after && this.head === s.before && this.picsGood(s.pics.epoch)) {
      if (!this.restore(s.after, s.pics.after)) this.freePics(s);
    } else {
      if (s.pics) this.freePics(s);
      this.restore(s.after);
    }
    this.undoSteps.push(s);
    this.strokes += s.strokes;
    return s.title;
  }

  /** Make the painting as `s` holds it, redrawing only the squares that differ.
   *  With `pics`: the picture as it was in `s` where it differs, put back from them in place of putting the layers together, when only
   *  pixels changed; false when they could not be used (the look changed), the picture then put together as usual. */
  private restore(s: Snapshot, pics?: Map<string, Canvas>): boolean {
    const looked = this.look(), nodesWas = this.nodes.map(cloneMeta), bgWas = this.background.join();
    let box: Box | null = null;
    // (masks too: left out, each mask's squares counted as new at every undo, the whole painting drawn again under its filters, and
    // their squares held once more each time)
    const was = new Map([...walk(this.nodes)].filter((n) => n.tiles).map((n) => [n.id, n.tiles!]));
    for (const t of was.values()) this.bank.releaseAll(t);
    for (const n of walk(this.nodes)) if (n.beyond) this.bank.releaseAll(n.beyond);
    this.nodes = s.nodes.map(cloneMeta);
    for (const n of walk(this.nodes)) this.holdOf(n);
    const live = new Set<string>(), painted: string[] = [];
    for (const n of walk(this.nodes)) {
      if (!n.tiles) continue;
      live.add(n.id);
      const diff = this.syncPic(n.id, was.get(n.id), n.tiles);
      if (diff.length) (this.bump(n.id), painted.push(n.id));
      for (const d of diff) {
        const [tx, ty] = tileOf(d.key);
        const t = { x0: tx * TILE, y0: ty * TILE, x1: Math.min(this.width, (tx + 1) * TILE), y1: Math.min(this.height, (ty + 1) * TILE) };
        box = box ? { x0: Math.min(box.x0, t.x0), y0: Math.min(box.y0, t.y0), x1: Math.max(box.x1, t.x1), y1: Math.max(box.y1, t.y1) } : t;
      }
    }
    for (const id of this.canvases.ids()) if (!live.has(id)) this.canvases.delete(id);
    // (the layer picked stays picked, as the original's: picking a layer is no step, so the copy may hold an older pick; only a step that
    // adds or takes away layers brings back the one picked with it)
    const ids = (nodes: readonly LayerMeta[]): string => [...walk(nodes)].map((n) => n.id).join("\n");
    if (!(ids(nodesWas) === ids(this.nodes) && this.find(this.active))) this.active = s.active;
    this.selBank.release(this.selVersion ?? undefined);
    this.selBank.hold(s.selection ?? undefined);
    this.selVersion = s.selection;
    this.selection = s.selection === null ? null : canvasOf(this.selBank.get(s.selection)!);
    this.assists = cloneLayout(s.assists);
    this.refImages = s.refImages.map(cloneRef);
    this.guides = { ...this.guides, h: [...s.guides.h], v: [...s.guides.v] };
    this.background = [...s.background];
    const headWas = this.head;
    this.drop(this.head);
    s.refs++;
    this.head = s;
    const changed = this.look() !== looked;
    this.follow(headWas, box, painted, changed);
    if (pics && !changed) {
      this.picsUsed++;
      this.putPieces(pics);
      this.trimPics();
      if (!this.stand) this.warmUnder();
      return true;
    }
    this.redraw(box, changed ? this.lookBox(nodesWas, this.nodes, bgWas !== this.background.join()) : null, changed, painted);
    this.trimPics();
    return false;
  }
  /** The picture drawn again where pixels (`box`) or the layers' look (`looks`) changed, and only there. */
  /** `from`: the layers whose pixels changed (only pixels: with the look changed too, every layer counts). */
  private redraw(box: Box | null, looks: Box | "all" | null, selection = false, from?: readonly string[]): void {
    if (looks === "all") return this.recompose(null);
    const b = box && looks ? { x0: Math.min(box.x0, looks.x0), y0: Math.min(box.y0, looks.y0), x1: Math.max(box.x1, looks.x1), y1: Math.max(box.y1, looks.y1) } : (box ?? looks);
    if (b) this.recompose(b, !!looks, looks || !from?.length ? undefined : from);
    // (the selection changed, not the picture: the view is told, for what it shows over it)
    if (selection && !looks) this.onChange(null);
  }

  /**
   * A layer's whole picture brought to its squares `to` (they were `from`): only the squares that differ drawn again; one let go stays so
   * (it is made from the new squares when asked for); one not there yet is made. Returns the squares that differ.
   */
  private syncPic(id: string, from: TileMap | undefined, to: TileMap): ReturnType<typeof tileDiff> {
    if (this.canvases.isCold(id)) return tileDiff(from ?? new Map(), to);
    const c = this.canvases.peek(id);
    if (!c) {
      const made = makeCanvas(this.width, this.height);
      this.canvases.set(id, made);
      this.drawTiles(made, to.keys(), to);
      return tileDiff(from ?? new Map(), to);
    }
    const diff = tileDiff(from ?? new Map(), to);
    this.drawTiles(c, diff.map((d) => d.key), to);
    return diff;
  }
  /** A layer's or mask's squares as read from a file (while the painting is made): kept as they are, its whole picture made when asked. */
  /** A layer's kept versions held once more (its squares and those outside the painting). */
  private holdOf(n: LayerMeta): void {
    if (n.tiles) this.bank.holdAll(n.tiles);
    if (n.beyond) this.bank.holdAll(n.beyond);
  }
  /** A layer's kept versions let go of once. */
  private letGoOf(n: LayerMeta): void {
    if (n.tiles) this.bank.releaseAll(n.tiles);
    if (n.beyond) this.bank.releaseAll(n.beyond);
  }
  /** A paint layer's pixels kept outside the painting (read from a file) taken as they are: squares of `TILE` px by their place. */
  adoptBeyond(id: string, squares: ReadonlyMap<string, ImageData>): void {
    const n = this.find(id)?.node;
    if (!n || n.kind !== "paint" || !squares.size) return;
    if (n.beyond) this.bank.releaseAll(n.beyond);
    n.beyond = new Map([...squares].map(([k, t]) => [k, this.bank.add(t)]));
  }
  /** Where a layer's pixels outside the painting reach, in the painting's px (null: it has none). */
  beyondBox(id: string): Box | null {
    const b = this.find(id)?.node.beyond;
    if (!b?.size) return null;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const k of b.keys()) {
      const [tx, ty] = tileOf(k);
      x0 = Math.min(x0, tx * TILE);
      y0 = Math.min(y0, ty * TILE);
      x1 = Math.max(x1, (tx + 1) * TILE);
      y1 = Math.max(y1, (ty + 1) * TILE);
    }
    return { x0, y0, x1, y1 };
  }
  /**
   * A paint layer's whole picture, its pixels outside the painting with it: the picture, and where its corner is in the painting's px.
   * Null when it keeps none outside (its picture is then all of it).
   */
  whole(id: string): { pic: Canvas; x0: number; y0: number } | null {
    const n = this.find(id)?.node, out = this.beyondBox(id), c = this.canvases.get(id);
    if (!n?.beyond || !out || !c) return null;
    const x0 = Math.min(0, out.x0), y0 = Math.min(0, out.y0), x1 = Math.max(this.width, out.x1), y1 = Math.max(this.height, out.y1);
    const pic = makeCanvas(x1 - x0, y1 - y0), x = ctxOf(pic);
    for (const [k, v] of n.beyond) {
      const t = this.bank.get(v), [tx, ty] = tileOf(k);
      if (t) x.putImageData(t, tx * TILE - x0, ty * TILE - y0);
    }
    // (the painting's own pixels over it: the squares outside hold nothing inside it)
    x.clearRect(-x0, -y0, this.width, this.height);
    x.drawImage(c, -x0, -y0);
    return { pic, x0, y0 };
  }
  /**
   * A paint layer's pixels made `pic`, its corner at (`x0`, `y0`) in the painting's px (inside a change): what is inside the painting
   * drawn on its picture, the rest kept outside it, as the original keeps a layer's pixels beyond the canvas.
   */
  placeWhole(id: string, pic: Canvas, x0: number, y0: number): void {
    const n = this.find(id)?.node, c = this.canvases.get(id);
    if (!n || n.kind !== "paint" || !c) return;
    const x = ctxOf(c);
    x.clearRect(0, 0, this.width, this.height);
    x.drawImage(pic, x0, y0);
    this.touched(id, { x0: 0, y0: 0, x1: this.width, y1: this.height });
    if (n.beyond) this.bank.releaseAll(n.beyond);
    delete n.beyond;
    const W = this.width, H = this.height, x1 = x0 + pic.width, y1 = y0 + pic.height;
    if (x0 >= 0 && y0 >= 0 && x1 <= W && y1 <= H) return;
    const beyond: TileMap = new Map(), px = ctxOf(pic);
    // (a row of squares at a time, read in one go where it is outside, only its ends where the row is inside the painting: a read of a
    // canvas costs far more than copying its rows, and the picture inside is not read again)
    const keep = (tx: number, ty: number, row: ImageData, rx0: number, ry0: number): void => {
      const sx = tx * TILE, sy = ty * TILE, t = new ImageData(TILE, TILE), d = t.data, rd = row.data;
      let any = false;
      for (let y = Math.max(ry0, sy); y < Math.min(ry0 + row.height, sy + TILE); y++)
        for (let xx = Math.max(rx0, sx); xx < Math.min(rx0 + row.width, sx + TILE); xx++) {
          if (xx >= 0 && xx < W && y >= 0 && y < H) continue;
          const i = ((y - ry0) * row.width + (xx - rx0)) * 4, o = ((y - sy) * TILE + (xx - sx)) * 4;
          if (!rd[i + 3]) continue;
          d[o] = rd[i]!;
          d[o + 1] = rd[i + 1]!;
          d[o + 2] = rd[i + 2]!;
          d[o + 3] = rd[i + 3]!;
          any = true;
        }
      if (any) beyond.set(tileKey(tx, ty), this.bank.add(t));
    };
    const read = (ax: number, bx: number, ay: number, by: number): ImageData | null => (bx > ax && by > ay ? px.getImageData(ax - x0, ay - y0, bx - ax, by - ay) : null);
    for (let ty = Math.floor(y0 / TILE); ty * TILE < y1; ty++) {
      const ry0 = Math.max(y0, ty * TILE), ry1 = Math.min(y1, (ty + 1) * TILE), tx0 = Math.floor(x0 / TILE), tx1 = Math.ceil(x1 / TILE);
      if (ty * TILE >= 0 && (ty + 1) * TILE <= H) {
        // (inside the painting from top to bottom: the squares of its two ends only)
        const lx = Math.min(x1, 0), left = read(x0, lx, ry0, ry1);
        if (left) for (let tx = tx0; tx * TILE < lx; tx++) keep(tx, ty, left, x0, ry0);
        const rx = Math.max(x0, Math.floor(W / TILE) * TILE), right = read(rx, x1, ry0, ry1);
        if (right) for (let tx = Math.floor(rx / TILE); tx < tx1; tx++) if ((tx + 1) * TILE > W) keep(tx, ty, right, rx, ry0);
        continue;
      }
      const row = read(x0, x1, ry0, ry1);
      if (row) for (let tx = tx0; tx < tx1; tx++) keep(tx, ty, row, x0, ry0);
    }
    if (beyond.size) n.beyond = beyond;
  }
  adoptSquares(id: string, squares: ReadonlyMap<string, ImageData>): void {
    const n = this.find(id)?.node;
    if (!n) return;
    n.tiles = new Map([...squares].map(([k, t]) => [k, this.bank.add(t)]));
    this.canvases.coldSet(id);
    this.bump(id);
  }
  /**
   * A paint layer's kept squares with its pixels outside the painting (each square once: one the painting's edge cuts holds both parts, at
   * `TILE` px), to write it as the original keeps it; null as `squares`.
   */
  squaresAndBeyond(id: string): Array<[string, ImageData]> | null {
    const inside = this.squares(id), b = this.find(id)?.node.beyond;
    if (!inside || !b?.size) return inside;
    const out = new Map(inside);
    for (const [k, v] of b) {
      const t = this.bank.get(v);
      if (!t) continue;
      const had = out.get(k);
      if (!had) {
        out.set(k, t);
        continue;
      }
      // (the edge's square: what is inside from the painting's, the rest from what is kept outside)
      const both = new ImageData(TILE, TILE);
      both.data.set(t.data);
      for (let y = 0; y < had.height; y++) both.data.set(had.data.subarray(y * had.width * 4, (y + 1) * had.width * 4), y * TILE * 4);
      out.set(k, both);
    }
    return [...out];
  }
  /** A pixel layer's kept squares as they are now (its key "x,y" in squares of `TILE`, and its pixels), to write it without its whole
   *  picture; null when it has none kept, or a change on it is not kept yet. */
  squares(id: string): Array<[string, ImageData]> | null {
    const n = this.find(id)?.node;
    if (!n?.tiles || this.dirty.has(id) || this.stand?.id === id) return null;
    const out: Array<[string, ImageData]> = [];
    for (const [k, v] of n.tiles) {
      const t = this.bank.get(v);
      if (t) out.push([k, t]);
    }
    return out;
  }
  /** Whether a layer or mask has a whole picture to read (`pictureOf`), without making it. */
  hasPicture(id: string): boolean {
    return !!this.canvases.peek(id) || (this.canvases.isCold(id) && !!this.find(id)?.node.tiles);
  }
  /** A layer's or mask's whole picture to read (saving it): the one there, or one made from its squares for the moment, not kept. */
  pictureOf(id: string): Canvas | undefined {
    return this.canvases.peek(id) ?? (this.canvases.isCold(id) ? this.buildPic(id) : undefined);
  }
  /** A layer's whole picture made again from its squares (one let go to save memory). */
  private buildPic(id: string): Canvas | undefined {
    const n = this.find(id)?.node;
    if (!n?.tiles) return undefined;
    const c = makeCanvas(this.width, this.height);
    this.drawTiles(c, n.tiles.keys(), n.tiles);
    return c;
  }
  /**
   * A layer's or mask's pixels in a box, to draw from: a stroke's sheet, its whole picture, or (one let go) a sheet of its squares in the
   * box only, given back with the other sheets in `made`, so drawing the painting never makes every layer's whole picture again.
   */
  private blockBuf: ArrayBuffer | null = null;
  private pixels(id: string, b: Box, made: Canvas[]): Canvas | null {
    if (this.stand?.id === id) return this.standPic(b);
    const warm = this.canvases.peek(id);
    if (warm || !this.canvases.isCold(id)) return warm ?? null;
    const n = this.find(id)?.node;
    if (!n?.tiles) return null;
    const c = this.take();
    made.push(c);
    const out = this.gather(n.tiles, b);
    if (out) ctxOf(c).putImageData(out, b.x0, b.y0);
    return c;
  }
  /**
   * The squares' parts inside the box gathered into one block, to be put on a sheet at once: each put on a canvas costs far more than
   * copying its rows, and a band or a brush's box takes slivers of many squares; where there is no square the block stays clear.
   */
  private gather(tiles: TileMap, b: Box): ImageData | null {
    const W = b.x1 - b.x0, H = b.y1 - b.y0;
    if (W <= 0 || H <= 0) return null;
    // (in one buffer kept for it, cleared first: a block made new at every frame and band was memory thrown away as fast)
    const need = W * H * 4;
    if (!this.blockBuf || this.blockBuf.byteLength < need) this.blockBuf = new ArrayBuffer(Math.max(need, (this.blockBuf?.byteLength ?? 0) * 2));
    const o = new Uint8ClampedArray(this.blockBuf, 0, need), o32 = new Uint32Array(this.blockBuf, 0, W * H);
    o32.fill(0);
    const out = new ImageData(o, W, H);
    for (const k of tilesIn(b.x0, b.y0, b.x1, b.y1, this.width, this.height)) {
      const v = tiles.get(k), t = v === undefined ? undefined : this.bank.get(v);
      if (!t) continue;
      const [tx, ty] = tileOf(k), ox = tx * TILE, oy = ty * TILE;
      const x0 = Math.max(b.x0, ox), y0 = Math.max(b.y0, oy), x1 = Math.min(b.x1, ox + t.width), y1 = Math.min(b.y1, oy + t.height);
      if (x1 <= x0 || y1 <= y0) continue;
      // (pixel by pixel as whole words: a copy call for each short row of a small square cost more than the copying)
      const d = new Uint32Array(t.data.buffer, t.data.byteOffset, t.width * t.height), rw = x1 - x0;
      for (let y = y0; y < y1; y++) {
        let from = (y - oy) * t.width + (x0 - ox), to = (y - b.y0) * W + (x0 - b.x0);
        for (let i = 0; i < rw; i++) o32[to++] = d[from++]!;
      }
    }
    return out;
  }
  /** A layer's picture drawn small into `x` (scaled by `k`), from its whole picture when there is one, else from its squares. */
  drawSmall(id: string, x: Ctx, k: number): boolean {
    let drawn = false;
    for (const step of this.drawSmallInto(id, x, k)) drawn = step;
    return drawn;
  }
  /**
   * `drawSmall` into copy `to`'s canvas of the same layer, cleared first (what followed the painting into it meanwhile drawn again), a
   * step at a time (yields between squares).
   */
  private *drawSmallSteps(id: string, to: Painting, k: number): Generator<boolean> {
    const c = to.canvases.peek(id);
    if (!c || !this.find(id)) return;
    const x = ctxOf(c);
    x.clearRect(0, 0, c.width, c.height);
    yield* this.drawSmallInto(id, x, k);
  }
  /** `drawSmall`'s steps: true once something is drawn; a yield after each square. */
  private *drawSmallInto(id: string, x: Ctx, k: number): Generator<boolean> {
    const warm = this.stand?.id === id ? this.standPic(null) : this.canvases.peek(id);
    if (warm) {
      x.drawImage(warm, 0, 0, this.width * k, this.height * k);
      return yield true;
    }
    const n = this.find(id)?.node;
    if (!n?.tiles) return yield false;
    // (made from the squares in one pass, each small pixel the mean of samples of the part it stands for, about eight across, and put at
    // once: a canvas put for each square was the slow part of a big file's thumbnails)
    if (k > 0.25) {
      // (a small painting: its squares drawn scaled, few and cheap)
      const t = (this.tileSheet ??= makeCanvas(TILE, TILE)), tx = ctxOf(t);
      for (const [key, v] of n.tiles) {
        const img = this.bank.get(v);
        if (!img) continue;
        const [cx, cy] = tileOf(key);
        tx.clearRect(0, 0, TILE, TILE);
        tx.putImageData(img, 0, 0);
        x.drawImage(t, 0, 0, img.width, img.height, cx * TILE * k, cy * TILE * k, img.width * k, img.height * k);
        yield false;
      }
      return yield true;
    }
    const tw = Math.max(1, x.canvas.width), th = Math.max(1, x.canvas.height);
    const sum = new Float64Array(tw * th * 4);
    const step = Math.max(1, Math.floor(1 / (k * 8)));
    // (how many samples fall in each small column and row, over the whole painting: an empty square counts as clear)
    const along = (len: number, out: number): Uint32Array => {
      const c = new Uint32Array(out);
      for (let o0 = 0; o0 < len; o0 += TILE) for (let v = 0; v < Math.min(TILE, len - o0); v += step) c[Math.min(out - 1, Math.floor((o0 + v) * k))]!++;
      return c;
    };
    const cols = along(this.width, tw), rows = along(this.height, th);
    for (const [key, v] of n.tiles) {
      const img = this.bank.get(v);
      if (!img) continue;
      const [cx, cy] = tileOf(key), ox = cx * TILE, oy = cy * TILE, d = img.data;
      for (let y = 0; y < img.height; y += step) {
        const row = Math.min(th - 1, Math.floor((oy + y) * k)) * tw;
        for (let xx = 0; xx < img.width; xx += step) {
          const i = (y * img.width + xx) * 4, a8 = d[i + 3]!;
          if (!a8) continue;
          const q = (row + Math.min(tw - 1, Math.floor((ox + xx) * k))) * 4;
          sum[q] = sum[q]! + d[i]! * a8;
          sum[q + 1] = sum[q + 1]! + d[i + 1]! * a8;
          sum[q + 2] = sum[q + 2]! + d[i + 2]! * a8;
          sum[q + 3] = sum[q + 3]! + a8;
        }
      }
      yield false;
    }
    const out = new ImageData(tw, th), od = out.data;
    for (let o = 0; o < tw * th; o++) {
      const q = o * 4, a = sum[q + 3]!, n = rows[Math.floor(o / tw)]! * cols[o % tw]!;
      if (!a || !n) continue;
      od[q] = sum[q]! / a;
      od[q + 1] = sum[q + 1]! / a;
      od[q + 2] = sum[q + 2]! / a;
      od[q + 3] = a / n;
    }
    x.putImageData(out, 0, 0);
    yield true;
  }
  private tileSheet: Canvas | null = null;
  /** Whole pictures let go, the least lately used first, while they take more than `layerPicsBytes` (never one being worked on). */
  trimPics(): void {
    const each = this.width * this.height * 4, ids = this.canvases.byUse(), used = new Set(this.inUse());
    let over = ids.length * each - this.layerPicsBytes;
    for (const id of ids) {
      if (over <= 0) break;
      const n = this.find(id)?.node;
      if (!n?.tiles || id === this.active || this.stand?.id === id || this.dirty.has(id) || used.has(id)) continue;
      this.canvases.cool(id);
      over -= each;
    }
  }

  /**
   * The squares `keys` of a layer's picture drawn again from `tiles` (what it holds now; the picture already shows `tiles` elsewhere), a
   * piece of 256 px at a time, put at once: a put for each small square was many times slower.
   */
  private drawTiles(c: Canvas, keys: Iterable<string>, tiles: TileMap): void {
    const x = ctxOf(c), pieces = new Map<string, Box>();
    for (const k of keys) {
      const [tx, ty] = tileOf(k), bx = Math.floor((tx * TILE) / BLOCK) * BLOCK, by = Math.floor((ty * TILE) / BLOCK) * BLOCK;
      pieces.set(`${bx},${by}`, { x0: bx, y0: by, x1: Math.min(this.width, bx + BLOCK), y1: Math.min(this.height, by + BLOCK) });
    }
    for (const b of pieces.values()) {
      const out = this.gather(tiles, b);
      if (out) x.putImageData(out, b.x0, b.y0);
    }
  }

  private copyOf(c: Canvas): Canvas {
    const out = makeCanvas(c.width, c.height);
    ctxOf(out).drawImage(c, 0, 0);
    return out;
  }

  /** The selection as it is now, kept as a version (call inside `change` after changing `selection`). The painting holds its version
   * as a layer holds its squares; a snapshot holds it again. */
  keepSelection(): void {
    if (!this.selection && this.selVersion !== null) {
      // (the selection that went, for Reselect)
      this.lastSel = canvasOf(this.selBank.get(this.selVersion)!);
    }
    this.selBank.release(this.selVersion ?? undefined);
    this.selVersion = this.selection ? this.selBank.add(readAll(this.selection)) : null;
  }

  /** Put back the squares of a layer painted since the last change (a stroke thrown away). */
  revert(id: string): void {
    const n = this.find(id)?.node, c = this.canvases.get(id), keys = this.dirty.get(id);
    if (!n?.tiles || !c || !keys) return;
    this.drawTiles(c, keys, n.tiles);
    this.dirty.delete(id);
    this.dropBefore();
    this.recompose(null);
  }

  /** Take a layer (and what is in it) out of the painting: its squares are let go. */
  remove(id: string): LayerMeta | null {
    const f = this.find(id);
    if (!f) return null;
    f.list.splice(f.index, 1);
    for (const n of walk([f.node])) {
      this.letGoOf(n);
      this.canvases.delete(n.id);
      this.dirty.delete(n.id);
    }
    return f.node;
  }

  /**
   * A fill or filter layer's own pixels to paint on, as the original's (how much of it shows, as a transparency mask's), made white, so
   * that it shows everywhere, the first time it is painted on; nothing for another kind or one that has them.
   */
  ownPixels(id: string): void {
    const n = this.find(id)?.node;
    if (n && (n.kind === "fill" || n.kind === "filter") && !n.tiles) this.givePixels(n, "#ffffff");
  }
  /** Give a new node (a mask that keeps pixels) a sheet and an empty tile map; `fill` paints it white first (everything shows). */
  givePixels(n: LayerMeta, fill?: string): Canvas {
    n.tiles = new Map();
    const c = makeCanvas(this.width, this.height);
    if (fill) {
      const x = ctxOf(c);
      x.fillStyle = fill;
      x.fillRect(0, 0, this.width, this.height);
      this.touched(n.id, { x0: 0, y0: 0, x1: this.width, y1: this.height });
    }
    this.canvases.set(n.id, c);
    return c;
  }

  /** A layer as it shows on its own (its masks applied, a filter layer on what is under it), the painting's size. */
  layerPicture(id: string): Canvas {
    const editing = this.vectorEditing;
    this.vectorEditing = null; // (a vector layer being edited is left out of the view only: its picture is still its own)
    try {
      return this.layerPictureNow(id);
    } finally {
      this.vectorEditing = editing;
    }
  }
  /**
   * A layer's picture `k` times the painting's size (a layer's thumbnail), as the original makes one from what it keeps: from a small copy
   * of the painting, its pixel layers drawn small from their squares, a clone's and a transform's move scaled with them, kept until
   * anything changes. A group, a clone or a filter layer of a big painting is never put together at full size for a small picture; its
   * styles' and filters' sizes made as small (`lod`).
   */
  layerPictureSmall(id: string, k: number): Canvas {
    const W = Math.max(1, Math.round(this.width * k)), H = Math.max(1, Math.round(this.height * k));
    const key = `${W}x${H}|${this.epoch}|${this.images.size}`;
    if (this.small?.key !== key || !this.smallFollows(this.small)) {
      this.small?.p.dispose();
      const revs = new Map<string, number>();
      for (const n of walk(this.nodes)) revs.set(n.id, this.revOf(n.id));
      this.small = { key, p: this.smallCopy(W, H), revs };
      this.smallMade++;
    }
    return this.small.p.layerPicture(id);
  }
  /** The layers' small copy (thumbnails) and each layer's revision it was made at. */
  private small: { key: string; p: Painting; revs: Map<string, number> } | null = null;
  /** How many small copies of the whole painting were made for the layers' pictures (for tests). */
  smallMade = 0;
  /**
   * The small copy brought up to date where only pixel layers' pixels changed since: each of those drawn small again into its own
   * canvas there, as the copy was made (`drawSmall` on a clear canvas: the same pixels as a copy made now), the rest kept. False when
   * anything else changed (a layer of another kind, one added or gone): then it is made again. Made again at every stroke, every
   * layer of a big file drawn small, it stopped the app for half a second as each stroke ended and now and then while painting.
   */
  private smallFollows(s: NonNullable<Painting["small"]>): boolean {
    if (s.p.disposed) return false;
    const changed: LayerMeta[] = [];
    let n = 0;
    for (const m of walk(this.nodes)) {
      n++;
      const was = s.revs.get(m.id);
      if (was === undefined) return false;
      if (was === this.revOf(m.id)) continue;
      if (!m.tiles || !s.p.canvases.peek(m.id)) return false;
      changed.push(m);
    }
    if (n !== s.revs.size) return false;
    const kx = s.p.width / this.width, full = { x0: 0, y0: 0, x1: s.p.width, y1: s.p.height };
    for (const m of changed) {
      const c = s.p.canvases.get(m.id)!, x = ctxOf(c);
      x.clearRect(0, 0, c.width, c.height);
      this.drawSmall(m.id, x, kx);
      s.p.touched(m.id, full);
      s.revs.set(m.id, this.revOf(m.id));
    }
    return true;
  }
  /** A copy of the painting `W` × `H` (smaller): its pixel layers drawn small from their squares, pictures, clones and moves scaled. */
  private smallCopy(W: number, H: number, later = false): Painting {
    const kx = W / this.width, ky = H / this.height;
    // (later: its pixel layers left clear, drawn small by `drawLayersLater` while the app is free, a few squares at a time)
    const p = this.remade(W, H, (from, to) => ctxOf(to).drawImage(from, 0, 0, W, H), (t) => ({ ...t, dx: t.dx * kx, dy: t.dy * ky }), [0, 0], undefined, (lid, to) => !later && this.drawSmall(lid, ctxOf(to), kx), later);
    p.lod = this.lod * kx;
    for (const m of walk(p.nodes)) if (m.cloneAt) m.cloneAt = { x: m.cloneAt.x * kx, y: m.cloneAt.y * ky };
    for (const [lid, c] of this.images) {
      const t = makeCanvas(W, H);
      ctxOf(t).drawImage(c, 0, 0, W, H);
      p.images.set(lid, t);
    }
    p.onSelection = this.onSelection;
    return p;
  }
  /**
   * A copy `k` times the painting's size (k < 1) for a big brush's quick preview: its strokes are painted there first, as fast as the pen
   * goes, and shown over this painting's picture (`showSmall`) until the stroke itself, painted in full behind them, is shown.
   */
  previewCopy(k: number): Painting {
    const copy = this.smallCopy(Math.max(1, Math.round(this.width * k)), Math.max(1, Math.round(this.height * k)));
    this.thickInto(copy);
    return copy;
  }
  /**
   * The thick paint each layer keeps (`thickPaint`) given to a small copy of this painting, so its strokes go on the same paint: its
   * colours and height read from this painting's, made small, where the copy's strokes first reach (only that much read, never all of a
   * big layer). Without it the copy's brush took the layer's lit colours for the paint's own and lit them again, on paint with no height.
   */
  private thickInto(copy: Painting): void {
    const W = this.width, H = this.height, w = copy.width, h = copy.height, kx = w / W, ky = h / H;
    // (the part of this painting's pixels a copy's pixel stands for, along one side)
    const from = (v: number, k: number, most: number): number => Math.min(most, Math.floor(v / k));
    for (const id of this.thickPaint.keys()) {
      if (!copy.find(id)) continue;
      // (this painting's paint as it is when the copy reads it, if this brush's last strokes on the layer are still what it shows)
      const now = (): ThickPaint | null => {
        const k = this.thickPaint.get(id);
        return k && k.rev === this.revOf(id) ? k : null;
      };
      const colour = new ExactPixels(w, h, (x, y, cw, ch) => {
        const k = now();
        if (!k) return ctxOf(copy.canvases.get(id)!).getImageData(x, y, cw, ch).data;
        const fx = from(x, kx, W - 1), fy = from(y, ky, H - 1), r = { x: fx, y: fy, w: Math.max(1, from(x + cw, kx, W) - fx), h: Math.max(1, from(y + ch, ky, H) - fy) };
        const src = k.colour.peek(r), out = new Uint8ClampedArray(cw * ch * 4);
        for (let yy = 0; yy < ch; yy++) {
          const a0 = from(y + yy, ky, H - 1) - fy, a1 = Math.max(a0 + 1, from(y + yy + 1, ky, H) - fy);
          for (let xx = 0; xx < cw; xx++) {
            const b0 = from(x + xx, kx, W - 1) - fx, b1 = Math.max(b0 + 1, from(x + xx + 1, kx, W) - fx);
            let sr = 0, sg = 0, sb = 0, sa = 0;
            for (let sy = a0; sy < a1; sy++)
              for (let sx = b0; sx < b1; sx++) {
                const i = (sy * r.w + sx) * 4;
                sr += src[i]!; sg += src[i + 1]!; sb += src[i + 2]!; sa += src[i + 3]!;
              }
            const o = (yy * cw + xx) * 4;
            if (sa <= 0) continue;
            out[o] = (sr / sa) * 255; out[o + 1] = (sg / sa) * 255; out[o + 2] = (sb / sa) * 255; out[o + 3] = (sa / ((a1 - a0) * (b1 - b0))) * 255;
          }
        }
        return out;
      });
      const height = new Uint8ClampedArray(w * h * 2), cols = Math.ceil(w / TILE), done = new Uint8Array(cols * Math.ceil(h / TILE));
      const fill = (b: Box): void => {
        for (let ty = Math.floor(b.y0 / TILE); ty * TILE < b.y1; ty++)
          for (let tx = Math.floor(b.x0 / TILE); tx * TILE < b.x1; tx++) {
            if (tx < 0 || ty < 0 || tx >= cols || ty * TILE >= h || done[ty * cols + tx]) continue;
            done[ty * cols + tx] = 1;
            const k = now();
            if (!k) continue;
            for (let y = ty * TILE; y < Math.min(h, (ty + 1) * TILE); y++) {
              const a0 = from(y, ky, H - 1), a1 = Math.max(a0 + 1, from(y + 1, ky, H));
              for (let x = tx * TILE; x < Math.min(w, (tx + 1) * TILE); x++) {
                const b0 = from(x, kx, W - 1), b1 = Math.max(b0 + 1, from(x + 1, kx, W));
                let g = 0, a = 0;
                for (let sy = a0; sy < a1; sy++)
                  for (let sx = b0; sx < b1; sx++) {
                    const i = (sy * W + sx) * 2, da = k.height[i + 1]!;
                    g += k.height[i]! * da;
                    a += da;
                  }
                if (a > 0) (height[(y * w + x) * 2] = g / a), (height[(y * w + x) * 2 + 1] = a / ((a1 - a0) * (b1 - b0)));
              }
            }
          }
      };
      copy.thickPaint.set(id, { rev: copy.revOf(id), colour, height, fill });
    }
  }
  /**
   * The same copy made while the app is free, a band of its picture at a time (`ready`), so a big file's copy never stops a stroke; null
   * when its picture cannot be drawn in bands (a filter layer reading round it or a transform: drawn whole at once, it would stop the
   * app as long as a big file's picture takes).
   */
  /** Saves running now (`whileSaving`): the preview's small copy waits meanwhile, so it never takes the app's time from a save. */
  private savesNow = 0;
  /** `make` run as a save: the small copy being made waits until it ends (made at the same time, it took about half of a big file's save). */
  async whileSaving<T>(make: () => Promise<T>): Promise<T> {
    this.savesNow++;
    try {
      return await make();
    } finally {
      this.savesNow--;
    }
  }
  previewCopyLater(want: number): { copy: Painting; k: number; ready: Promise<Painting> } {
    // (made for every painting, as the original's small planes are: one whose copy's layers would take more than `PREVIEW_MOST` gets it
    // smaller again, down to a sixteenth; its filter layers, masks and styles drawn on it at its size, as the original's are)
    let pics = 0;
    for (const m of walk(this.nodes)) if (m.tiles) pics++;
    let k = want;
    while (k > 1 / 16 && pics * Math.round(this.width * k) * Math.round(this.height * k) * 4 > PREVIEW_MOST) k /= 2;
    const copy = this.smallCopy(Math.max(1, Math.round(this.width * k)), Math.max(1, Math.round(this.height * k)), true);
    // (it keeps no undo of its own: its strokes are previews, the painting's undo is the one)
    copy.undoKept = 0;
    this.follower = { copy, of: this.head };
    return { copy, k, ready: this.drawLayersLater(copy).then(() => copy.ready(false)).then((c) => (this.thickInto(c), c)) };
  }
  /**
   * A copy's pixel layers (made by `smallCopy` with `later`) drawn small from this painting's, a few squares at a time with a moment for
   * the app between (at most about 8 ms at once), each as `drawSmall` draws it on a clear canvas: the same pixels as a copy made at once.
   * Made at once, every layer of a big file drawn small stopped the app for seconds (14 s on one), so such a painting had no preview.
   */
  private async drawLayersLater(copy: Painting): Promise<void> {
    const kx = copy.width / this.width, full = { x0: 0, y0: 0, x1: copy.width, y1: copy.height };
    let t0 = performance.now();
    for (const n of [...walk(copy.nodes)]) {
      if (!n.tiles) continue;
      // (drawn again when the painting changed meanwhile: what followed into it is drawn over by squares older or newer than it)
      for (let at = null as Snapshot | null; at !== this.head; ) {
        at = this.head;
        for (const _ of this.drawSmallSteps(n.id, copy, kx)) {
          if (copy.disposed) return;
          if (performance.now() - t0 > 8) {
            await new Promise((r) => setTimeout(r, 0));
            // (a save goes first: the copy is only for the next stroke's preview)
            while (this.savesNow && !copy.disposed) await new Promise((r) => setTimeout(r, 100));
            if (copy.disposed) return;
            t0 = performance.now();
          }
        }
      }
      copy.touched(n.id, full);
      copy.commitTiles(n);
    }
    copy.head = copy.snapshot();
  }
  /**
   * The preview's small copy (`previewCopyLater`) kept the same as this painting from stroke to stroke: each change of pixels alone
   * (a stroke kept, its undo and redo) is drawn small into it where it changed, so the next stroke's preview needs no new copy (made
   * again for every stroke, a big brush's strokes each began late by as long as the copy took). Any other change lets it go.
   */
  private follower: { copy: Painting; of: Snapshot } | null = null;
  /** The copy is this painting as it is now (made by `previewCopyLater` and kept the same since). */
  follows(copy: Painting): boolean {
    return this.follower?.copy === copy && this.follower.of === this.head && !copy.disposed;
  }
  /** The copy brought to the painting's new state `was` → now, where only `painted` layers' pixels changed in `box`; else let go. */
  private follow(was: Snapshot, box: Box | null, painted: readonly string[], looks: boolean): void {
    const f = this.follower;
    if (!f) return;
    this.follower = null;
    if (f.of !== was || looks || f.copy.disposed || f.copy.stand) return;
    if (box && painted.length) {
      const c = f.copy, kx = c.width / this.width, ky = c.height / this.height;
      const sb = clampBox({ x0: Math.floor(box.x0 * kx) - 1, y0: Math.floor(box.y0 * ky) - 1, x1: Math.ceil(box.x1 * kx) + 1, y1: Math.ceil(box.y1 * ky) + 1 }, c.width, c.height);
      const pairs = painted.map((id) => [this.canvases.peek(id), c.canvases.peek(id), id] as const);
      if (pairs.some(([a, b]) => !a || !b)) return;
      if (sb)
        c.change("Follow", () => {
          for (const [from, to, id] of pairs) {
            // (the whole layer drawn small inside the box, as the copy was made: the same pixels as a copy made now)
            clipTo(ctxOf(to!), sb, () => {
              const x = ctxOf(to!);
              x.clearRect(sb.x0, sb.y0, sb.x1 - sb.x0, sb.y1 - sb.y0);
              x.drawImage(from!, 0, 0, c.width, c.height);
            });
            c.touched(id, sb);
          }
        });
    }
    this.follower = { copy: f.copy, of: this.head };
  }
  /** The box of a copy `k` times this painting's size (its picture `pic`), shown in place of this picture there, a pixel wider for its
   *  smoothing, until the picture is made again there (`recompose`). */
  showSmall(pic: Canvas, box: Box, k: number): Box | null {
    const g = Math.ceil(1 / k), b = clampBox({ x0: Math.floor(box.x0) - g, y0: Math.floor(box.y0) - g, x1: Math.ceil(box.x1) + g, y1: Math.ceil(box.y1) + g }, this.width, this.height);
    if (!b) return null;
    if (this.beforePics) this.keepBefore(b);
    this.rough = unite(this.rough, b);
    const x = ctxOf(this.compCanvas), w = b.x1 - b.x0, h = b.y1 - b.y0;
    x.save();
    x.globalCompositeOperation = "copy";
    x.imageSmoothingEnabled = true;
    x.beginPath();
    x.rect(b.x0, b.y0, w, h);
    x.clip();
    x.drawImage(pic, b.x0 * k, b.y0 * k, w * k, h * k, b.x0, b.y0, w, h);
    x.restore();
    this.onChange(b);
    return b;
  }
  /**
   * The picture drawn again where it still shows a small copy enlarged (`showSmall`) that the last drawing (`drawn`) did not reach: a
   * tool's quick preview let go once its result is kept in full (the change drew only where the pixels changed), so none of it stays rough.
   */
  settle(): void {
    const r = this.rough, d = this.drawn.box;
    if (!r) return;
    this.rough = null;
    // (what of the rough box lies outside the last box drawn: the bands above and below it, and left and right of it between them)
    const bands: Box[] = !d
      ? [r]
      : [
          { x0: r.x0, y0: r.y0, x1: r.x1, y1: Math.min(r.y1, d.y0) },
          { x0: r.x0, y0: Math.max(r.y0, d.y1), x1: r.x1, y1: r.y1 },
          { x0: r.x0, y0: Math.max(r.y0, d.y0), x1: Math.min(r.x1, d.x0), y1: Math.min(r.y1, d.y1) },
          { x0: Math.max(r.x0, d.x1), y0: Math.max(r.y0, d.y0), x1: r.x1, y1: Math.min(r.y1, d.y1) },
        ];
    for (const b of bands) if (b.x1 > b.x0 && b.y1 > b.y0) this.recompose(b, false);
  }
  private layerPictureNow(id: string): Canvas {
    const out = makeCanvas(this.width, this.height), f = this.find(id);
    if (!f) return out;
    const full = { x0: 0, y0: 0, x1: this.width, y1: this.height };
    const under = makeCanvas(this.width, this.height), ux = ctxOf(under);
    // (what is under it drawn only for a layer that reads it: a filter layer, or a clone of one; any other's picture is its own)
    if (f.node.kind !== "mask" && this.readsUnder(f.node)) this.drawStack(ux, f.list.slice(0, f.index), full);
    const made: Canvas[] = [];
    const img = f.node.kind === "mask" ? this.canvases.get(id) ?? null : this.layerImage(f.node, full, ux, made);
    if (img) ctxOf(out).drawImage(img, 0, 0);
    for (const c of made) this.give(c);
    freeCanvas(under);
    return out;
  }

  /** Whether a layer's picture is made from what is under it (a filter layer, or a clone of one), so `layerPicture` draws that first. */
  readsUnder(n: LayerMeta, depth = 0): boolean {
    if (n.kind === "filter") return true;
    if (n.kind !== "clone" || !n.source || depth > 4) return false;
    const from = this.find(n.source)?.node;
    return !!from && from.id !== n.id && from.kind !== "mask" && this.readsUnder(from, depth + 1);
  }
  /**
   * Each layer `want` names, as `layerPicture` makes it, given to `got` (read at once: its sheet is used again after), all from one pass
   * over the painting: a filter layer's picture is made from all under it, so made one by one, each drew the layers under it again,
   * the filter layers among them filtering again, for every one. The app is given a moment after each layer at the top, and what
   * `got` returns is waited for there, so pictures being written do not pile up. Returns the layers given; one the pass cannot see as
   * `layerPicture` does (hidden, clipped to another, in a pass-through group, a group's picture kept) is left to `layerPicture`.
   */
  async eachLayerPicture(want: (n: LayerMeta) => boolean, got: (n: LayerMeta, c: Canvas) => unknown): Promise<Set<string>> {
    const given = new Set<string>();
    if (![...walk(this.nodes)].some(want)) return given;
    const full = { x0: 0, y0: 0, x1: this.width, y1: this.height }, sheets: Canvas[] = [];
    let waits: unknown[] = [];
    const visit: NonNullable<Painting["visit"]> = { want, fresh: null, got: (n, c) => (given.add(n.id), waits.push(got(n, c))), inside: new Map() };
    // (a group drawn with a layer wanted in it has its layers drawn first, a layer at a time on a sheet of its own, with a moment between:
    // the group is then drawn from that sheet; a group of many filter layers drawn in one go stopped the app for seconds)
    const ahead = (n: LayerMeta): boolean =>
      n.kind === "group" && n.visible && n.opacity > 0 && !this.peek.has(n.id) && !(n.passThrough && !n.masks?.some((m) => m.visible)) && [...walk(n.children ?? [])].some(want);
    const pass = async (cx: Ctx, list: readonly LayerMeta[]): Promise<void> => {
      for (let k = 0; k < list.length; ) {
        // (a layer and the layers clipped to it drawn together, as `drawStack` draws them)
        let e = k + 1;
        if (this.clipToLayer && !list[k]!.inherit) while (e < list.length && (list[e]!.inherit || list[e]!.kind === "mask")) e++;
        const unit = list.slice(k, e);
        k = e;
        for (const g of unit) {
          if (!ahead(g)) continue;
          const c = makeCanvas(this.width, this.height);
          sheets.push(c);
          await pass(ctxOf(c), g.children ?? []);
          visit.inside.set(g.id, c);
        }
        const editing = this.vectorEditing;
        this.vectorEditing = null; // (as `layerPicture`: a vector layer being edited is left out of the view only)
        this.visit = visit;
        visit.fresh = unit;
        try {
          this.drawStack(cx, unit, full);
        } finally {
          this.visit = null;
          this.vectorEditing = editing;
        }
        await Promise.all(waits);
        waits = [];
        await new Promise((r) => setTimeout(r, 0));
      }
    };
    const under = makeCanvas(this.width, this.height);
    sheets.push(under);
    try {
      await pass(ctxOf(under), [...this.nodes]);
    } finally {
      for (const c of sheets) freeCanvas(c);
    }
    return given;
  }
  /** While `eachLayerPicture` runs a pass: what it wants, and the list being drawn on a sheet of its own (its layers' pictures are as `layerPicture` makes them). */
  private visit: { want: (n: LayerMeta) => boolean; got: (n: LayerMeta, c: Canvas) => void; fresh: readonly LayerMeta[] | null; inside: Map<string, Canvas> } | null = null;

  /** A copy of a layer (and what is in it), with new ids, holding the same squares. */
  copyNode(n: LayerMeta, name = n.name): LayerMeta {
    const out = cloneMeta(n);
    out.name = name;
    for (const m of walk([out])) {
      const old = m.id;
      m.id = newId(m.kind === "group" ? "g" : "l");
      if (m.beyond) this.bank.holdAll(m.beyond);
      if (m.tiles) {
        this.bank.holdAll(m.tiles);
        const c = makeCanvas(this.width, this.height), from = this.canvases.get(old);
        if (from) ctxOf(c).drawImage(from, 0, 0);
        this.canvases.set(m.id, c);
      }
    }
    return out;
  }

  /**
   * The painting cut to `box` (a new painting, its layers, masks and groups as they are, moved so the box's corner is the new corner),
   * or null when the box holds nothing of it. With `grow` the box may go past the painting (what is past it is empty), up to the
   * largest size. The selection is cut and moved with it; history starts again (the app keeps this one to go back to).
   */
  cropped(box: Box, grow = false): Painting | null {
    const r = { x0: Math.round(box.x0), y0: Math.round(box.y0), x1: Math.round(box.x1), y1: Math.round(box.y1) };
    const b = grow ? (r.x1 > r.x0 && r.y1 > r.y0 && r.x1 - r.x0 <= MAX_SIDE && r.y1 - r.y0 <= MAX_SIDE ? r : null) : clampBox(r, this.width, this.height);
    if (!b) return null;
    // (the guides and the grid's offset go with the pixels, as the original's image-wide moves take them)
    // (a new canvas size keeps every layer's pixels, those outside it too, as the original's; a crop lets those outside it go)
    return this.remade(b.x1 - b.x0, b.y1 - b.y0, (from, to) => ctxOf(to).drawImage(from, -b.x0, -b.y0), undefined, [-b.x0, -b.y0], undefined, undefined, false, grow ? [-b.x0, -b.y0] : null);
  }

  /**
   * The painting at a new size, each of its pixel canvases (layers, masks and the selection) drawn into a clear one by `draw`, and a
   * transform mask's move changed by `retransform` when given. History starts again (the app keeps this one to go back to).
   */
  remade(w: number, h: number, draw: (from: Canvas, to: Canvas) => void, retransform?: (t: NonNullable<LayerMeta["transform"]>) => NonNullable<LayerMeta["transform"]>, /** How far the guides and the grid's offset move with the pixels. */ shift: readonly [number, number] = [0, 0], /** The guides' new places, when the change moves them otherwise (a scale, a turn). */ guides?: { h: number[]; v: number[] }, /** A pixel layer drawn into its new canvas some other way than from its picture by `draw` (false: left clear). */ own?: (id: string, to: Canvas) => boolean, /** Its picture drawn by `ready`, not at once. */ later = false, /** A move only (a new canvas size): each paint layer's pixels outside the painting kept, moved by it, those that come inside shown. */ keepOut: readonly [number, number] | null = null): Painting {
    const sel = this.selection;
    return new Painting(w, h, (p) => {
      p.resolution = this.resolution;
      p.background = [...this.background];
      p.profile = this.profile;
      const [sx, sy] = this.grid.spacing, wrap = (v: number, s: number): number => ((v % s) + s) % s;
      p.grid = { ...this.grid, spacing: [sx, sy], offset: [wrap(this.grid.offset[0] + shift[0], sx), wrap(this.grid.offset[1] + shift[1], sy)] };
      p.guides = guides ? { ...this.guides, ...guides } : { ...this.guides, h: this.guides.h.map((y) => y + shift[1]), v: this.guides.v.map((x) => x + shift[0]) };
      p.compositions = this.compositions.map((c) => ({ ...c, visible: { ...c.visible }, open: { ...c.open } }));
      p.nodes = this.nodes.map((n) => {
        const out = { ...cloneMeta(n) };
        for (const m of walk([out])) {
          if (m.transform) m.transform = retransform ? retransform({ ...m.transform }) : { ...m.transform };
          // (versions of this painting's: the new one keeps its own, made below when the change only moves them)
          delete m.beyond;
          if (!m.tiles) continue;
          m.tiles = new Map();
          const c = makeCanvas(p.width, p.height), from = own ? null : this.canvases.get(m.id);
          if (own ? own(m.id, c) : from && (draw(from, c), true)) p.touched(m.id, { x0: 0, y0: 0, x1: p.width, y1: p.height });
          p.canvases.set(m.id, c);
        }
        return out;
      });
      if (keepOut)
        for (const m of walk(p.nodes)) {
          const w = m.kind === "paint" ? this.whole(m.id) : null;
          if (w) p.placeWhole(m.id, w.pic, w.x0 + keepOut[0], w.y0 + keepOut[1]);
        }
      p.active = this.active;
      if (sel) {
        const c = makeCanvas(p.width, p.height);
        draw(sel, c);
        p.selection = c;
        if (!p.selectionAlpha()?.some((v) => v)) p.selection = null;
        p.keepSelection();
      }
    }, later);
  }

  // ---- checkpoints

  /** Keep a layer as it is now, of any kind, with all it holds (no undo step: a checkpoint is a bookmark of the layer). */
  checkpoint(id: string, name: string): Checkpoint | null {
    const f = this.find(id);
    if (!f) return null;
    // (the layer as the last checkpoint kept it: that one, not a second of the same)
    const last = this.checkpoints.get(id)?.at(-1);
    if (last && sameNode(last.node, f.node)) return last;
    const node = cloneMeta(f.node);
    for (const n of walk([node])) this.holdOf(n);
    const pic = this.layerPictureSmall(id, Math.min(1, 160 / Math.max(this.width, this.height)));
    const cp: Checkpoint = { id: newId("c"), name, at: Date.now(), node, pic: readAll(pic) };
    const list = this.checkpoints.get(id) ?? [];
    list.push(cp);
    this.checkpoints.set(id, list);
    return cp;
  }
  /** Put a layer back as a checkpoint kept it, all it holds with it (one undo step). */
  restoreCheckpoint(layer: string, cp: string): boolean {
    const f = this.find(layer), c = this.checkpoints.get(layer)?.find((x) => x.id === cp);
    if (!f || !c) return false;
    this.change(`Back to “${c.name}”`, () => {
      const old = f.list[f.index]!, fresh = cloneMeta(c.node);
      const was = new Map<string, TileMap>();
      for (const n of walk([old])) {
        if (n.tiles) was.set(n.id, n.tiles);
        this.letGoOf(n);
      }
      for (const n of walk([fresh])) this.holdOf(n);
      f.list[f.index] = fresh;
      // (each of its pixel layers drawn again where its squares differ; those it did not have then go)
      const live = new Set<string>();
      for (const n of walk([fresh])) {
        if (!n.tiles) continue;
        live.add(n.id);
        this.syncPic(n.id, was.get(n.id), n.tiles);
      }
      for (const id of was.keys()) if (!live.has(id)) this.canvases.delete(id);
      if (!this.find(this.active)) this.active = layer;
    });
    this.recompose(null);
    return true;
  }
  dropCheckpoint(layer: string, cp: string): boolean {
    const list = this.checkpoints.get(layer), i = list?.findIndex((x) => x.id === cp) ?? -1;
    if (!list || i < 0) return false;
    for (const n of walk([list[i]!.node])) this.letGoOf(n);
    list.splice(i, 1);
    return true;
  }
  /** A checkpoint's picture, at most `max` px a side. */
  checkpointPicture(cp: Checkpoint, max: number): Canvas {
    const k = Math.min(1, max / Math.max(cp.pic.width, cp.pic.height));
    const out = makeCanvas(Math.max(1, cp.pic.width * k), Math.max(1, cp.pic.height * k));
    ctxOf(out).drawImage(canvasOf(cp.pic), 0, 0, out.width, out.height);
    return out;
  }

  // ---- drawing the painting

  /** Draw the layers into `comp` (all of it, or the box). */
  recompose(box: Box | null, looks = !box, from?: string | readonly string[]): void {
    if (looks) this.epoch++; // (the layers' look changed: what is kept under the painted layer is made again)
    // (a change shows as far round it as the effects carry it: those that see it, when the layer it is on is known)
    const readers = box && from !== undefined ? this.readersOf(from) : null;
    const b = box && this.grown(box, readers);
    if (this.beforePics) this.keepBefore(b && !this.wide(readers) ? b : null);
    const ids = from === undefined ? [] : typeof from === "string" ? [from] : from;
    this.drawn = { box: b && !this.wide(readers) ? { ...b } : null, readers: readers ? readers.size : -1, changed: ids.length, names: ids.slice(0, 8).map((id) => this.find(id)?.node.name ?? id) };
    // (a tool's result kept while its preview shows: drawn in bands after it, the preview shown meanwhile)
    if (this.deferDraw && !this.unready) return this.defer(b ?? { x0: 0, y0: 0, x1: this.width, y1: this.height }, b ? readers : null, b ? box : null);
    const t0 = performance.now(), all = this.wide(readers);
    this.drawComp(b, readers, box);
    // (what drawing all of the picture again takes, for a stroke to show it at most every few times that: `drawsAll`)
    if (all) this.wideMs = performance.now() - t0;
    this.onChange(b);
    if (!this.stand) this.warmUnder();
  }
  /** How long the last change that drew all of the picture again took (ms). */
  wideMs = 0;
  /** Whether a change of layer `id` draws all of the picture again (a filter layer over it reading all of what is under it). */
  drawsAll(id: string): boolean {
    return this.wide(this.readersOf(id));
  }
  /** The picture's pieces as they were before the stroke being painted changed them (null: none kept, as it changed too much). */
  beforePics: Map<string, Canvas> | null = null;
  /** The `epoch` when `beforePics` was begun. */
  private picsEpoch = 0;
  /** Where the picture shows a small copy enlarged (`showSmall`), until drawn again there (null: nowhere). */
  private rough: Box | null = null;
  /** The pieces a stroke about to be painted changes kept from now on; not while the picture is rough somewhere. */
  startPics(): void {
    this.dropBefore();
    if (this.rough || this.pending) return;
    this.beforePics = new Map();
    this.picsEpoch = this.epoch;
  }
  /** Whether pieces kept in `epoch` are still the picture: the same look, nothing shown in place of a layer, nothing rough. */
  private picsGood(epoch: number): boolean {
    return epoch === this.epoch && !this.stand && !this.rough && !this.pending;
  }
  /** How many undos and redos put a step's picture back (for tests). */
  picsUsed = 0;
  /** The pieces of `b` (null: all of the picture) not kept yet copied before they are drawn again; past half of the picture, none. */
  private keepBefore(b: Box | null): void {
    const m = this.beforePics;
    if (!m) return;
    const all = this.blocksIn({ x0: 0, y0: 0, x1: this.width, y1: this.height });
    const sqs = b ? this.blocksIn(b) : all;
    for (const q of sqs) {
      const k = `${q.x0},${q.y0}`;
      if (m.has(k)) continue;
      if (m.size >= all.length / 2) return void this.dropBefore();
      m.set(k, this.copyPiece(q));
    }
  }
  private dropBefore(): void {
    for (const c of this.beforePics?.values() ?? []) freeCanvas(c);
    this.beforePics = null;
  }
  /** A piece of the picture copied as it is. */
  private copyPiece(q: Box): Canvas {
    const w = q.x1 - q.x0, h = q.y1 - q.y0, c = makeCanvas(w, h);
    ctxOf(c).drawImage(this.compCanvas, q.x0, q.y0, w, h, 0, 0, w, h);
    return c;
  }
  /** The pieces `m` put back in the picture (each as it was copied), the box they cover told to the view. */
  private putPieces(m: Map<string, Canvas>): void {
    // (what is kept under a filter layer reading all is not put back with them: made again at the next change)
    this.dropWide();
    const x = ctxOf(this.compCanvas);
    let box: Box | null = null;
    // (each piece cleared, then drawn: `copy` would empty the picture round it too)
    for (const [k, c] of m) {
      const [x0, y0] = k.split(",").map(Number) as [number, number];
      x.clearRect(x0, y0, c.width, c.height);
      x.drawImage(c, x0, y0);
      box = unite(box, { x0, y0, x1: x0 + c.width, y1: y0 + c.height });
    }
    this.onChange(box);
  }
  /** The pictures kept by the steps before a new one given back. */
  private freeUndoPics(): void {
    for (const s of this.undoSteps) if (s.pics) this.freePics(s);
  }
  private freePics(s: Step): void {
    for (const m of [s.pics?.before, s.pics?.after]) for (const c of m?.values() ?? []) freeCanvas(c);
    delete s.pics;
  }
  /**
   * Where a change of the layers' look shows (null: nowhere, "all": all of it): a layer shown, hidden, faded, blended or moved in the
   * order, added or taken away changes the picture only where it has paint (a group where its layers have); a fill, a filter, a picture,
   * a vector or a clone layer, a mask, or the background, all of it. The selection is not part of the picture.
   */
  private lookBox(before: LayerMeta[], after: LayerMeta[], bgChanged: boolean): Box | "all" | null {
    if (bgChanged) return "all";
    // (a clone shows another layer's look somewhere else)
    for (const n of [...walk(before), ...walk(after)]) if (n.kind === "clone") return "all";
    type Info = { sig: string; parent: string; node: LayerMeta };
    const info = (nodes: LayerMeta[]): Map<string, Info> => {
      const m = new Map<string, Info>();
      const go = (list: LayerMeta[], parent: string): void => {
        for (const n of list) {
          const { tiles: _t, children: _c, masks: _m, ...own } = n;
          // (whether it has pixels of its own is part of its look: a fill or filter layer painted on, or back without them on undo)
          m.set(n.id, { sig: `${JSON.stringify(own)}|${n.tiles ? 1 : 0}`, parent, node: n });
          if (n.children) go(n.children, n.id);
          if (n.masks) go(n.masks, n.id);
        }
      };
      go(nodes, "");
      return m;
    };
    const A = info(before), B = info(after);
    let box: Box | null = null, all = false;
    const add = (b: Box | "all" | null): void => {
      if (b === "all") all = true;
      else if (b) box = box ? { x0: Math.min(box.x0, b.x0), y0: Math.min(box.y0, b.y0), x1: Math.max(box.x1, b.x1), y1: Math.max(box.y1, b.y1) } : b;
    };
    const region = (n: LayerMeta): Box | "all" | null => {
      // (a style's shadow or glow, or a filter that reaches around, shows past the layer's own paint)
      if (hasEffects(n.style) || (n.filter && filterReach(this.fx(n.filter)) > 0)) return "all";
      if (n.kind === "group") {
        let r: Box | null = null;
        for (const k of n.children ?? []) {
          const b = region(k);
          if (b === "all") return "all";
          if (b) r = r ? { x0: Math.min(r.x0, b.x0), y0: Math.min(r.y0, b.y0), x1: Math.max(r.x1, b.x1), y1: Math.max(r.y1, b.y1) } : b;
        }
        return r;
      }
      if (n.kind !== "paint" || !n.tiles || n.masks?.length) return "all";
      let r: Box | null = null;
      for (const k of n.tiles.keys()) {
        const [tx, ty] = tileOf(k);
        const t = { x0: tx * TILE, y0: ty * TILE, x1: Math.min(this.width, (tx + 1) * TILE), y1: Math.min(this.height, (ty + 1) * TILE) };
        r = r ? { x0: Math.min(r.x0, t.x0), y0: Math.min(r.y0, t.y0), x1: Math.max(r.x1, t.x1), y1: Math.max(r.y1, t.y1) } : t;
      }
      return r;
    };
    // (a mask changes its layer: the layer's place, whatever it holds)
    const of = (m: Map<string, Info>, i: Info): LayerMeta => (i.node.kind === "mask" ? (m.get(i.parent)?.node ?? i.node) : i.node);
    for (const [id, a] of A) {
      const b = B.get(id);
      if (!b || b.sig !== a.sig || b.parent !== a.parent) add(region(of(A, a)));
      if (b && (b.sig !== a.sig || b.parent !== a.parent)) add(region(of(B, b)));
      if (all) return "all";
    }
    for (const [id, b] of B) if (!A.has(id)) add(region(of(B, b)));
    if (all) return "all";
    // (layers moved in the order: where those between the first and the last moved ones have paint)
    const kids = (m: Map<string, Info>): Map<string, string[]> => {
      const k = new Map<string, string[]>();
      for (const [id, i] of m) if (i.node.kind !== "mask") (k.get(i.parent) ?? k.set(i.parent, []).get(i.parent)!).push(id);
      return k;
    };
    const ka = kids(A), kb = kids(B);
    for (const [parent, la] of ka) {
      const common = new Set((kb.get(parent) ?? []).filter((id) => A.get(id)?.parent === parent));
      const xa = la.filter((id) => common.has(id)), xb = (kb.get(parent) ?? []).filter((id) => common.has(id) && xa.includes(id));
      let lo = 0, hi = xa.length - 1;
      while (lo <= hi && xa[lo] === xb[lo]) lo++;
      while (hi >= lo && xa[hi] === xb[hi]) hi--;
      for (let i = lo; i <= hi; i++) add(region(A.get(xa[i]!)!.node));
      if (all) return "all";
    }
    return box;
  }
  private drawComp(box: Box | null, readers: ReadonlySet<LayerMeta> | null = null, raw: Box | null = null): void {
    this.drawing = readers;
    try {
      this.drawCompIn(box, readers, raw);
    } finally {
      this.drawing = null;
    }
  }
  /** The layers that see the change being drawn now (null: not known, or no change is being drawn). */
  private drawing: ReadonlySet<LayerMeta> | null = null;
  /**
   * Whether what is kept under a layer (`lv`, of `list`) can stand for the layers under it over all of `b` in the change being drawn:
   * all of `b` made, and none of those layers sees the change. Then the drawing starts from it, as a stroke's step does: the same pixels,
   * without the layers under (a Clear on a big painting, its undo and an undo after it drew every masked layer again).
   */
  private keptOver(lv: NonNullable<Painting["under"]>, list: readonly LayerMeta[], b: Box): boolean {
    const r = this.drawing;
    if (!r) return false;
    for (const n of walk(list.slice(0, lv.i))) if (r.has(n)) return false;
    return this.blocksIn(b).every((q) => lv.done.has(`${q.x0},${q.y0}`));
  }
  private drawCompIn(box: Box | null, readers: ReadonlySet<LayerMeta> | null, raw: Box | null): void {
    const wide = this.wide(readers);
    const b = box && !wide ? box : { x0: 0, y0: 0, x1: this.width, y1: this.height };
    const r = this.rough;
    if (r && b.x0 <= r.x0 && b.y0 <= r.y0 && b.x1 >= r.x1 && b.y1 >= r.y1) this.rough = null;
    // (a filter layer reading all of what is under it (Small Tiles): what is under it kept, drawn again only where the change is)
    const j = wide ? this.wideAt(readers) : -1;
    if (j > 0) return this.drawOverWide(box && raw, readers, j);
    this.composeReaching(ctxOf(this.compCanvas), b, this.nodes, !!box && !wide);
  }
  /**
   * The layers of `list` drawn into `x` in the box `b`; `keep`: a change in the box alone (what is kept under the painted layer may be
   * used). A filter layer reading round, as the original's: all drawn as far round the box as the filters reach, on a sheet of its own,
   * and only the box put in `x`: what is round it is right only for the filters under it.
   */
  private composeReaching(x: Ctx, b: Box, list: readonly LayerMeta[], keep: boolean): void {
    const reach = keep ? this.filterLayersReach(list) : 0;
    if (reach > 0) {
      const g = { x0: Math.max(0, b.x0 - reach), y0: Math.max(0, b.y0 - reach), x1: Math.min(this.width, b.x1 + reach), y1: Math.min(this.height, b.y1 + reach) };
      const sheet = this.take();
      this.composeInto(ctxOf(sheet), g, true, list);
      const w = b.x1 - b.x0, h = b.y1 - b.y0;
      x.clearRect(b.x0, b.y0, w, h);
      x.drawImage(sheet, b.x0, b.y0, w, h, b.x0, b.y0, w, h);
      this.give(sheet);
      return;
    }
    this.composeInto(x, b, keep, list);
  }
  /**
   * What the background and the layers under the lowest filter layer reading all of what is under it (Small Tiles) make, kept over all
   * of the painting, as the original keeps each layer's projection: a change under it is drawn again in this only in its own box (and as
   * far round as the filters under it read), then only that filter layer and those over it over all of the picture. Good while the
   * layers' look (`epoch`), the background, the layers left out and the clipping stay as they were.
   */
  private wideUnder: { id: string; epoch: number; key: string; peek: ReadonlySet<string>; canvas: Canvas } | null = null;
  /** How many whole-picture drawings started from `wideUnder` (for tests). */
  wideUsed = 0;
  /** Set while the picture is made again to be compared (`staleness`): drawn without `wideUnder`, as it was before it. */
  private plainDraw = false;
  /**
   * Where in the painting's list the lowest shown filter layer reading all of what is under it is, when it (and those over it) alone
   * make a change draw all of the picture again: nothing under it reads all of anything for the change (−1: none, or another reason).
   */
  private wideAt(readers: ReadonlySet<LayerMeta> | null): number {
    if (this.plainDraw || this.visit) return -1;
    const list = this.nodes;
    const j = list.findIndex((n) => n.visible && !this.peek.has(n.id) && n.kind === "filter" && !!n.filter && filterReach(this.fx(n.filter)) === Infinity);
    if (j <= 0 || list[j]!.inherit) return -1;
    for (const n of walk(list.slice(0, j))) {
      if (!n.visible) continue;
      if ((this.needOf(n) === Infinity && (!readers || readers.has(n))) || (n.kind === "filter" && n.filter && filterReach(this.fx(n.filter)) === Infinity)) return -1;
    }
    return j;
  }
  /**
   * All of the picture drawn again for a change in `raw` (null: not known, all of what is kept is made again) under a filter layer reading
   * all (`wideAt`, at `j`): what is kept under it (`wideUnder`) drawn again in the change's box, then it and the layers over it over all of
   * the picture. The same pixels as all the layers drawn over all of it (`staleness` compares with that).
   */
  private drawOverWide(raw: Box | null, readers: ReadonlySet<LayerMeta> | null, j: number): void {
    const all = { x0: 0, y0: 0, x1: this.width, y1: this.height }, below = this.nodes.slice(0, j), top = this.nodes[j]!;
    const key = `${this.background.join(",")}|${this.clipToLayer ? 1 : 0}`;
    let k = this.wideUnder;
    if (!raw || !k || k.id !== top.id || k.epoch !== this.epoch || k.key !== key || k.peek !== this.peek || k.canvas.width !== this.width || k.canvas.height !== this.height) {
      const canvas = k && k.canvas.width === this.width && k.canvas.height === this.height ? k.canvas : (k && freeCanvas(k.canvas), makeCanvas(this.width, this.height));
      k = this.wideUnder = { id: top.id, epoch: this.epoch, key, peek: this.peek, canvas };
      this.composeInto(ctxOf(canvas), all, false, below);
    } else {
      // (in the change's box, as far round as the layers under it that see the change carry it; drawn there even when none does, as a
      // box drawn again always is)
      const inBelow = new Set(walk(below)), seen = new Set([...(readers ?? inBelow)].filter((n) => inBelow.has(n)));
      this.composeReaching(ctxOf(k.canvas), this.grown(raw, seen), below, true);
      this.wideUsed++;
    }
    const x = ctxOf(this.compCanvas);
    x.save();
    x.globalCompositeOperation = "copy";
    x.drawImage(k.canvas, 0, 0);
    x.restore();
    this.drawStack(x, this.nodes.slice(j), all);
  }
  private dropWide(): void {
    if (this.wideUnder) freeCanvas(this.wideUnder.canvas);
    this.wideUnder = null;
  }
  /** How far round a box the shown filter layers of `list` read what is under them, all together. */
  private filterLayersReach(list: readonly LayerMeta[] = this.nodes): number {
    let r = 0;
    for (const n of walk(list)) if (n.visible && n.kind === "filter" && n.filter) r += Math.ceil(filterReach(this.fx(n.filter)));
    return r;
  }
  /** The layers of `list` (the painting's, or those under some of it) drawn into `x` in the box `b` (cleared first); `keep`: what is kept
   *  under the painted layer may be used. */
  private composeInto(x: Ctx, b: Box, keep: boolean, list: readonly LayerMeta[] = this.nodes): void {
    this.maskedEra++;
    x.save();
    x.beginPath();
    x.rect(b.x0, b.y0, b.x1 - b.x0, b.y1 - b.y0);
    x.clip();
    x.clearRect(b.x0, b.y0, b.x1 - b.x0, b.y1 - b.y0);
    // (what is kept under the painted layer, when that layer is in `list`)
    const at = this.keepId ?? this.held?.top ?? this.active, u0 = at ? this.underFor(at, true) : null, u = u0 && u0.i <= list.length ? u0 : null;
    const kept = keep && this.keepId ? u : keep && u && this.keptOver(u, list, b) ? u : null;
    if (kept) {
      this.underIn(kept, b);
      // (a stroke's step: what is under its layer, drawn once, then only its layer and those over it: the same pixels, a few layers)
      x.drawImage(kept.canvas, b.x0, b.y0, b.x1 - b.x0, b.y1 - b.y0, b.x0, b.y0, b.x1 - b.x0, b.y1 - b.y0);
      this.underUsed++;
      this.drawStack(x, list.slice(kept.i), b);
    } else {
      this.fillBackground(x, b);
      // (the painting drawn: what is under the painted layer kept on the way where this drawing gets it right, so it is not drawn a second
      // time while the app rests: a big file was drawn twice after it opened, the second time holding the pointer)
      if (u && this.seedUnder(x, u, b, list)) this.drawStack(x, list.slice(u.i), b);
      else this.drawStack(x, list, b);
    }
    x.restore();
  }
  /**
   * The layers of `list` under level `lv` drawn into `x` over `b`, and its squares not made yet that this gets right copied into it on the
   * way: those inside `b`, clear of its sides by as far as the filter layers under read (no room at the painting's own edges). False, with
   * nothing drawn, when there are none.
   */
  private seedUnder(x: Ctx, lv: NonNullable<Painting["under"]>, b: Box, list: readonly LayerMeta[]): boolean {
    let reach = 0;
    for (const n of walk(list.slice(0, lv.i))) if (n.visible && n.kind === "filter" && n.filter) reach += Math.ceil(filterReach(this.fx(n.filter)));
    const r = { x0: b.x0 <= 0 ? 0 : b.x0 + reach, y0: b.y0 <= 0 ? 0 : b.y0 + reach, x1: b.x1 >= this.width ? this.width : b.x1 - reach, y1: b.y1 >= this.height ? this.height : b.y1 - reach };
    const sqs = this.blocksIn(r).filter((q) => q.x0 >= r.x0 && q.y0 >= r.y0 && q.x1 <= r.x1 && q.y1 <= r.y1 && !lv.done.has(`${q.x0},${q.y0}`));
    if (!sqs.length) return false;
    this.drawStack(x, list.slice(0, lv.i), b);
    const cu = ctxOf(lv.canvas);
    for (const q of sqs) {
      const w = q.x1 - q.x0, h = q.y1 - q.y0;
      cu.clearRect(q.x0, q.y0, w, h);
      cu.drawImage(x.canvas, q.x0, q.y0, w, h, q.x0, q.y0, w, h);
      lv.done.add(`${q.x0},${q.y0}`);
    }
    return true;
  }
  private fillBackground(x: Ctx, b: Box): void {
    const [r, g, bl, a] = this.background;
    if (a <= 0) return;
    x.fillStyle = `rgb(${r} ${g} ${bl} / ${a / 255})`;
    x.fillRect(b.x0, b.y0, b.x1 - b.x0, b.y1 - b.y0);
  }

  /**
   * Everything under the top layer that holds the one painted on (the background and the layers below), kept in one picture made a
   * square at a time: the first time a stroke reaches a square, or while the app is idle, the layers under are drawn there once; each step
   * of a stroke then draws only its layer and those over it, whatever the number of layers under. Good while the layers' look (`epoch`)
   * and the pixels of those under (their revisions) stay as they were; then made again from nothing, never shown half made.
   */
  private under: { top: string; i: number; epoch: number; revs: number; canvas: Canvas; done: Set<string> } | null = null;
  private epoch = 0;
  private warmWait = 0;
  /** How many composes used what is kept under the painted layer (for tests). */
  underUsed = 0;
  /** Whether what is kept under the active layer is all made and good now (for tests). */
  get underReady(): boolean {
    const u = this.underFor(this.active);
    return !!u && u.done.size >= this.blocksIn({ x0: 0, y0: 0, x1: this.width, y1: this.height }).length;
  }
  /** Where the top layer holding `id` is, and the revisions of all under it; null when nothing can be kept (nothing under it, or a clone
   *  under it shows what is painted). */
  private underOf(id: string): { top: string; i: number; revs: number } | null {
    return this.levelOf(this.nodes, id);
  }
  /** In a list of layers (the painting's, or a group's), the one holding `id` and the revisions of all under it; null when nothing
   *  under it can be kept. */
  private levelOf(list: readonly LayerMeta[], id: string): { top: string; i: number; revs: number } | null {
    let i = list.findIndex((n) => [...walk([n])].some((m) => m.id === id));
    // (clipped to the layer under: that layer and those clipped to it are drawn together, so what is kept under ends below that layer)
    while (this.clipToLayer && i > 0 && list[i]!.inherit) i--;
    if (i <= 0) return null;
    const inTop = new Set([...walk([list[i]!])].map((m) => m.id));
    let revs = 0;
    for (const n of walk(list.slice(0, i))) {
      if (n.kind === "clone" && n.source && inTop.has(n.source)) return null;
      revs += this.revOf(n.id);
    }
    return { top: list[i]!.id, i, revs };
  }
  /**
   * The same one level down, as the original keeps each group's own picture: inside a group that holds the painted layer, its layers
   * under that layer kept in one picture made a square at a time, so a step of a stroke draws only the painted layer and those over it
   * in that group. Kept for two groups at most (the nearest the painted layer), each the painting's size.
   */
  private inner = new Map<string, NonNullable<Painting["under"]>>();
  /** How many groups were drawn from what is kept inside them (for tests). */
  innerUsed = 0;
  /** How many squares of what is kept under the painted layer (or inside a group) were drawn for it alone, not kept on the way (for tests). */
  underMade = 0;
  /** What the last change drew again: its box (null: all of the painting) and how many layers see it (−1: every one), for the speed bench. */
  drawn: { box: Box | null; readers: number; changed: number; names: string[] } = { box: null, readers: -1, changed: 0, names: [] };
  /** How many squares of masked layers and groups were made (for the speed bench: made again means not kept). */
  maskedMade = 0;
  private innerFor(g: LayerMeta, id: string, begin: boolean): NonNullable<Painting["under"]> | null {
    const at = this.levelOf(g.children ?? [], id), u = this.inner.get(g.id);
    if (!at) return null;
    if (u && u.epoch === this.epoch && at.top === u.top && at.i === u.i && at.revs === u.revs) return u;
    if (!begin) return null;
    if (!u)
      for (const [k, v] of this.inner)
        if (this.inner.size >= 2 && !this.find(k)?.node.children?.some((c) => [...walk([c])].some((m) => m.id === id))) {
          freeCanvas(v.canvas);
          this.inner.delete(k);
        }
    if (!u && this.inner.size >= 2) return null;
    const canvas = u?.canvas.width === this.width && u.canvas.height === this.height ? u.canvas : makeCanvas(this.width, this.height);
    const lv = { ...at, epoch: this.epoch, canvas, done: new Set<string>() };
    this.inner.set(g.id, lv);
    return lv;
  }
  /** The groups (not passing through) holding `id`, from the outermost. */
  private groupsTo(id: string, list: readonly LayerMeta[] = this.nodes): LayerMeta[] {
    for (const n of list)
      if (n.kind === "group" && [...walk([n])].some((m) => m.id === id) && n.id !== id) return [n, ...this.groupsTo(id, n.children ?? [])];
    return [];
  }
  /** What is kept under `id` if it is still good (made or not), else a new one begun empty; null when nothing can be kept. */
  private underFor(id: string, begin = false): NonNullable<Painting["under"]> | null {
    const at = this.underOf(id), u = this.under;
    if (!at) return null;
    if (u && u.epoch === this.epoch && at.top === u.top && at.i === u.i && at.revs === u.revs) return u;
    if (!begin) return null;
    const canvas = u?.canvas.width === this.width && u.canvas.height === this.height ? u.canvas : makeCanvas(this.width, this.height);
    return (this.under = { ...at, epoch: this.epoch, canvas, done: new Set() });
  }
  /** The squares of `b` in what is kept under made where they are not yet: the background and the layers under, once each. */
  private underIn(u: NonNullable<Painting["under"]>, b: Box, list: readonly LayerMeta[] = this.nodes): void {
    const cx = ctxOf(u.canvas), top = list === this.nodes;
    // (with filter layers reading round under it: each square drawn as far round as they reach on a sheet of its own, only it kept)
    let reach = 0;
    for (const n of walk(list.slice(0, u.i))) if (n.visible && n.kind === "filter" && n.filter) reach += Math.ceil(filterReach(this.fx(n.filter)));
    const sheet = reach ? this.take() : null;
    for (const sq of this.blocksIn(b)) {
      const k = `${sq.x0},${sq.y0}`;
      if (u.done.has(k)) continue;
      u.done.add(k);
      this.underMade++;
      const g = reach ? { x0: Math.max(0, sq.x0 - reach), y0: Math.max(0, sq.y0 - reach), x1: Math.min(this.width, sq.x1 + reach), y1: Math.min(this.height, sq.y1 + reach) } : sq;
      const x = sheet ? ctxOf(sheet) : cx;
      x.save();
      x.beginPath();
      x.rect(g.x0, g.y0, g.x1 - g.x0, g.y1 - g.y0);
      x.clip();
      x.clearRect(g.x0, g.y0, g.x1 - g.x0, g.y1 - g.y0);
      if (top) this.fillBackground(x, g);
      this.drawStack(x, list.slice(0, u.i), g);
      x.restore();
      if (sheet) {
        const w = sq.x1 - sq.x0, h = sq.y1 - sq.y0;
        cx.clearRect(sq.x0, sq.y0, w, h);
        cx.drawImage(sheet, sq.x0, sq.y0, w, h, sq.x0, sq.y0, w, h);
      }
    }
    if (sheet) this.give(sheet);
  }
  /** The pieces of `BLOCK` px of the painting that `b` reaches (what is kept under the painted layer is made a piece at a time). */
  private blocksIn(b: Box): Box[] {
    const out: Box[] = [];
    for (let y = Math.max(0, Math.floor(b.y0 / BLOCK) * BLOCK); y < Math.min(this.height, b.y1); y += BLOCK)
      for (let x = Math.max(0, Math.floor(b.x0 / BLOCK) * BLOCK); x < Math.min(this.width, b.x1); x += BLOCK)
        out.push({ x0: x, y0: y, x1: Math.min(this.width, x + BLOCK), y1: Math.min(this.height, y + BLOCK) });
    return out;
  }
  /** Makes the rest of what is kept under the active layer, a few squares at a time when the app is idle (never while a stroke is painted). */
  private warmUnder(): void {
    if (this.warmWait || this.disposed) return;
    const idle = (globalThis as { requestIdleCallback?: (f: (d: { timeRemaining(): number }) => void, o?: { timeout: number }) => number }).requestIdleCallback;
    const later = (f: (d: { timeRemaining(): number }) => void): number => (idle ? idle(f, { timeout: 2000 }) : (setTimeout(() => f({ timeRemaining: () => 8 }), 200) as unknown as number));
    const step = (d: { timeRemaining(): number }): void => {
      this.warmWait = 0;
      if (this.disposed || this.stand) return;
      this.maskedEra++;
      const levels: Array<[NonNullable<Painting["under"]>, readonly LayerMeta[]]> = [];
      const at = this.held?.top ?? this.active, u = this.underFor(at, true);
      if (u) levels.push([u, this.nodes]);
      for (const g of this.groupsTo(at)) {
        const lv = g.passThrough ? null : this.innerFor(g, at, true);
        if (lv) levels.push([lv, g.children ?? []]);
      }
      const t0 = performance.now();
      for (const [lv, list] of levels)
        for (const sq of this.blocksIn({ x0: 0, y0: 0, x1: this.width, y1: this.height })) {
          if (lv.done.has(`${sq.x0},${sq.y0}`)) continue;
          if (Math.min(d.timeRemaining(), 12 - (performance.now() - t0)) <= 4) return void (this.warmWait = later(step));
          this.underIn(lv, sq, list);
        }
      if (!this.warmOver(() => Math.min(d.timeRemaining(), 12 - (performance.now() - t0)) > 4)) this.warmWait = later(step);
    };
    this.warmWait = later(step);
  }
  private disposed = false;
  /** A layer's whole picture being made from its squares while the app is idle (`warmOver`), with the squares it is made from. */
  private building: { id: string; rev: number; tiles: TileMap; canvas: Canvas; pieces: string[] } | null = null;
  /**
   * The whole pictures of the layers drawn over the active one (it too) that were let go, made again from their squares a piece at a time
   * while the app is idle, as long as they fit in `layerPicsBytes`: each compose then draws them from their pictures (the same pixels),
   * not from their squares gathered into a sheet again. True when nothing is left to make; false when `more` says the time is up.
   */
  private warmOver(more: () => boolean): boolean {
    const each = this.width * this.height * 4;
    for (;;) {
      if (!this.building) {
        const at = this.held?.top ?? this.active, u = at ? this.underOf(at) : null;
        const n = [...walk(this.nodes.slice(u ? u.i : 0))].find((m) => m.kind === "paint" && m.visible && !!m.tiles && this.canvases.isCold(m.id));
        if (!n || (this.canvases.byUse().length + 1) * each > this.layerPicsBytes) return true;
        const pieces = new Set<string>();
        for (const k of n.tiles!.keys()) {
          const [tx, ty] = tileOf(k);
          pieces.add(`${Math.floor((tx * TILE) / BLOCK) * BLOCK},${Math.floor((ty * TILE) / BLOCK) * BLOCK}`);
        }
        this.building = { id: n.id, rev: this.revOf(n.id), tiles: new Map(n.tiles!), canvas: makeCanvas(this.width, this.height), pieces: [...pieces] };
      }
      const bl = this.building, x = ctxOf(bl.canvas);
      while (bl.pieces.length) {
        if (!more()) return false;
        const [x0, y0] = bl.pieces.pop()!.split(",").map(Number) as [number, number];
        const out = this.gather(bl.tiles, { x0, y0, x1: Math.min(this.width, x0 + BLOCK), y1: Math.min(this.height, y0 + BLOCK) });
        if (out) x.putImageData(out, x0, y0);
      }
      this.building = null;
      // (kept only if the layer is still let go and still holds those very squares: else it is thrown away, never shown wrong)
      const n = this.find(bl.id)?.node;
      if (n?.tiles && this.canvases.isCold(bl.id) && this.revOf(bl.id) === bl.rev && !tileDiff(bl.tiles, n.tiles).length) this.canvases.set(bl.id, bl.canvas);
      else freeCanvas(bl.canvas);
    }
  }

  /** A sheet of the painting's size for a moment (given back with `give`). */
  private take(): Canvas {
    this.sheetsOut++;
    this.sheetsMost = Math.max(this.sheetsMost, this.sheetsOut);
    return this.groupPool.pop() ?? makeCanvas(this.width, this.height);
  }
  /** Sheets of the painting's size taken and not yet given back, and the most at once (for the speed bench). */
  sheetsOut = 0;
  sheetsMost = 0;
  private give(c: Canvas): void {
    this.sheetsOut--;
    if (c.width === this.width && c.height === this.height && this.groupPool.length < 8) this.groupPool.push(c);
    // (one more than is kept: its pixels given back at once; left to the browser's clean-up, a big painting's drawing held gigabytes)
    else freeCanvas(c);
    // (kept for the next draw, given back a few seconds after the last: a still painting holds no spare sheet of its size)
    clearTimeout(this.poolWait);
    this.poolWait = setTimeout(() => {
      for (const p of this.groupPool) freeCanvas(p);
      this.groupPool.length = 0;
    }, 3000) as unknown as number;
  }
  /** How deep clone layers are drawn inside each other (a clone of a clone… stops). */
  private cloneDepth = 0;

  /**
   * The picture of only the layers `keep` picks, as they make it together: a group it picks with all of its layers, a group it does not
   * pick with only its picked layers (what the original merges for a fill's or a selection's colour-labeled layers).
   */
  composeOnly(keep: (n: LayerMeta) => boolean): Canvas {
    const prune = (nodes: readonly LayerMeta[]): LayerMeta[] =>
      nodes.flatMap((n) => {
        if (n.kind === "mask") return [];
        if (keep(n)) return [n];
        if (n.kind !== "group") return [];
        const kids = prune(n.children ?? []);
        return kids.length ? [{ ...n, children: kids }] : [];
      });
    const out = makeCanvas(this.width, this.height);
    this.drawStack(ctxOf(out), prune(this.nodes), { x0: 0, y0: 0, x1: this.width, y1: this.height });
    return out;
  }
  /** Versions of squares known to be opaque all over (or not), as they never change. */
  private readonly opaqueOf = new Map<number, boolean>();
  /** Whether `n` hides all under it in `b`: a plain pixel layer, at full opacity and normal blend, opaque in every square of the box. */
  /**
   * How a layer that inherits alpha is clipped: false (the original's way), by everything under it in its group; true (most other painting
   * programs' way, and a PSD file's), by the one layer right under it, with the clipped layers over that layer drawn together on it and
   * that layer's opacity and blending applied to all of them.
   */
  clipToLayer = false;
  /** A layer and the layers clipped to it (`clipped`, from the bottom up), drawn together, then onto `x` as the layer says. */
  private drawClipped(x: Ctx, base: LayerMeta, clipped: readonly LayerMeta[], b: Box): void {
    const g = this.take(), gx = ctxOf(g);
    gx.save();
    gx.beginPath();
    gx.rect(b.x0, b.y0, b.x1 - b.x0, b.y1 - b.y0);
    gx.clip();
    gx.clearRect(b.x0, b.y0, b.x1 - b.x0, b.y1 - b.y0);
    // (the layer whole, its own masks and effects; hidden, nothing clipped to it shows)
    this.drawStack(gx, [{ ...base, opacity: base.opacity > 0 ? 1 : 0, blend: "normal" }], b);
    this.drawStack(gx, clipped, b);
    gx.restore();
    drawBlended(x, g, base.blend, base.opacity, b);
    this.give(g);
  }
  private covers(n: LayerMeta, b: Box): boolean {
    if (n.kind !== "paint" || !n.tiles || !n.visible || this.peek.has(n.id) || n.opacity < 1 || n.blend !== "normal" || n.inherit) return false;
    if (n.channels?.some((on) => !on) || hasEffects(n.style) || n.masks?.some((m) => m.visible) || this.dirty.has(n.id) || this.stand?.id === n.id) return false;
    for (const k of tilesIn(b.x0, b.y0, b.x1, b.y1, this.width, this.height)) {
      const v = n.tiles.get(k);
      if (v === undefined) return false;
      let o = this.opaqueOf.get(v);
      if (o === undefined) {
        const t = this.bank.get(v), d = t?.data;
        o = !!d;
        if (d) for (let i = 3; i < d.length; i += 4) if (d[i] !== 255) { o = false; break; }
        if (this.opaqueOf.size > 50000) this.opaqueOf.clear();
        this.opaqueOf.set(v, o);
      }
      if (!o) return false;
    }
    return true;
  }
  private drawStack(x: Ctx, nodes: readonly LayerMeta[], b: Box): void {
    const w = b.x1 - b.x0, h = b.y1 - b.y0;
    // (from the highest layer that hides all under it in the box: those under cannot show there, the same pixels for less work)
    let from = 0;
    for (let k = nodes.length - 1; k > 0; k--) if (this.covers(nodes[k]!, b)) { from = k; break; }
    const list = from ? nodes.slice(from) : nodes;
    for (let k = 0; k < list.length; k++) {
      const n = list[k]!;
      // (clipping to the layer under: a layer and the clipped layers right over it drawn together, then as that layer says)
      if (this.clipToLayer && !n.inherit && n.kind !== "mask") {
        let e = k + 1;
        while (e < list.length && (list[e]!.inherit || list[e]!.kind === "mask")) e++;
        if (list.slice(k + 1, e).some((m) => m.inherit)) {
          this.drawClipped(x, n, list.slice(k + 1, e), b);
          k = e - 1;
          continue;
        }
      }
      if (!n.visible || this.peek.has(n.id) || n.opacity <= 0 || n.kind === "mask") continue;
      if (n.kind === "group" && n.passThrough && !n.masks?.some((m) => m.visible)) {
        // (pass-through: its layers drawn straight onto what is under it; a pass of `eachLayerPicture` does not take them from here)
        const fresh = this.visit?.fresh ?? null;
        if (this.visit) this.visit.fresh = null;
        this.drawStack(x, n.children ?? [], b);
        if (this.visit) this.visit.fresh = fresh;
        continue;
      }
      const made: Canvas[] = [];
      // (a layer with effects is made over the box and their reach round it: its style and its filter masks read the layer there)
      const img = this.layerImage(n, this.needBox(n, b), x, made);
      // (a pass of `eachLayerPicture`: the layer's picture as `layerPicture` makes it, when all under it in its list is drawn on a sheet of its own)
      if (img && this.visit && nodes === this.visit.fresh && b.x0 === 0 && b.y0 === 0 && b.x1 === this.width && b.y1 === this.height && this.visit.want(n)) this.visit.got(n, img);
      const flags = img && n.channels?.some((on) => !on) ? n.channels : null;
      const under = flags && w > 0 && h > 0 ? x.getImageData(b.x0, b.y0, w, h) : null;
      // (a layer with effects: its style draws it, as the original's)
      if (img && hasEffects(n.style) && img instanceof HTMLCanvasElement && !n.inherit) {
        // (worked out in the box drawn and the effects' reach round it)
        drawStyled(x, img, this.sty(n.style!), { opacity: n.opacity, blend: n.blend }, (to, pic, mode, op, box) => drawBlended(to, pic, mode, op, box), (to, pic, box) => drawBlended(to, pic, n.blend, n.opacity, box), b);
        if (under) keepChannels(x, under, flags!, b);
        for (const c of made) this.give(c);
        continue;
      }
      if (img) {
        x.globalAlpha = n.opacity;
        x.globalCompositeOperation = isNativeBlend(n.blend) ? gco(n.blend) : "source-over";
        if (n.inherit) {
          // (inherit alpha: only where what is under it has paint, then blended as the layer says)
          if (n.blend === "normal") {
            x.globalCompositeOperation = "source-atop";
            x.drawImage(img, b.x0, b.y0, w, h, b.x0, b.y0, w, h);
          } else {
            const g = this.take(), gx = ctxOf(g);
            made.push(g);
            // (in the box only: "copy" and "destination-in" clear all of a sheet outside what they draw, the whole painting's size
            // for each box; only the box is read)
            clipTo(gx, b, () => {
              gx.globalCompositeOperation = "copy";
              gx.globalAlpha = 1;
              gx.drawImage(img, b.x0, b.y0, w, h, b.x0, b.y0, w, h);
              gx.globalCompositeOperation = "destination-in";
              gx.drawImage(x.canvas as CanvasImageSource, b.x0, b.y0, w, h, b.x0, b.y0, w, h);
            });
            drawBlended(x, g, n.blend, n.opacity, b);
          }
        } else drawBlended(x, img, n.blend, n.opacity, b);
        if (under) keepChannels(x, under, flags!, b);
      }
      for (const c of made) this.give(c);
      x.globalAlpha = 1;
      x.globalCompositeOperation = "source-over";
    }
  }

  /**
   * A layer's own picture in the box, its masks applied, or null where it shows nothing. A filter layer filters `under` (what is under
   * it so far). Sheets it makes are put in `made`, to be given back once it is drawn.
   */
  private layerImage(n: LayerMeta, b: Box, under: Ctx, made: Canvas[]): Canvas | null {
    // (a pass of `eachLayerPicture` draws a group holding a layer it wants, not its kept picture)
    const kept = this.visit && n.kind === "group" && [...walk(n.children ?? [])].some(this.visit.want) ? null : this.maskedKey(n);
    return kept ? this.maskedKept(n, kept, b, under, made) : this.layerImageOwn(n, b, under, made);
  }
  /**
   * A paint layer whose masks read only it (filter and transparency masks) and that is not being painted: its picture with its masks, kept
   * in squares and made again only when the layer, a mask or how they show changes, as the original keeps a layer's projection (a stroke
   * under it no longer filters it again at each step). The key says what it was made from; null: it is made each time.
   */
  private maskedKey(n: LayerMeta): string | null {
    if (n.kind === "group") return this.groupKey(n);
    if (n.kind !== "paint" || !n.tiles || this.stand?.id === n.id || this.held?.ids.has(n.id)) return null;
    const masks = n.masks?.filter((m) => m.visible && m.opacity > 0 && !this.peek.has(m.id)) ?? [];
    if (!masks.some((m) => m.mask === "filter") || masks.some((m) => (m.mask !== "filter" && m.mask !== "transparency" && m.mask !== "selection") || this.stand?.id === m.id || this.held?.ids.has(m.id))) return null;
    // (what it is made from, and nothing else: a change elsewhere in the painting, which makes the rest of it again, keeps it)
    let key = `${this.revOf(n.id)}|${this.tilesSig(n.tiles)}`;
    for (const m of masks) key += `|${m.id}:${m.mask}:${this.revOf(m.id)}:${m.opacity}:${m.tiles ? this.tilesSig(m.tiles) : 0}:${JSON.stringify(m.filter ?? null)}`;
    return key;
  }
  /**
   * A group that is not being painted in, as the original keeps a group's projection: its picture kept in squares and made again only
   * when one of its layers or masks, or how one shows, changes (a stroke on a layer outside it no longer draws all its layers again at
   * each step). Null, made each time: pass-through, or it holds the layer being painted, a layer copying another, a vector being edited,
   * a layer style or a mask other than transparency, filter, selection and transform.
   */
  private groupKey(n: LayerMeta): string | null {
    if (n.passThrough) return null;
    const id = (o: object | undefined): number => (o ? (this.tileIds.get(o) ?? this.tileIds.set(o, ++this.tileIdCount).get(o)!) : 0);
    const tiles = (t: TileMap | undefined): string | 0 => (t ? this.tilesSig(t) : 0);
    // (its layers and masks, each as it shows, and nothing else: a change outside the group keeps it)
    let key = `group|${this.clipToLayer ? 1 : 0}`;
    for (const m of walk([n])) {
      if (this.stand?.id === m.id || this.held?.ids.has(m.id) || m.kind === "clone" || m.id === this.vectorEditing || (m !== n && hasEffects(m.style))) return null;
      if (m.kind === "mask" && m.mask !== "transparency" && m.mask !== "filter" && m.mask !== "selection" && m.mask !== "transform") return null;
      const img = m.kind === "file" || m.kind === "vector" ? (this.images.get(m.id) ?? undefined) : undefined;
      key += `|${m.id}:${m.kind}:${this.revOf(m.id)}:${m.visible ? 1 : 0}:${m.opacity}:${m.blend}:${m.inherit ? 1 : 0}:${m.passThrough ? 1 : 0}:${this.peek.has(m.id) ? 1 : 0}:${m.channels?.map(Number).join("") ?? ""}:${tiles(m.tiles)}:${id(img)}:${m.fill ?? ""}:${m.mask ?? ""}:${JSON.stringify([m.gen ?? null, m.filter ?? null, m.transform ?? null, m.cloneAt ?? null])}`;
    }
    return key;
  }
  private readonly tileIds = new WeakMap<object, number>();
  private tileIdCount = 0;
  /**
   * What a layer's squares hold, by the versions in them (a version is one picture, never changed): the same for a copy of its map. Undo
   * and redo put back copies of every layer's map; told apart by which map they were, every masked layer and group was made again at each
   * undo, redo and Clear after it, the filters run over all of them (seconds on a big painting). A map changed in place is told by the
   * layer's revision, kept beside it in the key, as before.
   */
  private tilesSig(t: TileMap): string {
    const had = this.tileSigs.get(t);
    if (had !== undefined && had.size === t.size) return had.sig;
    let a = 0x811c9dc5, b = 0x9e3779b9;
    for (const [k, v] of t) {
      for (let i = 0; i < k.length; i++) {
        const c = k.charCodeAt(i);
        a = Math.imul(a ^ c, 0x01000193);
        b = Math.imul(b ^ c, 0x5bd1e995);
      }
      a = Math.imul(a ^ v, 0x01000193) ^ 0x3b;
      b = Math.imul(b ^ (v * 2654435761), 0x5bd1e995) ^ (b >>> 15);
    }
    const sig = `${t.size}.${(a >>> 0).toString(36)}.${(b >>> 0).toString(36)}`;
    this.tileSigs.set(t, { size: t.size, sig });
    return sig;
  }
  private readonly tileSigs = new WeakMap<TileMap, { size: number; sig: string }>();
  /** The kept squares of masked layers (each layer's made from one key; a square with nothing in it kept as null), the least lately used let go first. */
  private readonly masked = new Map<string, { key: string; sq: Map<string, Canvas | null>; era: number }>();
  private maskedCount = 0;
  /** Which drawing of the painting this is (each `composeInto` and each idle step a new one): the squares a drawing made are not let go
   *  for more of the same drawing. A painting of more masked layers and groups than the squares kept hold keeps those it made first and
   *  draws the others each time, as if none were kept; letting go the oldest made each drawing make every layer's again, and throw it
   *  away before the next (a big file of many groups took minutes to open, and each stroke as long). */
  private maskedEra = 0;
  private maskedKept(n: LayerMeta, key: string, b: Box, under: Ctx, made: Canvas[]): Canvas | null {
    // (the layer painted now, or a group holding it: its picture changes at every step of the stroke, so nothing kept would be used
    // again; worked out over the box asked only, not over whole squares round it, the same pixels there)
    if (this.stand && (n.id === this.stand.id || [...walk(n.children ?? [])].some((m) => m.id === this.stand!.id))) return this.layerImageOwn(n, b, under, made);
    let k = this.masked.get(n.id);
    if (!k || k.key !== key) {
      if (k) this.dropMasked(n.id);
      this.masked.set(n.id, (k = { key, sq: new Map(), era: this.maskedEra }));
    } else {
      // (used now: last to be let go; the layers inside a group drawn from its kept squares are then the first)
      this.masked.delete(n.id);
      this.masked.set(n.id, k);
    }
    // (the squares of the box: those not made yet are made together, from one run of the masks over all of them and as far round as they
    // read, so a filter that reads the whole layer runs once)
    const sqs: Box[] = [];
    for (let y = Math.max(0, Math.floor(b.y0 / MASKED_SQ) * MASKED_SQ); y < Math.min(this.height, b.y1); y += MASKED_SQ)
      for (let x = Math.max(0, Math.floor(b.x0 / MASKED_SQ) * MASKED_SQ); x < Math.min(this.width, b.x1); x += MASKED_SQ)
        sqs.push({ x0: x, y0: y, x1: Math.min(this.width, x + MASKED_SQ), y1: Math.min(this.height, y + MASKED_SQ) });
    const missing = sqs.filter((q) => !k.sq.has(`${q.x0},${q.y0}`));
    k.era = this.maskedEra;
    // (no room left by what other drawings kept: this layer is drawn as it is, its squares not kept)
    while (missing.length && this.maskedCount + missing.length > MASKED_MOST) if (!this.dropOldestMasked(n.id, this.maskedEra)) break;
    if (missing.length && this.maskedCount + missing.length > MASKED_MOST) {
      if (!k.sq.size) this.masked.delete(n.id);
      return this.layerImageOwn(n, b, under, made);
    }
    if (missing.length) {
      const u = missing.reduce((a, q) => ({ x0: Math.min(a.x0, q.x0), y0: Math.min(a.y0, q.y0), x1: Math.max(a.x1, q.x1), y1: Math.max(a.y1, q.y1) }));
      const inner: Canvas[] = [], img = this.layerImageOwn(n, this.needBox(n, u), under, inner);
      const ix = img ? ctxOf(img) : null;
      this.maskedMade += missing.length;
      // (read a row of squares at a time, in one read of the picture, each square's pixels put from it: the same bytes as one read a
      // square, with a few reads where a big drawing made thousands)
      const rows = new Map<number, Box[]>();
      for (const q of missing) rows.set(q.y0, [...(rows.get(q.y0) ?? []), q]);
      for (const row of rows.values()) {
        const rx0 = Math.min(...row.map((q) => q.x0)), rx1 = Math.max(...row.map((q) => q.x1)), ry0 = row[0]!.y0, rh = row[0]!.y1 - ry0, rw = rx1 - rx0;
        const all = ix ? ix.getImageData(rx0, ry0, rw, rh) : null;
        for (const q of row) {
          const w = q.x1 - q.x0, h = q.y1 - q.y0;
          let pic: Canvas | null = null;
          if (all) {
            let any = false;
            for (let y = 0; y < h && !any; y++)
              for (let i = (y * rw + q.x0 - rx0) * 4 + 3, end = i + w * 4; i < end && !any; i += 4) any = all.data[i] !== 0;
            if (any) {
              pic = makeCanvas(w, h);
              ctxOf(pic).putImageData(all, rx0 - q.x0, 0, q.x0 - rx0, 0, w, h);
              this.maskedCount++;
            }
          }
          k.sq.set(`${q.x0},${q.y0}`, pic);
        }
      }
      for (const t of inner) this.give(t);
      while (this.maskedCount > MASKED_MOST) if (!this.dropOldestMasked(n.id, this.maskedEra)) break;
    }
    const c = this.take(), cx = ctxOf(c);
    made.push(c);
    cx.clearRect(b.x0, b.y0, b.x1 - b.x0, b.y1 - b.y0);
    cx.save();
    cx.beginPath();
    cx.rect(b.x0, b.y0, b.x1 - b.x0, b.y1 - b.y0);
    cx.clip();
    for (const q of sqs) {
      const pic = k.sq.get(`${q.x0},${q.y0}`);
      if (pic) cx.drawImage(pic, q.x0, q.y0);
    }
    cx.restore();
    return c;
  }
  /** One square of the least recently used other layer let go (false: none left but this layer's). */
  private dropOldestMasked(keep: string, era: number): boolean {
    for (const [id, k] of this.masked) {
      if (id === keep || k.era === era) continue;
      for (const [at, pic] of k.sq) {
        k.sq.delete(at);
        if (pic) {
          freeCanvas(pic);
          this.maskedCount--;
          return true;
        }
      }
      this.masked.delete(id);
    }
    return false;
  }
  private dropMasked(id?: string): void {
    for (const [lid, k] of this.masked) {
      if (id !== undefined && lid !== id) continue;
      for (const pic of k.sq.values()) if (pic) (freeCanvas(pic), this.maskedCount--);
      this.masked.delete(lid);
    }
  }
  private layerImageOwn(n: LayerMeta, b: Box, under: Ctx, made: Canvas[]): Canvas | null {
    const w = b.x1 - b.x0, h = b.y1 - b.y0;
    const sheet = (): [Canvas, Ctx] => {
      const c = this.take(), cx = ctxOf(c);
      made.push(c);
      cx.clearRect(b.x0, b.y0, w, h);
      return [c, cx];
    };
    let src: Canvas | null = null;
    if (n.kind === "paint") src = this.pixels(n.id, b, made);
    else if (n.kind === "group") {
      const [c, cx] = sheet();
      const kids = n.children ?? [], pre = this.visit?.inside.get(n.id), lv = this.keepId ? this.innerFor(n, this.keepId, true) : null;
      if (pre && b.x0 === 0 && b.y0 === 0 && b.x1 === this.width && b.y1 === this.height) {
        // (a pass of `eachLayerPicture`: its layers drawn already, a layer at a time, their pictures taken)
        cx.drawImage(pre, 0, 0);
      } else if (lv) {
        // (a stroke's step inside this group: its layers under the painted one drawn once, then only the painted one and those over it)
        this.underIn(lv, b, kids);
        cx.drawImage(lv.canvas, b.x0, b.y0, w, h, b.x0, b.y0, w, h);
        this.innerUsed++;
        this.drawStack(cx, kids.slice(lv.i), b);
      } else {
        // (a group drawn holding the layer painted: its layers under that one kept on the way, as `composeInto` keeps the painting's, so
        // they are not drawn a second time while the app rests)
        const at = this.held?.top ?? this.active, seed = at && n.id !== at ? this.innerFor(n, at, true) : null;
        if (seed && this.keptOver(seed, kids, b)) {
          // (all of the box kept already and none of those layers changed, as on a Clear or an undo: drawn from it, then the others)
          cx.drawImage(seed.canvas, b.x0, b.y0, w, h, b.x0, b.y0, w, h);
          this.innerUsed++;
          this.drawStack(cx, kids.slice(seed.i), b);
        } else if (seed && this.seedUnder(cx, seed, b, kids)) this.drawStack(cx, kids.slice(seed.i), b);
        else {
          // (its layers on a sheet of their own: a pass of `eachLayerPicture` takes their pictures as it draws them)
          const fresh = this.visit?.fresh ?? null;
          if (this.visit) this.visit.fresh = kids;
          this.drawStack(cx, kids, b);
          if (this.visit) this.visit.fresh = fresh;
        }
      }
      src = c;
    } else if (n.kind === "fill" && n.gen) src = this.fillPicture(n);
    else if (n.kind === "fill") {
      const [c, cx] = sheet();
      cx.fillStyle = n.fill ?? "#000000";
      cx.fillRect(b.x0, b.y0, w, h);
      src = c;
    } else if (n.kind === "file" && n.cloneAt && (Math.round(n.cloneAt.x) || Math.round(n.cloneAt.y))) {
      // (a file layer moved: its picture drawn that far from its top left)
      const pic = this.images.get(n.id);
      if (!pic) return null;
      const [c, cx] = sheet(), dx = Math.round(n.cloneAt.x), dy = Math.round(n.cloneAt.y);
      cx.save();
      cx.beginPath();
      cx.rect(b.x0, b.y0, w, h);
      cx.clip();
      cx.drawImage(pic, dx, dy);
      cx.restore();
      src = c;
    } else if (n.kind === "file" || n.kind === "vector") src = n.id === this.vectorEditing ? null : (this.images.get(n.id) ?? null);
    else if (n.kind === "clone") {
      const from = n.source ? this.find(n.source)?.node : undefined;
      if (!from || from.id === n.id || from.kind === "mask" || this.cloneDepth > 4) return null;
      const [c, cx] = sheet();
      this.cloneDepth++;
      const inner: Canvas[] = [];
      // (moved by its offset: the part of the source that lands in the box; shortcut: a filter layer as the source sees what is under
      // the box, not under where it moved from)
      const dx = Math.round(n.cloneAt?.x ?? 0), dy = Math.round(n.cloneAt?.y ?? 0);
      const s: Box = { x0: Math.max(0, b.x0 - dx), y0: Math.max(0, b.y0 - dy), x1: Math.min(this.width, b.x1 - dx), y1: Math.min(this.height, b.y1 - dy) };
      const pic = s.x1 > s.x0 && s.y1 > s.y0 ? this.layerImage(from, s, under, inner) : null;
      if (pic) cx.drawImage(pic, s.x0, s.y0, s.x1 - s.x0, s.y1 - s.y0, s.x0 + dx, s.y0 + dy, s.x1 - s.x0, s.y1 - s.y0);
      for (const t of inner) this.give(t);
      this.cloneDepth--;
      src = c;
    } else if (n.kind === "filter") {
      if (!n.filter || !filterRunner) return null;
      const [c, cx] = sheet();
      cx.putImageData(filterRunner(under.canvas as Canvas, this.fx(n.filter), b), b.x0, b.y0);
      src = c;
    }
    if (!src) return null;
    if ((n.kind === "fill" || n.kind === "filter") && n.tiles) {
      // (its own pixels, as the original's fill and filter layers have: how much of it shows, as a transparency mask's)
      const own = this.pixels(n.id, b, made);
      if (own) {
        const [c, cx] = made.includes(src) ? [src, ctxOf(src)] : sheet();
        if (c !== src) cx.drawImage(src, b.x0, b.y0, w, h, b.x0, b.y0, w, h);
        const img = cx.getImageData(b.x0, b.y0, w, h), px = img.data, mp = ctxOf(own).getImageData(b.x0, b.y0, w, h).data;
        for (let i = 0; i < px.length; i += 4) px[i + 3] = (px[i + 3]! * ((mp[i]! * 0.299 + mp[i + 1]! * 0.587 + mp[i + 2]! * 0.114) / 255) * mp[i + 3]!) / 255;
        cx.putImageData(img, b.x0, b.y0);
        src = c;
      }
    }
    const masks = n.masks?.filter((m) => m.visible && m.opacity > 0 && !this.peek.has(m.id)) ?? [];
    if (!masks.some((m) => m.mask !== "selection")) return src;
    // (masks change a copy, never the layer's own pixels)
    let [c, cx] = made.includes(src) ? [src, ctxOf(src)] : sheet();
    if (c !== src) cx.drawImage(src, b.x0, b.y0, w, h, b.x0, b.y0, w, h);
    for (const m of masks) {
      if (m.mask === "transparency") {
        const mc = this.pixels(m.id, b, made);
        if (!mc) continue;
        // (how much shows: the mask's brightness times its alpha; white shows, black hides)
        const img = cx.getImageData(b.x0, b.y0, w, h), px = img.data, mp = ctxOf(mc).getImageData(b.x0, b.y0, w, h).data, k = m.opacity;
        for (let i = 0; i < px.length; i += 4) {
          const v = ((mp[i]! * 0.299 + mp[i + 1]! * 0.587 + mp[i + 2]! * 0.114) / 255) * (mp[i + 3]! / 255);
          px[i + 3] = px[i + 3]! * (1 - k * (1 - v));
        }
        cx.putImageData(img, b.x0, b.y0);
      } else if (m.mask === "filter" && m.filter && filterRunner) {
        const out = filterRunner(c, this.fx(m.filter), b);
        const mc = this.pixels(m.id, b, made);
        if (mc) {
          // (where it shows: the mask's brightness times its alpha, as a transparency mask's, times its opacity)
          const img = cx.getImageData(b.x0, b.y0, w, h), px = img.data, fp = out.data, mp = ctxOf(mc).getImageData(b.x0, b.y0, w, h).data, k = m.opacity;
          for (let i = 0; i < px.length; i += 4) {
            const v = k * ((mp[i]! * 0.299 + mp[i + 1]! * 0.587 + mp[i + 2]! * 0.114) / 255) * (mp[i + 3]! / 255);
            if (v <= 0) continue;
            for (let j = i; j < i + 4; j++) px[j] = px[j]! + (fp[j]! - px[j]!) * v;
          }
          cx.putImageData(img, b.x0, b.y0);
        } else if (m.opacity >= 1) cx.putImageData(out, b.x0, b.y0);
        else {
          const [t, tx] = sheet();
          tx.putImageData(out, b.x0, b.y0);
          cx.globalAlpha = m.opacity;
          cx.drawImage(t, b.x0, b.y0, w, h, b.x0, b.y0, w, h);
          cx.globalAlpha = 1;
        }
      } else if (m.mask === "overlay") {
        cx.globalCompositeOperation = "source-atop";
        cx.globalAlpha = m.opacity;
        cx.fillStyle = m.fill ?? "#ff0000";
        cx.fillRect(b.x0, b.y0, w, h);
        cx.globalAlpha = 1;
        cx.globalCompositeOperation = "source-over";
      } else if (m.mask === "colorize" && m.colorize) {
        // (as the original's: while key strokes are edited, the layer shows prefiltered at half strength; the colouring behind or
        // multiplied; the key strokes over all)
        const cz = m.colorize, st = this.colorizing.get(m.id);
        const filtered = cz.edit && st?.filtered && st.filterRev === this.revOf(n.id) && st.filterSig === filterSig(cz) ? st.filtered : null;
        if (filtered) {
          cx.clearRect(b.x0, b.y0, w, h);
          cx.globalAlpha = 0.5;
          cx.drawImage(filtered, b.x0, b.y0, w, h, b.x0, b.y0, w, h);
          cx.globalAlpha = 1;
        }
        if (cz.showColoring && st?.coloring) {
          cx.globalAlpha = m.opacity;
          cx.globalCompositeOperation = cz.op === "behind" ? "destination-over" : cz.op === "normal" ? "source-over" : "multiply";
          cx.drawImage(st.coloring, b.x0, b.y0, w, h, b.x0, b.y0, w, h);
          cx.globalAlpha = 1;
          cx.globalCompositeOperation = "source-over";
        }
        const keys = cz.edit ? this.pixels(m.id, b, made) : null;
        if (keys) cx.drawImage(keys, b.x0, b.y0, w, h, b.x0, b.y0, w, h);
      } else if (m.mask === "transform" && m.transform && isFullMove(m.transform)) {
        // (with shear, a turn about X or Y, a box turn, another centre or a perspective: the original's whole free transform)
        const hm = moveMatrix(m.transform, this.width, this.height), [o, ox] = sheet();
        ox.save();
        ox.beginPath();
        ox.rect(b.x0, b.y0, w, h);
        ox.clip();
        if (isAffine(hm)) {
          const a = toAffine(hm);
          ox.setTransform(a[0], a[1], a[2], a[3], a[4], a[5]);
          ox.drawImage(c, 0, 0);
        } else drawProjective(ox, c, hm);
        ox.restore();
        c = o;
        cx = ox;
      } else if (m.mask === "transform" && m.transform) {
        const t = m.transform, [o, ox] = sheet();
        ox.save();
        ox.beginPath();
        ox.rect(b.x0, b.y0, w, h);
        ox.clip();
        ox.translate(this.width / 2 + t.dx, this.height / 2 + t.dy);
        ox.rotate((t.angle * Math.PI) / 180);
        ox.scale(t.sx, t.sy);
        ox.translate(-this.width / 2, -this.height / 2);
        ox.drawImage(c, 0, 0);
        ox.restore();
        c = o;
        cx = ox;
      }
    }
    return c;
  }

  /** Whether what is drawn in a box depends on pixels outside it that cannot be worked out (a filter layer reading round what is under
   *  it): then all of it is drawn again. */
  private wide(readers: ReadonlySet<LayerMeta> | null = null): boolean {
    for (const n of walk(this.nodes)) {
      if (!n.visible) continue;
      // (a layer whose masks or style read all of it changes everywhere only when it sees the change; one that does not is drawn from
      // all of its own pixels wherever a part of it is asked for. A filter layer reading all under it is drawn so whatever it sees)
      if ((this.needOf(n) === Infinity && (!readers || readers.has(n))) || (n.kind === "filter" && n.filter && filterReach(this.fx(n.filter)) === Infinity)) return true;
    }
    return false;
  }
  /**
   * The layers whose look follows layer `id`'s pixels (a mask's too): itself and the groups holding it, and over it in its own list or
   * in a list holding it (inside groups passing through too) the filter layers and those taking the alpha under them; a clone of any of
   * those, and what follows it the same way. Null when it cannot be told (no such layer): then every layer counts.
   */
  private readersOf(from: string | readonly string[]): ReadonlySet<LayerMeta> | null {
    const ids = typeof from === "string" ? [from] : from;
    const out = new Set<LayerMeta>(), sources = new Set(ids);
    // (every layer changed must be one of the painting's: one that is not (gone, or not a layer) counts every layer)
    const all = new Set([...walk(this.nodes)].map((m) => m.id));
    const found = ids.length > 0 && ids.every((id) => all.has(id));
    const holds = (n: LayerMeta): boolean => [...walk([n])].some((m) => sources.has(m.id));
    const go = (list: readonly LayerMeta[], under: boolean): boolean => {
      let reads = under;
      for (const n of list) {
        if (holds(n)) {
          out.add(n);
          if (n.children) go(n.children, false);
          reads = true;
        } else if (!reads) continue;
        else if (n.kind === "filter" || n.inherit) out.add(n);
        else if (n.kind === "group" && n.passThrough && n.children && go(n.children, true)) out.add(n);
      }
      return reads;
    };
    // (a clone shows its source elsewhere: a clone of a layer that sees the change is one more place it starts from)
    for (let pass = 0; pass < 8; pass++) {
      go(this.nodes, false);
      const ids = new Set([...out].map((n) => n.id));
      let more = false;
      for (const n of walk(this.nodes))
        if (n.kind === "clone" && n.source && !sources.has(n.id) && (sources.has(n.source) || ids.has(n.source))) (sources.add(n.id), (more = true));
      if (!more) return found ? out : null;
    }
    return null;
  }
  /** A transform mask's matrix in the painting's pixels (its whole free transform, or a move, scale and turn about the centre). */
  private maskMatrix(t: NonNullable<LayerMeta["transform"]>): Projective {
    if (isFullMove(t)) return moveMatrix(t, this.width, this.height);
    const r = (t.angle * Math.PI) / 180, c = Math.cos(r), sn = Math.sin(r), a = c * t.sx, b = -sn * t.sy, d = sn * t.sx, e = c * t.sy;
    const cx = this.width / 2, cy = this.height / 2;
    return [a, b, cx + t.dx - (a * cx + b * cy), d, e, cy + t.dy - (d * cx + e * cy), 0, 0, 1];
  }
  /** Where a box goes through a matrix, a pixel more round it for smoothing, inside the painting (all of it when it goes to infinity). */
  private boxThrough(h: Projective | null, b: Box): Box {
    const all = { x0: 0, y0: 0, x1: this.width, y1: this.height };
    if (!h) return all;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity, sign = 0;
    for (const [px, py] of [[b.x0, b.y0], [b.x1, b.y0], [b.x0, b.y1], [b.x1, b.y1]] as const) {
      const w = h[6] * px + h[7] * py + h[8], q = applyP(h, [px, py]);
      if (!q || (sign && Math.sign(w) !== sign)) return all;
      sign = Math.sign(w);
      (x0 = Math.min(x0, q[0])), (y0 = Math.min(y0, q[1])), (x1 = Math.max(x1, q[0])), (y1 = Math.max(y1, q[1]));
    }
    return { x0: Math.max(0, Math.floor(x0) - 2), y0: Math.max(0, Math.floor(y0) - 2), x1: Math.min(this.width, Math.ceil(x1) + 2), y1: Math.min(this.height, Math.ceil(y1) + 2) };
  }
  /** The part of a layer to make so that it is right in the box: the box, as far as its style and filter masks reach round it, and
   *  where its transform masks take their pixels from (worked back from the last mask to the first). */
  private needBox(n: LayerMeta, b: Box): Box {
    const grow = (x: Box, r: number): Box => ({ x0: Math.max(0, x.x0 - r), y0: Math.max(0, x.y0 - r), x1: Math.min(this.width, x.x1 + r), y1: Math.min(this.height, x.y1 + r) });
    let out = hasEffects(n.style) && !n.inherit ? grow(b, styleReach(this.sty(n.style!))) : b;
    if (n.kind === "group") {
      // (its filter layers read what is under them in it round the box)
      let r = 0;
      for (const m of walk(n.children ?? [])) if (m.visible && m.kind === "filter" && m.filter) r += Math.ceil(filterReach(this.fx(m.filter)));
      if (r) out = grow(out, r);
    }
    const masks = n.masks?.filter((m) => m.visible && m.opacity > 0 && !this.peek.has(m.id)) ?? [];
    for (let i = masks.length - 1; i >= 0; i--) {
      const m = masks[i]!;
      if (m.mask === "filter" && m.filter) out = grow(out, Math.ceil(filterReach(this.fx(m.filter))));
      else if (m.mask === "transform" && m.transform) out = union(out, this.boxThrough(invertP(this.maskMatrix(m.transform)), out));
    }
    return out;
  }
  /** How far round a box a layer's own effects read it: its style's reach and its filter masks' (each filter loses its reach). */
  private needOf(n: LayerMeta): number {
    let r = hasEffects(n.style) && !n.inherit ? styleReach(this.sty(n.style!)) : 0;
    for (const m of n.masks ?? []) if (m.visible && m.mask === "filter" && m.filter) r += Math.ceil(filterReach(this.fx(m.filter)));
    return r;
  }
  /** A changed box grown by how far the effects carry a change: the sum of every shown layer's reach, and where a transform mask or a
   *  moved clone shows it (never less than needed). */
  private grown(box: Box, readers: ReadonlySet<LayerMeta> | null = null): Box {
    let r = 0;
    const moves: Array<(b: Box) => Box> = [];
    for (const n of walk(this.nodes)) {
      if (!n.visible || n.kind === "mask" || (readers && !readers.has(n))) continue;
      r += this.needOf(n) + (n.kind === "filter" && n.filter ? Math.ceil(filterReach(this.fx(n.filter))) : 0);
      for (const m of n.masks ?? []) if (m.visible && m.mask === "transform" && m.transform) moves.push((b) => this.boxThrough(this.maskMatrix(m.transform!), b));
      const dx = Math.round(n.cloneAt?.x ?? 0), dy = Math.round(n.cloneAt?.y ?? 0);
      if (n.kind === "clone" && (dx || dy)) moves.push((b) => ({ x0: Math.max(0, b.x0 + dx), y0: Math.max(0, b.y0 + dy), x1: Math.min(this.width, b.x1 + dx), y1: Math.min(this.height, b.y1 + dy) }));
    }
    const grow = (x: Box): Box => (r ? { x0: Math.max(0, x.x0 - r), y0: Math.max(0, x.y0 - r), x1: Math.min(this.width, x.x1 + r), y1: Math.min(this.height, x.y1 + r) } : x);
    let out = grow(box);
    // (a change moved, then reached round, a few times over for moves inside moves)
    for (let pass = 0; pass < 3 && moves.length; pass++) {
      let next = out;
      for (const f of moves) {
        const m = f(out);
        if (m.x1 > m.x0 && m.y1 > m.y0) next = union(next, m);
      }
      next = grow(next);
      if (next.x0 === out.x0 && next.y0 === out.y0 && next.x1 === out.x1 && next.y1 === out.y1) break;
      out = next;
    }
    return out;
  }

  /** The colour of the picture at a point ("#rrggbb"), or null outside it. */
  colourAt(px: number, py: number): string | null {
    const x = Math.floor(px), y = Math.floor(py);
    if (x < 0 || y < 0 || x >= this.width || y >= this.height) return null;
    const d = this.comp.getContext("2d", { willReadFrequently: true })!.getImageData(x, y, 1, 1).data;
    if (d[3] === 0) return null;
    return `#${[d[0]!, d[1]!, d[2]!].map((v) => v.toString(16).padStart(2, "0")).join("")}`;
  }

  /**
   * The colour sampled at a point, as the original's Color Sampler: from the picture or one layer, the pixels within `radius` (a radius
   * of 1 is the pixel itself) mixed by their opacity, wrapping round at the edges; [r, g, b, a] or null outside the painting.
   */
  sampleAt(px: number, py: number, radius = 1, layer?: string): [number, number, number, number] | null {
    const x = Math.floor(px), y = Math.floor(py), W = this.width, H = this.height;
    if (x < 0 || y < 0 || x >= W || y >= H) return null;
    const src = layer ? this.sourceOf(layer) : this.comp;
    if (!src) return null;
    const r = Math.max(0, Math.round(radius) - 1), g = src.getContext("2d", { willReadFrequently: true }) as CanvasRenderingContext2D;
    // (only the square around the point is read, unless it reaches over an edge and wraps round)
    const inside = x - r >= 0 && y - r >= 0 && x + r < W && y + r < H, bw = 2 * r + 1, ox = x - r, oy = y - r;
    let d: Uint8ClampedArray;
    if (inside || bw > W || bw > H) d = (inside ? g.getImageData(ox, oy, bw, bw) : g.getImageData(0, 0, W, H)).data;
    else {
      // (over an edge: the square made of the painting's sides it wraps round to, as they are, not the whole painting read)
      const t = makeCanvas(bw, bw), tx = ctxOf(t);
      for (const j of [-H, 0, H]) for (const i of [-W, 0, W]) tx.drawImage(src, i - ox, j - oy);
      d = tx.getImageData(0, 0, bw, bw).data;
    }
    const wrapped = !inside && bw <= W && bw <= H, rr = r * r;
    let sr = 0, sg = 0, sb = 0, sa = 0, n = 0;
    for (let j = -r; j <= r; j++)
      for (let i = -r; i <= r; i++) {
        if (r > 0 && i * i + j * j >= rr) continue;
        const k = inside || wrapped ? ((j + r) * bw + (i + r)) * 4 : ((((y + j) % H) + H) % H * W + ((((x + i) % W) + W) % W)) * 4, a = d[k + 3]!;
        sr += d[k]! * a;
        sg += d[k + 1]! * a;
        sb += d[k + 2]! * a;
        sa += a;
        n++;
      }
    if (!n || !sa) return [0, 0, 0, 0];
    return [Math.round(sr / sa), Math.round(sg / sa), Math.round(sb / sa), Math.round(sa / n)];
  }

  /** A small picture of the whole painting, `max` px on its long side. */
  picture(max: number): Canvas {
    const k = Math.min(1, max / Math.max(this.width, this.height));
    const out = makeCanvas(this.width * k, this.height * k), x = ctxOf(out);
    x.imageSmoothingQuality = "high";
    x.drawImage(this.comp, 0, 0, out.width, out.height);
    return out;
  }

  // ---- strokes

  /** Start a stroke on the active layer (null and why when it cannot). */
  begin(style: StrokeStyle): StrokeSession | string {
    this.strokeAt = Date.now();
    if (this.onSelection) {
      // (on the selection: a selection mask, as the original's global one; an empty one to paint on when nothing is selected)
      this.selection ??= makeCanvas(this.width, this.height);
      this.paintingSelection = true;
      return new StrokeSession(this, SELECTION_NODE, this.selection, style);
    }
    const why = this.whyNotPaint();
    if (why) return why;
    this.ownPixels(this.active);
    return new StrokeSession(this, this.find(this.active)!.node, this.canvases.get(this.active)!, style);
  }

  /** The stroke shows its layer in place of the layer's own pixels (null: stop). */
  standIn(s: { id: string; canvas: Canvas; ensure?: (b: Box | null) => void } | null): void {
    // (a preview's own sheet, as a filter's, counts as a change of the layer each time it is shown, and once more when it goes: a view
    // that keeps its own copy sends it again; a stroke's sheet is sent by the boxes it changed)
    const was = this.stand;
    this.stand = s;
    if (s && !this.isScratch(s.canvas)) this.bump(s.id);
    if (was && !this.isScratch(was.canvas) && was.id !== s?.id) this.bump(was.id);
  }

  /** Free what is not needed after closing. */
  /** A canvas of this painting given back empty: a layer's drawn again from its kept squares, the picture composed again. */
  private heal(c: Canvas): void {
    for (const n of walk(this.nodes)) {
      if (!n.tiles || this.canvases.peek(n.id) !== c) continue;
      ctxOf(c).clearRect(0, 0, c.width, c.height);
      this.drawTiles(c, n.tiles.keys(), n.tiles);
    }
    if (this.selection === c && this.selVersion !== null) ctxOf(c).putImageData(this.selBank.get(this.selVersion)!, 0, 0);
    this.groupPool = this.groupPool.filter((x) => x !== c);
    this.recompose(null);
  }
  private readonly unheal = onCanvasRestored((c) => this.heal(c));

  /**
   * While its view is hidden (the canvas or another tool shown): only the painting itself is kept, its squares and its undo; what is made
   * again from them when it is shown (the whole layers kept ready, what is kept under the painted layer, the sheets of its size) is let go.
   */
  rest(): void {
    if (this.stand) return;
    this.drawPending();
    this.dropWide();
    for (const id of this.canvases.byUse()) if (!this.dirty.has(id) && this.find(id)?.node.tiles) this.canvases.cool(id);
    for (const c of [this.under?.canvas, ...[...this.inner.values()].map((v) => v.canvas), ...(this.scratchPair ?? []), ...this.groupPool]) freeCanvas(c);
    this.under = null;
    if (this.building) freeCanvas(this.building.canvas), (this.building = null);
    this.inner.clear();
    this.dropMasked();
    this.small?.p.dispose();
    this.small = null;
    this.scratchPair = null;
    this.groupPool.length = 0;
    this.tileSheet = null;
    this.blockBuf = null;
  }
  dispose(): void {
    this.disposed = true;
    if (this.pendingWait) clearTimeout(this.pendingWait), (this.pendingWait = 0);
    this.pending = null;
    this.dropBefore();
    this.dropWide();
    clearTimeout(this.poolWait);
    clearTimeout(this.scratchWait);
    // (its pictures given back at once, not when the browser next cleans up)
    for (const c of [this.under?.canvas, ...[...this.inner.values()].map((v) => v.canvas), ...(this.scratchPair ?? []), ...this.groupPool, ...[...this.canvases.values()], this.compCanvas]) freeCanvas(c);
    this.under = null;
    if (this.building) freeCanvas(this.building.canvas), (this.building = null);
    this.inner.clear();
    this.dropMasked();
    this.small?.p.dispose();
    this.small = null;
    this.unheal();
    for (const s of [...this.undoSteps, ...this.redoSteps]) this.dropStep(s);
    this.undoSteps.length = 0;
    this.redoSteps.length = 0;
    for (const list of this.checkpoints.values()) for (const c of list) for (const n of walk([c.node])) this.letGoOf(n);
    this.checkpoints.clear();
    this.drop(this.head);
    for (const n of walk(this.nodes)) this.letGoOf(n);
    this.selBank.release(this.selVersion ?? undefined);
    this.canvases.clear();
    this.groupPool = [];
    this.scratchPair = null;
  }

  /** How many versions of squares are kept (for the tests and the memory figure). */
  get kept(): number {
    return this.bank.size;
  }
}

export interface Box {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}
export const unite = (a: Box | null, b: Box): Box => (a ? { x0: Math.min(a.x0, b.x0), y0: Math.min(a.y0, b.y0), x1: Math.max(a.x1, b.x1), y1: Math.max(a.y1, b.y1) } : { ...b });
/** The smallest box holding both. */
const union = (a: Box, b: Box): Box => ({ x0: Math.min(a.x0, b.x0), y0: Math.min(a.y0, b.y0), x1: Math.max(a.x1, b.x1), y1: Math.max(a.y1, b.y1) });
const clampBox = (b: Box, w: number, h: number): Box | null => {
  const r = { x0: Math.max(0, b.x0), y0: Math.max(0, b.y0), x1: Math.min(w, b.x1), y1: Math.min(h, b.y1) };
  return r.x1 > r.x0 && r.y1 > r.y0 ? r : null;
};

// ---- dabs

/** The hatching's separation by its option's value, as the original's: halved or doubled in steps over its intervals (2 to 7). */
export function hatchSeparation(v: number, separation: number, intervals: number): number {
  if (intervals < 2 || intervals > 7) return separation;
  const size = 1 / intervals;
  let base = Math.trunc(intervals / 2), upper = 0;
  if (intervals % 2 === 0) base--;
  for (let i = 0; i < intervals; i++) {
    const lower = upper;
    upper = i === intervals - 1 ? 1 : upper + size;
    if (v >= lower && v <= upper) return separation * 2 ** (base - i);
  }
  return separation;
}

/**
 * One pass of the hatching into a dab whose top left is (ox, oy) on the canvas: lines at `angle` degrees, `separation` apart, through the
 * origin, crossing the dab, as the original's (its lines found by where they cross the dab's four sides, rounded without subpixel precision).
 */
export function hatchLines(dab: Float32Array, w: number, h: number, ox: number, oy: number, angle: number, separation: number, thickness: number, s: HatchingSettings, ink: readonly [number, number, number]): void {
  const round = (v: number): number => (s.subpixel ? v : v - Math.floor(v) >= 0.5 ? Math.ceil(v) : Math.floor(v));
  const line = (ax: number, ay: number, bx: number, by: number): void => sketchLine(dab, w, h, ax, ay, bx, by, thickness, s.antialias, ink, 1);
  // (the three runs of the original: forward from the line through the dab, the one between, then back; each stops when a line misses it)
  const runs: Array<[boolean, number, boolean]> = [[true, 1, false], [true, 0, true], [false, 1, false]];
  const most = Math.ceil((w + h) / Math.max(0.5, separation)) * 4 + 8;
  if (angle === 90 || angle === -90) {
    const hot = (s.originX - ox) % separation;
    for (const [fwd, first, one] of runs)
      for (let i = first; i < first + most; i++) {
        const sx = fwd ? hot + separation * i : hot - separation * i;
        if (!(sx >= 0 && sx <= w)) break;
        line(round(sx), 0, round(sx), round(h));
        if (one) break;
      }
    return;
  }
  let dy = Math.abs(separation / Math.cos((angle * Math.PI) / 180));
  if (!s.subpixel) dy = Math.trunc(dy);
  if (!(dy > 0)) return;
  const slope = Math.tan((angle * Math.PI) / 180), hot = (s.originY - slope * s.originX - (oy - slope * ox)) % dy;
  for (const [fwd, first, one] of runs)
    for (let i = first; i < first + most; i++) {
      const c = fwd ? hot + dy * i : hot - dy * i, xs: number[] = [], ys: number[] = [];
      if (c >= 0 && c <= h) xs.push(0), ys.push(c);
      if (slope * w + c <= h && slope * w + c >= 0) xs.push(w), ys.push(c + slope * w);
      if (-c / slope > 0 && -c / slope < w) xs.push(-c / slope), ys.push(0);
      if ((h - c) / slope > 0 && (h - c) / slope < w) xs.push((h - c) / slope), ys.push(h);
      if (!xs.length) break;
      // (only a line with two crossings is drawn: one alone is a corner)
      if (xs.length === 2) {
        line(round(xs[0]!), round(ys[0]!), round(xs[1]!), round(ys[1]!));
        if (one) break;
      }
    }
}

/** A pixel (RGBA 0 to 255) of a box's pixels at a point in it, or null outside it. */
function pixelAt(px: Uint8ClampedArray, w: number, h: number, x: number, y: number): Uint8ClampedArray | null {
  const sx = Math.floor(x), sy = Math.floor(y);
  return sx >= 0 && sy >= 0 && sx < w && sy < h ? px.subarray((sy * w + sx) * 4, (sy * w + sx) * 4 + 4) : null;
}

/**
 * One line of the sketch engine into its dab (premultiplied RGBA, 0 to 1), over what the move drew already. As the original's painter:
 * 1 px wide, a DDA line, or Wu's line when anti-aliased; wider, a band of that width. shortcut: the wide band has square ends cut at the
 * points and is anti-aliased by distance, not the original's polygon fill; the same where it matters (thin sketch lines).
 */
export function sketchLine(dab: Float32Array, w: number, h: number, x0: number, y0: number, x1: number, y1: number, width: number, aa: boolean, c: readonly [number, number, number], o: number): void {
  const plot = (x: number, y: number, cov: number): void => {
    if (x < 0 || y < 0 || x >= w || y >= h || cov <= 0) return;
    const a = Math.min(1, cov) * o, i = (y * w + x) * 4;
    dab[i] = dab[i]! * (1 - a) + c[0] * a;
    dab[i + 1] = dab[i + 1]! * (1 - a) + c[1] * a;
    dab[i + 2] = dab[i + 2]! * (1 - a) + c[2] * a;
    dab[i + 3] = dab[i + 3]! * (1 - a) + a;
  };
  if (width <= 1) {
    if (!aa) {
      // (DDA: a whole pixel at each step along the longer side, from the first point's pixel)
      let x = Math.floor(x0), y = Math.floor(y0);
      const x2 = Math.floor(x1), y2 = Math.floor(y1), xd = x2 - x, yd = y2 - y;
      plot(x, y, 1);
      if (Math.abs(yd) > Math.abs(xd)) {
        const inc = yd > 0 ? 1 : -1, m = (xd / yd) * inc;
        let fx = x;
        while (y !== y2) {
          y += inc;
          fx += m;
          plot(Math.round(fx), y, 1);
        }
      } else if (xd !== 0) {
        const inc = xd > 0 ? 1 : -1, m = (yd / xd) * inc;
        let fy = y;
        while (x !== x2) {
          x += inc;
          fy += m;
          plot(x, Math.round(fy), 1);
        }
      }
      return;
    }
    // (Wu's line: two pixels across each step, shared by how near the line passes)
    const steep = Math.abs(y1 - y0) > Math.abs(x1 - x0);
    let ax = x0, ay = y0, bx = x1, by = y1;
    if (steep) [ax, ay, bx, by] = [ay, ax, by, bx];
    if (ax > bx) [ax, ay, bx, by] = [bx, by, ax, ay];
    const dx = bx - ax, g = dx === 0 ? 1 : (by - ay) / dx;
    const put = (u: number, v: number, cov: number): void => (steep ? plot(v, u, cov) : plot(u, v, cov));
    for (let u = Math.round(ax); u <= Math.round(bx); u++) {
      const v = ay + g * (u - ax), f = v - Math.floor(v);
      put(u, Math.floor(v), 1 - f);
      put(u, Math.floor(v) + 1, f);
    }
    return;
  }
  const len = Math.hypot(x1 - x0, y1 - y0), ux = len ? (x1 - x0) / len : 1, uy = len ? (y1 - y0) / len : 0, half = width / 2;
  const xa = Math.max(0, Math.floor(Math.min(x0, x1) - half - 1)), xb = Math.min(w - 1, Math.ceil(Math.max(x0, x1) + half + 1));
  const ya = Math.max(0, Math.floor(Math.min(y0, y1) - half - 1)), yb = Math.min(h - 1, Math.ceil(Math.max(y0, y1) + half + 1));
  for (let y = ya; y <= yb; y++)
    for (let x = xa; x <= xb; x++) {
      const px = x + 0.5 - x0, py = y + 0.5 - y0, along = px * ux + py * uy, across = Math.abs(-px * uy + py * ux);
      if (along < -0.5 || along > len + 0.5) continue;
      const cov = aa ? Math.max(0, Math.min(1, half - across + 0.5)) * Math.max(0, Math.min(1, Math.min(along + 0.5, len + 0.5 - along))) : across <= half && along >= 0 && along <= len ? 1 : 0;
      plot(x, y, cov);
    }
}

/**
 * The original's channel flags in compositing: a channel that is off keeps what was under the layer; with alpha off, the alpha stays and the
 * layer shows only where there was paint (KoCompositeOpBase, alpha locked). shortcut: the colour where alpha is locked over half-clear
 * paint is the canvas's source-over, not the original's plain mix by the layer's alpha (the same over opaque paint); exact would need the
 * blend before it is drawn.
 */
export function keepChannels(x: Ctx, under: ImageData, on: readonly boolean[], b: Box): void {
  const now = x.getImageData(b.x0, b.y0, under.width, under.height), d = now.data, u = under.data;
  const alphaOn = on[3] !== false;
  for (let i = 0; i < d.length; i += 4) {
    if (!alphaOn) {
      if (u[i + 3] === 0) {
        d[i] = u[i]!, d[i + 1] = u[i + 1]!, d[i + 2] = u[i + 2]!, d[i + 3] = 0;
        continue;
      }
      d[i + 3] = u[i + 3]!;
    }
    for (let c = 0; c < 3; c++) if (on[c] === false) d[i + c] = u[i + c]!;
  }
  x.putImageData(now, b.x0, b.y0);
}


/** Numbers from 0 to 1 from a seed: the same seed, the same numbers (so a stroke painted again comes out the same). */
function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** One dab's shape and where it reaches. */
interface DabShape {
  shape: Shape;
  /** Its width and height (for spacing and scatter), px. */
  w: number;
  h: number;
  /** Its turn on the screen (clockwise, radians) and flips. */
  angle: number;
  flipX: boolean;
  flipY: boolean;
}

/**
 * One stroke being painted. Paint brushes draw their dabs on a sheet of their own, shown over the layer as it will be (`standIn`), and
 * put on the layer once when the pen lifts, so a washing stroke never builds up past its opacity. Smudge and filter brushes work on the
 * layer itself, dab by dab, as wet paint is pushed.
 */
/** What a stroke keeps of its own place along the line: one of each for each of the Multibrush tool's hands. */
const HAND_STATE = ["carry", "carryTime", "carryUpdate", "airInterval", "gone", "last", "index", "maxPressure", "average", "startAngle", "lastDab", "speed", "space", "maskCarry", "maskGone", "maskSpace", "maskPen", "cs", "sk", "cv", "pt", "dfPrev", "sh", "br", "mp"] as const;
/**
 * A colour picture tip made ready (`colourTip`), kept from stroke to stroke while its picture, the tip's settings, the paint colour, the
 * gradient and the strength are the same: made again at every stroke, an animated tip of big pictures (one each time it turned to
 * another) held each stroke's first dabs back. Kept up to `CTIP_BUDGET` bytes, the least lately used let go first.
 */
const CTIP_BUDGET = 192 * 2 ** 20;
const ctipKept = new Map<string, { t: TipPicture; bytes: number }>();
let ctipBytes = 0;
const ctipIds = new WeakMap<object, number>();
let ctipIdNext = 0;
const idOf = (o: object): number => {
  let n = ctipIds.get(o);
  if (n === undefined) ctipIds.set(o, (n = ++ctipIdNext));
  return n;
};
const tipBytes = (t: TipPicture | undefined): number => (t ? t.a.byteLength + (t.rgb?.byteLength ?? 0) + tipBytes(t.smaller) : 0);
function keptColourTip(pic: TipPicture, tip: ImageTip, paint: readonly [number, number, number], gradient: object | null | undefined,
  grad: Parameters<typeof colourTip>[3], strength?: number): TipPicture {
  const key = `${idOf(pic)}\u0000${JSON.stringify(tip)}\u0000${paint.join()}\u0000${gradient ? idOf(gradient) : 0}\u0000${strength ?? 1}`;
  const had = ctipKept.get(key);
  if (had) {
    ctipKept.delete(key);
    ctipKept.set(key, had);
    return had.t;
  }
  const t = colourTip(pic, tip, paint, grad, strength), bytes = tipBytes(t);
  ctipKept.set(key, { t, bytes });
  ctipBytes += bytes;
  for (const [k, v] of ctipKept) {
    if (ctipBytes <= CTIP_BUDGET || k === key) break;
    ctipKept.delete(k);
    ctipBytes -= v.bytes;
  }
  return t;
}
/** The squares a stroke's painted pixels wait to be shown in (`present`): only those its dabs touched, never the box round them all. */
const SHOW_TILE = 64;
const SHOW_ROW = 1 << 16;
export class StrokeSession {
  /** The last dab's size, as a part of the brush's (pressure and the other sensors), and its turn: the brush outline follows them. */
  lastScale = 1;
  lastTurn = 0;
  private readonly buf: Canvas | null;
  private readonly shown: Canvas | null;
  private box: Box | null = null;
  private carry = 0;
  /** An airbrush's time since its last dab, and the time to the next (from the last dab's Rate). */
  private carryTime = 0;
  /** ms since the last dab or spacing update (the brush's "Update Between Dabs"). */
  private carryUpdate = 0;
  private airInterval = Infinity;
  private gone = 0;
  private last: StrokePoint | null = null;
  private readonly onLayer: boolean;
  private readonly erase: boolean;
  readonly points: StrokePoint[] = [];
  // (what the brush's sensors read through the stroke)
  private rand: () => number = Math.random;
  private readonly strokeRands = new Map<string, number>();
  private index = 0;
  private maxPressure = 0;
  private average = 0;
  private startAngle: number | null = null;
  private lastDab: { x: number; y: number; time: number } | null = null;
  private speed = new SpeedSmoother();
  private texOffset: [number, number] = [0, 0];
  /** The last dab's spacing across and along its own axes, and its turn. */
  private space: readonly [number, number, number] | null = null;
  private added: Box | null = null;
  /**
   * Held: what each `add` paints is shown only when `present` is called (the live stroke shows once a frame, however many dabs it lays);
   * what is painted is the same either way.
   */
  holdShow = false;
  /** Painted and not yet shown, while `holdShow`: what was touched in each square (by its key, `ty * SHOW_ROW + tx`), the first touched first. */
  private unshown = new Map<number, Box>();
  /** The stroke on the graphics card (null: on the processor). */
  /** The Multibrush tool's hands, each with its own place along the stroke, and the one painting now (its turn of the view and flips). */
  private readonly hands: Array<{ m: Hand; look: { view: number; flipX: boolean; flipY: boolean }; state: Record<string, unknown> }> | null = null;
  private hand: { view: number; flipX: boolean; flipY: boolean } | null = null;

  constructor(private readonly p: Painting, private readonly layer: LayerMeta, private readonly canvas: Canvas, private readonly style: StrokeStyle) {
    if (style.hands?.length) {
      const start = Object.fromEntries(HAND_STATE.map((k) => [k, this[k]]));
      this.hands = style.hands.map((m) => {
        // (the view's turn less the hand's, and its flips, as the original's: a mirrored hand turns the other way)
        const l = handLook(m), turn = l.flipX !== l.flipY ? 360 - l.turn : l.turn, v = (((style.view ?? 0) - turn) % 360 + 540) % 360 - 180;
        // (each hand reads its own pen speed)
        return { m, look: { view: v, flipX: l.flipX, flipY: l.flipY }, state: { ...start, speed: new SpeedSmoother() } };
      });
    }
    this.erase = style.erase || style.brush.blend === "erase";
    // (the sketch, spray and curve engines draw on the layer itself, erasing too)
    this.onLayer = style.brush.kind === "sketch" || style.brush.kind === "spray" || style.brush.kind === "curve" || style.brush.kind === "grid" || style.brush.kind === "particle" || style.brush.kind === "hatching" || style.brush.kind === "deform" || style.brush.kind === "mypaint" || (style.brush.kind !== "paint" && style.brush.kind !== "quick" && style.brush.kind !== "tangent" && !this.erase);
    // (a colour picture tip, made ready once: how much each pixel paints and, but as a mask, its colour)
    const it = style.brush.tip, ip = it.type === "image" ? tipPicture(it.file) : undefined, g = style.gradient;
    // (a colour smudge brush's lightness tip keeps its greys, the paint's height: middle grey paint gives them back as they are)
    this.lightSmudge = style.brush.kind === "smudge" && it.type === "image" && !!ip?.rgba && tipApplication(it, ip) === "lightness";
    const grad = g ? (t: number): [number, number, number, number] | null => { const c = colourAt(g, t); return c && [c[0] * 255, c[1] * 255, c[2] * 255, c[3] * 255]; } : null;
    // (an animated tip's other pictures made ready as each is first painted, the same way)
    this.ctipMake = it.type === "image" && ip?.rgba ? (pic: TipPicture, s?: number) => keptColourTip(pic, it, this.lightSmudge ? [127.5, 127.5, 127.5] : rgbOf(style.colour), g, grad, s) : null;
    this.ctip = this.ctipMake && ip ? this.ctipMake(ip) : null;
    // (a pixel brush's lightness tip at a weaker Lightness Strength: made again for each strength, in 64 steps, and kept)
    this.ctipAt = it.type === "image" && ip?.rgba && style.brush.kind === "paint" && tipApplication(it, ip) === "lightness"
      ? (s: number) => keptColourTip(ip, it, rgbOf(style.colour), g, grad, s) : null;
    // (a pixel brush's texture in Lightness or Gradient mode colours each pixel, as the original's)
    const tm = style.brush.kind === "paint" ? style.brush.texture?.mode : undefined;
    this.dabColours = !this.erase && (dabsHaveColour(style.brush) || !!this.ctip?.rgb || tm === "lightness" || (tm === "gradient" && !!style.gradient));
    this.pattern = style.pattern && (style.brush.colourSource === "pattern" || style.brush.colourSource === "lockedpattern") ? patternData(style.pattern) : null;
    const mk = style.brush.kind === "paint" ? style.brush.masking : undefined;
    this.masking = mk ? { brush: mk.brush, size: mk.useMasterSize ? mk.coeff * style.size : mk.brush.size * (style.scale ?? 1), f: textureMode(mk.op, false, 1) } : null;
    const bt = style.brush.texture;
    this.tex = bt && this.erase && bt.invertOnErase ? { ...bt, invert: !bt.invert } : bt;
    const [buf, shown] = this.onLayer ? [null, null] : p.scratch();
    this.buf = buf;
    this.shown = shown;
    const tip = style.brush.tip;
    if (this.shown) {
      // (the sheet is the layer where anything reads it, copied a square at a time the first time it is read: a picture drawn again past
      // where the stroke went still shows the layer, and a large layer is never copied whole when the pen goes down)
      p.standIn({ id: layer.id, canvas: this.shown, ensure: (b) => this.ensure(b) });
      // (the picture where the stroke will change it, kept as it is now, for its undo)
      if (layer !== SELECTION_NODE) p.startPics();
    }
  }

  /** What the pen does at this dab, for the brush's sensors. */
  private input(d: Dab, peek = false): DabInput {
    const pressure = curveAt(this.style.curve, d.p);
    // (a peek reads the pen without counting a dab: no dab number, speed sample, last dab or highest pressure taken, as the original's
    // spacing update between dabs)
    if (!peek) {
      this.maxPressure = Math.max(this.maxPressure, pressure);
      if (this.startAngle === null && d.distance > 0) this.startAngle = d.angle;
      // (the pen's speed on the screen, as the original's speed smoother reads it: Settings › Painting › Tablet's fastest and samples)
      const z = this.style.zoom ?? 1;
      this.speed.next(d.x * z, d.y * z, d.time);
      this.lastDab = { x: d.x, y: d.y, time: d.time };
    }
    const rand = this.rand;
    const input: DabInput = {
      pressure, maxPressure: Math.max(this.maxPressure, pressure), speed: this.speed.normalized, angle: d.angle, startAngle: this.startAngle ?? d.angle,
      twist: d.twist, tiltX: d.tiltX, tiltY: d.tiltY, tangential: d.tangential, distance: d.distance / (this.style.scale ?? 1), time: d.time, index: peek ? this.index : this.index++, random: rand,
      strokeRandom: (k) => {
        let v = this.strokeRands.get(k);
        if (v === undefined) this.strokeRands.set(k, (v = rand()));
        return v;
      },
      viewAngle: this.hand ? this.hand.view : (this.style.view ?? 0),
    };
    if (!peek) this.inputNow = input;
    return input;
  }
  /** The last dab's input (the tangent normal engine's colour reads the pen). */
  private inputNow: DabInput | null = null;

  /** A dab's shape from the brush's tip at this dab's size, ratio, softness, turn and flips. */
  private shapeOf(look: DabLook, b: Brush = this.style.brush, base = this.style.size): DabShape {
    const tip = b.tip, size = Math.max(0, base * look.scale);
    // (the brush file's angle turns counter-clockwise; the view's turn and the tip's own add to it)
    const theta = tip.angle + look.rotation + ((this.style.angle ?? 0) * Math.PI) / 180;
    // (a text tip in pipe mode: this dab's letter, all of them at the first one's scale, as the original's)
    // (an animated picture tip: the picture this dab picks, by its way, as the original's)
    const at = this.inputNow ?? undefined;
    const pic = this.ctip && b === this.style.brush && tip.type === "image" ? this.ctipFor(look.lightness, tipFrame(tip.file, at)) : tipPictureOf(tip, at?.index ?? 0, at);
    let shape: Shape, w: number, h: number;
    if (pic) {
      // (the brush's size is the picture's longer side, as the original's: the masked brush's size follows it)
      const sized = tip.type === "text" ? tipPictureOf(tip, 0) ?? pic : pic, k = size / Math.max(1, sized.w, sized.h);
      // (the Ratio option squashes a picture tip too, as the original's)
      shape = pictureShape(pic, k, look.ratio);
      w = pic.w * k;
      h = pic.h * k * Math.max(1e-3, look.ratio);
    } else {
      const t = tip.type === "auto" ? tip : autoTip();
      const ratio = t.ratio * look.ratio;
      shape = autoShape(t, size, ratio, look.softness);
      w = size;
      h = size * ratio;
    }
    return { shape, w, h, angle: -theta, flipX: look.mirrorH !== !!this.hand?.flipX, flipY: look.mirrorV !== !!this.hand?.flipY };
  }

  /** How far to the next dab, going in `angle` (from the last dab's spacing, which may differ along and across it). */
  private step(angle: number): number {
    if (this.style.brush.kind === "spray") return this.sprayStep();
    // (never under half a pixel of the full painting: a preview on a smaller copy lays as many dabs)
    const px = this.style.scale ?? 1, least = 0.5 * px;
    // (the deform engine: a part of its radius, never under a pixel, as the original's)
    if (this.style.brush.kind === "deform") {
      const r = this.style.size * 0.5;
      return Math.max(least, r > px ? r * (this.style.brush.deform ?? DEFORM_DEFAULTS).spacing : px);
    }
    // (the grid steps by its cell's width, as the original's)
    if (this.style.brush.kind === "grid") return Math.max(least, (this.style.brush.grid ?? GRID_BRUSH_DEFAULTS).width * (this.style.brush.grid ?? GRID_BRUSH_DEFAULTS).scale * px);
    if (!this.space) return Math.max(least, this.style.size * 0.1);
    const [sx, sy, turn] = this.space, a = angle + turn, c = Math.cos(a), s = Math.sin(a);
    if (sx <= 0 || sy <= 0) return least;
    return Math.max(least, 1 / Math.sqrt((c * c) / (sx * sx) + (s * s) / (sy * sy)));
  }

  /**
   * The dabs of points given that still wait to be laid (`add` or `resume` told to `stop`): the brush's, then its masking brush's, each
   * a dab at a time; what each finished leaves for the stroke's next points (how far past its last dab, how far it has gone).
   */
  private work: { main: ReturnType<typeof placeDabsSteps> | null; mask: ReturnType<typeof placeDabsSteps> | null } | null = null;
  /** Whether dabs of the points given still wait to be laid: `resume` lays them. */
  get busy(): boolean {
    return !!this.work;
  }
  /** The waiting dabs laid, one at a time, until `stop` says so (at least one; all of them without it). */
  private runWork(stop?: () => boolean): void {
    const w = this.work;
    if (!w) return;
    while (w.main) {
      const r = w.main.next();
      if (r.done) {
        w.main = null;
        this.carry = r.value.carry;
        this.carryTime = r.value.carryTime;
        this.carryUpdate = r.value.carryUpdate;
        this.gone = r.value.gone;
      } else if (stop?.()) return;
    }
    while (w.mask) {
      const r = w.mask.next();
      if (r.done) {
        w.mask = null;
        this.maskCarry = r.value.carry;
        this.maskGone = r.value.gone;
      } else if (stop?.()) return;
    }
    this.work = null;
  }
  /** Go on laying the dabs that wait, until `stop` says so (all of them without it). Returns the box that changed. */
  resume(stop?: () => boolean): Box | null {
    if (!this.work) return null;
    this.added = null;
    this.runWork(stop);
    return this.laid();
  }
  /**
   * More points of the stroke: painted at once, or with `stop` a dab at a time until it says so, the rest left waiting for `resume`
   * (the same dabs in the same order: only when they are laid changes). Returns the box that changed.
   */
  add(points: readonly StrokePoint[], stop?: () => boolean): Box | null {
    if (!points.length) return null;
    if (this.work) {
      // (points given before are laid first, all of them)
      this.added = null;
      this.runWork();
      this.laid();
    }
    if (!this.points.length) {
      // (a stroke's chances come from its first point, so the same points paint the same dabs)
      const s = this.style.scale ?? 1, x = points[0]![0] / s, y = points[0]![1] / s;
      this.rand = seeded(Math.round(x * 131) * 7919 + Math.round(y * 137) * 104729 + this.style.brush.id.length);
      const t = this.style.brush.texture;
      // (as the original's: a random offset takes the fixed one's place, anywhere across the pattern at its size, once a stroke)
      const m = t ? maskOf(t) : null;
      if (t) this.texOffset = [t.random[0] && m ? Math.floor(this.rand() * m.w) : t.offset[0], t.random[1] && m ? Math.floor(this.rand() * m.h) : t.offset[1]];
    }
    this.points.push(...points);
    this.added = null;
    if (!this.hands) this.lay(points, stop);
    else {
      // (each hand paints the points through its transform, with its own place along the stroke, as the original's painter for each)
      for (const h of this.hands) {
        Object.assign(this, h.state);
        this.hand = h.look;
        this.lay(points.map((q) => {
          const r = [...q] as unknown as number[], [x, y] = mapPoint(h.m, q[0], q[1]);
          r[0] = x;
          r[1] = y;
          return r as unknown as StrokePoint;
        }));
        for (const k of HAND_STATE) h.state[k] = this[k];
      }
      this.hand = null;
    }
    return this.laid();
  }
  /** What the dabs laid since `added` was cleared changed: kept in the stroke's box, and shown (or left to show at `present`). */
  private laid(): Box | null {
    const box = this.added as Box | null;
    if (!box) return null;
    this.box = unite(this.box, box);
    this.p.touched(this.layer.id, box);
    // (thick paint stays good for this brush's next stroke while nothing else changes the layer)
    if (this.cs?.thick) this.p.thickPaint.set(this.layer.id, { ...this.cs.thick, rev: this.p.revOf(this.layer.id) });
    if (this.holdShow) this.wait(box);
    else this.show(box);
    return box;
  }
  /** A box painted, to show at `present`: kept in the squares it touches, each square the part of it inside. */
  private wait(b: Box): void {
    const t = SHOW_TILE;
    for (let ty = Math.floor(b.y0 / t); ty * t < b.y1; ty++)
      for (let tx = Math.floor(b.x0 / t); tx * t < b.x1; tx++) {
        const k = ty * SHOW_ROW + tx, part = { x0: Math.max(b.x0, tx * t), y0: Math.max(b.y0, ty * t), x1: Math.min(b.x1, (tx + 1) * t), y1: Math.min(b.y1, (ty + 1) * t) };
        const had = this.unshown.get(k);
        this.unshown.set(k, had ? unite(had, part)! : part);
      }
  }
  /**
   * What was painted since it was last shown, shown now (while `holdShow`); with `most` (pixels), only that many, the squares painted first
   * first (each with the squares beside it in its row, as one box), the rest left to show next time. Returns how many pixels it showed.
   * A square shown is the part its dabs touched: a stroke going across the painting no longer shows the box round all of it each frame.
   */
  present(most = Infinity): number {
    // (a change of its layer drawing all of the picture again, a filter layer over it reading all: shown at most every few times what
    // that takes, all of what waits each time, as the original's updates gather while its strokes go on; all of it when asked)
    if (most !== Infinity && this.p.drawsAll(this.layer.id)) {
      if (performance.now() - this.allShownAt < 3 * this.p.wideMs) return 0;
      most = Infinity;
    }
    const { px, box } = this.gather(most);
    if (box) {
      this.p.recompose(box, false, this.layer.id);
      this.allShownAt = performance.now();
    }
    return px;
  }
  /** When the picture was last drawn again for this stroke by `present`. */
  private allShownAt = 0;
  /** What waits to be shown put on its layer or sheet (`present`'s pixels, as many as `most`), and the box to make the picture again in. */
  private gather(most: number): { px: number; box: Box | null } {
    if (this.shapeDue) {
      this.shapeDue = false;
      this.added = null;
      this.shapeFill();
      this.laid();
      // (the shape filled again is shown whole: its squares shown over several frames mixed the shapes of different moments, bands of
      // an older outline left beside the new one)
      most = Infinity;
    }
    let px = 0, all: Box | null = null;
    for (const [k] of this.unshown) {
      // (no more squares than fit, nor so far apart that the one picture made again for them all grows past four times that)
      if (px >= most || (all && (all.x1 - all.x0) * (all.y1 - all.y0) > 4 * most)) break;
      const b = this.unshown.get(k);
      if (!b) continue;
      // (the squares beside it in its row, touched too, shown with it as one box)
      this.unshown.delete(k);
      let run = b;
      for (let n = k + 1; this.unshown.has(n); n++) (run = unite(run, this.unshown.get(n)!)!), this.unshown.delete(n);
      for (let n = k - 1; this.unshown.has(n); n--) (run = unite(run, this.unshown.get(n)!)!), this.unshown.delete(n);
      this.sheet(run);
      all = unite(all, run);
      px += (run.x1 - run.x0) * (run.y1 - run.y0);
    }
    // (the picture made again once for the squares shown: each time has its own cost, a group's layers fetched again, which grew with
    // the squares)
    return { px, box: all };
  }
  /**
   * The picture made again in `box` as the stroke shows it now, all it painted shown first: from what is kept under its layer, as its
   * own steps are (a preview's place made again once the stroke was kept drew every layer there again). Once, both boxes together: under
   * a filter layer reading all, each time drew all of the picture.
   */
  showIn(box: Box): void {
    this.p.recompose(unite(this.gather(Infinity).box, box)!, false, this.layer.id);
  }
  /** Whether a change of its layer draws all of the picture again (`Painting.drawsAll`). */
  get drawsAll(): boolean {
    return this.p.drawsAll(this.layer.id);
  }
  /** Whether painted pixels wait to be shown (`present`). */
  get unseen(): boolean {
    return this.unshown.size > 0 || this.shapeDue;
  }
  /** The box as painted, on the view: the stroke's sheet made from its coverage (when it is not painted on the layer itself), and the
   *  picture made again there. */
  private show(box: Box): void {
    this.sheet(box);
    this.p.recompose(box, false, this.layer.id);
  }
  /** The box's pixels as painted, on the layer or the stroke's sheet (the picture is made again by `recompose`). */
  private sheet(box: Box): void {
    this.writeLayer(box);
    if (!this.onLayer) {
      ctxOf(this.buf!).putImageData(this.cover!.pixels(box, rgbOf(this.erase ? "#000000" : this.style.colour), this.p.selectionAlpha(), this.maskOver()), box.x0, box.y0);
      this.showOver(box);
    }
  }

  /** Dabs along the points (and the masking brush's), from where the stroke had got to. */
  private lay(points: readonly StrokePoint[], stop?: () => boolean): void {
    if (this.style.brush.kind === "sketch") return this.sketchLay(points);
    if (this.style.brush.kind === "curve") return this.curveLay(points);
    if (this.style.brush.kind === "shape") return this.shapeLay(points);
    if (this.style.brush.kind === "bristle") return this.bristleLay(points);
    if (this.style.brush.kind === "mypaint") return this.mypaintLay(points);
    if (this.style.brush.kind === "particle") return this.particleLay(points);
    const going = this.last !== null;
    const from = going ? [this.last!, ...points] : points;
    this.last = points[points.length - 1]!;
    const air = this.style.brush.airbrush;
    const timing = air ? { interval: () => this.airInterval, distance: !air.ignoreSpacing, carry: this.carryTime } : undefined;
    // (as the original's "Update Between Dabs": 50 ms with no dab, and the spacing comes again from the pen as it is now)
    const updates = this.style.brush.spacingUpdates ? { every: 50, at: (d: Dab) => this.spaceAt(d), carry: this.carryUpdate } : undefined;
    // (the brush's dabs, then the masking brush's, as before, laid a dab at a time: `stop` may leave the rest for `resume`)
    this.work = {
      main: placeDabsSteps(from, (_p, angle) => this.step(angle), this.carry, !going, this.gone, (d) => this.dab(d), timing, updates),
      mask: null,
    };
    const masking = this.masking;
    if (masking) {
      // (begun once the brush's are laid: from how far its own went, as when they were laid at once)
      const w = this.work, main = w.main!;
      w.main = (function* (self: StrokeSession) {
        const r = yield* main;
        w.mask = placeDabsSteps(from, (_p, angle) => self.maskStep(angle), self.maskCarry, !going, self.maskGone, (d) => self.maskDab(d));
        return r;
      })(this);
    }
    this.runWork(stop);
  }

  /** The spacing after a dab of this shape: across and along its own axes, and its turn (none when the same in every direction). */
  private spaceOf(spacing: number, ds: { w: number; h: number; angle: number }): readonly [number, number, number] {
    const b = this.style.brush, [sx, sy] = spacingOf(b, ds.w, ds.h, spacing, this.style.scale);
    return [sx, sy, b.isotropic ? 0 : -ds.angle];
  }

  /** The spacing worked out again from the pen at `d` with no dab laid: its size, turn and spacing there, as a dab's would be. */
  private spaceAt(d: Dab): void {
    const kept = this.inputNow, input = this.input(d, true), look = dabLook(this.style.brush, input);
    this.inputNow = input; // (the tip's picture by the pen there, for its size; then the last dab's input back)
    this.space = this.spaceOf(look.spacing, this.shapeOf(look));
    this.inputNow = kept;
  }

  /** One dab: its look from the brush's options, then painted (or pushed, for smudge and blur). */
  /** One dab laid; a stamped one hands back its steps (its squares, laid in turn by whoever runs them), the others are laid at once. */
  private dab(d: Dab): Generator<void, void, void> | void {
    if (this.style.brush.kind === "spray") return this.sprayDab(d);
    if (this.style.brush.kind === "grid") return this.gridDab(d);
    if (this.style.brush.kind === "deform") return this.deformDab(d);
    const b = this.style.brush, input = this.input(d), look = dabLook(b, input), ds = this.shapeOf(look);
    if (b.airbrush) this.airInterval = airbrushInterval(b, input);
    this.lastScale = look.scale;
    this.lastTurn = ds.angle;
    this.space = this.spaceOf(look.spacing, ds);
    let x = d.x, y = d.y;
    if (look.scatter > 0 && (b.scatterAxes[0] || b.scatterAxes[1])) {
      const reach = Math.max(ds.w, ds.h) * look.scatter, j = (2 * this.rand() - 1) * reach;
      if (b.scatterAxes[0] && b.scatterAxes[1]) {
        x += j;
        y += (2 * this.rand() - 1) * reach;
      } else if (b.scatterAxes[0]) {
        x += Math.cos(d.angle) * j;
        y += Math.sin(d.angle) * j;
      } else {
        x += -Math.sin(d.angle) * j;
        y += Math.cos(d.angle) * j;
      }
    }
    if (look.sharpness !== null && (b.options.sharpness?.value ?? 0) > 0) {
      // (Sharpness pulls the dab onto whole pixels, as the original's, whatever its outline setting (that one only lines up the outline
      // shown): the corner of its picture, which is an even number of pixels across round its middle (one pixel for a dab of 1 px or
      // less), so a 1 px dab sits on one pixel and a 17 px one between two, as the original's)
      const c = Math.abs(Math.cos(ds.angle)), s = Math.abs(Math.sin(ds.angle));
      const half = (v: number): number => (v <= 1 ? 1 : 2 * Math.ceil(v / 2 - 1e-9)) / 2;
      const hx = half(ds.w * c + ds.h * s), hy = half(ds.w * s + ds.h * c);
      x = look.sharpness * (Math.round(x - hx) + hx) + (1 - look.sharpness) * x;
      y = look.sharpness * (Math.round(y - hy) + hy) + (1 - look.sharpness) * y;
    }
    if (ds.w <= 0.01 || ds.h <= 0.01) return;
    const reach = (ds.shape.round ? ds.shape.hw : Math.hypot(ds.shape.hw, ds.shape.hh)) + 1;
    const box = clampBox({ x0: Math.floor(x - reach), y0: Math.floor(y - reach), x1: Math.ceil(x + reach), y1: Math.ceil(y + reach) }, this.p.width, this.p.height);
    if (!box) return;
    if (b.kind === "hatching") return this.hatchDab(x, y, ds, look, input, box);
    if (b.kind === "clone") return this.cloneDab(x, y, ds, look, box);
    if (b.kind === "smudge") {
      const r = this.colourSmudge(x, y, ds, look);
      if (r) this.added = unite(this.added, r);
      return;
    }
    if (b.kind === "blur") return this.filterDab(x, y, ds, look, box);
    return this.paintSteps(x, y, ds, look, box);
  }
  /** `paint`, its squares one at a time, the box told as changed once all are laid. */
  private *paintSteps(x: number, y: number, ds: DabShape, look: DabLook, box: Box): Generator<void, void, void> {
    yield* this.paint(x, y, ds, look);
    this.added = unite(this.added, box);
  }

  // ---- the sketch engine (the original's, after the Harmony project): no dabs; each move of the pen joins its point to the stroke's
  // earlier points that fall inside the brush, by chance, with thin lines
  /** Its points so far, the radius it measures by (simple mode: once), and its count of moves. */
  private sk: { pts: Array<readonly [number, number]>; radius: number; count: number } | null = null;

  private sketchLay(points: readonly StrokePoint[]): void {
    const going = this.last !== null;
    const from = going ? [this.last!, ...points] : points;
    this.last = points[points.length - 1]!;
    // (the first point alone, then each move; a point where the pen did not move draws nothing, as the original's zero spacing)
    if (!going) this.sketchMove(from[0]!, from[0]!);
    for (let i = 1; i < from.length; i++) {
      const a = from[i - 1]!, q = from[i]!;
      this.gone += Math.hypot(q[0] - a[0], q[1] - a[1]);
      if (q[0] !== a[0] || q[1] !== a[1]) this.sketchMove(a, q);
    }
  }

  private sketchMove(a: StrokePoint, q: StrokePoint): void {
    const b = this.style.brush, k = b.sketch ?? SKETCH_DEFAULTS, W = this.p.width, H = this.p.height;
    const angle = Math.atan2(q[1] - a[1], q[0] - a[0]);
    const input = this.input({ x: q[0], y: q[1], p: q[2], angle, time: q[3] ?? 0, tiltX: q[4] ?? 0, tiltY: q[5] ?? 0, twist: q[6] ?? 0, tangential: q[7] ?? 0, distance: this.gone });
    const look = dabLook(b, input), sl = sketchLook(b, input);
    this.lastScale = look.scale;
    const sk = (this.sk ??= { pts: [], radius: 0, count: 0 });
    const mx = q[0], my = q[1];
    sk.pts.push([mx, my]);
    const size = this.style.size, scale = look.scale;
    if (size * scale <= 0.01) return;
    const lineWidth = Math.max(0.9, sl.lineWidth * k.lineWidth) * (this.style.scale ?? 1), offsetScale = sl.offsetScale * k.offset * 0.01, chance = sl.density * k.probability;
    const lines: Array<{ x0: number; y0: number; x1: number; y1: number; c: readonly [number, number, number]; o: number }> = [];
    const [cr, cg, cb] = rgbOf(this.style.colour), plain = [cr / 255, cg / 255, cb / 255] as const;
    if (k.makeConnection) lines.push({ x0: a[0], y0: a[1], x1: mx, y1: my, c: plain, o: 1 });
    // (simple mode: a circle of the brush's size measured once; else the brush's own shape at this move)
    let threshold: number, inside: (dx: number, dy: number, d2: number) => boolean;
    if (k.simpleMode) {
      if (sk.count === 0) sk.radius = 0.5 * size;
      threshold = (sk.radius * scale) ** 2;
      inside = (_x, _y, d2) => d2 < threshold;
    } else {
      const ds = this.shapeOf(look), r = Math.max(ds.w, ds.h) * 0.5, cos = Math.cos(ds.angle), sin = Math.sin(ds.angle), fx = ds.flipX ? -1 : 1, fy = ds.flipY ? -1 : 1;
      threshold = r * r;
      inside = (dx, dy) => Math.abs(dx) <= r && Math.abs(dy) <= r && ds.shape.at((dx * cos + dy * sin) * fx, (-dx * sin + dy * cos) * fy) > 0;
    }
    const density = threshold * chance;
    let probability = 1 - chance;
    for (const [px, py] of sk.pts) {
      const dx = px - mx, dy = py - my, d2 = dx * dx + dy * dy;
      if (!inside(dx, dy, d2)) continue;
      if (k.distanceDensity) probability = d2 / density;
      // (as the original's test: a line only when the chance is at least it, so never when it is not a number, at no distance and no density)
      if (!(this.rand() >= probability)) continue;
      const ox = dx * offsetScale, oy = dy * offsetScale;
      const c = k.randomRGB ? ([this.rand() * plain[0], this.rand() * plain[1], this.rand() * plain[2]] as const) : plain;
      let o = 1;
      if (k.distanceOpacity) o *= Math.round(1 - d2 / threshold);
      if (k.randomOpacity) o *= this.rand();
      if (k.magnetify) lines.push({ x0: mx + ox, y0: my + oy, x1: px - ox, y1: py - oy, c, o });
      else lines.push({ x0: mx + ox, y0: my + oy, x1: mx - ox, y1: my - oy, c, o });
    }
    sk.count++;
    if (!lines.length) return;
    // (the move's lines drawn together, then laid on the layer at the brush's opacity, as the original's dab)
    const pad = Math.ceil(lineWidth / 2) + 2;
    const box = clampBox({
      x0: Math.floor(Math.min(...lines.map((l) => Math.min(l.x0, l.x1))) - pad), y0: Math.floor(Math.min(...lines.map((l) => Math.min(l.y0, l.y1))) - pad),
      x1: Math.ceil(Math.max(...lines.map((l) => Math.max(l.x0, l.x1))) + pad), y1: Math.ceil(Math.max(...lines.map((l) => Math.max(l.y0, l.y1))) + pad),
    }, W, H);
    if (!box) return;
    const bw = box.x1 - box.x0, bh = box.y1 - box.y0, dab = new Float32Array(bw * bh * 4);
    for (const l of lines) sketchLine(dab, bw, bh, l.x0 - box.x0, l.y0 - box.y0, l.x1 - box.x0, l.y1 - box.y0, lineWidth, k.antiAliasing, l.c, l.o);
    this.layDab(dab, box, look.opacity * this.style.opacity);
  }

  /** A dab made in its own buffer (premultiplied RGBA, 0 to 1, over `box`) laid on the layer at an opacity: in the selection, alpha lock and erasing kept. */
  private layDab(dab: Float32Array, box: Box, opacityOf: number): void {
    const W = this.p.width, bw = box.x1 - box.x0, bh = box.y1 - box.y0;
    const lx = ctxOf(this.canvas), img = lx.getImageData(box.x0, box.y0, bw, bh), d = img.data, sel = this.p.selectionAlpha();
    const opacity = Math.max(0, Math.min(1, opacityOf)), lock = this.layer.alphaLock;
    for (let y = 0; y < bh; y++)
      for (let x = 0; x < bw; x++) {
        const i = (y * bw + x) * 4;
        let sa = dab[i + 3]! * opacity;
        if (sel) sa *= sel[(box.y0 + y) * W + box.x0 + x]! / 255;
        if (sa <= 0) continue;
        const da = d[i + 3]! / 255;
        if (this.erase) {
          d[i + 3] = Math.round(da * (1 - sa) * 255);
          continue;
        }
        // (the dab keeps its colour premultiplied: its own colour is that over its alpha)
        const inv = 1 / dab[i + 3]!, sr = dab[i]! * inv, sg = dab[i + 1]! * inv, sb = dab[i + 2]! * inv;
        if (lock) {
          if (da === 0) continue;
          d[i] = Math.round((d[i]! / 255 + (sr - d[i]! / 255) * sa) * 255);
          d[i + 1] = Math.round((d[i + 1]! / 255 + (sg - d[i + 1]! / 255) * sa) * 255);
          d[i + 2] = Math.round((d[i + 2]! / 255 + (sb - d[i + 2]! / 255) * sa) * 255);
          continue;
        }
        const oa = sa + da * (1 - sa);
        d[i] = Math.round(((sr * sa + (d[i]! / 255) * da * (1 - sa)) / oa) * 255);
        d[i + 1] = Math.round(((sg * sa + (d[i + 1]! / 255) * da * (1 - sa)) / oa) * 255);
        d[i + 2] = Math.round(((sb * sa + (d[i + 2]! / 255) * da * (1 - sa)) / oa) * 255);
        d[i + 3] = Math.round(oa * 255);
      }
    lx.putImageData(img, box.x0, box.y0);
    this.added = unite(this.added, box);
  }

  // ---- the MyPaint engine (the original's): the brush model steps from dab to dab by itself; each pen point goes to it with the time since
  // the last (the first twice, as the original's), and its dabs are drawn on the layer as the original's surface draws them
  private mp: { brush: MyPaintBrush; surface: MyPaintSurface; colour: [number, number, number]; prev: number } | null = null;

  private mypaintLay(points: readonly StrokePoint[]): void {
    let m = this.mp;
    if (!m) {
      const maps = myPaintMappings(this.style.brush.mypaint?.json ?? MYPAINT_DEFAULT_JSON) ?? myPaintMappings(MYPAINT_DEFAULT_JSON)!;
      const brush = new MyPaintBrush(maps, () => this.rand());
      // (its radius the brush's size, its opacity times the tool's, and Erase mode erasing by itself, as the original sets them)
      brush.setBase("radius_logarithmic", Math.log(Math.max(0.5, this.style.size / 2)));
      brush.setBase("opaque", brush.baseOf("opaque") * Math.max(0, Math.min(1, this.style.opacity)));
      if (this.erase) brush.setBase("eraser", 0);
      const [r, g, b] = rgbOf(this.style.colour);
      m = this.mp = {
        brush, colour: [r / 255, g / 255, b / 255], prev: 0,
        surface: { drawDab: (...a) => this.mypaintDab(...a), getColor: (x, y, radius) => this.mypaintColour(x, y, radius) },
      };
    }
    this.last = points[points.length - 1]!;
    for (const q of points) {
      const t = q[3] ?? 0, tx = (q[4] ?? 0) / 60, ty = (q[5] ?? 0) / 60;
      let dt: number;
      if (!m.brush.started) {
        m.brush.strokeTo(m.surface, m.colour, q[0], q[1], q[2], tx, ty, 1);
        dt = 0.015;
      } else dt = Math.abs(t - m.prev) * 0.001;
      m.brush.strokeTo(m.surface, m.colour, q[0], q[1], q[2], tx, ty, dt);
      m.prev = t;
    }
  }

  /** One dab on the layer, as the original's surface: each pixel mixed toward the colour by the dab's alpha (and its colour's own, less
   *  than 1 when smudging or erasing), Colorize taking the colour's hue and saturation, a pixel the dab does not reach left alone. */
  private mypaintDab(x: number, y: number, radius: number, cr: number, cg: number, cb: number, opaque: number, hardness: number, ca: number, ratio: number, angle: number, _lockAlpha: number, colorize: number): boolean {
    const n = Math.trunc(2 * (radius + 1)), bx = Math.trunc(x - radius - 1), by = Math.trunc(y - radius - 1);
    const box = clampBox({ x0: bx, y0: by, x1: bx + n, y1: by + n }, this.p.width, this.p.height);
    if (!box) return false;
    const W = this.p.width, bw = box.x1 - box.x0, bh = box.y1 - box.y0, lx = ctxOf(this.canvas), img = lx.getImageData(box.x0, box.y0, bw, bh), d = img.data;
    const sel = this.p.selectionAlpha(), lock = this.layer.alphaLock, normal = opaque * (1 - colorize), col = opaque * colorize;
    const [ph, ps] = rgbToHsl(cr, cg, cb);
    for (let py = 0; py < bh; py++)
      for (let px = 0; px < bw; px++) {
        const base = dabAlpha(box.x0 + px, box.y0 + py, x, y, radius, hardness, ratio, angle);
        let alpha = base * normal;
        if (alpha <= 0) continue;
        const i = (py * bw + px) * 4, s = sel ? sel[(box.y0 + py) * W + box.x0 + px]! / 255 : 1;
        if (s <= 0) continue;
        const r0 = d[i]! / 255, g0 = d[i + 1]! / 255, b0 = d[i + 2]! / 255, da = d[i + 3]! / 255;
        let r = r0, g = g0, b = b0, a: number;
        if (this.erase) a = da * (1 - opaque * base);
        else {
          a = alpha * (ca - da) + da;
          if (a > 0) {
            const st = (alpha * ca) / a, dt = 1 - st;
            (r = cr * st + r * dt), (g = cg * st + g * dt), (b = cb * st + b * dt);
          }
          if (col > 0 && base > 0) {
            alpha = base * col;
            const ac = alpha + da - alpha * da;
            if (ac > 0) {
              a = ac;
              const st = alpha / ac, dt = 1 - st, [, , l] = rgbToHsl(r, g, b), [or, og, ob] = hslToRgb(ph, ps, l);
              (r = or * st + r * dt), (g = og * st + g * dt), (b = ob * st + b * dt);
            }
          }
        }
        if (lock) a = da;
        // (inside a selection, by how much it is selected)
        d[i] = Math.round((r0 + (r - r0) * s) * 255);
        d[i + 1] = Math.round((g0 + (g - g0) * s) * 255);
        d[i + 2] = Math.round((b0 + (b - b0) * s) * 255);
        d[i + 3] = Math.round((da + (a - da) * s) * 255);
      }
    lx.putImageData(img, box.x0, box.y0);
    this.added = unite(this.added, box);
    return true;
  }

  /** The layer's colour around a place, as the original's surface reads it for smudging: an average weighted toward the middle (and by
   *  each pixel's alpha), with its alpha. */
  private mypaintColour(x: number, y: number, radius: number): [number, number, number, number] {
    radius = Math.max(1, radius);
    const x0 = Math.trunc(x - radius), y0 = Math.trunc(y - radius), n = Math.max(1, Math.trunc(2 * radius)), d = ctxOf(this.canvas).getImageData(x0, y0, n, n).data, r2 = 1 / (radius * radius);
    let sw = 0, ta = 0, tr = 0, tg = 0, tb = 0;
    for (let py = 0; py < n; py++)
      for (let px = 0; px < n; px++) {
        const X = x0 + px, Y = y0 + py;
        // (a pixel outside the circle weighs fully, as in the original)
        const rr = ((X - x) ** 2 + (Y - y) ** 2) * r2 <= 1 ? Math.max(((Y + 0.5 - y) ** 2 + (X + 0.5 - x) ** 2) * r2, 0) : 0, w = Math.round((1 - rr) * 255), i = (py * n + px) * 4, wa = (w * d[i + 3]!) / 255;
        sw += w;
        ta += wa;
        tr += wa * d[i]!;
        tg += wa * d[i + 1]!;
        tb += wa * d[i + 2]!;
      }
    if (sw <= 0 || ta <= 0) return [0, 0, 0, 0];
    return [tr / ta / 255, tg / ta / 255, tb / ta / 255, Math.max(0, Math.min(1, ta / sw))];
  }

  // ---- the bristle engine (the original's): the tip's picture made into hairs (each a pixel of it, its alpha the hair's length), each
  // drawn along its own way from where it was to where the brush puts it now, carrying ink that can run out
  private br: {
    hairs: Array<{ x: number; y: number; len: number; c: [number, number, number, number]; px: number; py: number; ink: number; n: number }>;
    count: number;
    oldPressure: number;
    gone: Float32Array;
  } | null = null;

  private bristleLay(points: readonly StrokePoint[]): void {
    const going = this.last !== null, from = going ? [this.last!, ...points] : points;
    this.last = points[points.length - 1]!;
    for (let i = 1; i < from.length; i++) {
      const a = from[i - 1]!, q = from[i]!;
      this.gone += Math.hypot(q[0] - a[0], q[1] - a[1]);
      this.bristleMove(a, q);
    }
  }

  private bristleMove(a: StrokePoint, q: StrokePoint): void {
    const b = this.style.brush, k = b.bristle ?? BRISTLE_DEFAULTS, rand = this.rand;
    const input = this.input({ x: q[0], y: q[1], p: q[2], angle: Math.atan2(q[1] - a[1], q[0] - a[0]), time: q[3] ?? 0, tiltX: q[4] ?? 0, tiltY: q[5] ?? 0, twist: q[6] ?? 0, tangential: q[7] ?? 0, distance: this.gone });
    const look = dabLook(b, input);
    this.lastScale = look.scale;
    let br = this.br;
    if (!br) {
      // (the hairs: the tip at the brush's size, each pixel with paint a hair at its place, a part of them by Density)
      const ds = this.shapeOf({ ...look, scale: 1, ratio: 1, rotation: 0 }, b, this.style.size), w = Math.ceil(ds.shape.hw * 2), h = Math.ceil(ds.shape.hh * 2);
      const [cr, cg, cb] = rgbOf(this.style.colour), hairs: NonNullable<typeof this.br>["hairs"] = [], cx = Math.trunc(w * 0.5), cy = Math.trunc(h * 0.5);
      for (let y = 0; y < h; y++)
        for (let x = 0; x < w; x++) {
          const al = ds.shape.at(x + 0.5 - w * 0.5, y + 0.5 - h * 0.5);
          if (al > 0 && (k.density >= 100 || rand() <= k.density * 0.01)) hairs.push({ x: x - cx, y: y - cy, len: al, c: [cr / 255, cg / 255, cb / 255, al], px: x - cx, py: y - cy, ink: 0, n: 0 });
        }
      const curve = parseCurve(k.curve) ?? [[0, 0], [1, 1]], n = Math.max(1, k.inkAmount), gone = new Float32Array(n);
      for (let j = 0; j < n; j++) gone[j] = curveAt(curve, n > 1 ? j / (n - 1) : 0);
      this.br = br = { hairs, count: 0, oldPressure: 1, gone };
      // (Soak ink: each hair takes the colour under it where the stroke begins)
      if (k.depletion && k.soak) {
        const px = [0, 0, 0, 0];
        for (const hr of hairs) {
          this.p.keptPixel(this.layer, Math.round(hr.x + a[0]), Math.round(hr.y + a[1]), px);
          hr.c = [px[0]! / 255, px[1]! / 255, px[2]! / 255, px[3]! / 255];
        }
      }
    }
    br.count++;
    const first = br.count === 1, dx = q[0] - a[0], dy = q[1] - a[1];
    let scale = look.scale * k.scale, mouse = 1;
    if (k.mousePressure) {
      const f = Math.max(0, 1 - Math.hypot(dx, dy) / 20), r = (4 * br.oldPressure + 0.02 + f) / 5;
      br.oldPressure = r;
      mouse = 1 - r;
      scale *= mouse;
    }
    const pressure = mouse * input.pressure * 2, threshold = 1 - input.pressure, angle = -(look.rotation * Math.PI) / 180, cos = Math.cos(angle), sin = Math.sin(angle);
    const shear = pressure * k.shear, gone = br.gone;
    // (each hair's way, then the box they cover, then the ink laid along them)
    const ways: Array<{ hr: (typeof br.hairs)[number]; pts: Array<[number, number]> }> = [];
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const hr of br.hairs) {
      const rx = (rand() * 2 - 1) * k.random, ry = (rand() * 2 - 1) * k.random;
      // (sheared, moved by chance, scaled, turned: the original's order)
      const sx = hr.x + shear * hr.y + rx, sy = hr.y + shear * hr.x + ry, mx = sx * scale, my = sy * scale, fx2 = cos * mx - sin * my, fy2 = sin * mx + cos * my;
      const fx1 = first || !k.connected ? fx2 : hr.px, fy1 = first || !k.connected ? fy2 : hr.py;
      hr.px = fx2;
      hr.py = fy2;
      if (k.threshold && hr.len < threshold) continue;
      const pts = hairWay(fx1 + a[0], fy1 + a[1], fx2 + q[0], fy2 + q[1]);
      if (k.antialias) pts.pop();
      if (!pts.length) continue;
      ways.push({ hr, pts });
      for (const [x, y] of pts) (x0 = Math.min(x0, x), y0 = Math.min(y0, y), x1 = Math.max(x1, x), y1 = Math.max(y1, y));
    }
    if (!ways.length) return;
    const box = clampBox({ x0: Math.floor(x0) - 1, y0: Math.floor(y0) - 1, x1: Math.ceil(x1) + 2, y1: Math.ceil(y1) + 2 }, this.p.width, this.p.height);
    if (!box) return;
    const bw = box.x1 - box.x0, bh = box.y1 - box.y0, dab = new Float32Array(bw * bh * 4);
    // (one pixel's ink, as the original's: laid over (Composite bristles), else kept where it is the stronger; alpha in 255ths)
    const plot = (x: number, y: number, c: readonly number[], a8: number, over: boolean, add = false): void => {
      x -= box.x0;
      y -= box.y0;
      if (x < 0 || y < 0 || x >= bw || y >= bh || (a8 <= 0 && !add)) return;
      const i = (y * bw + x) * 4, was = Math.round(dab[i + 3]! * 255);
      if (add) {
        const na = Math.min(255, a8 + was) / 255;
        (dab[i] = c[0]! * na), (dab[i + 1] = c[1]! * na), (dab[i + 2] = c[2]! * na), (dab[i + 3] = na);
      } else if (over) {
        const sa = a8 / 255, k1 = 1 - sa;
        (dab[i] = c[0]! * sa + dab[i]! * k1), (dab[i + 1] = c[1]! * sa + dab[i + 1]! * k1), (dab[i + 2] = c[2]! * sa + dab[i + 2]! * k1), (dab[i + 3] = sa + dab[i + 3]! * k1);
      } else if (was < a8) {
        const sa = a8 / 255;
        (dab[i] = c[0]! * sa), (dab[i + 1] = c[1]! * sa), (dab[i + 2] = c[2]! * sa), (dab[i + 3] = sa);
      }
    };
    const col = [0, 0, 0, 0];
    for (const { hr, pts } of ways) {
      col[0] = hr.c[0];
      col[1] = hr.c[1];
      col[2] = hr.c[2];
      col[3] = hr.c[3];
      for (const [px, py] of pts) {
        let dep = 0;
        if (k.depletion) {
          dep = gone[Math.min(hr.n, gone.length - 1)]!;
          const w = k.weights;
          if (k.saturation) {
            const s = w ? pressure * (k.pressureWeight / 100) + hr.len * (k.lengthWeight / 100) + hr.ink * (k.inkWeight / 100) + (1 - dep) * k.depletionWeight - 1 : pressure * hr.len * hr.ink * (1 - dep) - 1;
            hsvAdjust(col, 0, s, 0);
          }
          if (k.opacity) col[3] = Math.max(0, Math.min(1, w ? pressure * (k.pressureWeight / 100) + hr.len * (k.lengthWeight / 100) + hr.ink * (k.inkWeight / 100) + (1 - dep) * k.depletionWeight : hr.len * hr.ink));
        } else if (col[3]! > 0) col[3] = hr.len;
        const a8 = Math.round(col[3]! * 255);
        if (!k.antialias) plot(Math.round(px), Math.round(py), col, a8, k.compositing);
        else {
          const ix = Math.trunc(px), iy = Math.trunc(py), fx = Math.abs(px - ix), fy = Math.abs(py - iy);
          for (const [ox, oy, wgt] of [[0, 0, (1 - fx) * (1 - fy)], [1, 0, fx * (1 - fy)], [0, 1, (1 - fx) * fy], [1, 1, fx * fy]] as const) plot(ix + ox, iy + oy, col, Math.round(wgt * a8), k.compositing, !k.compositing);
        }
        hr.ink = 1 - dep;
        hr.n++;
      }
    }
    this.layDab(dab, box, look.opacity * this.style.opacity);
  }

  // ---- the clone engine (the original's): each dab lays, through the tip, the paint from elsewhere (as it was before the stroke), from
  // the source point moved with the brush or always from it, with Healing to match where it lands
  /** What it copies from: the layer's squares as kept, or a picture taken when the stroke began (every visible layer, or a layer that
   *  keeps no squares). */
  private clonePic: Canvas | null | undefined;

  private cloneRead(x0: number, y0: number, w: number, h: number): ImageData {
    const c = this.style.clone!, k = this.style.brush.clone ?? CLONE_DEFAULTS, src = this.p.find(c.layer)?.node ?? this.layer;
    if (this.clonePic === undefined) this.clonePic = k.fromAll ? this.p.composeOnly(() => true) : src.tiles ? null : this.p.layerPicture(src.id);
    if (this.clonePic) return ctxOf(this.clonePic).getImageData(x0, y0, w, h);
    const img = ctxOf(this.canvas).createImageData(w, h);
    this.p.keptBox(src, x0, y0, img);
    return img;
  }

  private cloneDab(x: number, y: number, ds: DabShape, look: DabLook, box: Box): void {
    const c = this.style.clone, k = this.style.brush.clone ?? CLONE_DEFAULTS;
    if (!c) return;
    // (how far the source is, in whole pixels: the offset kept when the stroke began, or from the source point to this dab)
    const sx = Math.round(k.moveSource ? c.offset[0] : x - c.at[0]), sy = Math.round(k.moveSource ? c.offset[1] : y - c.at[1]);
    const bw = box.x1 - box.x0, bh = box.y1 - box.y0, patch = this.cloneRead(box.x0 - sx, box.y0 - sy, bw, bh).data;
    if (k.healing) healPatch(patch, this.cloneRead(box.x0, box.y0, bw, bh).data, bw, bh);
    this.layDab(this.throughTip(patch, box, x, y, ds), box, look.opacity * this.style.opacity);
  }
  /**
   * The tip at (x, y) over the `w` × `h` pixels from (x0, y0), at each pixel's middle, a row after another: from its compiled loop when
   * it has one (the same values; valid until the next call), else from its own reading.
   */
  private tipBox(ds: DabShape, x0: number, y0: number, w: number, h: number, x: number, y: number): Float64Array {
    const cos = Math.cos(ds.angle), sin = Math.sin(ds.angle), fx = ds.flipX ? -1 : 1, fy = ds.flipY ? -1 : 1;
    const got = ds.shape.native ? nativeBox(ds.shape.native, x0, y0, w, h, 1, x, y, cos, sin, fx, fy) : null;
    if (got) return got;
    const out = new Float64Array(w * h);
    for (let yy = 0; yy < h; yy++)
      for (let xx = 0; xx < w; xx++) {
        const dx = x0 + xx + 0.5 - x, dy = y0 + yy + 0.5 - y;
        out[yy * w + xx] = ds.shape.at((dx * cos + dy * sin) * fx, (-dx * sin + dy * cos) * fy);
      }
    return out;
  }
  /** Pixels of a box seen through the tip at (x, y): premultiplied, ready for `layDab`. */
  private throughTip(patch: Uint8ClampedArray, box: Box, x: number, y: number, ds: DabShape): Float32Array {
    const bw = box.x1 - box.x0, bh = box.y1 - box.y0, dab = new Float32Array(bw * bh * 4), tip = this.tipBox(ds, box.x0, box.y0, bw, bh, x, y);
    for (let yy = 0; yy < bh; yy++)
      for (let xx = 0; xx < bw; xx++) {
        const i = (yy * bw + xx) * 4, m = tip[yy * bw + xx]!;
        if (m <= 0) continue;
        const a = (patch[i + 3]! / 255) * m;
        dab[i] = (patch[i]! / 255) * a;
        dab[i + 1] = (patch[i + 1]! / 255) * a;
        dab[i + 2] = (patch[i + 2]! / 255) * a;
        dab[i + 3] = a;
      }
    return dab;
  }

  // ---- the filter engine (the original's): each dab runs its filter on the layer as it was before the stroke (Smudge mode: over what
  // the dabs before it made), round the dab as far as the filter reads, and lays the result through the tip
  private flt: { before: Canvas; work: Canvas } | null = null;

  private filterDab(x: number, y: number, ds: DabShape, look: DabLook, box: Box): void {
    const f = this.style.brush.filter ?? FILTER_BRUSH_DEFAULTS;
    if (!filterRunner) return;
    const W = this.p.width, H = this.p.height;
    if (!this.flt) {
      const before = makeCanvas(W, H);
      ctxOf(before).drawImage(this.canvas, 0, 0);
      this.flt = { before, work: makeCanvas(W, H) };
    }
    const r = filterReach(f), need = r === Infinity ? { x0: 0, y0: 0, x1: W, y1: H } : clampBox({ x0: box.x0 - Math.ceil(r), y0: box.y0 - Math.ceil(r), x1: box.x1 + Math.ceil(r), y1: box.y1 + Math.ceil(r) }, W, H)!;
    const nw = need.x1 - need.x0, nh = need.y1 - need.y0, wx = ctxOf(this.flt.work);
    if (!f.smudge) wx.clearRect(need.x0, need.y0, nw, nh);
    wx.drawImage(this.flt.before, need.x0, need.y0, nw, nh, need.x0, need.y0, nw, nh);
    const out = filterRunner(this.flt.work, f, box);
    wx.putImageData(out, box.x0, box.y0);
    if (this.style.brush.blend !== "copy" || this.erase) return this.layDab(this.throughTip(out.data, box, x, y, ds), box, look.opacity * this.style.opacity);
    // (Copy, the engine's own default: the filtered pixels take the place of the layer's through the tip, its alpha too, so a blur thins
    // an edge as the original's does)
    const bw = box.x1 - box.x0, bh = box.y1 - box.y0, tip = this.throughTip(new Uint8ClampedArray(bw * bh * 4).fill(255), box, x, y, ds);
    const lx = ctxOf(this.canvas), img = lx.getImageData(box.x0, box.y0, bw, bh), d = img.data, o = out.data, sel = this.p.selectionAlpha();
    const k = Math.max(0, Math.min(1, look.opacity * this.style.opacity)), lock = this.layer.alphaLock;
    for (let yy = 0; yy < bh; yy++)
      for (let xx = 0; xx < bw; xx++) {
        const i = (yy * bw + xx) * 4;
        let m = tip[i + 3]! * k;
        if (sel) m *= sel[(box.y0 + yy) * W + box.x0 + xx]! / 255;
        if (m <= 0) continue;
        const da = d[i + 3]! / 255, sa = o[i + 3]! / 255, a = lock ? da : da + (sa - da) * m;
        if (a <= 0) {
          d[i + 3] = 0;
          continue;
        }
        for (let c = 0; c < 3; c++) d[i + c] = Math.round((d[i + c]! * da + (o[i + c]! * sa - d[i + c]! * da) * m) / a);
        d[i + 3] = Math.round(a * 255);
      }
    lx.putImageData(img, box.x0, box.y0);
    this.added = unite(this.added, box);
  }

  // ---- the shape engine (the original's): the pen's way, closed, is an outline filled with the colour; Speed throws its points ahead,
  // Smooth makes curves of them, Displace pushes the whole outline away from the pen. The layer under it is put back as it was before
  // the stroke each time it is filled again, so the fill is laid once.
  private sh: { pts: Array<readonly [number, number]>; spot: readonly [number, number]; smoothGone: number; speedK: number; speedPt: readonly [number, number]; box: Box | null } | null = null;

  private shapeLay(points: readonly StrokePoint[]): void {
    const k = this.style.brush.shape ?? SHAPE_DEFAULTS, going = this.last !== null, from = going ? [this.last!, ...points] : points;
    this.last = points[points.length - 1]!;
    for (let i = 1; i < from.length; i++) {
      const a = from[i - 1]!, q = from[i]!;
      this.gone += Math.hypot(q[0] - a[0], q[1] - a[1]);
      let s = this.sh;
      if (!s) {
        this.sh = s = { pts: [[a[0], a[1]], [q[0], q[1]]], spot: [a[0], a[1]], smoothGone: 0, speedK: 0, speedPt: [a[0], a[1]], box: null };
        continue;
      }
      let p2: readonly [number, number] = [q[0], q[1]];
      if (k.speed) {
        const dx = q[0] - a[0], dy = q[1] - a[1], len = Math.hypot(dx, dy);
        if (len >= 0.1) {
          s.speedK = 0.6 * s.speedK + 0.4 * (0.5 * len * k.speedValue * 0.01 * 35);
          s.speedPt = [0.6 * s.speedPt[0] + 0.4 * (a[0] + (dx * s.speedK) / len), 0.6 * s.speedPt[1] + 0.4 * (a[1] + (dy * s.speedK) / len)];
          p2 = s.speedPt;
        }
      }
      const length = Math.trunc(Math.abs(p2[0] - a[0]) + Math.abs(p2[1] - a[1]));
      if (k.smooth) {
        s.smoothGone += length;
        if (s.smoothGone > k.smoothValue) {
          // (a curve through the last kept point to halfway to here, in short pieces)
          const c = s.spot, e = [(c[0] + p2[0]) * 0.5, (c[1] + p2[1]) * 0.5] as const, st = s.pts[s.pts.length - 1]!;
          for (let j = 1; j <= 8; j++) {
            const t = j / 8, u = 1 - t;
            s.pts.push([u * u * st[0] + 2 * u * t * c[0] + t * t * e[0], u * u * st[1] + 2 * u * t * c[1] + t * t * e[1]]);
          }
          s.spot = p2;
          s.smoothGone = 0;
        }
      } else s.pts.push(p2);
      if (k.displace) {
        // (each point pushed away from where the outline ends, by the strength less the move, as the original's)
        const by = Math.trunc(k.displaceValue * 0.01 * 14 + 1 - length), end = s.pts[s.pts.length - 1]!;
        s.pts = s.pts.map((p) => {
          const dx = p[0] - end[0], dy = p[1] - end[1], l = Math.hypot(dx, dy);
          return l > 0.5 ? [p[0] + (dx * by) / l, p[1] + (dy * by) / l] : p;
        });
        if (s.pts.length % 16 === 0) s.pts = simplifyOutline(s.pts);
      }
    }
    // (filled when it is shown, once a frame, while the view paces the stroke: each fill puts back the layer under the outline and lays it
    // again, so only the last one is seen; filled at every point, its cost grew with the outline until the pen was far ahead)
    if (this.holdShow && !this.hands) this.shapeDue = true;
    else this.shapeFill();
  }
  /** The shape engine's outline changed since it was last filled (see `present`). */
  private shapeDue = false;

  private shapeFill(): void {
    const s = this.sh, k = this.style.brush.shape ?? SHAPE_DEFAULTS;
    if (!s || s.pts.length < 3) return;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const [x, y] of s.pts) (x0 = Math.min(x0, x), y0 = Math.min(y0, y), x1 = Math.max(x1, x), y1 = Math.max(y1, y));
    const now = { x0: Math.floor(x0) - 1, y0: Math.floor(y0) - 1, x1: Math.ceil(x1) + 1, y1: Math.ceil(y1) + 1 };
    const box = clampBox(s.box ? unite(s.box, now) : now, this.p.width, this.p.height);
    s.box = now;
    if (!box) return;
    const bw = box.x1 - box.x0, bh = box.y1 - box.y0, lx = ctxOf(this.canvas), was = lx.createImageData(bw, bh);
    this.p.keptBox(this.layer, box.x0, box.y0, was);
    lx.putImageData(was, box.x0, box.y0);
    const cov = new Float32Array(bw * bh), dab = new Float32Array(bw * bh * 4), [r, g, b] = rgbOf(this.style.colour);
    fillOutline(cov, bw, bh, box.x0, box.y0, s.pts, k.winding, k.hardEdge);
    for (let i = 0; i < cov.length; i++) {
      const a = Math.min(1, cov[i]!);
      dab[i * 4] = (r / 255) * a;
      dab[i * 4 + 1] = (g / 255) * a;
      dab[i * 4 + 2] = (b / 255) * a;
      dab[i * 4 + 3] = a;
    }
    this.layDab(dab, box, this.style.opacity);
  }

  // ---- the deform engine (the original's): each dab takes the paint inside its ellipse from elsewhere, grown, shrunk, swirled, moved,
  // seen through a lens or jittered, and lays it back
  /** Where the last dab was (Move pushes the paint by the way the pen went). */
  private dfPrev: readonly [number, number] | null = null;

  private deformDab(d: Dab): void {
    const b = this.style.brush, k = b.deform ?? DEFORM_DEFAULTS, input = this.input(d), look = dabLook(b, input), rand = this.rand, D = this.style.size;
    if (b.airbrush) this.airInterval = airbrushInterval(b, input);
    this.lastScale = look.scale;
    let px = d.x, py = d.y;
    if (k.jitter) {
      px += (D * rand() - D * 0.5) * k.jitterAmount;
      py += (D * rand() - D * 0.5) * k.jitterAmount;
    }
    // (its rotation option added to its angle in degrees, as the original adds them)
    const rot = look.rotation + k.rotation, scale = look.scale * k.scale, fW = D * scale, fH = D * k.aspect * scale, iw = Math.trunc(fW), ih = Math.trunc(fH);
    if (iw < 1 || ih < 1) return;
    const rr = (rot * Math.PI) / 180, fc = Math.cos(rr), fs = Math.sin(rr);
    const W = Math.round(Math.abs(iw * fc) + Math.abs(ih * fs)), H = Math.round(Math.abs(iw * fs) + Math.abs(ih * fc));
    const ox = px - W / 2, oy = py - H / 2, dx0 = Math.floor(ox), dy0 = Math.floor(oy), cx = W * 0.5 + (ox - dx0), cy = H * 0.5 + (oy - dy0);
    // (the action's setting at this dab: Move begins with the first dab and pushes by the pen's way since the last, turned with the brush)
    const mode = k.mode, a = k.amount;
    let mx = 0, my = 0;
    if (mode === 5) {
      const prev = this.dfPrev;
      this.dfPrev = [d.x, d.y];
      if (!prev) return;
      const ux = d.x - prev[0], uy = d.y - prev[1];
      mx = ux * fc - uy * fs;
      my = ux * fs + uy * fc;
    }
    const grow = mode === 1 || mode === 2 ? 1 + (mode === 1 ? 1 : -1) * a : 0, swirl = mode === 3 || mode === 4 ? 360 * a * 0.5 * (mode === 3 ? 1 : -1) * (Math.PI / 180) : 0;
    const lensR = D * 0.5, lensOut = mode === 7;
    const box = clampBox({ x0: dx0, y0: dy0, x1: dx0 + W, y1: dy0 + H }, this.p.width, this.p.height);
    if (!box) return;
    const bw = box.x1 - box.x0, bh = box.y1 - box.y0, dab = new Float32Array(bw * bh * 4);
    // (the paint read from the layer as it is now, a box around the dab at once, or as it was before the stroke)
    const reach = Math.ceil(D) + 2, rx0 = Math.max(0, box.x0 - reach), ry0 = Math.max(0, box.y0 - reach), rx1 = Math.min(this.p.width, box.x1 + reach), ry1 = Math.min(this.p.height, box.y1 + reach);
    const lx = ctxOf(this.canvas), near = k.useOldData ? null : lx.getImageData(rx0, ry0, rx1 - rx0, ry1 - ry0).data, rw = rx1 - rx0, one = [0, 0, 0, 0];
    const read = (x: number, y: number, out: number[]): void => {
      if (k.useOldData) return this.p.keptPixel(this.layer, x, y, out);
      if (x < 0 || y < 0 || x >= this.p.width || y >= this.p.height) return void out.fill(0);
      if (x >= rx0 && y >= ry0 && x < rx1 && y < ry1) {
        const i = ((y - ry0) * rw + (x - rx0)) * 4;
        for (let c = 0; c < 4; c++) out[c] = near![i + c]!;
        return;
      }
      const t = lx.getImageData(x, y, 1, 1).data;
      for (let c = 0; c < 4; c++) out[c] = t[c]!;
    };
    const px4 = [0, 0, 0, 0], acc = [0, 0, 0, 0];
    for (let y = 0; y < H; y++)
      for (let x = 0; x < W; x++) {
        const gx = dx0 + x, gy = dy0 + y;
        if (gx < box.x0 || gy < box.y0 || gx >= box.x1 || gy >= box.y1) continue;
        const u0 = x - cx, v0 = y - cy;
        let u = u0 * fc - v0 * fs, v = u0 * fs + v0 * fc;
        const dist = ((u * 2) / fW) ** 2 + ((v * 2) / fH) ** 2;
        if (dist > 1) continue;
        if (k.density !== 1 && k.density < rand()) continue;
        if (grow) {
          const f = (grow >= 0 ? 1 : -1) * (Math.abs((1 - dist) * grow) + dist);
          u /= f;
          v /= f;
        } else if (swirl) {
          const t = -swirl * (1 - dist), c = Math.cos(t), s = Math.sin(t);
          [u, v] = [c * u - s * v, s * u + c * v];
        } else if (mode === 5) {
          u -= mx * a * (1 - dist);
          v -= my * a * (1 - dist);
        } else if (mode === 6 || mode === 7) {
          const nx = u / lensR, ny = v / lensR, r2 = nx * nx + ny * ny, f = 1 + a * r2;
          u = lensR * (lensOut ? nx * f : nx / f);
          v = lensR * (lensOut ? ny * f : ny / f);
        } else if (mode === 8) {
          u += a * (rand() * 2 - 1);
          v += a * (rand() * 2 - 1);
        }
        // (turned back, from the pen's own point)
        let sx = u * fc + v * fs + d.x, sy = -u * fs + v * fc + d.y;
        if (!k.bilinear) {
          sx = Math.round(sx);
          sy = Math.round(sy);
          read(sx, sy, px4);
        } else {
          // (between the four pixels around it, their colours weighed by their alpha)
          const ix = Math.floor(sx - 0.5), iy = Math.floor(sy - 0.5), fx = sx - 0.5 - ix, fy = sy - 0.5 - iy;
          acc.fill(0);
          for (const [ax, ay, w] of [[0, 0, (1 - fx) * (1 - fy)], [1, 0, fx * (1 - fy)], [0, 1, (1 - fx) * fy], [1, 1, fx * fy]] as const) {
            read(ix + ax, iy + ay, one);
            const al = (one[3]! / 255) * w;
            acc[0]! += one[0]! * al;
            acc[1]! += one[1]! * al;
            acc[2]! += one[2]! * al;
            acc[3]! += al;
          }
          const al = acc[3]!;
          px4[0] = al > 0 ? acc[0]! / al : 0;
          px4[1] = al > 0 ? acc[1]! / al : 0;
          px4[2] = al > 0 ? acc[2]! / al : 0;
          px4[3] = al * 255;
        }
        const i = ((gy - box.y0) * bw + (gx - box.x0)) * 4, al = px4[3]! / 255;
        dab[i] = (px4[0]! / 255) * al;
        dab[i + 1] = (px4[1]! / 255) * al;
        dab[i + 2] = (px4[2]! / 255) * al;
        dab[i + 3] = al;
      }
    this.layDab(dab, box, look.opacity * this.style.opacity);
  }

  // ---- the hatching engine (the original's): parallel lines fixed to the canvas (through its origin), crossed as asked, cut to the tip
  private hatchDab(x: number, y: number, ds: DabShape, look: DabLook, input: DabInput, box: Box): void {
    const b = this.style.brush, h = b.hatching ?? HATCHING_DEFAULTS, o = b.options;
    // (an option that is off reads one half, as the original's)
    const at = (op: BrushOption | undefined, key: string): number => (op ? sizeLike(op, input, key) : 0.5);
    const angleV = at(o.hatchAngle, "hatchAngle"), crossV = at(o.crosshatching, "crosshatching"), sepV = at(o.separation, "separation"), thickV = at(o.thickness, "thickness");
    const bw = box.x1 - box.x0, bh = box.y1 - box.y0, dab = new Float32Array(bw * bh * 4), ox = box.x0, oy = box.y0;
    const [cr, cg, cb] = rgbOf(this.style.colour), ink = [cr / 255, cg / 255, cb / 255] as const;
    if (h.background) {
      // (the background colour over the dab but its last row and column, as the original fills it)
      const [br, bg, bb] = rgbOf(this.style.second ?? "#ffffff"), c = [br / 255, bg / 255, bb / 255] as const;
      for (let yy = 0; yy < bh - 1; yy++) for (let xx = 0; xx < bw - 1; xx++) dabPlot(dab, bw, bh, xx, yy, c, 1, true);
    }
    // (lines measured in the full painting's pixels: a preview on a smaller copy draws them as much thinner and closer)
    const px = this.style.scale ?? 1, thickness = Math.max(1, Math.round(h.thickness * thickV)) * px;
    const separation = (o.separation ? hatchSeparation(sepV, h.separation, h.intervals) : h.separation) * px;
    const hatch = (angle: number): void => hatchLines(dab, bw, bh, ox, oy, angle, separation, thickness, h, ink);
    const spin = (s: number): number => {
      const t = h.angle + s, f = t < 0 ? -1 : 1, a = Math.abs(t % 180);
      return a <= 90 ? f * a : f * -(180 - a);
    };
    const style = h.crosshatching;
    if (o.crosshatching) {
      if (style === 1 && crossV > 0.5) hatch(spin(90));
      else if (style === 2) {
        if (crossV > 0.33) hatch(spin(-45));
        if (crossV > 0.67) hatch(spin(45));
      } else if (style === 3) {
        if (crossV > 0.33) hatch(spin(45));
        if (crossV > 0.67) hatch(spin(-45));
      } else if (style === 4) hatch(spin(crossV * 360));
    } else if (style === 1) hatch(spin(90));
    else if (style === 2 || style === 3) {
      hatch(spin(style === 2 ? -45 : 45));
      hatch(spin(style === 2 ? 45 : -45));
    } else if (style === 4) hatch(spin(-10));
    if (o.hatchAngle) hatch(spin(angleV * 360 + h.angle));
    if (style !== 4 && !o.hatchAngle) hatch(h.angle);
    // (cut to the brush tip, as the original's dab through its mask)
    const tip = this.tipBox(ds, ox, oy, bw, bh, x, y);
    for (let yy = 0; yy < bh; yy++)
      for (let xx = 0; xx < bw; xx++) {
        const m = tip[yy * bw + xx]!, i = (yy * bw + xx) * 4;
        if (m >= 1) continue;
        dab[i] = dab[i]! * m;
        dab[i + 1] = dab[i + 1]! * m;
        dab[i + 2] = dab[i + 2]! * m;
        dab[i + 3] = dab[i + 3]! * m;
      }
    this.layDab(dab, box, look.opacity * this.style.opacity);
  }

  // ---- the particle engine (the original's): particles pulled toward the pen by springs, slowed by its gravity, each step leaving a
  // faint anti-aliased point
  /** Each particle's place, its speed (begun at its place, as the original's) and pull; when they last drew (ms of the stroke). */
  private pt: { pos: Float64Array; next: Float64Array; acc: Float64Array; t: number } | null = null;

  private particleLay(points: readonly StrokePoint[]): void {
    const going = this.last !== null, b = this.style.brush;
    const from = going ? [this.last!, ...points] : points;
    this.last = points[points.length - 1]!;
    // (the first point draws once, where the particles start; an airbrush draws while the pen rests, at its rate)
    if (!going) this.particleMove(from[0]!, from[0]!);
    for (let i = 1; i < from.length; i++) {
      const a = from[i - 1]!, q = from[i]!;
      this.gone += Math.hypot(q[0] - a[0], q[1] - a[1]);
      if (q[0] !== a[0] || q[1] !== a[1]) this.particleMove(a, q);
      else if (b.airbrush) {
        const input = this.input({ x: q[0], y: q[1], p: q[2], angle: 0, time: q[3] ?? 0, tiltX: q[4] ?? 0, tiltY: q[5] ?? 0, twist: q[6] ?? 0, tangential: q[7] ?? 0, distance: this.gone });
        if ((q[3] ?? 0) - (this.pt?.t ?? 0) >= airbrushInterval(b, input)) this.particleMove(q, q);
      }
    }
  }

  private particleMove(a: StrokePoint, q: StrokePoint): void {
    const k = this.style.brush.particle ?? PARTICLE_DEFAULTS, n = k.count, W = this.p.width, H = this.p.height;
    let s = this.pt;
    if (!s) {
      s = this.pt = { pos: new Float64Array(n * 2), next: new Float64Array(n * 2), acc: new Float64Array(n), t: 0 };
      for (let j = 0; j < n; j++) {
        s.pos[2 * j] = s.next[2 * j] = a[0];
        s.pos[2 * j + 1] = s.next[2 * j + 1] = a[1];
        s.acc[j] = (j + k.iterations) * 0.5;
      }
    }
    s.t = q[3] ?? 0;
    // (an unstable setting, a negative pull or gravity, keeps to the picture, as the original's)
    const bounded = k.scaleX < 0 || k.scaleY < 0 || k.gravity < 0, TIME = 0.00003, hits: number[] = [];
    for (let i = 0; i < k.iterations; i++)
      for (let j = 0; j < n; j++) {
        const x = 2 * j, y = x + 1;
        s.next[x] = (s.next[x]! + (q[0] - s.pos[x]!) * k.scaleX * s.acc[j]!) * k.gravity;
        s.next[y] = (s.next[y]! + (q[1] - s.pos[y]!) * k.scaleY * s.acc[j]!) * k.gravity;
        s.pos[x] = s.pos[x]! + s.next[x]! * TIME;
        s.pos[y] = s.pos[y]! + s.next[y]! * TIME;
        const px = s.pos[x]!, py = s.pos[y]!;
        if (!Number.isFinite(px) || !Number.isFinite(py) || Math.abs(px) > 2147483600 || Math.abs(py) > 2147483600) continue;
        if (bounded && (Math.round(px) < 0 || Math.round(py) < 0 || Math.round(px) >= W || Math.round(py) >= H)) continue;
        hits.push(px, py);
      }
    if (!hits.length) return;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (let i = 0; i < hits.length; i += 2) {
      x0 = Math.min(x0, hits[i]!);
      x1 = Math.max(x1, hits[i]!);
      y0 = Math.min(y0, hits[i + 1]!);
      y1 = Math.max(y1, hits[i + 1]!);
    }
    const box = clampBox({ x0: Math.floor(x0), y0: Math.floor(y0), x1: Math.floor(x1) + 2, y1: Math.floor(y1) + 2 }, W, H);
    if (!box) return;
    // (each point shared between four pixels, its share added to their alpha in whole steps, as the original's)
    const bw = box.x1 - box.x0, bh = box.y1 - box.y0, alpha = new Uint16Array(bw * bh), w = 255 * k.weight;
    const add = (x: number, y: number, v: number): void => {
      if (x >= 0 && y >= 0 && x < bw && y < bh) alpha[y * bw + x] = Math.min(255, alpha[y * bw + x]! + Math.round(v * w));
    };
    for (let i = 0; i < hits.length; i += 2) {
      const ix = Math.floor(hits[i]!), iy = Math.floor(hits[i + 1]!), fx = hits[i]! - ix, fy = hits[i + 1]! - iy, lx = ix - box.x0, ly = iy - box.y0;
      add(lx, ly, (1 - fx) * (1 - fy));
      add(lx + 1, ly, fx * (1 - fy));
      add(lx, ly + 1, (1 - fx) * fy);
      add(lx + 1, ly + 1, fx * fy);
    }
    const [cr, cg, cb] = rgbOf(this.style.colour), dab = new Float32Array(bw * bh * 4);
    for (let i = 0; i < alpha.length; i++) {
      const v = alpha[i]! / 255;
      dab[4 * i] = (cr / 255) * v;
      dab[4 * i + 1] = (cg / 255) * v;
      dab[4 * i + 2] = (cb / 255) * v;
      dab[4 * i + 3] = v;
    }
    // (no opacity option of its own: the stroke's opacity alone, as the original's)
    this.layDab(dab, box, this.style.opacity);
  }

  // ---- the curve engine (the original's): each move of the pen draws, if asked, a line along it, and a curve through the pen's last points
  private cv: Array<readonly [number, number]> | null = null;

  private curveLay(points: readonly StrokePoint[]): void {
    const going = this.last !== null;
    const from = going ? [this.last!, ...points] : points;
    this.last = points[points.length - 1]!;
    // (the first point alone draws nothing, as the original's)
    for (let i = 1; i < from.length; i++) {
      const a = from[i - 1]!, q = from[i]!;
      this.gone += Math.hypot(q[0] - a[0], q[1] - a[1]);
      this.curveMove(a, q);
    }
  }

  private curveMove(a: StrokePoint, q: StrokePoint): void {
    const b = this.style.brush, c = b.curve ?? CURVE_DEFAULTS;
    const input = this.input({ x: q[0], y: q[1], p: q[2], angle: Math.atan2(q[1] - a[1], q[0] - a[0]), time: q[3] ?? 0, tiltX: q[4] ?? 0, tiltY: q[5] ?? 0, twist: q[6] ?? 0, tangential: q[7] ?? 0, distance: this.gone });
    const look = dabLook(b, input), cl = curveLook(b, input), pts = (this.cv ??= []);
    pts.push([q[0], q[1]]);
    while (pts.length > c.history) pts.shift();
    const width = Math.max(0.9, cl.lineWidth * c.lineWidth) * (this.style.scale ?? 1), segs: Array<[number, number, number, number, number]> = [];
    if (c.makeConnection) segs.push([a[0], a[1], q[0], q[1], 1]);
    if (pts.length >= c.history) {
      // (from the first point to the last: a quadratic through the middle one with Smoothing, else a cubic through the thirds)
      const n = c.history, p0 = pts[0]!, p3 = pts[n - 1]!, step = Math.floor(n / 3);
      const ctl = c.smoothing ? [pts[Math.floor(n / 2)]!] : [pts[step]!, pts[step + step]!];
      const at = (t: number): readonly [number, number] => {
        const u = 1 - t;
        if (ctl.length === 1) return [u * u * p0[0] + 2 * u * t * ctl[0]![0] + t * t * p3[0], u * u * p0[1] + 2 * u * t * ctl[0]![1] + t * t * p3[1]];
        const [c1, c2] = ctl as [readonly [number, number], readonly [number, number]];
        return [u * u * u * p0[0] + 3 * u * u * t * c1[0] + 3 * u * t * t * c2[0] + t * t * t * p3[0], u * u * u * p0[1] + 3 * u * u * t * c1[1] + 3 * u * t * t * c2[1] + t * t * t * p3[1]];
      };
      const hull = [p0, ...ctl, p3].reduce((s, p, i, all) => (i ? s + Math.hypot(p[0] - all[i - 1]![0], p[1] - all[i - 1]![1]) : 0), 0);
      // shortcut: the curve is drawn as short lines, each laid over the last, so their joins are a little darker below full curves opacity
      const steps = Math.max(4, Math.ceil(hull / 2)), o = Math.max(0, Math.min(1, cl.opacity * c.opacity));
      let prev = at(0);
      for (let i = 1; i <= steps; i++) {
        const next = at(i / steps);
        segs.push([prev[0], prev[1], next[0], next[1], o]);
        prev = next;
      }
    }
    if (!segs.length) return;
    const pad = Math.ceil(width / 2) + 2;
    const box = clampBox({
      x0: Math.floor(Math.min(...segs.map((s) => Math.min(s[0], s[2]))) - pad), y0: Math.floor(Math.min(...segs.map((s) => Math.min(s[1], s[3]))) - pad),
      x1: Math.ceil(Math.max(...segs.map((s) => Math.max(s[0], s[2]))) + pad), y1: Math.ceil(Math.max(...segs.map((s) => Math.max(s[1], s[3]))) + pad),
    }, this.p.width, this.p.height);
    if (!box) return;
    const bw = box.x1 - box.x0, bh = box.y1 - box.y0, dab = new Float32Array(bw * bh * 4), [cr, cg, cb] = rgbOf(this.style.colour), ink = [cr / 255, cg / 255, cb / 255] as const;
    // (smoothed, as the original's painter draws its paths)
    for (const s of segs) if (s[4] > 0) sketchLine(dab, bw, bh, s[0] - box.x0, s[1] - box.y0, s[2] - box.x0, s[3] - box.y0, width, true, ink, s[4]);
    this.layDab(dab, box, look.opacity * this.style.opacity);
  }

  // ---- the spray engine (the original's): each dab scatters particles over the spray area, by its two distributions
  private sprayD: ReturnType<typeof sprayDists> | null = null;

  /** The spray area's diameter: the stroke's size (a spray brush's size is its area, as the original's size slider). */
  private sprayDiameter(): number {
    return this.style.size;
  }

  /** As the original's: a part of the radius, never under a pixel. */
  private sprayStep(): number {
    const k = this.style.brush.spray ?? SPRAY_DEFAULTS, r = this.sprayDiameter() * 0.5, px = this.style.scale ?? 1;
    return Math.max(0.5 * px, r > px ? r * k.spacing : px);
  }

  private sprayDab(d: Dab): void {
    const b = this.style.brush, k = b.spray ?? SPRAY_DEFAULTS, input = this.input(d), look = dabLook(b, input);
    if (b.airbrush) this.airInterval = airbrushInterval(b, input);
    this.lastScale = look.scale;
    const dists = (this.sprayD ??= sprayDists(k));
    if (!dists.angular || !dists.radial) return;
    const rand = this.rand, r = this.sprayDiameter() * 0.5 * look.scale;
    let x = d.x, y = d.y;
    if (k.jitter) {
      x += (2 * r * rand() - r) * k.jitterAmount;
      y += (2 * r * rand() - r) * k.jitterAmount;
    }
    const count = Math.trunc(k.useDensity ? k.coverage * Math.PI * r * r : k.count);
    const sh = k.shape, ew = sh.proportional ? Math.round((sh.w * this.style.size * k.scale) / 100) : sh.w, eh = sh.proportional ? Math.round((sh.h * this.style.size * k.scale) / 100) : sh.h;
    const tipSize = sh.enabled ? 0 : k.tip;
    const reach = r * Math.max(1, k.aspect) * Math.max(1, k.scale) + Math.max(ew, eh, tipSize) + 3;
    const box = clampBox({ x0: Math.floor(x - reach), y0: Math.floor(y - reach), x1: Math.ceil(x + reach), y1: Math.ceil(y + reach) }, this.p.width, this.p.height);
    if (!box) return;
    const bw = box.x1 - box.x0, bh = box.y1 - box.y0, dab = new Float32Array(bw * bh * 4), ox = box.x0, oy = box.y0;
    const [fr, fg, fb] = rgbOf(this.style.colour), [br, bgg, bb] = rgbOf(this.style.second ?? "#ffffff"), bg = [br / 255, bgg / 255, bb / 255] as const;
    if (k.colour.fillBackground) dabFill(dab, bw, bh, "ellipse", x - ox, y - oy, r, r, 0, bg, 1);
    // (the area turned by the rotation option against its own angle, and scaled)
    const turn = -look.rotation + (k.rotation * Math.PI) / 180, cos = Math.cos(turn) * k.scale, sin = Math.sin(turn) * k.scale;
    const under = k.colour.sample ? ctxOf(this.canvas).getImageData(box.x0, box.y0, bw, bh).data : null;
    const lerp = (a: number, c: number, t: number): number => a + (c - a) * t, dy = k.dyn;
    const fresh = (): Ink => ({ rgb: [fr / 255, fg / 255, fb / 255], a: 1, paint: 1 });
    let ink = fresh(), colour = true;
    for (let i = 0; i < count; i++) {
      const angle = dists.angular(rand) * Math.PI * 2, length = dists.radial(rand);
      let rotZ = 0, particleScale = 1;
      if (dy.enabled) {
        if (dy.fixedRotation) rotZ = (dy.fixedAngle * Math.PI) / 180;
        if (dy.randomRotation) rotZ = lerp(rotZ, Math.PI * 2 * rand(), dy.randomWeight);
        if (dy.followCursor) rotZ = lerp(rotZ, angle, dy.followCursorWeight);
        if (dy.followAngle) rotZ = lerp(rotZ, d.angle, dy.followAngleWeight);
        if (dy.randomSize) particleScale = rand();
      }
      const ux = r * Math.cos(angle) * length, uy = r * Math.sin(angle) * length * k.aspect;
      const px = x + ux * cos - uy * sin - ox, py = y + ux * sin + uy * cos - oy;
      if (colour) {
        tintInk(k.colour, ink, bg, d.p, rand, under && pixelAt(under, bw, bh, px, py));
        if (!k.colour.perParticle) colour = false;
      }
      const c = ink.rgb, inkA = ink.a, jw = Math.max(1, ew * particleScale), jh = Math.max(1, eh * particleScale), a = ink.a * ink.paint;
      if (!sh.enabled) {
        // (no spray shape: the brush tip stamped, at its own size times the particle's, turned by it)
        const ds = this.shapeOf({ ...look, scale: 1, ratio: 1, rotation: -rotZ }, b, k.tip * particleScale);
        const hr = Math.hypot(ds.shape.hw, ds.shape.hh) + 1, tc = Math.cos(ds.angle), ts = Math.sin(ds.angle), fx = ds.flipX ? -1 : 1, fy = ds.flipY ? -1 : 1;
        for (let yy = Math.max(0, Math.floor(py - hr)); yy <= Math.min(bh - 1, Math.ceil(py + hr)); yy++)
          for (let xx = Math.max(0, Math.floor(px - hr)); xx <= Math.min(bw - 1, Math.ceil(px + hr)); xx++) {
            const dx = xx + 0.5 - px, dy2 = yy + 0.5 - py, v = ds.shape.at((dx * tc + dy2 * ts) * fx, (-dx * ts + dy2 * tc) * fy);
            if (v > 0) dabPlot(dab, bw, bh, xx, yy, c, a * v);
          }
      } else if (sh.kind === 1) dabFill(dab, bw, bh, "rect", px, py, Math.round(jw), Math.round(jh), rotZ, c, a);
      else if (sh.kind === 2) {
        // (an anti-aliased pixel: four pixels put in place, each its share of the point)
        const ix = Math.trunc(px), iy = Math.trunc(py), fx = px - ix, fy = py - iy;
        dabPlot(dab, bw, bh, ix, iy, c, (1 - fx) * (1 - fy), true);
        dabPlot(dab, bw, bh, ix + 1, iy, c, fx * (1 - fy), true);
        dabPlot(dab, bw, bh, ix, iy + 1, c, (1 - fx) * fy, true);
        dabPlot(dab, bw, bh, ix + 1, iy + 1, c, fx * fy, true);
      } else if (sh.kind === 3) dabPlot(dab, bw, bh, Math.round(px), Math.round(py), c, inkA, true);
      // (an ellipse, and in place of a picture this app does not read)
      else if (ew === eh) dabFill(dab, bw, bh, "ellipse", px, py, jw * 0.5, jw * 0.5, 0, c, a);
      else dabFill(dab, bw, bh, "ellipse", px, py, jw * 0.5, jh * 0.5, rotZ, c, a);
      if (k.colour.perParticle) ink = fresh();
    }
    this.layDab(dab, box, look.opacity * this.style.opacity);
  }

  // ---- the grid engine (the original's): each dab fills the cells of a grid fixed to the canvas, around the pen, with a shape each
  private gridDab(d: Dab): void {
    const b = this.style.brush, g = b.grid ?? GRID_BRUSH_DEFAULTS, rand = this.rand, s = g.scale;
    const gridW = this.style.size * s, cellW = g.width * s, cellH = g.height * s;
    // (as the original: a whole number of divisions, by the pressure if asked, scaled, at least one)
    let divide = g.pressureDivision ? Math.trunc(g.division * d.p) : g.division;
    divide = Math.max(1, Math.round(s * divide));
    let x0 = d.x - gridW / 2 + cellW / 2 - g.hOffset, y0 = d.y - gridW / 2 + cellH / 2 - g.vOffset;
    x0 = x0 - (x0 % cellW) + g.hOffset;
    y0 = y0 - (y0 % cellH) + g.vOffset;
    const xStep = cellW / divide, yStep = cellH / divide;
    const box = clampBox({ x0: Math.floor(x0) - 7, y0: Math.floor(y0) - 7, x1: Math.ceil(x0 + gridW + xStep) + 7, y1: Math.ceil(y0 + gridW + yStep) + 7 }, this.p.width, this.p.height);
    if (!box) return;
    const bw = box.x1 - box.x0, bh = box.y1 - box.y0, dab = new Float32Array(bw * bh * 4), ox = box.x0, oy = box.y0;
    let vb = g.vBorder, hb = g.hBorder;
    if (g.randomBorder) {
      if (vb === hb) vb = hb = vb * rand();
      else {
        vb *= rand();
        hb *= rand();
      }
    }
    const [fr, fg, fb] = rgbOf(this.style.colour), [br, bgg, bb] = rgbOf(this.style.second ?? "#ffffff"), bg = [br / 255, bgg / 255, bb / 255] as const;
    const fresh = (): Ink => ({ rgb: [fr / 255, fg / 255, fb / 255], a: 1, paint: 1 });
    // (the background fills the cell the grid starts from, as the original's)
    if (g.colour.fillBackground)
      for (let y = Math.floor(y0); y < Math.ceil(y0 + cellH); y++) for (let x = Math.floor(x0); x < Math.ceil(x0 + cellW); x++) dabPlot(dab, bw, bh, x - ox, y - oy, bg, 1, true);
    const under = g.colour.sample ? ctxOf(this.canvas).getImageData(box.x0, box.y0, bw, bh).data : null;
    let ink = fresh(), colour = true;
    for (let y = 0; y < gridW / yStep; y++)
      for (let x = 0; x < gridW / xStep; x++) {
        let l = x0 + x * xStep + vb, t = y0 + y * yStep + hb, r = x0 + (x + 1) * xStep - vb, bt = y0 + (y + 1) * yStep - hb;
        if (l > r) [l, r] = [r, l];
        if (t > bt) [t, bt] = [bt, t];
        if (colour) {
          tintInk(g.colour, ink, bg, d.p, rand, under && pixelAt(under, bw, bh, (l + r) / 2 - ox, (t + bt) / 2 - oy));
          if (!g.colour.perParticle) colour = false;
        }
        const c = ink.rgb, a = ink.a * ink.paint;
        if (g.shape === 0) dabFill(dab, bw, bh, "ellipse", (l + r) / 2 - ox, (t + bt) / 2 - oy, (r - l) / 2, (bt - t) / 2, 0, c, a);
        else if (g.shape === 1) {
          // (a rectangle put in place at whole pixels, as the original's fill)
          const fx = Math.trunc(l), fy = Math.trunc(t);
          for (let yy = fy; yy < fy + Math.trunc(bt - t); yy++) for (let xx = fx; xx < fx + Math.trunc(r - l); xx++) dabPlot(dab, bw, bh, xx - ox, yy - oy, c, ink.a, true);
        } else if (g.shape === 2) sketchLine(dab, bw, bh, r - ox, t - oy, l - ox, bt - oy, 1, false, c, a);
        else if (g.shape === 3) sketchLine(dab, bw, bh, r - ox, t - oy, l - ox, bt - oy, 1, true, c, a);
        else {
          // shortcut: the original's line widening from 1 to 10 px is drawn as ten pieces of growing width
          for (let i = 0; i < 10; i++) {
            const u0 = i / 10, u1 = (i + 1) / 10;
            sketchLine(dab, bw, bh, r + (l - r) * u0 - ox, t + (bt - t) * u0 - oy, r + (l - r) * u1 - ox, t + (bt - t) * u1 - oy, 1 + 9 * (u0 + u1) / 2, true, c, a);
          }
        }
        if (g.colour.perParticle) ink = fresh();
      }
    // (the grid has no opacity option of its own: the stroke's opacity alone, as the original's)
    this.layDab(dab, box, this.style.opacity);
  }

  /** A paint dab, its coverage added up exactly (`Coverage`). */
  private paint(x: number, y: number, ds: DabShape, look: DabLook): Generator<void, boolean, void> {
    const b = this.style.brush, cov = (this.cover ??= new Coverage(this.p.width, this.p.height));
    const tip = b.tip.type === "auto" ? b.tip : null;
    // (washing: the stroke's opacity is laid with it at the end; building up: each dab carries it)
    // (a masked brush always washes, as the original's)
    const wash = b.wash || !!this.masking, cap = wash ? look.opacity : look.opacity * this.style.opacity;
    this.average = this.average < cap ? cap : 0.1 * cap + 0.9 * this.average;
    const stamp: StampLook = {
      angle: ds.angle, flipX: ds.flipX, flipY: ds.flipY, flow: look.flow, wash, cap, average: this.average,
      threshold: look.sharpness, soften: b.sharpSoftness, texture: this.tex && look.texture > 0 ? textureFn(this.tex, look.texture, this.texOffset[0], this.texOffset[1]) : null,
      density: tip?.density ?? 1, randomness: tip?.randomness ?? 0, random: this.rand,
    };
    if (this.dabColours) {
      stamp.colour = this.dabColour(look);
      // (sources that colour each pixel, as the original's: a random colour a pixel, or the current pattern; with no pattern, the plain colour)
      const src = b.colourSource, pat = src === "pattern" || src === "lockedpattern" ? this.pattern : null, out: [number, number, number] = [0, 0, 0];
      if (src === "total_random") stamp.pixelColour = () => ((out[0] = Math.floor(Math.random() * 256)), (out[1] = Math.floor(Math.random() * 256)), (out[2] = Math.floor(Math.random() * 256)), out);
      else if (pat) {
        // (lined up with the painting, or the same piece from each dab's corner)
        const ox = src === "lockedpattern" ? Math.floor(x - ds.shape.hw) : 0, oy = src === "lockedpattern" ? Math.floor(y - ds.shape.hh) : 0;
        stamp.pixelColour = (px, py) => {
          const i = ((((py - oy) % pat.h) + pat.h) % pat.h) * pat.w + ((((px - ox) % pat.w) + pat.w) % pat.w);
          out[0] = pat.px[i * 4]!; out[1] = pat.px[i * 4 + 1]!; out[2] = pat.px[i * 4 + 2]!;
          return out;
        };
      }
    }
    // (the texture in Lightness or Gradient mode, as the original's: the dab's coverage kept, its colours made lighter or darker by the
    // pattern's greys, or taken from the current gradient at them, by the texture's strength)
    const tm = this.style.brush.kind === "paint" ? this.tex?.mode : undefined, tmask = this.dabColours && look.texture > 0 && (tm === "lightness" || (tm === "gradient" && this.style.gradient)) ? maskOf(this.tex!) : null;
    if (tmask && stamp.colour) {
      const { w, h, v } = tmask, [tox, toy] = this.texOffset, g = tm === "gradient" ? this.style.gradient! : null;
      const base = stamp.pixelColour, flat = stamp.colour, f = textureColour(look.texture, g ? (t) => colourAt(g, t) : null);
      stamp.texture = null;
      stamp.pixelColour = (px, py) => f(v[((((py - toy) % h) + h) % h) * w + ((((px - tox) % w) + w) % w)]!, base ? base(px, py) : flat);
    }
    return cov.stampSteps(x, y, ds.shape, stamp);
  }
  private cover: Coverage | null = null;
  /** The masked brush's own coverage, and its own spacing along the stroke (it is placed apart from the brush's dabs, as the original). */
  private maskCover: Coverage | null = null;
  private maskCarry = 0;
  private maskGone = 0;
  private maskSpace: readonly [number, number, number] | null = null;
  private maskPen: [number, { x: number; y: number; time: number } | null, SpeedSmoother, number, number | null] = [0, null, new SpeedSmoother(), 0, null];
  private readonly masking: { brush: Brush; size: number; f: (m: number, a: number) => number } | null;
  /** A dab of the masked brush: white coverage piled up as a washing brush piles it, at its own opacity and flow. */
  private maskDab(d: Dab): void {
    // (the pen read for the masked brush with its own count of dabs and its own speed, as a paint op of its own reads it)
    const own = [this.index, this.lastDab, this.speed, this.maxPressure, this.startAngle] as const;
    [this.index, this.lastDab, this.speed, this.maxPressure, this.startAngle] = this.maskPen;
    const input = this.input(d);
    this.maskPen = [this.index, this.lastDab, this.speed, this.maxPressure, this.startAngle];
    [this.index, this.lastDab, this.speed, this.maxPressure, this.startAngle] = own;
    const m = this.masking!, b = m.brush, look = dabLook(b, input), ds = this.shapeOf(look, b, m.size);
    const [sx, sy] = spacingOf(b, ds.w, ds.h, look.spacing, this.style.scale);
    this.maskSpace = [sx, sy, b.isotropic ? 0 : ds.angle];
    if (ds.w <= 0.01 || ds.h <= 0.01) return;
    const cov = (this.maskCover ??= new Coverage(this.p.width, this.p.height)), cap = Math.max(0, Math.min(1, look.opacity * b.opacity));
    const tip = b.tip.type === "auto" ? b.tip : null;
    cov.stamp(d.x, d.y, ds.shape, { angle: ds.angle, flipX: ds.flipX, flipY: ds.flipY, flow: look.flow, wash: true, cap, average: cap, threshold: look.sharpness, soften: b.sharpSoftness, texture: null, density: tip?.density ?? 1, randomness: tip?.randomness ?? 0, random: this.rand });
    const reach = (ds.shape.round ? ds.shape.hw : Math.hypot(ds.shape.hw, ds.shape.hh)) + 1;
    const box = clampBox({ x0: Math.floor(d.x - reach), y0: Math.floor(d.y - reach), x1: Math.ceil(d.x + reach), y1: Math.ceil(d.y + reach) }, this.p.width, this.p.height);
    if (box) this.added = unite(this.added, box);
  }
  /** The masked brush's coverage and mode, for the stroke's pixels (null: none). */
  private maskOver(): { cov: Coverage; f: (m: number, a: number) => number } | null {
    return this.masking ? { cov: (this.maskCover ??= new Coverage(this.p.width, this.p.height)), f: this.masking.f } : null;
  }
  private maskStep(angle: number): number {
    const least = 0.5 * (this.style.scale ?? 1);
    if (!this.maskSpace) return Math.max(least, (this.masking?.size ?? this.style.size) * 0.1);
    const [sx, sy, turn] = this.maskSpace, a = angle + turn, c = Math.cos(a), s = Math.sin(a);
    if (sx <= 0 || sy <= 0) return least;
    return Math.max(least, 1 / Math.sqrt((c * c) / (sx * sx) + (s * s) / (sy * sy)));
  }
  private readonly dabColours: boolean;
  private readonly ctip: TipPicture | null;
  private readonly ctipAt: ((strength: number) => TipPicture) | null;
  private readonly ctipMake: ((pic: TipPicture, strength?: number) => TipPicture) | null;
  private readonly ctips = new Map<string, TipPicture>();
  /** The coloured tip at a dab's Lightness Strength (the stroke's own at full strength); `frame`: an animated tip's picture, by its name. */
  private ctipFor(strength: number, frame: string): TipPicture | null {
    const own = this.style.brush.tip.type === "image" && frame === this.style.brush.tip.file;
    const q = this.ctipAt && strength < 1 ? Math.max(0, Math.round(strength * 64)) : 64;
    if (own && q === 64) return this.ctip;
    const key = `${frame}\u0000${q}`;
    let t = this.ctips.get(key);
    if (!t) {
      const pic = own ? null : tipPicture(frame);
      t = own ? this.ctipAt!(q / 64) : pic && this.ctipMake ? this.ctipMake(pic, q < 64 ? q / 64 : undefined) : this.ctip ?? undefined;
      if (!t) return this.ctip;
      this.ctips.set(key, t);
    }
    return t;
  }
  /** The current pattern, for a brush that takes its colours from it. */
  private readonly pattern: { w: number; h: number; px: Uint8ClampedArray } | null;
  private readonly lightSmudge: boolean;
  /** The brush's texture as this stroke uses it (inverted while erasing when it says so). */
  private readonly tex: Texture | undefined;
  /** A dab's colour, as the original's pixel brush picks it: from its source (mixed with the second colour), darkened, then turned. */
  private dabColour(look: DabLook): [number, number, number] {
    const b = this.style.brush, fg = rgbOf(this.style.colour);
    // (the tangent normal engine: its colour from the pen alone, as the original's)
    if (b.kind === "tangent") return this.inputNow ? tangentColour(b.tangent ?? TANGENT_DEFAULTS, this.inputNow, this.inputNow.viewAngle) : [128, 128, 255];
    let c: number[];
    if (b.colourSource === "uniform_random") c = [0, 1, 2].map(() => Math.floor(this.rand() * 256));
    else if (b.colourSource === "gradient" && this.style.gradient) {
      const g = colourAt(this.style.gradient, look.mix) ?? [0, 0, 0, 0];
      c = [g[0] * 255, g[1] * 255, g[2] * 255];
    } else {
      // (the paint colour against the second, weighted in 255ths as the original weights them)
      const bg = rgbOf(this.style.second ?? "#ffffff"), w = look.mix >= 1 ? 255 : Math.trunc(look.mix * 256);
      c = fg.map((v, i) => Math.round((bg[i]! * (255 - w) + v * w) / 255));
    }
    if (look.darken !== null) {
      const shade = Math.trunc(255 - 255 * look.darken);
      c = c.map((v) => Math.trunc((Math.round(v) * shade) / 255));
    }
    if (look.hsv) {
      const f = c.map((v) => v / 255);
      hsvAdjust(f, look.hsv[0], look.hsv[1], look.hsv[2]);
      c = f.map((v) => v * 255);
    }
    return [c[0]!, c[1]!, c[2]!];
  }
  private locked: Canvas | null = null;

  /** The squares of the stroke's sheet copied from the layer so far (each once, before anything is drawn on it). */
  private readonly copied = new Set<string>();
  private ensure(b: Box | null): void {
    const W = this.p.width, H = this.p.height, x = ctxOf(this.shown!);
    // (in pieces of 256 px: a copy for each small square was many draws)
    const bb = b ?? { x0: 0, y0: 0, x1: W, y1: H };
    for (let y0 = Math.max(0, Math.floor(bb.y0 / BLOCK) * BLOCK); y0 < Math.min(H, bb.y1); y0 += BLOCK)
      for (let x0 = Math.max(0, Math.floor(bb.x0 / BLOCK) * BLOCK); x0 < Math.min(W, bb.x1); x0 += BLOCK) {
        const k = `${x0},${y0}`;
        if (this.copied.has(k)) continue;
        this.copied.add(k);
        const w = Math.min(BLOCK, W - x0), h = Math.min(BLOCK, H - y0);
        x.clearRect(x0, y0, w, h);
        x.drawImage(this.canvas, x0, y0, w, h, x0, y0, w, h);
      }
  }
  /** The layer with the stroke on it, in the box (what is shown, and what the layer becomes). */
  private showOver(b: Box): void {
    this.ensure(b);
    const x = ctxOf(this.shown!), w = b.x1 - b.x0, h = b.y1 - b.y0;
    x.clearRect(b.x0, b.y0, w, h);
    x.drawImage(this.canvas, b.x0, b.y0, w, h, b.x0, b.y0, w, h);
    this.putStroke(x, b);
  }
  private putStroke(x: Ctx, b: Box): void {
    const w = b.x1 - b.x0, h = b.y1 - b.y0;
    const blend = this.style.blend ?? "normal";
    x.save();
    x.globalAlpha = this.style.brush.wash || this.masking ? this.style.opacity : 1;
    if (!this.erase && blend !== "normal") {
      // a mode other than normal: the stroke (inside the layer's paint when its alpha is locked) mixed in by that mode
      let src: Canvas = this.buf!;
      if (this.layer.alphaLock) {
        const t = (this.locked ??= makeCanvas(this.p.width, this.p.height)), tx = ctxOf(t);
        // (in the box only, as the stack's inherit alpha: these two modes would clear the whole sheet at every frame)
        clipTo(tx, b, () => {
          tx.globalCompositeOperation = "copy";
          tx.drawImage(this.buf!, b.x0, b.y0, w, h, b.x0, b.y0, w, h);
          tx.globalCompositeOperation = "destination-in";
          tx.drawImage(this.canvas, b.x0, b.y0, w, h, b.x0, b.y0, w, h);
        });
        src = t;
      }
      // (as a layer of that mode: the canvas's own where it has it, else pixel by pixel, as the original composites the stroke)
      drawBlended(x, src, blend, x.globalAlpha, b);
    } else {
      x.globalCompositeOperation = this.erase ? "destination-out" : this.layer.alphaLock ? "source-atop" : "source-over";
      x.drawImage(this.buf!, b.x0, b.y0, w, h, b.x0, b.y0, w, h);
    }
    x.restore();
  }

  /** The dab's shape as a white picture (alpha is how much), `s` px square with its centre at (cx, cy) in it. */
  private tipCanvas(ds: DabShape, s: number, cx: number, cy: number): Canvas {
    const cov = new Coverage(s, s);
    cov.stamp(cx, cy, ds.shape, { angle: ds.angle, flipX: ds.flipX, flipY: ds.flipY, flow: 1, wash: true, cap: 1, average: 1, threshold: null, soften: 0, texture: null, density: 1, randomness: 0, random: this.rand });
    const c = makeCanvas(s, s);
    ctxOf(c).putImageData(cov.pixels({ x0: 0, y0: 0, x1: s, y1: s }, [255, 255, 255], null), 0, 0);
    return c;
  }

  /** The colour smudge stroke's state: the layer (and in overlay mode the picture) as exact numbers, the last dab's centre. */
  private cs: { layer: ExactPixels; image: ExactPixels | null; last: { x: number; y: number } | null; engine: SmudgeEngine; dulled: Float32Array; colour: Float32Array; thick: Omit<ThickPaint, "rev"> | null } | null = null;
  /** A colour smudge dab, as the original's engine lays it (`colour-smudge.ts`). Returns the box it changed. */
  private colourSmudge(cx: number, cy: number, ds: DabShape, look: DabLook): Box | null {
    const b = this.style.brush, m = b.smudge ?? SMUDGE_DEFAULTS, W = this.p.width, H = this.p.height;
    if (!this.cs) {
      const lx = ctxOf(this.canvas), bytes = (c: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D) => (x: number, y: number, w: number, h: number) => c.getImageData(x, y, w, h).data;
      const [r, g, bl] = rgbOf(this.style.colour);
      this.cs = {
        layer: new ExactPixels(W, H, bytes(lx)),
        image: m.overlay ? new ExactPixels(W, H, bytes(ctxOf(this.p.comp))) : null,
        last: null,
        engine: { dulling: m.dulling, smearAlpha: m.smearAlpha, legacy: !m.newEngine, colourOp: compositeOf(b.blend) },
        dulled: new Float32Array(4),
        colour: Float32Array.of(r / 255, g / 255, bl / 255, 1),
        thick: null,
      };
      if (this.lightSmudge) {
        // (the paint kept from this brush's last strokes on the layer, if nothing else changed it since)
        const k = this.p.thickPaint.get(this.layer.id);
        this.cs.thick = k && k.rev === this.p.revOf(this.layer.id) ? k : { colour: new ExactPixels(W, H, bytes(lx)), height: new Uint8ClampedArray(W * H * 2) };
        this.cs.image = null;
      }
    }
    const cs = this.cs;
    // (the dab's turned size, placed on whole pixels; smearing reads whole pixels, so its shape is too)
    const c = Math.abs(Math.cos(ds.angle)), sn = Math.abs(Math.sin(ds.angle));
    const { rect, ox, oy } = dabRect(cx, cy, ds.w * c + ds.h * sn, ds.w * sn + ds.h * c, m.dulling);
    const centre = { x: rect.x + rect.w / 2, y: rect.y + rect.h / 2 };
    const src = cs.last ? sourceRect(rect, cs.last) : rect, first = !cs.last;
    cs.last = centre;
    // (the first dab only notes where the paint is taken from)
    if (first) return null;
    const sh = ds.shape, n = sh.samples, step = 1 / n, k8 = 1 / (n * n);
    const cos = Math.cos(ds.angle), sin = Math.sin(ds.angle), fx = ds.flipX ? -1 : 1, fy = ds.flipY ? -1 : 1, mx = rect.x + ox, my = rect.y + oy;
    const tex = this.tex && look.texture > 0 ? textureFn(this.tex, look.texture, this.texOffset[0], this.texOffset[1]) : null;
    const sel = this.p.selectionAlpha();
    // (the shape from the tip's compiled loop when it has one: the same values)
    const cov = sh.native ? nativeBox(sh.native, rect.x, rect.y, rect.w, rect.h, n, mx, my, cos, sin, fx, fy) : null;
    // (each pixel's coverage, kept as exact numbers until the texture and the selection have changed it: the texture worked out by the
    // compiled loop when it can, the same values)
    if (smudgeA.length < rect.w * rect.h) smudgeA = new Float64Array(rect.w * rect.h);
    if (smudgeM.length < rect.w * rect.h) {
      smudgeM = new Float32Array(rect.w * rect.h);
      smudgeFrom = null;
    }
    const pre = smudgeA, mask = smudgeM.subarray(0, rect.w * rect.h);
    // (the same kept shape, sharpened the same way, with no texture and no selection: the last dab's mask, as it is)
    const same = !tex && !sel && boxKept(cov) && smudgeFrom?.cov === cov && smudgeFrom.sharp === look.sharpness && smudgeFrom.soft === b.sharpSoftness;
    if (!same) {
      for (let y = 0; y < rect.h; y++)
        for (let x = 0; x < rect.w; x++) {
          let a = 0;
          if (cov) a = cov[y * rect.w + x]!;
          else {
            for (let sy = 0; sy < n; sy++) {
              const dy = rect.y + y + (sy + 0.5) * step - my;
              for (let sx = 0; sx < n; sx++) {
                const dx = rect.x + x + (sx + 0.5) * step - mx;
                a += sh.at((dx * cos + dy * sin) * fx, (-dx * sin + dy * cos) * fy);
              }
            }
            a *= k8;
          }
          if (look.sharpness !== null) a = sharpen(a, look.sharpness, b.sharpSoftness);
          pre[y * rect.w + x] = a;
        }
      const nt = tex ? (tex as { native?: NativeTexture }).native : undefined;
      const texDone = !!nt && nativeTexture(nt, rect.x, rect.y, rect.w, rect.h, pre);
      for (let y = 0; y < rect.h; y++)
        for (let x = 0; x < rect.w; x++) {
          let a = pre[y * rect.w + x]!;
          if (tex && !texDone) a = tex(rect.x + x, rect.y + y, a);
          if (sel) {
            const px = rect.x + x, py = rect.y + y;
            a *= px >= 0 && py >= 0 && px < W && py < H ? sel[py * W + px]! / 255 : 0;
          }
          mask[y * rect.w + x] = a;
        }
      smudgeFrom = !tex && !sel && boxKept(cov) ? { cov: cov!, sharp: look.sharpness, soft: b.sharpSoftness } : null;
    }
    const opacity = Math.max(0, Math.min(1, look.opacity * this.style.opacity));
    const maxSmudge = b.options.smudge?.value ?? b.strength;
    // (the paint colour taken from the gradient where the pen says, then turned by the brush's Hue, Saturation and Value at this dab)
    let colour = cs.colour;
    const gc = look.gradient !== null && this.style.gradient ? colourAt(this.style.gradient, look.gradient) : null;
    if (gc) colour = Float32Array.of(gc[0] * gc[3], gc[1] * gc[3], gc[2] * gc[3], gc[3]);
    if (look.hsv) {
      colour = Float32Array.from(colour);
      hsvAdjust(colour, look.hsv[0], look.hsv[1], look.hsv[2]);
    }
    // (a colour picture tip painting as itself or through the gradient: its own colours, premultiplied, laid in by the colour rate)
    let stamp: Float32Array | undefined;
    if (sh.colourAt && !cs.thick) {
      stamp = new Float32Array(rect.w * rect.h * 4);
      for (let y = 0, i = 0; y < rect.h; y++)
        for (let x = 0; x < rect.w; x++, i += 4) {
          const dx = rect.x + x + 0.5 - mx, dy = rect.y + y + 0.5 - my, u = (dx * cos + dy * sin) * fx, v = (-dx * sin + dy * cos) * fy;
          const a = sh.at(u, v), c3 = sh.colourAt(u, v);
          stamp[i] = (c3[0] / 255) * a; stamp[i + 1] = (c3[1] / 255) * a; stamp[i + 2] = (c3[2] / 255) * a; stamp[i + 3] = a;
        }
    }
    const work = cs.thick?.colour ?? cs.layer;
    smudgeDab(cs.engine, cs.image ?? work, cs.image ? [work, cs.image] : [work], {
      dst: rect, src, mask, colour, ...(stamp ? { stamp } : {}), opacity, colourRate: look.colour, smudgeRate: look.smudge, maxSmudgeRate: maxSmudge, radius: look.radius,
    }, this.layer.alphaLock, cs.dulled);
    // (the dab's pixels back on the layer when they are shown, a square at a time: made at every dab, the many dabs over each pixel made
    // it again and again; what is written is what its last dab left, as before)
    const box = clampBox({ x0: rect.x, y0: rect.y, x1: rect.x + rect.w, y1: rect.y + rect.h }, W, H);
    if (!box) return null;
    if (cs.thick) (cs.thick.fill?.(box), this.thickDab(cs.thick.height, box, sh, mx, my, cos, sin, fx, fy, mask, rect, opacity, look));
    this.unwritten(box);
    return box;
  }
  /** Squares of the layer the colour smudge brush changed and has not written yet (by key, as `unshown`'s). */
  private toWrite = new Map<number, Box>();
  private unwritten(b: Box): void {
    const t = SHOW_TILE;
    for (let ty = Math.floor(b.y0 / t); ty * t < b.y1; ty++)
      for (let tx = Math.floor(b.x0 / t); tx * t < b.x1; tx++) {
        const k = ty * SHOW_ROW + tx, part = { x0: Math.max(b.x0, tx * t), y0: Math.max(b.y0, ty * t), x1: Math.min(b.x1, (tx + 1) * t), y1: Math.min(b.y1, (ty + 1) * t) };
        const had = this.toWrite.get(k);
        this.toWrite.set(k, had ? unite(had, part) : part);
      }
  }
  /** The colour smudge brush's squares over `b` (all with none) written to the layer: its exact pixels as 8-bit ones, thick paint lit. */
  private writeLayer(b?: Box): void {
    const cs = this.cs;
    if (!cs || !this.toWrite.size) return;
    const work = cs.thick?.colour ?? cs.layer, ctx = ctxOf(this.canvas), t = SHOW_TILE;
    const write = (k: number, part: Box): void => {
      this.toWrite.delete(k);
      const w = part.x1 - part.x0, h = part.y1 - part.y0, px = work.bytes({ x: part.x0, y: part.y0, w, h });
      if (cs.thick) this.thickLight(cs.thick.height, part, px);
      ctx.putImageData(new ImageData(px as Uint8ClampedArray<ArrayBuffer>, w, h), part.x0, part.y0);
    };
    if (!b) {
      for (const [k, part] of this.toWrite) write(k, part);
      return;
    }
    for (let ty = Math.floor(b.y0 / t); ty * t < b.y1; ty++)
      for (let tx = Math.floor(b.x0 / t); tx * t < b.x1; tx++) {
        const k = ty * SHOW_ROW + tx, part = this.toWrite.get(k);
        if (part) write(k, part);
      }
  }
  /**
   * A lightness tip's dab of thick paint (the original's): its greys (pulled to middle grey by a thin paint thickness) laid over the
   * paint's height (`thickLight` then shows the colours lighter or darker by that height, when they are written to the layer).
   */
  private thickDab(height: Uint8ClampedArray, box: Box, sh: Shape, mx: number, my: number, cos: number, sin: number, fx: number, fy: number,
    mask: Float32Array, rect: { x: number; y: number; w: number; h: number }, opacity: number, look: DabLook): void {
    const W = this.p.width, t = look.thickness, m = this.style.brush.smudge ?? SMUDGE_DEFAULTS;
    // (painted over: by the smudge length, thinner paint keeping more of what is there; overwritten: at the dab's opacity)
    const k = opacity * (m.thicknessMode === "overwrite" ? 1 : look.smudge - 0.01 + (1 - (look.smudge - 0.01)) * t);
    if (!sh.colourAt) return;
    for (let y = box.y0; y < box.y1; y++)
      for (let x = box.x0; x < box.x1; x++) {
        const j = (y - rect.y) * rect.w + (x - rect.x), hi = (y * W + x) * 2;
        const a = mask[j]! * k;
        if (a > 0) {
          const dx = x + 0.5 - mx, dy = y + 0.5 - my, g0 = sh.colourAt((dx * cos + dy * sin) * fx, (-dx * sin + dy * cos) * fy)[0];
          const g = t < 1 ? 127 + (g0 - 127) * t : g0, da = height[hi + 1]! / 255, oa = a + da * (1 - a);
          height[hi] = (g * a + height[hi]! * da * (1 - a)) / oa;
          height[hi + 1] = oa * 255;
        }
      }
  }
  /** Thick paint's colours in `px` (the box's, as 8-bit pixels) shown lighter or darker by the paint's height: what the layer shows. */
  private thickLight(height: Uint8ClampedArray, box: Box, px: Uint8ClampedArray): void {
    const W = this.p.width, c: [number, number, number] = [0, 0, 0];
    for (let y = box.y0; y < box.y1; y++)
      for (let x = box.x0; x < box.x1; x++) {
        const hi = (y * W + x) * 2, o = ((y - box.y0) * (box.x1 - box.x0) + (x - box.x0)) * 4;
        const ha = height[hi + 1]! / 255;
        if (ha <= 0 || px[o + 3] === 0) continue;
        c[0] = px[o]! / 255; c[1] = px[o + 1]! / 255; c[2] = px[o + 2]! / 255;
        lightnessBy(c, (height[hi]! / 255 - 0.5) * ha + 0.5);
        px[o] = c[0] * 255; px[o + 1] = c[1] * 255; px[o + 2] = c[2] * 255;
      }
  }

  /** The pen lifted: the stroke goes onto the layer. Returns the box it changed (null: it painted nothing). */
  end(): Box | null {
    this.resume();
    this.present();
    this.writeLayer();
    if (this.buf && this.box) this.putStroke(ctxOf(this.canvas), this.box);
    // (shown from its sheet, as its layer now is, or painted on the layer itself with each box shown as it was painted (`present` above
    // showed the rest): the change that keeps it need not draw the picture again; a wet or smear stroke on a big file stopped the app
    // for seconds as it ended, every layer drawn again over its whole box)
    this.p.shownStroke = this.box && this.layer !== SELECTION_NODE && (this.onLayer || this.buf) ? { id: this.layer.id, box: { x0: Math.floor(this.box.x0 / TILE) * TILE, y0: Math.floor(this.box.y0 / TILE) * TILE, x1: Math.ceil(this.box.x1 / TILE) * TILE, y1: Math.ceil(this.box.y1 / TILE) * TILE } } : null;
    this.p.standIn(null);
    this.wipe();
    if (this.layer === SELECTION_NODE) this.p.endSelectionStroke(true);
    return this.box;
  }
  /** The stroke's sheets cleared where it used them, for the next stroke. */
  private wipe(): void {
    this.cover?.clear();
    this.maskCover?.clear();
    const b = this.box;
    if (!b) return;
    for (const c of [this.buf, this.shown]) if (c) ctxOf(c).clearRect(b.x0, b.y0, b.x1 - b.x0, b.y1 - b.y0);
  }

  /** Throw the stroke away: the layer as it was. */
  cancel(): void {
    this.work = null;
    this.unshown.clear();
    this.toWrite.clear();
    this.p.standIn(null);
    this.wipe();
    if (this.layer === SELECTION_NODE) this.p.endSelectionStroke(false);
    else this.p.revert(this.layer.id);
  }

  get changesLayer(): boolean {
    return this.onLayer;
  }
}

/** An outline with points closer than a hundredth of its size (at least 1 px) to the last kept one left out, as the original keeps it light. */
function simplifyOutline(pts: Array<readonly [number, number]>): Array<readonly [number, number]> {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const [x, y] of pts) (x0 = Math.min(x0, x), y0 = Math.min(y0, y), x1 = Math.max(x1, x), y1 = Math.max(y1, y));
  const near = Math.max(0.01 * Math.max(x1 - x0, y1 - y0), 1), out = [pts[0]!];
  for (let i = 1; i < pts.length; i++) {
    const a = out[out.length - 1]!, p = pts[i]!;
    if (i === pts.length - 1 || Math.abs(p[0] - a[0]) + Math.abs(p[1] - a[1]) > near) out.push(p);
  }
  return out;
}

/** A hair's way from one point to another, a point a pixel apart along its longer side, as the original's line of a hair. */
export function hairWay(sx: number, sy: number, ex: number, ey: number): Array<[number, number]> {
  // (a point not on the painting's numbers is no way at all: the loops below would never end)
  if (!Number.isFinite(sx + sy + ex + ey)) return [];
  const xd = ex - sx, yd = ey - sy, out: Array<[number, number]> = [[sx, sy]];
  let x = Math.trunc(sx), y = Math.trunc(sy), fx = sx, fy = sy, m = yd / xd;
  const x2 = Math.trunc(ex), y2 = Math.trunc(ey);
  if (Math.abs(m) > 1) {
    const inc = yd > 0 ? 1 : -1;
    m = inc / m;
    while (y !== y2) (fx += m), (fy += inc), (y += inc), out.push([fx, fy]);
  } else {
    const inc = xd > 0 ? 1 : -1;
    if (inc < 0) m = -m;
    while (x !== x2) (fy += m), (fx += inc), (x += inc), out.push([fx, fy]);
  }
  out.push([ex, ey]);
  return out;
}
