import { runCommand } from "../commands/registry";
import { esc } from "../ui/format";
import { ICONS } from "../ui/icons";
import { fieldHtml } from "../ui/confirm";
import { makeModal, showModal } from "../ui/modal";
import { isDay, isTime, repeatWords } from "./dates";
import type { Task } from "./tasks";
import type { PlannerStore } from "./store";

/**
 * A task opened to edit: its title, its tags as chips, its day, reminder, priority, state and repeat. What is changed is saved as it
 * is changed (the words a moment after typing stops), nothing to confirm; Close, or Escape, ends it. Each change runs the commands an
 * outside caller would: planner.setTask or planner.removeTask. (A kanban's card is not a task: planner/card-dialog.ts.)
 */
export interface TaskAt {
  /** The file it is written in. */
  note: string;
  line: number;
  raw: string;
}

const PRIORITIES: ReadonlyArray<[string, string]> = [["0", "None"], ["3", "High"], ["2", "Medium"], ["1", "Low"]];
const STATES: ReadonlyArray<[string, string]> = [["todo", "To do"], ["doing", "Doing"], ["x", "Done"], ["dropped", "Dropped"]];
const REPEATS: ReadonlyArray<[string, string]> = [["none", "Never"], ["every day", "Every day"], ["every weekday", "Every weekday"], ["every week", "Every week"], ["every month", "Every month"], ["every year", "Every year"]];
const stateOf = (t: Task): string => (t.status === "x" ? "x" : t.status === "/" ? "doing" : t.status === "-" ? "dropped" : "todo");
const TAG = /(^|\s)#[\p{L}\p{N}_/-]+/gu;
const TYPED_SAVE_MS = 500;

export function taskDialog(store: PlannerStore, at0: TaskAt, more?: { openNote?(): void }): Promise<void> {
  const t = store.tasksOf(at0.note).find((x) => x.raw === at0.raw);
  if (!t) return Promise.resolve();
  let at = { ...at0 };
  const tags = [...t.tags];
  const title0 = t.text.replace(TAG, "").replace(/\s+/g, " ").trim();
  const rep = t.repeat ? repeatWords(t.repeat) : "none";
  const repeats = REPEATS.some(([k]) => k === rep) ? REPEATS : [...REPEATS, [rep, rep[0]!.toUpperCase() + rep.slice(1)] as [string, string]];
  const opt = (list: ReadonlyArray<[string, string]>, v: string): string => list.map(([k, l]) => `<option value="${esc(k)}"${k === v ? " selected" : ""}>${esc(l)}</option>`).join("");
  const dlg = makeModal({
    className: "confirm pl-event-dlg pl-task-dlg",
    testid: "task-dialog",
    titleId: "task-title",
    html: `<h2 id="task-title">Task</h2>
      ${fieldHtml("Title", `<input type="text" class="prompt-input" name="text" value="${esc(title0)}" placeholder="What is to be done" autocomplete="off">`)}
      ${fieldHtml("Tags", `<div class="tag-chips" data-tags></div><input type="text" class="prompt-input tag-input" name="tag" placeholder="Add a tag" autocomplete="off" title="Type a tag and press Enter">`)}
      <div class="pl-dlg-row">${fieldHtml("Day", `<input type="date" class="prompt-input" name="due" value="${t.due ?? ""}">`)}${fieldHtml("Reminder", `<input type="time" class="prompt-input" name="time" value="${t.remind?.time ?? ""}">`)}</div>
      <div class="pl-dlg-row">${fieldHtml("Priority", `<select class="prompt-input" name="priority">${opt(PRIORITIES, String(t.priority))}</select>`)}${fieldHtml("State", `<select class="prompt-input" name="status">${opt(STATES, stateOf(t))}</select>`)}</div>
      ${fieldHtml("Repeat", `<select class="prompt-input" name="repeat">${opt(repeats, rep)}</select>`)}
      <div class="confirm-actions"><button type="button" class="is-danger pl-dlg-delete" value="delete" data-command="planner.removeTask">${ICONS.trash2}Delete</button>${more?.openNote ? `<button type="button" value="note" data-command="go.notes">${ICONS.fileText}Open note</button>` : ""}<button type="button" class="is-primary" value="close" data-view-state>Close</button></div>`,
  });
  const f = <T extends HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement = HTMLInputElement>(n: string): T => dlg.querySelector<T>(`[name="${n}"]`)!;
  const drawTags = (): void => {
    dlg.querySelector("[data-tags]")!.innerHTML = tags.map((x) => `<span class="tag-chip">#${esc(x)}<button type="button" data-tag-off="${esc(x)}" data-command="planner.setTask" aria-label="Take off the tag ${esc(x)}" title="Take it off">×</button></span>`).join("");
  };
  drawTags();
  const say = (r: { ok: boolean; error?: string }): boolean => {
    if (!r.ok && r.error) (store.deps.session.editor.message = r.error), store.deps.session.editor.changed();
    return r.ok;
  };
  /** Where the task is now: its file's new version, its line's new words (each save moves them). */
  const follow = async (): Promise<void> => {
    const now = await store.current(at.note);
    const line = now ? store.tasksOf(now).find((x) => x.line === at.line) : undefined;
    if (now && line) at = { note: now, line: line.line, raw: line.raw };
  };
  // (one save after the other: each reads where the task is now, as the one before it changed its file)
  let queue: Promise<unknown> = Promise.resolve();
  let gone = false;
  const saveTask = async (): Promise<void> => {
    const due = f("due").value, time = f("time").value;
    if (due && !isDay(due)) return;
    const title = f("text").value.trim() || title0 || t.text;
    const r = await runCommand("planner.setTask", {
      ...at,
      text: [title, ...tags.map((x) => `#${x}`)].join(" "),
      due: due || "none",
      remind: time && isTime(time) ? `${due || t.due || t.scheduled || ""} ${time}`.trim() : "none",
      priority: Number(f<HTMLSelectElement>("priority").value),
      // (its state only when it was changed here: a mark of another app's, "[>]" or "[!]", is kept as written)
      ...(f<HTMLSelectElement>("status").value !== stateOf(t) ? { status: f<HTMLSelectElement>("status").value } : {}),
      repeat: f<HTMLSelectElement>("repeat").value,
    });
    if (say(r)) await follow();
  };
  const save = (what: () => Promise<void>): Promise<unknown> => (queue = queue.then(() => (gone ? undefined : what())).catch(() => undefined));
  let typed = 0;
  const soon = (what: () => Promise<void>): void => {
    clearTimeout(typed);
    typed = window.setTimeout(() => void save(what), TYPED_SAVE_MS);
  };
  // view-state: (a form's own fields: the words are saved a moment after typing stops, by planner.setTask)
  dlg.addEventListener("input", (e) => {
    if ((e.target as HTMLInputElement).name === "text") soon(saveTask);
  });
  // view-state: (a form's own fields: each change is saved by planner.setTask)
  dlg.addEventListener("change", (e) => {
    const n = (e.target as HTMLInputElement).name;
    if (n && n !== "text" && n !== "tag") void save(saveTask);
  });
  return new Promise((resolve) => {
    // view-state: (a dialog's own control: a tag taken off is saved by planner.setTask; Delete runs planner.removeTask)
    dlg.addEventListener("click", (ev) => {
      const b = (ev.target as HTMLElement).closest("button");
      if (!b) return;
      if (b.dataset["tagOff"] !== undefined) {
        tags.splice(tags.indexOf(b.dataset["tagOff"]), 1);
        drawTags();
        void save(saveTask);
      } else if (b.value === "delete") {
        void save(async () => {
          const r = await runCommand("planner.removeTask", { ...at });
          if (say(r)) (gone = true), dlg.close();
        });
      } else if (b.value === "note") (dlg.close(), more?.openNote?.());
      else if (b.value === "close") dlg.close();
    });
    // commands: (Enter in the tag box adds the tag: planner.setTask; Enter in the title saves it at once)
    dlg.addEventListener("keydown", (ev) => {
      const el = ev.target as HTMLInputElement;
      if (ev.key !== "Enter" || !el.matches("input")) return;
      ev.preventDefault();
      if (el.name === "tag") {
        const tag = el.value.trim().replace(/^#/, "").replace(/\s+/g, "-");
        el.value = "";
        if (tag && !tags.includes(tag)) (tags.push(tag), drawTags(), void save(saveTask));
      } else if (el.name === "text") (clearTimeout(typed), void save(saveTask));
    });
    showModal(dlg, () => {
      // (closed: what was typed and not saved yet is saved now)
      clearTimeout(typed);
      if (!gone) void save(saveTask);
      void queue.then(() => resolve());
    });
    f("text").focus();
  });
}
