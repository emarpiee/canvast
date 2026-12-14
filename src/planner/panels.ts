import { setSetting } from "../commands/settings-commands";
import { colGripHtml, wireColGrip } from "../ui/col-grip";
import { esc } from "../ui/format";
import { ICONS } from "../ui/icons";
import { openMoreMenu } from "../ui/more-menu";
import type { SettingsStore } from "../settings/settings";

/**
 * The Notes view's panels as Obsidian's sidebars: the Sidebar, the Notes list and the Properties sit in a dock on either side of the notes.
 * Each can be hidden, moved to the other side (its ⇄, or dragged by its head onto the other dock or before another panel), and the panels
 * of one side combined into tabs (one shows at a time) or set side by side. Each keeps its width; the layout is kept on this device.
 */

export type PanelId = "side" | "list" | "props";
type Side = "left" | "right";
interface Layout {
  left: PanelId[];
  right: PanelId[];
  hidden: PanelId[];
  /** A side's panels as tabs (one shows) rather than side by side. */
  tabs: Record<Side, boolean>;
  /** The tab shown on a side in tabs. */
  active: Record<Side, PanelId | null>;
}
const ALL: readonly PanelId[] = ["side", "list", "props"];
const NAMES: Readonly<Record<PanelId, string>> = { side: "Sidebar", list: "Notes list", props: "Properties" };
const ICON: Readonly<Record<PanelId, string>> = { side: ICONS.panelLeft, list: ICONS.layoutList, props: ICONS.panelRight };
const GRIPS: Readonly<Record<PanelId, string>> = { side: "notes-side", list: "notes-list", props: "notes-details" };
const DEFAULT: Layout = { left: ["side", "list"], right: ["props"], hidden: [], tabs: { left: false, right: false }, active: { left: null, right: null } };
const PANEL_TYPE = "application/x-canvast-panel";

/** The layout as saved, made whole: every panel once, on a side; what is not known is left out. */
function readLayout(text: string): Layout {
  let o: Partial<Layout> = {};
  try {
    o = text ? (JSON.parse(text) as Partial<Layout>) : {};
  } catch { /* (the default) */ }
  const seen = new Set<PanelId>();
  const side = (v: unknown): PanelId[] => (Array.isArray(v) ? v.filter((x): x is PanelId => ALL.includes(x as PanelId) && !seen.has(x as PanelId) && !!seen.add(x as PanelId)) : []);
  const left = side(o.left), right = side(o.right);
  for (const p of ALL) if (!seen.has(p)) (DEFAULT.left.includes(p) ? left : right).push(p);
  const hidden = Array.isArray(o.hidden) ? o.hidden.filter((x): x is PanelId => ALL.includes(x)) : [];
  const pick = (s: Side, list: PanelId[]): PanelId | null => (o.active?.[s] && list.includes(o.active[s]!) ? o.active[s]! : null);
  return { left, right, hidden, tabs: { left: !!o.tabs?.left, right: !!o.tabs?.right }, active: { left: pick("left", left), right: pick("right", right) } };
}

export class NotesPanels {
  private layout: Layout;
  private readonly box: Record<PanelId, HTMLElement>;
  private readonly grip: Record<PanelId, Record<Side, HTMLElement>>;
  private readonly dock: Record<Side, HTMLElement>;

  constructor(
    private readonly page: HTMLElement,
    content: Record<PanelId, HTMLElement>,
    private readonly settings: SettingsStore,
    /** The Properties shown (asked for, with a note to show). */
    private readonly propsOn: () => boolean,
    /** The Properties asked for or not (its own toggle on the bar). */
    private readonly setProps: (on: boolean) => void,
  ) {
    this.layout = readLayout(settings.get("planner.panels"));
    const area = page.querySelector<HTMLElement>(".pl-tabs-area")!;
    const dock = (side: Side): HTMLElement => {
      const d = document.createElement("div");
      d.className = "pl-dock";
      d.dataset["dock"] = side;
      return d;
    };
    this.dock = { left: dock("left"), right: dock("right") };
    area.before(this.dock.left);
    area.after(this.dock.right);
    const widths = (): Record<string, number> => settings.get("planner.widths");
    this.box = {} as Record<PanelId, HTMLElement>;
    this.grip = {} as Record<PanelId, Record<Side, HTMLElement>>;
    for (const p of ALL) {
      const box = document.createElement("section");
      box.className = "pl-panel";
      box.dataset["panel"] = p;
      box.append(content[p]);
      this.box[p] = box;
      // (two edges, one for each side it may stand on: its outer edge is never the one dragged)
      const make = (side: Side): HTMLElement => {
        const t = document.createElement("template");
        t.innerHTML = colGripHtml(`Resize the ${NAMES[p]}`, `data-panel-grip="${p}"`);
        const g = t.content.firstElementChild as HTMLElement;
        const id = GRIPS[p];
        wireColGrip(g, {
          column: box, side: side === "left" ? "right" : "left", min: 160, max: 0.5, width: widths()[id] ?? null,
          set: (w) => {
            const all = { ...widths() };
            if (w === null) delete all[id];
            else all[id] = w;
            void setSetting("planner.widths", all);
          },
        });
        return g;
      };
      this.grip[p] = { left: make("left"), right: make("right") };
    }
    this.wire();
    this.arrange();
  }

  /** Whether a panel shows now. */
  shows(p: PanelId): boolean {
    return !this.layout.hidden.includes(p) && (p !== "props" || this.propsOn());
  }

  /** Hide or show a panel (the Properties by its own toggle). */
  show(p: PanelId, on: boolean): void {
    if (p === "props") return this.setProps(on);
    this.layout.hidden = this.layout.hidden.filter((x) => x !== p).concat(on ? [] : [p]);
    this.save();
  }

  /** Put a panel on a side, before another panel there (none: at its end). */
  move(p: PanelId, side: Side, before: PanelId | null = null): void {
    const l = this.layout;
    l.left = l.left.filter((x) => x !== p);
    l.right = l.right.filter((x) => x !== p);
    const list = l[side];
    const at = before ? list.indexOf(before) : -1;
    list.splice(at < 0 ? list.length : at, 0, p);
    if (l.tabs[side]) l.active[side] = p;
    if (p !== "props") l.hidden = l.hidden.filter((x) => x !== p);
    this.save();
  }

  /** A side's panels as tabs, or side by side. */
  combine(side: Side, on: boolean): void {
    this.layout.tabs[side] = on;
    this.save();
  }

  /** Back to the Sidebar and the list on the left, the Properties on the right, side by side. */
  reset(): void {
    this.layout = readLayout("");
    this.save();
  }

  private save(): void {
    void setSetting("planner.panels", JSON.stringify(this.layout));
    this.arrange();
  }

  /** Each panel put in its dock, in its order, with its edge on the notes' side; a side in tabs shows its tabs and one panel. */
  arrange(): void {
    for (const side of ["left", "right"] as const) {
      const d = this.dock[side];
      const shown = this.layout[side].filter((p) => this.shows(p));
      const tabs = this.layout.tabs[side] && shown.length > 1;
      const active = tabs ? (shown.includes(this.layout.active[side]!) ? this.layout.active[side]! : shown[0]!) : null;
      const parts: HTMLElement[] = [];
      for (const p of this.layout[side]) {
        const on = shown.includes(p) && (!tabs || p === active);
        this.box[p].hidden = !on;
        this.box[p].querySelector(":scope > .pl-panel-head")?.remove();
        if (!tabs) this.box[p].prepend(this.head([p], p, side));
        const g = this.grip[p][side];
        g.hidden = !on;
        if (tabs) {
          parts.push(this.box[p]);
          continue;
        }
        parts.push(...(side === "left" ? [this.box[p], g] : [g, this.box[p]]));
      }
      if (tabs) {
        const stack = document.createElement("div");
        stack.className = "pl-dock-stack";
        stack.append(this.head(shown, active!, side), ...parts);
        const g = this.grip[active!][side];
        d.replaceChildren(...(side === "left" ? [stack, g] : [g, stack]));
      } else d.replaceChildren(...parts);
      d.classList.toggle("is-empty", !shown.length);
    }
  }

  /** A panel's head (its name, ⇄ to the other side, × to hide), or a side's tabs (each a panel, the shown one's buttons after them). */
  private head(panels: readonly PanelId[], active: PanelId, side: Side): HTMLElement {
    const h = document.createElement("header");
    h.className = "pl-panel-head";
    const other = side === "left" ? "right" : "left";
    h.innerHTML = `<div class="pl-panel-tabs" role="tablist">${panels.map((p) => `<button type="button" role="tab" class="pl-panel-tab" draggable="true" data-panel-tab="${p}" data-view-state aria-selected="${p === active}" title="${esc(NAMES[p])}: drag to move it">${ICON[p]}<span>${esc(NAMES[p])}</span></button>`).join("")}</div>
      <button type="button" class="layer-btn" data-panel-move="${active}" data-view-state aria-label="Move ${esc(NAMES[active])} to the ${other}" title="To the ${other} side">${ICONS.arrowLeftRight}</button><button type="button" class="layer-btn" data-panel-hide="${active}" data-view-state aria-label="Hide ${esc(NAMES[active])}" title="Hide it">${ICONS.x}</button>`;
    return h;
  }

  /** The Panels menu: each panel shown or not, each side in tabs or not, the layout back to its start. */
  menu(anchor: HTMLElement): void {
    openMoreMenu(anchor, [
      ...ALL.map((p) => ({ label: NAMES[p], icon: ICON[p], hint: this.shows(p) ? "Shown: hide it" : "Hidden: show it", checked: p === "props" ? this.propsOn() : !this.layout.hidden.includes(p), command: "settings.set", run: () => this.show(p, p === "props" ? !this.propsOn() : this.layout.hidden.includes(p)) })),
      ...(["left", "right"] as const).map((s, i) => ({ label: s === "left" ? "Left as tabs" : "Right as tabs", icon: ICONS.panelTop, hint: "Its panels as tabs, one at a time", checked: this.layout.tabs[s], ...(i === 0 ? { sep: true } : {}), command: "settings.set", run: () => this.combine(s, !this.layout.tabs[s]) })),
      { label: "Reset panels", icon: ICONS.undo, hint: "Sidebar and list left, Properties right", sep: true, command: "settings.set", run: () => this.reset() },
    ], "Panels");
  }

  private wire(): void {
    let dragged: PanelId | null = null;
    // view-state: (a panel's head: a tab shows its panel, ⇄ moves it to the other side, × hides it; the layout is kept by settings.set)
    this.page.addEventListener("click", (e) => {
      const t = e.target as HTMLElement;
      const tab = t.closest<HTMLElement>("[data-panel-tab]");
      const side = t.closest<HTMLElement>("[data-dock]")?.dataset["dock"] as Side | undefined;
      if (tab && side) return void ((this.layout.active[side] = tab.dataset["panelTab"] as PanelId), this.save());
      const mv = t.closest<HTMLElement>("[data-panel-move]");
      if (mv && side) return this.move(mv.dataset["panelMove"] as PanelId, side === "left" ? "right" : "left");
      const hide = t.closest<HTMLElement>("[data-panel-hide]");
      if (hide) return this.show(hide.dataset["panelHide"] as PanelId, false);
    });
    // view-state: (a panel's head dragged: onto a dock, or before another panel's head, it moves there)
    this.page.addEventListener("dragstart", (e) => {
      const tab = (e.target as HTMLElement).closest?.<HTMLElement>("[data-panel-tab]");
      if (!tab || !e.dataTransfer) return;
      dragged = tab.dataset["panelTab"] as PanelId;
      e.dataTransfer.setData(PANEL_TYPE, dragged);
      e.dataTransfer.effectAllowed = "move";
      this.page.classList.add("is-moving-panel");
    });
    // view-state: (the drag over: the docks show as places again)
    this.page.addEventListener("dragend", () => ((dragged = null), this.page.classList.remove("is-moving-panel")));
    // view-state: (where a panel would go, shown while it is held over a dock)
    this.page.addEventListener("dragover", (e) => {
      if (!dragged || !(e.target as HTMLElement).closest?.("[data-dock]")) return;
      e.preventDefault();
      e.dataTransfer!.dropEffect = "move";
    });
    // view-state: (let go on a dock: the panel goes there, before the panel whose head it was let go on)
    this.page.addEventListener("drop", (e) => {
      const d = (e.target as HTMLElement).closest?.<HTMLElement>("[data-dock]");
      if (!dragged || !d) return;
      e.preventDefault();
      const before = (e.target as HTMLElement).closest<HTMLElement>("[data-panel-tab]")?.dataset["panelTab"] as PanelId | undefined;
      const onto = (e.target as HTMLElement).closest<HTMLElement>(".pl-panel")?.dataset["panel"] as PanelId | undefined;
      const p = dragged;
      dragged = null;
      this.page.classList.remove("is-moving-panel");
      this.move(p, d.dataset["dock"] as Side, before && before !== p ? before : onto && onto !== p ? onto : null);
    });
  }
}
