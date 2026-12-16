import type { Command, OptionSpec, Options, Result } from "../commands/types";
import { REASON } from "../commands/types";
import { angleFromRadians, radiansFromAngle } from "../core/angle";
import { screenToWorld } from "../core/camera";
import { type Brush, BRUSH_LOOK, BRUSH_PARTS, type BrushPicture, type BrushShape, brushOptions, cleanBrush, stamped, stampsAlong } from "../doc/brush";
import { normalizeUnit } from "../doc/edit-ops";
import { fitPolyline } from "../doc/fit-curve";
import { homeObject, newObjectId, type CanvasObject, type ImageObject, type ObjectId, type PathObject, type StrokeObject } from "../doc/model";
import { geometryBounds, mapSubs, NODE, type SubPath } from "../doc/path";
import { plural } from "../doc/plural";
import type { DrawHost } from "./draw-commands";
import { SHEET } from "./draw-words";
import { CANVAS, type Drawing, inGroup, type Near, putBeside } from "./draw-items";
import { partsOf } from "./reshape";

/** Own brushes (ADR 0205): leaves, bricks, stitches, clouds drawn once and painted along a line. */
const fail = (error: string): Result => ({ ok: false, error });
/** The most items one line makes, and the most copies it sets when they are drawn as one shape. */
const MOST_ITEMS = 2000, MOST_STAMPS = 5000;
const num = (o: Options, k: string): number | undefined => (typeof o[k] === "number" ? (o[k] as number) : undefined);

/** The items as a brush: shapes, strokes and texts as outlines, pictures as they are; or why they make none. */
export function brushFrom(c: Drawing, ids: readonly ObjectId[], o: Options): Brush | string {
  const p = partsOf(c, ids);
  if (typeof p === "string") return p;
  if (p.list.length + p.pictures.length > BRUSH_PARTS) return `A brush is made of at most ${BRUSH_PARTS} items (these are ${p.list.length + p.pictures.length}): join some first (bool.union).`;
  const size = Math.max(p.all.maxX - p.all.minX, p.all.maxY - p.all.minY), cx = (p.all.minX + p.all.maxX) / 2, cy = (p.all.minY + p.all.maxY) / 2;
  if (!(size > 0)) return "They have no size.";
  const small = (v: number): number => Math.round(v * 1e5) / 1e5, at = (x: number, y: number): [number, number] => [small((x - cx) / size), small((y - cy) / size)];
  const lookOf = (x: object): Record<string, unknown> => Object.fromEntries(Object.entries(x).filter(([k]) => (BRUSH_LOOK as readonly string[]).includes(k)));
  const all = [...p.list.map((q) => ({ z: q.x.z, part: ((): BrushShape => {
    const [a, b] = q.px.out(0, 0), [d, e] = q.px.out(1, 0), scale = Math.hypot(d - a, e - b) / size;
    if (q.x.kind === "stroke") { const s = q.x as StrokeObject, width = small(s.width * scale); return { sub: mapSubs([fitPolyline(q.sub[0]!.n.filter((_, i) => i % NODE < 2), (width * size) / 4)], at).map((v) => ({ closed: v.closed, n: Array.from(v.n) })), look: { fill: null, stroke: s.color, width, opacity: s.opacity } }; }
    return { sub: mapSubs(q.sub, at).map((v) => ({ closed: v.closed, n: Array.from(v.n) })), look: { ...lookOf(q.x), width: small((q.x as PathObject).width * scale) } };
  })() as BrushShape | BrushPicture })), ...p.pictures.map(({ x, box }) => {
    const s = c.view.camera, k = 2 ** (x.unit + s.zi + s.zf) / size, [px, py] = at((box.minX + box.maxX) / 2, (box.minY + box.maxY) / 2);
    return { z: x.z, part: { assetId: x.assetId, x: px, y: py, w: small(x.w * k), h: small(x.h * k), rot: x.rot ? radiansFromAngle(x.rot) : 0, look: lookOf(x) } as BrushShape | BrushPicture };
  })].sort((a, b) => a.z - b.z).map((x) => x.part);
  return cleanBrush({ parts: all, ...brushOptions(o), ...(Array.isArray(o["colors"]) ? { colours: o["colors"] } : {}) }) ?? "They cannot be kept as a brush.";
}

/** A brush set along a line (px of the view or sheet in use): what it made, as one undo step, or why not. */
export function paintBrush(c: Drawing, b: Brush, line: number[][], size: number, seed: number, sheet: ObjectId | undefined, name: string, near: Near | undefined): { ids: ObjectId[]; group?: string; stamps: number } | string {
  const { doc, view, editor } = c, cam = view.camera, f = 2 ** cam.zf, one = b.parts[0]!, colours = b.colours ?? [];
  // (a brush of one plain shape: all its copies of one colour and opacity are one item, light to move and to save)
  const flat = b.parts.length === 1 && "sub" in one && !one.look["adjust"] && [one.look["fill"], one.look["stroke"]].every((p) => p === null || p === undefined || typeof p === "string");
  const stamps = stampsAlong(line, size, b, seed, (flat ? MOST_STAMPS : Math.floor(MOST_ITEMS / b.parts.length)) + 1);
  if (!stamps.length) return "That line has no length.";
  if (stamps.length > (flat ? MOST_STAMPS : MOST_ITEMS / b.parts.length)) return `That is more than ${plural(flat ? MOST_STAMPS : MOST_ITEMS, "item")}: a larger brush, more spacing or a shorter line.`;
  const anchor = screenToWorld(cam, view.viewport, { x: 0, y: 0 }), z0 = doc.topZ() + 1;
  let i = 0;
  const base = (): Record<string, unknown> => ({ id: newObjectId(), frame: view.frame, anchor, unit: -cam.zi, z: z0 + i++, attachmentTargetId: null, ...(sheet !== undefined && sheet !== CANVAS ? { parent: sheet } : {}) });
  const path = (look: Readonly<Record<string, unknown>>, sub: SubPath[], scale: number, opacity: number): CanvasObject =>
    homeObject(normalizeUnit({ fill: null, stroke: null, ...look, ...base(), kind: "path", sub: mapSubs(sub, (x, y) => [x / f, y / f]), width: Math.max(((Number(look["width"]) || 0) * scale) / f, Number.MIN_VALUE), opacity: Math.max(0.01, (Number(look["opacity"]) || 1) * opacity) } as unknown as PathObject), doc.space);
  // (the colour by chance is the largest shape's)
  const areas = b.parts.map((p) => { if (!("sub" in p)) return 0; const g = geometryBounds(p.sub); return (g.maxX - g.minX) * (g.maxY - g.minY); }), main = areas.indexOf(Math.max(...areas));
  const tinted = (look: Readonly<Record<string, unknown>>, pick: number): Readonly<Record<string, unknown>> => { const hex = colours[Math.floor(pick * colours.length)]?.toLowerCase(); return hex ? { ...look, ...(look["fill"] ? { fill: hex } : { stroke: hex }) } : look; };
  const made: CanvasObject[] = [];
  if (flat) {
    const by = new Map<string, { look: Readonly<Record<string, unknown>>; opacity: number; sub: SubPath[]; scale: number; n: number }>();
    for (const s of stamps) {
      const look = tinted(one.look, s.pick), opacity = Math.round(s.opacity * 5) / 5 || 0.2, key = `${String(look["fill"])}|${String(look["stroke"])}|${opacity}`, at = by.get(key) ?? by.set(key, { look, opacity, sub: [], scale: 0, n: 0 }).get(key)!;
      at.sub.push(...stamped(one, s)), (at.scale += s.size), at.n++;
    }
    for (const g of by.values()) made.push(path(g.look, g.sub, g.scale / g.n, g.opacity));
  } else for (const s of stamps) b.parts.forEach((p, k) => {
    if ("sub" in p) return void made.push(path(k === main ? tinted(p.look, s.pick) : p.look, stamped(p, s), s.size, s.opacity));
    const cs = Math.cos(s.angle) * s.size, sn = Math.sin(s.angle) * s.size, w = p.w * s.size, h = p.h * s.size, x = p.x * cs - p.y * sn + s.x - w / 2, y = p.x * sn + p.y * cs + s.y - h / 2;
    made.push(homeObject(normalizeUnit({ ...p.look, ...base(), kind: "image", assetId: p.assetId, anchor: screenToWorld(cam, view.viewport, { x, y }), w: w / f, h: h / f, rot: angleFromRadians(p.rot + s.angle), opacity: Math.max(0.01, (Number(p.look["opacity"]) || 1) * s.opacity) } as unknown as ImageObject), doc.space));
  });
  const gid = newObjectId(), put = made.length > 1 ? inGroup(made, gid, name) : made.map((x) => ({ ...x, name })), mark = doc.lastTransaction, ids = put.map((x) => x.id);
  doc.commit(doc.transaction("Paint with a brush", put));
  const why = near && putBeside(c, ids, near);
  if (why) return doc.dropSince(mark), why;
  if (near) doc.joinSince(mark, "Paint with a brush");
  editor.changed();
  return { ids, ...(made.length > 1 ? { group: gid } : {}), stamps: stamps.length };
}

export interface BrushStyles { of(id: string): { name: string; data: unknown } | null; save(name: string, b: Brush): Promise<{ id: string; name: string } | null> }

export function brushCommands(h: DrawHost, styles: BrushStyles, placed: (o: Options, fn: (c: Drawing, sheet: ObjectId | undefined) => Result) => Result, near: { specs: OptionSpec[]; of(o: Options): Near | undefined }): Command[] {
  const why = (): string | null => (h.onCanvas() ? (h.readOnly() ? REASON.readOnly : null) : REASON.notOnCanvas), base = { group: "Draw", risk: "edit", unlisted: true, why } as const;
  const how: OptionSpec[] = [
    { name: "spacing", type: "number", doc: "from one to the next, percent of its size (default 100: side by side)", min: 5, max: 2000 }, { name: "scatter", type: "number", doc: "how far off the line by chance, percent of its size (default 0)", min: 0, max: 1000 },
    { name: "turn", type: "number", doc: "turned by chance, up to so many degrees either way (default 0)", min: 0, max: 180 }, { name: "vary", type: "number", doc: "how much the sizes differ, percent (default 0)", min: 0, max: 95 }, { name: "fade", type: "number", doc: "how much the opacities differ, percent (default 0)", min: 0, max: 95 },
    { name: "follow", type: "boolean", doc: "turned with the line (default true)" }, { name: "colors", type: "json", doc: 'its largest shape in one of these, by chance: ["#rrggbb", …]' },
  ];
  return [
    { ...base, id: "brush.save", title: "Make a brush", hint: "Of these items, to paint along a line", words: "own custom stamp leaves bricks stitches clouds pattern pen save style",
      options: [{ name: "ids", type: "ids", doc: `1 to ${BRUSH_PARTS} shapes, strokes, texts or pictures, or a group by its id`, required: true }, { name: "name", type: "text", doc: "its name in Styles" }, ...how],
      exec: async (o) => {
        const b = brushFrom(h.canvas(), o["ids"] as string[], o);
        if (typeof b === "string") return fail(b);
        const s = await styles.save(typeof o["name"] === "string" && o["name"].trim() ? o["name"].trim() : "Brush", b);
        return s ? { ok: true, value: { brush: s.id, name: s.name, parts: b.parts.length }, note: "Kept in Styles. brush.paint paints with it; by hand it is chosen there, with the Pen." } : fail("It could not be saved.");
      } },
    { ...base, id: "brush.paint", title: "Paint a brush", hint: "A saved brush, or items, along a line", words: "own custom stamp scatter leaves bricks stitches clouds along path",
      options: [{ name: "brush", type: "text", doc: "a saved brush's id (brush.save, read.styles)" }, { name: "ids", type: "ids", doc: "or these items as the brush, nothing saved" }, { name: "points", type: "json", doc: "the line: [[x, y], …] or [[x, y, pressure 0 to 1], …] in px of the sheet (no sheet: of the view); lighter is smaller", required: true }, { name: "size", type: "number", doc: "its longer side in px (default 40)", min: 0.5, max: 10000 }, ...how, { name: "seed", type: "number", doc: "which chance: the same number gives the same line", min: 0, max: 1e9 }, SHEET, { name: "name", type: "text", doc: "its group's name" }, ...near.specs],
      exec: (o) => placed(o, (c, sheet) => {
        const line = o["points"], saved = typeof o["brush"] === "string" ? styles.of(o["brush"]) : null;
        if (!Array.isArray(line) || !line.length || line.length > 5000 || !line.every((p) => Array.isArray(p) && (p.length === 2 || p.length === 3) && p.every((v) => typeof v === "number" && Number.isFinite(v)))) return fail("points is a list of [x, y] or [x, y, pressure].");
        if (c.editor.blockEdit()) return fail("The canvas cannot be changed now.");
        if (typeof o["brush"] === "string" && !saved) return fail(`There is no saved brush "${o["brush"]}".`);
        const own = saved ? cleanBrush(saved.data) : Array.isArray(o["ids"]) ? brushFrom(c, o["ids"] as string[], {}) : "Give brush, or ids.";
        if (typeof own === "string" || !own) return fail(own ?? "That saved style is not a brush.");
        const given = Object.fromEntries(["spacing", "scatter", "turn", "vary", "fade", "follow"].flatMap((k) => (o[k] === undefined ? [] : [[k, o[k]]]))), b = cleanBrush({ ...own, ...given, ...(Array.isArray(o["colors"]) ? { colours: o["colors"] } : {}) })!;
        const r = paintBrush(c, b, line as number[][], num(o, "size") ?? 40, num(o, "seed") ?? (c.doc.revision * 7919) % 1e9, sheet, typeof o["name"] === "string" ? o["name"] : (saved?.name ?? "Brush line"), near.of(o));
        return typeof r === "string" ? fail(r) : { ok: true, made: r.ids, value: { stamps: r.stamps, items: r.ids.length, ...(r.group ? { group: r.group } : {}) } };
      }) },
  ];
}
