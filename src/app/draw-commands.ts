import { PEN_KINDS, type PenKind } from "../interaction/pens";
import type { Command, Options, OptionSpec, Result } from "../commands/types";
import { REASON } from "../commands/types";
import type { CanvasObject, ObjectId, PathObject } from "../doc/model";
import { isPaint, type Paint } from "../doc/paint";
import type { DashChoice } from "../doc/stroke-look";
import { GENERATORS, generatorById } from "../gen";
import { type FontRow, GRADIENT_DOC, SHEET } from "./draw-words";
import { plural } from "../doc/plural";
import { type Drawing, type PathLook, type PenLine, detailsOf, drawPath, drawStrokes, drawSvg, nodesOf, pictureTarget, sheetView, subsFrom } from "./draw-items";
import type { ExportTarget } from "./export-render";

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
  /** The picture of a part of the canvas, hidden items left out. */
  picture(t: ExportTarget, w: number, h: number, background: "canvas" | "white" | "transparent"): Promise<HTMLCanvasElement>;
  /** SVG text kept in the library and placed as a picture: its item, or why not. */
  placeSvg(text: string, at: { x: number; y: number; w?: number; h?: number }, sheet: ObjectId | undefined, name: string): Promise<{ id: ObjectId } | { error: string }>;
}
const NAME: OptionSpec = { name: "name", type: "text", doc: "its layer name" };
const OPACITY: OptionSpec = { name: "opacity", type: "number", doc: "0.01 to 1 (default 1)", min: 0.01, max: 1 };
const X: OptionSpec = { name: "x", type: "number", doc: "left, in px of the view, or of the sheet (default 0)", min: -1e6, max: 1e6 };
const Y: OptionSpec = { name: "y", type: "number", doc: "top, in px of the view, or of the sheet (default 0)", min: -1e6, max: 1e6 };
const PEN: OptionSpec[] = [
  { name: "pen", type: "choice", doc: "fine (default), pencil, ink (its width follows the direction and the pressure) or marker", choices: PEN_KINDS },
  { name: "color", type: "colour", doc: "#rrggbb (default: the pen's)" },
  { name: "width", type: "number", doc: "px (default 3)", min: 0.1, max: 1000 },
  { name: "smooth", type: "number", doc: "0 straight from point to point, 100 (default) a curve through them", min: 0, max: 100 },
];
const FILTER: OptionSpec = { name: "filter", type: "text", doc: "only those with all these words in their name or kind (handwriting, serif, waves, tiles…)" };
const matches = (o: Options, of: string): boolean => (str(o, "filter") ?? "").toLowerCase().split(/\s+/).every((w) => of.toLowerCase().includes(w));
/** The longest side of a picture an agent is given. */
const PICTURE_MAX = 2000;
/** A picture over this is sent as JPEG (a photo as PNG is many MB). */
const PNG_MAX = 1_500_000;

const str = (o: Options, k: string): string | undefined => (typeof o[k] === "string" && (o[k] as string).trim() ? (o[k] as string) : undefined);
const num = (o: Options, k: string): number | undefined => (typeof o[k] === "number" ? (o[k] as number) : undefined);
const own = (o: Options): { name?: string; opacity?: number } => ({ ...(str(o, "name") ? { name: str(o, "name")!.trim().slice(0, 200) } : {}), ...(num(o, "opacity") !== undefined ? { opacity: num(o, "opacity")! } : {}) });
const fail = (error: string): Result => ({ ok: false, error });

/** A line's options as it is drawn, or what is wrong with them. `i`: which of several. */
function lineOf(o: Options, i = ""): PenLine | string {
  const pts = o["points"];
  if (!Array.isArray(pts) || pts.length < 2 || pts.length > 50_000) return `points${i} is a list of 2 or more [x, y] or [x, y, pressure].`;
  if (!pts.every((p) => Array.isArray(p) && (p.length === 2 || p.length === 3) && p.every((v) => typeof v === "number" && Number.isFinite(v) && Math.abs(v) <= 1e6) && (p[2] === undefined || (p[2] >= 0 && p[2] <= 1)))) return `points${i}: each is [x, y] or [x, y, pressure] with pressure from 0 to 1.`;
  if (pts.every((p) => p[0] === pts[0][0] && p[1] === pts[0][1])) return `points${i} are all in one place.`;
  const pen = o["pen"] ?? "fine", color = o["color"], width = o["width"] ?? 3, smooth = o["smooth"] ?? 100;
  if (!PEN_KINDS.includes(pen as PenKind)) return `pen${i} is one of ${PEN_KINDS.join(", ")}.`;
  if (color !== undefined && !(typeof color === "string" && /^#[0-9a-f]{6}([0-9a-f]{2})?$/i.test(color))) return `color${i} is #rrggbb.`;
  if (typeof width !== "number" || !(width > 0 && width <= 1000)) return `width${i} is px over 0.`;
  if (typeof smooth !== "number" || !(smooth >= 0 && smooth <= 100)) return `smooth${i} is 0 to 100.`;
  return { points: pts as number[][], pen: pen as PenKind, ...(color ? { color: (color as string).toLowerCase() } : {}), widthPx: width, smooth };
}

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
  const ids: OptionSpec = { name: "ids", type: "ids", doc: "the items", required: true };
  const targetOf = (o: Options): ExportTarget | null => {
    const c = h.canvas();
    const of = str(o, "sheet") ? [str(o, "sheet")!] : Array.isArray(o["ids"]) ? (o["ids"] as string[]) : null;
    return pictureTarget(c, of);
  };
  /** Whether a target shows pictures of the library (the person's files). */
  const showsFiles = (t: ExportTarget | null): boolean => {
    const { doc } = h.canvas();
    return !!t && [...t.ids].some((id) => { const o = doc.get(id); return o?.kind === "image" || (o?.kind === "path" && typeof o.fill === "object" && o.fill?.type === "texture"); });
  };

  return [
    cmd("stroke.create", "Draw", "Draw a stroke", "With a pen, through points", [{ name: "points", type: "json", doc: "[[x, y], …] or [[x, y, pressure 0 to 1], …] in px, at least 2", required: true }, ...PEN, SHEET, NAME, OPACITY], (o) => {
      const l = lineOf(o);
      if (typeof l === "string") return fail(l);
      return placed(o, (c, sheet) => {
        const r = drawStrokes(c, [l], sheet, own(o));
        return typeof r === "string" ? fail(r) : { ok: true, made: r.flat(), ...(r[0]!.length > 1 ? { note: "One line, grouped: the pen draws it in several passes." } : {}) };
      });
    }, { words: "pen pencil ink marker hand freehand sketch handwriting line draw paint" }),
    cmd("strokes.create", "Draw", "Draw several strokes", "Many lines, one undo step", [{ name: "strokes", type: "json", doc: 'a list of lines: [{ "points": [[x, y], …], "pen", "color", "width", "smooth" }, …]; what a line leaves out is taken from the options below', required: true }, ...PEN, SHEET, NAME, OPACITY], (o) => {
      const list = o["strokes"];
      if (!Array.isArray(list) || !list.length || list.length > 2000) return fail("strokes is a list of 1 to 2,000 lines.");
      const lines: PenLine[] = [];
      for (const [i, s] of list.entries()) {
        const l = s && typeof s === "object" ? lineOf({ pen: o["pen"], color: o["color"], width: o["width"], smooth: o["smooth"], ...(s as Options) }, ` of line ${i}`) : `Line ${i} is not { points }.`;
        if (typeof l === "string") return fail(l);
        lines.push(l);
      }
      return placed(o, (c, sheet) => {
        const r = drawStrokes(c, lines, sheet, own(o));
        return typeof r === "string" ? fail(r) : { ok: true, made: r.flat(), value: { strokes: r.length }, ...(r.some((l) => l.length > 1) ? { note: "Pencil and ink draw a line in several pieces, grouped as one." } : {}) };
      });
    }, { words: "pen pencil ink marker hand freehand sketch handwriting lines draw" }),
    cmd("path.create", "Draw", "Draw a path", "From SVG path data, curves too", [
      { name: "d", type: "text", doc: 'SVG path data, such as "M0 0 C10 20 30 20 40 0 Z"', required: true }, X, Y,
      { name: "fill", type: "json", doc: `a colour (#rrggbb), or ${GRADIENT_DOC}; none by default` },
      { name: "stroke", type: "json", doc: "its outline: a colour, a gradient, or null for none (default: the canvas's ink when there is no fill)" },
      { name: "width", type: "number", doc: "its outline's width in px (default 2)", min: 0.05, max: 10000 },
      { name: "cap", type: "choice", doc: "its ends (default round)", choices: ["round", "butt", "square"] },
      { name: "join", type: "choice", doc: "its corners (default round)", choices: ["round", "miter", "bevel"] },
      { name: "dash", type: "choice", doc: "default solid", choices: ["solid", "dashed", "dotted"] },
      SHEET, NAME, OPACITY,
    ], (o) => {
      const look: PathLook = { ...own(o) };
      for (const k of ["fill", "stroke"] as const) {
        const v = o[k];
        if (v === undefined) continue;
        if (v !== null && !isPaint(v)) return fail(`${k} is a colour (#rrggbb), a gradient or null for none.`);
        look[k] = v as Paint | null;
      }
      if (num(o, "width") !== undefined) look.widthPx = num(o, "width")!;
      if (o["cap"]) look.cap = o["cap"] as NonNullable<PathLook["cap"]>;
      if (o["join"]) look.join = o["join"] as NonNullable<PathLook["join"]>;
      if (o["dash"]) look.dash = o["dash"] as DashChoice;
      return placed(o, (c, sheet) => {
        const r = drawPath(c, String(o["d"]), num(o, "x") ?? 0, num(o, "y") ?? 0, look, sheet);
        return typeof r === "string" ? { ok: true, made: [r] } : fail(r.error);
      });
    }, { words: "curve bezier vector shape svg draw custom" }),
    cmd("svg.insert", "Draw", "Insert SVG", "SVG text as shapes, or as a picture", [
      { name: "svg", type: "text", doc: "the SVG's text (at most 100,000 characters)", required: true }, X, Y,
      { name: "w", type: "number", doc: "the width it is fitted in, in px (default: its own size)", min: 1, max: 1e6 },
      { name: "h", type: "number", doc: "the height it is fitted in", min: 1, max: 1e6 },
      { name: "as", type: "choice", doc: "shapes (default: each can be edited; its texts and pictures are left out) or picture (one item, its file in the library)", choices: ["shapes", "picture"] },
      SHEET, NAME,
    ], async (o) => {
      const svg = cleanSvg(String(o["svg"]));
      if (!svg) return fail("That is not SVG text this app can read.");
      const at = { x: num(o, "x") ?? 0, y: num(o, "y") ?? 0, ...(num(o, "w") !== undefined ? { w: num(o, "w")! } : {}), ...(num(o, "h") !== undefined ? { h: num(o, "h")! } : {}) };
      if (o["as"] === "picture") {
        if (str(o, "sheet") && !sheetView(h.canvas(), str(o, "sheet")!)) return fail(`"${str(o, "sheet")}" is not a sheet on this canvas.`);
        const r = await h.placeSvg(svg, at, str(o, "sheet"), str(o, "name") ?? "Drawing");
        return "id" in r ? { ok: true, made: [r.id] } : fail(r.error);
      }
      const left = [/<(\w+:)?text[\s>]/i.test(svg) ? "its texts" : "", /<(\w+:)?image[\s>]/i.test(svg) ? "its pictures" : ""].filter(Boolean).join(" and ");
      return placed(o, (c, sheet) => {
        const r = drawSvg(c, svg, at, sheet);
        return Array.isArray(r) ? { ok: true, made: r, ...(left ? { note: `Left out: ${left}. Make them with item.create, or insert it as a picture.` } : {}) } : fail(r.error);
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
    cmd("read.item", "Read", "Read an item", "All of it: place, sheet, look, words", [{ ...ids, doc: "the items: box is in px of the view; boxOnSheet, letters, lineWidth and size in px of the sheet it is on (none: of the view)" }], (o) => {
      const c = h.canvas(), list = o["ids"] as string[];
      if (!list.length || list.length > 200) return fail("ids names 1 to 200 items.");
      const gone = list.filter((id) => !c.doc.get(id));
      if (gone.length) return fail(`No item ${gone.slice(0, 3).map((g) => `"${g}"`).join(", ")} on this canvas.`);
      return { ok: true, value: list.map((id) => { const x = c.doc.get(id)!; return { id, kind: x.kind === "path" && x.container ? "sheet" : x.kind === "path" && x.shape ? x.shape : x.kind, ...(x.name ? { name: x.name } : {}), ...(x.hidden ? { hidden: true } : {}), ...(x.locked ? { locked: true } : {}), ...detailsOf(c, x) }; }) };
    }, { risk: "read", why: canvas, files: (o) => (Array.isArray(o["ids"]) ? (o["ids"] as string[]) : []).some((id) => h.canvas().doc.get(id)?.kind === "image"), words: "details info inspect sheet parent rotation text style" }),
    cmd("read.image", "Read", "See the canvas", "A picture of the view, a sheet or items", [
      { name: "ids", type: "ids", doc: "only these items (default: the view)" }, { name: "sheet", type: "id", doc: "or a sheet, with what is on it" },
      { name: "maxWidth", type: "number", doc: "px (default 1000)", min: 16, max: PICTURE_MAX }, { name: "background", type: "choice", doc: "canvas (default), white or transparent", choices: ["canvas", "white", "transparent"] },
    ], async (o) => {
      const t = targetOf(o);
      if (!t) return fail("There is nothing to see: none of those items is on this canvas, or they are hidden.");
      const k = Math.min(1, PICTURE_MAX / ((num(o, "maxWidth") ?? 1000) / t.ratio));
      const w = Math.max(1, Math.round((num(o, "maxWidth") ?? 1000) * k)), height = Math.max(1, Math.round(w / t.ratio));
      const picture = await h.picture(t, w, height, (o["background"] as "canvas") ?? "canvas");
      const blobOf = (type: string): Promise<Blob | null> => new Promise((r) => picture.toBlob(r, type, 0.88));
      let blob = await blobOf("image/png");
      if (blob && blob.size > PNG_MAX && o["background"] !== "transparent") blob = (await blobOf("image/jpeg")) ?? blob;
      if (!blob) return fail("The picture could not be made.");
      const data = await new Promise<string>((ok, no) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(",")[1] ?? ""); r.onerror = () => no(r.error ?? new Error("not read")); r.readAsDataURL(blob); });
      return { ok: true, value: { image: { data, mimeType: blob.type }, width: w, height, items: plural(t.ids.size, "item") } };
    }, { risk: "read", why: canvas, files: (o) => showsFiles(targetOf(o)), words: "look screenshot picture image view render preview check photo export" }),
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
