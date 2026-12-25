/**
 * Where the Painting view's panels sit: in areas left, right and below the painting, each a column of groups; a group holds one or
 * more panels as tabs. A tab dragged onto a group joins it; dragged to the top or bottom of a group, it makes a new group there; dragged
 * to an edge of the view, it docks on that side; dropped anywhere else, it floats in a window of its own. A preview shows where it will
 * go while it is dragged. The splitters between groups and beside an area change their sizes. The layout can be saved as a
 * workspace and loaded again, and is kept between sessions (as text, by the view, through a command). On a small screen every shown
 * panel is a tab of one sheet under the painting.
 */
export type Area = "left" | "right" | "bottom";
export const AREAS: readonly Area[] = ["left", "right", "bottom"];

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
}

interface Group {
  panels: string[];
  active: string;
  /** Its height in a side area (its width below), px; 0: shares what is left. */
  size: number;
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

type Where = { kind: "group"; ref: GroupRef } | { kind: "before" | "after"; ref: GroupRef } | { kind: "area"; area: Area } | { kind: "float"; x: number; y: number };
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
      return { panels, active: panels.includes(g!.active as string) ? g!.active! : panels[0]!, size: clamp(Number(g!.size) || 0, 0, 4000) };
    };
    const areas = {} as Layout["areas"];
    for (const a of AREAS) {
      const src = r.areas?.[a];
      // (a size of 0: what its panels fit, as an area of the toolbox alone at first)
      const groups = (Array.isArray(src?.groups) ? src!.groups : []).map(group).filter((g): g is Group => !!g);
      const stripOnly = groups.length > 0 && groups.every((g) => g.panels.every((id) => this.byId.get(id)?.strip));
      const size = stripOnly && !r.sized ? 0 : Number(src?.size);
      areas[a] = { size: size === 0 ? 0 : clamp(size || (a === "bottom" ? 240 : 280), MIN_STRIP, 900), groups };
    }
    const floats = (Array.isArray(r.floats) ? r.floats : []).map((f) => {
      const g = group(f);
      const home = f.home && AREAS.includes(f.home.area) && Number.isInteger(f.home.i) ? { home: { area: f.home.area, i: Math.max(0, f.home.i) } } : {};
      return g ? { ...g, x: Number(f.x) || 80, y: Number(f.y) || 80, w: clamp(Number(f.w) || 280, MIN_STRIP, 1600), h: clamp(Number(f.h) || 360, MIN_STRIP, 1600), ...home } : null;
    }).filter((g): g is FloatGroup => !!g);
    const hidden = (Array.isArray(r.hidden) ? r.hidden : []).filter((id): id is string => typeof id === "string" && this.byId.has(id));
    const fixed = (Array.isArray(r.fixed) ? r.fixed : []).filter((id): id is string => typeof id === "string" && this.byId.has(id));
    const out: Layout = { v: 1, areas, floats, hidden, ...(fixed.length ? { fixed } : {}), ...(r.titles === false ? { titles: false } : {}), sized: true };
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
    for (const a of AREAS) this.layout.areas[a].groups = this.layout.areas[a].groups.filter((g) => g.panels.length);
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
   * one; a docked one keeps the size it had. Its window, or null (a panel locked in place). `giveBack` puts it back as it was.
   */
  borrow(id: string): HTMLElement | null {
    const p = this.byId.get(id);
    if (!p || this.isFixed(id)) return null;
    const hidden = !this.isShown(id), at = this.find(id);
    if (!hidden && at && "float" in at.ref) {
      const { x, y, w, h } = this.layout.floats[at.ref.float]!;
      this.borrowed.set(id, { hidden, box: { x, y, w, h } });
      return this.windowOf(id);
    }
    const r = hidden ? null : (p.el.closest<HTMLElement>("[data-g]") ?? p.el).getBoundingClientRect();
    this.borrowed.set(id, { hidden });
    this.apply([id], { kind: "float", x: 0, y: 0 });
    const g = this.find(id)?.g as FloatGroup | undefined;
    if (g && r && r.width > 0 && r.height > 0) {
      g.w = Math.round(r.width);
      g.h = Math.round(r.height);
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
    this.pins.delete(id);
    const at = this.find(id);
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
      const groups = area.groups.map((g, i) => ({ g, i })).filter(({ g }) => g.panels.some((id) => this.on(id)));
      el.hidden = !groups.length;
      if (!groups.length) continue;
      const c = document.createElement("div");
      c.className = "pt-dcol";
      groups.forEach(({ g, i }, k) => {
        if (k > 0) c.append(this.splitter(a, groups[k - 1]!.i, i));
        const ge = this.groupEl(g, { area: a, i });
        if (g.size > 0 && k < groups.length - 1) ge.style.flex = `0 0 ${g.size}px`;
        c.append(ge);
      });
      const size = `${this.areaSize(a)}px`;
      if (a === "bottom") c.style.height = size;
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
    const m = this.minOf(ids, a === "bottom"), least = a === "bottom" ? m.h : m.w;
    const fit = Math.max(0, ...ids.filter((id) => this.on(id)).map((id) => this.byId.get(id)?.fit?.(a === "bottom") ?? 0));
    return Math.round(clamp(area.size || fit || (a === "bottom" ? 240 : 280), least, 900));
  }
  private areaEl(a: Area): HTMLElement {
    return a === "left" ? this.o.left : a === "right" ? this.o.right : this.o.bottom;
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

  private splitter(a: Area, above: number, below: number): HTMLElement {
    const s = document.createElement("div");
    s.className = `pt-dsplit${a === "bottom" ? " is-across" : ""}`;
    s.dataset["split"] = `${a}:${above}:${below}`;
    s.setAttribute("aria-hidden", "true");
    return s;
  }
  private areaSplitter(a: Area): HTMLElement {
    const s = document.createElement("div");
    s.className = `pt-dsplit is-area${a === "bottom" ? "" : " is-across"}`;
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
  private resize: { kind: "split"; area: Area; a: number; b: number; start: number; sa: number; sb: number } | { kind: "area"; area: Area; start: number; size: number } | null = null;
  private pressed: { tab: string; group: GroupRef | null } | null = null;

  /** A press in the dock: a tab, a title bar, a group's bar or a splitter. True when the dock takes the gesture. */
  down(e: PointerEvent): boolean {
    const t = e.target as HTMLElement;
    if (e.button !== 0) return false;
    this.before = structuredClone(this.layout);
    if (t.closest("[data-close-tab], [data-dock-float], [data-dock-lock], [data-title-tools]")) return false;
    const split = t.closest<HTMLElement>("[data-split]");
    if (split) {
      const [a, above, below] = split.dataset["split"]!.split(":") as [Area, string, string];
      const els = [...this.areaEl(a).querySelectorAll<HTMLElement>(".pt-dgroup")];
      const ea = els.find((x) => x.dataset["g"] === `${a}:${above}`), eb = els.find((x) => x.dataset["g"] === `${a}:${below}`);
      const sizeOf = (el: HTMLElement | undefined): number => (el ? (a === "bottom" ? el.getBoundingClientRect().width : el.getBoundingClientRect().height) : 200);
      this.resize = { kind: "split", area: a, a: +above, b: +below, start: a === "bottom" ? e.clientX : e.clientY, sa: sizeOf(ea), sb: sizeOf(eb) };
      return true;
    }
    const aSplit = t.closest<HTMLElement>("[data-area-split]");
    if (aSplit) {
      const a = aSplit.dataset["areaSplit"] as Area;
      this.resize = { kind: "area", area: a, start: a === "bottom" ? e.clientY : e.clientX, size: this.areaSize(a) };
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

  pointerMove(e: PointerEvent): void {
    if (this.resize) {
      const r = this.resize;
      if (r.kind === "split") {
        const d = (r.area === "bottom" ? e.clientX : e.clientY) - r.start, area = this.layout.areas[r.area];
        const area0 = this.layout.areas[r.area], lo = (k: number): number => (r.area === "bottom" ? this.minOf(area0.groups[k]?.panels ?? [], true).w : this.minOf(area0.groups[k]?.panels ?? []).h);
        const a = clamp(r.sa + d, lo(r.a), r.sa + r.sb - lo(r.b));
        area.groups[r.a]!.size = Math.round(a);
        if (area.groups[r.b]!.size > 0) area.groups[r.b]!.size = Math.round(r.sa + r.sb - a);
      } else {
        const d = (r.area === "bottom" ? r.start - e.clientY : r.area === "left" ? e.clientX - r.start : r.start - e.clientX);
        const m = this.minOf(this.layout.areas[r.area].groups.flatMap((g) => g.panels), r.area === "bottom");
        this.layout.areas[r.area].size = Math.round(clamp(r.size + d, r.area === "bottom" ? m.h : m.w, 900));
      }
      this.render();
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
      const k = (y - r.top) / r.height;
      return k < 0.3 ? { kind: "before", ref } : k > 0.7 ? { kind: "after", ref } : { kind: "group", ref };
    }
    const stage = this.o.root.querySelector(".pt-stage")?.getBoundingClientRect() ?? root;
    if (x < stage.left + EDGE) return { kind: "area", area: "left" };
    if (x > stage.right - EDGE) return { kind: "area", area: "right" };
    if (y > stage.bottom - EDGE) return { kind: "area", area: "bottom" };
    return { kind: "float", x: x - root.left - 40, y: y - root.top - 14 };
  }

  private preview(t: Where, px: number, py: number): void {
    const root = this.o.root.getBoundingClientRect();
    let r: { left: number; top: number; width: number; height: number };
    if (t.kind === "group" || t.kind === "before" || t.kind === "after") {
      const el = this.o.root.querySelector<HTMLElement>(`.pt-dgroup[data-g="${"area" in t.ref ? `${t.ref.area}:${t.ref.i}` : `f:${t.ref.float}`}"]`)!;
      const b = el.getBoundingClientRect();
      r = t.kind === "group" ? b : t.kind === "before" ? { left: b.left, top: b.top, width: b.width, height: b.height / 2 } : { left: b.left, top: b.top + b.height / 2, width: b.width, height: b.height / 2 };
    } else if (t.kind === "area") {
      const s = this.o.root.querySelector(".pt-stage")!.getBoundingClientRect(), size = this.layout.areas[t.area].size;
      r = t.area === "left" ? { left: s.left, top: s.top, width: Math.min(size, s.width / 2), height: s.height } : t.area === "right" ? { left: s.right - Math.min(size, s.width / 2), top: s.top, width: Math.min(size, s.width / 2), height: s.height } : { left: s.left, top: s.bottom - Math.min(220, s.height / 2), width: s.width, height: Math.min(220, s.height / 2) };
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
      const list = this.layout.areas[t.ref.area].groups, at = list.indexOf(target!);
      list.splice(t.kind === "before" ? at : at + 1, 0, g);
    } else if (t.kind === "before" || t.kind === "after") {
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
