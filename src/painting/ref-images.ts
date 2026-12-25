/**
 * Reference images, as the original's: pictures over the painting, not part of it, each a rectangle of its own size placed by its own
 * transform, with an opacity and a saturation; picked, moved, sized, turned and slanted with the Reference Images tool, whose handles
 * and strategies follow the original's shape selection tool.
 */
import { apply, invert, type Matrix } from "./transform";

export type Pt = [number, number];
export type M = [number, number, number, number, number, number];

/** One reference image: its picture (by key), the library item it links to when not embedded, its size and transform. */
export interface RefImage {
  id: string;
  /** Its picture: kept with the painting under this key. */
  key: string;
  /** The library item it came from (null: none, so it can only be embedded). */
  file: string | null;
  /** Saved as a link to that item rather than with its pixels (Save Location: Link to Image). */
  link: boolean;
  w: number;
  h: number;
  m: M;
  opacity: number;
  saturation: number;
  keepAspect: boolean;
}

export const IDENTITY: M = [1, 0, 0, 1, 0, 0];
/** a after b: b is applied first. */
export const mul = (a: Matrix, b: Matrix): M => [
  a[0] * b[0] + a[2] * b[1],
  a[1] * b[0] + a[3] * b[1],
  a[0] * b[2] + a[2] * b[3],
  a[1] * b[2] + a[3] * b[3],
  a[0] * b[4] + a[2] * b[5] + a[4],
  a[1] * b[4] + a[3] * b[5] + a[5],
];
export const translate = (x: number, y: number): M => [1, 0, 0, 1, x, y];
export const scale = (x: number, y: number): M => [x, 0, 0, y, 0, 0];
export const rotate = (deg: number): M => {
  const r = (deg * Math.PI) / 180, c = Math.cos(r), s = Math.sin(r);
  return [c, s, -s, c, 0, 0];
};
/** Shear as the original's: x' = x + sx·y, y' = sy·x + y. */
export const shear = (sx: number, sy: number): M => [1, sy, sx, 1, 0, 0];
const inv = (m: Matrix): M => (invert(m) as M | null) ?? [...IDENTITY];
const at = (m: Matrix, p: Pt): Pt => apply(m, p);

export const cloneRef = (r: RefImage): RefImage => ({ ...r, m: [...r.m] as M });
export const cornersOf = (r: Pick<RefImage, "w" | "h" | "m">): Pt[] => ([[0, 0], [r.w, 0], [r.w, r.h], [0, r.h]] as Pt[]).map((q) => at(r.m, q));

/** A new reference image of a picture w by h, at the painting's top left, as the original places one. */
export function newRef(id: string, key: string, w: number, h: number, file: string | null): RefImage {
  return { id, key, file, link: false, w, h, m: [...IDENTITY], opacity: 1, saturation: 1, keepAspect: true };
}

/** The box the handles go round: one picked, its own rectangle and transform; several, a box round them in the selection's own
 *  transform (level when they were picked, turned and slanted with them after), as the original's. */
export interface Box {
  t: M;
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}
export function boxOf(refs: readonly RefImage[], picked: readonly string[], selT: M): Box | null {
  const sel = refs.filter((r) => picked.includes(r.id));
  if (!sel.length) return null;
  if (sel.length === 1) return { t: [...sel[0]!.m] as M, x0: 0, y0: 0, x1: sel[0]!.w, y1: sel[0]!.h };
  const it = inv(selT);
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const r of sel)
    for (const q of cornersOf(r)) {
      const l = at(it, q);
      x0 = Math.min(x0, l[0]);
      y0 = Math.min(y0, l[1]);
      x1 = Math.max(x1, l[0]);
      y1 = Math.max(y1, l[1]);
    }
  return { t: [...selT] as M, x0, y0, x1, y1 };
}
export type Handle = "topLeft" | "top" | "topRight" | "right" | "bottomRight" | "bottom" | "bottomLeft" | "left";
/** Where each handle is on the box, in the box's own coordinates (0 to 1 across, 0 to 1 down). */
export const HANDLE_AT: Readonly<Record<Handle, Pt>> = { topLeft: [0, 0], top: [0.5, 0], topRight: [1, 0], right: [1, 0.5], bottomRight: [1, 1], bottom: [0.5, 1], bottomLeft: [0, 1], left: [0, 0.5] };
export const boxPoint = (b: Box, f: Pt): Pt => at(b.t, [b.x0 + (b.x1 - b.x0) * f[0], b.y0 + (b.y1 - b.y0) * f[1]]);
/** The handle under a point and whether a press there means inside (sizing) or just outside (turning, slanting), as the original's:
 *  handles within 10 view px, in the order its handles overlap, inside within 4 px or inside the box. */
export function handleAt(b: Box, p: Pt, toView: (q: Pt) => Pt): { handle: Handle | null; inside: boolean } {
  const order: Handle[] = ["bottomRight", "topLeft", "bottomLeft", "topRight", "bottom", "right", "left", "top"];
  const corners = (["topLeft", "topRight", "bottomRight", "bottomLeft"] as Handle[]).map((h) => boxPoint(b, HANDLE_AT[h]));
  let inside = inPoly(corners, p);
  const v = toView(p);
  for (const h of order) {
    const q = toView(boxPoint(b, HANDLE_AT[h])), d = (q[0] - v[0]) ** 2 + (q[1] - v[1]) ** 2;
    if (d < 100) {
      if (d < 16) inside = true;
      return { handle: h, inside };
    }
  }
  return { handle: null, inside };
}
export function inPoly(poly: readonly Pt[], p: Pt): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i]!, b = poly[j]!;
    if (a[1] > p[1] !== b[1] > p[1] && p[0] < ((b[0] - a[0]) * (p[1] - a[1])) / (b[1] - a[1]) + a[0]) inside = !inside;
  }
  return inside;
}
/** The topmost reference image under a point (the list's last drawn on top). */
export function refAt(refs: readonly RefImage[], p: Pt, skip: readonly string[] = []): RefImage | null {
  for (let i = refs.length - 1; i >= 0; i--) if (!skip.includes(refs[i]!.id) && inPoly(cornersOf(refs[i]!), p)) return refs[i]!;
  return null;
}
/** The reference images a dragged rectangle picks, as the original's: dragged to the right, those wholly inside it; to the left, those
 *  it touches. */
export function refsInRect(refs: readonly RefImage[], a: Pt, b: Pt): string[] {
  const x0 = Math.min(a[0], b[0]), x1 = Math.max(a[0], b[0]), y0 = Math.min(a[1], b[1]), y1 = Math.max(a[1], b[1]), covering = a[0] < b[0];
  const rect: Pt[] = [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
  return refs
    .filter((r) => {
      const c = cornersOf(r);
      const ins = c.map((q) => q[0] >= x0 && q[0] <= x1 && q[1] >= y0 && q[1] <= y1);
      if (covering) return ins.every(Boolean);
      return ins.some(Boolean) || rect.some((q) => inPoly(c, q)) || c.some((q, i) => rect.some((s, j) => crosses(q, c[(i + 1) % 4]!, s, rect[(j + 1) % 4]!)));
    })
    .map((r) => r.id);
}
function crosses(a: Pt, b: Pt, c: Pt, d: Pt): boolean {
  const o = (p: Pt, q: Pt, r: Pt): number => Math.sign((q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]));
  return o(a, b, c) !== o(a, b, d) && o(c, d, a) !== o(c, d, b);
}

// ---- the strategies, as the original's: each works from the state at the press, so a drag is applied afresh at each move

/** Move: the picked by the drag (Shift: along the nearer axis). */
export function moved(start: readonly RefImage[], picked: readonly string[], from: Pt, to: Pt, shift: boolean): RefImage[] {
  let d: Pt = [to[0] - from[0], to[1] - from[1]];
  if (shift) d = Math.abs(d[0]) >= Math.abs(d[1]) ? [d[0], 0] : [0, d[1]];
  return start.map((r) => (picked.includes(r.id) ? { ...r, m: mul(translate(d[0], d[1]), r.m) } : r));
}
/** Size: a handle dragged, the opposite side or corner staying (Ctrl: the middle staying); kept to the picture's shape when it keeps its
 *  aspect ratio or Shift is held; never under one view pixel. */
export function resized(start: readonly RefImage[], picked: readonly string[], box: Box, handle: Handle, to: Pt, keys: { keepShape: boolean; fromMiddle: boolean }, minDoc: number): RefImage[] {
  const f = HANDLE_AT[handle], w0 = box.x1 - box.x0, h0 = box.y1 - box.y0, it = inv(box.t);
  const left = f[0] === 0, right = f[0] === 1, top = f[1] === 0, bottom = f[1] === 1;
  const startPt = boxPoint(box, f);
  const sw = Math.max(w0, Number.EPSILON), sh = Math.max(h0, Number.EPSILON);
  const a = at(it, to), b = at(it, startPt);
  let dx = w0 < Number.EPSILON ? 0 : a[0] - b[0], dy = h0 < Number.EPSILON ? 0 : a[1] - b[1];
  if (keys.fromMiddle) {
    dx *= 2;
    dy *= 2;
  }
  let nw = left ? sw - dx : right ? sw + dx : sw, nh = top ? sh - dy : bottom ? sh + dy : sh;
  if (Math.abs(nw) < minDoc) nw = (nw < 0 ? -1 : 1) * minDoc;
  if (Math.abs(nh) < minDoc) nh = (nh < 0 ? -1 : 1) * minDoc;
  let zx = Math.abs(sw) >= minDoc ? nw / sw : 1, zy = Math.abs(sh) >= minDoc ? nh / sh : 1;
  const sel = start.filter((r) => picked.includes(r.id));
  if (keys.keepShape || sel.some((r) => r.keepAspect)) {
    if (+left + +right + +top + +bottom === 2) {
      if (sw < sh) zy = zx;
      else zx = zy;
    } else if (left || right) zy = Math.abs(zx);
    else zx = Math.abs(zy);
  }
  // (still point in the box's own coordinates: the opposite side's, or the middle)
  const still: Pt = keys.fromMiddle ? [box.x0 + w0 / 2, box.y0 + h0 / 2] : [box.x0 + w0 * (left ? 1 : right ? 0 : 0.5), box.y0 + h0 * (top ? 1 : bottom ? 0 : 0.5)];
  const s = mul(translate(still[0], still[1]), mul(scale(zx, zy), translate(-still[0], -still[1])));
  return start.map((r) => {
    if (!picked.includes(r.id)) return r;
    if (sel.length === 1) {
      // (one picture: its size changes, its transform keeping its turn, as the original resizes one shape)
      const ax = Math.abs(zx), ay = Math.abs(zy);
      return { ...r, w: r.w * ax, h: r.h * ay, m: mul(r.m, mul(s, scale(1 / ax, 1 / ay))) };
    }
    return { ...r, m: mul(mul(box.t, mul(s, it)), r.m) };
  });
}
/** Turn: round the box's middle (the right button: round the hot point), by the angle the pointer went round it (Alt or Ctrl: in 45°
 *  steps, as the original's). Returns the pictures and the selection's transform. */
export function rotated(start: readonly RefImage[], picked: readonly string[], selT: M, centre: Pt, from: Pt, to: Pt, step: number | null): { refs: RefImage[]; selT: M } {
  let ang = ((Math.atan2(to[1] - centre[1], to[0] - centre[0]) - Math.atan2(from[1] - centre[1], from[0] - centre[0])) * 180) / Math.PI;
  if (step) {
    // (whole steps of the picked's own angle, as everything turned in canvast: Shift, 15°)
    const own = (Math.atan2(selT[1], selT[0]) * 180) / Math.PI;
    ang = Math.round((own + ang) / step) * step - own;
  }
  const t = mul(translate(centre[0], centre[1]), mul(rotate(ang), translate(-centre[0], -centre[1])));
  return { refs: start.map((r) => (picked.includes(r.id) ? { ...r, m: mul(t, r.m) } : r)), selT: mul(t, selT) };
}
/** Slant: a side's middle dragged just outside the box slants it along that side, the opposite side staying, as the original's. */
export function sheared(start: readonly RefImage[], picked: readonly string[], selT: M, box: Box, handle: Handle, from: Pt, to: Pt): { refs: RefImage[]; selT: M } | null {
  const f = HANDLE_AT[handle], top = f[1] === 0, bottom = f[1] === 1, left = f[0] === 0, right = f[0] === 1;
  const w = box.x1 - box.x0, h = box.y1 - box.y0;
  let solid: Pt = [w / 2, h / 2];
  if (top) solid = [solid[0], solid[1] + h / 2];
  else if (bottom) solid = [solid[0], solid[1] - h / 2];
  if (left) solid = [solid[0] + w / 2, solid[1]];
  else if (right) solid = [solid[0] - w / 2, solid[1]];
  const sp = at(box.t, [box.x0 + solid[0], box.y0 + solid[1]]);
  const P = (fx: number, fy: number): Pt => boxPoint(box, [fx, fy]);
  let edge: Pt = [0, 0], base = 0;
  if (top) [edge, base] = [sub(P(0, 1), P(1, 1)), 180];
  else if (bottom) [edge, base] = [sub(P(1, 0), P(0, 0)), 0];
  else if (left) [edge, base] = [sub(P(0, 1), P(0, 0)), 90];
  else if (right) [edge, base] = [sub(P(1, 0), P(1, 1)), 270];
  const angle = (Math.atan2(edge[1], edge[0]) * 180) / Math.PI - base;
  const tv = sub(P(1, 0), P(0, 0)), lv = sub(P(0, 1), P(0, 0)), mirrored = tv[0] * lv[1] - tv[1] * lv[0] < 0;
  let v = at(rotate(-angle), sub(to, from));
  if (top || left) v = [-v[0], -v[1]];
  let sx = top || bottom ? (h > 0 ? v[0] / h : 0) : 0, sy = left || right ? (w > 0 ? v[1] / w : 0) : 0;
  if (mirrored) {
    sx = -sx;
    sy = -sy;
  }
  if ((sx === 0 && sy === 0) || Math.abs(sx) > 1e6 || Math.abs(sy) > 1e6) return null;
  const t = mul(translate(sp[0], sp[1]), mul(rotate(angle), mul(shear(sx, sy), mul(rotate(-angle), translate(-sp[0], -sp[1])))));
  return { refs: start.map((r) => (picked.includes(r.id) ? { ...r, m: mul(t, r.m) } : r)), selT: mul(t, selT) };
}
const sub = (a: Pt, b: Pt): Pt => [a[0] - b[0], a[1] - b[1]];

export type TransformAction = "cw" | "ccw" | "half" | "mirrorX" | "mirrorY" | "reset" | "straight";
/** The right-click menu's Transform actions, round the middle of the picked pictures' outline, as the original's; Reset keeps each one's
 *  middle where it is and drops its turn, slant and mirror. */
export function transformed(start: readonly RefImage[], picked: readonly string[], selT: M, act: TransformAction): { refs: RefImage[]; selT: M } {
  const sel = start.filter((r) => picked.includes(r.id));
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const r of sel) for (const q of cornersOf(r)) [x0, y0, x1, y1] = [Math.min(x0, q[0]), Math.min(y0, q[1]), Math.max(x1, q[0]), Math.max(y1, q[1])];
  const c: Pt = [(x0 + x1) / 2, (y0 + y1) / 2];
  const ap = act === "cw" ? rotate(90) : act === "ccw" ? rotate(-90) : act === "half" ? rotate(180) : act === "mirrorX" ? scale(-1, 1) : act === "mirrorY" ? scale(1, -1) : IDENTITY;
  const t = mul(translate(c[0], c[1]), mul(ap, translate(-c[0], -c[1])));
  if (act === "straight") {
    // (each one straight again round its own middle, its size, slant and mirror kept: as a double-click on the turn handle, everywhere)
    const straight = (m: M, w: number, h: number): M => {
      const ctr = at(m, [w / 2, h / 2]), deg = (Math.atan2(m[1], m[0]) * 180) / Math.PI;
      return mul(translate(ctr[0], ctr[1]), mul(rotate(-deg), mul(translate(-ctr[0], -ctr[1]), m)));
    };
    return { refs: start.map((r) => (picked.includes(r.id) ? { ...r, m: straight(r.m, r.w, r.h) } : r)), selT: sel.length === 1 ? straight(sel[0]!.m, sel[0]!.w, sel[0]!.h) : [...IDENTITY] };
  }
  if (act === "reset") {
    const reset = (m: M, w: number, h: number): M => {
      const ctr = at(m, [w / 2, h / 2]);
      return translate(ctr[0] - w / 2, ctr[1] - h / 2);
    };
    return { refs: start.map((r) => (picked.includes(r.id) ? { ...r, m: reset(r.m, r.w, r.h) } : r)), selT: sel.length === 1 ? reset(sel[0]!.m, sel[0]!.w, sel[0]!.h) : [...IDENTITY] };
  }
  return { refs: start.map((r) => (picked.includes(r.id) ? { ...r, m: mul(t, r.m) } : r)), selT: mul(t, selT) };
}
export type OrderAction = "front" | "raise" | "lower" | "back";
/** Bring to Front, Raise, Lower, Send to Back: the picked among the others, keeping their own order, as the original's. */
export function reordered(refs: readonly RefImage[], picked: readonly string[], act: OrderAction): RefImage[] {
  const sel = refs.filter((r) => picked.includes(r.id)), rest = refs.filter((r) => !picked.includes(r.id));
  if (act === "front") return [...rest, ...sel];
  if (act === "back") return [...sel, ...rest];
  const out = [...refs];
  if (act === "raise") {
    for (let i = out.length - 2; i >= 0; i--) if (picked.includes(out[i]!.id) && !picked.includes(out[i + 1]!.id)) [out[i], out[i + 1]] = [out[i + 1]!, out[i]!];
  } else {
    for (let i = 1; i < out.length; i++) if (picked.includes(out[i]!.id) && !picked.includes(out[i - 1]!.id)) [out[i], out[i - 1]] = [out[i - 1]!, out[i]!];
  }
  return out;
}
/** Arrow keys: 5 px (Shift: 50, Alt: 1), as the original's. */
export function nudge(key: string, shift: boolean, alt: boolean): Pt | null {
  const d: Record<string, Pt> = { ArrowLeft: [-5, 0], ArrowRight: [5, 0], ArrowUp: [0, -5], ArrowDown: [0, 5] };
  const v = d[key];
  if (!v) return null;
  const k = shift ? 10 : alt ? 0.2 : 1;
  return [v[0] * k, v[1] * k];
}

/** A file's or a command's reference images, checked. */
export function readRefs(v: unknown, keys: ReadonlySet<string>): RefImage[] | string {
  if (!Array.isArray(v)) return '"references" is a list of { key, w, h, m: [a, b, c, d, e, f], opacity, saturation, keepAspect, link, file }.';
  const out: RefImage[] = [];
  for (const x of v.slice(0, 200)) {
    const o = x && typeof x === "object" ? (x as Record<string, unknown>) : null;
    const n = (k: string, d: number, lo = -Infinity, hi = Infinity): number => (typeof o?.[k] === "number" && Number.isFinite(o[k]) ? Math.max(lo, Math.min(hi, o[k] as number)) : d);
    if (!o || typeof o["key"] !== "string" || !keys.has(o["key"])) return "Each reference image's key names a picture kept with the painting.";
    const m = Array.isArray(o["m"]) && o["m"].length === 6 && o["m"].every((q) => typeof q === "number" && Number.isFinite(q)) ? (o["m"] as M) : [...IDENTITY] as M;
    const w = n("w", 0), h = n("h", 0);
    if (!(w > 0 && h > 0)) return "A reference image's w and h are more than 0.";
    const file = typeof o["file"] === "string" ? o["file"] : null;
    out.push({ id: typeof o["id"] === "string" && /^[\w-]{1,40}$/.test(o["id"]) ? o["id"] : `r${out.length}`, key: o["key"], file, link: o["link"] === true && !!file, w, h, m: [...m] as M, opacity: n("opacity", 1, 0, 1), saturation: n("saturation", 1, 0, 1), keepAspect: o["keepAspect"] !== false });
  }
  const seen = new Set<string>();
  for (const r of out) {
    while (seen.has(r.id)) r.id = `${r.id}x`;
    seen.add(r.id);
  }
  return out;
}
