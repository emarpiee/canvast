import type { Command, Options, OptionSpec, Result } from "../commands/types";
import { REASON } from "../commands/types";
import type { ObjectId, PathObject } from "../doc/model";
import { hexOf, stopsAt } from "../doc/paint";
import { TAPERS, type Taper, rampAt } from "../doc/pen-line";
import { polygonOf, shapesBetween, smoothData, strandData, strandsIn } from "../doc/strands";
import { PEN_KINDS, type PenKind } from "../interaction/pens";
import type { DrawHost } from "./draw-commands";
import { SHEET } from "./draw-words";
import { type Drawing, type Near, type PenLine, drawStrokes, drawSvg, nodesOf } from "./draw-items";

/** Hair, fur and grass over a shape, and soft steps between two shapes (ADR 0205): what would take an agent hundreds of calls, in one. */
const fail = (error: string): Result => ({ ok: false, error });
const num = (o: Options, k: string, or: number): number => (typeof o[k] === "number" ? (o[k] as number) : or);
const COLOUR = /^#[0-9a-f]{6}([0-9a-f]{2})?$/i;
const isLine = (l: unknown): l is number[][] => Array.isArray(l) && l.length >= 2 && l.length <= 1000 && l.every((p) => Array.isArray(p) && p.length >= 2 && p.every((v) => typeof v === "number" && Number.isFinite(v)));

export function strandCommands(h: DrawHost, placed: (o: Options, fn: (c: Drawing, sheet: ObjectId | undefined) => Result) => Result, near: { specs: readonly OptionSpec[]; of(o: Options): Near | undefined }): Command[] {
  const why = (): string | null => (h.onCanvas() ? (h.readOnly() ? REASON.readOnly : null) : REASON.notOnCanvas);
  const shape = (c: Drawing, id: unknown): PathObject | string => { const o = typeof id === "string" ? c.doc.get(id) : undefined; return o?.kind === "path" ? o : o ? "That item is not a shape or a path." : `No item "${String(id)}" on this canvas.`; };
  return [
    {
      id: "strokes.inShape", group: "Draw", title: "Fill with strokes", hint: "Hair, fur, grass or threads", risk: "edit", why, unlisted: true, words: "hair fur grass threads strands fibres feathers lines many",
      options: [
        { name: "id", type: "id", doc: "the shape they grow from: each begins inside it (path.create draws one; it can be see-through, or deleted afterwards)", required: true },
        { name: "count", type: "number", doc: "how many (default 200)", min: 1, max: 2000 }, { name: "length", type: "number", doc: "px (default 60)", min: 1, max: 1e5 },
        { name: "direction", type: "number", doc: "the way they grow, in degrees: 0 right, 90 down (default), 180 left, 270 up", min: -360, max: 360 },
        { name: "flow", type: "json", doc: "or lines they follow, each the way of the nearest: [[[x, y], [x, y], …], …] in px, drawn the way the hair is combed" },
        { name: "spread", type: "number", doc: "how far each may lean from that way, in degrees (default 8)", min: 0, max: 180 }, { name: "uneven", type: "number", doc: "how unlike their lengths are, 0 to 1 (default 0.35)", min: 0, max: 1 },
        { name: "curl", type: "number", doc: "0 straight to 100; near ones curl alike, in locks (default 15)", min: 0, max: 100 },
        { name: "colors", type: "json", doc: 'a range each takes one of: ["#3a2418", "#7a5233", …], 1 to 8 (default: the pen\'s)' }, { name: "width", type: "number", doc: "px (default 1.5)", min: 0.05, max: 1000 },
        { name: "pen", type: "choice", doc: "default fine", choices: PEN_KINDS }, { name: "taper", type: "choice", doc: "default end", choices: ["none", ...TAPERS] },
        { name: "as", type: "choice", doc: "strokes (default: each strand is a pen stroke of its own), or one: all of them in a few shapes, one for each of 8 shades, in a group: thousands of strands stay light to move, list and save (path.split takes a shape apart)", choices: ["strokes", "one"] },
        { name: "inside", type: "boolean", doc: "cut where the shape ends (default false: their ends may hang over its edge)" }, { name: "seed", type: "number", doc: "which of many: the same number gives the same hair", min: 0, max: 1e6 },
        SHEET, { name: "name", type: "text", doc: "the group's layer name (default Strands)" }, { name: "opacity", type: "number", doc: "0.01 to 1 (default 1)", min: 0.01, max: 1 }, ...near.specs,
      ],
      exec: (o) => {
        const colours = o["colors"], flow = o["flow"];
        if (colours !== undefined && !(Array.isArray(colours) && colours.length >= 1 && colours.length <= 8 && colours.every((c) => typeof c === "string" && COLOUR.test(c)))) return fail("colors is 1 to 8 colours, #rrggbb.");
        if (flow !== undefined && !(Array.isArray(flow) && flow.length >= 1 && flow.length <= 200 && flow.every(isLine))) return fail("flow is a list of lines, each two [x, y] or more.");
        return placed(o, (c, sheet) => {
          const s = shape(c, o["id"]), parts = typeof s === "string" ? null : nodesOf(c, s);
          if (typeof s === "string") return fail(s);
          if (!parts) return fail("It is too far from the view to draw on in px: give its sheet, or move the view to it.");
          const got = strandsIn(parts.map((p) => polygonOf(p.nodes)), { count: Math.round(num(o, "count", 200)), length: num(o, "length", 60), direction: num(o, "direction", 90), ...(flow ? { flow: flow as number[][][] } : {}), spread: num(o, "spread", 8), uneven: num(o, "uneven", 0.35), curl: num(o, "curl", 15), inside: o["inside"] === true, seed: Math.round(num(o, "seed", 1)) });
          if (!got.length) return fail("There is no room inside that shape to begin a line.");
          const list = colours as string[] | undefined, taper = o["taper"] ?? "end";
          if (o["as"] === "one") {
            // (each shade's strands as one shape: thousands of items weighed on the layers, on saving and on every move)
            const width = num(o, "width", 1.5), shades = list && list.length > 1 ? 8 : 1, by = new Map<string, string[]>();
            for (const l of got) {
              const hex = list ? (shades > 1 ? rampAt(list, Math.floor(l.at * shades) / (shades - 1)) : list[0]!).toLowerCase() : "#1f2329";
              (by.get(hex) ?? by.set(hex, []).get(hex)!).push(strandData(l.points, width, String(taper)));
            }
            const all = got.flatMap((l) => l.points.flat()), size = Math.ceil(Math.max(...all.map(Math.abs), 1) * 1.1), svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" width="${size}" height="${size}"><g>${[...by].map(([hex, d]) => `<path id="${hex.slice(1)}" d="${d.join("")}" fill="${hex.slice(0, 7)}"${hex.length === 9 ? ` fill-opacity="${(parseInt(hex.slice(7), 16) / 255).toFixed(3)}"` : ""}/>`).join("")}</g></svg>`;
            const mark = c.doc.lastTransaction, r = drawSvg(c, svg, { x: 0, y: 0 }, sheet ?? s.parent, typeof o["name"] === "string" ? o["name"] : "Strands", near.of(o));
            if ("error" in r) return fail(r.error);
            if (typeof o["opacity"] === "number") c.doc.commit(c.doc.transaction("Strands", r.ids.map((id) => ({ ...c.doc.get(id)!, opacity: o["opacity"] as number })))), c.doc.joinSince(mark, "Insert SVG");
            return { ok: true, made: r.ids, value: { strokes: got.length, shapes: r.ids.length, ...(r.group ? { group: r.group } : {}) } };
          }
          const lines = got.map((l): PenLine => ({ points: l.points, pen: (o["pen"] as PenKind) ?? "fine", widthPx: num(o, "width", 1.5), smooth: 100, ...(taper !== "none" ? { taper: taper as Taper } : {}), ...(list ? { color: (list.length > 1 ? rampAt(list, l.at) : list[0]!).toLowerCase() } : {}) }));
          const r = drawStrokes(c, lines, sheet ?? s.parent, { name: typeof o["name"] === "string" ? o["name"] : "Strands", ...(typeof o["opacity"] === "number" ? { opacity: o["opacity"] } : {}) }, true, near.of(o));
          return typeof r === "string" ? fail(r) : { ok: true, made: r.ids, value: { strokes: lines.length, ...(r.group ? { group: r.group } : {}) } };
        });
      },
    },
    {
      id: "path.blend", group: "Path", title: "Blend shapes", hint: "Soft steps from one to another", risk: "edit", why, unlisted: true, words: "steps between morph gradient soft join tone interpolate smudge",
      options: [{ name: "from", type: "id", doc: "a shape with one colour", required: true }, { name: "to", type: "id", doc: "the other, over it or beside it", required: true }, { name: "steps", type: "number", doc: "how many shapes between them (default 12): more, and no step is seen", min: 1, max: 100 }, SHEET, { name: "name", type: "text", doc: "the group's layer name (default Blend)" }],
      exec: (o) => placed(o, (c, sheet) => {
        const a = shape(c, o["from"]), b = shape(c, o["to"]), steps = Math.round(num(o, "steps", 12));
        if (typeof a === "string") return fail(a);
        if (typeof b === "string") return fail(b);
        if (a.id === b.id) return fail("from and to are the same shape.");
        if (typeof a.fill !== "string" || typeof b.fill !== "string") return fail("Both need a fill of one colour.");
        const part = (s: PathObject): number[] | null => { const p = nodesOf(c, s)?.map((x) => polygonOf(x.nodes)); return p?.sort((x, y) => y.length - x.length)[0] ?? null; }, p = part(a), q = part(b);
        if (!p || !q) return fail("They are too far from the view to measure in px: give their sheet, or move the view to them.");
        const stops = [{ o: 0, c: a.fill }, { o: 1, c: b.fill }], low = a.z <= b.z, order = shapesBetween(p, q, steps).map((l, i) => {
          const t = (i + 1) / (steps + 1), hex = hexOf(stopsAt(stops, t)), see = (a.opacity + (b.opacity - a.opacity) * t) * (hex.length === 9 ? parseInt(hex.slice(7), 16) / 255 : 1);
          return `<path d="${smoothData(l)}" fill="${hex.slice(0, 7)}" fill-opacity="${see.toFixed(3)}"/>`;
        });
        const all = [...p, ...q], size = Math.ceil(Math.max(...all.map(Math.abs), 1) * 1.1); // (its own numbers are the px of the view, whatever the box)
        const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}"><g>${(low ? order : order.reverse()).join("")}</g></svg>`;
        const r = drawSvg(c, svg, { x: 0, y: 0 }, sheet ?? a.parent, typeof o["name"] === "string" ? o["name"] : "Blend", { id: (low ? a : b).id, over: true });
        return "error" in r ? fail(r.error) : { ok: true, made: r.ids, value: { ...(r.group ? { group: r.group } : {}), steps }, note: "They lie between the two, which stay as they were." };
      }),
    },
  ];
}
