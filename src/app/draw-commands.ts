import { PEN_KINDS, type PenKind, TAPERS, type Taper } from "../interaction/pens";
import type { Command, Options, OptionSpec, Result } from "../commands/types";
import { REASON } from "../commands/types";
import type { CanvasObject, ObjectId, PathObject, StrokeObject, TextObject } from "../doc/model";
import { isPaint, type Paint } from "../doc/paint";
import type { DashChoice } from "../doc/stroke-look";
import { GENERATORS, generatorById } from "../gen";
import { type FontRow, GRADIENT_DOC, PAINT_WORDS, PATTERN_DOC, SHEET, madeByName } from "./draw-words";
import { be, plural } from "../doc/plural";
import { MAX_MARKDOWN_LENGTH } from "../text/markdown";
import { fitWidth } from "../text/text-style";
import { AREA, PICTURE_MAX, lookedAt, pictureValue, studyCommands } from "./study-commands";
import { transformCommands } from "./transform-commands";
import { strandCommands } from "./strand-commands";
import { type Adjust, SURFACES, cleanAdjust, validAdjust } from "../doc/adjust";
import { cleanName } from "../doc/file-names";
import { traceColours } from "../assets/trace-colours";
import { sourceIds, texturesOf } from "../doc/texture";
import { rampValid } from "../doc/pen-line";
import { type Drawing, type PathLook, type Near, type PenLine, boxIn, boxRow, detailsOf, drawPath, drawStrokes, drawSvg, groupsOn, inStroke, lineData, nodesOf, pictureTarget, placeTrace, sheetView, subsFrom } from "./draw-items";
import type { ExportTarget } from "./export-render";
import { keepStage } from "../canvas/focus";
import { erased, penChanged } from "../doc/pen-edit";
import { asOne, outOfOne } from "../doc/one-group";
import { withStyleLinks } from "../doc/style-links";
import { normalizeUnit } from "../doc/edit-ops";

/**
 * Drawing and design without a pointer (ADR 0205), for AI agents, macros and tools: pen strokes and paths by their points, SVG text, a
 * path's nodes, a turn by degrees, an item in full, a picture of the canvas, the fonts and the pattern generators. The drawing itself is
 * src/app/draw-items.ts.
 */
export interface DrawHost {
  onCanvas(): boolean;
  readOnly(): boolean;
  /** The canvas in use. */
  canvas(): Drawing;
  rotate(ids: readonly ObjectId[], degrees: number, to: boolean): boolean;
  setNodes(id: ObjectId, sub: PathObject["sub"]): boolean;
  fonts(): Promise<FontRow[]>;
  pattern(v: Readonly<Record<string, unknown>>): Paint | { error: string };
  styledPaints(o: Options): Promise<{ options: Options; links?: Record<string, string> } | string>;
  /** The saved styles an item follows, by part. */
  stylesOf(o: CanvasObject): { styles?: Record<string, unknown> };
  /** The picture of a part of the canvas, hidden items left out. */
  picture(t: ExportTarget, w: number, h: number, background: "canvas" | "white" | "transparent"): Promise<HTMLCanvasElement>;
  /** A picture's file kept in the library and placed, or one already there by its hash: its item, or why not. */
  placePicture(file: File | string, at: { x: number; y: number; w?: number; h?: number }, sheet: ObjectId | undefined, own: { name?: string; opacity?: number; locked?: true }): Promise<{ id: ObjectId } | { error: string }>;
}
const NAME: OptionSpec = { name: "name", type: "text", doc: "its layer name" };
const OPACITY: OptionSpec = { name: "opacity", type: "number", doc: "0.01 to 1 (default 1)", min: 0.01, max: 1 };
const X: OptionSpec = { name: "x", type: "number", doc: "left, in px of the view, or of the sheet (default 0)", min: -1e9, max: 1e9 };
const Y: OptionSpec = { name: "y", type: "number", doc: "top, in px of the view, or of the sheet (default 0)", min: -1e9, max: 1e9 };
const PEN: OptionSpec[] = [
  { name: "pen", type: "choice", doc: "fine (default; pressure makes it thinner and thicker), pencil (grainy, darker where pressed), ink (a nib: thick across it, thin along it), brush (thin to thick by pressure, tapered), marker and highlighter (darken what is under them), crayon, watercolour or dashed", choices: PEN_KINDS },
  { name: "color", type: "colour", doc: "#rrggbb (default: the pen's)" },
  { name: "width", type: "number", doc: "px at middle pressure, 0.5, or with no pressure given (default 3); at full pressure fine is 1.7 times as wide, brush 2, ink 1.55, pencil, crayon and watercolour 1.3, the others the same", min: 0.1, max: 1000 },
  { name: "taper", type: "choice", doc: "thin where it starts, where it ends, or both (default none; a brush: both)", choices: ["none", ...TAPERS] },
  { name: "wobble", type: "number", doc: "0 to 100: drawn by an unsteady hand, for sketches and childlike letters (default 0)", min: 0, max: 100 },
  { name: "seed", type: "number", doc: "which wobble and grain: the same number gives the same line", min: 0, max: 1e9 },
  { name: "tip", type: "choice", doc: "a marker's: round (default) or flat", choices: ["round", "flat"] },
  { name: "colors", type: "json", doc: 'its colours from start to end in place of one: ["#rrggbb", …], 2 to 8, each may be see-through (#rrggbbaa): a line that fades into what is under it' },
  { name: "fade", type: "boolean", doc: "as see-through as it is pressed lightly: pressure 1 whole, 0.5 half, 0 nothing" },
  { name: "smooth", type: "number", doc: "0 straight from point to point, 100 (default) a curve through them", min: 0, max: 100 },
];
const MISSING_CLIP = (svg: string): string => {
  const dom = new DOMParser().parseFromString(svg, "image/svg+xml"), had = new Set([...dom.querySelectorAll("clipPath")].map((e) => e.id)), gone = new Map<string, number>();
  for (const el of dom.querySelectorAll("[clip-path], [style*='clip-path']")) {
    const of = /url\(\s*['"]?#([^'")]+)/.exec(el.getAttribute("clip-path") ?? el.getAttribute("style") ?? "")?.[1]?.trim();
    if (of && !had.has(of)) gone.set(of, (gone.get(of) ?? 0) + 1);
  }
  return [...gone].map(([name, n]) => `Clip "${name}" was not found: ${plural(n, "part")} ${be(n)} not clipped.`).join(" ");
};
const FILTER: OptionSpec = { name: "filter", type: "text", doc: "only those with all these words in their name or kind (handwriting, serif, waves, tiles…)" };
const matches = (o: Options, of: string): boolean => (str(o, "filter") ?? "").toLowerCase().split(/\s+/).every((w) => of.toLowerCase().includes(w));
/** Where a new item goes among the others. */
const NEAR: OptionSpec[] = [
  { name: "above", type: "id", doc: "put it just over this item or group, on its sheet (default: on top of everything)" }, { name: "below", type: "id", doc: "put it just under this one" },
  { name: "clipTo", type: "id", doc: "shown only inside this closed shape, which stays as it is: folds and shadows that end at its edge, with no copy of it to make (all that is clipped to one shape is on one mask, which follows the shape)" },
];
const nearOf = (o: Options): Near | undefined => {
  const at = (str(o, "above") ? { id: str(o, "above")!, over: true } : str(o, "below") ? { id: str(o, "below")!, over: false } : str(o, "clipTo") ? { id: "", over: true } : undefined);
  return at && str(o, "clipTo") ? { ...at, clipTo: str(o, "clipTo")! } : at;
};

const str = (o: Options, k: string): string | undefined => (typeof o[k] === "string" && (o[k] as string).trim() ? (o[k] as string) : undefined);
const num = (o: Options, k: string): number | undefined => (typeof o[k] === "number" ? (o[k] as number) : undefined);
const own = (o: Options): { name?: string; opacity?: number } => ({ ...(str(o, "name") ? { name: str(o, "name")!.trim().slice(0, 200) } : {}), ...(num(o, "opacity") !== undefined ? { opacity: num(o, "opacity")! } : {}) });
const fail = (error: string): Result => ({ ok: false, error });

/** A line's options as it is drawn, or what is wrong with them. `i`: which of several. */
function lineOf(o: Options, i = ""): PenLine | string {
  const pts = o["points"];
  if (!Array.isArray(pts) || pts.length < 2 || pts.length > 50_000) return `points${i} is a list of 2 or more [x, y] or [x, y, pressure].`;
  if (!pts.every((p) => Array.isArray(p) && (p.length === 2 || p.length === 3) && p.every((v) => typeof v === "number" && Number.isFinite(v) && Math.abs(v) <= 1e9) && (p[2] === undefined || (p[2] >= 0 && p[2] <= 1)))) return `points${i}: each is [x, y] or [x, y, pressure] with pressure from 0 to 1.`;
  if (pts.every((p) => p[0] === pts[0][0] && p[1] === pts[0][1])) return `points${i} are all in one place.`;
  const pen = o["pen"] ?? "fine", color = o["color"], width = o["width"] ?? 3, smooth = o["smooth"] ?? 100;
  if (!PEN_KINDS.includes(pen as PenKind)) return `pen${i} is one of ${PEN_KINDS.join(", ")}.`;
  if (color !== undefined && !(typeof color === "string" && /^#[0-9a-f]{6}([0-9a-f]{2})?$/i.test(color))) return `color${i} is #rrggbb.`;
  if (typeof width !== "number" || !(width > 0 && width <= 1000)) return `width${i} is px over 0.`;
  if (typeof smooth !== "number" || !(smooth >= 0 && smooth <= 100)) return `smooth${i} is 0 to 100.`;
  const { taper, wobble, seed, tip, colors, fade } = o;
  if (colors !== undefined && !rampValid(colors)) return `colors${i} is 2 to 8 colours, #rrggbb or #rrggbbaa.`;
  if (taper !== undefined && taper !== "none" && !TAPERS.includes(taper as Taper)) return `taper${i} is none, ${TAPERS.join(", ")}.`;
  if (wobble !== undefined && !(typeof wobble === "number" && wobble >= 0 && wobble <= 100)) return `wobble${i} is 0 to 100.`;
  if (seed !== undefined && !(typeof seed === "number" && seed >= 0 && seed <= 1e9)) return `seed${i} is a number from 0.`;
  return { points: pts as number[][], pen: pen as PenKind, ...(taper && taper !== "none" ? { taper: taper as Taper } : {}), ...(wobble ? { wobble: wobble as number } : {}), ...(seed !== undefined ? { seed: Math.round(seed as number) } : {}), ...(tip === "flat" ? { flat: true as const } : {}), ...(colors ? { ramp: (colors as string[]).map((c) => c.toLowerCase()) } : {}), ...(fade === true ? { fade: true as const } : {}), ...(color ? { color: (color as string).toLowerCase() } : {}), widthPx: width, smooth };
}

const fileName = (name: string, ext: string): string => `${cleanName(name, "kept", "picture")}.${ext}`;
/** What kind of picture bytes are, by how they start; null for anything else. */
const pictureType = (b: Uint8Array): "png" | "jpeg" | "webp" | "gif" | null => {
  const s = String.fromCharCode(...b.slice(0, 12));
  return s.startsWith("\x89PNG") ? "png" : s.startsWith("\xff\xd8\xff") ? "jpeg" : s.startsWith("GIF8") ? "gif" : s.startsWith("RIFF") && s.slice(8) === "WEBP" ? "webp" : null;
};

/** SVG text with nothing that runs or reaches out of it; null when it is not SVG. */
export function cleanSvg(text: string): string | null {
  const dom = new DOMParser().parseFromString(text, "image/svg+xml");
  const root = dom.documentElement;
  if (root.nodeName.toLowerCase() !== "svg" || dom.querySelector("parsererror")) return null;
  for (const el of [...root.querySelectorAll("*")]) if (/^(script|foreignobject|iframe|object|embed|audio|video|animate|set|animatetransform|animatemotion)$/i.test(el.localName)) el.remove();
  for (const el of [root, ...root.querySelectorAll("*")]) {
    for (const a of [...el.attributes]) {
      const out = /url\(\s*["']?\s*(?!#|data:image\/)/i.test(a.value) || /@import/i.test(a.value);
      if (/^on/i.test(a.localName) || out || (a.localName === "href" && !/^\s*(#|data:image\/(png|jpeg|webp|gif);)/i.test(a.value))) el.removeAttributeNode(a);
    }
    if (el.localName === "style" && /@import|url\(\s*["']?\s*(?!#|data:image\/)/i.test(el.textContent ?? "")) el.remove();
  }
  return new XMLSerializer().serializeToString(root);
}

export function drawCommands(h: DrawHost): Command[] {
  const canvas = (): string | null => (h.onCanvas() ? null : REASON.notOnCanvas);
  const writable = (): string | null => canvas() ?? (h.readOnly() ? REASON.readOnly : null);
  /** `fn` with its numbers measured from the sheet asked for (`sheet`), or from the view. */
  const placed = (o: Options, fn: (c: Drawing, sheet: ObjectId | undefined) => Result): Result => {
    const c = h.canvas(), id = str(o, "sheet");
    if (!id) return fn(c, undefined);
    const v = sheetView(c, id);
    return v ? c.view.through(v.camera, () => fn(c, id)) : fail(`"${id}" is not a sheet on this canvas.`);
  };
  const item = (c: Drawing, id: unknown): CanvasObject | undefined => (typeof id === "string" ? c.doc.get(id) : undefined);
  const cmd = (id: string, group: string, title: string, hint: string, options: OptionSpec[], exec: NonNullable<Command["exec"]>, extra: Partial<Command> = {}): Command => ({ id, group, title, hint, options, exec, risk: "edit", why: writable, unlisted: true, ...extra });
  const ids: OptionSpec = { name: "ids", type: "ids", doc: "the items, or groups by their ids", required: true };
  /** Whether a target shows pictures of the library (the person's files). */
  const showsFiles = (t: ExportTarget | null): boolean => {
    const { doc } = h.canvas();
    // (an objects fill of drawings is none; of pictures, it is)
    const file = (id: string, deep = 0): boolean => {
      const o = doc.get(id);
      return o?.kind === "image" || texturesOf(o).some((t) => t.src.kind === "asset" || (deep < 4 && sourceIds(t).some((s) => file(s, deep + 1))));
    };
    return !!t && [...t.ids].some((id) => file(id));
  };

  const drawn = (o: Options, links: Record<string, string> | undefined): Result | Promise<Result> => {
    const look: PathLook = { ...own(o), ...(links ? { styles: links } : {}) };
    for (const k of ["fill", "stroke"] as const) {
      const v = o[k];
      if (v === undefined) continue;
      if (typeof v === "object" && madeByName(v)) {
        const p = h.pattern(v as Record<string, unknown>);
        if (typeof p === "object" && "error" in p) return fail(p.error);
        look[k] = p;
        continue;
      }
      if (v !== null && !isPaint(v)) return fail(`${k} is a colour (#rrggbb), a gradient, an objects fill (see paint.set) or null for none.`);
      look[k] = v as Paint | null;
    }
    if (num(o, "width") !== undefined) look.widthPx = num(o, "width")!;
    if (o["cap"]) look.cap = o["cap"] as NonNullable<PathLook["cap"]>;
    if (o["join"]) look.join = o["join"] as NonNullable<PathLook["join"]>;
    if (o["dash"]) look.dash = o["dash"] as DashChoice;
    return placed(o, (c, sheet) => {
      const r = drawPath(c, String(o["d"]), num(o, "x") ?? 0, num(o, "y") ?? 0, look, sheet, nearOf(o));
      return typeof r === "string" ? { ok: true, made: [r] } : fail(r.error);
    });
  };

  return [
    cmd("stroke.create", "Draw", "Draw a stroke", "With a pen, through points", [{ name: "points", type: "json", doc: "[[x, y], …] or [[x, y, pressure 0 to 1], …] in px, at least 2", required: true }, ...PEN, { name: "objects", type: "json", doc: 'your own items laid along the line instead of ink, live, each turned with it: {"ids": [items, sheets or groups], "spacing" -0.5 (each half over the one before: a rope, a braid, a chain) to 20 (0: touching), "size" 1 (as high as width) , "rotation" degrees, "order", "flip"} (what paint.set\'s objects fill takes in "vary" is taken too)' }, SHEET, NAME, OPACITY, ...NEAR], (o) => {
      const l = lineOf(o);
      if (typeof l === "string") return fail(l);
      if (o["objects"] !== undefined) {
        const { ids: of, spacing = 0.2, size = 1, rotation = 0, ...vary } = (o["objects"] ?? {}) as Record<string, unknown>;
        return drawn({ ...o, d: lineData(l), x: 0, y: 0, cap: "butt", fill: null, stroke: { type: "texture", src: { kind: "objects", ids: of }, tile: "edge", scale: size, spacing: [spacing, 0], rotation, vary: { each: true, ...vary } } }, undefined);
      }
      return placed(o, (c, sheet) => {
        const r = drawStrokes(c, [l], sheet, own(o), true, nearOf(o));
        return typeof r === "string" ? fail(r) : { ok: true, made: r.ids, ...(r.group ? { value: { group: r.group }, note: "One line, grouped: the pen draws it in several passes. Every command takes the group's id in ids." } : {}) };
      });
    }, { words: "pen pencil ink marker hand freehand sketch handwriting line draw paint" }),
    cmd("strokes.create", "Draw", "Draw several strokes", "Many lines, one undo step", [{ name: "strokes", type: "json", doc: 'a list of lines: [{ "points": [[x, y], …], "pen", "color", "width", "smooth" }, …]; what a line leaves out is taken from the options below', required: true }, ...PEN, SHEET, { ...NAME, doc: "the group's layer name" }, OPACITY, { name: "group", type: "boolean", doc: "all in one group (default true); its id is in the answer, and stands for them in any ids" }, ...NEAR], (o) => {
      const list = o["strokes"];
      if (!Array.isArray(list) || !list.length || list.length > 2000) return fail("strokes is a list of 1 to 2,000 lines.");
      const lines: PenLine[] = [];
      for (const [i, s] of list.entries()) {
        const l = s && typeof s === "object" ? lineOf({ pen: o["pen"], color: o["color"], width: o["width"], smooth: o["smooth"], taper: o["taper"], wobble: o["wobble"], seed: o["seed"], tip: o["tip"], colors: o["colors"], fade: o["fade"], ...(s as Options) }, ` of line ${i}`) : `Line ${i} is not { points }.`;
        if (typeof l === "string") return fail(l);
        lines.push(l);
      }
      return placed(o, (c, sheet) => {
        const r = drawStrokes(c, lines, sheet, own(o), o["group"] !== false, nearOf(o));
        return typeof r === "string" ? fail(r) : { ok: true, made: r.ids, value: { strokes: lines.length, ...(r.group ? { group: r.group } : {}) } };
      });
    }, { words: "pen pencil ink marker hand freehand sketch handwriting lines draw" }),
    cmd("stroke.setPen", "Draw", "Change the pen", "Of strokes already drawn", [ids, ...PEN.filter((x) => x.name !== "smooth").map((x) => ({ ...x, doc: `${x.doc.replace(/ \(default[^)]*\)/, "")}; left out: as it is` })), { name: "smooth", type: "number", doc: "0 to 100: the line drawn again smoother, with fewer points (default 0: as it is)", min: 0, max: 100 }], (o) => {
      const { doc, editor } = h.canvas(), c = h.canvas();
      if (editor.blockEdit()) return fail("The canvas cannot be changed now.");
      const list = o["ids"] as string[], strokes = list.map((id) => doc.get(id)).filter((x): x is StrokeObject => x?.kind === "stroke" && !x.locked);
      if (!strokes.length) return fail("None of those is a pen stroke (path.create and the shapes make paths).");
      if (["pen", "color", "width", "taper", "wobble", "seed", "tip", "smooth", "colors", "fade"].every((k) => o[k] === undefined)) return fail("Say what to change: pen, color, width, taper, wobble, seed, tip, colors, fade or smooth.");
      if (o["colors"] !== undefined && o["colors"] !== null && !rampValid(o["colors"])) return fail("colors is 2 to 8 colours, #rrggbb or #rrggbbaa, or null for one colour.");
      const put = strokes.map((s) => {
        const own = inStroke(c, s)?.px;
        return withStyleLinks(penChanged(s, {
          ...(o["pen"] ? { kind: o["pen"] as PenKind } : {}), ...(o["taper"] ? { taper: o["taper"] === "none" ? null : (o["taper"] as Taper) } : {}), ...(num(o, "wobble") !== undefined ? { wobble: num(o, "wobble")! } : {}), ...(num(o, "seed") !== undefined ? { seed: Math.round(num(o, "seed")!) } : {}),
          ...(o["tip"] ? { flat: o["tip"] === "flat" } : {}), ...(str(o, "color") ? { color: str(o, "color")!.toLowerCase() } : {}), ...(num(o, "width") !== undefined && own ? { width: num(o, "width")! * own } : {}), ...(o["colors"] !== undefined ? { ramp: o["colors"] as string[] | null } : {}), ...(typeof o["fade"] === "boolean" ? { fade: o["fade"] } : {}), ...(num(o, "smooth") ? { smooth: num(o, "smooth")! } : {}),
        }, own), { pen: null, ...(o["color"] ? { fill: null } : {}) });
      });
      doc.commit(doc.transaction(put.length === 1 ? "Change the pen" : `Change the pen of ${put.length} strokes`, put));
      editor.changed();
      return { ok: true, changed: put.map((x) => x.id), ...(put.length < list.length ? { note: `${list.length - put.length} of them are not strokes, or are locked: left as they are.` } : {}) };
    }, { words: "pen brush pencil ink marker taper wobble smooth simplify redraw" }),
    cmd("stroke.erase", "Draw", "Erase part", "Of strokes, along a line", [{ ...ids, required: false, doc: "only these strokes, or groups by their ids (default: every stroke it passes over)" }, { name: "points", type: "json", doc: "where the eraser goes: [[x, y], …] in px, one or more", required: true }, { name: "size", type: "number", doc: "the eraser's width in px (default 10)", min: 0.5, max: 2000 }, SHEET], (o) => placed(o, (c) => {
      const pts = o["points"], size = num(o, "size") ?? 10, { doc, editor } = c;
      if (!Array.isArray(pts) || !pts.length || pts.length > 20_000 || !pts.every((p) => Array.isArray(p) && p.length >= 2 && Number.isFinite(p[0]) && Number.isFinite(p[1]))) return fail("points is a list of [x, y].");
      if (editor.blockEdit()) return fail("The canvas cannot be changed now.");
      const of = Array.isArray(o["ids"]) ? (o["ids"] as string[]).map((id) => doc.get(id)) : [...doc.all()].filter((x) => !x.hidden), sheet = str(o, "sheet");
      const puts: CanvasObject[] = [], gone: string[] = [];
      for (const s of of) {
        if (s?.kind !== "stroke" || s.locked || (sheet && s.parent !== sheet)) continue;
        const local = inStroke(c, s), left = local && erased(s, (size / 2) * local.px, (pts as number[][]).map(([x, y]) => local.at(x!, y!)));
        if (left) gone.push(s.id), puts.push(...left.map(normalizeUnit));
      }
      if (!gone.length) return fail("The eraser passed over no stroke.");
      doc.commit(doc.transaction("Erase part of a stroke", puts, gone));
      for (const id of gone) editor.selection.delete(id);
      editor.changed();
      return { ok: true, made: puts.map((x) => x.id), removed: gone };
    }), { words: "eraser cut split rub out" }),
    cmd("path.create", "Draw", "Draw a path", "From SVG path data, curves too", [
      { name: "d", type: "text", doc: 'SVG path data, such as "M0 0 C10 20 30 20 40 0 Z"', required: true }, X, Y,
      { name: "fill", type: "json", doc: `a colour (#rrggbb), a saved style ({"style": id}), or ${PAINT_WORDS}; none by default` },
      { name: "stroke", type: "json", doc: "its outline: a colour, a gradient, an objects fill (its motifs along the line with \"tile\": \"edge\"), or null for none (default: the canvas's ink when there is no fill)" },
      { name: "width", type: "number", doc: "its outline's width in px (default 2)", min: 0.05, max: 10000 },
      { name: "cap", type: "choice", doc: "its ends (default round)", choices: ["round", "butt", "square"] },
      { name: "join", type: "choice", doc: "its corners (default round)", choices: ["round", "miter", "bevel"] },
      { name: "dash", type: "choice", doc: "default solid", choices: ["solid", "dashed", "dotted"] },
      SHEET, NAME, OPACITY, ...NEAR,
    ], async (o) => {
      const here = keepStage(), styled = await h.styledPaints(o); // (the styles are read first: then on the same canvas)
      if (typeof styled === "string") return fail(styled);
      const { options, links } = styled;
      return here((): Result | Promise<Result> => drawn(options, links));
    }, { words: "curve bezier vector shape svg draw custom" }),
    cmd("svg.insert", "Draw", "Insert SVG", "SVG text as shapes, or as a picture", [
      { name: "svg", type: "text", doc: "the SVG's text (at most 100,000 characters)", required: true }, X, Y,
      { name: "w", type: "number", doc: "the width it is fitted in, in px (default: its own size)", min: 1, max: 1e6 },
      { name: "h", type: "number", doc: "the height it is fitted in", min: 1, max: 1e6 },
      { name: "as", type: "choice", doc: "shapes (default: each can be edited, in one group, each <use> and each named <g> a group in it; gradients, opacity, blend modes, plain blurs, masks, clip paths and <use> are kept, its texts and pictures left out; the answer says what else was) or picture (one item, its file in the library)", choices: ["shapes", "picture"] },
      { name: "fit", type: "choice", doc: "what x, y, w and h place: page (default: the SVG's viewBox, or its width and height, so several line up) or content (the box of what is drawn)", choices: ["page", "content"] },
      SHEET, NAME, ...NEAR,
    ], async (o) => {
      const svg = cleanSvg(String(o["svg"]));
      if (!svg) return fail("That is not SVG text this app can read.");
      const at = { x: num(o, "x") ?? 0, y: num(o, "y") ?? 0, ...(num(o, "w") !== undefined ? { w: num(o, "w")! } : {}), ...(num(o, "h") !== undefined ? { h: num(o, "h")! } : {}), ...(o["fit"] === "content" ? { content: true } : {}) };
      if (o["as"] === "picture") {
        if (str(o, "sheet") && !sheetView(h.canvas(), str(o, "sheet")!)) return fail(`"${str(o, "sheet")}" is not a sheet on this canvas.`);
        const name = str(o, "name") ?? "Drawing";
        const r = await h.placePicture(new File([svg], fileName(name, "svg"), { type: "image/svg+xml" }), at, str(o, "sheet"), { name });
        return "id" in r ? { ok: true, made: [r.id] } : fail(r.error);
      }
      const left = [/<(\w+:)?text[\s>]/i.test(svg) ? "its texts" : "", /<(\w+:)?image[\s>]/i.test(svg) ? "its pictures" : "", /<(\w+:)?pattern[\s>]/i.test(svg) ? "its <pattern> fills" : ""].filter(Boolean).join(" and ");
      return placed(o, (c, sheet) => {
        const lost: string[] = [], r = drawSvg(c, svg, { ...at, left: lost }, sheet, str(o, "name"), nearOf(o));
        if ("error" in r && /<(\w+:)?pattern[\s>]/i.test(svg)) return fail("This app does not read SVG <pattern> fills, and nothing else is drawn in it. Insert the pattern's shapes, then paint with them: an objects fill (paint.set).");
        const all = [left, ...lost].filter(Boolean), said = [all.length ? `Left out: ${all.join(", ")}. ${left ? "Texts are made with item.create; i" : "I"}nserted as a picture, all of it is kept.` : "", MISSING_CLIP(svg)].filter(Boolean).join(" ");
        return !("error" in r) ? { ok: true, made: r.ids, value: { ...(r.group ? { group: r.group } : {}), ...(r.parts.length ? { parts: r.parts } : {}) }, ...(said ? { note: said } : {}) } : fail(r.error);
      });
    }, { words: "vector import paste markup drawing", files: (o) => o["as"] === "picture" }),
    cmd("path.getNodes", "Draw", "Read path nodes", "Its points and curve handles", [{ name: "id", type: "id", doc: "the path", required: true }, SHEET], (o) => placed(o, (c) => {
      const p = item(c, o["id"]);
      if (p?.kind !== "path") return fail(p ? "That item is not a path: only shapes and paths have nodes (path.strokeToPath makes one of a pen stroke)." : `No item "${String(o["id"])}" on this canvas.`);
      const parts = nodesOf(c, p);
      return parts ? { ok: true, value: { nodes: parts, each: "[x, y, inX, inY, outX, outY] in px; a corner's handles are on it" } } : fail("It is too far from the view to say in px: give its sheet, or move the view to it.");
    }), { risk: "read", why: canvas, words: "points handles anchors bezier" }),
    cmd("path.setNodes", "Draw", "Set path nodes", "Its points and curve handles", [{ name: "id", type: "id", doc: "the path", required: true }, { name: "nodes", type: "json", doc: 'as path.getNodes gives them: [{ "closed": true, "nodes": [[x, y, inX, inY, outX, outY], …] }]; [x, y] alone is a corner', required: true }, SHEET], (o) => placed(o, (c) => {
      const p = item(c, o["id"]);
      if (p?.kind !== "path") return fail(p ? "That item is not a path." : `No item "${String(o["id"])}" on this canvas.`);
      const sub = subsFrom(c, p, o["nodes"]);
      if (typeof sub === "string") return fail(sub);
      return h.setNodes(p.id, sub) ? { ok: true, changed: [p.id] } : fail("Its nodes could not be set now (it is locked, a tool is in use, or the canvas cannot be changed).");
    }), { words: "points handles anchors bezier edit reshape" }),
    cmd("item.rotate", "Edit", "Rotate items", "By an angle, or to one", [ids, { name: "degrees", type: "number", doc: "clockwise", required: true, min: -36000, max: 36000 }, { name: "mode", type: "choice", doc: "by (default): turned that much more, together about their middle; to: each set to that angle about its own middle", choices: ["by", "to"] }], (o) => {
      const c = h.canvas(), list = o["ids"] as string[];
      const gone = list.filter((id) => !c.doc.get(id));
      if (!list.length || gone.length) return fail(gone.length ? `No item ${gone.slice(0, 3).map((g) => `"${g}"`).join(", ")} on this canvas.` : "ids is empty: name at least one item.");
      return h.rotate(list, num(o, "degrees")!, o["mode"] === "to") ? { ok: true, changed: list } : fail("They could not be turned now (locked, a tool is in use, or the canvas cannot be changed).");
    }, { words: "turn angle tilt degrees spin" }),
    cmd("read.item", "Read", "Read an item", "All of it: place, sheet, look, words", [{ name: "brief", type: "boolean", doc: "only what they are together: how many, of what kinds, their box on their sheet, and the first 20 by id and name; for a group, or thousands" }, { name: "items", type: "boolean", doc: "a sheet's items by id even when they are over 20 (else only how many)" }, { ...ids, doc: "the items: box is in px of the view; boxOnSheet, letters, lineWidth and size in px of the sheet it is on (none: of the view)" }], (o) => {
      const c = h.canvas(), list = o["ids"] as string[];
      if (o["brief"] === true) {
        // (a group by its id is all its items here: what they are together, and which)
        const objs = list.map((id) => c.doc.get(id)).filter((x): x is CanvasObject => !!x), kinds: Record<string, number> = {}, up = new Set(objs.map((x) => x.parent)), one = up.size === 1 ? [...up][0] : undefined, v = sheetView(c, one ?? "canvas");
        for (const x of objs) kinds[x.kind] = (kinds[x.kind] ?? 0) + 1;
        const boxes = v ? c.view.through(v.camera, () => objs.map((x) => boxIn(c, x))).filter((b) => b !== null) : [];
        const box = boxes.length ? boxRow({ minX: Math.min(...boxes.map((b) => b.minX)), minY: Math.min(...boxes.map((b) => b.minY)), maxX: Math.max(...boxes.map((b) => b.maxX)), maxY: Math.max(...boxes.map((b) => b.maxY)) }) : null;
        return { ok: true, value: { items: objs.length, kinds, sheet: one ?? "canvas", box, first: objs.slice(0, 20).map((x) => ({ id: x.id, kind: x.kind, ...(x.name ? { name: x.name } : {}) })) } };
      }
      if (!list.length || list.length > 200) return fail("ids names 1 to 200 items (brief: true for what more are together).");
      const gone = list.filter((id) => !c.doc.get(id));
      if (gone.length) return fail(`No item ${gone.slice(0, 3).map((g) => `"${g}"`).join(", ")} on this canvas.`);
      return { ok: true, value: list.map((id) => { const x = c.doc.get(id)!; return { id, kind: x.kind === "path" && x.container ? "sheet" : x.kind === "path" && x.shape ? x.shape : x.kind, ...(x.name ? { name: x.name } : {}), ...(x.hidden ? { hidden: true } : {}), ...(x.locked ? { locked: true } : {}), ...detailsOf(c, x, o["items"] === true), ...h.stylesOf(x) }; }) };
    }, { risk: "read", why: canvas, files: (o) => (Array.isArray(o["ids"]) ? (o["ids"] as string[]) : []).some((id) => h.canvas().doc.get(id)?.kind === "image"), words: "details info inspect sheet parent rotation text style" }),
    cmd("read.groups", "Read", "List groups", "Their ids, names, sheets and boxes", [FILTER], (o) => ({ ok: true, value: groupsOn(h.canvas()).filter((g) => matches(o, String(g["name"]))), note: "A group's id stands for all its items in any command's ids." }), { risk: "read", why: canvas, words: "group named strokes" }),
    cmd("item.setEffects", "Edit", "Set effects", "Blur, shadows, a surface texture", [ids,
      { name: "unit", type: "choice", doc: "what blur, sharp, a shadow's numbers and a surface's size are: share (default, of each item's size: as each says) or px (of the sheet at 100%, no sheet: of the view; as soft on a small item as on a large one; a blur of 10 px fades over about 30)", choices: ["share", "px"] },
      { name: "blur", type: "number", doc: "0 (none) to 1600: how soft it is, a share of its size (100, a fiftieth: soft edges; 1600: all of it fades out, a glow or a haze)", min: 0, max: 5000 },
      { name: "towards", type: "number", doc: "soft on one side only: the way it gets softer, in degrees (0 right, 90 down, 180 left, 270 up), sharp at the other side; left out: the same all round", min: -360, max: 360 },
      { name: "sharp", type: "number", doc: "with towards: how soft the sharp side is, as blur is (default 0)", min: 0, max: 5000 },
      { name: "as", type: "choice", doc: "each (default), or group: all of them as one picture, so no seam is seen between them (on a sheet with no paint of its own, its id in the answer)", choices: ["each", "group"] },
      { name: "shadow", type: "json", doc: 'a drop shadow: {"x": 0, "y": 30, "blur": 30, "spread": 0, "opacity": 40, "color": "#000000"}, or null for none; x and y -300 to 300 (100 is a tenth of its size), blur 0 to 400, spread -400 to 400, opacity 0 to 100' },
      { name: "innerShadow", type: "json", doc: "the same, inside its edge, or null" },
      { name: "surface", type: "json", doc: `the surface of a material over its fill, turned with it: {"kind": ${SURFACES.map(([k]) => k).join(", ")}, "strength" 1 to 100 (default 40), "size" 1 to 100: how wide one repeat is, a share of the item (default 30; about 30 threads of canvas in it), "seed" 0 to 999}, or null for none` },
    ], (o) => {
      const c = h.canvas(), { doc, editor } = c, px = o["unit"] === "px", share = (v: number, ref: number, of: number): number => (px ? (v / (of * ref)) * 100 : v);
      const shadows: Array<readonly ["drop" | "inner", Record<string, number | string> | null]> = [];
      for (const [k, at] of [["shadow", "drop"], ["innerShadow", "inner"]] as const) {
        const v = o[k];
        if (v === undefined) continue;
        if (v !== null && (typeof v !== "object" || Array.isArray(v))) return fail(`${k} is { x, y, blur, spread, opacity, color } or null.`);
        const s = v as Record<string, number | string> | null, odd = Object.keys(s ?? {}).find((n) => !["x", "y", "blur", "spread", "opacity", "color"].includes(n));
        if (odd) return fail(`${k} has no "${odd}": x, y, blur, spread, opacity, color.`);
        shadows.push([at, s && { ...(px ? { y: 4, blur: 4 } : { y: 30, blur: 30 }), opacity: 40, ...s }]);
      }
      const surface = o["surface"] as { kind?: unknown; strength?: unknown; size?: unknown; seed?: unknown } | null | undefined;
      if (surface && (typeof surface !== "object" || !SURFACES.some(([k]) => k === (surface.kind ?? "noise")) || ![surface.strength, surface.size, surface.seed].every((v) => v === undefined || (typeof v === "number" && v >= 0)))) return fail(`surface is { kind, strength, size, seed }, its kind one of ${SURFACES.map(([k]) => k).join(", ")}, or null.`);
      if (num(o, "sharp") !== undefined && num(o, "towards") === undefined) return fail("sharp goes with towards: the side the blur is soft on.");
      if (num(o, "towards") !== undefined && num(o, "blur") === undefined) return fail("towards goes with blur: how soft that side is.");
      if (num(o, "blur") === undefined && !shadows.length && surface === undefined) return fail("Say what to set: blur, shadow, innerShadow or surface.");
      if (editor.blockEdit()) return fail("The canvas cannot be changed now.");
      const one = o["as"] === "group" ? asOne(doc, o["ids"] as string[]) : null;
      if (typeof one === "string") return fail(one);
      const list = outOfOne((id) => doc.get(id), o["ids"] as string[]), objs = one ? [one.holder] : list.map((id) => doc.get(id)).filter((x): x is CanvasObject => !!x && !x.locked);
      if (!objs.length || (!one && objs.length < list.length)) return fail("One of those items is not on this canvas, or is locked.");
      let most = false;
      const put: CanvasObject[] = [];
      for (const x of objs) {
        // (every effect is kept as a share of the item's longer side, so it grows with it: px are told as that share of it as it is now)
        const on = x.parent !== undefined ? sheetView(c, x.parent) : null, box = on ? c.view.through(on.camera, () => boxIn(c, x)) : boxIn(c, x), ref = box ? Math.max(box.maxX - box.minX, box.maxY - box.minY) : 0;
        if (px && !(ref > 0)) return fail("One of them is too far from the view to measure in px.");
        const { adjust, ...rest } = x, { blurType: _t, blurAngle: _a, blurNear: _n, ...plain } = adjust ?? {}, patch: Record<string, number | string> = {}, within = (v: number, top: number): number => (px && v > top ? ((most = true), top) : v);
        const blur = num(o, "blur"), towards = num(o, "towards");
        if (blur !== undefined) patch["blur"] = within(share(Math.max(blur, num(o, "sharp") ?? 0), ref, 0.02), 1600);
        if (blur && towards !== undefined) (patch["blurType"] = "side"), (patch["blurAngle"] = Math.round(((towards % 360) + 360) % 360) % 360), (patch["blurNear"] = Math.min(100, Math.round(((num(o, "sharp") ?? 0) / Math.max(blur, num(o, "sharp") ?? 0)) * 100)));
        for (const [at, s] of shadows) {
          if (!s) { patch[`${at}Opacity`] = 0; continue; }
          for (const [name, v] of Object.entries(s)) {
            const n = typeof v !== "number" ? v : name === "x" || name === "y" ? Math.sign(v) * within(Math.abs(share(v, ref, 0.1)), 300) : name === "blur" || name === "spread" ? Math.sign(v) * within(Math.abs(share(v, ref, 0.05)), 400) : v;
            patch[at + name[0]!.toUpperCase() + name.slice(1)] = n;
          }
        }
        if (surface === null) patch["surfaceStrength"] = 0;
        else if (surface) (patch["surface"] = String(surface.kind ?? "noise")), (patch["surfaceStrength"] = Number(surface.strength ?? 40)), (patch["surfaceSize"] = surface.size === undefined ? 0 : Math.max(1, within(share(Number(surface.size), ref, 1), 100))), (patch["surfaceSeed"] = Number(surface.seed ?? 0));
        if (!validAdjust(patch)) return fail("One of those numbers is out of its range, or a colour is not #rrggbb.");
        const next = cleanAdjust({ ...(blur !== undefined ? plain : adjust), ...patch } as Adjust);
        put.push((next ? { ...rest, adjust: next } : rest) as CanvasObject);
      }
      doc.commit(doc.transaction("Set effects", [...put, ...(one?.kids ?? [])]));
      editor.changed();
      return { ok: true, changed: put.map((x) => x.id), ...(one ? { value: { group: one.holder.id } } : {}), ...(most ? { note: "One number is more than such a small item can take: the most it can was set." } : {}) };
    }, { words: "blur shadow drop inner glow soft shading airbrush feather effect texture grain noise paper canvas wool denim leather material surface" }),
    cmd("picture.insert", "Draw", "Insert a picture", "From a file, the library or its data", [
      { name: "path", type: "text", doc: "a picture file on this computer, its whole path: PNG, JPEG, WebP or GIF, at most 20 MB (the canvast tools read it)" }, { name: "asset", type: "text", doc: "or a picture already in the library, by its hash (library.search)" }, { name: "data", type: "json", doc: "or the file's bytes in base64 (a data: URL too)" }, X, Y,
      { name: "w", type: "number", doc: "the width it is fitted in, in px (default: its own size)", min: 1, max: 1e6 }, { name: "h", type: "number", doc: "the height it is fitted in", min: 1, max: 1e6 },
      { name: "locked", type: "boolean", doc: "cannot be moved or drawn into by mistake: for a reference" }, SHEET, NAME, OPACITY,
    ], async (o) => {
      if ([o["path"], o["asset"], o["data"]].filter((v) => v !== undefined).length !== 1) return fail("Give one of path, asset and data.");
      if (o["path"] !== undefined) return fail("A path is read by the canvast tools an agent started: these are older than this version, or it was run without them. Start the agent again, or give data.");
      const sheetGone = str(o, "sheet") && !sheetView(h.canvas(), str(o, "sheet")!) ? `"${str(o, "sheet")}" is not a sheet on this canvas.` : null;
      if (sheetGone) return fail(sheetGone);
      const at = { x: num(o, "x") ?? 0, y: num(o, "y") ?? 0, ...(num(o, "w") !== undefined ? { w: num(o, "w")! } : {}), ...(num(o, "h") !== undefined ? { h: num(o, "h")! } : {}) }, look = { ...own(o), ...(o["locked"] === true ? { locked: true as const } : {}) };
      if (o["asset"] !== undefined) {
        const r = await h.placePicture(String(o["asset"]), at, str(o, "sheet"), look);
        return "id" in r ? { ok: true, made: [r.id] } : fail(r.error);
      }
      const text = typeof o["data"] === "string" ? o["data"].replace(/^data:[^,]*,/, "").replace(/\s+/g, "") : "";
      if (!text || text.length > 28_000_000 || !/^[A-Za-z0-9+/]+={0,2}$/.test(text)) return fail("data is a picture's bytes in base64, at most 20 MB.");
      let bytes: Uint8Array<ArrayBuffer>;
      try {
        bytes = Uint8Array.from(atob(text), (c) => c.charCodeAt(0));
      } catch {
        return fail("data is not base64.");
      }
      const type = pictureType(bytes);
      if (!type) return fail("Those bytes are not a PNG, JPEG, WebP or GIF (an SVG: svg.insert).");
      const name = str(o, "name") ?? "Reference";
      const r = await h.placePicture(new File([bytes], fileName(name, type), { type: `image/${type}` }), at, str(o, "sheet"), { ...look, name });
      return "id" in r ? { ok: true, made: [r.id], note: "Its file is in the library." } : fail(r.error);
    }, { words: "image photo reference base64 import place", files: () => true }),
    cmd("picture.trace", "Draw", "Trace a picture", "Flat colour shapes from it", [
      { name: "id", type: "id", doc: "the picture", required: true }, { name: "colours", type: "number", doc: "how many (default 8)", min: 2, max: 32 },
      { name: "detail", type: "choice", doc: "how fine: low, medium (default) or high (many more nodes)", choices: ["low", "medium", "high"] }, NAME,
    ], async (o) => {
      const c = h.canvas(), x = item(c, o["id"]);
      if (x?.kind !== "image") return fail(x ? "That item is not a picture." : `No item "${String(o["id"])}" on this canvas.`);
      if (c.editor.blockEdit()) return fail("The canvas cannot be changed now.");
      const t = pictureTarget(c, [x.id]);
      if (!t) return fail("It is hidden.");
      const long = { low: 240, medium: 480, high: 900 }[(o["detail"] as "medium") ?? "medium"];
      const w = Math.max(8, Math.round(long * Math.min(1, t.ratio))), height = Math.max(8, Math.round(long * Math.min(1, 1 / t.ratio)));
      const ctx = (await h.picture(t, w, height, "transparent")).getContext("2d");
      if (!ctx) return fail("The picture could not be read.");
      const traced = traceColours(ctx.getImageData(0, 0, w, height).data, w, height, Math.round(num(o, "colours") ?? 8), long / 40);
      if (!traced.length) return fail("There is nothing in that picture to trace.");
      if (c.doc.get(x.id) !== x) return fail("The picture changed meanwhile: try again.");
      const r = placeTrace(c, x, traced, w, height, str(o, "name") ?? "Trace");
      return { ok: true, made: r.ids, value: { group: r.group, colours: traced.map((k) => k.colour) }, note: "One shape for each colour, the largest at the back, over the picture, which stays." };
    }, { words: "vectorise vectorize image to shapes posterise outline", files: () => true }),
    cmd("read.image", "Read", "See the canvas", "The view, a sheet, items or an area", [
      { name: "ids", type: "ids", doc: "only these items (default: the view)" }, { name: "sheet", type: "id", doc: "or a sheet, with what is on it" }, AREA,
      { name: "maxWidth", type: "number", doc: "px (default 1000)", min: 16, max: PICTURE_MAX }, { name: "background", type: "choice", doc: "canvas (default), white or transparent", choices: ["canvas", "white", "transparent"] },
    ], async (o) => {
      const t = lookedAt(h.canvas(), o);
      if (typeof t === "string") return fail(t);
      const k = Math.min(1, PICTURE_MAX / ((num(o, "maxWidth") ?? 1000) / t.ratio));
      const w = Math.max(1, Math.round((num(o, "maxWidth") ?? 1000) * k)), height = Math.max(1, Math.round(w / t.ratio));
      const picture = await h.picture(t, w, height, (o["background"] as "canvas") ?? "canvas");
      const image = await pictureValue(picture, o["background"] === "transparent");
      if (!image) return fail("The picture could not be made.");
      return { ok: true, value: { image, width: w, height, items: plural(t.ids.size, "item") } };
    }, { risk: "read", why: canvas, files: (o) => { const t = lookedAt(h.canvas(), { ...o, area: undefined }); return typeof t !== "string" && showsFiles(t); }, words: "look screenshot picture image view render preview check photo export" }),
    ...studyCommands(h, showsFiles),
    ...transformCommands(h, placed),
    ...strandCommands(h, placed, { specs: NEAR, of: nearOf }),
    cmd("text.setWords", "Text", "Set the words", "Of texts already there, look kept", [{ ...ids, doc: "the texts" }, { name: "text", type: "text", doc: "the new words (Markdown: a line break alone joins two lines, an empty line between them starts a new one)", required: true }], (o) => {
      const { doc, editor } = h.canvas(), list = o["ids"] as string[], md = String(o["text"]).trim(), texts = list.map((id) => doc.get(id)).filter((x): x is TextObject => x?.kind === "text" && !x.locked);
      if (!md) return fail("text is empty: delete the text instead (edit.delete).");
      if (md.length > MAX_MARKDOWN_LENGTH) return fail(`text is too long: at most ${MAX_MARKDOWN_LENGTH.toLocaleString()} characters.`);
      if (!texts.length || texts.length < list.length) return fail("One of those is not a text on this canvas, or is locked (a balloon's words are an item of their own: read.items).");
      if (editor.blockEdit() || editor.editingText) return fail("The canvas cannot be changed now.");
      doc.commit(doc.transaction(texts.length === 1 ? "Edit text" : `Edit ${texts.length} texts`, texts.map((t) => fitWidth({ ...t, md }))));
      editor.changed();
      return { ok: true, changed: texts.map((t) => t.id) };
    }, { words: "change edit replace words text content write" }),
    cmd("read.paints", "Read", "List paint kinds", "How a fill or an outline is written", [], () => ({ ok: true, value: { colour: "#rrggbb or #rrggbbaa; null: none", style: '{"style": id} of read.styles: followed from then on', gradient: GRADIENT_DOC, objects: PATTERN_DOC } }), { risk: "read", why: () => null, words: "gradient mesh pattern texture fill stroke colour json format" }),
    cmd("read.fonts", "Read", "List fonts", "Those a text can be set in", [FILTER], async (o) => ({ ok: true, value: (await h.fonts()).filter((f) => matches(o, `${f.name} ${f.family} ${f.style} ${f.category ?? ""}`)), note: "Give a font by its family or its name: item.create's font, or text.setStyle's style {\"font\": \"…\"}." }), { risk: "read", why: () => null, files: () => true, words: "typeface family handwriting text style" }),
    cmd("read.patterns", "Read", "List patterns", "The generators and their settings", [{ name: "generator", type: "text", doc: "one generator's id: its settings too (without it: every generator's id and name)" }, FILTER], (o) => {
      const id = str(o, "generator");
      if (!id) return { ok: true, value: GENERATORS.filter((g) => !g.hidden && matches(o, `${g.id} ${g.label} ${g.family} ${g.about}`)).map((g) => ({ id: g.id, name: g.label, family: g.family, about: g.about })) };
      const g = generatorById(id);
      if (!g) return fail(`No generator "${id}": read.patterns without one lists them.`);
      return { ok: true, value: { id: g.id, name: g.label, about: g.about, settings: g.sections.flatMap((s) => s.items.map((i) => ({ key: i.k, name: i.label, default: i.def, ...(i.t === "range" ? { min: i.min, max: i.max, step: i.step } : i.t === "choice" ? { choices: i.opts.map((x) => x[0]) } : i.t === "toggle" ? { choices: [true, false] } : { is: "a colour (#rrggbb)" }), ...(i.when ? { when: i.when } : {}) }))) }, note: "pattern.choose, then pattern.set for each setting (key, value), then pattern.make." };
    }, { risk: "read", why: () => null, words: "generator guide grid wave tile" }),
  ];
}
