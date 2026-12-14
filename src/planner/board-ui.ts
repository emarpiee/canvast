import { runCommand } from "../commands/registry";
import { confirmDialog } from "../ui/confirm";
import { esc } from "../ui/format";
import { ICONS } from "../ui/icons";
import { openMoreMenu } from "../ui/more-menu";
import { plural } from "../doc/plural";
import { readBoard } from "./kanban";
import { readTasks } from "./tasks";
import { taskChips, taskWords } from "./parts";
import { cardContent, taskDialog } from "./task-dialog";
import { cleanHtml, renderMarkdown } from "../markdown-editor";
import type { PlannerStore } from "./store";

/**
 * A kanban on show: its columns side by side, its cards in them. A card is dragged to another place or column (into a column that marks
 * done, it is ticked) or onto Delete, ticked, opened (a click) to edit its words, notes, day, reminder, priority and repeat, or added
 * at the end of a column (a day, a time or !high typed in its words are read, as in the quick add; the tags filtered by go with it). A
 * column is renamed by a click on its name, dragged by its head, or marked as done or deleted from its ⋯. The tags of the cards
 * filter them; the cards show whole or as titles only. Every change is a command, saved into the file at once. The same kanban shows
 * in the Notes view, the library's viewer and beside a canvas.
 */

const CARD_TYPE = "application/x-canvast-card";
const COL_TYPE = "application/x-canvast-column";

export class BoardView {
  private name: string;
  private stop: () => void;
  /** The changes asked for, one after the other (one asked while another saves waits for it, never dropped). */
  private queue: Promise<unknown> = Promise.resolve();
  /** A column's name being written in: the kanban is not drawn again under it. */
  private editing = false;
  /** The tags the cards are filtered by (a card shows when it has every one), and titles only. */
  private tags = new Set<string>();
  private titlesOnly = false;
  /** A card being dragged: the board is not drawn again under it (the browser would drop the drag), but once it ends. */
  private dragging = false;
  private stale = false;
  /** Told after each drawing: its cards, those done, and those the tag filter shows (the Notes view's status bar). */
  onState: ((s: { cards: number; done: number; shown: number }) => void) | null = null;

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
      this.el.innerHTML = `<p class="pl-muted">This kanban is not in the library any more.</p>`;
      return;
    }
    const b = readBoard(text);
    // (each card is a checklist line of the file: its line and words, for the editor)
    const lines = readTasks(text).filter((t) => t.depth === 0);
    let k = 0;
    const all = new Set<string>();
    const cols = b.columns.map((c) => c.cards.map((card) => {
      const t = readTasks(`- [${card.checked ? "x" : " "}] ${card.text}`)[0];
      for (const tag of t?.tags ?? []) all.add(tag);
      return { card, t, at: lines[k++] };
    }));
    for (const tag of [...this.tags]) if (!all.has(tag)) this.tags.delete(tag);
    const shows = (t: (typeof cols)[number][number]["t"]): boolean => [...this.tags].every((x) => t?.tags.includes(x));
    const flat = cols.flat();
    this.onState?.({ cards: flat.length, done: flat.filter((x) => x.card.checked).length, shown: flat.filter((x) => shows(x.t)).length });
    const scroll = this.el.querySelector(".pl-board")?.scrollLeft ?? 0;
    const bar = `<div class="pl-board-bar">${[...all].sort().map((tag) => `<button type="button" class="tag-chip is-filter" data-board-tag="${esc(tag)}" data-view-state aria-pressed="${this.tags.has(tag)}" title="Show only the cards with #${esc(tag)}">#${esc(tag)}</button>`).join("")}<label class="pl-board-titles" title="Each card's words only"><input type="checkbox" data-titles-only data-view-state ${this.titlesOnly ? "checked" : ""}> Titles only</label></div>`;
    this.el.innerHTML = `${bar}<div class="pl-board${this.titlesOnly ? " is-titles" : ""}" data-testid="board">${b.columns
      .map((c, ci) => {
        const open = c.cards.filter((x) => !x.checked).length;
        return `<section class="pl-col${c.complete ? " is-done" : ""}" data-col="${ci}" aria-label="${esc(c.title)}">
          <header class="pl-col-head" draggable="true" title="Drag to move the column"><button type="button" class="pl-col-title" data-col-rename data-command="planner.renameColumn" title="Rename: ${esc(c.title)}">${esc(c.title)}</button><span class="pl-count" title="${esc(c.complete ? plural(c.cards.length, "card") : `${open} open of ${c.cards.length}`)}">${c.cards.length}</span>${c.complete ? `<span class="pl-col-mark" title="Cards moved here are ticked">${ICONS.check}</span>` : ""}<button type="button" class="layer-btn" data-col-more aria-haspopup="menu" data-command="planner.renameColumn" aria-label="Column ${esc(c.title)}: more" title="More">${ICONS.ellipsis}</button></header>
          <ol class="pl-cards" data-cards="${ci}">${cols[ci]!
            .map(({ card, t, at }, ki) => {
              const words = (t?.text ?? card.text).replace(/(^|\s)#[\p{L}\p{N}_/-]+/gu, "").trim();
              return `<li class="pl-card${card.checked ? " is-checked" : ""}" draggable="true" data-card="${ki}" ${at ? `data-line="${at.line}" data-raw="${esc(at.raw)}"` : ""} ${shows(t) ? "" : "hidden"} tabindex="0" title="Click to open it; drag to move it">${`<input type="checkbox" class="pl-check" data-command="planner.editCard" ${card.checked ? "checked" : ""} aria-label="${esc(card.checked ? `Not done: ${words}` : `Done: ${words}`)}">`}<span class="pl-card-body"><span class="pl-card-text">${taskWords(words)}</span>${t?.tags.length ? `<span class="pl-card-tags">${t.tags.map((x) => `<span class="tag-chip">#${esc(x)}</span>`).join("")}</span>` : ""}${t ? `<span class="pl-chips">${taskChips(t)}</span>` : ""}${card.more.length ? `<div class="pl-card-more">${cleanHtml(renderMarkdown(cardContent(card.more)))}</div>` : ""}</span></li>`;
            })
            .join("")}</ol>
          <input type="text" class="pl-add" data-add-card="${ci}" data-command="planner.addCard" placeholder="Add a card" aria-label="Add a card to ${esc(c.title)}" title="Enter adds it; a day, a time or !high in it is read">
        </section>`;
      })
      .join("")}<section class="pl-col is-new"><input type="text" class="pl-add" data-add-col data-command="planner.addColumn" placeholder="+ Add a column" aria-label="Add a column"></section></div><div class="pl-board-trash" data-card-trash hidden>${ICONS.trash2}Drop here to delete</div>`;
    const board = this.el.querySelector<HTMLElement>(".pl-board");
    if (board) board.scrollLeft = scroll;
  }

  private run(id: string, options: Record<string, unknown>): Promise<boolean> {
    const done = this.queue.then(async () => {
      try {
        // (the kanban's hash read when its turn comes: the change before it made a new one)
        const r = await runCommand(id, { board: this.hash, ...options });
        if (!r.ok) (this.store.deps.session.editor.message = r.error), this.store.deps.session.editor.changed();
        return r.ok;
      } finally {
        void this.render();
      }
    });
    this.queue = done.catch(() => undefined);
    return done;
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
      if (more) return this.columnMenu(more, Number(more.closest<HTMLElement>("[data-col]")!.dataset["col"]));
      const ren = t.closest<HTMLElement>("[data-col-rename]");
      if (ren) return this.rename(ren, Number(ren.closest<HTMLElement>("[data-col]")!.dataset["col"]));
      const tag = t.closest<HTMLElement>("[data-board-tag]");
      if (tag) return void (this.tags.has(tag.dataset["boardTag"]!) ? this.tags.delete(tag.dataset["boardTag"]!) : this.tags.add(tag.dataset["boardTag"]!), this.render());
      // (a link in a card's content does not take the app away: the card opens, where it can be followed from its note)
      if (t.closest(".pl-card-more a")) e.preventDefault();
      const card = t.closest<HTMLElement>("[data-card]");
      if (card && !t.closest("button, input")) this.open(card);
    });
    // view-state: (titles only: how the cards show)
    el.addEventListener("change", (e) => {
      if ((e.target as HTMLElement).matches("[data-titles-only]")) (this.titlesOnly = (e.target as HTMLInputElement).checked), el.querySelector(".pl-board")?.classList.toggle("is-titles", this.titlesOnly);
    });
    // commands: (Enter in a column's box runs planner.addCard; in the last box, planner.addColumn; in a card being edited, planner.editCard)
    el.addEventListener("keydown", (e) => {
      const t = e.target as HTMLInputElement;
      if (t.matches("[data-add-card], [data-add-col]") && e.key === "Enter" && t.value.trim()) {
        e.preventDefault();
        const v = t.value.trim();
        t.value = "";
        if (t.dataset["addCol"] !== undefined) void this.run("planner.addColumn", { title: v });
        else {
          // (a card added while tags filter the cards has them too, so it shows)
          const tags = [...this.tags].filter((x) => !new RegExp(`(^|\\s)#${x.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(\\s|$)`).test(v)).map((x) => ` #${x}`).join("");
          void this.run("planner.addCard", { col: Number(t.dataset["addCard"]), text: v + tags }).then(() => el.querySelector<HTMLInputElement>(`[data-add-card="${t.dataset["addCard"]}"]`)?.focus());
        }
      } else if (e.key === "Enter" && t.matches(".pl-card")) this.open(t);
    });
    // Drag a card: the place it would go shows as a line between cards.
    // view-state: (what is dragged; the drop runs planner.moveCard)
    el.addEventListener("dragstart", (e) => {
      const head = elementOf(e.target)?.closest<HTMLElement>(".pl-col-head");
      if (head && e.dataTransfer) {
        e.dataTransfer.setData(COL_TYPE, head.closest<HTMLElement>("[data-col]")!.dataset["col"]!);
        e.dataTransfer.effectAllowed = "move";
        head.closest("[data-col]")!.classList.add("is-dragging");
        this.dragging = true;
        return;
      }
      const at = spot(e.target);
      if (!at || !e.dataTransfer) return;
      e.dataTransfer.setData(CARD_TYPE, JSON.stringify(at));
      const card = elementOf(e.target)?.closest<HTMLElement>("[data-card]");
      e.dataTransfer.setData("text/plain", card?.textContent ?? "");
      e.dataTransfer.effectAllowed = "move";
      card?.classList.add("is-dragging");
      this.dragging = true;
      const trash = el.querySelector<HTMLElement>("[data-card-trash]");
      if (trash) trash.hidden = false;
    });
    // view-state: (only the look of the card being dragged; the board is drawn again if it changed meanwhile)
    el.addEventListener("dragend", (e) => {
      for (const x of el.querySelectorAll(".is-dragging")) x.classList.remove("is-dragging");
      const trash = el.querySelector<HTMLElement>("[data-card-trash]");
      if (trash) (trash.hidden = true), trash.classList.remove("is-drop");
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
      const tgt = elementOf(e.target);
      if (e.dataTransfer?.types.includes(COL_TYPE)) {
        const col = tgt?.closest<HTMLElement>("[data-col]");
        if (!col) return;
        e.preventDefault();
        for (const x of el.querySelectorAll(".is-col-drop")) if (x !== col) x.classList.remove("is-col-drop");
        col.classList.add("is-col-drop");
        return;
      }
      if (!e.dataTransfer?.types.includes(CARD_TYPE)) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = "move";
      const trash = tgt?.closest<HTMLElement>("[data-card-trash]");
      el.querySelector("[data-card-trash]")?.classList.toggle("is-drop", !!trash);
      mark(trash ? null : placeOf(e));
    });
    // view-state: (where a dragged card would go)
    el.addEventListener("dragleave", (e) => {
      if (!el.contains(e.relatedTarget as Node | null)) mark(null);
    });
    // commands: (planner.moveCard)
    el.addEventListener("drop", (e) => {
      for (const x of el.querySelectorAll(".is-col-drop")) x.classList.remove("is-col-drop");
      const colRaw = e.dataTransfer?.getData(COL_TYPE);
      if (colRaw) {
        const to = elementOf(e.target)?.closest<HTMLElement>("[data-col]:not(.is-new)");
        e.preventDefault();
        this.dragging = false;
        if (to && to.dataset["col"] !== colRaw) void this.run("planner.moveColumn", { col: Number(colRaw), to: Number(to.dataset["col"]) });
        else void this.render();
        return;
      }
      const raw = e.dataTransfer?.getData(CARD_TYPE);
      if (raw && elementOf(e.target)?.closest("[data-card-trash]")) {
        e.preventDefault();
        this.dragging = false;
        const from = JSON.parse(raw) as { col: number; card: number };
        void confirmDialog({ title: "Delete this card?", lines: ["It is taken off the kanban."], confirmLabel: "Delete", danger: true }).then((yes) => (yes ? void this.run("planner.removeCard", { col: from.col, card: from.card }) : void this.render()));
        return;
      }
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

  /** The card in the editor (the same as a task's): its words, notes, day, reminder, priority, repeat; Delete. */
  private open(li: HTMLElement): void {
    const col = Number(li.closest<HTMLElement>("[data-col]")?.dataset["col"]), card = Number(li.dataset["card"]);
    const line = Number(li.dataset["line"]), raw = li.dataset["raw"];
    if (raw === undefined) return;
    void this.store.readText(this.hash).then((text) => {
      const c = text ? readBoard(text).columns[col]?.cards[card] : undefined;
      if (c) void taskDialog(this.store, { note: this.hash, line, raw }, { board: this.hash, col, card, body: c.more });
    });
  }

  /** A column's name written in place: Enter keeps it, Esc leaves it. */
  private rename(btn: HTMLElement, col: number): void {
    const was = btn.textContent ?? "";
    const input = document.createElement("input");
    input.type = "text";
    input.className = "pl-add pl-col-name";
    input.value = was;
    input.setAttribute("aria-label", "The column's name");
    input.dataset["command"] = "planner.renameColumn";
    btn.replaceWith(input);
    this.editing = true;
    input.focus();
    input.select();
    const done = (keep: boolean): void => {
      if (!this.editing) return;
      this.editing = false;
      const v = input.value.trim();
      if (keep && v && v !== was) void this.run("planner.renameColumn", { col, title: v });
      else void this.render();
    };
    // commands: (Enter runs planner.renameColumn; Esc leaves the name as it was)
    input.addEventListener("keydown", (e) => {
      if (e.key === "Enter") (e.preventDefault(), done(true));
      else if (e.key === "Escape") (e.preventDefault(), e.stopPropagation(), done(false));
    });
    // commands: (leaving the box keeps the name, as Enter: planner.renameColumn)
    input.addEventListener("blur", () => done(true));
  }

  private columnMenu(anchor: HTMLElement, col: number): void {
    void this.store.readText(this.hash).then((text) => {
      const b = text ? readBoard(text) : null;
      const c = b?.columns[col];
      if (!b || !c) return;
      openMoreMenu(anchor, [
        { label: "Rename", icon: ICONS.textCursorInput, hint: "Give the column another name", command: "planner.renameColumn", run: () => { const btn = this.el.querySelector<HTMLElement>(`[data-col="${col}"] [data-col-rename]`); if (btn) this.rename(btn, col); } },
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
