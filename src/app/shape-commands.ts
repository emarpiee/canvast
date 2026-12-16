import type { Command, OptionSpec, Options, Result } from "../commands/types";
import { REASON } from "../commands/types";
import { type Adjust, validAdjust } from "../doc/adjust";
import { commitAdjust, selectedAdjust } from "./actions";
import { withDescendants } from "../doc/containers";
import { booleanOp } from "../doc/boolean";
import { placeNextTo, normalizeUnit } from "../doc/edit-ops";
import { type CanvasObject, homeObject, newObjectId, type ObjectId, type PathObject } from "../doc/model";
import { isColour } from "../doc/paint";
import { mapSubs, type SubPath } from "../doc/path";
import { plural } from "../doc/plural";
import { byLight, colourChange, eachColour, mainColours } from "../doc/recolour";
import { joinedOutline } from "../doc/outline-stroke";
import { strokeToSubs } from "../doc/stroker";
import { withStyleLinks } from "../doc/style-links";
import type { DrawHost } from "./draw-commands";
import { SHEET } from "./draw-words";
import type { Drawing } from "./draw-items";
import { mapped, partsOf } from "./reshape";
import { SYMMETRY_MOST, copiesOf } from "../doc/symmetry";

/** Changes to what is drawn already (ADR 0205): a path a little larger or smaller all round, and a whole drawing in other colours. */
const fail = (error: string): Result => ({ ok: false, error });

/** A shape (px) grown (`by` over 0) or shrunk all round; null: nothing is left, or it could not be made. */
export function offsetSubs(subs: readonly SubPath[], evenodd: boolean, by: number, join: "round" | "miter" | "bevel"): SubPath[] | null {
  const closed = subs.map((s) => ({ ...s, closed: true })), rim = joinedOutline(strokeToSubs(closed, { width: Math.abs(by) * 2, join, cap: "round", miterLimit: 10 }), Math.abs(by) / 4), got = booleanOp(by > 0 ? "union" : "subtract", [{ subs: closed, evenodd }, { subs: rim, evenodd: false }]);
  return got?.length ? got : null;
}

export function shapeCommands(h: DrawHost, placed: (o: Options, fn: (c: Drawing, sheet: ObjectId | undefined) => Result) => Result): Command[] {
  const why = (): string | null => (h.onCanvas() ? (h.readOnly() ? REASON.readOnly : null) : REASON.notOnCanvas), base = { risk: "edit", unlisted: true, why } as const;
  const ids: OptionSpec = { name: "ids", type: "ids", doc: "the items, or groups by their ids", required: true };
  return [
    {
      ...base, id: "path.offset", risk: "edit", group: "Path", title: "Offset a path", hint: "Larger or smaller all round", words: "inset outset grow shrink border sticker hem rim contour expand contract",
      options: [{ ...ids, doc: "closed shapes, or texts (as the shapes of their letters), or groups by their ids" }, { name: "by", type: "number", doc: "px: over 0 larger, below 0 smaller", required: true, min: -10000, max: 10000 }, { name: "corners", type: "choice", doc: "round (default), miter (sharp) or bevel (cut)", choices: ["round", "miter", "bevel"] },
        { name: "as", type: "choice", doc: "copy (default): a new shape, under each when larger and over it when smaller; replace: the shape itself", choices: ["copy", "replace"] }, { name: "together", type: "boolean", doc: "all of them as one shape first: the border of a sticker" }, { name: "fill", type: "colour", doc: "the copy's colour, #rrggbb (default: the same as it has)" }, SHEET, { name: "name", type: "text", doc: "the copy's layer name" }],
      exec: (o) => placed(o, (c) => {
        const { doc, editor } = c, by = Number(o["by"]), join = (o["corners"] as "round" | undefined) ?? "round", p = partsOf(c, o["ids"] as string[]);
        if (!by) return fail("by is 0: say how many px.");
        if (typeof p === "string") return fail(p);
        if (editor.blockEdit()) return fail("The canvas cannot be changed now.");
        const shapes = p.list.filter((x) => x.x.kind === "path" && x.sub.some((s) => s.closed || (x.x as PathObject).fill !== null));
        if (!shapes.length) return fail("Those are no closed shapes (a line: path.outline makes it one).");
        const copy = o["as"] !== "replace", all = doc.ordered(), put: CanvasObject[] = [], gone: ObjectId[] = [], made: string[] = [];
        const make = (from: (typeof shapes)[number], got: SubPath[]): void => {
          const { rot: _r, base: _b, radius: _ra, shape: _s, params: _p, initial: _i, gen: _g, evenodd: _e, net: _n, regions: _re, profile: _pf, ...rest } = from.x as PathObject;
          const next = { ...rest, sub: mapSubs(got, from.px.back) } as PathObject;
          if (!copy) return void put.push(homeObject(normalizeUnit(next), doc.space));
          const { styles: _st, adjust: _a, ...plain } = next, fill = typeof o["fill"] === "string" ? o["fill"].toLowerCase() : (next.fill ?? next.stroke);
          const own = homeObject(normalizeUnit({ ...plain, id: newObjectId(), name: typeof o["name"] === "string" ? o["name"] : "Offset", fill, stroke: null }), doc.space);
          put.push(...placeNextTo(all, [own], doc.get(from.x.id) ?? from.x, by < 0));
          made.push(own.id);
        };
        if (o["together"] === true && shapes.length > 1) {
          const one = booleanOp("union", shapes.map((x) => ({ subs: x.sub, evenodd: (x.x as PathObject).evenodd === true }))), got = one && offsetSubs(one, false, by, join), low = [...shapes].sort((a, b) => a.x.z - b.x.z), at = by > 0 ? low[0]! : low.at(-1)!;
          if (!got) return fail("Nothing is left of them, or they could not be joined.");
          make(at, got);
          if (!copy) gone.push(...shapes.filter((x) => x !== at).map((x) => x.x.id));
        } else for (const x of shapes) { const got = offsetSubs(x.sub, (x.x as PathObject).evenodd === true, by, join); if (got) make(x, got); }
        if (!put.length) return fail("Nothing is left of it: a smaller number.");
        doc.commit(doc.transaction("Offset a path", put, gone));
        if (made.length) editor.selectMade(made);
        editor.changed();
        return { ok: true, ...(made.length ? { made } : { changed: put.map((x) => x.id) }), ...(gone.length ? { removed: gone } : {}) };
      }),
    },
    // (the Adjust panel's numbers, on any canvas an agent works on: not the panel's own command, which is for the screen)
    { id: "picture.setAdjust", risk: "edit", group: "Adjust", kind: "adjust", onItems: true, title: "Set adjustments", hint: "Exposure, blur and more, by number", words: "effects blur shadow grain sharpen colour levels",
      why: () => why() ?? (selectedAdjust(h.canvas().doc, h.canvas().editor) ? null : "Select a picture or a shape to adjust."),
      options: [{ name: "values", type: "json", doc: "the numbers to set, as the Adjust panel names them (exposure, contrast, saturation, blur, dropOpacity…); the others stay, each item its own", required: true }],
      exec: (o) => {
        const v = o["values"], { doc, editor } = h.canvas();
        if (!v || typeof v !== "object" || Array.isArray(v) || !validAdjust(v)) return fail('values is an object of adjustments in range, such as {"saturation": -100}.');
        try { commitAdjust(doc, editor, (was) => ({ ...was, ...(v as Adjust) }), "Adjust"); } catch (e) { return fail(`Those adjustments could not be set: ${(e as Error).message}`); }
        return { ok: true };
      } },
    {
      ...base, id: "item.symmetry", risk: "edit", group: "Edit", title: "Repeat around", hint: "Turned copies, mirrored ones too", words: "symmetry mandala kaleidoscope radial mirror rotate copies snowflake",
      options: [{ ...ids, doc: "shapes, strokes or texts (copied as the shapes of their letters), or groups by their ids" }, { name: "at", type: "json", doc: "the middle: [x, y] in px of the sheet (no sheet: of the view)", required: true }, { name: "parts", type: "number", doc: "how many times round, them among it (default 1: only mirrored)", min: 1, max: SYMMETRY_MOST }, { name: "mirror", type: "boolean", doc: "each mirrored too, the first line upright through the middle (default true with 1 part)" }, SHEET],
      exec: (o) => placed(o, (c) => {
        const at = o["at"], parts = Number(o["parts"] ?? 1), mirror = (o["mirror"] as boolean | undefined) ?? parts < 2, p = partsOf(c, o["ids"] as string[]);
        if (!(Array.isArray(at) && at.length === 2 && at.every((v) => typeof v === "number" && Number.isFinite(v)))) return fail("at is [x, y].");
        if (typeof p === "string") return fail(p);
        if (!p.list.length) return fail("Pictures are not repeated: shapes, strokes and texts are.");
        if (c.editor.blockEdit()) return fail("The canvas cannot be changed now.");
        const copies = copiesOf({ parts, mirror }, at[0] as number, at[1] as number), top = c.doc.topZ(), n = p.list.length;
        if (!copies.length) return fail("Say parts (2 or more), or mirror.");
        if (copies.length * n > 5000) return fail("That is more than 5,000 items: fewer parts, or fewer items.");
        // (a closed shape mirrored runs the other way round, which changes nothing of how it is filled)
        const put = copies.flatMap((m, k) => mapped(c, p, m, (s) => s).map((x, i): CanvasObject => ({ ...x, id: newObjectId(), z: top + 1 + k * n + i })));
        c.doc.commit(c.doc.transaction("Repeat around", put));
        c.editor.changed();
        return { ok: true, made: put.map((x) => x.id), ...(p.pictures.length ? { note: `${plural(p.pictures.length, "picture")} left out.` } : {}) };
      }),
    },
    {
      ...base, id: "item.recolour", risk: "edit", group: "Edit", title: "Recolour a drawing", hint: "New main colours, shades kept", words: "recolor colours palette swap theme tint change hue",
      options: [ids, { name: "swap", type: "json", doc: 'which colour becomes which: {"#rrggbb": "#rrggbb", …}; each shade goes with the one nearest to it and stays as much lighter or darker' }, { name: "palette", type: "json", doc: 'or new colours alone, ["#rrggbb", …], or a saved palette\'s id: the lightest for the lightest main colour, and so on' }, { name: "count", type: "number", doc: "with palette: how many main colours are read from the drawing (default: as many as the palette has)", min: 1, max: 32 }],
      exec: async (o) => {
        const c = h.canvas(), { doc, editor } = c, objs = withDescendants(doc.all(), o["ids"] as string[]).map((id) => doc.get(id)).filter((x): x is CanvasObject => !!x && !x.locked), swap = o["swap"];
        if (!objs.length) return fail("Those items are not on this canvas, or are locked.");
        if (editor.blockEdit()) return fail("The canvas cannot be changed now.");
        let pairs: Array<[string, string]>;
        if (swap !== undefined) {
          if (!swap || typeof swap !== "object" || Array.isArray(swap) || !Object.entries(swap).length || !Object.entries(swap).every(([a, b]) => isColour(a) && isColour(b))) return fail('swap is {"#from": "#to", …}.');
          pairs = Object.entries(swap as Record<string, string>);
        } else {
          const list = typeof o["palette"] === "string" ? h.palette(o["palette"]) : o["palette"];
          if (!Array.isArray(list) || !list.length || !list.every(isColour)) return fail("Give swap, or palette: a list of #rrggbb, or a saved palette's id.");
          const from = mainColours(objs, Math.round(Number(o["count"] ?? list.length)));
          if (!from.length) return fail("Nothing there has a colour (a picture: picture.setAdjust).");
          pairs = byLight(from, list as string[]);
        }
        const change = colourChange(pairs), put = objs.map((x) => [x, eachColour(x, change)] as const).filter(([a, b]) => JSON.stringify(looks(a)) !== JSON.stringify(looks(b))).map(([, b]) => withStyleLinks(b, { fill: null, stroke: null }));
        if (!put.length) return fail("No colour in them would change.");
        doc.commit(doc.transaction("Recolour", put));
        editor.changed();
        const pictures = objs.filter((x) => x.kind === "image").length;
        return { ok: true, changed: put.map((x) => x.id), value: { changed: Object.fromEntries(pairs) }, ...(pictures ? { note: `${plural(pictures, "picture")} left as they are: picture.setAdjust.` } : {}) };
      },
    },
  ];
}
const looks = (x: CanvasObject): unknown[] => (x.kind === "path" ? [x.fill, x.stroke, x.regions] : x.kind === "stroke" ? [x.color, x.pen] : x.kind === "text" ? [x.color, x.gradient] : []);
