/**
 * The Filter menu and the filter window, as the original's: the window shows the filter's settings, the painting previewing it as they
 * change (Preview), the list of filters to switch to (shown or hidden by the button at its foot), and Create Filter Mask (the filter kept as
 * a mask of the layer instead). OK runs it on the layer as one undo step; Cancel leaves the layer as it was. The filter's settings
 * (`mountFilterFields`) are the same in the window and in a filter layer's or filter mask's properties.
 */
import { type Curve, movePoint } from "./curve";
import { drawCurve, editCurve } from "./curve-view";
import { levelsBins, mountLevels, mountThreshold } from "./levels-widget";
import type { Painting } from "./engine";
import { curveText, curveValue, parseCurve } from "./filter-adjust";
import type { FilterValue, FilterWidget } from "./filter-kit";
import { FILTERS, FILTER_GROUPS, type FilterRun, asks, defaultValues, filterDef, filterBox, previewSheet, smallRun } from "./filters";
import type { PaintingAction } from "./actions";
import type { PaintMenuRow } from "./layers-panel";
import type { PaintSection, PaintSetting, SettingRowsOptions } from "./tool-options";

const esc = (s: string): string => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

/** Told on the document once a gradient, palette or picture a filter names has been read (an open window previews again). */
export const FILTER_RESOURCE_READY = "pt-filter-resource";

/** What a filter's settings need from the app: its rows, its icons, the colour popover and the pickers of gradients, palettes and pictures. */
export interface FilterFieldsCtx {
  rows(el: HTMLElement, o: SettingRowsOptions): { build(): void; sync(): void };
  icon(name: string): string;
  chooseColour(anchor: HTMLElement, name: string, value: string, pick: (hex: string) => void): void;
  /** A gradient, palette or pattern of the resources chosen at `anchor` (its id; a pattern's is its name), or a picture of the Library (its
   *  library item); null: none chosen. */
  pick(kind: ResourceKind, anchor: HTMLElement): Promise<string | null>;
  /** The name of what a gradient, palette, picture or pattern id names ("" when it names none). */
  nameOf(kind: ResourceKind, id: string): string;
  /** The app's own window (Levels' Auto Levels). */
  dialog(o: { className: string; testid: string; titleId: string; html: string; /** Left open beside the work (painting goes on under it); else it holds the rest until it is closed. */ free?: true }): HTMLDialogElement;
  /** The pixels a filter works on (Levels' histogram), or null. */
  source(): ImageData | null;
}

type ResourceKind = "gradient" | "palette" | "image" | "pattern";
/** A widget's own name in the window (the original's labels). */
const WIDGET_LABEL: Record<ResourceKind | "colours", string> = { gradient: "Gradient", palette: "Palette", colours: "Colours", image: "Reference image", pattern: "Pattern" };

/**
 * The filter's settings in `el`: its widgets' rows and editors (a channel's curve, a gradient, a palette, a list of colours, a picture),
 * then its rows, or "No configuration options". `run` gives the run whose values they change; `changed` runs after each change.
 */
export function mountFilterFields(el: HTMLElement, ctx: FilterFieldsCtx, run: () => FilterRun, changed: () => void): { build(): void } {
  el.innerHTML = `<div data-f-wrows></div><div data-f-widgets></div><div data-f-rows></div><div data-f-rows-h></div>`;
  const q = <T extends HTMLElement>(sel: string): T => el.querySelector<T>(sel)!;
  const def = () => filterDef(run().filter)!;
  const curveW = (): Extract<FilterWidget, { kind: "curves" | "crossCurves" }> | undefined => def().widgets?.find((w): w is Extract<FilterWidget, { kind: "curves" | "crossCurves" }> => w.kind === "curves" || w.kind === "crossCurves");
  const active = (): number => Number(run().values["activeCh"] ?? 0) || 0;
  /** The rows of a curves widget: which channel's curve is shown, and (Cross-channel) the channel that drives it. */
  const curveRows = (): PaintSetting[] => {
    const w = curveW();
    if (!w) return [];
    const opts = w.channels.map((c, i) => [String(i), c[1]] as const);
    const [inLo, inHi, outLo, outHi] = curveRange();
    return [
      { k: "activeCh", t: "choice", label: "Channel", opts, def: "0", dropdown: true },
      ...(w.kind === "crossCurves" ? [{ k: `driver${active()}`, t: "choice" as const, label: "Driver channel", opts, def: String(defaultValues(run().filter)[`driver${active()}`] ?? 0), dropdown: true as const }] : []),
      // (the point picked, in the channel's own units, as the original's Input and Output)
      { k: "curveIn", t: "range", label: "Input", min: inLo, max: inHi, step: 1, def: inLo, usual: [inLo, inHi] },
      { k: "curveOut", t: "range", label: "Output", min: outLo, max: outHi, step: 1, def: outLo, usual: [outLo, outHi] },
    ];
  };
  /** The Input and Output numbers' ranges, as the original's: a colour or alpha 0 to 255, hue, saturation and lightness 0 to 100;
   *  Cross-channel's 0 to 100 in and -100 to 100 out. */
  const curveRange = (): [number, number, number, number] => (curveW()?.kind === "crossCurves" ? [0, 100, -100, 100] : active() <= 4 ? [0, 255, 0, 255] : [0, 100, 0, 100]);
  /** The point of the curve shown that was last pressed (its Input and Output numbers), -1: none. */
  let picked = -1;
  /** Whether the histogram behind the curve is logarithmic (the view only, as the original's). */
  let curveLog = false;
  const pickedPoint = (): readonly [number, number] | undefined => curveNow()[picked];
  /** A range row's bar in the filter's own colours (HSV Adjustment's coloured sliders), or the usual bar. */
  const paintTrack = (r: HTMLElement, k: string): void => {
    const bar = r.querySelector<HTMLInputElement>("input[type=range]"), g = def().track?.(k, run().values);
    if (!bar) return;
    bar.classList.toggle("pt-track", !!g);
    if (g) bar.style.setProperty("--pt-track", g);
    else bar.style.removeProperty("--pt-track");
  };
  /** Draws a widget again after its row changed (Threshold's slider), or null. */
  let repaintWidget: (() => void) | null = null;
  /** Levels' view (its histogram's look, the channel last shown), kept while the window is open. */
  const levelsView = { log: false, scale: 1, lastCh: 0 };
  const isNum = (k: string): boolean => typeof defaultValues(run().filter)[k] === "number";
  const wrows = ctx.rows(q("[data-f-wrows]"), {
    sections: () => [{ title: "Curve", items: curveRows() }],
    noHeads: true,
    get: (k) => {
      const pt = pickedPoint(), [inLo, inHi, outLo, outHi] = curveRange();
      if (k === "curveIn") return pt ? Math.round(pt[0] * (inHi - inLo)) + inLo : inLo;
      if (k === "curveOut") return pt ? Math.round(pt[1] * (outHi - outLo)) + outLo : outLo;
      return String(run().values[k] ?? 0);
    },
    set: (k, v) => {
      if (k === "curveIn" || k === "curveOut") {
        const pt = pickedPoint(), [inLo, inHi, outLo, outHi] = curveRange();
        if (!pt) return;
        const x = k === "curveIn" ? (Number(v) - inLo) / (inHi - inLo) : pt[0], y = k === "curveOut" ? (Number(v) - outLo) / (outHi - outLo) : pt[1];
        run().values[`curve${active()}`] = curveText(movePoint(curveNow(), picked, x, y));
        drawShownCurve();
        wrows.sync();
        changed();
        return;
      }
      run().values[k] = isNum(k) ? Number(v) : String(v);
      if (k === "activeCh") picked = -1;
      if (k === "activeCh") {
        wrows.build();
        widgets();
      }
      changed();
    },
    reset: (keys) => {
      const d = defaultValues(run().filter);
      for (const s of keys) run().values[s.k] = d[s.k]!;
      wrows.build();
      widgets();
      changed();
    },
    // (Input and Output only while a point is picked)
    bound: (r, s) => {
      if ((s.k === "curveIn" || s.k === "curveOut") && !pickedPoint()) for (const c of r.querySelectorAll<HTMLInputElement | HTMLButtonElement>("input, button")) c.disabled = true;
    },
  });
  const links = () => def().links ?? [];
  /** The ratio of a `ratio` link's two values, taken when it was linked. */
  const ratios = new Map<string, number>();
  const linked = (l: { key: string }): boolean => run().values[l.key] === true;
  /** The rows in their groups: consecutive rows of the same `section` under one title (none: no titles); a link's tick has no row. */
  const sections = (): PaintSection[] => {
    const out: Array<{ title: string; items: PaintSetting[] }> = [], hidden = new Set(links().map((l) => l.key));
    for (const r of def().rows ?? []) {
      if (hidden.has(r.k)) continue;
      const title = r.section ?? def().name, last = out[out.length - 1];
      if (last && last.title === title) last.items.push(r);
      else out.push({ title, items: [r] });
    }
    return out;
  };
  /** The rows with group titles (where the original groups them) or without: two of the app's rows, one shown. */
  const grouped = (): boolean => (def().rows ?? []).some((r) => r.section);
  const rowOptions = (noHeads: boolean): SettingRowsOptions => ({
    sections,
    noHeads,
    get: (k) => def().view?.(run().values)[k] ?? run().values[k] ?? (def().rows?.find((r) => r.k === k)?.def as number | string | boolean) ?? 0,
    extra: (s) => {
      const l = links().find((x) => x.a === s.k);
      return l ? ` <button type="button" class="layer-btn" data-f-link="${esc(l.key)}" aria-pressed="${linked(l)}" aria-label="Keep aspect ratio" title="Keep aspect ratio">${ctx.icon(linked(l) ? "textLink" : "unlink")}</button>` : "";
    },
    // (the rows made again: a widget that follows one of them goes back under it)
    bound: (r, s) => {
      for (const w of [...(def().widgets ?? [])].reverse()) if (w.when?.[0] === s.k && shownWhen(w.when)) r.after(placed(w));
      if (s.t === "range" && def().track) paintTrack(r, s.k);
    },
    set: (k, v) => {
      const vals = run().values;
      // (a ratio link keeps the ratio the two had when first moved while linked, as the original's locker takes it from the values it holds)
      for (const l of links()) if (l.ratio && linked(l) && !ratios.has(l.key)) ratios.set(l.key, Number(vals[l.b]) / (Number(vals[l.a]) || 1));
      const before = vals[k];
      vals[k] = v;
      def().follow?.(k, vals, before);
      // (a linked size moves the other with it)
      for (const l of links())
        if (linked(l) && (k === l.a || k === l.b)) {
          const other = k === l.a ? l.b : l.a, r = ratios.get(l.key) ?? 1, spec = def().rows?.find((x) => x.k === other);
          let w = l.ratio ? (k === l.a ? Number(v) * r : Number(v) / r) : Number(v);
          if (spec?.t === "range") w = Math.min(spec.max, Math.max(spec.min, l.ratio ? Math.round(w / spec.step) * spec.step : w));
          vals[other] = w;
        }
      rows().sync();
      repaintWidget?.();
      if (def().track) for (const r of el.querySelectorAll<HTMLElement>("[data-f-rows] [data-k], [data-f-rows-h] [data-k]")) paintTrack(r, r.dataset["k"]!);
      // (a widget shown only while a row has a value follows that row)
      if (def().widgets?.some((w) => w.when) && def().rows?.find((x) => x.k === k)?.t !== "range") widgets();
      changed();
    },
    reset: (keys) => {
      for (const s of keys) run().values[s.k] = s.def;
      rows().build();
      widgets();
      changed();
    },
  });
  const plain = ctx.rows(q("[data-f-rows]"), rowOptions(true)), titled = ctx.rows(q("[data-f-rows-h]"), rowOptions(false));
  const rows = (): { build(): void; sync(): void } => (grouped() ? titled : plain);
  /** The curve of the channel shown, as its points. */
  const curveNow = (): Curve => parseCurve(String(run().values[`curve${active()}`] ?? ""));
  const curveCanvas = (): string =>
    `<div class="pt-curve-frame"><span class="pt-curve-vgrad" aria-hidden="true"></span><canvas class="pt-curve pt-filter-curve" data-f-curve width="240" height="240" aria-label="Curve: drag a point. The channel's values in along the bottom, out up the side."></canvas><span></span><span class="pt-curve-hgrad" aria-hidden="true"></span></div>
    <div class="pt-levels-line"><label><input type="checkbox" data-f-curve-log${curveLog ? " checked" : ""}>Logarithmic</label><span class="pt-levels-gap"></span><button type="button" data-f-curve-reset>Reset</button></div>`;
  /** The histogram of the channel shown behind its curve, as the original's: red, green, blue or alpha only, a line a value. */
  let curveBins: { src: ImageData | null; bins: Map<number, Uint32Array | null> } | null = null;
  const histUnder = (x: CanvasRenderingContext2D, w: number, h: number): void => {
    const ch = active();
    if (curveW()?.kind === undefined || ch < 1 || ch > 4) return;
    curveBins ??= { src: ctx.source(), bins: new Map() };
    if (!curveBins.bins.has(ch)) curveBins.bins.set(ch, curveBins.src ? levelsBins(curveBins.src.data, ch)[0] ?? null : null);
    const b = curveBins.bins.get(ch);
    if (!b) return;
    const top = Math.max(...b), f = curveLog ? h / Math.log(top) : h / top;
    x.save();
    x.globalAlpha = 0.2;
    x.fillStyle = getComputedStyle(x.canvas).getPropertyValue("--hud-fg") || "#888";
    for (let i = 0; i < 256; i++) {
      const v = b[i]!, bar = curveLog ? (v > 0 ? Math.trunc(Math.log(v) * f) : 0) : Math.trunc(v * f);
      if (bar > 0) x.fillRect(Math.floor((i * w) / 256), h - bar, Math.max(1, Math.ceil(w / 256)), bar);
    }
    x.restore();
  };
  const drawShownCurve = (): void => {
    const c = el.querySelector<HTMLCanvasElement>("[data-f-curve]");
    if (c) drawCurve(c, curveNow(), curveValue, histUnder);
  };
  /** Whether a widget or row with this `when` shows: the row it names has one of the values, and that row shows too (as the rows' own). */
  const shownWhen = (when: readonly string[] | undefined, depth = 0): boolean => {
    if (!when) return true;
    const k = when[0]!, row = def().rows?.find((r) => r.k === k), v = run().values[k] ?? (row?.def as FilterValue | undefined);
    return when.slice(1).includes(String(v)) && (!row || depth >= 8 || shownWhen(row.when, depth + 1));
  };
  /** A widget's markup. */
  const widgetHtml = (w: FilterWidget): string => {
    if (w.kind === "curves" || w.kind === "crossCurves") return curveCanvas();
    if (w.kind === "levels") return `<div data-f-levels></div>`;
    if (w.kind === "threshold") return `<div data-f-threshold></div>`;
    const v = String(run().values[w.key] ?? "");
    if (w.kind === "colours" && w.grid) {
      // (a row a shade, each cell its tick and its colour, the colour off while not ticked, as the original's)
      const cells = v.split(","), g = w.grid;
      return `<div class="adj-group" data-f-grid="${esc(w.key)}">${g.rows
        .map((name, y) => `<div class="adj-row pg-line"><span class="adj-label">${esc(name)}</span><div class="pg-colour">${Array.from({ length: g.cols }, (_, x) => {
          const i = y * g.cols + x, c = cells[i] ?? "-#000000", on = !c.startsWith("-"), hex = c.replace(/^-/, "");
          return `<input type="checkbox" data-f-cell="${i}" aria-label="${esc(name)} ${x + 1}"${on ? " checked" : ""}><button type="button" class="pg-swatch" data-f-swatch="${i}" aria-label="${esc(name)} ${x + 1} colour" title="${esc(hex.toUpperCase())}" style="background:${esc(hex)}"${on ? "" : " disabled"}></button>`;
        }).join("")}</div></div>`)
        .join("")}</div>`;
    }
    if (w.kind === "colours") {
      const list = v ? v.split(",") : [];
      return `<div class="adj-row pg-line" data-f-colours="${esc(w.key)}"><span class="adj-label">${WIDGET_LABEL.colours}</span><div class="pg-colour">${list.map((c, i) => `<button type="button" class="pg-swatch" data-f-swatch="${i}" aria-label="Colour ${i + 1}" title="${esc(c.toUpperCase())}" style="background:${esc(c)}"></button>`).join("")}<button type="button" class="layer-btn" data-f-add aria-label="Add colour" title="Add colour">${ctx.icon("plus")}</button><button type="button" class="layer-btn" data-f-remove aria-label="Remove colour" title="Remove the last colour"${list.length ? "" : " disabled"}>${ctx.icon("minus")}</button></div></div>`;
    }
    const name = v ? ctx.nameOf(w.kind, v) : "";
    return resourceRowHtml(WIDGET_LABEL[w.kind], w.key, w.kind, name);
  };
  /** A widget that follows a row, as an element to put under it. */
  const placed = (w: FilterWidget): HTMLElement => {
    const t = document.createElement("template");
    t.innerHTML = widgetHtml(w);
    const got = t.content.firstElementChild as HTMLElement;
    got.dataset["fPlaced"] = "";
    return got;
  };
  /** The editors the rows cannot draw: above the rows, or (one shown only while a row has a value) just under that row, as the original
   *  places a pattern's chooser under its mode. */
  const widgets = (): void => {
    const box = q("[data-f-widgets]");
    for (const old of el.querySelectorAll("[data-f-placed]")) old.remove();
    const shown = (def().widgets ?? []).filter((w) => shownWhen(w.when));
    const under = (w: FilterWidget): HTMLElement | null => (w.when ? el.querySelector<HTMLElement>(`[data-f-rows] [data-k="${w.when[0]}"], [data-f-rows-h] [data-k="${w.when[0]}"]`) : null);
    box.innerHTML = shown.filter((w) => !under(w)).map(widgetHtml).join("");
    for (const w of [...shown].reverse()) under(w)?.after(placed(w));
    drawShownCurve();
    const lv = box.querySelector<HTMLElement>("[data-f-levels]");
    if (lv) mountLevels(lv, ctx, () => run().values, changed, levelsView);
    const th = box.querySelector<HTMLElement>("[data-f-threshold]");
    repaintWidget = th ? mountThreshold(th, ctx, () => run().values, () => (rows().sync(), changed())) : null;
  };
  const build = (): void => {
    ratios.clear();
    wrows.build();
    q(grouped() ? "[data-f-rows]" : "[data-f-rows-h]").innerHTML = "";
    rows().build();
    widgets();
    if (!def().rows?.length && !def().widgets?.length) q("[data-f-rows]").innerHTML = `<p class="op-note">No configuration options</p>`;
  };
  // view-state: (a point of the channel's curve dragged: the run's value follows, kept as the original writes curves)
  editCurve(
    el,
    "[data-f-curve]",
    curveNow,
    (c, cur) => {
      run().values[`curve${active()}`] = curveText(cur);
      drawCurve(c, cur, curveValue, histUnder);
      wrows.sync();
      changed();
    },
    (cur) => {
      run().values[`curve${active()}`] = curveText(cur);
      changed();
    },
    64,
    (i) => {
      const was = picked;
      picked = i;
      if ((was < 0) !== (i < 0)) wrows.build();
      else wrows.sync();
    },
  );
  // view-state: (Reset: the channel's curve back as it starts; the run's values only, the window's OK runs the filter's command)
  el.addEventListener("click", (e) => {
    if (!(e.target as HTMLElement).closest("[data-f-curve-reset]")) return;
    run().values[`curve${active()}`] = defaultValues(run().filter)[`curve${active()}`] ?? "";
    picked = -1;
    wrows.build();
    drawShownCurve();
    changed();
  });
  // view-state: (the histogram behind the curve, linear or logarithmic: the view only)
  el.addEventListener("change", (e) => {
    if (!(e.target as HTMLElement).matches("[data-f-curve-log]")) return;
    curveLog = (e.target as HTMLInputElement).checked;
    drawShownCurve();
  });
  // view-state: (a grid cell's tick: the run's value only; the window's OK or the properties' OK runs the command)
  el.addEventListener("change", (e) => {
    const box = e.target as HTMLInputElement, grid = box.closest<HTMLElement>("[data-f-grid]");
    if (!grid || !box.matches("[data-f-cell]")) return;
    const k = grid.dataset["fGrid"]!, cells = String(run().values[k] ?? "").split(","), i = Number(box.dataset["fCell"]), hex = (cells[i] ?? "#000000").replace(/^-/, "");
    cells[i] = box.checked ? hex : `-${hex}`;
    run().values[k] = cells.join(",");
    grid.querySelector<HTMLButtonElement>(`[data-f-swatch="${i}"]`)!.disabled = !box.checked;
    changed();
  });
  // commands: (the run's values only; the window's OK or the properties' OK runs the command) a colour of the list changed, added or removed; a gradient, palette, picture or pattern chosen
  el.addEventListener("click", (e) => {
    const t = e.target as HTMLElement;
    const link = t.closest<HTMLElement>("[data-f-link]");
    const l = link && links().find((x) => x.key === link.dataset["fLink"]);
    if (l) {
      const vals = run().values, on = !linked(l);
      vals[l.key] = on;
      // (linked: the same value (the second takes the first's), or the ratio as it stands, as the original's)
      if (on && !l.ratio) vals[l.b] = vals[l.a]!;
      if (on && l.ratio) ratios.set(l.key, Number(vals[l.b]) / (Number(vals[l.a]) || 1));
      rows().build();
      changed();
      return;
    }
    const grid = t.closest<HTMLElement>("[data-f-grid]");
    const sw0 = grid && t.closest<HTMLButtonElement>("[data-f-swatch]");
    if (grid && sw0 && !sw0.disabled) {
      const k = grid.dataset["fGrid"]!, cells = String(run().values[k] ?? "").split(","), i = Number(sw0.dataset["fSwatch"]);
      ctx.chooseColour(sw0, sw0.getAttribute("aria-label") ?? "Colour", (cells[i] ?? "#000000").replace(/^-/, ""), (hex) => {
        cells[i] = hex.slice(0, 7);
        run().values[k] = cells.join(",");
        sw0.style.background = cells[i]!;
        changed();
      });
      return;
    }
    const cols = t.closest<HTMLElement>("[data-f-colours]");
    if (cols) {
      const k = cols.dataset["fColours"]!, list = String(run().values[k] ?? "").split(",").filter(Boolean);
      const sw = t.closest<HTMLElement>("[data-f-swatch]");
      if (sw) {
        const i = Number(sw.dataset["fSwatch"]);
        ctx.chooseColour(sw, `Colour ${i + 1}`, list[i] ?? "#000000", (hex) => {
          list[i] = hex.slice(0, 7);
          run().values[k] = list.join(",");
          sw.style.background = list[i]!;
          changed();
        });
      } else if (t.closest("[data-f-add]") || t.closest("[data-f-remove]")) {
        if (t.closest("[data-f-add]")) list.push(list[list.length - 1] ?? "#000000");
        else list.pop();
        run().values[k] = list.join(",");
        widgets();
        changed();
      }
      return;
    }
    const res = t.closest<HTMLElement>("[data-f-res]");
    if (res) {
      const k = res.dataset["fRes"]!, kind = res.dataset["fKind"] as ResourceKind;
      void ctx.pick(kind, res).then((id) => {
        if (!id || !el.isConnected) return;
        run().values[k] = id;
        widgets();
        changed();
      });
    }
  });
  return { build };
}

export interface FilterWindowCtx extends FilterFieldsCtx {
  painting(): Painting | null;
  run(action: PaintingAction, options?: Record<string, unknown>): void;
  /** The list of filters shown, and the preview on (kept for next time). */
  listShown(): boolean;
  previewOn(): boolean;
  /** The painting's small copy a filter's preview is shown from while its settings change (the original's Instant Preview), and its
   *  scale; null: none for this filter or view (or not ready: `again` is called once it is). */
  quick(filter: string, again: () => void): { copy: Painting; k: number } | null;
  keep(what: "filterList" | "filterPreview", on: boolean): void;
  /** The app's own dialog, with this markup (its title an `<h2>` with the id `titleId`), shown without holding the rest of the window: the
   *  painting stays in view and can be moved while it is open, as the original's filter window. Gone from the page once closed. */
  dialog(o: { className: string; testid: string; titleId: string; html: string; /** Left open beside the work (painting goes on under it); else it holds the rest until it is closed. */ free?: true }): HTMLDialogElement;
  /** The app's tree: a row's guide lines, and the arrow of a row that folds (or its room). */
  treeGuides(depth: number, last: boolean, conts: readonly boolean[]): string;
  treeSlot(at: { hasKids: boolean; open: boolean }, attrs: string): string;
}

/** The Filter menu as the original's: Apply Filter Again, Apply Filter Again (Reprompt), then each group's filters by their menu names. */
export function filterMenuRows(last: FilterRun | null): PaintMenuRow[] {
  const why = last ? undefined : "No filter used yet";
  return [
    { name: "Apply Filter Again", icon: "repeat", hint: last ? `${FILTERS[last.filter]!.name} (Ctrl+F)` : "Ctrl+F", does: ["filterAgain"], ...(why ? { off: why } : {}) },
    { name: "Apply Filter Again (Reprompt)", icon: "slidersHorizontal", hint: "Its window again, with the last settings", does: ["filterAgain", { ask: true }], ...(why ? { off: why } : {}) },
    ...FILTER_GROUPS.map((g, i) => ({
      name: g.name,
      icon: "slidersHorizontal",
      // (short, so the row stays one line: its first filter, then how many more its list beside it holds)
      hint: g.ids.length === 1 ? FILTERS[g.ids[0]!]!.menu : `${FILTERS[g.ids[0]!]!.menu} and ${g.ids.length - 1} more`,
      ...(i === 0 ? { sep: true } : {}),
      sub: g.ids.map((id) => ({ name: FILTERS[id]!.menu + (asks(id) ? "…" : ""), icon: "slidersHorizontal", hint: FILTERS[id]!.keys ?? (asks(id) ? "Its window, with a preview" : "At once"), does: ["filter", { filter: id, ask: true }] as const })),
    })),
  ];
}

/** How long the settings rest before the preview on the small copy is drawn in full. */
const FULL_AFTER_MS = 350;

/** The groups of the list that are folded (for this session). */
const shut = new Set<string>();

/**
 * Open the filter window for a run (its values as they start), on a layer (default: the active one), as the original's: the list of
 * filters in their groups by their names (shown or hidden by the button at its foot), the filter's settings, Preview, Create Filter Mask,
 * OK and Cancel. Its title is "Filter: " and the filter's name.
 */
export function openFilterWindow(ctx: FilterWindowCtx, start: FilterRun, on?: string): void {
  const p = ctx.painting();
  if (!p) return;
  document.querySelector<HTMLDialogElement>("dialog.pt-filter-dlg")?.close();
  const layer = on ?? p.active;
  let run: FilterRun = { filter: start.filter, values: { ...defaultValues(start.filter), ...start.values } };
  let sheet: ReturnType<typeof previewSheet> = null, small: ReturnType<typeof previewSheet> = null;
  let frame = 0, fullSoon = 0;
  /** The painting shows the small copy's preview somewhere (drawn in full again once the settings rest). */
  let rough = false;
  const title = (): string => `Filter: ${FILTERS[run.filter]!.name}`;
  const dlg = ctx.dialog({
    className: "confirm list-dialog pt-filter-dlg",
    testid: "painting-filter",
    titleId: "pt-filter-title",
    html: `<h2 id="pt-filter-title"></h2>
      <div class="pt-filter-body" data-list-body><div class="choice-list pt-filter-list" data-f-list></div><div class="pt-filter-fields" data-f-fields></div></div>
      <div class="confirm-actions">
        <div class="confirm-start"><button type="button" class="layer-btn" data-f-list-toggle aria-label="Show the list of filters" title="Show the list of filters">${ctx.icon("panelLeft")}</button><label class="pg-check"><input type="checkbox" data-f-preview> <span>Preview</span></label></div>
        <button type="button" data-f-mask>Create Filter Mask</button>
        <button type="button" value="cancel" data-f-cancel>Cancel</button>
        <button type="button" class="is-primary" value="ok" data-f-ok>OK</button>
      </div>`,
  });
  const q = <T extends HTMLElement>(sel: string): T => dlg.querySelector<T>(sel)!;
  const fields = mountFilterFields(q("[data-f-fields]"), ctx, () => run, () => preview());
  /** The list: each group and its filters by name, the one shown picked; a group folds by its arrow. */
  const list = (): string =>
    `<ul class="choice-tree" role="tree" aria-label="Filters">${FILTER_GROUPS.map((g, gi) => {
      const open = !shut.has(g.name) || g.ids.includes(run.filter);
      const head = `<li class="tree-row choice-row" role="treeitem" aria-expanded="${open}" style="--depth:0">${ctx.treeSlot({ hasKids: true, open }, `data-f-fold="${esc(g.name)}"`)}<span class="choice-name is-group"><span>${esc(g.name)}</span></span></li>`;
      const kids = open
        ? g.ids.map((id, i) => `<li class="tree-row choice-row" role="treeitem" style="--depth:1">${ctx.treeGuides(1, i === g.ids.length - 1, [gi < FILTER_GROUPS.length - 1])}${ctx.treeSlot({ hasKids: false, open: false }, "")}<label class="choice-name"><input type="radio" name="pt-filter" data-f-pick="${esc(id)}"${id === run.filter ? " checked" : ""}><span>${esc(FILTERS[id]!.name)}</span></label></li>`).join("")
        : "";
      return head + kids;
    }).join("")}</ul>`;
  /** The window as the run is now: its title, the list (when shown), the filter's settings. */
  const render = (): void => {
    q("#pt-filter-title").textContent = title();
    dlg.setAttribute("aria-label", title());
    const shown = ctx.listShown(), box = q("[data-f-list]");
    box.hidden = !shown;
    q("[data-list-body]").classList.toggle("is-list-hidden", !shown);
    if (shown) box.innerHTML = list();
    q("[data-f-list-toggle]").setAttribute("aria-pressed", String(shown));
    q<HTMLInputElement>("[data-f-preview]").checked = ctx.previewOn();
    fields.build();
  };
  /** The painting shows the layer filtered in full, or as it is; none of the small copy's preview left. */
  const full = (): void => {
    clearTimeout(fullSoon);
    if (ctx.painting() !== p || !dlg.isConnected) return;
    if (ctx.previewOn() && p.find(layer)?.node.kind === "paint") {
      sheet = previewSheet(p, layer, run, sheet);
      p.standIn(sheet ? { id: layer, canvas: sheet } : null);
    } else p.standIn(null);
    p.recompose(filterBox(p));
    if (rough) (p.settle(), (rough = false));
  };
  /**
   * The painting shows the layer filtered (once a frame), or as it is. As the original's: while the settings change, a filter that allows
   * it is run on the painting's small copy at the view's level and shown from there at once; in full once they rest a moment.
   */
  const preview = (): void => {
    if (frame) return;
    frame = requestAnimationFrame(() => {
      frame = 0;
      const now = ctx.painting();
      if (now !== p || !dlg.isConnected) return;
      const q = ctx.previewOn() && p.find(layer)?.node.kind === "paint" ? ctx.quick(run.filter, preview) : null, sr = q && smallRun(run, q.k);
      if (!q || !sr) return full();
      const c = q.copy, cb = filterBox(c);
      small = previewSheet(c, layer, sr, small);
      c.standIn(small ? { id: layer, canvas: small } : null);
      c.recompose(cb);
      p.showSmall(c.comp, filterBox(p), q.k);
      // (the copy as the painting is again: it is the brushes' preview copy too)
      c.standIn(null);
      c.recompose(cb);
      rough = true;
      clearTimeout(fullSoon);
      fullSoon = window.setTimeout(full, FULL_AFTER_MS);
    });
  };
  const close = (): void => {
    cancelAnimationFrame(frame);
    clearTimeout(fullSoon);
    frame = 0;
    if (dlg.open) dlg.close();
    if (ctx.painting() === p) {
      p.standIn(null);
      p.recompose(filterBox(p));
      if (rough) (p.settle(), (rough = false));
    }
  };
  render();
  preview();
  // view-state: (a resource the filter names has been read: the preview and the names shown again)
  const ready = (): void => {
    if (!dlg.isConnected) return document.removeEventListener(FILTER_RESOURCE_READY, ready);
    fields.build();
    preview();
  };
  document.addEventListener(FILTER_RESOURCE_READY, ready);
  // view-state: (Preview on or off, kept for next time; another filter picked from the list)
  dlg.addEventListener("change", (e) => {
    const el = e.target as HTMLInputElement;
    if (el.matches("[data-f-preview]")) {
      ctx.keep("filterPreview", el.checked);
      preview();
    } else if (el.matches("[data-f-pick]")) {
      const id = el.dataset["fPick"]!;
      run = { filter: id, values: defaultValues(id) };
      render();
      preview();
    }
  });
  // commands: painting.filter (OK), painting.maskNew (Create Filter Mask); the list shown or hidden, a group folded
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
      ctx.run("filter", { filter: run.filter, values: run.values, layer });
    } else if (t.closest("[data-f-mask]")) {
      close();
      ctx.run("maskNew", { mask: "filter", name: FILTERS[run.filter]!.name, filter: { id: run.filter, values: run.values } });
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
      clearTimeout(fullSoon);
      p.standIn(null);
      p.recompose(filterBox(p));
      if (rough) (p.settle(), (rough = false));
    }
  });
  q<HTMLElement>("[data-f-ok]").focus();
}

/** A row naming a resource (a gradient, a pattern…) with the button that opens its list. */
export const resourceRowHtml = (label: string, key: string, kind: string, name: string): string =>
  `<div class="adj-row pg-line"><span class="adj-label">${esc(label)}</span><button type="button" data-f-res="${esc(key)}" data-f-kind="${kind}">${esc(name || "Choose…")}</button></div>`;
