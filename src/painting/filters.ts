/**
 * The filters of the Filter menu: every group's filters (filter-*.ts) in one registry, and the runner. A filter works on the layer inside
 * the selection (its soft edge blends the change in) or on the whole layer, shows a preview as its settings change, and is one undo step
 * when applied. Filter layers and filter masks run the same filters.
 */
import type { PaintSetting } from "./tool-options";
import { type Box, type Canvas, type Painting, ctxOf, makeCanvas, setFilterReach, setFilterRunner, setFilterSmall } from "./engine";
import { editable, selectionBox, type Done } from "./ops";
export { setFilterResources } from "./filter-kit";
import { resolveResource as resolve, FILTER_GROUP_IDS, FILTER_GROUP_NAMES, type FilterDef, type FilterGroup, type FilterIO, type FilterValues, type FilterWidget } from "./filter-kit";
import { ADJUST_FILTERS } from "./filter-adjust";
import { CONVOLVE_FILTERS } from "./filter-convolve";
import { ART_FILTERS } from "./filter-art";
import { MAP_FILTERS } from "./filter-map";
import { HALFTONE_FILTERS } from "./filter-halftone";
import { GENERATORS } from "./generators";

export type { FilterDef, FilterValues } from "./filter-kit";

/** Every filter, by the original's id. */
export const FILTERS: Readonly<Record<string, FilterDef>> = Object.fromEntries([...ADJUST_FILTERS, ...CONVOLVE_FILTERS, ...ART_FILTERS, ...HALFTONE_FILTERS, ...MAP_FILTERS].map((d) => [d.id, d]));
export const FILTER_IDS: readonly string[] = Object.keys(FILTERS).sort();

/** The original's generators as a fill layer uses them (`gen:<id>`): settings the filter window's fields show, painted by the runner over
 *  the whole box. Kept out of the Filter menu; Color is a plain fill layer. */
export const GENERATOR_DEFS: Readonly<Record<string, FilterDef>> = Object.fromEntries(
  GENERATORS.filter((g) => g.id !== "color").map((g): [string, FilterDef] => [
    `gen:${g.id}`,
    {
      id: `gen:${g.id}`,
      name: g.name,
      menu: g.name,
      group: "other",
      rows: g.rows,
      ...(g.widgets ? { widgets: g.widgets } : {}),
      ...(g.links ? { links: g.links } : {}),
      ...(g.hidden ? { hidden: g.hidden } : {}),
      run: (io) => g.fill({ out: io.out, w: io.w, h: io.h, x0: io.x0, y0: io.y0, width: io.width, height: io.height, v: io.v, res: io.res }),
    },
  ]),
);
export const GENERATOR_IDS: readonly string[] = Object.keys(GENERATOR_DEFS);
/** A filter's or a fill layer generator's settings. */
export const filterDef = (id: string): FilterDef | undefined => FILTERS[id] ?? GENERATOR_DEFS[id];

/** The Filter menu's groups in the original's order, each one's filters ordered by id as the original's menu (empty groups left out). */
export const FILTER_GROUPS: ReadonlyArray<{ id: FilterGroup; name: string; ids: readonly string[] }> = FILTER_GROUP_IDS.map((g) => ({ id: g, name: FILTER_GROUP_NAMES[g], ids: FILTER_IDS.filter((id) => FILTERS[id]!.group === g) })).filter((g) => g.ids.length > 0);

/** canvast's first filters' ids, as the original names them (older files and commands); Brightness and contrast has none in the release. */
const OLD_IDS: Record<string, string> = { hsv: "hsvadjustment", curves: "perchannel", balance: "colorbalance", blur: "gaussian blur", sharpen: "unsharp" };
/** A filter id as given (the original's, or canvast's older one), or null when no filter has it. */
export function filterIdOf(id: unknown): string | null {
  if (typeof id !== "string") return null;
  if (FILTERS[id]) return id;
  const now = OLD_IDS[id];
  return now && FILTERS[now] ? now : null;
}

/** Whether the filter has a window (settings to set, or the original's "No configuration options" window). */
export const asks = (id: string): boolean => {
  const d = filterDef(id);
  return !!d && (!!d.rows?.length || !!d.widgets?.length || !!d.asks);
};

/** The keys a widget keeps its values under (its channels' curves and drivers, its active channel, or its one key). */
export function widgetKeys(w: FilterWidget): string[] {
  if (w.kind === "curves" || w.kind === "crossCurves") return ["activeCh", ...w.channels.map((_c, i) => `curve${i}`), ...(w.kind === "crossCurves" ? w.channels.map((_c, i) => `driver${i}`) : [])];
  return [w.key];
}

/** The filter's values at their defaults. */
export function defaultValues(id: string): FilterValues {
  const d = filterDef(id);
  if (!d) return {};
  const out: FilterValues = {};
  for (const w of d.widgets ?? []) for (const k of widgetKeys(w)) out[k] = k === "activeCh" ? 0 : "";
  Object.assign(out, d.hidden ?? {});
  for (const r of d.rows ?? []) out[r.k] = r.def;
  return out;
}

/** Values as given, kept only where the filter has such a value and of the same kind as its default (a number in its row's range). */
export function cleanValues(id: string, raw: unknown): FilterValues {
  const out = defaultValues(id), d = filterDef(id);
  if (!d || !raw || typeof raw !== "object") return out;
  for (const [k, w] of Object.entries(raw as Record<string, unknown>)) {
    // (a value read from the original's settings text is words: a number or a switch is read from them)
    const v = typeof w === "string" && typeof out[k] === "number" && w.trim() !== "" && Number.isFinite(Number(w)) ? Number(w) : typeof w === "string" && typeof out[k] === "boolean" && /^(true|false|1|0)$/.test(w) ? w === "true" || w === "1" : w;
    if (!(k in out) || typeof v !== typeof out[k]) continue;
    const row = d.rows?.find((r) => r.k === k);
    if (typeof v === "number") {
      if (!Number.isFinite(v)) continue;
      // (a value some rows show with different ranges, as HSV Adjustment's with Colorize and without: kept within the widest)
      const ranges = (d.rows ?? []).filter((r): r is Extract<PaintSetting, { t: "range" }> => r.k === k && r.t === "range");
      out[k] = ranges.length ? Math.min(Math.max(...ranges.map((r) => r.max)), Math.max(Math.min(...ranges.map((r) => r.min)), v)) : v;
    } else if (typeof v === "string") {
      if (row?.t === "choice" && !row.opts.some((o) => o[0] === v)) continue;
      if (row?.t === "colour" && !/^#[0-9a-f]{6}$/i.test(v)) continue;
      out[k] = v.slice(0, 20000);
    } else if (typeof v === "boolean") out[k] = v;
  }
  return out;
}

export interface FilterRun {
  filter: string;
  values: FilterValues;
}


/** Where a filter works: the selection's box, or the whole painting. */
export function filterBox(p: Painting): Box {
  return selectionBox(p) ?? { x0: 0, y0: 0, x1: p.width, y1: p.height };
}

/**
 * The layer's pixels in the box with the filter run on them (it reads the pixels round the box that it needs, inside the layer), blended
 * in by the selection's alpha (none: no painting given).
 */
export function filtered(p: Painting | null, layer: Canvas, run: FilterRun, b: Box, whole = false): ImageData {
  const w = b.x1 - b.x0, h = b.y1 - b.y0, x = ctxOf(layer);
  const before = x.getImageData(b.x0, b.y0, w, h), after = new ImageData(new Uint8ClampedArray(before.data), w, h);
  const d = filterDef(run.filter);
  if (d) {
    const v = { ...defaultValues(run.filter), ...run.values };
    const m = whole && d.layerMargin ? d.layerMargin(v) : (d.margin?.(v) ?? 0);
    const LW = layer.width, LH = layer.height;
    const sx0 = m === "all" ? 0 : Math.max(0, b.x0 - m), sy0 = m === "all" ? 0 : Math.max(0, b.y0 - m);
    const sx1 = m === "all" ? LW : Math.min(LW, b.x1 + m), sy1 = m === "all" ? LH : Math.min(LH, b.y1 + m);
    const src = sx0 === b.x0 && sy0 === b.y0 && sx1 === b.x1 && sy1 === b.y1 ? before.data : x.getImageData(sx0, sy0, sx1 - sx0, sy1 - sy0).data;
    const res: Record<string, unknown> = {};
    for (const wd of d.widgets ?? []) if (wd.kind === "gradient" || wd.kind === "palette" || wd.kind === "image" || wd.kind === "pattern") res[wd.key] = resolve(wd.kind, String(v[wd.key] ?? ""));
    const io: FilterIO = { src, sw: sx1 - sx0, sh: sy1 - sy0, ox: b.x0 - sx0, oy: b.y0 - sy0, w, h, out: after.data, x0: b.x0, y0: b.y0, width: p?.width ?? LW, height: p?.height ?? LH, v, res, whole };
    d.run(io);
  }
  const sel = p?.selectionAlpha();
  if (p && sel) {
    const b0 = before.data, px = after.data;
    for (let yy = 0; yy < h; yy++)
      for (let xx = 0; xx < w; xx++) {
        const mm = sel[(b.y0 + yy) * p.width + b.x0 + xx]! / 255, i = (yy * w + xx) * 4;
        if (mm >= 1) continue;
        for (let c = 0; c < 4; c++) px[i + c] = b0[i + c]! + (px[i + c]! - b0[i + c]!) * mm;
      }
  }
  return after;
}

/** The layer with the filter on it, as a sheet to show in its place while the values change (the preview). */
export function previewSheet(p: Painting, id: string, run: FilterRun, sheet: Canvas | null): Canvas | null {
  const layer = p.canvases.get(id);
  if (!layer) return null;
  const out = sheet && sheet.width === p.width && sheet.height === p.height ? sheet : makeCanvas(p.width, p.height), x = ctxOf(out);
  x.globalCompositeOperation = "copy";
  x.drawImage(layer, 0, 0);
  x.globalCompositeOperation = "source-over";
  const b = filterBox(p);
  x.putImageData(filtered(p, layer, run, b), b.x0, b.y0);
  return out;
}

/**
 * A run's settings on a copy `k` times the painting's size, as the original's filters take them at a level of detail: its sizes in px
 * made as small (whole numbers kept whole, one at least when set), the rest as they are. Null: the filter previews only in full (`lod`).
 */
export function smallRun(run: FilterRun, k: number): FilterRun | null {
  const d = FILTERS[run.filter];
  if (!d?.lod) return null;
  const values = { ...run.values };
  for (const key of d.lod) {
    const v = values[key], row = d.rows?.find((r) => r.k === key);
    if (typeof v !== "number") continue;
    const whole = row?.t === "range" && row.step >= 1;
    values[key] = whole ? (v > 0 ? Math.max(1, Math.round(v * k)) : 0) : v * k;
  }
  return { filter: run.filter, values };
}

/** Run the filter on the layer, as one undo step. */
export function applyFilter(p: Painting, id: string, run: FilterRun): Done {
  const why = editable(p, id);
  if (why) return { ok: false, error: why };
  const d = FILTERS[run.filter];
  if (!d) return { ok: false, error: `A filter is one of: ${FILTER_IDS.join(", ")}.` };
  const layer = p.canvases.get(id)!, b = filterBox(p);
  p.change(d.name, () => {
    ctxOf(layer).putImageData(filtered(p, layer, run, b), b.x0, b.y0);
    p.touched(id, b);
  });
  return { ok: true, what: d.name };
}

// (filter layers and filter masks draw with these filters: by the original's id, or an older one of canvast's)
setFilterRunner((src, f, b) => {
  const id = filterIdOf(f.id) ?? (typeof f.id === "string" && GENERATOR_DEFS[f.id] ? f.id : null);
  return id ? filtered(null, src, { filter: id, values: cleanValues(id, f.values) }, b, true) : ctxOf(src).getImageData(b.x0, b.y0, b.x1 - b.x0, b.y1 - b.y0);
});
// (a small copy's filter layers and masks: their sizes made small by `smallRun`; a filter that has no small version runs as it is, as the
// original's do at a level of detail)
setFilterSmall((f, k) => {
  const id = filterIdOf(f.id), r = id ? smallRun({ filter: id, values: cleanValues(id, f.values) }, k) : null;
  return r ? { ...f, id: r.filter, values: r.values } : f;
});
setFilterReach((f) => {
  const id = filterIdOf(f.id);
  const d = id ? FILTERS[id]! : null, v = id ? cleanValues(id, f.values) : {};
  const m = d ? (d.layerMargin ? d.layerMargin(v) : (d.margin?.(v) ?? 0)) : 0;
  return m === "all" ? Infinity : m;
});
