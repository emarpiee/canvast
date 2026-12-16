import type { Command, OptionSpec, Options, Result } from "../commands/types";
import { REASON } from "../commands/types";
import { contoursOf, outlineOf, thingAt, thingIn } from "../assets/picture-shapes";
import { traceColours } from "../assets/trace-colours";
import { worldToScreen } from "../core/camera";
import { MESH_MOST, meshPaint } from "../doc/mesh";
import { geometryBounds } from "../doc/path";
import { pathSubs, type CanvasObject, type ObjectId, type PathObject } from "../doc/model";
import { plural } from "../doc/plural";
import { withStyleLinks } from "../doc/style-links";
import { newInk } from "../render/ink";
import type { DrawHost } from "./draw-commands";
import { SHEET } from "./draw-words";
import { CANVAS, type Drawing, inPx, placeTrace, sheetView } from "./draw-items";
import type { ExportTarget } from "./export-render";
import { AREA, averageColour, lookedAt } from "./study-commands";

/** What is read from a picture and drawn over it (ADR 0205): its colours as flat shapes, its contours as lines, one thing in it as an outline, and a mesh in the colours under a shape. */
const fail = (error: string): Result => ({ ok: false, error });
const num = (o: Options, k: string): number | undefined => (typeof o[k] === "number" ? (o[k] as number) : undefined);
const str = (o: Options, k: string): string | undefined => (typeof o[k] === "string" && (o[k] as string).trim() ? (o[k] as string) : undefined);
const DETAIL = { low: 240, medium: 480, high: 900 } as const;

export function pictureCommands(h: DrawHost): Command[] {
  const why = (): string | null => (h.onCanvas() ? (h.readOnly() ? REASON.readOnly : null) : REASON.notOnCanvas);
  const pixels = async (t: ExportTarget, w: number, height: number): Promise<Uint8ClampedArray> => (await h.picture(t, w, height, "transparent")).getContext("2d")!.getImageData(0, 0, w, height).data;
  /** The picture `o.id`, or the part of it in `area`, as px `long` on its longer side; or why not. */
  const read = async (o: Options, long: number): Promise<{ c: Drawing; x: CanvasObject; t: ExportTarget; d: Uint8ClampedArray; w: number; height: number } | string> => {
    const c = h.canvas(), x = typeof o["id"] === "string" ? c.doc.get(o["id"]) : undefined;
    if (x?.kind !== "image") return x ? "That item is not a picture." : `No item "${String(o["id"])}" on this canvas.`;
    if (c.editor.blockEdit()) return "The canvas cannot be changed now.";
    const t = lookedAt(c, { ids: [x.id], area: o["area"], sheet: o["sheet"] });
    if (typeof t === "string") return t;
    if (o["area"] !== undefined && t.frame !== (x.frame ?? c.doc.space.world)) return "Give the sheet the picture is on, and area in its px.";
    const w = Math.max(8, Math.round(long * Math.min(1, t.ratio))), height = Math.max(8, Math.round(long * Math.min(1, 1 / t.ratio))), d = await pixels(t, w, height);
    return c.doc.get(x.id) === x ? { c, x, t, d, w, height } : "The picture changed meanwhile: try again.";
  };
  const id: OptionSpec = { name: "id", type: "id", doc: "the picture", required: true }, name: OptionSpec = { name: "name", type: "text", doc: "its layer name" };
  const area: OptionSpec = { ...AREA, doc: "only this part of it: [x, y, width, height] in px of the sheet (no sheet: of the view)" };
  const detail = (doc: string): OptionSpec => ({ name: "detail", type: "choice", doc, choices: ["low", "medium", "high"] });
  const color: OptionSpec = { name: "color", type: "colour", doc: "#rrggbb, of the line (default: the canvas's ink)" }, width: OptionSpec = { name: "width", type: "number", doc: "how wide the line is, in px of the picture's 1000 (default 2)", min: 0.1, max: 100 };
  /** A line's look, its width counted in the picture's thousandths: the same on a small picture and a large one. */
  const line = (o: Options, w: number, height: number): { colour: string; width: number } => ({ colour: str(o, "color")?.toLowerCase() ?? newInk("#1f2329"), width: ((num(o, "width") ?? 2) / 1000) * Math.max(w, height) });
  const base = { group: "Draw", risk: "edit", why, unlisted: true, files: () => true } as const;
  return [
    {
      ...base, id: "picture.trace", title: "Trace a picture", hint: "Flat colour shapes or lines from it", words: "vectorise vectorize image to shapes posterise outline contour edges sketch line art",
      options: [id, { name: "as", type: "choice", doc: "shapes (default): flat colours, one shape for each; lines: its main contours as open paths, a sketch layer", choices: ["shapes", "lines"] }, { name: "colours", type: "number", doc: "how many, of shapes (default 8)", min: 2, max: 32 }, detail("how fine: low, medium (default) or high (many more nodes)"), area, SHEET, color, width, name],
      exec: async (o) => {
        const fine = (o["detail"] as keyof typeof DETAIL | undefined) ?? "medium", long = DETAIL[fine], r = await read(o, long);
        if (typeof r === "string") return fail(r);
        const { c, x, t, d, w, height } = r;
        if (o["as"] === "lines") {
          const sub = contoursOf(d, w, height, { low: 0.15, medium: 0.5, high: 1 }[fine], long / { low: 12, medium: 24, high: 45 }[fine]);
          if (!sub.length) return fail("There are no clear contours in that picture.");
          const { colour, width: wide } = line(o, w, height), made = placeTrace(c, x, [{ colour, sub }], w, height, str(o, "name") ?? "Lines", { at: t, line: wide });
          return { ok: true, made: made.ids, value: { lines: sub.length, nodes: sub.reduce((n, s) => n + s.n.length / 6, 0) }, note: "All the lines are one path over the picture, which stays (path.split takes it apart)." };
        }
        const traced = traceColours(d, w, height, Math.round(num(o, "colours") ?? 8), long / 40);
        if (!traced.length) return fail("There is nothing in that picture to trace.");
        const made = placeTrace(c, x, traced, w, height, str(o, "name") ?? "Trace", { at: t });
        return { ok: true, made: made.ids, value: { group: made.group, colours: traced.map((k) => k.colour), shapes: made.ids.map((i, k) => ({ id: i, colour: traced[k]!.colour })) }, note: "One shape for each colour, the largest at the back, over the picture, which stays." };
      },
    },
    {
      ...base, id: "picture.outline", title: "Outline the subject", hint: "One thing in a picture as a closed path", words: "select subject object cut out lasso magic wand silhouette mask trace",
      options: [id, { name: "at", type: "json", doc: "a point on the thing, [x, y] in px of the sheet (no sheet: of the view): what is joined to it in colours like it. Left out: what stands in the middle, against what is round the edge" }, { name: "tolerance", type: "number", doc: "with at: how unlike its colour may be, 0 to 100 (default 12)", min: 0, max: 100 }, { ...area, doc: "look only here, the thing in its middle: [x, y, width, height] in px of the sheet" }, SHEET, { name: "holes", type: "boolean", doc: "its holes too" }, detail("how closely it is followed: low (fewest nodes), medium (default) or high"), color, width, name],
      exec: async (o) => {
        const at = o["at"], fine = (o["detail"] as keyof typeof DETAIL | undefined) ?? "medium";
        if (at !== undefined && !(Array.isArray(at) && at.length === 2 && at.every((v) => typeof v === "number" && Number.isFinite(v)))) return fail("at is [x, y].");
        const r = await read(o, 600);
        if (typeof r === "string") return fail(r);
        const { c, x, t, d, w, height } = r;
        let mask: Uint8Array;
        if (at) {
          const p = pointIn(c, t, at as number[], str(o, "sheet"));
          if (!p || p[0] < 0 || p[1] < 0 || p[0] >= 1 || p[1] >= 1) return fail("That point is not on the picture.");
          mask = thingAt(d, w, height, Math.floor(p[0] * w), Math.floor(p[1] * height), num(o, "tolerance") ?? 12);
        } else mask = thingIn(d, w, height);
        const sub = outlineOf(mask, w, height, { low: 3, medium: 1.6, high: 0.8 }[fine], o["holes"] === true);
        if (!sub.length) return fail(at ? "Nothing large enough is joined to that point: raise tolerance." : "Nothing stands out there: give a point on it, at.");
        const { colour, width: wide } = line(o, w, height), made = placeTrace(c, x, [{ colour, sub }], w, height, str(o, "name") ?? "Outline", { at: t, line: wide });
        return { ok: true, made: made.ids, value: { nodes: sub.reduce((n, s) => n + s.n.length / 6, 0), covers: Math.round((mask.reduce((a, b) => a + b, 0) / mask.length) * 100) / 100 }, note: "A closed path over the picture, with no fill. covers: the share of what was looked at that it takes in." };
      },
    },
    {
      ...base, id: "paint.meshFrom", title: "Mesh from below", hint: "A shape filled with the colours under it", words: "gradient mesh sample colours picture skin cloth metal sky",
      options: [{ name: "ids", type: "ids", doc: "the shapes to fill", required: true }, { name: "from", type: "ids", doc: "read the colours from these, such as a reference picture (default: all that is drawn under each shape)" }, { name: "columns", type: "number", doc: "points across (default 6)", min: 2, max: MESH_MOST }, { name: "rows", type: "number", doc: "points down (default 6)", min: 2, max: MESH_MOST }],
      exec: async (o) => {
        const c = h.canvas(), { doc, editor } = c, shapes = (o["ids"] as string[]).map((i) => doc.get(i)), cols = Math.round(num(o, "columns") ?? 6), rows = Math.round(num(o, "rows") ?? 6);
        if (!shapes.length || !shapes.every((x): x is PathObject => x?.kind === "path" && !x.locked)) return fail("Name shapes or closed paths that are not locked.");
        if (editor.blockEdit()) return fail("The canvas cannot be changed now.");
        const put: PathObject[] = [], all = doc.ordered();
        for (const x of shapes) {
          const sheet = x.parent ?? CANVAS, v = sheetView(c, sheet), b = geometryBounds(pathSubs(x));
          const points = v && c.view.through(v.camera, () => { const px = inPx(c, x); return px && Array.from({ length: cols * rows }, (_, i) => px.out(b.minX + ((b.maxX - b.minX) * (i % cols)) / (cols - 1), b.minY + ((b.maxY - b.minY) * Math.floor(i / cols)) / (rows - 1))); });
          if (!points) return fail("A shape is too far from the view to measure: move the view to it.");
          const xs = points.map((p) => p[0]), ys = points.map((p) => p[1]), x0 = Math.min(...xs), y0 = Math.min(...ys), wide = Math.max(...xs) - x0, high = Math.max(...ys) - y0;
          if (!(wide > 0 && high > 0)) return fail("A shape has no width or no height.");
          const from = Array.isArray(o["from"]) ? (o["from"] as string[]) : all.slice(0, all.findIndex((y) => y.id === x.id)).filter((y) => !y.hidden).map((y) => y.id);
          const seen = from.length ? lookedAt(c, { ids: from, sheet, area: [x0, y0, wide, high] }) : "Nothing is under it.";
          if (typeof seen === "string") return fail(seen);
          // (a sheet named brings all that is on it, this shape and what lies over it too: not those)
          const under = new Set(from), t = { ...seen, ids: new Set([...seen.ids].filter((i) => i !== x.id && (Array.isArray(o["from"]) || under.has(i)))) };
          const k = 360 / Math.max(wide, high), w = Math.max(rows, cols, Math.round(wide * k)), height = Math.max(rows, cols, Math.round(high * k)), d = await pixels(t, w, height);
          // (each point the average of what is round it, a third of the way to the next: one px of a photo is noise)
          const rx = Math.max(1, Math.round(w / cols / 3)), ry = Math.max(1, Math.round(height / rows / 3));
          const colours = points.map(([px, py]): string | null => {
            const X = Math.min(w - 1 - rx, Math.max(rx, Math.round((px - x0) * (w / wide)))), Y = Math.min(height - 1 - ry, Math.max(ry, Math.round((py - y0) * (height / high)))), near: number[] = [];
            for (let q = Math.max(0, Y - ry); q <= Math.min(height - 1, Y + ry); q++) for (let p = Math.max(0, X - rx); p <= Math.min(w - 1, X + rx); p++) { const i = (q * w + p) * 4; near.push(d[i]!, d[i + 1]!, d[i + 2]!, d[i + 3]!); }
            return averageColour(Uint8ClampedArray.from(near));
          });
          const some = colours.find((q) => q !== null);
          if (!some) return fail("Nothing is drawn under that shape: give from, the items to read.");
          // (a point with nothing under it takes the nearest one's colour, clear: an edge of a picture fades out and does not go dark)
          const of = (i: number): string => colours[i] ?? `${colours.map((q, j) => ({ q, far: ((i % cols) - (j % cols)) ** 2 + (Math.floor(i / cols) - Math.floor(j / cols)) ** 2 })).filter((e) => e.q !== null).sort((m, n) => m.far - n.far)[0]!.q}00`;
          put.push(withStyleLinks({ ...x, fill: meshPaint({ cols, points: points.map((_, i): [number, number, string] => [(i % cols) / (cols - 1), Math.floor(i / cols) / (rows - 1), of(i)]) }) }, { fill: null }));
        }
        if (shapes.some((x) => doc.get(x.id) !== x)) return fail("A shape changed meanwhile: try again.");
        doc.commit(doc.transaction("Mesh from below", put));
        editor.changed();
        return { ok: true, changed: put.map((x) => x.id), note: `${plural(cols * rows, "colour")} each, on the fill: read.item gives them, paint.set changes them.` };
      },
    },
  ];
}

/** A point of a sheet (or of the view) as shares of a picture's part of the canvas; null: it cannot be said. */
function pointIn(c: Drawing, t: ExportTarget, at: readonly number[], sheet: ObjectId | undefined): [number, number] | null {
  const v = sheet ? sheetView(c, sheet) : null, on = (): [number, number] | null => {
    const a = worldToScreen(c.view.camera, c.view.viewport, t.min), b = worldToScreen(c.view.camera, c.view.viewport, t.max);
    return b.x > a.x && b.y > a.y ? [(at[0]! - a.x) / (b.x - a.x), (at[1]! - a.y) / (b.y - a.y)] : null;
  };
  return v ? c.view.through(v.camera, on) : on();
}
