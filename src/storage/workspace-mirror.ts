/**
 * The workspace folder follows the app's storage (ADR 0177, "Saving and the cache"): every edit is committed to IndexedDB
 * as in the browser build, which is the journal and the cache; a moment after changes stop (`MIRROR_DELAY_MS`), and when
 * the window closes, what changed is written to the folder: each canvas as `<board>/<canvas>.cvst`, the boards and
 * canvases with their names and order in `.canvast/workspace.json`, the library in `.canvast/library.json` with each original
 * in its place under `library/` (library-mirror.ts), and this device's state in `.canvast/devices/<id>.json`.
 * Boards and canvases renamed, moved or deleted in the app are renamed, moved or put in `.trash/` on disk.
 */
import type { DesktopLibrary } from "./desktop-library";
import { putCanvasContent } from "./archive";
import { canvasJson } from "./canvas-json";
import { canvasFileOffPage } from "./canvas-file-job";
import { canvasFileHead, readCanvasFile } from "./canvas-file";
import type { DeleteMode, DesktopBridge } from "./desktop-bridge";
import { done, idbGet, idbPut, req } from "./idb";
import { LibraryMirror } from "./library-mirror";
import type { HiddenVault } from "./hidden-store";
import type { AssetRecord } from "../assets/asset-library";
import { duplicateRecords } from "../doc/duplicate";
import { serializeObject } from "../doc/model";
import type { BackupRecord, WorkspaceStore } from "./store";
import type { BoardRecord, CanvasRecord, CurrentMeta, StoredView, WorkspaceRecord } from "./workspace-repo";
import type { PlacedBoard } from "./workspace-names";
import { placeTree, safeBase } from "./workspace-names";

export const MIRROR_DELAY_MS = 2000;
/** A canvas file that took long to write is written again after this many times as long, at most this long after a change. */
const MIRROR_REST = 20, MIRROR_MOST_MS = 20_000;
export const WORKSPACE_FILE = ".canvast/workspace.json";
export const WORKSPACE_FILE_FORMAT = "canvast-workspace";
export const deviceFile = (id: string): string => `.canvast/devices/${id}.json`;

export interface WorkspaceFile {
  format: typeof WORKSPACE_FILE_FORMAT;
  version: 1;
  id: string;
  name: string;
  viewGround?: string;
  boards: PlacedBoard[];
  styles: unknown[];
  /** The workspace's settings (0.54.47); a file without them (an older version wrote it) leaves each device's as they are. */
  settings?: Record<string, unknown>;
  locks: { hidden?: string; workspace?: string };
  /**
   * Ids of canvases and boards deleted (0.50.57): only these are deleted on a device that reads the file. One the file lacks that is
   * not here was made on a device whose file this one did not know yet (two wrote at once), and is kept. Without the list (a file of
   * an earlier version) a canvas the file lacks counts as deleted, as before.
   */
  deleted?: string[];
  /** The version of canvast that wrote it (0.50.58): a device with an older one is asked to update. */
  app?: string;
}

declare const __CANVAST_VERSION__: string;
/** This app's version ("dev" when not built by the build script). */
const APP_VERSION = typeof __CANVAST_VERSION__ === "string" ? __CANVAST_VERSION__ : "dev";
/** Whether version `a` is newer than `b` (dotted numbers; "dev" is never newer, nor older). */
export function newerVersion(a: string, b: string): boolean {
  const x = a.split(".").map(Number);
  const y = b.split(".").map(Number);
  if ([...x, ...y].some((n) => !Number.isInteger(n))) return false;
  for (let i = 0; i < Math.max(x.length, y.length); i++) if ((x[i] ?? 0) !== (y[i] ?? 0)) return (x[i] ?? 0) > (y[i] ?? 0);
  return false;
}

const encode = (text: string): Uint8Array => new TextEncoder().encode(text);
const ID_RE = /^[0-9a-f]{32}$/;
/** How long a sync tool's copy of a canvas saved by another device waits before this one takes it (that device takes it at once). */
export const SYNC_COPY_WAIT = { ms: 10 * 60_000 };

/**
 * What this device last knew of the folder (kept in IndexedDB, meta "workspaceMirror"): the boards of `workspace.json` as
 * last written or read, and per canvas the file's header then (`file`) and the app's revision of it then (`local`).
 * A file whose header differs was written elsewhere; an app revision that differs has edits the file does not have yet.
 */
interface MirrorState {
  tree: string;
  canvases: Record<string, { file: { revision: number; savedBy: string }; local: number }>;
  /** Canvases and boards deleted (here or on another device), with when: written in `workspace.json`'s `deleted`. */
  deleted?: Record<string, number>;
  /** The workspace's settings as the folder last had them (read or written here), as JSON: what both devices started from (B96). */
  settingsBase?: string;
}
/** How long a deletion is remembered, and how many at most. */
const DELETED_KEEP = { ms: 180 * 86_400_000, max: 2000 };
const STATE_KEY = "workspaceMirror";

/** When a workspace's settings were last changed (their `@at`), or 0. */
const settingsAt = (v: unknown): number => (v && typeof v === "object" && typeof (v as Record<string, unknown>)["@at"] === "number" ? ((v as Record<string, unknown>)["@at"] as number) : 0);

/**
 * The workspace's settings changed on two devices before they synced (B96): `base` as both last had them, `mine` this device's, `theirs`
 * the other's. Each setting is the one of the side that changed it; changed on both to different values, the newer side's (`@at`). The
 * result's `@at` is the newer of the two.
 */
export function mergeSettings(base: Record<string, unknown>, mine: Record<string, unknown>, theirs: Record<string, unknown>): Record<string, unknown> {
  const same = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);
  const mineNewer = settingsAt(mine) >= settingsAt(theirs);
  const out: Record<string, unknown> = {};
  for (const k of new Set([...Object.keys(base), ...Object.keys(mine), ...Object.keys(theirs)])) {
    if (k === "@at") continue;
    const v = same(mine[k], base[k]) ? theirs[k] : same(theirs[k], base[k]) ? mine[k] : mineNewer ? mine[k] : theirs[k];
    if (v !== undefined) out[k] = v;
  }
  out["@at"] = Math.max(settingsAt(mine), settingsAt(theirs));
  return out;
}

/** The header fields of a canvas file, from its first kilobyte (they come before the objects). */
export function canvasHead(text: string | null): { id: string; revision: number; savedBy: string } | null {
  if (!text) return null;
  const id = /"id":"([0-9a-f]{32})"/.exec(text)?.[1];
  const revision = /"revision":(\d+)/.exec(text)?.[1];
  const savedBy = /"savedBy":"([^"]*)"/.exec(text)?.[1];
  return id && revision !== undefined && savedBy !== undefined ? { id, revision: Number(revision), savedBy } : null;
}

const stamp = (d = new Date()): string => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")} ${String(d.getHours()).padStart(2, "0")}${String(d.getMinutes()).padStart(2, "0")}`;

/** Where a move parks a board folder or a canvas file between its two steps (see `unpark`). */
const PARK = ".canvast/moving";

export class WorkspaceMirror {
  private readonly dirty = new Set<string>();
  private treeDirty = false;
  private deviceDirty = false;
  /** The library to write: all of it (true), some items (their hashes), or nothing. */
  private libraryDirty: boolean | Set<string> = false;
  private readonly lib: LibraryMirror;
  /** The boards and canvases as last written to `workspace.json` (where each one is on disk now). */
  private placed: PlacedBoard[] = [];
  private timer: ReturnType<typeof setTimeout> | null = null;
  private running: Promise<void> = Promise.resolve();
  /** Told when a canvas was not written because another device changed its file meanwhile (it is then compared, as an outside change). */
  onContested: (() => void) | null = null;
  /** Told when a write failed (once per streak), in plain words. */
  onError: ((text: string) => void) | null = null;
  /** Told how far a write of library files is (see LibraryMirror.onProgress). */
  set onProgress(fn: LibraryMirror["onProgress"]) {
    this.lib.onProgress = fn;
  }
  private failing = false;
  private state: MirrorState = { tree: "", canvases: {} };

  constructor(
    private readonly db: IDBDatabase,
    library: DesktopLibrary,
    private readonly repo: WorkspaceStore,
    private readonly bridge: DesktopBridge,
    readonly deviceId: string,
    private readonly vault: HiddenVault,
    private readonly deleteTo: () => DeleteMode = () => "trash",
  ) {
    this.lib = new LibraryMirror(db, library, bridge, vault, deleteTo);
    this.lib.onNotice = (text) => this.onError?.(text);
    // Opened: what another device hid is read from the sealed index, and what waited for the key (hiding, showing) is done.
    vault.subscribe(() => {
      if (!vault.dataKey) return;
      this.running = this.running
        .then(async () => {
          await this.lib.reread();
          this.onOpened?.(); // (the names filled in, the hidden items read: the Library lists them at once)
          await this.lib.scanHidden(); // (readable files in `.hidden/` waited for the key)
          await this.lib.placeAllHidden(); // (files sealed before names were kept so, renamed into their places: not sealed again)
        })
        .catch(() => undefined)
        .then(() => this.onOpened?.()); // (and again once those are in place)
      this.library();
    });
  }
  /** The hidden items were opened and read from their sealed index (set by the app: the Library lists them again). */
  onOpened: (() => void) | null = null;

  /**
   * At start-up, before anything is shown: the folder and the app's storage are brought together (ADR 0177, "Saving and
   * the cache"). Boards and canvases changed elsewhere (`workspace.json` is not what this device last wrote or read) are
   * taken from the folder; each canvas file another device wrote replaces the app's copy, unless the app has edits the file
   * does not have, when both are kept (the app's as a conflict copy). What the folder lacks is written to it.
   */
  async start(): Promise<void> {
    try {
      await this.startUp();
    } finally {
      this.started();
    }
  }
  /**
   * Before anything is shown (the lock screen first): the passwords the folder's `workspace.json` carries are taken where this device
   * has none, so a workspace opened with no copy of it on this device (a new device, a moved or renamed folder) asks for its password
   * too. A password is never removed here.
   */
  async adoptLocks(): Promise<void> {
    const bytes = await this.bridge.read(WORKSPACE_FILE);
    if (!bytes) return;
    let locks: WorkspaceFile["locks"] | undefined;
    try {
      locks = (JSON.parse(new TextDecoder().decode(bytes)) as Partial<WorkspaceFile>).locks;
    } catch {
      return;
    }
    for (const [key, value] of [["workspaceLock", locks?.workspace], ["hiddenLock", locks?.hidden]] as const) {
      if (typeof value === "string" && value && (await idbGet<string>(this.db, "meta", key).catch(() => undefined)) === undefined) await idbPut(this.db, "meta", key, value);
    }
  }

  /** Start-up is over (a look through `library/` waits for it: the folder's index explains most files). */
  private started: () => void = () => undefined;
  private readonly ready = new Promise<void>((resolve) => (this.started = resolve));

  private async startUp(): Promise<void> {
    this.state = (await idbGet<MirrorState>(this.db, "meta", STATE_KEY).catch(() => undefined)) ?? { tree: "", canvases: {} };
    this.onOpening?.("Reading the library", null);
    await this.lib.start(); // (first: the canvases read below may show items another device added)
    this.libraryDirty = await this.lib.pendingWrite();
    const fileWs = await this.readWorkspaceFile();
    if (!fileWs) return this.everything(); // a new workspace folder: all of it is written
    this.onOpening?.("Reading the boards and canvases", null);
    await this.unpark(fileWs);
    await this.mergeTreeCopies(fileWs); // (written back below, with the tree)
    const tree = JSON.stringify(fileWs.boards);
    if (tree !== this.state.tree) await this.adoptTree(fileWs);
    await this.adoptShared(fileWs, true);
    this.placed = fileWs.boards;
    this.state.tree = tree;
    await this.reconcile(fileWs.boards);
    await this.takeSyncCopies();
    await this.takeForeignCanvases();
    await idbPut(this.db, "meta", STATE_KEY, this.state);
    this.treeDirty = true;
    this.deviceDirty = true;
    this.later();
  }

  /**
   * Each canvas against its file: a file another device wrote replaces the app's copy, unless the app has edits the file does
   * not have, when both are kept (the app's as a conflict copy); what the folder lacks is marked to be written. The canvases
   * whose content was read in.
   */
  private async reconcile(boards: readonly PlacedBoard[]): Promise<string[]> {
    const adopted: string[] = [];
    const cur = await this.repo.current();
    if (!cur) return adopted;
    const records = (await this.repo.tree(cur.workspaceId)).boards.flatMap((b) => b.canvases);
    const files = new Map(boards.flatMap((b) => b.canvases.map((c) => [c.id, c.file] as const)));
    for (const [i, c] of records.entries()) {
      this.onOpening?.(`Checking canvas ${i + 1} of ${records.length}`, (i + 1) / records.length);
      const file = files.get(c.id);
      const head = file ? canvasHead(await this.bridge.head(file)) : null;
      const known = this.state.canvases[c.id];
      if (!file || !head || head.id !== c.id) {
        this.dirty.add(c.id); // not in the folder (or not this canvas there): written
        continue;
      }
      const fileChanged = !known || head.revision !== known.file.revision || head.savedBy !== known.file.savedBy;
      const localChanged = known ? c.revision !== known.local : c.objectCount > 0;
      if (!fileChanged) {
        if (localChanged) this.dirty.add(c.id);
        continue;
      }
      // A file that does not read (damaged, or a sync tool still bringing it) is skipped: this device's copy stays, and it is read
      // again with the next change. Nothing is written over it (it may be another device's newer version, arriving).
      const readable = await this.readable(file);
      if (!readable) {
        this.tellUnreadable(c.name, file);
        continue;
      }
      if (localChanged && !(head.savedBy === this.deviceId && head.revision === c.revision)) {
        // Both changed: the app's version is kept as a copy beside the canvas, which takes the folder's version.
        await this.repo.duplicateCanvas(c.id, `${c.name} (conflict ${stamp()})`);
        this.treeDirty = true;
        this.onError?.(`“${c.name}” was changed in the workspace folder and here: the folder's version is kept, and this device's as “${c.name} (conflict …)”.`);
      }
      await this.adoptCanvas(c, file);
      this.toldUnreadable.delete(file); // (told again if it breaks again)
      adopted.push(c.id);
    }
    return adopted;
  }

  /** Whether a canvas file reads whole. */
  private async readable(file: string): Promise<boolean> {
    const bytes = await this.bridge.read(file);
    try {
      return !!bytes && !!readCanvasFile(new TextDecoder().decode(bytes), file);
    } catch {
      return false;
    }
  }
  private readonly toldUnreadable = new Set<string>();
  private tellUnreadable(name: string, file: string): void {
    if (this.toldUnreadable.has(file)) return;
    this.toldUnreadable.add(file);
    this.onError?.(`The file of “${name}” in the workspace folder (${file}) could not be read: it is damaged, or your sync tool is still bringing it. This device's copy of the canvas is shown and kept; the file is read again when it changes.`);
  }

  /**
   * While the app runs, the folder changed outside it (another device through a sync tool, or a file manager): boards and
   * canvases another device changed are taken, canvas files and board folders renamed or moved by hand are followed, and each
   * changed canvas file is read in as at start-up. Which canvases were read in (the open one is loaded again), and whether the
   * boards or canvases changed.
   */
  recheck(): Promise<{ canvases: string[]; tree: boolean }> {
    const job = Promise.all([this.running, this.ready]).then(async () => {
      const fileWs = await this.readWorkspaceFile();
      if (!fileWs) return { canvases: [], tree: false };
      let tree = false;
      if (await this.mergeTreeCopies(fileWs)) this.treeDirty = true; // (the kept file gets them)
      const text = JSON.stringify(fileWs.boards);
      if (text !== this.state.tree) {
        await this.adoptTree(fileWs);
        this.placed = fileWs.boards;
        this.state.tree = text;
        tree = true;
      }
      if (await this.adoptShared(fileWs)) tree = true;
      if (await this.followMoved()) tree = true;
      if (await this.takeSyncCopies()) tree = true;
      if (await this.takeForeignCanvases()) tree = true;
      const canvases = await this.reconcile(this.placed);
      await idbPut(this.db, "meta", STATE_KEY, this.state);
      if (this.treeDirty || this.dirty.size) this.later();
      return { canvases, tree: tree || canvases.length > 0 };
    });
    this.running = job.then(
      () => undefined,
      (e: unknown) => this.onError?.(`The workspace folder could not be read: ${(e as Error).message}.`),
    );
    return job.catch(() => ({ canvases: [], tree: false }));
  }

  /**
   * Canvas files and board folders renamed or moved in a file manager (the file is found by the id in its header): a renamed
   * file renames the canvas, a renamed folder the board (the names as on disk), a file moved into another board's folder moves
   * the canvas there. Their files then take the safe names as any do. A copy, or a canvas this workspace does not have, is left alone.
   */
  private async followMoved(): Promise<boolean> {
    const where = new Map(this.placed.flatMap((b) => b.canvases.map((c) => [c.id, { board: b, canvas: c }] as const)));
    const placedPaths = new Set([...where.values()].map((v) => v.canvas.file.toLowerCase()));
    let changed = false;
    for (const path of await this.bridge.canvasFiles()) {
      if (placedPaths.has(path.toLowerCase())) continue;
      const head = canvasHead(await this.bridge.head(path));
      const was = head && where.get(head.id);
      if (!was || (await this.bridge.exists(was.canvas.file))) continue;
      const folder = path.slice(0, path.lastIndexOf("/"));
      const stem = path.slice(folder.length + 1, -".cvst".length);
      const board = was.board;
      const toBoard = this.placed.find((b) => b.folder.toLowerCase() === folder.toLowerCase());
      if (!toBoard) {
        // The board's folder was renamed (none of its other canvases is where it was): the board takes the folder's name.
        if (!(await Promise.all(board.canvases.filter((c) => c.id !== head.id).map((c) => this.bridge.exists(c.file)))).every((x) => !x)) continue;
        const old = board.folder;
        board.folder = folder;
        for (const c of board.canvases) c.file = `${folder}${c.file.slice(old.length)}`;
        const name = folder.slice(folder.lastIndexOf("/") + 1);
        await this.repo.renameBoard(board.id, name);
        board.name = name;
      } else if (toBoard.id !== board.id) {
        board.canvases.splice(board.canvases.indexOf(was.canvas), 1);
        toBoard.canvases.push(was.canvas);
        await this.repo.moveCanvas(head.id, toBoard.id, toBoard.canvases.length - 1);
      }
      was.canvas.file = path;
      if (safeBase(stem) !== safeBase(was.canvas.name)) {
        await this.repo.renameCanvas(head.id, stem);
        was.canvas.name = stem;
      }
      changed = true;
    }
    if (changed) this.treeDirty = true; // (their files take their safe names)
    return changed;
  }

  /**
   * Canvas files a sync tool made beside a canvas's own (`heroes (1).cvst`, `heroes.sync-conflict-….cvst`): two devices saved it at
   * once and the tool kept both. The other version becomes a canvas of its own on the same board, `<name> (conflict from sync <date>)`
   * (its objects with new ids, as a duplicate's), and the copy goes where deleted files go; a copy the same as the canvas's file only
   * goes. The device that saved the copy takes it (its edits are the ones the canvas lost); another one only once it has waited
   * `SYNC_COPY_WAIT.ms` (that device may never come back), so two devices do not both take it. One that does not read whole yet
   * (still arriving) waits. Whether any was taken.
   */
  private async takeSyncCopies(): Promise<boolean> {
    const now = Date.now();
    let waiting = false;
    const where = new Map(this.placed.flatMap((b) => b.canvases.map((c) => [c.id, { board: b, canvas: c }] as const)));
    const placedPaths = new Set([...where.values()].map((v) => v.canvas.file.toLowerCase()));
    let changed = false;
    for (const path of await this.bridge.canvasFiles()) {
      if (placedPaths.has(path.toLowerCase())) continue;
      const head = canvasHead(await this.bridge.head(path));
      const was = head && where.get(head.id);
      if (!was || !(await this.bridge.exists(was.canvas.file))) continue; // (another workspace's canvas, or a moved file: followed instead)
      const own = canvasHead(await this.bridge.head(was.canvas.file));
      if (!own || own.revision !== head.revision || own.savedBy !== head.savedBy) {
        const since = this.copySeen.get(path) ?? now;
        this.copySeen.set(path, since);
        if (head.savedBy !== this.deviceId && now - since < SYNC_COPY_WAIT.ms) {
          waiting = true;
          continue;
        }
        const bytes = await this.bridge.read(path);
        try {
          readCanvasFile(new TextDecoder().decode(bytes ?? new Uint8Array()), was.canvas.name);
        } catch {
          continue; // not whole yet
        }
        const name = `${was.canvas.name} (conflict from sync ${stamp()})`;
        await this.adoptCanvas(await this.repo.createCanvas(was.board.id, name), path, true);
        this.onError?.(`Your sync tool kept two versions of “${was.canvas.name}” (two devices saved it at once): the other one is kept as “${name}”.`);
      }
      await this.bridge.remove(path, this.deleteTo());
      this.copySeen.delete(path);
      changed = true;
    }
    if (changed) this.treeDirty = true;
    if (waiting && !this.copyTimer)
      this.copyTimer = setTimeout(() => {
        this.copyTimer = 0;
        this.onContested?.(); // (the folder is compared again)
      }, SYNC_COPY_WAIT.ms + 1000) as unknown as number;
    return changed;
  }
  private readonly copySeen = new Map<string, number>();
  private copyTimer = 0;

  /**
   * Canvas files no canvas of this workspace has ever been (an id it does not know, nor deleted here): a canvas copied in from another
   * workspace (B92). Each becomes a canvas of its own, named after its file, on the board whose folder holds it (a new folder in
   * `.canvast/boards/` becomes a board of its name), its objects with new ids, as a duplicate's; the file then goes where deleted files go
   * (the canvas is written to a file of its own). One saved by this device is taken at once (this device knows every canvas it saved
   * here); one saved by another device waits `SYNC_COPY_WAIT.ms` first, as `workspace.json` naming a canvas made there may still be on
   * its way. One that does not read whole yet (still arriving) waits. Whether any was taken.
   */
  private async takeForeignCanvases(): Promise<boolean> {
    const cur = await this.repo.current();
    if (!cur) return false;
    // (the canvases this workspace has, in the folder's boards and in the app: one made here a moment ago is not in the folder yet)
    const known = new Set([...this.placed.flatMap((b) => b.canvases.map((c) => c.id)), ...(await this.repo.tree(cur.workspaceId)).boards.flatMap((b) => b.canvases.map((c) => c.id))]);
    const placedPaths = new Set(this.placed.flatMap((b) => b.canvases.map((c) => c.file.toLowerCase())));
    const now = Date.now();
    let waiting = false;
    let changed = false;
    for (const path of await this.bridge.canvasFiles()) {
      if (placedPaths.has(path.toLowerCase())) continue;
      const head = canvasHead(await this.bridge.head(path));
      if (!head || known.has(head.id) || this.state.deleted?.[head.id]) continue;
      const since = this.copySeen.get(path) ?? now;
      this.copySeen.set(path, since);
      if (head.savedBy !== this.deviceId && now - since < SYNC_COPY_WAIT.ms) {
        waiting = true;
        continue;
      }
      const bytes = await this.bridge.read(path);
      try {
        readCanvasFile(new TextDecoder().decode(bytes ?? new Uint8Array()), "");
      } catch {
        continue; // not whole yet
      }
      const folder = path.slice(0, path.lastIndexOf("/"));
      const stem = path.slice(folder.length + 1, -".cvst".length) || "Canvas";
      const board = this.placed.find((b) => b.folder.toLowerCase() === folder.toLowerCase());
      let canvas: CanvasRecord;
      if (board) canvas = await this.repo.createCanvas(board.id, stem);
      else {
        const made = await this.repo.createBoard(cur.workspaceId, folder.slice(folder.lastIndexOf("/") + 1));
        canvas = made.canvas;
        await this.repo.renameCanvas(canvas.id, stem);
        canvas = { ...canvas, name: stem };
      }
      await this.adoptCanvas(canvas, path, true);
      await this.bridge.remove(path, this.deleteTo());
      this.copySeen.delete(path);
      this.onError?.(`“${stem}” was copied into the workspace folder: it is a canvas of this workspace now.`);
      changed = true;
    }
    if (changed) this.treeDirty = true;
    if (waiting && !this.copyTimer)
      this.copyTimer = setTimeout(() => {
        this.copyTimer = 0;
        this.onContested?.();
      }, SYNC_COPY_WAIT.ms + 1000) as unknown as number;
    return changed;
  }

  /**
   * Copies a sync tool made of `workspace.json` (`workspace (1).json`: two devices changed the boards at once and the tool kept both):
   * canvases in them this device has never known, whose files are there, are added to `fileWs` (made on the other device, and lost
   * from the file the tool kept), on their board (added too when the kept file has none), and written into it. What this device knew
   * and the kept file no longer has was deleted, and is not brought back. The copy then goes where deleted files go. Whether anything
   * was added.
   */
  private async mergeTreeCopies(fileWs: WorkspaceFile): Promise<boolean> {
    const copies = (await this.bridge.list(".canvast")).filter((n) => /^workspace[^/]+\.json$/i.test(n) && n !== "workspace.json" && !n.includes(".tmp-"));
    let added = false;
    for (const name of copies) {
      const copy = await this.readWorkspaceFile(`.canvast/${name}`);
      if (!copy) continue; // (not whole yet, or nothing in it: looked at again with the next change)
      const placed = new Set(fileWs.boards.flatMap((b) => b.canvases.map((c) => c.id)));
      for (const cb of copy.boards) {
        for (const cc of cb.canvases) {
          if (placed.has(cc.id) || this.state.canvases[cc.id]) continue;
          const head = canvasHead(await this.bridge.head(cc.file));
          if (!head || head.id !== cc.id) continue;
          let board = fileWs.boards.find((b) => b.id === cb.id);
          if (!board) fileWs.boards.push((board = { ...cb, canvases: [] }));
          board.canvases.push(cc);
          placed.add(cc.id);
          added = true;
        }
      }
      // The settings changed on the other device (the copy's) are combined with the kept file's, each from the side that changed it (B96).
      let settingsMoved = false;
      const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
      if (isObj(copy.settings) && isObj(fileWs.settings) && this.state.settingsBase !== undefined) {
        const merged = mergeSettings(JSON.parse(this.state.settingsBase) as Record<string, unknown>, fileWs.settings, copy.settings);
        if (JSON.stringify(merged) !== JSON.stringify(fileWs.settings)) (fileWs.settings = merged), (settingsMoved = true);
      }
      // The kept file gets them first: a look at the folder before the next save must not find them gone from it (taken as deleted).
      if (added || settingsMoved) await this.bridge.write(WORKSPACE_FILE, encode(JSON.stringify(fileWs, null, 1)));
      if (settingsMoved) added = true;
      await this.bridge.remove(`.canvast/${name}`, this.deleteTo());
    }
    return added;
  }

  private toldNewer = false;
  private async readWorkspaceFile(path = WORKSPACE_FILE): Promise<WorkspaceFile | null> {
    const bytes = await this.bridge.read(path);
    if (!bytes) return null;
    try {
      const ws = JSON.parse(new TextDecoder().decode(bytes)) as Partial<WorkspaceFile>;
      if (ws.format !== WORKSPACE_FILE_FORMAT || !Array.isArray(ws.boards)) return null;
      // Only well-formed boards and canvases are taken; a damaged entry is left out (and the app's copy stays).
      const boards = ws.boards.filter((b) => b && ID_RE.test(b.id) && typeof b.name === "string" && typeof b.folder === "string" && Array.isArray(b.canvases));
      for (const b of boards) b.canvases = b.canvases.filter((c) => c && ID_RE.test(c.id) && typeof c.name === "string" && typeof c.file === "string");
      if (!boards.some((b) => b.canvases.length)) return null; // nothing to open: written again from the app
      // Written by a newer canvast on another device: this one may not keep what that one wrote (said once).
      if (path === WORKSPACE_FILE && typeof ws.app === "string" && newerVersion(ws.app, APP_VERSION) && !this.toldNewer) {
        this.toldNewer = true;
        this.onError?.(`This workspace folder was last written by canvast ${ws.app}, newer than this one (${APP_VERSION}). Update canvast on this device: an older version may not keep everything a newer one writes.`);
      }
      return { ...(ws as WorkspaceFile), boards };
    } catch {
      return null; // damaged: written again from the app's storage
    }
  }

  /**
   * Take the folder's boards and canvases (names, order, which board): new ones are added (empty until their file is read),
   * ones the folder no longer has are deleted, unless the app has edits of them the folder never had (they stay). One transaction.
   */
  /**
   * The styles and settings of the file, when they differ from this device's (another device changed them), whether or not boards
   * changed with them. What the file lacks stays as it is here. Whether any changed.
   */
  private async adoptShared(fileWs: WorkspaceFile, atStart = false): Promise<boolean> {
    const settings = await this.repo.settings().catch(() => undefined);
    const s = fileWs.settings;
    const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
    // The settings: when this device knows what the folder last had (`settingsBase`), each setting follows whoever changed it, so one
    // changed here and another there are both kept, whether or not this device still has its own to write (B96).
    let newSettings: Record<string, unknown> | null = null;
    if (isObj(s) && isObj(settings) && this.state.settingsBase !== undefined) {
      const merged = mergeSettings(JSON.parse(this.state.settingsBase) as Record<string, unknown>, settings, s);
      if (JSON.stringify(merged) !== JSON.stringify(settings)) newSettings = merged;
      if (JSON.stringify(merged) !== JSON.stringify(s)) this.treeDirty = true; // (the folder gets the combined ones)
      this.state.settingsBase = JSON.stringify(s);
    }
    // (while running: this device's are newer when it still has them to write, and the file an older version, perhaps its own. At
    // start-up the folder comes first: a new device has made a workspace of its own by then, which is no change of anyone's)
    const guarded = this.treeDirty && !atStart;
    const styles = await this.repo.styles().catch(() => undefined);
    const newStyles = !guarded && Array.isArray(fileWs.styles) && JSON.stringify(fileWs.styles) !== JSON.stringify(styles ?? []);
    if (!newSettings && !guarded && isObj(s) && this.state.settingsBase === undefined && (settings === undefined || settingsAt(s) > settingsAt(settings))) {
      // (only newer ones: an older version read back, this device's own write a moment ago, never covers what was changed since)
      newSettings = s;
      this.state.settingsBase = JSON.stringify(s);
    }
    if (!newStyles && !newSettings) return false;
    const tx = this.db.transaction("meta", "readwrite");
    if (newStyles) tx.objectStore("meta").put(fileWs.styles, "styles");
    if (newSettings) tx.objectStore("meta").put(newSettings, "settings");
    await done(tx);
    return true;
  }

  private async adoptTree(fileWs: WorkspaceFile): Promise<void> {
    const tx = this.db.transaction(["workspaces", "boards", "canvases", "objects", "frames", "canvasViews", "bookmarks", "meta"], "readwrite", { durability: "strict" });
    const committed = done(tx);
    const cur = await req(tx.objectStore("meta").get("current") as IDBRequest<CurrentMeta | undefined>);
    const ws = cur ? await req(tx.objectStore("workspaces").get(cur.workspaceId) as IDBRequest<WorkspaceRecord | undefined>) : undefined;
    if (!cur || !ws) {
      tx.abort();
      await committed.catch(() => undefined);
      return;
    }
    const now = Date.now();
    const inFile = new Set(fileWs.boards.flatMap((b) => b.canvases.map((c) => c.id)));
    // What the file says was deleted (null for a file of an earlier version: then what it lacks was deleted).
    const tombs = Array.isArray(fileWs.deleted) ? new Set(fileWs.deleted.filter((x) => typeof x === "string")) : null;
    const deleted = (this.state.deleted ??= {});
    for (const id of tombs ?? []) deleted[id] ??= now;
    const keep: CanvasRecord[] = [];
    const keptBoards = new Set<string>();
    for (const bid of ws.boardIds) {
      const board = await req(tx.objectStore("boards").get(bid) as IDBRequest<BoardRecord | undefined>);
      const boardGone = !fileWs.boards.some((b) => b.id === bid);
      for (const cid of board?.canvasIds ?? []) {
        if (inFile.has(cid)) continue;
        const c = await req(tx.objectStore("canvases").get(cid) as IDBRequest<CanvasRecord | undefined>);
        if (!c) continue;
        const known = this.state.canvases[cid];
        const unsynced = known ? c.revision !== known.local : c.objectCount > 0;
        // (one with content the file's writer did not know of, made here, and not said deleted: kept, and its board with it)
        if (unsynced || (tombs && !tombs.has(cid) && c.objectCount > 0)) {
          keep.push(c);
          if (boardGone && tombs && !tombs.has(bid)) keptBoards.add(bid);
          continue;
        }
        const range = IDBKeyRange.bound([cid, ""], [cid, "\uffff"]);
        for (const store of ["objects", "frames"]) tx.objectStore(store).delete(range);
        for (const store of ["canvasViews", "bookmarks", "canvases"]) tx.objectStore(store).delete(cid);
        delete this.state.canvases[cid];
      }
      if (board && boardGone && !keptBoards.has(bid)) tx.objectStore("boards").delete(bid);
    }
    for (const fb of fileWs.boards) {
      const board = (await req(tx.objectStore("boards").get(fb.id) as IDBRequest<BoardRecord | undefined>)) ?? { id: fb.id, workspaceId: ws.id, name: fb.name, canvasIds: [], createdAt: now };
      const kept = keep.filter((c) => c.boardId === fb.id).map((c) => c.id);
      tx.objectStore("boards").put({ ...board, name: fb.name, canvasIds: [...fb.canvases.map((c) => c.id), ...kept] } satisfies BoardRecord);
      for (const fc of fb.canvases) {
        const c = await req(tx.objectStore("canvases").get(fc.id) as IDBRequest<CanvasRecord | undefined>);
        tx.objectStore("canvases").put(c ? { ...c, boardId: fb.id, name: fc.name } : { id: fc.id, boardId: fb.id, name: fc.name, revision: 0, objectCount: 0, updatedAt: now });
      }
    }
    // Canvases kept on a board the folder no longer has go to the first board.
    const first = fileWs.boards.find((b) => b.canvases.length)!;
    const orphans = keep.filter((c) => !fileWs.boards.some((b) => b.id === c.boardId) && !keptBoards.has(c.boardId));
    if (orphans.length) {
      const b = (await req(tx.objectStore("boards").get(first.id) as IDBRequest<BoardRecord>));
      tx.objectStore("boards").put({ ...b, canvasIds: [...b.canvasIds, ...orphans.map((c) => c.id)] });
      for (const c of orphans) tx.objectStore("canvases").put({ ...c, boardId: first.id });
    }
    tx.objectStore("workspaces").put({ ...ws, displayName: typeof fileWs.name === "string" && fileWs.name ? fileWs.name : ws.displayName, ...(fileWs.viewGround ? { viewGround: fileWs.viewGround as WorkspaceRecord["viewGround"] } : {}), boardIds: [...fileWs.boards.map((b) => b.id), ...keptBoards] });
    if (typeof fileWs.locks?.hidden === "string") tx.objectStore("meta").put(fileWs.locks.hidden, "hiddenLock");
    if (typeof fileWs.locks?.workspace === "string") tx.objectStore("meta").put(fileWs.locks.workspace, "workspaceLock");
    const open = fileWs.boards.some((b) => b.canvases.some((c) => c.id === cur.canvasId)) || keep.some((c) => c.id === cur.canvasId);
    if (!open) tx.objectStore("meta").put({ workspaceId: ws.id, boardId: first.id, canvasId: first.canvases[0]!.id } satisfies CurrentMeta, "current");
    await committed;
    if (keep.length || keptBoards.size) this.treeDirty = true; // they are written back to the folder
  }

  /**
   * Read a canvas file into the app's storage, in place of what it held (its id kept), at the next revision. `asNew`: into a canvas
   * just made, as a copy of the file's (its objects get new ids, so no link leads to the canvas it was a version of), to be written.
   */
  private async adoptCanvas(c: CanvasRecord, file: string, asNew = false): Promise<void> {
    const bytes = await this.bridge.read(file);
    if (!bytes) return;
    const read = readCanvasFile(new TextDecoder().decode(bytes), c.name);
    if (read.problems.length) this.onError?.(read.problems.join(" "));
    const tx = this.db.transaction(["canvases", "objects", "frames", "bookmarks"], "readwrite", { durability: "strict" });
    const committed = done(tx);
    const range = IDBKeyRange.bound([c.id, ""], [c.id, "\uffff"]);
    tx.objectStore("objects").delete(range);
    tx.objectStore("frames").delete(range);
    tx.objectStore("bookmarks").delete(c.id);
    putCanvasContent(tx, c.id, asNew ? { ...read.canvas, objects: [] } : read.canvas);
    if (asNew) for (const data of duplicateRecords(read.canvas.objects.map(serializeObject))) tx.objectStore("objects").put({ canvasId: c.id, id: data.id, data });
    const now = (await req(tx.objectStore("canvases").get(c.id) as IDBRequest<CanvasRecord | undefined>)) ?? c;
    const revision = now.revision + 1;
    tx.objectStore("canvases").put({ ...now, revision, objectCount: read.canvas.objects.length, updatedAt: Date.now() } satisfies CanvasRecord);
    await committed;
    if (asNew) {
      delete this.state.canvases[c.id];
      this.dirty.add(c.id); // (into a file of its own)
      return;
    }
    this.state.canvases[c.id] = { file: { revision: read.head.revision, savedBy: read.head.savedBy }, local: revision };
  }

  /** A canvas's content changed. */
  canvas(id: string): void {
    this.dirty.add(id);
    this.later();
  }
  /** Boards or canvases were added, renamed, moved or deleted, or the workspace's name, styles or locks changed. */
  tree(): void {
    this.treeDirty = true;
    this.later();
  }
  /** Look through `library/` for files changed outside the app (on the write queue); the library is written after, when it changed. */
  rescan(onChange: () => void, hiddenTouched = false, paths?: readonly string[]): Promise<void> {
    this.running = Promise.all([this.running, this.ready])
      .then(async () => {
        // The paths the folder said changed, alone (a big library is not listed again); all of `library/` when they cannot say enough.
        const some = paths ? await this.lib.scanPaths(paths) : null;
        const scanned = some ? some.changed.length > 0 || some.imported : await this.lib.scan();
        const hid = await this.lib.scanHidden(hiddenTouched);
        if (hid || scanned) {
          onChange();
          // (relinked ones: only theirs; files taken in where they lie: what is unwritten, all of a small library)
          if (!hid && some && !some.imported) this.library(some.changed);
          else {
            const w = await this.lib.pendingWrite();
            this.library(w === true || hid ? undefined : [...(w || []), ...(some?.changed ?? [])]);
          }
        }
      })
      .catch((e: unknown) => this.onError?.(`The workspace folder could not be looked through: ${(e as Error).message}.`));
    return this.running;
  }
  /** See LibraryMirror.findMoved (on the write queue); what it reconnected is written to the folder's index. */
  findMoved(onStep?: (done: number, total: number) => void): ReturnType<LibraryMirror["findMoved"]> {
    const r = Promise.all([this.running, this.ready]).then(async () => {
      const found = await this.lib.findMoved(onStep);
      if (found.relinked.length) this.library(found.relinked);
      return found;
    });
    this.running = r.then(() => undefined, () => undefined);
    return r;
  }
  /** See LibraryMirror.joinCopy (on the write queue). */
  joinCopy(keep: string, drop: string): Promise<boolean> {
    const r = Promise.all([this.running, this.ready]).then(async () => {
      const ok = await this.lib.joinCopy(keep, drop);
      if (ok) this.library([keep, drop]);
      return ok;
    });
    this.running = r.then(() => undefined, () => undefined);
    return r;
  }
  /** Library folders deleted outside the app leave the library (on the write queue): looked at even when the change seemed the app's own. */
  foldersCheck(onChange: () => void): Promise<void> {
    this.running = Promise.all([this.running, this.ready])
      .then(async () => {
        if (!(await this.lib.dropFoldersDeletedOutside())) return;
        onChange();
        this.library([]); // (the folders only)
      })
      .catch((e: unknown) => this.onError?.(`The workspace folder could not be looked through: ${(e as Error).message}.`));
    return this.running;
  }
  /** A new version of an item's file made in the app, written over it and followed (on the write queue). Whether it was. */
  saveItemFile(hash: string, bytes: Uint8Array, onChange: () => void): Promise<boolean> {
    const saved = Promise.all([this.running, this.ready]).then(async () => {
      let path = await this.lib.fileOf(hash);
      // (an item made a moment ago may not have its file in the folder yet: what waits is written now, here on the write queue, and its
      // file used. Never a copy of it saved beside it: that came back under a numbered name, the item made gone)
      if (!path) {
        await this.write();
        path = await this.lib.fileOf(hash);
      }
      if (!path) return false;
      await this.bridge.write(path, bytes);
      if (!(await this.lib.followChanged([path], true))) return false;
      onChange();
      const w = await this.lib.pendingWrite();
      this.library(w === true ? undefined : [...(w || [])]);
      return true;
    });
    this.running = saved.then(() => undefined, () => undefined);
    return saved;
  }
  /** `library.json` or the hidden index changed (another device, through a sync tool): read again (on the write queue). */
  rereadLibrary(onChange: () => void): Promise<void> {
    this.running = Promise.all([this.running, this.ready])
      .then(async () => {
        const took = await this.lib.reread();
        if (took) onChange();
        if (!took && !this.vault.indexWaiting && !this.lib.partsMissing) return;
        // (only what the folder does not have yet; copies of the hidden index read into it are erased once it is written)
        const w = await this.lib.pendingWrite();
        this.library(w === true ? undefined : [...(w || [])]);
      })
      .catch((e: unknown) => this.onError?.(`The library of the workspace folder could not be read: ${(e as Error).message}.`));
    return this.running;
  }
  /** The split of the library's files, and how many items it has (see FolderSync.partSplit). */
  async partSplit(): Promise<{ split: 1 | 2 | 3; items: number }> {
    return { split: await this.lib.partSplit(), items: (await this.lib.itemCount()) };
  }
  setPartSplit(split: 1 | 2 | 3): Promise<void> {
    this.running = this.running.then(() => this.lib.setPartSplit(split)).then(() => this.library());
    return this.running;
  }
  /** What turning Keep file names off would rename, nothing changed (see LibraryMirror.tidyPreview); after the writes waiting. */
  tidyPreview(): ReturnType<LibraryMirror["tidyPreview"]> {
    return this.running.catch(() => undefined).then(() => this.lib.tidyPreview());
  }
  /** The workspace's trash (see FolderSync.trashList). A restore or an erase waits its turn on the write queue, and what it brings back is looked at next. */
  trashList(hidden: boolean): ReturnType<LibraryMirror["trashList"]> {
    return this.lib.trashList(hidden);
  }
  trashRead(path: string): ReturnType<LibraryMirror["trashRead"]> {
    return this.lib.trashRead(path);
  }
  private queued<T>(work: () => Promise<T>): Promise<T> {
    const done = Promise.all([this.running, this.ready]).then(work);
    this.running = done.then(() => undefined, () => undefined);
    return done;
  }
  async trashRestore(path: string, onChange: () => void): Promise<"restored" | "shut" | { already: string }> {
    const { result, file, name } = await this.queued(() => this.lib.trashRestore(path));
    if (result === "already") return { already: name ?? "" };
    if (result === "restored" && file) {
      this.library();
      await this.rescan(onChange, file.startsWith(".hidden/"), [file]);
      onChange();
    }
    return result;
  }
  trashErase(path: string): Promise<void> {
    return this.queued(() => this.lib.trashErase(path));
  }
  /** Check the library files' contents (see FolderSync.checkFiles). */
  checkFiles(onStep: (done: number, total: number) => void, quick = false): ReturnType<LibraryMirror["checkFiles"]> {
    return this.lib.checkFiles(onStep, quick);
  }
  /** Blank hidden items' names in this device's cache (on the write queue; see LibraryMirror.blankHidden). */
  blankHidden(): Promise<void> {
    this.running = Promise.all([this.running, this.ready]).then(() => this.lib.blankHidden()).catch((e: unknown) => this.onError?.(`Hidden items' names could not be cleared from this device's cache: ${(e as Error).message}.`));
    return this.running;
  }
  /** Sealed hidden files a backup brought, and their key (see LibraryMirror.importSealed). */
  importSealed(files: ReadonlyArray<{ hash: string; data: Blob }>, key: string | null): Promise<number> {
    return this.lib.importSealed(files, key);
  }
  /** A file too big to read into the page, imported (see LibraryMirror.importBig): not queued, as it takes as long as the copy. */
  importBig(file: Blob & { name?: string }): Promise<{ hash: string; path: string | null }> {
    return this.lib.importBig(file);
  }
  /** An import's originals, written straight into `library/` (see LibraryMirror.writeOriginals). */
  writeOriginals(batch: readonly AssetRecord[]): Promise<Map<string, string>> {
    return this.lib.writeOriginals(batch);
  }
  /** Who asks for the hidden items' password when readable files wait in `.hidden/`. */
  set askHiddenKey(fn: LibraryMirror["askKey"]) {
    this.lib.askKey = fn;
  }
  /** Who looks through `.hidden/` again later (a sealed file with no entry waits before it is taken back). */
  set scanHiddenLater(fn: LibraryMirror["scanLater"]) {
    this.lib.scanLater = fn;
  }
  /** Who imports files found in `library/`. */
  set noteFileKeep(fn: () => boolean | null) {
    this.lib.noteFileKeep = fn;
  }

  set keepNames(fn: () => boolean) {
    this.lib.keepNames = fn;
  }

  set sortFiles(fn: () => boolean) {
    this.lib.sortFiles = fn;
  }

  set onNamesChanged(fn: () => void) {
    this.lib.onNamesChanged = fn;
  }

  set onMoved(fn: (m: { hash: string; name: string; path: string }) => void) {
    this.lib.onMoved = fn;
  }

  set importFiles(fn: LibraryMirror["importFiles"]) {
    this.lib.importFiles = fn;
  }

  set onLooking(fn: LibraryMirror["onLooking"]) {
    this.lib.onLooking = fn;
  }

  /** Told what opening the workspace is doing (the start screen says it). */
  onOpening: ((detail: string, fraction: number | null) => void) | null = null;

  /**
   * The library changed: its items, their names, tags or folders, the library folders, or the originals stored. `hashes`: only these
   * items changed (a big library then writes only their parts); none given, anything may have.
   */
  library(hashes?: readonly string[]): void {
    if (!hashes || this.libraryDirty === true) this.libraryDirty = true;
    else this.libraryDirty = new Set([...(this.libraryDirty || []), ...hashes]);
    this.later();
  }
  /** The library changed in items it marked as not written yet (hiding, showing): those are written, with the folders. */
  libraryMarked(): void {
    this.markedDirty = true;
    this.later();
  }
  private markedDirty = false;
  /** This device's state changed (open canvas, a camera, the last backup). */
  device(): void {
    this.deviceDirty = true;
    this.later();
  }
  /** Write everything again (start-up, after an import). */
  everything(): void {
    this.treeDirty = true;
    this.deviceDirty = true;
    this.libraryDirty = true;
    this.dirty.add("*");
    this.later();
  }

  private later(): void {
    if (this.timer) clearTimeout(this.timer);
    // (a large canvas's file is written whole, so the larger it is the less often: after every small change of a canvas of 15,000 things, 14 MB
    // went to the disk every two seconds while an AI agent drew. What is not in the file yet is in the app's storage, and closing writes it)
    const now = performance.now(), wait = Math.min(MIRROR_MOST_MS, Math.max(MIRROR_DELAY_MS, this.tookMs * MIRROR_REST));
    this.since ??= now; // (changes that never pause: written a minute after the first all the same)
    this.timer = setTimeout(() => void this.flush(), Math.max(0, Math.min(wait, this.since + 60_000 - now)));
  }
  private since: number | null = null;
  /** How long the last canvas files took to write. */
  private tookMs = 0;

  /**
   * A write of the library that did not finish is tried again by itself, after a moment and then less often: a hidden item's readable file must not stay
   * until some other change comes along. After that, with the next change.
   */
  private libraryAgain(why: string): void {
    this.libraryDirty = true;
    console.info(`canvast: the library's files could not all be written, trying again: ${why}`);
    if (this.libraryTries >= 6 || this.timer) return;
    this.timer = setTimeout(() => void this.flush(), 1000 * 2 ** this.libraryTries++);
  }
  private libraryTries = 0;

  /** Write what changed now; resolves when the folder has it. One write at a time. */
  flush(): Promise<void> {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    this.since = null;
    this.running = this.running.then(() => this.write()).catch((e: unknown) => {
      if (!this.failing) this.onError?.(`A change could not be written to the workspace folder: ${(e as Error).message.replace(/^Error invoking remote method '[^']*': (Error: )?/, "")}. Your work is kept in the app and is written again with the next change.`);
      this.failing = true;
    });
    return this.running;
  }

  private async write(): Promise<void> {
    const cur = await this.repo.current();
    if (!cur) return;
    let tree = await this.repo.tree(cur.workspaceId);
    const all = this.dirty.has("*");
    if (this.treeDirty || all) {
      this.treeDirty = false;
      // Another device wrote the boards since this one last read them (both changed them at once): theirs are taken first, so a
      // canvas it added is not written away (and then taken as deleted when this device reads the file back).
      const fileWs = await this.readWorkspaceFile();
      if (fileWs && JSON.stringify(fileWs.boards) !== this.state.tree) {
        await this.adoptTree(fileWs);
        this.placed = fileWs.boards;
        this.state.tree = JSON.stringify(fileWs.boards);
        tree = await this.repo.tree(cur.workspaceId);
        // (the canvases it brought are read in by a look at the folder: their files are never written from here, empty)
        setTimeout(() => this.onContested?.(), 0);
      }
      try {
        await this.writeTree(cur.workspaceId, tree);
      } catch (e) {
        this.treeDirty = true; // (tried again with the next write)
        throw e;
      }
    }
    const ids = all ? tree.boards.flatMap((b) => b.canvases.map((c) => c.id)) : [...this.dirty];
    this.dirty.clear();
    const files = new Map(this.placed.flatMap((b) => b.canvases.map((c) => [c.id, c.file] as const)));
    let contested = false;
    for (const id of ids) {
      const file = files.get(id);
      const record = tree.boards.flatMap((b) => b.canvases).find((c) => c.id === id);
      if (!file || !record) continue; // deleted since
      const known = this.state.canvases[id];
      if (all && known && known.local === record.revision && known.file.savedBy === this.deviceId && known.file.revision === record.revision) continue; // the file has it
      // Never over another device's version: a file changed since this device last wrote or read it is compared first (a conflict copy).
      const head = known ? canvasHead(await this.bridge.head(file)) : null;
      if (head && head.id === id && (head.revision !== known!.file.revision || head.savedBy !== known!.file.savedBy)) {
        contested = true;
        continue;
      }
      try {
        const t0 = performance.now();
        await this.writeCanvas(id, record.revision, file);
        this.tookMs = performance.now() - t0;
        this.state.canvases[id] = { file: { revision: record.revision, savedBy: this.deviceId }, local: record.revision };
      } catch (e) {
        this.dirty.add(id); // tried again with the next write
        throw e;
      }
    }
    if (this.markedDirty) {
      this.markedDirty = false;
      const marked = await this.lib.pendingWrite();
      if (marked === true) this.libraryDirty = true;
      else if (this.libraryDirty !== true) this.libraryDirty = new Set([...(this.libraryDirty || []), ...(marked || [])]);
    }
    if (this.libraryDirty) {
      const only = this.libraryDirty === true ? undefined : this.libraryDirty;
      this.libraryDirty = false;
      try {
        if (await this.lib.write(only)) this.libraryTries = 0;
        else this.libraryAgain(this.lib.lastFailed.join("; "));
      } catch (e) {
        this.libraryAgain((e as Error).message);
        throw e;
      }
    }
    if (this.deviceDirty) {
      this.deviceDirty = false;
      await this.writeDevice(cur);
    }
    await idbPut(this.db, "meta", STATE_KEY, this.state);
    this.failing = false;
    if (contested) this.onContested?.();
  }

  private async writeCanvas(id: string, revision: number, file: string): Promise<void> {
    const head = { ...canvasFileHead(id, revision, this.deviceId) };
    // (made off the page when it can be: a large canvas's file held the canvas still after each edit)
    let bytes = await canvasFileOffPage(this.db.name, id, head);
    if (!bytes) {
      const tx = this.db.transaction(["objects", "frames", "bookmarks"], "readonly");
      bytes = new Uint8Array(await new Blob((await canvasJson(tx, id, head, false)).json).arrayBuffer());
    }
    await this.bridge.write(file, bytes);
  }

  /** Move what was renamed or moved, put what was deleted in the trash, then write `workspace.json`. */
  private async writeTree(workspaceId: string, tree: Awaited<ReturnType<WorkspaceStore["tree"]>>): Promise<void> {
    const next = placeTree(tree.boards.map((b) => ({ id: b.board.id, name: b.board.name, canvases: b.canvases })));
    const before = this.placed;
    const oldFolder = new Map(before.map((b) => [b.id, b.folder]));
    const newFolder = new Map(next.map((b) => [b.id, b.folder]));
    const oldFile = new Map(before.flatMap((b) => b.canvases.map((c) => [c.id, c.file] as const)));
    const newFile = new Map(next.flatMap((b) => b.canvases.map((c) => [c.id, c.file] as const)));
    // Moves go through a parking place first, so swapped names (a → b while b → a) never meet.
    const park = (id: string): string => `${PARK}/${id}`;
    const boardMoves = [...newFolder].filter(([id, f]) => oldFolder.has(id) && oldFolder.get(id) !== f);
    // A canvas's old file, as it is after its board folder moved.
    const nowAt = (id: string, old: string): string => {
      const board = before.find((b) => b.canvases.some((c) => c.id === id));
      const moved = board && newFolder.has(board.id) ? newFolder.get(board.id)! : board?.folder;
      return board && moved ? `${moved}/${old.slice(board.folder.length + 1)}` : old;
    };
    const fileMoves = [...newFile].filter(([id, f]) => oldFile.has(id) && nowAt(id, oldFile.get(id)!) !== f);
    // What is deleted goes before anything takes its name (two canvases of one name, the first deleted: the second takes the first's file
    // name, which was still there, and nothing was written any more). A canvas's file goes only while it is that canvas's.
    const deleted = (this.state.deleted ??= {});
    const now = Date.now();
    const drop = async (id: string, f: string): Promise<void> => {
      if (canvasHead(await this.bridge.head(f))?.id === id) await this.bridge.remove(f, this.deleteTo());
      deleted[id] = now;
    };
    // (a canvas moved off a board that is deleted: out of its folder first)
    const leaving = fileMoves.filter(([id]) => before.some((b) => !newFolder.has(b.id) && b.canvases.some((c) => c.id === id)));
    for (const [id] of leaving) await this.moveIfThere(oldFile.get(id)!, park(id));
    for (const [id, f] of oldFolder) if (!newFolder.has(id)) {
      const live = [];
      for (const path of await this.bridge.canvasFiles()) if (path.startsWith(`${f}/`) && newFile.has(canvasHead(await this.bridge.head(path))?.id ?? "")) live.push(path);
      if (!live.length) await this.bridge.remove(f, this.deleteTo());
      deleted[id] = now;
    }
    for (const [id] of boardMoves) await this.moveIfThere(oldFolder.get(id)!, park(id));
    for (const [id, f] of boardMoves) await this.moveIfThere(park(id), f);
    for (const [id, f] of oldFile) if (!newFile.has(id)) await drop(id, nowAt(id, f));
    for (const [id] of fileMoves) if (!leaving.some(([l]) => l === id)) await this.moveIfThere(nowAt(id, oldFile.get(id)!), park(id));
    for (const [id] of fileMoves) await this.settle(id, park(id), next);
    // (remembered for a while, the newest first: long enough for every device to have read them)
    const kept = Object.entries(deleted).filter(([, t]) => now - t < DELETED_KEEP.ms).sort((a, b) => b[1] - a[1]).slice(0, DELETED_KEEP.max);
    this.state.deleted = Object.fromEntries(kept);
    for (const [id] of newFile) if (!oldFile.has(id)) this.dirty.add(id); // a new canvas: its file is written below
    const styles = await this.repo.styles().catch(() => undefined);
    const settings = await this.repo.settings().catch(() => undefined);
    // (The Hidden password's gate is not written to the folder: its vault checks it, with scrypt; a PBKDF2 form beside it, in a
    // synced file, would let the password be guessed far more cheaply. This device's own copy of the gate stays in its cache.)
    const lock = await idbGet<string>(this.db, "meta", "workspaceLock").catch(() => undefined);
    const ws: WorkspaceFile = {
      format: WORKSPACE_FILE_FORMAT,
      version: 1,
      id: workspaceId,
      name: tree.workspace.displayName,
      ...(tree.workspace.viewGround ? { viewGround: tree.workspace.viewGround } : {}),
      boards: next,
      styles: Array.isArray(styles) ? styles : [],
      ...(settings && typeof settings === "object" && !Array.isArray(settings) ? { settings: settings as Record<string, unknown> } : {}),
      locks: { ...(typeof lock === "string" ? { workspace: lock } : {}) },
      deleted: Object.keys(this.state.deleted ?? {}),
      app: APP_VERSION,
    };
    await this.bridge.write(WORKSPACE_FILE, encode(JSON.stringify(ws, null, 1)));
    this.placed = next;
    this.state.tree = JSON.stringify(next);
    if (ws.settings) this.state.settingsBase = JSON.stringify(ws.settings);
  }

  /**
   * A crash between a move's two steps leaves a board's folder or a canvas's file parked in `.canvast/moving/`. Each goes back where
   * `workspace.json` (written after the moves) still says it is, or into `.trash/` when that place is taken or unknown: nothing is deleted.
   */
  private async unpark(fileWs: WorkspaceFile): Promise<void> {
    const parked = new Set((await this.bridge.tree(PARK).catch(() => [])).map((f) => f.path.slice(PARK.length + 1).split("/")[0]!).filter(Boolean));
    if (!parked.size) return;
    const places = new Map<string, string>(fileWs.boards.flatMap((b) => [[b.id, b.folder] as const, ...b.canvases.map((c) => [c.id, c.file] as const)]));
    for (const id of parked) {
      const to = places.get(id);
      const free = !!to && !(await this.bridge.exists(to)) && !(await this.bridge.folderExists(to));
      await (free ? this.bridge.rename(`${PARK}/${id}`, to) : this.bridge.remove(`${PARK}/${id}`, "trash")).catch(() => undefined);
    }
  }

  /** A parked canvas file to its place in `next`; taken by a file that is no canvas's of this workspace, to the next free name (said in `next`). */
  private async settle(id: string, from: string, next: PlacedBoard[]): Promise<void> {
    const c = next.flatMap((b) => b.canvases).find((x) => x.id === id)!;
    if (canvasHead(await this.bridge.head(c.file))?.id === id) return; // (there already)
    const base = c.file.slice(0, -".cvst".length);
    const ours = new Set(next.flatMap((b) => b.canvases.flatMap((x) => (x.id === id ? [] : [x.file.toLowerCase()]))));
    for (let n = 2; ours.has(c.file.toLowerCase()) || (await this.bridge.exists(c.file)); n++) c.file = `${base}-${n}.cvst`;
    await this.moveIfThere(from, c.file);
  }

  private async moveIfThere(from: string, to: string): Promise<void> {
    if (from === to) return;
    try {
      await this.bridge.rename(from, to);
    } catch (e) {
      if (/ENOENT|no such file/i.test((e as Error).message)) return; // not on disk yet: it is written where it belongs
      throw e;
    }
  }

  private async writeDevice(cur: { workspaceId: string; boardId: string; canvasId: string }): Promise<void> {
    const tx = this.db.transaction(["canvasViews", "meta"], "readonly");
    const keys = (await req(tx.objectStore("canvasViews").getAllKeys())) as string[];
    const views = (await req(tx.objectStore("canvasViews").getAll())) as StoredView[];
    const backup = (await req(tx.objectStore("meta").get("backup") as IDBRequest<BackupRecord | undefined>)) ?? null;
    const device = { format: "canvast-device", version: 1, id: this.deviceId, current: { boardId: cur.boardId, canvasId: cur.canvasId }, views: Object.fromEntries(keys.map((k, i) => [k, views[i]])), backup };
    await this.bridge.write(deviceFile(this.deviceId), encode(JSON.stringify(device, null, 1)));
  }
}

/**
 * The same object, with `after[name]` called once each method in it has finished (with its result and arguments). A hook
 * that returns a promise is waited for, and what it resolves to (when not undefined) is the method's result instead.
 * The workspace folder hooks its marks onto the shared storage this way, so no storage logic is written twice.
 */
export function watched<T extends object>(target: T, after: { [K in keyof T]?: T[K] extends (...a: infer A) => Promise<infer R> ? (result: R, ...args: A) => void | Promise<R | void> : never }): T {
  return new Proxy(target, {
    get(t, key, receiver) {
      const value = Reflect.get(t, key, receiver) as unknown;
      const hook = (after as Record<PropertyKey, ((r: unknown, ...a: unknown[]) => void) | undefined>)[key];
      if (typeof value !== "function") return value;
      const bound = (value as (...a: unknown[]) => unknown).bind(t);
      if (!hook) return bound;
      return async (...args: unknown[]) => {
        const result = await bound(...args);
        const replaced = await hook(result, ...args);
        return replaced === undefined ? result : replaced;
      };
    },
  });
}
