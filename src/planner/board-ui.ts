import { runCommand } from "../commands/registry";
import { menuAt } from "../ui/context-menu";
import { confirmDialog } from "../ui/confirm";
import { esc } from "../ui/format";
import { ICONS } from "../ui/icons";
import { type MenuItem, openMoreMenu } from "../ui/more-menu";
import { typingIn } from "../ui/typing";
import { syncScroll } from "../ui/bar";
import { morph } from "../ui/redraw";
import { colGripHtml, wireColGrip } from "../ui/col-grip";
import { setSetting } from "../commands/settings-commands";
import { plural } from "../doc/plural";
import { CARD_COLOURS, cardText, readBoard } from "./kanban";
import { COLOUR_NAMES } from "./ics";
import { batchBar, batchSlot, inkOn, pickIn, selects, taskChips } from "./parts";
import { markdownHtml } from "./parts";
import { cardContent, cardDialog, cardParts, columnDialog } from "./card-dialog";
import type { PlannerStore, Row } from "./store";

/**
 * A kanban on show: its columns side by side, its cards in them. A card (a title, Markdown content, tags, a colour: not a
 * task) is dragged to another place or column or onto Delete, opened (a click) to edit, or added at the end of a column (the tags filtered
 * by go with it). A column is renamed by a click on its name, dragged by its head, or opened, coloured or deleted from its ⋯. The tags of
 * the cards filter them; the cards show whole or as titles only. Every change is a command, shown at once and saved behind it. The same
 * kanban shows in the Notes view, the library's viewer and beside a canvas.
 */


/** A card's content longer than this is cut on the kanban (a fade, and Show all). */
const LONG_CARD_LINES = 10;
const LONG_CARD_CHARS = 600;

export class BoardView {
  private name: string;
  private stop: () => void;
  /** The changes asked for, one after the other (one asked while another saves waits for it, never dropped). */
  /** A column's name being written in: the kanban is not drawn again under it. */
  private editing = false;
  /** The tags the cards are filtered by (a card shows when it has every one), and titles only. */
  private tags = new Set<string>();
  private titlesOnly = false;
  /** The cards selected (Ctrl+click, as the tasks): by column, place and words, so one that changed or moved meanwhile is let go. */
  private readonly picked = new Set<string>();
  private anchor = "";
  /** Only cards with these words (lower case; "": all), the search box's: set by `search`. */
  private query = "";
  search(q: string): void {
    if (q === this.query) return;
    this.query = q;
    void this.render();
  }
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

  /** One drawing at a time: asked again while one reads, it is drawn once more after (never a pile of drawings behind each other). */
  private rendering: Promise<void> | null = null;
  private again = false;
  /** The words of the card `el` is in (as its file writes them). */
  private cardAt(el: HTMLElement): string | null {
    const li = el.closest<HTMLElement>("[data-card]"), col = li?.closest<HTMLElement>("[data-col]");
    return li && col ? (this.cards[Number(col.dataset["col"])]?.[Number(li.dataset["card"])] ?? null) : null;
  }
  /** The cards' words at the last drawing, by column and place. */
  private cards: string[][] = [];
  /** The long cards shown whole (by their words), and the markup of a card's content: past LONG_CARD it is cut with a fade and Show all. */
  private readonly whole = new Set<string>();
  private moreHtml(card: { text: string; more: string[] }): string {
    if (!card.more.length) return "";
    const body = cardContent(card.more);
    const long = card.more.length > LONG_CARD_LINES || body.length > LONG_CARD_CHARS || /!\[/.test(body); // (a picture: its height is not known)
    const open = long && this.whole.has(card.text);
    return `<div class="pl-card-more me-doc${long ? " is-long" : ""}${open ? " is-whole" : ""}">${markdownHtml(body)}</div>${long ? `<button type="button" class="pl-more pl-card-all" data-card-all data-view-state aria-expanded="${open}">${open ? "Show less" : "Show all"}</button>` : ""}`;
  }
  /** The column edges already bound (the kanban is changed in place: an edge kept is bound once). */
  private readonly wired = new WeakSet<HTMLElement>();
  private render(): Promise<void> {
    if (this.rendering) return void (this.again = true), this.rendering;
    this.rendering = this.draw().finally(() => {
      this.rendering = null;
      if (this.again) (this.again = false), void this.render();
    });
    return this.rendering;
  }
  private async draw(): Promise<void> {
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
      return { card, p: { title: p.title, tags: p.tags.map((x) => x.toLowerCase()), task: p.task } };
    }));
    for (const tag of [...this.tags]) if (!all.has(tag)) this.tags.delete(tag);
    const shows = (p: { tags: string[]; title: string }): boolean => [...this.tags].every((x) => p.tags.includes(x)) && (!this.query || p.title.toLowerCase().includes(this.query) || p.tags.some((x) => x.includes(this.query)));
    this.cards = b.columns.map((c) => c.cards.map((card) => card.text));
    const there = new Set(cols.flatMap((c, ci) => c.flatMap((x, ki) => (shows(x.p) ? [cardKey(ci, ki, x.card.text)] : []))));
    for (const k of [...this.picked]) if (!there.has(k)) this.picked.delete(k);
    const batch = this.picked.size ? batchBar({ attr: "cards-do", label: "Selected cards", count: plural(this.picked.size, "card"), command: "planner.changeCards", all: "Every card shown", actions: [
      { id: "move", icon: ICONS.columns3, label: "Move", title: "To another column or kanban", menu: true },
      { id: "colour", icon: ICONS.palette, label: "Colour", title: "Give them a colour", menu: true },
      { id: "remove", icon: ICONS.trash2, label: "Delete", title: "Take them off the kanban" },
    ] }) : "";
    const flat = cols.flat();
    this.state = { cards: flat.length, done: flat.filter((x) => x.card.checked).length, shown: flat.filter((x) => shows(x.p)).length };
    this.onState?.(this.state);
    const widths = this.store.deps.settings.get("planner.widths");
    // (Titles only first, under the kanban's name; its tags after it)
    const bar = `<div class="pl-board-bar"><label class="pl-board-titles" title="Each card's words only"><input type="checkbox" data-titles-only data-view-state ${this.titlesOnly ? "checked" : ""}> Titles only</label><div class="pl-board-tags">${[...all].sort().map((tag) => `<button type="button" class="tag-chip is-filter" data-board-tag="${esc(tag)}" data-view-state aria-pressed="${this.tags.has(tag)}" title="Show only the cards with #${esc(tag)}">#${esc(tag)}</button>`).join("")}</div></div>`;
    // (a column is a panel with its head, its cards inside it, and two buttons under it, add at the top and at
    // the end; a card is its title with its pencil, its content drawn as a note's, its tags; a + after the columns adds one)
    const html = `${batchSlot(batch)}${bar}<div class="pl-board${this.titlesOnly ? " is-titles" : ""}" data-testid="board">${b.columns
      .map((c, ci) => {
        // (its colour, and its width when its edge was dragged: in its markup, so a drawing keeps it)
        const w = widths[`kanban:${this.name}:${c.title}`];
        const look = [c.colour ? `--col:${esc(c.colour)};--col-ink:var(${inkOn(c.colour)})` : "", w ? `flex-basis:${w}px;width:${w}px` : ""].filter(Boolean).join(";");
        const ink = look ? ` style="${look}"` : "";
        return `<section class="pl-col${c.colour ? " has-colour" : ""}" data-col="${ci}" aria-label="${esc(c.title)}"${ink}>
          <header class="pl-col-head" title="Hold and drag to move the column"><button type="button" class="pl-col-title" data-col-rename data-command="planner.renameColumn" title="Click to rename it">${esc(c.title)}</button><button type="button" class="layer-btn" data-col-edit data-command="planner.columnColour" aria-label="Edit the column ${esc(c.title)}" title="Its title and colour">${ICONS.pencil}</button><button type="button" class="layer-btn" data-col-more aria-haspopup="menu" data-command="planner.moveColumn" aria-label="Column ${esc(c.title)}: more" title="More">${ICONS.ellipsis}</button></header>
          <ol class="pl-cards" data-cards="${ci}">${cols[ci]!
            .map(({ card, p }, ki) => `<li class="pl-card${card.colour ? " has-colour" : ""}${card.checked ? " is-checked" : ""}${this.picked.has(cardKey(ci, ki, card.text)) ? " is-picked" : ""}" data-card="${ki}" ${shows(p) ? "" : "hidden"} tabindex="0"${card.colour ? ` style="--card:${esc(card.colour)};--card-ink:var(${inkOn(card.colour)})"` : ""} title="Hold and drag to move it"><div class="pl-card-head"><span class="pl-card-text" data-card-title data-command="planner.editCard" title="Click to rename it">${esc(p.title)}</span><button type="button" class="layer-btn pl-card-edit" data-card-edit data-command="planner.editCard" aria-label="Edit the card" title="Its title, content, tags and colour">${ICONS.pencil}</button></div>${this.moreHtml(card)}${((chips) => (chips ? `<div class="pl-chips pl-card-chips">${chips}</div>` : ""))(taskChips(card.checked ? { ...p.task, status: "x" } : p.task))}${p.tags.length ? `<div class="pl-card-tags">${p.tags.map((x) => `<span class="pl-card-tag">${esc(x)}</span>`).join("")}</div>` : ""}</li>`)
            .join("")}</ol>
          <footer class="pl-col-foot"><button type="button" class="pl-add-btn" data-add-card="${ci}" data-top data-command="planner.addCard" aria-label="Add a card at the top of ${esc(c.title)}" title="Add a card at the top">${ICONS.addTop}</button><button type="button" class="pl-add-btn" data-add-card="${ci}" data-command="planner.addCard" aria-label="Add a card at the end of ${esc(c.title)}" title="Add a card at the end">${ICONS.addEnd}</button></footer>
        </section>${colGripHtml("Resize the column", `data-col-grip="${esc(c.title)}"`)}`;
      })
      .join("")}<button type="button" class="pl-add-btn pl-add-col" data-add-col data-command="planner.addColumn" aria-label="Add a column" title="Add a column">${ICONS.plus}</button></div><div class="pl-board-trash" data-card-trash hidden>${ICONS.trash2}Drop here to delete</div>`;
    // (a name started being written while this drawing was read: it is kept, and the kanban drawn when it is done)
    if (this.editing) return;
    // (only what changed is changed: the columns keep their scroll, the focus and the hover stay, and a move lays out two cards, not all)
    morph(this.el, html);
    for (const fn of this.drawn.splice(0)) fn();
    const tagRow = this.el.querySelector<HTMLElement>(".pl-board-tags");
    if (tagRow) syncScroll(tagRow);
    // (each column's width, dragged at its edge: kept on this device by the kanban's name and the column's, as named when it is let go)
    const settings = this.store.deps.settings;
    for (const g of this.el.querySelectorAll<HTMLElement>("[data-col-grip]")) {
      if (this.wired.has(g)) continue;
      this.wired.add(g);
      const col = g.previousElementSibling as HTMLElement;
      wireColGrip(g, {
        column: col, side: "right", min: 180, max: 720, width: widths[`kanban:${this.name}:${g.dataset["colGrip"]}`] ?? null,
        set: (w) => {
          const id = `kanban:${this.name}:${g.dataset["colGrip"]}`;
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

  private shownCards(): HTMLElement[] {
    return [...this.el.querySelectorAll<HTMLElement>(".pl-card[data-card]:not([hidden])")];
  }
  private keyOf(li: HTMLElement): string {
    const col = Number(li.closest<HTMLElement>("[data-col]")?.dataset["col"]), card = Number(li.dataset["card"]);
    return cardKey(col, card, this.cards[col]?.[card] ?? "");
  }
  private pickAll(col?: number): void {
    for (const li of this.shownCards()) if (col === undefined || Number(li.closest<HTMLElement>("[data-col]")?.dataset["col"]) === col) this.picked.add(this.keyOf(li));
    void this.render();
  }
  private unpick(): void {
    this.picked.clear();
    void this.render();
  }
  /** The selected cards, as planner.changeCards takes them. */
  private pickedCards(): Array<{ col: number; card: number; was: string }> {
    return this.cards.flatMap((c, col) => c.flatMap((was, card) => (this.picked.has(cardKey(col, card, was)) ? [{ col, card, was }] : [])));
  }
  /** An action of the selection's bar on every selected card: a column or a colour chosen first, a delete asked first. */
  private changeCards(action: string, anchor: HTMLElement): void {
    const cards = this.pickedCards();
    if (!cards.length) return;
    const go = (options: Record<string, unknown>, id = "planner.changeCards"): void => {
      this.unpick();
      void this.run(id, { cards, ...options });
    };
    if (action === "colour")
      return openMoreMenu(anchor, [
        { label: "None", icon: ICONS.x, hint: "No colour", command: "planner.changeCards", run: () => go({ action, colour: "none" }) },
        ...CARD_COLOURS.map((colour, i) => ({ label: COLOUR_NAMES[i]!, icon: ICONS.palette, hint: colour, command: "planner.changeCards", run: () => go({ action, colour }) })),
      ], "Colour");
    if (action === "move") {
      const titles = [...this.el.querySelectorAll<HTMLElement>(".pl-col[data-col]")].map((c) => c.getAttribute("aria-label") ?? "");
      const others = this.boardsBeside().map((r) => ({ label: this.store.titleOf(r), icon: ICONS.columns3, hint: "Their column of that name, else its first", command: "planner.moveToBoard", run: () => go({ to: r.hash, col: cards[0]!.col }, "planner.moveToBoard") }));
      return openMoreMenu(anchor, [
        ...titles.map((label, toCol) => ({ label, icon: ICONS.columns3, hint: "To the end of this column", command: "planner.changeCards", run: () => go({ action, toCol }) })),
        ...(others.length ? [{ label: "Move to kanban", icon: ICONS.columns3, hint: "The cards, to another kanban", sep: true, command: "planner.moveToBoard", sub: others, run: () => undefined }] : []),
      ], "Move");
    }
    void confirmDialog({ title: cards.length === 1 ? "Delete this card?" : `Delete ${plural(cards.length, "card")}?`, lines: [`${cards.length === 1 ? "It is" : "They are"} taken off the kanban. Undo brings ${cards.length === 1 ? "it" : "them"} back.`], confirmLabel: "Delete", danger: true }).then((yes) => yes && go({ action: "remove" }));
  }

  private wire(): void {
    const el = this.el;
    const spot = (t: EventTarget | null): { col: number; card: number } | null => {
      const c = elementOf(t)?.closest<HTMLElement>("[data-card]");
      const col = c?.closest<HTMLElement>("[data-col]");
      return c && col ? { col: Number(col.dataset["col"]), card: Number(c.dataset["card"]) } : null;
    };
    // view-state: (a right click on a column's head opens its menu at the pointer, as its ⋯ does; its rows run their commands)
    el.addEventListener("contextmenu", (e) => {
      const head = (e.target as HTMLElement).closest<HTMLElement>(".pl-col-head");
      if (!head || (e.target as HTMLElement).closest("input, textarea")) return;
      e.preventDefault();
      this.columnMenu(head, Number(head.closest<HTMLElement>("[data-col]")!.dataset["col"]), e);
    });
    // view-state: (the click of a Ctrl or Shift press on a card: it was selected at the press)
    el.addEventListener("click", (e) => {
      if (e.detail && (e.ctrlKey || e.metaKey || e.shiftKey) && pickable(e.target)) (e.preventDefault(), e.stopPropagation());
    }, true);
    // view-state: (cards selected as the tasks are: Ctrl+click one, Shift+click the ones between)
    el.addEventListener("pointerdown", (e) => {
      const li = selects(e) ? pickable(e.target) : null;
      if (!li || this.editing) return;
      e.preventDefault(); // (no text selected; the drag's own press lets it be)
      const k = this.keyOf(li);
      pickIn(this.picked, this.shownCards().map((x) => this.keyOf(x)), k, this.anchor, e.shiftKey);
      this.anchor = k;
      li.focus({ preventScroll: true });
      void this.render();
    });
    // commands: planner.changeCards (Delete on the selected cards); Ctrl+A selects every card shown, Escape lets them go
    el.addEventListener("keydown", (e) => {
      if (typingIn(e.target) || this.editing) return;
      const key = (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "a" ? "all" : !this.picked.size ? "" : e.key === "Escape" ? "clear" : e.key === "Delete" || e.key === "Backspace" ? "remove" : "";
      if (!key) return;
      e.preventDefault();
      e.stopPropagation();
      if (key === "all") this.pickAll();
      else if (key === "clear") this.unpick();
      else this.changeCards("remove", el);
    });
    // view-state: (each control runs its command: planner.editCard, planner.renameColumn and the others of a column's menu)
    el.addEventListener("click", (e) => {
      const t = e.target as HTMLElement;
      const colOf = (x: HTMLElement): number => Number(x.closest<HTMLElement>("[data-col]")!.dataset["col"]);
      if (t.closest("[data-cards-do-all]")) return this.pickAll();
      if (t.closest("[data-cards-do-clear]")) return this.unpick();
      const many = t.closest<HTMLElement>("[data-cards-do]");
      if (many) return this.changeCards(many.dataset["cardsDo"]!, many);
      // (a long card shown whole on the kanban, or cut again: only the view)
      const all = t.closest<HTMLElement>("[data-card-all]");
      if (all) {
        const k = this.cardAt(all);
        if (k) (this.whole.has(k) ? this.whole.delete(k) : this.whole.add(k)), void this.render();
        return;
      }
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
      if (t.closest("[data-add-col]")) {
        // (the +: a column is added, its name written in place at once)
        const next = this.nextDrawing();
        void this.run("planner.addColumn", { title: "New column" }).then((done) => void (done && next.then(() => {
          const cols = this.el.querySelectorAll<HTMLElement>("[data-col-rename]");
          const last = cols[cols.length - 1];
          if (last) this.rename(last, cols.length - 1);
        })));
        return;
      }
      const tag = t.closest<HTMLElement>("[data-board-tag]");
      if (tag) return void (this.tags.has(tag.dataset["boardTag"]!) ? this.tags.delete(tag.dataset["boardTag"]!) : this.tags.add(tag.dataset["boardTag"]!), this.render());
      // (a link in a card's content does not take the app away)
      if (t.closest(".pl-card-more a")) e.preventDefault();
    });
    // view-state: (titles only: how the cards show)
    el.addEventListener("change", (e) => {
      if ((e.target as HTMLElement).matches("[data-titles-only]")) (this.titlesOnly = (e.target as HTMLInputElement).checked), el.querySelector(".pl-board")?.classList.toggle("is-titles", this.titlesOnly);
    });
    // (Alt with an arrow moves a card up and down in its column, left and right to the next one; the focus goes with it)
    // commands: planner.editCard (Enter opens a card), planner.moveCard (Alt with an arrow)
    el.addEventListener("keydown", (e) => {
      const t = e.target as HTMLElement;
      if (e.key === "Enter" && t.matches(".pl-card")) return this.open(t);
      const step = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] }[e.key];
      if (!e.altKey || !step || !t.matches(".pl-card[data-card]")) return;
      e.preventDefault();
      const col = Number(t.closest<HTMLElement>("[data-col]")!.dataset["col"]), card = Number(t.dataset["card"]);
      const cols = this.el.querySelectorAll("[data-cards]").length;
      const toCol = col + step[0]!;
      if (toCol < 0 || toCol >= cols) return;
      const size = this.el.querySelectorAll(`[data-cards="${toCol}"] > .pl-card[data-card]`).length;
      // (the place before the move, as planner.moveCard takes it: one down is two places on, under its own)
      const toCard = step[1] === 1 ? card + 2 : step[1] === -1 ? card - 1 : Math.min(card, size);
      if (toCard < 0 || (step[1] === 1 && card + 1 >= size)) return;
      const at = step[1] ? (step[1] === 1 ? card + 1 : card - 1) : Math.min(card, size);
      void this.nextDrawing().then(() => this.el.querySelector<HTMLElement>(`[data-cards="${toCol}"] > [data-card="${at}"]`)?.focus());
      void this.run("planner.moveCard", { fromCol: col, fromCard: card, toCol, toCard });
    });
    this.wireDrag();
  }

  /**
   * Cards and columns moved by holding and dragging: what is held follows the pointer, and the others make room
   * where it would land (they slide aside), so what is seen is where it goes when it is let go. A card held over the bin under the kanban
   * is deleted (asked first); Escape puts it back. Near an edge the kanban, or a column's cards, scroll by themselves.
   */
  private wireDrag(): void {
    const el = this.el;
    type Held = { kind: "card" | "col"; item: HTMLElement; ghost: HTMLElement; dx: number; dy: number; col: number; card: number; x: number; y: number; bin: boolean; frame: number; toBoard: HTMLElement | null; moved: boolean; many: boolean };
    let press: { x: number; y: number; item: HTMLElement; kind: "card" | "col" } | null = null;
    let held: Held | null = null;
    let swallowClick = false;
    // (the others slide to their new places: each is drawn where it was, then let go to where it is now)
    const slide = (parent: Element, move: () => void): void => {
      const kids = [...parent.children] as HTMLElement[];
      const was = new Map(kids.map((k) => [k, k.getBoundingClientRect()]));
      move();
      for (const k of kids) {
        const a = was.get(k)!, b = k.getBoundingClientRect();
        if (k.classList.contains("is-placeholder") || (a.left === b.left && a.top === b.top)) continue;
        k.style.transition = "none";
        k.style.transform = `translate(${a.left - b.left}px, ${a.top - b.top}px)`;
        requestAnimationFrame(() => ((k.style.transition = ""), (k.style.transform = "")));
      }
    };
    const columns = (): HTMLElement[] => [...el.querySelectorAll<HTMLElement>(".pl-col[data-col]:not(.is-new)")];
    const place = (): void => {
      if (!held) return;
      const { item, x, y } = held;
      held.ghost.style.translate = `${x - held.dx}px ${y - held.dy}px`;
      const bin = el.querySelector<HTMLElement>("[data-card-trash]");
      const r = bin && !bin.hidden ? bin.getBoundingClientRect() : null;
      held.bin = !!r && x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;
      bin?.classList.toggle("is-drop", held.bin);
      if (held.bin) return;
      if (held.kind === "col") {
        const others = columns().filter((c) => c !== item);
        const before = others.find((c) => x < c.getBoundingClientRect().left + c.offsetWidth / 2) ?? el.querySelector<HTMLElement>(".pl-col.is-new");
        const grip = item.nextElementSibling?.classList.contains("col-grip") ? item.nextElementSibling : null;
        if (before && before !== item.nextElementSibling && before !== grip?.nextElementSibling) slide(item.parentElement!, () => (before.before(item), grip && item.after(grip)));
        return;
      }
      // (the column under the pointer, or the nearest one: between two columns a card still goes somewhere)
      const cols = columns();
      const col = cols.reduce<{ c: HTMLElement | null; d: number }>((best, c) => {
        const b = c.getBoundingClientRect();
        const d = x < b.left ? b.left - x : x > b.right ? x - b.right : 0;
        return d < best.d ? { c, d } : best;
      }, { c: null, d: Infinity }).c;
      const list = col?.querySelector<HTMLElement>("[data-cards]");
      if (!list) return;
      const cards = [...list.querySelectorAll<HTMLElement>(".pl-card[data-card]:not([hidden])")].filter((c) => c !== item);
      const before = cards.find((c) => y < c.getBoundingClientRect().top + c.offsetHeight / 2) ?? null;
      if (before ? item.nextElementSibling !== before || item.parentElement !== list : item.parentElement !== list || list.lastElementChild !== item)
        slide(list, () => (item.parentElement !== list && slide(item.parentElement!, () => list.append(item)), before ? before.before(item) : list.append(item)));
    };
    // (near an edge the kanban scrolls sideways, and the column's cards up and down, while something is held there)
    // (once a frame, whatever the mouse's rate: where the pointer is now is looked at, then the edges scroll)
    const follow = (): void => {
      if (!held) return;
      // (over another kanban in the sidebar: let go there, it moves to that kanban. Looked at on every frame, the pointer still or not: the
      // sidebar drawn again under it can put another kanban there, and takes the mark off)
      const over = document.elementFromPoint(held.x, held.y)?.closest<HTMLElement>("[data-board-pick]") ?? null;
      const toBoard = over && over.dataset["boardPick"] !== this.hash ? over : null;
      if (toBoard !== held.toBoard) held.toBoard?.classList.remove("is-drop");
      toBoard?.classList.add("is-drop");
      held.toBoard = toBoard;
      if (held.moved) (held.moved = false), place();
    };
    const scroll = (): void => {
      if (!held) return;
      follow();
      const board = el.querySelector<HTMLElement>(".pl-board");
      const edge = 48, speed = 14;
      const by = (at: number, lo: number, hi: number): number => (at < lo + edge ? -speed * (1 - (at - lo) / edge) : at > hi - edge ? speed * (1 - (hi - at) / edge) : 0);
      if (board) {
        const b = board.getBoundingClientRect();
        const dx = by(held.x, b.left, b.right);
        if (dx) (board.scrollLeft += dx), place();
      }
      const list = held.kind === "card" ? (held.item.parentElement as HTMLElement | null) : null;
      if (list) {
        const b = list.getBoundingClientRect();
        const dy = held.x >= b.left && held.x <= b.right ? by(held.y, b.top, b.bottom) : 0;
        if (dy) (list.scrollTop += dy), place();
      }
      held.frame = requestAnimationFrame(scroll);
    };
    const start = (e: PointerEvent): void => {
      const p = press!;
      const r = p.item.getBoundingClientRect();
      const ghost = p.item.cloneNode(true) as HTMLElement;
      ghost.classList.add("pl-ghost");
      ghost.removeAttribute("data-card");
      ghost.removeAttribute("data-col");
      Object.assign(ghost.style, { left: "0px", top: "0px", width: `${r.width}px`, height: `${r.height}px` });
      // (one of several selected: they all go where it goes)
      const many = p.kind === "card" && this.picked.size > 1 && this.picked.has(this.keyOf(p.item));
      if (many) ghost.insertAdjacentHTML("beforeend", `<span class="pl-ghost-count">${plural(this.picked.size, "card")}</span>`);
      document.body.append(ghost);
      const col = Number(p.item.closest<HTMLElement>("[data-col]")!.dataset["col"]);
      held = { kind: p.kind, item: p.item, ghost, dx: p.x - r.left, dy: p.y - r.top, col, card: Number(p.item.dataset["card"] ?? -1), x: e.clientX, y: e.clientY, bin: false, frame: 0, toBoard: null, moved: false, many };
      p.item.classList.add("is-placeholder");
      el.classList.add("is-holding");
      this.dragging = true;
      const bin = el.querySelector<HTMLElement>("[data-card-trash]");
      if (bin && p.kind === "card") bin.hidden = false;
      place();
      held.frame = requestAnimationFrame(scroll);
    };
    const finish = (keep: boolean): void => {
      if (keep) follow(); // (the last move, if its frame has not come yet)
      const h = held;
      held = press = null;
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("keydown", onKey, true);
      if (!h) return;
      cancelAnimationFrame(h.frame);
      h.ghost.remove();
      h.item.classList.remove("is-placeholder");
      el.classList.remove("is-holding");
      const bin = el.querySelector<HTMLElement>("[data-card-trash]");
      if (bin) (bin.hidden = true), bin.classList.remove("is-drop");
      this.dragging = false;
      this.stale = false;
      swallowClick = true;
      setTimeout(() => (swallowClick = false));
      const back = (): void => void this.render(); // (where the file has it)
      h.toBoard?.classList.remove("is-drop");
      if (!keep) return back();
      const several = h.many ? this.pickedCards() : [];
      if (several.length && h.bin) return back(), this.changeCards("remove", el);
      if (several.length) this.picked.clear();
      if (several.length && h.toBoard) return back(), void this.run("planner.moveToBoard", { to: h.toBoard.dataset["boardPick"], col: h.col, cards: several });
      if (h.toBoard) {
        back();
        return void this.run("planner.moveToBoard", { to: h.toBoard.dataset["boardPick"], col: h.col, ...(h.kind === "card" ? { card: h.card } : {}) });
      }
      if (h.kind === "col") {
        const to = columns().indexOf(h.item);
        return to === h.col || to < 0 ? undefined : void this.run("planner.moveColumn", { col: h.col, to });
      }
      if (h.bin) {
        const was = h.item.querySelector(".pl-card-text")?.textContent ?? "";
        back();
        void confirmDialog({ title: "Delete this card?", lines: [was ? `“${was}” is taken off the kanban.` : "It is taken off the kanban."], confirmLabel: "Delete", danger: true }).then((yes) => yes && void this.run("planner.removeCard", { col: h.col, card: h.card }));
        return;
      }
      const list = h.item.closest<HTMLElement>("[data-cards]");
      if (!list) return back();
      const toCol = Number(list.dataset["cards"]);
      const k = [...list.querySelectorAll<HTMLElement>(".pl-card[data-card]")].indexOf(h.item);
      // (the place in the column before the move, as planner.moveCard takes it: under its own place, one more)
      const toCard = toCol === h.col && k >= h.card ? k + 1 : k;
      if (several.length) return void this.run("planner.changeCards", { action: "move", cards: several, toCol, toCard });
      if (toCol === h.col && (toCard === h.card || toCard === h.card + 1)) return;
      void this.run("planner.moveCard", { fromCol: h.col, fromCard: h.card, toCol, toCard });
    };
    const onMove = (e: PointerEvent): void => {
      if (!press) return;
      if (!held) {
        if (Math.hypot(e.clientX - press.x, e.clientY - press.y) < 5) return;
        start(e);
      }
      held!.x = e.clientX;
      held!.y = e.clientY;
      held!.moved = true; // (placed on the next frame)
    };
    const onKey = (e: KeyboardEvent): void => {
      if (e.key !== "Escape" || !held) return;
      e.preventDefault();
      e.stopPropagation();
      finish(false);
    };
    // view-state: (a hold on a card or a column's head: a drag starts once the pointer moves; buttons, fields and links keep their own presses)
    el.addEventListener("pointerdown", (e) => {
      const t = elementOf(e.target);
      if (e.button !== 0 || selects(e) || this.editing || !t || t.closest("input, textarea, a, .col-grip, .layer-btn, .pl-add-card, .is-new")) return;
      const card = t.closest<HTMLElement>(".pl-card[data-card]");
      const col = card ? null : t.closest(".pl-col-head")?.closest<HTMLElement>(".pl-col[data-col]");
      const item = card ?? col;
      if (!item) return;
      press = { x: e.clientX, y: e.clientY, item, kind: card ? "card" : "col" };
      // view-state: (the held card or column follows the pointer)
      window.addEventListener("pointermove", onMove);
      // view-state: (Escape puts what is held back)
      window.addEventListener("keydown", onKey, true);
      // commands: (planner.moveCard, planner.moveColumn, planner.removeCard: what was held, let go where it shows)
      window.addEventListener("pointerup", () => finish(true), { once: true });
      // view-state: (the drag stopped by the system: what was held goes back)
      window.addEventListener("pointercancel", () => finish(false), { once: true });
    });
    // view-state: (the click that ends a drag opens nothing)
    el.addEventListener("click", (e) => {
      if (swallowClick) (e.stopPropagation(), e.preventDefault(), (swallowClick = false));
    }, true);
    // view-state: (no text is selected and no picture dragged by the browser while a card is held)
    el.addEventListener("dragstart", (e) => {
      if (elementOf(e.target)?.closest(".pl-card, .pl-col-head")) e.preventDefault();
    });
  }

  /** The card opened: its title, content, tags and colour; Delete. */
  private open(li: HTMLElement): void {
    void cardDialog(this.store, this.hash, Number(li.closest<HTMLElement>("[data-col]")?.dataset["col"]), Number(li.dataset["card"]));
  }

  /**
   * Words written in place (a column's name, a card's title, a new card): `at` gives way to a box with
   * `value`; Enter keeps what is written (`done(v, true)`), leaving the box or Escape keeps it too (`done(v, false)`),
   * kanban does, but for a new card (`cancel`), which Escape leaves (`done(null, false)`). Nothing is drawn again under it until done.
   */
  private writeIn(at: HTMLElement, value: string, label: string, command: string, done: (v: string | null, enter: boolean) => void, cancel = false): void {
    const input = document.createElement("input");
    input.type = "text";
    input.className = "pl-edit-in";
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
    // commands: (Enter keeps the words, and so does Escape, but for a new card: the caller runs its command)
    input.addEventListener("keydown", (e) => {
      if (e.key === "Enter") (e.preventDefault(), e.stopPropagation(), end(input.value.trim(), true));
      else if (e.key === "Escape") (e.preventDefault(), e.stopPropagation(), end(cancel ? null : input.value.trim(), false));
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
      const { title: now, tags, task } = cardParts(c.text);
      const last = !li.nextElementSibling;
      this.writeIn(title, now, "The card's title", "planner.editCard", (v, enter) => {
        const next = enter && last ? this.nextDrawing() : null;
        if (v && v !== now) void this.run("planner.editCard", { col, card, was: c.text, text: cardText(task, v, tags) });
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
    }, true);
    if (!top) li.scrollIntoView({ block: "nearest" });
  }

  /** The next drawing of the kanban (after a change shown). */
  private nextDrawing(): Promise<void> {
    return new Promise((done) => this.drawn.push(done));
  }

  private boardsBeside(): Row[] {
    return this.store.rows.filter((r) => r.kind === "board" && r.hash !== this.hash).sort((a, b) => this.store.titleOf(a).localeCompare(this.store.titleOf(b)));
  }
  /** The other kanbans, as rows of a "Move to kanban" group: each runs planner.moveToBoard (a card's, or the whole column's). */
  otherBoards(col: number, card?: { card: number; was: string }): MenuItem[] {
    return this.boardsBeside().map((r) => ({ label: this.store.titleOf(r), icon: ICONS.columns3, hint: "Its column of that name, else its first", command: "planner.moveToBoard", run: () => void this.run("planner.moveToBoard", { to: r.hash, col, ...(card ?? {}) }) }));
  }

  private columnMenu(anchor: HTMLElement, col: number, pt?: MouseEvent): void {
    void this.store.readText(this.hash).then((text) => {
      const b = text ? readBoard(text) : null;
      const c = b?.columns[col];
      if (!b || !c) return;
      menuAt(anchor, pt, [
        { label: "Rename", icon: ICONS.textCursorInput, hint: "Give the column another name", command: "planner.renameColumn", run: () => { const btn = this.el.querySelector<HTMLElement>(`[data-col="${col}"] [data-col-rename]`); if (btn) this.rename(btn, col); } },
        { label: "Move left", icon: ICONS.arrowLeft, hint: "One place to the left", disabled: col === 0, command: "planner.moveColumn", run: () => void this.run("planner.moveColumn", { col, to: col - 1 }) },
        { label: "Move right", icon: ICONS.arrowRight, hint: "One place to the right", disabled: col === b.columns.length - 1, command: "planner.moveColumn", run: () => void this.run("planner.moveColumn", { col, to: col + 1 }) },
        ...(c.cards.length ? [{ label: "Select cards", icon: ICONS.listChecks, hint: "All of this column's, to change together", command: "planner.changeCards", run: () => this.pickAll(col) }] : []),
        ...(this.otherBoards(col).length ? [{ label: "Move to kanban", icon: ICONS.columns3, hint: "The column and its cards", command: "planner.moveToBoard", sub: this.otherBoards(col), run: () => undefined }] : []),
        { label: "Delete", icon: ICONS.trash2, hint: c.cards.length ? `With its ${plural(c.cards.length, "card")}` : "The empty column", danger: true, sep: true, command: "planner.removeColumn", run: () => void (async () => { if (c.cards.length && !(await confirmDialog({ title: `Delete “${c.title}”?`, lines: [`Its ${plural(c.cards.length, "card")} go with it.`], confirmLabel: "Delete", danger: true }))) return; void this.run("planner.removeColumn", { col }); })() },
      ], "Column");
    });
  }
}


const cardKey = (col: number, card: number, text: string): string => `${col}\n${card}\n${text}`;
/** The card a Ctrl or Shift press on `t` selects (its title and content too, not its buttons, links or fields). */
const pickable = (t: EventTarget | null): HTMLElement | null => {
  const at = elementOf(t);
  return at && !at.closest("a, button, input, textarea") ? at.closest<HTMLElement>(".pl-card[data-card]") : null;
};
/** The element an event is on: in Firefox a drag's target can be the words' text node inside it. */
export const elementOf = (t: EventTarget | null): HTMLElement | null => (t instanceof Element ? (t as HTMLElement) : t instanceof Node ? t.parentElement : null);
