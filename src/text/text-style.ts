/**
 * The look of a text (ADR 0126): everything about how a text is set that is not its words. One place reads it off an object, applies it to
 * one, and keeps the stored form tidy (a default is never stored), so the options bar, the text tool, the editor and saved text styles
 * all go through the same code. A size is in screen px at the zoom it is read or applied at, like a corner radius.
 */
import { outlineBox } from "./shape-flow";
import type { TextObject } from "../doc/model";
import type { Gradient, Paint } from "../doc/paint";
import { isGradient, isPaint } from "../doc/paint";
import { normalizeUnit } from "../doc/edit-ops";
import type { TextAlign } from "./layout";
import { BLOCK_GAP, LINE_HEIGHT, layoutOf } from "./layout";
import { decorated, decorationOf, emphasised, listed, listOf, type Decoration, type Emphasis, type ListStyle } from "./markdown";

export interface TextLook {
  readonly sizePx?: number;
  readonly lineHeight?: number;
  readonly tracking?: number;
  readonly align?: TextAlign;
  readonly autoWidth?: boolean;
  readonly color?: string;
  /** The font file (library asset hash); null = the bundled font. */
  readonly assetId?: string | null;
  /** A gradient the letters are filled with (instead of the colour); null = a plain colour. */
  readonly gradient?: Exclude<Paint, string> | null;
  /** A line round the letters (colour and width in em); null = none. */
  readonly outline?: { readonly c: string; readonly w: number } | null;
  /** A card behind the words (a note): colour, space round the words and corner radius in em; null = none. */
  readonly card?: { readonly fill: string; readonly pad: number; readonly radius: number } | null;
  /** A set height in screen px at the zoom it is read or applied at, like a size; null = as tall as the words. */
  readonly heightPx?: number | null;
  /** Where the words sit in a set height. */
  readonly valign?: "top" | "middle" | "bottom";
  /** A text on a path: where it starts (0 to 1), how it is aligned on the curve, which side it is on, how far off it (em). */
  readonly pathOpts?: { start?: number; align?: "start" | "center" | "end"; flip?: boolean; lift?: number } | null;
  /** A text in a shape: the space kept from the outline (em), and whether words that do not fit are left out. */
  readonly shapeOpts?: { padX?: number; padY?: number; padR?: number; padB?: number; hide?: boolean } | null;
  /** Once: the size that fills the shape. */
  readonly fitShape?: boolean;
  /** Space between paragraphs in em. */
  readonly paraGap?: number;
  /** How far the first line of a paragraph starts in, in em. */
  readonly indent?: number;
  /** A change of case; null = none. */
  readonly caps?: "upper" | "lower" | "title" | "small" | null;
  /** At most this many lines; null = all. */
  readonly maxLines?: number | null;
  /** Kerning of the font between letters. */
  readonly kerning?: boolean;
  /** The box hugs the letters (no space above the capitals, below the last baseline or before the first letter). */
  readonly trim?: boolean;
  /** OpenType feature tags that are on. */
  readonly features?: readonly string[];
  /** The values of the axes of a variable font; null = the font's own defaults. */
  readonly axes?: Readonly<Record<string, number>> | null;
  /** A line under or through all the words (it rewrites the words' own: Font options > Basics); null (read): the words differ. */
  readonly decoration?: Decoration | null;
  /** Bold, italic or underline for every word: `on` left out, it is on unless every selected text has it already (set by `setTextStyle`). */
  readonly emphasis?: { readonly k: Emphasis; readonly on?: boolean };
  /** All the lines as one kind of list, headings aside (it rewrites the words' own); null (read): the lines differ. */
  readonly list?: ListStyle | null;
}

/** Feature tags and axis values kept tidy: sorted, no repeats, finite numbers, a few of them. */
const tidyFeatures = (f: readonly string[]): string[] => [...new Set(f.filter((t) => /^[A-Za-z0-9 ]{4}$/.test(t)))].sort().slice(0, 32);
const tidyAxes = (a: Readonly<Record<string, number>>): Record<string, number> => Object.fromEntries(Object.entries(a).filter(([k, v]) => /^[A-Za-z0-9 ]{4}$/.test(k) && Number.isFinite(v)).sort(([x], [y]) => x.localeCompare(y)).slice(0, 8));

/** The colours a note's card is offered in, and the card a new note has (yellow, the space round the words and the rounding in em). */
export const NOTE_COLOURS: ReadonlyArray<{ fill: string; name: string }> = [
  { fill: "#ffe58a", name: "Yellow" },
  { fill: "#ffc9d6", name: "Pink" },
  { fill: "#c8f0c0", name: "Green" },
  { fill: "#bfe3ff", name: "Blue" },
  { fill: "#ffd7a8", name: "Orange" },
  { fill: "#ffffff", name: "White" },
];
export const NOTE_CARD = { fill: NOTE_COLOURS[0]!.fill, pad: 0.6, radius: 0.3 } as const;

/** Size of a new text, in screen px. */
export const NEW_TEXT_PX = 16;

export const LOOK_LIMITS = { sizePx: [1, 2000], lineHeight: [0.5, 5], tracking: [-0.5, 2], paraGap: [0, 5], indent: [-20, 20] } as const;
const clamp = (v: number, [lo, hi]: readonly [number, number]): number => Math.min(hi, Math.max(lo, v));

/** The look of a text at a zoom (`ppu`: screen px per local unit of the text, 0 when unknown: then there is no size). */
export function lookOf(o: TextObject, ppu: number): Required<Omit<TextLook, "sizePx" | "heightPx" | "fitShape" | "pathOpts" | "shapeOpts" | "emphasis">> & { pathOpts: { start: number; align: "start" | "center" | "end"; flip: boolean; lift: number } | null; shapeOpts: { padX: number; padY: number; padR: number; padB: number; hide: boolean } | null } & { sizePx: number | null; heightPx: number | null } {
  return {
    sizePx: ppu > 0 && ppu < Infinity ? o.size * ppu : null,
    heightPx: o.h !== undefined && ppu > 0 && ppu < Infinity ? o.h * ppu : null,
    valign: o.valign ?? "top",
    paraGap: o.paraGap ?? BLOCK_GAP,
    indent: o.indent ?? 0,
    caps: o.caps ?? null,
    decoration: decorationOf(o.md),
    list: listOf(o.md),
    maxLines: o.maxLines ?? null,
    kerning: o.kerning === true,
    trim: o.trim === true,
    features: o.features ?? [],
    axes: o.axes ?? null,
    lineHeight: o.lineHeight ?? LINE_HEIGHT,
    tracking: o.tracking ?? 0,
    align: o.align ?? "left",
    autoWidth: o.autoWidth === true,
    color: o.color,
    assetId: o.assetId ?? null,
    gradient: o.gradient ?? null,
    outline: o.outline ?? null,
    card: o.card ?? null,
    pathOpts: o.onPath ? { start: o.onPath.start ?? 0, align: o.onPath.align ?? "start", flip: o.onPath.flip === true, lift: o.onPath.lift ?? 0 } : null,
    shapeOpts: o.inShape ? { padX: o.inShape.padX ?? 0.4, padY: o.inShape.padY ?? 0, padR: o.inShape.padR ?? o.inShape.padX ?? 0.4, padB: o.inShape.padB ?? o.inShape.padY ?? 0, hide: o.inShape.hide === true } : null,
  };
}

/** What the Text tool shows and makes when nothing is being edited: the tool's look filled out with the defaults (and the pen colour). */
export function toolLook(look: TextLook, penColor: string): ReturnType<typeof lookOf> {
  return {
    pathOpts: null,
    shapeOpts: null,
    sizePx: look.sizePx ?? NEW_TEXT_PX,
    lineHeight: look.lineHeight ?? LINE_HEIGHT,
    tracking: look.tracking ?? 0,
    align: look.align ?? "left",
    autoWidth: false,
    color: look.color ?? penColor,
    assetId: look.assetId ?? null,
    gradient: look.gradient ?? null,
    outline: look.outline ?? null,
    card: look.card ?? null,
    heightPx: null,
    valign: look.valign ?? "top",
    paraGap: look.paraGap ?? BLOCK_GAP,
    indent: look.indent ?? 0,
    caps: look.caps ?? null,
    decoration: "none",
    list: "none",
    maxLines: look.maxLines ?? null,
    kerning: look.kerning === true,
    trim: look.trim === true,
    features: look.features ?? [],
    axes: look.axes ?? null,
  };
}

/** The width an auto-width text has: the widest line (kept in `w`, so bounds, picking and scaling need no special case). */
export function fitWidth(o: TextObject): TextObject {
  if (!o.autoWidth) return o;
  const w = layoutOf(o).width * o.size;
  return w > 0 && Number.isFinite(w) && w !== o.w ? { ...o, w } : o;
}

/** The text with the given look fields applied: values kept in range, defaults left out of the stored form, the width refitted. */
/** Whether a text's words go past the end of its shape (shown or left out). */
export function overflowsShape(o: TextObject): boolean {
  if (!o.inShape) return false;
  return layoutOf({ ...o, inShape: { ...o.inShape, hide: false } }).height * o.size > outlineBox(o.inShape.n).maxY * (1 + 1e-6);
}

/** The biggest size at which all of a text's words fit inside its shape. */
function fitToShape(o: TextObject): TextObject {
  const H = outlineBox(o.inShape!.n).maxY;
  const fits = (size: number): boolean => layoutOf({ ...o, size }).height * size <= H * (1 + 1e-9);
  let lo = o.size / 64, hi = o.size * 64;
  for (let i = 0; i < 24; i++) {
    const mid = Math.sqrt(lo * hi);
    if (fits(mid)) lo = mid;
    else hi = mid;
  }
  return { ...o, size: lo };
}

export function withLook(o: TextObject, look: TextLook, ppu = 0): TextObject {
  const { lineHeight: _l, tracking: _t, align: _a, autoWidth: _f, assetId: _i, gradient: _g, outline: _ol, card: _cd, h: _h, valign: _v, paraGap: _pg, indent: _in, caps: _c, maxLines: _ml, kerning: _k, trim: _tr, features: _fe, axes: _ax, ...rest } = o;
  const lineHeight = look.lineHeight !== undefined ? clamp(look.lineHeight, LOOK_LIMITS.lineHeight) : o.lineHeight;
  const tracking = look.tracking !== undefined ? clamp(look.tracking, LOOK_LIMITS.tracking) : o.tracking;
  const align = look.align !== undefined ? look.align : o.align;
  const autoWidth = look.autoWidth !== undefined ? look.autoWidth : o.autoWidth === true;
  const assetId = look.assetId !== undefined ? (look.assetId ?? undefined) : o.assetId;
  const gradient = look.gradient !== undefined ? (look.gradient ?? undefined) : o.gradient;
  const outline = look.outline !== undefined ? (look.outline ?? undefined) : o.outline;
  const card = look.card !== undefined ? (look.card ?? undefined) : o.card;
  let h = o.h;
  if (look.heightPx === null) h = undefined;
  else if (look.heightPx !== undefined && ppu > 0 && ppu < Infinity) h = look.heightPx / ppu;
  const valign = look.valign !== undefined ? look.valign : o.valign;
  const paraGap = look.paraGap !== undefined ? clamp(look.paraGap, LOOK_LIMITS.paraGap) : o.paraGap;
  const indent = look.indent !== undefined ? clamp(look.indent, LOOK_LIMITS.indent) : o.indent;
  const caps = look.caps !== undefined ? (look.caps ?? undefined) : o.caps;
  const kerning = look.kerning !== undefined ? look.kerning : o.kerning === true;
  const trim = look.trim !== undefined ? look.trim : o.trim === true;
  const features = look.features !== undefined ? tidyFeatures(look.features) : o.features;
  const axes = look.axes !== undefined ? (look.axes === null ? undefined : tidyAxes(look.axes)) : o.axes;
  const maxLines = look.maxLines !== undefined ? (look.maxLines === null ? undefined : Math.max(1, Math.round(look.maxLines))) : o.maxLines;
  let md = o.md;
  if (look.decoration) md = decorated(md, look.decoration);
  if (look.emphasis?.on !== undefined) md = emphasised(md, look.emphasis.k, look.emphasis.on);
  if (look.list) md = listed(md, look.list);
  let next: TextObject = {
    ...rest,
    md,
    ...(look.pathOpts && o.onPath ? { onPath: { ...o.onPath, ...look.pathOpts } } : {}),
    ...(look.shapeOpts && o.inShape ? { inShape: { ...o.inShape, ...look.shapeOpts } } : {}),
    ...(look.color !== undefined ? { color: look.color } : {}),
    ...(look.sizePx !== undefined && ppu > 0 && ppu < Infinity ? { size: clamp(look.sizePx, LOOK_LIMITS.sizePx) / ppu } : {}),
    ...(lineHeight !== undefined && lineHeight !== LINE_HEIGHT ? { lineHeight } : {}),
    ...(tracking ? { tracking } : {}),
    ...(align && align !== "left" ? { align } : {}),
    ...(autoWidth ? { autoWidth: true as const } : {}),
    ...(assetId ? { assetId } : {}),
    ...(gradient ? { gradient } : {}),
    ...(outline ? { outline: { c: outline.c, w: clamp(outline.w, [0.001, 1]) } } : {}),
    ...(card ? { card: { fill: card.fill, pad: clamp(card.pad, [0, 5]), radius: clamp(card.radius, [0, 5]) } } : {}),
    ...(h !== undefined ? { h } : {}),
    ...((h !== undefined || o.inShape) && valign && valign !== "top" ? { valign } : {}),
    ...(paraGap !== undefined && paraGap !== BLOCK_GAP ? { paraGap } : {}),
    ...(indent ? { indent } : {}),
    ...(caps ? { caps } : {}),
    ...(maxLines !== undefined ? { maxLines } : {}),
    ...(kerning ? { kerning: true as const } : {}),
    ...(trim ? { trim: true as const } : {}),
    ...(features && features.length ? { features } : {}),
    ...(axes && Object.keys(axes).length ? { axes } : {}),
  };
  if (look.fitShape && next.inShape) next = fitToShape(next);
  next = fitWidth(next);
  return look.sizePx !== undefined ? (normalizeUnit(next) as TextObject) : next;
}

export const sameLook = (a: TextObject, b: TextObject): boolean =>
  a.md === b.md && JSON.stringify(a.inShape) === JSON.stringify(b.inShape) && JSON.stringify(a.onPath) === JSON.stringify(b.onPath) && a.size === b.size && a.w === b.w && a.color === b.color && a.assetId === b.assetId && a.lineHeight === b.lineHeight && a.tracking === b.tracking && a.align === b.align && a.autoWidth === b.autoWidth && JSON.stringify(a.gradient) === JSON.stringify(b.gradient) && JSON.stringify(a.outline) === JSON.stringify(b.outline) && JSON.stringify(a.card) === JSON.stringify(b.card) && a.h === b.h && a.valign === b.valign && a.paraGap === b.paraGap && a.indent === b.indent && a.caps === b.caps && a.maxLines === b.maxLines && a.kerning === b.kerning && a.trim === b.trim && JSON.stringify(a.features) === JSON.stringify(b.features) && JSON.stringify(a.axes) === JSON.stringify(b.axes);

/**
 * A look kept as a saved style (a Styles kind): size, line height, letter spacing, alignment, colour, gradient and outline. The width mode is the text's own
 * (a style is applied to texts that are already as wide as they are), so it is not part of it. Null when `d` is not such data.
 */
export function cleanLook(d: unknown): TextLook | null {
  if (!d || typeof d !== "object") return null;
  const r = d as Record<string, unknown>;
  const num = (k: keyof typeof LOOK_LIMITS): number | undefined | null => {
    const v = r[k];
    if (v === undefined) return undefined;
    const [lo, hi] = LOOK_LIMITS[k];
    return typeof v === "number" && Number.isFinite(v) && v >= lo && v <= hi ? v : null;
  };
  const sizePx = num("sizePx"), lineHeight = num("lineHeight"), tracking = num("tracking");
  const align = r["align"];
  const color = r["color"];
  const assetId = r["assetId"];
  if (assetId !== undefined && !(typeof assetId === "string" && /^[0-9a-f]{64}$/.test(assetId))) return null;
  const gradient = r["gradient"];
  if (gradient !== undefined && !(typeof gradient === "object" && gradient !== null && isPaint(gradient))) return null;
  const paraGap = num("paraGap"), indent = num("indent");
  const caps = r["caps"], valign = r["valign"], maxLines = r["maxLines"];
  if (paraGap === null || indent === null) return null;
  if (caps !== undefined && !(caps === "upper" || caps === "lower" || caps === "title" || caps === "small")) return null;
  if (valign !== undefined && !(valign === "top" || valign === "middle" || valign === "bottom")) return null;
  if (maxLines !== undefined && !(typeof maxLines === "number" && Number.isInteger(maxLines) && maxLines >= 1 && maxLines <= 10000)) return null;
  const kerning = r["kerning"], features = r["features"], axes = r["axes"];
  if (kerning !== undefined && typeof kerning !== "boolean") return null;
  if (features !== undefined && !(Array.isArray(features) && features.every((t) => typeof t === "string" && /^[A-Za-z0-9 ]{4}$/.test(t)))) return null;
  if (axes !== undefined && !(typeof axes === "object" && axes !== null && Object.entries(axes).every(([k, v]) => /^[A-Za-z0-9 ]{4}$/.test(k) && typeof v === "number" && Number.isFinite(v)))) return null;
  const outline = r["outline"] as { c?: unknown; w?: unknown } | undefined;
  if (outline !== undefined && !(typeof outline === "object" && outline !== null && typeof outline.c === "string" && /^#[0-9a-f]{6}([0-9a-f]{2})?$/i.test(outline.c) && typeof outline.w === "number" && outline.w > 0 && outline.w <= 1)) return null;
  if (sizePx === null || lineHeight === null || tracking === null) return null;
  if (align !== undefined && !(align === "left" || align === "center" || align === "right" || align === "justify")) return null;
  if (color !== undefined && !(typeof color === "string" && /^#[0-9a-f]{6}([0-9a-f]{2})?$/i.test(color))) return null;
  const out: TextLook = {
    ...(sizePx !== undefined ? { sizePx } : {}),
    ...(lineHeight !== undefined ? { lineHeight } : {}),
    ...(tracking !== undefined ? { tracking } : {}),
    ...(align !== undefined ? { align } : {}),
    ...(color !== undefined ? { color: color.toLowerCase() } : {}),
    ...(assetId !== undefined ? { assetId } : {}),
    ...(paraGap !== undefined ? { paraGap } : {}),
    ...(indent !== undefined ? { indent } : {}),
    ...(caps !== undefined ? { caps: caps as "upper" } : {}),
    ...(valign !== undefined ? { valign: valign as "top" } : {}),
    ...(maxLines !== undefined ? { maxLines: maxLines as number } : {}),
    ...(kerning !== undefined ? { kerning: kerning as boolean } : {}),
    ...(features !== undefined ? { features: tidyFeatures(features as string[]) } : {}),
    ...(axes !== undefined ? { axes: tidyAxes(axes as Record<string, number>) } : {}),
    ...(gradient !== undefined ? { gradient: gradient as Gradient } : {}),
    ...(outline !== undefined ? { outline: { c: outline.c as string, w: outline.w as number } } : {}),
  };
  return Object.keys(out).length ? out : null;
}

/** The part of a look a saved style keeps (everything but the width mode, and a size only when it is known). */
export function styleOf(look: ReturnType<typeof lookOf>): TextLook {
  return { ...(look.sizePx !== null ? { sizePx: Math.round(look.sizePx * 100) / 100 } : {}), lineHeight: look.lineHeight, tracking: look.tracking, align: look.align, color: look.color, ...(look.assetId ? { assetId: look.assetId } : {}), ...(isGradient(look.gradient) ? { gradient: look.gradient } : {}), ...(look.outline ? { outline: look.outline } : {}), paraGap: look.paraGap, indent: look.indent, ...(look.caps ? { caps: look.caps } : {}), valign: look.valign, ...(look.maxLines !== null ? { maxLines: look.maxLines } : {}), ...(look.kerning ? { kerning: true } : {}), ...(look.features.length ? { features: look.features } : {}), ...(look.axes ? { axes: look.axes } : {}) };
}
