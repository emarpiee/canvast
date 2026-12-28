import { pressCommand, runCommand } from "../commands/registry";
import { menuAt } from "../ui/context-menu";
import { typingIn } from "../ui/typing";
import { setSetting } from "../commands/settings-commands";
import { plural } from "../doc/plural";
import { esc } from "../ui/format";
import { ICONS } from "../ui/icons";
import { chooseDialog, confirmDialog, promptDialog } from "../ui/confirm";
import { morph } from "../ui/redraw";
import { syncScroll } from "../ui/bar";
import { CALENDAR_COLOURS, COLOUR_NAMES } from "./ics";
import { type MenuItem, openMoreMenu } from "../ui/more-menu";
import { capList, showMoreButton } from "../ui/show-more";
import type { OpenView, ViewPlace } from "../ui/file-views";
import { setStatus, viewStatusBarHtml } from "../ui/status-bar";
import { LIBRARY_DRAG, type AssetsView } from "../ui/assets-view";
import { colGripHtml, wireColGrip } from "../ui/col-grip";
import { type Day, addDays, dayOf, dayWords, isDay, MONTHS, parseQuick, timeWords, today, dateOf } from "./dates";
import { type Task, isDone, taskDay, taskOrder } from "./tasks";
import { BoardView, elementOf } from "./board-ui";
import { NoteTabs, type OpenWhere } from "./note-tabs";
import { taskDialog } from "./task-dialog";
import { EVENT_TYPE, TASK_TYPE, agendaHtml, dayHtml, daysItems, eventDialog, monthHtml, monthOf, monthStep, weekHtml, weekOf } from "./calendar-ui";
import { PLANNER_TABS, type PlannerTab } from "./commands";
import { emptyHtml, taskBox, taskChips, taskWords, batchBar, batchSlot, pickIn, selects } from "./parts";
import { readBoard } from "./kanban";
import type { PlannerStore, Row } from "./store";
import type { AlarmClock } from "./alarms";

/**
 * The Notes view: a view of its own beside the canvas and the Library, of four pages that share one store and work on each other.
 *
 * - **Notes**: every note, by folder, tag or property (or all, the boards, the day notes), searched by its name and first words, open
 *   in the notes editor beside the list (the same editor as the library's and the canvas's).
 * - **Tasks**: every checklist line of every note and board, by when (Today with what is late, Upcoming, Anytime, Done) and by tag;
 *   one line adds a task in plain words ("Ink page 4 fri 9am !high"), ticked or rescheduled where it is listed.
 * - **Kanban**: boards of cards (notes in Obsidian's Kanban format): their cards are tasks, with the same dates and reminders.
 * - **Calendar**: a month of events (calendar files, `.ics`), dated tasks and day notes; a day's list beside it; drag to move.
 */

export interface ViewHostDeps {
  store: PlannerStore;
  clock(): AlarmClock | null;
  /** Files into the library (a note's own pasted or dropped files). */
  importFiles(files: File[]): Promise<string[]>;
  fileNote(file: File): Promise<string | undefined>;
  showInLibrary(hash: string): void;
  showCanvas(): void;
  /** The Library's sidebar and details, lent to the Notes page: the same folders, tags, properties and menus as in the Library. */
  library: Pick<AssetsView, "lendSide" | "scopeEntries" | "sideScope" | "sideHidden" | "hiddenShown" | "onScope" | "viewIn" | "detailsIn">;
}

/** Which notes of the sidebar's choice are listed: all, the day notes or the kanban. */
type NoteKind = "all" | "days" | "boards" | "tasks";
type TaskList = "today" | "upcoming" | "anytime" | "all" | "done";

const LIST_CAP = 200;
/** The keys that move between the calendar's days, and by how many days (Home and End: the week's ends; Enter: its note). */
const DAY_KEYS: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7, Home: 0, End: 0, Enter: 0 };
/** A touch held this long lifts a task or an event to drag it; a finger moving further first is scrolling. */
const TOUCH_HOLD_MS = 350;
const TOUCH_SLOP = 8;
/** Below this many notes to read, the first read is quick and says no count. */
const READING_TOLD = 40;

export function mountPlannerView(root: HTMLElement, h: ViewHostDeps) {
  const store = h.store;
  const settings = store.deps.settings;
  let tab: PlannerTab = settings.get("planner.tab");
  let shown = false;
  // Notes page
  let noteKind: NoteKind = "all";
  /** The items of the Library sidebar's choice (null: not read yet, all). */
  let inLib: Set<string> | null = null;
  /** The open note's properties (the Library's details) shown beside it. */
  let detailsOn = false;
  let query = "";
  let sort: "modified" | "name" = "modified";
  let listOpen = false;
  // Tasks page
  let taskList: TaskList = "today";
  let taskTag = "";
  let tasksOpen = false;
  /** The tasks selected on the Tasks page (by note name and line as written: a note's save gives it a new version), and the last one clicked. */
  const picked = new Set<string>();
  let pickAnchor = "";
  /** The kanbans selected in the sidebar, by file name (Ctrl+click, as the tasks), and the last one clicked. */
  const pickedBoards = new Set<string>();
  let boardAnchor = "";
  const pickedHashes = (): string[] => [...pickedBoards].flatMap((n) => store.named(n)?.hash ?? []);
  const pickKey = (li: HTMLElement): string => `${store.row(li.dataset["taskNote"]!)?.name ?? ""}\n${li.dataset["raw"]}`;
  // Boards page
  let boardName = "";
  let pageBoard: BoardView | null = null;
  // Calendar page
  let month: Day = monthOf(today());
  let selected: Day = today();
  const hiddenCals = new Set<string>();
  let calTasks = true;

  const grip = (id: string, side: "left" | "right" = "right"): string => colGripHtml("Resize the panel", `data-grip="${id}" data-grip-side="${side}"`);
  root.classList.add("pl-view");
  root.innerHTML = `
    <header class="pl-head">
      <button type="button" class="layer-btn pl-list-btn" data-list-back data-view-state aria-label="Notes list" title="Back to the notes list (the note stays open)">${ICONS.arrowLeft}</button>
      <button type="button" class="layer-btn pl-side-btn" data-side-open data-view-state aria-expanded="false" aria-label="Sidebar" title="Show the sidebar">${ICONS.panelLeft}</button>
      <div class="pl-tabs" role="tablist" aria-label="Notes view">${PLANNER_TABS.map((t) => `<button type="button" role="tab" data-tab="${t.id}" data-command="${t.command}" aria-selected="false" aria-label="${esc(t.label)}" title="${esc(t.hint)}">${t.icon}<span>${esc(t.label)}</span></button>`).join("")}</div>
      <input type="search" class="pl-search" data-view-state placeholder="Search" aria-label="Search">
      <div class="pl-head-undo"><button type="button" class="layer-btn" data-planner-undo data-command="planner.undo" aria-label="Undo" title="Undo (Ctrl+Z)" disabled>${ICONS.undo}</button><button type="button" class="layer-btn" data-planner-redo data-command="planner.redo" aria-label="Redo" title="Redo (Ctrl+Shift+Z)" disabled>${ICONS.redo}</button></div>
      <div class="pl-head-actions"></div>
    </header>
    <div class="pl-page" data-page="notes" hidden><aside class="pl-side pl-lib-side" data-side="notes"></aside>${grip("notes-side")}<div class="pl-list" data-list="notes"></div>${grip("notes-list")}<div class="pl-tabs-area" data-editor></div>${grip("notes-details", "left")}<aside class="pl-details" data-details hidden></aside></div>
    <div class="pl-page" data-page="tasks" hidden><aside class="pl-side" data-side="tasks"></aside>${grip("tasks-side")}<section class="pl-main"><div class="pl-quick"><input type="text" class="pl-add pl-quick-input" data-quick data-command="planner.addTask" placeholder="Add a task: “Ink page 4 fri 9am !high every week”" aria-label="Add a task"><div class="pl-quick-read" aria-live="polite"></div></div><div class="pl-tasks" data-tasks></div></section></div>
    <div class="pl-page" data-page="boards" hidden><aside class="pl-side" data-side="boards"></aside>${grip("boards-side")}<section class="pl-main pl-board-page" data-board-page></section></div>
    <div class="pl-page" data-page="calendar" hidden><aside class="pl-side" data-side="calendar"></aside>${grip("cal-side")}<section class="pl-main pl-cal"><div class="pl-cal-head"></div><div class="pl-cal-month"></div></section>${grip("cal-day", "left")}<aside class="pl-dayside" data-dayside></aside></div>
    ${viewStatusBarHtml({ label: "View of the notes", testid: "planner-statusbar", cls: "pl-statusbar" })}`;
  // Each panel's edge is dragged to size it (a double-click gives it back its own width).
  for (const g of root.querySelectorAll<HTMLElement>("[data-grip]")) {
    const left = g.dataset["gripSide"] === "left", id = g.dataset["grip"]!;
    const column = (left ? g.nextElementSibling : g.previousElementSibling) as HTMLElement;
    const set = (w: number | null): void => {
      const all = { ...settings.get("planner.widths") };
      if (w === null) delete all[id];
      else all[id] = w;
      void setSetting("planner.widths", all);
    };
    wireColGrip(g, { column, side: left ? "left" : "right", min: 160, max: 0.5, width: settings.get("planner.widths")[id] ?? null, set });
  }
  const $ = <T extends HTMLElement = HTMLElement>(sel: string): T => root.querySelector<T>(sel)!;
  const search = $<HTMLInputElement>(".pl-search");
  const bar = $(".pl-statusbar");
  const notesSide = $('[data-side="notes"]'), notesList = $('[data-list="notes"]'), details = $("[data-details]");
  root.querySelector<HTMLElement>('[data-grip="notes-details"]')!.hidden = true;

  const say = (text: string): void => {
    store.deps.session.editor.message = text;
    store.deps.session.editor.changed();
  };
  const run = async (id: string, o: Record<string, unknown>): Promise<boolean> => {
    const r = await runCommand(id, o);
    if (!r.ok) say(r.error);
    return r.ok;
  };

  // ---- Notes ----------------------------------------------------------------------------------------------------------------
  const inScope = (r: Row): boolean =>
    r.kind !== "calendar" && (!inLib || inLib.has(r.hash) || h.library.sideScope() === "all") && (noteKind === "all" || (noteKind === "days" ? !!store.dayOf(r.hash) : noteKind === "tasks" ? store.tasksOf(r.hash).length > 0 : r.kind === "board"));
  const matches = (r: Row): boolean => {
    if (!query) return true;
    const q = query.toLowerCase();
    // (and every word in it: the words are read once, while a search asks, and the list follows as they come)
    return store.titleOf(r).toLowerCase().includes(q) || r.name.toLowerCase().includes(q) || r.tags.some((t) => t.includes(q)) || (store.textOf(r.hash) ?? store.snippet(r.hash).toLowerCase()).includes(q);
  };
  /** The Library's own sidebar, in this page while it shows. */
  // (the first read's count, on the page that waits for it)
  store.progressFns.add(() => void (shown && !store.ready && !(tab === "notes" && store.listed) && render()));
  const renderNotesSide = (): void => {
    const host = notesSide;
    if (!host.querySelector(".assets-side")) h.library.lendSide(host);
    const got = h.library.scopeEntries();
    if (got && !inLib) inLib = new Set(got.map((e) => e.hash));
  };
  // view-state: (the sidebar's choice changed: the list follows it)
  h.library.onScope(() => {
    const got = h.library.scopeEntries();
    inLib = got ? new Set(got.map((e) => e.hash)) : null;
    listOpen = false;
    if (shown && tab === "notes") renderNotesList();
  });
  // (a folder of the sidebar's other part too: "other:folder:<id>")
  const folderNow = (): string => /(?:^|:)folder:(.+)$/.exec(h.library.sideScope())?.[1] ?? "";
  const renderNotesList = (): void => {
    const rows = store.rows.filter((r) => inScope(r) && matches(r));
    if (sort === "name") rows.sort((a, b) => a.title.localeCompare(b.title, undefined, { numeric: true }));
    const { shown: list, hidden, long } = capList(rows, LIST_CAP, listOpen);
    const el = notesList;
    const folderId = folderNow();
    const kindBtn = (k: NoteKind, label: string, title: string): string => `<button type="button" class="tag-chip is-filter" data-note-kind="${k}" data-view-state aria-pressed="${noteKind === k}" title="${title}">${label}</button>`;
    morph(el, `<div class="pl-list-head"><span class="pl-note-kinds">${kindBtn("all", "All", "Every note of the sidebar's choice")}${kindBtn("tasks", "Tasks", "The notes with tasks in them")}${kindBtn("boards", "Kanban", "The kanban notes")}${kindBtn("days", "Days", "The day notes")}</span>${`<button type="button" class="layer-btn" data-sort data-view-state aria-label="Sorted by ${sort === "modified" ? "last changed" : "name"}" title="Sorted by ${sort === "modified" ? "last changed" : "name"}: sort by ${sort === "modified" ? "name" : "last changed"}">${sort === "modified" ? ICONS.history : ICONS.arrowDownAZ}</button>`}</div>
      ${rows.length ? `<ul class="pl-notes" role="listbox" aria-label="Notes">${list.map((r) => {
        const tasks = store.tasksOf(r.hash);
        const open = tasks.filter((t) => !isDone(t)).length;
        const title = store.titleOf(r);
        const on = r.name === focused()?.name;
        return `<li role="option" class="pl-note${on ? " is-focused" : ""}${openNames.has(r.name) ? " is-open" : ""}" data-note="${esc(r.hash)}" aria-selected="${on}" tabindex="0" draggable="true" title="Open it; Ctrl+click: new tab; Ctrl+Alt: split right"><span class="pl-note-title" title="${esc(title)}${r.hidden ? " (hidden)" : ""}">${r.hidden ? ICONS.eyeClosed : ""}${r.kind === "board" ? ICONS.columns3 : ""}${esc(title)}</span><span class="pl-note-file" title="${esc(r.name)}">${esc(r.name)}</span><span class="pl-note-snippet">${esc(store.snippet(r.hash))}</span>${r.tags.length ? `<span class="pl-note-tags">${r.tags.map((t) => `<button type="button" class="tag-chip is-filter" data-note-tag="${esc(t)}" data-view-state title="Show the notes tagged #${esc(t)}">#${esc(t)}</button>`).join("")}</span>` : ""}<span class="pl-note-meta">${esc(dayWords(dayOf(new Date(r.at))))}${tasks.length ? `<span class="pl-chip${open ? "" : " is-done"}" title="${esc(`${open} open of ${plural(tasks.length, "task")}`)}">${ICONS.squareCheckBig}${tasks.length - open}/${tasks.length}</span>` : ""}</span></li>`;
      }).join("")}</ul>${long ? showMoreButton({ open: listOpen, hidden, attrs: 'data-more-notes data-view-state' }) : ""}` : emptyHtml(ICONS.notebookPen, query ? "Nothing found" : "No notes here yet", query ? ["Try other words."] : [`<button type="button" class="assets-btn" data-new-note="${esc(folderId)}" data-command="planner.newNote">${ICONS.plus}New note</button>`])}`);
    // (a note's tags wider than its row scroll sideways, with the fade and arrow every such row has)
    for (const row of el.querySelectorAll<HTMLElement>(".pl-note-tags")) syncScroll(row);
    notesStatus(rows.length);
  };
  /** The status bar on the Notes page: the notes listed; the open note's words and when it changed; the list's order. */
  const notesStatus = (n: number): void => {
    const name = focused()?.name;
    const r = name ? store.named(name) : undefined;
    const focus = settings.get("planner.focus");
    setStatus(bar, [
      esc(plural(n, noteKind === "boards" ? "kanban" : "note")),
      r && r.kind !== "board" && esc(plural(store.words(r.hash), "word")),
      r && esc(`Changed ${new Date(r.at).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })}`),
    ], `<button type="button" class="layer-btn" data-notes-focus data-command="settings.set" aria-pressed="${focus}" aria-label="Focus mode" title="${focus ? "Show the sidebar and the notes list again" : "Only the note: hide the sidebar and the notes list"}">${ICONS.panelLeft}</button>`);
    root.classList.toggle("is-focus", focus);
  };
  const place: ViewPlace = {
    root: () => $("[data-editor]"),
    importFiles: (files) => h.importFiles(files),
    newNote: (file) => h.fileNote(file),
    show: async (hash) => {
      const r = store.row(hash);
      if (r && r.kind !== "calendar") await openNote(hash);
      else h.showInLibrary(hash);
    },
    showCanvas: () => h.showCanvas(),
    close: () => undefined, // (each tab's own: NoteTabs)
    moved: () => undefined, // (followed by its name: NoteTabs)
    refresh: () => store.refresh(),
    hidden: () => store.deps.assets.revealing,
  };
  /** The notes open, in tabs and splits (see NoteTabs); the focused one is the one the properties, the list and the status bar show. */
  let openNames = new Set<string>();
  const focused = (): { name: string; asText: boolean; view: OpenView | null } | null => tabs?.active() ?? null;
  let lastFocus = "";
  // (null while it is made: its first drawing tells `changed`, which reads it, before it is there)
  let tabs: NoteTabs | null = null;
  function tabsChanged(): void {
    if (!tabs) return;
    openNames = tabs.names();
    const f = tabs.active();
    root.classList.toggle("has-note", !!f); // (a small screen: the note, not the list)
    const key = `${f?.name ?? ""}|${f?.asText ?? ""}|${!!f?.view}`;
    if (key !== lastFocus) (lastFocus = key), void showDetails(f ? (store.named(f.name)?.hash ?? null) : null);
    if (shown && tab === "notes") renderNotesList();
  }
  const sideOpen = (on: boolean): void => {
    root.classList.toggle("is-side-open", on);
    $("[data-side-open]").setAttribute("aria-expanded", String(on));
  };
  /** The open note's properties and details (the Library's), beside it while asked for. */
  const showDetails = async (hash: string | null): Promise<void> => {
    const aside = details;
    const on = detailsOn && !!hash;
    aside.hidden = !on;
    (aside.previousElementSibling as HTMLElement).hidden = !on;
    // (the note's view read when it is asked for, not now: it may still be opening, and a later call may end before this one)
    const name = hash ? store.row(hash)?.name : undefined; // (by its name: a save gives the note a new version)
    const viewOf = (): OpenView | null => {
      const f = focused();
      return f && f.name === name ? f.view : null;
    };
    await h.library.detailsIn(on ? aside : null, hash ?? undefined, on ? { hash: hash!, show: (x) => openNote(x), goToText: (t) => viewOf()?.goToText?.(t) ?? false, get propsSlot() { return viewOf()?.propsSlot; } } : undefined);
  };
  const toggleDetails = (on: boolean): void => {
    detailsOn = on;
    for (const b of root.querySelectorAll<HTMLElement>("[data-details-toggle]")) b.setAttribute("aria-pressed", String(on)), (b.title = `${on ? "Hide" : "Show"} the focused note's properties`);
    const f = focused();
    void showDetails(on && f ? (store.named(f.name)?.hash ?? null) : null);
  };
  /** A note opened: in the focused tab (or gone to, open already), a new tab, or split right or down (NoteTabs). A calendar shows on its page. */
  async function openNote(hash: string, where: OpenWhere = "here", asText = false, write = false): Promise<void> {
    const r = store.row(hash);
    if (!r) return;
    root.classList.remove("show-list");
    if (r.kind === "calendar") return show("calendar", { hash });
    await tabs!.open(hash, where, asText, undefined, write);
  }

  // (made once what it calls is: showDetails, openNote)
  tabs = new NoteTabs($("[data-editor]"), {
    store,
    place,
    say,
    detailsOn: () => detailsOn,
    inLibrary: (hash) => h.showInLibrary(hash),
    save: (json) => void setSetting("planner.tabs", json),
    changed: () => tabsChanged(),
  }, settings.get("planner.tabs"));
  tabsChanged();
  // A note deleted here closes its tabs first (words not saved asked about, as its ×); kept open, it is not deleted.
  store.letGo = async (names) => {
    for (const n of names) await tabs!.closeNamed(n);
    const open = tabs!.names();
    return !names.some((n) => open.has(n));
  };

  /** The sidebars' long lists (task tags, alarms, tasks with no day, kanbans) shown whole: their keys. */
  const openLists = new Set<string>();
  /** A sidebar list cut to its first rows, and its "Show n more" (its key opens it). */
  const sideCap = <T,>(key: string, items: readonly T[], limit: number): { shown: readonly T[]; more: string } => {
    const { shown, hidden, long } = capList(items, limit, openLists.has(key));
    return { shown, more: long ? showMoreButton({ open: openLists.has(key), hidden, attrs: `data-more-list="${key}" data-view-state` }) : "" };
  };
  // ---- Tasks ----------------------------------------------------------------------------------------------------------------
  const listOf = (t: Task): TaskList[] => {
    const d = taskDay(t), now = today();
    if (isDone(t)) return ["done", "all"];
    const out: TaskList[] = ["all"];
    if (!d) out.push("anytime");
    else if (d <= now) out.push("today");
    else out.push("upcoming");
    return out;
  };
  const renderTasksSide = (): void => {
    const all = store.allTasks();
    const count = (l: TaskList): number => all.filter((x) => listOf(x.task).includes(l) && (!taskTag || x.task.tags.includes(taskTag))).length;
    const late = all.filter((x) => !isDone(x.task) && (taskDay(x.task) ?? "9999") < today()).length;
    const tags = new Map<string, number>();
    for (const x of all) if (!isDone(x.task)) for (const t of x.task.tags) tags.set(t, (tags.get(t) ?? 0) + 1);
    const row = (l: TaskList, icon: string, label: string): string =>
      `<button type="button" class="pl-side-row${taskList === l ? " is-on" : ""}" data-list-pick="${l}" data-view-state aria-pressed="${taskList === l}">${icon}<span class="pl-side-name">${label}</span>${l === "today" && late ? `<span class="pl-count is-late" title="${esc(`${late} late`)}">${late}</span>` : ""}<span class="pl-count">${count(l) || ""}</span></button>`;
    const upcoming = sideCap("alarms", h.clock()?.upcoming(48) ?? [], 8);
    const tagRows = sideCap("task-tags", [...tags].sort((a, b) => b[1] - a[1]), 40);
    morph($(`[data-side="tasks"]`), `<div class="pl-side-group">${row("today", ICONS.sun, "Today")}${row("upcoming", ICONS.calendarDays, "Upcoming")}${row("anytime", ICONS.listChecks, "Anytime")}${row("all", ICONS.layoutList, "All")}${row("done", ICONS.circleCheck, "Done")}</div>
      ${tags.size ? `<h4 class="pl-side-title">Tags</h4><div class="pl-side-group">${tagRows.shown.map(([t, n]) => `<button type="button" class="pl-side-row${taskTag === t ? " is-on" : ""}" data-task-tag="${esc(t)}" data-view-state aria-pressed="${taskTag === t}" title="#${esc(t)}">${ICONS.tag}<span class="pl-side-name">#${esc(t)}</span><span class="pl-count">${n}</span></button>`).join("")}</div>${tagRows.more}` : ""}
      ${upcoming.shown.length ? `<h4 class="pl-side-title">Alarms</h4><ul class="pl-alarm-list">${upcoming.shown.map((a) => `<li title="${esc(a.detail)}">${ICONS.bell}<span>${esc(`${dayWords(dayOf(new Date(a.at)))} ${timeWords(new Date(a.at).toTimeString().slice(0, 5))}`)}</span><span class="pl-side-name">${esc(a.title)}</span></li>`).join("")}</ul>${upcoming.more}` : ""}`);
  };
  const taskRow = (row: Row, t: Task): string =>
    `<li class="pl-task${isDone(t) ? " is-checked" : ""}${picked.has(`${row.name}\n${t.raw}`) ? " is-picked" : ""}" draggable="true" data-task-note="${esc(row.hash)}" data-line="${t.line}" data-raw="${esc(t.raw)}" style="--depth:${Math.min(t.depth, 4)}">${taskBox(t, t.text)}<span class="pl-task-body"><span class="pl-task-text">${taskWords(t.text)}</span><span class="pl-chips">${taskChips(t, { title: row.title, hash: row.hash })}</span></span><button type="button" class="layer-btn" data-task-more aria-haspopup="menu" data-command="planner.setTask" aria-label="${esc(t.text)}: more" title="Day, reminder, priority">${ICONS.ellipsis}</button></li>`;
  const renderTasks = (): void => {
    const q = (taskList === "all" || query ? search.value.trim().toLowerCase() : query.toLowerCase());
    const items = store.allTasks().filter((x) => listOf(x.task).includes(taskList) && (!taskTag || x.task.tags.includes(taskTag)) && (!q || x.task.text.toLowerCase().includes(q) || x.row.title.toLowerCase().includes(q)));
    items.sort((a, b) => (taskList === "done" ? (b.task.done ?? "").localeCompare(a.task.done ?? "") : taskOrder(a.task, b.task)) || a.row.title.localeCompare(b.row.title));
    const el = $("[data-tasks]");
    {
      const all = store.allTasks(), now = today();
      const open = all.filter((x) => !isDone(x.task));
      const late = open.filter((x) => (taskDay(x.task) ?? "9999") < now).length;
      setStatus(bar, [esc(`${open.length} open`), esc(`${open.filter((x) => taskDay(x.task) === now).length} today`), late > 0 && esc(`${late} late`), esc(`${all.length - open.length} done`), items.length !== open.length && esc(`${plural(items.length, "task")} shown`)], "");
    }
    if (!items.length) {
      morph(el, emptyHtml(ICONS.squareCheckBig, taskList === "today" ? "Nothing for today" : "No tasks here", taskList === "today" ? ["Add one above, or write <code>- [ ] a task</code> in any note: it shows here."] : ["Tasks are the checklist lines of your notes and boards."]));
      return;
    }
    // grouped: Today (late first), Upcoming by day, the others by note
    const groups = new Map<string, Array<{ row: Row; task: Task }>>();
    const now = today();
    for (const x of items) {
      const d = taskDay(x.task);
      const key = taskList === "today" ? (d && d < now ? "Late" : "Today") : taskList === "upcoming" ? dayWords(d!) : taskList === "done" ? (x.task.done ? dayWords(x.task.done) : "Done") : x.row.title;
      (groups.get(key) ?? groups.set(key, []).get(key)!).push(x);
    }
    const capped = capList([...groups], 40, tasksOpen);
    // (what is selected and no longer listed is let go: a task ticked out of Today, another list)
    const listed = new Set(items.map((x) => `${x.row.name}\n${x.task.raw}`));
    for (const k of [...picked]) if (!listed.has(k)) picked.delete(k);
    const batch = picked.size
      ? batchBar({ attr: "batch", label: "Selected tasks", count: plural(picked.size, "task"), command: "planner.changeTasks", all: "Every task listed", actions: [
          { id: "done", icon: ICONS.squareCheckBig, label: "Done", title: "Tick them" },
          { id: "todo", icon: ICONS.squareIcon, label: "To do", title: "Untick them" },
          { id: "due", icon: ICONS.calendarDays, label: "Day", title: "Give them a day", menu: true },
          { id: "priority", icon: ICONS.triangleAlert, label: "Priority", title: "Give them a priority", menu: true },
          { id: "remove", icon: ICONS.trash2, label: "Delete", title: "Take them out of their notes" },
        ] })
      : "";
    // (the same markup leaves the list alone: a store's update never replaces the bar or a row being pressed)
    morph(el, batchSlot(batch) + capped.shown.map(([g, list]) => `<section class="pl-task-group"><h4 class="pl-group-title${g === "Late" ? " is-late" : ""}">${esc(g)}<span class="pl-count">${list.length}</span></h4><ul class="pl-task-list">${list.map((x) => taskRow(x.row, x.task)).join("")}</ul></section>`).join("") + (capped.long ? showMoreButton({ open: tasksOpen, hidden: capped.hidden, attrs: "data-more-tasks data-view-state" }) : ""));
  };
  const quickRead = (): void => {
    const v = $<HTMLInputElement>("[data-quick]").value.trim();
    const out = $(".pl-quick-read");
    if (!v) return void (out.innerHTML = "");
    const q = parseQuick(v);
    const parts = [q.due ? `${ICONS.calendarDays}${esc(dayWords(q.due))}` : "", q.time ? `${ICONS.bell}${esc(timeWords(q.time))}` : "", q.repeat ? `${ICONS.repeat}${esc(q.repeat.unit === "weekday" ? "every weekday" : `every ${q.repeat.every > 1 ? `${q.repeat.every} ` : ""}${q.repeat.unit}${q.repeat.every > 1 ? "s" : ""}`)}` : "", q.priority ? `${ICONS.triangleAlert}${["", "Low", "Medium", "High"][q.priority]}` : ""].filter(Boolean);
    out.innerHTML = `<span class="pl-quick-text">${taskWords(q.text) || "&nbsp;"}</span>${parts.map((p) => `<span class="pl-chip">${p}</span>`).join("")}`;
  };
  const taskOf = (el: HTMLElement): { note: string; line: number; raw: string } | null => {
    const li = el.closest<HTMLElement>("[data-task-note]");
    return li ? { note: li.dataset["taskNote"]!, line: Number(li.dataset["line"]), raw: li.dataset["raw"]! } : null;
  };
  const selectAllTasks = (): void => {
    for (const li of root.querySelectorAll<HTMLElement>("[data-tasks] .pl-task[data-task-note]")) picked.add(pickKey(li));
    renderTasks();
  };
  /** The selected tasks, as planner.changeTasks takes them. */
  const pickedTasks = (): Array<{ note: string; line: number; raw: string }> =>
    store.allTasks().filter((x) => picked.has(`${x.row.name}\n${x.task.raw}`)).map((x) => ({ note: x.row.hash, line: x.task.line, raw: x.task.raw }));
  /** An action of the selection bar on every selected task (a day and a priority chosen first, a delete asked first). */
  const batchTasks = (action: string, anchor: HTMLElement): void => {
    const tasks = pickedTasks();
    if (!tasks.length) return;
    const go = (o: Record<string, unknown>): void => void run("planner.changeTasks", { tasks, action, ...o }).then(() => (picked.clear(), renderTasks()));
    if (action === "due") {
      const day = (n: number): string => addDays(today(), n);
      return openMoreMenu(anchor, [
        { label: "Today", icon: ICONS.calendarDays, hint: dayWords(today()), command: "planner.changeTasks", run: () => go({ due: today() }) },
        { label: "Tomorrow", icon: ICONS.calendarDays, hint: dayWords(day(1)), command: "planner.changeTasks", run: () => go({ due: day(1) }) },
        { label: "Next week", icon: ICONS.calendarDays, hint: dayWords(day(7)), command: "planner.changeTasks", run: () => go({ due: day(7) }) },
        { label: "Pick a day", icon: ICONS.calendarDays, hint: "A day of your choice", command: "planner.changeTasks", run: () => void promptDialog({ title: "Their day", lines: ["Written YYYY-MM-DD, or in words: fri, next monday, 12 dec"], value: today(), confirmLabel: "Set" }).then((v) => {
          const d = v ? (isDay(v.trim()) ? v.trim() : parseQuick(`x ${v}`).due) : undefined;
          if (d) go({ due: d });
        }) },
        { label: "No day", icon: ICONS.x, hint: "Take their day away", sep: true, command: "planner.changeTasks", run: () => go({ due: "none" }) },
      ], "Day");
    }
    if (action === "priority") return openMoreMenu(anchor, (["High", "Medium", "Low", "None"] as const).map((label, i) => ({ label, icon: ICONS.triangleAlert, hint: i === 3 ? "No priority" : `${label} priority`, command: "planner.changeTasks", run: () => go({ priority: 3 - i }) })), "Priority");
    if (action === "remove") return void confirmDialog({ title: `Delete ${plural(tasks.length, "task")}?`, lines: ["Their lines are taken out of their notes."], confirmLabel: "Delete", danger: true }).then((yes) => yes && go({}));
    go({});
  };
  const taskMenu = (anchor: HTMLElement, at: { note: string; line: number; raw: string }, pt?: MouseEvent): void => {
    const t = store.tasksOf(at.note).find((x) => x.raw === at.raw);
    if (!t) return;
    const set = (o: Record<string, unknown>) => () => void run("planner.setTask", { ...at, ...o });
    const now = today();
    const nextMonday = addDays(now, ((8 - dateOf(now).getDay()) % 7) || 7);
    const day = t.due ?? t.scheduled ?? now;
    menuAt(anchor, pt, [
      { label: "Today", icon: ICONS.sun, hint: dayWords(now), command: "planner.setTask", checked: t.due === now, run: set({ due: now }) },
      { label: "Tomorrow", icon: ICONS.calendarDays, hint: dayWords(addDays(now, 1)), command: "planner.setTask", checked: t.due === addDays(now, 1), run: set({ due: addDays(now, 1) }) },
      { label: "Next week", icon: ICONS.calendarArrowUp, hint: dayWords(nextMonday), command: "planner.setTask", run: set({ due: nextMonday }) },
      { label: "No day", icon: ICONS.circleSlash, hint: "Anytime", disabled: !t.due, command: "planner.setTask", run: set({ due: "none" }) },
      {
        label: "Reminder", icon: ICONS.bell, hint: t.remind ? `${dayWords(t.remind.day)} ${timeWords(t.remind.time)}` : "An alarm on its day", sep: true, command: "planner.setTask", run: () => undefined,
        sub: [
          ...["09:00", "12:00", "15:00", "18:00", "21:00"].map((time) => ({ label: timeWords(time), icon: ICONS.bell, hint: `On ${dayWords(day)}`, checked: t.remind?.time === time && t.remind.day === day, command: "planner.setTask", run: set({ remind: `${day} ${time}`, ...(t.due ? {} : { due: day }) }) })),
          { label: "In 1 hour", icon: ICONS.bell, hint: "From now", command: "planner.setTask", run: () => { const at1 = new Date(Date.now() + 3600_000); void run("planner.setTask", { ...at, remind: `${dayOf(at1)} ${at1.toTimeString().slice(0, 5)}`, ...(t.due ? {} : { due: dayOf(at1) }) }); } },
          { label: "No reminder", icon: ICONS.circleSlash, hint: "No alarm", disabled: !t.remind, sep: true, command: "planner.setTask", run: set({ remind: "none" }) },
        ],
      },
      {
        label: "Priority", icon: ICONS.triangleAlert, hint: ["None", "Low", "Medium", "High"][t.priority]!, command: "planner.setTask", run: () => undefined,
        sub: (["High", "Medium", "Low", "None"] as const).map((p, i) => ({ label: p, icon: ICONS.triangleAlert, hint: p === "None" ? "No priority" : `${p} priority`, checked: t.priority === 3 - i, command: "planner.setTask", run: set({ priority: 3 - i }) })),
      },
      { label: t.status === "/" ? "Not started" : "Doing", icon: ICONS.loader, hint: t.status === "/" ? "Back to to do" : "Mark it as started", command: "planner.setTask", run: set({ status: t.status === "/" ? "todo" : "doing" }) },
      { label: "Open note", icon: ICONS.fileText, hint: "Where it is written", sep: true, command: "go.notes", run: () => void show("notes", { hash: at.note }) },
      { label: "Delete", icon: ICONS.trash2, hint: "Take it out of its note", danger: true, command: "planner.removeTask", run: () => void confirmDialog({ title: "Delete the task?", lines: [`“${t.text}” is taken out of its note.`], confirmLabel: "Delete" }).then((yes) => yes && void run("planner.removeTask", at)) },
    ], "Task");
  };

  // ---- Boards -----------------------------------------------------------------------------------------------------------------
  const renderBoardsSide = (): void => {
    const boards = store.rows.filter((r) => r.kind === "board").sort((a, b) => store.titleOf(a).localeCompare(store.titleOf(b), undefined, { numeric: true }));
    // (the kanban shown, under its file's name now; gone: the first one shows, never an empty page beside a list of kanbans)
    const on = store.named(boardName);
    boardName = (on?.kind === "board" ? on : boards[0])?.name ?? "";
    const boardRows = sideCap("boards", boards, 40);
    // (the kanban shown is listed even when it is past the cut)
    const listed = boardRows.shown.some((r) => r.name === boardName) ? boardRows.shown : [...boardRows.shown, ...boards.filter((r) => r.name === boardName)];
    for (const n of [...pickedBoards]) if (!listed.some((r) => r.name === n)) pickedBoards.delete(n);
    const batch = pickedBoards.size ? batchBar({ attr: "boards", label: "Selected kanbans", count: plural(pickedBoards.size, "kanban"), command: "planner.removeBoards", all: "Every kanban listed", actions: [{ id: "remove", icon: ICONS.trash2, label: "Delete", title: "Delete them, with their cards" }] }) : "";
    morph($(`[data-side="boards"]`), `${batchSlot(batch)}<div class="pl-side-group">${listed.map((r) => {
      const open = store.tasksOf(r.hash).filter((t) => !isDone(t)).length;
      // (its name whole on hover; its ⋯, or a right click, for what is done to the kanban itself)
      return `<div class="pl-side-line"><button type="button" class="pl-side-row${r.name === boardName ? " is-on" : ""}${pickedBoards.has(r.name) ? " is-picked" : ""}" data-board-pick="${esc(r.hash)}" data-view-state aria-pressed="${r.name === boardName}" title="${esc(store.titleOf(r))}">${ICONS.columns3}<span class="pl-side-name">${esc(store.titleOf(r))}</span><span class="pl-count">${open || ""}</span></button><button type="button" class="side-more" data-board-more="${esc(r.hash)}" data-command="planner.renameBoard" aria-haspopup="menu" aria-label="${esc(store.titleOf(r))}: more" title="Rename, duplicate, export, delete">${ICONS.ellipsis}</button></div>`;
    }).join("")}</div>${boardRows.more}<button type="button" class="assets-btn pl-side-new" data-command="planner.newBoard" data-new-board>${ICONS.plus}New kanban</button>`);
    const page = $("[data-board-page]");
    const row = store.named(boardName);
    if (!row || row.kind !== "board") {
      pageBoard?.destroy();
      pageBoard = null;
      setStatus(bar, [esc(plural(0, "kanban"))], "");
      page.innerHTML = emptyHtml(ICONS.columns3, "No kanban yet", ["A kanban is a note of columns and cards: drag cards from one column to the next.", `<button type="button" class="assets-btn" data-new-board data-command="planner.newBoard">${ICONS.plus}New kanban</button> <button type="button" class="assets-btn" data-import-board data-command="planner.importBoard">${ICONS.arrowDownToLine}Import kanban</button>`]);
      return;
    }
    if (pageBoard?.hash !== row.hash || !page.contains(page.querySelector(".pl-board-title"))) {
      pageBoard?.destroy();
      page.innerHTML = `<div class="pl-board-head"><h2 class="pl-board-title"></h2><button type="button" class="assets-btn" data-board-text data-command="go.notes" title="Its text, in the notes editor">${ICONS.fileText}Text</button><button type="button" class="assets-btn" data-board-import data-command="planner.importBoard" title="Import a kanban file's cards into this one">${ICONS.arrowDownToLine}Import</button><button type="button" class="assets-btn" data-board-export data-command="planner.exportBoard" aria-haspopup="menu" title="This kanban, as a .json or its note (.md)">${ICONS.download}Export</button></div><div class="pl-board-wrap"></div>`;
      pageBoard = new BoardView(page.querySelector(".pl-board-wrap")!, store, row.hash);
      if (query) pageBoard.search(query.toLowerCase());
      pageBoard.onState = (st) => void (tab === "boards" && boardStatus(st));
    }
    page.querySelector(".pl-board-title")!.textContent = store.titleOf(row);
    if (pageBoard.state) boardStatus(pageBoard.state);
  };

  /** A kanban from a file: it is chosen, then read; its text goes to planner.importBoard (`into`: added to that kanban, not a new one). */
  const importBoard = (into?: string): void => {
    const pick = document.createElement("input");
    pick.type = "file";
    pick.accept = ".json,.md,application/json,text/markdown";
    // commands: planner.importBoard (the chosen file's text)
    pick.addEventListener("change", () => {
      const f = pick.files?.[0];
      if (f) void f.text().then((text) => pressCommand("planner.importBoard", { text, name: f.name, ...(into ? { into } : {}) }));
    });
    pick.click();
  };
  /** Kanbans deleted, asked first with how many cards go with them. */
  const deleteBoards = async (hashes: readonly string[]): Promise<void> => {
    const texts = await Promise.all(hashes.map((h) => store.readText(h)));
    const cards = texts.reduce((n, t) => n + readBoard(t ?? "").columns.reduce((m, c) => m + c.cards.length, 0), 0);
    const one = hashes.length === 1 ? store.row(hashes[0]!) : undefined;
    if (!(await confirmDialog({ title: one ? `Delete “${store.titleOf(one)}”?` : `Delete ${plural(hashes.length, "kanban")}?`, lines: [`${cards ? `${plural(cards, "card")} ${cards === 1 ? "goes" : "go"} with ${one ? "it" : "them"}. ` : ""}Undo brings ${one ? "it" : "them"} back.`], confirmLabel: "Delete", danger: true }))) return;
    pickedBoards.clear();
    if (one) return void run("planner.removeBoard", { board: one.hash });
    void run("planner.removeBoards", { boards: [...hashes] });
  };
  const selectAllBoards = (): void => {
    for (const b of root.querySelectorAll<HTMLElement>("[data-board-pick]")) pickedBoards.add(store.row(b.dataset["boardPick"]!)?.name ?? "");
    renderBoardsSide();
  };
  /** A kanban's two ways out: its ⋯ menu's Export, and the Export on its page. */
  const exportItems = (hash: string): MenuItem[] => [
    { label: "Kanban JSON (.json)", icon: ICONS.download, hint: "Opens in other kanban apps", command: "planner.exportBoard", run: () => void pressCommand("planner.exportBoard", { board: hash, format: "json" }) },
    { label: "Markdown (.md)", icon: ICONS.fileText, hint: "The kanban note itself", command: "planner.exportBoard", run: () => void pressCommand("planner.exportBoard", { board: hash, format: "md" }) },
  ];
  /** A kanban's own menu (its ⋯ in the sidebar, a right click on it): rename, duplicate, export, its text, the Library, delete. */
  const boardMenu = (anchor: HTMLElement, hash: string, pt?: MouseEvent): void => {
    const r = store.row(hash);
    if (!r) return;
    // (a right click on one of several selected: for all of them)
    if (pt && pickedBoards.size > 1 && pickedBoards.has(r.name))
      return menuAt(anchor, pt, [{ label: `Delete ${plural(pickedBoards.size, "kanban")}`, icon: ICONS.trash2, hint: "With their cards", danger: true, command: "planner.removeBoards", run: () => void deleteBoards(pickedHashes()) }], "Selected kanbans");
    menuAt(anchor, pt, [
      { label: "Rename", icon: ICONS.textCursorInput, hint: "Its title; its file keeps its name", command: "planner.renameBoard", run: () => void promptDialog({ title: "Rename the kanban", lines: [], value: store.titleOf(r), confirmLabel: "Rename" }).then(async (v) => {
        if (!v?.trim()) return;
        const res = await runCommand("planner.renameBoard", { board: r.hash, name: v.trim() });
        if (!res.ok) say(res.error);
      }) },
      { label: "Duplicate", icon: ICONS.copy, hint: "A copy with its columns and cards", command: "planner.duplicateBoard", run: () => void pressCommand("planner.duplicateBoard", { board: r.hash }) },
      { label: "Export", icon: ICONS.download, hint: "As a .json or its note (.md)", command: "planner.exportBoard", run: () => undefined, sub: exportItems(r.hash) },
      { label: "Import kanban", icon: ICONS.arrowDownToLine, hint: "Another, from a .json or .md file", command: "planner.importBoard", run: () => importBoard() },
      { label: "Open as text", icon: ICONS.fileText, hint: "Its note, in the notes editor", command: "go.notes", run: () => void show("notes", {}).then(() => openNote(r.hash, "tab", true)) },
      { label: "Show in Library", icon: ICONS.images, hint: "Its file among the others", command: "go.library", run: () => h.showInLibrary(r.hash) },
      { label: "Delete", icon: ICONS.trash2, hint: "Its note, with its cards", danger: true, sep: true, command: "planner.removeBoard", run: () => void deleteBoards([r.hash]) },
    ], "Kanban");
  };
  /** The status bar on the Kanban page: its cards, and how many the tags show. */
  const boardStatus = (st: { cards: number; shown: number }): void => setStatus(bar, [esc(plural(st.cards, "card")), st.shown !== st.cards && esc(`${st.shown} shown`)], "");

  // ---- Calendar ---------------------------------------------------------------------------------------------------------------
  /** The calendar moved a month, a week or the agenda's days (`n` −1 or 1), or back to today (0). */
  const calStep = (n: number): void => {
    const view = settings.get("planner.calView");
    if (n === 0) selected = today();
    else if (view === "month") month = monthStep(month, n);
    else selected = addDays(selected, n * (view === "week" ? 7 : 30));
    month = n === 0 || view !== "month" ? monthOf(selected) : month;
  };
  const calOptions = () => ({ hidden: hiddenCals, tasks: calTasks, weekStart: settings.get("planner.weekStart") === "sunday" ? 0 : 1, query: query.toLowerCase() });
  const renderCalendar = (): void => {
    const cals = store.calendars();
    morph($(`[data-side="calendar"]`), `<h4 class="pl-side-title">Calendars</h4><div class="pl-side-group">${cals.map((c) => `<label class="pl-side-row pl-cal-row" style="--ev:${esc(c.calendar.colour)}" title="${esc(c.row.name)}"><input type="checkbox" data-cal-show="${esc(c.row.name)}" data-view-state ${hiddenCals.has(c.row.name) ? "" : "checked"}><span class="layer-swatch" style="background:var(--ev)"></span><span class="pl-side-name">${esc(c.calendar.name)}</span><span class="pl-count">${c.calendar.events.length || ""}</span><button type="button" class="layer-btn" data-cal-more="${esc(c.row.hash)}" aria-haspopup="menu" data-command="planner.renameCalendar" aria-label="Calendar ${esc(c.calendar.name)}: more" title="More">${ICONS.ellipsis}</button></label>`).join("") || `<p class="pl-muted">None yet: a calendar is a .ics file. Import one into the library, or make one.</p>`}</div>
      <button type="button" class="assets-btn pl-side-new" data-command="planner.newCalendar" data-new-cal>${ICONS.plus}New calendar</button>
      <h4 class="pl-side-title">Show</h4><div class="pl-side-group"><label class="pl-side-row"><input type="checkbox" data-cal-tasks data-view-state ${calTasks ? "checked" : ""}><span class="pl-side-name">Tasks with a day</span></label></div>
      ${unscheduledHtml()}`);
    const m = dateOf(month);
    // (a month, the week of the day chosen, or the days ahead from it: the arrows go by that much)
    const view = settings.get("planner.calView"), unit = view === "month" ? "Month" : view === "week" ? "Week" : "Agenda";
    const title = view === "month" ? `${MONTHS[m.getMonth()]} <span class="pl-muted">${m.getFullYear()}</span>` : view === "week" ? `${esc(dayWords(weekOf(selected, calOptions().weekStart)))} <span class="pl-muted">week</span>` : `${esc(dayWords(selected))} <span class="pl-muted">on</span>`;
    const views = (["month", "week", "agenda"] as const).map((v) => `<button type="button" class="tag-chip is-filter" data-cal-view="${v}" data-view-state aria-pressed="${view === v}">${v === "month" ? "Month" : v === "week" ? "Week" : "Agenda"}</button>`).join("");
    morph($(".pl-cal-head"), `<h2 class="pl-cal-title">${title}</h2><div class="pl-cal-views" role="group" aria-label="Calendar view">${views}</div><div class="pl-cal-nav"><button type="button" class="layer-btn" data-month="-1" data-view-state aria-label="${unit} before" title="${unit} before (Page Up)">${ICONS.chevronLeft}</button><button type="button" class="assets-btn" data-month="0" data-view-state title="Back to today">Today</button><button type="button" class="layer-btn" data-month="1" data-view-state aria-label="${unit} after" title="${unit} after (Page Down)">${ICONS.chevronRight}</button></div>`);
    morph($(".pl-cal-month"), view === "week" ? weekHtml(store, selected, calOptions()) : view === "agenda" ? agendaHtml(store, selected, calOptions()) : monthHtml(store, month, selected, calOptions()));
    morph($("[data-dayside]"), dayHtml(store, selected, calOptions()));
    calStatus();
  };
  /** The status bar on the Calendar page: the day chosen, its events and tasks. */
  const calStatus = (): void => {
    const d = daysItems(store, [selected], calOptions()).get(selected);
    setStatus(bar, [esc(dayWords(selected)), esc(plural(d?.events.length ?? 0, "event")), esc(plural(d?.tasks.length ?? 0, "task"))], "");
  };
  /** Tasks with no day, to drag onto one. */
  const unscheduledHtml = (): string => {
    const { shown: list, more } = sideCap("no-day", store.allTasks().filter((x) => !isDone(x.task) && !taskDay(x.task)), 30);
    return list.length ? `<h4 class="pl-side-title" title="Drag one onto a day">No day yet</h4><ul class="pl-unscheduled">${list.map((x) => `<li class="pl-ev is-task" draggable="true" data-task-note="${esc(x.row.hash)}" data-line="${x.task.line}" data-raw="${esc(x.task.raw)}" title="Drag it onto a day · ${esc(x.row.title)}"><span class="pl-ev-title">${taskWords(x.task.text)}</span></li>`).join("")}</ul>${more}` : "";
  };

  // ---- Showing ----------------------------------------------------------------------------------------------------------------
  const headActions = (): void => {
    const a = $(".pl-head-actions");
    const b = (attrs: string, icon: string, label: string, title: string): string => `<button type="button" class="assets-btn" ${attrs} title="${esc(title)}">${icon}${esc(label)}</button>`;
    morph(a, tab === "notes" ? b('data-new-note="" data-command="planner.newNote"', ICONS.plus, "Note", "A new note") + b('data-today-note data-command="planner.openDay"', ICONS.calendarDays, "Today", "Today's note: a journal, its tasks")
      : tab === "tasks" ? b('data-today-note data-command="planner.openDay"', ICONS.calendarDays, "Today", "Today's note")
      : tab === "boards" ? b('data-new-board data-command="planner.newBoard"', ICONS.plus, "Kanban", "A new kanban") // (import and export: a kanban's ⋯ menu)
      : b('data-new-event data-command="planner.saveEvent"', ICONS.plus, "Event", "A new event") + b('data-new-cal data-command="planner.newCalendar"', ICONS.calendarDays, "Calendar", "A new calendar file"));
    search.placeholder = tab === "calendar" ? "Search events" : tab === "boards" ? "Search cards" : tab === "tasks" ? "Search tasks" : "Search notes";
  };
  /** A task or an event being dragged: nothing is drawn again under it (the browser would drop the drag), but once it ends. */
  let dragging = false, stale = false;
  /** Undo and Redo greyed out with nothing to take back or make again (their tooltips say so). */
  const syncUndo = (): void => {
    const u = $<HTMLButtonElement>("[data-planner-undo]"), r = $<HTMLButtonElement>("[data-planner-redo]");
    u.disabled = !store.canUndo;
    r.disabled = !store.canRedo;
    u.title = store.canUndo ? "Undo (Ctrl+Z)" : "Nothing to undo";
    r.title = store.canRedo ? "Redo (Ctrl+Shift+Z)" : "Nothing to redo";
  };
  const render = (): void => {
    if (!shown) return;
    syncUndo();
    if (dragging) return void (stale = true);
    for (const b of root.querySelectorAll<HTMLElement>("[data-tab]")) b.setAttribute("aria-selected", String(b.dataset["tab"] === tab));
    for (const p of root.querySelectorAll<HTMLElement>("[data-page]")) p.hidden = p.dataset["page"] !== tab;
    root.classList.toggle("on-notes", tab === "notes");
    // (the notes' list as soon as they are known; the rest is made of their words)
    if (!store.ready && !(tab === "notes" && store.listed)) {
      const page = $(`[data-page="${tab}"]`), p = store.progress;
      page.dataset["loading"] = p && p.total > READING_TOLD ? `Reading your notes… ${p.done} of ${p.total}` : "Reading your notes…";
      return;
    }
    delete $(`[data-page="${tab}"]`).dataset["loading"];
    if (tab === "notes") {
      renderNotesSide();
      renderNotesList();
    } else if (tab === "tasks") {
      renderTasksSide();
      renderTasks();
    } else if (tab === "boards") renderBoardsSide();
    else renderCalendar();
  };
  const stopFollow = store.subscribe(() => (tabs!.refresh(), render()));
  void stopFollow;

  async function show(t?: PlannerTab, open?: { hash?: string; day?: Day; where?: OpenWhere; write?: boolean }): Promise<void> {
    const was = shown;
    shown = true;
    root.hidden = false;
    if (t && t !== tab) {
      tab = t;
      void setSetting("planner.tab", t);
    }
    headActions();
    if (!store.ready) {
      render();
      await store.refresh();
    }
    if (open?.day) {
      selected = open.day;
      month = monthOf(open.day);
      if (!t) tab = "calendar";
    }
    if (open?.hash) {
      const r = store.row(open.hash);
      if (r?.kind === "calendar") {
        tab = "calendar";
        hiddenCals.delete(r.name);
      } else if (r) {
        if (tab === "boards" && r.kind === "board") boardName = r.name;
        else {
          tab = "notes";
          await openNote(r.hash, open.where, false, open.write);
        }
      }
      headActions();
    }
    render();
    if (!was) search.value = query;
  }

  // ---- Events -----------------------------------------------------------------------------------------------------------------
  // view-state: (which page and what is shown; every button that changes a file runs its command)
  root.addEventListener("click", (e) => {
    const t = e.target as HTMLElement;
    // (a small screen: the sidebar over the page, opened by its button, closed by a choice in it or the button again)
    if (t.closest("[data-side-open]")) return void sideOpen(!root.classList.contains("is-side-open"));
    // (a small screen shows one pane: the list, back from the open note, which stays open; a note picked shows it again)
    if (t.closest("[data-list-back]")) return void root.classList.add("show-list");
    if (root.classList.contains("is-side-open") && t.closest(".pl-side :is([data-scope], [data-list-pick], [data-task-tag], [data-board-pick], [data-cal-show])") && !t.closest("[data-folder-action], .side-more, .side-pin")) (sideOpen(false), tab === "notes" && root.classList.add("show-list"));
    const tabBtn = t.closest<HTMLElement>("[data-tab]");
    if (tabBtn) return void pressCommand(PLANNER_TABS.find((x) => x.id === tabBtn.dataset["tab"])?.command ?? "go.notes", {});
    const nk = t.closest<HTMLElement>("[data-note-kind]");
    if (nk) return void ((noteKind = nk.dataset["noteKind"] as NoteKind), (listOpen = false), renderNotesList());
    const ntag = t.closest<HTMLElement>("[data-note-tag]");
    if (ntag) return void h.library.viewIn(`tag:${ntag.dataset["noteTag"]!}`);
    if (t.closest("[data-details-toggle]")) return void toggleDetails(!detailsOn);
    if (t.closest("[data-sort]")) return void ((sort = sort === "modified" ? "name" : "modified"), renderNotesList());
    if (t.closest("[data-planner-undo]")) return void pressCommand("planner.undo", {});
    if (t.closest("[data-planner-redo]")) return void pressCommand("planner.redo", {});
    if (t.closest("[data-more-notes]")) return void ((listOpen = !listOpen), renderNotesList());
    const ml = t.closest<HTMLElement>("[data-more-list]")?.dataset["moreList"];
    if (ml) return void (openLists.has(ml) ? openLists.delete(ml) : openLists.add(ml), render());
    if (t.closest("[data-more-tasks]")) return void ((tasksOpen = !tasksOpen), renderTasks());
    const note = t.closest<HTMLElement>("[data-note]");
    if (note) return void openNote(note.dataset["note"]!, e.ctrlKey || e.metaKey ? (e.altKey ? "right" : "tab") : "here");
    const nn = t.closest<HTMLElement>("[data-new-note]");
    if (nn) return void pressCommand("planner.newNote", { folder: nn.dataset["newNote"] || folderNow(), ...(h.library.sideHidden() ? { hidden: true } : {}) });
    if (t.closest("[data-today-note]")) return void pressCommand("planner.openDay", { day: today() });
    if (t.closest("[data-new-board]")) return void pressCommand("planner.newBoard", {});
    if (t.closest("[data-import-board]")) return importBoard();
    if (t.closest("[data-new-cal]")) return void pressCommand("planner.newCalendar", {});
    const opn = t.closest<HTMLElement>("[data-open-note]");
    if (opn) return void pressCommand("go.notes", { tab: "notes", open: opn.dataset["openNote"]! });
    // tasks
    const lp = t.closest<HTMLElement>("[data-list-pick]");
    if (lp) return void ((taskList = lp.dataset["listPick"] as TaskList), (tasksOpen = false), renderTasksSide(), renderTasks());
    const tt = t.closest<HTMLElement>("[data-task-tag]");
    if (tt) return void ((taskTag = taskTag === tt.dataset["taskTag"] ? "" : tt.dataset["taskTag"]!), renderTasksSide(), renderTasks());
    if (t.matches(".pl-check") && t.closest("[data-task-note]")) {
      const at = taskOf(t)!;
      const tk = store.tasksOf(at.note).find((x) => x.raw === at.raw);
      return void run("planner.setTask", { ...at, status: tk && isDone(tk) ? "todo" : "x" });
    }
    const tm = t.closest<HTMLElement>("[data-task-more]");
    if (tm) return taskMenu(tm, taskOf(tm)!);
    // (a Ctrl or Shift click on a task selected it at its press: the click that follows does nothing more)
    if (t.closest("[data-tasks] .pl-task[data-task-note]") && (e.ctrlKey || e.metaKey || e.shiftKey) && !t.closest("a, button, input")) return;
    if (t.closest("[data-batch-all]")) return selectAllTasks();
    if (t.closest("[data-batch-clear]")) return void (picked.clear(), renderTasks());
    const bb = t.closest<HTMLElement>("[data-batch]");
    if (bb) return batchTasks(bb.dataset["batch"]!, bb);
    const tr = t.closest<HTMLElement>("[data-task-note]");
    if (tr && !t.closest("a, button, input")) {
      const at = taskOf(tr)!;
      return void taskDialog(store, at, { openNote: () => void pressCommand("go.notes", { tab: "notes", open: at.note }) });
    }
    // boards
    const bm = t.closest<HTMLElement>("[data-board-more]");
    if (bm) return boardMenu(bm, bm.dataset["boardMore"]!);
    if (t.closest("[data-boards-all]")) return selectAllBoards();
    if (t.closest("[data-boards-clear]")) return void (pickedBoards.clear(), renderBoardsSide());
    if (t.closest("[data-boards]")) return void deleteBoards(pickedHashes());
    const bp = t.closest<HTMLElement>("[data-board-pick]");
    // (a Ctrl or Shift click selected it at its press)
    if (bp && e.detail && (e.ctrlKey || e.metaKey || e.shiftKey)) return;
    if (bp) return void ((boardName = store.row(bp.dataset["boardPick"]!)?.name ?? ""), renderBoardsSide());
    if (t.closest("[data-board-text]")) {
      const r = store.named(boardName);
      if (r) void show("notes", {}).then(() => openNote(r.hash, "tab", true));
      return;
    }
    if (t.closest("[data-board-import]")) {
      const r = store.named(boardName);
      return r ? importBoard(r.hash) : undefined;
    }
    const ex = t.closest<HTMLElement>("[data-board-export]");
    if (ex) {
      const r = store.named(boardName);
      if (r) menuAt(ex, null, exportItems(r.hash), "Export");
      return;
    }
    // calendar
    const mo = t.closest<HTMLElement>("[data-month]");
    if (mo) {
      calStep(Number(mo.dataset["month"]));
      return renderCalendar();
    }
    if (t.closest("[data-notes-focus]")) return void (setSetting("planner.focus", !settings.get("planner.focus")), render());
    const cv = t.closest<HTMLElement>("[data-cal-view]");
    if (cv) {
      void setSetting("planner.calView", cv.dataset["calView"] as "month" | "week" | "agenda");
      return renderCalendar();
    }
    if (t.closest("[data-new-event]")) return void eventDialog(store, { day: selected, ...(firstCal() ? { calendar: firstCal()! } : {}) });
    if (t.closest("[data-day-note]")) return void pressCommand("planner.openDay", { day: selected });
    const cm = t.closest<HTMLElement>("[data-cal-more]");
    if (cm) {
      e.preventDefault(); // (inside the calendar's label: its box is not ticked by it)
      const hash = cm.dataset["calMore"]!;
      const c = store.calendarOf(hash);
      if (!c) return;
      return void openMoreMenu(cm, [
        { label: "Rename", icon: ICONS.textCursorInput, hint: "The name its events show under", command: "planner.renameCalendar", run: () => void promptDialog({ title: "Rename the calendar", lines: [], value: c.name, confirmLabel: "Rename" }).then((name) => name?.trim() && pressCommand("planner.renameCalendar", { calendar: hash, name: name.trim() })) },
        { label: "Colour", icon: ICONS.palette, hint: "The colour of its events", command: "planner.calendarColour", run: () => undefined, sub: CALENDAR_COLOURS.map((colour, i) => ({ label: COLOUR_NAMES[i]!, icon: ICONS.palette, hint: colour, checked: c.colour === colour, command: "planner.calendarColour", run: () => pressCommand("planner.calendarColour", { calendar: hash, colour }) })) },
        { label: "Delete", icon: ICONS.trash2, hint: c.events.length ? `With its ${plural(c.events.length, "event")}` : "The empty calendar", danger: true, sep: true, command: "planner.removeCalendar", run: () => void confirmDialog({ title: `Delete “${c.name}”?`, lines: [c.events.length ? `Its ${plural(c.events.length, "event")} go with it.` : "It has no events."], confirmLabel: "Delete", danger: true }).then((yes) => yes && pressCommand("planner.removeCalendar", { calendar: hash })) },
      ], "Calendar");
    }
    const od = t.closest<HTMLElement>("[data-open-day]");
    if (od) return void pressCommand("planner.openDay", { day: od.dataset["openDay"]! });
    const ev = t.closest<HTMLElement>("[data-event]");
    if (ev && (t.closest("[data-edit-event]") || (!t.closest("[data-remove-event]") && ev.closest(".pl-month")))) {
      const e2 = store.calendarOf(ev.dataset["cal"]!)?.events.find((x) => x.uid === ev.dataset["event"]);
      if (e2) void eventDialog(store, { day: ev.dataset["day"]!, event: e2, calendar: ev.dataset["cal"]! });
      return;
    }
    if (ev && t.closest("[data-remove-event]")) return removeEvent(ev);
    const more = t.closest<HTMLElement>("[data-day-more]");
    const day = t.closest<HTMLElement>(".pl-day");
    if (more || day) {
      selected = (more?.dataset["dayMore"] ?? day!.dataset["day"])!;
      // (only the mark and the day's list change: the month is not drawn again under the pointer, which would lose a double-click)
      for (const c of root.querySelectorAll<HTMLElement>(".pl-cal-month .pl-day")) {
        const on = c.dataset["day"] === selected;
        c.classList.toggle("is-selected", on);
        c.setAttribute("aria-selected", String(on));
        c.tabIndex = on ? 0 : -1;
      }
      morph($("[data-dayside]"), dayHtml(store, selected, calOptions()));
      calStatus();
      return;
    }
  });
  const firstCal = (): string | null => store.calendars().find((c) => !hiddenCals.has(c.row.name))?.row.hash ?? null;
  /** An event deleted, after asking (a repeating one: only that day, or every time): its × in the day's list, its menu. */
  const removeEvent = (ev: HTMLElement): void => {
    const e2 = store.calendarOf(ev.dataset["cal"]!)?.events.find((x) => x.uid === ev.dataset["event"]);
    if (!e2) return;
    void (async () => {
      let only = "";
      if (e2.rule) {
        // (a repeating event: this day only, or every time, chosen in plain sight)
        const day = ev.dataset["day"]!;
        const how = await chooseDialog({ title: `Delete “${e2.title}”?`, lines: ["It repeats."], confirmLabel: "Delete", choices: [
          { value: "one", label: `Only ${dayWords(day)}`, help: "The other times stay" },
          { value: "all", label: "Every time", help: "The event and all its repeats" },
        ] });
        if (!how) return;
        if (how === "one") only = day;
      } else if (!(await confirmDialog({ title: `Delete “${e2.title}”?`, lines: ["It is taken out of its calendar."], confirmLabel: "Delete" }))) return;
      void run("planner.removeEvent", { calendar: ev.dataset["cal"]!, uid: e2.uid, ...(only ? { day: only } : {}) });
      })();
  };
  /** What a right click shows: on a note of the list, an event, a day of the month (a task has its ⋯ menu). */
  const contextMenu = (t: HTMLElement, pt: MouseEvent): boolean => {
    const note = t.closest<HTMLElement>("[data-note]");
    if (note) {
      const r = store.row(note.dataset["note"]!);
      if (!r) return false;
      menuAt(note, pt, [
        { label: "Open", icon: ICONS.notebookPen, hint: "In the tab shown", command: "go.notes", run: () => void openNote(r.hash) },
        { label: "Open in tab", icon: ICONS.plus, hint: "A new tab beside the others", command: "go.notes", run: () => void openNote(r.hash, "tab") },
        { label: "Open beside", icon: ICONS.panelLeft, hint: "Side by side with the note shown", command: "go.notes", run: () => void openNote(r.hash, "right") },
        { label: "Show in Library", icon: ICONS.images, hint: "Its file among the others", command: "go.library", run: () => h.showInLibrary(r.hash) },
        { label: "Delete", icon: ICONS.trash2, hint: "Its file, to the trash", danger: true, sep: true, command: "planner.removeNote", run: () => void confirmDialog({ title: `Delete “${store.titleOf(r)}”?`, lines: ["Its file goes to the Library's trash. Undo brings it back."], confirmLabel: "Delete", danger: true }).then((yes) => yes && void run("planner.removeNote", { note: r.hash })) },
      ], "Note");
      return true;
    }
    const ev = t.closest<HTMLElement>("[data-event]");
    if (ev) {
      const e2 = store.calendarOf(ev.dataset["cal"]!)?.events.find((x) => x.uid === ev.dataset["event"]);
      if (!e2) return false;
      menuAt(ev, pt, [
        { label: "Edit", icon: ICONS.textCursorInput, hint: "Its time, repeat, reminder", command: "planner.saveEvent", run: () => void eventDialog(store, { day: ev.dataset["day"]!, event: e2, calendar: ev.dataset["cal"]! }) },
        { label: "Delete", icon: ICONS.trash2, hint: e2.rule ? "This day or every time" : "From its calendar", danger: true, sep: true, command: "planner.removeEvent", run: () => removeEvent(ev) },
      ], "Event");
      return true;
    }
    const day = t.closest<HTMLElement>(".pl-day[data-day]");
    if (day) {
      const d = day.dataset["day"]!;
      menuAt(day, pt, [
        { label: "New event", icon: ICONS.plus, hint: `On ${dayWords(d)}`, command: "planner.saveEvent", run: () => void eventDialog(store, { day: d }) },
        { label: "Day note", icon: ICONS.calendarDays, hint: "Its note, made if needed", command: "planner.openDay", run: () => void pressCommand("planner.openDay", { day: d }) },
      ], "Day");
      return true;
    }
    const task = t.closest<HTMLElement>("[data-task-note]");
    const at = task && taskOf(task);
    if (at) return taskMenu(task, at, pt), true;
    return false;
  };
  // (a middle click on a note of the list opens it in a new tab, as a browser's link; its press does not start the browser's scrolling)
  // view-state: (which tab shows a note)
  root.addEventListener("mousedown", (e) => {
    if (e.button === 1 && (e.target as HTMLElement).closest(".pl-note[data-note]")) e.preventDefault();
  });
  // view-state: (which tab shows a note)
  root.addEventListener("auxclick", (e) => {
    const note = e.button === 1 ? (e.target as HTMLElement).closest<HTMLElement>(".pl-note[data-note]") : null;
    if (!note) return;
    e.preventDefault();
    void openNote(note.dataset["note"]!, "tab");
  });
  // (a right click opens the menu of what is under it: a kanban of the sidebar, as its ⋯; a note; an event; a day; a task)
  // commands: planner.renameBoard, planner.removeNote, planner.saveEvent, planner.removeEvent, planner.openDay, planner.setTask
  root.addEventListener("contextmenu", (e) => {
    const t = e.target as HTMLElement;
    if (typingIn(t) || t.closest(".cm-editor")) return; // (a field keeps the browser's menu; a task's checkbox has the task's)
    const row = t.closest<HTMLElement>("[data-board-pick]");
    if (row) return void (e.preventDefault(), boardMenu(row, row.dataset["boardPick"]!, e));
    if (contextMenu(t, e)) e.preventDefault();
  });
  // view-state: (a double-click on a day makes an event there by planner.saveEvent's dialog)
  root.addEventListener("dblclick", (e) => {
    const day = (e.target as HTMLElement).closest<HTMLElement>(".pl-day");
    if (day && !(e.target as HTMLElement).closest("[data-event], [data-task-note], button")) void eventDialog(store, { day: day.dataset["day"]!, ...(firstCal() ? { calendar: firstCal()! } : {}) });
  });
  // view-state: (the calendars shown, the tasks shown: only the view)
  root.addEventListener("change", (e) => {
    const t = e.target as HTMLInputElement;
    if (t.dataset["calShow"] !== undefined) {
      if (t.checked) hiddenCals.delete(t.dataset["calShow"]);
      else hiddenCals.add(t.dataset["calShow"]);
      renderCalendar();
    } else if (t.dataset["calTasks"] !== undefined) {
      calTasks = t.checked;
      renderCalendar();
    }
  });
  // view-state: (typing in the search box only filters what is shown)
  search.addEventListener("input", () => {
    query = search.value.trim();
    listOpen = false;
    if (tab === "notes") {
      renderNotesList();
      if (query) store.readWords(() => void (query && tab === "notes" && renderNotesList()));
    } else if (tab === "tasks") renderTasks();
    else if (tab === "boards") pageBoard?.search(query.toLowerCase());
    else if (tab === "calendar") renderCalendar();
  });
  // view-state: (the quick add box: what it reads of the words shows under it as they are typed; Enter adds it by planner.addTask)
  root.addEventListener("input", (e) => {
    if ((e.target as HTMLElement).matches("[data-quick]")) quickRead();
  });
  // (at the press, as a click with Ctrl on a row that can be dragged is not a click in every browser; the bar acts on them all)
  // view-state: (selection on the Tasks page: Ctrl+click adds or takes away a task, Shift+click the tasks between)
  root.addEventListener("pointerdown", (e) => {
    const t = e.target as HTMLElement;
    const pickRow = t.closest<HTMLElement>("[data-tasks] .pl-task[data-task-note]");
    if (!pickRow || !selects(e) || t.closest("a, button, input")) return;
    e.preventDefault(); // (no text selected, no drag)
    const k = pickKey(pickRow);
    pickIn(picked, [...root.querySelectorAll<HTMLElement>("[data-tasks] .pl-task[data-task-note]")].map(pickKey), k, pickAnchor, e.shiftKey);
    pickAnchor = k;
    renderTasks();
  });
  // view-state: (kanbans selected in the sidebar as the tasks are; Shift from the one shown when none was)
  root.addEventListener("pointerdown", (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>("[data-board-pick]");
    if (!b || !selects(e)) return;
    e.preventDefault();
    const nameOf = (x: HTMLElement): string => store.row(x.dataset["boardPick"]!)?.name ?? "";
    const k = nameOf(b);
    pickIn(pickedBoards, [...root.querySelectorAll<HTMLElement>("[data-board-pick]")].map(nameOf), k, boardAnchor || boardName, e.shiftKey);
    boardAnchor = k;
    b.focus();
    renderBoardsSide();
  });
  // commands: planner.removeBoards (Delete on the selected kanbans); Ctrl+A in their list selects them all, Escape lets them go
  root.addEventListener("keydown", (e) => {
    const t = e.target as HTMLElement;
    if (tab !== "boards" || typingIn(t) || !t.closest('[data-side="boards"]') || document.querySelector("dialog[open]")) return;
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "a") return void (e.preventDefault(), selectAllBoards());
    if (!pickedBoards.size) return;
    if (e.key === "Escape") return void (e.preventDefault(), pickedBoards.clear(), renderBoardsSide());
    if (e.key === "Delete" || e.key === "Backspace") return void (e.preventDefault(), void deleteBoards(pickedHashes()));
  });
  // (the note tabs by key, in the editor too: Ctrl+W closes the tab shown, Ctrl+Tab and Ctrl+Shift+Tab go to the next and the one
  // before, Ctrl+Page Down and Up too, for a browser that keeps Ctrl+Tab and Ctrl+W for its own tabs)
  // view-state: (which note tab shows; closing one asks first about what is not saved, as its ×)
  document.addEventListener("keydown", (e) => {
    if (!shown || tab !== "notes" || !tabs || !(e.ctrlKey || e.metaKey) || e.altKey || document.querySelector("dialog[open]")) return;
    const k = e.key.toLowerCase();
    if (k === "w" && !e.shiftKey) (e.preventDefault(), void tabs.closeActive());
    else if (k === "tab" || k === "pagedown" || k === "pageup") (e.preventDefault(), tabs.step(k === "pageup" || (k === "tab" && e.shiftKey) ? -1 : 1));
  });
  // commands: planner.undo, planner.redo (Ctrl+Z, and Ctrl+Shift+Z or Ctrl+Y, while the Notes view shows and nothing is being typed:
  // a field, a note's editor and a dialog keep their own)
  document.addEventListener("keydown", (e) => {
    if (!shown || !(e.ctrlKey || e.metaKey) || e.altKey || document.querySelector("dialog[open]")) return;
    const k = e.key.toLowerCase();
    if (k !== "z" && k !== "y") return;
    const t = e.target as HTMLElement;
    console.info("diag key", k, t.tagName, t.className, typingIn(t));
    // (a ticked checkbox keeps the focus: Undo still takes the tick back; a field, a note's editor keep their own)
    if (typingIn(t) || t.closest?.(".cm-editor")) return;
    e.preventDefault();
    void pressCommand(k === "y" || e.shiftKey ? "planner.redo" : "planner.undo", {}, "key");
  });
  // commands: planner.changeTasks (Delete on the selected tasks); Ctrl+A selects every task listed, Escape lets them go
  root.addEventListener("keydown", (e) => {
    const t = e.target as HTMLElement;
    if (tab !== "tasks" || typingIn(t) || document.querySelector("dialog[open]")) return;
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "a") return void (e.preventDefault(), selectAllTasks());
    if (e.key === "Escape" && picked.size) return void (e.preventDefault(), picked.clear(), renderTasks());
    if ((e.key === "Delete" || e.key === "Backspace") && picked.size) return void (e.preventDefault(), batchTasks("remove", t));
  });
  // commands: (Enter in the quick add runs planner.addTask; in a day's box, planner.addTask for that day; on a note of the list, it opens)
  root.addEventListener("keydown", (e) => {
    const t = e.target as HTMLInputElement;
    if (e.key === "Enter" && t.matches("[data-quick]") && t.value.trim()) {
      e.preventDefault();
      const v = t.value;
      t.value = "";
      quickRead();
      // (with a tag picked in the sidebar, the task has it: it stays in the list it was typed in)
      const tagged = taskTag && !v.split(/\s+/).some((w) => w.toLowerCase() === `#${taskTag.toLowerCase()}`) ? `${v} #${taskTag}` : v;
      void run("planner.addTask", { text: tagged });
    } else if (e.key === "Enter" && t.matches("[data-add-day-task]") && t.value.trim()) {
      e.preventDefault();
      const v = t.value;
      t.value = "";
      // (into the day's note, whatever its name, made if needed: the calendar stays where it is)
      void run("planner.addTask", { text: v, day: selected, dayNote: true });
    } else if (e.key === "Enter" && t.matches("[data-note]")) void openNote(t.dataset["note"]!);
    else if ((e.key === "ArrowDown" || e.key === "ArrowUp") && t.matches("[data-note]")) {
      e.preventDefault();
      (e.key === "ArrowDown" ? t.nextElementSibling : t.previousElementSibling as HTMLElement | null)?.dispatchEvent(new Event("focus"));
      ((e.key === "ArrowDown" ? t.nextElementSibling : t.previousElementSibling) as HTMLElement | null)?.focus();
    } else if (tab === "calendar" && (e.key === "PageUp" || e.key === "PageDown") && !typingIn(t)) {
      e.preventDefault();
      calStep(e.key === "PageUp" ? -1 : 1);
      renderCalendar();
    } else if (tab === "calendar" && t.matches(".pl-day[data-day]") && DAY_KEYS[e.key] !== undefined) {
      // (the arrows go from day to day, a week up and down; Home and End to the week's ends; Enter opens the day's note; the month follows)
      e.preventDefault();
      if (e.key === "Enter") return void pressCommand("planner.openDay", { day: selected });
      const d = dateOf(selected), wd = (d.getDay() - (settings.get("planner.weekStart") === "sunday" ? 0 : 1) + 7) % 7;
      selected = addDays(selected, e.key === "Home" ? -wd : e.key === "End" ? 6 - wd : DAY_KEYS[e.key]!);
      month = monthOf(selected);
      renderCalendar();
      root.querySelector<HTMLElement>(`.pl-cal-month .pl-day[data-day="${selected}"]`)?.focus();
    }
  });
  // Drag a task (from the list, the calendar or the tray) or an event onto a day of the calendar: it moves there. A note of the list
  // goes as the Library's items do, onto a folder or a tag of the sidebar (the Library's own drop: library.dropOn).
  // view-state: (what is dragged; the drop runs planner.setTask, planner.moveEvent or library.dropOn)
  root.addEventListener("dragstart", (e) => {
    const t = elementOf(e.target);
    if (!t) return;
    if (!e.dataTransfer) return;
    const task = t.closest<HTMLElement>("[data-task-note]");
    const ev = t.closest<HTMLElement>("[data-event]");
    const note = t.closest<HTMLElement>(".pl-note[data-note]");
    if (note) {
      e.dataTransfer.setData(LIBRARY_DRAG, JSON.stringify([note.dataset["note"]]));
      e.dataTransfer.effectAllowed = "copyMove";
      return; // (not this view's drag: nothing of it waits for its end)
    }
    if (task) e.dataTransfer.setData(TASK_TYPE, JSON.stringify(taskOf(task)));
    else if (ev) e.dataTransfer.setData(EVENT_TYPE, JSON.stringify({ calendar: ev.dataset["cal"], uid: ev.dataset["event"], from: ev.dataset["day"] }));
    else return;
    e.dataTransfer.effectAllowed = "move";
    dragging = true;
  });
  // view-state: (the drag ended: what changed meanwhile is drawn)
  root.addEventListener("dragend", () => {
    dragging = false;
    if (stale) (stale = false), render();
  });
  // view-state: (where a dragged task or event would go)
  root.addEventListener("dragover", (e) => {
    const day = elementOf(e.target)?.closest<HTMLElement>(".pl-day");
    if (!day || !e.dataTransfer || (!e.dataTransfer.types.includes(TASK_TYPE) && !e.dataTransfer.types.includes(EVENT_TYPE))) return;
    e.preventDefault();
    for (const d of root.querySelectorAll(".pl-day.is-drop")) if (d !== day) d.classList.remove("is-drop");
    day.classList.add("is-drop");
  });
  // commands: (planner.setTask, planner.moveEvent)
  root.addEventListener("drop", (e) => {
    const day = elementOf(e.target)?.closest<HTMLElement>(".pl-day");
    if (!day || !e.dataTransfer) return clearDrop();
    if (dropOn(day, e.dataTransfer.getData(TASK_TYPE), e.dataTransfer.getData(EVENT_TYPE))) e.preventDefault();
  });
  const clearDrop = (): void => {
    for (const d of root.querySelectorAll(".pl-day.is-drop")) d.classList.remove("is-drop");
  };
  /** A task or an event (as dragged: their JSON) let go on a day: it moves there. Whether one was. */
  const dropOn = (day: HTMLElement, task: string, ev: string): boolean => {
    clearDrop();
    dragging = false;
    const to = day.dataset["day"]!;
    if (task) {
      void run("planner.setTask", { ...(JSON.parse(task) as object), due: to });
      return true;
    }
    if (!ev) return false;
    const x = JSON.parse(ev) as { calendar: string; uid: string; from: string };
    const e2 = store.calendarOf(x.calendar)?.events.find((y) => y.uid === x.uid);
    if (!e2) return true;
    // (moved by as many days as it was dropped from where it was grabbed)
    const shift = Math.round((dateOf(to).getTime() - dateOf(x.from).getTime()) / 86_400_000);
    if (shift) void run("planner.moveEvent", { calendar: x.calendar, uid: x.uid, day: addDays(e2.start, shift) });
    return true;
  };
  // On a touch screen, where the browser drags nothing: a task or an event of the calendar held a moment is lifted, follows the
  // finger and is let go on a day (a finger that moves before is scrolling).
  // commands: planner.setTask, planner.moveEvent (by dropOn, when it is let go)
  root.addEventListener("pointerdown", (e) => {
    if (e.pointerType !== "touch" || tab !== "calendar") return;
    const item = elementOf(e.target)?.closest<HTMLElement>(".pl-ev[data-task-note], .pl-ev[data-event], .pl-unscheduled [data-task-note]");
    if (!item || elementOf(e.target)?.closest("input, button")) return;
    const x0 = e.clientX, y0 = e.clientY;
    let lifted = false;
    const what = item.dataset["event"] ? { task: "", ev: JSON.stringify({ calendar: item.dataset["cal"], uid: item.dataset["event"], from: item.dataset["day"] }) } : { task: JSON.stringify(taskOf(item)), ev: "" };
    const hold = window.setTimeout(() => {
      lifted = dragging = true;
      item.classList.add("is-lifted");
      navigator.vibrate?.(15);
    }, TOUCH_HOLD_MS);
    const under = (ev: PointerEvent): HTMLElement | null => document.elementFromPoint(ev.clientX, ev.clientY)?.closest<HTMLElement>(".pl-day[data-day]") ?? null;
    const noScroll = (ev: TouchEvent): void => void (lifted && ev.preventDefault());
    const move = (ev: PointerEvent): void => {
      if (!lifted) return void (Math.hypot(ev.clientX - x0, ev.clientY - y0) > TOUCH_SLOP && end());
      const day = under(ev);
      for (const d of root.querySelectorAll(".pl-day.is-drop")) if (d !== day) d.classList.remove("is-drop");
      day?.classList.add("is-drop");
    };
    const up = (ev: PointerEvent): void => {
      const day = lifted ? under(ev) : null;
      end();
      if (day) dropOn(day, what.task, what.ev);
    };
    const end = (): void => {
      clearTimeout(hold);
      item.classList.remove("is-lifted");
      clearDrop();
      if (lifted && !(lifted = false)) (dragging = false), stale && ((stale = false), render());
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", end);
      window.removeEventListener("touchmove", noScroll);
    };
    // gesture: (the held item follows the finger: a day is marked under it)
    window.addEventListener("pointermove", move);
    // commands: planner.setTask, planner.moveEvent (let go on a day, by dropOn)
    window.addEventListener("pointerup", up);
    // view-state: (the touch taken by the browser: nothing moves, the item is put down where it was)
    window.addEventListener("pointercancel", end);
    // gesture: (no scrolling while an item is held)
    window.addEventListener("touchmove", noScroll, { passive: false });
  });

  return {
    show,
    /** Leave the view (a note open stays open, as it was, for when the view is back). */
    hide(): boolean {
      shown = false;
      root.hidden = true;
      // (the Library's sidebar and details go back to it)
      h.library.lendSide(null);
      void h.library.detailsIn(null);
      return true;
    },
    get shown(): boolean {
      return shown;
    },
    /** A note's tab pinned or unpinned (planner.pinTab). */
    /** A note's tabs closed (its hidden items locked): asked first about what is not saved, as its ×. */
    closeNote(name: string): Promise<void> {
      return tabs ? tabs.closeNamed(name) : Promise.resolve();
    },
    /**
     * Library items about to be deleted elsewhere (the Library, a canvas, a command): their tabs close. One with words not saved is not
     * closed and nothing is deleted: the reason why, else null.
     */
    async letGo(hashes: readonly string[]): Promise<string | null> {
      const open = tabs?.names();
      if (!tabs || !open?.size) return null;
      const byHash = new Map(store.rows.map((r) => [r.hash, r]));
      const rows = hashes.flatMap((x) => { const r = byHash.get(x); return r && open.has(r.name) ? [r] : []; });
      const dirty = rows.find((r) => tabs!.dirty(r.name));
      if (dirty) return `“${store.titleOf(dirty)}” is open in the Notes view with changes not saved. Save or close it first.`;
      for (const r of rows) await tabs.closeNamed(r.name);
      return null;
    },
    pin(name: string, on: boolean): boolean {
      return tabs!.pin(name, on);
    },
    /** The note open now (the debug hook and tests read it). */
    get openNote(): string {
      return focused()?.name ?? "";
    },
  };
}

export type PlannerView = ReturnType<typeof mountPlannerView>;
