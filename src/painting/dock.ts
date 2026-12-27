/**
 * Where the Painting view's panels sit: in areas left, right, above and below the painting, each a column of rows (a row of columns above
 * and below), a row one group or several side by side; a group holds one or more panels as tabs. A tab dragged onto a group joins it;
 * dragged to the top or bottom of a group, it makes a new row there; to its left or right, it sits beside it in its row (as the
 * original's docks split); dragged to an edge of the view, it docks on that side; dropped anywhere else, it floats in a window of its own. A preview shows where it will
 * go while it is dragged. The splitters between groups and beside an area change their sizes. The layout can be saved as a
 * workspace and loaded again, and is kept between sessions (as text, by the view, through a command). On a small screen every shown
 * panel is a tab of one sheet under the painting.
 */
export type Area = "left" | "right" | "top" | "bottom";
export const AREAS: readonly Area[] = ["left", "right", "top", "bottom"];
/** The areas above and below the painting lay their rows across: a row there is a column. */
const across = (a: Area): boolean => a === "top" || a === "bottom";

export interface DockPanel {
  id: string;
  title: string;
  /**
   * No title bar: a thin strip in its place that only moves it (the toolbox). Otherwise it is a panel as the others: docked anywhere, a tab
   * of a group, floated, sized, hidden. On a small screen it is left out of the sheet.
   */
  strip?: boolean;
  /** The smallest it can be shown at, px (200 by 90 when it does not say); `across`: docked below, laid across. */
  min?(across: boolean): { w: number; h: number };
  /** The width (the height below, `across`) an area holding only it takes at first, px. */
  fit?(across: boolean): number;
  el: HTMLElement;
  /** Its action bar: fixed under the content, the whole width of the panel (its important buttons); a panel may have none. */
  bar?: HTMLElement;
  /** Its own buttons in its title bar, before float and close (the panel's settings): kept, put back each time the title is drawn. */
  tools?: HTMLElement;
  /** Shown under its action bar, its own part of the panel (the Layers panel's checkpoints): kept, put back each time it is drawn. */
  extra?: HTMLElement;
}

interface Group {
  panels: string[];
  active: string;
  /** Its row's height in a side area (its width above and below), px; 0: shares what is left. Read from a row's first group. */
  size: number;
  /** In the row of the group before it, beside it (a split), not a row of its own. */
  beside?: true;
  /** Its width in its row (its height above and below), px; 0: shares what is left. */
  cross?: number;
}
interface FloatGroup extends Group {
  x: number;
  y: number;
  w: number;
  h: number;
  /** Where it was docked before it floated: its float button docks it there again. */
  home?: { area: Area; i: number };
}
export interface Layout {
  v: 1;
  areas: Record<Area, { size: number; groups: Group[] }>;
  floats: FloatGroup[];
  hidden: string[];
  /** Panels locked in place by their own title bar's lock: they do not move, float or close. */
  fixed?: string[];
  /** The size each panel was last given while floated at the pointer (its key): it opens there at that size again. */
  popSizes?: Record<string, { w: number; h: number }>;
  /** Each panel's title bar shown (false: only the tabs, as the menu's "Docker title bars" off). */
  titles?: boolean;
  /** The sizes of areas holding only a strip panel are the person's (a layout from before they could be sized has none). */
  sized?: true;
}

/** A floating window's place and size. */
export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

type Where = { kind: "group"; ref: GroupRef } | { kind: "before" | "after" | "besideBefore" | "besideAfter"; ref: GroupRef } | { kind: "area"; area: Area } | { kind: "float"; x: number; y: number };
type GroupRef = { area: Area; i: number } | { float: number };

const MIN_W = 200;
const MIN_H = 90;
/** The smallest size any area or window can take: a strip panel's one button. */
const MIN_STRIP = 24;
const EDGE = 44;
const DRAG_PX = 5;

const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v));
/** A floating window kept whole inside the painting view, never past its edges (a window bigger than the view: its top left in it). */
const keepInside = (g: { x: number; y: number; w: number; h: number }, view: { width: number; height: number }): void => {
  if (view.width <= 0) return;
  g.w = Math.min(g.w, Math.round(view.width));
  g.h = Math.min(g.h, Math.round(view.height));
  g.x = Math.round(clamp(g.x, 0, Math.max(0, view.width - g.w)));
  g.y = Math.round(clamp(g.y, 0, Math.max(0, view.height - g.h)));
};

export interface DockOptions {
  /** The view: floating windows and the drop preview go in it. */
  root: HTMLElement;
  /** The row the areas sit in, round the centre. */
  left: HTMLElement;
  right: HTMLElement;
  /** Above the painting, as the original's top dock. */
  top: HTMLElement;
  bottom: HTMLElement;
  panels: readonly DockPanel[];
  defaults: Layout;
  icon(name: string): string;
  narrow(): boolean;
  /** The layout changed by the person (a drag, a splitter, a tab picked, a panel closed): keep it. */
  changed(json: string): void;
  /** A panel's tab shown or a panel opened: draw what it shows. */
  shown?(id: string): void;
  /** Handles on every side and corner of a floating window that size it (the app's own). */
  edges?(box: HTMLElement, o: { get(): Box; set(r: Box): void; min: { w: number; h: number }; end(): void }): void;
}

export class Dock {
  private layout: Layout;
  private readonly byId = new Map<string, DockPanel>();
  private readonly holder = document.createElement("div");
  private readonly floatLayer = document.createElement("div");
  private readonly drop = document.createElement("div");

  constructor(private readonly o: DockOptions, json: string) {
    for (const p of o.panels) this.byId.set(p.id, p);
    this.holder.hidden = true;
    this.floatLayer.className = "pt-floats";
    this.drop.className = "pt-drop";
    this.drop.hidden = true;
    o.root.append(this.holder, this.floatLayer, this.drop);
    this.layout = this.clean(json) ?? structuredClone(o.defaults);
    this.render();
  }

  // ---- the layout as data

  /** A layout read from text, made safe: every panel once, groups with panels, sizes in range. Null when it is not a layout. */
  private clean(json: string): Layout | null {
    let raw: unknown;
    try {
      raw = JSON.parse(json || "null");
    } catch {
      return null;
    }
    if (!raw || typeof raw !== "object" || (raw as Layout).v !== 1) return null;
    const r = raw as Partial<Layout>, seen = new Set<string>();
    const group = (g: Partial<Group> | undefined): Group | null => {
      const panels = (Array.isArray(g?.panels) ? g!.panels : []).filter((id): id is string => typeof id === "string" && this.byId.has(id) && !seen.has(id) && !!seen.add(id));
      if (!panels.length) return null;
      const cross = clamp(Number(g!.cross) || 0, 0, 4000);
      return { panels, active: panels.includes(g!.active as string) ? g!.active! : panels[0]!, size: clamp(Number(g!.size) || 0, 0, 4000), ...(g!.beside === true ? { beside: true as const } : {}), ...(cross ? { cross } : {}) };
    };
    const areas = {} as Layout["areas"];
    for (const a of AREAS) {
      const src = r.areas?.[a];
      // (a size of 0: what its panels fit, as an area of the toolbox alone at first)
      const groups = (Array.isArray(src?.groups) ? src!.groups : []).map(group).filter((g): g is Group => !!g);
      if (groups[0]?.beside) delete groups[0].beside;
      const stripOnly = groups.length > 0 && groups.every((g) => g.panels.every((id) => this.byId.get(id)?.strip));
      const size = stripOnly && !r.sized ? 0 : Number(src?.size);
      areas[a] = { size: size === 0 ? 0 : clamp(size || (across(a) ? 240 : 280), MIN_STRIP, 900), groups };
    }
    const floats = (Array.isArray(r.floats) ? r.floats : []).map((f) => {
      const g = group(f);
      if (g) delete g.beside;
      const home = f.home && AREAS.includes(f.home.area) && Number.isInteger(f.home.i) ? { home: { area: f.home.area, i: Math.max(0, f.home.i) } } : {};
      return g ? { ...g, x: Number(f.x) || 80, y: Number(f.y) || 80, w: clamp(Number(f.w) || 280, MIN_STRIP, 1600), h: clamp(Number(f.h) || 360, MIN_STRIP, 1600), ...home } : null;
    }).filter((g): g is FloatGroup => !!g);
    const hidden = (Array.isArray(r.hidden) ? r.hidden : []).filter((id): id is string => typeof id === "string" && this.byId.has(id));
    const fixed = (Array.isArray(r.fixed) ? r.fixed : []).filter((id): id is string => typeof id === "string" && this.byId.has(id));
    const pops = Object.entries(r.popSizes && typeof r.popSizes === "object" ? r.popSizes : {}).filter(([id, v]) => this.byId.has(id) && v && Number(v.w) > 0 && Number(v.h) > 0);
    const popSizes = Object.fromEntries(pops.map(([id, v]) => [id, { w: clamp(Number(v.w), MIN_STRIP, 1600), h: clamp(Number(v.h), MIN_STRIP, 1600) }]));
    const out: Layout = { v: 1, areas, floats, hidden, ...(fixed.length ? { fixed } : {}), ...(pops.length ? { popSizes } : {}), ...(r.titles === false ? { titles: false } : {}), sized: true };
    // (a panel the saved layout does not know, a new one, goes where the default puts it)
    for (const id of this.byId.keys()) {
      if (seen.has(id)) continue;
      this.place(out, id, this.defaultPlace(id));
      if (this.o.defaults.hidden.includes(id)) out.hidden.push(id);
    }
    return out;
  }
  private defaultPlace(id: string): GroupRef {
    for (const a of AREAS) {
      const i = this.o.defaults.areas[a].groups.findIndex((g) => g.panels.includes(id));
      if (i >= 0) return { area: a, i };
    }
    return { area: "right", i: 0 };
  }
  private place(l: Layout, id: string, ref: GroupRef): void {
    const g = this.groupAt(l, ref);
    if (g) g.panels.push(id);
    else if ("area" in ref) l.areas[ref.area].groups.push({ panels: [id], active: id, size: 0 });
    else l.floats.push({ panels: [id], active: id, size: 0, x: 80, y: 80, w: 280, h: 360 });
  }
  private groupAt(l: Layout, ref: GroupRef): Group | undefined {
    return "area" in ref ? l.areas[ref.area].groups[ref.i] : l.floats[ref.float];
  }
  /** Where a panel is: its group. */
  private find(id: string): { g: Group; ref: GroupRef } | null {
    for (const a of AREAS) {
      const i = this.layout.areas[a].groups.findIndex((g) => g.panels.includes(id));
      if (i >= 0) return { g: this.layout.areas[a].groups[i]!, ref: { area: a, i } };
    }
    const f = this.layout.floats.findIndex((g) => g.panels.includes(id));
    return f >= 0 ? { g: this.layout.floats[f]!, ref: { float: f } } : null;
  }
  /** Take a panel out of its group (an empty group goes). */
  private take(id: string): void {
    const at = this.find(id);
    if (!at) return;
    at.g.panels.splice(at.g.panels.indexOf(id), 1);
    if (at.g.active === id) at.g.active = at.g.panels[0] ?? "";
  }
  private prune(): void {
    for (const a of AREAS) {
      // (a row's first group gone: the next one beside it leads the row, with the row's size)
      const list = this.layout.areas[a].groups;
      list.forEach((g, i) => {
        const next = list[i + 1];
        if (!g.panels.length && !g.beside && next?.beside) {
          delete next.beside;
          next.size = g.size;
        }
      });
      this.layout.areas[a].groups = list.filter((g) => g.panels.length);
    }
    this.layout.floats = this.layout.floats.filter((g) => g.panels.length);
  }

  get json(): string {
    return JSON.stringify(this.layout);
  }
  /** Show a layout (a workspace, an agent's). False when it is not one. */
  setLayout(json: string): boolean {
    const l = this.clean(json);
    if (!l) return false;
    this.layout = l;
    this.render();
    return true;
  }
  reset(): void {
    this.layout = structuredClone(this.o.defaults);
    this.render();
  }
  isShown(id: string): boolean {
    return !this.layout.hidden.includes(id);
  }
  /** Each panel's title bar shown. */
  get titles(): boolean {
    return this.layout.titles !== false;
  }
  showTitles(on: boolean): void {
    if (on) delete this.layout.titles;
    else this.layout.titles = false;
    this.render();
  }
  /** A panel locked in place by its own lock. */
  isFixed(id: string): boolean {
    return !!this.layout.fixed?.includes(id);
  }
  fix(id: string, on: boolean): void {
    const rest = (this.layout.fixed ?? []).filter((x) => x !== id);
    if (on) rest.push(id);
    if (rest.length) this.layout.fixed = rest;
    else delete this.layout.fixed;
    this.render();
  }
  isFloating(id: string): boolean {
    const at = this.find(id);
    return !!at && "float" in at.ref;
  }
  /** Panels floated at the pointer by their key, with what each was, to put it back so (hidden, docked, or its window's place and size). */
  private readonly borrowed = new Map<string, { hidden: boolean; box?: Box }>();
  /** A mark on a floating panel's window (`data-pin`), kept while the window is drawn again. */
  private readonly pins = new Map<string, string>();
  /** The tab in front on a small screen's one sheet. */
  private narrowActive = "";
  private on(id: string): boolean {
    return this.isShown(id);
  }
  /**
   * A panel floated for a while (its key, at the pointer): a floating window as any other, which is moved, sized and docked or stacked as
   * one; a docked one keeps the size it had. Its window, or null (no such panel). A panel locked in place comes too: `giveBack` puts
   * it back where it was locked, so the lock keeps its place, not the panel out of reach.
   */
  borrow(id: string): HTMLElement | null {
    const p = this.byId.get(id);
    if (!p) return null;
    const hidden = !this.isShown(id), at = this.find(id);
    if (!hidden && at && "float" in at.ref) {
      const { x, y, w, h } = this.layout.floats[at.ref.float]!;
      this.borrowed.set(id, { hidden, box: { x, y, w, h } });
      this.windowOf(id)?.classList.add("is-here");
      return this.windowOf(id);
    }
    const r = hidden ? null : (p.el.closest<HTMLElement>("[data-g]") ?? p.el).getBoundingClientRect();
    this.borrowed.set(id, { hidden });
    this.apply([id], { kind: "float", x: 0, y: 0 });
    // (at the size it was last given there; else the size it had docked)
    const g = this.find(id)?.g as FloatGroup | undefined, last = this.layout.popSizes?.[id];
    if (g && (last || (r && r.width > 0 && r.height > 0))) {
      g.w = last ? last.w : Math.round(r!.width);
      g.h = last ? last.h : Math.round(r!.height);
      this.render();
    }
    return this.windowOf(id);
  }
  /** Whether a panel floats now as it was borrowed (not docked or closed by the person since). */
  isBorrowed(id: string): boolean {
    if (this.borrowed.has(id) && !(this.isShown(id) && this.isFloating(id))) this.borrowed.delete(id);
    return this.borrowed.has(id);
  }
  /** A floating panel's window, as drawn now (a window is drawn again on each change), or null. */
  windowOf(id: string): HTMLElement | null {
    const w = this.byId.get(id)?.el.closest<HTMLElement>(".pt-float");
    return w && this.floatLayer.contains(w) ? w : null;
  }
  /** A window being sized stops at the view's edges (its size, not its place, gives way). */
  private sizeInside(g: { x: number; y: number; w: number; h: number }): void {
    const v = this.o.root.getBoundingClientRect();
    if (v.width <= 0) return;
    g.x = Math.max(0, g.x);
    g.y = Math.max(0, g.y);
    g.w = Math.round(Math.min(g.w, v.width - g.x));
    g.h = Math.round(Math.min(g.h, v.height - g.y));
  }
  /** A floating panel's window to a place of the page (its top left, client px). */
  floatTo(id: string, left: number, top: number): void {
    const at = this.find(id);
    if (!at || !("float" in at.ref)) return;
    const g = this.layout.floats[at.ref.float]!, r = this.o.root.getBoundingClientRect();
    g.x = Math.round(left - r.left);
    g.y = Math.round(top - r.top);
    keepInside(g, r);
    this.render();
    this.changed();
  }
  /** A borrowed panel put back as it was: hidden, docked where it was, or its window where it was. Nothing when the person moved it. */
  giveBack(id: string): void {
    const was = this.borrowed.get(id);
    if (!this.isBorrowed(id) || !was) return;
    this.borrowed.delete(id);
    this.windowOf(id)?.classList.remove("is-here");
    this.pins.delete(id);
    const at = this.find(id);
    if (at && "float" in at.ref && !was.box) {
      // (the size it was given at the pointer, kept for the next time)
      const f = this.layout.floats[at.ref.float]!;
      this.layout.popSizes = { ...this.layout.popSizes, [id]: { w: f.w, h: f.h } };
    }
    if (was.box && at && "float" in at.ref) {
      Object.assign(this.layout.floats[at.ref.float]!, was.box);
      this.render();
      this.changed();
    } else if (!was.box) this.move(id, { float: false });
    if (was.hidden) this.show(id, false);
  }
  /** A mark on a floating panel's window (`data-pin`: pinned "on", or "away" from its pinned place), or none. */
  mark(id: string, pin: string | null): void {
    if (pin) this.pins.set(id, pin);
    else this.pins.delete(id);
    const w = this.windowOf(id);
    if (w) pin ? (w.dataset["pin"] = pin) : delete w.dataset["pin"];
  }
  /** Show or hide a panel; shown, it is the tab in front in its group. */
  show(id: string, on = !this.isShown(id)): void {
    this.layout.hidden = this.layout.hidden.filter((h) => h !== id);
    if (!on) this.layout.hidden.push(id);
    else {
      const at = this.find(id);
      if (at) at.g.active = id;
    }
    this.render();
    if (on) this.o.shown?.(id);
  }
  /** Every group's panels in their tab order, for the tests and agents. */
  order(): string[][] {
    return [...AREAS.flatMap((a) => this.layout.areas[a].groups), ...this.layout.floats].map((g) => g.panels.slice());
  }
  /** Where a panel is now, for the tests and agents. */
  where(id: string): string {
    const at = this.find(id);
    if (!at) return "nowhere";
    return "area" in at.ref ? `${at.ref.area} ${at.ref.i}` : `float ${at.ref.float}`;
  }
  /** Move a panel (a command's way to dock it): into a group, or as a new group in an area, or floating. */
  move(id: string, to: { area?: Area; group?: number; float?: boolean; x?: number; y?: number }): boolean {
    if (!this.byId.has(id)) return false;
    let where: Where;
    const at = this.find(id);
    if (to.float === false && at && "float" in at.ref && !to.area) {
      // (docked again where it floated from: its old group when it is still there, else a new group in that area)
      const home = this.layout.floats[at.ref.float]!.home, area = home?.area ?? "right";
      where = home && this.layout.areas[area].groups[home.i] ? { kind: "group", ref: { area, i: home.i } } : { kind: "area", area };
    } else if (to.float) where = { kind: "float", x: to.x ?? 120, y: to.y ?? 120 };
    else if (to.area && to.group !== undefined && this.layout.areas[to.area].groups[to.group]) where = { kind: "group", ref: { area: to.area, i: to.group } };
    else where = { kind: "area", area: to.area ?? "right" };
    this.apply([id], where);
    return true;
  }

  // ---- drawing

  private changed(): void {
    this.o.changed(this.json);
  }

  render(): void {
    // (as the original's docks, a panel stays as it was while its group is drawn again: where its lists were scrolled, and what had focus)
    const keep = this.keepState();
    this.draw();
    keep();
  }
  /** Where each panel on show is scrolled (it and anything in it), kept for when it shows again. */
  private readonly scrolls = new Map<string, Array<[Element, number, number]>>();
  private keepState(): () => void {
    for (const p of this.byId.values()) {
      if (!p.el.isConnected || !p.el.getClientRects().length) continue;
      const list: Array<[Element, number, number]> = [];
      for (const el of [p.el, ...p.el.querySelectorAll("*")]) if (el.scrollTop || el.scrollLeft) list.push([el, el.scrollTop, el.scrollLeft]);
      this.scrolls.set(p.id, list);
    }
    const focus = document.activeElement instanceof HTMLElement && [...this.byId.values()].some((p) => p.el.contains(document.activeElement)) ? document.activeElement : null;
    return () => {
      for (const [id, list] of this.scrolls) {
        const p = this.byId.get(id);
        if (!p?.el.isConnected || !p.el.getClientRects().length) continue;
        for (const [el, top, left] of list) if (p.el.contains(el)) (el.scrollTop = top), (el.scrollLeft = left);
      }
      if (focus?.isConnected && focus !== document.activeElement && focus.getClientRects().length) focus.focus({ preventScroll: true });
    };
  }

  private draw(): void {
    this.prune();
    const narrow = this.o.narrow();
    for (const p of this.byId.values()) this.holder.append(p.el);
    for (const a of AREAS) this.areaEl(a).replaceChildren();
    this.floatLayer.replaceChildren();
    if (narrow) {
      // (a small screen: every shown panel a tab of one sheet under the painting)
      const ids = [...this.byId.keys()].filter((id) => this.on(id) && !this.byId.get(id)!.strip);
      const keep = this.narrowActive;
      if (ids.length) this.o.bottom.append(this.groupEl({ panels: ids, active: ids.includes(keep ?? "") ? keep! : ids[0]!, size: 0 }, null));
      for (const a of AREAS) this.areaEl(a).hidden = a !== "bottom" || !ids.length;
      return;
    }
    for (const a of AREAS) {
      const el = this.areaEl(a), area = this.layout.areas[a];
      const rows = this.rows(a).map((row) => ({ head: row[0]!, items: row.filter(({ g }) => g.panels.some((id) => this.on(id))) })).filter((r) => r.items.length);
      el.hidden = !rows.length;
      if (!rows.length) continue;
      const c = document.createElement("div");
      c.className = "pt-dcol";
      rows.forEach((row, k) => {
        if (k > 0) c.append(this.splitter(a, rows[k - 1]!.head.i, row.head.i));
        const re = document.createElement("div");
        re.className = "pt-drow";
        re.dataset["row"] = `${a}:${row.head.i}`;
        row.items.forEach(({ g, i }, m) => {
          if (m > 0) re.append(this.splitter(a, row.items[m - 1]!.i, i, true));
          const ge = this.groupEl(g, { area: a, i });
          if ((g.cross ?? 0) > 0 && m < row.items.length - 1) ge.style.flex = `0 0 ${g.cross}px`;
          re.append(ge);
        });
        if (row.head.g.size > 0 && k < rows.length - 1) re.style.flex = `0 0 ${row.head.g.size}px`;
        // (never squeezed under what its panels need, in a short window too: the column scrolls instead, the panels' content never cut)
        const least = Math.max(...row.items.map(({ g }) => (across(a) ? this.minOf(g.panels, true).w : this.minOf(g.panels).h)));
        if (across(a)) re.style.minWidth = `${least}px`;
        else re.style.minHeight = `${least}px`;
        c.append(re);
      });
      const size = `${this.areaSize(a)}px`;
      // (above and below, its height is its size: the column it sits in would otherwise make it as tall as what it shows)
      if (across(a)) c.style.flex = `0 0 ${size}`;
      else c.style.width = size;
      const split = this.areaSplitter(a);
      el.append(...(a === "right" ? [split, c] : [c, split]));
    }
    const root = this.o.root.getBoundingClientRect();
    this.layout.floats.forEach((g, f) => {
      if (!g.panels.some((id) => this.on(id))) return;
      // (kept whole inside the view, after the window got smaller too)
      keepInside(g, root);
      const win = document.createElement("div");
      win.className = "pt-float";
      win.dataset["float"] = String(f);
      const pin = g.panels.map((id) => this.pins.get(id)).find((m) => m);
      if (pin) win.dataset["pin"] = pin;
      // (a panel shown at the pointer: it shows in canvas-only mode and with the dockers hidden too, as asked for there)
      win.classList.toggle("is-here", g.panels.some((id) => this.borrowed.has(id)));
      // (a window wider than tall lays a strip panel across, as the original's toolbox)
      const place = (): void => {
        Object.assign(win.style, { left: `${g.x}px`, top: `${g.y}px`, width: `${g.w}px`, height: `${g.h}px` });
        win.classList.toggle("is-wide", g.w > g.h);
      };
      place();
      win.append(this.groupEl(g, { float: f }));
      // (every side and corner sizes it, as a window's)
      this.o.edges?.(win, { get: () => ({ x: g.x, y: g.y, w: g.w, h: g.h }), set: (r) => ((g.x = Math.round(r.x)), (g.y = Math.round(r.y)), (g.w = Math.round(Math.min(r.w, 1600))), (g.h = Math.round(Math.min(r.h, 1600))), this.sizeInside(g), place()), min: this.minOf(g.panels), end: () => this.changed() });
      this.floatLayer.append(win);
    });
  }
  /** An area's rows: each its first group and those beside it, with their places in the area's list. */
  private rows(a: Area): Array<Array<{ g: Group; i: number }>> {
    const rows: Array<Array<{ g: Group; i: number }>> = [];
    this.layout.areas[a].groups.forEach((g, i) => (g.beside && rows.length ? rows[rows.length - 1]!.push({ g, i }) : rows.push([{ g, i }])));
    return rows;
  }
  /** The row a group of an area is in: where it starts and ends in the area's list. */
  private rowOf(a: Area, i: number): { from: number; to: number } {
    const list = this.layout.areas[a].groups;
    let from = i, to = i;
    while (from > 0 && list[from]!.beside) from--;
    while (list[to + 1]?.beside) to++;
    return { from, to };
  }
  /** The smallest a group of these panels can be: the largest of their own smallest sizes. */
  private minOf(ids: readonly string[], across = false): { w: number; h: number } {
    const shown = ids.filter((id) => this.on(id));
    if (!shown.length) return { w: MIN_W, h: MIN_H };
    return shown.reduce((m, id) => {
      const o = this.byId.get(id)?.min?.(across) ?? { w: MIN_W, h: MIN_H };
      return { w: Math.max(m.w, o.w), h: Math.max(m.h, o.h) };
    }, { w: MIN_STRIP, h: MIN_STRIP });
  }
  /** How wide a side area is shown (how tall the bottom one): its size, or what its panels fit, never under what they need. */
  private areaSize(a: Area): number {
    const area = this.layout.areas[a], ids = area.groups.flatMap((g) => g.panels);
    const least = this.leastOf(a);
    const fit = Math.max(0, ...ids.filter((id) => this.on(id)).map((id) => this.byId.get(id)?.fit?.(across(a)) ?? 0));
    return Math.round(clamp(area.size || fit || (across(a) ? 240 : 280), least, 900));
  }
  /** The least an area can be across (wide at a side, tall above and below): its widest row, its groups side by side at their least. */
  private leastOf(a: Area): number {
    const shown = this.rows(a).map((row) => row.filter(({ g }) => g.panels.some((id) => this.on(id))));
    const sums = shown.map((row) => row.reduce((n, { g }) => n + (across(a) ? this.minOf(g.panels, true).h : this.minOf(g.panels).w), 0));
    return Math.max(MIN_STRIP, ...sums);
  }
  private areaEl(a: Area): HTMLElement {
    return a === "left" ? this.o.left : a === "right" ? this.o.right : a === "top" ? this.o.top : this.o.bottom;
  }

  /**
   * A group: its tabs along the top when it holds more than one panel, then the title bar of the panel in front (its lock, its name, and
   * its float and close buttons), then that panel and its action bar. A strip panel (the toolbox) has a thin strip in its title's place,
   * that only moves it.
   */
  private groupEl(g: Group, ref: GroupRef | null): HTMLElement {
    const shown = g.panels.filter((id) => this.on(id));
    const active = shown.includes(g.active) ? g.active : shown[0]!;
    const sec = document.createElement("section");
    const strip = !!this.byId.get(active)?.strip;
    sec.className = `pt-dgroup${strip ? " has-strip" : ""}`;
    if (ref) sec.dataset["g"] = "area" in ref ? `${ref.area}:${ref.i}` : `f:${ref.float}`;
    const tab = (id: string): HTMLButtonElement => {
      const p = this.byId.get(id)!, b = document.createElement("button");
      b.type = "button";
      b.className = "pt-dtab";
      b.setAttribute("role", "tab");
      b.setAttribute("aria-selected", String(id === active));
      b.dataset["tab"] = id;
      b.dataset["testid"] = `painting-tab-${id}`;
      b.textContent = p.title;
      b.setAttribute("aria-label", p.title);
      return b;
    };
    if (shown.length > 1) {
      const bar = document.createElement("div");
      bar.className = "seg pt-dtabs";
      bar.setAttribute("role", "tablist");
      bar.dataset["dragGroup"] = "";
      bar.append(...shown.map((id) => tab(id)));
      sec.append(bar);
    }
    if (strip) sec.append(this.stripEl(active));
    else if (this.titles) sec.append(this.titleEl(active, !!ref && "float" in ref, shown.length > 1));
    else if (this.byId.get(active)!.tools) {
      // (title bars off: a panel's own buttons (the Layers filter, the colour picker's tools) keep a thin row of their own, at its right)
      const row = document.createElement("div");
      row.className = "panel-head pt-dtitle is-bare";
      const at = document.createElement("span");
      at.className = "layers-tools";
      at.append(this.byId.get(active)!.tools!);
      row.append(at);
      sec.append(row);
    }
    const body = document.createElement("div");
    body.className = "pt-dbody";
    body.setAttribute("role", "tabpanel");
    body.dataset["testid"] = `painting-panel-${active}`;
    const p = this.byId.get(active)!;
    body.append(p.el);
    sec.append(body);
    if (p.bar) sec.append(p.bar);
    if (p.extra) sec.append(p.extra);
    return sec;
  }
  /** A strip panel's strip in place of a title bar, as thin as the original's: dragged, it moves the panel; it has no name or buttons. */
  private stripEl(id: string): HTMLElement {
    const h = document.createElement("div");
    h.className = "pt-dstrip";
    h.dataset["dragGroup"] = "";
    h.dataset["title"] = id;
    h.dataset["testid"] = `painting-title-${id}`;
    h.setAttribute("role", "separator");
    h.setAttribute("aria-label", `Move ${this.byId.get(id)!.title}`);
    h.title = `Drag to move the ${this.byId.get(id)!.title}`;
    return h;
  }
  /** A panel's title bar: dragged, it moves the panel (a floating window, the window); its lock keeps it in place. */
  private titleEl(id: string, floating: boolean, /** In tabs: the tab names it, so its own name is not shown again (only read out). */ tabbed = false): HTMLElement {
    const p = this.byId.get(id)!, fixed = this.isFixed(id), narrow = this.o.narrow();
    const h = document.createElement("header");
    h.className = `panel-head pt-dtitle${tabbed ? " is-tabbed" : ""}`;
    h.dataset["dragGroup"] = "";
    h.dataset["title"] = id;
    h.dataset["testid"] = `painting-title-${id}`;
    // (the buttons' tooltips are the original's own; their names say which panel)
    const btn = (attr: string, icon: string, label: string, tip: string, off = false): string => `<button type="button" class="layer-btn" ${attr} aria-label="${label}" title="${tip}"${off ? " disabled" : ""}>${this.o.icon(icon)}</button>`;
    // (as the original: no lock on a floating window, and a locked panel's float button gone and its close button off)
    const lock = floating || narrow ? "" : btn(`data-dock-lock="${id}" aria-pressed="${fixed}"`, fixed ? "lockKeyhole" : "lockKeyholeOpen", fixed ? `Unlock ${p.title}` : `Lock ${p.title} in place`, "Lock Docker");
    const float = narrow || fixed ? "" : btn(`data-dock-float="${id}"`, "pictureInPicture", floating ? `Dock ${p.title}` : `Float ${p.title}`, "Float Docker");
    h.innerHTML = `${lock ? `<span class="panel-lead">${lock}</span>` : ""}<h2></h2><span class="layers-tools">${float}${btn(`data-close-tab="${id}"`, "x", `Close ${p.title}`, "Close Docker", fixed)}</span>`;
    h.querySelector("h2")!.textContent = p.title;
    if (p.tools) h.querySelector(".layers-tools")!.prepend(p.tools);
    return h;
  }

  /** Between two rows; `inRow`: between two groups side by side in a row. */
  private splitter(a: Area, above: number, below: number, inRow = false): HTMLElement {
    const s = document.createElement("div");
    s.className = `pt-dsplit${across(a) !== inRow ? " is-across" : ""}`;
    s.dataset[inRow ? "rowSplit" : "split"] = `${a}:${above}:${below}`;
    s.setAttribute("aria-hidden", "true");
    return s;
  }
  private areaSplitter(a: Area): HTMLElement {
    const s = document.createElement("div");
    s.className = `pt-dsplit is-area${across(a) ? "" : " is-across"}`;
    s.dataset["areaSplit"] = a;
    s.setAttribute("aria-hidden", "true");
    return s;
  }

  // ---- moving: the gesture is the view's (it calls these on its pointer events)

  /**
   * A press that may become a drag. "tab": a tab, moved along its tabs to reorder them until it leaves them; "out": a panel (or a group)
   * dragged to a new place, with a preview; "window": a floating window moved by its title bar, docked when let go over a dock.
   */
  private drag: { ids: string[]; from: GroupRef | null; x: number; y: number; started: boolean; ghost: HTMLElement | null; target: Where | null; mode: "tab" | "out" | "window"; row: HTMLElement | null; moved: boolean; win: { el: HTMLElement; x: number; y: number } | null } | null = null;
  /** The layout as it was when the press began, for Escape. */
  private before: Layout | null = null;
  private resize: { kind: "split" | "rowSplit"; area: Area; a: number; b: number; start: number; sa: number; sb: number; lo?: [number, number] } | { kind: "area"; area: Area; start: number; size: number; least?: number } | null = null;
  private pressed: { tab: string; group: GroupRef | null } | null = null;

  /** A press in the dock: a tab, a title bar, a group's bar or a splitter. True when the dock takes the gesture. */
  down(e: PointerEvent): boolean {
    const t = e.target as HTMLElement;
    if (e.button !== 0) return false;
    this.before = structuredClone(this.layout);
    if (t.closest("[data-close-tab], [data-dock-float], [data-dock-lock], [data-title-tools]")) return false;
    const split = t.closest<HTMLElement>("[data-split], [data-row-split]");
    if (split) {
      // (between rows: the rows' sizes along the area; between groups side by side: their sizes along the row)
      const inRow = "rowSplit" in split.dataset, [a, above, below] = split.dataset[inRow ? "rowSplit" : "split"]!.split(":") as [Area, string, string];
      const pick = (i: string): HTMLElement | null => this.areaEl(a).querySelector<HTMLElement>(inRow ? `.pt-dgroup[data-g="${a}:${i}"]` : `.pt-drow[data-row="${a}:${i}"]`);
      const alongX = across(a) !== inRow;
      const sizeOf = (el: HTMLElement | null): number => (el ? (alongX ? el.getBoundingClientRect().width : el.getBoundingClientRect().height) : 200);
      this.resize = { kind: inRow ? "rowSplit" : "split", area: a, a: +above, b: +below, start: alongX ? e.clientX : e.clientY, sa: sizeOf(pick(above)), sb: sizeOf(pick(below)) };
      return true;
    }
    const aSplit = t.closest<HTMLElement>("[data-area-split]");
    if (aSplit) {
      const a = aSplit.dataset["areaSplit"] as Area;
      this.resize = { kind: "area", area: a, start: across(a) ? e.clientY : e.clientX, size: this.areaSize(a) };
      return true;
    }
    const bar = t.closest<HTMLElement>("[data-drag-group]");
    if (!bar) return false;
    const gEl = bar.closest<HTMLElement>("[data-g]");
    const ref = gEl ? this.refOf(gEl.dataset["g"]!) : null;
    const tab = t.closest<HTMLElement>("[data-tab]")?.dataset["tab"], title = bar.dataset["title"];
    const g = ref ? this.groupAt(this.layout, ref) : null;
    if (tab) this.pressed = { tab, group: ref };
    const id = tab ?? title;
    if (!g || (id && this.isFixed(id))) return !!id;
    const shown = g.panels.filter((x) => this.on(x));
    const floating = !!ref && "float" in ref, win = floating ? bar.closest<HTMLElement>(".pt-float") : null;
    // (a floating window's title bar moves the window and all it holds; a tab of several reorders first)
    const mode = title && win ? "window" : tab && shown.length > 1 && !bar.classList.contains("is-grip") ? "tab" : "out";
    this.drag = { ids: mode === "window" ? shown : id ? [id] : shown, from: ref, x: e.clientX, y: e.clientY, started: false, ghost: null, target: null, mode, row: mode === "tab" ? bar : null, moved: false, win: win ? { el: win, x: (g as FloatGroup).x, y: (g as FloatGroup).y } : null };
    return true;
  }
  private refOf(s: string): GroupRef {
    const [a, i] = s.split(":");
    return a === "f" ? { float: +i! } : { area: a as Area, i: +i! };
  }
  private keyOf(ref: GroupRef): string {
    return "area" in ref ? `${ref.area}:${ref.i}` : `f:${ref.float}`;
  }

  /**
   * While a splitter is dragged: only the sizes it changes, on what is drawn (as `draw` sets them). Drawing the dock again at each move
   * put every panel back and read where everything in them was scrolled, so the splitter fell behind the pointer.
   */
  private sizes(r: NonNullable<Dock["resize"]>): void {
    const el = this.areaEl(r.area), area = this.layout.areas[r.area];
    if (r.kind === "area") {
      const c = el.querySelector<HTMLElement>(":scope > .pt-dcol");
      if (!c) return this.render();
      // (its size as set by the drag, already kept within its least: `areaSize` would measure the panels again)
      const size = `${area.size}px`;
      if (across(r.area)) c.style.flex = `0 0 ${size}`;
      else c.style.width = size;
      return;
    }
    const inRow = r.kind === "rowSplit";
    for (const i of [r.a, r.b]) {
      const g = area.groups[i];
      const e = el.querySelector<HTMLElement>(inRow ? `.pt-dgroup[data-g="${r.area}:${i}"]` : `.pt-drow[data-row="${r.area}:${i}"]`);
      if (!g || !e) return this.render();
      // (the last of a row or column takes the room left, as drawn)
      const size = inRow ? (g.cross ?? 0) : g.size, last = !e.nextElementSibling;
      e.style.flex = size > 0 && !last ? `0 0 ${size}px` : "";
    }
  }

  pointerMove(e: PointerEvent): void {
    if (this.resize) {
      const r = this.resize;
      if (r.kind === "split" || r.kind === "rowSplit") {
        const inRow = r.kind === "rowSplit", alongX = across(r.area) !== inRow, area = this.layout.areas[r.area];
        const d = (alongX ? e.clientX : e.clientY) - r.start;
        // (the least: a row's, all its groups' panels; a group's, its own)
        const panelsOf = (k: number): string[] => {
          if (inRow) return area.groups[k]?.panels ?? [];
          const { from, to } = this.rowOf(r.area, k);
          return area.groups.slice(from, to + 1).flatMap((g) => g.panels);
        };
        const lo = (k: number): number => (alongX ? this.minOf(panelsOf(k), across(r.area)).w : this.minOf(panelsOf(k), across(r.area)).h);
        // (the least sizes measured once, at the first move: a panel's own measure (the Colour panel's) lays the page out, which at every
        // move made the splitter lag behind the pointer)
        const [loA, loB] = (r.lo ??= [lo(r.a), lo(r.b)]);
        const a = Math.round(clamp(r.sa + d, loA, r.sa + r.sb - loB));
        const ga = area.groups[r.a]!, gb = area.groups[r.b]!;
        if (inRow) {
          ga.cross = a;
          if ((gb.cross ?? 0) > 0) gb.cross = Math.round(r.sa + r.sb - a);
        } else {
          ga.size = a;
          if (gb.size > 0) gb.size = Math.round(r.sa + r.sb - a);
        }
      } else if (r.kind === "area") {
        const d = r.area === "bottom" ? r.start - e.clientY : r.area === "top" ? e.clientY - r.start : r.area === "left" ? e.clientX - r.start : r.start - e.clientX;
        // (its least measured once, as a split's)
        this.layout.areas[r.area].size = Math.round(clamp(r.size + d, (r.least ??= this.leastOf(r.area)), 900));
      }
      this.sizes(r);
      return;
    }
    const d = this.drag;
    if (!d) return;
    if (!d.started) {
      if (Math.hypot(e.clientX - d.x, e.clientY - d.y) < DRAG_PX) return;
      d.started = true;
      if (d.mode === "out") this.lift(d);
    }
    if (d.mode === "tab") {
      const r = d.row!.getBoundingClientRect();
      if (e.clientY >= r.top - EDGE / 2 && e.clientY <= r.bottom + EDGE / 2) return this.reorder(d, e.clientX);
      // (out of its tabs: it moves somewhere else)
      d.mode = "out";
      this.lift(d);
    }
    if (d.mode === "window") {
      const f = (d.from as { float: number }).float, g = this.layout.floats[f]!, root = this.o.root.getBoundingClientRect();
      g.x = d.win!.x + e.clientX - d.x;
      g.y = d.win!.y + e.clientY - d.y;
      keepInside(g, root);
      Object.assign(d.win!.el.style, { left: `${g.x}px`, top: `${g.y}px` });
      const t = this.targetAt(e.clientX, e.clientY, d.win!.el);
      d.target = t.kind === "float" ? null : t;
      if (d.target) this.preview(d.target, e.clientX, e.clientY);
      else this.drop.hidden = true;
      return;
    }
    const root = this.o.root.getBoundingClientRect();
    d.ghost!.style.left = `${e.clientX - root.left + 12}px`;
    d.ghost!.style.top = `${e.clientY - root.top + 12}px`;
    d.target = this.targetAt(e.clientX, e.clientY);
    this.preview(d.target, e.clientX, e.clientY);
  }
  /** The drag's name under the pointer, as a panel picked up. */
  private lift(d: NonNullable<Dock["drag"]>): void {
    d.ghost = document.createElement("div");
    d.ghost.className = "pt-dghost";
    d.ghost.textContent = d.ids.map((id) => this.byId.get(id)!.title).join(", ");
    this.o.root.append(d.ghost);
  }
  /** A tab moved along its group's tabs: the tabs in their new order (a hidden panel keeps its place among them). */
  private reorder(d: NonNullable<Dock["drag"]>, x: number): void {
    const g = d.from && this.groupAt(this.layout, d.from), id = d.ids[0]!;
    if (!g) return;
    const tabs = [...d.row!.querySelectorAll<HTMLElement>("[data-tab]")], order = tabs.map((b) => b.dataset["tab"]!);
    const from = order.indexOf(id);
    let at = tabs.findIndex((b) => {
      const r = b.getBoundingClientRect();
      return x < r.left + r.width / 2;
    });
    if (at < 0) at = tabs.length;
    if (at > from) at--;
    if (at === from || from < 0) return;
    order.splice(from, 1);
    order.splice(at, 0, id);
    let k = 0;
    g.panels = g.panels.map((p) => (order.includes(p) ? order[k++]! : p));
    g.active = id;
    d.moved = true;
    this.render();
    d.row = this.o.root.querySelector<HTMLElement>(`.pt-dgroup[data-g="${this.keyOf(d.from!)}"] > .pt-dtabs`);
    if (!d.row) d.mode = "out";
  }

  /** Escape while a panel, a window or a splitter is dragged: everything back as it was when the press began. True when it put one back. */
  cancel(): boolean {
    const d = this.drag, was = this.before;
    if (!was || !(this.resize || d?.started)) return false;
    this.drag = null;
    this.pressed = null;
    this.resize = null;
    this.before = null;
    this.drop.hidden = true;
    d?.ghost?.remove();
    this.layout = was;
    this.render();
    return true;
  }
  /** The end of a press: a click on a tab picks it; a drag drops where it was aimed. True when the dock took it. */
  up(e: PointerEvent): boolean {
    if (this.resize) {
      this.resize = null;
      // (let go: drawn whole once, as before the drag)
      this.render();
      this.changed();
      return true;
    }
    const d = this.drag, pressed = this.pressed;
    this.drag = null;
    this.pressed = null;
    this.drop.hidden = true;
    d?.ghost?.remove();
    if (d?.started && d.mode === "tab") {
      if (d.moved) this.changed();
      return true;
    }
    if (d?.started && d.mode === "window") {
      if (d.target) this.apply(d.ids, d.target);
      else this.changed();
      return true;
    }
    if (d?.started && d.target) {
      this.apply(d.ids, d.target);
      return true;
    }
    if (pressed) {
      const g = pressed.group ? this.groupAt(this.layout, pressed.group) : this.layout.areas.bottom.groups[0];
      const narrow = this.o.narrow();
      if (narrow) {
        // (the small screen's sheet: the tab picked is the one in front)
        this.narrowActive = pressed.tab;
      } else if (g) {
        // (the tab in front already: nothing to draw again, so a second click of a double-click finds the same tab)
        if (g.active === pressed.tab) return true;
        g.active = pressed.tab;
      }
      this.render();
      this.o.shown?.(pressed.tab);
      this.changed();
      return true;
    }
    void e;
    return !!d;
  }
  /** A double-click on a tab, a title bar or a group's bar: a docked panel floats; a floating one docks where it was. */
  dblclick(e: MouseEvent): boolean {
    const t = e.target as HTMLElement, gEl = t.closest<HTMLElement>("[data-g]"), bar = t.closest<HTMLElement>("[data-drag-group]");
    if (!gEl || !bar || t.closest("button:not([data-tab])")) return false;
    const ref = this.refOf(gEl.dataset["g"]!), g = this.groupAt(this.layout, ref);
    if (!g) return false;
    // (a tab or a title bar: that panel alone; the bar beside the tabs: the whole group)
    const one = t.closest<HTMLElement>("[data-tab]")?.dataset["tab"] ?? bar.dataset["title"];
    if (one && this.isFixed(one)) return false;
    const ids = one ? [one] : g.panels.slice();
    if ("float" in ref) {
      const home = this.layout.floats[ref.float]!.home, area = home?.area ?? "right";
      this.apply(ids, home && this.layout.areas[area].groups[home.i] ? { kind: "group", ref: { area, i: home.i } } : { kind: "area", area });
    } else {
      const r = gEl.getBoundingClientRect(), root = this.o.root.getBoundingClientRect();
      this.apply(ids, { kind: "float", x: r.left - root.left - 40, y: r.top - root.top + 20 });
    }
    return true;
  }

  /** Where a drop at (x, y) goes; `skip`: the window being moved (it is under the pointer). */
  private targetAt(x: number, y: number, skip?: HTMLElement): Where {
    const root = this.o.root.getBoundingClientRect();
    for (const el of this.o.root.querySelectorAll<HTMLElement>(".pt-dgroup[data-g]")) {
      if (skip?.contains(el)) continue;
      const r = el.getBoundingClientRect();
      if (x < r.left || x > r.right || y < r.top || y > r.bottom) continue;
      const ref = this.refOf(el.dataset["g"]!), bar = (el.querySelector(".pt-dtabs, .pt-dtitle") ?? el).getBoundingClientRect();
      if ("float" in ref || y <= bar.bottom) return { kind: "group", ref };
      // (along the area: a new row before or after it; across: beside it in its row, as the original's split; the middle: a tab)
      const wide = across(ref.area), k = wide ? (x - r.left) / r.width : (y - r.top) / r.height, side = wide ? (y - r.top) / r.height : (x - r.left) / r.width;
      if (side < 0.25) return { kind: "besideBefore", ref };
      if (side > 0.75) return { kind: "besideAfter", ref };
      return k < 0.3 ? { kind: "before", ref } : k > 0.7 ? { kind: "after", ref } : { kind: "group", ref };
    }
    const stage = this.o.root.querySelector(".pt-stage")?.getBoundingClientRect() ?? root;
    const edge: Area | null = y < stage.top + EDGE ? "top" : x < stage.left + EDGE ? "left" : x > stage.right - EDGE ? "right" : y > stage.bottom - EDGE ? "bottom" : null;
    if (!edge) return { kind: "float", x: x - root.left - 40, y: y - root.top - 14 };
    // (at the edge beside an area that holds panels: beside the group there, on the painting's side, as a new column; an empty area takes it)
    const wide = across(edge);
    for (const el of this.areaEl(edge).querySelectorAll<HTMLElement>(".pt-dgroup[data-g]")) {
      if (skip?.contains(el)) continue;
      const r = el.getBoundingClientRect(), at = wide ? x : y;
      if (at < (wide ? r.left : r.top) || at > (wide ? r.right : r.bottom)) continue;
      const ref = this.refOf(el.dataset["g"]!);
      return { kind: edge === "left" || edge === "top" ? "besideAfter" : "besideBefore", ref };
    }
    return { kind: "area", area: edge };
  }

  private preview(t: Where, px: number, py: number): void {
    const root = this.o.root.getBoundingClientRect();
    let r: { left: number; top: number; width: number; height: number };
    if (t.kind !== "area" && t.kind !== "float") {
      const el = this.o.root.querySelector<HTMLElement>(`.pt-dgroup[data-g="${this.keyOf(t.ref)}"]`)!;
      const b = el.getBoundingClientRect(), wide = "area" in t.ref && across(t.ref.area);
      // (which half it takes: before or after along the area, before or after across it beside)
      const alongX = t.kind === "before" || t.kind === "after" ? wide : !wide, first = t.kind === "before" || t.kind === "besideBefore";
      const half = alongX ? { left: first ? b.left : b.left + b.width / 2, top: b.top, width: b.width / 2, height: b.height } : { left: b.left, top: first ? b.top : b.top + b.height / 2, width: b.width, height: b.height / 2 };
      r = t.kind === "group" ? b : half;
    } else if (t.kind === "area") {
      const s = this.o.root.querySelector(".pt-stage")!.getBoundingClientRect(), size = this.layout.areas[t.area].size;
      r = t.area === "left" ? { left: s.left, top: s.top, width: Math.min(size, s.width / 2), height: s.height } : t.area === "right" ? { left: s.right - Math.min(size, s.width / 2), top: s.top, width: Math.min(size, s.width / 2), height: s.height } : t.area === "top" ? { left: s.left, top: s.top, width: s.width, height: Math.min(220, s.height / 2) } : { left: s.left, top: s.bottom - Math.min(220, s.height / 2), width: s.width, height: Math.min(220, s.height / 2) };
    } else r = { left: px - 40, top: py - 14, width: 280, height: 320 };
    Object.assign(this.drop.style, { left: `${r.left - root.left}px`, top: `${r.top - root.top}px`, width: `${r.width}px`, height: `${r.height}px` });
    this.drop.dataset["kind"] = t.kind;
    this.drop.hidden = false;
  }

  /** Put panels where a drop aimed. */
  private apply(ids: string[], t: Where): void {
    const target = t.kind === "area" || t.kind === "float" ? null : this.groupAt(this.layout, t.ref);
    // (dropped on its own group alone: nothing moves)
    if (target && t.kind === "group" && ids.every((id) => target.panels.includes(id))) return this.render();
    const was = this.find(ids[0]!);
    for (const id of ids) this.take(id);
    const g: Group = { panels: ids.slice(), active: ids[0]!, size: 0 };
    if (t.kind === "group" && target) {
      target.panels.push(...ids);
      target.active = ids[0]!;
    } else if ((t.kind === "before" || t.kind === "after") && "area" in t.ref) {
      // (a row of its own, before or after the target's whole row)
      const list = this.layout.areas[t.ref.area].groups, { from, to } = this.rowOf(t.ref.area, list.indexOf(target!));
      list.splice(t.kind === "before" ? from : to + 1, 0, g);
    } else if ((t.kind === "besideBefore" || t.kind === "besideAfter") && "area" in t.ref) {
      // (beside the target in its row; put before a row's first group, it leads the row and takes the row's size)
      const list = this.layout.areas[t.ref.area].groups, at = list.indexOf(target!);
      if (t.kind === "besideAfter") list.splice(at + 1, 0, { ...g, beside: true });
      else {
        if (target!.beside) g.beside = true;
        else {
          g.size = target!.size;
          target!.size = 0;
          target!.beside = true;
        }
        list.splice(at, 0, g);
      }
    } else if (t.kind !== "area" && t.kind !== "float" && t.kind !== "group") {
      // (a floating group: tabs only)
      target!.panels.push(...ids);
      target!.active = ids[0]!;
    } else if (t.kind === "area") this.layout.areas[t.area].groups.push(g);
    else if (t.kind === "float") {
      // (where it came from, for its float button to dock it there again; a window moved keeps its own)
      const home = was && "area" in was.ref ? { area: was.ref.area, i: was.ref.i } : was && "float" in was.ref ? this.layout.floats[was.ref.float]?.home : undefined;
      this.layout.floats.push({ ...g, x: Math.max(0, Math.round(t.x)), y: Math.max(0, Math.round(t.y)), w: 280, h: 360, ...(home ? { home } : {}) });
    }
    this.layout.hidden = this.layout.hidden.filter((h) => !ids.includes(h));
    this.render();
    for (const id of ids) this.o.shown?.(id);
    this.changed();
  }
}
