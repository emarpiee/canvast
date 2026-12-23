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
  /** Who made it, when it was not the person: an AI agent's session. Each undoes its own steps. */
  readonly by?: string;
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
  /** Never the same for two documents, nor for two states of one: what is kept of a document by its revision is never taken for another's. */
  private static changes = 0;
  revision = ++DocumentStore.changes;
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

  /** What follows saved styles, as a change leaves it: an item put on a sheet of another mode, or a sheet given one (src/app/style-commands.ts). */
  static follow: (doc: DocumentStore, next: readonly CanvasObject[]) => readonly CanvasObject[] = (_d, next) => next;
  /** Who works now: "" the person, else an AI agent's session (src/canvas/focus.ts says). */
  static actor: () => string = () => "";
  /** Where the last step of who works now is in a stack; -1: none. */
  private static own(stack: readonly Transaction[]): number {
    const by = DocumentStore.actor();
    for (let i = stack.length - 1; i >= 0; i--) if ((stack[i]!.by ?? "") === by) return i;
    return -1;
  }

  get canUndo(): boolean {
    return DocumentStore.own(this.undoStack) >= 0;
  }

  /** The step the next undo would take back (a panel that remakes its own last step finds out here whether it is still the last one). */
  get lastTransaction(): Transaction | undefined {
    return this.undoStack[DocumentStore.own(this.undoStack)];
  }

  get canRedo(): boolean {
    return DocumentStore.own(this.redoStack) >= 0;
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
    next = DocumentStore.follow(this, next);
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
  /** The name of the last change kept (undefined: none). */
  get lastLabel(): string | undefined {
    return this.undoStack.at(-1)?.label;
  }
  get historySteps(): number {
    return this.undoStack.length + this.redoStack.length;
  }

  /** Validate and apply a transaction atomically, recording it for undo. */
  commit(tx: Transaction): void {
    if (tx.after.size === 0) return;
    edited(`canvas: ${tx.label}`);
    this.applyStates(tx.after, tx.before);
    const by = DocumentStore.actor();
    if (by) tx = { ...tx, by };
    this.undoStack.push(tx);
    this.hold(tx, 1);
    if (this.undoStack.length > HISTORY_LIMIT) this.hold(this.undoStack.shift()!, -1);
    // (what this one undid is gone; what another did, undone, is theirs to do again)
    for (let i = this.redoStack.length - 1; i >= 0; i--) if ((this.redoStack[i]!.by ?? "") === by) this.hold(this.redoStack.splice(i, 1)[0]!, -1);
    while (this.undoStack.length > 1 && this.heldBytes > HISTORY_BYTES) this.hold(this.undoStack.shift()!, -1);
    this.emit("do", new Set(tx.after.keys()));
  }

  /**
   * Bring objects up to date with the saved style they follow: without a step to undo while there is no history (right after a canvas was
   * opened), else as a step, because one recorded earlier, by whoever, would no longer find the objects as it left them.
   */
  refit(label: string, next: readonly CanvasObject[]): void {
    if (this.historySteps) return this.commit(this.transaction(label, next));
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

  /** The last step of who works now, taken back. What another changed since stays as they left it. */
  /** The steps of who works now after `mark` (their last one before; undefined: from the first), oldest first. */
  private since(mark: Transaction | undefined): Transaction[] {
    const by = DocumentStore.actor(), from = mark ? this.undoStack.indexOf(mark) : -1;
    return this.undoStack.filter((tx, i) => i > from && (tx.by ?? "") === by);
  }

  /** Those steps as one, so one undo takes back all of them. */
  joinSince(mark: Transaction | undefined, label: string): void {
    const steps = this.since(mark), last = steps.at(-1);
    if (!last || steps.length < 2) return;
    const before = new Map<ObjectId, CanvasObject | null>(), after = new Map<ObjectId, CanvasObject | null>();
    for (const tx of steps) {
      for (const [id, o] of tx.before) if (!before.has(id)) before.set(id, o);
      for (const [id, o] of tx.after) after.set(id, o);
    }
    for (const id of [...after.keys()]) if ((after.get(id) ?? null) === (before.get(id) ?? null)) (after.delete(id), before.delete(id)); // (made and gone again)
    for (const tx of steps) this.hold(tx, -1);
    const one: Transaction = { label, before, after, ...(last.by ? { by: last.by } : {}) }, gone = new Set(steps), at = this.undoStack.indexOf(last);
    const kept = this.undoStack.filter((tx, i) => i === at || !gone.has(tx));
    this.undoStack.splice(0, this.undoStack.length, ...kept.flatMap((tx) => (tx !== last ? [tx] : after.size ? [one] : [])));
    if (after.size) this.hold(one, 1);
  }

  /** Those steps taken back, not to be done again: how many. */
  dropSince(mark: Transaction | undefined): number {
    const steps = this.since(mark).length, by = DocumentStore.actor();
    for (let i = 0; i < steps; i++) this.undo();
    for (let i = this.redoStack.length - 1; i >= 0; i--) if ((this.redoStack[i]!.by ?? "") === by) this.hold(this.redoStack.splice(i, 1)[0]!, -1);
    return steps;
  }

  undo(): Transaction | null {
    return this.step(this.undoStack, this.redoStack, "undo");
  }

  redo(): Transaction | null {
    return this.step(this.redoStack, this.undoStack, "redo");
  }

  private step(from: Transaction[], to: Transaction[], what: "undo" | "redo"): Transaction | null {
    for (let i = DocumentStore.own(from); i >= 0; i = DocumentStore.own(from)) {
      const tx = from[i]!, [target, expected] = what === "undo" ? [tx.before, tx.after] : [tx.after, tx.before];
      // (with steps of others after it, some of its items may not be as it left them, or hold what another put there: those are left)
      const free = i === from.length - 1 && [...expected].every(([id, o]) => (this.objects.get(id) ?? null) === o);
      const part = free ? tx : this.partOf(tx, target, expected);
      from.splice(i, 1);
      this.hold(tx, -1);
      if (!part) continue;
      edited(`canvas: ${what} ${tx.label}`);
      const [now, was] = what === "undo" ? [part.before, part.after] : [part.after, part.before];
      this.applyStates(now, was);
      to.push(part);
      this.hold(part, 1);
      this.emit(what, new Set(now.keys()));
      return part;
    }
    return null;
  }
  private partOf(tx: Transaction, target: Transaction["after"], expected: Transaction["after"]): Transaction | null {
    const ids = new Set([...expected].filter(([id, o]) => (this.objects.get(id) ?? null) === o).map(([id]) => id));
    const goes = [...ids].filter((id) => target.get(id) === null), held = new Set<ObjectId>();
    if (goes.length) for (const o of this.objects.values()) if (!ids.has(o.id)) for (const up of [o.parent, o.attachmentTargetId]) if (up) held.add(up);
    for (const id of goes) if (held.has(id)) ids.delete(id);
    // (nor is an item put back on a sheet that has gone)
    for (const id of [...ids]) { const up = target.get(id)?.parent; if (up !== undefined && !this.objects.has(up) && !target.get(up)) ids.delete(id); }
    const only = (m: Transaction["after"]): Map<ObjectId, CanvasObject | null> => new Map([...m].filter(([id]) => ids.has(id)));
    return ids.size ? { ...tx, before: only(tx.before), after: only(tx.after) } : null;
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

  /** All objects, unordered. */
  all(): IterableIterator<CanvasObject> {
    return this.objects.values();
  }

  private emit(source: ChangeSource, changed: ChangedIds): void {
    this.revision = ++DocumentStore.changes;
    this.sortedCache = null;
    for (const fn of this.listeners) fn(source, changed);
  }
}
