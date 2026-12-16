import type { SerializedCamera } from "../core/camera";
import { formatTags, renamedTag, tagIsOrUnder } from "../doc/tags";
import { linkTo, linksOf } from "../doc/style-links";
import type { FrameRecord, StoredFrameView } from "../core/frames";
import type { Bookmark } from "./bookmarks";
import { readBookmarks } from "./bookmarks";
import { FrameSpace } from "../core/frames";
import type { CanvasObject, ObjectId, SerializedObject } from "../doc/model";
import { newObjectId, serializeObject } from "../doc/model";
import { salvageLine, salvageObject } from "../doc/salvage";
import { duplicateRecords } from "../doc/duplicate";
import { done, idbGet, req } from "./idb";
import type { TagUse, WorkspaceStore, WorkspaceTreeRecords } from "./store";
import { ensureWorkspace } from "./migrate-v1";
import type { StartupOutcome } from "./migrate-v1";

/**
 * Persistent hierarchy: Workspace → Boards → Canvas (ADR 0006).
 *
 * Identity is always a stable random id, never a display name or position.
 * Objects are stored one record per object under their canvas, so a save
 * writes only what changed. Each canvas carries a `revision` that every commit
 * checks and increments inside the same transaction: a commit prepared
 * against an older revision (a stale tab, or a lost writer lease) is rejected
 * as a conflict instead of overwriting newer data.
 */
export const SCHEMA_VERSION = 2;

/** What a see-through picture lies on in the library viewer (kept with the workspace). */
export type ViewGround = "checker" | "gray" | "black" | "white" | "auto";
export const VIEW_GROUNDS: readonly ViewGround[] = ["checker", "gray", "black", "white", "auto"];

export interface WorkspaceRecord {
  id: string;
  /** The ground under see-through pictures in the viewer: absent is the chequered one. */
  viewGround?: ViewGround;
  displayName: string;
  boardIds: string[];
  createdAt: number;
  schemaVersion: number;
}

export interface BoardRecord {
  id: string;
  workspaceId: string;
  name: string;
  canvasIds: string[];
  createdAt: number;
}

export interface CanvasRecord {
  id: string;
  boardId: string;
  name: string;
  /** Incremented by every committed change to this canvas's objects. */
  revision: number;
  objectCount: number;
  updatedAt: number;
}

export interface ObjectRecord {
  canvasId: string;
  id: ObjectId;
  data: SerializedObject;
}

/** A frame of a canvas as stored (store "frames"). */
export type FrameStoreRecord = FrameRecord & { canvasId: string };

/** A saved view: frame form (schema 4) or the absolute camera of earlier versions. */
export type StoredView = SerializedCamera | StoredFrameView;

export interface CurrentMeta {
  workspaceId: string;
  boardId: string;
  canvasId: string;
}

/** Objects written in one go by a commit. */
const PUTS_AT_ONCE = 400;

export class RevisionConflictError extends Error {
  constructor(
    readonly canvasId: string,
    readonly expected: number,
    readonly actual: number,
  ) {
    super(`canvas ${canvasId} is at revision ${actual}, expected ${expected}: it was changed elsewhere`);
  }
}

/** A structural rule would be broken (last canvas, last board, open canvas). Nothing was changed. */
export class HierarchyError extends Error {}

export interface LoadedCanvas {
  canvas: CanvasRecord;
  objects: CanvasObject[];
  /** The frames the objects (and the saved view) live in; give it to DocumentStore.load. */
  space: FrameSpace;
  /** Records that failed validation, with reasons; never silently repaired. */
  skipped: string[];
  /** Objects kept without a part this version does not know: the line that says so. Storage keeps them whole until they are changed. */
  changed: string | null;
  camera: StoredView | null;
  bookmarks: Bookmark[];
}

export interface CommitResult {
  revision: number;
  puts: number;
  deletes: number;
}

export class WorkspaceRepo implements WorkspaceStore {
  constructor(readonly db: IDBDatabase) {}

  /** The current workspace, a converted v1 snapshot (migrate-v1.ts), or a new workspace. */
  startup(): Promise<StartupOutcome> {
    return ensureWorkspace(this);
  }

  async current(): Promise<CurrentMeta | undefined> {
    return idbGet<CurrentMeta>(this.db, "meta", "current");
  }

  /** The saved styles as stored (ADR 0120): checked by `cleanStyles`, whatever they are. */
  async styles(): Promise<unknown> {
    return idbGet<unknown>(this.db, "meta", "styles");
  }

  async saveStyles(items: readonly unknown[]): Promise<void> {
    const tx = this.db.transaction("meta", "readwrite");
    tx.objectStore("meta").put(items, "styles");
    await done(tx);
  }

  async settings(): Promise<unknown> {
    return idbGet<unknown>(this.db, "meta", "settings");
  }

  async saveSettings(values: Record<string, unknown>): Promise<void> {
    const tx = this.db.transaction("meta", "readwrite");
    tx.objectStore("meta").put(values, "settings");
    await done(tx);
  }

  async deviceCopy(): Promise<unknown> {
    return idbGet<unknown>(this.db, "meta", "deviceCopy");
  }

  async saveDeviceCopy(key: string, at: number, text: string): Promise<void> {
    const tx = this.db.transaction("meta", "readwrite");
    const meta = tx.objectStore("meta");
    const was = (await req(meta.get("deviceCopy") as IDBRequest<Record<string, { at: number; text: string }> | undefined>)) ?? {};
    // (a newer copy, from another tab, is kept)
    if (!(was[key] && was[key]!.at > at)) meta.put({ ...was, [key]: { at, text } }, "deviceCopy");
    await done(tx);
  }

  async setCurrent(cur: CurrentMeta): Promise<void> {
    const tx = this.db.transaction("meta", "readwrite");
    tx.objectStore("meta").put(cur, "current");
    await done(tx);
  }

  workspace(id: string): Promise<WorkspaceRecord | undefined> {
    return idbGet<WorkspaceRecord>(this.db, "workspaces", id);
  }

  board(id: string): Promise<BoardRecord | undefined> {
    return idbGet<BoardRecord>(this.db, "boards", id);
  }

  canvas(id: string): Promise<CanvasRecord | undefined> {
    return idbGet<CanvasRecord>(this.db, "canvases", id);
  }

  /** The workspace tree for navigation: boards in order, each with its canvases in order. */
  async tree(workspaceId: string): Promise<WorkspaceTreeRecords> {
    const tx = this.db.transaction(["workspaces", "boards", "canvases"], "readonly");
    const ws = await req(tx.objectStore("workspaces").get(workspaceId) as IDBRequest<WorkspaceRecord | undefined>);
    if (!ws) throw new Error(`workspace ${workspaceId} not found`);
    const boards = [];
    for (const bid of ws.boardIds) {
      const board = await req(tx.objectStore("boards").get(bid) as IDBRequest<BoardRecord | undefined>);
      if (!board) continue;
      const canvases: CanvasRecord[] = [];
      for (const cid of board.canvasIds) {
        const c = await req(tx.objectStore("canvases").get(cid) as IDBRequest<CanvasRecord | undefined>);
        if (c) canvases.push(c);
      }
      boards.push({ board, canvases });
    }
    return { workspace: ws, boards };
  }

  /** Create a workspace with one board holding one empty canvas, and make it current. */
  async createWorkspace(displayName: string): Promise<CurrentMeta> {
    const now = Date.now();
    const ws: WorkspaceRecord = { id: newObjectId(), displayName, boardIds: [], createdAt: now, schemaVersion: SCHEMA_VERSION };
    const board: BoardRecord = { id: newObjectId(), workspaceId: ws.id, name: "Board 1", canvasIds: [], createdAt: now };
    const canvas: CanvasRecord = { id: newObjectId(), boardId: board.id, name: "Canvas 1", revision: 0, objectCount: 0, updatedAt: now };
    ws.boardIds.push(board.id);
    board.canvasIds.push(canvas.id);
    const cur = { workspaceId: ws.id, boardId: board.id, canvasId: canvas.id };
    const tx = this.db.transaction(["workspaces", "boards", "canvases", "meta"], "readwrite", { durability: "strict" });
    tx.objectStore("workspaces").put(ws);
    tx.objectStore("boards").put(board);
    tx.objectStore("canvases").put(canvas);
    tx.objectStore("meta").put(cur, "current");
    await done(tx);
    return cur;
  }

  /** Append a new board (with one empty canvas) to a workspace. */
  async createBoard(workspaceId: string, name: string): Promise<{ board: BoardRecord; canvas: CanvasRecord }> {
    const now = Date.now();
    const tx = this.db.transaction(["workspaces", "boards", "canvases"], "readwrite", { durability: "strict" });
    const ws = await req(tx.objectStore("workspaces").get(workspaceId) as IDBRequest<WorkspaceRecord | undefined>);
    if (!ws) throw new Error(`workspace ${workspaceId} not found`);
    const board: BoardRecord = { id: newObjectId(), workspaceId, name, canvasIds: [], createdAt: now };
    const canvas: CanvasRecord = { id: newObjectId(), boardId: board.id, name: "Canvas 1", revision: 0, objectCount: 0, updatedAt: now };
    board.canvasIds.push(canvas.id);
    ws.boardIds.push(board.id);
    tx.objectStore("workspaces").put(ws);
    tx.objectStore("boards").put(board);
    tx.objectStore("canvases").put(canvas);
    await done(tx);
    return { board, canvas };
  }

  /** Append a new empty canvas to a board. */
  async createCanvas(boardId: string, name: string): Promise<CanvasRecord> {
    const tx = this.db.transaction(["boards", "canvases"], "readwrite", { durability: "strict" });
    const board = await req(tx.objectStore("boards").get(boardId) as IDBRequest<BoardRecord | undefined>);
    if (!board) throw new Error(`board ${boardId} not found`);
    const canvas: CanvasRecord = { id: newObjectId(), boardId, name, revision: 0, objectCount: 0, updatedAt: Date.now() };
    board.canvasIds.push(canvas.id);
    tx.objectStore("boards").put(board);
    tx.objectStore("canvases").put(canvas);
    await done(tx);
    return canvas;
  }

  /** Copy a canvas (objects, frames, saved view, bookmarks) into a board, after `afterId` when given, in an open transaction. */
  private async copyCanvasInto(tx: IDBTransaction, source: CanvasRecord, board: BoardRecord, name: string, afterId?: string): Promise<CanvasRecord> {
    const range = IDBKeyRange.bound([source.id, ""], [source.id, "￿"]);
    const records = await req(tx.objectStore("objects").getAll(range) as IDBRequest<ObjectRecord[]>);
    const copies = duplicateRecords(records.map((r) => r.data));
    const canvas: CanvasRecord = { id: newObjectId(), boardId: board.id, name, revision: 0, objectCount: copies.length, updatedAt: Date.now() };
    for (const data of copies) tx.objectStore("objects").put({ canvasId: canvas.id, id: data.id, data } satisfies ObjectRecord);
    for (const f of await req(tx.objectStore("frames").getAll(range) as IDBRequest<FrameStoreRecord[]>)) tx.objectStore("frames").put({ ...f, canvasId: canvas.id });
    const view = await req(tx.objectStore("canvasViews").get(source.id) as IDBRequest<StoredView | undefined>);
    if (view) tx.objectStore("canvasViews").put(view, canvas.id);
    const marks = await req(tx.objectStore("bookmarks").get(source.id) as IDBRequest<{ canvasId: string } | undefined>);
    if (marks) tx.objectStore("bookmarks").put({ ...marks, canvasId: canvas.id });
    tx.objectStore("canvases").put(canvas);
    const at = afterId ? board.canvasIds.indexOf(afterId) : -1;
    board.canvasIds.splice(at < 0 ? board.canvasIds.length : at + 1, 0, canvas.id);
    return canvas;
  }

  /** A copy of a canvas, named `name`, right after it in its board (ADR 0110). The open canvas must have been saved first. */
  async duplicateCanvas(canvasId: string, name: string): Promise<CanvasRecord> {
    const tx = this.db.transaction(["boards", "canvases", "objects", "frames", "canvasViews", "bookmarks"], "readwrite", { durability: "strict" });
    const source = await req(tx.objectStore("canvases").get(canvasId) as IDBRequest<CanvasRecord | undefined>);
    if (!source) throw new Error(`canvas ${canvasId} not found`);
    const board = await req(tx.objectStore("boards").get(source.boardId) as IDBRequest<BoardRecord | undefined>);
    if (!board) throw new Error(`board ${source.boardId} not found`);
    const canvas = await this.copyCanvasInto(tx, source, board, name, canvasId);
    tx.objectStore("boards").put(board);
    await done(tx);
    return canvas;
  }

  /** A copy of a board with a copy of each of its canvases, right after it in the workspace (ADR 0110). */
  async duplicateBoard(boardId: string, name: string): Promise<{ board: BoardRecord; canvas: CanvasRecord }> {
    const tx = this.db.transaction(["workspaces", "boards", "canvases", "objects", "frames", "canvasViews", "bookmarks"], "readwrite", { durability: "strict" });
    const source = await req(tx.objectStore("boards").get(boardId) as IDBRequest<BoardRecord | undefined>);
    if (!source) throw new Error(`board ${boardId} not found`);
    const ws = await req(tx.objectStore("workspaces").get(source.workspaceId) as IDBRequest<WorkspaceRecord | undefined>);
    if (!ws) throw new Error(`workspace ${source.workspaceId} not found`);
    const board: BoardRecord = { id: newObjectId(), workspaceId: ws.id, name, canvasIds: [], createdAt: Date.now() };
    let first: CanvasRecord | undefined;
    for (const cid of source.canvasIds) {
      const c = await req(tx.objectStore("canvases").get(cid) as IDBRequest<CanvasRecord | undefined>);
      if (!c) continue;
      const copy = await this.copyCanvasInto(tx, c, board, c.name);
      first ??= copy;
    }
    tx.objectStore("boards").put(board);
    const at = ws.boardIds.indexOf(boardId);
    ws.boardIds.splice(at + 1, 0, board.id);
    tx.objectStore("workspaces").put(ws);
    await done(tx);
    return { board, canvas: first! };
  }

  /** Put a canvas at `index` of a board, which may be another board (ADR 0110); a board keeps at least one canvas. */
  async moveCanvas(canvasId: string, toBoardId: string, index: number): Promise<CanvasRecord> {
    const tx = this.db.transaction(["boards", "canvases"], "readwrite", { durability: "strict" });
    const canvas = await req(tx.objectStore("canvases").get(canvasId) as IDBRequest<CanvasRecord | undefined>);
    if (!canvas) throw new Error(`canvas ${canvasId} not found`);
    const from = await req(tx.objectStore("boards").get(canvas.boardId) as IDBRequest<BoardRecord | undefined>);
    const to = canvas.boardId === toBoardId ? from : await req(tx.objectStore("boards").get(toBoardId) as IDBRequest<BoardRecord | undefined>);
    if (!from || !to) throw new Error("board not found");
    if (from !== to && from.canvasIds.length <= 1) throw new HierarchyError("A board needs at least one canvas.");
    from.canvasIds = from.canvasIds.filter((id) => id !== canvasId);
    to.canvasIds.splice(Math.max(0, Math.min(index, to.canvasIds.length)), 0, canvasId);
    const moved = { ...canvas, boardId: toBoardId };
    tx.objectStore("canvases").put(moved);
    tx.objectStore("boards").put(from);
    if (to !== from) tx.objectStore("boards").put(to);
    await done(tx);
    return moved;
  }

  /** Put a board at `index` of its workspace (ADR 0110). */
  async moveBoard(boardId: string, index: number): Promise<void> {
    const tx = this.db.transaction(["workspaces", "boards"], "readwrite", { durability: "strict" });
    const board = await req(tx.objectStore("boards").get(boardId) as IDBRequest<BoardRecord | undefined>);
    if (!board) throw new Error(`board ${boardId} not found`);
    const ws = await req(tx.objectStore("workspaces").get(board.workspaceId) as IDBRequest<WorkspaceRecord | undefined>);
    if (!ws) throw new Error(`workspace ${board.workspaceId} not found`);
    ws.boardIds = ws.boardIds.filter((id) => id !== boardId);
    ws.boardIds.splice(Math.max(0, Math.min(index, ws.boardIds.length)), 0, boardId);
    tx.objectStore("workspaces").put(ws);
    await done(tx);
  }

  async renameWorkspace(id: string, name: string): Promise<void> {
    const tx = this.db.transaction("workspaces", "readwrite");
    const w = await req(tx.objectStore("workspaces").get(id) as IDBRequest<WorkspaceRecord | undefined>);
    if (!w) throw new Error(`workspace ${id} not found`);
    tx.objectStore("workspaces").put({ ...w, displayName: name });
    await done(tx);
  }

  async setViewGround(id: string, ground: ViewGround): Promise<void> {
    const tx = this.db.transaction("workspaces", "readwrite");
    const w = await req(tx.objectStore("workspaces").get(id) as IDBRequest<WorkspaceRecord | undefined>);
    if (!w) throw new Error(`workspace ${id} not found`);
    tx.objectStore("workspaces").put({ ...w, viewGround: ground });
    await done(tx);
  }

  async renameBoard(id: string, name: string): Promise<void> {
    const tx = this.db.transaction("boards", "readwrite");
    const b = await req(tx.objectStore("boards").get(id) as IDBRequest<BoardRecord | undefined>);
    if (!b) throw new Error(`board ${id} not found`);
    tx.objectStore("boards").put({ ...b, name });
    await done(tx);
  }

  async renameCanvas(id: string, name: string): Promise<void> {
    const tx = this.db.transaction("canvases", "readwrite");
    const c = await req(tx.objectStore("canvases").get(id) as IDBRequest<CanvasRecord | undefined>);
    if (!c) throw new Error(`canvas ${id} not found`);
    // Renaming does not change the object revision (it is not an object edit).
    tx.objectStore("canvases").put({ ...c, name });
    await done(tx);
  }

  /**
   * Delete one canvas with its objects and saved view, in one transaction.
   * Refused if it is the board's only canvas (delete the board instead), if
   * it is the current canvas (switch away first), or if its revision is not
   * `expectedRevision` (it changed since the user confirmed). Originals of
   * images on it stay in the asset library.
   */
  async deleteCanvas(canvasId: string, expectedRevision: number): Promise<{ objects: number }> {
    return this.deleteTx(["boards"], async (tx) => {
      const canvas = await req(tx.objectStore("canvases").get(canvasId) as IDBRequest<CanvasRecord | undefined>);
      if (!canvas) throw new Error(`canvas ${canvasId} not found`);
      const board = await req(tx.objectStore("boards").get(canvas.boardId) as IDBRequest<BoardRecord | undefined>);
      if (!board) throw new Error(`board ${canvas.boardId} not found`);
      if (board.canvasIds.length <= 1) throw new HierarchyError("A board needs at least one canvas. Delete the board instead.");
      const objects = await this.removeCanvas(tx, canvas, expectedRevision);
      tx.objectStore("boards").put({ ...board, canvasIds: board.canvasIds.filter((id) => id !== canvasId) });
      return { objects };
    });
  }

  /**
   * Delete a board with all its canvases, objects and views, in one
   * transaction. Refused for the workspace's only board, for the current
   * board, and if any canvas revision differs from `expected`.
   */
  async deleteBoard(boardId: string, expected: ReadonlyMap<string, number>): Promise<{ canvases: number; objects: number }> {
    return this.deleteTx(["workspaces", "boards"], async (tx) => {
      const board = await req(tx.objectStore("boards").get(boardId) as IDBRequest<BoardRecord | undefined>);
      if (!board) throw new Error(`board ${boardId} not found`);
      const ws = await req(tx.objectStore("workspaces").get(board.workspaceId) as IDBRequest<WorkspaceRecord | undefined>);
      if (!ws) throw new Error(`workspace ${board.workspaceId} not found`);
      if (ws.boardIds.length <= 1) throw new HierarchyError("A workspace needs at least one board.");
      let objects = 0;
      for (const cid of board.canvasIds) {
        const canvas = await req(tx.objectStore("canvases").get(cid) as IDBRequest<CanvasRecord | undefined>);
        if (!canvas) continue;
        const rev = expected.get(cid);
        if (rev === undefined) throw new RevisionConflictError(cid, -1, canvas.revision);
        objects += await this.removeCanvas(tx, canvas, rev);
      }
      tx.objectStore("boards").delete(boardId);
      tx.objectStore("workspaces").put({ ...ws, boardIds: ws.boardIds.filter((id) => id !== boardId) });
      return { canvases: board.canvasIds.length, objects };
    });
  }

  private async removeCanvas(tx: IDBTransaction, canvas: CanvasRecord, expectedRevision: number): Promise<number> {
    if (canvas.revision !== expectedRevision) throw new RevisionConflictError(canvas.id, expectedRevision, canvas.revision);
    const cur = await req(tx.objectStore("meta").get("current") as IDBRequest<CurrentMeta | undefined>);
    if (cur?.canvasId === canvas.id) throw new HierarchyError("The open canvas cannot be deleted. Switch to another canvas first.");
    const range = IDBKeyRange.bound([canvas.id, ""], [canvas.id, "￿"]);
    const n = await req(tx.objectStore("objects").count(range));
    tx.objectStore("objects").delete(range);
    tx.objectStore("frames").delete(range);
    tx.objectStore("canvasViews").delete(canvas.id);
    tx.objectStore("bookmarks").delete(canvas.id);
    tx.objectStore("canvases").delete(canvas.id);
    return n;
  }

  private async deleteTx<T>(extra: string[], body: (tx: IDBTransaction) => Promise<T>): Promise<T> {
    const tx = this.db.transaction([...extra, "canvases", "objects", "frames", "canvasViews", "bookmarks", "meta"], "readwrite", { durability: "strict" });
    const committed = done(tx);
    try {
      const result = await body(tx);
      await committed;
      return result;
    } catch (e) {
      try {
        tx.abort();
      } catch {
        // already finished
      }
      await committed.catch(() => undefined);
      throw e;
    }
  }

  /** Load one canvas's objects (lazily, per canvas) and its saved camera. */
  async loadCanvas(canvasId: string): Promise<LoadedCanvas> {
    const tx = this.db.transaction(["canvases", "objects", "frames", "canvasViews", "bookmarks"], "readonly");
    const canvas = await req(tx.objectStore("canvases").get(canvasId) as IDBRequest<CanvasRecord | undefined>);
    if (!canvas) throw new Error(`canvas ${canvasId} not found`);
    const range = IDBKeyRange.bound([canvasId, ""], [canvasId, "￿"]);
    const records = await req(tx.objectStore("objects").getAll(range) as IDBRequest<ObjectRecord[]>);
    const frames = await req(tx.objectStore("frames").getAll(range) as IDBRequest<FrameStoreRecord[]>);
    const camera = (await req(tx.objectStore("canvasViews").get(canvasId) as IDBRequest<StoredView | undefined>)) ?? null;
    const saved = await req(tx.objectStore("bookmarks").get(canvasId) as IDBRequest<{ items?: unknown } | undefined>);
    const skipped: string[] = [];
    const space = new FrameSpace();
    try {
      space.restore(frames);
    } catch (e) {
      // Damaged frames: objects that need them are skipped below; the rest still open.
      skipped.push(`frames: ${(e as Error).message}`);
    }
    const objects: CanvasObject[] = [];
    const kept: string[][] = [];
    for (const r of records) {
      try {
        const { object, lost } = salvageObject(r.data, space);
        objects.push(object);
        if (lost.length) kept.push(lost);
      } catch (e) {
        skipped.push(`${r.id}: ${(e as Error).message}`);
      }
    }
    return { canvas, objects, space, skipped, changed: salvageLine(canvas.name, kept), camera, bookmarks: readBookmarks(saved?.items) };
  }

  /**
   * Atomically apply object puts/deletes to a canvas, provided its stored
   * revision is still `expectedRevision`. Resolves with the new revision once
   * the transaction has committed (durability "strict").
   */
  async commit(canvasId: string, expectedRevision: number, puts: readonly CanvasObject[], deletes: readonly ObjectId[], frames: readonly FrameRecord[] = []): Promise<CommitResult> {
    const tx = this.db.transaction(["canvases", "objects", "frames"], "readwrite", { durability: "strict" });
    const committed = done(tx);
    try {
      const canvas = await req(tx.objectStore("canvases").get(canvasId) as IDBRequest<CanvasRecord | undefined>);
      if (!canvas) throw new Error(`canvas ${canvasId} not found`);
      if (canvas.revision !== expectedRevision) throw new RevisionConflictError(canvasId, expectedRevision, canvas.revision);
      const objects = tx.objectStore("objects");
      for (const f of frames) tx.objectStore("frames").put({ ...f, canvasId } satisfies FrameStoreRecord);
      // (some at a time, the page going on between: thousands at once held it up for half a second)
      for (let i = 0; i < puts.length; i += PUTS_AT_ONCE) {
        let last: IDBRequest | null = null;
        for (const o of puts.slice(i, i + PUTS_AT_ONCE)) last = objects.put({ canvasId, id: o.id, data: serializeObject(o) } satisfies ObjectRecord);
        if (last && i + PUTS_AT_ONCE < puts.length) await req(last);
      }
      for (const id of deletes) objects.delete([canvasId, id]);
      const count = await req(objects.count(IDBKeyRange.bound([canvasId, ""], [canvasId, "￿"])));
      const next: CanvasRecord = { ...canvas, revision: canvas.revision + 1, objectCount: count, updatedAt: Date.now() };
      tx.objectStore("canvases").put(next);
      await committed;
      return { revision: next.revision, puts: puts.length, deletes: deletes.length };
    } catch (e) {
      try {
        tx.abort();
      } catch {
        // already finished
      }
      await committed.catch(() => undefined);
      throw e;
    }
  }

  /**
   * Rename (`target` is a name) or remove (`target` is null) an in-canvas tag on the stored objects of every canvas except `skip`
   * (the open one is changed through its document, so it can be undone) (ADR 0070). `key` is the lower-cased tag. One transaction:
   * each touched canvas gets a new revision, so a tab that has it open sees the change as a commit from elsewhere.
   * Returns the canvases touched and how many objects changed.
   */
  /**
   * Point every instance of library asset `from` at `to`, on every canvas but `skip`: its file was changed outside the app (saved again by
   * the program it is worked on in) and is `to` now. A picture keeps its place and width and takes the new file's shape; a crop of the old
   * pixels goes. A text using it as its font takes the new font file. One transaction; returns the canvases touched and how many objects.
   */
  async retargetAssetInstances(from: string, to: string, size: { w: number; h: number }, skip: string | null): Promise<{ canvases: string[]; objects: number }> {
    const tx = this.db.transaction(["objects", "canvases"], "readwrite", { durability: "strict" });
    const committed = done(tx);
    try {
      const store = tx.objectStore("objects");
      const touched = new Set<string>();
      let n = 0;
      for (const rec of await req(store.index("assetId").getAll(from) as IDBRequest<ObjectRecord[]>)) {
        if (rec.canvasId === skip) continue;
        store.put({ ...rec, data: retargeted(rec.data as SerializedObject & Record<string, unknown>, to, size) } satisfies ObjectRecord);
        touched.add(rec.canvasId);
        n++;
      }
      for (const id of touched) {
        const canvas = await req(tx.objectStore("canvases").get(id) as IDBRequest<CanvasRecord | undefined>);
        if (canvas) tx.objectStore("canvases").put({ ...canvas, revision: canvas.revision + 1, updatedAt: Date.now() } satisfies CanvasRecord);
      }
      await committed;
      return { canvases: [...touched], objects: n };
    } catch (e) {
      try {
        tx.abort();
      } catch {
        // already finished
      }
      throw e;
    }
  }

  /**
   * Take library assets out of every canvas but `skip` (Delete everywhere): their pictures, players and cards are removed; a text that uses
   * one as its font keeps its words in the default font. One transaction; returns the canvases touched and how many objects changed.
   */
  async removeAssetInstances(hashes: readonly string[], skip: string | null): Promise<{ canvases: string[]; objects: number }> {
    const tx = this.db.transaction(["objects", "canvases"], "readwrite", { durability: "strict" });
    const committed = done(tx);
    try {
      const store = tx.objectStore("objects");
      const touched = new Map<string, number>(); // canvas → objects removed
      let n = 0;
      for (const hash of hashes) {
        for (const rec of await req(store.index("assetId").getAll(hash) as IDBRequest<ObjectRecord[]>)) {
          if (rec.canvasId === skip) continue;
          n++;
          if ((rec.data as { kind?: string }).kind === "text") {
            const { assetId: _font, ...rest } = rec.data as SerializedObject & { assetId?: string };
            store.put({ ...rec, data: rest as SerializedObject } satisfies ObjectRecord);
            touched.set(rec.canvasId, touched.get(rec.canvasId) ?? 0);
          } else {
            store.delete([rec.canvasId, rec.id]);
            touched.set(rec.canvasId, (touched.get(rec.canvasId) ?? 0) + 1);
          }
        }
      }
      for (const [id, removed] of touched) {
        const canvas = await req(tx.objectStore("canvases").get(id) as IDBRequest<CanvasRecord | undefined>);
        if (canvas) tx.objectStore("canvases").put({ ...canvas, objectCount: Math.max(0, canvas.objectCount - removed), revision: canvas.revision + 1, updatedAt: Date.now() } satisfies CanvasRecord);
      }
      await committed;
      return { canvases: [...touched.keys()], objects: n };
    } catch (e) {
      try {
        tx.abort();
      } catch {
        // already finished
      }
      await committed.catch(() => undefined);
      throw e;
    }
  }

  /**
   * The file names placed items keep as layer names, taken off these items on every canvas but `skip` (they have been hidden): `names`
   * is each one's name now. A name typed by hand stays. The open canvas is `skip`: it changes in memory and saves through its own writer,
   * so its revision is never moved under it (that save was refused as "changed elsewhere").
   */
  async forgetPlacedNames(names: ReadonlyMap<string, string>, skip: string | null): Promise<string[]> {
    const tx = this.db.transaction(["objects", "canvases"], "readwrite", { durability: "strict" });
    const committed = done(tx);
    const store = tx.objectStore("objects");
    const touched = new Set<string>();
    for (const [hash, now] of names) {
      for (const rec of await req(store.index("assetId").getAll(hash) as IDBRequest<ObjectRecord[]>)) {
        if (rec.canvasId === skip) continue;
        const d = rec.data as SerializedObject & { name?: string; autoName?: true; kind?: string };
        if (d.kind === "text" || d.name === undefined || !(d.autoName || d.name === now)) continue;
        const { name: _n, autoName: _a, ...rest } = d;
        store.put({ ...rec, data: rest as SerializedObject } satisfies ObjectRecord);
        touched.add(rec.canvasId);
      }
    }
    for (const id of touched) {
      const canvas = await req(tx.objectStore("canvases").get(id) as IDBRequest<CanvasRecord | undefined>);
      if (canvas) tx.objectStore("canvases").put({ ...canvas, revision: canvas.revision + 1, updatedAt: Date.now() });
    }
    await committed;
    return [...touched];
  }

  /** Every in-canvas tag of the workspace (ADR 0062), read from the objects' "tags" index. */
  async styleUses(skip: string | null): Promise<Map<string, Map<string, number>>> {
    const out = new Map<string, Map<string, number>>();
    await new Promise<void>((resolve, reject) => {
      const cur = this.db.transaction("objects", "readonly").objectStore("objects").openCursor();
      cur.onerror = () => reject(cur.error);
      cur.onsuccess = () => {
        const c = cur.result;
        if (!c) return resolve();
        const { canvasId, data } = c.value as { canvasId: string; data: Parameters<typeof linksOf>[0] };
        if (canvasId !== skip) for (const id of new Set(linksOf(data).map((l) => linkTo(l).style))) {
          const on = out.get(id) ?? out.set(id, new Map()).get(id)!;
          on.set(canvasId, (on.get(canvasId) ?? 0) + 1);
        }
        c.continue();
      };
    });
    return out;
  }

  async tagIndex(): Promise<Map<string, TagUse>> {
    const out = new Map<string, TagUse>();
    const tx = this.db.transaction("objects", "readonly");
    await new Promise<void>((resolve, reject) => {
      const cur = tx.objectStore("objects").index("tags").openCursor();
      cur.onsuccess = () => {
        const c = cur.result;
        if (!c) return resolve();
        const rec = c.value as { canvasId: string; data: { assetId?: string; tags?: string[] } };
        const label = (rec.data.tags ?? []).find((t) => t.toLowerCase() === String(c.key).toLowerCase()) ?? String(c.key);
        const k = String(c.key).toLowerCase();
        const e = out.get(k) ?? { label, objects: 0, canvases: new Set<string>(), assets: new Set<string>() };
        e.objects++;
        e.canvases.add(rec.canvasId);
        if (rec.data.assetId) e.assets.add(rec.data.assetId);
        out.set(k, e);
        c.continue();
      };
      cur.onerror = () => reject(cur.error);
    });
    return out;
  }

  async tagsOfAssetInstances(hash: string): Promise<Array<{ canvasId: string; tags: string[] }>> {
    const rows = await req(this.db.transaction("objects", "readonly").objectStore("objects").index("assetId").getAll(hash) as IDBRequest<ObjectRecord[]>);
    return rows.map((r) => ({ canvasId: r.canvasId, tags: (r.data as { tags?: string[] }).tags ?? [] }));
  }

  async changeObjectTag(key: string, target: string | null, skip: string | null): Promise<{ canvases: string[]; objects: number }> {
    const tx = this.db.transaction(["objects", "canvases"], "readwrite", { durability: "strict" });
    const committed = done(tx);
    try {
      const store = tx.objectStore("objects");
      const hits: ObjectRecord[] = [];
      await new Promise<void>((resolve, reject) => {
        const cur = store.index("tags").openCursor();
        cur.onsuccess = () => {
          const c = cur.result;
          if (!c) return resolve();
          const rec = c.value as ObjectRecord;
          if (tagIsOrUnder(String(c.key), key) && rec.canvasId !== skip && !hits.includes(rec)) hits.push(rec);
          c.continue();
        };
        cur.onerror = () => reject(cur.error);
      });
      const touched = new Set<string>();
      for (const rec of hits) {
        // The tag and the tags nested under it are renamed together (or removed together).
        const tags = ((rec.data as { tags?: string[] }).tags ?? []).flatMap((t) => (tagIsOrUnder(t, key) ? (target ? [renamedTag(t, key, target)!] : []) : [t]));
        const seen = new Set<string>();
        const next = tags.filter((t) => !seen.has(t.toLowerCase()) && !!seen.add(t.toLowerCase()));
        const { tags: _old, ...rest } = rec.data as SerializedObject & { tags?: string[] };
        store.put({ ...rec, data: (next.length ? { ...rest, tags: next } : rest) as SerializedObject } satisfies ObjectRecord);
        touched.add(rec.canvasId);
      }
      for (const id of touched) {
        const canvas = await req(tx.objectStore("canvases").get(id) as IDBRequest<CanvasRecord | undefined>);
        if (canvas) tx.objectStore("canvases").put({ ...canvas, revision: canvas.revision + 1, updatedAt: Date.now() } satisfies CanvasRecord);
      }
      await committed;
      return { canvases: [...touched], objects: hits.length };
    } catch (e) {
      try {
        tx.abort();
      } catch {
        // already finished
      }
      await committed.catch(() => undefined);
      throw e;
    }
  }

  /** Object tags stored in an older form are formatted once the way Obsidian writes them (ADR 0084); the touched canvases get a new revision. */
  async formatStoredTags(): Promise<void> {
    const tx = this.db.transaction(["objects", "canvases", "meta"], "readwrite");
    const committed = done(tx);
    try {
      const v = await req(tx.objectStore("meta").get("objectTagFormat") as IDBRequest<number | undefined>);
      if ((v ?? 0) < 1) {
        const rows = await req(tx.objectStore("objects").index("tags").getAll() as IDBRequest<ObjectRecord[]>);
        const touched = new Set<string>();
        const seen = new Set<string>();
        for (const rec of rows) {
          const key = `${rec.canvasId}/${rec.id}`;
          if (seen.has(key)) continue;
          seen.add(key);
          const old = (rec.data as { tags?: string[] }).tags ?? [];
          const next = formatTags(old.filter((t) => typeof t === "string")).slice(0, 50);
          if (next.length === old.length && next.every((t, i) => t === old[i])) continue;
          const { tags: _t, ...rest } = rec.data as SerializedObject & { tags?: string[] };
          tx.objectStore("objects").put({ ...rec, data: (next.length ? { ...rest, tags: next } : rest) as SerializedObject });
          touched.add(rec.canvasId);
        }
        for (const id of touched) {
          const canvas = await req(tx.objectStore("canvases").get(id) as IDBRequest<CanvasRecord | undefined>);
          if (canvas) tx.objectStore("canvases").put({ ...canvas, revision: canvas.revision + 1 });
        }
        tx.objectStore("meta").put(1, "objectTagFormat");
      }
      await committed;
    } catch (e) {
      try {
        tx.abort();
      } catch {
        // already finished
      }
      await committed.catch(() => undefined);
      throw e;
    }
  }

  /** Read back a canvas revision (used to report "verified"). */
  async revision(canvasId: string): Promise<number | undefined> {
    return (await this.canvas(canvasId))?.revision;
  }

  /** Save a canvas's bookmarks with the frames they need that are not stored yet (same rules as the view). */
  async saveBookmarks(canvasId: string, items: readonly Bookmark[], frames: readonly FrameRecord[] = [], dropFrames: readonly string[] = []): Promise<void> {
    const tx = this.db.transaction(["bookmarks", "frames"], "readwrite");
    for (const f of frames) tx.objectStore("frames").put({ ...f, canvasId } satisfies FrameStoreRecord);
    for (const id of dropFrames) tx.objectStore("frames").delete([canvasId, id]);
    tx.objectStore("bookmarks").put({ canvasId, items });
    await done(tx);
  }

  /**
   * Save the view (with the frames it needs that are not stored yet) without touching the canvas revision.
   * `dropFrames`: frames nothing refers to any more, removed in the same transaction as the new view.
   */
  async saveCamera(canvasId: string, camera: StoredView, frames: readonly FrameRecord[] = [], dropFrames: readonly string[] = []): Promise<void> {
    const tx = this.db.transaction(["canvasViews", "frames"], "readwrite");
    for (const f of frames) tx.objectStore("frames").put({ ...f, canvasId } satisfies FrameStoreRecord);
    for (const id of dropFrames) tx.objectStore("frames").delete([canvasId, id]);
    tx.objectStore("canvasViews").put(camera, canvasId);
    await done(tx);
  }
}

/**
 * A stored object pointed at library asset `to` (with `size` pixels) instead of the one it used: a picture keeps its place and width and
 * takes the new shape (a crop of the old pixels goes); a text keeps its words in the new font file.
 */
export function retargeted<T extends Record<string, unknown>>(data: T, to: string, size: { w: number; h: number }): T {
  if (data["kind"] !== "image" || data["page"]) return { ...data, assetId: to }; // (a note's card keeps its own size: it lays out the new version)
  const { crop: _c, ...rest } = data as Record<string, unknown>;
  const same = data["pixelW"] === size.w && data["pixelH"] === size.h;
  const w = data["w"] as number;
  return { ...(same ? data : rest), assetId: to, pixelW: size.w, pixelH: size.h, ...(same ? {} : { h: (w * size.h) / size.w }) } as unknown as T;
}
