import type { PaintingAction } from "./actions";
import type { PaintMenuRow } from "./layers-panel";

/**
 * The Brush Preset History panel, as the original's: the brushes used last, newest at the top, each with its picture (48 px) and name;
 * a press picks one. The list keeps at most `limit` (10 at first, 1 to 100), and how a brush moves when it is used again is the history's
 * behaviour: it stays where it is (Static Positions, the first), goes to the top (Move to Top on Use), or rises past the one above it
 * once it has been used twice in a row of uses (Bubble Up on Repeated Use). Right-click: Forget the brush, Clear History, the behaviour,
 * and the number of brushes shown.
 */
export type PresetOrder = "static" | "top" | "bubble";
export const PRESET_ORDERS: readonly PresetOrder[] = ["static", "top", "bubble"];

/** The list as kept: brush ids, the top first. */
export interface PresetHistory {
  ids: string[];
  order: PresetOrder;
  limit: number;
}

export const cleanPresetHistory = (o: unknown, known: (id: string) => boolean): PresetHistory => {
  const r = (o && typeof o === "object" ? o : {}) as Partial<Record<keyof PresetHistory, unknown>>;
  const limit = typeof r.limit === "number" && Number.isFinite(r.limit) ? Math.max(1, Math.min(100, Math.round(r.limit))) : 10;
  const ids = Array.isArray(r.ids) ? [...new Set(r.ids.filter((x): x is string => typeof x === "string" && known(x)))].slice(0, limit) : [];
  return { ids, order: (PRESET_ORDERS as readonly unknown[]).includes(r.order) ? (r.order as PresetOrder) : "static", limit };
};

/**
 * A brush used (`id`), from the panel or from anywhere else: the list as the history's behaviour leaves it, and the row picked. A brush
 * not in the list goes on top (the bottom one drops off past the limit). `bubbling` holds the brushes marked to rise (for this session).
 */
export function usePreset(h: PresetHistory, id: string, bubbling: Set<string>): number {
  let at = h.ids.indexOf(id);
  if (at < 0) {
    h.ids.unshift(id);
    bubbling.delete(id);
    if (h.ids.length > h.limit) h.ids.length = h.limit;
    return 0;
  }
  if (h.order === "top") {
    h.ids.splice(at, 1);
    h.ids.unshift(id);
    return 0;
  }
  if (h.order === "bubble") at = bubble(h.ids, at, bubbling);
  return at;
}

/** The original's bubbling: a first use marks the brush; a second rises it past the first unmarked one above (marks cleared on the way). */
function bubble(ids: string[], at: number, marked: Set<string>): number {
  const id = ids[at]!;
  if (at === 0 || !marked.has(id)) {
    marked.add(id);
    return at;
  }
  marked.delete(id);
  let top = at - 1;
  for (; top >= 0; top--) {
    if (marked.has(ids[top]!)) marked.delete(ids[top]!);
    else break;
  }
  // (a run of marked ones rises together: the one above them moves below the brush)
  if (top < 0) return at;
  const [above] = ids.splice(top, 1);
  ids.splice(at, 0, above!);
  return at - 1;
}

export interface PresetHistoryCtx {
  el: HTMLElement;
  history(): PresetHistory;
  /** The row picked (the brush in use when it is in the list). */
  current(): number;
  name(id: string): string;
  picture(id: string): HTMLCanvasElement;
  run(action: PaintingAction, options?: Record<string, unknown>): void;
  /** The right-click menu, at a row (or the panel). */
  menu(anchor: HTMLElement, rows: readonly PaintMenuRow[]): void;
}

const esc = (s: string): string => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export function createPresetHistoryPanel(c: PresetHistoryCtx): { draw(): void } {
  function draw(): void {
    const h = c.history(), cur = c.current();
    c.el.innerHTML = `<ul class="pt-presets" role="listbox" aria-label="Brush preset history">${h.ids
      .map((id, i) => `<li role="option" class="pt-preset-row${i === cur ? " is-active" : ""}" data-brush-preset="${esc(id)}" aria-selected="${i === cur}"><span class="pt-preset-pic"></span><span class="pt-preset-name">${esc(c.name(id))}</span></li>`)
      .join("")}</ul>`;
    for (const li of c.el.querySelectorAll<HTMLElement>("[data-brush-preset]")) li.querySelector(".pt-preset-pic")!.append(c.picture(li.dataset["brushPreset"]!));
  }
  // commands: painting.presetHistory (a brush pressed: picked, and the list ordered as its behaviour says)
  c.el.addEventListener("click", (e) => {
    const li = (e.target as HTMLElement).closest<HTMLElement>("[data-brush-preset]");
    if (li) c.run("presetHistory", { pick: li.dataset["brushPreset"] });
  });
  // commands: painting.presetHistory (the right-click menu: forget, clear, behaviour, number shown)
  c.el.addEventListener("contextmenu", (e) => {
    e.preventDefault();
    const h = c.history(), li = (e.target as HTMLElement).closest<HTMLElement>("[data-brush-preset]") ?? undefined;
    const row = (name: string, options: Record<string, unknown>, more: Partial<PaintMenuRow> = {}): PaintMenuRow => ({ name, icon: "", hint: "", does: ["presetHistory", options], ...more });
    const order = (o: PresetOrder, name: string): PaintMenuRow => row(name, { order: o }, { checked: h.order === o });
    c.menu(li ?? c.el, [
      ...(li ? [row(`Forget "${c.name(li.dataset["brushPreset"]!)}"`, { forget: li.dataset["brushPreset"] })] : []),
      row("Clear History", { clear: true }),
      { name: "History Behavior:", icon: "", hint: "", heading: true },
      order("static", "Static Positions"),
      order("top", "Move to Top on Use"),
      order("bubble", "Bubble Up on Repeated Use"),
      row("Configure Number of Brushes Shown...", { askLimit: true }, { sep: true }),
    ]);
  });
  return { draw };
}
