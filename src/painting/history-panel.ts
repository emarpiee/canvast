import type { PaintingAction } from "./actions";
import type { PaintMenuRow } from "./layers-panel";

/**
 * The Undo History panel, as the original's: every step that can be undone or redone, oldest first, under the painting as it was opened
 * ("<empty>"); the step the painting is at is picked, the ones after it (that redo brings back) are faint. Each step shows the painting as
 * it was just after it, 32 px (taken when the step was the newest). A press on a step undoes or redoes to it. Its right-click menu turns
 * cumulative undo on (older strokes merged into fewer steps) and opens its settings.
 */
export interface HistoryCtx {
  el: HTMLElement;
  /** The steps, oldest first, and how many of them are done (the rest can be redone). Null: no painting. */
  steps(): { titles: readonly string[]; done: number; steps: readonly object[] } | null;
  /** The painting as it is now, 32 px at most a side. */
  picture(): HTMLCanvasElement | null;
  run(action: PaintingAction, options?: Record<string, unknown>): void;
  /** Whether cumulative undo is on. */
  cumulative(): boolean;
  menu(anchor: HTMLElement, rows: readonly PaintMenuRow[]): void;
}

const esc = (s: string): string => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export function createHistoryPanel(c: HistoryCtx): { draw(): void; capture(): void } {
  const pics = new WeakMap<object, HTMLCanvasElement>();
  /** The newest step's picture, once the painting has settled after it (as the original takes it when the step is made). */
  function capture(): void {
    const h = c.steps(), top = h && h.done === h.steps.length ? h.steps.at(-1) : undefined;
    if (!top || pics.has(top)) return;
    const pic = c.picture();
    if (!pic) return;
    pics.set(top, pic);
    draw();
  }
  function draw(): void {
    const h = c.steps();
    if (!h) {
      c.el.innerHTML = "";
      return;
    }
    const row = (title: string, i: number): string =>
      `<li role="option" class="pt-history-step${i === h.done ? " is-active" : ""}${i > h.done ? " is-undone" : ""}" data-step="${i}" aria-selected="${i === h.done}" title="${i > h.done ? "Redo to here" : i < h.done ? "Undo to here" : "The painting is here"}">${esc(title)}</li>`;
    c.el.innerHTML = `<ul class="pt-history" role="listbox" aria-label="Undo history">${["<empty>", ...h.titles].map(row).join("")}</ul>`;
    for (const li of c.el.querySelectorAll<HTMLElement>("[data-step]")) {
      const i = Number(li.dataset["step"]), pic = i > 0 ? pics.get(h.steps[i - 1]!) : undefined;
      const slot = document.createElement("span");
      slot.className = "pt-history-pic";
      if (pic) {
        const copy = document.createElement("canvas");
        copy.width = pic.width;
        copy.height = pic.height;
        copy.getContext("2d")!.drawImage(pic, 0, 0);
        slot.append(copy);
      }
      li.prepend(slot);
    }
    c.el.querySelector(".is-active")?.scrollIntoView({ block: "nearest" });
  }
  // commands: painting.historyStep (a step pressed: undone or redone to it)
  c.el.addEventListener("click", (e) => {
    const li = (e.target as HTMLElement).closest<HTMLElement>("[data-step]");
    if (li) c.run("historyStep", { step: Number(li.dataset["step"]) });
  });
  // commands: painting.cumulativeUndo (the right-click menu, as the original's: cumulative undo on or off, and its settings)
  c.el.addEventListener("contextmenu", (e) => {
    e.preventDefault();
    c.menu(c.el, [
      { name: "Use Cumulative Undo", icon: "", hint: "Merge older strokes into fewer steps", does: ["cumulativeUndo", { on: !c.cumulative() }], checked: c.cumulative() },
      { name: "Configure Cumulative Undo...", icon: "", hint: "When strokes are merged", does: ["cumulativeUndo", { ask: true }] },
    ]);
  });
  return { draw, capture };
}
