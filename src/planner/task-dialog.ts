import { runCommand } from "../commands/registry";
import { esc } from "../ui/format";
import { ICONS } from "../ui/icons";
import { fieldHtml } from "../ui/confirm";
import { makeModal, showModal } from "../ui/modal";
import { isDay, isTime, repeatWords } from "./dates";
import type { Task } from "./tasks";
import type { PlannerStore } from "./store";

/**
 * A task opened to edit: its words (with its #tags), its day, its reminder, priority, repeat and state, in one form, the same for a task of
 * the Tasks page and a kanban card (a card is a task: a checklist line of its file). A card also has its notes (the lines under it). Each
 * change runs the commands an outside caller would: planner.setTask, planner.editCard, planner.removeTask or planner.removeCard.
 */
export interface TaskAt {
  /** The file it is written in. */
  note: string;
  line: number;
  raw: string;
}
export interface CardAt {
  board: string;
  col: number;
  card: number;
  /** Its notes as written (indented lines). */
  body: readonly string[];
}

const PRIORITIES: ReadonlyArray<[string, string]> = [["0", "None"], ["3", "High"], ["2", "Medium"], ["1", "Low"]];
const STATES: ReadonlyArray<[string, string]> = [["todo", "To do"], ["doing", "Doing"], ["x", "Done"], ["dropped", "Dropped"]];
const REPEATS: ReadonlyArray<[string, string]> = [["none", "Never"], ["every day", "Every day"], ["every weekday", "Every weekday"], ["every week", "Every week"], ["every month", "Every month"], ["every year", "Every year"]];
const stateOf = (t: Task): string => (t.status === "x" ? "x" : t.status === "/" ? "doing" : t.status === "-" ? "dropped" : "todo");

export function taskDialog(store: PlannerStore, at: TaskAt, card?: CardAt, more?: { openNote?(): void }): Promise<void> {
  const t = store.tasksOf(at.note).find((x) => x.raw === at.raw);
  if (!t) return Promise.resolve();
  const rep = t.repeat ? repeatWords(t.repeat) : "none";
  const repeats = REPEATS.some(([k]) => k === rep) ? REPEATS : [...REPEATS, [rep, rep[0]!.toUpperCase() + rep.slice(1)] as [string, string]];
  const opt = (list: ReadonlyArray<[string, string]>, v: string): string => list.map(([k, l]) => `<option value="${esc(k)}"${k === v ? " selected" : ""}>${esc(l)}</option>`).join("");
  const dlg = makeModal({
    className: "confirm pl-event-dlg",
    testid: "task-dialog",
    titleId: "task-title",
    html: `<h2 id="task-title">${card ? "Card" : "Task"}</h2>
      ${fieldHtml("Words", `<input type="text" class="prompt-input" name="text" value="${esc(t.text)}" placeholder="What is to be done (#tags in it)" autocomplete="off">`)}
      ${card ? fieldHtml("Notes", `<textarea class="prompt-input" name="body" rows="4" placeholder="More about it">${esc(card.body.map((l) => l.trim()).join("\n"))}</textarea>`) : ""}
      <div class="pl-dlg-row">${fieldHtml("Day", `<input type="date" class="prompt-input" name="due" value="${t.due ?? ""}">`)}${fieldHtml("Reminder", `<input type="time" class="prompt-input" name="time" value="${t.remind?.time ?? ""}">`)}</div>
      <div class="pl-dlg-row">${fieldHtml("Priority", `<select class="prompt-input" name="priority">${opt(PRIORITIES, String(t.priority))}</select>`)}${fieldHtml("State", `<select class="prompt-input" name="status">${opt(STATES, stateOf(t))}</select>`)}</div>
      ${fieldHtml("Repeat", `<select class="prompt-input" name="repeat">${opt(repeats, rep)}</select>`)}
      <div class="confirm-actions"><button type="button" class="is-danger" value="delete" data-command="${card ? "planner.removeCard" : "planner.removeTask"}">${ICONS.trash2}Delete</button>${more?.openNote ? `<button type="button" value="note" data-command="go.notes">${ICONS.fileText}Open note</button>` : ""}<button type="button" value="cancel">Cancel</button><button type="button" class="is-primary" value="ok" data-command="planner.setTask">${ICONS.save}Save</button></div>`,
  });
  const f = <T extends HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement = HTMLInputElement>(n: string): T => dlg.querySelector<T>(`[name="${n}"]`)!;
  const say = (r: { ok: boolean; error?: string }): boolean => {
    if (!r.ok && r.error) {
      store.deps.session.editor.message = r.error;
      store.deps.session.editor.changed();
    }
    return r.ok;
  };
  const save = async (): Promise<boolean> => {
    const due = f("due").value, time = f("time").value;
    if (due && !isDay(due)) return false;
    const r = await runCommand("planner.setTask", {
      ...at,
      text: f("text").value.trim() || t.text,
      due: due || "none",
      remind: time && isTime(time) ? `${due || t.due || t.scheduled || ""} ${time}`.trim() : "none",
      priority: Number(f<HTMLSelectElement>("priority").value),
      status: f<HTMLSelectElement>("status").value,
      repeat: f<HTMLSelectElement>("repeat").value,
    });
    if (!say(r)) return false;
    if (card) {
      const body = f<HTMLTextAreaElement>("body").value;
      if (body !== card.body.map((l) => l.trim()).join("\n")) return say(await runCommand("planner.editCard", { board: card.board, col: card.col, card: card.card, body }));
    }
    return true;
  };
  const remove = async (): Promise<boolean> =>
    say(card ? await runCommand("planner.removeCard", { board: card.board, col: card.col, card: card.card }) : await runCommand("planner.removeTask", { ...at }));
  return new Promise((resolve) => {
    // view-state: (a dialog's own control: what it gives goes to planner.setTask, planner.editCard or a delete)
    dlg.addEventListener("click", (ev) => {
      const b = (ev.target as HTMLElement).closest("button");
      if (!b) return;
      if (b.value === "ok") void save().then((done) => done && dlg.close());
      else if (b.value === "delete") void remove().then((done) => done && dlg.close());
      else if (b.value === "note") (dlg.close(), more?.openNote?.());
      else dlg.close();
    });
    // view-state: (Enter in a line saves, as Save does)
    dlg.addEventListener("keydown", (ev) => {
      if (ev.key === "Enter" && (ev.target as HTMLElement).matches("input")) {
        ev.preventDefault();
        void save().then((done) => done && dlg.close());
      }
    });
    showModal(dlg, () => resolve());
    f("text").focus();
  });
}
