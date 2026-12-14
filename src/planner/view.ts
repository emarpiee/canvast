import { pressCommand, runCommand } from "../commands/registry";
import { setSetting } from "../commands/settings-commands";
import { plural } from "../doc/plural";
import { esc } from "../ui/format";
import { ICONS } from "../ui/icons";
import { confirmDialog } from "../ui/confirm";
import { openMoreMenu } from "../ui/more-menu";
import { capList, showMoreButton } from "../ui/show-more";
import { viewKindOf, type OpenView, type ViewPlace } from "../ui/file-views";
import { setStatus, viewStatusBarHtml } from "../ui/status-bar";
import { LIBRARY_DRAG, type AssetsView } from "../ui/assets-view";
import { colGripHtml, wireColGrip } from "../ui/col-grip";
import { type Day, addDays, dayOf, dayWords, isDay, MONTHS, parseQuick, timeWords, today, dateOf } from "./dates";
import { type Task, isDone, taskDay, taskOrder } from "./tasks";
import { BoardView, elementOf } from "./board-ui";
import { taskDialog } from "./task-dialog";
import { EVENT_TYPE, TASK_TYPE, dayHtml, daysItems, eventDialog, monthHtml, monthOf, monthStep } from "./calendar-ui";
import { PLANNER_TABS, type PlannerTab } from "./commands";
import { emptyHtml, taskBox, taskChips, taskWords } from "./parts";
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
  library: Pick<AssetsView, "lendSide" | "scopeEntries" | "sideScope" | "onScope" | "viewIn" | "detailsIn">;
}

/** Which notes of the sidebar's choice are listed: all, the day notes or the kanban. */
type NoteKind = "all" | "days" | "boards";
type TaskList = "today" | "upcoming" | "anytime" | "all" | "done";

const LIST_CAP = 200;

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
  let openName = "";
  let openView: OpenView | null = null;
  let openBoard: BoardView | null = null;
  /** Notes open beside the first (Ctrl+click in the list), by name: each its own editor, saved as the first is. */
  const beside = new Map<string, { el: HTMLElement; view: OpenView | null; board: BoardView | null }>();
  const BESIDE_MAX = 3;
  let listOpen = false;
  // Tasks page
  let taskList: TaskList = "today";
  let taskTag = "";
  let tasksOpen = false;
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
      <button type="button" class="layer-btn pl-side-btn" data-side-open data-view-state aria-expanded="false" aria-label="Sidebar" title="Show the sidebar">${ICONS.panelLeft}</button>
      <div class="pl-tabs" role="tablist" aria-label="Notes view">${PLANNER_TABS.map((t) => `<button type="button" role="tab" data-tab="${t.id}" data-command="go.notes" aria-selected="false" aria-label="${esc(t.label)}" title="${esc(t.hint)}">${t.icon}<span>${esc(t.label)}</span></button>`).join("")}</div>
      <input type="search" class="pl-search" data-view-state placeholder="Search" aria-label="Search">
      <div class="pl-head-actions"></div>
    </header>
    <div class="pl-page" data-page="notes" hidden><aside class="pl-side pl-lib-side" data-side="notes"></aside>${grip("notes-side")}<div class="pl-list" data-list="notes"></div>${grip("notes-list")}<section class="pl-editor" data-editor><div class="pl-editor-head" hidden></div><div class="pl-editor-body viewer-note"><div></div></div></section>${grip("notes-details", "left")}<aside class="pl-details" data-details hidden></aside></div>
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
  root.querySelector<HTMLElement>('[data-grip="notes-details"]')!.hidden = true;
  const $ = <T extends HTMLElement = HTMLElement>(sel: string): T => root.querySelector<T>(sel)!;
  const search = $<HTMLInputElement>(".pl-search");
  const editorBody = $(".pl-editor-body > div");
  const bar = $(".pl-statusbar");
  const editorHead = $(".pl-editor-head");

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
    r.kind !== "calendar" && (!inLib || inLib.has(r.hash) || h.library.sideScope() === "all") && (noteKind === "all" || (noteKind === "days" ? !!store.dayOf(r.hash) : r.kind === "board"));
  const matches = (r: Row): boolean => {
    if (!query) return true;
    const q = query.toLowerCase();
    return store.titleOf(r).toLowerCase().includes(q) || r.name.toLowerCase().includes(q) || store.snippet(r.hash).toLowerCase().includes(q) || r.tags.some((t) => t.includes(q));
  };
  /** The Library's own sidebar, in this page while it shows. */
  const renderNotesSide = (): void => {
    const host = $(`[data-side="notes"]`);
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
  const folderNow = (): string => (h.library.sideScope().startsWith("folder:") ? h.library.sideScope().slice(7) : "");
  const renderNotesList = (): void => {
    const rows = store.rows.filter((r) => inScope(r) && matches(r));
    if (sort === "name") rows.sort((a, b) => a.title.localeCompare(b.title, undefined, { numeric: true }));
    const { shown: list, hidden } = capList(rows, LIST_CAP, listOpen);
    const el = $(`[data-list="notes"]`);
    const folderId = folderNow();
    const kindBtn = (k: NoteKind, label: string, title: string): string => `<button type="button" class="tag-chip is-filter" data-note-kind="${k}" data-view-state aria-pressed="${noteKind === k}" title="${title}">${label}</button>`;
    el.innerHTML = `<div class="pl-list-head"><span class="pl-note-kinds">${kindBtn("all", "All", "Every note of the sidebar's choice")}${kindBtn("days", "Days", "The day notes")}${kindBtn("boards", "Kanban", "The kanban notes")}</span></div>
      ${rows.length ? `<ul class="pl-notes" role="listbox" aria-label="Notes">${list.map((r) => {
        const tasks = store.tasksOf(r.hash);
        const open = tasks.filter((t) => !isDone(t)).length;
        const title = store.titleOf(r);
        return `<li role="option" class="pl-note${r.name === openName || beside.has(r.name) ? " is-open" : ""}" data-note="${esc(r.hash)}" aria-selected="${r.name === openName || beside.has(r.name)}" tabindex="0" draggable="true" title="Open it; Ctrl+click: beside the open one"><span class="pl-note-title" title="${esc(title)}">${r.kind === "board" ? ICONS.columns3 : ""}${esc(title)}</span><span class="pl-note-file" title="${esc(r.name)}">${esc(r.name)}</span>${r.tags.length ? `<span class="pl-note-tags">${r.tags.slice(0, 6).map((t) => `<button type="button" class="tag-chip is-filter" data-note-tag="${esc(t)}" data-view-state title="Show the notes tagged #${esc(t)}">#${esc(t)}</button>`).join("")}</span>` : ""}<span class="pl-note-snippet">${esc(store.snippet(r.hash))}</span><span class="pl-note-meta">${esc(dayWords(dayOf(new Date(r.at))))}${tasks.length ? `<span class="pl-chip${open ? "" : " is-done"}" title="${esc(`${open} open of ${plural(tasks.length, "task")}`)}">${ICONS.squareCheckBig}${tasks.length - open}/${tasks.length}</span>` : ""}</span></li>`;
      }).join("")}</ul>${showMoreButton({ open: listOpen, hidden, attrs: 'data-more-notes data-view-state' })}` : emptyHtml(ICONS.notebookPen, query ? "Nothing found" : "No notes here yet", query ? ["Try other words."] : [`<button type="button" class="assets-btn" data-new-note="${esc(folderId)}" data-command="planner.newNote">${ICONS.plus}New note</button>`])}`;
    notesStatus(rows.length);
  };
  /** The status bar on the Notes page: the notes listed; the open note's words and when it changed; the list's order. */
  const notesStatus = (n: number): void => {
    const r = openName ? store.named(openName) : undefined;
    setStatus(bar, [
      esc(plural(n, noteKind === "boards" ? "kanban" : "note")),
      r && r.kind !== "board" && esc(plural(store.words(r.hash), "word")),
      r && esc(`Changed ${new Date(r.at).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })}`),
    ], `<button type="button" class="layer-btn" data-sort data-view-state aria-label="Sorted by ${sort === "modified" ? "last changed" : "name"}" title="Sorted by ${sort === "modified" ? "last changed" : "name"}: sort by ${sort === "modified" ? "name" : "last changed"}">${sort === "modified" ? ICONS.history : ICONS.arrowDownAZ}</button>`);
  };
  const closeEditor = async (): Promise<boolean> => {
    if (openView && !(await openView.leave())) return false;
    openView?.close(true);
    openView = null;
    openBoard?.destroy();
    openBoard = null;
    openName = "";
    root.classList.remove("has-note"); // (a small screen: the list again)
    void showDetails(null);
    editorBody.replaceChildren();
    editorHead.hidden = true;
    return true;
  };
  const place: ViewPlace = {
    root: () => $(".pl-editor"),
    importFiles: (files) => h.importFiles(files),
    newNote: (file) => h.fileNote(file),
    show: async (hash) => {
      const r = store.row(hash);
      if (r && r.kind !== "calendar") await openNote(hash);
      else if (await closeEditor()) h.showInLibrary(hash);
    },
    showCanvas: () => h.showCanvas(),
    close: () => void closeEditor().then(() => renderNotesList()),
    moved: () => undefined, // (followed by its name)
    refresh: () => store.refresh(),
    hidden: () => store.deps.assets.revealing,
  };
  const editorHeadHtml = (r: Row, asText: boolean): string =>
    `<h2 class="pl-editor-title" title="${esc(r.name)}">${esc(r.title)}</h2>${r.kind === "board" ? `<button type="button" class="assets-btn" data-as-text data-view-state aria-pressed="${asText}" title="${asText ? "Show it as a board" : "Edit its text"}">${asText ? ICONS.columns3 : ICONS.fileText}${asText ? "Board" : "Text"}</button>` : ""}<button type="button" class="layer-btn" data-details-toggle data-view-state aria-pressed="${detailsOn}" aria-label="Properties" title="${detailsOn ? "Hide" : "Show"} its properties and details">${ICONS.panelRight}</button><button type="button" class="layer-btn" data-place data-command="library.place" aria-label="Place on the canvas" title="Place on the canvas">${ICONS.imageDown}</button><button type="button" class="layer-btn" data-in-library data-command="go.library" aria-label="Show in the Library" title="Show in the Library">${ICONS.library}</button><button type="button" class="layer-btn" data-close-note data-view-state aria-label="Close" title="Close">${ICONS.x}</button>`;
  const sideOpen = (on: boolean): void => {
    root.classList.toggle("is-side-open", on);
    $("[data-side-open]").setAttribute("aria-expanded", String(on));
  };
  /** The open note's properties and details (the Library's), beside it while asked for. */
  const showDetails = async (hash: string | null): Promise<void> => {
    const aside = $("[data-details]");
    const on = detailsOn && !!hash;
    aside.hidden = !on;
    (aside.previousElementSibling as HTMLElement).hidden = !on;
    await h.library.detailsIn(on ? aside : null, hash ?? undefined, on ? { hash: hash!, show: (x) => openNote(x), goToText: (t) => openView?.goToText?.(t) ?? false, propsSlot: openView?.propsSlot } : undefined);
  };
  const toggleDetails = (on: boolean): void => {
    detailsOn = on;
    const b = root.querySelector<HTMLElement>("[data-details-toggle]");
    if (b) b.setAttribute("aria-pressed", String(on)), (b.title = `${on ? "Hide" : "Show"} its properties and details`);
    void showDetails(on ? (store.named(openName)?.hash ?? null) : null);
  };
  /** A note opened beside the ones open (up to four side by side), its own editor; a second Ctrl+click on it closes it. */
  async function openBeside(hash: string): Promise<void> {
    const r = store.row(hash);
    if (!r || r.kind === "calendar") return;
    if (beside.has(r.name)) return closeBeside(r.name);
    if (!openName) return openNote(hash);
    if (r.name === openName) return;
    if (beside.size >= BESIDE_MAX) return say(`Four notes at most side by side: close one first.`);
    const el = document.createElement("section");
    el.className = "pl-editor is-beside";
    el.dataset["beside"] = r.name;
    el.innerHTML = `<div class="pl-editor-head"><h2 class="pl-editor-title" title="${esc(r.name)}">${esc(r.title)}</h2><button type="button" class="layer-btn" data-close-beside data-view-state aria-label="Close" title="Close">${ICONS.x}</button></div><div class="pl-editor-body viewer-note"><div></div></div>`;
    const after = [...root.querySelectorAll<HTMLElement>('[data-page="notes"] > .pl-editor')].pop()!;
    after.after(el);
    const pane: { el: HTMLElement; view: OpenView | null; board: BoardView | null } = { el, view: null, board: null };
    beside.set(r.name, pane);
    renderNotesList();
    const body = el.querySelector<HTMLElement>(".pl-editor-body > div")!;
    if (r.kind === "board") return void (pane.board = new BoardView(body, store, hash));
    const rec = await store.deps.assets.record(hash).catch(() => undefined);
    const k = rec ? await viewKindOf({ hash, name: r.name, blob: rec.blob }) : null;
    if (!rec || !k || beside.get(r.name) !== pane) return;
    try {
      pane.view = await k.open(body, { hash, name: r.name, blob: rec.blob }, store.deps, { ...place, root: () => el, close: () => void closeBeside(r.name) });
    } catch (err) {
      say(`This note could not be opened (“${r.name}”): ${(err as Error).message}.`);
    }
  }
  async function closeBeside(name: string): Promise<void> {
    const pane = beside.get(name);
    if (!pane || (pane.view && !(await pane.view.leave()))) return;
    pane.view?.close(true);
    pane.board?.destroy();
    pane.el.remove();
    beside.delete(name);
    renderNotesList();
  }

  async function openNote(hash: string, asText = false): Promise<void> {
    const r = store.row(hash);
    if (!r) return;
    if (r.kind === "calendar") return show("calendar", { hash });
    if (beside.has(r.name)) return; // (open beside already: it stays where it is)
    if (openName === r.name && (openView || openBoard) && !asText === !!openBoard) return;
    if (!(await closeEditor())) return;
    openName = r.name;
    root.classList.add("has-note");
    editorHead.hidden = false;
    editorHead.innerHTML = editorHeadHtml(r, asText);
    renderNotesList();
    void showDetails(hash);
    if (r.kind === "board" && !asText) {
      openBoard = new BoardView(editorBody, store, hash);
      return;
    }
    const rec = await store.deps.assets.record(hash).catch(() => undefined);
    const k = rec ? await viewKindOf({ hash, name: r.name, blob: rec.blob }) : null;
    if (!rec || !k || openName !== r.name) return;
    try {
      openView = await k.open(editorBody, { hash, name: r.name, blob: rec.blob }, store.deps, place);
      if (detailsOn) void showDetails(hash); // (again, with the note's top for its Properties)
    } catch (err) {
      say(`This note could not be opened (“${r.name}”): ${(err as Error).message}.`);
    }
  }

  // ---- Tasks ----------------------------------------------------------------------------------------------------------------
  const listOf = (t: Task): TaskList[] => {
    const d = taskDay(t), now = today();
    if (isDone(t)) return ["done", "all"];
    const out: TaskList[] = ["all"];
    if (!d) out.push("anytime");
    else if (d <= now) out.push("today");
    else if (d <= addDays(now, 14)) out.push("upcoming");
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
    const upcoming = h.clock()?.upcoming(48) ?? [];
    $(`[data-side="tasks"]`).innerHTML = `<div class="pl-side-group">${row("today", ICONS.sun, "Today")}${row("upcoming", ICONS.calendarDays, "Upcoming")}${row("anytime", ICONS.listChecks, "Anytime")}${row("all", ICONS.layoutList, "All")}${row("done", ICONS.circleCheck, "Done")}</div>
      ${tags.size ? `<h4 class="pl-side-title">Tags</h4><div class="pl-side-group">${[...tags].sort((a, b) => b[1] - a[1]).slice(0, 40).map(([t, n]) => `<button type="button" class="pl-side-row${taskTag === t ? " is-on" : ""}" data-task-tag="${esc(t)}" data-view-state aria-pressed="${taskTag === t}">${ICONS.tag}<span class="pl-side-name">#${esc(t)}</span><span class="pl-count">${n}</span></button>`).join("")}</div>` : ""}
      ${upcoming.length ? `<h4 class="pl-side-title">Alarms</h4><ul class="pl-alarm-list">${upcoming.slice(0, 8).map((a) => `<li title="${esc(a.detail)}">${ICONS.bell}<span>${esc(`${dayWords(dayOf(new Date(a.at)))} ${timeWords(new Date(a.at).toTimeString().slice(0, 5))}`)}</span><span class="pl-side-name">${esc(a.title)}</span></li>`).join("")}</ul>` : ""}`;
  };
  const taskRow = (row: Row, t: Task): string =>
    `<li class="pl-task${isDone(t) ? " is-checked" : ""}" draggable="true" data-task-note="${esc(row.hash)}" data-line="${t.line}" data-raw="${esc(t.raw)}" style="--depth:${Math.min(t.depth, 4)}">${taskBox(t, t.text)}<span class="pl-task-body"><span class="pl-task-text">${taskWords(t.text)}</span><span class="pl-chips">${taskChips(t, { title: row.title, hash: row.hash })}</span></span><button type="button" class="layer-btn" data-task-more aria-haspopup="menu" data-command="planner.setTask" aria-label="${esc(t.text)}: more" title="Day, reminder, priority">${ICONS.ellipsis}</button></li>`;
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
      el.innerHTML = emptyHtml(ICONS.squareCheckBig, taskList === "today" ? "Nothing for today" : "No tasks here", taskList === "today" ? ["Add one above, or write <code>- [ ] a task</code> in any note: it shows here."] : ["Tasks are the checklist lines of your notes and boards."]);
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
    el.innerHTML = capped.shown.map(([g, list]) => `<section class="pl-task-group"><h4 class="pl-group-title${g === "Late" ? " is-late" : ""}">${esc(g)}<span class="pl-count">${list.length}</span></h4><ul class="pl-task-list">${list.map((x) => taskRow(x.row, x.task)).join("")}</ul></section>`).join("") + showMoreButton({ open: tasksOpen, hidden: capped.hidden, attrs: "data-more-tasks data-view-state" });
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
  const taskMenu = (anchor: HTMLElement, at: { note: string; line: number; raw: string }): void => {
    const t = store.tasksOf(at.note).find((x) => x.raw === at.raw);
    if (!t) return;
    const set = (o: Record<string, unknown>) => () => void run("planner.setTask", { ...at, ...o });
    const now = today();
    const nextMonday = addDays(now, ((8 - dateOf(now).getDay()) % 7) || 7);
    const day = t.due ?? t.scheduled ?? now;
    openMoreMenu(anchor, [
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
    const boards = store.rows.filter((r) => r.kind === "board").sort((a, b) => a.title.localeCompare(b.title));
    if (!boardName && boards[0]) boardName = boards[0].name;
    $(`[data-side="boards"]`).innerHTML = `<div class="pl-side-group">${boards.map((r) => {
      const open = store.tasksOf(r.hash).filter((t) => !isDone(t)).length;
      return `<button type="button" class="pl-side-row${r.name === boardName ? " is-on" : ""}" data-board-pick="${esc(r.hash)}" data-view-state aria-pressed="${r.name === boardName}">${ICONS.columns3}<span class="pl-side-name">${esc(r.title)}</span><span class="pl-count">${open || ""}</span></button>`;
    }).join("")}</div><button type="button" class="assets-btn pl-side-new" data-command="planner.newBoard" data-new-board>${ICONS.plus}New kanban</button>`;
    const page = $("[data-board-page]");
    const row = store.named(boardName);
    if (!row || row.kind !== "board") {
      pageBoard?.destroy();
      pageBoard = null;
      setStatus(bar, [esc(plural(0, "kanban"))], "");
      page.innerHTML = emptyHtml(ICONS.columns3, "No kanban yet", ["A kanban is a note of columns and cards: drag cards from one column to the next.", `<button type="button" class="assets-btn" data-new-board data-command="planner.newBoard">${ICONS.plus}New kanban</button>`]);
      return;
    }
    if (pageBoard?.hash !== row.hash || !page.contains(page.querySelector(".pl-board-title"))) {
      pageBoard?.destroy();
      page.innerHTML = `<div class="pl-board-head"><h2 class="pl-board-title">${esc(row.title)}</h2><button type="button" class="assets-btn" data-board-text data-command="go.notes" title="Its text, in the notes editor">${ICONS.fileText}Text</button></div><div class="pl-board-wrap"></div>`;
      pageBoard = new BoardView(page.querySelector(".pl-board-wrap")!, store, row.hash);
      pageBoard.onState = (st) => void (tab === "boards" && boardStatus(st));
    }
    if (pageBoard.state) boardStatus(pageBoard.state);
  };

  /** The status bar on the Kanban page: its cards, and how many the tags show. */
  const boardStatus = (st: { cards: number; shown: number }): void => setStatus(bar, [esc(plural(st.cards, "card")), st.shown !== st.cards && esc(`${st.shown} shown`)], "");

  // ---- Calendar ---------------------------------------------------------------------------------------------------------------
  const calOptions = () => ({ hidden: hiddenCals, tasks: calTasks, weekStart: settings.get("planner.weekStart") === "sunday" ? 0 : 1 });
  const renderCalendar = (): void => {
    const cals = store.calendars();
    $(`[data-side="calendar"]`).innerHTML = `<h4 class="pl-side-title">Calendars</h4><div class="pl-side-group">${cals.map((c) => `<label class="pl-side-row pl-cal-row" style="--ev:${esc(c.calendar.colour)}" title="${esc(c.row.name)}"><input type="checkbox" data-cal-show="${esc(c.row.name)}" data-view-state ${hiddenCals.has(c.row.name) ? "" : "checked"}><span class="pl-side-name">${esc(c.calendar.name)}</span><span class="pl-count">${c.calendar.events.length || ""}</span></label>`).join("") || `<p class="pl-muted">None yet: a calendar is a .ics file. Import one into the library, or make one.</p>`}</div>
      <button type="button" class="assets-btn pl-side-new" data-command="planner.newCalendar" data-new-cal>${ICONS.plus}New calendar</button>
      <h4 class="pl-side-title">Show</h4><div class="pl-side-group"><label class="pl-side-row"><input type="checkbox" data-cal-tasks data-view-state ${calTasks ? "checked" : ""}><span class="pl-side-name">Tasks with a day</span></label></div>
      ${unscheduledHtml()}`;
    const m = dateOf(month);
    $(".pl-cal-head").innerHTML = `<h2 class="pl-cal-title">${MONTHS[m.getMonth()]} <span class="pl-muted">${m.getFullYear()}</span></h2><div class="pl-cal-nav"><button type="button" class="layer-btn" data-month="-1" data-view-state aria-label="Month before" title="Month before (Page Up)">${ICONS.chevronLeft}</button><button type="button" class="assets-btn" data-month="0" data-view-state title="This month">Today</button><button type="button" class="layer-btn" data-month="1" data-view-state aria-label="Month after" title="Month after (Page Down)">${ICONS.chevronRight}</button></div><button type="button" class="assets-btn is-primary" data-new-event data-command="planner.saveEvent">${ICONS.plus}Event</button>`;
    $(".pl-cal-month").innerHTML = monthHtml(store, month, selected, calOptions());
    $("[data-dayside]").innerHTML = dayHtml(store, selected, calOptions());
    calStatus();
  };
  /** The status bar on the Calendar page: the day chosen, its events and tasks. */
  const calStatus = (): void => {
    const d = daysItems(store, [selected], calOptions()).get(selected);
    setStatus(bar, [esc(dayWords(selected)), esc(plural(d?.events.length ?? 0, "event")), esc(plural(d?.tasks.length ?? 0, "task"))], "");
  };
  /** Tasks with no day, to drag onto one. */
  const unscheduledHtml = (): string => {
    const list = store.allTasks().filter((x) => !isDone(x.task) && !taskDay(x.task)).slice(0, 30);
    return list.length ? `<h4 class="pl-side-title" title="Drag one onto a day">No day yet</h4><ul class="pl-unscheduled">${list.map((x) => `<li class="pl-ev is-task" draggable="true" data-task-note="${esc(x.row.hash)}" data-line="${x.task.line}" data-raw="${esc(x.task.raw)}" title="Drag it onto a day · ${esc(x.row.title)}"><span class="pl-ev-title">${taskWords(x.task.text)}</span></li>`).join("")}</ul>` : "";
  };

  // ---- Showing ----------------------------------------------------------------------------------------------------------------
  const headActions = (): void => {
    const a = $(".pl-head-actions");
    const b = (attrs: string, icon: string, label: string, title: string): string => `<button type="button" class="assets-btn" ${attrs} title="${esc(title)}">${icon}${esc(label)}</button>`;
    a.innerHTML = tab === "notes" ? b('data-new-note="" data-command="planner.newNote"', ICONS.plus, "Note", "A new note") + b('data-today-note data-command="planner.openDay"', ICONS.calendarDays, "Today", "Today's note: a journal, its tasks")
      : tab === "tasks" ? b('data-today-note data-command="planner.openDay"', ICONS.calendarDays, "Today", "Today's note")
      : tab === "boards" ? b('data-new-board data-command="planner.newBoard"', ICONS.plus, "Kanban", "A new kanban")
      : b('data-new-event data-command="planner.saveEvent"', ICONS.plus, "Event", "A new event") + b('data-new-cal data-command="planner.newCalendar"', ICONS.calendarDays, "Calendar", "A new calendar file");
    search.placeholder = tab === "notes" ? "Search notes" : tab === "tasks" ? "Search tasks" : tab === "boards" ? "Search kanban" : "Search";
    search.hidden = tab === "calendar" || tab === "boards";
  };
  /** A task or an event being dragged: nothing is drawn again under it (the browser would drop the drag), but once it ends. */
  let dragging = false, stale = false;
  const render = (): void => {
    if (!shown) return;
    if (dragging) return void (stale = true);
    for (const b of root.querySelectorAll<HTMLElement>("[data-tab]")) b.setAttribute("aria-selected", String(b.dataset["tab"] === tab));
    for (const p of root.querySelectorAll<HTMLElement>("[data-page]")) p.hidden = p.dataset["page"] !== tab;
    if (!store.ready) return void ($(`[data-page="${tab}"]`).dataset["loading"] = "");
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
  const stopFollow = store.subscribe(() => render());
  void stopFollow;

  async function show(t?: PlannerTab, open?: { hash?: string; day?: Day }): Promise<void> {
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
          await openNote(r.hash);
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
    if (root.classList.contains("is-side-open") && t.closest(".pl-side :is([data-scope], [data-list-pick], [data-task-tag], [data-board-pick], [data-cal-show])") && !t.closest("[data-folder-action], .side-more, .side-pin")) sideOpen(false);
    const tabBtn = t.closest<HTMLElement>("[data-tab]");
    if (tabBtn) return void pressCommand("go.notes", { tab: tabBtn.dataset["tab"]! });
    const nk = t.closest<HTMLElement>("[data-note-kind]");
    if (nk) return void ((noteKind = nk.dataset["noteKind"] as NoteKind), (listOpen = false), renderNotesList());
    const ntag = t.closest<HTMLElement>("[data-note-tag]");
    if (ntag) return void h.library.viewIn(`tag:${ntag.dataset["noteTag"]!}`);
    if (t.closest("[data-details-toggle]")) return void toggleDetails(!detailsOn);
    if (t.closest("[data-sort]")) return void ((sort = sort === "modified" ? "name" : "modified"), renderNotesList());
    if (t.closest("[data-more-notes]")) return void ((listOpen = !listOpen), renderNotesList());
    if (t.closest("[data-more-tasks]")) return void ((tasksOpen = !tasksOpen), renderTasks());
    const note = t.closest<HTMLElement>("[data-note]");
    if (note) return void (e.ctrlKey || e.metaKey ? openBeside(note.dataset["note"]!) : openNote(note.dataset["note"]!));
    const shut = t.closest<HTMLElement>("[data-close-beside]");
    if (shut) return void closeBeside(shut.closest<HTMLElement>("[data-beside]")!.dataset["beside"]!);
    const nn = t.closest<HTMLElement>("[data-new-note]");
    if (nn) return void pressCommand("planner.newNote", { folder: nn.dataset["newNote"] || folderNow() });
    if (t.closest("[data-today-note]")) return void pressCommand("planner.openDay", { day: today() });
    if (t.closest("[data-new-board]")) return void pressCommand("planner.newBoard", {});
    if (t.closest("[data-new-cal]")) return void pressCommand("planner.newCalendar", {});
    if (t.closest("[data-close-note]")) return void closeEditor().then(() => renderNotesList());
    if (t.closest("[data-as-text]")) {
      const r = store.named(openName);
      const asText = !openView;
      if (r) void closeEditor().then(() => openNote(r.hash, asText));
      return;
    }
    if (t.closest("[data-place]")) {
      const r = store.named(openName);
      if (r) pressCommand("library.place", { hash: r.hash });
      return;
    }
    if (t.closest("[data-in-library]")) {
      const r = store.named(openName);
      if (r) h.showInLibrary(r.hash);
      return;
    }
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
    const tr = t.closest<HTMLElement>("[data-task-note]");
    if (tr && !t.closest("a, button, input")) {
      const at = taskOf(tr)!;
      return void taskDialog(store, at, { openNote: () => void pressCommand("go.notes", { tab: "notes", open: at.note }) });
    }
    // boards
    const bp = t.closest<HTMLElement>("[data-board-pick]");
    if (bp) return void ((boardName = store.row(bp.dataset["boardPick"]!)?.name ?? ""), renderBoardsSide());
    if (t.closest("[data-board-text]")) {
      const r = store.named(boardName);
      if (r) void show("notes", {}).then(() => openNote(r.hash, true));
      return;
    }
    // calendar
    const mo = t.closest<HTMLElement>("[data-month]");
    if (mo) {
      const n = Number(mo.dataset["month"]);
      month = n === 0 ? monthOf(today()) : monthStep(month, n);
      if (n === 0) selected = today();
      return renderCalendar();
    }
    if (t.closest("[data-new-event]")) return void eventDialog(store, { day: selected, ...(firstCal() ? { calendar: firstCal()! } : {}) });
    if (t.closest("[data-day-note]")) return void pressCommand("planner.openDay", { day: selected });
    const ev = t.closest<HTMLElement>("[data-event]");
    if (ev && (t.closest("[data-edit-event]") || (!t.closest("[data-remove-event]") && ev.closest(".pl-month")))) {
      const e2 = store.calendarOf(ev.dataset["cal"]!)?.events.find((x) => x.uid === ev.dataset["event"]);
      if (e2) void eventDialog(store, { day: ev.dataset["day"]!, event: e2, calendar: ev.dataset["cal"]! });
      return;
    }
    if (ev && t.closest("[data-remove-event]")) {
      const e2 = store.calendarOf(ev.dataset["cal"]!)?.events.find((x) => x.uid === ev.dataset["event"]);
      if (!e2) return;
      void (async () => {
        let only = "";
        if (e2.rule) {
          const yes = await confirmDialog({ title: `Delete “${e2.title}”?`, lines: ["It repeats. Delete every time it happens? (Cancel leaves it; to take out only this day, choose it in the day's list and press Delete again with Shift.)"], confirmLabel: "Delete all" });
          if (!yes) return;
        } else if (!(await confirmDialog({ title: `Delete “${e2.title}”?`, lines: ["It is taken out of its calendar."], confirmLabel: "Delete" }))) return;
        if ((e as MouseEvent).shiftKey && e2.rule) only = ev.dataset["day"]!;
        void run("planner.removeEvent", { calendar: ev.dataset["cal"]!, uid: e2.uid, ...(only ? { day: only } : {}) });
      })();
      return;
    }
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
      $("[data-dayside]").innerHTML = dayHtml(store, selected, calOptions());
      calStatus();
      return;
    }
  });
  const firstCal = (): string | null => store.calendars().find((c) => !hiddenCals.has(c.row.name))?.row.hash ?? null;
  // view-state: (a double-click on a day makes an event there by planner.saveEvent's dialog)
  root.addEventListener("dblclick", (e) => {
    const day = (e.target as HTMLElement).closest<HTMLElement>(".pl-day");
    if (day && !(e.target as HTMLElement).closest("[data-event], [data-task-note]")) void eventDialog(store, { day: day.dataset["day"]!, ...(firstCal() ? { calendar: firstCal()! } : {}) });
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
    if (tab === "notes") renderNotesList();
    else if (tab === "tasks") renderTasks();
  });
  // view-state: (the quick add box: what it reads of the words shows under it as they are typed; Enter adds it by planner.addTask)
  root.addEventListener("input", (e) => {
    if ((e.target as HTMLElement).matches("[data-quick]")) quickRead();
  });
  // commands: (Enter in the quick add runs planner.addTask; in a day's box, planner.addTask for that day; on a note of the list, it opens)
  root.addEventListener("keydown", (e) => {
    const t = e.target as HTMLInputElement;
    if (e.key === "Enter" && t.matches("[data-quick]") && t.value.trim()) {
      e.preventDefault();
      const v = t.value;
      t.value = "";
      quickRead();
      void run("planner.addTask", { text: v, ...(taskTag ? {} : {}) });
    } else if (e.key === "Enter" && t.matches("[data-add-day-task]") && t.value.trim()) {
      e.preventDefault();
      const v = t.value;
      t.value = "";
      void (async () => {
        let hash = store.named(`${selected}.md`)?.hash;
        if (!hash) {
          const r = await runCommand("planner.openDay", { day: selected });
          if (!r.ok) return say(r.error);
          hash = store.named(`${selected}.md`)?.hash;
          await show("calendar");
        }
        if (hash) await run("planner.addTask", { text: v, note: hash, under: "Tasks", day: selected });
      })();
    } else if (e.key === "Enter" && t.matches("[data-note]")) void openNote(t.dataset["note"]!);
    else if ((e.key === "ArrowDown" || e.key === "ArrowUp") && t.matches("[data-note]")) {
      e.preventDefault();
      (e.key === "ArrowDown" ? t.nextElementSibling : t.previousElementSibling as HTMLElement | null)?.dispatchEvent(new Event("focus"));
      ((e.key === "ArrowDown" ? t.nextElementSibling : t.previousElementSibling) as HTMLElement | null)?.focus();
    } else if (tab === "calendar" && (e.key === "PageUp" || e.key === "PageDown") && !t.matches("input, textarea, select")) {
      e.preventDefault();
      month = monthStep(month, e.key === "PageUp" ? -1 : 1);
      renderCalendar();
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
    for (const d of root.querySelectorAll(".pl-day.is-drop")) d.classList.remove("is-drop");
    if (!day || !e.dataTransfer) return;
    const task = e.dataTransfer.getData(TASK_TYPE), ev = e.dataTransfer.getData(EVENT_TYPE);
    dragging = false;
    const to = day.dataset["day"]!;
    if (task) {
      e.preventDefault();
      void run("planner.setTask", { ...(JSON.parse(task) as object), due: to });
    } else if (ev) {
      e.preventDefault();
      const x = JSON.parse(ev) as { calendar: string; uid: string; from: string };
      const e2 = store.calendarOf(x.calendar)?.events.find((y) => y.uid === x.uid);
      if (!e2) return;
      // (moved by as many days as it was dropped from where it was grabbed)
      const shift = Math.round((dateOf(to).getTime() - dateOf(x.from).getTime()) / 86_400_000);
      if (shift) void run("planner.moveEvent", { calendar: x.calendar, uid: x.uid, day: addDays(e2.start, shift) });
    }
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
    /** The note open now (the debug hook and tests read it). */
    get openNote(): string {
      return openName;
    },
  };
}

export type PlannerView = ReturnType<typeof mountPlannerView>;
