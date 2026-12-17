import type { Command, OptionSpec, Options, Result } from "../commands/types";
import { REASON } from "../commands/types";
import { PRINT_LOOKS, type PrintLook, printLook } from "../assets/print-look";
import { smudged } from "../assets/smudge";
import { worldToScreen } from "../core/camera";
import { isContainer } from "../doc/containers";
import { rgbaOf } from "../doc/paint";
import { plural } from "../doc/plural";
import { type Box, cubicPoints, cubicOf, NODE, segmentsOf } from "../doc/path";
import type { ImageObject, ObjectId } from "../doc/model";
import { alongOf, bendOf, cutTo, finer, gridOf, perspectiveOf, planeCorners, type PointMap, pushOf, skewOf } from "../doc/warp";
import type { DrawHost } from "./draw-commands";
import { SHEET } from "./draw-words";
import { CANVAS, type Drawing, pictureTarget, putBeside, sheetView } from "./draw-items";
import { FINE, vanishingPoints } from "./perspective";
import { bentPicture, mapped, type Parts, partsOf } from "./reshape";
import { lookedAt } from "./study-commands";

/** Skew, perspective, bends, a warp grid, a push and a smudge of what is drawn already (ADR 0205): a label on a cup, a sign seen from the side, folds of cloth, a softened edge. */
const fail = (error: string): Result => ({ ok: false, error });
const num = (o: Options, k: string): number | undefined => (typeof o[k] === "number" ? (o[k] as number) : undefined);
const points = (v: unknown, least: number): v is number[][] => Array.isArray(v) && v.length >= least && v.length <= 2000 && v.every((p) => Array.isArray(p) && p.length === 2 && p.every((n) => typeof n === "number" && Number.isFinite(n) && Math.abs(n) <= 1e9));
const fileOf = async (picture: HTMLCanvasElement, name: string): Promise<File | null> => { const b = await new Promise<Blob | null>((r) => picture.toBlob(r, "image/png")); return b && new File([b], `${name}.png`, { type: "image/png" }); };

/** What a warp asks for as a map of points over the box of the items, with how their curves are cut for it; or what is wrong. Shared by the command and the tool's own preview. */
export function warpMap(all: Box, o: Options, line: number[][] | null = null): { to: PointMap; cut: (s: Parameters<typeof cutTo>[0]) => ReturnType<typeof cutTo>; title: string } | string {
  const size = Math.hypot(all.maxX - all.minX, all.maxY - all.minY), ways = ["bend", "along", "grid", "push"].filter((k) => o[k] !== undefined);
  if (ways.length !== 1) return "Say one way: bend, along, grid or push.";
  const cut = (s: Parameters<typeof cutTo>[0]): ReturnType<typeof cutTo> => cutTo(s, Math.max(size / 24, 1e-6));
  if (ways[0] === "bend") return { to: bendOf(all, num(o, "bend")!, o["direction"] === "down"), cut, title: "Bend" };
  if (ways[0] === "along") { const to = line && alongOf(all, line, o["fit"] === true); return to ? { to, cut, title: "Bend along a line" } : "along has to be a line with some length."; }
  if (ways[0] === "grid") {
    const rows = o["grid"];
    if (!(Array.isArray(rows) && rows.length >= 2 && rows.length <= 12 && rows.every((r) => points(r, 2) && r.length <= 12 && r.length === (rows[0] as unknown[]).length))) return "grid is 2 to 12 rows of as many points each (2 to 12), [x, y] in px: where each point of an even grid over their box goes.";
    return { to: gridOf(all, (rows[0] as number[][]).length, (rows as number[][][]).flat()), cut, title: "Warp" };
  }
  const push = o["push"], radius = num(o, "radius") ?? 40;
  if (!points(push, 2)) return "push is a line of 2 or more [x, y].";
  const xs = push.map((p) => p[0]!), ys = push.map((p) => p[1]!), near = { minX: Math.min(...xs) - radius, minY: Math.min(...ys) - radius, maxX: Math.max(...xs) + radius, maxY: Math.max(...ys) + radius };
  return { to: pushOf(push, radius, (num(o, "strength") ?? 100) / 100), cut: (s) => cutTo(s, radius / 2, near), title: "Push" };
}

/** The first outline of a path as points close together (px). */
function lineOf(p: Parts): number[][] | null {
  const s = p.list[0]?.sub[0];
  if (!s) return null;
  if (p.list[0]!.x.kind === "stroke") return Array.from({ length: s.n.length / NODE }, (_, i) => [s.n[i * NODE]!, s.n[i * NODE + 1]!]);
  const out = [s.n[0]!, s.n[1]!];
  for (const [i, j] of segmentsOf(s)) cubicPoints(out, ...cubicOf(s.n, i, j), 0.5);
  return Array.from({ length: out.length / 2 }, (_, i) => [out[i * 2]!, out[i * 2 + 1]!]);
}

export function transformCommands(h: DrawHost, placed: (o: Options, fn: (c: Drawing, sheet: ObjectId | undefined) => Result) => Result): Command[] {
  const ids: OptionSpec = { name: "ids", type: "ids", doc: "shapes, paths, pen strokes, texts (which become the shapes of their letters) and pictures (each a new picture, the one it was kept hidden under it), or groups by their ids: together, as one thing", required: true };
  const why = (): string | null => (h.onCanvas() ? (h.readOnly() ? REASON.readOnly : null) : REASON.notOnCanvas);
  const base = { group: "Edit", risk: "edit", unlisted: true, why } as const;
  /** The items of a command put through what `how` makes of their box: one undo step. */
  const reshape = async (o: Options, how: (c: Drawing, p: Parts) => ReturnType<typeof warpMap>): Promise<Result> => {
    const c = h.canvas(), { doc, editor } = c, mark = doc.lastTransaction, sheet = typeof o["sheet"] === "string" ? o["sheet"] : undefined;
    if (editor.blockEdit()) return fail("The canvas cannot be changed now.");
    let pictures: Parts["pictures"] = [], to: PointMap = (x, y) => [x, y], title = "", note = "";
    const r = placed(o, () => {
      const p = partsOf(c, o["ids"] as string[]);
      if (typeof p === "string") return fail(p);
      const w = how(c, p);
      if (typeof w === "string") return fail(w);
      const put = mapped(c, p, w.to, w.cut);
      if (put.some((x) => x.kind === "path" && x.sub.some((s) => Array.prototype.some.call(s.n, (v: number) => !Number.isFinite(v))))) return fail("That bends them past what can be drawn.");
      if (put.length) doc.commit(doc.transaction(w.title, put));
      ({ pictures } = p), ({ to, title } = w);
      if (p.texts) note = `${plural(p.texts, "text")} became the shapes of their letters${p.missing ? ` (${plural(p.missing, "letter")} in a system font left out)` : ""}. `;
      return { ok: true, changed: put.map((x) => x.id) };
    });
    if (!r.ok) return r;
    const made: string[] = [];
    for (const { x, box } of pictures) {
      const t = pictureTarget(c, [x.id]), k = Math.min(3, 2000 / Math.max(box.maxX - box.minX, box.maxY - box.minY));
      const from = t && await h.picture(t, Math.max(1, Math.round((box.maxX - box.minX) * k)), Math.max(1, Math.round((box.maxY - box.minY) * k)), "transparent"), bent = from && bentPicture(from, box, to), name = x.name ?? "Picture", file = bent && await fileOf(bent.picture, "bent picture");
      const got = file ? await h.placePicture(file, bent.at, sheet, { name }) : { error: "The picture could not be bent." }, now = doc.get(x.id);
      const error = "error" in got ? got.error : now !== x ? "The picture changed meanwhile: try again." : putBeside(c, [got.id], { id: x.id, over: true });
      if (error || "error" in got) return doc.dropSince(mark), fail(error ?? "");
      doc.commit(doc.transaction(title, [{ ...x, hidden: true } as ImageObject]));
      made.push(got.id);
    }
    if (pictures.length) doc.joinSince(mark, title);
    editor.changed();
    if (made.length) note += `${made.length === 1 ? "The picture is a new one, the one it was is" : "The pictures are new ones, those they were are"} hidden under it.`;
    return { ...r, ...(made.length ? { made } : {}), ...(note ? { note: note.trim() } : {}) };
  };
  return [
    {
      ...base, id: "item.transform", title: "Skew or perspective", hint: "Of shapes, texts and pictures, as one", words: "distort shear slant lean warp corners wall sign label tilt 3d",
      options: [ids, { name: "skewX", type: "number", doc: "leaning sideways, in degrees, about its middle: the bottom to the right, the top to the left (below 0: the other way)", min: -85, max: 85 }, { name: "skewY", type: "number", doc: "leaning up or down, in degrees: the right side down, the left side up", min: -85, max: 85 },
        { name: "plane", type: "json", doc: 'or onto a plane that goes away to a vanishing point: {"to": [x, y], "near": "left", "right" (a wall: that edge stays as it is), "bottom" or "top" (a floor, a ceiling), "depth": 0.1 to 3 how far it goes, a share of its own length (default 0.7)}; read.vanishing gives the vanishing points of the perspective guides there are' },
        { name: "corners", type: "json", doc: "or perspective: where the corners of their box go, [[x, y] top left, top right, bottom right, bottom left], in px of the sheet (no sheet: of the view)" }, SHEET],
      exec: (o) => {
        const q = o["corners"], ax = num(o, "skewX") ?? 0, ay = num(o, "skewY") ?? 0;
        if (q !== undefined && !(points(q, 4) && q.length === 4)) return fail("corners is four [x, y]: top left, top right, bottom right, bottom left.");
        const plane = o["plane"] as { to?: unknown; near?: unknown; depth?: unknown } | undefined;
        if (plane !== undefined) {
          const to = plane?.to, near = plane?.near ?? "left", depth = typeof plane?.depth === "number" ? Math.min(3, Math.max(0.05, plane.depth)) : 0.7;
          if (!points([to], 1) || !["left", "right", "top", "bottom"].includes(String(near)) || q !== undefined || ax || ay) return fail('plane is {"to": [x, y], "near": "left", "right", "top" or "bottom"}, alone.');
          return reshape(o, (_c, p) => { const at = planeCorners(p.all, to as unknown as [number, number], near as "left", depth), f = at && perspectiveOf(p.all, at); return f ? { to: f, cut: (s) => finer(s, FINE), title: "Perspective" } : "The vanishing point has to lie past the far side of them."; });
        }
        if (q === undefined && !ax && !ay) return fail("Say how: skewX, skewY, plane or corners.");
        if (q !== undefined && (ax || ay)) return fail("Give corners, or a skew, not both.");
        return reshape(o, (_c, p) => {
          const to = q ? perspectiveOf(p.all, q as number[][]) : skewOf(p.all, ax, ay);
          return to ? { to, cut: (s) => (q ? finer(s, FINE) : s), title: q ? "Perspective" : "Skew" } : "Those corners are no view of a flat thing: they cross, or three are in one line.";
        });
      },
    },
    {
      ...base, id: "read.vanishing", group: "Read", risk: "read", title: "Vanishing points", hint: "Of the perspective guides", words: "perspective guide ground plane horizon wall floor",
      options: [SHEET],
      why: () => (h.onCanvas() ? null : REASON.notOnCanvas),
      exec: (o) => placed(o, (c) => { const guides = vanishingPoints(c).map((v) => ({ ...v, points: v.points.map((p) => p.map((n) => Math.round(n * 100) / 100)) })); return { ok: true, value: { guides }, note: guides.length ? "In px of the sheet (no sheet: of the view). item.transform: one as the plane's \"to\" puts items on that plane." : "No Perspective or Ground Plane guide is shown on this canvas: make one with the Pattern generator." }; }),
    },
    {
      ...base, id: "item.warp", title: "Warp items", hint: "Bent, pushed or by a grid, as one", words: "bend curve arch push liquify grid mesh envelope distort cloth label cup wave",
      options: [ids, { name: "bend", type: "number", doc: "into an arc, in degrees: 180 is half a circle, its ends down (below 0: up)", min: -360, max: 360 }, { name: "direction", type: "choice", doc: "with bend: across (default), its width bent; down, its height bent", choices: ["across", "down"] },
        { name: "along", type: "id", doc: "or laid along this path or pen stroke, its left end at the start" }, { name: "fit", type: "boolean", doc: "with along: as long as the whole line (default: its own length)" },
        { name: "grid", type: "json", doc: "or by a grid: rows of points, [[[x, y], …], …], 2 to 12 each way: where each point of an even grid over their box goes, in px of the sheet (no sheet: of the view); smooth between them" },
        { name: "push", type: "json", doc: "or pushed with a round brush along a line: [[x, y], …]" }, { name: "radius", type: "number", doc: "with push: the brush's, in px (default 40)", min: 0.5, max: 10000 }, { name: "strength", type: "number", doc: "with push: 1 to 100 (default 100: what is in the middle goes all the way)", min: 1, max: 100 }, SHEET],
      exec: (o) => reshape(o, (c, p) => {
        const on = typeof o["along"] === "string" ? partsOf(c, [o["along"]]) : null;
        if (typeof on === "string") return `along: ${on}`;
        return warpMap(p.all, o, on && lineOf(on));
      }),
    },
    {
      ...base, id: "picture.printLook", title: "Print look", hint: "Halftone, hatching, film or colour shift", words: "halftone dots hatch crosshatch engraving film grain vintage risograph chromatic aberration comic newspaper", files: () => true,
      options: [{ name: "look", type: "choice", doc: "halftone (dots, larger where it is darker, in the colours of print), hatching (lines, more ways the darker), film (grain and faded), shift (its colours a little apart)", required: true, choices: PRINT_LOOKS }, { name: "ids", type: "ids", doc: "these items, or groups by their ids" }, { name: "sheet", type: "id", doc: "or a sheet, with what is on it" },
        { name: "size", type: "number", doc: "px from one dot or line to the next (default 8), of the grain (default 2), or how far the colours shift (default 4)", min: 0.5, max: 500 }, { name: "angle", type: "number", doc: "in degrees (default 45; shift 0)", min: -360, max: 360 }, { name: "strength", type: "number", doc: "1 to 100 (default 100; film 70)", min: 1, max: 100 }, { name: "ink", type: "colour", doc: "halftone and hatching in one ink, #rrggbb" }, { name: "paper", type: "colour", doc: "on this paper (default white)" }, { name: "name", type: "text", doc: "its layer name" }],
      exec: async (o) => {
        const c = h.canvas(), look = o["look"] as PrintLook, ids = Array.isArray(o["ids"]) ? (o["ids"] as string[]) : typeof o["sheet"] === "string" ? [o["sheet"]] : [], first = c.doc.get(ids[0] ?? "");
        if (!first) return fail("Give ids, or a sheet.");
        if (c.editor.blockEdit()) return fail("The canvas cannot be changed now.");
        const on = o["sheet"] !== undefined && !Array.isArray(o["ids"]) && isContainer(first) ? first.id : (first.parent ?? CANVAS), v = sheetView(c, on)!, t = pictureTarget(c, ids);
        const box = t && t.frame === v.camera.f ? c.view.through(v.camera, () => { const a = worldToScreen(c.view.camera, c.view.viewport, t.min), b = worldToScreen(c.view.camera, c.view.viewport, t.max); return { x: a.x, y: a.y, w: b.x - a.x, h: b.y - a.y }; }) : null;
        if (!t || !box || !(box.w > 0 && box.h > 0)) return fail("They are hidden, or too far from one another to be one picture.");
        const k = Math.min(3, 2400 / Math.max(box.w, box.h)), w = Math.max(1, Math.round(box.w * k)), height = Math.max(1, Math.round(box.h * k)), g = (await h.picture(t, w, height, "transparent")).getContext("2d")!, d = g.getImageData(0, 0, w, height), rgb = (n: string): [number, number, number] | undefined => { const q = rgbaOf(typeof o[n] === "string" ? (o[n] as string) : ""); return typeof o[n] === "string" ? [q[0], q[1], q[2]] : undefined; }, ink = rgb("ink"), paper = rgb("paper");
        printLook(d.data, w, height, look, { size: (num(o, "size") ?? (look === "film" ? 2 : look === "shift" ? 4 : 8)) * k, angle: num(o, "angle") ?? (look === "shift" ? 0 : 45), strength: (num(o, "strength") ?? (look === "film" ? 70 : 100)) / 100, ...(ink ? { ink } : {}), ...(paper ? { paper } : {}), seed: 1 });
        const out = document.createElement("canvas");
        out.width = w, out.height = height;
        out.getContext("2d")!.putImageData(d, 0, 0);
        const file = await fileOf(out, look), got = file ? await h.placePicture(file, box, on, { name: typeof o["name"] === "string" ? o["name"] : "Print look" }) : { error: "The picture could not be made." };
        return "error" in got ? fail(got.error) : { ok: true, made: [got.id], note: "A picture over them, which stay as they are under it: delete it and make it again when they change." };
      },
    },
    {
      ...base, id: "picture.smudge", title: "Smudge colours", hint: "Pulled or softened along a line", words: "blend mix smear soften blur finger paint liquify", files: () => true,
      options: [{ name: "points", type: "json", doc: "the line the brush goes along: [[x, y], …] in px of the sheet (no sheet: of the view)", required: true }, { name: "radius", type: "number", doc: "the brush's, in px (default 20)", min: 1, max: 1000 }, { name: "strength", type: "number", doc: "1 to 100 (default 60)", min: 1, max: 100 },
        { name: "as", type: "choice", doc: "pull (default): colours are dragged along the line; soften: edges under it are blurred, nothing moves", choices: ["pull", "soften"] }, { name: "ids", type: "ids", doc: "smudge only these (default: all that is drawn there)" }, SHEET, { name: "name", type: "text", doc: "its layer name" }],
      exec: async (o) => {
        const c = h.canvas(), line = o["points"], radius = num(o, "radius") ?? 20, sheet = typeof o["sheet"] === "string" ? o["sheet"] : undefined;
        if (!points(line, 1)) return fail("points is a line of [x, y].");
        if (c.editor.blockEdit()) return fail("The canvas cannot be changed now.");
        if (sheet && !sheetView(c, sheet)) return fail(`"${sheet}" is not a sheet on this canvas.`);
        const xs = line.map((p) => p[0]!), ys = line.map((p) => p[1]!), x = Math.min(...xs) - radius, y = Math.min(...ys) - radius, w = Math.max(...xs) + radius - x, height = Math.max(...ys) + radius - y;
        const t = lookedAt(c, { area: [x, y, w, height], ...(sheet ? { sheet } : {}), ...(Array.isArray(o["ids"]) ? { ids: o["ids"] } : {}) });
        if (typeof t === "string") return fail(t);
        const k = Math.min(2, 2000 / Math.max(w, height)), pw = Math.max(1, Math.round(w * k)), ph = Math.max(1, Math.round(height * k)), g = (await h.picture(t, pw, ph, "transparent")).getContext("2d")!, d = g.getImageData(0, 0, pw, ph);
        if (!smudged(d.data, pw, ph, line.map((p) => [(p[0]! - x) * k, (p[1]! - y) * k]), radius * k, (num(o, "strength") ?? 60) / 100, o["as"] === "soften")) return fail("Nothing is drawn under that line.");
        const out = document.createElement("canvas");
        out.width = pw, out.height = ph;
        out.getContext("2d")!.putImageData(d, 0, 0);
        const file = await fileOf(out, "smudge"), got = file ? await h.placePicture(file, { x, y, w, h: height }, sheet, { name: typeof o["name"] === "string" ? o["name"] : "Smudge" }) : { error: "The picture could not be made." };
        return "error" in got ? fail(got.error) : { ok: true, made: [got.id], note: "A picture of what the brush went over, on top; what is under it stays as it was." };
      },
    },
  ];
}
