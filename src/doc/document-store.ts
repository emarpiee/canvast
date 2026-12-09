import { edited } from "../commands/guard";
import { FrameSpace } from "../core/frames";
import type { CanvasObject, ObjectId } from "./model";
import { homeObject, validateObject, worldForm } from "./model";
import { withDerived } from "./boolean-group";
import { withShapeTexts } from "./text-in-shape";
import { withBalloonLinks } from "./balloon-link";
import { withAutoLayout } from "./auto-layout";

/**
 * The authoritative document: a set of canvas objects keyed by stable id.
 *
 * Lifecycle: input → transient preview (never stored here) → transaction →
 * validation → atomic mutation → listeners (index/render/persistence).
 *
 * A transaction is a patch of before/after states per object id (null =
 * absent). Undo applies the before states, so it is exact and never relies on
 * re-deriving geometry.
 */
export interface Transaction {
  readonly label: string;
  readonly before: ReadonlyMap<ObjectId, CanvasObject | null>;
  readonly after: ReadonlyMap<ObjectId, CanvasObject | null>;
}

export type ChangeSource = "do" | "undo" | "redo" | "load";

/** Ids whose state changed, or null when the whole document was replaced. */
export type ChangedIds = ReadonlySet<ObjectId> | null;

const HISTORY_LIMIT = 500;
/** What the undo history may hold, about, however few steps that is (a step's objects are kept whole, before and after). */
// (undo of big edits keeps fewer steps: the history lives in memory beside the canvas's pictures and the Library's thumbnails)
const HISTORY_BYTES = 64 * 2 ** 20;

/** An object's point arrays: what steps can share (a move keeps them), so the history counts each once (B57). */
function arraysOf(o: CanvasObject): Array<{ length: number }> {
  if (o.kind === "stroke") return [o.points];
  if (o.kind === "text") return [o.inShape?.n, o.onPath?.n].filter((a) => a !== undefined);
  if (o.kind === "path") return [...o.sub, ...(o.base ?? [])].map((sp) => sp.n);
  return [];
}

/** What an object holds beside its point arrays. */
const fixedBytes = (o: CanvasObject): number => 300 + (o.kind === "text" ? o.md.length * 2 : 0);

export class DocumentStore {
  private readonly objects = new Map<ObjectId, CanvasObject>();
  private readonly undoStack: Transaction[] = [];
  private readonly redoStack: Transaction[] = [];
  /** How many history steps hold each point array, and about what the history holds in all: kept as steps come and go, never walked again. */
  private held = new Map<object, number>();
  private heldBytes = 0;
  private readonly listeners = new Set<(source: ChangeSource, changed: ChangedIds) => void>();
  private sortedCache: CanvasObject[] | null = null;
  revision = 0;
  /** Coordinate frames of this document's objects (ADR 0014); replaced on load. */
  space = new FrameSpace();

  get(id: ObjectId): CanvasObject | undefined {
    return this.objects.get(id);
  }

  get size(): number {
    return this.objects.size;
  }

  /** Objects in paint order (ascending z, id as tie-breaker). */
  ordered(): readonly CanvasObject[] {
    if (!this.sortedCache) {
      this.sortedCache = [...this.objects.values()].sort((a, b) => a.z - b.z || (a.id < b.id ? -1 : 1));
    }
    return this.sortedCache;
  }

  topZ(): number {
    const o = this.ordered();
    return o.length ? o[o.length - 1]!.z : 0;
  }

  get canUndo(): boolean {
    return this.undoStack.length > 0;
  }

  /** The step the next undo would take back (a panel that remakes its own last step finds out here whether it is still the last one). */
  get lastTransaction(): Transaction | undefined {
    return this.undoStack[this.undoStack.length - 1];
  }

  get canRedo(): boolean {
    return this.redoStack.length > 0;
  }

  subscribe(fn: (source: ChangeSource, changed: ChangedIds) => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  /**
   * Tell the listeners that what the given objects look like or measure has changed without their data changing (a font arrived): the
   * index, the tiles and the lists read them again. Nothing is stored or put on the undo stack.
   */
  refresh(ids: ReadonlySet<ObjectId>): void {
    if (ids.size) this.emit("load", ids);
  }

  /** Build a transaction that replaces/creates `next` objects and deletes `removed` ids. */
  transaction(label: string, next: readonly CanvasObject[], removed: readonly ObjectId[] = []): Transaction {
    // Sheets with auto layout that the change reaches lay out what is on them again (ADR 0186), before what follows from where things are.
    next = withAutoLayout(this, next, removed);
    // The results of boolean groups that the change reaches are brought up to date in the same transaction (ADR 0103).
    ({ next, removed } = withDerived(this, next, removed));
    ({ next, removed } = withBalloonLinks(this, next, removed)); // (and the connectors of the balloons it changes)
    next = withShapeTexts(this, next, removed); // (and the words inside the shapes it changes)
    const before = new Map<ObjectId, CanvasObject | null>();
    const after = new Map<ObjectId, CanvasObject | null>();
    for (const o of next) {
      before.set(o.id, this.objects.get(o.id) ?? null);
      after.set(o.id, o);
    }
    for (const id of removed) {
      before.set(id, this.objects.get(id) ?? null);
      after.set(id, null);
    }
    return { label, before, after };
  }

  /** About what the undo history holds in memory, and how many steps. */
  historyBytes(): number {
    return this.heldBytes;
  }
  get historySteps(): number {
    return this.undoStack.length + this.redoStack.length;
  }

  /** Validate and apply a transaction atomically, recording it for undo. */
  commit(tx: Transaction): void {
    if (tx.after.size === 0) return;
    edited(`canvas: ${tx.label}`);
    this.applyStates(tx.after, tx.before);
    this.undoStack.push(tx);
    this.hold(tx, 1);
    if (this.undoStack.length > HISTORY_LIMIT) this.hold(this.undoStack.shift()!, -1);
    for (const t of this.redoStack.splice(0)) this.hold(t, -1);
    while (this.undoStack.length > 1 && this.heldBytes > HISTORY_BYTES) this.hold(this.undoStack.shift()!, -1);
    this.emit("do", new Set(tx.after.keys()));
  }

  /**
   * Change objects without a step to undo (what a saved style they follow now says, right after a canvas was opened): only while there is
   * no history, because a step recorded earlier would no longer find the objects as it left them.
   */
  refit(next: readonly CanvasObject[]): void {
    if (this.undoStack.length || this.redoStack.length) throw new Error("refit needs an empty history");
    const after = new Map<ObjectId, CanvasObject | null>(next.map((o) => [o.id, o]));
    this.applyStates(after, new Map(next.map((o) => [o.id, this.objects.get(o.id) ?? null])));
    this.emit("do", new Set(after.keys()));
  }

  /**
   * Change objects without a step to undo, in the history too (a library item replaced by its new version): `fn` gives an object's new
   * state, or the same object. Every state the undo and redo steps hold is changed alike (the same state to the same new one), so the steps
   * still find the objects as they left them and never bring the old version back.
   */
  remap(fn: (o: CanvasObject) => CanvasObject): void {
    const memo = new Map<CanvasObject, CanvasObject>();
    const map = (o: CanvasObject): CanvasObject => {
      let n = memo.get(o);
      if (!n) memo.set(o, (n = fn(o)));
      if (n !== o) validateObject(n);
      return n;
    };
    const changed = new Set<ObjectId>();
    for (const [id, o] of this.objects) {
      const n = map(o);
      if (n !== o) (this.objects.set(id, n), changed.add(id));
    }
    for (const tx of [...this.undoStack, ...this.redoStack])
      for (const m of [tx.before, tx.after] as Map<ObjectId, CanvasObject | null>[]) for (const [id, o] of m) if (o) m.set(id, map(o));
    this.held.clear();
    this.heldBytes = 0;
    for (const tx of [...this.undoStack, ...this.redoStack]) this.hold(tx, 1);
    if (changed.size) this.emit("do", changed);
  }

  /** Count a step into the history (`d` 1) or out of it (-1). */
  private hold(tx: Transaction, d: 1 | -1): void {
    this.heldBytes += d * 200;
    for (const m of [tx.before, tx.after]) for (const o of m.values()) {
      if (!o) continue;
      this.heldBytes += d * fixedBytes(o);
      for (const a of arraysOf(o)) {
        const n = (this.held.get(a) ?? 0) + d;
        if (n === 0 || (n === 1 && d === 1)) this.heldBytes += d * a.length * 8;
        if (n) this.held.set(a, n);
        else this.held.delete(a);
      }
    }
  }

  undo(): Transaction | null {
    const tx = this.undoStack.pop();
    if (!tx) return null;
    edited(`canvas: undo ${tx.label}`);
    this.applyStates(tx.before, tx.after);
    this.redoStack.push(tx);
    this.emit("undo", new Set(tx.before.keys()));
    return tx;
  }

  redo(): Transaction | null {
    const tx = this.redoStack.pop();
    if (!tx) return null;
    edited(`canvas: redo ${tx.label}`);
    this.applyStates(tx.after, tx.before);
    this.undoStack.push(tx);
    this.emit("redo", new Set(tx.after.keys()));
    return tx;
  }

  /**
   * Replace the whole document (snapshot load), each object in the frame that suits it. Clears history.
   * `space`: the frames the objects were stored in (they keep them); without it a new tree is made and
   * objects in world-frame (absolute) form are re-expressed exactly.
   */
  load(objects: readonly CanvasObject[], space?: FrameSpace): void {
    for (const o of objects) validateObject(o);
    this.space = space ?? new FrameSpace();
    this.objects.clear();
    for (const o of objects) this.objects.set(o.id, homeObject(o.frame && o.frame.space !== this.space ? worldForm(o) : o, this.space));
    this.undoStack.length = 0;
    this.redoStack.length = 0;
    this.held.clear();
    this.heldBytes = 0;
    this.emit("load", null);
  }

  private applyStates(
    target: ReadonlyMap<ObjectId, CanvasObject | null>,
    expected: ReadonlyMap<ObjectId, CanvasObject | null>,
  ): void {
    // Validate everything first so a bad state never half-applies.
    for (const [id, o] of target) {
      if (o) {
        if (o.id !== id) throw new Error(`transaction id mismatch ${id}`);
        validateObject(o);
      }
      const current = this.objects.get(id) ?? null;
      if (current !== expected.get(id)) throw new Error(`stale transaction for ${id}`);
    }
    for (const [id, o] of target) {
      if (o) this.objects.set(id, o);
      else this.objects.delete(id);
    }
  }

  /**
   * Every object state the document can still return to without storage:
   * the current objects plus all states held by undo and redo. These are the
   * live roots for asset garbage collection.
   */
  *retainedObjects(): IterableIterator<CanvasObject> {
    yield* this.objects.values();
    for (const tx of [...this.undoStack, ...this.redoStack]) {
      for (const o of tx.before.values()) if (o) yield o;
      for (const o of tx.after.values()) if (o) yield o;
    }
  }

  /**
   * Another store's changes, as that store made them (the copy the picture is drawn from off the page, render/scene-worker.ts): no history,
   * nothing worked out again, no check (the other store checked them).
   */
  mirror(next: readonly CanvasObject[], removed: readonly ObjectId[]): void {
    for (const id of removed) this.objects.delete(id);
    for (const o of next) this.objects.set(o.id, o);
    this.emit("load", new Set([...removed, ...next.map((o) => o.id)]));
  }

  /** All objects, unordered. */
  all(): IterableIterator<CanvasObject> {
    return this.objects.values();
  }

  private emit(source: ChangeSource, changed: ChangedIds): void {
    this.revision++;
    this.sortedCache = null;
    for (const fn of this.listeners) fn(source, changed);
  }
}
