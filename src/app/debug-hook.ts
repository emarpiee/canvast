import { commandGuard, internal } from "../commands/guard";
import { layerStats } from "../render/adjust-shape";
import { planner } from "../planner";
import { copiesWritten } from "../settings/local-copy";
import { clipboardState } from "./actions";
import { commands } from "../commands/registry";
import { ruleProblems } from "../commands/rule";
import type { Caller, CommandRow, Options, Result } from "../commands/types";
import { openBackupKey } from "../storage/sealed-open";
import { openNotesAsText } from "../ui/note-session";
import type { DesktopCatalog, DesktopLibrary } from "../storage/desktop-library";
import { externalFolder } from "../storage/external-folder";
import { importTesting } from "../storage/archive";
import { libraryTesting } from "../storage/library-mirror";
import { nameCheckTesting, thumbQueueStats } from "../ui/assets-view";
import { libraryPaging } from "../assets/library-match";
import type { IdbStorage } from "../storage/idb-storage";
import { beginProgress } from "./progress";
import { menuAvoid } from "../ui/more-menu";
import type { Progress } from "./progress";
import type { Dir } from "../storage/external-folder";

let testProgressHandle: Progress | null = null;

/** A stand-in for the folder the picker gives (the native picker cannot be driven): files kept in a database of their own, so they outlive a reload. */
function testDb(name: string): Promise<IDBDatabase> {
  return new Promise((res, rej) => {
    const r = indexedDB.open(`test-folder-${name}`, 1); // (not "canvast*": a reset deletes those, and a real folder is on the disk)
    r.onupgradeneeded = () => r.result.createObjectStore("f");
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}
async function testDirKeys(name: string): Promise<string[]> {
  const db = await testDb(name);
  return (await req(db.transaction("f").objectStore("f").getAllKeys())) as string[];
}
function testDir(name: string): Dir {
  const run = async <T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> => req(fn((await testDb(name)).transaction("f", mode).objectStore("f")));
  return {
    name,
    keys: () => ({
      async *[Symbol.asyncIterator]() {
        for (const k of await testDirKeys(name)) yield k;
      },
    }),
    getFileHandle: async (n, o) => {
      if (!(await run("readonly", (s) => s.count(n))) && !o?.create) throw new DOMException("none", "NotFoundError");
      return {
        getFile: async () => new File([(await run("readonly", (s) => s.get(n))) ?? new Blob([])], n),
        createWritable: async () => ({ write: async (b: Blob) => void (await run("readwrite", (s) => s.put(b, n))), close: async () => undefined }),
      };
    },
    removeEntry: async (n) => {
      if (!(await run("readonly", (s) => s.count(n)))) throw new DOMException("none", "NotFoundError");
      await run("readwrite", (s) => s.delete(n));
    },
  };
}
import * as D from "../core/dyadic";
import {
  deserializeCamera,
  screenToWorld,
  serializeCamera,
  worldToScreen,
} from "../core/camera";
import type { ScreenPoint, SerializedCamera } from "../core/camera";
import { findLandmark } from "../scene/landmarks";
import type { ViewState } from "./view-state";
import type { FrameBreakdown, FrameStats } from "./frame-stats";
import type { BenchScene } from "./bench";
import type { FrameIndex } from "../scene/frame-index";
import type { CanvasObject } from "../doc/model";
import { worldForm } from "../doc/model";
import { cameraIn } from "../scene/frame-index";
import { classifyCoarse } from "../render/coarse";
import type { WorldPoint } from "../core/camera";
import { approxIn, depthOf, deserializeFrameCamera, expressExactIn, expressIn, levelsBetween, toAbsoluteCamera } from "../core/frames";
import { generateBenchScene } from "./bench";
import { panBy, zoomAt } from "../core/camera";
import type { DocumentStore } from "../doc/document-store";
import type { SerializedObject } from "../doc/model";
import { serializeObject, serializeWorld } from "../doc/model";
import type { EditorState, Tool } from "./editor-state";
import type { Session } from "./session";
import { projectObject } from "../render/projection";
import { exactStrokeEdgeDistancePx } from "../render/stroke-coverage";
import type { ScreenBox } from "../render/projection";
import type { LassoFilter } from "../render/hit-test";
import type { AppView } from "../ui/view-switch";
import type { DensityLayer } from "../render/density";
import type { CatalogEntry, CatalogListing, GcReport, ThumbRecord } from "../assets/asset-catalog";
import { done, req } from "../storage/idb";
import { lastCopiedText } from "../ui/text-editor";
import { glyphScale, layoutOf } from "../text/layout";
import { glyphFont } from "../text/fonts";
import type { PlacedGlyph, Line } from "../text/layout";
import type { TextObject } from "../doc/model";
import { localToWorld } from "../doc/edit-ops";
import type { QualityGovernor } from "./quality";
import { selectedFrame } from "../render/scene-renderer";
import { shapeHandles } from "../interaction/path-edit";
import { visibleObjects } from "../render/scene-view";
import { comicHandles } from "../interaction/comic-handles";

/**
 * Inspection API for automated navigation tests and manual diagnosis.
 * Installed only in debug builds or when the page URL hash contains "debug".
 * World coordinates cross this boundary as exact "<mantissa>p<exponent>"
 * strings so tests never see a rounded value.
 */
export interface DebugHook {
  /** Every command now (ADR 0205): what an outside caller reads. */
  commandList(filter?: string): CommandRow[];
  /** Run a command by id as this caller, with its result. */
  runCommand(id: string, options?: Options, caller?: Caller): Promise<Result>;
  /** Whether the app has a command of this id (its palette-only ones too). */
  hasCommand(id: string): boolean;
  /** The ids of the commands run last (at most 50, the latest last): what a key or a button really ran. */
  commandsRun(): string[];
  /** The changes of the person's data made while no command ran (commands/guard.ts): none, or a mistake. */
  editsOutsideCommands(): string[];
  /** A command run as an AI agent's call: its answer, and the agent's pointer, button and list as a real link shows them. */
  agentRun(id: string, options?: Options, canvas?: string, /** Which connection, to be several agents. */ session?: string): Promise<unknown>;
  /** The AI agent button shown as connected (true) or waiting (Settings > AI agents on). */
  agentShown(connected: boolean): void;
  /** What the canvas does once it has rested a while (B125), now: the decoded pictures not on the screen are let go. */
  restNow(): void;
  /** When the canvas last asked for its rest and what a view left was last let go (the library bench reads it). */
  restInfo(): Record<string, unknown>;
  /** The commands that do not follow the rule yet, each with what it lacks (the live audit). */
  commandRuleProblems(): Array<{ id: string; source: string; missing: string[] }>;
  camera(): SerializedCamera;
  /** The box of the selected things on the screen (client px), as menus and popovers keep clear of it; null: nothing selected. */
  selectionBox(): { left: number; top: number; right: number; bottom: number } | null;
  /** Zoom by any number of levels (≤ 2^50) about the centre, in frames: cheap at any depth (ADR 0014). */
  jump(levels: number): void;
  /** Gliding between views, in ms (0: off; the test session starts with it off). */
  glide(ms: number): void;
  /** Write a setting by key, as the Settings view does. */
  setSetting(key: string, value: unknown): void;
  /** Read a setting by key. */
  getSetting(key: string): unknown;
  /** Absolute zoom level as a BigInt string (exact at any depth). */
  depth(): string;
  /** Each object's frame: level (BigInt string, K-steps below the world frame) and id; world-frame objects have level "0". */
  objectFrames(): Array<{ id: string; kind: string; level: string; frame: number | null }>;
  setCamera(cam: SerializedCamera): void;
  viewport(): { width: number; height: number };
  worldToScreen(x: string, y: string): ScreenPoint;
  screenToWorld(x: number, y: number): { x: string; y: string };
  landmarkScreen(id: string): ScreenPoint & { sizePx: number };
  frameTimes(): number[];
  resetFrameTimes(): void;
  frameCount(): number;
  /** Whether the view is moving now (names, hover and the selection's outlines are hidden until it rests). */
  viewMoving(): boolean;
  nextFrame(): Promise<void>;
  /** Count canvas pixels that differ from the background colour (sampled). */
  inkedPixels(step?: number): number;
  /** RGB of the canvas pixel at CSS px (x, y). */
  pixelAt(x: number, y: number): [number, number, number];
  objects(): SerializedObject[];
  /** Objects as stored (frame form: local numbers, frame id); works at any depth, unlike `objects()`. */
  storedObjects(): SerializedObject[];
  selection(): string[];
  /** What the pointer outlines (what a click would pick), or null. */
  hoverIds(): string[] | null;
  /** What a paste here would find: objects copied in this tab, and whether the system clipboard still counts as theirs. */
  clipboard(): { copied: boolean; ours: boolean; picture: boolean };
  /** Select these objects (as a pick on the canvas would). */
  select(ids: string[]): void;
  /** The list beside the pointer while Ctrl is held: the rows it shows, how many it has, how far it is scrolled (null: none). */
  revealList(): { ids: Array<string | null>; total: number; scroll: number } | null;
  tool(): Tool;
  setTool(t: Tool): void;
  setLassoFilter(f: LassoFilter): void;
  /** The names drawn above items at the last frame (sheets, pictures, named items). */
  itemLabels(): Array<{ id: string; text: string; x: number; y: number; w: number; h: number }>;
  /** The selected comic page's handles on screen (ADR 0206), and the gutter chosen on it (its two sides' panels). */
  comicHandles(): { handles: Array<{ what: string; gutter?: number; x: number; y: number }>; chosen: { a: string[]; b: string[] } | null };
  /** Projected screen geometry of an object (null when offscreen). */
  objectScreen(id: string): { box: ScreenBox; q: number[]; radius: number } | null;
  /** An object's screen box as it is drawn now: with what is being dragged, and what makes room for it (live reflow, ADR 0193). */
  shownBox(id: string): ScreenBox | null;
  /** Save the view and collect stored frames nothing refers to (normally done after many frames were written). */
  collectFrames(): Promise<void>;
  /** Number of stored frame records of the current canvas. */
  storedFrameCount(): Promise<number>;
  /** How a coarse object (far above the camera) is drawn: "cover", "miss", "exact", or "near" when it is not coarse. */
  coarseState(id: string): "cover" | "miss" | "exact" | "near";
  canUndo(): boolean;
  canRedo(): boolean;
  flushSave(): Promise<string>;
  /** The pictures of the bookmarks ("" where one has none), and taking them all away (to test filling them in). */
  bookmarkThumbs(): string[];
  dropBookmarkThumbs(): Promise<void>;
  saveStatus(): string;
  /** Workspace/session state for storage tests. */
  session(): {
    current: { workspaceId: string; boardId: string; canvasId: string } | null;
    readOnly: boolean;
    lease: string;
    revision: number;
    lastCommit: { puts: number; deletes: number; revision: number } | null;
    startup: string | null;
    migration: unknown;
    tree: Array<{ id: string; name: string; canvases: Array<{ id: string; name: string; objectCount: number; revision: number }> }> | null;
  };
  /** Ids of the objects stored (in IndexedDB) for a canvas. */
  storedObjectIds(canvasId: string): Promise<string[]>;
  /** Signed px distance from a screen point to a stroke's outline (negative inside), computed exactly. */
  strokeEdgeDistance(id: string, x: number, y: number): number;
  /** When each step of the startup finished, in ms since the page began to load (`loaded`, `indexed`, `first-frame`; a step not reached yet is absent). */
  startupMarks(): Record<string, number>;
  /** Put a generated benchmark scene in the document and in storage (in chunks, as edits), then wait until it is saved: the stored canvas a restart loads. */
  benchStore(scene: BenchScene): Promise<{ objects: number; ms: number }>;
  /** Run one of the session's own board and canvas operations (as the Boards UI does). */
  workspaceOp(op: "newBoard" | "newCanvas" | "renameBoard" | "renameCanvas" | "deleteCanvas" | "moveCanvas", ...args: Array<string | number>): Promise<void>;
  /** Write what the desktop build's workspace folder does not have yet (its storage's flush). */
  flushStorage(): Promise<void>;
  /** Wait for the database copy of what localStorage holds (settings, the Library's look): a reload may follow. */
  localCopies(): Promise<void>;
  /** Organize the library as its panel does, with the library's undo: a new folder (`id`, `name`, parent id or ""), file an item (`hash`, folder id or "" for none), rename an item or a folder, undo, redo. */
  /** Each open note as markdown or text, and whether that keeps all of it (what Save asks about). */
  notesAsText(): Array<{ name: string; text: string }>;
  /** The text of the Notes view's note, board or calendar of this name, as its file holds it now (null: none). */
  plannerText(name: string): Promise<string | null>;
  /** The Notes view's files: each one's name, what the view calls it (a kanban's title), and whether it is hidden. */
  plannerRows(): Array<{ name: string; label: string; hidden: boolean }>;
  /** Whether a desktop backup's key file opens with a password here (the browser's scrypt): true, false, or the error it threw. */
  backupKeyOpens(keyText: string, password: string): Promise<boolean | string>;
  /** The desktop library mirror's kept state (its folders, the folders seen on disk), for a failing test to say. */
  libraryState(): Promise<unknown>;
  /** How many files the desktop build's writes into the workspace folder have had to move or write so far (what its notice counts). */
  folderFilesWritten(): number;
  libraryOp(op: "createFolder" | "file" | "rename" | "note" | "tag" | "renameFolder" | "hide" | "hideFolder" | "showFolder" | "undo" | "redo", ...args: string[]): Promise<void>;
  /** The Hidden password as Settings and the Hidden list use it: set (or remove, with no password), check (which opens the desktop build's key), lock; the result, and the key's state after. */
  hiddenOp(op: "set" | "check" | "lock", password?: string, current?: string): Promise<{ ok: boolean; state: string }>;
  /** The bytes of a stored original as the app reads it (a hidden one opened with the key), or null when it cannot be read. */
  originalBytes(hash: string): Promise<number[] | null>;
  /** Whether the canvas draws this original as locked (with a padlock). */
  pictureLocked(hash: string): boolean;
  /** Replace the document with a generated benchmark scene (no history, no save). */
  benchLoad(scene: BenchScene): Promise<{ objects: number; generateMs: number; loadMs: number; heapMB: number | null }>;
  /**
   * Render `frames` frames synchronously while panning and zooming along a
   * fixed trajectory (pan 37 px/frame in a square, zoom ±0.05 level
   * oscillation), returning timing percentiles.
   */
  benchRun(frames: number, mode?: BenchMode): BenchRunResult;
  /** Turn the density preview on or off; and the squares it drew in the last recomputed frame. */
  setDensity(on: boolean): void;
  densityCells(): number;
  /** The kept picture of the view on, or off: drawn directly (to compare). */
  setKeptPicture(on: boolean): void;
  /**
   * What the canvas shows now against the same frame drawn directly (pictures off, everything else the same: the outlines, the names, a
   * drag going on): the share of 16 × 16 blocks whose mean colour differs by more than `limit`. A soft picture while moving matches; a
   * missing, cut or doubled piece does not. `sharp`: how sharp it is against the direct one (1 the same; a blurred one less). Both pictures
   * (JPEG) when a block differs. It draws the frame twice more (the check's own time).
   */
  shownVsDirect(limit: number): { blocks: number; bad: number; sharp: number; shown?: string; direct?: string };
  /** What the kept picture of the view has drawn: whole views, strips and areas, bands of a new picture, and new pictures swapped in. */
  /** Things in view that the kept picture's bands would miss: the view asked whole, and as `bands` horizontal bands of the area query. */
  retainedStats(): { layers: { made: number; laid: number }; whole: number; parts: number; bands: number; swaps: number; longestBandMs: number; longestDrawMs: number; longestWholeMs: number; starts: number; drops: number; waits: number; previews: number; surrounds: number; bare: number; bareFrames: number; bareSum: number; laid: number; bareNow: number; listMs: number; drawMs: number; drawnThings: number; busy: boolean; zooms: unknown; laidList: unknown };
  /** The canvas shows its things sharp, with nothing of the view left to draw. */
  pictureSettled(): boolean;
  /** Decoded images held (count, bytes, budget), and set the budget in bytes (ADR 0027). */
  decodedStats(): { count: number; bytes: number; budget: number; maxRunning: number };
  /** The box of the selection on screen: its rotation (radians) and corners (top-left first, in the box's own axes). */
  selectionFrame(): { angle: number; corners: Array<[number, number]> } | null;
  /** Where the main corner radius dot and each corner's own dot are on screen for the one picked shape (null: none). */
  cornerDots(): { main: [number, number]; corners: Array<[number, number]>; count: [number, number] | null; countCentre: [number, number] | null } | null;
  /** The resize handles of the selection box as last drawn. */
  drawnHandles(): Array<[number, number]>;
  /** The words beside a handle being dragged, or null. */
  /** The handles of the selected speech balloon, on screen. */
  balloonDots(): Array<{ part: string; tail: number; x: number; y: number }>;
  /** The handles of the one selected text along a path, on screen (ADR 0202). */
  pathTextDots(): Array<{ part: "along" | "lift"; x: number; y: number }>;
  /** How many frames have been drawn: it must not rise while nothing changes. */
  draws(): number;
  placeFromLibrary(hash: string): Promise<unknown>;
  addStyle(kind: string, data: unknown): Promise<void>;
  styles(): Array<{ kind: string; data: unknown }>;
  handleLabel(): string | null;
  /** The grid's step in world units at this zoom, as snapping uses it (null: no grid to snap to). */
  gridStep(): number | null;
  /** The nodes picked together in Edit nodes (ADR 0145): how many on each path. */
  pickedNodes(): Array<[string, number]>;
  /** The line the hovered or dragged radius or ratio handle slides along (screen px), or null. */
  handleGuide(): { x0: number; y0: number; x1: number; y1: number; arc?: { cx: number; cy: number; r: number; a0: number; a1: number } } | null;
  /** Adaptive quality level now (0 full, 1, 2), and set it by hand (ADR 0028). */
  qualityLevel(): number;
  setQualityLevel(level: 0 | 1 | 2): void;
  setDecodedBudget(bytes: number): void;
  heapMB(): number | null;
  /** Spatial index size and the result of a query for the current view. */
  indexStats(): { objects: number; levels: number; levelsVisited: number; levelsSkippedSubPixel: number; cellsProbed: number; candidates: number; queryMs: number };
  /** Set an object's opacity through a normal transaction (no UI for this yet). */
  setOpacity(id: string, opacity: number): void;
  /** Say something through the notice stack, as the app does with `editor.message`; `done` closes the progress notices of a channel. */
  notify(text: string, done?: string): void;
  /** The visible top-level view. */
  appView(): AppView;
  /** The painting tool's state (null until its view opened once). */
  painting(): Record<string, unknown> | null;
  /** A pixel of a painting's layer (or of its whole picture) as RGBA, and how much of it is selected (0 to 1). */
  paintingPixel(x: number, y: number, layer?: string): number[] | null;
  /** The points painted with a brush in one go and a point at a time (as the pen's queue paints them): how many bytes differ. */
  paintingStrokePieces(points: number[][], brush: string, size: number, helpers?: boolean): number | null;
  /** A stroke on a big brush's preview copy and in full, after the strokes `before`: how far apart they look, and both pictures. */
  paintingPreviewLook(points: number[][], brush: string, size: number, before?: number[][][]): { diff: number; preview: string; full: string } | null;
  /** A part of a painting's file in the library (its maindoc.xml, its stack.xml…) as text. */
  paintingFilePart(hash: string, name: string): Promise<string | null>;
  /** What the app does on closing, now: an autosave copy of the painting with changes (its timer's work). */
  paintingAutosave(): Promise<void>;
  paintingSelected(): number;
  /** The Painting view's pixel over a point of the painting, as drawn now. */
  paintingShownPixel(x: number, y: number): number[] | null;
  /** The painting's picture pixels that differ from it made again from its layers (null: a stroke still paints). */
  paintingStaleness(): { pixels: number; box: { x0: number; y0: number; x1: number; y1: number } | null } | null;
  setView(v: AppView): void;
  /** The asset library as Assets view lists it (after flushing saves). */
  assetListing(): Promise<CatalogListing>;
  /** Every catalog entry, including ones deleted and awaiting collection. */
  catalogEntries(): Promise<CatalogEntry[]>;
  /** The persisted thumbnails (hash, type, bytes, size). */
  thumbRecords(): Promise<Array<{ hash: string; type: string; bytes: number; w: number; h: number }>>;
  /** Hashes whose original bytes are stored. */
  storedAssetHashes(): Promise<string[]>;
  /** Run asset garbage collection now (writer only). */
  gc(): Promise<GcReport | null>;
  /** Delete library items with their instances everywhere (the library's "Delete everywhere"): how many were deleted. */
  deleteEverywhere(hashes: string[]): Promise<number>;
  /** Hashes the open document and its undo/redo history can still use. */
  gcRoots(): string[];
  /**
   * Fault injection for tests: set a catalog entry's state directly, skipping
   * the in-use check that the UI applies. Used to prove that collection
   * itself never erases a referenced original.
   */
  forceCatalogState(hash: string, state: "active" | "deleted"): Promise<void>;
  /** Stored objects (serialized, sorted by id) and saved view of a canvas. */
  canvasDump(canvasId: string): Promise<{ objects: SerializedObject[]; view: SerializedCamera | null; bookmarks: Array<{ name: string; view: SerializedCamera }> }>;
  /** Fault injection for tests: remove an original's bytes (a lost or damaged store). */
  removeAssetBytes(hash: string): Promise<void>;
  /** Import tuning (ADR 0176): the byte budget of a batch of originals, and stopping after them as a failure or as a closed tab. */
  importTesting(o: Partial<typeof importTesting>): void;
  /** The desktop build's library writes: `compatMax` 0 makes any library write only what changed (as a big one does). */
  libraryTesting(o: Partial<typeof libraryTesting>): void;
  /** The Library's name check by itself (off in `#debug` until a test turns it on). */
  nameCheckTesting(o: Partial<typeof nameCheckTesting>): void;
  /** The Library's thumbnail queue: makers, making now and at most, waiting (urgent), made, time reading originals and making (B42). */
  thumbQueue(): typeof thumbQueueStats;
  /** From how many items the desktop Library lists a page at a time (tests: a few). */
  libraryPaging(from: number): void;
  /** The originals listed as written ahead by an import that has not finished. */
  importStaged(): Promise<string[]>;
  /** Use a private browser directory (OPFS) as the library folder, as the picker would. */
  useTestFolder(name: string): Promise<void>;
  /** Names of the files in the test folder. */
  testFolderFiles(): Promise<string[]>;
  /** Delete a file of the test folder, as a user moving it away would. */
  testFolderDelete(name: string): Promise<void>;
  /** Make a file of the test folder look as one made before names had extensions: renamed to the bare hash, the stub without its file name. */
  makeBareName(hash: string): Promise<void>;
  /** The folder picker answers with the test folder `name` (the native dialog cannot be driven). */
  stubPicker(name: string): void;
  folderList(): Promise<Array<[string, string, number]>>;
  /** Write the library index now if it is out of date (what its timer does after a quiet moment). */
  flushAutoIndex(): Promise<void>;
  /** A progress notice run by hand (app/progress.ts): begin, update (fraction or null, detail), done (result), fail (text). */
  testProgress(op: "begin" | "update" | "done" | "fail", a?: string | number | null, b?: string): void;
  /** "none", "ready", "needs-permission" or "unavailable". */
  folderState(): string;
  /** Text most recently copied by canvast (Copy Markdown). */
  lastCopied(): string;
  /** The n-th visible character of a text object: code point and outline bounds (font units, y up). */
  textGlyph(id: string, n: number): { cp: number; gid: number; xMin: number; yMin: number; xMax: number; yMax: number; upm: number };
  /** Exact world position of a point (font units, upright) of the n-th visible character of a text object. */
  textGlyphWorld(id: string, n: number, fx: number, fy: number): { x: string; y: string };
}

export interface DebugDeps {
  /** Run a command as an AI agent's call (through the link's answer, so its pointer and its list show it). */
  agentRun?: (id: string, options: Options, canvas?: string, session?: string) => Promise<unknown>;
  /** Show the AI agent button as connected or waiting (Settings > AI agents must be on). */
  agentShown?: (connected: boolean) => void;
  restNow?: () => void;
  restInfo?: () => Record<string, unknown>;
  doc: DocumentStore;
  editor: EditorState;
  session: Session;
  renderNow: () => FrameBreakdown;
  index: FrameIndex;
  /** How many frames have been drawn. */
  draws(): number;
  /** Whether the canvas draws this original as locked (a hidden item's encrypted file while the Hidden items are locked). */
  pictureLocked: (hash: string) => boolean;
  appView: () => AppView;
  painting?: { state(): Record<string, unknown> | null; pixel(x: number, y: number, layer?: string): number[] | null; strokePieces(points: number[][], brush: string, size: number, helpers?: boolean): number | null; previewLook(points: number[][], brush: string, size: number, before?: number[][][]): { diff: number; preview: string; full: string } | null; shownPixel(x: number, y: number): number[] | null; staleness(): { pixels: number; box: { x0: number; y0: number; x1: number; y1: number } | null } | null; selected(): number; filePart(hash: string, name: string): Promise<string | null>; saveIfChanged(): Promise<void> };
  /** Write a setting of this device by key (tests: travel and tour settings). */
  setSetting: (key: string, value: unknown) => void;
  getSetting: (key: string) => unknown;
  setView: (v: AppView) => void;
  picture: { enabled: boolean; clear(): void };
  /** The kept picture of the view (render/retained.ts). */
  retained: { readonly stats: { whole: number; parts: number; bands: number; swaps: number; longestBandMs: number; longestDrawMs: number; longestWholeMs: number; starts: number; drops: number; waits: number; previews: number; surrounds: number; bare: number; bareFrames: number; bareSum: number; laid: number; bareNow: number; listMs: number; drawMs: number; drawnThings: number }; readonly busy: boolean; readonly settled: boolean; readonly zooms: unknown; readonly laidNow: unknown };
  density: DensityLayer;
  quality: QualityGovernor;
  /** Resolves when the index of a big document has been built slice by slice. */
  indexReady: () => Promise<void>;
  /** The names above the items as last drawn. */
  labels: () => readonly { id: string; text: string; x: number; y: number; w: number; h: number }[];
}

/**
 * Bench trajectories. "panzoom": pan 37 px and zoom ±0.05 every frame (the
 * Phase 0C trajectory: the zoom changes each frame).
 * "pan": pan 37 px per frame in a square, fixed zoom. "static": the camera
 * stays put and only an overlay changes (like drawing a stroke). "zoom":
 * zoom ±0.05 about the centre every frame, no pan (stays on the content).
 * "zoomin": zoom +0.05 per frame about the centre (a steady gesture: 1 level per 20 frames).
 */
export type BenchMode = "panzoom" | "pan" | "static" | "zoom" | "zoomin";

export interface BenchRunResult {
  frames: number;
  /** Render calls plus a forced 1-px readback, so deferred rasterization is included. */
  frameMs: Percentiles;
  /** Render calls only (CPU recording time). */
  totalMs: Percentiles;
  visibleMs: Percentiles;
  drawMs: Percentiles;
  visibleCount: { min: number; max: number };
}

export interface Percentiles {
  p50: number;
  p95: number;
  p99: number;
  max: number;
}

export function installDebugHook(
  view: ViewState,
  stats: FrameStats,
  canvas: HTMLCanvasElement,
  nextFrame: () => Promise<void>,
  deps: DebugDeps,
): void {
  const { doc, editor, session, renderNow } = deps;
  const writer = session.persistence;
  const ran: string[] = [];
  commands.onRun((c) => void (ran.push(c.id) > 50 && ran.shift()));
  let folderFiles = 0;
  session.storage?.folderWriting?.subscribe((done, total) => void (total && done === 1 && (folderFiles += total)));
  const heapMB = (): number | null => {
    const m = (performance as unknown as { memory?: { usedJSHeapSize: number } }).memory;
    return m ? Math.round((m.usedJSHeapSize / 2 ** 20) * 10) / 10 : null;
  };
  const pct = (xs: number[]): Percentiles => {
    const s = [...xs].sort((a, b) => a - b);
    const at = (p: number): number => s[Math.min(s.length - 1, Math.max(0, Math.ceil((p / 100) * s.length) - 1))] ?? 0;
    return { p50: at(50), p95: at(95), p99: at(99), max: s[s.length - 1] ?? 0 };
  };
  const glyphOf = (id: string, n: number): { o: TextObject; line: Line; g: PlacedGlyph } => {
    const stored = doc.get(id);
    const o = stored && worldForm(stored); // the hook speaks world coordinates
    if (!o || o.kind !== "text") throw new Error(`no text ${id}`);
    let i = 0;
    for (const line of layoutOf(o).lines) {
      for (const g of line.glyphs) if (g.cp !== 32 && i++ === n) return { o, line, g };
    }
    throw new Error(`text ${id} has no character ${n}`);
  };
  // The hook speaks world-frame (absolute) coordinates, as before frames (ADR 0014); conversions are exact or within 2^-192 frame units.
  const toView = (p: WorldPoint): WorldPoint => expressIn(doc.space, doc.space.world, p, view.frame) ?? approxIn(doc.space, doc.space.world, p, view.frame);
  /** The camera in an object's frame, or null when the object cannot be on screen. */
  const camFor = (o: CanvasObject) => cameraIn(view.frameCamera, o.frame ?? doc.space.world);
  const hook: DebugHook = {
    commandList: (filter) => commands.list(filter),
    runCommand: (id, options = {}, caller = "test") => commands.execute(id, options, { caller }),
    hasCommand: (id) => !!commands.get(id),
    commandsRun: () => [...ran],
    editsOutsideCommands: () => commandGuard.outside(),
    agentRun: (id, options = {}, canvas, session) => deps.agentRun?.(id, options, canvas, session) ?? Promise.resolve(null),
    agentShown: (connected) => deps.agentShown?.(connected),
    restNow: () => deps.restNow?.(),
    restInfo: () => deps.restInfo?.() ?? {},
    commandRuleProblems: () => ruleProblems(commands.all()),
    camera: () => serializeCamera(view.worldCamera()),
    selectionBox: () => menuAvoid(),
    jump: (levels) => view.zoomBy(levels),
    glide: (ms) => void (view.glideMs = ms),
    setSetting: (key, value) => deps.setSetting(key, value),
    getSetting: (key) => deps.getSetting(key),
    depth: () => {
      const d = depthOf(view.frameCamera);
      return `${d.levels}`;
    },
    objectFrames: () => doc.ordered().map((o) => ({ id: o.id, kind: o.kind, level: `${o.frame?.level ?? 0n}`, frame: o.frame?.id ?? null })),
    setCamera: (c) => view.setWorldCamera(deserializeCamera(c)),
    viewport: () => ({ ...view.viewport }),
    worldToScreen: (x, y) => worldToScreen(view.camera, view.viewport, toView({ x: D.parse(x), y: D.parse(y) })),
    screenToWorld: (x, y) => {
      const p = expressExactIn(doc.space, view.frame, screenToWorld(view.camera, view.viewport, { x, y }), doc.space.world);
      return { x: D.toString(p.x), y: D.toString(p.y) };
    },
    landmarkScreen: (id) => {
      const lm = findLandmark(id);
      if (!lm) throw new Error(`unknown landmark ${id}`);
      const s = worldToScreen(view.camera, view.viewport, toView(lm.center));
      const d = levelsBetween(doc.space.world, view.frame);
      return { ...s, sizePx: 2 ** (lm.sizeExp + d + view.camera.zi + view.camera.zf) };
    },
    frameTimes: () => stats.snapshot(),
    resetFrameTimes: () => stats.reset(),
    frameCount: () => stats.count,
    viewMoving: () => editor.viewMoving,
    nextFrame,
    inkedPixels: (step = 1) => {
      const ctx = canvas.getContext("2d")!;
      const { width, height } = canvas;
      const data = ctx.getImageData(0, 0, width, height).data;
      // The background is the most common sampled colour.
      const counts = new Map<number, number>();
      const samples: number[] = [];
      for (let y = 0; y < height; y += step) {
        for (let x = 0; x < width; x += step) {
          const i = (y * width + x) * 4;
          const rgb = (data[i]! << 16) | (data[i + 1]! << 8) | data[i + 2]!;
          samples.push(rgb);
          counts.set(rgb, (counts.get(rgb) ?? 0) + 1);
        }
      }
      let bg = 0;
      let best = -1;
      for (const [rgb, c] of counts) if (c > best) [bg, best] = [rgb, c];
      const channelDiff = (a: number, b: number): number =>
        Math.abs((a >> 16) - (b >> 16)) + Math.abs(((a >> 8) & 255) - ((b >> 8) & 255)) + Math.abs((a & 255) - (b & 255));
      let n = 0;
      for (const rgb of samples) if (channelDiff(rgb, bg) > 6) n++;
      return n;
    },
    pixelAt: (x, y) => {
      const dpr = canvas.width / view.viewport.width;
      const d = canvas.getContext("2d")!.getImageData(Math.floor(x * dpr), Math.floor(y * dpr), 1, 1).data;
      return [d[0]!, d[1]!, d[2]!];
    },
    objects: () => doc.ordered().map(serializeWorld),
    storedObjects: () => doc.ordered().map(serializeObject),
    selection: () => [...editor.selection].sort(),
    hoverIds: () => (editor.hoverIds ? [...editor.hoverIds].sort() : null),
    select: (ids) => editor.select(ids),
    clipboard: () => clipboardState(),
    revealList: () => (editor.revealList ? { ids: [...editor.revealList.ids], total: editor.revealList.total, scroll: editor.revealScroll } : null),
    gridStep: () => editor.gridStep(view.camera),
    tool: () => editor.tool,
    setTool: (t) => editor.setTool(t),
    setLassoFilter: (f) => {
      editor.lassoFilter = f;
      editor.changed();
    },
    itemLabels: () => deps.labels().map((l) => ({ id: l.id, text: l.text, x: l.x, y: l.y, w: l.w, h: l.h })),
    comicHandles: () => {
      const ch = comicHandles(doc, editor, visibleObjects(doc, deps.index, editor, view.frameCamera, view.viewport));
      return { handles: (ch?.handles ?? []).map((h) => ({ what: h.what, ...("gutter" in h ? { gutter: h.gutter } : {}), x: h.x, y: h.y })), chosen: editor.comicGutter && { a: editor.comicGutter.a, b: editor.comicGutter.b } };
    },
    objectScreen: (id) => {
      const o = doc.get(id);
      if (!o) throw new Error(`no object ${id}`);
      const cam = camFor(o);
      const po = cam && projectObject(o, cam, view.viewport, { keepTiny: true });
      return po ? { box: { ...po.box }, q: [...po.q], radius: po.radius } : null;
    },
    shownBox: (id) => {
      const po = visibleObjects(doc, deps.index, editor, view.frameCamera, view.viewport).find((p) => p.obj.id === id);
      return po ? { ...po.box } : null;
    },
    collectFrames: async () => {
      await writer.flush();
      await writer.saveCamera(true);
    },
    storedFrameCount: async () => {
      const range = IDBKeyRange.bound([session.current!.canvasId, ""], [session.current!.canvasId, "\uffff"]);
      const tx = (session.storage as IdbStorage).db.transaction("frames", "readonly");
      return req<number>(tx.objectStore("frames").count(range));
    },
    coarseState: (id) => {
      const o = doc.get(id);
      if (!o) throw new Error(`no object ${id}`);
      const c = deps.index.views(view.frameCamera).find((v) => v.frame === (o.frame ?? doc.space.world))?.coarse;
      if (!c) return "near";
      const r = classifyCoarse(o, c.center, c.info, view.viewport, c.terms);
      return typeof r === "string" ? r : "cover";
    },
    canUndo: () => doc.canUndo,
    canRedo: () => doc.canRedo,
    bookmarkThumbs: () => session.persistence.bookmarks.map((b) => b.thumb ?? ""),
    dropBookmarkThumbs: async () => {
      await session.persistence.saveBookmarks(session.persistence.bookmarks.map(({ thumb: _t, ...b }) => b));
      editor.changed();
    },
    flushSave: async () => {
      await writer.flush();
      await writer.saveCamera();
      await copiesWritten(); // (the settings' copy too: a reload follows)
      return writer.state === "verified" || writer.state === "committed" ? "saved" : writer.state;
    },
    saveStatus: () => writer.state,
    session: () => ({
      current: session.current,
      readOnly: session.readOnly,
      lease: session.lease.mechanism,
      revision: writer.revision,
      lastCommit: writer.lastCommit ? { puts: writer.lastCommit.puts, deletes: writer.lastCommit.deletes, revision: writer.lastCommit.revision } : null,
      startup: session.startup?.kind ?? null,
      migration: session.startup?.kind === "migrated" ? session.startup.migration : null,
      tree: session.tree
        ? session.tree.boards.map((b) => ({ id: b.board.id, name: b.board.name, canvases: b.canvases.map((c) => ({ id: c.id, name: c.name, objectCount: c.objectCount, revision: c.revision })) }))
        : null,
    }),
    storedObjectIds: async (canvasId) => {
      // Raw object records under this canvas id (works for a deleted canvas too).
      const range = IDBKeyRange.bound([canvasId, ""], [canvasId, "\uffff"]);
      const keys = await new Promise<IDBValidKey[]>((res, rej) => {
        const r = (session.storage as IdbStorage).db.transaction("objects", "readonly").objectStore("objects").getAllKeys(range);
        r.onsuccess = () => res(r.result);
        r.onerror = () => rej(r.error);
      });
      return (keys as Array<[string, string]>).map((k) => k[1]).sort();
    },
    strokeEdgeDistance: (id, x, y) => {
      const o = doc.get(id);
      if (!o || o.kind !== "stroke") throw new Error(`no stroke ${id}`);
      const cam = camFor(o);
      const po = cam && projectObject(o, cam, view.viewport, { keepTiny: true });
      return po ? exactStrokeEdgeDistancePx(po, x, y) : Infinity;
    },
    startupMarks: () => Object.fromEntries(performance.getEntriesByType("mark").filter((m) => m.name.startsWith("canvast:")).map((m) => [m.name.slice(8), m.startTime])),
    workspaceOp: async (op, ...args) => {
      const [a, b, c] = args as [string, string & number, number];
      if (op === "newBoard") await session.newBoard();
      else if (op === "newCanvas") await session.newCanvas(a);
      else if (op === "renameBoard") await session.renameBoard(a, b);
      else if (op === "renameCanvas") await session.renameCanvas(a, b);
      else if (op === "deleteCanvas") await session.deleteCanvas(a);
      else await session.moveCanvas(a, b, c);
    },
    notesAsText: () => openNotesAsText(),
    plannerRows: () => planner()?.store.rows.map((r) => ({ name: r.name, label: planner()!.store.label(r), hidden: !!r.hidden })) ?? [],
    plannerText: async (name) => {
      const p = planner();
      if (!p) return null;
      await p.store.refresh();
      const r = p.store.named(name) ?? p.store.rows.find((x) => p.store.label(x) === name);
      return r ? p.store.readText(r.hash) : null;
    },
    libraryOp: async (op, a = "", b = "", c = "") => {
      if (op === "createFolder") await session.organize((cat) => cat.createFolder(b, c || null, a));
      else if (op === "file") await session.organize((cat) => cat.updateMeta(a, b ? { addFolders: [b] } : { clearFolder: true }));
      else if (op === "rename") await session.renameAssets([{ hash: a, name: b }]);
      else if (op === "note") await session.organize((cat) => cat.updateMeta(a, { note: b }));
      else if (op === "tag") await session.organize((cat) => cat.updateMeta(a, { addTags: [b] }));
      else if (op === "renameFolder") await session.organize((cat) => cat.renameFolder(a, b));
      else if (op === "hide") await session.organize((cat) => cat.updateMeta(a, { hidden: b === "1" }));
      else if (op === "hideFolder") await session.organize((cat) => cat.hideFolder(a));
      else if (op === "showFolder") await session.organize((cat) => cat.showFolder(a));
      else await session.undoLibrary(op === "redo");
    },
    pictureLocked: (hash) => deps.pictureLocked(hash),
    originalBytes: async (hash) => {
      const rec = await session.storage?.originals.get(hash);
      return rec ? Array.from(new Uint8Array(await rec.blob.arrayBuffer())) : null;
    },
    hiddenOp: async (op, password, current) => {
      let ok = true;
      if (op === "set") ok = await session.setPassword("hidden", password ?? null, current);
      else if (op === "check") ok = await session.checkPassword("hidden", password ?? "");
      else {
        const hidden = session.storage?.hidden;
        hidden?.lock();
        for (let i = 0; hidden?.isOpen() && i < 300; i++) await new Promise((r) => setTimeout(r, 50)); // (it writes what waits first)
      }
      return { ok, state: (await session.storage?.hidden?.state()) ?? "browser" };
    },
    localCopies: () => copiesWritten(),
    flushStorage: async () => {
      await session.persistence.flush();
      await session.storage?.flush();
      await copiesWritten();
    },
    benchStore: async (scene) => {
      const t0 = performance.now();
      const { objects } = generateBenchScene(scene);
      const CHUNK = 2_000;
      for (let i = 0; i < objects.length; i += CHUNK) doc.commit(doc.transaction("Seed", objects.slice(i, i + CHUNK)));
      await session.persistence?.flush();
      return { objects: objects.length, ms: performance.now() - t0 };
    },
    benchLoad: async (scene) => {
      const t0 = performance.now();
      const { objects, camera } = generateBenchScene(scene);
      const t1 = performance.now();
      doc.load(objects);
      view.setWorldCamera(camera);
      await deps.indexReady(); // benchmarks measure a complete index
      const t2 = performance.now();
      return { objects: objects.length, generateMs: t1 - t0, loadMs: t2 - t1, heapMB: heapMB() };
    },
    setDensity: (on) => {
      deps.density.enabled = on;
    },
    densityCells: () => deps.density.lastCells,
    setKeptPicture: (on) => {
      deps.picture.enabled = on;
      deps.picture.clear();
    },
    decodedStats: () => ({ ...session.assets!.stats(), maxRunning: session.assets!.maxRunning }),
    selectionFrame: () => {
      const sel = selectedFrame(visibleObjects(doc, deps.index, null, view.frameCamera, view.viewport), editor, view.viewport);
      return sel ? { angle: sel.frame.angle, corners: sel.frame.corners.map(([x, y]) => [x, y] as [number, number]) } : null;
    },
    cornerDots: () => {
      const po = visibleObjects(doc, deps.index, null, view.frameCamera, view.viewport).find((p) => editor.selection.has(p.obj.id));
      const h = po && shapeHandles(po, editor.cornersOpen === po.obj.id, editor);
      return h?.main ? { main: [h.main.x, h.main.y], corners: h.corners.map((d) => [d.x, d.y] as [number, number]), count: h.count ? ([h.count.x, h.count.y] as [number, number]) : null, countCentre: h.count ? ([h.count.cx, h.count.cy] as [number, number]) : null } : null;
    },
    balloonDots: () => {
      const po = visibleObjects(doc, deps.index, null, view.frameCamera, view.viewport).find((p) => editor.selection.has(p.obj.id));
      return (po && shapeHandles(po, false, editor)?.balloon) ?? [];
    },
    pathTextDots: () => {
      const po = visibleObjects(doc, deps.index, null, view.frameCamera, view.viewport).find((p) => editor.selection.has(p.obj.id));
      return ((po && shapeHandles(po, false, editor)?.pathText) ?? []).map(({ part, x, y }) => ({ part, x, y }));
    },
    draws: () => deps.draws(),
    placeFromLibrary: (hash) => session.placeAsset(hash),
    addStyle: async (kind, data) => void (await session.styles.add(kind, "", data)),
    styles: () => [...session.styles.items],
    handleLabel: () => editor.handleLabel?.text ?? null,
    pickedNodes: () => [...editor.nodeMulti].map(([id, set]) => [id, set.size] as [string, number]),
    handleGuide: () => editor.handleLabel?.guide ?? null,
    drawnHandles: () => editor.drawnHandles.map(([x, y]) => [x, y] as [number, number]),
    qualityLevel: () => deps.quality.level,
    setQualityLevel: (l) => deps.quality.force(l),
    setDecodedBudget: (bytes) => session.assets!.setBudget(bytes),
    shownVsDirect: (limit) => {
      const c = document.getElementById("canvas") as HTMLCanvasElement;
      const grab = (): HTMLCanvasElement => {
        const k = document.createElement("canvas");
        k.width = c.width;
        k.height = c.height;
        k.getContext("2d")!.drawImage(c, 0, 0);
        return k;
      };
      // (the canvas as it is on the screen, not drawn again first: a picture left stale by the last frame is what the person sees, and is caught)
      const shown = grab();
      deps.picture.enabled = false; // (drawn directly; what is kept stays)
      renderNow();
      const direct = grab();
      deps.picture.enabled = true;

      renderNow();
      const a = shown.getContext("2d")!.getImageData(0, 0, c.width, c.height).data;
      const b = direct.getContext("2d")!.getImageData(0, 0, c.width, c.height).data;
      const B = 16, w = c.width, h = c.height;
      let blocks = 0, bad = 0;
      for (let by = 0; by + B <= h; by += B) for (let bx = 0; bx + B <= w; bx += B) {
        let d0 = 0, d1 = 0, d2 = 0;
        for (let y = by; y < by + B; y++) for (let x = bx; x < bx + B; x++) {
          const i = (y * w + x) * 4;
          d0 += a[i]! - b[i]!;
          d1 += a[i + 1]! - b[i + 1]!;
          d2 += a[i + 2]! - b[i + 2]!;
        }
        blocks++;
        if (Math.max(Math.abs(d0), Math.abs(d1), Math.abs(d2)) / (B * B) > limit) bad++;
      }
      // (sharpness: the grey difference to the right and below, summed; blur lowers it, the same frame drawn two ways keeps it)
      const edges = (d: Uint8ClampedArray): number => {
        let e = 0;
        for (let y = 0; y < h - 1; y += 2) for (let x = 0; x < w - 1; x++) {
          const i = (y * w + x) * 4, g = d[i]! + d[i + 1]! + d[i + 2]!;
          e += Math.abs(g - d[i + 4]! - d[i + 5]! - d[i + 6]!) + Math.abs(g - d[i + w * 4]! - d[i + w * 4 + 1]! - d[i + w * 4 + 2]!);
        }
        return e;
      };
      const eb = edges(b), sharp = eb < w * h ? 1 : edges(a) / eb; // (too little on the view to tell: a faint grid alone)
      return bad || sharp < 0.8 ? { blocks, bad, sharp, shown: shown.toDataURL("image/jpeg", 0.7), direct: direct.toDataURL("image/jpeg", 0.7) } : { blocks, bad, sharp };
    },
    pictureSettled: () => !deps.picture.enabled || deps.retained.settled,
    retainedStats: () => ({ ...deps.retained.stats, layers: { ...layerStats }, busy: deps.retained.busy, zooms: deps.retained.zooms, laidList: deps.retained.laidNow }),
    benchRun: (frames, mode = "panzoom") => {
      const total: number[] = [];
      const frame: number[] = [];
      const ctx2d = canvas.getContext("2d")!;
      const vis: number[] = [];
      const drw: number[] = [];
      let minC = Infinity;
      let maxC = 0;
      const legs: Array<[number, number]> = [[37, 0], [0, 37], [-37, 0], [0, -37]];
      for (let i = 0; i < frames; i++) {
        const vp = view.viewport;
        const [dx, dy] = legs[Math.floor(i / 10) % 4]!;
        if (mode === "zoom" || mode === "zoomin") {
          view.setCamera(zoomAt(view.camera, vp, { x: vp.width / 2, y: vp.height / 2 }, mode === "zoomin" || i % 20 < 10 ? 0.05 : -0.05));
        } else if (mode !== "static") {
          let cam = panBy(view.camera, dx, dy);
          if (mode === "panzoom") cam = zoomAt(cam, vp, { x: vp.width / 2, y: vp.height / 2 }, i % 20 < 10 ? 0.05 : -0.05);
          view.setCamera(cam);
        }
        const t0 = performance.now();
        const b = renderNow();
        ctx2d.getImageData(0, 0, 1, 1); // flush: include rasterization
        frame.push(performance.now() - t0);
        total.push(b.totalMs);
        vis.push(b.visibleMs);
        drw.push(b.drawMs);
        minC = Math.min(minC, b.visibleCount);
        maxC = Math.max(maxC, b.visibleCount);
      }
      return { frames, frameMs: pct(frame), totalMs: pct(total), visibleMs: pct(vis), drawMs: pct(drw), visibleCount: { min: minC, max: maxC } };
    },
    heapMB,
    indexStats: () => {
      const t0 = performance.now();
      const views = deps.index.views(view.frameCamera);
      const qs = views.map((v) => v.index.query(v.cam, view.viewport));
      const queryMs = performance.now() - t0;
      const sum = (k: "levelsVisited" | "levelsSkippedSubPixel" | "cellsProbed" | "candidates"): number => qs.reduce((a, q) => a + q[k], 0);
      return {
        objects: deps.index.size,
        levels: views.reduce((a, v) => a + v.index.levelCount, 0),
        levelsVisited: sum("levelsVisited"),
        levelsSkippedSubPixel: sum("levelsSkippedSubPixel"),
        cellsProbed: sum("cellsProbed"),
        candidates: sum("candidates"),
        queryMs,
      };
    },
    setOpacity: (id, opacity) => {
      const o = doc.get(id);
      if (!o) throw new Error(`no object ${id}`);
      doc.commit(doc.transaction("Set opacity", [{ ...o, opacity }]));
    },
    notify: (text, done) => {
      if (done) deps.editor.progressDone.add(done);
      deps.editor.message = text;
      deps.editor.changed();
    },
    appView: deps.appView,
    painting: () => deps.painting?.state() ?? null,
    paintingPixel: (x, y, layer) => deps.painting?.pixel(x, y, layer) ?? null,
    paintingStrokePieces: (points, brush, size, helpers) => deps.painting?.strokePieces(points, brush, size, helpers) ?? null,
    paintingPreviewLook: (points, brush, size, before) => deps.painting?.previewLook(points, brush, size, before) ?? null,
    paintingFilePart: async (hash, name) => (await deps.painting?.filePart(hash, name)) ?? null,
    paintingAutosave: async () => void (await deps.painting?.saveIfChanged()),
    paintingSelected: () => deps.painting?.selected() ?? 0,
    paintingShownPixel: (x, y) => deps.painting?.shownPixel(x, y) ?? null,
    paintingStaleness: () => deps.painting?.staleness() ?? null,
    setView: deps.setView,
    assetListing: async () => {
      await writer.flush();
      return session.catalog!.list();
    },
    backupKeyOpens: async (keyText, password) => {
      try {
        return !!(await openBackupKey({ hiddenKey: keyText }, password));
      } catch (e) {
        return `${(e as Error).name}: ${(e as Error).message}`;
      }
    },
    libraryState: async () => (await desktopLib()?.calls.meta("libraryMirror")) ?? null,
    folderFilesWritten: () => folderFiles,
    catalogEntries: () => (desktopLib() ? desktopLib()!.entries() : readAll<CatalogEntry>("assetCatalog")),
    thumbRecords: async () => (await readAll<ThumbRecord>("thumbs")).map((t) => ({ hash: t.hash, type: t.blob.type, bytes: t.blob.size, w: t.w, h: t.h })),
    storedAssetHashes: async () => {
      const lib = desktopLib();
      const inLib = lib ? (await lib.recs()).map((r) => r.hash) : [];
      const tx = (session.storage as IdbStorage).db.transaction("assets", "readonly");
      const keys = await new Promise<IDBValidKey[]>((res, rej) => {
        const r = tx.objectStore("assets").getAllKeys();
        r.onsuccess = () => res(r.result);
        r.onerror = () => rej(r.error);
      });
      return [...new Set([...inLib, ...(keys as string[])])].sort();
    },
    gc: () => session.collectGarbage(),
    deleteEverywhere: (hashes) => session.deleteAssetsEverywhere(hashes),
    gcRoots: () => [...session.gcRoots()].sort(),
    forceCatalogState: async (hash, state) => {
      const lib = desktopLib();
      const e = lib && (await lib.entry(hash));
      if (e) return void (await lib!.apply([{ t: "entry", hash, v: { ...e, state, deletedAt: state === "deleted" ? Date.now() : null } }]));
      const tx = (session.storage as IdbStorage).db.transaction("assetCatalog", "readwrite");
      const store = tx.objectStore("assetCatalog");
      const r = store.get(hash);
      r.onsuccess = () => {
        if (r.result) store.put({ ...r.result, state, deletedAt: state === "deleted" ? Date.now() : null });
      };
      await done(tx);
    },
    canvasDump: async (canvasId) => {
      await writer.flush();
      await writer.saveCamera();
      const loaded = await session.repo!.loadCanvas(canvasId);
      // The hook speaks absolute (world-frame) coordinates.
      const view = loaded.camera && ("v" in loaded.camera ? serializeCamera(toAbsoluteCamera(loaded.space, deserializeFrameCamera(loaded.space, loaded.camera))) : loaded.camera);
      const bookmarks = loaded.bookmarks.map((b) => ({ name: b.name, view: serializeCamera(toAbsoluteCamera(loaded.space, deserializeFrameCamera(loaded.space, b.view))) }));
      return { objects: loaded.objects.map(serializeWorld).sort((a, b) => (a.id < b.id ? -1 : 1)), view, bookmarks };
    },
    useTestFolder: async (name) => {
      await externalFolder.use(testDir(name)); // (not saved: a reload attaches it again, as the saved handle would be)
    },
    testFolderFiles: async () => (await testDirKeys(externalFolder.name)).sort(),
    testFolderDelete: async (name) => {
      await testDir(externalFolder.name).removeEntry(name);
    },
    makeBareName: async (hash) => {
      const dir = testDir(externalFolder.name);
      const name = (await testDirKeys(externalFolder.name)).find((k) => k.startsWith(hash))!;
      const blob = await (await (await dir.getFileHandle(name)).getFile()).arrayBuffer();
      const w = await (await dir.getFileHandle(hash, { create: true })).createWritable();
      await w.write(new Blob([blob]));
      await w.close();
      await dir.removeEntry(name);
      const db = (session.storage as IdbStorage).db;
      const tx = db.transaction("assets", "readwrite");
      const r = tx.objectStore("assets").get(hash);
      r.onsuccess = () => {
        const { file: _f, ...rest } = r.result;
        tx.objectStore("assets").put(rest, hash);
      };
      await done(tx);
    },
    testProgress: (op, a, b) => {
      if (op === "begin") testProgressHandle = beginProgress(deps.editor, "test", String(a));
      else if (op === "update") testProgressHandle?.update(a as number | null, b);
      else if (op === "done") testProgressHandle?.done(a as string);
      else testProgressHandle?.fail(String(a));
    },
    flushAutoIndex: async () => void (await session.autoIndex?.flush()),
    folderList: async () => [...(await externalFolder.list())].map(([h, v]) => [h.slice(0, 6), v.file.slice(60), v.size]),
    stubPicker: (name) => {
      externalFolder.saveHandle = false;
      (window as unknown as { showDirectoryPicker: () => Promise<Dir> }).showDirectoryPicker = async () => testDir(name);
    },
    folderState: () => externalFolder.state,
    importTesting: (o) => void Object.assign(importTesting, o),
    libraryTesting: (o) => void Object.assign(libraryTesting, o),
    nameCheckTesting: (o) => void Object.assign(nameCheckTesting, o),
    thumbQueue: () => ({ ...thumbQueueStats }),
    libraryPaging: (from) => void (libraryPaging.from = from),
    importStaged: async () => {
      const tx = (session.storage as IdbStorage).db.transaction("meta", "readonly");
      const r = tx.objectStore("meta").get("importStaged");
      return new Promise<string[]>((res, rej) => {
        r.onsuccess = () => res((r.result as string[] | undefined) ?? []);
        r.onerror = () => rej(r.error);
      });
    },
    removeAssetBytes: async (hash) => {
      await desktopLib()?.apply([{ t: "rec", hash, v: null }]);
      const tx = (session.storage as IdbStorage).db.transaction("assets", "readwrite");
      tx.objectStore("assets").delete(hash);
      await done(tx);
    },
    lastCopied: lastCopiedText,
    textGlyph: (id, n) => {
      const { o, g } = glyphOf(id, n);
      const f = glyphFont(o, g);
      const gl = f.glyph(g.gid);
      return { cp: g.cp, gid: g.gid, xMin: gl.xMin, yMin: gl.yMin, xMax: gl.xMax, yMax: gl.yMax, upm: f.unitsPerEm };
    },
    textGlyphWorld: (id, n, fx, fy) => {
      const { o, line, g } = glyphOf(id, n);
      // Same exact arithmetic as draw-text.ts (upright, unshifted).
      const SIZE = D.fromNumber(o.size);
      const C = D.mul(SIZE, D.fromNumber(glyphScale(line, g) / glyphFont(o, g).unitsPerEm));
      const lx = D.add(D.mul(D.fromNumber(g.x), SIZE), D.mul(D.fromNumber(fx), C));
      const ly = D.sub(D.mul(D.fromNumber(line.baseline), SIZE), D.mul(D.fromNumber(fy), C));
      const at = localToWorld(o, 0, 0);
      return { x: D.toString(D.add(at.x, D.shift(lx, o.unit))), y: D.toString(D.add(at.y, D.shift(ly, o.unit))) };
    },
  };
  /** The desktop build's library (SQLite), where its entries and records are instead of the page's storage. */
  function desktopLib(): DesktopLibrary | null {
    return (session.catalog as Partial<DesktopCatalog> | null)?.lib ?? null;
  }
  function readAll<T>(store: string): Promise<T[]> {
    return new Promise((res, rej) => {
      const r = (session.storage as IdbStorage).db.transaction(store, "readonly").objectStore(store).getAll();
      r.onsuccess = () => res(r.result as T[]);
      r.onerror = () => rej(r.error);
    });
  }
  // (what a test sets up through the hook is the test's own, not an action of the person's: the command guard leaves it; its commands, run by
  // runCommand, are commands as ever)
  const guarded = Object.fromEntries(Object.entries(hook).map(([k, v]) => [k, typeof v === "function" ? (...a: unknown[]) => internal("the tests' hook", () => (v as (...x: unknown[]) => unknown)(...a)) : v])) as unknown as DebugHook;
  (window as unknown as { __canvastDebug: DebugHook }).__canvastDebug = guarded;
}
