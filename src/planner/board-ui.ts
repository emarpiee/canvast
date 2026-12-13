import { runCommand } from "../commands/registry";
import { confirmDialog, promptDialog } from "../ui/confirm";
import { esc } from "../ui/format";
import { ICONS } from "../ui/icons";
import { openMoreMenu } from "../ui/more-menu";
import { plural } from "../doc/plural";
import { readBoard } from "./kanban";
import { readTasks } from "./tasks";
import { taskChips, taskWords } from "./parts";
import type { PlannerStore } from "./store";

/**
 * A board on show: its columns side by side, its cards in them. A card is dragged to another place or column (into a column that marks
 * done, it is ticked), ticked, edited by a double-click, or added at the end of a column (a day, a time or !high typed in its words are
 * read, as in the quick add). A column is renamed, moved, marked as done or deleted from its ⋯. Every change is a command, saved into
 * the board's file at once. The same board shows in the Notes view, the library's viewer and beside a canvas.
 */

const CARD_TYPE = "application/x-canvast-card";

export class BoardView {
  private name: string;
  private stop: () => void;
  private busy = false;
  private editing: { col: number; card: number } | null = null;
  /** A card being dragged: the board is not drawn again under it (the browser would drop the drag), but once it ends. */
  private dragging = false;
  private stale = false;

  constructor(private readonly el: HTMLElement, private readonly store: PlannerStore, hash: string) {
    this.name = store.row(hash)?.name ?? "";
    this.el.classList.add("pl-board-host");
    this.stop = store.subscribe(() => void this.render());
    this.wire();
    void this.render();
  }
  /** The board's hash now (it changes with each save). */
  get hash(): string {
    return this.store.named(this.name)?.hash ?? "";
  }
  destroy(): void {
    this.stop();
    this.el.replaceChildren();
  }

  private async render(): Promise<void> {
    if (this.editing) return; // (a card being written in stays as it is)
    if (this.dragging) return void (this.stale = true);
    const hash = this.hash;
    const text = hash ? await this.store.readText(hash) : null;
    if (text === null) {
      this.el.innerHTML = `<p class="pl-muted">This board is not in the library any more.</p>`;
      return;
    }
    const b = readBoard(text);
    const scroll = this.el.querySelector(".pl-board")?.scrollLeft ?? 0;
    this.el.innerHTML = `<div class="pl-board" data-testid="board">${b.columns
      .map((c, ci) => {
        const open = c.cards.filter((x) => !x.checked).length;
        return `<section class="pl-col${c.complete ? " is-done" : ""}" data-col="${ci}" aria-label="${esc(c.title)}">
          <header class="pl-col-head"><span class="pl-col-title" title="${esc(c.title)}">${esc(c.title)}</span><span class="pl-count" title="${esc(c.complete ? plural(c.cards.length, "card") : `${open} open of ${c.cards.length}`)}">${c.cards.length}</span>${c.complete ? `<span class="pl-col-mark" title="Cards moved here are ticked">${ICONS.check}</span>` : ""}<button type="button" class="layer-btn" data-col-more aria-haspopup="menu" data-command="planner.renameColumn" aria-label="Column ${esc(c.title)}: more" title="More">${ICONS.ellipsis}</button></header>
          <ol class="pl-cards" data-cards="${ci}">${c.cards
            .map((card, ki) => {
              const t = readTasks(`- [${card.checked ? "x" : " "}] ${card.text}`)[0];
              const words = t?.text ?? card.text;
              return `<li class="pl-card${card.checked ? " is-checked" : ""}" draggable="true" data-card="${ki}" tabindex="0" title="Drag to move it; double-click to edit it"><input type="checkbox" class="pl-check" data-command="planner.editCard" ${card.checked ? "checked" : ""} aria-label="${esc(card.checked ? `Not done: ${words}` : `Done: ${words}`)}"><span class="pl-card-body"><span class="pl-card-text">${taskWords(words)}</span>${t ? `<span class="pl-chips">${taskChips(t)}</span>` : ""}${card.more.length ? `<span class="pl-card-more">${esc(card.more.map((l) => l.trim()).join(" ").slice(0, 160))}</span>` : ""}</span></li>`;
            })
            .join("")}</ol>
          <input type="text" class="pl-add" data-add-card="${ci}" data-command="planner.addCard" placeholder="Add a card" aria-label="Add a card to ${esc(c.title)}" title="Enter adds it; a day, a time or !high in it is read">
        </section>`;
      })
      .join("")}<section class="pl-col is-new"><input type="text" class="pl-add" data-add-col data-command="planner.addColumn" placeholder="Add a column" aria-label="Add a column"></section></div>`;
    const board = this.el.querySelector<HTMLElement>(".pl-board");
    if (board) board.scrollLeft = scroll;
  }

  private async run(id: string, options: Record<string, unknown>): Promise<boolean> {
    if (this.busy) return false;
    this.busy = true;
    try {
      const r = await runCommand(id, { board: this.hash, ...options });
      if (!r.ok) this.store.deps.session.editor.message = r.error;
      if (!r.ok) this.store.deps.session.editor.changed();
      return r.ok;
    } finally {
      this.busy = false;
      void this.render();
    }
  }

  private wire(): void {
    const el = this.el;
    const spot = (t: EventTarget | null): { col: number; card: number } | null => {
      const c = elementOf(t)?.closest<HTMLElement>("[data-card]");
      const col = c?.closest<HTMLElement>("[data-col]");
      return c && col ? { col: Number(col.dataset["col"]), card: Number(c.dataset["card"]) } : null;
    };
    // view-state: (each control runs its command: planner.editCard, planner.renameColumn and the others of a column's menu)
    el.addEventListener("click", (e) => {
      const t = e.target as HTMLElement;
      if (t.matches(".pl-check")) {
        const at = spot(t);
        if (at) void this.run("planner.editCard", { col: at.col, card: at.card, text: "", checked: (t as HTMLInputElement).checked });
        return;
      }
      const more = t.closest<HTMLElement>("[data-col-more]");
      if (more) this.columnMenu(more, Number(more.closest<HTMLElement>("[data-col]")!.dataset["col"]));
    });
    // commands: (Enter in a column's box runs planner.addCard; in the last box, planner.addColumn; in a card being edited, planner.editCard)
    el.addEventListener("keydown", (e) => {
      const t = e.target as HTMLInputElement;
      if (t.matches("[data-add-card], [data-add-col]") && e.key === "Enter" && t.value.trim()) {
        e.preventDefault();
        const v = t.value.trim();
        t.value = "";
        if (t.dataset["addCol"] !== undefined) void this.run("planner.addColumn", { title: v });
        else void this.run("planner.addCard", { col: Number(t.dataset["addCard"]), text: v }).then(() => el.querySelector<HTMLInputElement>(`[data-add-card="${t.dataset["addCard"]}"]`)?.focus());
      } else if (t.matches(".pl-card-edit")) {
        if (e.key === "Escape") {
          e.preventDefault();
          e.stopPropagation();
          this.editing = null;
          void this.render();
        } else if (e.key === "Enter" && !e.shiftKey) {
          e.preventDefault();
          const at = this.editing!;
          this.editing = null;
          void this.run("planner.editCard", { col: at.col, card: at.card, text: t.value.replace(/\n/g, " ") });
        }
      } else if (e.key === "Enter" && t.matches(".pl-card")) this.edit(spot(t)!);
    });
    // view-state: (a double-click opens the card's words to edit; Enter saves them by planner.editCard)
    el.addEventListener("dblclick", (e) => {
      const at = spot(e.target);
      if (at && !(e.target as HTMLElement).matches(".pl-check")) this.edit(at);
    });
    // Drag a card: the place it would go shows as a line between cards.
    // view-state: (what is dragged; the drop runs planner.moveCard)
    el.addEventListener("dragstart", (e) => {
      const at = spot(e.target);
      if (!at || !e.dataTransfer) return;
      e.dataTransfer.setData(CARD_TYPE, JSON.stringify(at));
      const card = elementOf(e.target)?.closest<HTMLElement>("[data-card]");
      e.dataTransfer.setData("text/plain", card?.textContent ?? "");
      e.dataTransfer.effectAllowed = "move";
      card?.classList.add("is-dragging");
      this.dragging = true;
    });
    // view-state: (only the look of the card being dragged; the board is drawn again if it changed meanwhile)
    el.addEventListener("dragend", (e) => {
      for (const x of el.querySelectorAll(".is-dragging")) x.classList.remove("is-dragging");
      this.dragging = false;
      if (this.stale) (this.stale = false), void this.render();
    });
    const placeOf = (e: DragEvent): { col: number; card: number } | null => {
      const list = elementOf(e.target)?.closest<HTMLElement>("[data-col]")?.querySelector<HTMLElement>("[data-cards]");
      if (!list) return null;
      const cards = [...list.querySelectorAll<HTMLElement>("[data-card]")];
      const i = cards.findIndex((c) => e.clientY < c.getBoundingClientRect().top + c.offsetHeight / 2);
      return { col: Number(list.dataset["cards"]), card: i < 0 ? cards.length : i };
    };
    const mark = (to: { col: number; card: number } | null): void => {
      for (const x of el.querySelectorAll(".is-drop-before, .is-drop-end")) x.classList.remove("is-drop-before", "is-drop-end");
      if (!to) return;
      const list = el.querySelector<HTMLElement>(`[data-cards="${to.col}"]`);
      const card = list?.querySelectorAll<HTMLElement>("[data-card]")[to.card];
      (card ?? list)?.classList.add(card ? "is-drop-before" : "is-drop-end");
    };
    // view-state: (where a dragged card would go)
    el.addEventListener("dragover", (e) => {
      if (!e.dataTransfer?.types.includes(CARD_TYPE)) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = "move";
      mark(placeOf(e));
    });
    // view-state: (where a dragged card would go)
    el.addEventListener("dragleave", (e) => {
      if (!el.contains(e.relatedTarget as Node | null)) mark(null);
    });
    // commands: (planner.moveCard)
    el.addEventListener("drop", (e) => {
      const raw = e.dataTransfer?.getData(CARD_TYPE);
      const to = placeOf(e);
      mark(null);
      if (!raw || !to) return;
      e.preventDefault();
      this.dragging = false; // (dropped: the move's own drawing comes next)
      const from = JSON.parse(raw) as { col: number; card: number };
      if (from.col === to.col && (to.card === from.card || to.card === from.card + 1)) return;
      void this.run("planner.moveCard", { fromCol: from.col, fromCard: from.card, toCol: to.col, toCard: to.card });
    });
  }

  private edit(at: { col: number; card: number }): void {
    const li = this.el.querySelector<HTMLElement>(`[data-col="${at.col}"] [data-card="${at.card}"]`);
    if (!li) return;
    void this.store.readText(this.hash).then((text) => {
      const card = text ? readBoard(text).columns[at.col]?.cards[at.card] : undefined;
      if (!card) return;
      this.editing = at;
      li.draggable = false;
      li.innerHTML = `<textarea class="pl-card-edit" data-command="planner.editCard" rows="2" aria-label="The card's words" title="Enter saves, Esc leaves it as it was">${esc(card.text)}</textarea>`;
      const ta = li.querySelector<HTMLTextAreaElement>("textarea")!;
      ta.focus();
      ta.select();
      // view-state: (leaving the box saves it, as Enter does)
      ta.addEventListener("blur", () => {
        if (!this.editing) return;
        const was = this.editing;
        this.editing = null;
        if (ta.value.trim() && ta.value.trim() !== card.text) void this.run("planner.editCard", { col: was.col, card: was.card, text: ta.value.replace(/\n/g, " ") });
        else void this.render();
      });
    });
  }

  private columnMenu(anchor: HTMLElement, col: number): void {
    void this.store.readText(this.hash).then((text) => {
      const b = text ? readBoard(text) : null;
      const c = b?.columns[col];
      if (!b || !c) return;
      openMoreMenu(anchor, [
        { label: "Rename", icon: ICONS.textCursorInput, hint: "Give the column another name", command: "planner.renameColumn", run: () => void promptDialog({ title: "Rename the column", lines: [], value: c.title, confirmLabel: "Rename" }).then((v) => v?.trim() && void this.run("planner.renameColumn", { col, title: v.trim() })) },
        { label: c.complete ? "Stop marking done" : "Marks cards done", icon: ICONS.check, hint: c.complete ? "Cards moved here stay as they are" : "Cards moved here are ticked", command: "planner.columnDone", run: () => void this.run("planner.columnDone", { col, on: !c.complete }) },
        { label: "Move left", icon: ICONS.arrowLeft, hint: "One place to the left", disabled: col === 0, command: "planner.moveColumn", run: () => void this.run("planner.moveColumn", { col, to: col - 1 }) },
        { label: "Move right", icon: ICONS.arrowRight, hint: "One place to the right", disabled: col === b.columns.length - 1, command: "planner.moveColumn", run: () => void this.run("planner.moveColumn", { col, to: col + 1 }) },
        { label: "Delete", icon: ICONS.trash2, hint: c.cards.length ? `With its ${plural(c.cards.length, "card")}` : "The empty column", danger: true, sep: true, command: "planner.removeColumn", run: () => void (async () => { if (c.cards.length && !(await confirmDialog({ title: `Delete “${c.title}”?`, lines: [`Its ${plural(c.cards.length, "card")} go with it.`], confirmLabel: "Delete", danger: true }))) return; void this.run("planner.removeColumn", { col }); })() },
      ], "Column");
    });
  }
}

/** The element an event is on: in Firefox a drag's target can be the words' text node inside it. */
export const elementOf = (t: EventTarget | null): HTMLElement | null => (t instanceof Element ? (t as HTMLElement) : t instanceof Node ? t.parentElement : null);
