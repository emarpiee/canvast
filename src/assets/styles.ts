/**
 * Styles (ADR 0120): the looks the user saves to use again, kept together in the library. One list of named items; what an item *is* is
 * decided by its kind, and a kind is one entry of `STYLE_KINDS` (how to check its data, how to say it in a line, what colour dot to show).
 * To add a kind (a colour palette, a stroke, a text style...) add one object there and offer a way to save and apply it; the storage, the
 * sidebar card of the Assets view (rows, rename, delete) and the unknown-kind safety need nothing more.
 */
import { type Brush, cleanBrush } from "../doc/brush";
import { PEN_KINDS, type PenKind, TAPERS, type Taper } from "../doc/pen-line";
import { BODIES, validLook, type BalloonLook } from "../doc/balloon-geometry";
import { validComicStyle, type ComicStyle } from "../doc/comic";
import { plural } from "../doc/plural";
import type { Adjust } from "../doc/adjust";
import { ADJUSTMENTS, cleanAdjust, layersOf } from "../doc/adjust";
import type { Gradient } from "../doc/paint";
import { isColour, isGradient, isPaint } from "../doc/paint";
import type { PaletteColour } from "./gpl";
import { MAX_PALETTE } from "./gpl";
import { cleanLook } from "../text/text-style";
import { cleanValues, generatorById } from "../gen";
import type { Values } from "../gen";
import type { TextLook } from "../text/text-style";
import { formatRatio } from "../app/export-size";
import { cleanExportPreset, exportPresetSummary, type ExportPreset } from "../app/export-prefs";
import { cleanNamePattern } from "../app/export-names";
import { cleanLineStyle, lineStyleSummary } from "./model-look";
import { isSheetLayout, type SheetLayout } from "../doc/model";
import type { ModelLook } from "./model-look";

export interface StyleItem {
  readonly id: string;
  /** One of `STYLE_KINDS`' ids. An item of a kind this version does not know is kept as it is (a newer version made it) and not shown. */
  readonly kind: string;
  readonly name: string;
  /** When it was saved (ms). */
  readonly at: number;
  /** What it is in each mode it has a value of its own for, by the mode's name: a sheet set to one shows it so. */
  readonly modes?: Readonly<Record<string, unknown>>;
  /** Styles merged into this one: what still follows one of them, on a canvas not opened since, follows this. */
  readonly was?: readonly string[];
  /** The kind's own data; `StyleKind.validate` says what it must be. */
  readonly data: unknown;
}

export interface StyleKind {
  readonly id: string;
  /** "Adjustment": one of them, for a name or a button. */
  readonly label: string;
  /** "Adjustments": the heading of its list in the Styles card. */
  readonly plural: string;
  /** What the empty list says. */
  readonly empty: string;
  /** How one is used, shown while it cannot be applied yet ("Select pictures on the canvas, then click one to apply it."). */
  readonly howTo: string;
  /** The data when it is what this kind keeps, else null. The result is what is stored. */
  validate(data: unknown): unknown | null;
  /** One short line about the data. */
  summary(data: unknown): string;
  /** How to show it on its card: a bar of CSS background (a gradient) or a row of colours (a colour, a palette). */
  look?(data: unknown): StyleLook;
}

export interface StyleLook {
  readonly bar?: string;
  readonly swatches?: readonly string[];
}

const signed = (v: number): string => (v > 0 ? `+${v}` : `${v}`.replace("-", "−"));

export const ADJUSTMENT_KIND: StyleKind = {
  id: "adjustment",
  label: "Adjustment",
  plural: "Adjustments",
  empty: "None yet. Save one from the Adjust panel.",
  howTo: "Select pictures on the canvas, then click one to apply it.",
  validate: (d) => (d && typeof d === "object" ? (cleanAdjust(d as Adjust) ?? null) : null),
  summary: (d) => {
    const a = d as Adjust;
    const parts = [...(a.map ? [`Gradient map ${a.map.amount}%`] : []), ...(a.levels ? ["Levels"] : []), ...(a.curves ? ["Curves"] : []), ...(a.next ? [plural(layersOf(a).length, "layer")] : []), ...ADJUSTMENTS.filter((s) => a[s.key]).map((s) => `${s.label} ${signed(a[s.key]!)}`)];
    return parts.length > 3 ? `${parts.slice(0, 3).join(", ")} and ${parts.length - 3} more` : parts.join(", ");
  },
};

export const COLOUR_KIND: StyleKind = {
  id: "colour",
  label: "Colour",
  plural: "Colours",
  empty: "None yet. Save one from the colour picker.",
  howTo: "Select shapes on the canvas, then click one to apply it.",
  validate: (d) => (isColour(d) ? d.toLowerCase() : null),
  summary: (d) => String(d).toUpperCase(),
  look: (d) => ({ swatches: [String(d)] }),
};

/** A gradient as a CSS `linear-gradient` along its stops (for a card or a button). */
export const gradientCss = (g: Gradient): string => `linear-gradient(90deg, ${g.stops.map((s) => `${s.c} ${Math.round(s.o * 1000) / 10}%`).join(", ")})`;

export const GRADIENT_KIND: StyleKind = {
  id: "gradient",
  label: "Gradient",
  plural: "Gradients",
  empty: "None yet. Save one from the fill or outline picker, or import a .ggr file.",
  howTo: "Select shapes or pictures on the canvas, then click one to apply it (on a picture it becomes a gradient map).",
  validate: (d) => (isPaint(d) && isGradient(d) ? d : null),
  summary: (d) => {
    const g = d as Gradient;
    return g.type === "linear" && g.mesh ? `Mesh · ${g.mesh.cols} × ${g.mesh.points.length / g.mesh.cols}` : `${g.type === "linear" ? "Linear" : g.type === "angular" ? "Angular" : "Radial"} · ${g.stops.length} stops`;
  },
  look: (d) => ({ bar: gradientCss(d as Gradient) }),
};

export interface PaletteData {
  readonly colours: readonly PaletteColour[];
}

export const PALETTE_KIND: StyleKind = {
  id: "palette",
  label: "Palette",
  plural: "Palettes",
  empty: "None yet. Make one from the selection or a picture, or import a .gpl file.",
  howTo: "Select shapes on the canvas, then click one to apply it.",
  validate: (d) => {
    const list = (d as { colours?: unknown } | null)?.colours;
    if (!Array.isArray(list) || list.length < 1 || list.length > MAX_PALETTE) return null;
    const colours: PaletteColour[] = [];
    for (const c of list as Array<Record<string, unknown>>) {
      if (!c || !isColour(c["c"])) return null;
      const name = typeof c["name"] === "string" ? c["name"].trim().slice(0, 40) : "";
      const id = typeof c["id"] === "string" && /^[0-9a-z]{1,12}$/.test(c["id"]) && !colours.some((x) => x.id === c["id"]) ? c["id"] : "";
      colours.push({ c: (c["c"] as string).toLowerCase(), ...(name ? { name } : {}), ...(id ? { id } : {}) });
    }
    return { colours } satisfies PaletteData;
  },
  summary: (d) => {
    const n = (d as PaletteData).colours.length;
    return `${n} colour${n === 1 ? "" : "s"}`;
  },
  look: (d) => ({ swatches: (d as PaletteData).colours.map((c) => c.c) }),
};

/** A palette's new colours with the ids its colours had, so what follows one still does: those given with none take the id of the same colour, else of the one in their place. */
export function keptColourIds(was: PaletteData, now: PaletteData): PaletteData {
  const left = was.colours.filter((c) => c.id && !now.colours.some((x) => x.id === c.id));
  if (!left.length) return now;
  const take = (fit: (c: PaletteColour) => boolean): string | undefined => { const i = left.findIndex(fit); return i < 0 ? undefined : left.splice(i, 1)[0]!.id; };
  const same = now.colours.map((c) => c.id ?? take((x) => x.c === c.c));
  return { colours: now.colours.map((c, i) => { const id = same[i] ?? (now.colours.length === was.colours.length ? take((x) => x === was.colours[i]) : undefined); return id ? { ...c, id } : c; }) };
}

export const TEXT_KIND: StyleKind = {
  id: "text",
  label: "Text style",
  plural: "Text styles",
  empty: "None yet. Save one from a text.",
  howTo: "Select text on the canvas, then click one to apply it.",
  validate: (d) => cleanLook(d),
  summary: (d) => {
    const l = d as TextLook;
    return [l.sizePx !== undefined ? `${Math.round(l.sizePx * 10) / 10} px` : "", l.align && l.align !== "left" ? l.align : "", l.lineHeight !== undefined ? `line ${l.lineHeight}` : "", l.tracking ? `letters ${Math.round(l.tracking * 100)}%` : ""].filter(Boolean).join(" · ") || "Default";
  },
  look: (d) => ({ swatches: (d as TextLook).color ? [(d as TextLook).color!] : [] }),
};

/** A pattern style: the generator, its settings and the seed (what the Pattern panel needs to make the same pattern again, on any sheet or shape). */
export interface PatternData {
  readonly id: string;
  readonly seed: number;
  readonly v: Values;
}
export const PATTERN_SEED_MAX = 999_999;

export const PATTERN_KIND: StyleKind = {
  id: "pattern",
  label: "Pattern",
  plural: "Patterns",
  empty: "None yet. Save one from the Pattern panel.",
  howTo: "Select a sheet or shape on the canvas, then click one to make its pattern there.",
  validate: (d) => {
    const p = d as { id?: unknown; seed?: unknown; v?: unknown } | null;
    const g = p && typeof p.id === "string" ? generatorById(p.id) : undefined;
    if (!g || !p || typeof p.v !== "object" || p.v === null || typeof p.seed !== "number" || !Number.isFinite(p.seed)) return null;
    return { id: g.id, seed: Math.min(PATTERN_SEED_MAX, Math.max(1, Math.round(p.seed))), v: cleanValues(g, p.v as Values) } satisfies PatternData;
  },
  summary: (d) => `${generatorById((d as PatternData).id)?.label ?? "Pattern"} · seed ${(d as PatternData).seed}`,
  look: (d) => ({ swatches: Object.values((d as PatternData).v).filter((x): x is string => isColour(x)).slice(0, 6) }),
};

// Stroke styles come here as one more kind (ADR 0120).
export const BALLOON_KIND: StyleKind = {
  id: "balloon",
  label: "Speech balloon",
  plural: "Speech balloons",
  empty: "None yet. Save one from a balloon's Body options (Save as style).",
  howTo: "Select speech balloons on the canvas, then click one to give them its look.",
  validate: (d) => validLook(d),
  summary: (d) => BODIES.find(([id]) => id === (d as BalloonLook).body)?.[1] ?? "Balloon",
  look: () => ({}),
};

/** A custom ratio (width ÷ height) for sheets and shapes, beside the built-in ones of the Shapes… list: a canvas has no pixels, so it is a ratio only. */
export const RATIO_KIND: StyleKind = {
  id: "ratio",
  label: "Ratio",
  plural: "Ratios",
  empty: "None yet. Save one from the Shapes… list of a sheet or shape.",
  howTo: "Select a sheet or shape on the canvas, then click one to give it that ratio.",
  validate: (d) => (typeof d === "number" && Number.isFinite(d) && d > 0.01 && d < 100 ? d : null),
  summary: (d) => formatRatio(d as number),
};

/** A pen: its kind, size in px, colour, taper and how hand-drawn it is; the strokes drawn or changed with it follow it. */
export interface PenStyle { readonly kind: PenKind; readonly widthPx: number; readonly color?: string; readonly taper?: Taper; readonly wobble?: number; readonly flat?: true }
export const PEN_STYLE_KIND: StyleKind = {
  id: "pen",
  label: "Pen",
  plural: "Pens",
  empty: "None yet. Save one while the Pen is the tool.",
  howTo: "Take the Pen, or select strokes, then click one.",
  validate: (d) => {
    const p = d as Record<string, unknown> | null;
    if (!p || !PEN_KINDS.includes(p["kind"] as PenKind) || typeof p["widthPx"] !== "number" || !(p["widthPx"] > 0 && p["widthPx"] <= 1000)) return null;
    if (p["color"] !== undefined && !isColour(p["color"])) return null;
    const wobble = typeof p["wobble"] === "number" ? Math.round(Math.min(100, Math.max(0, p["wobble"]))) : 0;
    return { kind: p["kind"] as PenKind, widthPx: Math.round(p["widthPx"] * 100) / 100, ...(p["color"] !== undefined ? { color: (p["color"] as string).toLowerCase() } : {}), ...(TAPERS.includes(p["taper"] as Taper) ? { taper: p["taper"] as Taper } : {}), ...(wobble ? { wobble } : {}), ...(p["flat"] === true ? { flat: true as const } : {}) } satisfies PenStyle;
  },
  summary: (d) => { const p = d as PenStyle; return [p.kind, `${p.widthPx} px`, p.taper ? "tapered" : "", p.wobble ? "hand-drawn" : ""].filter(Boolean).join(" · "); },
  look: (d) => ({ swatches: (d as PenStyle).color ? [(d as PenStyle).color!] : [] }),
};

/** An own brush: items kept small, set again and again along a line (doc/brush.ts). */
export const BRUSH_KIND: StyleKind = {
  id: "brush",
  label: "Brush",
  plural: "Brushes",
  empty: "None yet. Select what it is made of, then Path tools > Make a brush.",
  howTo: "Click one to draw with it.",
  validate: (d) => cleanBrush(d),
  summary: (d) => { const b = d as Brush; return [plural(b.parts.length, "item"), b.scatter ? "scattered" : "", b.turn ? "turned" : "", b.vary ? "sizes differ" : ""].filter(Boolean).join(" · "); },
  look: (d) => ({ swatches: [...new Set([...((d as Brush).colours ?? []), ...(d as Brush).parts.flatMap((p) => ("sub" in p ? [p.look["fill"], p.look["stroke"]] : []))].filter((c): c is string => typeof c === "string" && c.startsWith("#")))].slice(0, 6) }),
};

/** An export preset: the format, quality, background, unit, resolution, padding and size of the Export dialog, to choose there again. */
export const EXPORT_KIND: StyleKind = {
  id: "export",
  label: "Export preset",
  plural: "Export presets",
  empty: "None yet. Save one from the Export dialog's Preset list.",
  howTo: "Choose one in the Export dialog's Preset list.",
  validate: (d) => cleanExportPreset(d),
  summary: (d) => exportPresetSummary(d as ExportPreset),
};

/** Name formats of exported files (patterns such as "{n}-{name}"), chosen in the Export dialog; they travel with the workspace's styles. */
export const EXPORT_NAME_KIND: StyleKind = {
  id: "exportname",
  label: "Name format",
  plural: "Name formats",
  empty: "None yet. Save one from the Export dialog's name formats.",
  howTo: "Choose one in the Export dialog's name formats.",
  validate: (d) => cleanNamePattern(d),
  summary: (d) => (d as { pattern: string }).pattern,
};

/** An auto layout of a sheet (ADR 0193): its flow, gap, padding, alignments, columns and order, its lengths in px as seen when saved. */
export const LAYOUT_STYLE_KIND: StyleKind = {
  id: "layout",
  label: "Layout",
  plural: "Layouts",
  empty: "None yet. Save one from Layout styles in the bar, with a sheet with auto layout selected.",
  howTo: "Select a sheet on the canvas, then click one to lay it out that way.",
  validate: (d) => (isSheetLayout(d) ? d : null),
  summary: (d) => {
    const l = d as SheetLayout;
    const flow = { row: "Row", column: "Column", wrap: "Wrap", grid: "Grid", masonry: "Masonry", justified: "Justified rows" }[l.flow];
    const cols = l.flow === "grid" || l.flow === "masonry" ? (l.cols?.length || l.columns) : undefined;
    return [flow, cols ? plural(cols, "column") : "", `gap ${Math.round(l.gap[0])} px`].filter(Boolean).join(" · ");
  },
};

/** The line art of a 3D view (its lines, shading, fill and ground), saved from the view's Line styles menu to use on any model. */
export const LINE_STYLE_KIND: StyleKind = {
  id: "lines3d",
  label: "3D line style",
  plural: "3D line styles",
  empty: "None yet. Save one from the Line styles menu of a 3D view.",
  howTo: "Open a 3D model, then click one to give its view these lines.",
  validate: (d) => cleanLineStyle(d),
  summary: (d) => lineStyleSummary(d as ModelLook),
  look: (d) => ({ swatches: [(d as ModelLook)["linesColour"], (d as ModelLook)["bg"], (d as ModelLook)["toneColour"]].filter((c): c is string => typeof c === "string" && isColour(c)) }),
};

/** A comic page (ADR 0206): its shape, its panels' outlines, its gutter and border, saved from its options to lay out another page. */
export const COMIC_KIND: StyleKind = {
  id: "comic",
  label: "Comic page",
  plural: "Comic pages",
  empty: "None yet. Save one from a comic page's options (Save as style).",
  howTo: "Select a comic page on the canvas, then click one to lay it out that way, or choose it in the Panel tool's Layout.",
  validate: (d) => validComicStyle(d),
  summary: (d) => `${plural((d as ComicStyle).panels.length, "panel")} · ${formatRatio((d as ComicStyle).ratio)}`,
};

export const STYLE_KINDS: readonly StyleKind[] = [ADJUSTMENT_KIND, GRADIENT_KIND, COLOUR_KIND, PALETTE_KIND, TEXT_KIND, PATTERN_KIND, BALLOON_KIND, COMIC_KIND, LINE_STYLE_KIND, PEN_STYLE_KIND, BRUSH_KIND, LAYOUT_STYLE_KIND, RATIO_KIND, EXPORT_KIND, EXPORT_NAME_KIND];

export const kindById = (id: string): StyleKind | undefined => STYLE_KINDS.find((k) => k.id === id);

export const MAX_STYLE_NAME = 60;

const ID_RE = /^[0-9a-f]{32}$/;

/** The library files saved styles use (a text style's font, a picture fill): by their SHA-256, wherever the style keeps them. */
export function assetsOfStyles(items: unknown): string[] {
  const out = new Set<string>();
  const walk = (v: unknown): void => {
    if (typeof v === "string" && /^[0-9a-f]{64}$/.test(v)) out.add(v);
    else if (Array.isArray(v)) v.forEach(walk);
    else if (v && typeof v === "object") Object.values(v).forEach(walk);
  };
  walk(items);
  return [...out];
}

const modesOf = (kind: StyleKind | undefined, raw: unknown): { modes?: Record<string, unknown> } => {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return {};
  const modes = Object.fromEntries(Object.entries(raw).flatMap(([name, v]) => { const data = kind ? kind.validate(v) : v; return name.trim() && data !== null && data !== undefined ? [[name.trim().slice(0, MAX_STYLE_NAME), data]] : []; }));
  return Object.keys(modes).length ? { modes } : {};
};

/** What was stored (anything, maybe from another version or hand-edited) as a list of styles: the sound ones, kept in order. */
export function cleanStyles(raw: unknown): StyleItem[] {
  if (!Array.isArray(raw)) return [];
  const out: StyleItem[] = [];
  const seen = new Set<string>();
  for (const r of raw as Array<Record<string, unknown>>) {
    if (!r || typeof r !== "object" || typeof r["id"] !== "string" || !ID_RE.test(r["id"]) || seen.has(r["id"])) continue;
    if (typeof r["kind"] !== "string" || typeof r["name"] !== "string" || !r["name"].trim()) continue;
    const kind = kindById(r["kind"]);
    const data = kind ? kind.validate(r["data"]) : r["data"]; // (an unknown kind is kept untouched)
    if (data === null || data === undefined) continue;
    seen.add(r["id"]);
    out.push({ id: r["id"], kind: r["kind"], name: r["name"].trim().slice(0, MAX_STYLE_NAME), at: typeof r["at"] === "number" && Number.isFinite(r["at"]) ? r["at"] : 0, data, ...(Array.isArray(r["was"]) && r["was"].every((x) => typeof x === "string" && ID_RE.test(x)) && r["was"].length ? { was: r["was"] as string[] } : {}), ...(modesOf(kind, r["modes"])) });
  }
  return out;
}

/** The saved styles, in memory, saved through `persist` after every change. */
export class StyleLibrary {
  private list: StyleItem[] = [];
  private readonly listeners = new Set<() => void>();

  constructor(private readonly persist: (items: readonly StyleItem[]) => Promise<void>, private readonly newId: () => string) {}

  get items(): readonly StyleItem[] {
    return this.list;
  }

  /** The items of a kind, oldest first. */
  of(kind: string): StyleItem[] {
    return this.list.filter((s) => s.kind === kind);
  }

  subscribe(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  /** Replace the list with what was stored (nothing is written back). */
  load(raw: unknown): void {
    this.list = cleanStyles(raw);
    this.emit();
  }

  private emit(): void {
    for (const fn of this.listeners) fn();
  }

  /** Whether it was stored: one not stored (a read-only tab, a storage error) is not kept on screen either, and its caller says so. */
  private async set(next: StyleItem[]): Promise<boolean> {
    const before = this.list;
    this.list = next;
    try {
      this.emit(); // (one that fails: the style is not changed either)
      await this.persist(next);
      return true;
    } catch {
      this.list = before;
      this.emit();
      return false;
    }
  }

  /** A free name for a new style of a kind: "Adjustment 3". */
  nextName(kind: string): string {
    const k = kindById(kind);
    const word = k?.label ?? "Style";
    const used = new Set(this.of(kind).map((s) => s.name.toLowerCase()));
    for (let n = this.of(kind).length + 1; ; n++) if (!used.has(`${word} ${n}`.toLowerCase())) return `${word} ${n}`;
  }

  /** A name of this kind no other style has: "Night", then "Night 2". */
  private freeName(kind: string, name: string, but?: string): string {
    const used = new Set(this.of(kind).filter((s) => s.id !== but).map((s) => s.name.toLowerCase()));
    for (let n = 1; ; n++) {
      const tail = n === 1 ? "" : ` ${n}`, one = name.slice(0, MAX_STYLE_NAME - tail.length) + tail;
      if (!used.has(one.toLowerCase())) return one;
    }
  }

  /** The style of this kind that keeps just this, if one does. */
  sameAs(kind: string, data: unknown, but?: string): StyleItem | undefined {
    const clean = JSON.stringify(kindById(kind)?.validate(data) ?? null);
    return clean === "null" ? undefined : this.of(kind).find((s) => s.id !== but && JSON.stringify(s.data) === clean);
  }

  /** The colour of a palette by its place, with the id what follows it knows it by (given now, when it has none); null: no such colour. */
  async colourOf(id: string, index: number): Promise<{ c: string; name?: string; link: string } | null> {
    const item = this.list.find((s) => s.id === id), colours = item?.kind === "palette" ? (item.data as PaletteData).colours : [], c = colours[index];
    if (!c) return null;
    const own = c.id ?? this.newId().slice(-10);
    if (!c.id && !(await this.set(this.list.map((s) => (s.id === id ? { ...s, data: { colours: colours.map((x, i) => (i === index ? { ...x, id: own } : x)) } } : s))))) return null;
    return { c: c.c, ...(c.name ? { name: c.name } : {}), link: `${id}:${own}` };
  }

  /** Save data as a new style. Null: it is not data of that kind, or the library is full. */
  async add(kind: string, name: string, data: unknown): Promise<StyleItem | null> {
    const k = kindById(kind);
    const clean = k?.validate(data);
    if (!k || clean === null || clean === undefined) return null;
    const item: StyleItem = { id: this.newId(), kind, name: name.trim() ? this.freeName(kind, name.trim()) : this.nextName(kind), at: Date.now(), data: clean };
    return (await this.set([...this.list, item])) ? item : null; // (not stored: not "saved")
  }

  /** Replace the data of a style (a palette edited, a colour changed); not data of its kind: nothing happens. */
  async update(id: string, data: unknown): Promise<boolean> {
    const item = this.list.find((s) => s.id === id);
    const clean = item && kindById(item.kind)?.validate(data);
    if (!item || clean === null || clean === undefined) return false;
    const data_ = item.kind === "palette" ? keptColourIds(item.data as PaletteData, clean as PaletteData) : clean;
    return this.set(this.list.map((s) => (s.id === id ? { ...s, data: data_ } : s)));
  }

  /** A copy of a style right after it, named "… copy". */
  async duplicate(id: string): Promise<StyleItem | null> {
    const i = this.list.findIndex((s) => s.id === id);
    if (i < 0) return null;
    const s = this.list[i]!;
    const copy: StyleItem = { ...s, id: this.newId(), name: this.freeName(s.kind, `${s.name} copy`), at: Date.now() };
    return (await this.set([...this.list.slice(0, i + 1), copy, ...this.list.slice(i + 1)])) ? copy : null;
  }

  /** The name it has now: the one asked for, numbered when another style of its kind has it. */
  async rename(id: string, name: string): Promise<string | null> {
    const item = this.list.find((s) => s.id === id);
    if (!item || !name.trim()) return null;
    const n = this.freeName(item.kind, name.trim(), id);
    return (await this.set(this.list.map((s) => (s.id === id ? { ...s, name: n } : s)))) ? n : null;
  }

  /** The modes styles have values for, by name. */
  modes(): string[] {
    return [...new Set(this.list.flatMap((s) => Object.keys(s.modes ?? {})))].sort((a, b) => a.localeCompare(b));
  }

  /** A style's value in a mode; null: it has none of its own there any more, and is as it is. */
  async setMode(id: string, mode: string, data: unknown): Promise<boolean> {
    const item = this.list.find((s) => s.id === id), name = mode.trim().slice(0, MAX_STYLE_NAME);
    if (!item || !name) return false;
    const { [name]: _was, ...kept } = item.modes ?? {}, rest: Record<string, unknown> = { ...kept };
    if (data !== null) {
      const clean = kindById(item.kind)?.validate(data);
      if (clean === null || clean === undefined) return false;
      // (a palette's colours are the same ones in each mode)
      rest[name] = item.kind === "palette" ? { colours: (clean as PaletteData).colours.map((c, i) => { const own = c.id ?? (item.data as PaletteData).colours[i]?.id; return own ? { ...c, id: own } : c; }) } : clean;
    }
    const { modes: _m, ...bare } = item;
    return this.set(this.list.map((s) => (s.id === id ? { ...bare, ...(Object.keys(rest).length ? { modes: rest } : {}) } : s)));
  }

  /** The style a link's own was merged into, as a link; null: it was not merged. */
  mergedInto(link: string): string | null {
    return this.list.find((s) => s.was?.includes(link))?.id ?? null;
  }

  /** One style in place of two: `from` goes, and what followed it follows `to`. */
  async merge(from: string, to: string): Promise<boolean> {
    const gone = this.list.find((s) => s.id === from);
    return !!gone && this.set(this.list.filter((s) => s.id !== from).map((s) => (s.id === to ? { ...s, was: [...(s.was ?? []), from, ...(gone.was ?? [])] } : s)));
  }

  async remove(id: string): Promise<void> {
    await this.set(this.list.filter((s) => s.id !== id));
  }
}
