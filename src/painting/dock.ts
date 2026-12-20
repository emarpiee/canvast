/**
 * Where the Painting view's panels sit: in areas left, right and below the painting, each a column of groups; a group holds one or
 * more panels as tabs. A tab dragged onto a group joins it; dragged to the top or bottom of a group, it makes a new group there; dragged
 * to an edge of the view, it docks on that side; dropped anywhere else, it floats in a window of its own. A preview shows where it will
 * go while it is dragged. The splitters between groups and beside an area change their sizes. The layout can be locked, saved as a
 * workspace and loaded again, and is kept between sessions (as text, by the view, through a command). On a small screen every shown
 * panel is a tab of one sheet under the painting.
 */
export type Area = "left" | "right" | "bottom";
export const AREAS: readonly Area[] = ["left", "right", "bottom"];

export interface DockPanel {
  id: string;
  title: string;
  /** A narrow strip of buttons (the toolbox): its own slim column at the area's outer edge. */
  slim?: boolean;
  el: HTMLElement;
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
}
export interface Layout {
  v: 1;
  areas: Record<Area, { size: number; groups: Group[] }>;
  floats: FloatGroup[];
  hidden: string[];
  locked: boolean;
}

type Where = { kind: "group"; ref: GroupRef } | { kind: "before" | "after"; ref: GroupRef } | { kind: "area"; area: Area } | { kind: "float"; x: number; y: number };
type GroupRef = { area: Area; i: number } | { float: number };

const MIN_W = 200;
const MIN_H = 90;
const EDGE = 44;
const DRAG_PX = 5;

const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v));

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
}

export class Dock {
  private layout: Layout;
  private readonly byId = new Map<string, DockPanel>();
  private readonly holder = document.createElement("div");
  private readonly floatLayer = document.createElement("div");
  private readonly drop = document.createElement("div");
  private peeked: { id: string; pop: HTMLElement } | null = null;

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
      areas[a] = { size: clamp(Number(src?.size) || (a === "bottom" ? 240 : 280), MIN_W, 900), groups: (Array.isArray(src?.groups) ? src!.groups : []).map(group).filter((g): g is Group => !!g) };
    }
    const floats = (Array.isArray(r.floats) ? r.floats : []).map((f) => {
      const g = group(f);
      return g ? { ...g, x: Number(f.x) || 80, y: Number(f.y) || 80, w: clamp(Number(f.w) || 280, MIN_W, 1600), h: clamp(Number(f.h) || 360, MIN_H, 1600) } : null;
    }).filter((g): g is FloatGroup => !!g);
    const hidden = (Array.isArray(r.hidden) ? r.hidden : []).filter((id): id is string => typeof id === "string" && this.byId.has(id));
    const out: Layout = { v: 1, areas, floats, hidden, locked: r.locked === true };
    // (a panel the saved layout does not know, a new one, goes where the default puts it)
    for (const id of this.byId.keys()) if (!seen.has(id)) this.place(out, id, this.defaultPlace(id));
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
  get locked(): boolean {
    return this.layout.locked;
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
  lock(on: boolean): void {
    this.layout.locked = on;
    this.render();
  }
  isShown(id: string): boolean {
    return !this.layout.hidden.includes(id);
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
    if (to.float) where = { kind: "float", x: to.x ?? 120, y: to.y ?? 120 };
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
    this.prune();
    const narrow = this.o.narrow();
    for (const p of this.byId.values()) this.holder.append(p.el);
    this.o.root.classList.toggle("is-dock-locked", this.layout.locked);
    for (const a of AREAS) this.areaEl(a).replaceChildren();
    this.floatLayer.replaceChildren();
    if (narrow) {
      // (a small screen: every shown panel a tab of one sheet under the painting)
      const ids = [...this.byId.keys()].filter((id) => this.isShown(id) && !this.byId.get(id)!.slim);
      const keep = this.layout.areas.bottom.groups[0]?.active;
      if (ids.length) this.o.bottom.append(this.groupEl({ panels: ids, active: ids.includes(keep ?? "") ? keep! : ids[0]!, size: 0 }, null));
      for (const a of AREAS) this.areaEl(a).hidden = a !== "bottom" || !ids.length;
      return;
    }
    for (const a of AREAS) {
      const el = this.areaEl(a), area = this.layout.areas[a];
      const groups = area.groups.map((g, i) => ({ g, i })).filter(({ g }) => g.panels.some((id) => this.isShown(id)));
      el.hidden = !groups.length;
      if (!groups.length) continue;
      const slim = groups.filter(({ g }) => g.panels.every((id) => this.byId.get(id)?.slim));
      const wide = groups.filter((x) => !slim.includes(x));
      const col = (list: typeof groups, isSlim: boolean): HTMLElement => {
        const c = document.createElement("div");
        c.className = `pt-dcol${isSlim ? " is-slim" : ""}`;
        list.forEach(({ g, i }, k) => {
          if (k > 0) c.append(this.splitter(a, list[k - 1]!.i, i));
          const ge = this.groupEl(g, { area: a, i });
          if (g.size > 0 && k < list.length - 1) ge.style.flex = `0 0 ${g.size}px`;
          c.append(ge);
        });
        return c;
      };
      const parts: HTMLElement[] = [];
      if (slim.length) parts.push(col(slim, true));
      if (wide.length) {
        const w = col(wide, false);
        if (a === "bottom") w.style.height = `${area.size}px`;
        else w.style.width = `${area.size}px`;
        parts.push(w);
      }
      if (a === "right") parts.reverse();
      if (wide.length) parts.splice(a === "right" ? 0 : parts.length, 0, this.areaSplitter(a));
      el.append(...(a === "right" ? parts : parts));
    }
    this.layout.floats.forEach((g, f) => {
      if (!g.panels.some((id) => this.isShown(id))) return;
      const win = document.createElement("div");
      win.className = "pt-float";
      win.dataset["float"] = String(f);
      win.style.left = `${g.x}px`;
      win.style.top = `${g.y}px`;
      win.style.width = `${g.w}px`;
      win.style.height = `${g.h}px`;
      win.append(this.groupEl(g, { float: f }));
      const grip = document.createElement("div");
      grip.className = "pt-float-grip";
      grip.dataset["floatGrip"] = String(f);
      win.append(grip);
      this.floatLayer.append(win);
    });
  }
  private areaEl(a: Area): HTMLElement {
    return a === "left" ? this.o.left : a === "right" ? this.o.right : this.o.bottom;
  }

  private groupEl(g: Group, ref: GroupRef | null): HTMLElement {
    const shown = g.panels.filter((id) => this.isShown(id));
    const active = shown.includes(g.active) ? g.active : shown[0]!;
    const sec = document.createElement("section");
    const slim = shown.every((id) => this.byId.get(id)?.slim);
    sec.className = `pt-dgroup${slim ? " is-slim" : ""}`;
    if (ref) sec.dataset["g"] = "area" in ref ? `${ref.area}:${ref.i}` : `f:${ref.float}`;
    const tabs = document.createElement("div");
    tabs.className = "pt-dtabs";
    tabs.setAttribute("role", "tablist");
    tabs.dataset["dragGroup"] = "";
    for (const id of shown) {
      const p = this.byId.get(id)!;
      const b = document.createElement("button");
      b.type = "button";
      b.className = "pt-dtab";
      b.setAttribute("role", "tab");
      b.setAttribute("aria-selected", String(id === active));
      b.dataset["tab"] = id;
      b.dataset["testid"] = `painting-tab-${id}`;
      b.title = this.layout.locked ? p.title : `${p.title}: drag to move it; double-click to float or dock it`;
      b.textContent = slim ? "" : p.title;
      if (slim) b.innerHTML = `<span class="pt-dgrip" aria-hidden="true">${this.o.icon("gripHorizontal")}</span>`;
      b.setAttribute("aria-label", p.title);
      tabs.append(b);
    }
    const fill = document.createElement("span");
    fill.className = "pt-dtabs-fill";
    tabs.append(fill);
    if (!slim) {
      const x = document.createElement("button");
      x.type = "button";
      x.className = "pt-btn pt-dclose";
      x.dataset["closeTab"] = active;
      x.setAttribute("aria-label", `Close ${this.byId.get(active)!.title}`);
      x.title = `Close ${this.byId.get(active)!.title} (Panels on the bar shows it again)`;
      x.innerHTML = this.o.icon("x");
      tabs.append(x);
    }
    const body = document.createElement("div");
    body.className = "pt-dbody";
    body.setAttribute("role", "tabpanel");
    body.dataset["testid"] = `painting-panel-${active}`;
    body.append(this.byId.get(active)!.el);
    sec.append(tabs, body);
    return sec;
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

  private drag: { ids: string[]; from: GroupRef | null; x: number; y: number; started: boolean; ghost: HTMLElement | null; target: Where | null } | null = null;
  private resize: { kind: "split"; area: Area; a: number; b: number; start: number; sa: number; sb: number } | { kind: "area"; area: Area; start: number; size: number } | { kind: "float"; f: number; x: number; y: number; w: number; h: number } | null = null;
  private pressed: { tab: string; group: GroupRef | null } | null = null;

  /** A press in the dock: a tab, a group's bar, a splitter or a window's corner. True when the dock takes the gesture. */
  down(e: PointerEvent): boolean {
    const t = e.target as HTMLElement;
    if (e.button !== 0) return false;
    const close = t.closest<HTMLElement>("[data-close-tab]");
    if (close) return false;
    const split = t.closest<HTMLElement>("[data-split]");
    if (split && !this.layout.locked) {
      const [a, above, below] = split.dataset["split"]!.split(":") as [Area, string, string];
      const area = this.layout.areas[a], ga = area.groups[+above]!, gb = area.groups[+below]!;
      const els = [...this.areaEl(a).querySelectorAll<HTMLElement>(".pt-dgroup")];
      const ea = els.find((x) => x.dataset["g"] === `${a}:${above}`), eb = els.find((x) => x.dataset["g"] === `${a}:${below}`);
      const sizeOf = (el: HTMLElement | undefined): number => (el ? (a === "bottom" ? el.getBoundingClientRect().width : el.getBoundingClientRect().height) : 200);
      this.resize = { kind: "split", area: a, a: +above, b: +below, start: a === "bottom" ? e.clientX : e.clientY, sa: sizeOf(ea), sb: sizeOf(eb) };
      void ga;
      void gb;
      return true;
    }
    const aSplit = t.closest<HTMLElement>("[data-area-split]");
    if (aSplit && !this.layout.locked) {
      const a = aSplit.dataset["areaSplit"] as Area;
      this.resize = { kind: "area", area: a, start: a === "bottom" ? e.clientY : e.clientX, size: this.layout.areas[a].size };
      return true;
    }
    const grip = t.closest<HTMLElement>("[data-float-grip]");
    if (grip) {
      const f = +grip.dataset["floatGrip"]!, g = this.layout.floats[f]!;
      this.resize = { kind: "float", f, x: e.clientX, y: e.clientY, w: g.w, h: g.h };
      return true;
    }
    const bar = t.closest<HTMLElement>("[data-drag-group]");
    if (!bar) return false;
    const gEl = bar.closest<HTMLElement>("[data-g]");
    const ref = gEl ? this.refOf(gEl.dataset["g"]!) : null;
    const tab = t.closest<HTMLElement>("[data-tab]")?.dataset["tab"];
    const g = ref ? this.groupAt(this.layout, ref) : null;
    if (tab) this.pressed = { tab, group: ref };
    if (this.layout.locked || !g) return !!tab;
    this.drag = { ids: tab ? [tab] : g.panels.filter((id) => this.isShown(id)), from: ref, x: e.clientX, y: e.clientY, started: false, ghost: null, target: null };
    return true;
  }
  private refOf(s: string): GroupRef {
    const [a, i] = s.split(":");
    return a === "f" ? { float: +i! } : { area: a as Area, i: +i! };
  }

  pointerMove(e: PointerEvent): void {
    if (this.resize) {
      const r = this.resize;
      if (r.kind === "split") {
        const d = (r.area === "bottom" ? e.clientX : e.clientY) - r.start, area = this.layout.areas[r.area];
        const a = clamp(r.sa + d, MIN_H, r.sa + r.sb - MIN_H);
        area.groups[r.a]!.size = Math.round(a);
        if (area.groups[r.b]!.size > 0) area.groups[r.b]!.size = Math.round(r.sa + r.sb - a);
      } else if (r.kind === "area") {
        const d = (r.area === "bottom" ? r.start - e.clientY : r.area === "left" ? e.clientX - r.start : r.start - e.clientX);
        this.layout.areas[r.area].size = Math.round(clamp(r.size + d, MIN_W, 900));
      } else {
        const g = this.layout.floats[r.f]!;
        g.w = Math.round(clamp(r.w + e.clientX - r.x, MIN_W, 1600));
        g.h = Math.round(clamp(r.h + e.clientY - r.y, MIN_H, 1600));
      }
      this.render();
      return;
    }
    const d = this.drag;
    if (!d) return;
    if (!d.started) {
      if (Math.hypot(e.clientX - d.x, e.clientY - d.y) < DRAG_PX) return;
      d.started = true;
      d.ghost = document.createElement("div");
      d.ghost.className = "pt-dghost";
      d.ghost.textContent = d.ids.map((id) => this.byId.get(id)!.title).join(", ");
      this.o.root.append(d.ghost);
    }
    const root = this.o.root.getBoundingClientRect();
    d.ghost!.style.left = `${e.clientX - root.left + 12}px`;
    d.ghost!.style.top = `${e.clientY - root.top + 12}px`;
    d.target = this.targetAt(e.clientX, e.clientY);
    this.preview(d.target, e.clientX, e.clientY);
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
    if (d?.started && d.target) {
      this.apply(d.ids, d.target);
      return true;
    }
    if (pressed) {
      const g = pressed.group ? this.groupAt(this.layout, pressed.group) : this.layout.areas.bottom.groups[0];
      const narrow = this.o.narrow();
      if (narrow) {
        // (the small screen's sheet: the tab picked is the one kept in front)
        const b = this.layout.areas.bottom;
        if (!b.groups[0]) b.groups.unshift({ panels: [], active: pressed.tab, size: 0 });
        b.groups[0]!.active = pressed.tab;
      } else if (g) g.active = pressed.tab;
      this.render();
      this.o.shown?.(pressed.tab);
      this.changed();
      return true;
    }
    void e;
    return !!d;
  }
  /** A double-click on a tab or a group's bar: a docked group floats, a floating one docks on the right. */
  dblclick(e: MouseEvent): boolean {
    if (this.layout.locked) return false;
    const gEl = (e.target as HTMLElement).closest<HTMLElement>("[data-g]");
    if (!gEl || !(e.target as HTMLElement).closest("[data-drag-group]")) return false;
    const ref = this.refOf(gEl.dataset["g"]!), g = this.groupAt(this.layout, ref);
    if (!g) return false;
    const ids = g.panels.slice();
    if ("float" in ref) this.apply(ids, { kind: "area", area: "right" });
    else {
      const r = gEl.getBoundingClientRect(), root = this.o.root.getBoundingClientRect();
      this.apply(ids, { kind: "float", x: r.left - root.left - 40, y: r.top - root.top + 20 });
    }
    return true;
  }

  private targetAt(x: number, y: number): Where {
    const root = this.o.root.getBoundingClientRect();
    for (const el of this.o.root.querySelectorAll<HTMLElement>(".pt-dgroup[data-g]")) {
      const r = el.getBoundingClientRect();
      if (x < r.left || x > r.right || y < r.top || y > r.bottom) continue;
      const ref = this.refOf(el.dataset["g"]!), bar = el.querySelector(".pt-dtabs")!.getBoundingClientRect();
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
    else if (t.kind === "float") this.layout.floats.push({ ...g, x: Math.max(0, Math.round(t.x)), y: Math.max(0, Math.round(t.y)), w: 280, h: 360 });
    this.layout.hidden = this.layout.hidden.filter((h) => !ids.includes(h));
    this.render();
    for (const id of ids) this.o.shown?.(id);
    this.changed();
  }

  // ---- a panel under the pointer for a moment (the panel pie)

  /** Show a panel at the pointer until the pointer leaves it; it then goes back to its place (or stays hidden, as it was). */
  peek(id: string, x: number, y: number): void {
    const p = this.byId.get(id);
    if (!p) return;
    this.unpeek();
    const pop = document.createElement("div");
    pop.className = "pt-under";
    pop.dataset["testid"] = "painting-under";
    const root = this.o.root.getBoundingClientRect();
    pop.style.left = `${clamp(x - root.left - 140, 8, root.width - 300)}px`;
    pop.style.top = `${clamp(y - root.top - 24, 8, root.height - 200)}px`;
    const title = document.createElement("div");
    title.className = "pt-under-title";
    title.textContent = p.title;
    pop.append(title, p.el);
    this.o.root.append(pop);
    this.peeked = { id, pop };
    this.o.shown?.(id);
    // view-state: (the panel goes back to its place once the pointer leaves it)
    pop.addEventListener("pointerleave", () => this.unpeek());
  }
  unpeek(): void {
    if (!this.peeked) return;
    this.peeked.pop.remove();
    this.peeked = null;
    this.render();
  }
}
