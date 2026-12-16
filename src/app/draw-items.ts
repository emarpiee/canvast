/**
 * Drawing by numbers (ADR 0205): what a command makes or reads on a canvas without a pointer: pen strokes, paths, SVG, a path's nodes, an
 * item's place, the picture of a part of the canvas. Numbers are px of the view the functions are given; measured from a sheet's corner
 * they are the same functions run through that sheet's own view (`sheetView`, `ViewState.through`).
 */
import * as D from "../core/dyadic";
import { angleFromRadians, radiansFromAngle } from "../core/angle";
import { screenToWorld } from "../core/camera";
import type { FrameCamera } from "../core/frames";
import type { DocumentStore } from "../doc/document-store";
import { ancestorsOf, isContainer, withDescendants } from "../doc/containers";
import { localToWorld, normalizeUnit, placeNextTo, rotateAbout, worldBounds } from "../doc/edit-ops";
import type { CanvasObject, ObjectId, PathObject, TextObject } from "../doc/model";
import type { TracedColour } from "../assets/trace-colours";
import { groupObjects } from "../doc/groups";
import { fitPolyline } from "../doc/fit-curve";
import { editSubs, homeObject, newObjectId, pathSubs } from "../doc/model";
import type { Paint } from "../doc/paint";
import { type Cap, type Join, NODE, type SubPath, geometryBounds, mapSubs } from "../doc/path";
import { type DashChoice, lookFromChoices } from "../doc/stroke-look";
import { parsePathData } from "../doc/svg-path";
import { penObjects } from "../interaction/pen-strokes";
import type { PenKind, Taper } from "../interaction/pens";
import { insideBody } from "../render/hit-test";
import { newInk } from "../render/ink";
import { type ScreenBox, exactX, exactY, fromPx, projectionFor } from "../render/projection";
import { visibleObjects } from "../render/scene-view";
import { type FrameIndex, cameraIn } from "../scene/frame-index";
import { textOutline } from "../text/outline";
import { layoutOf } from "../text/layout";
import { fitWidth } from "../text/text-style";
import { type SvgText, parseSvg, svgPage } from "./svg-import";
import { type MotifIds, isTexture } from "../doc/texture";
import { motifsOf } from "./texture-host";
import { buildTarget, svgShapes } from "./actions";
import type { EditorState } from "./editor-state";
import type { ExportTarget } from "./export-render";
import type { ViewState } from "./view-state";

export interface Drawing {
  readonly doc: DocumentStore;
  readonly editor: EditorState;
  readonly view: ViewState;
  readonly index: FrameIndex;
}

/** A line as a command gives it: its points ([x, y] or [x, y, pressure 0 to 1]) in px. */
export interface PenLine {
  readonly points: ReadonlyArray<readonly number[]>;
  readonly pen: PenKind;
  readonly color?: string;
  readonly widthPx: number;
  /** 0: straight from point to point; 100: a curve through them. */
  readonly smooth: number;
  readonly taper?: Taper;
  readonly wobble?: number;
  readonly seed?: number;
  readonly flat?: true;
  readonly ramp?: readonly string[];
  readonly fade?: true;
}
/** The most points all the lines of one call are drawn with. */
const MAX_DRAWN_POINTS = 200_000;
const STEP_PX = 3;

/**
 * A line through `points` as a hand would draw it: a point every few px along curves that pass through every one given (`smooth` 1), or
 * straight between them (0). The curve leaves and reaches each point along the line between its neighbours, no farther than a third of the
 * way, so uneven points never make it loop.
 */
export function penLine(points: ReadonlyArray<readonly number[]>, smooth: number): { xy: number[]; pressure: number[] | null } {
  const xy = [points[0]![0]!, points[0]![1]!];
  const pressed = points.some((p) => p[2] !== undefined);
  const of = (i: number): number => points[i]![2] ?? 0.5;
  const pressure = [of(0)];
  const way = (i: number): [number, number] => {
    const a = points[Math.max(0, i - 1)]!, b = points[Math.min(points.length - 1, i + 1)]!;
    const x = b[0]! - a[0]!, y = b[1]! - a[1]!, l = Math.hypot(x, y) || 1;
    return [x / l, y / l];
  };
  for (let i = 1; i < points.length; i++) {
    const [ax, ay] = points[i - 1]! as [number, number], [bx, by] = points[i]! as [number, number];
    const len = Math.hypot(bx - ax, by - ay);
    if (!(len > 0)) continue;
    const [tx, ty] = way(i - 1), [ux, uy] = way(i), r = len / 3;
    // (handles between the straight line's thirds and the curve's, by `smooth`)
    const sx = (bx - ax) / len, sy = (by - ay) / len;
    const c1x = ax + r * (sx + (tx - sx) * smooth), c1y = ay + r * (sy + (ty - sy) * smooth);
    const c2x = bx - r * (sx + (ux - sx) * smooth), c2y = by - r * (sy + (uy - sy) * smooth);
    const n = Math.min(400, Math.max(1, Math.ceil(len / STEP_PX)));
    for (let k = 1; k <= n; k++) {
      const t = k / n, m = 1 - t, a = m * m * m, b = 3 * m * m * t, c = 3 * m * t * t, d = t * t * t;
      xy.push(a * ax + b * c1x + c * c2x + d * bx, a * ay + b * c1y + c * c2y + d * by);
      pressure.push(of(i - 1) * m + of(i) * t);
    }
  }
  return { xy, pressure: pressed ? pressure : null };
}

/** A line as SVG path data, as few curves as keep it, its numbers px of the view. */
export function lineData(l: PenLine): string {
  const { n } = fitPolyline(penLine(l.points, l.smooth / 100).xy, 0.4), r = (v: number): number => Math.round(v * 100) / 100;
  let d = `M${r(n[0]!)} ${r(n[1]!)}`;
  for (let i = NODE; i < n.length; i += NODE) d += `C${[n[i - 2]!, n[i - 1]!, n[i + 2]!, n[i + 3]!, n[i]!, n[i + 1]!].map(r).join(" ")}`;
  return d;
}

/** Px of the view as a stroke's own numbers: how long one is, and where a point is; null: too deep or far to say so. */
export function inStroke(c: Drawing, o: CanvasObject): { px: number; at(x: number, y: number): { x: number; y: number } } | null {
  const p = projectionIn(c, o);
  return p && p.ppu > 0 && Number.isFinite(p.ppu) ? { px: 1 / p.ppu, at: (x, y) => ({ x: D.toNumber(D.add(p.lx, fromPx(p, x - p.cx))), y: D.toNumber(D.add(p.ly, fromPx(p, y - p.cy))) }) } : null;
}

/** An item's own numbers as px of the view, and back; null: too deep or far to say so. */
export function inPx(c: Drawing, o: CanvasObject): { out(x: number, y: number): [number, number]; back(x: number, y: number): [number, number] } | null {
  const p = projectionIn(c, o), back = p && inStroke(c, o);
  return p && back ? { out: (x, y) => [exactX(p, x), exactY(p, y)], back: (x, y) => { const q = back.at(x, y); return [q.x, q.y]; } } : null;
}

/** The sheet under a point of the view (what is drawn there goes on it, as by hand). */
export function sheetUnder(c: Drawing, x: number, y: number): ObjectId | undefined {
  const list = visibleObjects(c.doc, c.index, c.editor, c.view.frameCamera, c.view.viewport);
  for (let i = list.length - 1; i >= 0; i--) {
    const po = list[i]!, o = po.obj;
    if (isContainer(o) && !o.hidden && !o.locked && (!po.clip || po.clip.every((k) => insideBody(k, x, y))) && insideBody(po, x, y)) return o.id;
  }
  return undefined;
}

/** The view a sheet's own numbers are read in: its corner at (0, 0), one px for each unit of its canvas (its px at 100%), and its size. */
/** In place of a sheet's id: the canvas itself, its px at 100% from a point of its own that never moves, whatever the view shows. */
export const CANVAS = "canvas";
/** The sheet a new item goes on: the one it is measured from, none on the canvas itself. */
const onto = (sheet: ObjectId | undefined, or: () => ObjectId | undefined): ObjectId | undefined => (sheet === CANVAS ? undefined : (sheet ?? or()));
export function sheetView(c: Drawing, id: ObjectId): { camera: FrameCamera; width: number; height: number } | null {
  if (id === CANVAS) {
    const { width, height } = c.view.viewport;
    return { camera: { f: c.doc.space.world, x: D.fromNumber(width / 2), y: D.fromNumber(height / 2), z: 0, pz: 0 }, width, height };
  }
  const o = c.doc.get(id);
  if (!isContainer(o)) return null;
  const b = geometryBounds(pathSubs(o)), at = localToWorld(o, b.minX, b.minY);
  const { width, height } = c.view.viewport;
  return {
    camera: { f: o.frame ?? c.doc.space.world, x: D.add(at.x, D.fromNumber(width / 2)), y: D.add(at.y, D.fromNumber(height / 2)), z: 0, pz: 0 },
    width: (b.maxX - b.minX) * 2 ** o.unit, height: (b.maxY - b.minY) * 2 ** o.unit,
  };
}

const named = <T extends CanvasObject>(o: T, own: { name?: string; opacity?: number }): T => ({ ...o, ...(own.name ? { name: own.name } : {}), ...(own.opacity !== undefined ? { opacity: own.opacity } : {}) });

/** `objs` in one new group of this name, around the groups they have. */
export const inGroup = (objs: readonly CanvasObject[], id: string, name: string | undefined): CanvasObject[] => groupObjects(objs, 0, id).map((o) => (name ? ({ ...o, groupNames: { ...o.groupNames, [id]: name } } as CanvasObject) : o));

/** Lines drawn with a pen, as strokes drawn by hand are, several in one group (`together`), all one undo step: what was made, or why not. */
export function drawStrokes(c: Drawing, lines: readonly PenLine[], sheet: ObjectId | undefined, own: { name?: string; opacity?: number }, together = true, near?: Near): { ids: string[]; group?: string } | string {
  const { doc, editor, view } = c, cam = view.camera, f = 2 ** cam.zf;
  if (editor.blockEdit()) return "The canvas cannot be changed now.";
  const place = beside(doc, near);
  if (typeof place === "string") return place;
  let z = doc.topZ(), points = 0;
  const all: CanvasObject[][] = [];
  for (const l of lines) {
    const { xy, pressure } = penLine(l.points, l.smooth / 100);
    if ((points += xy.length / 2) > MAX_DRAWN_POINTS) return "Too long to draw in one call: give fewer or shorter lines.";
    const [x0, y0] = [xy[0]!, xy[1]!];
    const made = penObjects(doc, [{
      frame: view.frame, anchor: screenToWorld(cam, view.viewport, { x: x0, y: y0 }), unit: -cam.zi,
      points: xy.map((v, i) => (v - (i % 2 ? y0 : x0)) / f), width: l.widthPx / f, color: l.color ?? newInk(editor.penColor), kind: l.pen, px: 1 / f,
      ...(pressure ? { pressure } : {}), ...(l.taper ? { taper: l.taper } : {}), ...(l.wobble ? { wobble: l.wobble } : {}), ...(l.seed !== undefined ? { seed: l.seed } : {}), ...(l.flat ? { flat: true as const } : {}), ...(l.ramp ? { ramp: l.ramp } : {}), ...(l.fade ? { fade: true as const } : {}),
    }], z, onto(sheet, () => (place.by ? place.by.parent : sheetUnder(c, x0, y0))));
    z += made.length;
    all.push(made.map((o) => {
      const gid = o.groups?.[0];
      const { name, ...rest } = lines.length > 1 && together ? { ...own, name: undefined } : own; // (the name is the whole group's)
      if (lines.length > 1 && together) return named(o, rest);
      // (a pencil's passes are one thing: its name is their group's)
      return gid && name ? ({ ...named(o, rest), groupNames: { ...o.groupNames, [gid]: name } } as CanvasObject) : named(o, own);
    }));
  }
  const gid = lines.length > 1 && together ? newObjectId() : undefined;
  const made = gid ? inGroup(all.flat(), gid, own.name) : all.flat();
  doc.commit(doc.transaction(lines.length === 1 ? "Draw stroke" : `Draw ${lines.length} strokes`, place.put(made)));
  editor.changed();
  const group = gid ?? (lines.length === 1 ? made[0]?.groups?.[0] : undefined);
  return { ids: made.map((o) => o.id), ...(group ? { group } : {}) };
}

/** Just over, or just under, this item or group. */
export interface Near { id: string; over: boolean; /** Shown only inside this shape, which stays as it is. */ clipTo?: string }
/** Where `near` is among the items: the one to go beside, or why it cannot be. Nothing asked: on top. */
function beside(doc: DocumentStore, near: Near | undefined): { by?: CanvasObject; put(made: CanvasObject[]): CanvasObject[] } | string {
  if (!near) return { put: (made) => made };
  if (near.clipTo !== undefined) return insideOf(doc, near.clipTo, near.id ? { id: near.id, over: near.over } : undefined);
  const all = doc.ordered(), of = all.filter((o) => o.id === near.id || o.groups?.includes(near.id)), by = near.over ? of.at(-1) : of[0];
  return by ? { by, put: (made) => placeNextTo(all, made, by, near.over) } : `No item or group "${near.id}" on this canvas to put it ${near.over ? "above" : "below"}.`;
}

/**
 * What is made, shown only inside a shape: on a clipping mask of the shape's outline just over it, made once for it and used again, which is
 * attached to it, so it goes where the shape goes.
 */
function insideOf(doc: DocumentStore, id: string, near: Near | undefined): ReturnType<typeof beside> {
  const shape = doc.get(id);
  if (shape?.kind !== "path" || !pathSubs(shape).some((s) => s.closed)) return `clipTo is the id of a closed shape: "${id}" is ${shape ? "none" : "not on this canvas"}.`;
  const subs = pathSubs(shape), had = [...doc.all()].find((o): o is PathObject => isContainer(o) && !!o.container.clip && o.attachmentTargetId === id && !!o.container.mask && JSON.stringify([o.sub, o.unit]) === JSON.stringify([subs, shape.unit]));
  const all = doc.ordered(), on = had && all.filter((o) => o.parent === had.id).at(-1), order = beside(doc, near);
  if (typeof order === "string") return order;
  const { rot: _r, base: _b, radius: _ra, shape: _s, params: _p, initial: _i, adjust: _a, blend: _bl, dash: _d, arrowStart: _as, arrowEnd: _ae, gen: _g, result: _re, regions: _rg, net: _n, styles: _st, profile: _pr, backdrop: _bd, mask: _m, isMask: _im, locked: _l, tags: _t, ...bare } = shape as PathObject & { tags?: unknown };
  const holder: PathObject = had ?? { ...bare, id: newObjectId(), sub: subs, fill: null, stroke: null, opacity: 1, attachmentTargetId: id, container: { clip: true, mask: true, was: { fill: null, stroke: null } }, name: `Inside ${shape.name ?? "shape"}`.slice(0, 200) };
  return {
    by: shape,
    put: (made) => {
      const ids = new Set(made.map((o) => o.id)), inside = made.map((o) => (o.parent === undefined || !ids.has(o.parent) ? { ...o, parent: holder.id } : o));
      if (had) return near ? order.put(inside) : placeNextTo(all, inside, on ?? had, true);
      return placeNextTo(all, [{ ...holder, z: Math.min(...made.map((o) => o.z)) - 1 }, ...inside], shape, true);
    },
  };
}

/** Things that are on the canvas already, put over, under or inside another; why not, or null. */
export function putBeside(c: Drawing, ids: readonly ObjectId[], near: Near): string | null {
  const objs = ids.map((id) => c.doc.get(id)).filter((o): o is CanvasObject => !!o), place = beside(c.doc, near);
  if (typeof place === "string") return place;
  const parent = place.by?.parent, moved = objs.map((o) => { if (o.parent !== undefined && ids.includes(o.parent)) return o; const { parent: _p, ...rest } = o; return (parent !== undefined ? { ...rest, parent } : rest) as CanvasObject; });
  c.doc.commit(c.doc.transaction("Put beside", place.put(moved)));
  return null;
}

export interface PathLook { fill?: Paint | null; stroke?: Paint | null; widthPx?: number; cap?: Cap | "round"; join?: Join | "round"; dash?: DashChoice; name?: string; opacity?: number; /** The saved styles its fill and outline follow. */ styles?: Record<string, string> }

/** A path of SVG path data, its (0, 0) at (x, y): its id, or why not. */
export function drawPath(c: Drawing, d: string, x: number, y: number, look: PathLook, sheet: ObjectId | undefined, near?: Near): string | { error: string } {
  const { doc, editor, view } = c, cam = view.camera, f = 2 ** cam.zf;
  if (editor.blockEdit()) return { error: "The canvas cannot be changed now." };
  const subs = parsePathData(d).filter((s) => s.n.length >= 2 * NODE);
  if (!subs.length) return { error: 'd has no line in it: give SVG path data, such as "M0 0 C10 20 30 20 40 0 Z".' };
  const b = geometryBounds(subs), at = { x: x + b.minX, y: y + b.minY };
  const fill = look.fill ?? null;
  const stroke = look.stroke === undefined ? (fill === null ? newInk("#1f2329") : null) : look.stroke;
  if (fill === null && stroke === null) return { error: "Give it a fill or a stroke: with neither, it could not be seen." };
  const place = beside(doc, near);
  if (typeof place === "string") return { error: place };
  const parent = onto(sheet, () => (place.by ? place.by.parent : sheetUnder(c, at.x, at.y)));
  const obj: PathObject = {
    id: newObjectId(), kind: "path", ...(view.frame === doc.space.world ? {} : { frame: view.frame }), anchor: screenToWorld(cam, view.viewport, at), unit: -cam.zi,
    z: doc.topZ() + 1, opacity: look.opacity ?? 1, attachmentTargetId: null, sub: mapSubs(subs, (px, py) => [(px - b.minX) / f, (py - b.minY) / f]), fill, stroke, width: (look.widthPx ?? 2) / f,
    ...lookFromChoices(look.join ?? "round", look.cap ?? "round", null, undefined, look.dash),
    ...(look.name ? { name: look.name } : {}), ...(look.styles ? { styles: look.styles } : {}), ...(parent !== undefined ? { parent } : {}),
  };
  const made = homeObject(normalizeUnit(obj), doc.space);
  doc.commit(doc.transaction("Draw path", place.put([made])));
  editor.selectMade([made.id]);
  editor.changed();
  return made.id;
}

/** The shapes of SVG text with its corner at (x, y), fitted in `w` × `h` when given: their ids, or why not. */
export interface SvgPart { name: string; id: string; items: number; /** It cuts what is on it, and is not seen itself. */ clip?: true }
/** The most named parts of an SVG its answer lists. */
const PARTS_TOLD = 60;
export function drawSvg(c: Drawing, text: string, at: { x: number; y: number; w?: number; h?: number; content?: boolean; left?: string[]; /** Its texts, and the library font of each family that has one. */ texts?: readonly SvgText[]; fonts?: ReadonlyMap<string, string> }, sheet: ObjectId | undefined, name?: string, near?: Near): { ids: string[]; group?: string; parts: SvgPart[] } | { error: string } {
  const { doc, editor, view } = c;
  if (editor.blockEdit()) return { error: "The canvas cannot be changed now." };
  const shapes = svgShapes(doc, editor, view, text, undefined, at) ?? [], words = svgWords(c, text, at, shapes);
  const gid0 = shapes[0]?.groups?.[0], objs: CanvasObject[] = gid0 ? [...shapes, ...words.map((w) => ({ ...w, groups: [gid0] }))] : shapes.length + words.length > 1 ? inGroup([...shapes, ...words], newObjectId(), name) : [...shapes, ...words];
  if (!objs.length) return { error: "That is not an SVG drawing with shapes in it." };
  const place = beside(doc, near);
  if (typeof place === "string") return { error: place };
  const parent = onto(sheet, () => (place.by ? place.by.parent : sheetUnder(c, at.x, at.y)));
  const gid = objs[0]!.groups?.[0];
  const put = objs.map((o) => ({ ...o, ...(parent !== undefined && o.parent === undefined ? { parent } : {}), ...(name ? (gid ? { groupNames: { ...o.groupNames, [gid]: name } } : { name }) : {}) }) as CanvasObject);
  doc.commit(doc.transaction("Insert SVG", place.put(put)));
  editor.selectMade(put.map((o) => o.id));
  editor.changed();
  // (its named parts: a named group of shapes by the group's id, one shape alone by its own)
  const parts = new Map<string, SvgPart>();
  for (const o of put) {
    const inner = (o.groups ?? []).filter((g) => g !== gid && o.groupNames?.[g]);
    for (const g of inner) (parts.get(g) ?? parts.set(g, { name: o.groupNames![g]!, id: g, items: 0 }).get(g)!).items++;
    if (!inner.length && gid && o.name) parts.set(o.id, { name: o.name, id: o.id, items: 1, ...(isContainer(o) && o.container.clip ? { clip: true } : {}) });
  }
  return { ids: put.map((o) => o.id), ...(gid ? { group: gid } : {}), parts: [...parts.values()].slice(0, PARTS_TOLD) };
}

/** The texts of an SVG as texts: each line with its baseline, size, colour and turn where the SVG has them, over its shapes. */
function svgWords(c: Drawing, svg: string, at: { x: number; y: number; w?: number; h?: number; content?: boolean; texts?: readonly SvgText[]; fonts?: ReadonlyMap<string, string> }, shapes: readonly CanvasObject[]): CanvasObject[] {
  if (!at.texts?.length) return [];
  const { doc, view } = c, cam = view.camera, f = 2 ** cam.zf, read = parseSvg(svg), page = svgPage(svg);
  const drawn = read && geometryBounds(read.shapes.flatMap((s) => s.sub)), box = at.content && drawn && shapes.length ? { x: drawn.minX, y: drawn.minY, w: Math.max(drawn.maxX - drawn.minX, 1e-9), h: Math.max(drawn.maxY - drawn.minY, 1e-9) } : (page ?? read?.box ?? { x: 0, y: 0, w: 100, h: 100 });
  const fit = Math.min(at.w !== undefined ? at.w / box.w : Infinity, at.h !== undefined ? at.h / box.h : Infinity), k = Number.isFinite(fit) ? fit : 1, z0 = Math.max(doc.topZ(), ...shapes.map((s) => s.z));
  return at.texts.map((t, i): CanvasObject => {
    const x = at.x + (t.x - box.x) * k, y = at.y + (t.y - box.y) * k, size = (t.size * k) / f, safe = t.words.replace(/([\\*_`#[\]<>~=|])/g, "\\$1"), md = t.bold && t.italic ? `***${safe}***` : t.bold ? `**${safe}**` : t.italic ? `*${safe}*` : safe, font = at.fonts?.get(t.family);
    const o = fitWidth({ id: newObjectId(), kind: "text", ...(view.frame === doc.space.world ? {} : { frame: view.frame }), anchor: screenToWorld(cam, view.viewport, { x, y }), unit: -cam.zi, z: z0 + i + 1, opacity: t.opacity, attachmentTargetId: null, md, w: size, size, color: t.colour, autoWidth: true, ...(font ? { assetId: font } : {}), ...(t.name ? { name: t.name } : {}) } as TextObject);
    // (its box starts above its baseline, and before the place its words are centred on or end at)
    const up = (layoutOf(o).lines[0]?.baseline ?? 1) * o.size * f, back = t.anchor === "start" ? 0 : (o.w * f) / (t.anchor === "middle" ? 2 : 1);
    const laid = { ...o, anchor: screenToWorld(cam, view.viewport, { x: x - back, y: y - up }) };
    return homeObject(normalizeUnit(Math.abs(t.turn) > 1e-4 ? rotateAbout(laid, screenToWorld(cam, view.viewport, { x, y }), angleFromRadians(t.turn)) : laid), doc.space);
  });
}

const projectionIn = (c: Drawing, o: CanvasObject) => {
  const cam = cameraIn(c.view.frameCamera, o.frame ?? c.doc.space.world);
  return cam && projectionFor(cam, c.view.viewport, o.anchor, o.unit);
};

/** Where an item is, in px of the view, on the screen or not (null: so deep or so far that px cannot say it). */
export function boxIn(c: Drawing, o: CanvasObject, b: { minX: number; minY: number; maxX: number; maxY: number } | null = null): ScreenBox | null {
  const cam = cameraIn(c.view.frameCamera, o.frame ?? c.doc.space.world);
  if (!cam) return null;
  const w = b ? { min: localToWorld(o, b.minX, b.minY), max: localToWorld(o, b.maxX, b.maxY) } : worldBounds(o);
  const p = projectionFor(cam, c.view.viewport, w.min, 0);
  const minX = exactX(p, 0), minY = exactY(p, 0);
  const out = { minX, minY, maxX: exactX(p, D.sub(w.max.x, w.min.x)), maxY: exactY(p, D.sub(w.max.y, w.min.y)) };
  return Object.values(out).every((v) => Number.isFinite(v) && Math.abs(v) < 1e12) ? out : null;
}

/** A path's nodes in px of the view: for each of its parts, whether it is closed and its nodes (x, y, the handle in, the handle out). */
export function nodesOf(c: Drawing, o: PathObject): Array<{ closed: boolean; nodes: number[][] }> | null {
  const p = projectionIn(c, o);
  if (!p) return null;
  const r = (v: number): number => Math.round(v * 100) / 100;
  return editSubs(o).map((s) => ({
    closed: s.closed,
    nodes: Array.from({ length: s.n.length / NODE }, (_, i) => Array.from(s.n.slice(i * NODE, (i + 1) * NODE), (v, j) => r(j % 2 ? exactY(p, v) : exactX(p, v)))),
  }));
}
/** Nodes in px of the view as the path's own parts, or why not. A node of two numbers is a corner. */
export function subsFrom(c: Drawing, o: PathObject, parts: unknown): SubPath[] | string {
  const p = projectionIn(c, o);
  if (!p) return "It is too far from the view to set by px.";
  if (!Array.isArray(parts) || !parts.length) return 'nodes is a list of parts: [{ "closed": true, "nodes": [[x, y], …] }].';
  const out: SubPath[] = [];
  for (const part of parts as Array<{ closed?: unknown; nodes?: unknown } | null>) {
    const nodes = part?.nodes;
    if (!Array.isArray(nodes) || nodes.length < 2 || nodes.length > 20_000) return "Each part needs two nodes or more.";
    const n: number[] = [];
    for (const k of nodes as unknown[]) {
      if (!Array.isArray(k) || (k.length !== 2 && k.length !== NODE) || !k.every((v) => typeof v === "number" && Number.isFinite(v))) return "A node is [x, y], or [x, y, inX, inY, outX, outY].";
      const six = (k.length === 2 ? [...k, ...k, ...k] : k) as number[];
      n.push(...six.map((v, j) => D.toNumber(D.add(j % 2 ? p.ly : p.lx, fromPx(p, v - (j % 2 ? p.cy : p.cx))))));
    }
    out.push({ n, closed: part!.closed === true });
  }
  return out;
}

const round = (v: number): number => Math.round(v * 10) / 10;
export const boxRow = (b: ScreenBox | null): { x: number; y: number; w: number; h: number } | null => b && { x: round(b.minX), y: round(b.minY), w: round(b.maxX - b.minX), h: round(b.maxY - b.minY) };

/** What an item is and how it looks, in full (`read.item`): its sizes in the px of the sheet it is on, as its box there, else of the view. */
export function detailsOf(c: Drawing, o: CanvasObject, items = false): Record<string, unknown> {
  const parent = o.parent !== undefined ? c.doc.get(o.parent) : undefined;
  const inside = isContainer(parent) ? sheetView(c, parent.id) : null;
  const box = boxRow(boxIn(c, o));
  const onCanvas = { boxOnCanvas: c.view.through(sheetView(c, CANVAS)!.camera, () => boxRow(boxIn(c, o))) };
  return inside ? { box, ...onCanvas, sheet: parent!.id, ...c.view.through(inside.camera, () => ({ boxOnSheet: boxRow(boxIn(c, o)), ...looksOf(c, o, items) })) } : { box, ...onCanvas, ...looksOf(c, o, items) };
}
function looksOf(c: Drawing, o: CanvasObject, items: boolean): Record<string, unknown> {
  const on = isContainer(o) ? c.doc.ordered().filter((x) => x.parent === o.id) : [], within = on.length ? withDescendants(c.doc.all(), [o.id]).length - 1 : 0;
  const { doc } = c;
  const cam = cameraIn(c.view.frameCamera, o.frame ?? doc.space.world);
  const px = cam ? 2 ** (o.unit + cam.zi + cam.zf) : null;
  const beside = doc.ordered().filter((x) => x.parent === o.parent);
  const ink = (): ScreenBox | null => {
    const { sub } = textOutline(o as TextObject);
    return sub.length ? boxIn(c, o, geometryBounds(sub)) : null;
  };
  const own = isContainer(o) ? sheetView(c, o.id) : null;
  return {
    ...(own ? { size: { w: round(own.width), h: round(own.height) }, clip: (o as PathObject).container!.clip, itemCount: within, ...(within > on.length ? { directly: on.length } : {}), ...(items || on.length <= 20 ? { items: on.map((x) => x.id) } : {}) } : {}),
    ...(o.groups?.length ? { groups: o.groups.map((g) => ({ id: g, name: o.groupNames?.[g] ?? "Group" })) } : {}),
    order: beside.findIndex((x) => x.id === o.id), of: beside.length,
    rotation: round((radiansFromAngle(o.rot ?? 0) * 180) / Math.PI), opacity: o.opacity,
    ...(o.blend ? { blend: o.blend } : {}), ...(o.adjust ? { adjust: o.adjust } : {}),
    clippedBy: ancestorsOf((id) => doc.get(id), o).filter((a) => a.container.clip).map((a) => a.id),
    ...(o.kind === "path" ? { fill: fillTold(doc, o.fill), stroke: fillTold(doc, o.stroke), lineWidth: o.stroke === null || px === null ? null : round(o.width * px), cap: o.cap ?? "round", join: o.join ?? "round", closed: o.sub.every((s) => s.closed), nodes: o.sub.reduce((n, s) => n + s.n.length / NODE, 0) } : {}),
    ...(o.kind === "stroke" ? { pen: { kind: o.pen?.kind ?? "fine", pressure: !!o.pen?.p, taper: o.pen?.taper ?? "none", wobble: o.pen?.wobble ?? 0, ...(o.pen?.seed !== undefined ? { seed: o.pen.seed } : {}), ...(o.pen?.ramp ? { colors: o.pen.ramp } : {}), ...(o.pen?.fade ? { fade: true } : {}) }, stroke: o.color, lineWidth: px === null ? null : round(o.width * px), points: o.points.length / 2 } : {}),
    ...(o.kind === "text" ? { text: o.md, letters: boxRow(ink()), size: px === null ? null : round(o.size * px), color: fillTold(doc, o.gradient ?? null) ?? o.color, font: o.assetId ?? null, align: o.align ?? "left", lineHeight: o.lineHeight ?? 1.3, tracking: o.tracking ?? 0, autoWidth: !!o.autoWidth } : {}),
  };
}

/** A paint as an agent reads it: the items of an objects fill by their groups and sheets, as it was asked for, not one by one. */
export function fillTold(doc: DocumentStore, fill: PathObject["fill"]): PathObject["fill"] {
  if (!isTexture(fill)) return fill;
  const told = <T extends MotifIds>({ motifs, ...of }: T): Omit<T, "motifs"> => ({ ...of, ids: motifsOf(doc, { ids: of.ids, ...(motifs ? { motifs } : {}) }).flatMap((m) => {
    if (m.length === 1) return m;
    const objs = m.map((id) => doc.get(id)), top = objs.find((o) => isContainer(o) && (o.parent === undefined || !m.includes(o.parent)));
    // (the outermost group that holds these and nothing else: the one they were asked for with may be inside another)
    const all = new Set(m), mine = new Set(objs[0]?.groups?.filter((id) => objs.every((o) => o?.groups?.includes(id))));
    if (mine.size) for (const o of doc.all()) if (!all.has(o.id)) for (const id of o.groups ?? []) mine.delete(id);
    if (mine.size) return [[...mine][0]!];
    return top && objs.every((o) => o === top || o?.parent !== undefined) ? [top.id] : m;
  }) });
  return { ...fill, ...(fill.src.kind === "objects" ? { src: told(fill.src) } : {}), ...(fill.filler ? { filler: told(fill.filler) } : {}) };
}

/** The part of the canvas a picture is taken of: these items (one sheet: its own box), or the view; null when there is nothing. */
export function pictureTarget(c: Drawing, ids: readonly ObjectId[] | null): ExportTarget | null {
  const { doc, view } = c;
  if (ids) {
    const objs = ids.map((id) => doc.get(id)).filter((o): o is CanvasObject => !!o && !o.hidden);
    const sheet = objs.length === 1 && isContainer(objs[0]) && !objs[0].rot ? objs[0] : null;
    return objs.length ? buildTarget(doc, objs, sheet) : null;
  }
  const { width, height } = view.viewport;
  return {
    kind: "selection", name: "View", frame: view.frame, min: screenToWorld(view.camera, view.viewport, { x: 0, y: 0 }), max: screenToWorld(view.camera, view.viewport, { x: width, y: height }),
    ids: new Set(visibleObjects(doc, c.index, c.editor, view.frameCamera, view.viewport).map((po) => po.obj.id)), ratio: width / height, vectors: null, original: null,
  };
}

/** Every group on the canvas, outermost first: its id, name, how many items, the sheet it is on, the group it is in, and its box. */
export function groupsOn(c: Drawing): Array<Record<string, unknown>> {
  const all = new Map<string, { name: string; inside?: string; items: CanvasObject[] }>();
  for (const o of c.doc.ordered()) (o.groups ?? []).forEach((g, i) => {
    const had = all.get(g) ?? { name: o.groupNames?.[g] ?? "Group", ...(i ? { inside: o.groups![i - 1]! } : {}), items: [] };
    had.items.push(o);
    all.set(g, had);
  });
  return [...all].map(([id, g]) => {
    const sheets = new Set(g.items.map((o) => o.parent)), sheet = sheets.size === 1 ? c.doc.get([...sheets][0] ?? "") : undefined;
    const box = (): { x: number; y: number; w: number; h: number } | null => {
      const bs = g.items.map((o) => boxIn(c, o)).filter((b): b is ScreenBox => !!b);
      return bs.length ? boxRow({ minX: Math.min(...bs.map((b) => b.minX)), minY: Math.min(...bs.map((b) => b.minY)), maxX: Math.max(...bs.map((b) => b.maxX)), maxY: Math.max(...bs.map((b) => b.maxY)) }) : null;
    };
    const inside = isContainer(sheet) ? sheetView(c, sheet.id) : null;
    return { id, name: g.name, items: g.items.length, ...(g.inside ? { inside: g.inside } : {}), ...(inside ? { sheet: sheet!.id, boxOnSheet: c.view.through(inside.camera, box) } : {}), box: box() };
  });
}

/** A picture's traced colours as shapes over it, `w` × `h` px of the trace on its box, in one group: the group and its shapes. */
export function placeTrace(c: Drawing, o: CanvasObject, colours: readonly TracedColour[], w: number, h: number, name: string, /** The part of it that was read (default: all of it), and how wide the lines are in its px (lines, not filled shapes). */ how: { at?: Pick<ExportTarget, "min" | "max">; line?: number } = {}): { ids: string[]; group: string | null } {
  const { doc, editor } = c, b = how.at ?? worldBounds(o), gid = newObjectId();
  const size = (a: D.Dyadic, z: D.Dyadic): number => D.toNumber(D.shift(D.sub(z, a), -o.unit));
  const kx = size(b.min.x, b.max.x) / w, ky = size(b.min.y, b.max.y) / h;
  const above = doc.ordered().find((x) => x.z > o.z)?.z ?? o.z + 1;
  const list = colours.map((t, i): CanvasObject => homeObject(normalizeUnit({
    id: newObjectId(), kind: "path", ...(o.frame ? { frame: o.frame } : {}), anchor: b.min, unit: o.unit, z: o.z + ((above - o.z) * (i + 1)) / (colours.length + 1), opacity: 1, attachmentTargetId: null,
    sub: mapSubs(t.sub, (x, y) => [x * kx, y * ky]), fill: how.line ? null : t.colour, stroke: how.line ? t.colour : null, width: Math.max(kx * (how.line ?? 1), Number.MIN_VALUE), ...(o.parent !== undefined ? { parent: o.parent } : {}),
  } as PathObject), doc.space));
  const made = list.length > 1 ? inGroup(list, gid, name) : list.map((x) => ({ ...x, name }));
  doc.commit(doc.transaction("Trace a picture", made));
  editor.selectMade(made.map((x) => x.id));
  editor.changed();
  return { ids: made.map((x) => x.id), group: list.length > 1 ? gid : null };
}

/** The nearest place beside a box, on a side of it, where `w` by `h` lies over none of `there`, `gap` away from each on its way out. */
export function freeBeside(by: ScreenBox, there: readonly ScreenBox[], side: "right" | "left" | "below" | "above", gap: number, w: number, h: number): { x: number; y: number } {
  const across = side === "right" || side === "left", back = side === "left" || side === "above";
  let at = across ? (back ? by.minX - gap - w : by.maxX + gap) : back ? by.minY - gap - h : by.maxY + gap;
  const start = across ? by.minY : by.minX, long = across ? w : h, wide = across ? h : w;
  // (those in the way, nearest first: what was passed is never met again)
  const lane = there.map((b) => (across ? { a: b.minX, z: b.maxX, p: b.minY, q: b.maxY } : { a: b.minY, z: b.maxY, p: b.minX, q: b.maxX })).filter((b) => b.p < start + wide && b.q > start).sort((m, n) => (back ? n.z - m.z : m.a - n.a));
  for (const b of lane) if (b.a < at + long + (back ? 0 : gap) && b.z > at - (back ? gap : 0)) at = back ? b.a - gap - long : b.z + gap;
  return across ? { x: at, y: start } : { x: start, y: at };
}
