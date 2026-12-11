import { flowOf, outlineBox, type Flow, type ShapeOutline } from "./shape-flow";
import type { TextObject } from "../doc/model";
import type { Font } from "./font";
import type { BlockType } from "./markdown";
import { arabicForms, bidiLevels, hasRtl, joiningOf, mirrored, visualOrder } from "./bidi";
import { listNumbers, parse } from "./markdown";
import { fontFor, onFontsChange, setBundledFont, variantOf } from "./fonts";
import type { Axes } from "./fonts";

/**
 * Text layout, independent of the browser: greedy word wrap with advances
 * from the bundled font (kerning off, no ligatures), so line breaks and the
 * object's bounds are identical on every device. Characters the font lacks
 * are drawn with a system font; their advance comes from an injectable
 * measurement (the browser's, in the app), so only text using them may lay
 * out slightly differently between systems.
 *
 * All values are in em of the body size, relative to the object's top-left,
 * y down.
 */

export interface PlacedGlyph {
  readonly cp: number;
  /** Glyph id in the bundled font, or 0 when a system font draws it. */
  readonly gid: number;
  readonly x: number;
  readonly adv: number;
  readonly bold: boolean;
  readonly italic: boolean;
  /** Size as a multiple of the line's (a range with its own size); absent = 1. */
  readonly k?: number;
  /** A colour of its own; absent = the text's. */
  readonly color?: string;
  readonly under?: true;
  readonly strike?: true;
  /** A task item's box, drawn as a decoration where this blank glyph stands: true ticked, false not; absent = not a box. */
  readonly box?: boolean;
  /** Where the glyph links to (its words were a link); links are underlined. */
  readonly link?: string;
  /** The font file the glyph is in when it is not the text's own (a bold or italic file of the same family; ADR 0132). */
  readonly face?: string;
  /** The glyph is one a font feature substituted (a ligature, small capital...): the browser cannot draw it from its character, only from its outline. */
  readonly sub?: true;
}

/** A line under or through a run of glyphs, in em of the body size from the object's left, with the size and colour of the run. */
export interface Deco {
  readonly kind: "under" | "strike" | "box" | "boxOn";
  readonly x0: number;
  readonly x1: number;
  readonly k: number;
  readonly color?: string;
}

/** Where a decoration sits and how thick it is, in em of the run's own size: below the baseline, and above it. */
export const DECO = { underOffset: 0.12, strikeOffset: 0.28, thick: 0.06 } as const;

/** The rectangles `[x0, y0, x1, y1]` a decoration is drawn as, in em of the body size: one bar for a line, a frame (and a square in it, ticked) for a task's box. */
export function decoRects(line: Line, d: Deco): Array<readonly [number, number, number, number]> {
  const gs = line.scale * d.k;
  if (d.kind === "box" || d.kind === "boxOn") {
    const t = 0.07 * gs, y1 = line.baseline, y0 = y1 - (d.x1 - d.x0);
    const r: Array<readonly [number, number, number, number]> = [[d.x0, y0, d.x1, y0 + t], [d.x0, y1 - t, d.x1, y1], [d.x0, y0, d.x0 + t, y1], [d.x1 - t, y0, d.x1, y1]];
    if (d.kind === "boxOn") r.push([d.x0 + 2 * t, y0 + 2 * t, d.x1 - 2 * t, y1 - 2 * t]);
    return r;
  }
  const thick = DECO.thick * gs;
  const y0 = line.baseline + (d.kind === "under" ? DECO.underOffset * gs : -DECO.strikeOffset * gs - thick / 2);
  return [[d.x0, y0, d.x1, y0 + thick]];
}

/** The size of a glyph in em of the body size: its line's (headings) times its own range's. */
export const glyphScale = (line: Line, g: PlacedGlyph): number => line.scale * (g.k ?? 1);

export interface Line {
  readonly top: number;
  readonly bottom: number;
  readonly baseline: number;
  /** Font size of this line in em of the body size (headings are larger). */
  readonly scale: number;
  readonly glyphs: readonly PlacedGlyph[];
  readonly decos: readonly Deco[];
}

export interface TextLayout {
  readonly lines: readonly Line[];
  readonly width: number;
  readonly height: number;
  /** How far the letters reach above or below their lines, in em (a line height smaller than the font's letters); absent = 0. */
  readonly ink?: number;
}

/** Horizontal alignment of the lines (absent on an object = left). Justify spreads the spaces of every line but the last of a paragraph. */
export type TextAlign = "left" | "center" | "right" | "justify";

/** What besides the words changes the layout. */
export interface TextStyle {
  readonly lineHeight?: number;
  readonly tracking?: number;
  readonly align?: TextAlign;
  /** The font file (a library asset's hash) the text is set in; absent = the bundled font. */
  readonly assetId?: string;
  /** The space between paragraphs in em (default BLOCK_GAP). */
  readonly paraGap?: number;
  /** How far the first line of a paragraph starts in, in em. */
  readonly indent?: number;
  /** A change of case applied when the letters are set; `small` draws lower case as smaller capitals. */
  readonly caps?: "upper" | "lower" | "title" | "small";
  /** At most this many lines; the last ends in "…" when words were cut. */
  readonly maxLines?: number;
  /** Kerning of the font between letters (off unless asked: the layout of older texts must not change). */
  readonly kerning?: boolean;
  /** Hug the letters (TextObject.trim). */
  readonly trim?: boolean;
  /** OpenType features that are on (their `GSUB` tags: `liga`, `smcp`, `tnum`...). */
  readonly features?: readonly string[];
  /** The values of a variable font's axes. */
  readonly axes?: Axes;
  /** A closed outline the lines flow inside, each as wide as the shape is there; `size` turns it into em. */
  readonly inShape?: ShapeOutline;
  readonly size?: number;
  /** Where the words sit in a shape (absent: the top). */
  readonly valign?: "top" | "middle" | "bottom";
}

export const LINE_HEIGHT = 1.3;
export const BLOCK_GAP = 0.6;
/** The size of the capitals that stand for lower case letters in small caps, as a multiple of the size. */
export const SMALL_CAPS = 0.8;
/** The bullets of the levels of a list, going round. */
export const BULLETS = ["•", "–"] as const;
/** Where a list's dot, number or task box starts, in em from the list's own edge (its words start LIST_INDENT in). */
export const MARK_AT = 0.4;
/** A task item's box: its side, in em. */
export const TASK_BOX = 0.62;
export const ITEM_GAP = 0.2;
export const LIST_INDENT = 1.5;
/** A tab goes on to the next stop, one every so many spaces (the editing box: `tab-size` of `.text-editor`). */
const TAB_SPACES = 4;
export const BLOCK_SCALE: Record<BlockType, number> = { p: 1, h1: 2, h2: 1.5, h3: 1.25, h4: 1.1, h5: 0.9, h6: 0.8, ul: 1, ol: 1 };

/** Advance in em of a character the bundled font lacks. */
let fallbackAdvance: (cp: number) => number = () => 0.6;
const cache = new Map<string, TextLayout>();
const CACHE_MAX = 256;

/** Counts font changes: a layout kept for a text from before one is laid out again. */
let fontGen = 0;
onFontsChange(() => (cache.clear(), fontGen++));

export function setFont(f: Font): void {
  setBundledFont(f);
}

export function setFallbackMeasure(fn: (cp: number) => number): void {
  fallbackAdvance = fn;
  cache.clear();
  fontGen++;
}

/** The bundled font (a text's own font is `fontFor(o.assetId)`). */
export function textFont(): Font {
  return fontFor();
}

export function layoutText(md: string, wrapEm: number, style: TextStyle = {}): TextLayout {
  const { lineHeight = LINE_HEIGHT, tracking = 0, align = "left", assetId, paraGap = BLOCK_GAP, indent = 0, caps, maxLines, kerning = false, features = [], axes } = style;
  const flow = style.inShape && style.size ? flowOf(style.inShape, style.size) : undefined;
  const key = `${flow?.key ?? ""}|${flow ? style.valign ?? "" : ""}|${wrapEm}|${lineHeight}|${tracking}|${align}|${assetId ?? ""}|${paraGap}|${indent}|${caps ?? ""}|${maxLines ?? ""}|${kerning ? 1 : 0}|${style.trim ? 1 : 0}|${features.join(",")}|${axes ? JSON.stringify(axes) : ""}|${md}`;
  let l = cache.get(key);
  if (!l) {
    if (cache.size >= CACHE_MAX) cache.clear();
    const set = { lineHeight, tracking, align, assetId, paraGap, indent, caps, maxLines, kerning, features, axes };
    l = compute(md, wrapEm, set, flow);
    // (in a shape the words sit in the middle of its height, when they still fit from there)
    if (flow && l.height < flow.height && style.valign && style.valign !== "top") {
      const lower = compute(md, wrapEm, set, flow, (flow.height - l.height) / (style.valign === "middle" ? 2 : 1));
      if (lower.height <= flow.height) l = lower;
    }
    if (style.trim && !flow) l = trimmed(l, assetId, axes, align);
    cache.set(key, l);
  }
  return l;
}

const heights = new WeakMap<TextLayout, Map<string, TextLayout>>();

/**
 * The layout of a text object: the one place that knows how its fields (width, auto width, line height, letter spacing, alignment,
 * paragraphs, case, line limit, and a set height with where the words sit in it) shape it.
 */
export function layoutOf(o: TextObject): TextLayout {
  // (kept with the text until it changes, a new object, or the fonts do: the shared cache above holds 256, and a canvas of thousands of texts
  // emptied it on every frame and every pointer move, laying every text out again, as FigCraft never does)
  const kept = ofText.get(o);
  if (kept && kept.gen === fontGen) return kept.l;
  const pad = o.card?.pad ?? 0;
  const inner = setInside(o, pad);
  const l = pad ? padded(inner, pad, o.h === undefined ? undefined : o.h / o.size) : inner;
  ofText.set(o, { gen: fontGen, l });
  return l;
}
const ofText = new WeakMap<TextObject, { gen: number; l: TextLayout }>();

const paddings = new WeakMap<TextLayout, Map<string, TextLayout>>();

/** The layout moved in by the space of a card on every side (the box grows by as much, or is `H` tall when it has a set height). */
function padded(l: TextLayout, pad: number, H: number | undefined): TextLayout {
  const key = `${pad}|${H}`;
  let by = paddings.get(l);
  if (!by) paddings.set(l, (by = new Map()));
  let r = by.get(key);
  if (!r) {
    r = {
      lines: l.lines.map((ln) => ({ ...ln, top: ln.top + pad, bottom: ln.bottom + pad, baseline: ln.baseline + pad, glyphs: ln.glyphs.map((g) => ({ ...g, x: g.x + pad })), decos: ln.decos.map((d) => ({ ...d, x0: d.x0 + pad, x1: d.x1 + pad })) })),
      width: l.width + 2 * pad,
      height: H ?? l.height + 2 * pad,
      ...(l.ink ? { ink: l.ink } : {}),
    };
    by.set(key, r);
  }
  return r;
}

/** The layout of the words inside the card's space (none: the whole box), with a set height and where the words sit in it. */
function setInside(o: TextObject, pad: number): TextLayout {
  const l = layoutText(o.md, o.autoWidth || o.onPath ? Infinity : Math.max(0.5, o.w / o.size - 2 * pad), o);
  if (o.h === undefined && !o.inShape) return l;
  // A set height: the box is that tall, and the words sit at the top, the middle or the bottom of it (never above the top).
  // (in a shape its box is the shape's height, so that its handles are at the shape's edges; the words have already been placed in it)
  const H = o.inShape ? Math.max(l.height, outlineBox(o.inShape.n).maxY / o.size) : Math.max(0, o.h! / o.size - 2 * pad);
  const dy = o.inShape ? 0 : o.valign === "middle" ? Math.max(0, (H - l.height) / 2) : o.valign === "bottom" ? Math.max(0, H - l.height) : 0;
  const key = `${H}|${dy}`;
  let by = heights.get(l);
  if (!by) heights.set(l, (by = new Map()));
  let r = by.get(key);
  if (!r) {
    r = { lines: dy ? l.lines.map((ln) => ({ ...ln, top: ln.top + dy, bottom: ln.bottom + dy, baseline: ln.baseline + dy })) : l.lines, width: l.width, height: H, ...(l.ink ? { ink: l.ink } : {}) };
    by.set(key, r);
  }
  return r;
}

interface Ch {
  cp: number;
  bold: boolean;
  italic: boolean;
  k: number;
  color: string | undefined;
  under: boolean;
  strike: boolean;
  link: string | undefined;
  /** The font file this letter is set in when it is not the text's own, and whether its bold and italic are made by the outline. */
  face: string | undefined;
}

/** A letter set: its glyph in its font, its advance in em before the size of its range, and whether a feature put the glyph there. */
interface Item extends Ch {
  gid: number;
  adv: number;
  tab?: true;
  sub: boolean;
  /** The embedding level of the letter (0 left to right, 1 right to left, 2 a number in right to left text): see bidi.ts. */
  level: number;
}

/** The characters a letter becomes under a change of case (a few letters become two), and the size a small capital has. */
function caseOf(cp: number, caps: TextStyle["caps"], wordStart: boolean): { cps: number[]; k: number } {
  const ch = String.fromCodePoint(cp);
  const to = (t: string): number[] => [...t].map((c) => c.codePointAt(0)!);
  if (caps === "upper") return { cps: to(ch.toUpperCase()), k: 1 };
  if (caps === "lower") return { cps: to(ch.toLowerCase()), k: 1 };
  if (caps === "title") return { cps: wordStart ? to(ch.toUpperCase()) : [cp], k: 1 };
  if (caps === "small") {
    const up = ch.toUpperCase();
    return up !== ch && ch === ch.toLowerCase() ? { cps: to(up), k: SMALL_CAPS } : { cps: [cp], k: 1 };
  }
  return { cps: [cp], k: 1 };
}

/**
 * The layout hugging its letters (TextObject.trim), as a design tool's vertical trim with the side space too: its top at the capitals' top
 * of the first line (the font's H), its bottom at the last line's baseline, each line moved so its first letter's ink is at the edge (the
 * last letter's for right-aligned lines; centred lines stay). Descenders and accents reach past the box: `ink` says how far.
 */
function trimmed(l: TextLayout, assetId: string | undefined, axes: TextStyle["axes"], align: TextAlign): TextLayout {
  if (!l.lines.length) return l;
  const f = fontFor(assetId, axes);
  const upm = f.unitsPerEm;
  const H = f.glyphId(0x48);
  const cap = H && f.glyph(H).contours.length ? f.glyph(H).yMax / upm : 0.7; // (a font with no H: about where capitals end)
  // the ink of a line's letters: [left, right, the end of its last letter's advance]
  const inkOf = (ln: Line): [number, number, number] => {
    let a = Infinity, b = -Infinity, end = 0;
    for (const g of ln.glyphs) {
      if (g.cp === 32 || !g.gid) continue;
      const font = fontFor(g.face ?? assetId, axes);
      const gl = font.glyph(g.gid);
      if (!gl.contours.length) continue;
      const k = glyphScale(ln, g) / font.unitsPerEm;
      a = Math.min(a, g.x + gl.xMin * k);
      b = Math.max(b, g.x + gl.xMax * k);
      end = Math.max(end, g.x + g.adv);
    }
    return [a, b, end];
  };
  const first = l.lines[0]!, last = l.lines[l.lines.length - 1]!;
  const big = (ln: Line): number => Math.max(ln.scale, ...ln.glyphs.map((g) => glyphScale(ln, g)));
  const top = first.baseline - cap * big(first);
  const edges = l.lines.map(inkOf);
  const maxEnd = Math.max(...edges.map((e) => e[2]));
  const auto = Math.abs(l.width - maxEnd) < 1e-9; // (an auto width is its longest line: it hugs that line's ink too)
  let width = 0;
  const lines = l.lines.map((ln, i) => {
    const [a, b, end] = edges[i]!;
    const dx = !Number.isFinite(a) ? 0 : align === "left" || align === "justify" ? -a : align === "right" ? end - b : 0;
    if (Number.isFinite(b)) width = Math.max(width, b + dx);
    return { ...ln, top: ln.top - top, bottom: ln.bottom - top, baseline: ln.baseline - top, glyphs: dx ? ln.glyphs.map((g) => ({ ...g, x: g.x + dx })) : ln.glyphs, decos: dx ? ln.decos.map((d) => ({ ...d, x0: d.x0 + dx, x1: d.x1 + dx })) : ln.decos };
  });
  const reach = Math.max(l.ink ?? 0, (-f.descender / upm) * big(last), (f.ascender / upm - cap) * big(first));
  return { lines, width: auto && (align === "left" || align === "justify") ? width : l.width, height: Math.max(0, last.baseline - top), ...(reach > 0 ? { ink: reach } : {}) };
}

function compute(md: string, wrapEm: number, style: Required<Pick<TextStyle, "lineHeight" | "tracking" | "align" | "paraGap" | "indent" | "kerning" | "features">> & { assetId: string | undefined; caps: TextStyle["caps"] | undefined; maxLines: number | undefined; axes: Axes | undefined }, flow?: Flow, startY = 0): TextLayout {
  const { lineHeight, tracking, align, assetId, paraGap, indent: firstIndent, caps, maxLines, kerning, features, axes } = style;
  const f = fontFor(assetId, axes);
  const upm = f.unitsPerEm;
  const advance = (cp: number, ref: string | undefined = assetId): { gid: number; adv: number } => {
    const font = fontFor(ref, axes);
    const gid = font.glyphId(cp);
    return { gid, adv: (gid ? font.glyph(gid).advance / font.unitsPerEm : fallbackAdvance(cp)) + tracking };
  };
  /** The letters of a block as glyphs: features turn letters into others (ligatures...) and kerning moves neighbours, within a run of one font and look. */
  const setItems = (chars: readonly Ch[]): Item[] => {
    const out: Item[] = [];
    const sameRun = (a: Ch, b: Ch): boolean => a.face === b.face && a.bold === b.bold && a.italic === b.italic && a.k === b.k && a.color === b.color && a.under === b.under && a.strike === b.strike && a.link === b.link;
    for (let i = 0; i < chars.length; ) {
      const c = chars[i]!;
      if (c.cp === 9) {
        // (a tab is a space as wide as the way to the next stop, known once its place on the line is)
        out.push({ ...c, cp: 32, gid: advance(32, c.face).gid, adv: 0, sub: false, level: 0, tab: true });
        i++;
        continue;
      }
      if (c.cp < 32) {
        i++;
        continue;
      }
      const font = fontFor(c.face ?? assetId, axes);
      const joins = joiningOf(c.cp) !== "U";
      const shape = (kerning || features.length > 0 || joins) && c.cp !== 32 && font.glyphId(c.cp) !== 0;
      if (!shape) {
        const a = advance(c.cp, c.face);
        out.push({ ...c, gid: a.gid, adv: a.adv, sub: false, level: 0 });
        i++;
        continue;
      }
      let j = i;
      while (j < chars.length && chars[j]!.cp > 32 && font.glyphId(chars[j]!.cp) !== 0 && sameRun(c, chars[j]!)) j++;
      const run = chars.slice(i, j);
      // Arabic letters take the forms their neighbours give them, and the joined ligatures the font requires
      const arabic = run.some((r) => joiningOf(r.cp) !== "U");
      const tags = arabic ? [...new Set([...features, "rlig", "liga"])] : features;
      const shaped = tags.length ? font.shape(run.map((r) => font.glyphId(r.cp)), tags, arabic ? arabicForms(run.map((r) => r.cp)) : undefined) : run.map((r) => ({ gid: font.glyphId(r.cp), n: 1 }));
      const first = out.length;
      let at = 0;
      for (const g of shaped) {
        const src = run[Math.min(at, run.length - 1)]!;
        const plain = font.glyphId(src.cp);
        out.push({ ...src, gid: g.gid, adv: font.glyph(g.gid).advance / font.unitsPerEm + tracking, sub: g.gid !== plain || g.n !== 1, level: 0 });
        at += g.n;
      }
      if (kerning) for (let k = first; k + 1 < out.length; k++) out[k]!.adv += font.kern(out[k]!.gid, out[k + 1]!.gid) / font.unitsPerEm;
      i = j;
    }
    return out;
  };
  /** The stop after `x` (em of the block): every TAB_SPACES spaces, the one after when it is less than half a digit away, as a browser's. */
  const tabStop = (x: number): number => {
    const step = TAB_SPACES * advance(32).adv;
    if (!(step > 0)) return x;
    const next = (Math.floor(x / step + 1e-9) + 1) * step;
    return next - x < advance(48).adv / 2 ? next + step : next;
  };
  const lines: Line[] = [];
  let width = Number.isFinite(wrapEm) ? wrapEm : 0;
  let y = startY;
  let ink = 0; // (how far the letters reach past their lines: see TextLayout.ink)
  /** The stretch of the shape the line being set runs in (none past the end of the shape: the words go on, visibly, under it). */
  let band: { x0: number; x1: number } | null = null;
  const blocks = parse(md);
  const numbers = listNumbers(blocks);
  blocks.forEach((b, bi) => {
    const s = BLOCK_SCALE[b.type];
    const list = b.type === "ul" || b.type === "ol";
    const level = list ? b.level ?? 0 : 0;
    const indent = list ? LIST_INDENT * (level + 1) : 0;
    // the first line of a paragraph starts further in; less than nothing, the others do instead (a hanging indent)
    const startIn = b.type === "p" ? Math.max(0, firstIndent) : 0, restIn = b.type === "p" ? Math.max(0, -firstIndent) : 0;
    let avail = wrapEm - indent;
    /** The room for the next line: the first height of the shape from here where one fits. */
    const refit = (): void => {
      if (!flow) return;
      const lh = lineHeight * s;
      for (band = flow.span(y, y + lh); !band && y < flow.height; band = flow.span(y, y + lh)) y += 0.25;
      avail = (band ? band.x1 - band.x0 : wrapEm) - indent;
    };
    const chars: Ch[] = [];
    let wordStart = true;
    for (const sp of b.spans) {
      for (const c of sp.text) {
        const { cps, k } = caseOf(c.codePointAt(0)!, caps, wordStart);
        wordStart = c === " " || c === "\t";
        for (const cp of cps) {
          // bold and italic words: the family's own bold or italic file when the library has one, else made from the outline
          const v = variantOf(sp.font ?? assetId, sp.bold, sp.italic);
          chars.push({ cp, bold: v.fakeBold, italic: v.fakeItalic, k: (sp.scale ?? 1) * k, color: sp.color, under: sp.underline === true || sp.link !== undefined, strike: sp.strike === true, link: sp.link, face: v.ref !== assetId ? v.ref : undefined });
        }
      }
    }
    const items = setItems(chars);
    // Hebrew and Arabic: the order each line is read in, and brackets that turn round in right to left runs
    if (hasRtl(items.map((it) => it.cp))) {
      const { levels } = bidiLevels(items.map((it) => it.cp));
      items.forEach((it, k) => {
        it.level = levels[k]!;
        const m = it.level & 1 ? mirrored(it.cp) : null;
        if (m !== null) {
          const a = advance(m, it.face);
          if (a.gid) {
            it.cp = m;
            it.gid = a.gid;
          }
        }
      });
    }
    let line: Item[] = [];
    let first = true;
    const emit = (glyphs: typeof line, last = false): void => {
      if (flow?.hide && !band && y >= flow.height && lines.length) return; // (past the end of the shape, and asked not to show)
      // A line is as tall as its biggest range (a line of small text is small); an empty line is the block's.
      const big = glyphs.filter((g) => g.cp !== 32).reduce((m, g) => Math.max(m, g.k), 0) || 1;
      const lh = lineHeight * s * big;
      const placed: PlacedGlyph[] = [];
      if (first && list) {
        let mx = MARK_AT + LIST_INDENT * level;
        const lead = glyphs.find((g) => g.cp !== 32)?.color; // (the number or dot in the colour of the line's first word, as in a word processor)
        if (b.check !== undefined) {
          // (a task's box: a blank glyph the box is drawn on, as wide as it is tall)
          placed.push({ cp: 32, gid: advance(32).gid, x: mx, adv: TASK_BOX, bold: false, italic: false, box: b.check, ...(lead ? { color: lead } : {}) });
        } else for (const c of b.type === "ul" ? BULLETS[level % BULLETS.length]! : `${numbers[bi]}.`) {
          const a = advance(c.codePointAt(0)!);
          placed.push({ cp: c.codePointAt(0)!, gid: a.gid, x: mx, adv: a.adv, bold: false, italic: false, ...(lead ? { color: lead } : {}) });
          mx += a.adv;
        }
      }
      let x = indent + (first ? startIn : restIn);
      // set in the order the line is read in (the letters were kept in the order they are typed)
      const set = glyphs.some((g) => g.level) ? visualOrder(glyphs.map((g) => g.level), 0, glyphs.length).map((k) => glyphs[k]!) : glyphs;
      for (const g of set) {
        placed.push({ cp: g.cp, gid: g.gid, x, adv: g.adv * s, bold: g.bold, italic: g.italic, ...(g.k !== 1 ? { k: g.k } : {}), ...(g.color ? { color: g.color } : {}), ...(g.under ? { under: true as const } : {}), ...(g.strike ? { strike: true as const } : {}), ...(g.link ? { link: g.link } : {}), ...(g.face ? { face: g.face } : {}), ...(g.sub ? { sub: true as const } : {}) });
        x += g.adv * s;
      }
      if (align === "justify" && !last && (flow ? !!band : Number.isFinite(wrapEm))) x = justify(placed, glyphs.length, indent + (first ? startIn : restIn), band ? band.x1 - band.x0 : wrapEm);
      if (flow) {
        // (in its stretch of the shape, aligned there)
        const w = band ? band.x1 - band.x0 : wrapEm;
        const d = (band?.x0 ?? 0) + (align === "center" ? Math.max(0, (w - x) / 2) : align === "right" ? Math.max(0, w - x) : 0);
        for (let i = 0; i < placed.length; i++) placed[i] = { ...placed[i]!, x: placed[i]!.x + d };
      } else width = Math.max(width, x);
      const content = ((f.ascender - f.descender) / upm) * s * big;
      ink = Math.max(ink, (content - lh) / 2);
      lines.push({ top: y, bottom: y + lh, baseline: y + (lh - content) / 2 + (f.ascender / upm) * s * big, scale: s, glyphs: placed, decos: [] });
      y += lh;
      first = false;
    };
    let x = startIn;
    let lastSpace = -1;
    refit();
    /** A first word too long for the stretch here: lower down, where the shape is wider, it fits whole (false: nowhere, it will be broken). */
    const roomBelow = (need: number): boolean => {
      if (!flow) return false;
      const y0 = y;
      for (; y < flow.height; y += 0.25) {
        refit();
        if (band && avail >= need) return true;
      }
      y = y0;
      refit();
      return false;
    };
    for (const c of items) {
      const a = { gid: c.gid, adv: c.adv };
      if (c.tab) a.adv = (tabStop(x / s) - x / s) / c.k;
      const adv = a.adv * c.k * s;
      if (c.cp !== 32 && x + adv > avail && line.some((g) => g.cp !== 32) && !(lastSpace < 0 && roomBelow(x + adv))) {
        const carry = lastSpace >= 0 ? line.slice(lastSpace + 1) : [];
        // (the spaces it breaks at hang past its end: a centred line is centred by its words)
        let to = lastSpace >= 0 ? lastSpace : line.length;
        while (to > 0 && line[to - 1]!.cp === 32) to--;
        emit(line.slice(0, to));
        refit();
        line = carry;
        x = restIn + carry.reduce((t, g) => t + g.adv * s, 0);
        lastSpace = -1;
      }
      if (c.cp === 32) lastSpace = line.length;
      line.push({ ...c, adv: a.adv * c.k });
      x += adv;
    }
    emit(line, true);
    const next = blocks[bi + 1];
    if (next) y += list && (next.type === "ul" || next.type === "ol") ? ITEM_GAP : paraGap;
  });
  if (maxLines !== undefined && lines.length > maxLines) {
    // Cut at the limit, and say so: the last line ends in an ellipsis that is kept inside the width.
    lines.length = maxLines;
    y = lines[maxLines - 1]!.bottom;
    const ln = lines[maxLines - 1]!;
    const glyphs = ln.glyphs.slice();
    const dots = advance(0x2026);
    const lastG = glyphs[glyphs.length - 1];
    const k = lastG?.k ?? 1;
    const em = ln.scale * k;
    const end = (): number => (glyphs.length ? glyphs[glyphs.length - 1]!.x + glyphs[glyphs.length - 1]!.adv : 0);
    while (glyphs.length && (glyphs[glyphs.length - 1]!.cp === 32 || (Number.isFinite(wrapEm) && end() + dots.adv * em > wrapEm))) glyphs.pop();
    glyphs.push({ cp: 0x2026, gid: dots.gid, x: end(), adv: dots.adv * em, bold: false, italic: false, ...(k !== 1 ? { k } : {}) });
    lines[maxLines - 1] = { ...ln, glyphs };
    width = Math.max(width, end());
  }
  if (!flow && (align === "center" || align === "right")) {
    // The width the lines align in: the set width, or (no wrapping) the widest line.
    const W = Number.isFinite(wrapEm) ? Math.max(wrapEm, width) : width;
    lines.forEach((ln, i) => {
      const end = ln.glyphs.reduce((m, g) => Math.max(m, g.x + g.adv), 0);
      const d = align === "center" ? (W - end) / 2 : W - end;
      if (d > 0) lines[i] = { ...ln, glyphs: ln.glyphs.map((g) => ({ ...g, x: g.x + d })) };
    });
  }
  return { lines: lines.map(withDecos), width, height: Math.max(y, lineHeight), ...(ink > 0 ? { ink } : {}) };
}

/** The lines under and through the runs of glyphs that ask for them (a run: neighbours with the same kind, size and colour), at the final places. */
function withDecos(line: Line): Line {
  const decos: Deco[] = [];
  for (const g of line.glyphs) if (g.box !== undefined) decos.push({ kind: g.box ? "boxOn" : "box", x0: g.x, x1: g.x + g.adv, k: 1, ...(g.color ? { color: g.color } : {}) });
  for (const kind of ["under", "strike"] as const) {
    let run: { x0: number; x1: number; k: number; color: string | undefined } | null = null;
    const end = (): void => {
      if (run) decos.push({ kind, x0: run.x0, x1: run.x1, k: run.k, ...(run.color ? { color: run.color } : {}) });
      run = null;
    };
    for (const g of line.glyphs) {
      const on = (kind === "under" ? g.under : g.strike) === true;
      const k = g.k ?? 1;
      if (!on || (run && (run.k !== k || run.color !== g.color))) end();
      if (!on) continue;
      if (run) run.x1 = g.x + g.adv;
      else run = { x0: g.x, x1: g.x + g.adv, k, color: g.color };
    }
    end();
  }
  return decos.length ? { ...line, decos } : line;
}

/** Spread the spaces of a line so it ends at the wrap width; returns where it ends. `n` words' glyphs follow any list marker in `placed`. */
function justify(placed: PlacedGlyph[], n: number, indent: number, wrapEm: number): number {
  const from = placed.length - n;
  const spaces = placed.slice(from).filter((g) => g.cp === 32).length;
  const end = placed.length ? placed[placed.length - 1]!.x + placed[placed.length - 1]!.adv : indent;
  if (!spaces || end >= wrapEm) return end;
  const extra = (wrapEm - end) / spaces;
  let shift = 0;
  for (let i = from; i < placed.length; i++) {
    const g = placed[i]!;
    placed[i] = { ...g, x: g.x + shift };
    if (g.cp === 32) shift += extra;
  }
  return wrapEm;
}

/** The address a click at `p` (local units of the text, from its top-left) would follow, if the letter there is a link. */
export function linkAt(o: TextObject, p: { x: number; y: number }): string | null {
  const x = p.x / o.size;
  const y = p.y / o.size;
  for (const line of layoutOf(o).lines) {
    if (y < line.top || y > line.bottom) continue;
    for (const g of line.glyphs) if (g.link && x >= g.x && x <= g.x + g.adv) return g.link;
  }
  return null;
}
