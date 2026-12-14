import { runCommand } from "../commands/registry";
import { confirmDialog } from "../ui/confirm";
import { esc } from "../ui/format";
import { ICONS } from "../ui/icons";
import { openMoreMenu } from "../ui/more-menu";
import { colGripHtml, wireColGrip } from "../ui/col-grip";
import { setSetting } from "../commands/settings-commands";
import { plural } from "../doc/plural";
import { readBoard } from "./kanban";
import { taskWords } from "./parts";
import { cardContent, cardDialog, cardParts, columnDialog } from "./card-dialog";
import { cleanHtml, renderMarkdown } from "../markdown-editor";
import type { PlannerStore } from "./store";

/**
 * A kanban on show, as CryptPad's: its columns side by side, its cards in them. A card (a title, Markdown content, tags, a colour: not a
 * task) is dragged to another place or column or onto Delete, opened (a click) to edit, or added at the end of a column (the tags filtered
 * by go with it). A column is renamed by a click on its name, dragged by its head, or opened, coloured or deleted from its ⋯. The tags of
 * the cards filter them; the cards show whole or as titles only. Every change is a command, shown at once and saved behind it. The same
 * kanban shows in the Notes view, the library's viewer and beside a canvas.
 */

const CARD_TYPE = "application/x-canvast-card";
const COL_TYPE = "application/x-canvast-column";

export class BoardView {
  private name: string;
  private stop: () => void;
  /** The changes asked for, one after the other (one asked while another saves waits for it, never dropped). */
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
  /** Waiting for the next drawing (a card added: the next one is written in after it). */
  private readonly drawn: Array<() => void> = [];
  /** What it showed at its last drawing. */
  state: { cards: number; done: number; shown: number } | null = null;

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
    const all = new Set<string>();
    const cols = b.columns.map((c) => c.cards.map((card) => {
      const p = cardParts(card.text);
      for (const tag of p.tags) all.add(tag.toLowerCase());
      return { card, p: { title: p.title, tags: p.tags.map((x) => x.toLowerCase()) } };
    }));
    for (const tag of [...this.tags]) if (!all.has(tag)) this.tags.delete(tag);
    const shows = (p: { tags: string[] }): boolean => [...this.tags].every((x) => p.tags.includes(x));
    const flat = cols.flat();
    this.state = { cards: flat.length, done: 0, shown: flat.filter((x) => shows(x.p)).length };
    this.onState?.(this.state);
    const scroll = this.el.querySelector(".pl-board")?.scrollLeft ?? 0;
    const bar = `<div class="pl-board-bar">${[...all].sort().map((tag) => `<button type="button" class="tag-chip is-filter" data-board-tag="${esc(tag)}" data-view-state aria-pressed="${this.tags.has(tag)}" title="Show only the cards with #${esc(tag)}">#${esc(tag)}</button>`).join("")}<label class="pl-board-titles" title="Each card's words only"><input type="checkbox" data-titles-only data-view-state ${this.titlesOnly ? "checked" : ""}> Titles only</label></div>`;
    this.el.innerHTML = `${bar}<div class="pl-board${this.titlesOnly ? " is-titles" : ""}" data-testid="board">${b.columns
      .map((c, ci) => {
        const ink = c.colour ? ` style="--col:${esc(c.colour)};--col-ink:var(${inkOn(c.colour)})"` : "";
        return `<section class="pl-col${c.colour ? " has-colour" : ""}" data-col="${ci}" aria-label="${esc(c.title)}"${ink}>
          <header class="pl-col-head" draggable="true" title="Drag to move the column"><button type="button" class="pl-col-title" data-col-rename data-command="planner.renameColumn" title="Rename: ${esc(c.title)}">${esc(c.title)}</button><span class="pl-count" title="${esc(plural(c.cards.length, "card"))}">${c.cards.length}</span><button type="button" class="layer-btn" data-col-edit data-command="planner.columnColour" aria-label="Edit the column ${esc(c.title)}" title="Its title and colour">${ICONS.pencil}</button><button type="button" class="layer-btn" data-col-more aria-haspopup="menu" data-command="planner.moveColumn" aria-label="Column ${esc(c.title)}: more" title="More">${ICONS.ellipsis}</button></header>
          <ol class="pl-cards" data-cards="${ci}">${cols[ci]!
            .map(({ card, p }, ki) => `<li class="pl-card${card.colour ? " has-colour" : ""}" draggable="true" data-card="${ki}" ${shows(p) ? "" : "hidden"} tabindex="0"${card.colour ? ` style="--card:${esc(card.colour)};--card-ink:var(${inkOn(card.colour)})"` : ""} title="Drag to move it"><div class="pl-card-head"><span class="pl-card-text" data-card-title data-command="planner.editCard" title="Click to rename it">${taskWords(p.title)}</span><button type="button" class="layer-btn pl-card-edit" data-card-edit data-command="planner.editCard" aria-label="Edit the card" title="Its title, content, tags and colour">${ICONS.pencil}</button></div>${card.more.length ? `<div class="pl-card-more">${cleanHtml(renderMarkdown(cardContent(card.more)))}</div>` : ""}${p.tags.length ? `<span class="pl-card-tags">${p.tags.map((x) => `<span class="tag-chip">#${esc(x)}</span>`).join("")}</span>` : ""}</li>`)
            .join("")}</ol>
          <footer class="pl-col-foot"><button type="button" class="layer-btn" data-add-card="${ci}" data-top data-command="planner.addCard" aria-label="Add a card at the top of ${esc(c.title)}" title="Add a card at the top">${ICONS.arrowUpToLine}</button><button type="button" class="layer-btn" data-add-card="${ci}" data-command="planner.addCard" aria-label="Add a card to ${esc(c.title)}" title="Add a card at the end">${ICONS.plus}</button></footer>
        </section>${colGripHtml("Resize the column", `data-col-grip="${esc(c.title)}"`)}`;
      })
      .join("")}<section class="pl-col is-new"><input type="text" class="pl-add" data-add-col data-command="planner.addColumn" placeholder="+ Add a column" aria-label="Add a column"></section></div><div class="pl-board-trash" data-card-trash hidden>${ICONS.trash2}Drop here to delete</div>`;
    const board = this.el.querySelector<HTMLElement>(".pl-board");
    if (board) board.scrollLeft = scroll;
    for (const fn of this.drawn.splice(0)) fn();
    // (each column's width, dragged at its edge: kept on this device by the kanban's name and the column's)
    const settings = this.store.deps.settings;
    for (const g of this.el.querySelectorAll<HTMLElement>("[data-col-grip]")) {
      const id = `kanban:${this.name}:${g.dataset["colGrip"]}`;
      wireColGrip(g, {
        column: g.previousElementSibling as HTMLElement, side: "right", min: 180, max: 720, width: settings.get("planner.widths")[id] ?? null,
        set: (w) => {
          const all = { ...settings.get("planner.widths") };
          if (w === null) delete all[id];
          else all[id] = w;
          setSetting("planner.widths", all);
        },
      });
    }
  }

  /** A change: shown at once (the store draws it from its new text), saved behind it; the store keeps the changes in their order. */
  private async run(id: string, options: Record<string, unknown>): Promise<boolean> {
    const r = await runCommand(id, { board: this.hash, ...options });
    if (!r.ok) {
      this.store.deps.session.editor.message = r.error;
      this.store.deps.session.editor.changed();
      void this.render(); // (what was dragged goes back to where the file has it)
    }
    return r.ok;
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
      const colOf = (x: HTMLElement): number => Number(x.closest<HTMLElement>("[data-col]")!.dataset["col"]);
      const more = t.closest<HTMLElement>("[data-col-more]");
      if (more) return this.columnMenu(more, colOf(more));
      const colEdit = t.closest<HTMLElement>("[data-col-edit]");
      if (colEdit) return void columnDialog(this.store, this.hash, colOf(colEdit));
      const add = t.closest<HTMLElement>("[data-add-card]");
      if (add) return this.addCard(Number(add.dataset["addCard"]), add.hasAttribute("data-top"));
      const cardEdit = t.closest<HTMLElement>("[data-card-edit]");
      if (cardEdit) return this.open(cardEdit.closest<HTMLElement>("[data-card]")!);
      const title = t.closest<HTMLElement>("[data-card-title]");
      if (title && !t.closest(".pl-card-text a")) return this.renameCard(title);
      const ren = t.closest<HTMLElement>("[data-col-rename]");
      if (ren) return this.rename(ren, Number(ren.closest<HTMLElement>("[data-col]")!.dataset["col"]));
      const tag = t.closest<HTMLElement>("[data-board-tag]");
      if (tag) return void (this.tags.has(tag.dataset["boardTag"]!) ? this.tags.delete(tag.dataset["boardTag"]!) : this.tags.add(tag.dataset["boardTag"]!), this.render());
      // (a link in a card's content does not take the app away)
      if (t.closest(".pl-card-more a")) e.preventDefault();
    });
    // view-state: (titles only: how the cards show)
    el.addEventListener("change", (e) => {
      if ((e.target as HTMLElement).matches("[data-titles-only]")) (this.titlesOnly = (e.target as HTMLInputElement).checked), el.querySelector(".pl-board")?.classList.toggle("is-titles", this.titlesOnly);
    });
    // commands: (Enter in a column's box runs planner.addCard; in the last box, planner.addColumn; in a card being edited, planner.editCard)
    el.addEventListener("keydown", (e) => {
      const t = e.target as HTMLInputElement;
      if (t.matches("[data-add-col]") && e.key === "Enter" && t.value.trim()) {
        e.preventDefault();
        const v = t.value.trim();
        t.value = "";
        void this.run("planner.addColumn", { title: v });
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

  /** The card opened: its title, content, tags and colour; Delete. */
  private open(li: HTMLElement): void {
    void cardDialog(this.store, this.hash, Number(li.closest<HTMLElement>("[data-col]")?.dataset["col"]), Number(li.dataset["card"]));
  }

  /**
   * Words written in place (as CryptPad's kanban does: a column's name, a card's title, a new card): `at` gives way to a box with
   * `value`; Enter keeps what is written (`done(v, true)`), leaving the box keeps it too (`done(v, false)`), Escape leaves it
   * (`done(null, false)`). Nothing is drawn again under it until it is done.
   */
  private writeIn(at: HTMLElement, value: string, label: string, command: string, done: (v: string | null, enter: boolean) => void): void {
    const input = document.createElement("input");
    input.type = "text";
    input.className = "pl-add pl-col-name";
    input.value = value;
    input.setAttribute("aria-label", label);
    input.dataset["command"] = command;
    at.replaceWith(input);
    this.editing = true;
    input.focus();
    input.select();
    let over = false;
    const end = (v: string | null, enter: boolean): void => {
      if (over) return;
      over = true;
      this.editing = false;
      done(v, enter);
    };
    // commands: (Enter keeps the words, Escape leaves them: the caller runs its command)
    input.addEventListener("keydown", (e) => {
      if (e.key === "Enter") (e.preventDefault(), e.stopPropagation(), end(input.value.trim(), true));
      else if (e.key === "Escape") (e.preventDefault(), e.stopPropagation(), end(null, false));
    });
    // commands: (leaving the box keeps the words, as Enter does)
    input.addEventListener("blur", () => end(input.value.trim(), false));
  }

  /** A column's name written in place. */
  private rename(btn: HTMLElement, col: number): void {
    const was = btn.textContent ?? "";
    this.writeIn(btn, was, "The column's name", "planner.renameColumn", (v) => {
      if (v && v !== was) void this.run("planner.renameColumn", { col, title: v });
      else void this.render();
    });
  }

  /** A card's title written in place (its tags kept); Enter on the last card of its column starts a new one under it. */
  private renameCard(title: HTMLElement): void {
    const li = title.closest<HTMLElement>("[data-card]")!;
    const col = Number(li.closest<HTMLElement>("[data-col]")!.dataset["col"]), card = Number(li.dataset["card"]);
    void this.store.readText(this.hash).then((text) => {
      const c = text ? readBoard(text).columns[col]?.cards[card] : undefined;
      if (!c || !title.isConnected) return;
      const { title: now, tags } = cardParts(c.text);
      const last = !li.nextElementSibling;
      this.writeIn(title, now, "The card's title", "planner.editCard", (v, enter) => {
        const next = enter && last ? this.nextDrawing() : null;
        if (v && v !== now) void this.run("planner.editCard", { col, card, was: c.text, text: [v, ...tags.map((x) => `#${x}`)].join(" ") });
        else void this.render();
        if (next) void next.then(() => this.addCard(col, false));
      });
    });
  }

  /** A new card written in place at the top or the end of a column (the tags filtered by go with it); Enter adds it and starts the next. */
  private addCard(col: number, top: boolean): void {
    const list = this.el.querySelector<HTMLElement>(`[data-cards="${col}"]`);
    if (!list) return;
    const li = document.createElement("li");
    li.className = "pl-card is-new";
    const slot = document.createElement("span");
    li.append(slot);
    if (top) list.prepend(li);
    else list.append(li);
    this.writeIn(slot, "", "A new card's title", "planner.addCard", (v, enter) => {
      li.remove();
      if (!v) return void this.render();
      // (a card added while tags filter the cards has them too, so it shows)
      const tags = [...this.tags].filter((x) => !new RegExp(`(^|\\s)#${x.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(\\s|$)`).test(v)).map((x) => ` #${x}`).join("");
      const next = enter ? this.nextDrawing() : null;
      void this.run("planner.addCard", { col, text: v + tags, ...(top ? { top: true } : {}) });
      if (next) void next.then(() => this.addCard(col, top));
    });
    if (!top) li.scrollIntoView({ block: "nearest" });
  }

  /** The next drawing of the kanban (after a change shown). */
  private nextDrawing(): Promise<void> {
    return new Promise((done) => this.drawn.push(done));
  }

  private columnMenu(anchor: HTMLElement, col: number): void {
    void this.store.readText(this.hash).then((text) => {
      const b = text ? readBoard(text) : null;
      const c = b?.columns[col];
      if (!b || !c) return;
      openMoreMenu(anchor, [
        { label: "Rename", icon: ICONS.textCursorInput, hint: "Give the column another name", command: "planner.renameColumn", run: () => { const btn = this.el.querySelector<HTMLElement>(`[data-col="${col}"] [data-col-rename]`); if (btn) this.rename(btn, col); } },
        { label: "Move left", icon: ICONS.arrowLeft, hint: "One place to the left", disabled: col === 0, command: "planner.moveColumn", run: () => void this.run("planner.moveColumn", { col, to: col - 1 }) },
        { label: "Move right", icon: ICONS.arrowRight, hint: "One place to the right", disabled: col === b.columns.length - 1, command: "planner.moveColumn", run: () => void this.run("planner.moveColumn", { col, to: col + 1 }) },
        { label: "Delete", icon: ICONS.trash2, hint: c.cards.length ? `With its ${plural(c.cards.length, "card")}` : "The empty column", danger: true, sep: true, command: "planner.removeColumn", run: () => void (async () => { if (c.cards.length && !(await confirmDialog({ title: `Delete “${c.title}”?`, lines: [`Its ${plural(c.cards.length, "card")} go with it.`], confirmLabel: "Delete", danger: true }))) return; void this.run("planner.removeColumn", { col }); })() },
      ], "Column");
    });
  }
}

/** The words' colour on a colour (dark on a light one, light on a dark one), as a token's name. */
const inkOn = (hex: string): string => {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const v = parseInt(hex.slice(i, i + 2), 16) / 255;
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.18 ? "--ink-on-light" : "--ink-on-dark";
};

/** The element an event is on: in Firefox a drag's target can be the words' text node inside it. */
export const elementOf = (t: EventTarget | null): HTMLElement | null => (t instanceof Element ? (t as HTMLElement) : t instanceof Node ? t.parentElement : null);
