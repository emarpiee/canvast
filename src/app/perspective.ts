import { screenToWorld } from "../core/camera";
import { radiansFromAngle } from "../core/angle";
import type { DocumentStore } from "../doc/document-store";
import { type CanvasObject, type ObjectId, type PathObject, pathSubs } from "../doc/model";
import { NODE } from "../doc/path";
import { guidePoints, isView, type Pt, type Quad, quadOf, VANISHING_GUIDES } from "../doc/vanish";
import { type Box, finer, perspectiveOf, planeCorners } from "../doc/warp";
import { quadIn } from "../render/perspective-overlay";
import { type Drawing, inPx, pictureTarget } from "./draw-items";
import type { EditorState, PerspectiveWork } from "./editor-state";
import { bentPicture, mapped, type Parts, partsOf } from "./reshape";

/**
 * Perspective by hand (the Reshape tool): the four corners of the selection are dragged, shown as it goes, and the whole is one change once it is
 * applied. Until then nothing is stored: the items are drawn from what they were at every step, so trying corners costs no nodes and no sharpness.
 */
export type Near = "left" | "right" | "top" | "bottom";
/** How finely a curve is cut before it goes into perspective, where it is no longer the same kind of curve. */
export const FINE = 4;
/** The longer side of a picture's preview (px), and how many pieces it is bent in each way. */
const PREVIEW_PX = 900, PREVIEW_CELLS = 12;

type Render = (t: NonNullable<ReturnType<typeof pictureTarget>>, w: number, h: number) => Promise<HTMLCanvasElement>;
export const keyOf = (editor: EditorState): string => [...editor.selection].sort().join(",");

/** A wall, a floor or a ceiling to begin with: its vanishing point twice its own size past the far side. */
const planeOf = (b: Box, near: Near): Quad => {
  const w = b.maxX - b.minX, h = b.maxY - b.minY, cx = (b.minX + b.maxX) / 2, cy = (b.minY + b.maxY) / 2;
  const to: Pt = near === "left" ? [b.maxX + w * 2, cy] : near === "right" ? [b.minX - w * 2, cy] : near === "bottom" ? [cx, b.minY - h * 2] : [cx, b.maxY + h * 2];
  return planeCorners(b, to, near, 0.7) as unknown as Quad;
};

/** Take the selection in hand, as it is or as a wall, a floor or a ceiling; what is wrong, when it cannot be. `render`: how its pictures look, for the preview. */
export function startPerspective(c: Drawing, near?: Near, render?: Render): string | null {
  const { editor, view } = c, ids = [...editor.selection], p = ids.length ? partsOf(c, ids) : "Select what to put in perspective.";
  if (typeof p === "string") return p;
  if (!(p.all.maxX > p.all.minX && p.all.maxY > p.all.minY)) return "A straight line has no corners to drag.";
  const work: PerspectiveWork = { ids, key: keyOf(editor), revision: c.doc.revision, back: () => void stepBack(c), frame: view.frame, corners: [], past: [], shots: new Map(), bent: [] };
  editor.perspective = work;
  if (near) work.past.push(world(c, quadOf(p.all)));
  put(c, near ? planeOf(p.all, near) : quadOf(p.all), p);
  if (render) for (const { x, box } of p.pictures) {
    const t = pictureTarget(c, [x.id]), w = box.maxX - box.minX, h = box.maxY - box.minY, k = PREVIEW_PX / Math.max(w, h);
    if (t) void render(t, Math.max(1, Math.round(w * k)), Math.max(1, Math.round(h * k))).then((shot) => { if (editor.perspective === work) work.shots.set(x.id, shot), show(c), editor.changed(); }, () => undefined); // (no preview of it: its outline shows where it goes)
  }
  return null;
}

const world = (c: Drawing, q: Quad): PerspectiveWork["corners"] => q.map(([x, y]) => screenToWorld(c.view.camera, c.view.viewport, { x, y }));
export const quadNow = (c: Drawing): Quad | null => (c.editor.perspective ? quadIn(c.editor.perspective, c.view.frameCamera, c.view.viewport) : null);

const put = (c: Drawing, q: Quad, parts?: Parts): void => {
  const w = c.editor.perspective!;
  w.frame = c.view.frame;
  w.corners = world(c, q);
  show(c, parts);
};
/** Put the corners at `q` (a drag's step), unless that is no view of a flat thing. */
export function setQuad(c: Drawing, q: Quad, parts: Parts): void {
  if (c.editor.perspective && isView(q)) put(c, q, parts);
}
/** A drag begins: where the corners are can be gone back to. */
export function markStep(c: Drawing): void { const w = c.editor.perspective; if (w) w.past.push(w.corners), (w.frame = c.view.frame); }
/** Back to before the last drag; false: there was none. */
export function stepBack(c: Drawing): boolean {
  const w = c.editor.perspective, was = w?.past.pop();
  if (!w || !was) return false;
  w.corners = was;
  show(c);
  c.editor.changed();
  return true;
}

/** Show the items as they are in hand: shapes as a preview, pictures bent from a small copy of themselves. */
export function show(c: Drawing, given?: Parts): void {
  const { editor, view } = c, w = editor.perspective, q = quadNow(c);
  if (!w || !q) return;
  w.bent = [];
  if (!w.past.length) { if (editor.preview.kind === "replace") editor.preview = { kind: "none" }; return; }
  const parts = given ?? partsOf(c, w.ids), to = typeof parts === "string" ? null : perspectiveOf(parts.all, q);
  if (!to || typeof parts === "string") return;
  const objs: CanvasObject[] = mapped(c, parts, to, (s) => finer(s, FINE));
  for (const { x, box } of parts.pictures) {
    const from = w.shots.get(x.id), bent = from && bentPicture(from, box, to, PREVIEW_CELLS);
    if (!bent) continue;
    const at = bent.at, p = (px: number, py: number) => screenToWorld(view.camera, view.viewport, { x: px, y: py });
    w.bent.push({ picture: bent.picture, min: p(at.x, at.y), max: p(at.x + at.w, at.y + at.h) });
    objs.push({ ...x, opacity: 0 });
  }
  if (objs.length) editor.preview = { kind: "replace", ids: objs.map((o) => o.id), objs: new Map(objs.map((o) => [o.id, o])) };
}

/**
 * Let go of it: applied as one undo step (`put` stores shapes; `bend` makes new pictures, which takes a moment, from corners in px of the view), or left as it was.
 */
export function endPerspective(c: Drawing, apply: boolean, put: (title: string, objs: CanvasObject[]) => void, bend: (ids: readonly ObjectId[], corners: Quad) => void): void {
  const { editor } = c, w = editor.perspective, q = quadNow(c);
  editor.perspective = null;
  if (!w) return;
  if (editor.preview.kind === "replace") editor.preview = { kind: "none" };
  const parts = apply && w.past.length && q ? partsOf(c, w.ids) : null, to = parts && typeof parts !== "string" ? perspectiveOf(parts.all, q!) : null;
  if (to && parts && typeof parts !== "string") {
    if (parts.pictures.length) bend(w.ids, q!);
    else put("Perspective", mapped(c, parts, to, (s) => finer(s, FINE)));
  }
  editor.changed();
}

const guidesOf = new WeakMap<DocumentStore, { revision: number; list: Array<{ first: CanvasObject; lines: PathObject[] }> }>();
/** The vanishing points of the guides shown on the canvas (those the Pattern panel made: Perspective, Ground Plane), in px of the view or sheet in use, each guide's by its group. */
export function vanishingPoints(c: Drawing): Array<{ guide: ObjectId; kind: string; points: Pt[] }> {
  const { doc } = c;
  let had = guidesOf.get(doc);
  if (!had || had.revision !== doc.revision) {
    const firsts = [...doc.all()].filter((o) => o.gen && VANISHING_GUIDES.has(o.gen.id) && !o.hidden);
    had = { revision: doc.revision, list: firsts.map((first) => ({ first, lines: [...doc.all()].filter((o): o is PathObject => o.kind === "path" && !o.hidden && !!o.groups?.includes(first.gen!.gid)) })) };
    guidesOf.set(doc, had);
  }
  return had.list.flatMap(({ first, lines }) => {
    const ends = lines.flatMap((o) => { const px = inPx(c, o); return px ? pathSubs(o).flatMap((s) => Array.from({ length: s.n.length / NODE }, (_, i) => px.out(s.n[i * NODE]!, s.n[i * NODE + 1]!))) : []; });
    const points = guidePoints(first.gen!.id, first.gen!.v, ends, radiansFromAngle(first.rot ?? 0));
    return points.length ? [{ guide: first.id, kind: first.gen!.id, points }] : [];
  });
}
