import type { OpenWhere } from "./note-tabs";
import type { Command, Options, Result } from "../commands/types";
import { REASON } from "../commands/types";
import { ICONS } from "../ui/icons";
import { type Day, dateOf, isDay, isTime, MONTHS, today, WEEKDAYS } from "./dates";
import { parseQuick, parseRepeat } from "./dates";
import { type Status, addTask, changeTask, newTaskLine, removeTask } from "./tasks";
import { cardIn, boardFromJson, boardTitle, boardToJson, isBoard, mergeBoard, moveCard, newBoard, readBoard, withBoardTitle, writeBoard } from "./kanban";
import { saveFile } from "../ui/file-actions";
import { cleanName, numberedName } from "../doc/file-names";
import { plural } from "../doc/plural";
import { type CalEvent, CALENDAR_COLOURS, newCalendar, newUid, readCalendar, writeCalendar } from "./ics";
import type { PlannerStore } from "./store";
import type { AlarmClock } from "./alarms";
import { askNotifications } from "./alarms";

/** What the commands reach: the store, the alarm clock, and the view (shown on a page, a file open in it). */
export interface PlannerHost {
  store: PlannerStore;
  clock(): AlarmClock | null;
  show(tab?: PlannerTab, open?: { hash?: string; day?: Day; where?: OpenWhere; write?: boolean }): Promise<void>;
  /** A note's tab in the Notes view pinned or unpinned: whether it is open there. */
  pin(name: string, on: boolean): Promise<boolean>;
  /** Whether the app shows the Notes view now. */
  shown(): boolean;
}

export type PlannerTab = "notes" | "tasks" | "boards" | "calendar";
export const PLANNER_TABS: ReadonlyArray<{ id: PlannerTab; label: string; icon: string; hint: string; command: string }> = [
  { id: "notes", label: "Notes", icon: ICONS.notebookPen, hint: "Every note, by folder, tag or property", command: "go.notePage" },
  { id: "tasks", label: "Tasks", icon: ICONS.squareCheckBig, hint: "Every task of every note", command: "go.tasks" },
  { id: "boards", label: "Kanban", icon: ICONS.columns3, hint: "Kanban boards of cards", command: "go.kanban" },
  { id: "calendar", label: "Calendar", icon: ICONS.calendarDays, hint: "Events, tasks and day notes", command: "go.calendar" },
];

const ok = (changed?: string | null, value?: unknown): Result => ({ ok: true, ...(changed ? { changed: [changed] } : {}), ...(value !== undefined ? { value } : {}) });
const fail = (error: string): Result => ({ ok: false, error });
const str = (o: Options, k: string): string => (typeof o[k] === "string" ? (o[k] as string) : "");
const num = (o: Options, k: string): number => (typeof o[k] === "number" ? (o[k] as number) : Number.NaN);

/** A day's note: its name and its first words. */
export const dayNoteName = (day: Day): string => `${day}.md`;
export function dayNoteText(day: Day): string {
  const d = dateOf(day);
  // (headed with the day itself: a note renamed from its heading keeps the day's name)
  return `# ${day}\n\n${WEEKDAYS[d.getDay()]}, ${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}\n\n## Tasks\n\n## Notes\n\n`;
}

/** A name not used yet by a file of the library: `Board.md`, `Board 2.md`… */
export function freeName(store: PlannerStore, base: string, ext: string): string {
  for (let i = 1; ; i++) {
    const name = `${base}${i > 1 ? ` ${i}` : ""}${ext}`;
    if (!store.like(name)) return name;
  }
}
/** A kanban title no other kanban has: `Kanban`, `Kanban 2`… */
function freeTitle(store: PlannerStore, base: string): string {
  const taken = new Set(store.rows.filter((r) => r.kind === "board").map((r) => store.titleOf(r).toLowerCase()));
  for (let i = 1; ; i++) {
    const title = i > 1 ? `${base} ${i}` : base;
    if (!taken.has(title.toLowerCase())) return title;
  }
}
/**
 * A new kanban's file name: when it was made (`kanban-20261215-150102.md`), never its title. It is the same under every file name rule,
 * so nothing renames it, and a kanban renamed keeps its file.
 */
function boardFileName(store: PlannerStore): string {
  const d = new Date(), two = (n: number): string => String(n).padStart(2, "0");
  const stem = `kanban-${d.getFullYear()}${two(d.getMonth() + 1)}${two(d.getDate())}-${two(d.getHours())}${two(d.getMinutes())}${two(d.getSeconds())}`;
  for (let i = 1; ; i++) {
    const name = numberedName(stem, i, ".md");
    if (!store.named(name)) return name;
  }
}

export function plannerCommands(h: PlannerHost): Command[] {
  const { store } = h;
  const s = store.deps.session;
  const writable = (): string | null => (!s.catalog ? REASON.noWorkspace : s.readOnly ? REASON.readOnly : null);
  /** A file's text changed by `fn` and saved as its new version. */
  // (shown at once, saved after: store.edit; the command ends when it is saved)
  const rewrite = async (asked: string, fn: (text: string) => string | null, gone = "It changed meanwhile: try again.", group?: string): Promise<Result> => {
    const r = await store.edit(asked, fn, group ?? true);
    if (!r.ok) return fail(r.why === "gone" ? "That file is not in the library any more." : r.why === "refused" ? gone : "It could not be saved.");
    return r.same ? ({ ok: true, unchanged: true } as Result) : ok(r.hash);
  };
  /** A kanban made with this title and shown at once; the command ends when the library has it. */
  /**
   * A note made by a command shown in its tab once its file is written. Asked from the Notes view and the view left meanwhile (the
   * Library chosen while the file was written), the app stays where the person went: the note is in the list (B78).
   */
  const showMade = async (wasShown: boolean, open: { hash: string; where: "tab"; write?: boolean }): Promise<void> => {
    if (!wasShown || h.shown()) await h.show("notes", open);
  };
  const makeBoard = async (title: string, text: string, failed: string): Promise<Result> => {
    let shown: Promise<void> | undefined;
    const hash = await store.create(boardFileName(store), withBoardTitle(text, freeTitle(store, title)), null, true, false, (at) => (shown = h.show("boards", { hash: at })));
    await shown;
    return hash ? { ok: true, made: [hash] } : fail(failed);
  };
  const calendarEdit = (hash: string, fn: (events: CalEvent[]) => CalEvent[] | null): Promise<Result> =>
    rewrite(hash, (text) => {
      const cal = readCalendar(text, store.row(hash)?.title);
      const events = fn(cal.events);
      return events ? writeCalendar({ ...cal, events }) : null;
    }, "That event is not in the calendar any more.");
  const boardEdit = (hash: string, fn: (b: ReturnType<typeof readBoard>) => ReturnType<typeof readBoard> | null, group?: string): Promise<Result> =>
    rewrite(hash, (text) => {
      const b = fn(readBoard(text));
      return b ? writeBoard(b) : null;
    }, "That card is not on the kanban any more.", group);
  const taskAt = [
    { name: "note", type: "id", doc: "The note's hash", required: true },
    { name: "line", type: "number", doc: "The task's line", required: true },
    { name: "raw", type: "text", doc: "The task's line as written", required: true },
  ] as const;
  const boardOpt = { name: "board", type: "id", doc: "The board's hash", required: true } as const;
  /** The card at its place; when `was` (its words as read) is given and the card there has other words (the kanban changed meanwhile), the card with those words. */
  const cardAt = (b: ReturnType<typeof readBoard>, col: number, card: number, was: unknown): ReturnType<typeof readBoard>["columns"][number]["cards"][number] | null => {
    const here = b.columns[col]?.cards[card];
    if (typeof was !== "string" || here?.text === was) return here ?? null;
    return b.columns.flatMap((c) => c.cards).find((c) => c.text === was) ?? null;
  };
  const cardsOpt = { name: "cards", type: "json", doc: "The cards: a list of { col, card, was } (its column, place, and words as read)", required: true } as const;
  const cardsOf = (o: Options): Array<{ col: number; card: number; was?: string }> =>
    (Array.isArray(o["cards"]) ? (o["cards"] as Array<Record<string, unknown>>) : []).flatMap((x) => (typeof x?.["col"] === "number" && typeof x["card"] === "number" ? [{ col: x["col"], card: x["card"], ...(typeof x["was"] === "string" ? { was: x["was"] } : {}) }] : []));
  const calOpt = { name: "calendar", type: "id", doc: "The calendar's hash", required: true } as const;

  return [
    {
      id: "go.notes", group: "Go to", title: "Notes view", kind: "go", icon: ICONS.notebookPen, hint: "Notes, tasks, kanban and calendars", risk: "edit", record: false, words: "planner tasks todo kanban board calendar agenda",
      options: [{ name: "tab", type: "choice", doc: "The page to show", choices: PLANNER_TABS.map((t) => t.id) }, { name: "open", type: "id", doc: "A note, kanban or calendar to open" }, { name: "day", type: "text", doc: "A day to show (YYYY-MM-DD)" }, { name: "where", type: "choice", doc: "Where a note opens: the focused tab, a new tab, split right or down", choices: ["here", "tab", "right", "down"] }],
      exec: async (o) => {
        const tab = str(o, "tab") as PlannerTab;
        const where = str(o, "where") as OpenWhere;
        await h.show(tab || undefined, { ...(str(o, "open") ? { hash: str(o, "open") } : {}), ...(isDay(str(o, "day")) ? { day: str(o, "day") } : {}), ...(where ? { where } : {}) });
        return ok();
      },
    },
    // (each page of the Notes view has its own command: in the commands' list, on a key, for an outside caller)
    ...PLANNER_TABS.map((t): Command => ({
      id: t.command, group: "Go to", title: t.label, kind: "go", icon: t.icon, hint: t.hint, risk: "edit", record: false,
      exec: async () => (await h.show(t.id), ok()),
    })),
    ...([false, true] as const).map((redo): Command => ({
      id: redo ? "planner.redo" : "planner.undo", group: "Notes", title: redo ? "Redo change" : "Undo change", icon: redo ? ICONS.redo : ICONS.undo,
      hint: redo ? "Make again what was undone" : "Take back a change, a file made or deleted", risk: "edit", record: false,
      why: () => (redo ? (store.canRedo ? null : "Nothing to redo.") : store.canUndo ? null : "Nothing to undo: changes made in the Notes view are kept from when the app opens."),
      exec: async () => {
        const r = await store.undo(redo);
        return r.ok ? ok() : fail(r.why);
      },
    })),
    {
      id: "planner.pinTab", group: "Notes", title: "Pin tab", icon: ICONS.pin, hint: "A note's tab keeps its note, or not", risk: "read", record: false,
      options: [{ name: "name", type: "text", doc: "The note's file name", required: true }, { name: "on", type: "boolean", doc: "Pinned (default) or not" }],
      exec: async (o) => ((await h.pin(str(o, "name"), o["on"] !== false)) ? ok() : fail("That note is not open in a tab.")),
    },
    {
      id: "planner.newNote", group: "Notes", title: "New note", icon: ICONS.notebookPen, hint: "A note in the folder shown", risk: "edit", why: writable,
      options: [{ name: "name", type: "text", doc: "Its name" }, { name: "folder", type: "id", doc: "The folder it goes into" }, { name: "hidden", type: "boolean", doc: "A hidden note (the hidden items open)" }],
      exec: async (o) => {
        const wasShown = h.shown();
        const base = str(o, "name").trim() || "Untitled";
        const name = freeName(store, base, ".md");
        const hash = await store.create(name, `# ${name.slice(0, -3)}\n\n`, str(o, "folder") || null, true, o["hidden"] === true);
        if (!hash) return fail("The note could not be made.");
        await showMade(wasShown, { hash, where: "tab", write: true }); // (ready to type in at once)
        return { ok: true, made: [hash] };
      },
    },
    {
      id: "planner.removeNote", group: "Notes", title: "Delete note", icon: ICONS.trash2, hint: "Its file, to the Library's trash", risk: "confirm", why: writable,
      options: [{ name: "note", type: "id", doc: "The note's hash", required: true }],
      exec: async (o) => {
        const row = store.row(str(o, "note"));
        if (!row || row.kind === "calendar") return fail("That note is not in the library.");
        return (await store.remove(row.hash)) ? ok() : fail("The note could not be deleted.");
      },
    },
    {
      id: "planner.newBoard", group: "Notes", title: "New kanban", icon: ICONS.columns3, hint: "Columns of cards (a note)", risk: "edit", why: writable,
      options: [{ name: "name", type: "text", doc: "Its name" }],
      exec: (o) => makeBoard(str(o, "name").trim() || "Kanban", newBoard(), "The kanban could not be made."),
    },
    // (a kanban is a note: renamed, copied and deleted as its file is in the Library)
    {
      id: "planner.renameBoard", group: "Notes", title: "Rename kanban", icon: ICONS.textCursorInput, hint: "Its title; its file keeps its name", risk: "edit", why: writable,
      options: [boardOpt, { name: "name", type: "text", doc: "Its new name", required: true }],
      exec: async (o) => {
        const row = store.row(str(o, "board"));
        if (!row || row.kind !== "board") return fail("That kanban is not in the library.");
        const title = str(o, "name").replace(/\s+/g, " ").trim();
        if (!title) return fail("A kanban needs a name.");
        return rewrite(row.hash, (text) => withBoardTitle(text, title));
      },
    },
    {
      id: "planner.duplicateBoard", group: "Notes", title: "Duplicate kanban", icon: ICONS.copy, hint: "A copy with its columns and cards", risk: "edit", why: writable,
      options: [boardOpt],
      exec: async (o) => {
        const row = store.row(str(o, "board"));
        const text = row ? await store.readText(row.hash) : null;
        if (!row || text === null) return fail("That kanban is not in the library.");
        return makeBoard(`${store.titleOf(row)} copy`, text, "The copy could not be made.");
      },
    },
    {
      id: "planner.removeBoard", group: "Notes", title: "Delete kanban", icon: ICONS.trash2, hint: "Its note, with its cards", risk: "confirm", why: writable,
      options: [boardOpt],
      exec: async (o) => {
        const row = store.row(str(o, "board"));
        if (!row || row.kind !== "board") return fail("That kanban is not in the library.");
        const done = await store.remove(row.hash);
        return done ? ok() : fail("The kanban could not be deleted.");
      },
    },
    {
      id: "planner.removeBoards", group: "Notes", title: "Delete kanbans", icon: ICONS.trash2, hint: "Several, with their cards", risk: "confirm", why: writable,
      options: [{ name: "boards", type: "json", doc: "The kanbans: a list of their hashes", required: true }],
      exec: async (o) => {
        const boards = (Array.isArray(o["boards"]) ? o["boards"] : []).filter((x): x is string => typeof x === "string" && store.row(x)?.kind === "board");
        if (!boards.length) return fail("Say which kanbans: a list of their hashes.");
        const done = await store.removeAll(boards);
        return done === boards.length ? { ok: true, value: done } : fail(`${plural(boards.length - done, "kanban")} could not be deleted.`);
      },
    },
    {
      id: "planner.importBoard", group: "Notes", title: "Import kanban", icon: ICONS.arrowDownToLine, hint: "A kanban .json, or a kanban .md", risk: "edit", why: writable,
      options: [
        { name: "text", type: "text", doc: "The file's text: a kanban JSON, or a kanban note's Markdown", required: true }, { name: "name", type: "text", doc: "Its name (default: Kanban)" },
        { name: "into", type: "id", doc: "A kanban's hash: the file's columns and cards are added to it (a column of the same name takes its cards), no new kanban made" },
      ],
      exec: async (o) => {
        const text = str(o, "text");
        let board: string | null = isBoard(text) ? text : null;
        if (!board) {
          let json: unknown = null;
          try {
            json = JSON.parse(text);
          } catch { /* (not JSON: said below) */ }
          // (the file is the board, or a whole document with the board under "content")
          const b = boardFromJson(json) ?? boardFromJson((json as Record<string, unknown> | null)?.["content"]);
          if (b) board = writeBoard(b);
        }
        if (!board) return fail("This file is not a kanban: a kanban .json, or a kanban note (.md).");
        if (str(o, "into")) {
          const from = readBoard(board);
          if (store.row(str(o, "into"))?.kind !== "board") return fail("That kanban is not in the library.");
          return boardEdit(str(o, "into"), (b) => (from.columns.length ? mergeBoard(b, from) : null));
        }
        // (a kanban note has its title in it; a kanban JSON has none: the file's name is its title)
        return makeBoard(boardTitle(board) || str(o, "name").replace(/\.(json|md)$/i, "").trim() || "Kanban", board, "The kanban could not be made.");
      },
    },
    {
      id: "planner.exportBoard", group: "Notes", title: "Export kanban", icon: ICONS.download, hint: "As a kanban .json, or its note (.md)", risk: "confirm",
      options: [boardOpt, { name: "format", type: "choice", doc: "json: the kanban JSON file; md: the kanban note", choices: ["json", "md"], required: true }],
      exec: async (o) => {
        const row = store.row(str(o, "board"));
        const text = row ? await store.readText(row.hash) : null;
        if (!row || text === null) return fail("That kanban is not in the library.");
        const base = cleanName(store.titleOf(row), "kept", "Kanban"); // (its title: the JSON has no place for one, so an import reads it from the name)
        const json = str(o, "format") === "json";
        const done = await saveFile(`${base}.${json ? "json" : "md"}`, new Blob([json ? JSON.stringify(boardToJson(readBoard(text)), null, 2) : text], { type: json ? "application/json" : "text/markdown" }));
        return done ? ok() : fail("Not saved.");
      },
    },
    {
      id: "planner.newCalendar", group: "Notes", title: "New calendar", icon: ICONS.calendarDays, hint: "A calendar file (.ics)", risk: "edit", why: writable,
      options: [{ name: "name", type: "text", doc: "Its name" }],
      exec: async (o) => {
        const base = str(o, "name").trim() || "Calendar";
        const name = freeName(store, base, ".ics");
        const colour = CALENDAR_COLOURS[store.rows.filter((r) => r.kind === "calendar").length % CALENDAR_COLOURS.length]!;
        let shown: Promise<void> | undefined;
        const hash = await store.create(name, newCalendar(name.slice(0, -4), colour), null, true, false, (at) => (shown = h.show("calendar", { hash: at })));
        await shown;
        if (!hash) return fail("The calendar could not be made.");
        return { ok: true, made: [hash] };
      },
    },
    {
      id: "planner.renameCalendar", group: "Calendar", title: "Rename calendar", icon: ICONS.textCursorInput, hint: "The name its events show under", risk: "edit", why: writable,
      options: [calOpt, { name: "name", type: "text", doc: "Its new name", required: true }],
      exec: (o) => {
        const name = str(o, "name").trim();
        if (!name) return Promise.resolve(fail("A calendar needs a name."));
        return rewrite(str(o, "calendar"), (text) => writeCalendar({ ...readCalendar(text, store.row(str(o, "calendar"))?.title), name }));
      },
    },
    {
      id: "planner.calendarColour", group: "Calendar", title: "Calendar colour", icon: ICONS.palette, hint: "The colour of its events", risk: "edit", why: writable,
      options: [calOpt, { name: "colour", type: "text", doc: "Its colour (#rrggbb)", required: true }],
      exec: (o) => {
        const colour = str(o, "colour").toLowerCase();
        if (!/^#[0-9a-f]{6}$/.test(colour)) return Promise.resolve(fail("A colour is written #rrggbb."));
        return rewrite(str(o, "calendar"), (text) => writeCalendar({ ...readCalendar(text, store.row(str(o, "calendar"))?.title), colour }));
      },
    },
    {
      id: "planner.removeCalendar", group: "Calendar", title: "Delete calendar", icon: ICONS.trash2, hint: "The calendar file and its events", risk: "confirm", why: writable,
      options: [calOpt],
      exec: async (o) => {
        const row = store.row(str(o, "calendar"));
        if (!row || row.kind !== "calendar") return fail("That calendar is not in the library.");
        const done = await store.remove(row.hash);
        return done ? ok() : fail("The calendar could not be deleted.");
      },
    },
    {
      id: "planner.openDay", group: "Notes", title: "Day note", icon: ICONS.calendarDays, hint: "Open a day's note, made if needed", risk: "edit",
      options: [{ name: "day", type: "text", doc: "The day (YYYY-MM-DD), today when left out" }],
      why: writable,
      exec: async (o) => {
        const wasShown = h.shown();
        const day = isDay(str(o, "day")) ? str(o, "day") : today();
        const hash = (await store.ensure(dayNoteName(day), dayNoteText(day), () => store.dayNote(day) ?? store.named(dayNoteName(day)))) ?? undefined;
        if (!hash) return fail("The day's note could not be made.");
        await showMade(wasShown, { hash, where: "tab" });
        return ok(hash);
      },
    },
    {
      id: "planner.addTask", group: "Tasks", title: "Add task", icon: ICONS.squareCheckBig, hint: "In plain words: “Ink fri 9am !high”", risk: "edit", why: writable,
      options: [
        { name: "text", type: "text", doc: "The task in plain words: a day, a time (a reminder), !high, every week", required: true },
        { name: "note", type: "id", doc: "The note it goes into (default: the inbox note, Settings > Notes)" },
        { name: "under", type: "text", doc: "The heading it goes under" },
        { name: "day", type: "text", doc: "Its day when the words say none (YYYY-MM-DD)" },
        { name: "dayNote", type: "boolean", doc: "Into its day's note (made if needed, not opened), under Tasks" },
      ],
      exec: async (o) => {
        const q = parseQuick(str(o, "text"));
        if (!q.text) return fail("Say what the task is.");
        const due = q.due ?? (isDay(str(o, "day")) ? str(o, "day") : undefined);
        const line = newTaskLine({ text: q.text, priority: q.priority, ...(due ? { due } : {}), ...(q.repeat ? { repeat: q.repeat } : {}), ...(q.time && due ? { remind: { day: due, time: q.time } } : {}) });
        let note = str(o, "note");
        if (!note && o["dayNote"] === true && isDay(str(o, "day"))) {
          const day = str(o, "day");
          note = (await store.ensure(dayNoteName(day), dayNoteText(day), () => store.dayNote(day) ?? store.named(dayNoteName(day)))) ?? "";
          if (!note) return fail("The day's note could not be made.");
          return rewrite(note, (text) => addTask(text, line, "Tasks"));
        }
        if (!note) {
          const inbox = `${store.deps.settings.get("planner.inbox").trim() || "Inbox"}.md`;
          note = (await store.ensure(inbox, `# ${inbox.slice(0, -3)}\n\n`)) ?? "";
          if (!note) return fail("The inbox note could not be made.");
        }
        return rewrite(note, (text) => addTask(text, line, str(o, "under") || undefined));
      },
    },
    {
      id: "planner.setTask", group: "Tasks", title: "Change task", icon: ICONS.squareCheckBig, hint: "Tick it, or its day, alarm, priority", risk: "edit", why: writable,
      options: [
        ...taskAt,
        { name: "status", type: "choice", doc: "To do, doing, done or dropped", choices: ["todo", "doing", "x", "dropped", " ", "/", "-"] },
        { name: "due", type: "text", doc: "Its day (YYYY-MM-DD), or none" },
        { name: "remind", type: "text", doc: "A reminder: YYYY-MM-DD HH:mm, HH:mm (on its day), or none" },
        { name: "priority", type: "number", doc: "0 none, 1 low, 2 medium, 3 high", min: 0, max: 3 },
        { name: "text", type: "text", doc: "Its words" },
        { name: "repeat", type: "text", doc: "How it repeats: every day, every weekday, every 2 weeks… or none" },
      ],
      exec: (o) => {
        const change: Parameters<typeof changeTask>[2] = {};
        const rep = str(o, "repeat").trim();
        if (rep) {
          const r = rep === "none" ? undefined : (parseRepeat(rep) ?? null);
          if (r === null) return Promise.resolve(fail("Say how it repeats: every day, every week, every month…"));
          change.repeat = r;
        }
        const st = str(o, "status");
        if (st) change.status = ({ todo: " ", doing: "/", dropped: "-" } as Record<string, Status>)[st] ?? (st as Status);
        if (typeof o["due"] === "string") {
          if (o["due"] === "none" || o["due"] === "") change.due = undefined;
          else if (isDay(o["due"])) change.due = o["due"];
          else return fail("A day is written YYYY-MM-DD.");
        }
        if (typeof o["priority"] === "number") change.priority = Math.round(o["priority"]) as 0 | 1 | 2 | 3;
        if (str(o, "text").trim()) change.text = str(o, "text").trim();
        const remind = str(o, "remind").trim();
        return rewrite(str(o, "note"), (text) => {
          if (remind) {
            if (remind === "none") change.remind = null;
            else {
              const m = /^(?:(\d{4}-\d{2}-\d{2})\s+)?(\d{1,2}:\d{2})$/.exec(remind);
              const t = store.tasksOf(str(o, "note")).find((x) => x.raw === str(o, "raw"));
              const day = m?.[1] ?? change.due ?? t?.due ?? t?.scheduled ?? today();
              const time = m?.[2]?.padStart(5, "0") ?? "";
              if (!m || !isTime(time) || !isDay(day)) return null;
              change.remind = { day, time };
            }
          }
          return changeTask(text, { line: num(o, "line"), raw: str(o, "raw") }, change, today());
        });
      },
    },
    {
      id: "planner.removeTask", group: "Tasks", title: "Delete task", icon: ICONS.trash2, hint: "Take the task's line out of its note", risk: "confirm", why: writable,
      options: [...taskAt],
      exec: (o) => rewrite(str(o, "note"), (text) => removeTask(text, { line: num(o, "line"), raw: str(o, "raw") })),
    },
    {
      id: "planner.changeTasks", group: "Tasks", title: "Change tasks", icon: ICONS.listChecks, hint: "Tick, date, rank or delete several", risk: "confirm", why: writable,
      options: [
        { name: "tasks", type: "json", doc: "The tasks: a list of { note, line, raw }", required: true },
        { name: "action", type: "choice", doc: "What to do to each", choices: ["done", "todo", "due", "priority", "remove"], required: true },
        { name: "due", type: "text", doc: "For due: the day (YYYY-MM-DD), or none" },
        { name: "priority", type: "number", doc: "For priority: 0 none, 1 low, 2 medium, 3 high", min: 0, max: 3 },
      ],
      exec: async (o) => {
        const list = Array.isArray(o["tasks"]) ? (o["tasks"] as Array<Record<string, unknown>>).filter((t) => typeof t["note"] === "string" && typeof t["raw"] === "string" && typeof t["line"] === "number") : [];
        if (!list.length) return fail("Say which tasks: a list of { note, line, raw }.");
        const action = str(o, "action");
        const due = str(o, "due");
        if (action === "due" && due !== "none" && due !== "" && !isDay(due)) return fail("A day is written YYYY-MM-DD.");
        const change: Parameters<typeof changeTask>[2] = action === "done" ? { status: "x" } : action === "todo" ? { status: " " } : action === "due" ? { due: isDay(due) ? due : undefined } : action === "priority" ? { priority: Math.round(num(o, "priority")) as 0 | 1 | 2 | 3 } : {};
        // (each note written once, with all its tasks changed: from the last line up, so a line taken out moves none of the others)
        const byNote = new Map<string, Array<{ line: number; raw: string }>>();
        for (const t of list) (byNote.get(t["note"] as string) ?? byNote.set(t["note"] as string, []).get(t["note"] as string)!).push({ line: t["line"] as number, raw: t["raw"] as string });
        let changed = 0;
        const failed: string[] = [];
        const group = `tasks:${Date.now()}:${Math.random()}`; // (one step for undo, whatever notes it changed)
        for (const [note, at] of byNote) {
          const r = await rewrite(note, (text) => {
            let out = text;
            for (const x of [...at].sort((a, b) => b.line - a.line)) {
              const next = action === "remove" ? removeTask(out, x) : changeTask(out, x, change, today());
              if (next !== null) (out = next), changed++;
            }
            return out;
          }, undefined, group);
          if (!r.ok) failed.push(store.row(note)?.title ?? note);
        }
        if (failed.length) return fail(`Not changed in ${failed.join(", ")}: they changed meanwhile.`);
        return { ok: true, value: changed };
      },
    },
    {
      id: "planner.addCard", group: "Kanban", title: "Add card", icon: ICONS.squarePlus, hint: "A card at the top or end of a column", risk: "edit", why: writable,
      options: [boardOpt, { name: "col", type: "number", doc: "The column, from 0", required: true }, { name: "text", type: "text", doc: "Its title (#tags in it are its tags)", required: true }, { name: "top", type: "boolean", doc: "At the top of the column (else at its end)" }],
      exec: (o) => {
        const text = str(o, "text").replace(/\s+/g, " ").trim();
        if (!text) return Promise.resolve(fail("Say what the card is."));
        return boardEdit(str(o, "board"), (b) => {
          const c = b.columns[num(o, "col")];
          if (!c) return null;
          const made = { text, checked: c.complete, more: [] };
          if (o["top"] === true) c.cards.unshift(made);
          else c.cards.push(made);
          return b;
        });
      },
    },
    {
      id: "planner.editCard", group: "Kanban", title: "Edit card", icon: ICONS.textCursorInput, hint: "Change a card's words", risk: "edit", why: writable,
      options: [boardOpt, { name: "col", type: "number", doc: "The column", required: true }, { name: "card", type: "number", doc: "The card", required: true }, { name: "text", type: "text", doc: "Its words" }, { name: "checked", type: "boolean", doc: "Ticked" }, { name: "body", type: "text", doc: "Its content (Markdown)" }, { name: "colour", type: "text", doc: "Its colour (#rrggbb), or none" }, { name: "was", type: "text", doc: "Its words as written when it was read: the card is found by them if it moved meanwhile" }],
      exec: (o) => boardEdit(str(o, "board"), (b) => {
        const c = cardAt(b, num(o, "col"), num(o, "card"), o["was"]);
        if (!c) return null;
        if (str(o, "text").trim()) c.text = str(o, "text").trim().replace(/\s*\n\s*/g, " ");
        // (its content: the lines indented under it, as the plugin writes a card's other lines; an empty one indented too, so it stays the card's)
        if (typeof o["body"] === "string") c.more = o["body"].replace(/\s+$/, "").split(/\r?\n/).filter((l, i, all) => all.length > 1 || l.trim()).map((l) => `    ${l.trimEnd()}`);
        if (typeof o["colour"] === "string") {
          if (o["colour"] === "none") delete c.colour;
          else if (/^#[0-9a-f]{6}$/i.test(o["colour"])) c.colour = o["colour"].toLowerCase();
          else return null;
        }
        if (typeof o["checked"] === "boolean") c.checked = o["checked"];
        return b;
      }),
    },
    {
      id: "planner.removeCard", group: "Kanban", title: "Delete card", icon: ICONS.trash2, hint: "Take a card off the kanban", risk: "confirm", why: writable,
      options: [boardOpt, { name: "col", type: "number", doc: "The column", required: true }, { name: "card", type: "number", doc: "The card", required: true }, { name: "was", type: "text", doc: "Its words as written when it was read: the card is found by them if it moved meanwhile" }],
      exec: (o) => boardEdit(str(o, "board"), (b) => {
        const c = cardAt(b, num(o, "col"), num(o, "card"), o["was"]);
        if (!c) return null;
        for (const col of b.columns) if (col.cards.includes(c)) col.cards.splice(col.cards.indexOf(c), 1);
        return b;
      }),
    },
    {
      id: "planner.changeCards", group: "Kanban", title: "Change cards", icon: ICONS.listChecks, hint: "Move, colour or delete several", risk: "confirm", why: writable,
      options: [
        boardOpt, cardsOpt,
        { name: "action", type: "choice", doc: "What to do to each", choices: ["move", "colour", "remove"], required: true },
        { name: "toCol", type: "number", doc: "For move: the column, from 0" },
        { name: "toCard", type: "number", doc: "For move: the place in it before the move (default: its end)" },
        { name: "colour", type: "text", doc: "For colour: #rrggbb, or none" },
      ],
      exec: (o) => {
        const colour = str(o, "colour").toLowerCase();
        if (str(o, "action") === "colour" && colour !== "none" && !/^#[0-9a-f]{6}$/.test(colour)) return Promise.resolve(fail("A colour is written #rrggbb, or none."));
        return boardEdit(str(o, "board"), (b) => {
          const found = new Set(cardsOf(o).flatMap((x) => cardAt(b, x.col, x.card, x.was) ?? []));
          if (!found.size) return null;
          if (str(o, "action") === "colour") {
            for (const c of found) if (colour === "none") delete c.colour; else c.colour = colour;
            return b;
          }
          const to = str(o, "action") === "move" ? b.columns[num(o, "toCol")] : null;
          if (to === undefined) return null;
          const before = to && Number.isFinite(num(o, "toCard")) ? to.cards.slice(num(o, "toCard")).find((c) => !found.has(c)) : undefined;
          const moved = b.columns.flatMap((col) => col.cards.filter((c) => found.has(c)).map((c) => (to && to !== col ? cardIn(c, col, to) : c)));
          for (const col of b.columns) col.cards = col.cards.filter((c) => !found.has(c));
          if (to) to.cards.splice(before ? to.cards.indexOf(before) : to.cards.length, 0, ...moved);
          return b;
        });
      },
    },
    {
      id: "planner.moveCard", group: "Kanban", title: "Move card", icon: ICONS.columns3, hint: "To another place or column", risk: "edit", why: writable,
      options: [boardOpt, { name: "fromCol", type: "number", doc: "Its column", required: true }, { name: "fromCard", type: "number", doc: "Its place", required: true }, { name: "toCol", type: "number", doc: "The column it goes to", required: true }, { name: "toCard", type: "number", doc: "The place it goes to", required: true }],
      exec: (o) => boardEdit(str(o, "board"), (b) => (b.columns[num(o, "fromCol")]?.cards[num(o, "fromCard")] && b.columns[num(o, "toCol")] ? moveCard(b, { col: num(o, "fromCol"), card: num(o, "fromCard") }, { col: num(o, "toCol"), card: num(o, "toCard") }) : null)),
    },
    {
      id: "planner.moveToBoard", group: "Kanban", title: "Move to kanban", icon: ICONS.columns3, hint: "A card or a column to another kanban", risk: "edit", why: writable,
      options: [
        boardOpt,
        { name: "to", type: "id", doc: "The other kanban's hash", required: true },
        { name: "col", type: "number", doc: "The column (alone: the whole column moves)", required: true },
        { name: "card", type: "number", doc: "The card (else the whole column)" },
        { name: "was", type: "text", doc: "The card's words as read: found by them if it moved meanwhile" },
        { ...cardsOpt, required: false },
      ],
      exec: async (o) => {
        const from = str(o, "board"), to = str(o, "to");
        if (from === to) return fail("That is the same kanban.");
        if (store.row(to)?.kind !== "board") return fail("Say which kanban: that file is not one.");
        const text = await store.readText(from);
        if (!text) return fail("That kanban is not in the library any more.");
        const src = readBoard(text);
        const col = src.columns[num(o, "col")];
        if (!col) return fail("That column is not on the kanban any more.");
        const several = cardsOf(o);
        const whole = typeof o["card"] !== "number" && !several.length;
        // (a card, or several: each with the column it is in, which names the one it goes to)
        const asked = several.length ? several : [{ col: num(o, "col"), card: num(o, "card"), was: o["was"] }];
        const cards = whole ? [] : asked.flatMap((x) => {
          const card = cardAt(src, x.col, x.card, x.was);
          return card ? [{ at: x, card, title: src.columns.find((c) => c.cards.includes(card))!.title }] : [];
        });
        if (!whole && !cards.length) return fail("That card is not on the kanban any more.");
        // (the other kanban first, then this one: a failure on the way leaves a copy, never nothing; one step for undo)
        const group = `move:${Date.now()}:${Math.random()}`;
        const put = await boardEdit(to, (b) => {
          const named = (title: string) => b.columns.find((c) => c.title.toLowerCase() === title.toLowerCase());
          if (whole) {
            const same = named(col.title);
            if (same) same.cards.push(...col.cards);
            else b.columns.push({ ...col, cards: [...col.cards] });
          }
          for (const { card, title } of cards) {
            if (!b.columns.length) b.columns.push({ title, complete: false, cards: [] });
            const into = named(title) ?? b.columns[0]!;
            into.cards.push({ ...card, checked: into.complete });
          }
          return b;
        }, group);
        if (!put.ok) return put;
        return boardEdit(from, (b) => {
          if (whole) {
            const i = b.columns.findIndex((c) => c.title === col.title);
            return i >= 0 ? (b.columns.splice(i, 1), b) : null;
          }
          const gone = new Set(cards.flatMap((x) => cardAt(b, x.at.col, x.at.card, x.card.text) ?? []));
          if (!gone.size) return null;
          for (const x of b.columns) x.cards = x.cards.filter((c) => !gone.has(c));
          return b;
        }, group);
      },
    },
    {
      id: "planner.addColumn", group: "Kanban", title: "Add column", icon: ICONS.squarePlus, hint: "A column at the end", risk: "edit", why: writable,
      options: [boardOpt, { name: "title", type: "text", doc: "Its name", required: true }],
      exec: (o) => boardEdit(str(o, "board"), (b) => (str(o, "title").trim() ? (b.columns.push({ title: str(o, "title").trim(), complete: false, cards: [] }), b) : null)),
    },
    {
      id: "planner.renameColumn", group: "Kanban", title: "Rename column", icon: ICONS.textCursorInput, hint: "Give a column another name", risk: "edit", why: writable,
      options: [boardOpt, { name: "col", type: "number", doc: "The column", required: true }, { name: "title", type: "text", doc: "Its name", required: true }],
      exec: (o) => boardEdit(str(o, "board"), (b) => {
        const c = b.columns[num(o, "col")];
        if (!c || !str(o, "title").trim()) return null;
        c.title = str(o, "title").trim();
        return b;
      }),
    },
    {
      id: "planner.columnDone", group: "Kanban", title: "Column marks done", icon: ICONS.squareCheckBig, hint: "Cards moved into it are ticked", risk: "edit", why: writable,
      options: [boardOpt, { name: "col", type: "number", doc: "The column", required: true }, { name: "on", type: "boolean", doc: "On or off", required: true }],
      exec: (o) => boardEdit(str(o, "board"), (b) => {
        const c = b.columns[num(o, "col")];
        if (!c) return null;
        c.complete = o["on"] === true;
        return b;
      }),
    },
    {
      id: "planner.columnColour", group: "Kanban", title: "Column colour", icon: ICONS.palette, hint: "Give a column a colour", risk: "edit", why: writable,
      options: [boardOpt, { name: "col", type: "number", doc: "The column", required: true }, { name: "colour", type: "text", doc: "Its colour (#rrggbb), or none", required: true }],
      exec: (o) => boardEdit(str(o, "board"), (b) => {
        const c = b.columns[num(o, "col")];
        const v = str(o, "colour");
        if (!c || (v !== "none" && !/^#[0-9a-f]{6}$/i.test(v))) return null;
        if (v === "none") delete c.colour;
        else c.colour = v.toLowerCase();
        return b;
      }),
    },
    {
      id: "planner.moveColumn", group: "Kanban", title: "Move column", icon: ICONS.arrowLeftRight, hint: "Another place among the columns", risk: "edit", why: writable,
      options: [boardOpt, { name: "col", type: "number", doc: "The column", required: true }, { name: "to", type: "number", doc: "Its new place", required: true }],
      exec: (o) => boardEdit(str(o, "board"), (b) => {
        const [c] = b.columns.splice(num(o, "col"), 1);
        if (!c) return null;
        b.columns.splice(Math.max(0, Math.min(num(o, "to"), b.columns.length)), 0, c);
        return b;
      }),
    },
    {
      id: "planner.removeColumn", group: "Kanban", title: "Delete column", icon: ICONS.trash2, hint: "The column and its cards", risk: "confirm", why: writable,
      options: [boardOpt, { name: "col", type: "number", doc: "The column", required: true }],
      exec: (o) => boardEdit(str(o, "board"), (b) => (b.columns[num(o, "col")] ? (b.columns.splice(num(o, "col"), 1), b) : null)),
    },
    {
      id: "planner.saveEvent", group: "Calendar", title: "Save event", icon: ICONS.calendarDays, hint: "A new event, or one changed", risk: "edit", why: writable,
      options: [{ ...calOpt, required: false, doc: "The calendar's hash (none: a new calendar is made with the event in it)" }, { name: "event", type: "json", doc: "The event: uid (none: new), title, start, startTime, end, endTime, rule, alarms, location, notes", required: true }, { name: "from", type: "id", doc: "The calendar it was in, when it moves to another" }],
      exec: async (o) => {
        const e = o["event"] as Partial<CalEvent> | undefined;
        if (!e || typeof e !== "object" || !isDay(e.start ?? "")) return fail("An event needs a start day (YYYY-MM-DD).");
        const ev: CalEvent = { uid: e.uid || newUid(), title: String(e.title ?? "").trim() || "Event", notes: String(e.notes ?? ""), location: String(e.location ?? ""), start: e.start!, end: isDay(e.end ?? "") && e.end! >= e.start! ? e.end! : e.start!, except: Array.isArray(e.except) ? e.except.filter(isDay) : [], alarms: Array.isArray(e.alarms) ? e.alarms.filter((m) => typeof m === "number" && m >= 0) : [], extra: Array.isArray(e.extra) ? e.extra.filter((l) => typeof l === "string") : [], ...(e.rule ? { rule: e.rule } : {}) };
        if (e.startTime && isTime(e.startTime)) {
          ev.startTime = e.startTime;
          ev.endTime = e.endTime && (isTime(e.endTime) || e.endTime === "24:00") ? e.endTime : e.startTime;
          if (ev.end === ev.start && ev.endTime < ev.startTime) ev.endTime = ev.startTime;
        }
        // (no calendar yet: one is made with the event in it, in one write, so nothing waits for the new file to be read)
        if (!str(o, "calendar")) {
          const name = freeName(store, "Calendar", ".ics");
          const colour = CALENDAR_COLOURS[store.rows.filter((r) => r.kind === "calendar").length % CALENDAR_COLOURS.length]!;
          const hash = await store.create(name, writeCalendar({ name: name.slice(0, -4), colour, events: [ev], extra: [] }));
          return hash ? { ok: true, made: [hash] } : fail("The calendar could not be made.");
        }
        const from = str(o, "from");
        if (from && from !== str(o, "calendar")) {
          const gone = await calendarEdit(from, (events) => events.filter((x) => x.uid !== ev.uid));
          if (!gone.ok) return gone;
        }
        return calendarEdit(str(o, "calendar"), (events) => (events.some((x) => x.uid === ev.uid) ? events.map((x) => (x.uid === ev.uid ? ev : x)) : [...events, ev]));
      },
    },
    {
      id: "planner.moveEvent", group: "Calendar", title: "Move event", icon: ICONS.calendarDays, hint: "To another day", risk: "edit", why: writable,
      options: [calOpt, { name: "uid", type: "text", doc: "The event", required: true }, { name: "day", type: "text", doc: "Its new first day", required: true }],
      exec: (o) => {
        const day = str(o, "day");
        if (!isDay(day)) return Promise.resolve(fail("A day is written YYYY-MM-DD."));
        return calendarEdit(str(o, "calendar"), (events) => {
          const e = events.find((x) => x.uid === str(o, "uid"));
          if (!e) return null;
          const span = Math.round((dateOf(e.end).getTime() - dateOf(e.start).getTime()) / 86_400_000);
          const end = new Date(dateOf(day));
          end.setDate(end.getDate() + span);
          return events.map((x) => (x === e ? { ...e, start: day, end: `${end.getFullYear()}-${String(end.getMonth() + 1).padStart(2, "0")}-${String(end.getDate()).padStart(2, "0")}` } : x));
        });
      },
    },
    {
      id: "planner.removeEvent", group: "Calendar", title: "Delete event", icon: ICONS.trash2, hint: "Take the event out of its calendar", risk: "confirm", why: writable,
      options: [calOpt, { name: "uid", type: "text", doc: "The event", required: true }, { name: "day", type: "text", doc: "Only this day of a repeating event" }],
      exec: (o) => calendarEdit(str(o, "calendar"), (events) => {
        const e = events.find((x) => x.uid === str(o, "uid"));
        if (!e) return null;
        const day = str(o, "day");
        if (day && e.rule) return events.map((x) => (x === e ? { ...e, except: [...e.except, day] } : x));
        return events.filter((x) => x !== e);
      }),
    },
    {
      id: "planner.snooze", group: "Alarms", title: "Snooze alarm", icon: ICONS.bell, hint: "Ring again later", risk: "edit", record: false,
      options: [{ name: "id", type: "text", doc: "The alarm", required: true }, { name: "minutes", type: "number", doc: "How long", required: true, min: 1, max: 10_080 }],
      exec: (o) => (h.clock()?.snooze(str(o, "id"), num(o, "minutes")) ? ok() : fail("That alarm is not ringing.")),
    },
    {
      id: "planner.dismiss", group: "Alarms", title: "Dismiss alarm", icon: ICONS.x, hint: "Stop it ringing", risk: "edit", record: false,
      options: [{ name: "id", type: "text", doc: "The alarm", required: true }],
      exec: (o) => (h.clock()?.dismiss(str(o, "id")), ok()),
    },
    {
      id: "planner.tryAlarm", group: "Alarms", title: "Try alarm", icon: ICONS.bell, hint: "Ring a sample alarm now", risk: "read",
      why: () => (h.clock() ? null : "Alarms are off (Settings > Notes)."),
      exec: () => (h.clock()?.test(), ok()),
    },
    {
      id: "planner.allowNotifications", group: "Alarms", title: "Allow notifications", icon: ICONS.bell, hint: "Let alarms show outside the window", risk: "edit",
      exec: async () => {
        const answer = await askNotifications();
        return answer === "granted" ? ok(null, answer) : fail(answer === "unsupported" ? "This browser shows no notifications: the alarms ring in the window." : "The browser said no: allow notifications for this page in its settings.");
      },
    },
  ];
}
