import type { Command, OptionSpec, Options, Result } from "../commands/types";
import { REASON } from "../commands/types";
import { isContainer, isMaskSheet, withDescendants } from "../doc/containers";
import { normalizeUnit } from "../doc/edit-ops";
import { homeObject, pathSubs, strokePoints, type CanvasObject, type ObjectId, type PathObject } from "../doc/model";
import { geometryBounds, mapSubs } from "../doc/path";
import { finer, perspectiveOf, skewOf } from "../doc/warp";
import type { DrawHost } from "./draw-commands";
import { SHEET } from "./draw-words";
import { type Drawing, inPx } from "./draw-items";

/** Skew and perspective of what is drawn already (ADR 0205): a label on a wall, a sign seen from the side, a print on cloth. */
const fail = (error: string): Result => ({ ok: false, error });
/** How finely a curve is cut before it goes into perspective, where it is no longer the same kind of curve. */
const FINE = 4;

export function transformCommands(h: DrawHost, placed: (o: Options, fn: (c: Drawing, sheet: ObjectId | undefined) => Result) => Result): Command[] {
  const ids: OptionSpec = { name: "ids", type: "ids", doc: "shapes, paths and pen strokes, or groups by their ids: together, as one thing (a text first made shapes: edit.flatten)", required: true };
  return [{
    id: "item.transform", group: "Edit", title: "Skew or perspective", hint: "Of shapes and strokes, as one", risk: "edit", unlisted: true, words: "distort shear slant lean warp corners wall sign label tilt 3d",
    why: () => (h.onCanvas() ? (h.readOnly() ? REASON.readOnly : null) : REASON.notOnCanvas),
    options: [ids, { name: "skewX", type: "number", doc: "leaning sideways, in degrees, about its middle: the bottom to the right, the top to the left (below 0: the other way)", min: -85, max: 85 }, { name: "skewY", type: "number", doc: "leaning up or down, in degrees: the right side down", min: -85, max: 85 },
      { name: "corners", type: "json", doc: "or perspective: where the corners of their box go, [[x, y] top left, top right, bottom right, bottom left], in px of the sheet (no sheet: of the view)" }, SHEET],
    exec: (o) => placed(o, (c) => {
      const { doc, editor } = c, q = o["corners"], ax = Number(o["skewX"] ?? 0), ay = Number(o["skewY"] ?? 0);
      if (q !== undefined && !(Array.isArray(q) && q.length === 4 && q.every((p) => Array.isArray(p) && p.length === 2 && p.every((v) => typeof v === "number" && Number.isFinite(v))))) return fail("corners is four [x, y]: top left, top right, bottom right, bottom left.");
      if (q === undefined && !ax && !ay) return fail("Say how: skewX, skewY or corners.");
      if (q !== undefined && (ax || ay)) return fail("Give corners, or a skew, not both.");
      if (editor.blockEdit()) return fail("The canvas cannot be changed now.");
      const objs = withDescendants(doc.all(), o["ids"] as string[]).map((id) => doc.get(id)).filter((x): x is CanvasObject => !!x);
      const no = objs.find((x) => x.kind === "text") ? "A text has to be shapes first: edit.flatten." : objs.find((x) => x.kind === "image") ? "A picture cannot be skewed: only shapes, paths and pen strokes." : objs.find((x) => isContainer(x) && !isMaskSheet(x)) ? "A sheet stays a rectangle: name what is on it." : objs.find((x) => x.kind === "path" && x.result !== undefined) ? "A boolean group has to be one shape first: edit.flatten." : objs.find((x) => x.locked) ? "One of them is locked." : !objs.length ? "Those items are not on this canvas." : null;
      if (no) return fail(no);
      const seen = objs.map((x) => ({ x, px: inPx(c, x) }));
      if (seen.some((s) => !s.px)) return fail("They are too far from the view to measure in px: give their sheet, or move the view to them.");
      const parts = seen.map(({ x, px }) => {
        if (x.kind === "stroke") { const p = strokePoints(x), n: number[] = []; for (let i = 0; i < p.length; i += 2) { const [a, b] = px!.out(p[i]!, p[i + 1]!); n.push(a, b, a, b, a, b); } return { x, px: px!, sub: [{ closed: false, n }] }; }
        return { x, px: px!, sub: mapSubs(pathSubs(x as PathObject), px!.out) };
      });
      const all = geometryBounds(parts.flatMap((p) => p.sub)), to = q ? perspectiveOf(all, q as number[][]) : skewOf(all, ax, ay);
      if (!to) return fail("Those corners are no view of a flat thing: they cross, or three are in one line.");
      const put = parts.map(({ x, px, sub }): CanvasObject => {
        const moved = mapSubs(q && x.kind === "path" ? sub.map((s) => finer(s, FINE)) : sub, (a, b) => { const [u, v] = to(a, b); return px.back(u, v); });
        if (x.kind === "stroke") { const { rot: _r, ...rest } = x; return homeObject(normalizeUnit({ ...rest, points: moved[0]!.n.filter((_, i) => i % 6 < 2) }), doc.space); }
        const { rot: _r, base: _b, radius: _ra, shape: _s, params: _p, initial: _i, gen: _g, ...rest } = x as PathObject;
        return homeObject(normalizeUnit({ ...rest, sub: moved }), doc.space);
      });
      doc.commit(doc.transaction(q ? "Perspective" : "Skew", put));
      editor.changed();
      return { ok: true, changed: put.map((x) => x.id) };
    }),
  }];
}
