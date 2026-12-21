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

/** Draw the curves of the filter fields in `box` (once they are in the page). */
export function drawFilterCurves(box: HTMLElement): void {
  for (const c of box.querySelectorAll<HTMLCanvasElement>("[data-f-curve]")) drawCurve(c, JSON.parse(c.dataset["points"] ?? "null") ?? DEFAULT_CURVE);
}

export interface FilterWindowCtx {
  /** Where the window opens. */
  root: HTMLElement;
  painting(): Painting | null;
  run(action: PaintingAction, options?: Record<string, unknown>): void;
  /** The list of filters shown, and the preview on (kept for next time). */
  listShown(): boolean;
  previewOn(): boolean;
  keep(what: "filterList" | "filterPreview", on: boolean): void;
  icon(name: string): string;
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

/** Open the filter window for a run (its values as they start), on a layer (default: the active one). */
export function openFilterWindow(ctx: FilterWindowCtx, start: FilterRun, on?: string): void {
  const p = ctx.painting();
  if (!p) return;
  ctx.root.querySelector(".pt-props")?.remove();
  const layer = on ?? p.active;
  let run: FilterRun = { filter: start.filter, values: { ...defaultValues(start.filter), ...start.values }, ...(start.curve ? { curve: start.curve } : FILTERS[start.filter].curve ? { curve: DEFAULT_CURVE } : {}) };
  let sheet: ReturnType<typeof previewSheet> = null;
  let frame = 0;
  const box = document.createElement("div");
  box.className = "pt-props pt-filter-win";
  box.dataset["testid"] = "painting-filter";
  box.setAttribute("role", "dialog");
  const list = (): string =>
    FILTER_GROUPS.map((g) => `<div class="pt-filter-group" role="group" aria-label="${esc(g.name)}"><span class="pt-filter-group-name">${esc(g.name)}</span>${g.ids.map((id) => `<button type="button" class="pt-filter-pick" data-f-pick="${id}" aria-pressed="${id === run.filter}">${esc(FILTERS[id].title)}</button>`).join("")}</div>`).join("");
  const render = (): void => {
    const title = `Filter: ${FILTERS[run.filter].title}`;
    box.setAttribute("aria-label", title);
    const shown = ctx.listShown();
    box.innerHTML = `<h3 class="pt-props-title">${esc(title)}</h3>
      <div class="pt-filter-body">${shown ? `<div class="pt-filter-list" data-f-list>${list()}</div>` : ""}<div class="pt-filter-fields">${filterFields(run.filter, run.values, run.curve) || `<p class="op-note">This filter has nothing to set.</p>`}</div></div>
      <div class="pt-props-btns">
        <button type="button" class="pt-btn" data-f-list-toggle aria-pressed="${shown}" aria-label="Show the list of filters" title="Show the list of filters">${ctx.icon("listTree")}</button>
        <label class="pt-filter-preview"><input type="checkbox" data-f-preview${ctx.previewOn() ? " checked" : ""}> Preview</label>
        <span class="pt-filter-gap"></span>
        <button type="button" data-f-mask>Create filter mask</button>
        <button type="button" class="is-primary" data-f-ok>OK</button>
        <button type="button" data-f-cancel>Cancel</button>
      </div>`;
    drawFilterCurves(box);
  };
  /** The painting shows the layer filtered (once a frame), or as it is. */
  const preview = (): void => {
    if (frame) return;
    frame = requestAnimationFrame(() => {
      frame = 0;
      const q = ctx.painting();
      if (q !== p || !box.isConnected) return;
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
    box.remove();
    if (ctx.painting() === p) {
      p.standIn(null);
      p.recompose(filterBox(p));
    }
  };
  render();
  ctx.root.append(box);
  preview();
  bindFilterFields(box, () => run, preview);
  // view-state: (Preview on or off, kept for next time)
  box.addEventListener("change", (e) => {
    const el = e.target as HTMLInputElement;
    if (!el.matches("[data-f-preview]")) return;
    ctx.keep("filterPreview", el.checked);
    preview();
  });
  // commands: painting.filter (OK), painting.maskNew (Create filter mask); the list of filters shown or another picked
  box.addEventListener("click", (e) => {
    const t = e.target as HTMLElement;
    const pick = t.closest<HTMLElement>("[data-f-pick]");
    if (pick) {
      const id = pick.dataset["fPick"] as FilterId;
      run = { filter: id, values: defaultValues(id), ...(FILTERS[id].curve ? { curve: DEFAULT_CURVE } : {}) };
      render();
      preview();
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
  box.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      e.stopPropagation();
      close();
    } else if (e.key === "Enter" && !(e.target as HTMLElement).matches("button")) {
      e.stopPropagation();
      box.querySelector<HTMLButtonElement>("[data-f-ok]")?.click();
    }
  });
  box.querySelector<HTMLElement>("input, [data-f-ok]")?.focus();
}
