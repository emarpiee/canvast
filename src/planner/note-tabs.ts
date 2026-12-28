import { esc } from "../ui/format";
import { menuAt } from "../ui/context-menu";
import { ICONS } from "../ui/icons";
import { colGripHtml, wireColGrip } from "../ui/col-grip";
import { viewKindOf, type OpenView, type ViewPlace } from "../ui/file-views";
import { LIBRARY_DRAG } from "../ui/assets-view";
import { BoardView } from "./board-ui";
import { pressCommand } from "../commands/registry";
import type { PlannerStore } from "./store";

/**
 * The notes open in the Notes view, as a notes app lays them out: groups of tabs, side by side or one above the other, split again as
 * far as wanted. One tab of one group is the focused one: the properties beside the view, the status bar and the list's marks follow
 * it. A click in the list opens a note in the focused tab (or goes to it, open already), Ctrl+click in a new tab, Ctrl+Alt+click split
 * to the right; a new note opens in a new tab. A tab is dragged onto another group's tabs (moved there) or onto the edge of a note
 * (split there); a note of the list too. The layout is kept (Settings: planner.tabs, this device); a tab not on show opens its note
 * only when it is shown.
 */

export type OpenWhere = "here" | "tab" | "right" | "down";
interface Tab {
  id: number;
  name: string;
  /** A kanban shown as its text. */
  asText: boolean;
  /** Pinned: it keeps its note (a note opened from the list or a link goes to a new tab), it is not closed by accident, it stands first. */
  pinned: boolean;
  el: HTMLElement;
  view: OpenView | null;
  board: BoardView | null;
  opened: boolean;
  /** Its words get the focus once it is open (a new note). */
  write?: boolean;
}
interface Group {
  kind: "group";
  id: number;
  tabs: Tab[];
  active: number;
}
interface Split {
  kind: "split";
  /** "row": side by side; "column": one above the other. */
  dir: "row" | "column";
  kids: Pane[];
  /** Each part's size but the last's, in pixels (null: an equal share). */
  sizes: Array<number | null>;
}
type Pane = Group | Split;
type Saved = { g: Array<{ n: string; t?: 1; p?: 1 }>; a: number } | { d: "row" | "column"; k: Saved[]; s: Array<number | null> };

export interface TabsHost {
  store: PlannerStore;
  /** Where a note's view is shown (its links, its closing): each tab's own is made from it. */
  place: ViewPlace;
  /** The focused tab or the notes open changed: the list's marks, the properties, the status bar. */
  changed(): void;
  say(text: string): void;
  /** The layout, to keep. */
  save(json: string): void;
  /** The Library, showing this note. */
  inLibrary(hash: string): void;
  /** Whether the properties are shown (the button on each group's bar). */
  detailsOn(): boolean;
}

const TAB_TYPE = "application/x-canvast-note-tab";

export class NoteTabs {
  private root: Pane;
  private focus: Group;
  private next = 1;
  private readonly groupEls = new Map<number, HTMLElement>();

  constructor(private readonly el: HTMLElement, private readonly host: TabsHost, saved: string) {
    this.root = this.focus = this.group();
    try {
      if (saved) this.root = this.load(JSON.parse(saved) as Saved);
    } catch {
      this.root = this.group();
    }
    this.focus = this.groups()[0]!;
    this.wire();
    this.draw();
  }

  /** The focused tab: its note's name, and whether a kanban shows as its text. */
  active(): { name: string; asText: boolean; view: OpenView | null } | null {
    const t = this.focus.tabs[this.focus.active];
    return t ? { name: t.name, asText: t.asText, view: t.view } : null;
  }
  /** The notes open in a tab. */
  names(): Set<string> {
    return new Set(this.groups().flatMap((g) => g.tabs.map((t) => t.name)));
  }
  /**
   * A note opened (see the class); a note open already in a tab with the same look is gone to instead. `write`: the caret goes to the end
   * of its words once it is open, ready to type in (a new note).
   */
  async open(hash: string, where: OpenWhere = "here", asText = false, into: Group = this.focus, write = false): Promise<void> {
    const r = this.host.store.row(hash);
    if (!r || r.kind === "calendar") return;
    const there = this.find((t) => t.name === r.name && t.asText === asText);
    if (there && (where === "here" || where === "tab")) return this.show(there.g, there.g.tabs.indexOf(there.t));
    if (there) {
      await this.close(there.t); // (moved to where it was asked for: one editor of a file)
      if (this.find((t) => t === there.t)) return; // (it could not be left: what was not saved stayed)
      if (!this.groups().includes(into)) into = this.focus; // (its group held only it, and is gone)
    }
    const tab = this.tab(r.name, asText);
    tab.write = write;
    if (where === "here" && into.tabs[into.active]?.pinned) where = "tab"; // (a pinned tab keeps its note)
    if (where === "here" && into.tabs[into.active]) {
      const was = into.tabs[into.active]!;
      if (!(await this.shut(was))) return;
      into.tabs[into.active] = tab;
    } else if (where === "right" || where === "down") {
      const g = this.group([tab]);
      this.splitBeside(into, g, where === "right" ? "row" : "column", true);
      into = g;
    } else {
      into.tabs.splice(into.active + 1, 0, tab);
      into.active = into.tabs.indexOf(tab);
    }
    this.focus = into;
    into.active = into.tabs.indexOf(tab);
    this.prune(); // (an empty group split, say)
    this.draw();
    this.saveNow();
  }
  /** The focused tab closed (what is not saved is asked about first); a pinned one stays, and says so. */
  closeActive(): Promise<void> {
    const t = this.focus.tabs[this.focus.active];
    if (t?.pinned) return Promise.resolve(this.host.say("This tab is pinned: unpin it to close it."));
    return t ? this.close(t) : Promise.resolve();
  }
  /** The focused group's next tab shown (`by` −1: the one before), round from the last to the first. */
  step(by: 1 | -1): void {
    const g = this.focus, n = g.tabs.length;
    if (n > 1) this.show(g, (g.active + by + n) % n);
  }
  /** A note's tab pinned or unpinned (the focused group's, else the first that holds it); a pinned tab goes before the others. Whether one was found. */
  pin(name: string, on: boolean): boolean {
    const at = this.focus.tabs.find((t) => t.name === name) ? { g: this.focus, t: this.focus.tabs.find((t) => t.name === name)! } : this.find((t) => t.name === name);
    if (!at) return false;
    const { g, t } = at;
    t.pinned = on;
    const active = g.tabs[g.active];
    g.tabs.splice(g.tabs.indexOf(t), 1);
    const last = g.tabs.filter((x) => x.pinned).length;
    g.tabs.splice(last, 0, t); // (pinned: after the pinned ones; unpinned: first of the others)
    g.active = g.tabs.indexOf(active!);
    this.draw();
    this.saveNow();
    return true;
  }
  /** Every tab of this note closed (it is gone from the library). */
  async closeNamed(name: string): Promise<void> {
    for (const t of this.groups().flatMap((g) => g.tabs.filter((x) => x.name === name))) await this.close(t);
  }
  /** Whether a tab of this note holds words not saved. */
  dirty(name: string): boolean {
    return !!this.find((t) => t.name === name && !!t.view?.dirty);
  }
  /** The focused kanban shown as its text, or as a kanban again. */
  async toggleText(): Promise<void> {
    const t = this.focus.tabs[this.focus.active];
    if (!t || !(await this.shut(t))) return;
    t.asText = !t.asText;
    t.opened = false;
    this.draw();
    this.saveNow();
  }
  /** The notes read again: the tabs' titles follow their notes', and a tab shown before the notes were read opens its note now. */
  refresh(): void {
    for (const g of this.groups())
      g.tabs.forEach((t, i) => {
        const at = this.host.store.named(t.name), title = at ? this.host.store.label(at) : t.name;
        const el = this.el.querySelector(`[data-note-tab="${t.id}"] .pl-ntab-title`);
        if (el && el.textContent !== title) el.textContent = title;
        if (i === g.active && !t.opened) void this.mount(t);
      });
  }

  // ---- the layout --------------------------------------------------------------------------------------------------------------
  private group(tabs: Tab[] = []): Group {
    return { kind: "group", id: this.next++, tabs, active: 0 };
  }
  private tab(name: string, asText = false): Tab {
    const el = document.createElement("div");
    el.className = "pl-tab-page";
    return { id: this.next++, name, asText, pinned: false, el, view: null, board: null, opened: false };
  }
  private groups(n: Pane = this.root): Group[] {
    return n.kind === "group" ? [n] : n.kids.flatMap((k) => this.groups(k));
  }
  private find(fn: (t: Tab) => boolean): { g: Group; t: Tab } | null {
    for (const g of this.groups()) for (const t of g.tabs) if (fn(t)) return { g, t };
    return null;
  }
  private parentOf(n: Pane, at: Pane = this.root): Split | null {
    if (at.kind === "group") return null;
    if (at.kids.includes(n)) return at;
    for (const k of at.kids) {
      const p = this.parentOf(n, k);
      if (p) return p;
    }
    return null;
  }
  /** `g` put beside `at` (after it, or before), splitting `at`'s place in `dir`. */
  private splitBeside(at: Group, g: Group, dir: "row" | "column", after: boolean): void {
    const p = this.parentOf(at);
    if (p && p.dir === dir) {
      const i = p.kids.indexOf(at) + (after ? 1 : 0);
      p.kids.splice(i, 0, g);
      p.sizes = p.kids.slice(0, -1).map(() => null);
      return;
    }
    const s: Split = { kind: "split", dir, kids: after ? [at, g] : [g, at], sizes: [null] };
    if (!p) this.root = s;
    else p.kids[p.kids.indexOf(at)] = s;
  }
  /** A group with no tab left taken out, a split of one part made that part. */
  private prune(): void {
    const tidy = (n: Pane): Pane | null => {
      if (n.kind === "group") return n.tabs.length ? n : null;
      const kids = n.kids.map(tidy).filter((k): k is Pane => !!k);
      if (!kids.length) return null;
      if (kids.length === 1) return kids[0]!;
      const merged: Pane[] = kids.flatMap((k) => (k.kind === "split" && k.dir === n.dir ? k.kids : [k]));
      const sizes = merged.length === n.kids.length ? n.sizes : merged.slice(0, -1).map(() => null);
      return { ...n, kids: merged, sizes };
    };
    this.root = tidy(this.root) ?? this.group();
    if (!this.groups().includes(this.focus)) this.focus = this.groups()[0]!;
  }

  // ---- tabs --------------------------------------------------------------------------------------------------------------------
  /** A tab's view closed, after asking about what is not saved: whether it was. */
  private async shut(t: Tab): Promise<boolean> {
    if (t.view && !(await t.view.leave())) return false;
    t.view?.close(true);
    t.board?.destroy();
    t.view = null;
    t.board = null;
    t.opened = false;
    t.el.replaceChildren();
    return true;
  }
  private async close(t: Tab): Promise<void> {
    const at = this.find((x) => x === t);
    if (!at) return;
    if (!(await this.shut(t))) return;
    t.el.remove();
    at.g.tabs.splice(at.g.tabs.indexOf(t), 1);
    at.g.active = Math.max(0, Math.min(at.g.active, at.g.tabs.length - 1));
    this.prune();
    this.draw();
    this.saveNow();
  }
  private show(g: Group, i: number): void {
    g.active = i;
    this.focus = g;
    this.draw();
    this.saveNow();
  }
  /** A tab's note opened in it, when it is first shown. */
  private async mount(t: Tab): Promise<void> {
    const { store } = this.host;
    if (t.opened || !store.ready) return; // (the notes not read yet: opened by refresh, once they are)
    t.opened = true;
    const r = store.named(t.name);
    if (!r) {
      t.el.innerHTML = `<p class="pl-muted pl-tab-gone">“${esc(t.name)}” is not in the library any more.</p>`;
      return;
    }
    if (r.kind === "board" && !t.asText) {
      t.board = new BoardView(t.el, store, r.hash);
      if (this.focus.tabs[this.focus.active] === t) this.host.changed();
      return;
    }
    const rec = await store.deps.assets.record(r.hash).catch(() => undefined);
    const k = rec ? await viewKindOf({ hash: r.hash, name: r.name, blob: rec.blob }) : null;
    if (!rec || !k || !t.opened) return;
    try {
      t.view = await k.open(t.el, { hash: r.hash, name: r.name, blob: rec.blob }, store.deps, {
        ...this.host.place,
        // (its own page, never its group: a group is made again at each change of the layout, and a note keeps the place it was given
        // for its keys, Save, Undo, Find, and its own tools; hidden while another tab shows, so its keys rest then)
        root: () => t.el,
        show: (hash) => this.host.place.show(hash),
        close: () => void this.close(t),
        // (a new version, or a new name: a rename on save, say; the tab follows its note by its name)
        moved: (_from, to) => void store.deps.assets.record(to).then((rec) => {
          if (!rec || rec.name === t.name) return;
          t.name = rec.name;
          this.draw();
          this.saveNow();
        }),
      });
      if (this.focus.tabs[this.focus.active] === t) this.host.changed(); // (its properties' place is there now)
      if (t.write) {
        t.write = false;
        t.view.readyToType?.(); // (a new note: ready to type in)
      }
    } catch (err) {
      this.host.say(`This note could not be opened (“${r.name}”): ${(err as Error).message}.`);
    }
  }

  // ---- drawing -----------------------------------------------------------------------------------------------------------------
  private draw(): void {
    // (each tab's page is kept, moved into its group's new body: an editor keeps its words, its place and its undo)
    this.groupEls.clear();
    this.el.replaceChildren(this.nodeEl(this.root));
    const empty = this.groups().every((g) => !g.tabs.length);
    this.el.classList.toggle("is-empty", empty);
    for (const g of this.groups()) {
      const gel = this.groupEls.get(g.id)!;
      const body = gel.querySelector<HTMLElement>(".pl-editor-body")!;
      g.tabs.forEach((t, i) => {
        t.el.hidden = i !== g.active;
        body.append(t.el);
        if (i === g.active) void this.mount(t);
      });
    }
    this.host.changed();
  }
  private nodeEl(n: Pane): HTMLElement {
    if (n.kind === "group") return this.groupEl(n);
    const el = document.createElement("div");
    el.className = "pl-split";
    el.dataset["dir"] = n.dir;
    el.style.setProperty("--n", String(n.kids.length));
    n.kids.forEach((k, i) => {
      const kel = this.nodeEl(k);
      if (i < n.kids.length - 1) kel.classList.add("is-sized");
      el.append(kel);
      if (i < n.kids.length - 1) {
        const wrap = document.createElement("template");
        wrap.innerHTML = colGripHtml("Resize the notes", "", n.dir === "row" ? "x" : "y");
        const grip = wrap.content.firstElementChild as HTMLElement;
        el.append(grip);
        wireColGrip(grip, { column: kel, side: "right", axis: n.dir === "row" ? "x" : "y", min: 160, max: 0.85, width: n.sizes[i] ?? null, set: (w) => ((n.sizes[i] = w), this.saveNow()) });
      }
    });
    return el;
  }
  private groupEl(g: Group): HTMLElement {
    const el = document.createElement("section");
    el.className = `pl-editor pl-group${g === this.focus ? " is-active" : ""}`;
    el.dataset["group"] = String(g.id);
    const { store } = this.host;
    const t = g.tabs[g.active];
    const r = t ? store.named(t.name) : undefined;
    const on = this.host.detailsOn();
    el.innerHTML = `<div class="pl-editor-head pl-tabbar"${g.tabs.length ? "" : " hidden"}><div class="pl-tablist" role="tablist" aria-label="Notes open">${g.tabs
      .map((x, i) => {
        const at = store.named(x.name), title = at ? store.label(at) : x.name;
        const end = x.pinned
          ? `<button type="button" class="layer-btn pl-ntab-close is-pin" data-tab-pin data-command="planner.pinTab" aria-label="Unpin ${esc(title)}" title="Pinned: unpin">${ICONS.pin}</button>`
          : `<button type="button" class="layer-btn pl-ntab-close" data-tab-close data-view-state aria-label="Close ${esc(title)}" title="Close">${ICONS.x}</button>`;
        return `<div class="pl-ntab${i === g.active ? " is-on" : ""}${x.pinned ? " is-pinned" : ""}" role="tab" tabindex="0" draggable="true" data-note-tab="${x.id}" data-view-state aria-selected="${i === g.active}" title="${esc(x.name)}${x.pinned ? " (pinned)" : ""}"><span class="pl-ntab-title">${esc(title)}</span>${end}</div>`;
      })
      .join("")}</div><div class="pl-tabbar-actions">${r?.kind === "board" ? `<button type="button" class="layer-btn" data-as-text data-view-state aria-pressed="${!!t?.asText}" aria-label="${t?.asText ? "Show it as a kanban" : "Edit its text"}" title="${t?.asText ? "Show it as a kanban" : "Edit its text"}">${t?.asText ? ICONS.columns3 : ICONS.fileText}</button>` : ""}<button type="button" class="layer-btn" data-details-toggle data-view-state aria-pressed="${on}" aria-label="Properties" title="${on ? "Hide" : "Show"} the focused note's properties">${ICONS.panelRight}</button><button type="button" class="layer-btn" data-tabs-more aria-haspopup="menu" data-command="library.place" aria-label="More" title="Split, place on the canvas, show in the Library">${ICONS.ellipsis}</button><button type="button" class="layer-btn" data-close-note data-view-state aria-label="Close" title="Close the tab">${ICONS.x}</button></div></div><div class="pl-editor-body viewer-note"></div>`;
    this.groupEls.set(g.id, el);
    return el;
  }
  private groupOf(el: Element | null): Group | null {
    const id = Number(el?.closest<HTMLElement>("[data-group]")?.dataset["group"]);
    return this.groups().find((g) => g.id === id) ?? null;
  }

  // ---- keeping it --------------------------------------------------------------------------------------------------------------
  private saveNow(): void {
    const out = (n: Pane): Saved => (n.kind === "group" ? { g: n.tabs.map((t) => ({ n: t.name, ...(t.asText ? { t: 1 as const } : {}), ...(t.pinned ? { p: 1 as const } : {}) })), a: n.active } : { d: n.dir, k: n.kids.map(out), s: n.sizes });
    this.host.save(JSON.stringify(out(this.root)));
  }
  private load(s: Saved): Pane {
    if ("g" in s) {
      const g = this.group(s.g.filter((t) => typeof t.n === "string").map((t) => Object.assign(this.tab(t.n, t.t === 1), { pinned: t.p === 1 })));
      g.active = Math.max(0, Math.min(Number(s.a) || 0, g.tabs.length - 1));
      return g;
    }
    const kids = (Array.isArray(s.k) ? s.k : []).map((k) => this.load(k));
    if (kids.length < 2) return kids[0] ?? this.group();
    return { kind: "split", dir: s.d === "column" ? "column" : "row", kids, sizes: kids.slice(0, -1).map((_, i) => (typeof s.s?.[i] === "number" ? s.s[i]! : null)) };
  }

  // ---- input -------------------------------------------------------------------------------------------------------------------
  private wire(): void {
    const el = this.el;
    // view-state: (the group pressed in is the focused one: the properties and the status bar follow it)
    el.addEventListener("pointerdown", (e) => {
      const g = this.groupOf(e.target as Element);
      if (g && g !== this.focus) {
        this.focus = g;
        for (const x of el.querySelectorAll(".pl-group")) x.classList.toggle("is-active", x === el.querySelector(`[data-group="${g.id}"]`));
        this.host.changed();
      }
    }, true);
    // view-state: (which tab shows; a tab's ✕; the bar's menu runs library.place or go.library)
    el.addEventListener("click", (e) => {
      const t = e.target as HTMLElement;
      const g = this.groupOf(t);
      if (!g) return;
      const tabEl = t.closest<HTMLElement>("[data-note-tab]");
      const tab = tabEl ? g.tabs.find((x) => x.id === Number(tabEl.dataset["noteTab"])) : undefined;
      if (tab && t.closest("[data-tab-close]")) return void this.close(tab);
      if (tab && t.closest("[data-tab-pin]")) return void pressCommand("planner.pinTab", { name: tab.name, on: false });
      if (tab) return this.show(g, g.tabs.indexOf(tab));
      if (t.closest("[data-close-note]")) return void this.closeActive();
      if (t.closest("[data-as-text]")) return void this.toggleText();
      const more = t.closest<HTMLElement>("[data-tabs-more]");
      if (more) return this.menu(more, g, g.tabs[g.active]);
    });
    // view-state: (a middle click closes a tab, as in a browser)
    el.addEventListener("auxclick", (e) => {
      const tabEl = (e.target as HTMLElement).closest<HTMLElement>("[data-note-tab]");
      const g = this.groupOf(tabEl);
      const tab = g?.tabs.find((x) => x.id === Number(tabEl?.dataset["noteTab"]));
      if (e.button === 1 && tab && !tab.pinned) (e.preventDefault(), void this.close(tab)); // (a pinned tab is not closed by a stray click)
    });
    // view-state: (a tab's menu: split it, close the others)
    el.addEventListener("contextmenu", (e) => {
      const tabEl = (e.target as HTMLElement).closest<HTMLElement>("[data-note-tab]");
      const g = this.groupOf(tabEl);
      const tab = g?.tabs.find((x) => x.id === Number(tabEl?.dataset["noteTab"]));
      if (!g || !tab) return;
      e.preventDefault();
      this.menu(tabEl!, g, tab, e);
    });
    // view-state: (Enter or Space on a tab shows it)
    el.addEventListener("keydown", (e) => {
      const tabEl = (e.target as HTMLElement).closest<HTMLElement>("[data-note-tab]");
      if (!tabEl || (e.key !== "Enter" && e.key !== " ") || (e.target as HTMLElement).closest("button")) return;
      const g = this.groupOf(tabEl);
      const tab = g?.tabs.find((x) => x.id === Number(tabEl.dataset["noteTab"]));
      if (g && tab) (e.preventDefault(), this.show(g, g.tabs.indexOf(tab)));
    });
    // A tab dragged onto another group's tabs (moved there) or onto the edge of a note (split there); a note of the list too.
    // view-state: (what is dragged)
    el.addEventListener("dragstart", (e) => {
      const tabEl = (e.target as HTMLElement).closest?.<HTMLElement>("[data-note-tab]");
      if (!tabEl || !e.dataTransfer) return;
      e.dataTransfer.setData(TAB_TYPE, tabEl.dataset["noteTab"]!);
      e.dataTransfer.effectAllowed = "move";
      console.info("diag dragstart", tabEl.dataset["noteTab"]);
    });
    el.addEventListener("dragend", (e) => console.info("diag dragend", e.dataTransfer?.dropEffect));
    const zoneOf = (e: DragEvent): { g: Group; gel: HTMLElement; zone: "tabs" | "left" | "right" | "top" | "bottom" | "center" } | null => {
      const gel = (e.target as HTMLElement).closest?.<HTMLElement>("[data-group]");
      const g = this.groupOf(gel ?? null);
      if (!gel || !g) return null;
      if ((e.target as HTMLElement).closest(".pl-tabbar")) return { g, gel, zone: "tabs" };
      const r = gel.getBoundingClientRect();
      const x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height;
      const edge = Math.min(x, 1 - x, y, 1 - y);
      if (edge > 0.25) return { g, gel, zone: "center" };
      return { g, gel, zone: edge === x ? "left" : edge === 1 - x ? "right" : edge === y ? "top" : "bottom" };
    };
    const takes = (e: DragEvent): boolean => !!e.dataTransfer && (e.dataTransfer.types.includes(TAB_TYPE) || e.dataTransfer.types.includes(LIBRARY_DRAG));
    const unmark = (): void => {
      for (const x of el.querySelectorAll("[data-drop]")) delete (x as HTMLElement).dataset["drop"];
    };
    // view-state: (where a dragged tab or note would go)
    el.addEventListener("dragover", (e) => {
      if (!takes(e)) return;
      const z = zoneOf(e);
      unmark();
      if (!z) return;
      e.preventDefault();
      e.dataTransfer!.dropEffect = e.dataTransfer!.types.includes(TAB_TYPE) ? "move" : "copy";
      z.gel.dataset["drop"] = z.zone;
      console.info("diag dragover", z.zone, z.g.id, Math.round(z.gel.getBoundingClientRect().width), Math.round(e.clientX), Math.round(e.clientY));
    });
    // view-state: (the drag left)
    el.addEventListener("dragleave", (e) => {
      if (!el.contains(e.relatedTarget as Node | null)) unmark();
    });
    // view-state: (the tab moved, or the note opened, where it was dropped)
    el.addEventListener("drop", (e) => {
      unmark();
      if (!takes(e)) return;
      const z = zoneOf(e);
      console.info("diag drop", z?.zone, e.dataTransfer!.getData(TAB_TYPE));
      if (!z) return;
      e.preventDefault();
      const id = Number(e.dataTransfer!.getData(TAB_TYPE));
      if (id) return void this.moveTab(id, z.g, z.zone);
      const hashes = JSON.parse(e.dataTransfer!.getData(LIBRARY_DRAG) || "[]") as string[];
      const hash = hashes[0];
      if (!hash) return;
      void this.open(hash, z.zone === "left" || z.zone === "right" ? "right" : z.zone === "top" || z.zone === "bottom" ? "down" : "tab", false, z.g).then(() => {
        // (dropped on the left or top edge: the new group goes before)
        if (z.zone === "left" || z.zone === "top") this.swapWithBefore(this.focus);
      });
    });
  }
  private moveTab(id: number, to: Group, zone: "tabs" | "left" | "right" | "top" | "bottom" | "center"): void {
    const from = this.find((t) => t.id === id);
    if (!from) return;
    const { g, t } = from;
    if ((zone === "tabs" || zone === "center") && g === to) return;
    if (zone !== "tabs" && zone !== "center" && g === to && g.tabs.length < 2) return; // (its own edge, alone in it: nothing moves)
    g.tabs.splice(g.tabs.indexOf(t), 1);
    g.active = Math.max(0, Math.min(g.active, g.tabs.length - 1));
    if (zone === "tabs" || zone === "center") {
      to.tabs.push(t);
      to.active = to.tabs.length - 1;
      this.focus = to;
    } else {
      const ng = this.group([t]);
      this.splitBeside(to, ng, zone === "left" || zone === "right" ? "row" : "column", zone === "right" || zone === "bottom");
      this.focus = ng;
    }
    this.prune();
    this.draw();
    this.saveNow();
  }
  /** The group just split off put before the one it came from (a drop on a left or top edge). */
  private swapWithBefore(g: Group): void {
    const p = this.parentOf(g);
    if (!p) return;
    const i = p.kids.indexOf(g);
    if (i < 1) return;
    [p.kids[i - 1], p.kids[i]] = [p.kids[i]!, p.kids[i - 1]!];
    this.draw();
    this.saveNow();
  }
  /** A tab's menu (its right click, the bar's ⋯): split it right or down (as a dragged tab), place it on the canvas, show it in the Library. */
  private menu(anchor: HTMLElement, g: Group, t: Tab | undefined, pt?: MouseEvent): void {
    const r = t ? this.host.store.named(t.name) : undefined;
    const alone = g.tabs.length < 2 ? "Open another note in this group first (Ctrl+click in the list)" : "";
    const split = (where: "right" | "down"): void => {
      this.focus = g;
      if (r) pressCommand("go.notes", { open: r.hash, where });
    };
    menuAt(anchor, pt, [
      { label: "Split right", icon: ICONS.columns2, hint: alone || "This tab beside the others", disabled: !r || !!alone, command: "go.notes", run: () => split("right") },
      { label: "Split down", icon: ICONS.rows2, hint: alone || "This tab under the others", disabled: !r || !!alone, command: "go.notes", run: () => split("down") },
      { label: t?.pinned ? "Unpin tab" : "Pin tab", icon: t?.pinned ? ICONS.pinOff : ICONS.pin, hint: t?.pinned ? "It can be closed and replaced again" : "It keeps its note; new notes open beside", disabled: !t, sep: true, command: "planner.pinTab", run: () => t && pressCommand("planner.pinTab", { name: t.name, on: !t.pinned }) },
      { label: "Place on canvas", icon: ICONS.imageDown, hint: "The note, on the open canvas", disabled: !r, sep: true, command: "library.place", run: () => r && pressCommand("library.place", { hash: r.hash }) },
      { label: "Show in Library", icon: ICONS.library, hint: "Its card, in the Library", disabled: !r, command: "go.library", run: () => r && this.host.inLibrary(r.hash) },
    ], "Tab");
  }
}
