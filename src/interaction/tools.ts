import { selectedComicPage, newComicPageFrom, cornerMoved, gutterMoved, gutterTurned, gutterWidened, mergeGutter, pagePer, cutAcross, gutterOf, isComicPage, mergeAt, movedGutter, newComicPage, panelPoly, panelsOf } from "../app/comic";
import { insidePoly } from "../doc/comic";
import { COMIC_HANDLE_REACH_PX, comicHandleAt, comicHandles, gutterUnder, pageToScreen } from "./comic-handles";
import type { ComicHandle, ComicHandles } from "./comic-handles";
import { lookFromChoices } from "../doc/stroke-look";
import type { NavDir } from "./item-navigation";
import { canvasShortcutsActive } from "./shortcut-scope";
import { commands, pressCommand } from "../commands/registry";
import { TOOL_COMMAND } from "../settings/shortcuts";
import * as D from "../core/dyadic";
import type { ScreenPoint, WorldPoint } from "../core/camera";
import { worldToScreen, screenToWorld } from "../core/camera";
import type { ViewState } from "../app/view-state";
import type { EditorState, Tool } from "../app/editor-state";
import type { DocumentStore } from "../doc/document-store";
import type { CanvasObject, ImageObject, ObjectId, PathObject, SheetLayout, StrokeObject, TextObject } from "../doc/model";
import { editSubs, homeObject, newObjectId, pivotOf, serializeObject, strokePoints, stretchable } from "../doc/model";
import type { Paint } from "../doc/paint";
import type { ShapeKind, SubPath } from "../doc/path";
import { holesOf } from "../doc/path-pieces";
import { moveNodes, edgeBetween, deleteVertex, cellAt } from "../doc/network";
import { NODE, SHAPE_NAMES, moveHandle, moveNode, nodeCount, drawnParams, drawnSubs, splitSegment, toggleSmooth, withNode } from "../doc/path";
import { nodesIn, roundCorners } from "../doc/rounding";
import { paramsOf } from "../doc/shape-params";
import { linkDragged } from "../doc/balloon-link";
import { BALLOON_LABELS, balloonDragged, balloonOutline, boxShape, nearOutline, withTailAt, type Box, type BalloonPart } from "../doc/balloon-geometry";
import { DEFAULT_INNER } from "../doc/path";
import { linkAt } from "../text/layout";
import { pictureBox } from "../render/gradient";
import { newInk } from "../render/ink";
import { NODE_REACH_PX, handleGuide, shapeHandles, hitCornerHandle, gradientHandles, gradientHandleLabel, hitGradient, hitNodes, isSmoothNode, localOf, moveGradientHandle, nodesOnScreen, pathTextLabel } from "./path-edit";
import type { GradHandle } from "./path-edit";
import type { Gradient } from "../doc/paint";
import type { Frame } from "../core/frames";
import { depthOf, expressExactIn } from "../core/frames";
import { EdgePan } from "./edge-pan";
import type { EdgeBox } from "./edge-pan";
import { penWidthNow } from "./pen-width";
import { ropeFor, ropeStep } from "./stabilizer";
import { FEELS, HAND_WIDTH, TILT_FULL_DEG } from "./pens";
import { penObjects } from "./pen-strokes";
import { localToWorld, normalizeUnit, restack, rotateAbout, scaleAbout, unionBounds } from "../doc/edit-ops";
import { MAX_SNAP_TARGETS, SNAP_PX, bestSnap } from "./snap";
import { bestGapSnap, type GapSnap } from "./gap-snap";
import { frameBox } from "../render/selection-frame";
import { visibleObjects } from "../render/scene-view";
import { nearestAlong, pathTextGrips, startFor } from "../text/glyph-space";
import { draggedLength, handleLength, layoutHandleAt, layoutHandles, withHandleLength, type LayoutHandle } from "./layout-handles";
import type { FrameIndex } from "../scene/frame-index";
import { cameraIn } from "../scene/frame-index";
import { boxSelect, edgeDistancePx, hitsObject, insideBody, lassoSelect, pickAll, sweepHits } from "../render/hit-test";
import { EDGE_PICK_PX, createReveal, deepPick, isDeepPress, revealHits, revealRowAt } from "./reveal";
import { ancestorsOf, descendantsOf, isContainer, isMaskSheet, rootsOf } from "../doc/containers";
import { erased } from "../doc/pen-edit";
import { planSheetScale } from "../doc/constraints";
import { belongingTo } from "../doc/belongs";
import { cropEdges } from "../doc/crop";
import { itemLabelAt } from "../render/item-label";
import type { ItemLabel } from "../render/item-label";
import type { ProjectedObject, ScreenBox } from "../render/projection";
import { projectObject } from "../render/projection";
import type { Seg, SnapTargets } from "./snap-points";
import { MAX_SNAP_POINTS, MAX_SNAP_SHAPES, snapTargets } from "./snap-points";
import { CANVAS, type Drawing, sheetUnder, sheetView } from "../app/draw-items";
import { mapped, type Parts, partsOf } from "../app/reshape";
import { endPerspective, keyOf, markStep, quadNow, setQuad, show as showPerspective, startPerspective, vanishingPoints } from "../app/perspective";
import type { ExportTarget } from "../app/export-render";
import { cornerTowards, dragQuad, handleAt as holdAt, type Pt, type Quad, towards, vanishing } from "../doc/vanish";
import { warpMap } from "../app/transform-commands";
import { remadePatterns } from "../app/pattern";
import { canRotate, selectedFrame } from "../render/scene-renderer";
import { pointInPolygon } from "../render/geometry2d";
import { TURN, angleFromRadians, cosSin, normAngle, radiansFromAngle } from "../core/angle";
import { formatRatio } from "../app/export-size";
import { PanGesture } from "./navigation";
import { showReplaced, autoLayoutOf, patchAutoLayout, drawSheetOver, finishShapeBuilder, fillGapAt, finishGapFill, attachSelection, commitCornerAt, commitCornerSet, commitCorners, commitShape as commitShapeNumbers, balloonText, setShapeText, setTextStyle, setBalloonLink, commitPaint, deleteSelection, duplicateSelection, previewPaint, redo, undo } from "../app/actions";
import { expandToUnits, groupObjects, isInside, unitsWithin } from "../doc/groups";
import { boolGroupsOf, isResult } from "../doc/boolean-group";
import { cornerCursor, gizmoKeys, inRotateZone, snapAngle, snapAxis, snapStep, ANGLE_STEP, MIN_SCALE, MIN_BOX_PX, cornerIn, shapeOnScreen, shapeSnap, exactLines, boundsIn, linesOf, handleAt, type SnapContext, type CornerRef, type ExactLines, type Edge } from "./tool-geometry";

/**
 * Pointer routing and tool behaviour.
 *
 * Policies (see docs/adr/0003-objects-selection-and-projection.md):
 * - Pen strokes are always new independent objects; drawing over media never
 *   selects, moves, alters or attaches to it.
 * - Navigation (middle button, Space, Hand tool, two-finger touch) only moves
 *   the camera.
 * - Select tool: a stroke under the pointer is selected and can be dragged
 *   immediately. Media must be selected intentionally (a click) before a drag
 *   moves it; dragging from unselected media starts a box selection instead,
 *   so a viewport-filling image is never grabbed by accident.
 * - Alt+click cycles through overlapping objects.
 * - Text tool: a click on a text object edits it, anywhere else starts a new
 *   one. With the Select tool, a double-click on a text object edits it.
 */

/** Pointer travel (CSS px) that turns a press into a drag. */
const LONG_PRESS_MS = 450;
const DRAG_THRESHOLD_PX = 3;
/** Minimum pen sample spacing in CSS px. */
const PEN_MIN_STEP_PX = 0.75;
type Gesture =
  | { kind: "none" }
  | { kind: "pan" }
  | { kind: "pen"; pointerId: number; last: ScreenPoint; tip: ScreenPoint; depth: { levels: bigint; frac: number }; px: number; at: number }
  | { kind: "lasso"; pointerId: number }
  /** The Reshape tool: the line of its brush, or a point of its grid (`handle`) dragged; the items as they were, in px. */
  | { kind: "perspective"; pointerId: number; start: ScreenPoint; quad: Quad; handle: number; parts: Parts; aims: Pt[]; moved: boolean }
  | { kind: "reshape"; pointerId: number; line: ScreenPoint[]; ids: ObjectId[]; parts: Parts | null; handle: number }
  | { kind: "erase"; pointerId: number; last: ScreenPoint; picked: Set<ObjectId>; trail: ScreenPoint[] }
  /** Cropping the picked picture (ADR 0118): a side or corner of its box moves its window of the source. */
  | { kind: "crop"; pointerId: number; base: ImageObject; sides: { l: boolean; r: boolean; t: boolean; b: boolean }; start: ScreenPoint; ppu: number; /** The handle's place, and the edges and lines a cropped edge snaps to (null: snapping off). */ at: ScreenPoint; snap: SnapContext | null }
  | { kind: "press"; pointerId: number; start: ScreenPoint; target: CanvasObject | null; additive: boolean; click?: CanvasObject | null; exact?: boolean }
  | { kind: "move"; pointerId: number; frame: Frame; startWorld: WorldPoint; startScreen: ScreenPoint; ids: ObjectId[]; snap: SnapContext | null; copy?: boolean }
  | { kind: "marquee"; pointerId: number; start: ScreenPoint; additive: boolean }
  | { kind: "text"; pointerId: number; start: ScreenPoint; moved: boolean; snap: SnapContext | null }
  /** Dragging a handle of a path's gradient (ADR 0100). */
  | { kind: "grad"; pointerId: number; id: ObjectId; which: "fill" | "stroke"; handle: GradHandle; g: Gradient }
  /** Dragging the corner radius dot or a star's ratio handle (ADR 0105): `r0` the radius in px and `proj0` where along the corner's bisector the press was. */
  | { kind: "round"; pointerId: number; id: ObjectId; what: "main" | "corner" | "ratio" | "count" | "balloon" | "pathtext"; balloon?: { part: BalloonPart; tail: number }; /** A text along a path's handle, and its lift and the point pressed (local units) when it was taken. */ pathText?: { part: "along" | "lift"; lift0: number; l0: { x: number; y: number } }; snap?: SnapContext | null; index: number; ax: number; ay: number; r0: number; proj0: number; x0: number; start: ScreenPoint; moved: boolean; opened: boolean; timer: number; /** Every picked corner taken along (its radius and the most it can have), by node. */ multi?: ReadonlyMap<number, { r0: number; max: number }> }
  /** The Panel tool on a comic page (ADR 0206): a cut across a panel, a gutter moved, or a click that selects (`target`). */
  | { kind: "comic"; pointerId: number; page: ObjectId; mode: "cut" | "gutter" | "click"; target: ObjectId; start: readonly [number, number]; startScreen: ScreenPoint; found: ReturnType<typeof gutterOf> }
  /** A comic page's gutter or corner handle being dragged (ADR 0206): what the page was at the press, and where on it. */
  | { kind: "comichandle"; pointerId: number; h: ComicHandle; ch: ComicHandles; start: readonly [number, number]; startScreen: ScreenPoint }
  /** Dragging a shape out (Shape tool). */
  | { kind: "shape"; pointerId: number; start: ScreenPoint; /** What a corner being drawn snaps to (null: snapping off). */ snap: SnapContext | null }
  /** A side handle of words in a shape: the shape sets their box, so what it changes is the padding. */
  | { kind: "textpad"; pointerId: number; start: ScreenPoint; edge: Edge; pads: { padX: number; padY: number; padR: number; padB: number }; emPx: number; moved: boolean }
  /** A handle of a sheet's auto layout (ADR 0193): its padding or a gap, from its length at the press. */
  | { kind: "layouthandle"; pointerId: number; start: ScreenPoint; h: LayoutHandle; v0: number; ppu: number; flow: SheetLayout["flow"]; moved: boolean }
  /** A node of the path being built has been placed; dragging pulls its handles out (Path tool). */
  | { kind: "pathnode"; pointerId: number; start: ScreenPoint; dragging: boolean }
  /** A node, a handle or a segment of the selected path (Edit nodes tool); `base` is the path's geometry when the press began. */
  /** Nodes picked together (Shift-click or a lasso) being dragged, over one or several paths (ADR 0145); each path's geometry as the press began. */
  | { kind: "nodes"; pointerId: number; start: ScreenPoint; bases: Map<ObjectId, { po: ProjectedObject; sub: readonly SubPath[]; from: { x: number; y: number } }>; moved: boolean }
  /** Crossing the regions of the Shape builder (ADR 0145). */
  | { kind: "builder"; pointerId: number }
  /** A lasso drawn round nodes of the picked paths (Edit nodes). */
  | { kind: "nodelasso"; pointerId: number; additive: boolean; /** What was under the press: a click without a drag picks it. */ target: CanvasObject | null }
  | { kind: "cornerlasso"; pointerId: number; id: ObjectId; additive: boolean; target: CanvasObject | null }
  | { kind: "node"; pointerId: number; id: ObjectId; what: "point" | "in" | "out" | "seg"; s: number; k: number; t: number; prev: { s: number; k: number } | null; base: readonly SubPath[]; start: ScreenPoint; startLocal: { x: number; y: number }; moved: boolean; smooth: boolean }
  | {
      kind: "scale";
      pointerId: number;
      ids: ObjectId[];
      /** A sheet is among them (ADR 0108): it is resized and what is on it follows its constraints, instead of everything being scaled. */
      sheets: boolean;
      fixed: ScreenPoint;
      frame: Frame;
      fixedWorld: WorldPoint;
      start: ScreenPoint;
      /** Where on the handle the pointer took hold: the edge follows the pointer with this offset, and it is the edge that snaps. */
      grab: ScreenPoint;
      /** The box's middle (Alt resizes about it) and, for a side handle, which side. */
      centre: ScreenPoint;
      edge: Edge | null;
      /** The selection may be stretched, its sides apart (`stretchable`); anything else keeps its proportions. */
      free: boolean;
      /** The box's own axes on screen (its turn): the factors of a resize are along them. */
      axes: { c: number; s: number };
      snap: SnapContext | null;
      /** The box's width and height on screen before the gesture, for the ratio shown while it is resized. */
      size0: { w: number; h: number };
    }
  | {
      kind: "rotate";
      pointerId: number;
      ids: ObjectId[];
      frame: Frame;
      /** null: a single stroke, turning about its own centre. */
      about: WorldPoint | null;
      centre: ScreenPoint;
      start: number;
      /** The single stroke's angle before the gesture (for snapping to whole steps), else 0. */
      rot0: number;
      snap: SnapContext | null;
    };

/** Narrowest box that counts as a drawn text box (screen px); a narrower drag is a click. */
const MIN_TEXT_BOX_PX = 24;

/** The way to make a shape or a sheet from corner `a` to corner `b` without a drag; `own`: the sheet it goes on, and what it has of its own. */
export type MakeShape = (tool: "shape" | "sheet", kind: Exclude<ShapeKind, "balloon">, a: ScreenPoint, b: ScreenPoint, own?: { sheet?: ObjectId; look?: Partial<PathObject> }) => boolean;
/** With Shift, how far (radians) a line may point away from a vanishing point and still go to it. */
const SHIFT_REACH = (8 * Math.PI) / 180;

export interface ToolHooks {
  /** A view that only arranges (a pinned canvas): a double-click there does nothing, whatever is under it (editing is the main canvas's). */
  noDoubleClick?: boolean;
  /** Shift+A: auto layout (ADR 0186) on or off for the picked sheets, or a new sheet that lays out the picked things. */
  autoLayout(): void;
  /** Open the text editor on `target`, or on a new text object at `at` (a click: as wide as its words; a box dragged out: `box.widthPx` wide, `at` its top-left corner). */
  editText(target: TextObject | null, at: WorldPoint, box?: { widthPx: number }): void;
  /** A double-click on a picture or file card (a note's card opens the note to edit). */
  openItem?(assetId: string, objectId: string): void;
  /** The Note tool: a new note file placed here (`at` on the screen, the card `widthPx` wide when a box was dragged), opened to write in. */
  newNote?(at: ScreenPoint, widthPx?: number): void;
  /** The tool a plain key picks (rebindable in Settings, ADR 0049). */
  toolForKey(key: string): Tool | undefined;
  /** How fast the view moves when a drag of objects nears an edge: 1 is 100%, 0 off (Settings > Navigation). */
  edgePanSpeed?(): number;
  /** Whether the Ctrl list scrolls by itself with the pointer on its top or bottom row (Settings). */
  listAutoScroll?(): boolean;
  /** The direction a plain key steps in (W A S D at first; Settings > Shortcuts), if any (ADR 0058, 0072). */
  navForKey(key: string): NavDir | undefined;
  /** Step the selection to a neighbouring item. */
  navigate(dir: NavDir): void;
  /** Alt: bring the selection into view. */
  focusSelection(): void;
  /** The names above the items as last drawn (what you see is what you press). */
  labels(): readonly ItemLabel[];
  /** "#" or "@": search the canvas by name, tag or bookmark (ADR 0060). */
  openSearch(prefix: string): void;
  /**
   * The list to choose from at a point (a long press, or Ctrl+click where there is a choice): what is under it and what the selection holds.
   * `pick` selects a row's things (entering their groups); `onlyIfChoice` (Ctrl+click): open only where nothing pickable is under it but there is something to choose (the selection's
   * items, a hidden or locked thing); `onOpen` runs just before it opens. Whether it opened.
   */
  revealList(at: ScreenPoint, pick: (ids: readonly ObjectId[], enter: readonly string[], additive: boolean) => void, opts: { onlyIfChoice: boolean; onOpen(): void; add?: boolean; touch?: boolean }): boolean;
  /** Takes the way to make a shape or a sheet from corner `a` to corner `b` without a drag (a command's: `item.create`), drawn as the tool draws it. */
  setMaker?(make: MakeShape): void;
  /** Takes the way to move items by px of the view, or scale them about a point of it, without a drag (`item.move`, `item.size`): as a drag of the Select tool does, one undo step. */
  setMover?(mover: { move(ids: readonly ObjectId[], dx: number, dy: number): boolean; scale(ids: readonly ObjectId[], fixed: ScreenPoint, kx: number, ky: number): boolean; scaleAll(ids: readonly ObjectId[], fixed: ScreenPoint, k: number): boolean; rotate(ids: readonly ObjectId[], degrees: number, to: boolean): boolean; nodes(id: ObjectId, sub: readonly SubPath[]): boolean }): void;
  /** Objects dragged off the canvas and let go over something that takes them (a reference window's board, ADR 0207): whether it took them (then they do not move). */
  droppedOff?(ids: readonly ObjectId[], clientX: number, clientY: number): boolean;
  /** How the canvas looks in a box, as a picture: the Reshape tool's preview of a picture in perspective. */
  picture?(t: ExportTarget, w: number, h: number): Promise<HTMLCanvasElement>;
  /** This view is the one in use (several views of canvases: the main one, a pinned one): the keys are its own only then. Default: always. */
  active?(): boolean;
}

/** The canvases the tools draw on, by a key of their own (the main view's, a Pins window's): what `canvas.gesture` changes. */
const gestureDocs = new Map<string, DocumentStore>();
let gestureKeys = 0;
/**
 * What a gesture made (a stroke drawn, a shape, a drag that moved, sized or turned what was picked, an erase): one command at its end, as
 * every change is (ADR 0205), one undo step. Its options are the objects themselves, in the page: the person's alone (an outside caller makes
 * and changes items with item.* instead), and no macro records it.
 */
commands.setProvider("canvas-gestures", () => [{
  id: "canvas.gesture", group: "Canvas", kind: "canvas", title: "Canvas gesture", hint: "A stroke, shape or drag: one undo step", risk: "refused", record: false, why: () => null,
  options: [{ name: "view", type: "text", doc: "the canvas view's key", required: true }, { name: "label", type: "text", doc: "the undo step's name", required: true }, { name: "put", type: "json", doc: "the objects as they are now" }, { name: "remove", type: "ids", doc: "the objects taken out" }, { name: "apply", type: "json", doc: "the gesture's end itself (in the page): what it changes, by the tools' own steps" }],
  exec: (o) => {
    const doc = gestureDocs.get(String(o["view"]));
    if (!doc) return { ok: false, error: "That canvas view is gone." };
    if (typeof o["apply"] === "function") {
      // (listed in the activity by what it changed; nothing, or only commands of its own that are listed themselves: not listed)
      // (a command started inside it, as a key's: its change is that command's, even one listed only when its promise ends)
      const rev = doc.revision, seen = commands.started;
      (o["apply"] as () => void)();
      if (doc.revision === rev || commands.started !== seen) return { ok: true, unseen: true };
      return { ok: true, title: doc.lastTransaction?.label ?? String(o["label"]) };
    }
    const put = (o["put"] ?? []) as readonly CanvasObject[];
    const remove = (o["remove"] ?? []) as readonly ObjectId[];
    if (!Array.isArray(put)) return { ok: false, error: '"put" is a list of objects.' };
    doc.commit(doc.transaction(String(o["label"]), put, remove));
    return { ok: true, changed: put.map((x) => x.id), removed: remove, title: String(o["label"]) }; // (listed by its undo step's name: Draw stroke, Move 2 objects)
  },
}]);

export function attachTools(
  el: HTMLElement,
  view: ViewState,
  doc: DocumentStore,
  index: FrameIndex,
  editor: EditorState,
  hooks: ToolHooks,
): () => void {
  const pan = new PanGesture(view);
  let g: Gesture = { kind: "none" };
  const gestureKey = `view-${++gestureKeys}`;
  gestureDocs.set(gestureKey, doc);
  /** What a gesture made, as the command `canvas.gesture` (ADR 0205). */
  const commit = (label: string, put: readonly CanvasObject[], remove: readonly ObjectId[] = []): void => void pressCommand("canvas.gesture", { view: gestureKey, label, put, remove });
  /** A handler whose changes are the gesture's (ADR 0205): a handle let go, a double-click's words, Alt-drag's copy, a node, a key that ends a mode. */
  const asGesture = <E extends Event>(fn: (e: E) => void) => (e: E): void => void pressCommand("canvas.gesture", { view: gestureKey, label: "Canvas gesture", apply: () => fn(e) });
  /** The view, whatever panels float over it: a drag pans it where the pointer comes near one of its edges. */
  const viewArea = (): EdgeBox => ({ minX: 0, minY: 0, maxX: view.viewport.width, maxY: view.viewport.height });
  // Panning while dragging: with the pointer near an edge of the view, a drag of objects moves the view too, by where the pointer is (what is
  // dragged follows the pointer, past the edge too). What is on the screen moved, so snapping (worked out in screen positions) waits until it stops.
  const edgePan = new EdgePan(
    view,
    () => hooks.edgePanSpeed?.() ?? 1,
    (p) => ({ box: { minX: p.x, minY: p.y, maxX: p.x, maxY: p.y }, area: viewArea() }),
    (p, dx, dy) => {
      if (g.kind !== "move") return false;
      g.startScreen = { ...g.startScreen, x: g.startScreen.x + dx, y: g.startScreen.y + dy };
      g.snap = null;
      updateMove(p);
      return true;
    },
    () => {
      if (g.kind === "move" && editor.snap) g.snap = snapContext(g.ids, g.frame);
    },
  );
  let spaceDown = false;
  // A held Space repeats its keydown; when its keyup went to another window (focus moved while it was down), the repeats stop: no repeat for a while means it is up.
  let spaceAt = 0;
  let spaceRepeats = false; // (only where the system repeats keys: without repeats a long hold is no sign)
  const releaseSpace = (): void => {
    spaceDown = false;
    el.classList.remove("is-hand");
  };
  const spaceHeld = (): boolean => {
    if (spaceDown && spaceRepeats && performance.now() - spaceAt > 1000) releaseSpace();
    return spaceDown;
  };
  let cycleIndex = 0;
  /** Last position of every pointer that is down, for handing touches to navigation. */
  const active = new Map<number, { p: ScreenPoint; touch: boolean; s0: ScreenPoint }>();
  // Touch gestures (ADR 0152): a quick tap with two fingers is undo and with three is redo (the view is put back where it was: a tap may jiggle the pan and zoom).
  // While one finger drags a handle (resize, rotate), the other fingers are the keys: one more finger held down is Shift, two more are Alt.
  let tap: { t: number; last: number; count: number; moved: boolean; cam: typeof view.camera } | null = null;
  const extras = new Set<number>();
  /** When the last touch with more than one finger ended: a finger that comes down right after it is a tap left over, not a pen stroke or a click. */
  let multiEndAt = -Infinity;
  const AFTER_MULTI_MS = 350;
  let touchShift = false;
  let touchAlt = false;
  let modTimer = 0;
  let lastMove: PointerEvent | null = null;
  /** A tap: the last finger down and up again within TAP_MS, the whole touch within TAP_ALL_MS (fingers land one after the other: three take longer than two). */
  const TAP_MS = 400;
  const TAP_ALL_MS = 1000;
  const TAP_SLOP_PX = 24;
  const KEY_HOLD_MS = 250;
  /** The drags that read Shift and Alt as they go (resize, rotate, drawing a shape, moving a node): a finger resting beside the dragging one is the key for them. */
  const keyedGesture = (): boolean => {
    if (g.kind === "scale" || g.kind === "rotate") return true; // (a handle is taken on purpose)
    if (g.kind !== "shape" && g.kind !== "text" && g.kind !== "node") return false;
    // a shape or box being drawn, a node being moved: once the finger has travelled (before that a second finger is a two-finger tap or a pinch)
    const a = active.get(g.pointerId);
    return !!a && Math.hypot(a.p.x - a.s0.x, a.p.y - a.s0.y) > TAP_SLOP_PX;
  };
  /** Shift and Alt of an event, or of the fingers resting beside the dragging one (one place for all the drags). */
  const keys = (e: { shiftKey: boolean; altKey: boolean }): { shift: boolean; alt: boolean } => ({ shift: e.shiftKey || touchShift, alt: e.altKey || touchAlt });
  const touchFlash = (text: string): void => {
    navigator.vibrate?.(12);
    editor.message = text;
    editor.changed();
  };

  /** Where the pointer was last (canvas px): where a move lets go, to find the frame it lands in. */
  let pointer: ScreenPoint = { x: 0, y: 0 };
  const local = (e: { clientX: number; clientY: number }): ScreenPoint => {
    return (pointer = view.pointOn(el, e));
  };
  /** A screen point in the coordinates of the camera's frame (`view.frame`). */
  const world = (s: ScreenPoint): WorldPoint => screenToWorld(view.camera, view.viewport, s);
  /** A screen point in the coordinates of frame `f` (exact; the camera may have rebased since `f` was chosen). */
  const worldIn = (s: ScreenPoint, f: Frame): WorldPoint => (view.frame === f ? world(s) : expressExactIn(f.space, view.frame, world(s), f));
  /** An object the view is inside of: coarse ones that cover it, or any whose body is under the centre and the four corners. */
  const fillsView = (po: ProjectedObject): boolean => {
    if (po.cover) return true;
    const { width: w, height: h } = view.viewport;
    return [[w / 2, h / 2], [2, 2], [w - 2, 2], [2, h - 2], [w - 2, h - 2]].every(([x, y]) => hitsObject(po, x!, y!, 0));
  };
  /** The objects the pointer can act on (all visible ones, minus those that fill the view when that option is on). */
  const visible = (at?: ScreenPoint) => {
    // Inside a boolean group the members are what a pointer reaches, not the group's result (ADR 0103).
    // (`at`: only what may be under that point, for the pointer's outline on every move: not every curve in view, B55)
    const all = visibleObjects(doc, index, null, view.frameCamera, view.viewport, undefined, { entered: editor.entered, mode: "pick", also: editor.selection }, undefined, at && { minX: at.x, minY: at.y, maxX: at.x, maxY: at.y }, !!at);
    return editor.ignoreFilling ? all.filter((po) => !fillsView(po)) : all;
  };
  /** What a click, lasso or box can take: locked objects are drawn but cannot be picked (ADR 0021). */
  const unlocked = (list: readonly ProjectedObject[]): ProjectedObject[] => list.filter((po) => !po.obj.locked);
  /** The innermost sheet (ADR 0108) holding the point, other than `except` and what is inside them: where a new or moved object is put. */
  const sheetAt = (x: number, y: number, except: ReadonlySet<ObjectId> = new Set()): PathObject | null => {
    const list = visible({ x, y });
    for (let i = list.length - 1; i >= 0; i--) {
      const po = list[i]!;
      const o = po.obj;
      if (!isContainer(o) || o.hidden || o.locked || except.has(o.id) || (o.parent !== undefined && except.has(o.parent))) continue;
      if (po.clip && !po.clip.every((c) => insideBody(c, x, y))) continue;
      if (insideBody(po, x, y)) return o;
    }
    return null;
  };
  editor.sheetUnder = (at, except) => sheetAt(at.x, at.y, except)?.id;
  const nextPageName = (): string => {
    let n = 0;
    for (const o of doc.all()) if (isComicPage(o)) n = Math.max(n, Number(/^Page (\d+)$/.exec(o.name ?? "")?.[1] ?? 0));
    return `Page ${n + 1}`;
  };
  // ---- the Panel tool on a comic page (ADR 0206)
  /** The comic page under a point, where the point is on it (its units), and the panel there if any. */
  const comicAt = (s: ScreenPoint): { page: PathObject; po: ProjectedObject; at: [number, number]; panel: PathObject | null } | null => {
    const list = visible();
    for (let i = list.length - 1; i >= 0; i--) {
      const po = list[i]!;
      const o = po.obj;
      if (!isComicPage(o) || o.hidden || o.locked || !insideBody(po, s.x, s.y)) continue;
      const l = localOf(po, s.x, s.y);
      const at: [number, number] = [l.x, l.y];
      const panel = panelsOf(doc, o).find((p) => !p.hidden && insidePoly(panelPoly(doc, o, p), at)) ?? null;
      return { page: o, po, at, panel };
    }
    return null;
  };
  const startComicPress = (s: ScreenPoint, e: PointerEvent): boolean => {
    const hit = comicAt(s);
    if (!hit || editor.blockEdit()) return false;
    const reach = 10 / hit.po.proj.ppu; // (a gutter is found within 10 px of the pointer)
    // a gutter is moved by a drag on it; anywhere else on the page (a panel, the margin), or with Alt, a drag is a knife's cut, at any angle
    const found = hit.panel || e.altKey ? null : gutterOf(doc, hit.page, hit.at, reach);
    g = { kind: "comic", pointerId: e.pointerId, page: hit.page.id, mode: found ? "gutter" : "cut", target: hit.panel?.id ?? hit.page.id, start: hit.at, startScreen: s, found };
    return true;
  };
  /** A press on a comic page's handle (ADR 0206), with the Select or the Panel tool. */
  const startComicHandle = (e: PointerEvent, s: ScreenPoint): boolean => {
    if (editor.blockEdit()) return false;
    const ch = comicHandles(doc, editor, visible());
    const h = ch && comicHandleAt(ch.handles, s.x, s.y);
    if (!ch || !h) return false;
    const l = localOf(ch.po, s.x, s.y);
    g = { kind: "comichandle", pointerId: e.pointerId, h, ch, start: [l.x, l.y], startScreen: s };
    return true;
  };
  const updateComicHandle = (gc: Extract<Gesture, { kind: "comichandle" }>, s: ScreenPoint, e: PointerEvent, final: boolean): void => {
    const { ch, h } = gc;
    const po = visible().find((p) => p.obj.id === ch.page.id) ?? ch.po;
    const l = localOf(po, s.x, s.y);
    let to: [number, number] = [l.x, l.y];
    const far = Math.hypot(s.x - gc.startScreen.x, s.y - gc.startScreen.y) >= DRAG_THRESHOLD_PX;
    let next: PathObject[] | null = null, label = "";
    if (h.what === "corner") {
      const k = ch.panels.findIndex((p) => p.id === h.panel);
      next = k < 0 ? null : cornerMoved(doc, ch.page, ch.panels, ch.polys, k, h.index, to);
      label = "Corner";
    } else {
      const gu = ch.gutters[h.gutter]!;
      if (h.what === "move") {
        const d = (to[0] - gc.start[0]) * gu.nx + (to[1] - gc.start[1]) * gu.ny;
        next = gutterMoved(doc, ch.page, ch.panels, ch.polys, gu, d);
        label = "Gutter";
      } else if (h.what === "width") {
        // a grip pulled out widens this gutter, half on each side; pushed in narrows it
        const d = ((to[0] - gc.start[0]) * gu.nx + (to[1] - gc.start[1]) * gu.ny) * h.side;
        const width = Math.max(0, gu.width + 2 * d);
        next = gutterWidened(doc, ch.page, ch.panels, ch.polys, gu, width);
        label = `Gutter ${(width / pagePer(ch.page, 10)).toFixed(1)}%`;
      } else {
        const fixed = gu.ends[h.end === 0 ? 1 : 0];
        // Shift: the gutter at a step of 15 degrees
        if (keys(e).shift) to = snapAngle(fixed, to);
        next = gutterTurned(doc, ch.page, ch.panels, ch.polys, gu, fixed, to);
        label = `Gutter ${Math.round((((Math.atan2(to[1] - fixed[1], to[0] - fixed[0]) * 180) / Math.PI) + 360) % 180)}°`;
      }
    }
    if (!final) {
      if (!far) return;
      editor.handleLabel = { x: s.x, y: s.y, text: next ? label : `${label}: a panel would fold` };
      return showReplaced(editor, next ?? []);
    }
    editor.preview = { kind: "none" };
    editor.handleLabel = null;
    if (far && next) commit(h.what === "corner" ? "Move the panel's corner" : h.what === "move" ? "Move the gutter" : h.what === "width" ? "Gutter width" : "Turn the gutter", next);
    // a click on a gutter's middle handle chooses that gutter (again: lets it go): the Gutter field is then its alone
    if (!far && h.what === "move") {
      const gu = ch.gutters[h.gutter]!, ids = (es: readonly { panel: number }[]): string[] => [...new Set(es.map((x) => ch.panels[x.panel]!.id))];
      const pick = { page: ch.page.id, a: ids(gu.a), b: ids(gu.b) };
      editor.comicGutter = JSON.stringify(editor.comicGutter) === JSON.stringify(pick) ? null : pick;
    }
    editor.changed();
  };
  const updateComic = (gc: Extract<Gesture, { kind: "comic" }>, s: ScreenPoint, e: PointerEvent, final: boolean): void => {
    const page = doc.get(gc.page) as PathObject | undefined;
    const po = page && visible().find((p) => p.obj.id === page.id);
    const far = Math.hypot(s.x - gc.startScreen.x, s.y - gc.startScreen.y) >= DRAG_THRESHOLD_PX;
    const done = (): void => {
      editor.preview = { kind: "none" };
      editor.guides = null;
      editor.changed();
    };
    if (!page || !po || gc.mode === "click" || !far) {
      if (final) {
        done();
        if (!far && doc.get(gc.target)) editor.select([gc.target]);
      }
      return;
    }
    const l = localOf(po, s.x, s.y);
    let to: [number, number] = [l.x, l.y];
    if (gc.mode === "cut") {
      // Shift: straight across, down, or at 45 degrees
      if (keys(e).shift) to = snapAngle(gc.start, to, Math.PI / 4);
      // let go in the panel it started in: that panel, along the line; else every panel the stroke crosses
      const started = doc.get(gc.target) as PathObject | undefined;
      const inOne = started && started.id !== page.id && insidePoly(panelPoly(doc, page, started), to);
      if (!final) {
        // only the knife while it is drawn: its line across the page and the gutter it leaves; the panels change when it is let go
        const a = pageToScreen(po, gc.start[0], gc.start[1]), b = pageToScreen(po, to[0], to[1]);
        const dx = b[0] - a[0], dy = b[1] - a[1], len = Math.hypot(dx, dy) || 1, box = po.box;
        let t0 = -Infinity, t1 = Infinity;
        for (const [d, lo, hi, o] of [[dx / len, box.minX, box.maxX, a[0]], [dy / len, box.minY, box.maxY, a[1]]] as const) {
          if (Math.abs(d) < 1e-12) continue;
          const [p0, p1] = [(lo - o) / d, (hi - o) / d];
          t0 = Math.max(t0, Math.min(p0, p1));
          t1 = Math.min(t1, Math.max(p0, p1));
        }
        if (!(t0 < t1)) [t0, t1] = [0, len];
        const gutterPx = (pagePer(page, isComicPage(page) ? page.container.comic.gutter : 0) * po.proj.ppu) / 2;
        editor.comicKnife = { a: [a[0] + (dx / len) * t0, a[1] + (dy / len) * t0], b: [a[0] + (dx / len) * t1, a[1] + (dy / len) * t1], half: gutterPx };
        const deg = Math.round((((Math.atan2(to[1] - gc.start[1], to[0] - gc.start[0]) * 180) / Math.PI) + 360) % 180);
        editor.handleLabel = { x: s.x, y: s.y, text: `Cut ${deg}° · gutter ${((isComicPage(page) ? page.container.comic.gutter : 0) / 10).toFixed(1)}%` };
        return editor.changed();
      }
      editor.comicKnife = null;
      editor.handleLabel = null;
      const next = cutAcross(doc, page, gc.start, to, inOne ? started : undefined);
      done();
      if (next) {
        commit("Cut panels", next);
        editor.select(next.filter((o) => isContainer(o) && o.parent === page.id).map((o) => o.id));
      } else {
        editor.message = "That cut leaves no room for two panels.";
        editor.changed();
      }
      return;
    }
    if (!gc.found) return;
    const d = (to[0] - gc.start[0]) * gc.found.g.nx + (to[1] - gc.start[1]) * gc.found.g.ny;
    const next = movedGutter(doc, page, gc.found, d);
    if (!final) return void (next && showReplaced(editor, next));
    done();
    if (next) commit("Move the gutter", next);
  };
  const nextSheetName = (): string => {
    let n = 0;
    for (const o of doc.all()) if (isContainer(o)) n = Math.max(n, Number(/^Sheet (\d+)$/.exec(o.name ?? "")?.[1] ?? 0));
    return `Sheet ${n + 1}`;
  };
  const textAt = (s: ScreenPoint): TextObject | null =>
    (pickAll(unlocked(visible()), s.x, s.y).find((po) => po.obj.kind === "text")?.obj as TextObject | undefined) ?? null;

  /**
   * Select what the user picked, widened to whole groups (at the level they are working at).
   * Picking something outside the group they entered leaves that group.
   */
  // Reveal (interaction/reveal.ts, ADR 0149): Ctrl held over the canvas on Select (and Edit nodes and Lasso, ADR 0153) shows the outline of everything under the pointer.
  const reveal = createReveal(editor, () => g.kind === "none" && (effectiveTool() === "select" || effectiveTool() === "node" || effectiveTool() === "lasso"), () => hooks.listAutoScroll?.() ?? false);
  const hasThingsOn = (sheet: CanvasObject): boolean => {
    for (const k of doc.all()) if (k.parent === sheet.id && !k.hidden) return true;
    return false;
  };
  /**
   * What a plain click picks, and what the pointer outlines before it (as design tools do with frames): the thing on top. A sheet on the canvas
   * itself lets the click through to what is on it (its empty body is ground). A sheet on another sheet is picked first, as a frame in a frame
   * is, unless something on it is picked already (the click stays at that level); a double click goes one sheet deeper (`into`). A comic
   * page's panels and a mask sheet keep their own rules.
   */
  /** In a group that has not been gone into. */
  const inClosedGroup = (o: CanvasObject): boolean => !!o.groups?.length && (!isInside(o, editor.entered) || o.groups.length > editor.entered.length);
  const clickPick = (vis: readonly ProjectedObject[], s: ScreenPoint, into?: ObjectId): CanvasObject | null => {
    const hit = pickAll(unlocked(vis), s.x, s.y)[0]?.obj ?? null;
    if (!hit) return null;
    const get = (id: ObjectId): CanvasObject | undefined => doc.get(id);
    // (a selected sheet is opened too: a click on what is on it picks that thing, as in a selected frame)
    const open = new Set<ObjectId>(into ? [into] : []);
    for (const id of editor.selection) {
      const o = doc.get(id);
      if (o && isContainer(o)) open.add(o.id);
      if (o) for (const a of ancestorsOf(get, o)) open.add(a.id);
    }
    const chain = [...ancestorsOf(get, hit).reverse(), ...(isContainer(hit) ? [hit] : [])]; // (outermost first)
    // A sheet in a group is picked as the group's other things are: the group whole, until it is gone into (a double-click) or something on the
    // sheet is what is selected.
    const outer = chain[0];
    if (outer && inClosedGroup(outer) && !([...editor.selection].some((id) => { const o = doc.get(id); return !!o && o.id !== outer.id && inside(o, outer.id); }) && !editor.selection.has(outer.id))) return outer;
    const panel = (c: CanvasObject): boolean => c.parent !== undefined && !!(doc.get(c.parent) as PathObject | undefined)?.container?.comic;
    for (let i = 1; i < chain.length; i++) {
      const c = chain[i]!;
      if (!open.has(c.id) && !isMaskSheet(c) && !panel(c)) return c;
    }
    // A thing that covers the whole of its unopened sheet (a picture larger than it) picks the sheet: there is no sheet left to click.
    const sheet = hit.parent !== undefined ? doc.get(hit.parent) : undefined;
    const sid = sheet?.id;
    if (sheet && sid !== undefined && isContainer(sheet) && !open.has(sid) && !sheet.container.mask && !panel(sheet)) {
      const hb = vis.find((po) => po.obj.id === hit.id)?.box, sb = vis.find((po) => po.obj.id === sid)?.box;
      if (hb && sb && hb.minX <= sb.minX + 1 && hb.minY <= sb.minY + 1 && hb.maxX >= sb.maxX - 1 && hb.maxY >= sb.maxY - 1) return sheet;
    }
    // (the empty part of a sheet with things on it is ground, unless the sheet is the one selected: a click there keeps it)
    const picked = editor.selection.has(hit.id);
    return isContainer(hit) && !isMaskSheet(hit) && hasThingsOn(hit) && !picked ? null : hit;
  };
  /** What a click would pick under the pointer, outlined (worked out once a frame, not on every move); nothing while something else goes on. */
  const setHover = (ids: ReadonlySet<ObjectId> | null): void => {
    const same = ids === editor.hoverIds || (!!ids && !!editor.hoverIds && ids.size === editor.hoverIds.size && [...ids].every((i) => editor.hoverIds!.has(i)));
    if (same) return;
    editor.hoverIds = ids;
    // (a group: one box, its bounds, as design tools outline a hovered group; members in a frame of their own keep their outlines)
    const members = ids && ids.size > 1 ? [...ids].map((id) => doc.get(id)).filter((x): x is CanvasObject => !!x) : [];
    // (all in one frame: the box is in its coordinates, drawn through its camera)
    const box = members.length > 1 && members.every((x) => x.frame === members[0]!.frame) ? unionBounds(members) : null;
    editor.hoverBox = box && (members[0]!.frame ? { ...box, frame: members[0]!.frame } : box);
    editor.redraw();
  };
  let hoverPoint: ScreenPoint | null = null;
  let hoverFrame = 0;
  const hoverAt = (p: ScreenPoint | null): void => {
    hoverPoint = p;
    if (!p) {
      cancelAnimationFrame(hoverFrame);
      hoverFrame = 0;
      return setHover(null);
    }
    hoverFrame ||= requestAnimationFrame(() => {
      hoverFrame = 0;
      const at = hoverPoint;
      if (!at || g.kind !== "none") return setHover(null);
      const named = itemLabelAt(hooks.labels(), at.x, at.y);
      const o = named ? doc.get(named.id) : clickPick(visible(at), at);
      // (what a selected sheet carries is selected with it but has no box of its own: it is outlined as anything else)
      const own = (id: ObjectId): boolean => { const x = doc.get(id); return editor.selection.has(id) && !(x && ancestorsOf((i) => doc.get(i), x).some((a) => editor.selection.has(a.id))); };
      const ids = o && !own(o.id) ? expandToUnits(doc.ordered(), [maskAbove(o) ?? o], editor.entered) : [];
      // (a sheet is outlined, not each thing on it, as design tools outline a frame: one outline to draw on every frame, not hundreds)
      const unit = new Set(ids);
      const tops = ids.filter((id) => { const x = doc.get(id); return !x || !ancestorsOf((i) => doc.get(i), x).some((a) => unit.has(a.id)); });
      setHover(ids.length && !ids.every(own) ? new Set(tops) : null);
    });
  };
  /** Enter: from a sheet to what is on it (a mask is gone into). Shift+Enter: from what is on a sheet back to the sheet. */
  const intoSheet = (): boolean => {
    const sheets = [...editor.selection].map((id) => doc.get(id)).filter((o): o is CanvasObject => isContainer(o));
    if (sheets.length !== 1) return false;
    const c = sheets[0]!;
    const kids = [...doc.all()].filter((k) => k.parent === c.id && !k.hidden && !k.locked);
    if (!kids.length) return false;
    if (isMaskSheet(c)) editor.openMask = c.id;
    editor.select(kids.map((k) => k.id));
    return true;
  };
  const outOfSheet = (): boolean => {
    const parents = new Set([...editor.selection].map((id) => doc.get(id)?.parent));
    const only = parents.size === 1 ? [...parents][0] : undefined;
    const sheet = only !== undefined ? doc.get(only) : undefined;
    if (!sheet || !isContainer(sheet) || editor.selection.has(sheet.id)) return false;
    editor.openMask = null;
    editor.select(expandToUnits(doc.ordered(), [sheet], editor.entered));
    return true;
  };
  /** The outermost clipping mask above `o` that has not been gone into: what is on a mask is one unit with it. */
  const maskAbove = (o: CanvasObject): CanvasObject | null => {
    let top: CanvasObject | null = null;
    for (let p = o; p.parent !== undefined; ) {
      const s = doc.get(p.parent);
      if (!s) break;
      if (isMaskSheet(s) && editor.openMask !== s.id) top = s;
      p = s;
    }
    return top;
  };
  const inside = (o: CanvasObject, sheetId: string): boolean => {
    for (let p: CanvasObject | undefined = o; p; p = p.parent !== undefined ? doc.get(p.parent) : undefined) if (p.id === sheetId) return true;
    return false;
  };
  /** Select these, widened to whole groups (a click); with `poly` (a marquee or lasso on screen), a group only when all of it is inside it. */
  const pick = (ids: readonly ObjectId[], additive = false, poly?: ArrayLike<number>): void => {
    let picked = ids.map((id) => doc.get(id)).filter((o): o is CanvasObject => !!o);
    if (editor.openMask && !picked.every((o) => inside(o, editor.openMask!))) editor.openMask = null; // (picking away from the mask leaves it)
    picked = [...new Map(picked.map((o) => { const m = maskAbove(o) ?? o; return [m.id, m] as const; })).values()];
    if (editor.entered.length && !picked.every((o) => isInside(o, editor.entered))) editor.entered = [];
    editor.select(poly ? unitsWithin(doc.ordered(), picked, editor.entered, (o) => withinShape(o, poly)) : expandToUnits(doc.ordered(), picked, editor.entered), additive);
  };
  /** Whether all of an object (seen or too small to draw) lies inside a shape on screen; one out of the view does not. */
  const withinShape = (o: CanvasObject, poly: ArrayLike<number>): boolean => {
    const cam = cameraIn(view.frameCamera, o.frame ?? doc.space.world);
    const b = cam && projectObject(o, cam, view.viewport, { keepTiny: true })?.box;
    return !!b && [[b.minX, b.minY], [b.maxX, b.minY], [b.maxX, b.maxY], [b.minX, b.maxY]].every(([x, y]) => pointInPolygon(x!, y!, poly));
  };

  /**
   * What a selection box takes of sheets, as design tools' frames: a sheet all in it, or with nothing on it, is taken whole; of one it only
   * reaches, what it touches on it; but once one sheet is taken whole, so is every other it reaches. A sheet in a group not gone into: the group.
   */
  const boxed = (ids: readonly ObjectId[], poly: ArrayLike<number>): ObjectId[] => {
    const objs = ids.map((id) => doc.get(id)).filter((o): o is CanvasObject => !!o);
    if (!objs.some((o) => isContainer(o) || o.parent !== undefined)) return [...ids];
    const holds = new Set([...doc.all()].flatMap((o) => (o.parent !== undefined && !o.hidden ? [o.parent] : [])));
    const isSheet = (o: CanvasObject): boolean => isContainer(o) && !isMaskSheet(o);
    const whole = (o: CanvasObject): boolean => !holds.has(o.id) || withinShape(o, poly);
    const sheetsWhole = objs.some((o) => isSheet(o) && o.parent === undefined && whole(o));
    const out = new Set<ObjectId>();
    for (const o of objs) {
      const root = ancestorsOf((id) => doc.get(id), o).at(-1) ?? o;
      if (isSheet(root) && (inClosedGroup(root) || sheetsWhole)) out.add(root.id);
      else if (!isSheet(o) || whole(o)) out.add(o.id);
    }
    return [...out];
  };

  // ---- object eraser (ADR 0022) ------------------------------------------
  /** What a swipe will remove: the touched objects, widened to whole groups or not; locked members never. */
  const erasing = (picked: ReadonlySet<ObjectId>): Set<ObjectId> => {
    const objs = [...picked].map((id) => doc.get(id)).filter((o): o is CanvasObject => !!o);
    const ids = editor.eraseWholeGroups ? expandToUnits(doc.ordered(), objs, []) : objs.map((o) => o.id);
    return new Set(ids.filter((id) => !doc.get(id)?.locked));
  };

  /** Extend a swipe to `to`: every unlocked visible object the brush touches along the way is taken once. */
  const sweep = (gs: Extract<Gesture, { kind: "erase" }>, to: ScreenPoint): void => {
    const items = unlocked(visible());
    const r = editor.eraserPx / 2;
    let added = false;
    if (gs.trail.length < 20_000) gs.trail.push(to);
    for (const po of items) {
      if (editor.eraseParts && doc.get(po.obj.id)?.kind !== "stroke") continue; // (parts of a stroke only: everything else is left alone)
      if (!gs.picked.has(po.obj.id) && sweepHits(po, gs.last.x, gs.last.y, to.x, to.y, r)) {
        gs.picked.add(po.obj.id);
        added = true;
      }
    }
    gs.last = to;
    const boxes = editor.eraser?.boxes ?? [];
    const taken = added ? erasing(gs.picked) : null;
    const next = taken ? items.filter((po) => taken.has(po.obj.id)).map((po) => ({ ...po.box })) : boxes;
    editor.eraser = { at: to, boxes: next };
  };

  /** Cut what the brush swept out of the strokes it touched (ADR 0111): each stroke becomes the pieces that are left, in one undo step. */
  const erasePartsOf = (gs: Extract<Gesture, { kind: "erase" }>): void => {
    if (editor.blockEdit()) return;
    const puts: CanvasObject[] = [];
    const removes: ObjectId[] = [];
    const items = new Map(visible().map((po) => [po.obj.id, po]));
    for (const id of gs.picked) {
      const po = items.get(id);
      const o = po && doc.get(po.obj.id); // (itself: what is drawn of it may be the shape its pen makes)
      if (!po || !o || o.kind !== "stroke" || o.locked || po.cover || !(po.proj.ppu > 0) || !Number.isFinite(po.proj.ppu)) continue;
      const reach = editor.eraserPx / 2 / po.proj.ppu;
      const left = erased(o, reach, gs.trail.map((p) => localOf(po, p.x, p.y)));
      if (!left) continue;
      removes.push(o.id);
      puts.push(...left.map((s) => normalizeUnit(s)));
    }
    if (!removes.length) return;
    commit("Erase part of a stroke", puts, removes);
    for (const id of removes) editor.selection.delete(id);
  };

  // ---- reshape (push, smudge, soften, a warp grid) -----------------------------------------------------
  const RESHAPE_GRID = 4;
  const here = (): Drawing => ({ doc, editor, view, index });
  /** The warp grid over the selection, its points even; null when nothing that can be bent is selected. */
  const evenGrid = (): { cols: number; points: number[][]; parts: Parts } | null => {
    const parts = editor.selection.size ? partsOf(here(), [...editor.selection]) : null;
    if (!parts || typeof parts === "string") return null;
    const b = parts.all, n = RESHAPE_GRID;
    return { cols: n, parts, points: Array.from({ length: n * n }, (_, i) => [b.minX + ((b.maxX - b.minX) * (i % n)) / (n - 1), b.minY + ((b.maxY - b.minY) * Math.floor(i / n)) / (n - 1)]) };
  };
  /** What the drag asks of `item.warp`, in px of the view. */
  const warpAsked = (gs: Extract<Gesture, { kind: "reshape" }>): Record<string, unknown> => {
    const grid = editor.reshape?.grid;
    if (gs.handle >= 0 && grid) return { grid: Array.from({ length: grid.points.length / grid.cols }, (_, j) => grid.points.slice(j * grid.cols, (j + 1) * grid.cols)) };
    return { push: gs.line.map((p) => [p.x, p.y]), radius: editor.reshapePx / 2, strength: editor.reshapeStrength };
  };
  const warpedNow = (gs: Extract<Gesture, { kind: "reshape" }>): { title: string; put: CanvasObject[] } | null => {
    const w = gs.parts && (gs.handle >= 0 || gs.line.length > 1) ? warpMap(gs.parts.all, warpAsked(gs)) : null;
    return w && typeof w !== "string" ? { title: w.title, put: mapped(here(), gs.parts!, w.to, w.cut) } : null;
  };
  const startReshape = (e: PointerEvent, s: ScreenPoint): void => {
    const mode = editor.reshapeMode, gs: Extract<Gesture, { kind: "reshape" }> = { kind: "reshape", pointerId: e.pointerId, line: [s], ids: [], parts: null, handle: -1 };
    if (mode === "grid") {
      const grid = evenGrid(), at = grid ? grid.points.findIndex((p) => Math.hypot(p[0]! - s.x, p[1]! - s.y) <= COMIC_HANDLE_REACH_PX) : -1;
      if (!grid || at < 0) {
        // (a press elsewhere chooses what the grid is over)
        const hit = pickAll(unlocked(visible(s)).filter((po) => !isContainer(po.obj)), s.x, s.y)[0];
        editor.select(hit ? expandToUnits(doc.ordered(), [hit.obj], []) : []);
        editor.reshape = { at: null, grid: evenGrid() };
        return editor.changed();
      }
      editor.reshape = { at: null, grid: { cols: grid.cols, points: grid.points } };
      Object.assign(gs, { ids: [...editor.selection], parts: grid.parts, handle: at });
    } else {
      editor.reshape = { at: s, grid: null };
      if (mode === "push") {
        // (the selection, or with none what is under the brush)
        const r = editor.reshapePx / 2;
        gs.ids = editor.selection.size ? [...editor.selection] : unlocked(visible()).filter((po) => !isContainer(po.obj) && !(po.obj.kind === "image" && po.obj.media) && sweepHits(po, s.x, s.y, s.x, s.y, r)).map((po) => po.obj.id);
        const parts = gs.ids.length ? partsOf(here(), gs.ids) : "There is nothing under the brush to push.";
        if (typeof parts === "string") { editor.message = parts; return editor.changed(); }
        gs.parts = parts;
      }
    }
    g = gs;
    editor.changed();
  };
  const moveReshape = (gs: Extract<Gesture, { kind: "reshape" }>, to: ScreenPoint): void => {
    const last = gs.line.at(-1)!;
    if (gs.handle >= 0 && editor.reshape?.grid) {
      const grid = editor.reshape.grid;
      editor.reshape = { at: null, grid: { ...grid, points: grid.points.map((p, i) => (i === gs.handle ? [to.x, to.y] : p)) } };
      gs.line = [gs.line[0]!, to];
    } else {
      editor.reshape = { at: to, grid: null };
      if (Math.hypot(to.x - last.x, to.y - last.y) >= 2 && gs.line.length < 2000) gs.line.push(to);
    }
    if (!gs.parts) return;
    const now = warpedNow(gs);
    if (now?.put.length) editor.preview = { kind: "replace", ids: now.put.map((o) => o.id), objs: new Map(now.put.map((o) => [o.id, o])) };
  };
  const endReshape = (gs: Extract<Gesture, { kind: "reshape" }>, at: ScreenPoint): void => {
    editor.preview = { kind: "none" };
    const moved = gs.line.length > 1;
    if (gs.parts) {
      // (a picture becomes a new one, its file made: the command's own work. Shapes are changed as any drag's are, on a pinned canvas too)
      if (moved && gs.parts.pictures.length && !hooks.noDoubleClick) void pressCommand("item.warp", { ids: gs.ids, ...inSheet(CANVAS, warpAsked(gs)) });
      else { const now = moved ? warpedNow(gs) : null; if (now?.put.length) commit(now.title, now.put); }
    } else if (!hooks.noDoubleClick) {
      const s = gs.line[0]!, sheet = sheetUnder(here(), s.x, s.y) ?? CANVAS;
      const { push, radius } = inSheet(sheet, { push: gs.line.map((p) => [p.x, p.y]), radius: editor.reshapePx / 2 });
      void pressCommand("picture.smudge", { points: push, radius, strength: editor.reshapeStrength, as: editor.reshapeMode === "soften" ? "soften" : "pull", sheet });
    }
    editor.reshape = { at: editor.reshapeMode === "grid" ? null : at, grid: editor.reshapeMode === "grid" ? evenGrid() : null };
  };
  /** Px of the view as px of a sheet (or of the canvas at 100%): what a command is told, the same whatever the view shows when it runs. */
  const inSheet = (sheet: ObjectId, o: Record<string, unknown>): Record<string, unknown> => {
    const v = sheetView(here(), sheet)!, far = (at: readonly number[]): number[] => { const w = worldIn({ x: at[0]!, y: at[1]! }, v.camera.f), p = worldToScreen({ center: { x: v.camera.x, y: v.camera.y }, zi: 0, zf: 0 } as Parameters<typeof worldToScreen>[0], view.viewport, w); return [p.x, p.y]; };
    const deep = (p: unknown): unknown => (Array.isArray(p) ? (typeof p[0] === "number" ? far(p as number[]) : p.map(deep)) : p), a = far([0, 0]), b = far([1000, 0]);
    return { ...o, sheet, ...(o["push"] ? { push: deep(o["push"]), radius: (Number(o["radius"]) * Math.hypot(b[0]! - a[0]!, b[1]! - a[1]!)) / 1000 } : {}), ...(o["grid"] ? { grid: deep(o["grid"]) } : {}), ...(o["corners"] ? { corners: deep(o["corners"]) } : {}) };
  };

  // ---- perspective by hand (src/app/perspective.ts) ---------------------------------------------------------
  /** The vanishing points of the guides on the canvas, in px of the view (none with the magnet off or Ctrl held). */
  const aimsNow = (e: { ctrlKey: boolean; metaKey: boolean }): Pt[] => (editor.snap && !e.ctrlKey && !e.metaKey ? vanishingPoints(here()).flatMap((v) => v.points) : []);
  const endWork = (apply: boolean): void => endPerspective(here(), apply, commit, (ids, corners) => {
    const key = keyOf(editor);
    // (a picture becomes a new one, its file made: the command's own work; it is then what is selected, as the one it was of is hidden)
    void Promise.resolve(pressCommand("item.transform", { ids, ...inSheet(CANVAS, { corners: corners.map((p) => [...p]) }) })).then(() => {
      if (keyOf(editor) !== key) return;
      const now = [...editor.selection].flatMap((id) => { const o = doc.get(id); return o && !o.hidden ? [id] : []; });
      if (now.length !== editor.selection.size) editor.select(now);
    });
  });
  let refused = "";
  /** What is selected is in hand while the Reshape tool is in perspective: taken up when it is picked, applied when it is left. */
  const syncPerspective = (): void => {
    if (g.kind === "perspective") return;
    const on = editor.tool === "reshape" && editor.reshapeMode === "perspective", w = editor.perspective, near = on ? editor.perspectiveNear : null;
    if (!on && !w) return;
    const key = keyOf(editor);
    if (w && (!on || w.key !== key)) return endWork(true); // (it says so: this runs again)
    if (w && (near || (!w.past.length && w.revision !== doc.revision))) endWork(false);
    if (editor.perspective) { if (editor.perspective.past.length && editor.preview.kind === "none" && g.kind === "none") showPerspective(here()); return; }
    const of = `${key} ${doc.revision}`;
    if (!on || !editor.selection.size || of === refused) return;
    editor.perspectiveNear = null;
    const wrong = editor.blockEdit() ? "" : startPerspective(here(), near ?? undefined, hooks.noDoubleClick ? undefined : hooks.picture);
    refused = wrong === null ? "" : of;
    if (wrong) editor.message = wrong;
    editor.changed();
  };
  const startPlane = (e: PointerEvent, s: ScreenPoint): void => {
    const w = editor.perspective, quad = quadNow(here()), at = quad ? holdAt(quad, [s.x, s.y], e.pointerType === "touch" ? 2 * COMIC_HANDLE_REACH_PX : COMIC_HANDLE_REACH_PX) : -1;
    if (!w || !quad || at < 0) {
      // (a press elsewhere applies it and chooses what is next)
      const hit = pickAll(unlocked(visible(s)).filter((po) => !isContainer(po.obj)), s.x, s.y)[0];
      return editor.select(hit ? expandToUnits(doc.ordered(), [hit.obj], []) : []);
    }
    const parts = partsOf(here(), w.ids);
    if (typeof parts === "string") { editor.message = parts; return endWork(false); }
    g = { kind: "perspective", pointerId: e.pointerId, start: s, quad, handle: at, parts, aims: aimsNow(e), moved: false };
  };
  const movePlane = (gs: Extract<Gesture, { kind: "perspective" }>, s: ScreenPoint, e: PointerEvent): void => {
    if (!gs.moved && Math.hypot(s.x - gs.start.x, s.y - gs.start.y) < DRAG_THRESHOLD_PX) return;
    if (!gs.moved) (gs.moved = true), markStep(here());
    const from: Pt = [gs.start.x, gs.start.y], even = keys(e).shift, free = e.ctrlKey || e.metaKey;
    let to: Pt = [s.x, s.y], q = dragQuad(gs.quad, gs.handle, from, to, even);
    if (gs.aims.length && !free && !even) {
      const grab = (p: Pt): Pt => [p[0] + from[0] - held[0], p[1] + from[1] - held[1]]; // (the press is beside the middle of what it holds: that is what lands)
      const held = gs.handle < 4 ? gs.quad[gs.handle]! : (vanishing(gs.quad)[gs.handle - 8] ?? from);
      const on = gs.handle < 4 ? cornerTowards(q, gs.handle, gs.aims) : gs.handle === 8 || gs.handle === 9 ? (gs.aims.find((p) => { const now = vanishing(q)[gs.handle - 8]; return now && Math.hypot(now[0] - p[0], now[1] - p[1]) <= 2 * COMIC_HANDLE_REACH_PX; }) ?? null) : null;
      if (on) (to = grab(on)), (q = dragQuad(gs.quad, gs.handle, from, to));
    }
    setQuad(here(), q, gs.parts);
  };

  const cancelGesture = (): void => {
    if (g.kind === "perspective" && g.moved) editor.perspective?.back();
    editor.eraser = null;
    editor.reshape = null;
    editor.preview = { kind: "none" };
    editor.draft = null;
    editor.draftDone = [];
    editor.shapeDraft = null;
    editor.lasso = null;
    editor.marquee = null;
    editor.guides = null;
    g = { kind: "none" };
    editor.changed();
  };

  const effectiveTool = (): Tool => (spaceHeld() ? "hand" : editor.tool);

  // ---- pen --------------------------------------------------------------
  const penPoint = (s: ScreenPoint, e?: PointerEvent, last?: { t: number; p: ScreenPoint }): void => {
    const d = editor.draft!;
    // Extra input for the pens that use it: pressure where the device has it, and speed.
    if (d.pressure) d.pressure.push(e && e.pointerType !== "mouse" && e.pressure > 0 ? e.pressure : 0);
    if (d.tilt) {
      const tx = e && e.pointerType === "pen" ? e.tiltX : 0, ty = e && e.pointerType === "pen" ? e.tiltY : 0;
      d.tilt.push(Math.min(1, Math.hypot(tx, ty) / TILT_FULL_DEG));
      d.tiltAz!.push(Math.atan2(ty, tx));
    }
    if (d.speed) d.speed.push(e && last && e.timeStamp > last.t ? Math.hypot(s.x - last.p.x, s.y - last.p.y) / (e.timeStamp - last.t) : 0);
    const w = worldIn(s, d.frame);
    // Local units relative to the stroke anchor (exact difference, then one rounding).
    d.points.push(
      D.toNumber(D.shift(D.sub(w.x, d.anchor.x), -d.unit)),
      D.toNumber(D.shift(D.sub(w.y, d.anchor.y), -d.unit)),
    );
  };

  /**
   * Pen follows zoom: once the width the pen should have, on the canvas, differs from this piece's by
   * a quarter level, finish the piece and continue the line from its last point as a new one.
   */
  const SPLIT_LOG2 = 0.25;
  const splitIfZoomed = (g: Extract<Gesture, { kind: "pen" }>): void => {
    const d = editor.draft!;
    if (!editor.followZoom || d.points.length < 2) return;
    const depth = depthOf(view.frameCamera);
    const px = penWidthNow(editor.penWidthPx, editor.lock, depth);
    const dz = Number(depth.levels - g.depth.levels) + (depth.frac - g.depth.frac);
    const drift = Math.log2(px / g.px) - dz; // log2 of (width the pen should have) / (this piece's width), on the canvas
    if (Number.isFinite(drift) && Math.abs(drift) < SPLIT_LOG2) return;
    const n = d.points.length;
    const at = { x: D.add(d.anchor.x, D.shift(D.fromNumber(d.points[n - 2]!), d.unit)), y: D.add(d.anchor.y, D.shift(D.fromNumber(d.points[n - 1]!), d.unit)) };
    const cam = view.camera;
    editor.draftDone.push(d);
    editor.draft = {
      frame: view.frame,
      anchor: view.frame === d.frame ? at : expressExactIn(d.frame.space, d.frame, at, view.frame),
      unit: -cam.zi,
      points: [0, 0],
      width: (px / 2 ** cam.zf) * HAND_WIDTH[d.kind],
      px: 1 / 2 ** cam.zf,
      color: d.color,
      kind: d.kind,
      ...(d.taper ? { taper: d.taper } : {}), ...(d.wobble ? { wobble: d.wobble } : {}),
      ...(d.pressure ? { pressure: [0], speed: [0] } : {}),
      ...(d.tilt ? { tilt: [0], tiltAz: [0] } : {}),
    };
    g.depth = depth;
    g.px = px;
  };

  /** Where the last stroke ended (its frame and world point): a Shift-press of the pen draws a straight line on from it. */
  let penEnd: { frame: Frame; at: WorldPoint } | null = null;
  /** An own brush is so many times as large as the pen's size. */
  const BRUSH_SIZE = 10;
  const commitPen = (): void => {
    const pieces = [...editor.draftDone, ...(editor.draft ? [editor.draft] : [])];
    editor.draft = null;
    editor.draftDone = [];
    if (!pieces.length || pieces[pieces.length - 1]!.points.length < 2) return;
    const last = pieces[pieces.length - 1]!, n = last.points.length;
    penEnd = { frame: last.frame, at: { x: D.add(last.anchor.x, D.shift(D.fromNumber(last.points[n - 2]!), last.unit)), y: D.add(last.anchor.y, D.shift(D.fromNumber(last.points[n - 1]!), last.unit)) } };
    if (editor.ownBrush && !editor.maskEdit && !hooks.noDoubleClick) {
      // (an own brush: its items along the line, made by the command an agent has too)
      const line = pieces.flatMap((d) => { const o: number[][] = []; for (let i = 0; i < d.points.length; i += 2) { const cam = cameraIn(view.frameCamera, d.frame); if (!cam) continue; const p = worldToScreen(cam, view.viewport, { x: D.add(d.anchor.x, D.shift(D.fromNumber(d.points[i]!), d.unit)), y: D.add(d.anchor.y, D.shift(D.fromNumber(d.points[i + 1]!), d.unit)) }), press = d.pressure?.[i / 2] ?? 0; o.push(press ? [p.x, p.y, press] : [p.x, p.y]); } return o; });
      if (!line.length) return;
      const sheet = sheetStart ?? CANVAS, { push, radius } = inSheet(sheet, { push: line, radius: editor.penWidthPx * BRUSH_SIZE });
      return void pressCommand("brush.paint", { brush: editor.ownBrush.id, points: (push as number[][]).map((p, i) => (line[i]!.length > 2 ? [p[0], p[1], line[i]![2]] : p)), size: radius, ...editor.ownBrush.set, sheet });
    }
    const z = doc.topZ();
    const grouped = penObjects(doc, pieces, z, sheetStart);
    if (!grouped.length) return;
    // Painting a brush mask: the strokes are part of the mask, in its ink, and cut nothing on their own.
    const m = editor.maskEdit;
    const made = m ? grouped.map((o) => ({ ...o, ...(o.kind === "stroke" ? { color: m.ink } : {}), isMask: true as const, groups: [...m.groups, ...(o.groups ?? [])] }) as CanvasObject) : grouped;
    const mark = doc.lastTransaction;
    commit(m ? "Paint the mask" : "Draw stroke", made);
    if (!m) repeated(mark, made.map((o) => o.id), "Draw stroke");
  };
  /** With symmetry on: what was just drawn in its other places too, in the same undo step. */
  const repeated = (mark: typeof doc.lastTransaction, ids: readonly ObjectId[], label: string): void => {
    const s = editor.symmetry, cam = s && cameraIn(view.frameCamera, s.frame);
    if (!s || !cam || hooks.noDoubleClick) return;
    const p = worldToScreen(cam, view.viewport, s.at), { push } = inSheet(CANVAS, { push: [[p.x, p.y]], radius: 1 });
    if (pressCommand("item.symmetry", { ids, at: (push as number[][])[0], parts: s.parts, mirror: s.mirror, sheet: CANVAS })) doc.joinSince(mark, label);
  };

  // ---- shapes and paths (ADR 0099) ---------------------------------------
  /** A screen point as local units of an anchor in frame `frame` (exact difference, then one rounding). */
  const localIn = (frame: Frame, anchor: WorldPoint, unit: number, s: ScreenPoint): { x: number; y: number } => {
    const w = worldIn(s, frame);
    return { x: D.toNumber(D.shift(D.sub(w.x, anchor.x), -unit)), y: D.toNumber(D.shift(D.sub(w.y, anchor.y), -unit)) };
  };
  /** Local units that make one screen pixel at `s` (to measure a distance on screen in a draft's own units). */
  const localPerPx = (frame: Frame, anchor: WorldPoint, unit: number, s: ScreenPoint): number => {
    const a = localIn(frame, anchor, unit, s);
    const b = localIn(frame, anchor, unit, { x: s.x + 1, y: s.y });
    return Math.hypot(b.x - a.x, b.y - a.y);
  };
  const paintOf = (c: Paint | null): Paint | null => (typeof c === "string" ? newInk(c) : c); // (the default ink becomes the canvas's readable ink when a shape is made: the colour stored is the colour seen)

  /** The box of a shape dragged by (dx, dy) from its start: Shift keeps it square (a line: to 45 degree steps), Alt grows it from the start as its centre. */
  const shapeBox = (kind: ShapeKind, dx: number, dy: number, shift: boolean, alt: boolean): { bx: number; by: number; bw: number; bh: number } => {
    if (kind === "line") {
      if (shift) {
        const a = Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) * (Math.PI / 4);
        const len = Math.hypot(dx, dy);
        dx = len * Math.cos(a);
        dy = len * Math.sin(a);
      }
      return alt ? { bx: -dx, by: -dy, bw: 2 * dx, bh: 2 * dy } : { bx: 0, by: 0, bw: dx, bh: dy };
    }
    let w = Math.abs(dx);
    let h = Math.abs(dy);
    if (shift) w = h = Math.max(w, h);
    if (alt) return { bx: -w, by: -h, bw: 2 * w, bh: 2 * h };
    return { bx: dx < 0 ? -w : 0, by: dy < 0 ? -h : 0, bw: w, bh: h };
  };

  /** The frame a shape, frame or stroke being drawn started in (ADR 0108). */
  let sheetStart: ObjectId | undefined;
  const startShape = (s0: ScreenPoint, e: PointerEvent): void => {
    if (editor.blockEdit()) return;
    // (the first corner catches a corner, an edge, a middle or a grid line of what is there: Ctrl held draws where the press is)
    const snap = editor.snap && !(e.ctrlKey || e.metaKey) ? snapContext([], view.frame, true) : null;
    const s = snapPoint(s0, snap);
    const cam = view.camera;
    const width = editor.shapeWidthPx / 2 ** cam.zf;
    editor.shapeDraft = {
      frame: view.frame,
      anchor: world(s),
      unit: -cam.zi,
      kind: editor.tool === "sheet" || editor.tool === "panel" ? "rect" : editor.tool === "balloon" ? "balloon" : editor.shapeKind,
      bx: 0,
      by: 0,
      bw: 0,
      bh: 0,
      sides: editor.shapeSides,
      tips: editor.shapeTips,
      fill: editor.tool === "sheet" || editor.tool === "panel" ? "#ffffff" : editor.tool === "balloon" ? (paintOf(editor.shapeFill) ?? "#ffffff") : editor.shapeKind === "line" ? null : paintOf(editor.shapeFill),
      stroke: editor.tool === "sheet" ? null : editor.tool === "panel" || (editor.tool === "balloon" && editor.shapeStroke === null) ? (paintOf(editor.shapeStroke) ?? "#000000") : editor.shapeKind === "line" && editor.shapeStroke === null ? newInk("#1f2329") : paintOf(editor.shapeStroke),
      width,
    };
    sheetStart = sheetAt(s.x, s.y)?.id;
    g = { kind: "shape", pointerId: e.pointerId, start: s, snap };
    editor.changed();
  };

  /** The shape of a box being made or resized, as a ratio (width : height), beside the pointer: one label for resizing and every drawing tool. */
  const showRatio = (s: ScreenPoint, w: number, h: number): void => {
    editor.handleLabel = w > 0 && h > 0 && Number.isFinite(w / h) ? { x: s.x, y: s.y, text: formatRatio(w / h) } : null;
  };
  const updateShape = (s0: ScreenPoint, e: PointerEvent): void => {
    const d = editor.shapeDraft;
    if (!d) return;
    // (the dragged corner snaps as a resized one does; a square or one drawn from its middle keeps the corner the pointer gives)
    // (a text or note box being dragged out snaps as a shape does: its outline shows where it will be)
    const sn = (g.kind === "shape" || g.kind === "text") && !(e.ctrlKey || e.metaKey) && !keys(e).shift && !keys(e).alt ? g.snap : null;
    const s = snapPoint(s0, sn);
    // (a line with Shift goes to the vanishing point of a guide it nearly points at, else at a step of 45 degrees)
    const aim = d.kind === "line" && keys(e).shift && g.kind === "shape" ? towards([g.start.x, g.start.y], [s.x, s.y], aimsNow(e), SHIFT_REACH) : null;
    const l = localIn(d.frame, d.anchor, d.unit, aim ? ({ x: aim[0], y: aim[1] } as ScreenPoint) : s);
    const box = shapeBox(d.kind, l.x, l.y, keys(e).shift && !aim, keys(e).alt);
    // (a page made from a saved comic page style keeps its shape: as wide as dragged)
    const ratio = editor.tool === "panel" ? editor.comicStyle?.ratio : undefined;
    if (ratio && box.bw !== 0) {
      const h = Math.abs(box.bw) / ratio;
      box.by = keys(e).alt ? -h / 2 : l.y < 0 ? -h : 0;
      box.bh = h;
    }
    editor.shapeDraft = { ...d, ...box };
    // (a line has no shape to give: only boxes show their ratio)
    if (d.kind !== "line") showRatio(s, Math.abs(box.bw), Math.abs(box.bh));
    editor.changed();
  };

  const shapeObject = (d: NonNullable<typeof editor.shapeDraft>, z: number): PathObject => ({
    id: newObjectId(),
    kind: "path",
    ...(d.frame === doc.space.world ? {} : { frame: d.frame }),
    anchor: d.anchor,
    unit: d.unit,
    z,
    opacity: 1,
    attachmentTargetId: null,
    sub: drawnSubs(d.kind, d.bx, d.by, d.bw, d.bh, d.sides, d.tips),
    ...(drawnParams(d.kind, d.bx, d.by, d.bw, d.bh, d.sides, d.tips) ? { params: drawnParams(d.kind, d.bx, d.by, d.bw, d.bh, d.sides, d.tips)! } : {}),
    fill: d.fill,
    stroke: d.stroke,
    width: d.width,
    ...lookFromChoices(editor.shapeJoin, editor.shapeCap, editor.shapeAlign, d.kind === "rect" || d.kind === "polygon" || d.kind === "star" ? "miter" : undefined, editor.shapeDash),
    shape: d.kind,
  });

  /** What the shape being made by a command has of its own (its name, its opacity, a sheet's paint). */
  let ownLook: Partial<PathObject> = {};
  const commitShape = (s: ScreenPoint, cancelled: boolean, e: PointerEvent, start: ScreenPoint): void => {
    updateShape(s, e);
    editor.guides = null;
    editor.handleLabel = null;
    const d = editor.shapeDraft;
    editor.shapeDraft = null;
    // A press without a drag makes nothing (a stray click must not leave a shape behind).
    if (cancelled || !d || Math.hypot(s.x - start.x, s.y - start.y) < DRAG_THRESHOLD_PX || !(Math.abs(d.bw) > 0 || Math.abs(d.bh) > 0)) return;
    const drawn = shapeObject(d, doc.topZ() + 1);
    if (editor.tool === "panel") {
      // a comic page: a sheet, laid out in panels as the tool's options say (ADR 0206)
      const { shape: _s, params: _p, ...plain } = drawn;
      const sheet = homeObject(normalizeUnit(sheetStart && doc.get(sheetStart) ? { ...plain, shape: "rect", stroke: null, container: { clip: true }, name: nextPageName(), parent: sheetStart } : { ...plain, shape: "rect", stroke: null, container: { clip: true }, name: nextPageName() }), doc.space) as PathObject;
      // (its panels' border: the tool's outline, as the Appearance section sets it; black when it has none, as comic panels are, on any
      // canvas: they lie on a white page, where the dark canvas's light ink would be grey)
      const made = editor.comicStyle ? newComicPageFrom(doc, sheet, editor.comicStyle) : newComicPage(doc, sheet, editor.comic, { stroke: paintOf(editor.shapeStroke) ?? "#000000", width: d.width });
      commit("Make a comic page", made);
      editor.selectMade([made[0]!.id]);
      return;
    }
    const made: PathObject = { ...(editor.tool === "sheet" ? { ...drawn, stroke: null, container: { clip: true }, name: nextSheetName() } : drawn), ...ownLook };
    const obj = homeObject(normalizeUnit(sheetStart && doc.get(sheetStart) ? { ...made, parent: sheetStart } : made), doc.space);
    // A sheet drawn over objects takes the ones wholly inside it that are at its level (not on another sheet, unless the sheet is drawn on that one).
    if (editor.tool === "sheet") {
      const cam = cameraIn(view.frameCamera, obj.frame ?? doc.space.world);
      const sb = cam && projectObject(obj, cam, view.viewport, { keepTiny: true })?.box;
      const level = (o: CanvasObject): ObjectId | undefined => (o.parent !== undefined && doc.get(o.parent) ? o.parent : undefined);
      const here = sheetStart && doc.get(sheetStart) ? sheetStart : undefined;
      if (sb) {
        const inside = visible().filter((po) => {
          const b = po.box;
          return !po.cover && !po.obj.hidden && !po.obj.locked && level(po.obj) === here && b.minX >= sb.minX - 0.5 && b.minY >= sb.minY - 0.5 && b.maxX <= sb.maxX + 0.5 && b.maxY <= sb.maxY + 0.5;
        });
        const all = doc.ordered();
        const taken = expandToUnits(all, inside.map((po) => po.obj), []).map((id) => doc.get(id)).filter((o): o is CanvasObject => !!o && !o.locked);
        const roots = rootsOf(taken).filter((o) => level(o) === here);
        if (roots.length) return drawSheetOver(doc, editor, obj as PathObject, roots);
      }
    }
    const mark = doc.lastTransaction, label = editor.tool === "sheet" ? "Draw sheet" : `Draw ${SHAPE_NAMES[d.kind].toLowerCase()}`;
    commit(label, [obj]);
    if (editor.tool === "shape") repeated(mark, [obj.id], label);
    editor.selectMade([obj.id]); // (the tool stays; its handles, a balloon's tail too, work on it: madeHandlePress)
  };

  /** What the Scale tool scales: the items, all that is on their sheets, and the words of their shapes. */
  const wholeOf = (ids: readonly ObjectId[]): ObjectId[] => {
    const all = [...doc.all()], set = new Set([...ids, ...descendantsOf(all, new Set(ids.filter((id) => isContainer(doc.get(id)))))]);
    return [...set, ...belongingTo(all, set).filter((o) => o.kind === "text").map((o) => o.id)];
  };

  hooks.setMover?.((() => {
    // (as a drag commits, without taking the items into the sheet under the pointer: a command keeps where each item belongs)
    const apply = (label: string, preview: EditorState["preview"], ids: readonly ObjectId[]): boolean => {
      editor.preview = preview;
      try {
        const n = ids.map((id) => doc.get(id)).filter((o): o is CanvasObject => !!o).map((o) => homeObject(editor.previewed(o)!, doc.space));
        editor.preview = { kind: "none" };
        commit(label, n);
        return true;
      } catch (e) {
        editor.preview = { kind: "none" };
        editor.message = `Could not apply that change: ${(e as Error).message}`;
        editor.changed();
        return false;
      }
    };
    // (a sheet carries what is on it, as a drag does)
    const carried = (ids: readonly ObjectId[]): ObjectId[] => [...new Set([...ids, ...descendantsOf(doc.all(), new Set(ids.filter((id) => isContainer(doc.get(id)))))])];
    return {
      move: (ids, dx, dy) => {
        if (g.kind !== "none" || editor.blockEdit()) return false;
        const all = carried(ids);
        const a = worldIn({ x: 0, y: 0 }, view.frame), b = worldIn({ x: dx, y: dy }, view.frame);
        return apply(ids.length === 1 ? `Move ${doc.get(ids[0]!)?.kind ?? "item"}` : `Move ${ids.length} objects`, { kind: "move", ids: all, frame: view.frame, dx: D.sub(b.x, a.x), dy: D.sub(b.y, a.y) }, all);
      },
      scale: (ids, fixed, kx, ky) => {
        if (g.kind !== "none" || editor.blockEdit()) return false;
        const all = carried(ids);
        return apply("Resize", { kind: "scale", ids: all, frame: view.frame, fixed: worldIn(fixed, view.frame), kx, ky, keepWidth: editor.lock !== null, keepRadius: editor.lockRadius }, all);
      },
      scaleAll: (ids, fixed, k) => {
        if (g.kind !== "none" || editor.blockEdit()) return false;
        const all = wholeOf(ids);
        return apply("Scale", { kind: "scale", ids: all, frame: view.frame, fixed: worldIn(fixed, view.frame), kx: k, ky: k }, all);
      },
      // (`to`: each to that angle about its own middle; else all of them by it, about their middle together; what is on a sheet turns with it)
      rotate: (ids, degrees, to) => {
        if (g.kind !== "none" || editor.blockEdit()) return false;
        const turn = angleFromRadians((degrees * Math.PI) / 180);
        const roots = rootsOf(ids.map((id) => doc.get(id)).filter((o): o is CanvasObject => !!o && !o.locked));
        if (!roots.length) return false;
        const put: CanvasObject[] = [];
        const turned = (set: readonly ObjectId[], frame: Frame, about: WorldPoint, delta: number): void => {
          for (const id of set) {
            const o = doc.get(id);
            if (!o) continue;
            const f = o.frame ?? doc.space.world;
            put.push(homeObject(rotateAbout(o, f === frame ? about : expressExactIn(f.space, frame, about, f), delta), doc.space));
          }
        };
        if (to) for (const o of roots) {
          const pv = pivotOf(o);
          turned(wholeOf([o.id]), o.frame ?? doc.space.world, localToWorld(o, pv.x, pv.y), normAngle(turn - (o.rot ?? 0)));
        }
        else {
          const frame = roots[0]!.frame ?? doc.space.world;
          const b = unionBounds(roots.map((o) => ((o.frame ?? doc.space.world) === frame ? o : ({ ...o, frame, anchor: expressExactIn(frame.space, o.frame ?? doc.space.world, o.anchor, frame) } as CanvasObject))))!;
          const one = roots.length === 1 ? pivotOf(roots[0]!) : null; // (one turns about its own middle, as its handle turns it)
          turned(wholeOf(roots.map((o) => o.id)), frame, one ? localToWorld(roots[0]!, one.x, one.y) : { x: D.shift(D.add(b.min.x, b.max.x), -1), y: D.shift(D.add(b.min.y, b.max.y), -1) }, turn);
        }
        commit(roots.length === 1 ? "Rotate" : `Rotate ${roots.length} objects`, put);
        return true;
      },
      nodes: (id, sub) => {
        const o = doc.get(id);
        if (g.kind !== "none" || editor.blockEdit() || o?.kind !== "path" || o.locked) return false;
        const { shape: _s, initial: _i, ...path } = o;
        commitSub(o.container ? o : path, sub, "Edit nodes");
        return true;
      },
    };
  })());
  hooks.setMaker?.((tool, kind, a, b, own = {}) => {
    if (g.kind !== "none" || editor.blockEdit()) return false;
    const was = { tool: editor.tool, kind: editor.shapeKind };
    editor.tool = tool;
    editor.shapeKind = kind;
    // (Ctrl held: no snapping, the corners are where the command says)
    const ev = { ctrlKey: true, metaKey: false, shiftKey: false, altKey: false, pointerId: -1 } as PointerEvent;
    try {
      startShape(a, ev);
      if (own.sheet !== undefined) sheetStart = own.sheet;
      ownLook = own.look ?? {};
      commitShape(b, false, ev, a);
    } finally {
      ownLook = {};
      g = { kind: "none" };
      editor.tool = was.tool;
      editor.shapeKind = was.kind;
      editor.changed();
    }
    return true;
  });

  // The Path tool: a click adds a corner, a drag pulls a smooth node's handles out, a click on the first node closes the path;
  // Enter or a double-click ends it open.
  let pathSheet: ObjectId | undefined;
  /** Where the next node of the path goes: the pointer, or with Shift at a step of 45 degrees from the last node. */
  const pathPoint = (d: NonNullable<typeof editor.pathDraft>, s: ScreenPoint, shift: boolean): { x: number; y: number } => {
    const l = localIn(d.frame, d.anchor, d.unit, s);
    if (!shift || d.n.length < NODE) return l;
    const b = d.n.length - NODE;
    const from: Pt = [d.n[b]!, d.n[b + 1]!], aims = aimsNow({ ctrlKey: false, metaKey: false }).map(([ax, ay]): Pt => { const p = localIn(d.frame, d.anchor, d.unit, { x: ax, y: ay } as ScreenPoint); return [p.x, p.y]; });
    const [x, y] = towards(from, [l.x, l.y], aims, SHIFT_REACH) ?? snapAngle(from, [l.x, l.y], Math.PI / 4);
    return { x, y };
  };
  const startPathNode = (s: ScreenPoint, e: PointerEvent): void => {
    if (editor.blockEdit()) return;
    let d = editor.pathDraft;
    if (!d) {
      pathSheet = sheetAt(s.x, s.y)?.id;
      const cam = view.camera;
      d = editor.pathDraft = { frame: view.frame, anchor: world(s), unit: -cam.zi, n: [], cursor: null, fill: paintOf(editor.shapeFill), stroke: paintOf(editor.shapeStroke), width: editor.shapeWidthPx / 2 ** cam.zf };
    }
    const l = pathPoint(d, s, keys(e).shift);
    if (d.n.length >= 3 * NODE) {
      const reach = 8 * localPerPx(d.frame, d.anchor, d.unit, s);
      if (Math.hypot(l.x - d.n[0]!, l.y - d.n[1]!) <= reach) {
        commitPath(true);
        return;
      }
    }
    d.n.push(l.x, l.y, l.x, l.y, l.x, l.y);
    d.cursor = l;
    g = { kind: "pathnode", pointerId: e.pointerId, start: s, dragging: false };
    editor.changed();
  };

  const dragPathHandle = (s: ScreenPoint, shift: boolean): void => {
    const d = editor.pathDraft;
    if (!d || g.kind !== "pathnode") return;
    const b = d.n.length - NODE;
    const x = d.n[b]!;
    const y = d.n[b + 1]!;
    const p = localIn(d.frame, d.anchor, d.unit, s);
    const [hx, hy] = shift ? snapAngle([x, y], [p.x, p.y]) : [p.x, p.y]; // (Shift: the handle's angle in steps of 15 degrees)
    const l = { x: hx, y: hy };
    // The handle follows the pointer; the other side mirrors it (a smooth node).
    d.n[b + 4] = l.x;
    d.n[b + 5] = l.y;
    d.n[b + 2] = 2 * x - l.x;
    d.n[b + 3] = 2 * y - l.y;
    d.cursor = l;
    editor.changed();
  };

  /** End the path being built: closed (the first node was clicked) or open. Fewer than two nodes make nothing. */
  const commitPath = (closed: boolean): void => {
    const d = editor.pathDraft;
    editor.pathDraft = null;
    g = { kind: "none" };
    if (!d || d.n.length < 2 * NODE) {
      editor.changed();
      return;
    }
    // A closed path is a shape to fill; an open one is a line (its fill is dropped), and never goes unpainted.
    const stroke = d.stroke ?? (closed ? null : newInk("#1f2329"));
    const obj: PathObject = {
      id: newObjectId(),
      kind: "path",
      ...(d.frame === doc.space.world ? {} : { frame: d.frame }),
      anchor: d.anchor,
      unit: d.unit,
      z: doc.topZ() + 1,
      opacity: 1,
      attachmentTargetId: null,
      sub: [{ n: d.n, closed }],
      fill: closed ? d.fill : null,
      stroke,
      width: d.width,
      ...lookFromChoices(editor.shapeJoin, editor.shapeCap, closed ? editor.shapeAlign : "centre", closed ? "miter" : undefined, editor.shapeDash),
      ...(pathSheet && doc.get(pathSheet) ? { parent: pathSheet } : {}),
    };
    const made = homeObject(normalizeUnit(obj), doc.space);
    const mark = doc.lastTransaction;
    commit(closed ? "Draw closed path" : "Draw path", [made]);
    repeated(mark, [made.id], "Draw path");
    editor.selectMade([made.id]);
    editor.changed();
  };

  // The Edit nodes tool.
  const nodeTarget = (): { po: ProjectedObject; o: PathObject } | null => {
    if (editor.selection.size !== 1) return null;
    const po = visible().find((p) => editor.selection.has(p.obj.id));
    return po && po.obj.kind === "path" && !po.cover && !po.obj.locked ? { po, o: po.obj } : null;
  };
  /** What a gradient is edited on: the one picked path, or the result of a boolean group picked whole (whose paint is the group's own). */
  const gradientTarget = (): { po: ProjectedObject; o: PathObject } | null => {
    // (a balloon's words selected: its handles are still the balloon's)
    if (editor.selection.size === 1) {
      const t = doc.get([...editor.selection][0]!);
      const shape = t?.kind === "text" ? t.inShape?.shape : undefined;
      const po = shape !== undefined && (doc.get(shape) as PathObject | undefined)?.params?.balloon ? visible().find((p) => p.obj.id === shape) : undefined;
      if (po && po.obj.kind === "path" && !po.cover && !po.obj.locked) return { po, o: po.obj };
    }
    const one = nodeTarget();
    if (one) return one;
    // a picture (ADR 0153): its corner radius and its outline's gradient, on its box as a rectangle path
    if (editor.selection.size === 1) {
      const pic = visible().find((p) => editor.selection.has(p.obj.id));
      if (pic && pic.obj.kind === "image" && !pic.cover && !pic.obj.locked) return { po: pic, o: pictureBox(pic.obj) };
    }
    const level = editor.entered.length;
    const objs = [...editor.selection].map((id) => doc.get(id)).filter((o) => !!o);
    const gid = objs[0]?.groups?.[level];
    if (!gid || !objs.every((o) => o!.groups?.[level] === gid && o!.boolOps?.[gid])) return null;
    const res = objs.find((o) => isResult(o!) && (o as PathObject).result === gid);
    const po = res && visible().find((p) => p.obj.id === res.id);
    return po && po.obj.kind === "path" && !po.cover && !po.obj.locked ? { po, o: po.obj } : null;
  };
  /** The geometry as it is drawn (a turn baked in), and the object without its turn. */
  const baked = (o: PathObject): { sub: readonly SubPath[]; flat: PathObject } => {
    const { rot: _turn, ...flat } = o;
    // (a rounded path is edited at its sharp corners: its base, turned)
    const sub = editSubs(o);
    return { sub, flat: { ...flat, sub } };
  };
  /** The path with its nodes replaced: a rounded path keeps its radius (the nodes are the sharp ones, the rounding is made again). */
  const rebuilt = (o: PathObject, sub: readonly SubPath[]): PathObject => {
    const { params: _own, ...flat } = baked(o).flat; // (nodes edited by hand are no longer the shape's own)
    // (a radius for each corner no longer fits when nodes were added or taken away: it becomes the largest of them)
    const radius = o.radius !== undefined && typeof o.radius !== "number" && o.radius.length !== nodesIn(sub) ? Math.max(...o.radius) : o.radius;
    return homeObject(normalizeUnit((o.base && radius !== undefined ? { ...flat, radius, base: sub, sub: roundCorners(sub, radius, o.smoothing) } : { ...flat, sub }) as PathObject), doc.space) as PathObject;
  };
  const commitSub = (o: PathObject, sub: readonly SubPath[], label: string): void => {
    const next = rebuilt(o, sub);
    commit(label, [next]);
  };

  /** A press on a handle of the selected path's gradient takes it. */
  const startGradientPress = (e: PointerEvent, s: ScreenPoint): boolean => {
    const tgt = gradientTarget();
    if (!tgt || editor.blockEdit() || editor.tool === "node" || editor.cornersOpen === tgt.o.id) return false; // (its handles are hidden then)
    const h = gradientHandles(tgt.po, editor.gradientFocus);
    const handle = h && hitGradient(h, s.x, s.y);
    if (!h || !handle) return false;
    g = { kind: "grad", pointerId: e.pointerId, id: tgt.o.id, which: h.which, handle, g: h.g };
    return true;
  };
  /** What a shape's own handles are on: what a gradient is edited on, or the one picked text along a path (ADR 0202). */
  const handleTarget = (): { po: ProjectedObject; o: PathObject | TextObject } | null => {
    const tgt = gradientTarget();
    if (tgt || editor.selection.size !== 1) return tgt;
    const po = visible().find((p) => editor.selection.has(p.obj.id));
    return po && po.obj.kind === "text" && po.obj.onPath && !po.cover && !po.obj.locked ? { po, o: po.obj } : null;
  };
  /** A press on the main radius dot, one of the corners' own dots (when opened out) or the star's ratio handle takes it; held still, the main dot opens the corners out (or closes them). */
  const toggleCorners = (id: ObjectId): void => {
    editor.cornersOpen = editor.cornersOpen === id ? null : id;
    editor.cornerSel = null;
    editor.changed();
  };
  const startCornerPress = (e: PointerEvent, s: ScreenPoint): boolean => {
    const tgt = handleTarget();
    if (!tgt || editor.blockEdit() || (editor.tool !== "select" && !editor.editsMade)) return false; // (and on what a tool has just made: ADR 0198)
    const open = editor.cornersOpen === tgt.o.id;
    const h = shapeHandles(tgt.po, open, editor);
    const pick = h && hitCornerHandle(h, s.x, s.y, open);
    // Corners opened out: a drag that starts on empty ground is a lasso that picks corners, to be moved together.
    if (h && open && !pick) {
      editor.lasso = [s.x, s.y];
      g = { kind: "cornerlasso", pointerId: e.pointerId, id: tgt.o.id, additive: e.shiftKey, target: pickAll(unlocked(visible()), s.x, s.y)[0]?.obj ?? null };
      editor.changed();
      return true;
    }
    if (!h || !pick) return false;
    const dot = pick.what === "corner" ? pick.dot : pick.what === "main" ? h.main : null;
    const along = dot ? (s.x - dot.cx) * dot.ux + (s.y - dot.cy) * dot.uy : 0;
    const id = tgt.o.id;
    const timer = pick.what === "main" ? window.setTimeout(() => {
      if (g.kind === "round" && !g.moved && g.timer === timer) {
        g.opened = true;
        toggleCorners(id);
      }
    }, LONG_PRESS_MS) : 0;
    g = { kind: "round", pointerId: e.pointerId, id, what: pick.what, ...(pick.what === "balloon" ? { balloon: { part: pick.handle.part, tail: pick.handle.tail }, snap: editor.snap ? snapContext([id], view.frame) : null } : {}), ...(pick.what === "pathtext" && tgt.o.kind === "text" ? { pathText: { part: pick.handle.part, lift0: tgt.o.onPath?.lift ?? 0, l0: localOf(tgt.po, s.x, s.y) } } : {}), index: pick.what === "corner" ? pick.dot.index : 0, ax: pick.what === "ratio" && h.ratio ? (h.ratio.x - h.ratio.cx) / Math.max(1e-6, Math.hypot(h.ratio.x - h.ratio.cx, h.ratio.y - h.ratio.cy)) : 0, ay: pick.what === "ratio" && h.ratio ? (h.ratio.y - h.ratio.cy) / Math.max(1e-6, Math.hypot(h.ratio.x - h.ratio.cx, h.ratio.y - h.ratio.cy)) : 0, r0: dot?.px ?? 0, proj0: along, x0: s.x, start: s, moved: false, opened: false, timer };
    const sel = editor.cornerSel;
    if (g.kind === "round" && pick.what === "corner" && sel && sel.id === id && sel.idx.size > 1 && sel.idx.has(pick.dot.index)) {
      g.multi = new Map(h.corners.filter((d) => sel.idx.has(d.index)).map((d) => [d.index, { r0: d.px, max: d.max }]));
    } else if (pick.what === "corner" && sel && !(sel.id === id && sel.idx.has(pick.dot.index))) editor.cornerSel = null; // (another corner: the picked ones are let go)
    return true;
  };
  const updateLayoutHandle = (s: ScreenPoint, final: boolean, shift: boolean): void => {
    if (g.kind !== "layouthandle") return;
    if (Math.hypot(s.x - g.start.x, s.y - g.start.y) >= DRAG_THRESHOLD_PX) g.moved = true;
    if (!g.moved) return;
    const got = autoLayoutOf(doc, editor);
    if (!got) return;
    const v0 = draggedLength(g.h, g.flow, g.v0, s.x - g.start.x, s.y - g.start.y, g.ppu);
    const v = shift ? snapStep(v0 * g.ppu, 5) / g.ppu : v0; // (Shift: in steps of 5 px, as the label reads it)
    patchAutoLayout(doc, editor, withHandleLength(got.layout, g.h, v), final);
    const px = Math.round(v * g.ppu * 10) / 10;
    editor.handleLabel = final ? null : { x: s.x, y: s.y, text: `${g.h.what === "pad" ? "Padding" : "Gap"} ${px} px` };
  };
  const updatePadding = (s: ScreenPoint, final: boolean, shift: boolean): void => {
    if (g.kind !== "textpad") return;
    if (Math.hypot(s.x - g.start.x, s.y - g.start.y) >= DRAG_THRESHOLD_PX) g.moved = true;
    if (!g.moved) return;
    // Dragged in: more padding, dragged out: less.
    const inward = g.edge === "e" ? g.start.x - s.x : g.edge === "w" ? s.x - g.start.x : g.edge === "s" ? g.start.y - s.y : s.y - g.start.y;
    const side = g.edge === "e" ? "padR" : g.edge === "w" ? "padX" : g.edge === "s" ? "padB" : "padY";
    const raw = g.pads[side] + inward / g.emPx;
    const pad = Math.max(0, shift ? snapStep(raw, 0.25) : Math.round(raw * 100) / 100); // (Shift: in quarters of the text size)
    setShapeText(doc, editor, { shapeOpts: { ...g.pads, [side]: pad } }, final);
    editor.handleLabel = final ? null : { x: s.x, y: s.y, text: `Padding ${pad}` };
  };
  const updateCorner = (s: ScreenPoint, final: boolean, shift: boolean): void => {
    if (g.kind !== "round") return;
    if (!g.moved && Math.hypot(s.x - g.start.x, s.y - g.start.y) >= DRAG_THRESHOLD_PX) {
      g.moved = true;
      window.clearTimeout(g.timer);
    }
    if (!g.moved) return;
    const tgt = handleTarget();
    const open = !!tgt && editor.cornersOpen === tgt.o.id;
    const h = tgt && shapeHandles(tgt.po, open, editor);
    if (!tgt || !h) return;
    const ppu = tgt.po.proj.ppu;
    if (g.what === "pathtext" && g.pathText) {
      // Along: the text's held point goes to the point of the curve nearest the pointer. Off the path: as far as the pointer went along the way the letters stand.
      const t = doc.get(g.id);
      const grips = t?.kind === "text" ? pathTextGrips(t) : null;
      if (!t || t.kind !== "text" || !grips) return;
      const l = localOf(tgt.po, s.x, s.y);
      const { part, lift0, l0 } = g.pathText;
      const pathOpts = part === "along"
        ? { start: Math.round(startFor(t, grips.curve, nearestAlong(grips.curve, l.x, l.y)) * 1000) / 1000 }
        : { lift: Math.max(0, Math.round((lift0 + ((l.x - l0.x) * grips.up[0] + (l.y - l0.y) * grips.up[1]) / t.size) * 100) / 100) };
      setTextStyle(doc, editor, { pathOpts }, () => 1, final);
      editor.handleLabel = final ? null : { x: s.x, y: s.y, text: pathTextLabel(part, { ...t.onPath!, ...pathOpts }) };
      return;
    }
    if (g.what === "balloon" && g.balloon) {
      const { part, tail } = g.balloon;
      // (the tip, the base and the body line up with the grid and with what is in view, when Snap is on)
      const sn = g.snap ?? null;
      const hx = sn && part !== "foot" && part !== "bend" && part !== "belly" && !part.startsWith("link") ? bestSnap([s.x, s.x, s.x], sn.tx) : null;
      const hy = sn && part !== "foot" && part !== "bend" && part !== "belly" && !part.startsWith("link") ? bestSnap([s.y, s.y, s.y], sn.ty) : null;
      const sx = g.snap ? nearerOf(s.x, hx ? sn!.tx[hx.target]![hx.line]! : null, gridScreen(s.x, "x")) : null;
      const sy = g.snap ? nearerOf(s.y, hy ? sn!.ty[hy.target]![hy.line]! : null, gridScreen(s.y, "y")) : null;
      editor.guides = !final && (sx !== null || sy !== null) ? { ...(sx !== null ? { x: sx } : {}), ...(sy !== null ? { y: sy } : {}) } : null;
      let l = localOf(tgt.po, sx ?? s.x, sy ?? s.y);
      if (shift && part === "tip") {
        // Shift: the tail points from the balloon's middle in steps of 15 degrees
        const { c } = boxShape((tgt.o as PathObject).params!.box as Box);
        const [x, y] = snapAngle(c, [l.x, l.y]);
        l = { x, y };
        editor.guides = null;
      }
      if (part === "linkW" || part === "linkBend" || part === "linkA" || part === "linkB") {
        const q = (tgt.o as PathObject).params!;
        setBalloonLink(doc, editor, linkDragged(q.box, q.link!, part, [l.x, l.y]), final);
      } else if (part === "move") commitShapeNumbers(doc, editor, { balloonBox: (b) => [l.x - b[2] / 2, l.y - b[3] / 2, b[2], b[3]] }, final);
      else if (part === "size") commitShapeNumbers(doc, editor, { balloonBox: (b) => {
        const { c, rx, ry } = boxShape(b as Box);
        return [c[0] - rx, c[1] - ry, Math.max(rx * 0.05, l.x - (c[0] - rx)), Math.max(ry * 0.05, l.y - (c[1] - ry))];
      } }, final);
      else commitShapeNumbers(doc, editor, { balloon: (q, box) => {
        const n = balloonDragged(box, q, part, tail, [l.x, l.y]);
        return final && part === "tip" && balloonOutline(box, n).marks[tail] === null ? { ...n, tails: n.tails.filter((_, i) => i !== tail) } : n; // (let go inside the body: the tail is taken away)
      } }, final);
      editor.handleLabel = final ? null : { x: s.x, y: s.y, text: BALLOON_LABELS[part] };
      return;
    }
    if (g.what === "ratio" && h.ratio) {
      const q = h.ratio;
      // Only along its line (from the middle through the handle), wherever the pointer strays to.
      const along = ((s.x - q.cx) * g.ax + (s.y - q.cy) * g.ay) / Math.max(1e-6, q.outer);
      const inner = Math.max(0.05, Math.min(0.95, shift ? snapStep(along, 0.05) : along)); // (Shift: in steps of 5%)
      commitShapeNumbers(doc, editor, { inner }, final);
      editor.handleLabel = final ? null : { x: s.x, y: s.y, text: `Ratio ${Math.round(inner * 100)}%`, guide: handleGuide(h, { what: "ratio" }, open) };
      return;
    }
    if (g.what === "count" && h.count) {
      // Round the middle, from the first corner: the angle to the second corner is a turn divided by how many there are.
      const q = h.count;
      const turn = (Math.atan2(s.y - q.cy, s.x - q.cx) - q.a0 + 4 * Math.PI) % (2 * Math.PI);
      const n = turn < (2 * Math.PI) / 24 ? 24 : Math.max(3, Math.min(24, Math.round((2 * Math.PI) / turn)));
      commitShapeNumbers(doc, editor, { sides: n, tips: n }, final);
      editor.handleLabel = final ? null : { x: s.x, y: s.y, text: `Count ${n}`, guide: handleGuide(h, { what: "count" }, open) };
      return;
    }
    const which = g.index;
    const dot = g.what === "corner" ? h.corners.find((d) => d.index === which) : h.main;
    if (!dot) return;
    // Along the corner's bisector, from where the dot was taken (so it never jumps); the main dot in the middle of an opened-out shape: sideways.
    const delta = g.what === "main" && open ? s.x - g.x0 : ((s.x - dot.cx) * dot.ux + (s.y - dot.cy) * dot.uy - g.proj0) * dot.sinHalf;
    const px = Math.max(0, Math.min(g.what === "corner" ? dot.max : dot.maxAll, shift ? snapStep(g.r0 + delta, 5) : g.r0 + delta)); // (Shift: in steps of 5 px, as the label reads it)
    if (g.what === "corner" && g.multi) commitCornerSet(doc, editor, g.id, new Map([...g.multi].map(([i, c]) => [i, Math.max(0, Math.min(c.max, c.r0 + delta))])), ppu, final);
    else if (g.what === "corner") commitCornerAt(doc, editor, g.id, g.index, px, ppu, final);
    else commitCorners(doc, editor, [px], () => ppu, final);
    editor.handleLabel = final ? null : { x: s.x, y: s.y, text: `Radius ${Math.round(px * 10) / 10}`, guide: handleGuide(h, g.what === "corner" ? { what: "corner", dot } : { what: "main" }, open) };
  };
  /**
   * A gradient handle with the Snap toggle on (ADR 0019): its x or y lines up with the edges or the middle of anything in view (the shape
   * it paints too: the ends of a gradient go to its sides and centre) or with a node of a path, within SNAP_PX, and the guide shows where.
   */
  const snapGradientPoint = (s: ScreenPoint): ScreenPoint => {
    editor.guides = null;
    if (!editor.snap) return s;
    const xs: number[] = [];
    const ys: number[] = [];
    for (const po of visible().slice(0, MAX_SNAP_TARGETS)) {
      if (po.cover) continue;
      xs.push(po.box.minX, (po.box.minX + po.box.maxX) / 2, po.box.maxX);
      ys.push(po.box.minY, (po.box.minY + po.box.maxY) / 2, po.box.maxY);
      if (po.obj.kind === "path") for (const n of nodesOnScreen(po)) { xs.push(n.p[0]); ys.push(n.p[1]); }
    }
    const nearest = (v: number, list: readonly number[]): number | null => {
      let best: number | null = null;
      for (const c of list) if (Math.abs(c - v) <= SNAP_PX && (best === null || Math.abs(c - v) < Math.abs(best - v))) best = c;
      return best;
    };
    const sx = nearest(s.x, xs);
    const sy = nearest(s.y, ys);
    if (sx !== null) editor.guides = { x: sx };
    if (sy !== null) editor.guides = { ...editor.guides, y: sy };
    return { ...s, x: sx ?? s.x, y: sy ?? s.y };
  };
  const updateGradient = (s0: ScreenPoint, shift: boolean): void => {
    if (g.kind !== "grad") return;
    const tgt = gradientTarget();
    if (!tgt) return;
    // Shift: the gradient's direction in steps of 15 degrees, about the handle that stays (the other end, or the centre)
    const stays = g.handle === "p0" ? "p1" : g.handle === "p1" ? "p0" : g.handle === "r" ? "c" : null;
    const pivot = shift && stays ? gradientHandles(tgt.po, g.which)?.pts.find((h) => h.id === stays) : undefined;
    const s = pivot ? (([x, y]) => ({ ...s0, x, y }))(snapAngle([pivot.x, pivot.y], [s0.x, s0.y])) : snapGradientPoint(s0);
    const l = localOf(tgt.po, s.x, s.y);
    const moved = moveGradientHandle(tgt.o, g.g, g.handle, l.x, l.y);
    previewPaint(doc, editor, { [g.which]: moved });
    editor.handleLabel = { x: s.x, y: s.y, text: gradientHandleLabel(g.which, moved, g.handle) }; // (whose gradient, what kind, and the angle as it turns)
  };

  /** Every handle on a shape names its value while the pointer is over it, not only while it is dragged (Radius, Ratio, Count, the gradient's ends). */
  const hoverHandleLabel = (s: ScreenPoint, boxLabel: string | null = null): void => {
    const tgt = handleTarget();
    let text: string | null = boxLabel;
    let guide: ReturnType<typeof handleGuide> = null;
    if (tgt) {
      const open = editor.cornersOpen === tgt.o.id;
      const h = shapeHandles(tgt.po, open, editor);
      const pick = h && hitCornerHandle(h, s.x, s.y, open);
      if (pick && h) {
        const prm = tgt.o.kind === "path" ? paramsOf(tgt.o) : null;
        guide = handleGuide(h, pick, open);
        text = pick.what === "pathtext" && tgt.o.kind === "text" ? pathTextLabel(pick.handle.part, tgt.o.onPath!) : pick.what === "balloon" ? BALLOON_LABELS[pick.handle.part] : pick.what === "ratio" ? `Ratio ${Math.round((prm?.inner ?? DEFAULT_INNER) * 100)}%` : pick.what === "count" ? `Count ${prm?.sides ?? prm?.tips ?? 0}` : `Radius ${Math.round((pick.what === "corner" ? pick.dot.px : h.main?.px ?? 0) * 10) / 10}`;
      } else {
        const gh = editor.tool === "node" || editor.cornersOpen === tgt.o.id || tgt.o.kind !== "path" ? null : gradientHandles(tgt.po, editor.gradientFocus);
        const hit = gh && hitGradient(gh, s.x, s.y);
        if (hit) text = gradientHandleLabel(gh!.which, gh!.g, hit);
      }
    }
    if (text) editor.handleLabel = editor.handleLabel?.text === text && !guide && boxLabel === text ? editor.handleLabel : { x: s.x, y: s.y, text, guide };
    else if (editor.handleLabel) editor.handleLabel = null;
    else return;
    editor.changed();
  };

  /** Which of some shapes not in the document (regions, gaps) is under a screen point, if any. */
  const pathAt = (objs: readonly PathObject[], world: Frame, s: ScreenPoint, skip: (i: number) => boolean = () => false): number | null => {
    for (let i = 0; i < objs.length; i++) {
      if (skip(i)) continue;
      const o = objs[i]!;
      const cam = cameraIn(view.frameCamera, o.frame ?? world);
      const po = cam && projectObject(o, cam, view.viewport, { keepTiny: true });
      if (po && !po.cover && insideBody(po, s.x, s.y)) return i;
    }
    return null;
  };
  /** The region of the open Shape builder under a screen point, if any (regions already deleted are not there). */
  const builderFaceAt = (s: ScreenPoint): number | null => {
    const b = editor.builder;
    return b && pathAt(b.faces.map((f) => f.obj), b.world, s, (i) => b.deleted.has(i));
  };
  const gapAt = (s: ScreenPoint): number | null => editor.gapFill && pathAt(editor.gapFill.gaps, editor.gapFill.world, s);

  /** Every picked path whose nodes can be edited (the Edit nodes tool works on all of them, ADR 0145). */
  const nodeTargets = (): Array<{ po: ProjectedObject; o: PathObject }> =>
    visible().filter((p) => editor.selection.has(p.obj.id) && p.obj.kind === "path" && !p.cover && !p.obj.locked).map((po) => ({ po, o: po.obj as PathObject }));

  /** A press on a node of several picked paths or of nodes picked together: Shift toggles it in the set; otherwise the picked nodes (or this one) are dragged as one. */
  const startMultiNodePress = (e: PointerEvent, s: ScreenPoint, targets: Array<{ po: ProjectedObject; o: PathObject }>): boolean => {
    let best: { id: ObjectId; s: number; k: number; d: number } | null = null;
    for (const t of targets) {
      for (const n of nodesOnScreen(t.po)) {
        const d = Math.hypot(n.p[0] - s.x, n.p[1] - s.y);
        if (d <= NODE_REACH_PX && (!best || d < best.d)) best = { id: t.o.id, s: n.s, k: n.k, d };
      }
    }
    if (!best) return false;
    const key = `${best.s}:${best.k}`;
    const has = editor.nodeMulti.get(best.id)?.has(key) ?? false;
    if (e.shiftKey) {
      // the one node being edited joins the set
      if (editor.nodeSel && targets.length === 1 && editor.nodeMulti.size === 0) editor.nodeMulti.set(targets[0]!.o.id, new Set([`${editor.nodeSel.s}:${editor.nodeSel.k}`]));
      editor.nodeSel = null;
      const set = editor.nodeMulti.get(best.id) ?? new Set<string>();
      if (has) set.delete(key);
      else set.add(key);
      if (set.size) editor.nodeMulti.set(best.id, set);
      else editor.nodeMulti.delete(best.id);
      editor.changed();
      return true;
    }
    if (!has) {
      editor.nodeMulti.clear();
      editor.nodeMulti.set(best.id, new Set([key]));
    }
    editor.nodeSel = null;
    const bases = new Map<ObjectId, { po: ProjectedObject; sub: readonly SubPath[]; from: { x: number; y: number } }>();
    for (const id of editor.nodeMulti.keys()) {
      const t = targets.find((x) => x.o.id === id);
      if (t) bases.set(id, { po: t.po, sub: baked(t.o).sub, from: localOf(t.po, s.x, s.y) });
    }
    g = { kind: "nodes", pointerId: e.pointerId, start: s, bases, moved: false };
    editor.changed();
    return true;
  };

  const startNodePress = (e: PointerEvent, s: ScreenPoint): boolean => {
    if (editor.blockEdit()) return false;
    const targets = nodeTargets();
    if (targets.length > 1 || (targets.length === 1 && (e.shiftKey || editor.nodeMulti.size > 0))) {
      // (on the only picked path, a plain press on a node that is not one of the picked ones goes back to editing that one node)
      if (targets.length === 1 && !e.shiftKey) {
        const hit = hitNodes(targets[0]!.po, s.x, s.y, null);
        if (!(hit?.kind === "point" && editor.nodeMulti.get(targets[0]!.o.id)?.has(`${hit.s}:${hit.k}`))) editor.nodeMulti.clear();
        else return startMultiNodePress(e, s, targets);
      } else return startMultiNodePress(e, s, targets);
    }
    const tgt = nodeTarget();
    if (!tgt || editor.blockEdit()) return false;
    const hit = hitNodes(tgt.po, s.x, s.y, editor.nodeSel);
    if (!hit) return false;
    const base = baked(tgt.o).sub;
    const prev = editor.nodeSel;
    editor.nodeSel = { s: hit.s, k: hit.k };
    g = {
      kind: "node",
      pointerId: e.pointerId,
      id: tgt.o.id,
      what: hit.kind,
      s: hit.s,
      k: hit.k,
      t: hit.kind === "seg" ? hit.t : 0,
      prev,
      base,
      start: s,
      startLocal: localOf(tgt.po, s.x, s.y),
      moved: false,
      smooth: isSmoothNode(base[hit.s]!, hit.k),
    };
    editor.changed();
    return true;
  };

  let nodeSnap: { g: Gesture; t: SnapTargets } | null = null; // (built once per node drag)
  const updateNode = (s: ScreenPoint, alt: boolean, shift: boolean): void => {
    if (g.kind !== "node" || g.what === "seg") return;
    if (!g.moved && Math.hypot(s.x - g.start.x, s.y - g.start.y) < DRAG_THRESHOLD_PX) return;
    const tgt = nodeTarget();
    if (!tgt) return;
    g.moved = true;
    // Snapping a node (the Snap toggle): its x or y lines up with another node of this shape or of another shape in view, within SNAP_PX.
    editor.guides = null;
    if (g.what === "point" && editor.snap && !shift) {
      const { s: gs, k: gk } = g;
      const self = nodesOnScreen(tgt.po).find((n) => n.s === gs && n.k === gk);
      if (self) {
        const at = { x: self.p[0] + (s.x - g.start.x), y: self.p[1] + (s.y - g.start.y) };
        const others = [
          ...nodesOnScreen(tgt.po).filter((n) => n !== self),
          ...visible().filter((po) => po.obj.kind === "path" && po.obj.id !== tgt.o.id && !po.cover).flatMap((po) => nodesOnScreen(po)),
        ].slice(0, MAX_SNAP_TARGETS);
        const near = (v: number, key: 0 | 1): number | null => {
          let best: number | null = null;
          for (const n of others) if (Math.abs(n.p[key] - v) <= SNAP_PX && (best === null || Math.abs(n.p[key] - v) < Math.abs(best - v))) best = n.p[key];
          return nearerOf(v, best, gridScreen(v, key === 0 ? "x" : "y"));
        };
        const sx = near(at.x, 0);
        const sy = near(at.y, 1);
        // The shapes themselves (ADR 0171): onto a node, the middle of a straight side or a box corner when one is in reach, else the closest of
        // a side and the lines.
        if (nodeSnap?.g !== g) {
          const tp = others.flatMap((n) => [n.p[0], n.p[1]]), segs: Seg[] = [];
          for (const po of visible()) {
            if (po.obj.id === tgt.o.id || po.cover) continue;
            const sh = shapeOnScreen(po);
            tp.push(...(po.obj.kind === "path" ? [] : sh.pts), ...sh.mids); // (the nodes of paths are in `others` already)
            segs.push(...sh.straight, ...sh.curved);
          }
          nodeSnap = { g, t: snapTargets(tp, segs) };
        }
        const hit = shapeSnap(nodeSnap.t, [at.x, at.y], [], Math.min(sx === null ? Infinity : Math.abs(sx - at.x), sy === null ? Infinity : Math.abs(sy - at.y)));
        if (hit) {
          s = { ...s, x: s.x + hit.to[0] - at.x, y: s.y + hit.to[1] - at.y };
          editor.guides = hit.guides;
        } else {
          if (sx !== null) { s = { ...s, x: s.x + (sx - at.x) }; editor.guides = { x: sx }; }
          if (sy !== null) { s = { ...s, y: s.y + (sy - at.y) }; editor.guides = { ...editor.guides, y: sy }; }
        }
      }
    }
    const l = localOf(tgt.po, s.x, s.y);
    let dx = l.x - g.startLocal.x;
    let dy = l.y - g.startLocal.y;
    const sp = g.base[g.s]!;
    const b = g.k * NODE;
    // Shift: a node moves straight across or down; a handle turns in steps of 15 degrees about its node
    if (shift && g.what === "point") [dx, dy] = snapAxis([0, 0], [dx, dy]);
    else if (shift) {
      const h = g.what === "in" ? 2 : 4;
      const [hx, hy] = snapAngle([sp.n[b]!, sp.n[b + 1]!], [sp.n[b + h]! + dx, sp.n[b + h + 1]! + dy]);
      dx = hx - sp.n[b + h]!;
      dy = hy - sp.n[b + h + 1]!;
    }
    const sub =
      g.what === "point"
        ? (tgt.o.net ? moveNodes(g.base, [[g.s, g.k]], dx, dy) : moveNode(g.base, g.s, g.k, dx, dy))
        : moveHandle(g.base, g.s, g.k, g.what === "in" ? 2 : 4, sp.n[b + (g.what === "in" ? 2 : 4)]! + dx, sp.n[b + (g.what === "in" ? 3 : 5)]! + dy, g.smooth && !alt);
    editor.preview = { kind: "nodes", ids: [g.id], sub };
    editor.changed();
  };

  const finishNode = (cancelled: boolean): void => {
    if (g.kind !== "node") return;
    const gs = g;
    const p = editor.preview;
    editor.preview = { kind: "none" };
    editor.guides = null;
    const o = doc.get(gs.id);
    if (cancelled || !o || o.kind !== "path") return;
    if (gs.moved && p.kind === "nodes") return commitSub(o, p.sub, gs.what === "point" ? "Move node" : "Move handle");
    if (o.net && altHeld && !gs.moved) {
      // In a network, Alt on another end joins the two ends by an edge; Alt on an edge takes the edge away.
      const end = (si: number, ki: number): [number, number] | null => {
        const c = gs.base[si];
        return c && (ki === 0 || ki === nodeCount(c) - 1) ? [c.n[ki * NODE]!, c.n[ki * NODE + 1]!] : null;
      };
      if (gs.what === "seg") return commitSub(o, gs.base.filter((_, i) => i !== gs.s), "Delete edge");
      const a = gs.prev ? end(gs.prev.s, gs.prev.k) : null;
      const b = end(gs.s, gs.k);
      if (gs.what === "point" && a && b && (a[0] !== b[0] || a[1] !== b[1])) return commitSub(o, [...gs.base, edgeBetween(a, b)], "Add edge");
    }
    if (gs.what === "seg") {
      commitSub(o, splitSegment(gs.base, gs.s, gs.k, gs.t), "Add node");
      editor.nodeSel = { s: gs.s, k: gs.k + 1 };
      lastNodeAdd = performance.now();
    } else if (gs.what === "point" && altHeld) commitSub(o, toggleSmooth(gs.base, gs.s, gs.k), "Change node");
  };
  /**
   * Edit nodes, pointer over the path: a "+" cursor where a click adds a node, and a few words beside the pointer that name what the keys do there
   * (the same label the radius, ratio and count handles have).
   */
  const hoverNode = (s: ScreenPoint): void => {
    const tgt = nodeTarget();
    const hit = tgt ? hitNodes(tgt.po, s.x, s.y, editor.nodeSel) : null;
    el.classList.toggle("is-add", hit?.kind === "seg" && !tgt!.o.net);
    el.classList.toggle("is-node", hit?.kind === "point" || hit?.kind === "in" || hit?.kind === "out"); // (a node or a handle: it is taken and moved)
    const net = !!tgt?.o.net;
    const inside = !hit && !!tgt && pickAll(unlocked(visible()), s.x, s.y)[0]?.obj.id === tgt.o.id;
    // short, like the names the other handles give (Radius, Ratio, Count): what it is, then its key
    const text = !hit ? (inside ? "Lasso nodes" : null)
      : hit.kind === "seg" ? (net ? "Add node · Alt: cut" : "Add node")
      : hit.kind === "point" ? (net ? "Node · Alt: join · Del" : "Node · Alt: smooth · Del")
      : "Bend";
    if (text) editor.handleLabel = editor.handleLabel?.text === text && editor.handleLabel.x === s.x && editor.handleLabel.y === s.y ? editor.handleLabel : { x: s.x, y: s.y, text };
    else if (editor.handleLabel) editor.handleLabel = null;
    else return;
    editor.changed();
  };
  /** Alt held at the release of a press on a node: the click turns the node between a corner and smooth. */
  let altHeld = false;

  /** Delete the selected node (the path goes with its last one). Returns whether there was one. */
  const deleteNode = (): boolean => {
    if (editor.nodeMulti.size && !editor.blockEdit()) {
      // the nodes picked together, on every path that has some (one undo step)
      const upserts: PathObject[] = [];
      const removes: ObjectId[] = [];
      let count = 0;
      for (const [id, keys] of editor.nodeMulti) {
        const o = doc.get(id);
        if (o?.kind !== "path") continue;
        let sub = baked(o).sub;
        const list = [...keys].map((k) => k.split(":").map(Number) as [number, number]).sort((a, b) => b[0] - a[0] || b[1] - a[1]); // (last first, so the places of the others hold)
        if (o.net) {
          // a vertex takes all its edges; a node inside an edge is just taken out of it
          const gone = new Set<string>();
          for (const [si, ki] of list) {
            const c = sub[si];
            if (!c) continue;
            const ends = ki === 0 || ki === nodeCount(c) - 1;
            if (ends) gone.add(`${c.n[ki * NODE]},${c.n[ki * NODE + 1]}`);
          }
          const interior = list.filter(([si, ki]) => { const c = sub[si]; return !!c && ki !== 0 && ki !== nodeCount(c) - 1; });
          for (const [si, ki] of interior) sub = withNode(sub, si, ki, null);
          for (const v of gone) { const [vx, vy] = v.split(",").map(Number); sub = deleteVertex(sub, vx!, vy!); }
        } else for (const [si, ki] of list) sub = withNode(sub, si, ki, null);
        count += list.length;
        if (!sub.length) removes.push(id);
        else upserts.push(rebuilt(o, sub));
      }
      editor.nodeMulti.clear();
      if (!count) return false;
      for (const id of removes) editor.selection.delete(id);
      commit(count === 1 ? "Delete node" : `Delete ${count} nodes`, upserts, removes);
      editor.changed();
      return true;
    }
    const tgt = nodeTarget();
    const sel = editor.nodeSel;
    if (!tgt || !sel || editor.blockEdit()) return false;
    const sub0 = baked(tgt.o).sub;
    const picked = sub0[sel.s];
    const sub = tgt.o.net && picked && (sel.k === 0 || sel.k === nodeCount(picked) - 1) ? deleteVertex(sub0, picked.n[sel.k * NODE]!, picked.n[sel.k * NODE + 1]!) : withNode(sub0, sel.s, sel.k, null);
    editor.nodeSel = null;
    if (!sub.length) deleteSelection(doc, editor);
    else commitSub(tgt.o, sub, "Delete node");
    return true;
  };

  // ---- select -------------------------------------------------------------
  /**
   * A press of a tool that makes things, on one of the own handles of what it has just made (ADR 0198): a balloon's tail, a corner's radius
   * dot, a gradient's handles work as with the Select tool, without changing tools. Its box's corners and sides are not taken: a new shape
   * drawn from the corner of the last one (to line them up) is drawn, not the last one resized.
   */
  const madeHandlePress = (e: PointerEvent, s: ScreenPoint): boolean => editor.editsMade && !editor.blockEdit() && (startGradientPress(e, s) || startCornerPress(e, s));
  const startSelectPress = (e: PointerEvent, s: ScreenPoint): void => {
    const before = [...editor.selection]; // (a finger's press may pick on its way down: a long press gives that back)
    // Attach (ADR 0109): the next press names the object the picked ones follow.
    if (editor.attachMode) {
      editor.attachMode = false;
      const target = pickAll(unlocked(visible()), s.x, s.y)[0]?.obj;
      if (target) attachSelection(doc, editor, target.id);
      editor.changed();
      return;
    }
    // A comic page's gutter and corner handles (ADR 0206)
    if (editor.selection.size && !editor.sourcePick && startComicHandle(e, s)) return;
    // A picked sheet's auto layout handles (ADR 0193): its padding and gaps, dragged as the bar's numbers are.
    if (editor.selection.size && !editor.sourcePick && !editor.blockEdit()) {
      const lh = layoutHandles(doc, visible().filter((p) => editor.selection.has(p.obj.id)));
      const h = lh && layoutHandleAt(lh.handles, s.x, s.y);
      if (lh && h) {
        g = { kind: "layouthandle", pointerId: e.pointerId, start: s, h, v0: handleLength(lh.sheet.container.layout, h), ppu: lh.ppu, flow: lh.sheet.container.layout.flow, moved: false };
        return;
      }
    }
    if (!editor.sourcePick && (startGradientPress(e, s) || startCornerPress(e, s))) return;
    // Ctrl or Cmd and a click on a link of a text opens it in a new tab (nothing is picked).
    if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey) {
      const top = pickAll(unlocked(visible()), s.x, s.y)[0];
      const url = top && top.obj.kind === "text" ? linkAt(top.obj, localOf(top, s.x, s.y)) : null;
      if (url) {
        window.open(url, "_blank", "noopener,noreferrer");
        return;
      }
    }
    // The revealed list is a list to pick from: Ctrl+click on a row picks that very thing (Shift adds it or takes it away); a row that cannot be picked does nothing.
    if ((e.ctrlKey || e.metaKey) && !e.altKey) {
      const row = revealRowAt(editor, s.x, s.y);
      if (row !== undefined) {
        // (a row that stands for a group the selection holds, by the group's id: the whole group)
        const unit = row ? editor.revealRows?.get(row) : undefined;
        if (unit) {
          editor.entered = [...unit.enter];
          editor.select([...unit.ids], e.shiftKey);
          return;
        }
        const o = row ? doc.get(row) : undefined;
        if (o) {
          if (e.shiftKey && editor.selection.has(o.id)) {
            editor.selection.delete(o.id);
            editor.changed();
          } else {
            // (a row that stands for a group the selection holds picks the whole group)
            const unit = editor.revealRows?.get(o.id);
            editor.entered = [...(unit ? unit.enter : (o.groups ?? []))];
            editor.openMask = maskAbove(o)?.id ?? null;
            editor.select(unit ? [...unit.ids] : [o.id], e.shiftKey);
          }
        }
        return;
      }
    }
    const vis = visible();
    // Rotate and resize handles take priority when a selection is visible.
    const sel = editor.selection.size ? selectedFrame(vis, editor, view.viewport) : null;
    if (sel && !editor.sourcePick && canRotate(vis, editor) && !editor.blockEdit()) {
      const { frame, handle } = sel;
      if (inRotateZone(s, frame, handle) && !itemLabelAt(hooks.labels(), s.x, s.y)) { // (a name above a sheet or picture is picked, not turned, even near a corner)
        // (where a turn began and the box it turns, for a test or a bug report to read)
        el.dataset["lastTurn"] = JSON.stringify({ at: [Math.round(s.x), Math.round(s.y)], corners: frame.corners.map((c) => c.map(Math.round)), handle: handle.map(Math.round), view: [view.viewport.width, view.viewport.height] });
        const ids = [...editor.selection].filter((id) => doc.get(id));
        const centre = { x: frame.centre[0], y: frame.centre[1] };
        const single = ids.length === 1 ? doc.get(ids[0]!) : null;
        g = {
          kind: "rotate",
          pointerId: e.pointerId,
          ids,
          frame: view.frame,
          about: single ? null : world(centre),
          centre,
          start: Math.atan2(s.y - centre.y, s.x - centre.x),
          // the turn the box shows now: Shift snaps the whole angle to steps of 15 degrees, wherever it is from (a group is turned as its shapes are)
          rot0: single ? (single.rot ?? 0) : Math.round(angleFromRadians(frame.angle)),
          snap: editor.snap ? snapContext(ids, view.frame) : null,
        };
        return;
      }
    }
    if (sel && !editor.sourcePick && !editor.blockEdit()) {
      const h = handleAt(sel.frame, s, keys(e).alt);
      if (h) {
        const picked = [...editor.selection].filter((id) => doc.get(id));
        const ids = editor.scaling ? wholeOf(picked) : picked;
        // Crop mode: the handles move the window of the picture, not its size.
        const pic = ids.length === 1 && editor.cropId === ids[0] ? doc.get(ids[0]!) : undefined;
        const po = pic && vis.find((q) => q.obj.id === pic.id);
        if (pic?.kind === "image" && po && po.proj.ppu > 0 && Number.isFinite(po.proj.ppu)) {
          const [cx, cy] = sel.frame.centre;
          const sides = h.edge ? { l: h.edge === "w", r: h.edge === "e", t: h.edge === "n", b: h.edge === "s" } : { l: h.at[0] < cx, r: h.at[0] > cx, t: h.at[1] < cy, b: h.at[1] > cy };
          g = { kind: "crop", pointerId: e.pointerId, base: pic, sides, start: s, ppu: po.proj.ppu, at: { x: h.at[0], y: h.at[1] }, snap: editor.snap ? snapContext([pic.id], view.frame) : null };
          return;
        }
        const words = ids.length === 1 ? doc.get(ids[0]!) : undefined;
        const wordsPo = !editor.scaling && words?.kind === "text" && words.inShape?.shape !== undefined && h.edge ? visible().find((p) => p.obj.id === words.id) : undefined;
        if (words?.kind === "text" && wordsPo && h.edge && wordsPo.proj.ppu > 0 && Number.isFinite(wordsPo.proj.ppu)) {
          const { padX = 0.4, padY = 0, padR, padB } = words.inShape!;
          g = { kind: "textpad", pointerId: e.pointerId, start: s, edge: h.edge, pads: { padX, padY, padR: padR ?? padX, padB: padB ?? padY }, emPx: words.size * wordsPo.proj.ppu, moved: false };
          return;
        }
        // Free (one-axis, or both axes apart) for what may stretch, turned or not, when its turn is the box's: everything else keeps its shape.
        const turnOf = (rot: number | undefined): number => ((radiansFromAngle(rot ?? 0) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);
        const boxTurn = ((sel.frame.angle % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);
        const same = (rot: number | undefined): boolean => Math.abs(turnOf(rot) - boxTurn) < 1e-6 || Math.abs(Math.abs(turnOf(rot) - boxTurn) - 2 * Math.PI) < 1e-6;
        // (with a sheet, what is on it follows constraints: only the top objects decide whether the box may be stretched)
        const sheets = !editor.scaling && ids.some((id) => isContainer(doc.get(id)));
        const decide = sheets ? ids.filter((id) => !ids.includes(doc.get(id)!.parent ?? "")) : ids;
        const free = !editor.scaling && decide.length > 0 && decide.every((id) => {
          const o = doc.get(id)!;
          // (a text: its left and right handles change the width of its box, the words wrap again; a text on a path or in a shape takes its width from that)
          if (o.kind === "text") return (h.edge === "e" || h.edge === "w") && !o.rot && sel.frame.angle === 0 && !o.onPath && !o.inShape;
          // (the one rule, `stretchable`; what stretches does so along its own sides, turned or not)
          return stretchable(o) && same(o.rot);
        });
        g = {
          kind: "scale",
          pointerId: e.pointerId,
          ids,
          sheets: (replaceCommit = "", sheets),
          fixed: { x: h.fixed[0], y: h.fixed[1] },
          frame: view.frame,
          fixedWorld: world({ x: h.fixed[0], y: h.fixed[1] }),
          start: { x: h.at[0], y: h.at[1] },
          grab: { x: s.x - h.at[0], y: s.y - h.at[1] },
          centre: { x: sel.frame.centre[0], y: sel.frame.centre[1] },
          edge: h.edge,
          free,
          axes: { c: Math.cos(sel.frame.angle), s: Math.sin(sel.frame.angle) },
          snap: editor.snap ? snapContext(ids, view.frame) : null,
          size0: { w: Math.hypot(sel.frame.corners[1][0] - sel.frame.corners[0][0], sel.frame.corners[1][1] - sel.frame.corners[0][1]), h: Math.hypot(sel.frame.corners[2][0] - sel.frame.corners[1][0], sel.frame.corners[2][1] - sel.frame.corners[1][1]) },
        };
        return;
      }
    }
    // The name above an item picks it (a sheet and what is on it), and a drag from it moves them (ADR 0108, 0125).
    const named = itemLabelAt(hooks.labels(), s.x, s.y);
    const sheet = named ? doc.get(named.id) : undefined;
    if (sheet && !sheet.locked) {
      if (!editor.selection.has(sheet.id)) pick([sheet.id], e.shiftKey);
      g = { kind: "press", pointerId: e.pointerId, start: s, target: sheet, additive: false };
      return;
    }
    const hits = pickAll(unlocked(vis), s.x, s.y);
    // The empty body of a sheet that has things on it is ground, not the sheet: a click there clears, a drag draws the selection box, so
    // the sheet is not moved or picked by accident. It is picked by its name, its Layers row, or a box over it; a sheet with nothing on it
    // is picked by a click, as there is nothing else to pick there. A sheet on a sheet is picked first (`clickPick`).
    let target: CanvasObject | null = clickPick(vis, s);
    // Ctrl (or Cmd) and a click picks the very thing under the pointer, however deep it is in a group or a mask, ground or not (what the outlines show).
    // (Shift adds the thing to what is picked or takes it away; Alt goes on to the one below the one already picked)
    const deep = isDeepPress({ ctrl: e.ctrlKey || e.metaKey, shift: e.shiftKey, alt: e.altKey }) ? deepPick(revealHits(vis, s.x, s.y), editor.selection, e.altKey, s) : null;
    if (deep) {
      target = deep.obj;
      editor.entered = [...(target.groups ?? [])];
      editor.openMask = maskAbove(target)?.id ?? null;
    }
    let click: CanvasObject | undefined;
    // A picked thing is moved by a drag from anywhere inside its shape, whatever covers it (a sheet is ground, so not it, unless Ctrl is held); a click
    // that does not move picks what a click would have picked.
    const front = deep ?? (target ? { obj: target } : null);
    if (front && !e.altKey && !e.shiftKey && editor.selection.size && !editor.selection.has(front.obj.id)) {
      const inside = revealHits(vis, s.x, s.y).find((h) => editor.selection.has(h.obj.id) && (deep || !isContainer(h.obj)));
      if (inside) {
        click = front.obj;
        target = inside.obj;
      }
    }
    // A picked thing can be taken by its outline even when a filled shape covers it (what Ctrl+click on a revealed outline picked): a drag from
    // there moves it; a click that does not move picks the thing on top, as it always did.
    if (!deep && !e.altKey && !e.shiftKey && target && editor.selection.size && !editor.selection.has(target.id)) {
      const held = revealHits(vis, s.x, s.y).find((h) => editor.selection.has(h.obj.id) && edgeDistancePx(h, s.x, s.y) <= EDGE_PICK_PX);
      if (held) {
        click = target;
        target = held.obj;
      }
    }
    if (e.altKey && hits.length > 1) {
      cycleIndex = (cycleIndex + 1) % hits.length;
      const next = hits[cycleIndex]!.obj;
      // Alt on something already picked is a drag that carries a copy (a thing on a sheet has the sheet under it, so more than one thing is always
      // under the pointer): the drag is of the picked one, and only a click that does not move goes on to the next thing down.
      const held = hits.find((h) => editor.selection.has(h.obj.id))?.obj;
      if (held) {
        target = held;
        click = next;
      } else target = next;
    } else {
      cycleIndex = 0;
    }
    // (choosing for a fill: the inside of a sheet with nothing there is the sheet, as it can be nothing else)
    if (!target && editor.sourcePick) click = sheetAt(s.x, s.y) ?? undefined;
    g = { kind: "press", pointerId: e.pointerId, start: s, target, additive: e.shiftKey, ...(click ? { click } : {}), ...(deep ? { exact: true } : {}) };
    if (e.pointerType === "touch") {
      // A finger cannot hover or hold Ctrl: held still, it lists everything under it to choose from (the same shapes Ctrl+hover outlines)
      const held = g;
      window.setTimeout(() => {
        if (g !== held) return; // (it moved, lifted or became a pinch)
        hooks.revealList(s, pickRow, { onlyIfChoice: false, touch: true, onOpen: () => {
          g = { kind: "none" };
          if (before.length !== editor.selection.size || before.some((id) => !editor.selection.has(id))) editor.select(before);
          editor.fingerListAt = performance.now();
          navigator.vibrate?.(10);
        } });
      }, LONG_PRESS_MS);
    }
  };

  /** A row of the list to choose from, picked: its things, inside their groups (and the mask over them opened). */
  const pickRow = (ids: readonly ObjectId[], enter: readonly string[], additive: boolean): void => {
    const o = doc.get(ids[0]!);
    if (!o) return;
    editor.entered = [...enter];
    editor.openMask = maskAbove(o)?.id ?? null;
    editor.select([...ids], additive);
  };
  const pressBecomesDrag = (gp: Extract<Gesture, { kind: "press" }>, s: ScreenPoint, alt = false): void => {
    const t = gp.target;
    // Only what is already selected moves: a press-and-slide on anything else (a shape, a path, a stroke, like a picture) draws the selection box.
    // A group or several selected are moved from anywhere in their box: the gaps between their parts too, whatever lies under them.
    const corners = editor.selectionBoxOnScreen?.frame.corners;
    const inBox = !!corners && corners.every((c, i) => {
      const n = corners[(i + 1) % corners.length]!;
      return (n[0] - c[0]) * (gp.start.y - c[1]) - (n[1] - c[1]) * (gp.start.x - c[0]) >= 0;
    });
    const hasGaps = editor.selection.size > 1 || [...editor.selection].some((id) => { const o = doc.get(id); return !!o && isContainer(o); });
    // (Shift too: a Shift-click adds, but a Shift-drag in the box moves the selection in a straight line)
    const inGaps = !editor.readOnly && hasGaps && inBox;
    const draggable = !editor.sourcePick && ((!!t && editor.selection.has(t.id) && !editor.readOnly) || inGaps); // (choosing for a fill: a drag selects, from anywhere)
    if (draggable) {
      // Alt held as the drag starts: the drag carries a copy (placed exactly on the original) and the original stays.
      const copy = alt && !editor.blockEdit();
      if (copy) asGesture(() => duplicateSelection(doc, editor, view, 0))(new Event("alt-drag"));
      // A sheet always carries what is on it, picked with it or not.
      const picked = [...editor.selection].filter((id) => doc.get(id));
      const carried = descendantsOf(doc.all(), new Set(picked.filter((id) => isContainer(doc.get(id)))));
      const ids = [...new Set([...picked, ...carried])];
      g = { kind: "move", pointerId: gp.pointerId, frame: view.frame, startWorld: world(gp.start), startScreen: gp.start, ids, snap: editor.snap ? snapContext(ids, view.frame) : null, ...(copy ? { copy } : {}) };
      showCopy();
      updateMove(s);
      return;
    }
    g = { kind: "marquee", pointerId: gp.pointerId, start: gp.start, additive: gp.additive };
    editor.marquee = { x0: gp.start.x, y0: gp.start.y, x1: s.x, y1: s.y };
    editor.changed();
  };

  /** Gather what a move of `ids` can snap to; null when there is nothing to measure. */
  /** `free`: nothing moves (a shape being drawn): only what there is to snap to, and no box of its own. */
  const snapContext = (ids: readonly ObjectId[], frame: Frame, free = false): SnapContext | null => {
    const vis = visible();
    const chosen = new Set(ids);
    // What moves along with them (what is on a sheet, what is attached) is never a line to snap to: it would hold the edge where it began.
    const carried = new Set(descendantsOf(doc.all(), chosen));
    // Only what stands at the same level, as design tools snap: things on the canvas to things on the canvas, things on a sheet to the
    // others on it and to the sheet itself; what is on another sheet, or inside a group, is not a line of its own (a page dragged by
    // another caught the middle of a line of text on it, of a thousand such, rather than its edge). A group counts by its box.
    const levels = new Set(ids.map((id) => doc.get(id)?.parent));
    const movedGroups = new Set(ids.flatMap((id) => doc.get(id)?.groups ?? []));
    // (nothing moving, a new shape being drawn: it has no level yet, and every thing is a line to start or end on)
    const sameLevel = (o: CanvasObject): boolean => !ids.length || levels.has(o.parent) || levels.has(o.id);
    const loose = (o: CanvasObject): boolean => !ids.length || !o.groups?.length || o.groups.some((gid) => movedGroups.has(gid));
    // (the corners and sides of what moves line up with others' only for a few things, and never those of what is on a sheet that moves: of
    // many, their box does, as design tools snap. Every corner of a full board tried at each step was a second a frame)
    const exact = ids.reduce((n, id) => n + (chosen.has(doc.get(id)?.parent ?? "") ? 0 : 1), 0) <= MAX_SNAP_SHAPES;
    const target = (po: { obj: CanvasObject }): boolean => !chosen.has(po.obj.id) && !carried.has(po.obj.id) && sameLevel(po.obj);
    let box: ScreenBox | null = null;
    let ex: { minX: D.Dyadic; minY: D.Dyadic; maxX: D.Dyadic; maxY: D.Dyadic } | null = null;
    const movers: typeof vis = [];
    const ctx: SnapContext = { box: undefined as unknown as ScreenBox, src: undefined as unknown as ExactLines, tx: [], ty: [], objs: [], groupLines: new Map(), boxes: [], shape: undefined as unknown as SnapContext["shape"] };
    const tp: number[] = [], refs: CornerRef[] = [], segs: Seg[] = [], straight = new Set<number>();
    const src: number[] = [], srcRefs: CornerRef[] = [], srcSegs: Seg[] = [];
    const onScreen = (b: ScreenBox): boolean => [b.minX, b.minY, b.maxX, b.maxY].every((v) => Math.abs(v) < 1e7);
    for (const po of vis) {
      const b = frameBox(po); // (a text by its lines, as it is selected)
      // What a moving sheet or mask cuts is seen only inside it: it snaps by the cut's box (as the selection box shows), never by what is hidden.
      const cut = !!po.clip?.some((c) => chosen.has(c.obj.id));
      if (exact && chosen.has(po.obj.id) && !chosen.has(po.obj.parent ?? "") && !cut && !po.cover && onScreen(b) && src.length < 2 * MAX_SNAP_TARGETS) {
        const sh = shapeOnScreen(po);
        src.push(...sh.pts);
        srcRefs.push(...sh.refs);
        srcSegs.push(...sh.straight);
      } else if (exact && target(po) && !po.cover && onScreen(b) && tp.length < 2 * MAX_SNAP_POINTS) {
        const sh = shapeOnScreen(po);
        // (inside a group, only its level and upright lines below count, not its corners: a grid pattern is a group of lines on its sheet)
        if (loose(po.obj)) {
          tp.push(...sh.pts, ...sh.mids);
          refs.push(...sh.refs, ...sh.midRefs);
          for (const s of sh.straight) straight.add(segs.push(s) - 1);
          segs.push(...sh.curved);
        }
        // A level or upright line (a grid pattern's, a shape's side) catches on its own axis: so a corner holds on a crossing of two, not on one at a time.
        if (po.obj.kind === "path") sh.straight.forEach((s, i) => {
          const r = sh.midRefs[i];
          if (!r || ctx.tx.length >= MAX_SNAP_TARGETS) return;
          const upright = Math.abs(s[0] - s[2]) < 0.5, level = Math.abs(s[1] - s[3]) < 0.5;
          if (upright === level) return;
          // (on the object's own box lines, as a square's four sides are: its box is a target already, and many squares must not use up the limit)
          const onBox = (v: number, lo: number, hi: number): boolean => [lo, (lo + hi) / 2, hi].some((l) => Math.abs(l - v) < 0.01);
          if (upright ? onBox(s[0], b.minX, b.maxX) : onBox(s[1], b.minY, b.maxY)) return;
          const at = cornerIn(r, frame);
          ctx.groupLines.set(ctx.tx.length, { x: [at.x, at.x, at.x], y: [at.y, at.y, at.y] });
          ctx.tx.push(upright ? [s[0], s[0], s[0]] : [NaN, NaN, NaN]);
          ctx.ty.push(level ? [s[1], s[1], s[1]] : [NaN, NaN, NaN]);
          ctx.objs.push(po.obj);
        });
      }
      if (chosen.has(po.obj.id)) {
        if (cut) continue;
        box = box ? { minX: Math.min(box.minX, b.minX), minY: Math.min(box.minY, b.minY), maxX: Math.max(box.maxX, b.maxX), maxY: Math.max(box.maxY, b.maxY) } : { ...b };
        if (!exact && movers.length && chosen.has(po.obj.parent ?? "")) continue; // (of many, the exact box of what is on no other of them)
        movers.push(po);
      } else if (target(po) && loose(po.obj) && !po.cover && [b.minX, b.minY, b.maxX, b.maxY].every((v) => Math.abs(v) < 1e7)) {
        ctx.boxes.push(ctx.tx.length);
        ctx.tx.push([b.minX, (b.minX + b.maxX) / 2, b.maxX]);
        ctx.ty.push([b.minY, (b.minY + b.maxY) / 2, b.maxY]);
        ctx.objs.push(po.obj);
      }
    }
    // A group is a target as a whole too: its box's edges and middle, as one object has (what moves out of it leaves it).
    // The exact box of what moves: of many, worked out only from those at its edges on the screen (each exact box is big-number work: of
    // tens of thousands, a tenth of a second as the drag began, B62); a box that is not a finite one on the screen is always looked at.
    if (movers.length) {
      const far = (po: (typeof movers)[number]): boolean => !onScreen(po.box);
      const on = movers.filter((po) => !far(po));
      const mb = on.length ? on.reduce((m, po) => ({ minX: Math.min(m.minX, po.box.minX), minY: Math.min(m.minY, po.box.minY), maxX: Math.max(m.maxX, po.box.maxX), maxY: Math.max(m.maxY, po.box.maxY) }), { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity }) : null;
      const NEAR = 2; // (screen px: what is this close to an edge may be the one that holds it, exactly)
      const edge = (po: (typeof movers)[number]): boolean => far(po) || !mb || po.box.minX <= mb.minX + NEAR || po.box.minY <= mb.minY + NEAR || po.box.maxX >= mb.maxX - NEAR || po.box.maxY >= mb.maxY - NEAR;
      for (const po of movers.length > 64 ? movers.filter(edge) : movers) {
        const e = boundsIn(po.obj, frame);
        ex = ex
          ? {
              minX: D.cmp(e.min.x, ex.minX) < 0 ? e.min.x : ex.minX,
              minY: D.cmp(e.min.y, ex.minY) < 0 ? e.min.y : ex.minY,
              maxX: D.cmp(e.max.x, ex.maxX) > 0 ? e.max.x : ex.maxX,
              maxY: D.cmp(e.max.y, ex.maxY) > 0 ? e.max.y : ex.maxY,
            }
          : { minX: e.min.x, minY: e.min.y, maxX: e.max.x, maxY: e.max.y };
      }
    }
    const groups = new Map<string, { o: CanvasObject; b: ScreenBox; min: WorldPoint; max: WorldPoint }>();
    for (const po of vis) {
      if (!target(po) || po.cover || !onScreen(po.box)) continue;
      for (const id of po.obj.groups ?? []) {
        if (po.clip?.some((c) => c.obj.groups?.includes(id))) continue; // (a masked picture counts by its mask)
        const e = boundsIn(po.obj, frame);
        const had = groups.get(id);
        groups.set(id, !had ? { o: po.obj, b: { ...po.box }, min: e.min, max: e.max } : {
          o: had.o,
          b: { minX: Math.min(had.b.minX, po.box.minX), minY: Math.min(had.b.minY, po.box.minY), maxX: Math.max(had.b.maxX, po.box.maxX), maxY: Math.max(had.b.maxY, po.box.maxY) },
          min: { x: D.cmp(e.min.x, had.min.x) < 0 ? e.min.x : had.min.x, y: D.cmp(e.min.y, had.min.y) < 0 ? e.min.y : had.min.y },
          max: { x: D.cmp(e.max.x, had.max.x) > 0 ? e.max.x : had.max.x, y: D.cmp(e.max.y, had.max.y) > 0 ? e.max.y : had.max.y },
        });
      }
    }
    for (const g2 of groups.values()) {
      ctx.groupLines.set(ctx.objs.length, exactLines(g2.min, g2.max));
      ctx.boxes.push(ctx.tx.length);
      ctx.tx.push([g2.b.minX, (g2.b.minX + g2.b.maxX) / 2, g2.b.maxX]);
      ctx.ty.push([g2.b.minY, (g2.b.minY + g2.b.maxY) / 2, g2.b.maxY]);
      ctx.objs.push(g2.o);
    }
    // Boxes that are not items, from the view that shows them over something else (a painting's edges and other layers): each a target as a
    // group's box is, its exact lines its own. The canvas gives none.
    const root = frame.space.world, rootCam = editor.snapBoxes ? cameraIn(view.frameCamera, root) : null;
    for (const e of rootCam ? editor.snapBoxes!() : []) {
      const a = worldToScreen(rootCam!, view.viewport, e.min), z = worldToScreen(rootCam!, view.viewport, e.max);
      const sb = { minX: Math.min(a.x, z.x), minY: Math.min(a.y, z.y), maxX: Math.max(a.x, z.x), maxY: Math.max(a.y, z.y) };
      if (!onScreen(sb) || ctx.tx.length >= MAX_SNAP_TARGETS) continue;
      const at = (q: WorldPoint): WorldPoint => (frame === root ? q : expressExactIn(frame.space, root, q, frame));
      ctx.groupLines.set(ctx.objs.length, exactLines(at(e.min), at(e.max)));
      ctx.boxes.push(ctx.tx.length);
      ctx.tx.push([sb.minX, (sb.minX + sb.maxX) / 2, sb.maxX]);
      ctx.ty.push([sb.minY, (sb.minY + sb.maxY) / 2, sb.maxY]);
      ctx.objs.push(null);
    }
    if (!box || !ex) {
      if (!free) return null;
      ctx.shape = { targets: snapTargets(tp, segs, straight), refs, src, srcRefs, srcSegs };
      return ctx;
    }
    ctx.shape = { targets: snapTargets(tp, segs, straight), refs, src, srcRefs, srcSegs };
    ctx.box = box;
    ctx.src = exactLines({ x: ex.minX, y: ex.minY }, { x: ex.maxX, y: ex.maxY });
    return ctx;
  };

  /** The nearest grid line to a line on the screen, within reach (a screen position); null when there is none or snapping to it is off. */
  const gridScreen = (v: number, axis: "x" | "y"): number | null => {
    const q = editor.gridStep(view.camera);
    if (q === null) return null;
    const p = world({ x: axis === "x" ? v : 0, y: axis === "y" ? v : 0 } as ScreenPoint)[axis];
    const d = D.toNumber(D.sub(D.roundTo(p, q), p)) * 2 ** (view.camera.zi + view.camera.zf);
    return Math.abs(d) <= SNAP_PX ? v + d : null;
  };
  /** Of a line of something and a grid line, the one nearer to `v`. */
  // Another object's line within reach always wins over the grid (`a` over `b`), as design tools do: the grid's lines are a few px apart, so
  // one is always nearer and an edge would never line up with an edge.
  const nearerOf = (_v: number, a: number | null, b: number | null): number | null => a ?? b;
  /**
   * Where a free point lands (the corner a resize or a drawing tool moves): each axis it may move on goes to the nearer of another object's
   * line (an edge or the middle) and a grid line, within reach; null on an axis nothing holds. The one rule of resizing and drawing.
   */
  const lineSnap = (px: number, py: number, sn: SnapContext, moveX = true, moveY = true): { x: number | null; y: number | null } => {
    const hx = moveX ? bestSnap([px, px, px], sn.tx) : null;
    const hy = moveY ? bestSnap([py, py, py], sn.ty) : null;
    return {
      x: moveX ? nearerOf(px, hx ? sn.tx[hx.target]![hx.line]! : null, gridScreen(px, "x")) : null,
      y: moveY ? nearerOf(py, hy ? sn.ty[hy.target]![hy.line]! : null, gridScreen(py, "y")) : null,
    };
  };
  /** A point being drawn: onto another shape's corner (both axes), else each axis onto a line (`lineSnap`); with the guides that show it. */
  const snapPoint = (p: ScreenPoint, sn: SnapContext | null): ScreenPoint => {
    editor.guides = null;
    if (!sn) return p;
    const at = lineSnap(p.x, p.y, sn);
    let x = at.x ?? p.x, y = at.y ?? p.y;
    if (at.x !== null || at.y !== null) editor.guides = { ...(at.x !== null ? { x: at.x } : {}), ...(at.y !== null ? { y: at.y } : {}) };
    const hit = shapeSnap(sn.shape.targets, [p.x, p.y], [], editor.guides ? 0 : Infinity);
    if (hit) [x, y, editor.guides] = [hit.to[0], hit.to[1], hit.guides];
    return { x, y };
  };
  /** For a moving box: the move that puts the nearest of its three lines exactly on a grid line. */
  const gridMove = (lines: readonly D.Dyadic[], moved: D.Dyadic): { move: D.Dyadic; dist: number; by: number; line: number } | null => {
    const q = editor.gridStep(view.camera);
    if (q === null) return null;
    const px = 2 ** (view.camera.zi + view.camera.zf);
    let best: { move: D.Dyadic; dist: number; by: number; line: number } | null = null;
    lines.forEach((l, line) => {
      const at2 = D.add(l, moved);
      const on = D.roundTo(at2, q);
      const by = D.toNumber(D.sub(on, at2)) * px;
      if (Math.abs(by) <= SNAP_PX && (!best || Math.abs(by) < best.dist)) best = { move: D.sub(on, l), dist: Math.abs(by), by, line };
    });
    return best;
  };

  /**
   * Show a move as it goes. Its start is a change for everything (the bars step aside, a video's overlay waits); after that only the canvas
   * draws it again: the bars and panels show nothing that changes while it goes on, and with a large canvas their refresh at every move lagged.
   */
  const showMove = (p: Extract<EditorState["preview"], { kind: "move" }>): void => {
    const starts = editor.preview.kind !== "move";
    editor.preview = p;
    if (starts) editor.changed();
    else editor.redraw();
  };
  /** `free`: Ctrl (Cmd) held, so nothing snaps while it is down (as design tools do). `straight`: Shift held, so it moves only across or
   *  only up and down, whichever way the pointer went further, with the magnet on or off. */
  /** A guide on an axis Shift holds still is not where it goes: only the other axis's line stays. */
  const keepGuides = (lockX: boolean, lockY: boolean): void => {
    const gd = editor.guides;
    if (!gd || (!lockX && !lockY)) return;
    const line = lockX ? (gd.y === undefined ? null : { y: gd.y }) : gd.x === undefined ? null : { x: gd.x };
    const gaps = lockX ? (gd.gaps?.y ? { y: gd.gaps.y, ...(gd.gaps.yLabel !== undefined ? { yLabel: gd.gaps.yLabel } : {}) } : null) : gd.gaps?.x ? { x: gd.gaps.x, ...(gd.gaps.xLabel !== undefined ? { xLabel: gd.gaps.xLabel } : {}) } : null;
    editor.guides = line || gaps ? { ...line, ...(gaps ? { gaps } : {}) } : null;
  };
  /** The exact move of an equal-spacing catch on one axis (the gaps the same to the last bit, at any depth), and the gap's size, in the move's frame. */
  const exactGap = (c: GapSnap, sn: SnapContext, axis: "x" | "y"): { move: D.Dyadic; gap: D.Dyadic } => {
    if (g.kind !== "move") return { move: D.ZERO, gap: D.ZERO };
    const frame = g.frame;
    const L = (i: number): readonly D.Dyadic[] => (sn.groupLines.get(sn.boxes[i]!) ?? linesOf(sn.objs[sn.boxes[i]!]!, frame))[axis];
    const src = sn.src[axis], n = L(c.near);
    if (c.kind === "between") {
      const f = L(c.far!);
      const move = D.shift(D.sub(D.add(n[2]!, f[0]!), D.add(src[0]!, src[2]!)), -1);
      return { move, gap: D.sub(D.add(src[0]!, move), n[2]!) };
    }
    const gap = D.sub(L(c.pair![1])[0]!, L(c.pair![0])[2]!);
    return { move: c.kind === "after" ? D.sub(D.add(n[2]!, gap), src[0]!) : D.sub(D.sub(n[0]!, gap), src[2]!), gap };
  };
  const updateMove = (at: ScreenPoint, free = false, straight = false): void => {
    if (g.kind !== "move") return;
    const s = at;
    const w = worldIn(s, g.frame);
    let dx = D.sub(w.x, g.startWorld.x);
    let dy = D.sub(w.y, g.startWorld.y);
    const across = Math.abs(at.x - g.startScreen.x) >= Math.abs(at.y - g.startScreen.y);
    const [lockX, lockY] = [straight && !across, straight && across];
    editor.guides = null;
    const sn = free ? null : g.snap;
    if (sn && !editor.readOnly) {
      const ox = s.x - g.startScreen.x;
      const oy = s.y - g.startScreen.y;
      const b = sn.box;
      const hx = (sn.heldX = bestSnap([b.minX + ox, (b.minX + b.maxX) / 2 + ox, b.maxX + ox], sn.tx, SNAP_PX, sn.heldX ?? null));
      const hy = (sn.heldY = bestSnap([b.minY + oy, (b.minY + b.maxY) / 2 + oy, b.maxY + oy], sn.ty, SNAP_PX, sn.heldY ?? null));
      // Equal spacing (gap-snap.ts): its gap to a neighbour in its row the same as one already between two others there, or the middle between two.
      const spans = (sn.gapSpans ??= {
        x: sn.boxes.map((i) => ({ min: sn.tx[i]![0], max: sn.tx[i]![2], lo: sn.ty[i]![0], hi: sn.ty[i]![2] })),
        y: sn.boxes.map((i) => ({ min: sn.ty[i]![0], max: sn.ty[i]![2], lo: sn.tx[i]![0], hi: sn.tx[i]![2] })),
      });
      const px = lockX ? null : (sn.heldGapX = bestGapSnap({ min: b.minX + ox, max: b.maxX + ox, lo: b.minY + oy, hi: b.maxY + oy }, spans.x, SNAP_PX, sn.heldGapX ?? null));
      const py = lockY ? null : (sn.heldGapY = bestGapSnap({ min: b.minY + oy, max: b.maxY + oy, lo: b.minX + ox, hi: b.maxX + ox }, spans.y, SNAP_PX, sn.heldGapY ?? null));
      // (a gap nearer than a line wins that axis; else the line does, as it did)
      const gapX = px && (!hx || px.dist < hx.dist) ? px : null, gapY = py && (!hy || py.dist < hy.dist) ? py : null;
      // The shapes themselves (ADR 0171): a corner within reach of a corner always wins (it fixes both axes); else the closest of a side
      // and the box lines.
      const sh = sn.shape;
      const moved = sh.src.map((v, i) => v + (i % 2 ? oy : ox));
      const movedSegs = sh.srcSegs.map(([a, b2, c, d]): Seg => [a + ox, b2 + oy, c + ox, d + oy]);
      const gx = g.frame === view.frame ? gridMove(sn.src.x, dx) : null;
      const gy = g.frame === view.frame ? gridMove(sn.src.y, dy) : null;
      const [nearX, nearY] = [gapX?.dist ?? hx?.dist ?? gx?.dist ?? Infinity, gapY?.dist ?? hy?.dist ?? gy?.dist ?? Infinity];
      const hit = shapeSnap(sh.targets, moved, movedSegs, Math.min(nearX, nearY), Math.hypot(nearX, nearY));
      // A level or upright side holds its own axis only: the other still snaps (else one edge lands and the other never does).
      const seg = hit?.target === null ? hit.guides.seg : undefined;
      const heldY = !!seg && Math.abs(seg[1] - seg[3]) < 0.5 && Math.abs(seg[0] - seg[2]) >= 0.5;
      const heldX = !!seg && Math.abs(seg[0] - seg[2]) < 0.5 && Math.abs(seg[1] - seg[3]) >= 0.5;
      if (hit) {
        editor.guides = hit.guides;
        if (hit.target !== null) {
          // Corner on corner, exact: the target corner minus where the moving corner started.
          const t = cornerIn(sh.refs[hit.target]!, g.frame);
          const f = cornerIn(sh.srcRefs[hit.source]!, g.frame);
          [dx, dy] = [D.sub(t.x, f.x), D.sub(t.y, f.y)];
        } else {
          // Onto a side (a curve's too): the pointer moved as the corner or side did; as exact as the side's place on the screen.
          const [fx, fy] = hit.side ? [(movedSegs[hit.source]![0] + movedSegs[hit.source]![2]) / 2, (movedSegs[hit.source]![1] + movedSegs[hit.source]![3]) / 2] : [moved[2 * hit.source]!, moved[2 * hit.source + 1]!];
          const w2 = worldIn({ ...s, x: s.x + hit.to[0] - fx, y: s.y + hit.to[1] - fy }, g.frame);
          if (!heldY) dx = D.sub(w2.x, g.startWorld.x);
          if (!heldX) dy = D.sub(w2.y, g.startWorld.y);
        }
        if (!heldX && !heldY) {
          keepGuides(lockX, lockY);
          showMove({ kind: "move", ids: g.ids, frame: g.frame, dx: lockX ? D.ZERO : dx, dy: lockY ? D.ZERO : dy });
          return;
        }
      }
      // The alignment is exact: target line minus where the moving line started. What is nearer holds: another's line, or the grid's.
      const lineX = [b.minX + ox, (b.minX + b.maxX) / 2 + ox, b.maxX + ox];
      const lineY = [b.minY + oy, (b.minY + b.maxY) / 2 + oy, b.maxY + oy];
      if (heldX) {
        // (the side has it)
      } else if (gapX) {
        const m = exactGap(gapX, sn, "x");
        dx = m.move;
        editor.guides = { ...editor.guides, gaps: { ...editor.guides?.gaps, x: gapX.marks, xLabel: D.toDisplay(m.gap) } };
      } else if (gx && !hx) {
        dx = gx.move;
        editor.guides = { ...editor.guides, x: lineX[gx.line]! + gx.by };
      } else if (hx) {
        const t = sn.groupLines.get(hx.target) ?? linesOf(sn.objs[hx.target]!, g.frame);
        dx = D.sub(t.x[hx.line]!, sn.src.x[hx.source]!);
        editor.guides = { ...editor.guides, x: sn.tx[hx.target]![hx.line]! };
      }
      if (heldY) {
        // (the side has it)
      } else if (gapY) {
        const m = exactGap(gapY, sn, "y");
        dy = m.move;
        editor.guides = { ...editor.guides, gaps: { ...editor.guides?.gaps, y: gapY.marks, yLabel: D.toDisplay(m.gap) } };
      } else if (gy && !hy) {
        dy = gy.move;
        editor.guides = { ...editor.guides, y: lineY[gy.line]! + gy.by };
      } else if (hy) {
        const t = sn.groupLines.get(hy.target) ?? linesOf(sn.objs[hy.target]!, g.frame);
        dy = D.sub(t.y[hy.line]!, sn.src.y[hy.source]!);
        editor.guides = { ...editor.guides, y: sn.ty[hy.target]![hy.line]! };
      }
    }
    keepGuides(lockX, lockY);
          showMove({ kind: "move", ids: g.ids, frame: g.frame, dx: lockX ? D.ZERO : dx, dy: lockY ? D.ZERO : dy });
  };

  /**
   * The factors of a resize drag, side-handle: a corner or a side follows the pointer; Shift keeps the proportions; Alt resizes about the
   * middle of the box; Ctrl (or Cmd) turns snapping off. The dragged edge snaps to the edges and middles of other objects.
   * What may not stretch (`stretchable`) keeps its proportions whatever is held.
   */
  const scaleFactors = (gs: Extract<Gesture, { kind: "scale" }>, s: ScreenPoint, mods: { shift: boolean; alt: boolean; noSnap: boolean }): { kx: number; ky: number; fixed: ScreenPoint } => {
    const fixed = mods.alt ? gs.centre : gs.fixed;
    // Along the box's own axes (the same as the screen's for an upright box).
    const { c: ac, s: as } = gs.axes;
    const boxOf = (x: number, y: number): { u: number; v: number } => ({ u: (x - fixed.x) * ac + (y - fixed.y) * as, v: -(x - fixed.x) * as + (y - fixed.y) * ac });
    const st = boxOf(gs.start.x, gs.start.y);
    const sx = st.u;
    const sy = st.v;
    const proportional = mods.shift || !gs.free;
    const moveX = gs.edge !== "n" && gs.edge !== "s";
    const moveY = gs.edge !== "e" && gs.edge !== "w";
    // The dragged edge (not the pointer) is what lines up: it sits where the pointer is, less the offset it was grabbed at, and with the
    // proportions kept it is wherever the proportional size puts it (not where the pointer is).
    const px = s.x - gs.grab.x;
    const py = s.y - gs.grab.y;
    editor.guides = null;
    // (the edges to line up with are on the screen's axes: an upright box, or one turned too little to be seen, under half a pixel over its size)
    const sn = gs.snap && !mods.noSnap && ac > 0 && Math.abs(as) * Math.max(gs.size0.w, gs.size0.h, 1) < 0.5 ? gs.snap : null;
    const pt = boxOf(px, py);
    let kx = sx !== 0 ? pt.u / sx : 1;
    let ky = sy !== 0 ? pt.v / sy : 1;
    if (proportional) {
      let k: number;
      if (gs.edge) k = gs.edge === "n" || gs.edge === "s" ? ky : kx;
      else k = (sx * pt.u + sy * pt.v) / (sx * sx + sy * sy || 1); // along the diagonal, so the corner tracks the pointer
      if (sn) {
        // Where the edges end up at this size, and the nearer of the two that is within reach holds: the size follows from it.
        const ex = fixed.x + k * sx;
        const ey = fixed.y + k * sy;
        const hx = moveX && sx !== 0 ? bestSnap([ex, ex, ex], sn.tx) : null;
        const hy = moveY && sy !== 0 ? bestSnap([ey, ey, ey], sn.ty) : null;
        const tx = moveX && sx !== 0 ? nearerOf(ex, hx ? sn.tx[hx.target]![hx.line]! : null, gridScreen(ex, "x")) : null;
        const ty = moveY && sy !== 0 ? nearerOf(ey, hy ? sn.ty[hy.target]![hy.line]! : null, gridScreen(ey, "y")) : null;
        if (tx !== null && (ty === null || Math.abs(tx - ex) <= Math.abs(ty - ey))) {
          k = (tx - fixed.x) / sx;
          editor.guides = { x: tx };
        } else if (ty !== null) {
          k = (ty - fixed.y) / sy;
          editor.guides = { y: ty };
        }
      }
      kx = ky = k;
    } else {
      if (!moveX) kx = 1;
      if (!moveY) ky = 1;
      if (sn) {
        const at = lineSnap(px, py, sn, moveX && sx !== 0, moveY && sy !== 0);
        const tx = at.x, ty = at.y;
        if (tx !== null) {
          kx = (tx - fixed.x) / sx;
          editor.guides = { x: tx };
        }
        if (ty !== null) {
          ky = (ty - fixed.y) / sy;
          editor.guides = { ...editor.guides, y: ty };
        }
      }
    }
    // The shapes themselves (ADR 0171): a corner of the shape at this size onto a corner (or, with no box line held, a side); the size
    // follows from where that corner goes. A side handle changes one axis, so it takes only a corner already level on the other.
    if (sn) {
      const src = sn.shape.src;
      const scaled = src.map((v, i) => (i % 2 ? fixed.y + (v - fixed.y) * ky : fixed.x + (v - fixed.x) * kx));
      const hit = shapeSnap(sn.shape.targets, scaled, [], editor.guides ? 0 : Infinity);
      if (hit) {
        const ux = src[2 * hit.source]! - fixed.x, uy = src[2 * hit.source + 1]! - fixed.y;
        const fx = Math.abs(ux) > 1 ? (hit.to[0] - fixed.x) / ux : null;
        const fy = Math.abs(uy) > 1 ? (hit.to[1] - fixed.y) / uy : null;
        const level = (i: number): boolean => Math.abs(hit.to[i]! - scaled[2 * hit.source + i]!) < 0.5;
        if (proportional) {
          const k = Math.abs(ux) >= Math.abs(uy) ? fx : fy;
          if (k !== null && (moveX && moveY ? true : level(moveX ? 1 : 0))) [kx, ky, editor.guides] = [k, k, hit.guides];
        } else if ((moveX || level(0)) && (moveY || level(1))) {
          if (moveX && fx !== null) kx = fx;
          if (moveY && fy !== null) ky = fy;
          editor.guides = hit.guides;
        }
      }
    }
    // (a balloon's outline does not grow evenly with it, its corners and tail keep their own measures: the size is found at which its side is on the line)
    const balloon = editor.guides && gs.ids.length ? gs.ids.map((id) => doc.get(id)).find((o): o is PathObject => o?.kind === "path" && !!o.params?.balloon) : undefined;
    if (balloon && gs.ids.every((id) => id === balloon.id || doc.get(id)?.kind === "text")) for (let n = 0; n < 5 && kx > 0 && ky > 0; n++) {
      const b = boundsIn(scaleAbout(balloon, worldIn(fixed, gs.frame), kx, ky, editor.lock !== null, editor.lockRadius), gs.frame);
      const lo = worldToScreen(view.camera, view.viewport, b.min), hi = worldToScreen(view.camera, view.viewport, b.max);
      const off = (line: number | undefined, from: number, way: number, a: number, z: number): number => { const side = way > 0 ? z : a; return line === undefined || Math.abs(side - from) < 1 ? 1 : (line - from) / (side - from); };
      const fx = moveX ? off(editor.guides?.x, fixed.x, sx, lo.x, hi.x) : 1, fy = moveY ? off(editor.guides?.y, fixed.y, sy, lo.y, hi.y) : 1;
      if (!(fx > 0.5 && fx < 2 && fy > 0.5 && fy < 2) || (Math.abs(fx - 1) < 1e-4 && Math.abs(fy - 1) < 1e-4)) break;
      if (proportional) kx = ky = kx * (editor.guides?.x !== undefined ? fx : fy);
      else (kx *= fx), (ky *= fy);
    }
    // Dragged towards or past its far side, a box stops at a small size on the screen: it never collapses to nothing (a box already that small stays as it is).
    const floorX = gs.size0.w > 0 ? Math.min(1, MIN_BOX_PX / gs.size0.w) : MIN_SCALE;
    const floorY = gs.size0.h > 0 ? Math.min(1, MIN_BOX_PX / gs.size0.h) : MIN_SCALE;
    if (kx === ky) {
      const k = Math.max(MIN_SCALE, floorX, floorY, kx);
      return { kx: k, ky: k, fixed };
    }
    return { kx: Math.max(MIN_SCALE, floorX, kx), ky: Math.max(MIN_SCALE, floorY, ky), fixed };
  };

  const commitPreview = (): void => {
    try {
      commitPreviewNow();
    } catch (e) {
      // A change the document refuses must not leave a preview on screen that was never stored.
      editor.preview = { kind: "none" };
      editor.message = `Could not apply that change: ${(e as Error).message}`;
      editor.changed();
    }
  };

  /**
   * What was moved goes into the sheet under the pointer where it was let go, or onto the canvas when there is none (ADR 0108): the objects
   * not already inside another moved one change their `parent`, and what changed parent is put in front so that it is not under its frame.
   */
  const intoFrame = (moved: CanvasObject[]): CanvasObject[] => {
    if (![...doc.all()].some((o) => isContainer(o)) || editor.readOnly) return moved;
    const ids = new Set(moved.map((o) => o.id));
    const target = sheetAt(pointer.x, pointer.y, ids)?.id;
    // (what is in a group stays where its group is: moved on its own inside it, it goes into no sheet; the whole group moved, it does)
    const split = new Set<string>();
    if (moved.some((o) => o.groups?.length)) for (const o of doc.all()) if (!ids.has(o.id)) for (const gid of o.groups ?? []) split.add(gid);
    const changed = new Set<ObjectId>();
    const reparented = moved.map((o) => {
      if (o.parent !== undefined && ids.has(o.parent)) return o;
      if (o.groups?.some((gid) => split.has(gid))) return o;
      if (o.parent === target) return o;
      changed.add(o.id);
      const { parent: _p, ...rest } = o;
      return (target ? { ...rest, parent: target } : rest) as CanvasObject;
    });
    if (!changed.size) return moved;
    const front = restack(reparented, doc.ordered().filter((o) => !ids.has(o.id)), "front");
    const z = new Map(front.map((o) => [o.id, o.z]));
    return reparented.map((o) => ({ ...o, z: z.get(o.id) ?? o.z }) as CanvasObject);
  };

  /** The preview now on screen is a `replace` of every object a gesture changes (a sheet resize, a crop): what it is called in the undo list. */
  let replaceCommit = "";
  const commitPreviewNow = (): void => {
    const p = editor.preview;
    if (replaceCommit) {
      const label = replaceCommit;
      replaceCommit = "";
      if (p.kind === "replace") {
        const made = remadePatterns(doc, [...p.objs.values()].map((o) => homeObject(o, doc.space))); // (patterns on resized sheets: made again at the new size)
        editor.preview = { kind: "none" };
        commit(label, made.next, made.removed);
        return;
      }
    }
    // The committed state is exactly the previewed one, then re-homed if it left its frame's bounds.
    const next = (ids: readonly ObjectId[]): CanvasObject[] =>
      ids.map((id) => doc.get(id)).filter((o): o is CanvasObject => !!o).map((o) => homeObject(editor.previewed(o)!, doc.space));
    if (p.kind === "move" && !(p.dx.m === 0n && p.dy.m === 0n)) {
      const n = intoFrame(next(p.ids));
      editor.preview = { kind: "none" };
      commit(n.length === 1 ? `Move ${n[0]!.kind}` : `Move ${n.length} objects`, n);
    } else if (p.kind === "rotate" && p.delta !== 0) {
      const n = next(p.ids);
      editor.preview = { kind: "none" };
      commit(n.length === 1 ? "Rotate stroke" : `Rotate ${n.length} strokes`, n);
    } else if (p.kind === "scale" && !(p.kx === 1 && p.ky === 1)) {
      const n = next(p.ids);
      editor.preview = { kind: "none" };
      commit(editor.scaling ? "Scale" : "Resize", n);
    }
    editor.preview = { kind: "none" };
  };

  // ---- pointer events ----------------------------------------------------
  const onPointerDown = (e: PointerEvent): void => {
    hoverAt(null); // (a press: what was outlined is picked, or something else starts)
    const s = local(e);
    if (e.pointerType === "mouse" && e.button !== 0 && e.button !== 1) return;
    e.preventDefault();
    el.setPointerCapture(e.pointerId);
    el.focus({ preventScroll: true });
    // A gesture whose pointer is gone (its release was lost) must not block this press, nor undo and redo.
    if ("pointerId" in g && g.pointerId !== e.pointerId && !active.has(g.pointerId)) cancelGesture();
    const touch = e.pointerType === "touch";
    // The first finger of a touch (isPrimary: the browser says no other is down) starts afresh: a finger whose lift was lost, or that the system took for
    // its own gesture (three fingers), must not count as one more, or a tap is never seen as a tap and a single finger pans.
    if (touch && e.isPrimary) {
      for (const [id, a] of [...active]) if (a.touch && id !== e.pointerId) { active.delete(id); pan.remove(id); }
      extras.clear();
      window.clearTimeout(modTimer);
      touchShift = false;
      touchAlt = false;
      tap = null;
      if (g.kind === "pan") {
        g = { kind: "none" };
        el.classList.remove("is-panning");
      }
    }
    active.set(e.pointerId, { p: s, touch, s0: s });
    const touchesDown = [...active.values()].filter((a) => a.touch).length;
    if (touch) {
      if (touchesDown === 1) {
        tap = { t: performance.now(), last: performance.now(), count: 1, moved: false, cam: view.camera };
        // right after the lift of a tap or pinch a lone finger starts nothing yet (a pen would draw a dot, and an edit clears redo): it waits for a second finger
        if (performance.now() - multiEndAt < AFTER_MULTI_MS) return;
      } else if (tap) {
        tap.count = Math.max(tap.count, touchesDown);
        tap.last = performance.now();
      }
      // While a handle is dragged, the fingers that come after it are keys (see above), not a pinch.
      if (touchesDown >= 2 && keyedGesture() && "pointerId" in g && g.pointerId !== e.pointerId) {
        extras.add(e.pointerId);
        tap = null;
        window.clearTimeout(modTimer);
        modTimer = window.setTimeout(applyKeys, KEY_HOLD_MS); // (held a moment: a brush of a finger is not a key)
        return;
      }
    }
    // A second finger turns any one-finger tool gesture into navigation: the
    // tool gesture is discarded and every finger joins the pan/pinch.
    if (touch && touchesDown >= 2 && g.kind !== "pan") {
      cancelGesture();
      for (const [id, a] of active) if (a.touch && id !== e.pointerId) pan.add(id, a.p, true);
    }
    const navigate = e.button === 1 || effectiveTool() === "hand" || pan.size > 0;
    if (navigate) {
      pan.add(e.pointerId, s, touch);
      g = { kind: "pan" };
      el.classList.add("is-panning");
      return;
    }
    if (editor.gapFill) {
      // Fill a gap: a click fills the gap under it; a click elsewhere does nothing.
      const i = gapAt(s);
      if (i !== null) fillGapAt(doc, editor, i);
      return;
    }
    if (editor.builder) {
      // The Shape builder: a stroke across regions merges them (Alt: deletes them).
      editor.builder.removing = e.altKey;
      const first = builderFaceAt(s);
      editor.builder.touched = first === null ? [] : [first];
      g = { kind: "builder", pointerId: e.pointerId };
      editor.changed();
      return;
    }
    switch (effectiveTool()) {
      case "pen": {
        if (editor.blockEdit()) {
          g = { kind: "none" };
          break;
        }
        const cam = view.camera;
        const f = 2 ** cam.zf;
        const depth = depthOf(view.frameCamera);
        const px = penWidthNow(editor.penWidthPx, editor.lock, depth);
        sheetStart = sheetAt(s.x, s.y)?.id;
        editor.draft = { frame: view.frame, anchor: world(s), unit: -cam.zi, points: [], width: (px / f) * HAND_WIDTH[editor.penKind], px: 1 / f, color: newInk(editor.penColor), kind: editor.penKind, ...(editor.penTaper ? { taper: editor.penTaper } : {}), ...(editor.penWobble ? { wobble: editor.penWobble } : {}), ...(FEELS.has(editor.penKind) ? { pressure: [], speed: [], tilt: [], tiltAz: [] } : {}) };
        editor.draftDone = [];
        // Shift: a straight line on from where the last stroke ended (in this view's frame), then the stroke goes on as drawn
        if (keys(e).shift && penEnd && penEnd.frame === view.frame) {
          const from = worldToScreen(view.camera, view.viewport, penEnd.at);
          editor.draft.anchor = penEnd.at;
          penPoint(from, e);
        }
        penPoint(s, e);
        g = { kind: "pen", pointerId: e.pointerId, last: s, tip: s, depth, px, at: e.timeStamp };
        editor.changed();
        break;
      }
      case "lasso":
        editor.lasso = [s.x, s.y];
        g = { kind: "lasso", pointerId: e.pointerId };
        editor.changed();
        break;
      case "eraser": {
        if (editor.blockEdit()) break;
        const gs = { kind: "erase" as const, pointerId: e.pointerId, last: s, picked: new Set<ObjectId>(), trail: [s] };
        g = gs;
        sweep(gs, s);
        editor.changed();
        break;
      }
      case "reshape":
        if (!editor.blockEdit()) (editor.reshapeMode === "perspective" ? startPlane : startReshape)(e, s);
        break;
      case "select":
        startSelectPress(e, s);
        break;
      case "text":
      case "note":
        if (madeHandlePress(e, s)) break;
        {
          // (a text box dragged out snaps its corners as a drawn shape does; a click on a text edits it, where it is)
          const snap = editor.snap && !(e.ctrlKey || e.metaKey) && !textAt(s) ? snapContext([], view.frame, true) : null;
          g = { kind: "text", pointerId: e.pointerId, start: snap ? snapPoint(s, snap) : s, moved: false, snap };
          editor.guides = null;
        }
        break;
      case "shape":
      case "balloon":
      case "sheet":
        if (!madeHandlePress(e, s)) startShape(s, e);
        break;
      case "panel":
        // on a comic page: cut a panel, move a gutter or pick; elsewhere, a new page is drawn
        if (!startComicHandle(e, s) && !madeHandlePress(e, s) && !startComicPress(s, e)) startShape(s, e);
        break;
      case "path":
        if (!madeHandlePress(e, s)) startPathNode(s, e);
        break;
      case "node": {
        if (startNodePress(e, s) || startGradientPress(e, s)) break;
        // Inside a region of the one picked network: a click picks the region, and the fill then colours it alone (ADR 0150).
        const net = nodeTarget();
        if (net?.o.net && !editor.blockEdit()) {
          const l = localOf(net.po, s.x, s.y);
          const at = cellAt(baked(net.o).sub, l.x, l.y);
          if (at !== null) {
            editor.region = { id: net.o.id, at };
            editor.message = "Region selected: change the fill to colour it alone.";
            editor.changed();
            break;
          }
        }
        editor.region = null;
        // Not on a node: a click picks the path to edit (or clears), a drag from nothing is a box.
        const hit = pickAll(unlocked(visible()), s.x, s.y)[0]?.obj ?? null;
        if (nodeTargets().length && !editor.blockEdit()) {
          // a drag from anywhere that is not a node or an edge, inside a shape too, draws a lasso round nodes to pick (the shape is not moved here: that is the Select
          // tool's); a click without a drag picks what is under it, or clears the selection
          g = { kind: "nodelasso", pointerId: e.pointerId, additive: e.shiftKey, target: hit };
          editor.lasso = [s.x, s.y];
          break;
        }
        g = { kind: "press", pointerId: e.pointerId, start: s, target: hit, additive: e.shiftKey };
        break;
      }
      default:
        break;
    }
  };

  /** The fingers resting beside the one on the handle are Shift (one) and Alt (two); the canvas redraws the drag as the keys change. */
  const applyKeys = (): void => {
    const shift = extras.size === 1;
    const alt = extras.size >= 2;
    if (shift === touchShift && alt === touchAlt) return;
    touchShift = shift;
    touchAlt = alt;
    touchFlash(alt ? "Alt on while two fingers rest" : shift ? "Shift on while a finger rests" : "Keys off");
    if (keyedGesture() && lastMove) onPointerMove(lastMove);
  };

  /**
   * The copy cursor (the system's +), as design tools show it: while a copy made with Alt is dragged, and while Alt is held over the
   * selection with the Select tool, where a drag would make one.
   */
  let altDown = false;
  let lastAt: ScreenPoint | null = null;
  const showCopy = (): void => {
    const b = editor.selectionBoxOnScreen;
    const over = g.kind === "none" && altDown && !!lastAt && !!b && effectiveTool() === "select" && !editor.blockEdit() && pointInPolygon(lastAt.x, lastAt.y, b.frame.corners.flat()) && !handleAt(b.frame, lastAt, true);
    el.classList.toggle("is-copy", (g.kind === "move" && !!g.copy) || over);
    // (its picture is drawn ahead: canvas/drag-sprite.ts)
    const may = !editor.sourcePick && !!lastAt && !!b && effectiveTool() === "select" && (g.kind === "press" || (g.kind === "none" && pointInPolygon(lastAt.x, lastAt.y, b.frame.corners.flat())));
    if (may !== editor.mayDrag) (editor.mayDrag = may), editor.redraw();
  };
  const onPointerMove = (e: PointerEvent): void => {
    let boxLabel: string | null = null;
    altDown = e.altKey;
    lastAt = local(e);
    showCopy();
    const a = active.get(e.pointerId);
    if (a) a.p = local(e);
    if (extras.has(e.pointerId)) return; // (a resting finger is a key, it does not steer anything)
    if (a && a.touch && tap && Math.hypot(a.p.x - a.s0.x, a.p.y - a.s0.y) > TAP_SLOP_PX) tap.moved = true;
    if (a?.touch && keyedGesture() && "pointerId" in g && g.pointerId === e.pointerId) lastMove = e;
    if (pan.has(e.pointerId)) {
      pan.move(e.pointerId, local(e));
      return;
    }
    reveal.move(local(e), e.ctrlKey || e.metaKey, e.buttons !== 0);
    hoverAt(g.kind === "none" && !e.buttons && !(e.ctrlKey || e.metaKey) && e.pointerType !== "touch" && effectiveTool() === "select" ? local(e) : null);
    // a comic page's gutter under the pointer shows its width grips (ADR 0206)
    if (g.kind === "none" && !e.buttons && (effectiveTool() === "select" || effectiveTool() === "panel") && editor.selection.size && selectedComicPage(doc, editor)) {
      const ch = comicHandles(doc, editor, visible());
      const p = local(e), next = ch && gutterUnder(ch, p.x, p.y);
      if (JSON.stringify(next ?? null) !== JSON.stringify(editor.comicHover)) {
        editor.comicHover = next ?? null;
        editor.changed();
      }
    } else if (editor.comicHover && g.kind === "none") {
      editor.comicHover = null;
      editor.changed();
    }
    // the Panel tool: on a comic page a drag cuts, on a gutter it moves it, elsewhere it makes a page (the cursor says which)
    if (g.kind === "none" && !e.buttons) {
      const hit = effectiveTool() === "panel" ? comicAt(local(e)) : null;
      const what = !hit ? "page" : hit.panel || !gutterOf(doc, hit.page, hit.at, 10 / hit.po.proj.ppu) ? "cut" : "gutter";
      if (what !== editor.comicPointer) {
        editor.comicPointer = what;
        editor.changed();
      }
    }
    if (g.kind === "none" && effectiveTool() === "select" && !e.buttons) {
      // A rotate cursor where a press would turn the selection (near a corner outside the box, or on the handle).
      const b = editor.selectionBoxOnScreen;
      const p = local(e);
      const rotating = !!b && b.rotatable && inRotateZone(p, b.frame, b.handle) && !itemLabelAt(hooks.labels(), p.x, p.y);
      el.classList.toggle("is-rotate", rotating);
      // A resize cursor over a corner handle, drawn along the diagonal the corner points along (turned boxes included).
      const hit = b && !el.classList.contains("is-rotate") ? handleAt(b.frame, p, e.altKey) : undefined;
      if (b && hit) {
        if (hit.edge) el.dataset["hover"] = hit.edge === "n" || hit.edge === "s" ? "ns" : "ew";
        else el.dataset["hover"] = cornerCursor(b.frame.corners, b.frame.corners.findIndex((q) => q[0] === hit.at[0] && q[1] === hit.at[1]));
      } else delete el.dataset["hover"];
      boxLabel = rotating ? "Rotate" : hit ? (hit.edge ? (hit.edge === "n" || hit.edge === "s" ? "Resize height" : "Resize width") : "Resize") : null;
    }
    if (g.kind === "none" && effectiveTool() === "select" && !e.buttons) hoverHandleLabel(local(e), boxLabel);
    if (effectiveTool() !== "node" || g.kind !== "none" || e.buttons) el.classList.remove("is-add", "is-node");
    else hoverNode(local(e));
    if (g.kind === "none" && effectiveTool() === "reshape" && editor.reshapeMode !== "perspective") {
      const grid = editor.reshapeMode === "grid";
      editor.reshape = { at: grid ? null : local(e), grid: grid ? (editor.reshape?.grid ?? evenGrid()) : null };
      editor.changed();
      return;
    }
    if (g.kind === "none" && effectiveTool() === "eraser") {
      editor.eraser = { at: local(e), boxes: [] };
      editor.changed();
      return;
    }
    if (g.kind === "none" && effectiveTool() === "path" && editor.pathDraft) {
      // The line from the last node follows the pointer.
      const d = editor.pathDraft;
      editor.pathDraft = { ...d, cursor: pathPoint(d, local(e), keys(e).shift) };
      editor.changed();
      return;
    }
    if (editor.gapFill && g.kind === "none") {
      const h = gapAt(local(e));
      if (h !== editor.gapFill.hover) {
        editor.gapFill.hover = h;
        editor.changed();
      }
      return;
    }
    if (editor.builder && g.kind === "none") {
      const h = builderFaceAt(local(e));
      if (h !== editor.builder.hover) {
        editor.builder.hover = h;
        editor.changed();
      }
      return;
    }
    if (!("pointerId" in g) || g.pointerId !== e.pointerId) return;
    const s = local(e);
    switch (g.kind) {
      case "builder": {
        const f = builderFaceAt(s);
        if (f !== null && editor.builder && !editor.builder.touched.includes(f)) {
          editor.builder.touched.push(f);
          editor.changed();
        }
        break;
      }
      case "perspective":
        movePlane(g, local(e), e);
        editor.redraw();
        break;
      case "reshape":
        moveReshape(g, local(e));
        editor.changed();
        break;
      case "erase": {
        const events = typeof e.getCoalescedEvents === "function" ? e.getCoalescedEvents() : [];
        for (const ce of events.length ? events : [e]) sweep(g, local(ce));
        editor.changed();
        break;
      }
      case "pen": {
        const events = typeof e.getCoalescedEvents === "function" ? e.getCoalescedEvents() : [];
        for (const ce of events.length ? events : [e]) {
          // The brush tip: the pointer itself, or (stabilizer) the end of a rope it pulls.
          const p = editor.stabilizer.on ? (g.tip = ropeStep(g.tip, local(ce), ropeFor(editor.stabilizer.strength))) : local(ce);
          if (Math.hypot(p.x - g.last.x, p.y - g.last.y) >= PEN_MIN_STEP_PX) {
            splitIfZoomed(g);
            penPoint(p, ce, { t: g.at, p: g.last });
            g.last = p;
            g.at = ce.timeStamp;
          }
        }
        editor.changed();
        break;
      }
      case "lasso":
      case "nodelasso":
      case "cornerlasso":
        editor.lasso!.push(s.x, s.y);
        editor.changed();
        break;
      case "nodes": {
        if (!g.moved && Math.hypot(s.x - g.start.x, s.y - g.start.y) < DRAG_THRESHOLD_PX) break;
        g.moved = true;
        const subs = new Map<ObjectId, readonly SubPath[]>();
        // (Shift: the picked nodes move straight across or down, as one node does)
        const to = keys(e).shift ? (([x, y]) => ({ ...s, x, y }))(snapAxis([g.start.x, g.start.y], [s.x, s.y])) : s;
        for (const [id, b] of g.bases) {
          const l = localOf(b.po, to.x, to.y);
          const picks = [...(editor.nodeMulti.get(id) ?? [])].map((key) => key.split(":").map(Number) as [number, number]);
          // (an end of an edge of a network moves its whole vertex: moveNodes does that; a plain path moves the nodes one by one)
          const o = doc.get(id);
          subs.set(id, o?.kind === "path" && o.net ? moveNodes(b.sub, picks, l.x - b.from.x, l.y - b.from.y) : picks.reduce((acc, [si, ki]) => moveNode(acc, si, ki, l.x - b.from.x, l.y - b.from.y), b.sub));
        }
        editor.preview = { kind: "nodes", ids: [...subs.keys()], sub: [...subs.values()][0]!, subs };
        editor.changed();
        break;
      }
      case "press":
        if (Math.hypot(s.x - g.start.x, s.y - g.start.y) >= DRAG_THRESHOLD_PX) pressBecomesDrag(g, s, e.altKey);
        break;
      case "move":
        updateMove(s, e.ctrlKey || e.metaKey, keys(e).shift);
        edgePan.at(s);
        break;
      case "marquee":
        editor.marquee = { x0: g.start.x, y0: g.start.y, x1: s.x, y1: s.y };
        editor.redraw(); // (only the canvas draws the marquee: the bars and panels are not refreshed at every move)
        break;
      case "rotate": {
        let delta = angleFromRadians(Math.atan2(s.y - g.centre.y, s.x - g.centre.x) - g.start);
        editor.guides = null;
        if (gizmoKeys({ shift: keys(e).shift, alt: keys(e).alt, ctrl: e.ctrlKey || e.metaKey }).turnStep) {
          // Whole 15 degree steps: of the stroke's own angle when one is selected, else of the turn.
          // (A step is TURN / 24, not a whole number; the angle stored must be one.)
          delta = Math.round(Math.round((g.rot0 + delta) / ANGLE_STEP) * ANGLE_STEP) - g.rot0;
        } else if (g.snap) {
          // The shapes themselves (ADR 0171): turned this far, a corner onto a corner or a side, or a side flush along a side; the turn
          // follows from it (a corner keeps its distance from the centre, so it lands on the target's direction).
          const { c: cs, s: sn } = cosSin(delta);
          const { x: cx, y: cy } = g.centre;
          const turn = (x: number, y: number): [number, number] => [cx + (x - cx) * cs - (y - cy) * sn, cy + (x - cx) * sn + (y - cy) * cs];
          const src = g.snap.shape.src;
          const pts = src.flatMap((_, i) => (i % 2 ? [] : turn(src[i]!, src[i + 1]!)));
          const segs = g.snap.shape.srcSegs.map(([a, b, c2, d]): Seg => [...turn(a, b), ...turn(c2, d)]);
          const hit = shapeSnap(g.snap.shape.targets, pts, segs);
          if (hit?.side) {
            const [a, b, c2, d] = segs[hit.source]!, t = hit.guides.seg!;
            let da = Math.atan2(t[3] - t[1], t[2] - t[0]) - Math.atan2(d - b, c2 - a);
            da -= Math.PI * Math.round(da / Math.PI); // (a side has no direction: the nearer of the two ways)
            delta += angleFromRadians(da);
          } else if (hit) delta = angleFromRadians(Math.atan2(hit.to[1] - cy, hit.to[0] - cx) - Math.atan2(src[2 * hit.source + 1]! - cy, src[2 * hit.source]! - cx));
          if (hit) editor.guides = hit.guides;
        }
        editor.preview = { kind: "rotate", ids: g.ids, frame: g.frame, about: g.about, delta };
        // the turn the box has now, in degrees, beside the finger or pointer
        const deg = (normAngle(g.rot0 + delta) / TURN) * 360;
        editor.handleLabel = { x: s.x, y: s.y, text: `${Number(deg.toFixed(1))}°` };
        editor.changed();
        break;
      }
      case "grad":
        updateGradient(s, keys(e).shift);
        break;
      case "round":
        updateCorner(s, false, keys(e).shift);
        break;
      case "textpad":
        updatePadding(s, false, keys(e).shift);
        break;
      case "layouthandle":
        updateLayoutHandle(s, false, keys(e).shift);
        break;
      case "shape":
        updateShape(s, e);
        break;
      case "comic":
        updateComic(g, s, e, false);
        break;
      case "comichandle":
        updateComicHandle(g, s, e, false);
        break;
      case "text":
        // A box dragged out on empty canvas: a text of that width (a click makes one as wide as its words).
        if (!g.moved && Math.hypot(s.x - g.start.x, s.y - g.start.y) >= DRAG_THRESHOLD_PX && !editor.blockEdit() && !textAt(g.start)) {
          g.moved = true;
          editor.shapeDraft = { frame: view.frame, anchor: world(g.start), unit: -view.camera.zi, kind: "rect", bx: 0, by: 0, bw: 0, bh: 0, sides: 6, tips: 5, fill: null, stroke: "#2563eb", width: 1 / 2 ** view.camera.zf };
        }
        if (g.moved) updateShape(s, e);
        break;
      case "pathnode":
        if (!g.dragging && Math.hypot(s.x - g.start.x, s.y - g.start.y) >= DRAG_THRESHOLD_PX) g.dragging = true;
        if (g.dragging) dragPathHandle(s, keys(e).shift);
        break;
      case "node":
        updateNode(s, keys(e).alt, keys(e).shift);
        break;
      case "crop": {
        // The edge being cropped snaps to the lines round it (its sheet's edges, other objects, the grid), as a resized one does; Ctrl: no snapping.
        const ex = g.at.x + s.x - g.start.x, ey = g.at.y + s.y - g.start.y;
        const moveX = g.sides.l || g.sides.r, moveY = g.sides.t || g.sides.b;
        const sn = g.snap && !(e.ctrlKey || e.metaKey) ? lineSnap(ex, ey, g.snap, moveX, moveY) : { x: null, y: null };
        editor.guides = sn.x !== null || sn.y !== null ? { ...(sn.x !== null ? { x: sn.x } : {}), ...(sn.y !== null ? { y: sn.y } : {}) } : null;
        let dx = ((sn.x ?? ex) - g.at.x) / g.ppu, dy = ((sn.y ?? ey) - g.at.y) / g.ppu; // (local units: an upright picture's box is aligned with the screen)
        if (keys(e).shift && moveX && moveY && g.base.w > 0 && g.base.h > 0) {
          // Shift on a corner: the picture keeps its proportions (the side that moved more, relative to its length, leads)
          const dw = g.sides.l ? -dx : dx, dh = g.sides.t ? -dy : dy;
          const k = Math.abs(dw / g.base.w) >= Math.abs(dh / g.base.h) ? dw / g.base.w : dh / g.base.h;
          dx = (g.sides.l ? -1 : 1) * k * g.base.w;
          dy = (g.sides.t ? -1 : 1) * k * g.base.h;
          editor.guides = null;
        }
        const next = cropEdges(g.base, g.sides.l ? dx : 0, g.sides.t ? dy : 0, g.sides.r ? -dx : 0, g.sides.b ? -dy : 0);
        editor.preview = { kind: "replace", ids: [next.id], objs: new Map([[next.id, next]]) };
        replaceCommit = "Crop picture";
        editor.changed();
        break;
      }
      case "scale": {
        const gk = gizmoKeys({ shift: keys(e).shift, alt: keys(e).alt, ctrl: e.ctrlKey || e.metaKey }); // (the one rule of every selection box)
        const { kx, ky, fixed } = scaleFactors(g, s, { shift: gk.keepShape, alt: gk.fromMiddle, noSnap: gk.noSnap });
        // the shape of the box as it is resized, as a ratio (width : height), beside the finger or pointer
        if (editor.scaling) editor.handleLabel = { x: s.x, y: s.y, text: `${Math.round(kx * 1000) / 10}%` };
        else if (g.size0.w > 0 && g.size0.h > 0 && kx > 0 && ky > 0) showRatio(s, g.size0.w * kx, g.size0.h * ky);
        if (g.sheets) {
          // the sheets with what is on them (picked or not), which follows by its pins, as the ratio and size fields do
          const withContents = new Set([...g.ids, ...descendantsOf(doc.all(), new Set(g.ids.filter((id) => isContainer(doc.get(id)))))]);
          const plan = planSheetScale([...withContents].map((id) => doc.get(id)).filter((o): o is CanvasObject => !!o), worldIn(fixed, g.frame), kx, ky, editor.lock !== null, editor.lockRadius, g.frame);
          editor.preview = { kind: "replace", ids: [...plan.keys()], objs: plan };
          replaceCommit = "Resize";
        } else editor.preview = { kind: "scale", ids: g.ids, frame: g.frame, fixed: worldIn(fixed, g.frame), kx, ky, keepWidth: !editor.scaling && editor.lock !== null, keepRadius: !editor.scaling && editor.lockRadius };
        editor.changed();
        break;
      }
    }
  };

  const onPointerUp = (e: PointerEvent): void => {
    const wasTouch = active.get(e.pointerId)?.touch === true;
    active.delete(e.pointerId);
    if (extras.delete(e.pointerId)) {
      window.clearTimeout(modTimer);
      applyKeys(); // (a key lifted: off at once)
      return;
    }
    if (wasTouch && [...active.values()].filter((a) => a.touch).length === 0) {
      if (tap && tap.count >= 2) multiEndAt = performance.now();
      window.clearTimeout(modTimer);
      extras.clear();
      touchShift = false;
      touchAlt = false;
      const t = tap;
      tap = null;
      if (t && e.type === "pointerup" && !t.moved && t.count >= 2 && t.count <= 3 && performance.now() - t.last < TAP_MS && performance.now() - t.t < TAP_ALL_MS) {
        // A quick tap of two or three fingers: undo or redo, and the view as it was before the fingers jiggled it
        pan.remove(e.pointerId);
        view.setCamera(t.cam);
        el.classList.remove("is-panning");
        cancelGesture();
        const had = t.count === 2 ? doc.canUndo : doc.canRedo;
        if (t.count === 2) undo(doc, editor);
        else redo(doc, editor);
        navigator.vibrate?.(had ? 10 : [10, 40, 10]);
        editor.message = had ? (t.count === 2 ? "Undo" : "Redo") : t.count === 2 ? "Nothing to undo" : "Nothing to redo (an edit after an undo clears redo)";
        multiEndAt = performance.now();
        editor.changed();
        return;
      }
    }
    if (pan.has(e.pointerId)) {
      pan.remove(e.pointerId);
      if (pan.size === 0) {
        g = { kind: "none" };
        el.classList.remove("is-panning");
      }
      return;
    }
    if (!("pointerId" in g) || g.pointerId !== e.pointerId) return;
    const cancelled = e.type === "pointercancel";
    el.dataset["lastGesture"] = `${g.kind}${cancelled ? " (cancelled)" : ""}`; // (what the last release ended, for a test or a bug report to read)
    const s = local(e);
    if (g.kind === "scale" || g.kind === "rotate") editor.handleLabel = null; // (the number beside the pointer goes with the drag)
    switch (g.kind) {
      case "perspective":
        if (cancelled && g.moved) editor.perspective?.back();
        break;
      case "reshape":
        if (cancelled) { editor.preview = { kind: "none" }; editor.reshape = null; } else endReshape(g, s);
        break;
      case "erase": {
        if (editor.eraseParts) {
          editor.eraser = { at: s, boxes: [] };
          if (!cancelled) erasePartsOf(g);
          break;
        }
        const ids = cancelled ? new Set<ObjectId>() : erasing(g.picked);
        editor.eraser = { at: s, boxes: [] };
        if (ids.size) {
          // One transaction for the whole swipe, so one undo brings everything back. Originals are never touched here.
          commit(ids.size === 1 ? "Erase object" : `Erase ${ids.size} objects`, [], [...ids]);
          for (const id of ids) editor.selection.delete(id);
        }
        break;
      }
      case "pen":
        if (cancelled) {
          editor.draft = null;
          editor.draftDone = [];
        } else commitPen();
        break;
      case "lasso": {
        const poly = editor.lasso!;
        editor.lasso = null;
        if (!cancelled) { const got = lassoSelect(unlocked(visible()), poly, editor.lassoFilter); pick(editor.lassoFilter === "all" ? boxed(got, poly) : got, e.shiftKey, poly); };
        break;
      }
      case "press": {
        // Ctrl+click where there is a choice (things stacked there, or inside the selection's box): the list to choose from, as a long press gives
        if (!cancelled && (e.ctrlKey || e.metaKey) && !e.altKey && e.pointerType !== "touch" && hooks.revealList(g.start, pickRow, { onlyIfChoice: true, add: g.additive, onOpen: () => undefined })) break;
        // A click: select what is under the pointer (media included), or clear.
        const t = g.click ?? g.target;
        if (t) {
          if (g.additive && editor.selection.has(t.id)) {
            editor.selection.delete(t.id);
            editor.changed();
          } else if (g.exact) {
            editor.select([t.id], g.additive); // Ctrl+click: exactly this thing (a sheet without what is on it)
          } else {
            pick([t.id], g.additive);
          }
        } else if (!g.additive) {
          editor.select([]);
        }
        break;
      }
      case "move":
        edgePan.stop();
        // (let go over a reference window's board: the pictures go onto it, and stay where they were on the canvas)
        if (!cancelled && hooks.droppedOff?.(g.ids, e.clientX, e.clientY)) {
          editor.guides = null;
          editor.preview = { kind: "none" };
          editor.changed();
          break;
        }
        if (!cancelled) updateMove(s, e.ctrlKey || e.metaKey, keys(e).shift);
        editor.guides = null;
        if (cancelled) editor.preview = { kind: "none" };
        else commitPreview();
        break;
      case "marquee": {
        const m = editor.marquee!;
        editor.marquee = null;
        if (!cancelled) {
          const box = { minX: Math.min(m.x0, m.x1), minY: Math.min(m.y0, m.y1), maxX: Math.max(m.x0, m.x1), maxY: Math.max(m.y0, m.y1) };
          const poly = [box.minX, box.minY, box.maxX, box.minY, box.maxX, box.maxY, box.minX, box.maxY];
          pick(boxed(boxSelect(unlocked(visible()), box), poly), g.additive, poly);
        }
        break;
      }
      case "rotate":
      case "scale":
        editor.guides = null;
        if (cancelled) editor.preview = { kind: "none" };
        else commitPreview();
        break;
      case "grad": {
        const p = editor.preview;
        editor.guides = null;
        if (cancelled || p.kind !== "paint") editor.preview = { kind: "none" };
        else commitPaint(doc, editor, { [g.which]: p[g.which] as Gradient });
        break;
      }
      case "crop": {
        const p = editor.preview;
        editor.guides = null;
        if (cancelled || p.kind !== "replace" || !replaceCommit) editor.preview = { kind: "none" };
        else commitPreview();
        break;
      }
      case "round":
        window.clearTimeout(g.timer);
        editor.handleLabel = null;
        if (cancelled || !g.moved) editor.preview = { kind: "none" };
        else updateCorner(s, true, keys(e).shift);
        break;
      case "layouthandle":
        editor.handleLabel = null;
        if (cancelled || !g.moved) editor.preview = { kind: "none" };
        else updateLayoutHandle(s, true, keys(e).shift);
        break;
      case "textpad":
        editor.handleLabel = null;
        if (cancelled || !g.moved) editor.preview = { kind: "none" };
        else updatePadding(s, true, keys(e).shift);
        break;
      case "shape":
        commitShape(s, cancelled, e, g.start);
        break;
      case "comic":
        if (cancelled) {
          editor.preview = { kind: "none" };
          editor.guides = null;
          editor.comicKnife = null;
          editor.handleLabel = null;
          editor.changed();
        } else updateComic(g, s, e, true);
        break;
      case "comichandle":
        if (cancelled) {
          editor.preview = { kind: "none" };
          editor.handleLabel = null;
          editor.changed();
        } else updateComicHandle(g, s, e, true);
        break;
      case "pathnode":
        break; // the node stays; the path goes on until it is closed or ended
      case "node":
        altHeld = e.altKey;
        finishNode(cancelled);
        break;
      case "builder": {
        const b = editor.builder;
        if (b && !cancelled) {
          if (b.removing) for (const i of b.touched) b.deleted.add(i);
          else if (b.touched.length >= 2) {
            // the regions crossed are one shape now, with any group they were already part of
            const joined = new Set(b.touched);
            const keep = b.merged.filter((grp) => !grp.some((i) => joined.has(i)));
            for (const grp of b.merged) if (grp.some((i) => joined.has(i))) for (const i of grp) joined.add(i);
            b.merged = [...keep, [...joined]];
          }
        }
        if (b) b.touched = [];
        break;
      }
      case "nodes": {
        const p = editor.preview;
        editor.preview = { kind: "none" };
        if (cancelled || !g.moved || p.kind !== "nodes" || !p.subs) break;
        const objs = [...p.subs].flatMap(([id, sub]) => {
          const o = doc.get(id);
          return o?.kind === "path" ? [rebuilt(o, sub)] : [];
        });
        if (objs.length) commit(objs.length === 1 ? "Move nodes" : `Move nodes of ${objs.length} paths`, objs);
        break;
      }
      case "cornerlasso": {
        const poly = editor.lasso;
        editor.lasso = null;
        if (cancelled || !poly) break;
        const xs = poly.filter((_, i) => i % 2 === 0), ys = poly.filter((_, i) => i % 2 === 1);
        if (Math.max(...xs) - Math.min(...xs) < DRAG_THRESHOLD_PX && Math.max(...ys) - Math.min(...ys) < DRAG_THRESHOLD_PX) {
          editor.cornerSel = null;
          if (!g.additive && !g.target) editor.select([]); // a click on empty ground clears, as it did (on the shape or another one it keeps the pick)
          break;
        }
        const tgt = gradientTarget();
        const h = tgt && tgt.o.id === g.id ? shapeHandles(tgt.po, true, editor) : null;
        if (!h) break;
        const inside = h.corners.filter((d) => pointInPolygon(d.x, d.y, poly)).map((d) => d.index);
        const prev = g.additive && editor.cornerSel?.id === g.id ? editor.cornerSel.idx : new Set<number>();
        editor.cornerSel = inside.length || prev.size ? { id: g.id, idx: new Set([...prev, ...inside]) } : null;
        break;
      }
      case "nodelasso": {
        const poly = editor.lasso;
        editor.lasso = null;
        if (cancelled || !poly) break;
        const xs = poly.filter((_, i) => i % 2 === 0), ys = poly.filter((_, i) => i % 2 === 1);
        if (Math.max(...xs) - Math.min(...xs) < DRAG_THRESHOLD_PX && Math.max(...ys) - Math.min(...ys) < DRAG_THRESHOLD_PX) {
          if (g.target) {
            // a click on a shape picks it to edit (Shift adds it or takes it away)
            const ids = new Set(g.additive ? editor.selection : []);
            if (ids.has(g.target.id) && g.additive) ids.delete(g.target.id);
            else ids.add(g.target.id);
            editor.select([...ids]);
          } else if (!g.additive) editor.select([]); // a click on empty ground clears, as it did
          break;
        }
        const next = new Map<ObjectId, Set<string>>(g.additive ? [...editor.nodeMulti].map(([id, set]) => [id, new Set(set)]) : []);
        for (const t of nodeTargets()) {
          for (const n of nodesOnScreen(t.po)) {
            if (!pointInPolygon(n.p[0], n.p[1], poly)) continue;
            const set = next.get(t.o.id) ?? new Set<string>();
            set.add(`${n.s}:${n.k}`);
            next.set(t.o.id, set);
          }
        }
        editor.nodeSel = null;
        editor.nodeMulti = next;
        break;
      }
      case "text":
        // Opened after the pointer is released, so the editor keeps the focus.
        editor.shapeDraft = null;
        editor.handleLabel = null;
        if (cancelled || editor.blockEdit()) break;
        {
          // (a box dragged out: its far corner snaps as a drawn shape's does)
          const end = g.moved ? snapPoint(s, g.snap) : s;
          editor.guides = null;
          editor.handleLabel = null;
          if (editor.tool === "note") {
            const wide = g.moved && Math.abs(end.x - g.start.x) >= MIN_TEXT_BOX_PX;
            hooks.newNote?.({ x: wide ? Math.min(end.x, g.start.x) : g.start.x, y: wide ? Math.min(end.y, g.start.y) : g.start.y }, wide ? Math.abs(end.x - g.start.x) : undefined);
            break;
          }
          if (g.moved && Math.abs(end.x - g.start.x) >= MIN_TEXT_BOX_PX) {
            hooks.editText(null, world({ x: Math.min(end.x, g.start.x), y: Math.min(end.y, g.start.y) }), { widthPx: Math.abs(end.x - g.start.x) });
            break;
          }
        }
        hooks.editText(textAt(g.start), world(g.start));
        break;
    }
    g = { kind: "none" };
    editor.changed();
  };

  let lastNodeAdd = -Infinity;
  const NODE_ADD_DOUBLE_MS = 500;
  const onDoubleClick = (e: MouseEvent): void => {
    if (hooks.noDoubleClick) return void e.preventDefault();
    if (performance.now() - editor.fingerListAt < 1500) return; // (the lift of a long press is not the second click of a double-click)
    if (!editor.readOnly && editor.selection.size && !editor.sourcePick && !editor.blockEdit()) {
      // On the rotate handle: what is selected turns straight again (as Reset rotation), the same handle in every tool that shows it.
      const vis = visible(), sel = selectedFrame(vis, editor, view.viewport), at = local(e);
      if (sel && canRotate(vis, editor) && inRotateZone(at, sel.frame, sel.handle) && !itemLabelAt(hooks.labels(), at.x, at.y)) {
        void pressCommand("item.resetRotation");
        return;
      }
    }
    if (effectiveTool() === "path" && editor.pathDraft) {
      // The two presses of the double-click each placed a node on the same spot: keep one, and end the path.
      const d = editor.pathDraft;
      if (d.n.length > NODE) d.n.splice(d.n.length - NODE, NODE);
      commitPath(false);
      return;
    }
    if (editor.tool === "node" && !editor.readOnly) {
      // On a path: all of that closed path's nodes, and its holes', to move as one. (A double-click on a line first added a node there: that goes.)
      const at = local(e);
      if (performance.now() - lastNodeAdd < NODE_ADD_DOUBLE_MS) undo(doc, editor);
      lastNodeAdd = -Infinity;
      for (const t of nodeTargets()) {
        if (t.o.net) continue;
        const hit = hitNodes(t.po, at.x, at.y, null);
        if (hit?.kind !== "point" && hit?.kind !== "seg") continue;
        const subs = baked(t.o).sub;
        const keys = new Set<string>();
        for (const si of [hit.s, ...holesOf(subs, hit.s)]) for (let k = 0; k < nodeCount(subs[si]!); k++) keys.add(`${si}:${k}`);
        if (!e.shiftKey) editor.nodeMulti.clear();
        editor.nodeMulti.set(t.o.id, new Set([...(editor.nodeMulti.get(t.o.id) ?? []), ...keys]));
        editor.nodeSel = null;
        editor.changed();
        return;
      }
      return;
    }
    // A double-click on a gutter's middle handle merges the two panels across it (ADR 0206), with the Select or the Panel tool
    if ((effectiveTool() === "panel" || effectiveTool() === "select") && !editor.readOnly && !editor.blockEdit()) {
      const at = local(e), ch = comicHandles(doc, editor, visible()), h = ch && comicHandleAt(ch.handles, at.x, at.y);
      if (ch && h?.what === "move") {
        const r = mergeGutter(doc, ch.page, ch.panels, ch.gutters[h.gutter]!);
        if (r) {
          commit("Merge two panels", r.next, r.removed);
          editor.select([r.next[0]!.id]);
        } else {
          editor.message = "This gutter runs along more than two panels: select the two to merge and use Merge panels.";
          editor.changed();
        }
        return;
      }
    }
    if (effectiveTool() === "panel" && !editor.readOnly) {
      const hit = comicAt(local(e));
      if (hit && !hit.panel && !editor.blockEdit()) {
        const r = mergeAt(doc, hit.page, hit.at, 10 / hit.po.proj.ppu);
        if (r) {
          commit("Merge two panels", r.next, r.removed);
          editor.select([r.next[0]!.id]);
        }
        return;
      }
    }
    // (with a tool that makes things, a double-click on what it has just made does as with the Select tool: a balloon's words, ADR 0198)
    const onMade = editor.editsMade && (() => { const top = pickAll(unlocked(visible()), local(e).x, local(e).y)[0]?.obj; return !!top && editor.made.has(top.id); })();
    if ((effectiveTool() !== "select" && !onMade) || editor.readOnly) return;
    const s = local(e);
    // A double-click on the main radius dot opens the corners out (or closes them): it is not a double-click on the shape.
    const unit = gradientTarget();
    if (unit) {
      const open = editor.cornersOpen === unit.o.id;
      const dots = shapeHandles(unit.po, open, editor);
      const pick = dots && hitCornerHandle(dots, s.x, s.y, open);
      if (pick?.what === "main") {
        toggleCorners(unit.o.id);
        return;
      }
    }
    // A double-click on a picked sheet that is on another sheet goes one level into it: what is on it under the pointer is picked.
    const only = editor.selection.size === 1 ? doc.get([...editor.selection][0]!) : undefined;
    const onlyId = only?.id;
    if (onlyId !== undefined && isContainer(only) && only.parent !== undefined && !only.container.mask) {
      const next = clickPick(visible(), s, onlyId);
      if (next && next.id !== onlyId && inside(next, onlyId)) {
        pick([next.id]);
        return;
      }
    }
    // A double-click on what a clipping mask cuts goes into the mask: from then on its things are picked one by one.
    const hit = pickAll(unlocked(visible()), s.x, s.y)[0]?.obj;
    const mask = hit ? maskAbove(hit) : null;
    if (hit && mask) {
      editor.openMask = mask.id;
      editor.select(expandToUnits(doc.ordered(), [hit], editor.entered));
      editor.changed();
      return;
    }
    // (a sheet in a group: into the group, the sheet first)
    const sheet = hit && ancestorsOf((id) => doc.get(id), hit).at(-1);
    if (sheet && inClosedGroup(sheet) && isInside(sheet, editor.entered)) {
      editor.entered = sheet.groups!.slice(0, editor.entered.length + 1);
      editor.select(expandToUnits(doc.ordered(), [sheet], editor.entered));
      return;
    }
    // A double-click on a grouped object goes one group deeper; once inside, it edits (text) as before.
    if (hit?.groups && hit.groups.length > editor.entered.length && isInside(hit, editor.entered)) {
      editor.entered = hit.groups.slice(0, editor.entered.length + 1);
      const gid = editor.entered[editor.entered.length - 1]!;
      if (hit.boolOps?.[gid]) {
        // Into a boolean group (ADR 0103): what is under the pointer now is one of its shapes, not the result that was double-clicked.
        const inner = pickAll(unlocked(visible()), s.x, s.y)[0]?.obj;
        editor.select(inner ? expandToUnits(doc.ordered(), [inner], editor.entered) : []);
        return;
      }
      editor.select(expandToUnits(doc.ordered(), [hit], editor.entered));
      return;
    }
    // A double click on the empty body of a sheet with things on it does nothing (it is ground, as for a click).
    if (hit && isContainer(hit) && !isMaskSheet(hit) && hasThingsOn(hit)) return;
    // A double-click on a path edits its nodes.
    if (hit?.kind === "path" && hit.params?.balloon) {
      // (on its outline: one more tail; anywhere else: its words)
      const po = visible().find((p) => p.obj.id === hit.id);
      const at = po && localOf(po, s.x, s.y);
      const q = hit.params;
      if (po && at && nearOutline(q.box as Box, q.balloon!, [at.x, at.y], 10 / po.proj.ppu)) {
        editor.select([hit.id]);
        commitShapeNumbers(doc, editor, { balloon: (b, box) => withTailAt(box, b, [at.x, at.y]) }, true);
        return;
      }
      const words = balloonText(doc, hit);
      if (words) hooks.editText(words, world(s));
      return;
    }
    if (hit?.kind === "path") {
      editor.select([hit.id]);
      editor.setTool("node");
      return;
    }
    if (hit?.kind === "image") hooks.openItem?.(hit.assetId, hit.id);
    const t = textAt(s);
    if (t) hooks.editText(t, world(s));
  };

  // ---- keyboard ----------------------------------------------------------
  const onKeyDown = (e: KeyboardEvent): void => {
    if (hooks.active && !hooks.active()) return;
    if (!canvasShortcutsActive(e)) return;
    if (e.key === "Control" || e.key === "Meta") reveal.key(true);
    if (e.key === "Alt") {
      altDown = true;
      showCopy();
    }
    const mod = e.ctrlKey || e.metaKey;
    const key = e.key.toLowerCase();
    if (editor.gapFill && g.kind === "none" && (e.key === "Enter" || e.key === "Escape")) {
      finishGapFill(editor);
      e.preventDefault();
      return;
    }
    if (editor.builder && g.kind === "none" && (e.key === "Enter" || e.key === "Escape")) {
      finishShapeBuilder(doc, editor, e.key === "Enter");
      e.preventDefault();
      return;
    }
    if (editor.perspective && g.kind === "none" && (e.key === "Enter" || e.key === "Escape")) {
      pressCommand(e.key === "Enter" ? "item.perspectiveApply" : "item.perspectiveCancel", {}, "key");
      e.preventDefault();
      return;
    }
    // (each key runs its command, ADR 0205: the same action as its button, its menu row and an outside caller's)
    const press = (id: string): boolean => pressCommand(id, {}, "key");
    if (mod && key === "z") {
      if (g.kind !== "none") return;
      press(e.shiftKey ? "edit.redo" : "edit.undo");
    } else if (mod && key === "y") {
      if (g.kind === "none") press("edit.redo");
    } else if (mod && key === "a") {
      press("edit.selectAll");
    } else if (mod && key === "d") {
      press("edit.duplicate");
    } else if (mod && !e.shiftKey && !e.altKey && (key === "b" || key === "i" || key === "u")) {
      press(key === "b" ? "text.bold" : key === "i" ? "text.italic" : "text.underline"); // (on selected texts, as while typing)
    } else if (mod && e.altKey && key === "g") {
      press("edit.sheet");
    } else if (!mod && e.shiftKey && !e.altKey && key === "a") {
      press("edit.autoLayout");
    } else if (!mod && e.shiftKey && !e.altKey && (key === "h" || key === "v") && editor.selection.size && g.kind === "none") {
      press(key === "h" ? "edit.flipH" : "edit.flipV");
    } else if (!mod && e.shiftKey && !e.altKey && key === "i" && g.kind === "none") {
      press("view.isolate");
    } else if (!mod && !e.altKey && g.kind === "none" && (e.key === "<" || e.key === ">" || (e.shiftKey && (key === "m" || key === "n")))) {
      press(e.key === "<" ? "view.turnLeft" : e.key === ">" ? "view.turnRight" : key === "m" ? "view.mirror" : "view.straighten");
    } else if (mod && key === "g") {
      press(e.shiftKey ? "edit.ungroup" : "edit.group");
    } else if (mod && key === "e") {
      press("edit.flatten");
    } else if (mod && (e.key === "]" || e.key === "[")) {
      press(e.key === "]" ? "edit.front" : "edit.back");
    } else if (mod && e.key === " ") {
      // The focus key (the keymap sends F here as Ctrl+Space) brings the selection into view; again: everything visible at this zoom (the cycle is in item-navigation.ts)
      if (!e.repeat && g.kind === "none") press("view.focus");
    } else if (mod || e.altKey) {
      return;
    } else if (e.key === "#" || e.key === "@") {
      press(e.key === "#" ? "find.tag" : "find.bookmark");
    } else if (e.key === " ") {
      spaceAt = performance.now();
      if (e.repeat) spaceRepeats = true;
      if (!spaceDown) {
        spaceDown = true;
        el.classList.add("is-hand");
      }
    } else if (hooks.navForKey(key)) press(`nav.${hooks.navForKey(key)!}`);
    else if (key === "k") press(editor.scaling ? "tool.select" : "tool.scale"); // (pressed again: off)
    else if (!e.shiftKey && hooks.toolForKey(key)) press(TOOL_COMMAND[hooks.toolForKey(key)!]);
    else if (e.key === "Enter" && editor.pathDraft) {
      commitPath(false);
    } else if (e.key === "Enter" && e.shiftKey && editor.tool === "select" && g.kind === "none" && outOfSheet()) {
      // (Shift+Enter: the sheet that holds what is picked)
    } else if (e.key === "Enter" && !e.shiftKey && editor.tool === "select" && g.kind === "none" && intoSheet()) {
      // (Enter: what is on the picked sheet)
    } else if (e.key === "Enter" && editor.tool === "node") {
      editor.setTool("select"); // Enter finishes editing nodes, like Esc
    } else if (e.key === "Enter" && editor.tool === "select" && g.kind === "none" && (editor.cropId || (editor.selection.size === 1 && (() => { const q = doc.get([...editor.selection][0]!); return q?.kind === "image" && !q.media && !q.rot && !q.locked; })()))) {
      editor.cropId = editor.cropId ? null : [...editor.selection][0]!; // Enter on a still picture starts cropping it, and finishes
      editor.changed();
    } else if (e.key === "Enter" && editor.tool === "select" && g.kind === "none" && editor.selection.size === 1 && doc.get([...editor.selection][0]!)?.kind === "path" && !doc.get([...editor.selection][0]!)?.locked) {
      editor.setTool("node"); // Enter on a shape edits its nodes
    } else if (e.key === "Escape") {
      if (editor.attachMode || editor.cropId) {
        editor.attachMode = false; // Esc leaves Attach, or Crop, first
        editor.cropId = null;
        editor.changed();
      } else if (editor.pathDraft) commitPath(false); // Esc ends the path being drawn, open
      else if (g.kind !== "none" && g.kind !== "pan") cancelGesture();
      else if (editor.tool !== "select") editor.setTool("select"); // Esc: back to the Select tool
      else if (editor.scaling) editor.setTool("select");
      else if (editor.openMask) {
        // Leave the clipping mask that was gone into: the mask is picked again, whole.
        const m = doc.get(editor.openMask);
        editor.openMask = null;
        editor.select(m ? expandToUnits(doc.ordered(), [m], editor.entered) : []);
      } else if (editor.entered.length && [...doc.all()].some((o) => o.boolOps?.[editor.entered.at(-1)!])) {
        // Leave the boolean group entered last; what was picked inside it stays selected. (any other group: everything is let go of at once)
        editor.entered = editor.entered.slice(0, -1);
        editor.changed();
      } else {
        editor.entered = [];
        editor.select([]);
      }
    } else if (e.key === "Delete" || e.key === "Backspace") {
      const d = editor.pathDraft;
      if (d) {
        // While a path is being drawn, Backspace takes back its last node.
        d.n.splice(d.n.length - NODE, NODE);
        if (!d.n.length) editor.pathDraft = null;
        editor.changed();
      } else if (!(editor.tool === "node" && deleteNode())) press("edit.delete");
    } else {
      return;
    }
    e.preventDefault(); // (one place for every key above; a command's key is also kept from the browser by the keymap: settings/keymap.ts)
  };

  const onKeyUp = (e: KeyboardEvent): void => {
    if (hooks.active && !hooks.active()) return;
    if (e.key === "Control" || e.key === "Meta") reveal.key(false);
    if (e.key === " ") releaseSpace();
    if (e.key === "Alt") {
      altDown = false;
      showCopy();
    }
  };

  const onDown = asGesture(onPointerDown); // (a click that fills a gap or attaches: the gesture's too)
  const upGesture = asGesture(onPointerUp);
  const onUp = (e: PointerEvent): void => {
    upGesture(e);
    showCopy(); // (the copy dropped: the cursor of what is under the pointer again)
  };
  const onDouble = asGesture(onDoubleClick);
  const onKey = asGesture(onKeyDown);
  // commands: canvas.gesture (each gesture's end runs it: a stroke, a shape, a drag)
  el.addEventListener("pointerdown", onDown);
  el.addEventListener("pointermove", onPointerMove);
  // commands: canvas.gesture (each gesture's end runs it)
  el.addEventListener("pointerup", onUp);
  // commands: canvas.gesture (a gesture the browser ends is cancelled, or runs it)
  el.addEventListener("pointercancel", onUp);
  // If the browser takes the pointer away (a lost release, the window losing focus), end the gesture as cancelled.
  const onLostCapture = (e: PointerEvent): void => {
    if ("pointerId" in g && g.pointerId === e.pointerId) onUp(new PointerEvent("pointercancel", { pointerId: e.pointerId, clientX: e.clientX, clientY: e.clientY }));
  };
  el.addEventListener("lostpointercapture", onLostCapture);
  // commands: canvas.gesture (a double-click on the canvas edits what is under it: its words, a tail, its nodes)
  el.addEventListener("dblclick", onDouble);
  // Moving onto a bar or panel over the canvas ends the hover (the resize cursor must not stay on the canvas).
  const onLeave = (): void => {
    reveal.move(null, false);
    setHover(null);
    delete el.dataset["hover"];
    el.classList.remove("is-add", "is-node", "is-copy");
    lastAt = null;
    if (g.kind === "none" && editor.handleLabel) {
      editor.handleLabel = null;
      editor.changed();
    }
  };
  el.addEventListener("pointerleave", onLeave);
  // Leaving the Path tool ends the path being drawn (open).
  let hadSelection = false;
  const unsubscribe = editor.subscribe(() => {
    syncPerspective();
    if (editor.pathDraft && editor.tool !== "path") commitPath(false);
    const has = editor.selection.size > 0;
    if (g.kind === "none") {
      // Radius and node editing end by themselves when the shape is let go (a click elsewhere, Esc, delete) or another one is picked.
      if (editor.cornersOpen !== null && !(editor.selection.size === 1 && editor.selection.has(editor.cornersOpen))) {
        editor.cornersOpen = null;
        editor.cornerSel = null;
      }
      if (editor.tool === "node" && hadSelection && !has && !editor.pathDraft) editor.setTool("select");
      hadSelection = has; // (not while a gesture runs: a lasso that clears the selection ends the mode when it is over)
    }
  });
  // commands: edit.*, view.focus, find.*, nav.*, the tools (onKeyDown presses them); Space holds the hand, Enter and Escape finish what is drawn
  window.addEventListener("keydown", onKey);
  // view-state: (Space or Ctrl let go: the hand and the reveal end)
  window.addEventListener("keyup", onKeyUp);
  // Away from the window (or back to it) a key's release may never come here: Space is up until its keydown comes again.
  // view-state: (Space let go when the window loses the keys)
  window.addEventListener("blur", releaseSpace);
  window.addEventListener("focus", releaseSpace);
  document.addEventListener("visibilitychange", releaseSpace);
  return () => {
    if (editor.perspective) (editor.perspective = null), (editor.preview = { kind: "none" }); // (the canvas is left: what was not applied is not kept)
    gestureDocs.delete(gestureKey);
    el.removeEventListener("pointerdown", onDown);
    edgePan.stop();
    el.removeEventListener("pointermove", onPointerMove);
    el.removeEventListener("pointerup", onUp);
    el.removeEventListener("pointercancel", onUp);
    el.removeEventListener("lostpointercapture", onLostCapture);
    el.removeEventListener("dblclick", onDouble);
    el.removeEventListener("pointerleave", onLeave);
    window.removeEventListener("keydown", onKey);
    window.removeEventListener("keyup", onKeyUp);
    window.removeEventListener("blur", releaseSpace);
    window.removeEventListener("focus", releaseSpace);
    document.removeEventListener("visibilitychange", releaseSpace);
    unsubscribe();
  };
}

/** Select everything that shows (the members of a boolean group are what its result is made of: they go with it, and are shown only inside it). */
export function selectEverything(doc: DocumentStore, editor: EditorState): void {
  const shown = doc.ordered().filter((o) => !o.hidden && !o.locked && boolGroupsOf(o).every((g) => g.own || editor.entered.includes(g.gid)));
  editor.select(expandToUnits(doc.ordered(), shown, editor.entered));
}

/**
 * Select the hidden copies: each thing that lies exactly on an identical one (same kind, place, size and look; its name and group
 * aside, and its place in the stack), all but the lowest of each set. A sheet's copy carries its own things, which go with it. Returns how many.
 */
export function selectCopies(doc: DocumentStore, editor: EditorState): number {
  const seen = new Set<string>();
  const copies: ObjectId[] = [];
  for (const o of doc.ordered()) {
    if (o.locked) continue;
    const { id: _id, z: _z, name: _name, groups: _groups, groupNames: _names, ...rest } = serializeObject(o) as Record<string, unknown>;
    const key = canonical(rest);
    if (seen.has(key)) copies.push(o.id);
    else seen.add(key);
  }
  editor.select(copies);
  return copies.length;
}

/** The same value written the same way whatever order its fields were set in (a copy's record may list them in another order). */
function canonical(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(canonical).join(",")}]`;
  if (v && typeof v === "object") return `{${Object.keys(v).filter((k) => (v as Record<string, unknown>)[k] !== undefined).sort().map((k) => `${JSON.stringify(k)}:${canonical((v as Record<string, unknown>)[k])}`).join(",")}}`;
  return JSON.stringify(v) ?? "null";
}
