import type { Symmetry } from "../doc/symmetry";
import type { BrushOptions } from "../doc/brush";
import { COMIC_DEFAULTS } from "./comic";
import type { ComicOptions } from "./comic";
import type { ComicStyle } from "../doc/comic";
import type { Camera } from "../core/camera";
import { readOnlyLine } from "../storage/guest-page";
import type { Dyadic } from "../core/dyadic";
import type { Frame } from "../core/frames";
import { expressExactIn, levelsBetween } from "../core/frames";
import * as D from "../core/dyadic";
import type { WorldPoint } from "../core/camera";
import type { CanvasObject, ObjectId, PathObject } from "../doc/model";
import { pivotOf } from "../doc/model";
import type { LassoFilter } from "../render/hit-test";
import { localToWorld, rotateAbout, scaleAbout, translate } from "../doc/edit-ops";
import type { ShapeKind, SubPath } from "../doc/path";
import { roundCorners } from "../doc/rounding";
import type { Paint } from "../doc/paint";
import type { AlignChoice, CapChoice, DashChoice, JoinChoice } from "../doc/stroke-look";

/** The selection in hand to be put in perspective: its corners on the canvas, where they were before each drag, and its pictures for the preview. */
export interface PerspectiveWork {
  readonly ids: readonly ObjectId[];
  /** The selection it is of, and the document as it was. */
  readonly key: string;
  readonly revision: number;
  /** Undo while it is in hand: the corners as they were before the last drag. */
  readonly back: () => void;
  frame: Frame;
  corners: WorldPoint[];
  readonly past: WorldPoint[][];
  readonly shots: Map<ObjectId, HTMLCanvasElement>;
  /** The pictures bent as they are in hand, and where they lie. */
  bent: Array<{ picture: HTMLCanvasElement; min: WorldPoint; max: WorldPoint }>;
}

export type Tool = "select" | "pen" | "lasso" | "hand" | "text" | "note" | "eraser" | "reshape" | "shape" | "balloon" | "panel" | "path" | "node" | "sheet";

const EMPTY: ReadonlySet<ObjectId> = new Set();

/**
 * Transient interaction state. Nothing here is part of the document: previews
 * are derived views of authoritative objects and are discarded or turned into
 * a single transaction when the gesture ends.
 */
export type Preview =
  | { kind: "none" }
  /** `dx`, `dy` and `fixed` are in the units of `frame` (ADR 0014); each object gets them in its own frame. */
  | { kind: "move"; ids: readonly ObjectId[]; frame: Frame; dx: Dyadic; dy: Dyadic }
  | { kind: "scale"; ids: readonly ObjectId[]; frame: Frame; fixed: WorldPoint; kx: number; ky: number; keepWidth?: boolean; keepRadius?: boolean }
  /** Rotate strokes by `delta` (core/angle.ts). `about` null: each stroke about its own centre (a single selection); otherwise a point in `frame`. */
  | { kind: "rotate"; ids: readonly ObjectId[]; frame: Frame; about: WorldPoint | null; delta: number }
  /** A text object open in the editor overlay: hidden on the canvas, which shows the overlay instead. */
  | { kind: "edit"; ids: readonly ObjectId[] }
  /** Nodes of one path being dragged (ADR 0099): the path as it would be (a turned path is baked, so `rot` goes). */
  | { kind: "nodes"; ids: readonly ObjectId[]; sub: readonly SubPath[]; /** Several paths at once (nodes picked together): each path's own sub-paths; `sub` is then unused. */ subs?: ReadonlyMap<ObjectId, readonly SubPath[]> }
  /** The fill and/or outline of paths being changed in the colour picker (ADR 0099); committed once when the picker settles. */
  | { kind: "paint"; ids: readonly ObjectId[]; fill?: Paint | null; stroke?: Paint | null; /** Previewed from a field or the colour picker, not dragged on the canvas. */ field?: true }
  /** Objects shown as they would be after a change being dragged (a corner radius, a star's ratio): replaced whole, stored once when it ends. */
  | { kind: "replace"; ids: readonly ObjectId[]; objs: ReadonlyMap<ObjectId, CanvasObject> };

/** The Shape builder at work (ADR 0145): the regions the picked shapes overlap in, drawn instead of the shapes, and what the person has done with them so far. */
export interface ShapeBuilderState {
  readonly faces: ReadonlyArray<{ readonly inside: readonly number[]; readonly obj: PathObject }>;
  /** The shapes the regions came from (hidden while it is open, replaced when it is finished). */
  readonly srcIds: readonly ObjectId[];
  readonly world: Frame;
  /** Groups of regions (indices) to be united into one shape each. */
  merged: number[][];
  deleted: Set<number>;
  hover: number | null;
  /** The regions the pointer has crossed in the stroke being made, and whether it removes them (Alt) instead of merging. */
  touched: number[];
  removing: boolean;
}

/** A shape being dragged out (the Shape tool): its box in local units of its own anchor, like a stroke's draft. */
export interface DraftShape {
  frame: Frame;
  anchor: WorldPoint;
  unit: number;
  kind: ShapeKind;
  /** Box (kinds but a line) or the line's two ends (x, y, x + w, y + h), local. */
  bx: number;
  by: number;
  bw: number;
  bh: number;
  sides: number;
  tips: number;
  fill: Paint | null;
  stroke: Paint | null;
  /** Outline width in local units. */
  width: number;
}

/** A Bézier path being built, node by node (the Path tool). */
export interface DraftPath {
  frame: Frame;
  anchor: WorldPoint;
  unit: number;
  /** Nodes so far, six numbers each (doc/path.ts), local. */
  n: number[];
  /** The pointer, local, for the line that follows it (null until it moves). */
  cursor: { x: number; y: number } | null;
  fill: Paint | null;
  stroke: Paint | null;
  width: number;
}

export interface DraftStroke {
  /** The frame the stroke started in: its points stay there if the camera rebases mid-stroke (ADR 0014). */
  frame: Frame;
  anchor: WorldPoint;
  unit: number;
  points: number[];
  width: number;
  color: string;
  /** The pen drawing it (interaction/pens.ts), and the extra per-point input that pen may use. */
  kind: PenKind;
  pressure?: number[];
  /** Per point when the pen leans (ADR 0113): how far, 0..1, and which way (radians). */
  tilt?: number[];
  tiltAz?: number[];
  speed?: number[];
  /** One px of the screen, in its units; and what the pen's options ask of it. */
  px?: number;
  taper?: Taper;
  wobble?: number;
}

import type { PenLock } from "../interaction/pen-width";
import type { PenKind, Taper } from "../interaction/pens";
import type { SelectionFrame } from "../render/selection-frame";
import type { TextLook } from "../text/text-style";
import type { GapMark } from "../interaction/gap-snap";

export const PEN_COLORS = ["#1f2329", "#2563eb", "#dc2626", "#16a34a"] as const;
/** Pen widths in CSS px at the zoom level where the stroke is drawn. */
export const PEN_WIDTHS = [1.5, 3, 8] as const;

/**
 * What the person chose for the tools (the tool, its colours, widths, kinds and options), as opposed to what one view holds (its selection,
 * its handles, a draft): a pinned view (Pins) takes the main view's, so the toolbar and the Properties bar set the tools of every view.
 */
export const TOOL_OPTIONS = [
  "tool", "scaling", "lassoFilter", "penColor", "textLook", "penWidthPx", "penKind", "penTaper", "penWobble", "ownBrush", "lock", "eraserPx", "eraseWholeGroups", "eraseParts", "reshapeMode", "reshapePx", "reshapeStrength", "snap", "gridStep",
  "shapeKind", "shapeFill", "shapeStroke", "otherPaint", "shapeWidthPx", "lockRadius", "shapeJoin", "shapeCap", "shapeAlign", "shapeDash", "shapeSides", "comic", "comicStyle", "shapeTips", "attachMode",
] as const;

/** The tools' choices of `from` given to `to` (the main view's to a pinned one); whether any changed. */
export function copyToolOptions(from: EditorState, to: EditorState): boolean {
  let changed = false;
  for (const k of TOOL_OPTIONS) {
    if (to[k] === from[k]) continue;
    (to as unknown as Record<string, unknown>)[k] = from[k];
    changed = true;
  }
  return changed;
}

export class EditorState {
  tool: Tool = "select";
  /** Tool restored when a temporary hand (space) ends. */
  heldTool: Tool | null = null;
  selection = new Set<ObjectId>();
  /** The kind of picked item the Properties bar shows when the selection mixes kinds (a chip chooses it; ADR 0128), or `all`: the tools of everything picked. The Actions bar follows it (ADR 0152). */
  subject: string | null = null;
  lassoFilter: LassoFilter = "strokes";
  penColor: string = PEN_COLORS[0];
  /** What the Text tool makes (ADR 0126): the look of the next text; a colour left out is the pen colour. */
  textLook: TextLook = {};
  penWidthPx: number = PEN_WIDTHS[1];
  /** Which pen draws (interaction/pens.ts). */
  penKind: PenKind = "fine";
  /** The Pen draws with an own brush (a saved style), these choices over its own. */
  ownBrush: { readonly id: string; readonly name: string; readonly set: BrushOptions } | null = null;
  /** Thin ends, and a hand that shakes (0: steady), with any pen. */
  penTaper: Taper | null = null;
  penWobble = 0;
  /** Thickness lock (interaction/pen-width.ts): new strokes keep the same width on the canvas, not on screen. */
  lock: PenLock | null = null;
  /** The floating Layers panel is open (ui/layers-panel.ts). */
  layersOpen = false;
  /** Isolate selection: only these are drawn as they are, everything else faded under them (null: all as it is). */
  isolated: ReadonlySet<string> | null = null;
  /** The floating Bookmarks panel is open (ui/bookmarks-panel.ts). */
  bookmarksOpen = false;
  /** The Tags panel is shown (ADR 0076). */
  tagsOpen = false;
  /** The Styles panel is shown (ui/styles-panel.ts). */
  stylesOpen = false;
  /** The tab of the Styles panel to show next ("gradient"): set by what sends the person there, taken by the panel. */
  stylesTab: string | null = null;
  /** The Adjust panel is shown (ui/adjust-panel.ts). */
  adjustOpen = false;
  /** The Pattern panel (ui/pattern-panel.ts, ADR 0162) is shown. */
  patternOpen = false;
  /** Groups the user has entered (ids, outermost first): clicks select inside them (doc/groups.ts). */
  entered: string[] = [];
  /** Object eraser (ADR 0022): brush diameter (CSS px) and whether a swipe takes a whole group or only the members it touches. */
  eraserPx = 16;
  eraseWholeGroups = true;
  /** The eraser cuts parts out of strokes instead of taking whole objects (ADR 0111). */
  eraseParts = false;
  /** The Reshape tool: what a drag does, its brush (CSS px) and how strongly (1 to 100). */
  reshapeMode: "push" | "smudge" | "soften" | "grid" | "perspective" = "push";
  reshapePx = 80;
  reshapeStrength = 70;
  /** Drawing with symmetry about a place (null: off). */
  symmetry: (Symmetry & { readonly frame: Frame; readonly at: WorldPoint }) | null = null;
  /** While it is in use: where its brush is, and the warp grid round the selection (its points in CSS px, row by row). */
  reshape: { at: { x: number; y: number } | null; grid: { cols: number; points: number[][] } | null } | null = null;
  /** What is in hand to be put in perspective (src/app/perspective.ts): nothing of it is stored until it is applied. */
  perspective: PerspectiveWork | null = null;
  /** The plane the next one begins as (a menu's Wall, Floor, Ceiling). */
  perspectiveNear: "left" | "right" | "top" | "bottom" | null = null;
  /** While the eraser is active: the brush position, and the boxes of what the swipe has touched so far. */
  eraser: { at: { x: number; y: number } | null; boxes: Array<{ minX: number; minY: number; maxX: number; maxY: number }> } | null = null;
  /** The selection box and rotate handle as last drawn (for the pointer hover; null when nothing is selected). */
  /** A point of the drawing surface as one of the window (the main view may be turned or mirrored). */
  toWindow: (x: number, y: number) => { x: number; y: number } = (x, y) => ({ x, y });
  /** The corners of the selection's box in the window, for what stands by it. */
  selectionCorners(): Array<readonly [number, number]> | null {
    return this.selectionBoxOnScreen && this.selectionBoxOnScreen.frame.corners.map((c) => { const p = this.toWindow(c[0], c[1]); return [p.x, p.y] as const; });
  }
  selectionBoxOnScreen: { frame: SelectionFrame; handle: readonly [number, number]; rotatable: boolean } | null = null;
  /** The selection box stays axis-aligned even when the selected objects are turned (otherwise it turns with them). */
  alignBox = false;
  /** Snapping while moving (interaction/snap.ts). */
  snap = true;
  /** Boxes that are not items, to snap to as items' boxes are (world coordinates of the root frame): given by a view that shows the
   *  canvas's items over something else (a painting's edges and its other layers); none on the canvas. */
  snapBoxes: (() => ReadonlyArray<{ min: WorldPoint; max: WorldPoint }>) | null = null;
  /** The spacing of the grid lines to snap to, as a power of two in the camera's frame; null: none. */
  gridStep: (cam: Camera) => number | null = () => null;
  /** Guide lines (screen px) shown while a move is snapped to something. */
  /** Snap guides in screen px: lines up with a box (x, y), a corner it went to (pt), a side it went onto (seg: x0, y0, x1, y1). */
  /** gaps: equal spacing (interaction/gap-snap.ts), the gaps now the same along x (a row) and y (a column), with their size as shown. */
  guides: { x?: number; y?: number; pt?: readonly [number, number]; seg?: readonly [number, number, number, number]; gaps?: { x?: readonly GapMark[]; y?: readonly GapMark[]; xLabel?: string; yLabel?: string } } | null = null;
  /** Select tool: ignore an object that fills the whole view (zoomed far into it), so it cannot be picked or deleted by accident. */
  ignoreFilling = false;
  /** The Shape and Path tools (ADR 0099): what they make. Fill and outline null: none. */
  shapeKind: Exclude<ShapeKind, "balloon"> = "rect";
  shapeFill: Paint | null = "#2563eb";
  shapeStroke: Paint | null = null; // (shapes start with no outline; a line or an open path gets the ink when it has none)
  /** The colours of the tools not in use: the Balloon tool keeps its own (white with a black outline, as comic balloons are), the Shape and
   *  Path tools theirs; the fill and outline above are the tool in use's, swapped with these when the tool changes to or from the Balloon. */
  otherPaint: { fill: Paint | null; stroke: Paint | null } = { fill: "#ffffff", stroke: "#000000" };
  shapeWidthPx = 2;
  /** The Scale tool: the Select tool, its handles scaling everything in proportion (what is on a sheet, outlines, corners, words). Any other tool ends it. */
  scaling = false;
  /** Resizing keeps the corner radius its size (off: the radius scales with the shape, so it keeps its look). */
  lockRadius = false;
  /** Resizing a sheet scales what is on it too (all of it grows with the sheet), whatever its pins say. */
  /** Which paint's gradient the canvas handles belong to when both the fill and the outline have one (the last chip opened). */
  /** The shape whose corner radius dots are opened out to one per corner (a double-click or long press on the main dot); closes when another is picked. */
  /** Shapes lit up on the canvas while the pointer is on a colour that they use (Selection colours). */
  highlight: ReadonlySet<ObjectId> | null = null;
  /** The resize handles of the selection box as last drawn (screen px): the corners, then the middles of the sides when they fit. */
  drawnHandles: Array<[number, number]> = [];
  /** A few words beside a handle that is being dragged ("Radius 12", "Count 8"). */
  handleLabel: { x: number; y: number; text: string; /** The line the handle slides along (screen px), drawn with it. */ guide?: { x0: number; y0: number; x1: number; y1: number; /** A handle that slides round a circle (the point count): the arc, in screen px and radians. */ arc?: { cx: number; cy: number; r: number; a0: number; a1: number } } | null } | null = null;
  cornersOpen: ObjectId | null = null;
  /** The corners picked with a lasso while they are opened out one by one: dragging one of them moves them all (only while `id` is the shape opened out). */
  cornerSel: { id: ObjectId; idx: ReadonlySet<number> } | null = null;
  gradientFocus: "fill" | "stroke" | null = null;
  /** The outline's corners, ends and place on the edge for the next shape (null join: the tool's own, sharp for shapes with corners). */
  shapeJoin: JoinChoice | null = null;
  shapeCap: CapChoice = "round";
  shapeAlign: AlignChoice = "centre";
  shapeDash: DashChoice = "solid";
  shapeSides = 6;
  /** The Panel tool (ADR 0206): the page, layout, gutter, margin and border of the next comic page. */
  comic: ComicOptions = { ...COMIC_DEFAULTS };
  /** A cut being drawn with the Panel tool (screen px): the knife's line, as far as the page goes, and half the gutter beside it; nothing changes until it is let go. */
  comicKnife: { a: readonly [number, number]; b: readonly [number, number]; half: number } | null = null;
  /** The gutter chosen on a comic page (a click on its middle handle): its two sides' panels. The Gutter field and its grips are its alone. */
  comicGutter: { page: string; a: string[]; b: string[] } | null = null;
  /** What a drag of the Panel tool does where its pointer is, which its cursor shows: on a comic page it cuts the panels, on a gutter it moves it, elsewhere it makes a page. */
  comicPointer: "page" | "cut" | "gutter" = "page";
  /** The gutter under the pointer (with nothing pressed): it shows its width grips too, as the chosen one does. */
  comicHover: { page: string; a: string[]; b: string[] } | null = null;
  /** A comic page style chosen in the Panel tool's Layout: what the next page is made of (its shape too). */
  comicStyle: ComicStyle | null = null;
  shapeTips = 5;
  /** Waiting for a click on the object to attach the picked ones to (ADR 0109). */
  attachMode = false;
  /** The Shape builder, while it is open; null otherwise. */
  builder: ShapeBuilderState | null = null;
  /** Fill a gap (ADR 0172), while it is on: the gaps the picked shapes close in, as the shapes that would fill them; a click fills one. */
  gapFill: { gaps: PathObject[]; world: Frame; hover: number | null } | null = null;
  /** Painting a brush mask (ADR 0144): the groups new pen strokes join (the masked group and the mask group) and their colour (white shows, black hides); null when not painting. */
  maskEdit: { groups: readonly [string, string]; ink: string } | null = null;
  /** The picture whose crop is being changed (ADR 0118): its box handles move its window instead of its size. */
  cropId: ObjectId | null = null;
  shapeDraft: DraftShape | null = null;
  pathDraft: DraftPath | null = null;
  /** The node being edited (Edit nodes tool): sub-path and node index of the one selected path. */
  nodeSel: { s: number; k: number } | null = null;
  /** The region of a network picked by a click inside it in Edit nodes (ADR 0150), named by a half-edge: the fill the toolbar sets then goes to it alone. */
  region: { id: ObjectId; at: number } | null = null;
  /** The nodes picked together by Shift-click or a lasso in Edit nodes (ADR 0145), per path, as "sub-path:node" keys; they move and are deleted as one. Empty: the single node `nodeSel`, if any, is what is edited. */
  nodeMulti: Map<ObjectId, Set<string>> = new Map();
  /** Pen stabilizer (interaction/stabilizer.ts): on/off and strength 0–100. */
  stabilizer = { on: false, strength: 50 };
  preview: Preview = { kind: "none" };
  draft: DraftStroke | null = null;
  /** Earlier pieces of the stroke being drawn (pen size follows zoom): finished pieces, committed with `draft` in one step. */
  draftDone: DraftStroke[] = [];
  /** While drawing, keep the pen's size on screen when the zoom changes (the stroke is made of pieces of different widths). */
  followZoom = false;
  /** Screen-space lasso polygon or marquee rectangle while dragging. */
  lasso: number[] | null = null;
  marquee: { x0: number; y0: number; x1: number; y1: number } | null = null;
  /** A short message for the user; the notice stack (ui/notices.ts) takes it and shows it. */
  message = "";
  /** Ctrl held and the pointer over the canvas on Select: where, so everything under it shows its outline (set by the tools, drawn with the overlays). */
  revealAt: { x: number; y: number } | null = null;
  /** Where the revealed list was drawn (px) and the thing each row stands for (null: one that cannot be picked): Ctrl+click on a row picks it. Set by the drawing. */
  revealList: { x: number; y: number; w: number; h: number; ids: ReadonlyArray<string | null>; total: number } | null = null;
  /** How many rows of the revealed list are scrolled past (the wheel scrolls it while it is longer than it shows); back to 0 for a new spot. */
  revealScroll = 0;
  /** Rows of the revealed list that stand for more than one thing (a group the selection holds), by the id of the thing that shows them: what a row picks, and the groups it enters. */
  revealRows: ReadonlyMap<string, { readonly ids: readonly string[]; readonly enter: readonly string[] }> | null = null;
  /** The row of that list the pointer is on: its outline is shown strong. */
  revealHot: string | null = null;
  /** A text is being typed in (ui/text-editor.ts): the Properties bar shows the text's options, not the active tool's. */
  editingText = false;
  /** A texture fill is waiting for its source (ADR 0154): the next press on the canvas gives what is under it to `take` instead of picking it. */
  /** What is selected now is what the fill takes (its own shape is put back after): selected in any way, the Layers too; nothing is moved or changed meanwhile. */
  sourcePick: {
    /** What its bar says: what is selected, by name, and whether it can be used; `whole`: it has a group or a sheet, to use whole or each shape on its own. */
    bar(): { say: string; ready: boolean; whole: boolean };
    use(apart?: boolean): void;
    cancel(): void;
    /** What to select, for the hint line. */
    readonly hint: string;
  } | null = null;
  /** The words Reveal says for a screen reader (the hint line speaks them): what is under the pointer; null when nothing is revealed. */
  revealText: string | null = null;
  /** When a finger's long press last opened the "under your finger" list (performance.now): the context menu the browser sends with the same long press is not wanted then. */
  fingerListAt = -Infinity;
  /** The things a Layers row (hovered or focused) stands for: they show their outline on the canvas (see `interaction/reveal.ts`). */
  revealIds: ReadonlySet<string> | null = null;
  /** What a click would pick where the pointer rests (the Select tool): outlined before the click, as design tools do. */
  hoverIds: ReadonlySet<string> | null = null;
  /** A group under the pointer: its world box, outlined as one (worked out when the hovered group changes, not on every frame). */
  hoverBox: { frame?: Frame; min: WorldPoint; max: WorldPoint } | null = null;
  /** Where an AI agent last worked (ADR 0205): its pointer is drawn there, over what it made or changed, outlined, until `until` (ms). */
  agentMark: { ids: readonly string[]; title: string; at: number; until: number; from: { x: number; y: number } | null; off?: boolean } | null = null;
  /** A clipping mask (a sheet) that has been gone into by a double click: what is on it is picked one by one, as in an entered group. */
  openMask: string | null = null;
  /** Where the pointer is on the canvas (CSS px from its corner), or null when it is elsewhere: pasted things land there. Not a change: nothing redraws for it. */
  pointerAt: { x: number; y: number } | null = null;
  /** The sheet under a point of the view, if any, but for `except` and what is on them. Set by the tools. */
  sheetUnder: ((at: { x: number; y: number }, except: ReadonlySet<ObjectId>) => ObjectId | undefined) | null = null;
  /** A button for the notice that takes `message` (its label and what it does); the notice stack takes it with the message. */
  messageAction: { label: string; /** The command it runs (ADR 0205). */ command?: string; run(): void } | null = null;
  /** Work in progress (app/progress.ts): the notice stack shows it as a progress notice that stays until the work ends. */
  progressNow: { channel: string; text: string; fraction: number | null; cancel?: import("./progress").ProgressCancel } | null = null;
  /** Work that has finished: the progress notices of these channels ("import", "index") are closed (ui/notices.ts). */
  readonly progressDone = new Set<string>();
  /** Another tab holds the writer lease: navigation and selection only. */
  readOnly = false;
  /** The pointer rests over the selection, or presses it: a drag of it may begin. */
  mayDrag = false;
  /** Copies are being made right on their originals, to be dragged off. */
  copying = false;
  /** The copies last made right on their originals (an Alt-drag's): each one's original, and the document's revision before and after. */
  copiedFrom: { of: ReadonlyMap<ObjectId, ObjectId>; was: number; revision: number } | null = null;
  private readonly listeners = new Set<() => void>();

  subscribe(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  changed(): void {
    for (const fn of this.listeners) fn();
  }

  private readonly redrawListeners = new Set<() => void>();
  /** Something only the canvas shows changed (the reveal): the canvas redraws; panels and bars, which a `changed` would rebuild, are left as they are. */
  redraw(): void {
    for (const fn of this.redrawListeners) fn();
  }
  subscribeRedraw(fn: () => void): () => void {
    this.redrawListeners.add(fn);
    return () => this.redrawListeners.delete(fn);
  }

  /** Returns true (and tells the user) when an edit must not happen. */
  blockEdit(): boolean {
    if (!this.readOnly && !this.sourcePick) return false;
    this.message = this.readOnly ? readOnlyLine() : "Choosing for the fill: use what is selected (Enter), or cancel (Esc), first.";
    this.changed();
    return true;
  }

  /** The view is panning or zooming (set by the canvas when that starts and when it rests): the selection's outlines and the bars by it step aside. */
  viewMoving = false;

  /** Something is being dragged on the canvas. A value typed or scrubbed in a field shows as a preview too, and is not this: the bars stay, and the field keeps the focus. */
  get gesturing(): boolean {
    // (a colour tried in the picker or a field is no drag: the bars keep showing what they edit, as for a value typed: "replace")
    const p = this.preview;
    return p.kind !== "none" && p.kind !== "replace" && !(p.kind === "paint" && p.field);
  }

  setTool(t: Tool): void {
    if (t !== this.tool) this.made.clear(); // (another tool: what the last one made is no longer being worked on)
    if ((t === "balloon") !== (this.tool === "balloon")) {
      const now = { fill: this.shapeFill, stroke: this.shapeStroke };
      ({ fill: this.shapeFill, stroke: this.shapeStroke } = this.otherPaint);
      this.otherPaint = now;
    }
    this.tool = t;
    this.scaling = false;
    this.eraser = null;
    this.reshape = null;
    this.heldTool = null;
    this.region = null;
    this.nodeMulti.clear();
    this.changed();
  }

  /**
   * What the tool in use has just made (ADR 0198), one rule for every tool that makes things (shapes, balloons, sheets, paths, texts, notes,
   * and any to come): it is selected and the tool stays. While it is all that is selected, the options edit it, as they would with the Select
   * tool, and what they set is also the tool's own for the next one (`editsMade`); a press on its handles resizes or turns it. Picking
   * anything else ends it. With nothing selected the options are the tool's own.
   */
  readonly made = new Set<ObjectId>();

  /** Select what a tool has just made (the one call every tool that makes things uses). */
  selectMade(ids: Iterable<ObjectId>): void {
    const list = [...ids];
    this.select(list);
    for (const id of list) this.made.add(id);
  }

  /** The options edit the selection: with the Select or Edit nodes tool, or while what is selected is what the tool has just made. */
  get editsSelection(): boolean {
    return this.tool === "select" || this.tool === "node" || (this.selection.size > 0 && [...this.selection].every((id) => this.made.has(id)));
  }

  /** The options edit what the tool has just made (not the Select tool): what they set is also kept for the tool's next one. */
  get editsMade(): boolean {
    return this.tool !== "select" && this.tool !== "node" && this.editsSelection;
  }

  select(ids: Iterable<ObjectId>, additive = false): void {
    this.made.clear();
    if (!additive) {
      this.selection.clear();
      this.gradientFocus = null; // (a new pick starts with the fill's gradient again: the focus was for the shape that was picked)
    }
    this.nodeSel = null;
    this.region = null;
    this.nodeMulti.clear();
    for (const id of ids) this.selection.add(id);
    if (!this.selection.size) this.openMask = null; // (nothing picked: no mask is gone into)
    this.changed();
  }

  /** Ids of objects whose displayed state differs from the document (empty when idle). */
  previewIds(): ReadonlySet<ObjectId> {
    const p = this.preview;
    if (p.kind === "none") return EMPTY;
    if (this.previewSet?.of !== p.ids) this.previewSet = { of: p.ids, ids: new Set(p.ids) };
    return this.previewSet.ids;
  }
  /** The ids of the preview going on, as a set (a list asked about each of thousands of things being moved took a whole frame). */
  private previewSet: { of: readonly ObjectId[]; ids: ReadonlySet<ObjectId> } | null = null;

  /** An object moved as far as what is being moved (as it is when nothing is). */
  movedBy(o: CanvasObject): CanvasObject {
    const p = this.preview;
    if (p.kind !== "move") return o;
    // A displacement only scales between frames: exact shift.
    const L = levelsBetween(o.frame ?? p.frame.space.world, p.frame);
    return translate(o, D.shift(p.dx, -L), D.shift(p.dy, -L));
  }

  /** Apply the active preview to an object (identity when not affected; null when hidden). */
  previewed(o: CanvasObject): CanvasObject | null {
    const p = this.preview;
    if (p.kind === "edit" && this.previewIds().has(o.id)) return null;
    if (p.kind === "replace") return p.objs.get(o.id) ?? o;
    if (p.kind === "paint" && this.previewIds().has(o.id) && o.kind === "path") {
      return { ...o, ...(p.fill !== undefined ? { fill: p.fill } : {}), ...(p.stroke !== undefined ? { stroke: p.stroke } : {}) };
    }
    if (p.kind === "paint" && this.previewIds().has(o.id) && o.kind === "image" && p.stroke !== undefined) {
      const { stroke: _s, ...bare } = o; 
      return p.stroke === null ? bare : { ...bare, stroke: p.stroke, width: o.width ?? Math.max(Math.min(o.w, o.h) / 50, Number.MIN_VALUE) };
    }
    if (p.kind === "nodes" && this.previewIds().has(o.id) && o.kind === "path") {
      const { rot: _turned, ...flat } = o;
      const sub = p.subs?.get(o.id) ?? p.sub;
      return o.base && o.radius !== undefined ? { ...flat, base: sub, sub: roundCorners(sub, o.radius, o.smoothing) } : { ...flat, sub };
    }
    if (p.kind === "move" && this.previewIds().has(o.id)) return this.movedBy(o);
    if (p.kind === "rotate" && this.previewIds().has(o.id)) {
      const pv = pivotOf(o);
      const f = o.frame ?? p.frame.space.world;
      const about = p.about === null ? localToWorld(o, pv.x, pv.y) : f === p.frame ? p.about : expressExactIn(f.space, p.frame, p.about, f);
      return rotateAbout(o, about, p.delta);
    }
    if (p.kind === "scale" && this.previewIds().has(o.id)) {
      const f = o.frame ?? p.frame.space.world;
      const fixed = f === p.frame ? p.fixed : expressExactIn(f.space, p.frame, p.fixed, f);
      return scaleAbout(o, fixed, p.kx, o.kind === "stroke" ? p.kx : p.ky, p.keepWidth, p.keepRadius);
    }
    return o;
  }
}

/** A short key of a selection: its size and a hash of its ids, in order. */
export function selectionKey(sel: ReadonlySet<string>): string {
  let h = 0;
  for (const id of sel) for (let i = 0; i < id.length; i++) h = (Math.imul(h, 31) + id.charCodeAt(i)) | 0;
  return `${sel.size}:${h}`;
}
