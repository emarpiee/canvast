import type { Session } from "../app/session";
import type { AssetLibrary } from "../assets/asset-library";
import { type AssetField, type AssetFolder, type CatalogEntry, meta } from "../assets/asset-catalog";
import { fileInLibrary } from "../app/library-filing";
import type { SettingsStore } from "../settings/settings";
import { noteKindOf, withoutComments } from "../notes/note-file";
import { autoDates, firstHeading, stampNote } from "../notes/note-dates";
import { type Task, readTasks } from "./tasks";
import { isBoard } from "./kanban";
import { type Calendar, readCalendar } from "./ics";
import { splitFrontmatter, withFrontmatter } from "../notes/frontmatter";
import { sha256Hex } from "../assets/sha256";
import { type Day, dayOfNote } from "./dates";

/**
 * What the planner knows of the workspace: every note (its folder, tags and properties, from the library, which reads nothing), and
 * what is written in them (their tasks; which are boards), and every calendar (`.ics`). Files are read once each: an item is its bytes
 * (a change is a new item), so what was read of a hash is never out of date, and after a change only the new items are read. Hidden
 * items are left out unless the library shows them.
 */

export type RowKind = "note" | "board" | "calendar";

interface UndoStep {
  name: string;
  before: string | null;
  after: string | null;
  group?: string;
  /** A file made or deleted: its folder, where an undo or a redo makes it again. */
  folderId?: string | null;
  /** A file renamed: its name before (`name` is its name after); its words are not touched. */
  from?: string;
}

/**
 * A file's words as an undo compares them: without the modified date a save stamps in (the same words saved a minute later are the
 * same words), so a change is taken back however long after its save.
 */
function bare(name: string, text: string): string {
  const kind = noteKindOf(name);
  if (kind !== "md") return text;
  // (stamped as a save stamps it, then its created and modified dates left out: one stamp may have them, the words before it not)
  const { props, body } = splitFrontmatter(stampNote(kind, text, 0, 0));
  const { created, modified } = autoDates();
  const kept = (props ?? []).filter((p) => !p.key || ![created, modified].some((k) => k.toLowerCase() === p.key!.toLowerCase()));
  return kept.length ? withFrontmatter(body, kept) : body;
}

export interface Row {
  hash: string;
  name: string;
  /** Its name without the extension. */
  title: string;
  kind: RowKind;
  folderId: string | null;
  tags: string[];
  fields: AssetField[];
  /** When this version was saved (ms). */
  at: number;
  size: number;
  favorite: boolean;
  /** A hidden item (listed while the hidden items are open). */
  hidden?: boolean;
}

export interface PlannerDeps {
  session: Session;
  assets: AssetLibrary;
  settings: SettingsStore;
}

/** A note bigger than this is listed, never read for tasks (a log, a data file). */
const READ_MAX = 2 * 1024 * 1024;
const READ_AT_ONCE = 8;
/** A moment the app is idle (a frame at most later where the browser has no idle time to tell). */
const idle = (): Promise<void> => new Promise((r) => ("requestIdleCallback" in window ? requestIdleCallback(() => r(), { timeout: 100 }) : setTimeout(r, 0)));
/** How long a file saved here is shown as saved while the library does not list it yet. */
const WRITTEN_KEEP_MS = 30_000;
/** How many changes undo can take back. */
const UNDO_MAX = 100;
/** How many versions' words are kept read. */
const TEXTS_KEPT = 64;
/** A calendar file: `.ics`, or a calendar a workspace folder once saved as `….ics.calendar` (its type made up its ending). */
export const isCalendarName = (name: string): boolean => /\.ics(\.calendar)?$/i.test(name);
const titleOf = (name: string): string => name.replace(/\.(md|markdown|txt|ics(\.calendar)?)$/i, "");
const SNIPPET = 220;

/** What is kept of a file's text. */
interface Facts {
  tasks: Task[];
  board: boolean;
  /** Its first words (the list's second line), without its properties and marks. */
  snippet: string;
  /** How many words it holds (its properties left out): the status bar's. */
  words: number;
  calendar?: Calendar;
  /** The day it is the note of: its name (`2026-12-20.md`), or its first heading (a day's note renamed from it: "Sunday, 20 December 2026"). */
  day?: Day;
  /** Its first heading ("" when none). */
  heading?: string;
}


function factsOf(row: Pick<Row, "name" | "title">, text: string): Facts {
  if (isCalendarName(row.name)) return { tasks: [], board: false, snippet: "", words: 0, calendar: readCalendar(text, row.title) };
  const md = noteKindOf(row.name) === "md";
  const body = md ? splitFrontmatter(text).body : text;
  const snippet = withoutComments(body).slice(0, SNIPPET * 3).replace(/^#{1,6}\s+.*$/m, "").replace(/[#>*_`~[\]|-]+/g, " ").replace(/\s+/g, " ").trim().slice(0, SNIPPET);
  const day = md ? dayOfNote(row.title, body) : undefined;
  const heading = md ? firstHeading(text) : "";
  const words = body.match(/[\p{L}\p{N}][\p{L}\p{N}'’-]*/gu)?.length ?? 0;
  // (a kanban's cards are cards, not tasks: they are not listed with the tasks nor shown on the calendar)
  const board = md && isBoard(text);
  return { tasks: md && !board ? readTasks(text) : [], board, snippet, words, ...(day ? { day } : {}), ...(heading ? { heading } : {}) };
}

export class PlannerStore {
  rows: Row[] = [];
  folders: AssetFolder[] = [];
  /** Read once: its first full read has ended. */
  ready = false;
  /** What was read of each file (its text is not kept: a library of many notes stays small in memory). */
  private readonly read = new Map<string, Facts>();
  private readonly listeners = new Set<() => void>();
  private loading: Promise<void> | null = null;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private stopFollow: (() => void) | null = null;

  constructor(readonly deps: PlannerDeps) {}

  /** Follow the library: read again a moment after it changes (while anyone listens). */
  subscribe(fn: () => void): () => void {
    this.listeners.add(fn);
    this.stopFollow ??= this.deps.session.subscribeAssets((_metaOnly, usageOnly, saved) => {
      // (a file this store saved: its row and words are known already, the library is not listed again for it)
      if (usageOnly || (saved && this.savingFrom.has(saved.from))) return;
      this.soon();
    });
    return () => {
      this.listeners.delete(fn);
      if (!this.listeners.size) {
        this.stopFollow?.();
        this.stopFollow = null;
      }
    };
  }

  private soon(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => void ((this.timer = null), this.refresh()), 250);
  }

  /**
   * Read the library again (and the new items in it). A call while one runs gets the read after it, which sees what changed since: a
   * file just made is listed when the promise ends (the running read's end came before it, and a new calendar was not there yet).
   */
  refresh(): Promise<void> {
    if (this.loading) {
      const after = (): Promise<void> => {
        this.next = null;
        return this.refresh();
      };
      return (this.next ??= this.loading.then(after, after));
    }
    this.loading = this.load().finally(() => (this.loading = null));
    return this.loading;
  }
  private next: Promise<void> | null = null;

  private async load(): Promise<void> {
    const catalog = this.deps.session.catalog;
    if (!catalog) return;
    const listing = await catalog.list().catch(() => null);
    if (!listing) return;
    const showHidden = this.deps.assets.revealing;
    const rows: Row[] = [];
    for (const e of listing.entries as Array<CatalogEntry & { present: boolean }>) {
      if (e.state !== "active" || !e.present) continue;
      const m = meta(e);
      if (m.hidden && !showHidden) continue;
      const cal = isCalendarName(e.name);
      if (!cal && !noteKindOf(e.name)) continue;
      rows.push({ hash: e.hash, name: e.name, title: titleOf(e.name), kind: cal ? "calendar" : "note", folderId: m.folderIds[0] ?? null, tags: m.tags, fields: m.fields, at: e.importedAt, size: e.size, favorite: m.favorite, ...(m.hidden ? { hidden: true } : {}) });
    }
    // (a file saved here and not listed yet, or listed by its version before the save, as a listing read while it was saved has it:
    // it stays as saved, never gone from the lists for a moment; the library is read again until it lists it)
    // (every row listed by that name is looked at: a listing read during the save can have its old version and its new one both)
    for (const [key, w] of [...this.written]) {
      const same = rows.filter((r) => r.name.toLowerCase() === key);
      const saved = same.find((r) => r.hash === w.row.hash);
      const newer = same.some((r) => r.hash !== w.was && r.hash !== w.row.hash);
      if (newer || Date.now() - w.when > WRITTEN_KEEP_MS) {
        this.written.delete(key);
        continue;
      }
      // (the version saved stands for them all: the old one is dropped, the saved one listed once)
      for (const r of same) if (r !== saved) rows.splice(rows.indexOf(r), 1);
      if (saved) {
        this.written.delete(key);
        continue;
      }
      rows.push(w.row);
      this.soon();
    }
    // read what is new (a few at a time), let go of what is gone; a calendar whatever its size (its events are the page)
    const wanted = rows.filter((r) => (r.size <= READ_MAX || r.kind === "calendar") && !this.read.has(r.hash));
    // (the first read, of every note, is told as it goes and runs in the moments the app is idle: opening the app stays smooth)
    for (let i = 0; i < wanted.length; i += READ_AT_ONCE) {
      if (!this.ready) {
        this.progress = { done: i, total: wanted.length };
        for (const fn of [...this.progressFns]) fn(this.progress);
        await idle();
      }
      await Promise.all(wanted.slice(i, i + READ_AT_ONCE).map(async (r) => this.read.set(r.hash, factsOf(r, (await this.readSaved(r.hash)) ?? ""))));
    }
    this.progress = null;
    const live = new Set(rows.map((r) => r.hash));
    for (const k of [...this.read.keys()]) if (!live.has(k)) this.read.delete(k);
    for (const k of [...this.allWords.keys()]) if (!live.has(k)) this.allWords.delete(k);
    // (a version gone is remembered by its name: a write asked for it goes to the file's version now, see current)
    for (const r of this.rows) if (!live.has(r.hash)) this.gone.set(r.hash, r.name);
    for (const r of rows) if (r.kind === "note" && this.read.get(r.hash)?.board) r.kind = "board";
    rows.sort((a, b) => b.at - a.at);
    // (a file renamed since, here, in the Library or on the disk: what undo keeps of it follows its new name)
    const was = new Map(this.rows.map((r) => [r.hash, r.name]));
    for (const r of rows) {
      const old = was.get(r.hash);
      if (old && old !== r.name) this.renamedTo(old, r.name);
    }
    this.rows = rows;
    this.folders = listing.folders;
    this.ready = true;
    for (const fn of [...this.listeners]) fn();
  }

  /** Files saved here, by name (lower case): the row saved and the version it replaced, until the library lists it. */
  private readonly written = new Map<string, { row: Row; was: string; when: number }>();
  /** Names of versions replaced since (a note saved elsewhere, its properties adopted when made). */
  private readonly gone = new Map<string, string>();
  /** The version of this file now: `hash` itself, or the file of its name when it was saved again since (null: it is not in the library). */
  async current(hash: string): Promise<string | null> {
    if (!this.row(hash)) await this.refresh();
    if (this.row(hash)) return hash;
    const name = this.gone.get(hash);
    return (name && this.named(name)?.hash) || null;
  }
  row(hash: string): Row | undefined {
    return this.rows.find((r) => r.hash === hash);
  }
  /** The file's text now: a change not saved yet (`edit`), else read from the library (null: it cannot be read). */
  async readText(hash: string): Promise<string | null> {
    const name = this.row(hash)?.name ?? this.gone.get(hash);
    const waiting = name ? this.pending.get(name.toLowerCase()) : undefined;
    if (waiting !== undefined) return waiting;
    return this.readSaved(hash);
  }
  private async readSaved(hash: string): Promise<string | null> {
    // (a version never changes, its hash is its words: the kanban or a page drawn again on each change reads it once, not from the disk each time)
    const kept = this.texts.get(hash);
    if (kept !== undefined) return kept;
    const rec = await this.deps.assets.record(hash).catch(() => undefined);
    const text = rec ? await rec.blob.text().catch(() => null) : null;
    if (text !== null && text.length <= READ_MAX) {
      this.texts.set(hash, text);
      if (this.texts.size > TEXTS_KEPT) this.texts.delete(this.texts.keys().next().value!);
    }
    return text;
  }
  /** The words of the versions read last, by hash (at most TEXTS_KEPT). */
  private readonly texts = new Map<string, string>();
  /** The name a note is listed by: its title property (Settings > Notes), else its first heading, else its file name. */
  titleOf(row: Row): string {
    const key = this.deps.settings.get("notes.titleKey").trim().toLowerCase();
    const prop = key ? row.fields.find((f) => f.key.toLowerCase() === key) : undefined;
    return (prop?.items?.[0] ?? prop?.value ?? "").trim() || this.read.get(row.hash)?.heading || row.title;
  }
  words(hash: string): number {
    return this.read.get(hash)?.words ?? 0;
  }
  snippet(hash: string): string {
    return this.read.get(hash)?.snippet ?? "";
  }
  tasksOf(hash: string): Task[] {
    return this.read.get(hash)?.tasks ?? [];
  }
  /** Every task, with its note. */
  allTasks(): Array<{ row: Row; task: Task }> {
    return this.rows.filter((r) => r.kind !== "calendar").flatMap((row) => this.tasksOf(row.hash).map((task) => ({ row, task })));
  }
  calendarOf(hash: string): Calendar | null {
    return this.read.get(hash)?.calendar ?? null;
  }
  calendars(): Array<{ row: Row; calendar: Calendar }> {
    return this.rows.filter((r) => r.kind === "calendar").flatMap((row) => {
      const calendar = this.calendarOf(row.hash);
      return calendar ? [{ row, calendar }] : [];
    });
  }
  /** The day's note: named for the day, or headed with it (renamed from its heading), the newest when there are more. */
  dayNote(day: Day): Row | undefined {
    return this.rows.find((r) => r.kind === "note" && this.read.get(r.hash)?.day === day);
  }
  /** The day a note is the note of, if it is one. */
  dayOf(hash: string): Day | undefined {
    return this.read.get(hash)?.day;
  }
  /** The note named `name`, the newest when there are more. */
  named(name: string): Row | undefined {
    const n = name.toLowerCase();
    return this.rows.find((r) => r.name.toLowerCase() === n);
  }

  /**
   * The file's new text saved as its new version (a note's modified date stamped as a save in the editor does): its new hash, or null
   * when it could not be. What was read is known at once (no reading again).
   */
  async write(hash: string, text: string, fromEdit = false): Promise<string | null> {
    const row = this.row(hash);
    if (!row) return null;
    const kind = noteKindOf(row.name);
    const out = kind ? stampNote(kind, text, undefined, Date.now()) : text;
    const type = row.kind === "calendar" ? "text/calendar" : "text/markdown";
    this.savingFrom.add(hash);
    const to = await this.deps.session.saveVersion(hash, new File([out], row.name, { type })).finally(() => this.savingFrom.delete(hash));
    if (!to) return null;
    if (out.length <= READ_MAX) this.texts.set(to, out); // (its words known: never read back to be drawn)
    if (this.allWords.size) this.allWords.set(to, out.toLowerCase());
    const facts = factsOf(row, out);
    // (a change made while this one was saved is what shows: its facts stay)
    const waiting = fromEdit ? this.pending.get(row.name.toLowerCase()) : undefined;
    this.read.set(to, waiting !== undefined && waiting !== text ? factsOf(row, waiting) : facts);
    if (to !== hash) {
      this.gone.set(hash, row.name);
      const r = { ...row, hash: to, at: Date.now(), size: out.length, kind: row.kind === "calendar" ? row.kind : facts.board ? "board" : "note" } satisfies Row;
      this.rows = [r, ...this.rows.filter((x) => x.hash !== hash)];
      this.written.set(row.name.toLowerCase(), { row: r, was: hash, when: Date.now() });
    }
    for (const fn of [...this.listeners]) fn();
    return to;
  }

  /** Each note's words in lower case, for the search: read once per version, only once a search asks (then kept while it is in the library). */
  private readonly allWords = new Map<string, string>();
  private wordsRun: Promise<void> | null = null;
  /** A note's text in lower case (undefined: not read yet: `readWords` reads them). */
  textOf(hash: string): string | undefined {
    return this.allWords.get(hash);
  }
  /** Read the words of every note not read yet (a few at a time, when the app is idle); `then` when they are. */
  readWords(then: () => void): void {
    this.wordsRun ??= (async () => {
      const todo = this.rows.filter((r) => r.kind !== "calendar" && r.size <= READ_MAX && !this.allWords.has(r.hash));
      for (let i = 0; i < todo.length; i += READ_AT_ONCE) {
        await idle();
        await Promise.all(todo.slice(i, i + READ_AT_ONCE).map(async (r) => this.allWords.set(r.hash, ((await this.readSaved(r.hash)) ?? "").toLowerCase())));
      }
    })().finally(() => {
      this.wordsRun = null;
      then();
    });
  }
  /** How far the first read is (null: not reading), and who is told as it goes. */
  progress: { done: number; total: number } | null = null;
  readonly progressFns = new Set<(p: { done: number; total: number }) => void>();
  /** Versions being saved by this store: the library's news of them is not news here. */
  private readonly savingFrom = new Set<string>();
  /** Changes shown and not saved yet, by file name (lower case): the text each file is to have. */
  private readonly pending = new Map<string, string>();
  /** The edits of a file, one after the other (each sees the one before), and its saves, one after the other. */
  private applying: Promise<unknown> = Promise.resolve();
  private readonly saving = new Map<string, Promise<string | null>>();

  /**
   * Change a file's text at once: `fn` gets its text now (with the changes before it, saved or not) and gives the new text (null: it
   * cannot be done, `same`: nothing to do). Everything showing it is drawn again at once from the new text; the file is saved after,
   * in order, the changes made meanwhile saved together. Resolves once it is saved: the new hash, or "gone", "same", "failed".
   */
  /** The changes made here, to take back (undo) and to make again (redo): a file's words before and after each (null: no file, made or deleted). */
  private readonly undos: UndoStep[] = [];
  private readonly redos: UndoStep[] = [];
  get canUndo(): boolean {
    return this.undos.length > 0;
  }
  get canRedo(): boolean {
    return this.redos.length > 0;
  }
  /**
   * The last change taken back (`redo`: the last one taken back made again): its file gets its words from before, if it still has the
   * words the change gave it. Changed since (in the notes editor, on another device): nothing is done and that is said.
   */
  async undo(redo = false): Promise<{ ok: true; name: string } | { ok: false; why: string }> {
    const from = redo ? this.redos : this.undos;
    const last = from.at(-1);
    if (!last) return { ok: false, why: redo ? "Nothing to redo." : "Nothing to undo." };
    // (one action's changes together: a card moved to another kanban is two files, a few tasks changed at once their notes)
    const steps: typeof from = [];
    while (from.length && (steps.length === 0 || (last.group !== undefined && from.at(-1)!.group === last.group))) steps.push(from.pop()!);
    // (on the other side at once, as it shows at once: a redo pressed right after an undo finds it, its save still on the way)
    const to = redo ? this.undos : this.redos;
    to.push(...[...steps].reverse());
    for (const step of steps) {
      const row = this.named(step.name);
      const [now, then] = redo ? [step.before, step.after] : [step.after, step.before];
      const r = await this.undoStep(step, row, now, then, redo);
      if (!r?.ok) {
        // (what could not be taken back stays where it was; what was, is kept to be made again)
        const left = steps.slice(steps.indexOf(step));
        for (const x of left) if (to.includes(x)) to.splice(to.indexOf(x), 1);
        from.push(...left.reverse());
        if (step.from !== undefined) return { ok: false, why: `“${titleOf(redo ? step.from : step.name)}” could not be renamed ${redo ? "again" : "back"}: another file has that name.` };
        return { ok: false, why: !row && now !== null ? `“${step.name}” is not in the library any more.` : row && now === null ? `“${titleOf(step.name)}” is back already.` : r && r.why === "refused" ? `“${titleOf(step.name)}” changed since: not ${redo ? "redone" : "undone"}.` : "It could not be saved." };
      }
    }
    return { ok: true, name: last.name };
  }

  /** One step taken back or made again: words changed, a file made again (`then` its words) or deleted (when it has the words it was made with). */
  private async undoStep(step: UndoStep, row: Row | undefined, now: string | null, then: string | null, redo: boolean): Promise<{ ok: boolean; why?: string } | null> {
    if (step.from !== undefined) {
      // (a rename: the file under its name of now gets its name of then)
      const [has, gets] = redo ? [step.from, step.name] : [step.name, step.from];
      const r = this.named(has);
      if (!r) return null;
      if (this.named(gets) && this.named(gets)!.hash !== r.hash) return { ok: false, why: "refused" };
      return (await this.rename(r.hash, gets, false)) ? { ok: true } : { ok: false, why: "failed" };
    }
    if (now === null) return row ? null : (await this.create(step.name, then!, step.folderId ?? null, false)) ? { ok: true } : { ok: false, why: "failed" };
    if (!row) return null;
    // (its words as the change left them, whatever the save stamped in since)
    if (then !== null) return this.edit(row.hash, (text) => (bare(row.name, text) === bare(row.name, now) ? then : null), false);
    // (deleted only as it was: words written in it since keep it, and that is said)
    if (bare(row.name, (await this.readText(row.hash)) ?? "") !== bare(row.name, now)) return { ok: false, why: "refused" };
    return (await this.remove(row.hash, false)) ? { ok: true } : { ok: false, why: "failed" };
  }
  /** A note, kanban or calendar deleted (to the library's trash), kept for undo unless `record` is false: whether it was. */
  async remove(hash: string, record = true): Promise<boolean> {
    const row = this.row(hash);
    if (!row) return false;
    const text = record ? await this.readText(hash) : null;
    const folderId = row.folderId;
    if (!(await this.deps.session.deleteAsset(hash))) return false;
    if (record && text !== null) this.record({ name: row.name, before: text, after: null, folderId });
    await this.refresh();
    return true;
  }
  /** What undo and redo keep of a file follows its new name. */
  private renamedTo(from: string, to: string): void {
    const f = from.toLowerCase();
    for (const st of [...this.undos, ...this.redos]) {
      if (st.name.toLowerCase() === f) st.name = to;
      if (st.from?.toLowerCase() === f) st.from = to;
    }
  }
  /**
   * A file renamed (the name asked for, cleaned by the library's rules), kept for undo unless `record` is false: its name now, or null
   * when it could not be.
   */
  async rename(hash: string, name: string, record = true): Promise<string | null> {
    const row = this.row(hash);
    if (!row) return null;
    if (!(await this.deps.session.renameAssets([{ hash, name }]))) return null;
    await this.refresh();
    const now = this.row(hash)?.name ?? this.named(name)?.name ?? name;
    this.renamedTo(row.name, now);
    if (record && now !== row.name) this.record({ name: now, before: null, after: null, from: row.name });
    return now;
  }
  private record(step: UndoStep): void {
    this.undos.push(step);
    if (this.undos.length > UNDO_MAX) this.undos.shift();
    this.redos.length = 0;
  }
  /** `record`: kept for undo (a text: kept with the other changes of the same action, taken back together); false: an undo's own. */
  edit(asked: string, fn: (text: string) => string | null, record: boolean | string = true): Promise<{ ok: true; hash: string; same?: boolean } | { ok: false; why: "gone" | "refused" | "failed" }> {
    const applied = this.applying.then(async () => {
      const name = this.row(asked)?.name ?? this.gone.get(asked) ?? this.row((await this.current(asked)) ?? "")?.name;
      if (!name) return { ok: false as const, why: "gone" as const };
      const key = name.toLowerCase();
      const row = this.named(name)!;
      const text = this.pending.get(key) ?? (await this.readSaved(row.hash));
      if (text === null) return { ok: false as const, why: "gone" as const };
      const next = fn(text);
      if (next === null) return { ok: false as const, why: "refused" as const };
      if (next === text) return { ok: true as const, hash: row.hash, same: true };
      // (each change kept for undo: its file's words before and after; a new change ends what could be redone)
      if (record) this.record({ name, before: text, after: next, ...(typeof record === "string" ? { group: record } : {}) });
      this.pending.set(key, next);
      this.read.set(row.hash, factsOf(row, next));
      for (const f of [...this.listeners]) f();
      return { ok: true as const, key, name };
    });
    this.applying = applied.catch(() => undefined);
    return applied.then(async (a) => {
      if (!a.ok || !("key" in a)) return a;
      const { key, name } = a as { key: string; name: string };
      // (one save at a time for a file; a save started after others takes the text of all of them)
      const before = this.saving.get(key) ?? Promise.resolve(null);
      const saved = before.then(async () => {
        const want = this.pending.get(key);
        const row = this.named(name);
        if (want === undefined) return row?.hash ?? null; // (saved already, with an earlier change's save)
        if (!row) return null;
        const to = await this.write(row.hash, want, true);
        if (this.pending.get(key) === want) this.pending.delete(key);
        return to;
      });
      this.saving.set(key, saved.catch(() => null));
      const to = await saved;
      if (this.pending.get(key) === undefined) this.saving.delete(key);
      return to ? { ok: true as const, hash: to } : { ok: false as const, why: "failed" as const };
    });
  }

  /** The notes being made by `ensure`, by name: a second ask while one is made waits for it. */
  private readonly making = new Map<string, Promise<string | null>>();
  /**
   * The note of this name (the inbox, a day's note: `find`), made only when there is none: its hash. Never a second one: it waits for the
   * library's notes to be listed (the first read runs in idle moments, and a note asked for before would not be seen), looks in a listing
   * read now, makes one at a time, and a note the library had already by that name (the new one renamed for it) is used, the new one let go.
   */
  async ensure(name: string, text: string, find: () => Row | undefined = () => this.named(name)): Promise<string | null> {
    const key = name.toLowerCase();
    const busy = this.making.get(key);
    if (busy) return busy;
    const work = (async (): Promise<string | null> => {
      while (!this.ready) await (this.loading ?? this.refresh());
      const had = find();
      if (had) return had.hash;
      await this.refresh(); // (a listing read now: a note listed since, from another device or window, is found)
      const now = find();
      if (now) return now.hash;
      const hash = await this.create(name, text, null, false);
      if (!hash) return null;
      if ((this.row(hash)?.name ?? name).toLowerCase() !== key) {
        // (the library had a file of that name the listing did not show: that one is the note, the copy made goes)
        await this.refresh();
        const theirs = find();
        if (theirs && theirs.hash !== hash) {
          await this.remove(hash, false);
          return theirs.hash;
        }
      }
      this.record({ name: this.row(hash)?.name ?? name, before: null, after: (await this.readText(hash)) ?? text });
      return hash;
    })().finally(() => this.making.delete(key));
    this.making.set(key, work);
    return work;
  }

  /** A new file in the library (a note into `folderId`, else where new notes go: Settings > Notes): its hash. */
  async create(name: string, text: string, folderId: string | null = null, keep = true, hidden = false): Promise<string | null> {
    // (one at a time: two made at once, as by quick clicks, were given one name and the same words, so one file, listed twice)
    const turn = this.creating.then(() => this.createNow(name, text, folderId, keep, hidden));
    this.creating = turn.catch(() => null);
    return turn;
  }
  private creating: Promise<unknown> = Promise.resolve();
  private async createNow(asked: string, text: string, folderId: string | null, keep: boolean, hidden: boolean): Promise<string | null> {
    const { session, assets, settings } = this.deps;
    const catalog = session.catalog;
    if (session.editor.blockEdit() || !catalog) return null;
    if (hidden && !assets.revealing) return null; // (a hidden note only while the hidden items are open: never left out in plain sight)
    // (a new file never takes a name listed: the next free one, by the listing read now)
    await this.refresh();
    const ext = asked.slice(asked.lastIndexOf("."));
    const base = asked.slice(0, -ext.length).replace(/ \d+$/, "");
    let name = asked;
    for (let i = 2; this.named(name); i++) name = `${base} ${i}${ext}`;
    const type = isCalendarName(name) ? "text/calendar" : "text/markdown";
    let out = noteKindOf(name) ? stampNote(noteKindOf(name)!, text, Date.now(), Date.now()) : text;
    // (a new file is a new item: never one the library has, nor a deleted one brought back with its old name, for having the same words)
    while (await catalog.entry(await sha256Hex(new TextEncoder().encode(out).buffer as ArrayBuffer)).catch(() => undefined)) out += "\n";
    const { record } = await assets.importFileDetailed(new File([out], name, { type }), false);
    if (noteKindOf(name)) await session.adoptNoteProps(record.hash);
    // (a hidden note is hidden before anything else: if that fails, the note made goes again)
    if (hidden && !(await session.organize((c) => c.updateMeta(record.hash, { hidden: true }), "Hidden"))) {
      await session.deleteAsset(record.hash);
      return null;
    }
    if (folderId) await session.organize((c) => c.updateMeta(record.hash, { addFolders: [folderId] }), "File a note");
    else await fileInLibrary(session, record.hash, settings.get("notes.folder"), []);
    const facts = factsOf({ name, title: titleOf(name) }, out);
    this.read.set(record.hash, facts);
    await this.refresh();
    // (adopting its properties may have saved it again, and the desktop's workspace folder lists it by the file it wrote: the version
    // now, with what was read of it, so it is shown at once: a new calendar's events, a note's tasks)
    const now = this.row(record.hash) ? record.hash : (this.named(name)?.hash ?? record.hash);
    if (now !== record.hash && !this.read.has(now)) {
      this.read.set(now, facts);
      for (const fn of [...this.listeners]) fn();
    }
    // (kept for undo with the words it has now, its properties adopted: an undo deletes it only while it still has them)
    if (keep) this.record({ name: this.row(now)?.name ?? name, before: null, after: (await this.readText(now)) ?? out, folderId });
    return now;
  }
}
