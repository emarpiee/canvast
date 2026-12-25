/**
 * Configure Toolbars, as the original's: the toolbar's actions in two lists, Available actions and Current actions, moved between them
 * with the arrow buttons and put in order with Up and Down; a separator is an item too. OK keeps the order, Defaults brings back the
 * bar as it comes. The painting's bar keeps its own groups (File, History, Menus, Brush, Mirror painting, Values) as items of the list.
 */
import { ACTION_IDS, PAINTING_ACTIONS, type PaintingAction } from "./actions";
import type { ImageWindowCtx } from "./image-windows";

/** The bar's own groups, in the order they come. */
export const BAR_GROUPS = [
  ["file", "File"],
  ["history", "History"],
  ["menus", "Menus"],
  ["brush", "Brush"],
  ["mirror", "Mirror painting"],
  ["values", "Opacity and size"],
] as const;
export const BAR_DEFAULT: readonly string[] = BAR_GROUPS.map(([g]) => `g:${g}`);
export const SEPARATOR = "sep";

/** An action can sit on the bar when it needs nothing more than a press. */
export const barActions = (): PaintingAction[] =>
  ACTION_IDS.filter((a) => {
    const s = PAINTING_ACTIONS[a] as { options?: ReadonlyArray<{ required?: boolean }> };
    return !(s.options ?? []).some((o) => o.required);
  });

/** A kept bar, cleaned: known groups and actions once each, separators anywhere (null: none kept, the bar as it comes). */
export function cleanBar(v: unknown): string[] | null {
  if (!Array.isArray(v)) return null;
  const ok = new Set<string>([...BAR_DEFAULT, ...barActions().map((a) => `a:${a}`)]), seen = new Set<string>();
  return v.filter((x): x is string => typeof x === "string" && (x === SEPARATOR || (ok.has(x) && !seen.has(x) && !!seen.add(x)))).slice(0, 200);
}

export const itemName = (it: string): string => {
  if (it === SEPARATOR) return "--- separator ---";
  if (it.startsWith("g:")) return BAR_GROUPS.find(([g]) => g === it.slice(2))?.[1] ?? it;
  return PAINTING_ACTIONS[it.slice(2) as PaintingAction]?.title ?? it;
};
const itemIcon = (it: string): string => (it.startsWith("a:") ? PAINTING_ACTIONS[it.slice(2) as PaintingAction]?.icon ?? "" : it.startsWith("g:") ? "layoutGrid" : "");

const esc = (s: string): string => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export function openToolbarConfig(ctx: ImageWindowCtx, now: readonly string[]): void {
  document.querySelector<HTMLDialogElement>("dialog.pt-image-dlg")?.close();
  const dlg = ctx.dialog({
    className: "confirm pt-selop-dlg pt-image-dlg pt-resman",
    testid: "painting-toolbars",
    titleId: "pt-image-title",
    html: `<h2 id="pt-image-title">Configure Toolbars</h2>
      <div class="adj-row has-select"><label class="adj-label" for="pt-tb-bar">Toolbar</label><select id="pt-tb-bar" data-native><option>Painting</option></select></div>
      <div class="pt-tb-lists">
        <section class="pt-resman-list"><label class="adj-label" for="pt-tb-find">Available actions</label><input type="search" id="pt-tb-find" class="prompt-input" data-tb-find aria-label="Filter available actions" placeholder="Filter"><div class="choice-list pt-tb-list" role="listbox" aria-label="Available actions" data-tb-avail></div></section>
        <div class="pt-tb-moves"><button type="button" class="pt-btn" data-tb-add aria-label="Add to the toolbar" title="Add to the toolbar">${ctx.icon("arrowRight")}</button><button type="button" class="pt-btn" data-tb-remove aria-label="Remove from the toolbar" title="Remove from the toolbar">${ctx.icon("arrowLeft")}</button><button type="button" class="pt-btn" data-tb-up aria-label="Move up" title="Move up">${ctx.icon("arrowUp")}</button><button type="button" class="pt-btn" data-tb-down aria-label="Move down" title="Move down">${ctx.icon("arrowDown")}</button></div>
        <section class="pt-resman-list"><span class="adj-label">Current actions</span><div class="choice-list pt-tb-list" role="listbox" aria-label="Current actions" data-tb-current></div></section>
      </div>
      <div class="confirm-actions"><div class="confirm-start"><button type="button" data-tb-defaults>Defaults</button></div><button type="button" data-tb-cancel>Cancel</button><button type="button" class="is-primary" data-tb-ok>OK</button></div>`,
  });
  const $ = <T extends HTMLElement>(s: string): T => dlg.querySelector<T>(s)!;
  let cur = [...now], pickA = "", pickC = -1;
  const all = [...BAR_DEFAULT, ...barActions().map((a) => `a:${a}`)];
  const row = (it: string, sel: boolean, data: string): string => `<button type="button" role="option" class="tree-row choice-row" ${data} aria-selected="${sel}">${itemIcon(it) ? `<span class="pt-tb-ico">${ctx.icon(itemIcon(it))}</span>` : ""}<span>${esc(itemName(it))}</span></button>`;
  function draw(): void {
    const q = $<HTMLInputElement>("[data-tb-find]").value.trim().toLowerCase();
    const avail = [SEPARATOR, ...all.filter((it) => !cur.includes(it) && (!q || itemName(it).toLowerCase().includes(q)))];
    $("[data-tb-avail]").innerHTML = avail.map((it) => row(it, it === pickA, `data-tb-a="${esc(it)}"`)).join("");
    $("[data-tb-current]").innerHTML = cur.map((it, i) => row(it, i === pickC, `data-tb-c="${i}"`)).join("");
    $<HTMLButtonElement>("[data-tb-add]").disabled = !pickA;
    $<HTMLButtonElement>("[data-tb-remove]").disabled = pickC < 0;
    $<HTMLButtonElement>("[data-tb-up]").disabled = pickC <= 0;
    $<HTMLButtonElement>("[data-tb-down]").disabled = pickC < 0 || pickC >= cur.length - 1;
  }
  const swap = (i: number, j: number): void => {
    [cur[i], cur[j]] = [cur[j]!, cur[i]!];
    pickC = j;
  };
  // view-state: (the filter changes only what the window lists)
  dlg.addEventListener("input", (e) => {
    if ((e.target as HTMLElement).matches("[data-tb-find]")) draw();
  });
  // commands: painting.toolbarSet (OK keeps the toolbar as listed; Defaults lists it as it comes; picking and moving change only the window)
  dlg.addEventListener("click", (e) => {
    const t = e.target as HTMLElement, a = t.closest<HTMLElement>("[data-tb-a]"), c = t.closest<HTMLElement>("[data-tb-c]");
    if (a) (pickA = a.dataset["tbA"]!), (pickC = -1);
    if (c) (pickC = Number(c.dataset["tbC"])), (pickA = "");
    if (t.closest("[data-tb-add]") && pickA) {
      const at = pickC >= 0 ? pickC + 1 : cur.length;
      cur.splice(at, 0, pickA);
      pickC = at;
      pickA = "";
    }
    if (t.closest("[data-tb-remove]") && pickC >= 0) {
      cur.splice(pickC, 1);
      pickC = Math.min(pickC, cur.length - 1);
    }
    if (t.closest("[data-tb-up]") && pickC > 0) swap(pickC, pickC - 1);
    if (t.closest("[data-tb-down]") && pickC >= 0 && pickC < cur.length - 1) swap(pickC, pickC + 1);
    if (t.closest("[data-tb-defaults]")) (cur = [...BAR_DEFAULT]), (pickC = -1);
    if (t.closest("[data-tb-cancel]")) return dlg.close();
    if (t.closest("[data-tb-ok]")) {
      dlg.close();
      return ctx.run("toolbarSet", { items: cur });
    }
    if (a || c || t.closest("button")) draw();
  });
  // view-state: (Escape cancels)
  dlg.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      e.preventDefault();
      dlg.close();
    }
  });
  draw();
}
