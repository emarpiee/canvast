import type { PaintingAction } from "./actions";

/**
 * The Undo History panel, as the original's: every step that can be undone or redone, oldest first, under the painting as it was opened
 * ("<empty>"); the step the painting is at is picked, the ones after it (that redo brings back) are faint. A press on a step undoes or
 * redoes to it.
 */
export interface HistoryCtx {
  el: HTMLElement;
  /** The steps, oldest first, and how many of them are done (the rest can be redone). Null: no painting. */
  steps(): { titles: readonly string[]; done: number } | null;
  run(action: PaintingAction, options?: Record<string, unknown>): void;
}

const esc = (s: string): string => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export function createHistoryPanel(c: HistoryCtx): { draw(): void } {
  function draw(): void {
    const h = c.steps();
    if (!h) {
      c.el.innerHTML = "";
      return;
    }
    const row = (title: string, i: number): string =>
      `<li role="option" class="pt-history-step${i === h.done ? " is-active" : ""}${i > h.done ? " is-undone" : ""}" data-step="${i}" aria-selected="${i === h.done}" title="${i > h.done ? "Redo to here" : i < h.done ? "Undo to here" : "The painting is here"}">${esc(title)}</li>`;
    c.el.innerHTML = `<ul class="pt-history" role="listbox" aria-label="Undo history">${["<empty>", ...h.titles].map(row).join("")}</ul>`;
    c.el.querySelector(".is-active")?.scrollIntoView({ block: "nearest" });
  }
  // commands: painting.historyStep (a step pressed: undone or redone to it)
  c.el.addEventListener("click", (e) => {
    const li = (e.target as HTMLElement).closest<HTMLElement>("[data-step]");
    if (li) c.run("historyStep", { step: Number(li.dataset["step"]) });
  });
  return { draw };
}
