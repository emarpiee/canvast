/**
 * The Task Sets panel, as the original's: while Record is on, each command used (a menu row, a button, a key) is added to the list as a
 * button with its icon and name, which runs it again when pressed; Clear empties the list; Save keeps it under a name, and the chooser
 * brings a kept set back. Kept with the painting's preferences (the original keeps them as resource files).
 */
import type { PaintingAction } from "./actions";

export interface TaskAction {
  a: PaintingAction;
  o: Record<string, unknown>;
}
export interface TaskSet {
  name: string;
  actions: TaskAction[];
}

const MOST_SETS = 200, MOST_ACTIONS = 500;

/** Kept task sets as read back: only known commands, with plain options. */
export function cleanTaskSets(v: unknown, known: (a: string) => boolean): TaskSet[] {
  if (!Array.isArray(v)) return [];
  return v
    .filter((s): s is { name: string; actions: unknown } => !!s && typeof s === "object" && typeof (s as { name?: unknown }).name === "string")
    .slice(0, MOST_SETS)
    .map((s) => ({
      name: s.name.slice(0, 200),
      actions: (Array.isArray(s.actions) ? s.actions : [])
        .filter((x): x is TaskAction => !!x && typeof x === "object" && typeof (x as TaskAction).a === "string" && known((x as TaskAction).a) && typeof (x as TaskAction).o === "object" && (x as TaskAction).o !== null)
        .slice(0, MOST_ACTIONS)
        .map((x) => ({ a: x.a, o: { ...x.o } })),
    }));
}

export interface TaskSetsCtx {
  el: HTMLElement;
  bar: HTMLElement;
  list(): readonly TaskAction[];
  recording(): boolean;
  titleOf(a: PaintingAction): string;
  iconOf(a: PaintingAction): string;
  icon(name: string): string;
  actBtn(id: PaintingAction, attrs?: string): string;
  run(a: PaintingAction, o?: Record<string, unknown>): void;
}

const esc = (s: string): string => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

export function createTaskSets(c: TaskSetsCtx): { draw(): void } {
  c.el.innerHTML = `<ul class="pt-tasks" data-tasks aria-label="Task set"></ul><p class="pt-tasks-empty" data-tasks-empty>Press Record, then use the commands to keep.</p>`;
  c.bar.innerHTML = `${c.actBtn("taskRecord", 'aria-pressed="false"')}${c.actBtn("taskClear")}${c.actBtn("taskSave")}<span class="pt-pal-gap"></span>${c.actBtn("taskLoad", 'aria-haspopup="menu"')}`;
  const list = c.el.querySelector<HTMLElement>("[data-tasks]")!, empty = c.el.querySelector<HTMLElement>("[data-tasks-empty]")!;
  // commands: painting.taskRun (a kept command pressed: it runs again)
  list.addEventListener("click", (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>("[data-task]");
    if (b) c.run("taskRun", { index: Number(b.dataset["task"]) });
  });
  let drawn = "";
  const draw = (): void => {
    const l = c.list(), key = JSON.stringify([c.recording(), l.map((x) => x.a)]);
    c.bar.querySelector('[data-act="taskRecord"]')?.setAttribute("aria-pressed", String(c.recording()));
    c.bar.querySelector<HTMLButtonElement>('[data-act="taskSave"]')!.disabled = !l.length;
    c.bar.querySelector<HTMLButtonElement>('[data-act="taskClear"]')!.disabled = !l.length;
    if (key === drawn) return;
    drawn = key;
    list.innerHTML = l.map((x, i) => `<li><button type="button" class="pt-task" data-task="${i}">${c.icon(c.iconOf(x.a))}<span>${esc(c.titleOf(x.a))}</span></button></li>`).join("");
    empty.hidden = l.length > 0;
  };
  return { draw };
}
