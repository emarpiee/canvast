import type { Session } from "../app/session";
import type { AssetLibrary } from "../assets/asset-library";
import { type AssetField, type AssetFolder, type CatalogEntry, meta } from "../assets/asset-catalog";
import { fileInLibrary } from "../app/library-filing";
import type { SettingsStore } from "../settings/settings";
import { noteKindOf, withoutComments } from "../notes/note-file";
import { autoDates, firstHeading, stampNote } from "../notes/note-dates";
import { type Task, readTasks } from "./tasks";
import { boardTitle, isBoard } from "./kanban";
import { type Calendar, readCalendar } from "./ics";
import { splitFrontmatter, withFrontmatter } from "../notes/frontmatter";
import { sha256Hex } from "../assets/sha256";
import { sameOnDisk, splitName } from "../doc/file-names";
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
/** Notes read at a time while the app opens: each is a few calls to the desktop app's main process, so 8 at a time took 6 s for 2,500 notes (B86). */
const READ_AT_ONCE = 64;
/** A moment the app is idle (a frame at most later where the browser has no idle time to tell). */
const idle = (): Promise<void> => new Promise((r) => ("requestIdleCallback" in window ? requestIdleCallback(() => r(), { timeout: 100 }) : setTimeout(r, 0)));
/** How long a file saved here is shown as saved while the library does not list it yet. */
const WRITTEN_KEEP_MS = 30_000;
/** The hash a new file is listed by until the library has it. */
const TEMP = "new:";
const isTemp = (hash: string): boolean => hash.startsWith(TEMP);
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
  /** A kanban's title, written in it (its file's name is another thing). */
  title?: string;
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
  const title = board ? boardTitle(text) : "";
  return { tasks: md && !board ? readTasks(text) : [], board, snippet, words, ...(day ? { day } : {}), ...(heading ? { heading } : {}), ...(title ? { title } : {}) };
}

export class PlannerStore {
  rows: Row[] = [];
  folders: AssetFolder[] = [];
  /** Read once: its first full read has ended. */
  ready = false;
  /** Listed: the files are known (names, folders, tags), their words maybe not read yet (`ready`). */
  listed = false;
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
    // (the first time, the notes are listed before their words are read: the Notes view's list shows at once, B86; tasks, kanbans and
    // the calendar wait for the words, which they are made of)
    if (!this.ready && !this.listed) {
      this.rows = [...rows].sort((a, b) => b.at - a.at);
      this.folders = listing.folders;
      this.listed = true;
      for (const fn of [...this.listeners]) fn();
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
    // (here, not before the reading above: what was made, saved or deleted while this ran is in it)
    this.merge(rows);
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

  /**
   * A listing brought up to what was done here meanwhile. A file saved or made and not listed yet, or listed by a version before the
   * save: it stays as saved, never gone from the lists for a moment, and the library is read again until it lists it. A file is known by
   * its versions as well as its name: the workspace folder may write it under another name a moment after it is made ("Plan 2.md" as
   * "plan_2.md"), and the two are one file, listed once under its new name.
   */
  private merge(rows: Row[]): void {
    for (const r of [...rows]) if (this.leaving.has(r.hash)) rows.splice(rows.indexOf(r), 1);
    for (const [key, w] of [...this.written]) {
      const ours = (r: Row): boolean => r.hash === w.row.hash || w.was.has(r.hash);
      const same = rows.filter((r) => ours(r) || r.name.toLowerCase() === key);
      const saved = same.find((r) => r.hash === w.row.hash);
      const newer = same.some((r) => !ours(r));
      if (!saved && (newer || (!isTemp(w.row.hash) && Date.now() - w.when > WRITTEN_KEEP_MS))) {
        this.written.delete(key);
        continue;
      }
      // (the version saved stands for the ones before it)
      for (const r of same) if (w.was.has(r.hash) && r !== saved) rows.splice(rows.indexOf(r), 1);
      if (saved) {
        this.written.delete(key);
        continue;
      }
      const name = same[0]?.name ?? w.row.name;
      rows.push(name === w.row.name ? w.row : { ...w.row, name, title: titleOf(name) });
      this.soon();
    }
  }
  /** Files being deleted, by hash: gone from the lists at once, whatever a listing read meanwhile says. */
  private readonly leaving = new Set<string>();
  /** Files saved or made here, by name (lower case): the row and the versions it replaced, until the library lists it. */
  private readonly written = new Map<string, { row: Row; was: Set<string>; when: number }>();
  /** The row saved (or made) in place of the version `was`, and of those before it not listed yet. */
  private wrote(row: Row, was: string): void {
    const key = row.name.toLowerCase();
    const before = new Set([...(this.written.get(key)?.was ?? []), was]);
    before.delete(row.hash);
    this.written.set(key, { row, was: before, when: Date.now() });
  }
  /** Files renamed since, by their name before (lower case): what still asks for them by it finds them. */
  private readonly renames = new Map<string, string>();
  private nameNow(name: string): string {
    for (let n = 0; n < 20; n++) {
      const to = this.renames.get(name.toLowerCase());
      if (to === undefined || this.rows.some((r) => r.name.toLowerCase() === name.toLowerCase())) break;
      name = to;
    }
    return name;
  }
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
    // (a new file asked for by the hash it was listed by before it was made)
    return this.rows.find((r) => r.hash === hash) ?? (isTemp(hash) && this.gone.has(hash) ? this.named(this.gone.get(hash)!) : undefined);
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
    if (rec && text !== null) this.deps.session.noteWordsRead(hash, rec.name, text); // (read once: the links' index takes them from here, B86)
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
    const read = this.read.get(row.hash);
    // (a kanban's title is in its words, read now: the library's copy of its properties follows a moment later)
    return read?.title || (prop?.items?.[0] ?? prop?.value ?? "").trim() || read?.heading || row.title;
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
    const n = this.nameNow(name).toLowerCase();
    return this.rows.find((r) => r.name.toLowerCase() === n);
  }
  /** The file of this name, however a disk writes it ("My list.md" is "my_list.md" in a workspace folder with clean file names). */
  like(name: string): Row | undefined {
    const { stem, ext } = splitName(name);
    return this.named(name) ?? this.rows.find((r) => {
      const x = splitName(r.name);
      return x.ext.toLowerCase() === ext.toLowerCase() && sameOnDisk(x.stem, stem);
    });
  }
  /** What a file is called in the view: a kanban's title, else its file's name. */
  label(row: Row): string {
    return row.kind === "board" ? this.titleOf(row) : row.title;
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
    const cur = this.row(hash) ?? row; // (renamed while it was saved: its name now)
    if (out.length <= READ_MAX) this.texts.set(to, out); // (its words known: never read back to be drawn)
    if (this.allWords.size) this.allWords.set(to, out.toLowerCase());
    const facts = factsOf(cur, out);
    // (a change made while this one was saved is what shows: its facts stay)
    const waiting = fromEdit ? this.pending.get(cur.name.toLowerCase()) : undefined;
    this.read.set(to, waiting !== undefined && waiting !== text ? factsOf(cur, waiting) : facts);
    if (to !== hash) {
      this.gone.set(hash, cur.name);
      const r = { ...cur, hash: to, at: Date.now(), size: out.length, kind: cur.kind === "calendar" ? cur.kind : facts.board ? "board" : "note" } satisfies Row;
      this.rows = [r, ...this.rows.filter((x) => x.hash !== hash)];
      this.wrote(r, hash);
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
    await this.removing;
    const from = redo ? this.redos : this.undos;
    const last = from.at(-1);
    console.info("diag undo", redo, from.length, JSON.stringify(last ?? null));
    if (!last) return { ok: false, why: redo ? "Nothing to redo." : "Nothing to undo." };
    // (one action's changes together: a card moved to another kanban is two files, a few tasks changed at once their notes)
    const steps: typeof from = [];
    while (from.length && (steps.length === 0 || (last.group !== undefined && from.at(-1)!.group === last.group))) steps.push(from.pop()!);
    // (on the other side at once, as it shows at once: a redo pressed right after an undo finds it, its save still on the way)
    const to = redo ? this.undos : this.redos;
    to.push(...[...steps].reverse());
    // (several deleted files come back together, shown at once, not one after the other)
    if (steps.length > 1 && steps.every((x) => (redo ? x.before : x.after) === null)) {
      const back = await Promise.all(steps.map(async (x) => {
        await this.saving.get(this.nameNow(x.name).toLowerCase());
        return (await this.undoStep(x, this.named(x.name), null, redo ? x.after : x.before))?.ok === true;
      }));
      const left = steps.filter((_, n) => !back[n]);
      for (const x of left) if (to.includes(x)) to.splice(to.indexOf(x), 1);
      from.push(...[...left].reverse());
      return left.length ? { ok: false, why: `${left.map((x) => `“${this.called(x)}”`).join(", ")} could not be brought back.` } : { ok: true, name: this.called(last) };
    }
    for (const step of steps) {
      // (a file made or deleted: once its making or its last save is done)
      if (step.before === null || step.after === null) await this.saving.get(this.nameNow(step.name).toLowerCase());
      const row = this.named(step.name);
      const [now, then] = redo ? [step.before, step.after] : [step.after, step.before];
      console.info("diag current", step.name, row?.hash, JSON.stringify(row ? await this.readText(row.hash) : null), this.pending.has(step.name.toLowerCase()));
      const r = await this.undoStep(step, row, now, then);
      console.info("diag result", JSON.stringify(r));
      if (!r?.ok) {
        // (what could not be taken back stays where it was; what was, is kept to be made again)
        const left = steps.slice(steps.indexOf(step));
        for (const x of left) if (to.includes(x)) to.splice(to.indexOf(x), 1);
        from.push(...left.reverse());
        return { ok: false, why: !row && now !== null ? `“${this.called(step)}” is not in the library any more.` : row && now === null ? `“${this.called(step)}” is back already.` : r && r.why === "refused" ? `“${this.called(step)}” changed since: not ${redo ? "redone" : "undone"}.` : "It could not be saved." };
      }
    }
    return { ok: true, name: this.called(last) };
  }

  /** One step taken back or made again: words changed, a file made again (`then` its words) or deleted (when it has the words it was made with). */
  private async undoStep(step: UndoStep, row: Row | undefined, now: string | null, then: string | null): Promise<{ ok: boolean; why?: string } | null> {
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
    return (await this.removeAll([hash], record)) === 1;
  }
  /** Several files deleted, gone from the lists together and taken back by one undo: how many were. */
  async removeAll(hashes: readonly string[], record = true): Promise<number> {
    // (their tabs in the Notes view closed first, words not saved asked about: one kept open keeps them all; one saved meanwhile is a new
    // version, deleted by its name)
    const names = [...new Set(hashes.flatMap((h) => this.row(h)?.name ?? []))];
    if (this.letGo && names.length && !(await this.letGo(names))) return 0;
    hashes = names.flatMap((n) => this.named(n)?.hash ?? []);
    const work = this.removeNow(hashes, record);
    // (they are gone from the lists before they are deleted: an undo asked for meanwhile waits, or it would miss the ones still to go)
    const mine = Promise.all([this.removing, work]).then(() => undefined, () => undefined);
    this.removing = mine;
    const done = await work;
    await this.refresh();
    for (const h of done) this.leaving.delete(h);
    return done.length;
  }
  private removing: Promise<void> = Promise.resolve();
  /** Asked before notes are deleted here (the Notes view's tabs of them closed): whether to go on. */
  letGo: ((names: readonly string[]) => Promise<boolean>) | null = null;
  /** The versions deleted. */
  private async removeNow(hashes: readonly string[], record: boolean): Promise<string[]> {
    const going: Array<{ row: Row; text: string | null }> = [];
    for (const name of new Set(hashes.flatMap((h) => this.row(h)?.name ?? []))) {
      // (being made or saved: its file first)
      await this.saving.get(this.nameNow(name).toLowerCase());
      const row = this.named(name);
      if (row) going.push({ row, text: record ? await this.readText(row.hash) : null });
    }
    // (gone from the lists at once, deleted after)
    for (const { row } of going) (this.leaving.add(row.hash), this.written.delete(row.name.toLowerCase()));
    this.rows = this.rows.filter((r) => !this.leaving.has(r.hash));
    for (const fn of [...this.listeners]) fn();
    const group = going.length > 1 ? { group: `remove:${Date.now()}:${Math.random()}` } : {};
    const done: string[] = [];
    for (const { row, text } of going) {
      if (!(await this.deps.session.deleteAsset(row.hash).catch(() => null))) {
        this.leaving.delete(row.hash);
        continue;
      }
      done.push(row.hash);
      if (text !== null) this.record({ name: row.name, before: text, after: null, folderId: row.folderId, ...group });
    }
    return done;
  }
  /** What an undo step's file is called: a kanban's title, else its file's name. */
  private called(step: UndoStep): string {
    const text = step.after ?? step.before ?? "";
    return (isBoard(text) && boardTitle(text)) || titleOf(step.name);
  }
  /** What is kept of a file by its name (its undo steps, its changes not saved yet and their saves) follows its new one. */
  private renamedTo(from: string, to: string): void {
    const f = from.toLowerCase(), t = to.toLowerCase();
    if (f !== t) {
      this.renames.delete(t);
      this.renames.set(f, to);
      const follow = <T>(m: Map<string, T>): void => {
        const v = m.get(f);
        if (v !== undefined) (m.delete(f), m.set(t, v));
      };
      follow(this.pending);
      follow(this.saving);
      follow(this.written);
    }
    for (const st of [...this.undos, ...this.redos]) if (st.name.toLowerCase() === f) st.name = to;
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
      const { name } = a as { name: string };
      // (one save at a time for a file; a save started after others takes the text of all of them)
      const keyNow = (): string => this.nameNow(name).toLowerCase(); // (renamed on the way: what is kept by its name has moved)
      const before = this.saving.get(keyNow()) ?? Promise.resolve(null);
      const saved = before.then(async () => {
        const want = this.pending.get(keyNow());
        const row = this.named(name);
        if (want === undefined) return row?.hash ?? null; // (saved already, with an earlier change's save)
        if (!row) return null;
        const to = await this.write(row.hash, want, true);
        if (this.pending.get(keyNow()) === want) this.pending.delete(keyNow());
        return to;
      });
      this.saving.set(keyNow(), saved.catch(() => null));
      const to = await saved;
      if (this.pending.get(keyNow()) === undefined) this.saving.delete(keyNow());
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
  async ensure(name: string, text: string, find: () => Row | undefined = () => this.like(name)): Promise<string | null> {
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

  /**
   * A new file in the library (a note into `folderId`, else where new notes go: Settings > Notes): its hash once made. It is listed at
   * once, with its words (`shown` gets the hash it is listed by meanwhile, to show it): changes made to it before the library has it
   * are shown at once and saved into it once made. Its name must be free (the kanbans' and notes' names are made so).
   */
  async create(name: string, text: string, folderId: string | null = null, keep = true, hidden = false, shown?: (hash: string) => void): Promise<string | null> {
    const { session, assets } = this.deps;
    if (session.editor.blockEdit() || !session.catalog) return null;
    if (hidden && !assets.revealing) return null; // (a hidden note only while the hidden items are open: never left out in plain sight)
    const key = name.toLowerCase();
    const out = noteKindOf(name) ? stampNote(noteKindOf(name)!, text, Date.now(), Date.now()) : text;
    const temp = `${TEMP}${++this.made}`;
    const row: Row = { hash: temp, name, title: titleOf(name), kind: isCalendarName(name) ? "calendar" : "note", folderId, tags: [], fields: [], at: Date.now(), size: out.length, favorite: false, ...(hidden ? { hidden } : {}) };
    const facts = factsOf(row, out);
    if (facts.board) row.kind = "board";
    this.read.set(temp, facts);
    this.texts.set(temp, out);
    this.rows = [row, ...this.rows];
    this.written.delete(key);
    this.wrote(row, temp); // (a listing read meanwhile does not have it: it stays listed)
    for (const fn of [...this.listeners]) fn();
    shown?.(temp);
    // (kept for undo before its changes: undone, they go first, then the file. Its words are the ones made, once it is)
    const step: UndoStep | null = keep ? { name, before: null, after: out, folderId } : null;
    if (step) this.record(step);
    // (its changes wait for it, then are saved into it: see edit)
    const making = this.makeNow(row, out, step);
    const mine = making.catch(() => null);
    this.saving.set(key, mine);
    const hash = await making.catch((e: unknown) => (console.error("A new file could not be made:", e), null));
    for (const [k, v] of [...this.saving]) if (v === mine) this.saving.delete(k);
    if (!hash) {
      // (not made: it goes from the lists, and its changes and its undo step with it)
      const at = step ? this.undos.indexOf(step) : -1;
      if (at >= 0) this.undos.splice(at, 1);
      this.rows = this.rows.filter((r) => r.hash !== temp);
      if (this.written.get(key)?.row === row) this.written.delete(key);
      this.pending.delete(key);
      for (const fn of [...this.listeners]) fn();
    }
    this.read.delete(temp);
    this.texts.delete(temp);
    return hash;
  }
  private made = 0;
  private async makeNow(row: Row, text: string, step: UndoStep | null): Promise<string | null> {
    const { session, assets, settings } = this.deps;
    const { name, folderId, hidden } = row;
    const catalog = session.catalog!;
    const type = isCalendarName(name) ? "text/calendar" : "text/markdown";
    let out = text;
    // (a new file is a new item: never one the library has, nor a deleted one brought back with its old name, for having the same words)
    while (await catalog.entry(await sha256Hex(new TextEncoder().encode(out).buffer as ArrayBuffer)).catch(() => undefined)) out += "\n";
    const { record } = await assets.importFileDetailed(new File([out], name, { type }), false);
    // (listed by its file from here, in place of the row shown meanwhile, before anything renames or files it)
    const made: Row = { ...row, hash: record.hash, size: out.length };
    const facts = this.read.get(row.hash) ?? factsOf(row, out);
    this.read.set(record.hash, facts);
    this.texts.set(record.hash, out);
    this.rows = [made, ...this.rows.filter((r) => r.hash !== row.hash && r.hash !== record.hash)];
    this.gone.set(row.hash, name);
    this.wrote(made, row.hash);
    for (const fn of [...this.listeners]) fn();
    if (noteKindOf(name)) await session.adoptNoteProps(record.hash);
    // (a hidden note is hidden before anything else: if that fails, the note made goes again)
    if (hidden && !(await session.organize((c) => c.updateMeta(record.hash, { hidden: true }), "Hidden"))) {
      await session.deleteAsset(record.hash);
      this.written.delete(name.toLowerCase());
      this.rows = this.rows.filter((r) => r.hash !== record.hash);
      return null;
    }
    if (folderId) await session.organize((c) => c.updateMeta(record.hash, { addFolders: [folderId] }), "File a note");
    else await fileInLibrary(session, record.hash, settings.get("notes.folder"), []);
    await this.refresh();
    // (adopting its properties may have saved it again, and the desktop's workspace folder lists it by the file it wrote: the version
    // now, with what was read of it, so it is shown at once: a new calendar's events, a note's tasks)
    const now = this.row(record.hash) ? record.hash : (this.named(name)?.hash ?? record.hash);
    if (now !== record.hash && !this.read.has(now)) {
      this.read.set(now, facts);
      for (const fn of [...this.listeners]) fn();
    }
    // (its undo step has the words it has now, its properties adopted: an undo deletes it only while it still has them)
    if (step) Object.assign(step, { name: this.row(now)?.name ?? name, after: (await this.readText(now)) ?? out });
    return now;
  }
}
