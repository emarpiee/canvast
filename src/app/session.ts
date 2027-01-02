import { internal } from "../commands/guard";
import { contentOf } from "../assets/library-match";
import { isGuestPage, readOnlyLine } from "../storage/guest-page";
import { WS_AT } from "../settings/settings";
import type { CardLook } from "../ui/file-views";
import { sha256Hex } from "../assets/sha256";
import { stampNote } from "../notes/note-dates";
import { NO_META, fileInlineTags, fileMeta, sameMeta, withFileMeta } from "../notes/frontmatter";
import type { NoteMeta } from "../notes/frontmatter";
import { makeThumb } from "../assets/thumb";
import { encodeLinkPart, isDataText, WIKI, libraryLink, linkTarget, noteKindOf, noteLinks, relativeLink, relinkNote, wikiTarget, wikiKeyOf } from "../notes/note-file";
import type { PathTarget } from "../notes/note-file";
import { nameBase } from "../storage/workspace-names";
import type { NoteKind } from "../notes/note-file";
import { MAX_FIELD_KEY, MAX_FIELD_VALUE, MAX_NOTE, MAX_TAG_TEXT, folderPath } from "../assets/asset-catalog";
import type { AssetFolder, CatalogEntry, CatalogListing } from "../assets/asset-catalog";
import type { MetaChange } from "../assets/asset-catalog";
import { HOME, deserializeCamera, fitRect, zoomLevel } from "../core/camera";
import { startStep } from "./startup-log";
import { plural } from "../doc/plural";
import { deserializeFrameCamera, fromLocal, levelsBetween } from "../core/frames";
import type { AssetLibrary } from "../assets/asset-library";
import { withGifFrames } from "../assets/asset-library";
import { beginProgress } from "./progress";
import type { MetaSnapshot, PasswordKind } from "../assets/asset-catalog";
import { AssetInUseError, CatalogInputError, normalizeTags } from "../assets/asset-catalog";
import { StyleLibrary } from "../assets/styles";
import { assetOf, deserializeObject, newObjectId, serializeObject } from "../doc/model";
import type { SerializedObject } from "../doc/model";
import { retargeted } from "../storage/workspace-repo";
import type { GcReport } from "../assets/asset-catalog";
import type { CanvasObject, ObjectId, TextObject } from "../doc/model";
import { expressObjectIn } from "../doc/model";
import { unionBounds } from "../doc/edit-ops";
import { changeTagOnCanvas, placeImage, placeImages } from "./actions";
import type { ExportResult, ExportScope, ImportPlan, ImportResult } from "../storage/archive";
import { checkLock, makeLock } from "../assets/hidden-lock";
import { archiveFileName, readArchive, readArchiveChain } from "../storage/archive";
import type { FolderFiles, ProgressFn } from "../storage/archive";
import type { FilesLayout, FilesPlan, FilesZipResult } from "../storage/files-zip";
import type { DocumentStore } from "../doc/document-store";
import type { ViewState } from "./view-state";
import type { EditorState } from "./editor-state";
import { CanvasPersistence } from "../storage/canvas-persistence";
import type { BoardRecord, CanvasRecord, CurrentMeta, ViewGround, WorkspaceRecord } from "../storage/workspace-repo";
import { HierarchyError, RevisionConflictError } from "../storage/workspace-repo";
import type { BackupRecord, BackupStore, CatalogStore, Storage, TagUse, WorkspaceStore } from "../storage/store";
import type { StartupOutcome } from "../storage/migrate-v1";
import { linkTo, linksOf } from "../doc/style-links";
import { WriterLease } from "../storage/writer-lease";

/** Messages between tabs of the same profile (BroadcastChannel "canvast-commits"). */
type TabMessage =
  | { kind: "commit"; canvasId: string; revision: number }
  | { kind: "tree" }
  | { kind: "styles" }
  | { kind: "settings" }
  | { kind: "assets" };

/** Where an asset is used: one row per canvas, named for display. */
export interface AssetPlace {
  boardId: string;
  boardName: string;
  canvasId: string;
  canvasName: string;
  ids: ObjectId[];
}

export type { BackupRecord } from "../storage/store";

declare const __CANVAST_VERSION__: string;

/** Fraction of the viewport that revealed instances fill. */
const REVEAL_FILL = 0.6;
/** Steps of the library's own undo kept. */
const LIBRARY_UNDO = 50;

export interface WorkspaceTree {
  workspace: WorkspaceRecord;
  boards: Array<{ board: BoardRecord; canvases: CanvasRecord[] }>;
}

/**
 * The open workspace: which canvas is active, loading/switching canvases,
 * creating and renaming boards/canvases, and the writer lease. One canvas's
 * objects are in memory at a time (lazy per-canvas loading); each canvas keeps
 * its own camera.
 */
/** A row of a link card: an item, with the folder it is in. */
export interface LinkRow {
  hash: string;
  name: string;
  folder: string;
}
export interface LinkCards {
  from: LinkRow[];
  to: LinkRow[];
  missing: string[];
}

/** The name a newly placed item keeps as its layer's: the file's now. A hidden item's name is never written on a canvas. */
const placedNameOf = (e: { name: string; hidden?: boolean } | undefined): { placedName?: string } => (e && !e.hidden ? { placedName: e.name } : {});

/** What the link cards read: the library, by hash, and the notes that link to anything (see `Session.linkIndexNow`). */
type LinkIndex = { listing: CatalogListing; byHash: Map<string, CatalogEntry>; notes: Array<{ e: CatalogEntry; links: { wiki: string[]; paths: string[] } }>; dirs: Map<string, Promise<string[]>> };

/** The board where points in time of canvases are kept. */
export const POINTS_BOARD = "Points in time";

export class Session {
  current: CurrentMeta | null = null;
  tree: WorkspaceTree | null = null;
  startup: StartupOutcome | null = null;
  readonly persistence: CanvasPersistence;
  readonly lease: WriterLease;
  readonly catalog: CatalogStore | null;
  /** The saved styles (ADR 0120): adjustments, colours, and what comes next. */
  readonly styles: StyleLibrary;
  /** The last garbage-collection result (diagnostics and tests). */
  lastGc: GcReport | null = null;
  private readonly listeners = new Set<() => void>();
  private readonly assetListeners = new Set<(metaOnly: boolean, usageOnly: boolean, saved?: { from: string; to: string }) => void>();
  private switching: Promise<void> | null = null;
  private channel: BroadcastChannel | null = null;
  /** Deleted assets are still retained by roots: collect again when the roots may have shrunk. */
  private gcPending = true;

  /** Boards, canvases and objects (null when storage could not open). */
  readonly repo: WorkspaceStore | null;
  private readonly backups: BackupStore | null;

  constructor(
    readonly storage: Storage | null,
    readonly doc: DocumentStore,
    readonly view: ViewState,
    readonly editor: EditorState,
    readonly assets: AssetLibrary | null = null,
  ) {
    this.repo = storage?.workspace ?? null;
    this.backups = storage?.backups ?? null;
    this.persistence = new CanvasPersistence(this.repo, doc, view);
    this.catalog = storage?.catalog ?? null;
    if (assets) assets.onStored = () => this.dropLinkIndex(); // (an import or a new version tells no one else: the link cards read again)
    this.styles = new StyleLibrary(async (items) => {
      if (!this.repo || this.readOnly) throw new Error("read-only");
      await this.repo.saveStyles(items);
      this.post({ kind: "styles" });
    }, newObjectId);
    this.lease = new WriterLease();
    this.lease.subscribe(() => void this.onLease());
    this.persistence.busy = () => this.editor.preview.kind !== "none";
    this.persistence.onCommitted = (canvasId, revision) => this.committed(canvasId, revision, canvasId === this.current?.canvasId ? this.doc.size : undefined);
    // Read-only tabs follow the writer: reload the canvas when it commits.
    if (typeof BroadcastChannel === "function") {
      try {
        this.channel = new BroadcastChannel("canvast-commits");
        this.channel.onmessage = (e: MessageEvent<TabMessage>) => void this.onTabMessage(e.data);
      } catch {
        // BroadcastChannel unavailable (some file:// configurations): read-only tabs refresh on promotion only.
      }
    }
  }

  private post(m: TabMessage): void {
    this.channel?.postMessage(m);
  }

  private async onTabMessage(m: TabMessage): Promise<void> {
    if (m.kind === "commit") {
      if (this.readOnly && this.current && m.canvasId === this.current.canvasId && m.revision !== this.persistence.revision) {
        await this.load(this.current.canvasId);
      }
      this.emitAssets();
    } else if (m.kind === "styles") {
      this.styles.load(await this.repo?.styles().catch(() => undefined));
    } else if (m.kind === "settings") {
      await this.adoptWorkspaceSettings();
    } else if (m.kind === "tree") {
      await this.refreshTree();
      await this.leaveDeletedCanvas();
      this.emitAssets();
    } else {
      this.emitAssets();
    }
  }

  /** If the open canvas no longer exists (deleted in another tab), open the first one that does. */
  private async leaveDeletedCanvas(): Promise<void> {
    if (!this.tree || !this.current) return;
    const cur = this.current;
    if (this.tree.boards.some((b) => b.canvases.some((c) => c.id === cur.canvasId))) return;
    const first = this.tree.boards.find((b) => b.canvases.length);
    if (!first) return;
    this.current = { workspaceId: cur.workspaceId, boardId: first.board.id, canvasId: first.canvases[0]!.id };
    await this.load(this.current.canvasId);
    this.emit();
  }

  /**
   * Listen for changes to the asset library or its usage (`metaOnly`: only its organization changed, nothing was added, removed or placed;
   * `usageOnly`: only where items are placed changed, a canvas edit).
   */
  /** `saved`: the change was one file saved as its new version (`from` replaced by `to`), nothing else. */
  subscribeAssets(fn: (metaOnly: boolean, usageOnly: boolean, saved?: { from: string; to: string }) => void): () => void {
    this.assetListeners.add(fn);
    return () => this.assetListeners.delete(fn);
  }

  /**
   * Boards or canvases changed in the desktop build's workspace folder outside the app: the tree again, and the open canvas
   * loaded again (its camera kept) when its file was read in.
   */
  async outsideChanged(canvases: readonly string[]): Promise<void> {
    // (styles and settings another device changed come with it)
    this.styles.load(await this.repo?.styles().catch(() => undefined));
    await this.adoptWorkspaceSettings();
    await this.refreshTree();
    await this.leaveDeletedCanvas();
    if (this.current && canvases.includes(this.current.canvasId)) {
      await this.persistence.saveCamera();
      await this.load(this.current.canvasId);
      this.tell("This canvas was changed in the workspace folder and has been loaded again.");
    }
    this.post({ kind: "tree" });
    this.emitAssets();
    this.emit();
  }

  /** The library changed outside the app (files found in the desktop build's workspace folder): every list is drawn again. */
  libraryChanged(): void {
    this.post({ kind: "assets" });
    this.emitAssets();
  }

  private emitAssets(metaOnly = false, usageOnly = false, saved?: { from: string; to: string }): void {
    if (!usageOnly) this.dropLinkIndex(); // (a canvas edit changes no item, name, folder or note)
    for (const fn of this.assetListeners) fn(metaOnly, usageOnly, saved);
  }

  subscribe(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private emit(): void {
    for (const fn of this.listeners) fn();
  }

  get readOnly(): boolean {
    return this.lease.state === "readonly";
  }

  /** Open storage state: migrate or create the workspace, take the lease, load the current canvas. */
  async start(): Promise<void> {
    if (!this.repo) {
      this.persistence.setWritable(true);
      return;
    }
    await this.lease.acquire();
    startStep("writer lease");
    this.persistence.setWritable(!this.readOnly);
    void this.catalog?.healThumbs().catch(() => undefined);
    void this.catalog?.healStubs().catch(() => undefined);
    // Tags stored in an older form are formatted first (ADR 0084), before any canvas is read.
    await this.catalog?.healTags().catch(() => undefined);
    await this.repo.formatStoredTags().catch(() => undefined);
    startStep("tags checked");
    this.editor.readOnly = this.readOnly;
    this.startup = await this.repo.startup();
    startStep("workspace read (and its folder)");
    this.current = this.startup.current;
    this.styles.load(await this.repo.styles().catch(() => undefined));
    await this.adoptWorkspaceSettings();
    await this.refreshTree();
    await this.load(this.current.canvasId);
    startStep("canvas loaded");
    if (!this.readOnly && this.catalog) {
      try {
        // Originals of an import that did not finish are erased before reconcile, which would give them library entries (ADR 0176).
        await this.backups!.sweepImportStaging();
        await this.catalog.reconcile();
        startStep("library checked");
        await this.collectGarbage();
        startStep("unused files collected");
      } catch (e) {
        console.warn("canvast: asset catalog maintenance failed", e);
      }
    }
  }

  /** A canvas was saved, by whichever view works on it: how many objects it holds now. */
  committed(canvasId: string, revision: number, count: number | undefined): void {
    // The canvas lists read the tree: its count follows each save (it was read when the tree was, so it went stale after deletes).
    const rec = this.tree?.boards.flatMap((b) => b.canvases).find((c) => c.id === canvasId);
    if (rec && count !== undefined) Object.assign(rec, { revision, objectCount: count });
    this.post({ kind: "commit", canvasId, revision });
    this.usesRead = null;
    this.emitAssets(false, true); // usage counts changed
    // An undo may have re-created an instance of an asset deleted from the library.
    if (this.gcPending) void this.collectGarbage();
  }

  private usesRead: Promise<Map<string, Map<string, number>>> | null = null;
  /** How many items follow each saved style, and on how many canvases: the one open as it is now, the others as they are stored. */
  async styleUses(): Promise<Map<string, { items: number; canvases: number }>> {
    const open = this.current?.canvasId ?? null, there = new Set(this.tree?.boards.flatMap((b) => b.canvases.map((c) => c.id)) ?? []);
    const stored = await (this.usesRead ??= this.repo?.styleUses(null).catch(() => ((this.usesRead = null), new Map<string, Map<string, number>>())) ?? Promise.resolve(new Map<string, Map<string, number>>()));
    const out = new Map<string, { items: number; canvases: number }>();
    const add = (id: string, n: number): void => { const u = out.get(id) ?? { items: 0, canvases: 0 }; out.set(id, { items: u.items + n, canvases: u.canvases + 1 }); };
    for (const [id, on] of stored) for (const [canvas, n] of on) if (canvas !== open && there.has(canvas)) add(id, n);
    const here = new Map<string, number>();
    for (const o of this.doc.all()) for (const id of new Set(linksOf(o).map((l) => linkTo(l).style))) here.set(id, (here.get(id) ?? 0) + 1);
    for (const [id, n] of here) add(id, n);
    return out;
  }

  /** Run before the main view reads a canvas: who else works on it ends first (canvas/other-canvases.ts). */
  readonly beforeLoad: Array<(canvasId: string) => Promise<void>> = [];
  /** Once no switch to another canvas is under way. */
  async settled(): Promise<void> {
    while (this.switching) await this.switching.catch(() => undefined);
  }

  async refreshTree(): Promise<void> {
    if (!this.repo || !this.current) return;
    this.tree = await this.repo.tree(this.current.workspaceId);
    this.emit();
  }

  private async load(canvasId: string): Promise<void> {
    for (const f of this.beforeLoad) await f(canvasId);
    const loaded = await this.repo!.loadCanvas(canvasId);
    this.editor.select([]);
    this.doc.load(loaded.objects, loaded.space);
    let placed = false;
    if (loaded.camera) {
      try {
        if ("v" in loaded.camera) this.view.setFrameCamera(deserializeFrameCamera(loaded.space, loaded.camera));
        else this.view.setWorldCamera(deserializeCamera(loaded.camera));
        placed = true;
      } catch {
        // invalid saved view: start at home
      }
    }
    if (!placed) this.view.setWorldCamera(HOME);
    this.persistence.attach(canvasId, loaded.canvas.revision, loaded.space, loaded.bookmarks);
    if (loaded.changed) (this.editor.message = loaded.changed), this.editor.changed();
    if (loaded.skipped.length) {
      this.editor.message = `Skipped ${plural(loaded.skipped.length, "damaged item")} on "${loaded.canvas.name}".`;
      console.warn("canvast: skipped while loading", loaded.skipped);
      this.editor.changed();
    }
  }

  /** Switch to another canvas: flush pending saves and the camera first. */
  async openCanvas(canvasId: string): Promise<void> {
    if (!this.repo || !this.current || canvasId === this.current.canvasId) return;
    while (this.switching) await this.switching;
    this.switching = (async () => {
      await this.persistence.flush();
      await this.persistence.saveCamera();
      const canvas = await this.repo!.canvas(canvasId);
      if (!canvas) throw new Error(`canvas ${canvasId} not found`);
      this.current = { workspaceId: this.current!.workspaceId, boardId: canvas.boardId, canvasId };
      await this.load(canvasId);
      if (!this.readOnly) await this.repo!.setCurrent(this.current);
      this.emit();
    })();
    try {
      await this.switching;
    } finally {
      this.switching = null;
    }
    // Loading cleared the undo history, which may have been the last root of a deleted asset.
    if (this.gcPending) await this.collectGarbage();
  }

  /** Hashes the open document can still bring back without storage: its objects and undo/redo states. */
  /** The desktop app: a deleted item's file goes into .trash at once (undo history does not keep it; .trash is the way back). Set by the app. */
  deleteAtOnce: () => boolean = () => false;

  gcRoots(): Set<string> {
    const roots = new Set<string>();
    for (const o of this.deleteAtOnce() ? this.doc.all() : this.doc.retainedObjects()) {
      const a = assetOf(o);
      if (a) roots.add(a);
    }
    return roots;
  }

  /**
   * Erase originals the user deleted from the library once nothing can use
   * them any more (ADR 0007). Only the writer collects; read-only tabs cannot
   * edit, so they hold no roots of their own.
   */
  async collectGarbage(): Promise<GcReport | null> {
    if (!this.catalog || this.readOnly) return null;
    await this.persistence.flush();
    const report = await this.catalog.collect(this.gcRoots());
    this.lastGc = report;
    this.gcPending = report.retained.length > 0;
    for (const h of report.swept) this.assets?.forget(h);
    if (report.swept.length || report.restored.length) {
      this.post({ kind: "assets" });
      this.emitAssets();
    }
    return report;
  }

  /**
   * Delete an asset from the library. Refused while instances use it. The
   * original is erased at once if nothing else needs it, or later when the
   * undo history that could re-create an instance is gone.
   */
  async deleteAsset(hash: string): Promise<{ erased: boolean } | null> {
    if (!this.guardWrite() || !this.catalog || !(await this.mayDelete([hash]))) return null;
    await this.persistence.flush();
    try {
      await this.catalog.markDeleted(hash);
    } catch (e) {
      this.tell(e instanceof AssetInUseError ? `Not deleted: ${e.message}.` : `Could not delete the item: ${(e as Error).message}`);
      return null;
    }
    this.gcPending = true;
    const report = await this.collectGarbage();
    const erased = !!report?.swept.includes(hash);
    this.tell(erased ? (this.storage?.workspaceFolder ? "Deleted from the library. The file went to the workspace's .trash." : "Deleted from the library. The file was erased.") : "Deleted from the library. The file is kept until undo history no longer needs it.");
    this.post({ kind: "assets" });
    this.emitAssets();
    return { erased };
  }

  /**
   * Asked before library items are deleted, whatever deletes them (the Library, a canvas, the Notes view, a command): a reason not to
   * (a note open with words not saved, say), or null. The Notes view closes its tabs of them here.
   */
  readonly beforeDelete = new Set<(hashes: readonly string[]) => Promise<string | null>>();
  private async mayDelete(hashes: readonly string[]): Promise<boolean> {
    for (const fn of this.beforeDelete) {
      const no = await fn(hashes);
      if (!no) continue;
      this.tell(`Not deleted: ${no}`);
      return false;
    }
    return true;
  }

  /**
   * Organize the library (ADR 0011): change an asset's tags, favourite flag or
   * folders, or create, rename and delete folders. Writer only; other tabs
   * refresh. Returns false (with a message) when refused.
   */
  /** The library's tags, description or properties of these items changed ("*": any). */
  onMetaChanged: ((items: ReadonlySet<string>) => unknown) | null = null;

  async organize(op: (c: CatalogStore) => Promise<unknown>, label = "Library change"): Promise<boolean> {
    if (!this.guardWrite() || !this.catalog) return false;
    let before: MetaSnapshot;
    const touched = new Set<string>();
    const moved = new Map<string, { name: string; path: string[] }>();
    try {
      before = await this.catalog.snapshotMeta();
      await op(this.touching(touched, moved));
    } catch (e) {
      this.tell(e instanceof CatalogInputError ? e.message[0]!.toUpperCase() + e.message.slice(1) + "." : `Could not save: ${(e as Error).message}`);
      return false;
    }
    this.libUndo.push({ label, snap: before });
    if (this.libUndo.length > LIBRARY_UNDO) this.libUndo.shift();
    this.libRedo = [];
    this.post({ kind: "assets" });
    this.emitAssets(true);
    this.onMetaChanged?.(touched);
    void this.writeNoteProps(touched).then(() => (moved.size ? this.relink(moved) : undefined));
    return true;
  }

  /** The catalog as an organizing step sees it, noting the items it changes ("*": any, a tag renamed or deleted everywhere). */
  private touching(seen: Set<string>, moved: Map<string, { name: string; path: string[] }>): CatalogStore {
    const c = this.catalog!;
    // (an item renamed or put in another folder: its name and place before, so the links to it in notes can follow it)
    const before = async (hashes: readonly string[]): Promise<void> => {
      const folders = (await c.list()).folders;
      for (const h of hashes) {
        const e = moved.has(h) ? null : await c.entry(h);
        if (e) moved.set(h, { name: e.name, path: await this.itemPath(e, folders) });
      }
    };
    const moves = (ch: MetaChange): boolean => !!(ch.addFolders?.length || ch.removeFolders?.length || ch.clearFolder);
    // (a folder renamed, moved or deleted: every item in it, and in the folders under it, has a new place)
    const inFolder = async (id: string): Promise<void> => {
      const { folders, entries } = await c.list();
      const under = new Set([id]);
      for (let grew = true; grew; ) {
        grew = false;
        for (const f of folders) if (f.parentId !== null && under.has(f.parentId) && !under.has(f.id)) under.add(f.id), (grew = true);
      }
      await before(entries.filter((e) => e.folderIds?.some((f) => under.has(f))).map((e) => e.hash));
    };
    return new Proxy(c, {
      get(target, key, recv) {
        const v = Reflect.get(target, key, recv) as unknown;
        if (typeof v !== "function") return v;
        if (key === "updateMeta") return async (h: string, ch: MetaChange) => (seen.add(h), moves(ch) && (await before([h])), c.updateMeta(h, ch));
        if (key === "updateMetaEach")
          return async (chs: ReadonlyArray<{ hash: string; change: MetaChange }>) => {
            chs.forEach((x) => seen.add(x.hash));
            await before(chs.filter((x) => moves(x.change)).map((x) => x.hash));
            return c.updateMetaEach(chs);
          };
        if (key === "renameAssets") return async (chs: ReadonlyArray<{ hash: string; name: string }>) => (await before(chs.map((x) => x.hash)), c.renameAssets(chs));
        if (key === "renameFolder" || key === "moveFolder" || key === "deleteFolder") return async (id: string, ...rest: unknown[]) => (await inFolder(id), (v as (...a: unknown[]) => unknown).call(target, id, ...rest));
        if (key === "renameTag" || key === "deleteTag" || key === "restoreMeta") seen.add("*");
        return (v as (...a: unknown[]) => unknown).bind(target);
      },
    });
  }

  /**
   * (Settings > Notes: Write note properties.) Notes whose item's tags, note or fields changed in the library get them written into their file (a markdown note's YAML, a rich
   * text note's `<meta>`), as a new version saved like an edit: the file and the library say the same. `*`: every note checks.
   */
  /** Whether the library's tags, note and fields are written into note files (Settings > Notes). */
  writeNoteFiles: () => boolean = () => true;

  private async writeNoteProps(hashes: ReadonlySet<string>): Promise<void> {
    if (!this.catalog || !hashes.size || !this.writeNoteFiles()) return;
    const all = hashes.has("*") ? ((await this.catalog.list().catch(() => null))?.entries ?? []).filter((e) => noteKindOf(e.name)).map((e) => e.hash) : [...hashes];
    for (const hash of all) {
      try {
        const e = await this.catalog.entry(hash);
        const kind = e ? noteKindOf(e.name) : null;
        if (!e || !kind || kind === "txt") continue;
        const rec = await this.assets?.record(hash);
        if (!rec) continue;
        const text = await rec.blob.text();
        const item: NoteMeta = { tags: e.tags ?? [], note: e.note ?? "", fields: e.fields ?? [] };
        if (sameMeta(fileMeta(kind, text) ?? NO_META, item)) continue;
        const written = withFileMeta(kind, text, item);
        if (written !== text) {
          this.ownWrites++;
          await internal("a note's file follows the library (Settings > Notes, links)", () => this.saveVersion(hash, new File([stampNote(kind, written, e.importedAt, Date.now())], e.name, { type: rec.type }))).finally(() => void this.ownWrites--);
        }
      } catch (err) {
        console.warn(`canvast: the properties of a note could not be written into its file: ${(err as Error).message}`);
      }
    }
  }

  /**
   * A note file's properties become its item's tags, note and fields (the file wins). Run when a note comes in (an import, a new
   * version saved here or elsewhere). A note without properties leaves its item as it is (its tags go into the file at their next change).
   */
  async adoptNoteProps(hash: string, was?: string): Promise<void> {
    const e = await this.catalog?.entry(hash).catch(() => undefined);
    const kind = e ? noteKindOf(e.name) : null;
    if (!e || !kind || kind === "txt" || !this.catalog) return;
    const text = await (await this.assets?.record(hash).catch(() => undefined))?.blob.text();
    const found = text === undefined ? null : fileMeta(kind, text);
    // What the version before said (a new version saved elsewhere): a tag or field it had that the new one has not was taken out of the
    // file, so it leaves the library too, though the library's own (never in the file) stay (B93).
    const before = was && found ? (this.noteFileMeta.get(was) ?? (await (await this.assets?.record(was).catch(() => undefined))?.blob.text().then((t) => fileMeta(kind, t), () => null)) ?? null) : null;
    if (found) this.keepNoteFileMeta(hash, found);
    const lower = (xs: readonly string[]): Set<string> => new Set(xs.map((x) => x.toLowerCase()));
    const outTags = before && found ? lower(before.tags.filter((t) => !lower(found.tags).has(t.toLowerCase()))) : new Set<string>();
    const outKeys = before && found ? new Set(before.fields.filter((f) => !found.fields.some((x) => x.key === f.key)).map((f) => f.key)) : new Set<string>();
    // No YAML: only its #tags are added (the tags it has in the library stay; they go into the file at their next change).
    const inline = text === undefined ? [] : fileInlineTags(kind, text);
    const missing = inline.filter((t) => !(e.tags ?? []).some((x) => x.toLowerCase() === t.toLowerCase()));
    // (not writing them into files: what the library has that the file does not say stays, or a save would take it away)
    const kept = found && !this.writeNoteFiles() ? { tags: [...new Set([...(e.tags ?? []).filter((t) => !outTags.has(t.toLowerCase())), ...found.tags])], note: found.note || (e.note ?? ""), fields: [...(e.fields ?? []).filter((f) => !found.fields.some((x) => x.key === f.key) && !outKeys.has(f.key)), ...found.fields] } : found;
    const meta = kept ?? (missing.length ? { tags: [...(e.tags ?? []), ...missing], note: e.note ?? "", fields: e.fields ?? [] } : null);
    // (a note's YAML has real lists: an item stored before lists were kept whole takes them)
    const listsNew = kind === "md" && JSON.stringify(meta?.fields) !== JSON.stringify(e.fields ?? []);
    if (!meta || (!listsNew && sameMeta(meta, { tags: e.tags ?? [], note: e.note ?? "", fields: e.fields ?? [] }))) return;
    const clip = (s: string, n: number): string => s.slice(0, n);
    const want = meta.tags.map((t) => clip(t, MAX_TAG_TEXT));
    try {
      await this.catalog.updateMeta(hash, {
        removeTags: (e.tags ?? []).filter((t) => !want.some((w) => w.toLowerCase() === t.toLowerCase())),
        addTags: want,
        note: clip(meta.note, MAX_NOTE),
        fields: meta.fields.filter((f) => f.key.trim()).map((f) => ({ key: clip(f.key, MAX_FIELD_KEY), value: clip(f.value, MAX_FIELD_VALUE), ...(f.items && f.value.length <= MAX_FIELD_VALUE ? { items: f.items } : {}) })),
      });
    } catch (err) {
      this.tell(`The properties of “${e.name}” could not be read into the library: ${(err as Error).message}`);
      return;
    }
    this.post({ kind: "assets" });
    this.emitAssets(true);
  }

  /** Where an item is in the library, as folders and a file name: its file's path in the workspace folder when it has one, else its library folder and name. */
  async itemPath(e: Pick<CatalogEntry, "hash" | "name" | "folderIds">, folders: readonly AssetFolder[]): Promise<string[]> {
    const file = await this.storage?.originals.fileOf(e.hash).catch(() => null);
    if (file) return file.replace(/^library\//, "").split("/");
    const folder = e.folderIds?.[0];
    return [...(folder ? folderPath(folders, folder) : []), e.name || e.hash];
  }

  /**
   * The tags and fields each note version's file says (by its hash), as last read: a new version saved outside the app is compared with
   * it, to know what was taken out of the file (the old version's file is gone by then). At most a few thousand, the oldest let go.
   */
  private readonly noteFileMeta = new Map<string, { tags: string[]; fields: Array<{ key: string; value: string }>; note: string }>();
  private keepNoteFileMeta(hash: string, meta: { tags: string[]; fields: Array<{ key: string; value: string }>; note: string }): void {
    this.noteFileMeta.delete(hash);
    this.noteFileMeta.set(hash, { tags: [...meta.tags], fields: meta.fields.map((f) => ({ key: f.key, value: f.value })), note: meta.note });
    if (this.noteFileMeta.size > 20_000) this.noteFileMeta.delete(this.noteFileMeta.keys().next().value!);
  }

  /** What each note (by its hash: a version's words never change) links to, as written. */
  private readonly noteLinkCache = new Map<string, { wiki: string[]; paths: string[] }>();
  private async linksOf(e: CatalogEntry, kind: NoteKind): Promise<{ wiki: string[]; paths: string[] }> {
    let l = this.noteLinkCache.get(e.hash);
    if (!l) {
      const text = await (await this.assets?.record(e.hash).catch(() => undefined))?.blob.text();
      l = text === undefined ? { wiki: [], paths: [] } : noteLinks(kind, text);
      this.noteLinkCache.set(e.hash, l);
    }
    return l;
  }
  /**
   * A note's words read elsewhere (the Notes view reads every note once as the app opens): what it links to is kept from them, so the
   * links' index does not read every note again from the disk (B86).
   */
  noteWordsRead(hash: string, name: string, text: string): void {
    const kind = noteKindOf(name);
    if (!kind || kind === "txt") return;
    if (!this.noteFileMeta.has(hash)) {
      const meta = fileMeta(kind, text);
      if (meta) this.keepNoteFileMeta(hash, meta);
    }
    if (this.noteLinkCache.has(hash)) return;
    this.noteLinkCache.set(hash, noteLinks(kind, text));
  }
  /** The name a `[[link]]` names an item by: a markdown note without `.md`, any other file by its whole name (lower case). */
  private static wikiKey = wikiKeyOf;

  /**
   * The library as the link cards read it, and the notes that link to anything, with their links: made at the first ask after a change
   * of the library and kept until the next one, so opening an item (and its details' Linked from and Links) never reads the whole
   * library and every note again.
   */
  private linkIndex: Promise<LinkIndex | null> | null = null;
  private linkGen = 0;
  private dropLinkIndex(): void {
    this.linkGen++;
    this.linkIndex = null;
  }
  private linkIndexNow(): Promise<LinkIndex | null> {
    if (this.linkIndex) return this.linkIndex;
    const gen = this.linkGen;
    const made = (async (): Promise<LinkIndex | null> => {
      const listing = await this.catalog?.list().catch(() => null);
      if (!listing) return null;
      const notes: LinkIndex["notes"] = [];
      const candidates = listing.entries.filter((e) => e.present && noteKindOf(e.name) && noteKindOf(e.name) !== "txt");
      // (each note's words read once per version, a few at a time)
      for (let i = 0; i < candidates.length; i += 32) {
        const part = candidates.slice(i, i + 32);
        const links = await Promise.all(part.map((e) => this.linksOf(e, noteKindOf(e.name)!)));
        part.forEach((e, j) => (links[j]!.wiki.length || links[j]!.paths.length) && notes.push({ e, links: links[j]! }));
      }
      return { listing, byHash: new Map(listing.entries.map((e) => [e.hash, e])), notes, dirs: new Map() };
    })();
    this.linkIndex = made;
    // (made while the library changed: used for this ask, not kept)
    void made.then((x) => void ((gen !== this.linkGen || !x) && this.linkIndex === made && (this.linkIndex = null)));
    return made;
  }
  /** A note's folder path (its links are read from it), kept with the index. */
  private dirOf(index: LinkIndex, e: CatalogEntry): Promise<string[]> {
    let d = index.dirs.get(e.hash);
    if (!d) index.dirs.set(e.hash, (d = this.itemPath(e, index.listing.folders).then((p) => p.slice(0, -1))));
    return d;
  }

  /** The notes that link to an item (`[[its name]]`, a path to it, `canvast:<its hash>`). Hidden notes only when `hidden`. */
  async backlinks(hash: string, hidden = false): Promise<CatalogEntry[]> {
    const index = await this.linkIndexNow();
    const target = index?.byHash.get(hash);
    if (!index || !target) return [];
    const listing = index.listing;
    const where = (await this.itemPath(target, listing.folders)).join("/");
    const key = Session.wikiKey(target.name);
    const out: CatalogEntry[] = [];
    for (const { e, links } of index.notes) {
      if (e.hash === hash || (!hidden && e.hidden)) continue;
      const dir = links.paths.length ? await this.dirOf(index, e) : [];
      const hit =
        links.wiki.some((w) => wikiTarget(w).name === key || w.toLowerCase() === target.name.toLowerCase()) ||
        links.paths.some((p) => {
          const t = linkTarget(p, dir);
          return !!t && ("hash" in t ? t.hash === hash : t.path.join("/") === where || t.root?.join("/") === where);
        });
      if (hit) out.push(e);
    }
    return out;
  }

  /** The two link cards of an item: the notes that link to it, and what it links to (notes, pictures, any file), with links that find nothing. */
  async linkCards(hash: string, hidden = false): Promise<LinkCards> {
    const index = await this.linkIndexNow();
    if (!index) throw new Error("the library could not be read"); // (the viewer tries again in a moment)
    const listing = index.listing;
    const self = index.byHash.get(hash);
    if (!self) return { from: [], to: [], missing: [] };
    const row = async (x: CatalogEntry): Promise<LinkRow> => ({ hash: x.hash, name: x.name, folder: (await this.itemPath(x, listing.folders)).slice(0, -1).join("/") });
    const to = new Map<string, CatalogEntry>();
    const missing = new Set<string>();
    const kind = noteKindOf(self.name);
    if (kind && kind !== "txt") {
      const links = await this.linksOf(self, kind);
      const dir = (await this.itemPath(self, listing.folders)).slice(0, -1);
      // (a hidden item, out of hidden mode, is neither listed nor called missing: the card says nothing of it)
      const found = (x: CatalogEntry | undefined): void => void (x && x.hash !== hash && (hidden || !x.hidden) && to.set(x.hash, x));
      for (const w of links.wiki) {
        if (/^canvas:/i.test(w)) continue;
        const t = wikiTarget(w);
        const named = listing.entries.filter((x) => x.name.toLowerCase() === t.name || wikiKeyOf(x.name) === t.name);
        if (!named.length) missing.add(w);
        else if (named.length < 2 || !t.dirs.length) found(named[0]);
        else {
          let at = named[0];
          for (const x of named) {
            const dirs = (await this.itemPath(x, listing.folders)).slice(0, -1).map((d) => d.toLowerCase());
            if (t.dirs.every((d, i) => dirs[dirs.length - t.dirs.length + i] === d)) {
              at = x;
              break;
            }
          }
          found(at);
        }
      }
      for (const p of links.paths) {
        const t = linkTarget(p, dir);
        if (!t) continue;
        if ("hash" in t) {
          const x = index.byHash.get(t.hash);
          if (x) found(x);
          else missing.add(p);
          continue;
        }
        const name = t.path[t.path.length - 1]!.toLowerCase();
        let at: CatalogEntry | undefined;
        for (const x of listing.entries) {
          if (x.name.toLowerCase() !== name) continue;
          const where = (await this.itemPath(x, listing.folders)).join("/");
          if (where === t.path.join("/") || where === t.root?.join("/")) {
            at = x;
            break;
          }
        }
        if (at) found(at);
        else missing.add(t.path[t.path.length - 1]!);
      }
    }
    return { from: await Promise.all((await this.backlinks(hash, hidden)).map(row)), to: await Promise.all([...to.values()].map(row)), missing: [...missing] };
  }

  /**
   * Items were renamed or put in other folders: the notes' links to them follow (`[[old name]]` when that name was theirs alone, a path
   * to their old place), and a note that moved has its own paths written from its new place. Each changed note is saved as a new version.
   */
  private relinking: Promise<void> = Promise.resolve();
  private relink(moved: ReadonlyMap<string, { name: string; path: string[] }>): Promise<void> {
    // (one after another: two at once each read a note before the other saved it, and the second saved over the first one's links)
    const run = this.relinking.then(() => this.relinkNow(moved));
    this.relinking = run.catch(() => undefined);
    return run;
  }
  private async relinkNow(moved: ReadonlyMap<string, { name: string; path: string[] }>): Promise<void> {
    await this.storage?.flush().catch(() => undefined); // (the desktop app's files in their new places first)
    const listing = await this.catalog?.list().catch(() => null);
    if (!listing) return;
    const now = new Map(listing.entries.map((e) => [e.hash, e]));
    const pathNow = new Map<string, string[]>();
    for (const h of moved.keys()) if (now.has(h)) pathNow.set(h, await this.itemPath(now.get(h)!, listing.folders));
    for (const e of listing.entries) {
      const kind = noteKindOf(e.name);
      if (!kind || kind === "txt" || !e.present) continue;
      const links = await this.linksOf(e, kind);
      if (!links.wiki.length && !links.paths.length) continue;
      const rec = await this.assets?.record(e.hash).catch(() => undefined);
      if (!rec) continue;
      const text = await rec.blob.text();
      const dirNow = (pathNow.get(e.hash) ?? (await this.itemPath(e, listing.folders))).slice(0, -1);
      const dirThen = moved.get(e.hash)?.path.slice(0, -1) ?? dirNow;
      let out = text;
      for (const [h, then] of moved) {
        const cur = now.get(h);
        const to = pathNow.get(h);
        if (!cur || !to || (then.name === cur.name && then.path.join("/") === to.join("/"))) continue; // (not moved after all: its links are left as written)
        const oldKey = Session.wikiKey(then.name);
        const alone = !listing.entries.some((x) => x.hash !== h && Session.wikiKey(x.name) === oldKey);
        const named = then.name !== cur.name && alone;
        out = relinkNote(kind, out, { oldWiki: named ? oldKey : null, newWiki: noteKindOf(cur.name) === "md" ? cur.name.replace(/\.(md|markdown)$/i, "") : cur.name, oldPath: relativeLink(dirThen, then.path), newPath: libraryLink(to) });
        out = relinkNote(kind, out, { oldWiki: null, newWiki: "", oldPath: libraryLink(then.path), newPath: libraryLink(to) }); // (as a note writes a link now)
        out = relinkNote(kind, out, { oldWiki: null, newWiki: "", oldPath: `library/${libraryLink(then.path)}`, newPath: `library/${libraryLink(to)}` }); // (written from a vault one folder up)
      }
      // (a note that moved: its paths to items that stayed are written from its new folder)
      if (dirThen.join("/") !== dirNow.join("/")) {
        for (const p of links.paths) {
          const t = linkTarget(p, dirThen);
          if (!t || "hash" in t) continue;
          const stayed = await this.itemAtPath(t, listing.entries, listing.folders);
          if (stayed && !moved.has(stayed.hash)) out = relinkNote(kind, out, { oldWiki: null, newWiki: "", oldPath: p, newPath: libraryLink(await this.itemPath(stayed, listing.folders)) });
        }
      }
      if (out !== text) {
        this.ownWrites++;
        await internal("a note's file follows the library (Settings > Notes, links)", () => this.saveVersion(e.hash, new File([out], e.name, { type: rec.type }))).finally(() => void this.ownWrites--);
      }
    }
  }

  /**
   * Repair note links: a path in a note that finds no item (its file was renamed or moved while its links did not follow, by an older
   * version or by another app) is written again to the item it most likely meant: the one of that name, spelled as a disk writes it or not
   * (`My Cat.png`, `my_cat.png`), the one whose folders are most like the link's when there are several. A link with no such item, or two
   * equally likely, is left as it is. Each changed note is saved as a new version. Hidden notes only in hidden mode.
   */
  async repairNoteLinks(hidden = false): Promise<{ notes: number; links: number; left: number } | null> {
    if (!this.guardWrite()) return null;
    const run = this.relinking.then(async () => {
      await this.storage?.flush().catch(() => undefined);
      const listing = await this.catalog?.list().catch(() => null);
      if (!listing) return null;
      const key = (n: string): string => n.toLowerCase().replace(/[^\p{L}\p{N}.]+/gu, "");
      const where = new Map<string, string[]>();
      const byKey = new Map<string, CatalogEntry[]>();
      for (const e of listing.entries) {
        if (!e.present || (!hidden && e.hidden)) continue;
        const k = key(e.name);
        byKey.set(k, [...(byKey.get(k) ?? []), e]);
      }
      const pathOf = async (e: CatalogEntry): Promise<string[]> => where.get(e.hash) ?? (where.set(e.hash, await this.itemPath(e, listing.folders)), where.get(e.hash)!);
      const out = { notes: 0, links: 0, left: 0 };
      for (const e of listing.entries) {
        const kind = noteKindOf(e.name);
        if (!kind || kind === "txt" || !e.present || (!hidden && e.hidden)) continue;
        const links = await this.linksOf(e, kind);
        if (!links.paths.length && !links.wiki.length) continue;
        const dir = (await pathOf(e)).slice(0, -1);
        const rec = await this.assets?.record(e.hash).catch(() => undefined);
        if (!rec) continue;
        const text = await rec.blob.text();
        let next = text;
        // `[[Hard Edges.png]]` (a markdown note) or a rich note's link to it, naming an item renamed since (`hard_edges.png`): its new name
        const wikiOf = (p: string): string | null => {
          if (!p.startsWith(WIKI)) return null;
          try {
            return decodeURIComponent(p.slice(WIKI.length));
          } catch {
            return p.slice(WIKI.length);
          }
        };
        const named = (w: string): boolean => {
          const t = wikiTarget(w);
          return listing.entries.some((x) => x.present && (x.name.toLowerCase() === t.name || Session.wikiKey(x.name) === t.name));
        };
        for (const w of new Set([...links.wiki, ...links.paths.flatMap((p) => { const x = wikiOf(p); return x === null ? [] : [x]; })])) {
          if (/^canvas:/i.test(w) || named(w)) continue;
          const parts = w.split("#")[0]!.split("/").filter(Boolean);
          const last = parts[parts.length - 1] ?? "";
          const cands = [...(byKey.get(key(last)) ?? []), ...(/\.[a-z0-9]+$/i.test(last) ? [] : byKey.get(key(`${last}.md`)) ?? [])];
          const want = parts.slice(0, -1).map(key);
          const scored = await Promise.all(cands.map(async (x) => {
            const have = (await pathOf(x)).slice(0, -1).map(key);
            let n = 0;
            while (n < want.length && n < have.length && want[want.length - 1 - n] === have[have.length - 1 - n]) n++;
            return { x, s: n };
          }));
          scored.sort((a, b) => b.s - a.s);
          const best = scored[0];
          if (!best || (scored[1] && scored[1].s === best.s)) {
            out.left++;
            continue;
          }
          const newWiki = noteKindOf(best.x.name) === "md" ? best.x.name.replace(/\.(md|markdown)$/i, "") : best.x.name;
          let fixed = kind === "md" ? relinkNote(kind, next, { oldWiki: wikiTarget(w).name, newWiki, oldPath: "", newPath: "" }) : next;
          // (a rich note keeps the link as an address: the old name's, written again with the new one)
          fixed = fixed.split(`${WIKI}${encodeLinkPart(w)}`).join(`${WIKI}${encodeLinkPart(newWiki)}`);
          if (fixed !== next) out.links++;
          next = fixed;
        }
        for (const p of new Set(links.paths)) {
          if (p.startsWith(WIKI)) continue;
          const t = linkTarget(p, dir);
          if (!t || "hash" in t) continue;
          if (await this.storage?.originals.hashAt(`library/${t.path.join("/")}`).catch(() => null)) continue;
          if (t.root && (await this.storage?.originals.hashAt(`library/${t.root.join("/")}`).catch(() => null))) continue;
          const named = byKey.get(key(t.path[t.path.length - 1]!)) ?? [];
          // (without files: an item is found by its name and folders, as the note shows it)
          let exact = false;
          for (const x of named) {
            const at = (await pathOf(x)).join("/");
            if (at === t.path.join("/") || at === t.root?.join("/")) exact = true;
          }
          if (exact) continue;
          // the most folders in common with the link (as a disk spells them), from the end; two as likely: left alone
          const dirsOf = (parts: readonly string[]): string[] => parts.slice(0, -1).map(key);
          const want = dirsOf(t.root ?? t.path);
          const score = async (x: CatalogEntry): Promise<number> => {
            const have = dirsOf(await pathOf(x));
            let n = 0;
            while (n < want.length && n < have.length && want[want.length - 1 - n] === have[have.length - 1 - n]) n++;
            return n * 2 + (want.length === have.length ? 1 : 0);
          };
          const scored = await Promise.all(named.map(async (x) => ({ x, s: await score(x) })));
          scored.sort((a, b) => b.s - a.s);
          const best = scored[0];
          if (!best || (scored[1] && scored[1].s === best.s)) {
            out.left++;
            continue;
          }
          const fixed = relinkNote(kind, next, { oldWiki: null, newWiki: "", oldPath: p, newPath: libraryLink(await pathOf(best.x)) });
          if (fixed !== next) out.links++;
          next = fixed;
        }
        if (next !== text) {
          out.notes++;
          this.ownWrites++;
          await internal("a note's file follows the library (Settings > Notes, links)", () => this.saveVersion(e.hash, new File([next], e.name, { type: rec.type }))).finally(() => void this.ownWrites--);
        }
      }
      return out;
    });
    this.relinking = run.then(() => undefined, () => undefined);
    return run;
  }

  private outsideMoves = new Map<string, { name: string; path: string[] }>();
  private outsideTimer = 0;
  /** A file renamed or moved outside the app (found now, or at start-up for what happened while it was closed): the links to it in notes follow, as for a change in the library. */
  movedOutside(m: { hash: string; name: string; path: string }): void {
    if (!this.outsideMoves.has(m.hash)) this.outsideMoves.set(m.hash, { name: m.name, path: m.path.replace(/^library\//, "").split("/") });
    clearTimeout(this.outsideTimer);
    this.outsideTimer = window.setTimeout(() => this.followOutsideMoves(), 300);
  }
  private followOutsideMoves(): void {
    if (!this.catalog || this.readOnly) return void (this.outsideTimer = window.setTimeout(() => this.followOutsideMoves(), 1000)); // (the app is still opening)
    const moved = new Map(this.outsideMoves);
    this.outsideMoves.clear();
    void this.relink(moved).then(() => {
      this.post({ kind: "assets" });
      this.emitAssets();
    });
  }

  /** The item a link in a note points at (a path from the note's folder, `canvast:<hash>`, a `[[name]]`), or null. */
  async linkedItem(noteHash: string, link: string): Promise<CatalogEntry | null> {
    const listing = await this.catalog?.list().catch(() => null);
    const note = listing?.entries.find((e) => e.hash === noteHash);
    if (!listing || !note) return null;
    if (link.startsWith(WIKI)) {
      const t = wikiTarget(decodeURIComponent(link.slice(WIKI.length)));
      return listing.entries.find((e) => e.name.toLowerCase() === t.name || Session.wikiKey(e.name) === t.name) ?? null;
    }
    const t = linkTarget(link, (await this.itemPath(note, listing.folders)).slice(0, -1));
    if (!t) return null;
    if ("hash" in t) return listing.entries.find((e) => e.hash === t.hash) ?? null;
    return this.itemAtPath(t, listing.entries, listing.folders);
  }

  /**
   * The item among `entries` a path in a note points at. A file's name on disk is not always the item's (`my cat.png` is `my_cat.png`, the
   * second `image.png` is `image-2.png`), so the file at the path comes first, read from the note's folder, then from the root of the library
   * (a copy of an item's file is that item). Then the item's own name and folders (a build without files), and last the one item of that name
   * anywhere (moved since), which a link written elsewhere with only the file's name also finds.
   */
  /** The item a path names by its file's place in the workspace folder (the desktop app), without reading the library; null when none. */
  async hashAtPath(t: PathTarget): Promise<string | null> {
    for (const way of this.pathWays(t)) {
      const hash = await this.storage?.originals.hashAt(`library/${way.join("/")}`).catch(() => null);
      if (hash) return hash;
    }
    return null;
  }
  private pathWays(t: PathTarget): string[][] {
    return [t.path, ...(t.root && t.root.join("/") !== t.path.join("/") ? [t.root] : [])];
  }

  async itemAtPath<E extends Pick<CatalogEntry, "hash" | "name" | "folderIds">>(t: PathTarget, entries: readonly E[], folders: readonly AssetFolder[]): Promise<E | null> {
    const ways = this.pathWays(t);
    for (const way of ways) {
      const hash = await this.storage?.originals.hashAt(`library/${way.join("/")}`).catch(() => null);
      const found = hash ? entries.find((e) => e.hash === hash) : undefined;
      if (found) return found;
    }
    const last = t.path[t.path.length - 1]!;
    const named = entries.filter((e) => e.name === last);
    for (const way of ways) for (const e of named) if ((await this.itemPath(e, folders)).join("/") === way.join("/")) return e;
    if (named.length) return named.length === 1 ? named[0]! : null;
    // (the file's name as the disk writes it: `my_cat.png` for the item `my cat.png`)
    const ext = (n: string): string => /\.[^.]+$/.exec(n)?.[0].toLowerCase() ?? "";
    const safe = (n: string): string => `${nameBase(n)}${ext(n)}`;
    const onDisk = entries.filter((e) => safe(e.name) === safe(last));
    return onDisk.length === 1 ? onDisk[0]! : null;
  }

  /** Told when an item gets a new version (a note saved, a file changed outside the app): its old hash and its new one. */
  /** The app itself is writing a note's links or properties: a version from this is no change made elsewhere. */
  private ownWrites = 0;
  private readonly versionFns = new Set<(from: string, to: string, own: boolean) => void>();
  onVersion(fn: (from: string, to: string, own: boolean) => void): void {
    this.versionFns.add(fn);
  }

  /** The library's own undo (tags, favourites, folders, names): a snapshot before each change, put back by Ctrl+Z in the Library. */
  private libUndo: Array<{ label: string; snap: MetaSnapshot }> = [];
  private libRedo: Array<{ label: string; snap: MetaSnapshot }> = [];

  /** Undo (or redo) the last change to the library's organization; the label of what was undone, or null when there is nothing to. */
  async undoLibrary(redo = false): Promise<string | null> {
    if (!this.guardWrite() || !this.catalog) return null;
    const from = redo ? this.libRedo : this.libUndo;
    const step = from.pop();
    if (!step) return null;
    try {
      const now = await this.catalog.snapshotMeta();
      await this.catalog.restoreMeta(step.snap);
      (redo ? this.libUndo : this.libRedo).push({ label: step.label, snap: now });
      void this.writeNoteProps(new Set(["*"]));
    } catch (e) {
      this.tell(`Could not ${redo ? "redo" : "undo"}: ${(e as Error).message}`);
      return null;
    }
    this.post({ kind: "assets" });
    this.emitAssets(true);
    this.onMetaChanged?.(new Set(["*"]));
    return step.label;
  }

  /** Every canvas where an asset is placed, with board and canvas names. */
  async assetPlaces(hash: string): Promise<AssetPlace[]> {
    if (!this.catalog || !this.tree) return [];
    await this.persistence.flush();
    const locs = await this.catalog.locations(hash);
    const places: AssetPlace[] = [];
    for (const { board, canvases } of this.tree.boards) {
      for (const c of canvases) {
        const loc = locs.find((l) => l.canvasId === c.id);
        if (loc) places.push({ boardId: board.id, boardName: board.name, canvasId: c.id, canvasName: c.name, ids: loc.ids });
      }
    }
    return places;
  }

  /**
   * Open a canvas, select the given instances and frame them exactly, at
   * whatever depth they were placed.
   */
  async reveal(canvasId: string, ids: readonly ObjectId[]): Promise<void> {
    await this.openCanvas(canvasId);
    const objects = ids.map((id) => this.doc.get(id)).filter((o) => o !== undefined);
    if (objects.length) {
      // Frame them in the first object's frame: the others are re-expressed there exactly.
      const f = objects[0]!.frame ?? this.doc.space.world;
      const bounds = unionBounds(objects.map((o) => expressObjectIn(o, f)))!;
      const fallback = zoomLevel(this.view.camera) + levelsBetween(f, this.view.frame);
      this.view.setFrameCamera(fromLocal(f, fitRect(bounds.min, bounds.max, this.view.viewport, REVEAL_FILL, fallback)));
    }
    this.editor.select(objects.map((o) => o.id));
  }

  /**
   * Every in-canvas tag in the workspace (ADR 0062), read from the objects' "tags" index: the tag as first spelled, how many objects
   * carry it, which canvases, and which library assets those objects are instances of.
   */
  async canvasTagIndex(): Promise<Map<string, TagUse>> {
    if (!this.repo) return new Map();
    await this.persistence.flush();
    return this.repo.tagIndex();
  }

  /**
   * Rename (`to` is a name) or delete (`to` is null) an in-canvas tag on every canvas of the workspace (ADR 0070). The open canvas goes
   * through its document, so one undo brings it back; the other canvases are rewritten in storage. Renaming onto an existing tag merges.
   * Returns how many items changed (0 when refused).
   */
  async changeCanvasTag(from: string, to: string | null): Promise<number> {
    if (!this.guardWrite() || !this.repo) return 0;
    let target: string | null = null;
    if (to !== null) {
      try {
        target = normalizeTags([to])[0] ?? null;
      } catch (e) {
        this.tell(e instanceof CatalogInputError ? e.message[0]!.toUpperCase() + e.message.slice(1) + "." : "That is not a valid tag.");
        return 0;
      }
      if (!target) {
        this.tell("Type a name for the tag.");
        return 0;
      }
    }
    const key = from.replace(/^#+/, "").trim().toLowerCase();
    await this.persistence.flush();
    let n = changeTagOnCanvas(this.doc, this.editor, key, target);
    await this.persistence.flush();
    try {
      const other = await this.repo.changeObjectTag(key, target, this.current?.canvasId ?? null);
      n += other.objects;
      for (const id of other.canvases) this.post({ kind: "commit", canvasId: id, revision: -1 });
    } catch (e) {
      this.tell(`Could not change the tag on other canvases: ${(e as Error).message}`);
    }
    this.emitAssets();
    return n;
  }

  /** The in-canvas tags carried by instances of one library asset, anywhere in the workspace. */
  async canvasTagsOfAsset(hash: string): Promise<Array<{ tag: string; canvases: string[] }>> {
    if (!this.repo) return [];
    await this.persistence.flush();
    const rows = await this.repo.tagsOfAssetInstances(hash);
    // Each tag with the canvases it was put on this picture on (so the person can tell which canvas a tag comes from).
    const seen = new Map<string, { tag: string; canvases: Set<string> }>();
    for (const row of rows) for (const t of row.tags) {
      const e = seen.get(t.toLowerCase()) ?? { tag: t, canvases: new Set<string>() };
      e.canvases.add(row.canvasId);
      seen.set(t.toLowerCase(), e);
    }
    return [...seen.values()].map((e) => ({ tag: e.tag, canvases: [...e.canvases] })).sort((a, b) => a.tag.localeCompare(b.tag));
  }

  /** Place a new instance of a library asset at the centre of the open canvas. */
  async placeAsset(hash: string, withTags = false, card?: CardLook, /** Another view of a canvas (a Pins window): its document and camera; the open canvas's when left out. */ into?: { doc: DocumentStore; view: ViewState }): Promise<ObjectId | null> {
    if (this.editor.blockEdit() || !this.assets) return null;
    const rec = await this.assets.record(hash);
    if (!rec) {
      this.tell("The file of this item is missing, so it cannot be placed.");
      return null;
    }
    const entry = await this.catalog?.entry(hash).catch(() => undefined);
    const tags = withTags ? (entry?.tags ?? []) : [];
    // (a copy of a file elsewhere in the library is placed as its content: a canvas names contents, which every version of the app reads)
    const r = { ...(await withGifFrames({ ...rec, hash: contentOf(rec.hash) })), ...placedNameOf(entry) };
    return placeImage(card ? { ...r, pixelW: card.size.w, pixelH: card.size.h } : r, into?.doc ?? this.doc, into?.view ?? this.view, 0, "Place item", tags, card?.preview).id;
  }

  /**
   * Place library assets on a chosen canvas: an existing one, a new canvas in a board, or a new board. The canvas is opened first, so
   * the pictures land there; one undo step on that canvas. Returns how many were placed.
   */
  async placeAssetsOn(hashes: readonly string[], target: { canvasId: string } | { newCanvasIn: string } | { newBoard: true }, withTags = false, card?: CardLook): Promise<number> {
    if (this.editor.blockEdit()) return 0;
    if ("canvasId" in target) await this.openCanvas(target.canvasId);
    else if ("newCanvasIn" in target) await this.newCanvas(target.newCanvasIn);
    else await this.newBoard();
    const n = hashes.length === 1 && card ? Number(!!(await this.placeAsset(hashes[0]!, withTags, card))) : await this.placeAssets(hashes, withTags);
    const cur = this.current;
    const board = this.tree?.boards.find((b) => b.board.id === cur?.boardId);
    const canvas = board?.canvases.find((c) => c.id === cur?.canvasId);
    if (n && board && canvas) this.tell(`Placed ${n} on ${board.board.name} › ${canvas.name}.`);
    return n;
  }

  /** Place several library assets on the open canvas, in a grid, as one undo step. Returns how many were placed. */
  async placeAssets(hashes: readonly string[], withTags = false): Promise<number> {
    if (this.editor.blockEdit() || !this.assets) return 0;
    const tagsOf = new Map<string, readonly string[]>();
    if (withTags) for (const h of hashes) tagsOf.set(h, (await this.catalog?.entry(h).catch(() => undefined))?.tags ?? []);
    const recs = [];
    // (each original is read, from the library folder too: many of them take a while, so it says how far it is)
    const progress = hashes.length > 1 ? beginProgress(this.editor, "place", `Placing ${hashes.length} items`) : null;
    for (const [i, h] of hashes.entries()) {
      progress?.update(i / hashes.length, `${i + 1} of ${hashes.length}`);
      const rec = await this.assets.record(h);
      if (rec) recs.push({ ...(await withGifFrames({ ...rec, hash: contentOf(rec.hash) })), ...placedNameOf(await this.catalog?.entry(h).catch(() => undefined)) });
    }
    progress?.done();
    if (recs.length < hashes.length) this.tell(`${hashes.length - recs.length} of the files are missing and were not placed.`);
    if (recs.length === 1) placeImage(recs[0]!, this.doc, this.view, 0, "Place item", tagsOf.get(recs[0]!.hash) ?? []);
    else if (recs.length > 1) placeImages(recs, this.doc, this.view, `Place ${recs.length} items`, tagsOf);
    return recs.length;
  }

  /**
   * Delete assets from the library even though canvases use them: their instances go first, everywhere (on the open canvas as one undo
   * step; on the others for good), a text using one as its font keeps its words in the default font; then they are deleted as usual (the
   * originals are erased once nothing, undo included, can need them). Returns how many were deleted.
   */
  /** Hidden items keep no name on any canvas: the file names their placed items took are taken off, and a name typed by hand stays. */
  async forgetPlacedNames(hashes: readonly string[]): Promise<void> {
    if (this.readOnly || !this.catalog || !this.repo || !hashes.length) return;
    const names = new Map<string, string>();
    for (const h of hashes) names.set(h, (await this.catalog.entry(h).catch(() => undefined))?.name ?? "");
    await this.persistence.flush();
    // (the open canvas's history too, so an undo cannot bring a name back)
    this.doc.remap((o) => {
      if (o.kind === "text" || o.name === undefined || !("assetId" in o) || !names.has(o.assetId) || !(o.autoName || o.name === names.get(o.assetId))) return o;
      const { name: _n, autoName: _a, ...rest } = o;
      return rest as CanvasObject;
    });
    // (the open canvas saves what changed through its own writer; storage changes only the others)
    await this.persistence.flush();
    const canvases = await this.repo.forgetPlacedNames(names, this.current?.canvasId ?? null);
    for (const id of canvases) this.post({ kind: "commit", canvasId: id, revision: -1 });
  }

  async deleteAssetsEverywhere(hashes: readonly string[]): Promise<number> {
    if (!this.guardWrite() || !this.catalog || !this.repo || !(await this.mayDelete(hashes))) return 0;
    const set = new Set(hashes);
    await this.persistence.flush();
    const repo = this.repo;
    // (only their instances go, here and on the other canvases: where the other items are placed is still known after, B85)
    const remove = async (): Promise<{ canvases: string[] }> => {
      const here = [...this.doc.all()].filter((o) => {
        const a = (o as { assetId?: string }).assetId; // (a picture, a player, a card, or a text whose font it is)
        return a !== undefined && set.has(a);
      });
      if (here.length) {
        const texts = here.filter((o): o is TextObject => o.kind === "text").map((o) => {
          const { assetId: _font, ...rest } = o;
          return rest as TextObject;
        });
        const gone = here.filter((o) => o.kind !== "text").map((o) => o.id);
        this.doc.commit(this.doc.transaction(`Delete ${plural(hashes.length, "item")} everywhere`, texts, gone));
        this.editor.select([...this.editor.selection].filter((id) => !gone.includes(id)));
        await this.persistence.flush();
      }
      return repo.removeAssetInstances(hashes, this.current?.canvasId ?? null);
    };
    try {
      const other = await (this.catalog.withoutUses ? this.catalog.withoutUses(hashes, remove) : remove());
      for (const id of other.canvases) this.post({ kind: "commit", canvasId: id, revision: -1 });
      await this.refreshTree();
    } catch (e) {
      this.tell(`Could not take them off the other canvases: ${(e as Error).message}`);
      return 0;
    }
    return this.deleteAssets(hashes);
  }

  /**
   * A library file was changed outside the app (saved again by the program it is worked on in, of any kind) and is the asset `to` now:
   * every instance of `from`, on this canvas and the others, uses `to` (`size`: its pixels), and so do the open canvas's undo and redo
   * steps. Not an undo step of its own: the old content is gone.
   */
  async followAsset(from: string, to: string, size: { w: number; h: number }): Promise<void> {
    if (from === to) return;
    for (const fn of this.versionFns) fn(from, to, this.ownWrites > 0);
    await this.adoptNoteProps(to, from);
    if (!this.repo) return;
    await this.persistence.flush();
    // (in the undo history too: an undo never brings back the old version, and no step finds its object changed under it)
    this.doc.remap((o) => ((o as { assetId?: string }).assetId === from ? deserializeObject(retargeted(serializeObject(o) as unknown as Record<string, unknown>, to, size) as unknown as SerializedObject, this.doc.space) : o));
    await this.persistence.flush();
    try {
      const other = await this.repo.retargetAssetInstances(from, to, size, this.current?.canvasId ?? null);
      for (const id of other.canvases) this.post({ kind: "commit", canvasId: id, revision: -1 });
    } catch (e) {
      this.tell(`Could not point the other canvases at the new version: ${(e as Error).message}`);
    }
  }

  /** An item's thumbnail picture: a note's page made now (it follows the preview look, so it is never stored), else the stored one. */
  async thumbBlob(hash: string): Promise<Blob | undefined> {
    const e = await this.catalog?.entry(hash).catch(() => undefined);
    if (e && noteKindOf(e.name)) {
      const rec = await this.assets?.record(hash).catch(() => undefined);
      return rec ? (await makeThumb(rec))?.blob : undefined;
    }
    return (await this.catalog?.thumb(hash).catch(() => undefined))?.blob;
  }

  /**
   * Save a new version of a library item's file made in the app (a note): it takes the item's place everywhere (its name, folder, tags,
   * notes, and what was placed of it on the canvases). The desktop build writes it over the item's file; elsewhere the new version becomes
   * an item of its own and the old one is deleted. The new version's hash, or null when it was not saved (with a message).
   */
  async saveVersion(old: string, file: File): Promise<string | null> {
    if (!this.guardWrite() || !this.catalog || !this.assets) return null;
    try {
      let bytes = new Uint8Array(await file.arrayBuffer());
      let hash = await sha256Hex(bytes.buffer);
      if (hash === old) return old;
      // A note's words the same as another item's, a deleted one's too: one line more at its end keeps them two (an item is its bytes;
      // a deleted one with these bytes came back under its old name, beside the note saved)
      while (noteKindOf(file.name) && !isDataText(file.name) && (await this.catalog.entry(hash).catch(() => undefined))) {
        bytes = new Uint8Array([...bytes, 10]);
        hash = await sha256Hex(bytes.buffer);
        file = new File([bytes], file.name, { type: file.type });
        if (hash === old) return old;
      }
      await this.persistence.flush();
      if (await this.storage?.folderSync?.saveFile(old, bytes)) return hash;
      const e = await this.catalog.entry(old);
      // (its hash, worked out above from these very bytes, not worked out again)
      const { record } = await this.assets.importFileDetailed(file, false, undefined, hash);
      if (e) await this.catalog.updateMeta(record.hash, { addFolders: e.folderIds?.slice(0, 1) ?? [], addTags: e.tags ?? [], favorite: !!e.favorite, hidden: !!e.hidden, note: e.note ?? "", fields: e.fields ?? [], ...(e.thumb ? { thumb: e.thumb } : {}) });
      await this.followAsset(old, record.hash, { w: record.pixelW, h: record.pixelH });
      await this.catalog.markDeleted(old);
      this.gcPending = true;
      await this.collectGarbage();
      this.post({ kind: "assets" });
      this.emitAssets(false, false, { from: old, to: record.hash });
      return record.hash;
    } catch (e) {
      this.tell(`Not saved: ${(e as Error).message}`);
      return null;
    }
  }

  /**
   * Delete several assets from the library. Those that instances use are kept; the rest are removed and their originals erased as
   * soon as nothing can need them. One summary is shown. Returns how many were deleted.
   */
  async deleteAssets(hashes: readonly string[], quiet = false): Promise<number> {
    if (!this.guardWrite() || !this.catalog || !(await this.mayDelete(hashes))) return 0;
    await this.persistence.flush();
    let gone: string[] = [];
    let inUse = 0;
    try {
      ({ gone, inUse } = await this.catalog.markDeletedEach(hashes));
    } catch (e) {
      this.tell(`Could not delete the items: ${(e as Error).message}`);
    }
    if (gone.length) {
      this.gcPending = true;
      await this.collectGarbage();
      this.post({ kind: "assets" });
      this.emitAssets();
    }
    if (!quiet || inUse) this.tell(`Deleted ${gone.length} item${gone.length === 1 ? "" : "s"} from the library.${inUse ? ` ${inUse} in use ${inUse === 1 ? "was" : "were"} kept.` : ""}`);
    return gone.length;
  }

  /** The items whose file is gone (moved out of the workspace folder or deleted outside the app) leave the library; those a canvas uses stay. How many left. */
  async removeMissing(quiet = false): Promise<number> {
    if (!this.catalog) return 0;
    // shortcut: lists the whole library to find them; give the stores a query of their own if a large library makes this slow
    const missing = (await this.catalog.list()).entries.filter((e) => !e.present).map((e) => e.hash);
    if (!missing.length) {
      if (!quiet) this.tell("No item is missing its file.");
      return 0;
    }
    return this.deleteAssets(missing);
  }

  /**
   * Delete a canvas and its objects. If it is open, switch to a neighbour
   * first. Image originals stay in the asset library.
   */
  async deleteCanvas(canvasId: string): Promise<boolean> {
    if (!this.guardWrite() || !this.tree || !this.current) return false;
    const entry = this.tree.boards.find((b) => b.canvases.some((c) => c.id === canvasId));
    if (!entry) return false;
    if (entry.canvases.length <= 1) {
      this.tell("A board needs at least one canvas. Delete the board instead.");
      return false;
    }
    if (this.current.canvasId === canvasId) {
      const i = entry.canvases.findIndex((c) => c.id === canvasId);
      await this.openCanvas(entry.canvases[i > 0 ? i - 1 : 1]!.id);
    } else {
      await this.persistence.flush();
    }
    return this.structural(async () => {
      // Our own pending edits are flushed above; the revision check now guards against another writer.
      await this.refreshTree();
      const rev = this.findCanvas(canvasId)?.revision ?? -1;
      await this.repo!.deleteCanvas(canvasId, rev);
    });
  }

  private findCanvas(id: string): CanvasRecord | undefined {
    for (const b of this.tree?.boards ?? []) for (const c of b.canvases) if (c.id === id) return c;
    return undefined;
  }

  /** Delete a board with all its canvases. If it is open, switch to a neighbouring board first. */
  async deleteBoard(boardId: string): Promise<boolean> {
    if (!this.guardWrite() || !this.tree || !this.current) return false;
    const boards = this.tree.boards;
    const i = boards.findIndex((b) => b.board.id === boardId);
    if (i < 0) return false;
    if (boards.length <= 1) {
      this.tell("A workspace needs at least one board.");
      return false;
    }
    if (this.current.boardId === boardId) {
      const other = boards[i > 0 ? i - 1 : 1]!;
      await this.openCanvas(other.canvases[0]!.id);
    } else {
      await this.persistence.flush();
    }
    return this.structural(async () => {
      await this.refreshTree();
      const entry = this.tree?.boards.find((b) => b.board.id === boardId);
      const expected = new Map((entry?.canvases ?? []).map((c) => [c.id, c.revision]));
      await this.repo!.deleteBoard(boardId, expected);
    });
  }

  private async structural(op: () => Promise<unknown>): Promise<boolean> {
    try {
      await op();
    } catch (e) {
      if (e instanceof HierarchyError) this.tell(e.message);
      else if (e instanceof RevisionConflictError) this.tell("Not deleted: it changed since you confirmed. Check it and try again.");
      else this.tell(`Could not delete: ${(e as Error).message}`);
      await this.refreshTree();
      return false;
    }
    await this.refreshTree();
    this.post({ kind: "tree" });
    this.emitAssets(); // usage counts changed
    return true;
  }

  /**
   * Build a verified archive. Saves are flushed first, so it includes every
   * edit made so far. Read-only tabs may export (it only reads).
   */
  /** The original files of a scope as a plain ZIP (see `files-zip.ts`), named and grouped as asked. */
  async exportFiles(scope: ExportScope, layout: FilesLayout, progress?: ProgressFn): Promise<FilesZipResult & { fileName: string }> {
    if (!this.repo || !this.current) throw new Error("storage is unavailable, so there is nothing to export");
    await this.persistence.flush();
    const r = await this.backups!.buildFilesZip(this.current.workspaceId, scope, layout, progress);
    const tree = this.tree;
    const label =
      scope.kind === "workspace" ? (tree?.workspace.displayName ?? "workspace")
      : scope.kind === "board" ? (tree?.boards.find((b) => b.board.id === scope.boardId)?.board.name ?? "board")
      : scope.kind === "canvas" ? (tree?.boards.flatMap((b) => b.canvases).find((c) => c.id === scope.canvasId)?.name ?? "canvas")
      : "assets";
    const fileName = archiveFileName(`${label}-files`, new Date()).replace(/\.canvast$/, ".zip");
    return { ...r, fileName };
  }

  /** What an export of `scope` writes, by path, each file read when asked for (an export written file by file, see `files-zip.ts`). */
  async planFiles(scope: ExportScope, layout: FilesLayout, progress?: ProgressFn): Promise<FilesPlan> {
    if (!this.repo || !this.current) throw new Error("storage is unavailable, so there is nothing to export");
    await this.persistence.flush();
    return this.backups!.planFiles(this.current.workspaceId, scope, layout, progress);
  }

  /** How many hidden library items an export of `scope` would carry. */
  async hiddenInExport(scope: ExportScope): Promise<number> {
    return this.backups ? this.backups.hiddenInScope(scope) : 0;
  }

  /** The password gates (assets/hidden-lock.ts): of the Hidden items and of the whole workspace. Whether there is one, set or remove it, check a try. */
  async hasPassword(kind: PasswordKind): Promise<boolean> {
    if (await this.catalog?.lock(kind).catch(() => null)) return true;
    return kind === "hidden" && !!this.storage?.hidden && (await this.storage.hidden.state()) !== "none";
  }

  /**
   * In the desktop build the Hidden password also wraps the key the hidden items are encrypted with (ADR 0177): a new one wraps
   * the same key again, and it cannot be removed while items are hidden.
   */
  async setPassword(kind: PasswordKind, password: string | null, current?: string): Promise<boolean> {
    if (!this.guardWrite() || !this.catalog) return false;
    const hidden = kind === "hidden" ? this.storage?.hidden : null;
    if (hidden && password === null && !(await hidden.remove())) {
      this.tell("Show the hidden items first: in this app hidden items are encrypted with this password, so it stays while there are any.");
      return false;
    }
    if (hidden && password !== null) {
      try {
        await hidden.setPassword(password, current);
      } catch (e) {
        this.tell((e as Error).message);
        return false;
      }
    }
    await this.catalog.setLock(kind, password === null ? null : await makeLock(password));
    return true;
  }

  /** Whether `password` is the right one. In the desktop build a right Hidden password also opens the hidden items' key. */
  async checkPassword(kind: PasswordKind, password: string): Promise<boolean> {
    const hidden = kind === "hidden" ? this.storage?.hidden : null;
    if (hidden && (await hidden.state()) !== "none") return hidden.unlock(password);
    if (hidden && isGuestPage()) return false; // (a guest never makes a key: none from the host means its hidden items are not shared)
    const lock = await this.catalog?.lock(kind).catch(() => null);
    const ok = !lock || (await checkLock(lock, password));
    // (a password set before the key, or brought by a backup: its key is made now; not while another device's key is on its way)
    if (ok && lock && hidden) await hidden.setPassword(password).catch((e: unknown) => this.tell((e as Error).message));
    return ok;
  }

  /** The settings, which travel in a workspace backup and come back on import; those of the workspace are kept in it (set by the app). */
  settingsHook: { snapshot(withPrivacy: boolean): Record<string, unknown>; privacySet(): boolean; restore(from: unknown): number; restorable(from: unknown): number; getAuto(): boolean; setAuto(on: boolean): void; workspace(): Record<string, unknown>; adopt(from: Record<string, unknown>): void; localAt(): number } | null = null;

  /**
   * The workspace's settings, as kept in it: taken here. A workspace that has none yet (made before they were kept there, or by an
   * older version) gets this device's, so nothing changes on opening it.
   */
  async adoptWorkspaceSettings(): Promise<void> {
    const h = this.settingsHook;
    if (!h || !this.repo) return;
    const kept = await this.repo.settings().catch(() => undefined);
    this.settingsRead = true;
    // (newer here: changed just before the app closed or reloaded, before the workspace kept it; then this device's go there)
    const at = kept && typeof kept === "object" && !Array.isArray(kept) ? (kept as Record<string, unknown>)[WS_AT] : undefined;
    if (kept && typeof kept === "object" && !Array.isArray(kept) && !(h.localAt() > (typeof at === "number" ? at : 0))) h.adopt(kept as Record<string, unknown>);
    else if (!this.readOnly) await this.saveWorkspaceSettings(h.workspace());
  }
  /** Whether the workspace's settings were read: none is written before, so a change at start-up never covers the workspace's. */
  private settingsRead = false;

  /** A workspace setting changed here: kept in the workspace (written to its folder in the desktop build), and other tabs told. */
  async saveWorkspaceSettings(values: Record<string, unknown>): Promise<void> {
    if (!this.repo || this.readOnly || !this.settingsRead) return;
    await this.repo.saveSettings(values).catch((e: unknown) => this.tell(`The workspace's settings could not be saved: ${(e as Error).message}`));
    this.post({ kind: "settings" });
  }
  /** Keeps the library index in the library folder up to date (storage/auto-index.ts); set by the app. */
  autoIndex: { poke(): void; flush(): Promise<void> } | null = null;

  async exportArchive(scope: ExportScope, progress?: ProgressFn): Promise<ExportResult & { fileName: string }> {
    if (!this.repo || !this.current) throw new Error("storage is unavailable, so there is nothing to export");
    await this.persistence.flush();
    await this.persistence.saveCamera();
    const version = typeof __CANVAST_VERSION__ === "string" ? __CANVAST_VERSION__ : "dev";
    const withPrivacy = scope.kind === "workspace" && !scope.noBytes && scope.withPrivacy === true; // (chosen when asked; the library index on disk never carries them)
    const r = await this.backups!.buildArchive(this.current.workspaceId, scope, version, this.settingsHook?.snapshot(withPrivacy), progress);
    const label =
      scope.kind === "workspace" ? r.manifest.workspaceName
      : scope.kind === "assets" ? (r.manifest.assets[0]?.name.replace(/\.[^.]*$/, "") ?? "assets")
      : scope.kind === "board" ? r.manifest.boards[0]!.name
      : `${r.manifest.boards[0]!.name}-${r.manifest.boards[0]!.canvases[0]!.name}`;
    const fileName = archiveFileName(label, new Date(r.manifest.exportedAt));
    if (scope.kind === "workspace" && !this.readOnly && !scope.noBytes && !scope.only) {
      const rec: BackupRecord = {
        kind: scope.since !== undefined ? "incremental" : "full",
        at: r.manifest.exportedAt,
        bytes: r.blob.size,
        fileName,
        boards: r.manifest.boards.length,
        canvases: r.canvases,
        objects: r.objects,
        assets: r.manifest.assets.length,
        verified: true,
      };
      await this.backups!.recordBackup(rec);
    }
    return { ...r, fileName };
  }

  async lastBackup(): Promise<BackupRecord | null> {
    return this.backups ? this.backups.lastBackup() : null;
  }

  /** Validate an archive, or a chain of backups (a full one and the incremental ones after it), without writing anything. */
  readArchive(files: Blob | readonly Blob[], folder?: FolderFiles, progress?: ProgressFn): Promise<ImportPlan> {
    return Array.isArray(files) ? readArchiveChain(files as readonly Blob[], progress) : readArchive(files as Blob, folder, progress);
  }

  /** Write a validated archive into this workspace, then open its first canvas. */
  async applyImport(plan: ImportPlan, progress?: ProgressFn): Promise<ImportResult | null> {
    if (!this.guardWrite() || !this.current) return null;
    await this.persistence.flush();
    const r = await this.backups!.applyImport(this.current.workspaceId, this.current.boardId, plan, progress);
    await this.refreshTree();
    // (the styles it brought, in the list now: the next save writes this list, and would lose them otherwise)
    this.styles.load(await this.repo?.styles().catch(() => undefined));
    this.post({ kind: "styles" });
    this.post({ kind: "tree" });
    this.post({ kind: "assets" });
    this.emitAssets();
    if (r.firstCanvasId) await this.openCanvas(r.firstCanvasId);
    return r;
  }

  tell(message: string): void {
    this.editor.message = message;
    this.editor.changed();
  }

  async newBoard(open = true): Promise<string | undefined> {
    if (!this.guardWrite() || !this.current) return undefined;
    const n = (this.tree?.boards.length ?? 0) + 1;
    const { canvas } = await this.repo!.createBoard(this.current.workspaceId, `Board ${n}`);
    await this.refreshTree();
    this.post({ kind: "tree" });
    if (open) await this.openCanvas(canvas.id);
    return canvas.id;
  }

  async newCanvas(boardId: string, open = true): Promise<string | undefined> {
    if (!this.guardWrite()) return undefined;
    const entry = this.tree?.boards.find((b) => b.board.id === boardId);
    const n = (entry?.canvases.length ?? 0) + 1;
    const canvas = await this.repo!.createCanvas(boardId, `Canvas ${n}`);
    await this.refreshTree();
    this.post({ kind: "tree" });
    if (open) await this.openCanvas(canvas.id);
    return canvas.id;
  }

  /** A copy of a canvas, opened (ADR 0110); `open` false: made, and the person stays where they are (an AI agent's). */
  async duplicateCanvas(id: string, open = true): Promise<string | undefined> {
    if (!this.guardWrite()) return undefined;
    const src = this.tree?.boards.flatMap((b) => b.canvases).find((c) => c.id === id);
    if (!src) return undefined;
    await this.persistence.flush(); // (the copy is made from what is stored)
    const canvas = await this.repo!.duplicateCanvas(id, `${src.name} copy`.slice(0, 120));
    await this.refreshTree();
    this.post({ kind: "tree" });
    if (open) await this.openCanvas(canvas.id);
    return canvas.id;
  }

  /**
   * A point in time of a canvas: a copy of it as it is now, on a board of their own, named by the canvas, what it is and when. The canvas goes
   * on; the copy's pictures are the library's own files, so it costs only its list of items.
   */
  async keepPoint(id: string, what: string): Promise<{ id: string; name: string } | undefined> {
    const src = this.tree?.boards.flatMap((b) => b.canvases).find((c) => c.id === id);
    if (!src || !this.guardWrite()) return undefined;
    const now = new Date(), two = (n: number): string => String(n).padStart(2, "0"), when = `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())} ${two(now.getHours())}:${two(now.getMinutes())}`;
    const name = `${src.name.slice(0, 50)} · ${(what.trim() || "Point").slice(0, 45)} · ${when}`, made = await this.duplicateCanvas(id, false);
    if (!made) return undefined;
    await this.renameCanvas(made, name);
    let board = this.tree?.boards.find((b) => b.board.name === POINTS_BOARD)?.board.id, blank: string | undefined;
    if (!board) {
      blank = await this.newBoard(false);
      board = this.tree?.boards.find((b) => b.canvases.some((c) => c.id === blank))?.board.id;
      if (!board) return { id: made, name };
      await this.renameBoard(board, POINTS_BOARD);
    }
    await this.moveCanvas(made, board, this.tree!.boards.find((b) => b.board.id === board)!.canvases.length);
    if (blank) await this.deleteCanvas(blank); // (the empty canvas a new board comes with)
    return { id: made, name };
  }

  /** What differs between a canvas and a point of it: items that are only in one, told by how they look (a copy's ids are its own). */
  async comparePoint(id: string, point: string): Promise<{ same: number; added: CanvasObject[]; gone: CanvasObject[] }> {
    await this.persistence.flush();
    const [now, then] = await Promise.all([this.repo!.loadCanvas(id), this.repo!.loadCanvas(point)]);
    const key = (o: CanvasObject): string => { const { id: _i, z: _z, parent: _p, groups: _g, groupNames: _n, attachmentTargetId: _a, frame, ...rest } = o; return JSON.stringify([frame?.id ?? "", rest], (_k, v: unknown) => (typeof v === "bigint" ? `${v}n` : v)); };
    const left = new Map<string, CanvasObject[]>();
    for (const o of then.objects) { const k = key(o); (left.get(k) ?? left.set(k, []).get(k)!).push(o); }
    const added = now.objects.filter((o) => !left.get(key(o))?.pop()), gone = [...left.values()].flat();
    return { same: now.objects.length - added.length, added, gone };
  }

  /** A copy of a board with all its canvases; its first canvas is opened. */
  async duplicateBoard(id: string, open = true): Promise<string | undefined> {
    if (!this.guardWrite()) return undefined;
    const src = this.tree?.boards.find((b) => b.board.id === id);
    if (!src) return undefined;
    await this.persistence.flush();
    const { canvas } = await this.repo!.duplicateBoard(id, `${src.board.name} copy`.slice(0, 120));
    await this.refreshTree();
    this.post({ kind: "tree" });
    if (open) await this.openCanvas(canvas.id);
    return canvas.id;
  }

  /** Put a canvas at `index` of a board (another board too). The open canvas stays open, in its new board. */
  async moveCanvas(id: string, boardId: string, index: number): Promise<void> {
    if (!this.guardWrite()) return;
    try {
      await this.repo!.moveCanvas(id, boardId, index);
    } catch (e) {
      this.tell((e as Error).message);
      return;
    }
    if (this.current?.canvasId === id) {
      this.current = { ...this.current, boardId };
      await this.repo!.setCurrent(this.current);
    }
    await this.refreshTree();
    this.post({ kind: "tree" });
    this.emit();
  }

  /** Put a board at `index` of the workspace. */
  async moveBoard(id: string, index: number): Promise<void> {
    if (!this.guardWrite()) return;
    await this.repo!.moveBoard(id, index);
    await this.refreshTree();
    this.post({ kind: "tree" });
  }

  /** Called after assets are renamed, so the canvas draws its cards again (set by the app). */
  onAssetsRenamed: (() => void) | null = null;

  /** Rename assets in the library (ADR 0085). Returns how many changed (0 when refused). */
  async renameAssets(changes: ReadonlyArray<{ hash: string; name: string }>): Promise<number> {
    let n = 0;
    const ok = await this.organize(async (c) => {
      n = await c.renameAssets(changes);
    });
    if (ok && n) {
      this.assets?.renamed(changes.map((c) => c.hash));
      this.onAssetsRenamed?.();
    }
    return ok ? n : 0;
  }

  /** The ground under see-through pictures in the library viewer (kept with the workspace). */
  /** The sample sentence fonts are shown in (the viewer's button), and who redraws their cards on a canvas when it or the ground changes. */
  fontSample = "";
  onFontLook: (() => void) | null = null;

  get viewGround(): ViewGround {
    return this.tree?.workspace.viewGround ?? "checker";
  }

  async setViewGround(ground: ViewGround): Promise<void> {
    const ws = this.tree?.workspace;
    if (!ws) return;
    ws.viewGround = ground; // (shown at once; kept only where this tab may write)
    if (this.readOnly || !this.repo) return;
    await this.repo.setViewGround(ws.id, ground);
    this.post({ kind: "tree" });
  }

  async renameWorkspace(name: string): Promise<void> {
    const id = this.tree?.workspace.id;
    if (!this.guardWrite() || !id || !name.trim()) return;
    await this.repo!.renameWorkspace(id, name.trim().slice(0, 120));
    await this.refreshTree();
    this.post({ kind: "tree" });
  }

  async renameBoard(id: string, name: string): Promise<void> {
    if (!this.guardWrite() || !name.trim()) return;
    await this.repo!.renameBoard(id, name.trim());
    await this.refreshTree();
    this.post({ kind: "tree" });
  }

  async renameCanvas(id: string, name: string): Promise<void> {
    if (!this.guardWrite() || !name.trim()) return;
    await this.repo!.renameCanvas(id, name.trim());
    await this.refreshTree();
    this.post({ kind: "tree" });
  }

  /** Take over the writer role from another tab. */
  async takeOver(): Promise<void> {
    await this.lease.takeOver();
  }

  private guardWrite(): boolean {
    if (!this.repo) return false;
    if (this.readOnly) {
      this.tell(readOnlyLine());
      return false;
    }
    return true;
  }

  private async onLease(): Promise<void> {
    const ro = this.readOnly;
    this.editor.readOnly = ro;
    if (!ro && this.current && this.repo) {
      // Promoted to writer: reload the canvas so edits start from the latest stored state.
      await this.load(this.current.canvasId);
    }
    this.persistence.setWritable(!ro);
    this.editor.changed();
    this.emit();
  }
}
