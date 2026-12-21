/**
 * The Filter menu and the filter window. The window shows the filter's settings, the painting previewing it as they change (Preview), the
 * list of filters to switch to, and Create filter mask (the filter kept as a mask of the layer instead). OK runs it on the layer as one
 * undo step; Cancel leaves the layer as it was.
 */
import { DEFAULT_CURVE, type Curve } from "./curve";
import { drawCurve, editCurve } from "./curve-view";
import type { Painting } from "./engine";
import { FILTERS, FILTER_GROUPS, type FilterId, type FilterRun, asks, defaultValues, filterBox, previewSheet } from "./filters";
import type { PaintingAction } from "./actions";
import type { PaintMenuRow } from "./layers-panel";
import type { SettingRowsOptions } from "./tool-options";

const esc = (s: string): string => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

/** The settings of a filter, as rows of sliders (with their defaults for a double-click) and, for Curves, the curve to bend. */
export function filterFields(id: FilterId, values: Record<string, number>, curve?: Curve): string {
  const spec = FILTERS[id];
  return (
    spec.params.map((q) => `<label class="pt-row"><span>${esc(q.label)}</span><input type="range" data-f-param="${q.key}" min="${q.min}" max="${q.max}" step="${q.step}" data-default="${q.def}" value="${values[q.key] ?? q.def}"><output data-unit="${q.unit ?? ""}">${values[q.key] ?? q.def}${q.unit ?? ""}</output></label>`).join("") +
    (spec.curve ? `<canvas class="pt-curve pt-filter-curve" data-f-curve width="240" height="240" aria-label="Curve: drag a point. Dark values on the left, light on the right; up makes them lighter." data-points="${esc(JSON.stringify(curve ?? DEFAULT_CURVE))}"></canvas>` : "")
  );
}

/**
 * Make the filter fields in `box` work: a slider's value changes the draft's values; the curve is bent by dragging its points. `changed`
 * runs after each change.
 */
export function bindFilterFields(box: HTMLElement, draft: () => { values: Record<string, number>; curve?: Curve } | null, changed: () => void): void {
  // view-state: (a slider of the filter: the draft's value, and its number shown)
  box.addEventListener("input", (e) => {
    const el = e.target as HTMLInputElement, d = draft();
    if (!el.matches("[data-f-param]") || !d) return;
    d.values[el.dataset["fParam"]!] = Number(el.value);
    const out = el.parentElement!.querySelector("output");
    if (out) out.textContent = el.value + (out.dataset["unit"] ?? "");
    changed();
  });
  const show = (c: HTMLCanvasElement, cur: Curve): void => {
    const d = draft();
    if (d) d.curve = cur;
    drawCurve(c, cur);
    changed();
  };
  editCurve(box, "[data-f-curve]", () => draft()?.curve ?? DEFAULT_CURVE, show, (cur) => {
    const c = box.querySelector<HTMLCanvasElement>("[data-f-curve]");
    if (c) show(c, cur);
  });
}

/** A filter's curve to bend (Curves). */
export const curveField = (curve?: Curve): string =>
  `<canvas class="pt-curve pt-filter-curve" data-f-curve width="240" height="240" aria-label="Curve: drag a point. Dark values on the left, light on the right; up makes them lighter." data-points="${esc(JSON.stringify(curve ?? DEFAULT_CURVE))}"></canvas>`;

/** Draw the curves of the filter fields in `box` (once they are in the page). */
export function drawFilterCurves(box: HTMLElement): void {
  for (const c of box.querySelectorAll<HTMLCanvasElement>("[data-f-curve]")) drawCurve(c, JSON.parse(c.dataset["points"] ?? "null") ?? DEFAULT_CURVE);
}

export interface FilterWindowCtx {
  painting(): Painting | null;
  run(action: PaintingAction, options?: Record<string, unknown>): void;
  /** The list of filters shown, and the preview on (kept for next time). */
  listShown(): boolean;
  previewOn(): boolean;
  keep(what: "filterList" | "filterPreview", on: boolean): void;
  icon(name: string): string;
  /** The app's own dialog, with this markup (its title an `<h2>` with the id `titleId`), shown without holding the rest of the window: the
   *  painting stays in view and can be moved while it is open, as the original's filter window. Gone from the page once closed. */
  dialog(o: { className: string; testid: string; titleId: string; html: string }): HTMLDialogElement;
  /** The app's rows of settings. */
  rows(el: HTMLElement, o: SettingRowsOptions): { build(): void; sync(): void };
  /** The app's tree: a row's guide lines, and the arrow of a row that folds (or its room). */
  treeGuides(depth: number, last: boolean, conts: readonly boolean[]): string;
  treeSlot(at: { hasKids: boolean; open: boolean }, attrs: string): string;
}

/** The Filter menu: the last filter again (as it was, or with its window), then each group's filters. */
export function filterMenuRows(last: FilterRun | null): PaintMenuRow[] {
  const why = last ? undefined : "No filter used yet";
  return [
    { name: last ? `Apply ${FILTERS[last.filter].title} again` : "Apply filter again", icon: "repeat", hint: "Ctrl+F", does: ["filterAgain"], ...(why ? { off: why } : {}) },
    { name: "Reapply with settings", icon: "slidersHorizontal", hint: "Ctrl+Alt+F: its window, last settings", does: ["filterAgain", { ask: true }], ...(why ? { off: why } : {}) },
    ...FILTER_GROUPS.map((g, i) => ({
      name: g.name,
      icon: "slidersHorizontal",
      hint: g.ids.map((id) => FILTERS[id].title).join(", "),
      ...(i === 0 ? { sep: true } : {}),
      sub: g.ids.map((id) => ({ name: FILTERS[id].title + (asks(id) ? "…" : ""), icon: "slidersHorizontal", hint: FILTERS[id].keys ?? (asks(id) ? "Its window, with a preview" : "At once"), does: ["filter", { filter: id, ask: true }] as const })),
    })),
  ];
}

/** The groups of the list that are folded (for this session). */
const shut = new Set<string>();

/**
 * Open the filter window for a run (its values as they start), on a layer (default: the active one), as the original's: the list of
 * filters in their groups (shown or hidden by the button at its foot), the filter's settings, Preview, Create filter mask, OK and Cancel.
 */
export function openFilterWindow(ctx: FilterWindowCtx, start: FilterRun, on?: string): void {
  const p = ctx.painting();
  if (!p) return;
  document.querySelector<HTMLDialogElement>("dialog.pt-filter-dlg")?.close();
  const layer = on ?? p.active;
  let run: FilterRun = { filter: start.filter, values: { ...defaultValues(start.filter), ...start.values }, ...(start.curve ? { curve: start.curve } : FILTERS[start.filter].curve ? { curve: DEFAULT_CURVE } : {}) };
  let sheet: ReturnType<typeof previewSheet> = null;
  let frame = 0;
  const title = (): string => `Filter: ${FILTERS[run.filter].title}`;
  const dlg = ctx.dialog({
    className: "confirm list-dialog pt-filter-dlg",
    testid: "painting-filter",
    titleId: "pt-filter-title",
    html: `<h2 id="pt-filter-title"></h2>
      <div class="pt-filter-body" data-list-body><div class="choice-list pt-filter-list" data-f-list></div><div class="pt-filter-fields"><div data-f-rows></div><div data-f-curve-box></div></div></div>
      <div class="confirm-actions">
        <div class="confirm-start"><button type="button" class="layer-btn" data-f-list-toggle aria-label="Show the list of filters" title="Show the list of filters">${ctx.icon("panelLeft")}</button><label class="pg-check"><input type="checkbox" data-f-preview> <span>Preview</span></label></div>
        <button type="button" data-f-mask>Create filter mask</button>
        <button type="button" value="cancel" data-f-cancel>Cancel</button>
        <button type="button" class="is-primary" value="ok" data-f-ok>OK</button>
      </div>`,
  });
  const q = <T extends HTMLElement>(sel: string): T => dlg.querySelector<T>(sel)!;
  const rows = ctx.rows(q("[data-f-rows]"), {
    sections: () => [{ title: FILTERS[run.filter].title, items: FILTERS[run.filter].params.map((x) => ({ k: x.key, t: "range" as const, label: x.label, min: x.min, max: x.max, step: x.step, def: x.def, usual: [x.min, x.max] as const })) }],
    noHeads: true,
    get: (k) => run.values[k] ?? 0,
    set: (k, v) => {
      run.values[k] = Number(v);
      preview();
    },
    reset: (keys) => {
      for (const s of keys) if (s.t === "range") run.values[s.k] = s.def;
      preview();
    },
  });
  /** The list: each group and its filters, the one shown picked; a group folds by its arrow. */
  const list = (): string =>
    `<ul class="choice-tree" role="tree" aria-label="Filters">${FILTER_GROUPS.map((g, gi) => {
      const open = !shut.has(g.name) || g.ids.includes(run.filter);
      const head = `<li class="tree-row choice-row" role="treeitem" aria-expanded="${open}" style="--depth:0">${ctx.treeSlot({ hasKids: true, open }, `data-f-fold="${esc(g.name)}"`)}<span class="choice-name is-group"><span>${esc(g.name)}</span></span></li>`;
      const kids = open
        ? g.ids.map((id, i) => `<li class="tree-row choice-row" role="treeitem" style="--depth:1">${ctx.treeGuides(1, i === g.ids.length - 1, [gi < FILTER_GROUPS.length - 1])}${ctx.treeSlot({ hasKids: false, open: false }, "")}<label class="choice-name"><input type="radio" name="pt-filter" data-f-pick="${id}"${id === run.filter ? " checked" : ""}><span>${esc(FILTERS[id].title)}</span></label></li>`).join("")
        : "";
      return head + kids;
    }).join("")}</ul>`;
  /** The window as the run is now: its title, the list (when shown), the filter's settings, its curve. */
  const render = (): void => {
    q("#pt-filter-title").textContent = title();
    dlg.setAttribute("aria-label", title());
    const shown = ctx.listShown(), box = q("[data-f-list]");
    box.hidden = !shown;
    q("[data-list-body]").classList.toggle("is-list-hidden", !shown);
    if (shown) box.innerHTML = list();
    q("[data-f-list-toggle]").setAttribute("aria-pressed", String(shown));
    q<HTMLInputElement>("[data-f-preview]").checked = ctx.previewOn();
    rows.build();
    const none = !FILTERS[run.filter].params.length && !FILTERS[run.filter].curve;
    if (none) q("[data-f-rows]").innerHTML = `<p class="op-note">No configuration options</p>`;
    q("[data-f-curve-box]").innerHTML = FILTERS[run.filter].curve ? curveField(run.curve) : "";
    drawFilterCurves(dlg);
  };
  /** The painting shows the layer filtered (once a frame), or as it is. */
  const preview = (): void => {
    if (frame) return;
    frame = requestAnimationFrame(() => {
      frame = 0;
      const now = ctx.painting();
      if (now !== p || !dlg.isConnected) return;
      if (ctx.previewOn() && p.find(layer)?.node.kind === "paint") {
        sheet = previewSheet(p, layer, run, sheet);
        p.standIn(sheet ? { id: layer, canvas: sheet } : null);
      } else p.standIn(null);
      p.recompose(filterBox(p));
    });
  };
  const close = (): void => {
    cancelAnimationFrame(frame);
    frame = 0;
    if (dlg.open) dlg.close();
    if (ctx.painting() === p) {
      p.standIn(null);
      p.recompose(filterBox(p));
    }
  };
  render();
  preview();
  bindFilterFields(dlg, () => run, preview);
  // view-state: (Preview on or off, kept for next time; another filter picked from the list)
  dlg.addEventListener("change", (e) => {
    const el = e.target as HTMLInputElement;
    if (el.matches("[data-f-preview]")) {
      ctx.keep("filterPreview", el.checked);
      preview();
    } else if (el.matches("[data-f-pick]")) {
      const id = el.dataset["fPick"] as FilterId;
      run = { filter: id, values: defaultValues(id), ...(FILTERS[id].curve ? { curve: DEFAULT_CURVE } : {}) };
      render();
      preview();
    }
  });
  // commands: painting.filter (OK), painting.maskNew (Create filter mask); the list shown or hidden, a group folded
  dlg.addEventListener("click", (e) => {
    const t = e.target as HTMLElement;
    const fold = t.closest<HTMLElement>("[data-f-fold]");
    if (fold) {
      const g = fold.dataset["fFold"]!;
      if (shut.has(g)) shut.delete(g);
      else shut.add(g);
      q("[data-f-list]").innerHTML = list();
    } else if (t.closest("[data-f-list-toggle]")) {
      ctx.keep("filterList", !ctx.listShown());
      render();
    } else if (t.closest("[data-f-cancel]")) close();
    else if (t.closest("[data-f-ok]")) {
      close();
      ctx.run("filter", { filter: run.filter, values: run.values, ...(run.curve ? { curve: run.curve } : {}), layer });
    } else if (t.closest("[data-f-mask]")) {
      close();
      ctx.run("maskNew", { mask: "filter", name: FILTERS[run.filter].title, filter: { id: run.filter, values: run.values, ...(run.curve ? { curve: run.curve } : {}) } });
    }
  });
  // typing: (Escape is Cancel, Enter is OK)
  dlg.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      close();
    } else if (e.key === "Enter" && !(e.target as HTMLElement).matches("button")) {
      e.stopPropagation();
      q<HTMLButtonElement>("[data-f-ok]").click();
    }
  });
  // (closed any other way, as by the window's own close: as Cancel)
  dlg.addEventListener("close", () => {
    if (ctx.painting() === p) {
      cancelAnimationFrame(frame);
      p.standIn(null);
      p.recompose(filterBox(p));
    }
  });
  q<HTMLElement>("[data-f-ok]").focus();
}
