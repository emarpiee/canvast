import { SMALL_GIZMO_PX } from "../render/selection-frame";
import { balloonHandlePoints, type BalloonPart } from "../doc/balloon-geometry";
import { linkHandlePoints } from "../doc/balloon-link";
import type { PathObject, TextObject } from "../doc/model";
import { pathTextGrips } from "../text/glyph-space";
import { editSubs } from "../doc/model";
import type { ImageObject } from "../doc/model";
import { rectSubs } from "../doc/path";
import type { SubPath } from "../doc/path";
import { NODE, geometryBounds, isLine, nodeCount, segmentsOf } from "../doc/path";
import { radiansFromAngle } from "../core/angle";
import { cornersOf, maxFor, maxUniform } from "../doc/rounding";
import type { ProjectedObject } from "../render/projection";
import { exactX, exactY, fromPx } from "../render/projection";
import * as D from "../core/dyadic";
import type { Gradient } from "../doc/paint";
import { isGradient } from "../doc/paint";
import { localGradient, localToBox, pictureBox } from "../render/gradient";

/**
 * Editing a path's nodes on screen (ADR 0099): where each node and handle is, and what a press at a point on the screen takes. Works
 * on the projected object, so what can be grabbed is what is drawn. A turned path is edited as it looks (its nodes are the turned
 * ones); the Edit nodes tool bakes the turn into the geometry before it changes anything.
 */
export interface NodeScreen {
  /** Sub-path and node index. */
  s: number;
  k: number;
  p: readonly [number, number];
  /** The handles, as points on screen (equal to `p` when the node has none on that side). */
  i: readonly [number, number];
  o: readonly [number, number];
  hasIn: boolean;
  hasOut: boolean;
}

/** Every node of the object's drawn sub-paths on screen. */
export function nodesOnScreen(po: ProjectedObject): NodeScreen[] {
  const o = po.obj as PathObject;
  const p = po.proj;
  const at = (x: number, y: number): [number, number] => [exactX(p, x), exactY(p, y)];
  const out: NodeScreen[] = [];
  editSubs(o).forEach((sp, s) => {
    for (let k = 0; k < nodeCount(sp); k++) {
      const n = sp.n;
      const b = k * NODE;
      out.push({
        s,
        k,
        p: at(n[b]!, n[b + 1]!),
        i: at(n[b + 2]!, n[b + 3]!),
        o: at(n[b + 4]!, n[b + 5]!),
        hasIn: n[b + 2] !== n[b] || n[b + 3] !== n[b + 1],
        hasOut: n[b + 4] !== n[b] || n[b + 5] !== n[b + 1],
      });
    }
  });
  return out;
}

export type NodeHit =
  | { kind: "point" | "in" | "out"; s: number; k: number }
  | { kind: "seg"; s: number; k: number; t: number };

/** Pixels a press may be from a node or handle, and from a segment, to take it. */
export const NODE_REACH_PX = 8;
const SEG_REACH_PX = 6;
const SAMPLES = 32;

/**
 * What a press at (x, y) takes: first a handle of the selected node, then a node, then a segment of the outline (to add a node on).
 * `sel` is the selected node, whose handles are shown and can be grabbed.
 */
export function hitNodes(po: ProjectedObject, x: number, y: number, sel: { s: number; k: number } | null): NodeHit | null {
  const nodes = nodesOnScreen(po);
  const near = (q: readonly [number, number]): number => Math.hypot(q[0] - x, q[1] - y);
  if (sel) {
    const n = nodes.find((m) => m.s === sel.s && m.k === sel.k);
    if (n) {
      if (n.hasIn && near(n.i) <= NODE_REACH_PX) return { kind: "in", s: n.s, k: n.k };
      if (n.hasOut && near(n.o) <= NODE_REACH_PX) return { kind: "out", s: n.s, k: n.k };
    }
  }
  let best: NodeScreen | null = null;
  for (const n of nodes) if (near(n.p) <= NODE_REACH_PX && (!best || near(n.p) < near(best.p))) best = n;
  if (best) return { kind: "point", s: best.s, k: best.k };
  // The nearest point of any segment, found on a sampled copy of it.
  const byKey = new Map(nodes.map((n) => [`${n.s}:${n.k}`, n] as const));
  let hit: NodeHit | null = null;
  let bestD = SEG_REACH_PX;
  editSubs(po.obj as PathObject).forEach((sp: SubPath, s) => {
    for (const [a, b] of segmentsOf(sp)) {
      const na = byKey.get(`${s}:${a}`)!;
      const nb = byKey.get(`${s}:${b}`)!;
      const line = isLine(sp.n, a, b);
      const c = [na.p[0], na.p[1], na.o[0], na.o[1], nb.i[0], nb.i[1], nb.p[0], nb.p[1]] as const;
      let px = c[0];
      let py = c[1];
      const steps = line ? 1 : SAMPLES;
      for (let i = 1; i <= steps; i++) {
        const t = i / steps;
        const u = 1 - t;
        const qx = u * u * u * c[0] + 3 * u * u * t * c[2] + 3 * u * t * t * c[4] + t * t * t * c[6];
        const qy = u * u * u * c[1] + 3 * u * u * t * c[3] + 3 * u * t * t * c[5] + t * t * t * c[7];
        const dx = qx - px;
        const dy = qy - py;
        const l2 = dx * dx + dy * dy;
        const f = l2 === 0 ? 0 : Math.max(0, Math.min(1, ((x - px) * dx + (y - py) * dy) / l2));
        const d = Math.hypot(x - (px + f * dx), y - (py + f * dy));
        if (d < bestD) {
          bestD = d;
          const t0 = (i - 1) / steps;
          hit = { kind: "seg", s, k: a, t: t0 + f * (t - t0) };
        }
        px = qx;
        py = qy;
      }
    }
  });
  return hit;
}

/** Screen point → the unturned view of a turned picture or text (ADR 0153; the inverse of `outerAt`). Other objects: unchanged. */
export function innerAt(po: ProjectedObject, x: number, y: number): [number, number] {
  const t = po.rotated;
  if (!t) return [x, y];
  const ox = x - t.cx, oy = y - t.cy;
  return [t.vvp.width / 2 + t.c * ox + t.s * oy, t.vvp.height / 2 - t.s * ox + t.c * oy];
}

/** A point of the unturned view of a turned picture or text → where it is on screen. Other objects: unchanged. */
export function outerAt(po: ProjectedObject, x: number, y: number): [number, number] {
  const t = po.rotated;
  if (!t) return [x, y];
  const ix = x - t.vvp.width / 2, iy = y - t.vvp.height / 2;
  return [t.cx + t.c * ix - t.s * iy, t.cy + t.s * ix + t.c * iy];
}

/** A screen position as local units of the object (exact placement, then one rounding). */
export function localOf(po: ProjectedObject, x: number, y: number): { x: number; y: number } {
  const p = po.proj;
  if (po.rotated) [x, y] = innerAt(po, x, y); // (a turned picture is projected unturned: take the point back into that view)
  return { x: D.toNumber(D.add(p.lx, fromPx(p, x - p.cx))), y: D.toNumber(D.add(p.ly, fromPx(p, y - p.cy))) };
}

/** Whether node `k` is smooth: its two handles run opposite each other (so moving one moves the other). */
export function isSmoothNode(sp: SubPath, k: number): boolean {
  const n = sp.n;
  const b = k * NODE;
  const ix = n[b + 2]! - n[b]!;
  const iy = n[b + 3]! - n[b + 1]!;
  const ox = n[b + 4]! - n[b]!;
  const oy = n[b + 5]! - n[b + 1]!;
  if ((!ix && !iy) || (!ox && !oy)) return false;
  const cross = ix * oy - iy * ox;
  return Math.abs(cross) <= 1e-9 * Math.hypot(ix, iy) * Math.hypot(ox, oy) && ix * ox + iy * oy < 0;
}

// ---- Gradient handles (ADR 0100) ----------------------------------------------------------------------------------------------------

export type GradHandle = "p0" | "p1" | "c" | "r";

export interface GradientHandles {
  /** Which paint of the object the gradient is (the fill's when both are gradients). */
  readonly which: "fill" | "stroke";
  readonly g: Gradient;
  /** The handles on screen: a linear gradient's two ends; a radial one's centre and its radius handle. */
  readonly pts: ReadonlyArray<{ id: GradHandle; x: number; y: number }>;
  /** A radial gradient's outer ring, in px. */
  readonly ring?: { x: number; y: number; r: number; /** An oval: its other radius as a share of `r`, and the way `r` points. */ k?: number; a?: number };
  /** An angular gradient's first edge: the ray from its centre along which the first stop sits (the handle is at its end). */
  readonly ray?: boolean;
  /** The stops along a linear gradient's axis (for drawing). */
  readonly stops: ReadonlyArray<{ x: number; y: number; c: string }>;
}

const FAR = 1e5;

/** The handles of the gradient of a path, where they are on screen (null: no gradient, or too far out of view to hold). */
export function gradientHandles(po: ProjectedObject, focus: "fill" | "stroke" | null = null): GradientHandles | null {
  const o = po.obj.kind === "image" ? pictureBox(po.obj) : (po.obj as PathObject);
  if (po.cover || (po.obj.kind !== "path" && po.obj.kind !== "image")) return null;
  const which = focus && isGradient(o[focus]) ? focus : isGradient(o.fill) ? "fill" : isGradient(o.stroke) ? "stroke" : null;
  if (!which) return null;
  const g = o[which] as Gradient;
  const p = po.proj;
  const at = (x: number, y: number): [number, number] => outerAt(po, exactX(p, x), exactY(p, y));
  const l = localGradient(o, g);
  let out: GradientHandles;
  if (l.type === "linear") {
    const [x0, y0] = at(l.x0, l.y0);
    const [x1, y1] = at(l.x1, l.y1);
    out = {
      which,
      g,
      pts: [{ id: "p0", x: x0, y: y0 }, { id: "p1", x: x1, y: y1 }],
      stops: g.stops.map((s) => ({ x: x0 + (x1 - x0) * s.o, y: y0 + (y1 - y0) * s.o, c: s.c })),
    };
  } else if (l.type === "angular") {
    const b = geometryBounds(o.base ?? o.sub);
    const reach = 0.3 * Math.max(b.maxX - b.minX, b.maxY - b.minY);
    const [cx, cy] = at(l.cx, l.cy);
    const [hx, hy] = at(l.cx + Math.cos(l.a0) * reach, l.cy + Math.sin(l.a0) * reach);
    out = { which, g, pts: [{ id: "c", x: cx, y: cy }, { id: "r", x: hx, y: hy }], ray: true, stops: [] };
  } else {
    const [cx, cy] = at(l.cx, l.cy);
    const a = l.oval?.a ?? 0, [rx, ry] = at(l.cx + l.R * Math.cos(a), l.cy + l.R * Math.sin(a));
    out = { which, g, pts: [{ id: "c", x: cx, y: cy }, { id: "r", x: rx, y: ry }], ring: { x: cx, y: cy, r: Math.hypot(rx - cx, ry - cy), ...(l.oval ? { k: l.oval.R2 / l.R, a: Math.atan2(ry - cy, rx - cx) } : {}) }, stops: [] };
  }
  return out.pts.every((q) => Math.abs(q.x) < FAR && Math.abs(q.y) < FAR) ? out : null;
}

/** The words for a gradient: "linear", "radial" or "angular". */
export const gradientName = (g: Gradient): string => g.type;

/** The paint a gradient is on, as the person knows it: "Fill" or "Outline". */
export const paintName = (which: "fill" | "stroke"): string => (which === "fill" ? "Fill" : "Outline");

/** What a gradient handle is called, with whose gradient it is (the fill's or the outline's) and its kind: "Outline · angular gradient · start angle". */
export function gradientHandleLabel(which: "fill" | "stroke", g: Gradient, id: GradHandle): string {
  const part = g.type === "linear" ? (id === "p0" ? "start" : "end") : id === "c" ? "centre" : g.type === "radial" ? "radius" : "start angle";
  return `${paintName(which)} · ${gradientName(g)} gradient · ${part}${g.type === "angular" && id === "r" ? ` ${Math.round(g.angle)}°` : ""}`;
}

/** Which gradient the handles on the canvas belong to, and the other one when both the fill and the outline are gradients (null: none). */
export function gradientSides(o: PathObject, focus: "fill" | "stroke" | null): { active: "fill" | "stroke"; g: Gradient; other: { which: "fill" | "stroke"; g: Gradient } | null } | null {
  const fill = isGradient(o.fill) ? o.fill : null, stroke = isGradient(o.stroke) ? o.stroke : null;
  const active = focus && (focus === "fill" ? fill : stroke) ? focus : fill ? "fill" : stroke ? "stroke" : null;
  if (!active) return null;
  const otherWhich = active === "fill" ? "stroke" : "fill";
  const other = (otherWhich === "fill" ? fill : stroke);
  return { active, g: (active === "fill" ? fill : stroke)!, other: other ? { which: otherWhich, g: other } : null };
}

/** Which handle a press at (x, y) takes, if any. */
export function hitGradient(h: GradientHandles, x: number, y: number): GradHandle | null {
  let best: GradHandle | null = null;
  let bestD = NODE_REACH_PX;
  for (const q of h.pts) {
    const d = Math.hypot(q.x - x, q.y - y);
    if (d <= bestD) {
      best = q.id;
      bestD = d;
    }
  }
  return best;
}

/** The gradient with one handle moved to the local point (x, y) of the object. */
export function moveGradientHandle(o: PathObject, g: Gradient, handle: GradHandle, x: number, y: number): Gradient {
  const [u, v] = localToBox(o, x, y);
  if (g.type === "linear") return handle === "p0" ? { ...g, x0: u, y0: v } : { ...g, x1: u, y1: v };
  if (handle === "c") return { ...g, cx: u, cy: v };
  if (g.type === "angular") {
    // the angle handle: the direction from the centre to the pointer, less the path's own turn
    const l = localGradient(o, g);
    const a = l.type === "angular" ? Math.atan2(y - l.cy, x - l.cx) - (o.rot ? radiansFromAngle(o.rot) : 0) : 0;
    return { ...g, angle: ((((a * 180) / Math.PI) % 360) + 360) % 360 };
  }
  // the radius handle: the distance from the centre, in units of the box's longer side
  const l = localGradient(o, g);
  const side = g.type === "radial" && l.type === "radial" && g.r > 0 ? l.R / g.r : 1;
  const dx = x - (l.type === "radial" ? l.cx : 0), dy = y - (l.type === "radial" ? l.cy : 0), r = Math.max(0.005, Math.hypot(dx, dy) / side);
  // (an oval turns with its handle, and keeps its proportions)
  return { ...g, r, ...(g.type === "radial" && g.ry !== undefined ? { ry: (g.ry * r) / g.r, turn: ((Math.atan2(dy, dx) - (o.rot ? radiansFromAngle(o.rot) : 0)) * 180) / Math.PI } : {}) } as Gradient;
}


/**
 * The handles that change a shape's numbers on the canvas (ADR 0105). The *main* dot sets one corner radius for every corner: inside the
 * first corner, and when the corners have been opened out (`expanded`) in the middle of the shape. Each *corner* dot sets the radius of its own
 * corner, at the middle of that corner's arc. A star also has a ratio handle on its first inner corner. Positions are on screen (a turned
 * shape's are the turned ones), measured on the sharp base, so a radius pushed past what a corner can use does not move its dot out of reach.
 */
export interface CornerDot {
  /** The node's place among all the nodes of the sharp outline (what an array radius is indexed by). */
  index: number;
  x: number;
  y: number;
  /** The corner on screen, the unit vector towards where its arc's middle is, the sine of half its angle, and the radius it has now in px (never above what it can use). */
  cx: number;
  cy: number;
  ux: number;
  uy: number;
  sinHalf: number;
  px: number;
  /** The most px radius this corner can use with the others as they are, and the most every corner can have at once. */
  max: number;
  maxAll: number;
}
export interface CornerHandles {
  main: CornerDot | null;
  /** Every corner (only for a path whose corners can each have their own: not the result of a boolean group). */
  corners: CornerDot[];
  /** Where the main dot is when the corners are opened out: the middle of the shape. */
  centre: { x: number; y: number } | null;
  ratio: { x: number; y: number; cx: number; cy: number; outer: number } | null;
  /** The count handle of a polygon or star: on its second outer corner; dragged round the middle it changes how many there are (`a0`: the angle of the first corner). */
  count: { x: number; y: number; cx: number; cy: number; a0: number; n: number } | null;
  /** A speech balloon's own handles. */
  balloon?: BalloonHandle[];
  /** A text along a path's own handles: where along it the text is held, and how far off it (ADR 0202). */
  pathText?: PathTextHandle[];
}

export interface PathTextHandle { part: "along" | "lift"; x: number; y: number; /** The way it is dragged on screen, in radians: along the curve, or off it. */ a: number }

export interface BalloonHandle { part: BalloonPart; tail: number; x: number; y: number; /** The way it points on screen, in radians. */ a: number }

const MIN_DOT_PX = 18;
const MAX_CORNER_DOTS = 64;

export function cornerHandles(po: ProjectedObject, expanded = false, avoid: ReadonlyArray<{ x: number; y: number }> = []): CornerHandles | null {
  if (po.cover) return null;
  // A picture has the four corners of its box (ADR 0153), seen through its turn, if it has one.
  const pic = po.obj.kind === "image" ? (po.obj as ImageObject) : null;
  if (!pic && po.obj.kind !== "path") return null;
  const o = (pic ? ({ kind: "path", radius: pic.radius } as unknown as PathObject) : po.obj) as PathObject;
  const subs = pic ? rectSubs(0, 0, pic.w, pic.h) : editSubs(o);
  const p = po.proj;
  const dots: CornerDot[] = [];
  const screenSubs: SubPath[] = [];
  let sx = 0, sy = 0, sn = 0;
  for (const sub of subs) {
    // the sub-path on screen, to measure the corners in px
    const n: number[] = [];
    for (let k = 0; k < nodeCount(sub); k++) {
      const b = k * NODE;
      for (let h = 0; h < 6; h += 2) n.push(...outerAt(po, exactX(p, sub.n[b + h]!), exactY(p, sub.n[b + h + 1]!)));
      sx += n[k * NODE]!;
      sy += n[k * NODE + 1]!;
      sn++;
    }
    screenSubs.push({ n, closed: sub.closed });
  }
  // the radius every corner has now, in px (a number for all, or each its own)
  const total = screenSubs.reduce((a, s) => a + nodeCount(s), 0);
  const radiiPx = Array.from({ length: total }, (_, i) => (typeof o.radius === "number" ? o.radius : o.radius ? (o.radius[i] ?? 0) : 0) * p.ppu);
  let index = 0;
  for (const screen of screenSubs) {
    const found = cornersOf(screen);
    for (let k = 0; k < nodeCount(screen); k++, index++) {
      if (dots.length >= MAX_CORNER_DOTS) continue;
      const corner = found[k];
      if (!corner) continue;
      let ux = corner.e1[0] + corner.e2[0], uy = corner.e1[1] + corner.e2[1];
      const ul = Math.hypot(ux, uy);
      if (ul < 1e-6) continue;
      ux /= ul;
      uy /= ul;
      const sinHalf = Math.sin(corner.theta / 2);
      // what this corner can use: with the others as they are for its own dot, what they can all have together for the main dot
      const max = maxFor(screenSubs, radiiPx, index);
      const px = Math.min(radiiPx[index]!, max);
      const d = Math.max(MIN_DOT_PX, px / sinHalf);
      dots.push({ index, x: corner.x + ux * d, y: corner.y + uy * d, cx: corner.x, cy: corner.y, ux, uy, sinHalf, px, max, maxAll: maxUniform(screenSubs) });
    }
  }
  let ratio: CornerHandles["ratio"] = null;
  const sub = subs[0];
  if (o.shape === "star" && o.params && sub && nodeCount(sub) >= 6 && nodeCount(sub) % 2 === 0) {
    const c = nodeCount(sub);
    const at = (k: number): [number, number] => [exactX(p, sub.n[k * NODE]!), exactY(p, sub.n[k * NODE + 1]!)];
    let mx = 0, my = 0;
    for (let k = 0; k < c; k += 2) {
      const [x, y] = at(k);
      mx += x;
      my += y;
    }
    mx /= c / 2;
    my /= c / 2;
    const [ox, oy] = at(0);
    const [ix, iy] = at(1);
    ratio = { x: ix, y: iy, cx: mx, cy: my, outer: Math.hypot(ox - mx, oy - my) };
    // Not on another handle: along the circle round the middle (the ratio is its distance from the middle, which this keeps).
    const rx = (iy - my) / Math.max(1e-6, Math.hypot(ix - mx, iy - my)), ry = -(ix - mx) / Math.max(1e-6, Math.hypot(ix - mx, iy - my));
    const at2 = clearSpot(ix, iy, [[-rx, -ry], [rx, ry]], avoid);
    ratio = { ...ratio, x: at2[0], y: at2[1] };
  }
  let count: CornerHandles["count"] = null;
  if (sub && o.params && (o.shape === "polygon" || o.shape === "star") && nodeCount(sub) >= 3) {
    const c = nodeCount(sub);
    const step = o.shape === "star" ? 2 : 1;
    const at = (k: number): [number, number] => [exactX(p, sub.n[k * NODE]!), exactY(p, sub.n[k * NODE + 1]!)];
    let mx = 0, my = 0, m = 0;
    for (let k = 0; k < c; k += step, m++) {
      const [x, y] = at(k);
      mx += x;
      my += y;
    }
    mx /= m;
    my /= m;
    const [x0, y0] = at(0);
    const [x1, y1] = at(step);
    // Not on another handle: along the line from the middle (the count is read from the angle, which this keeps).
    const len = Math.max(1e-6, Math.hypot(x1 - mx, y1 - my));
    const ux = (x1 - mx) / len, uy = (y1 - my) / len;
    const at3 = clearSpot(x1, y1, [[ux, uy], [-ux, -uy]], avoid);
    count = { x: at3[0], y: at3[1], cx: mx, cy: my, a0: Math.atan2(y0 - my, x0 - mx), n: m };
  }
  const first = dots[0] ?? null;
  if (!first && !ratio && !count) return null;
  const centre = sn ? { x: sx / sn, y: sy / sn } : null;
  const main = first && expanded && centre ? { ...first, x: centre.x, y: centre.y } : first;
  const out: CornerHandles = { main, corners: o.result !== undefined ? [] : dots, centre, ratio, count };
  return !main || (Math.abs(main.x) < FAR && Math.abs(main.y) < FAR) ? out : null;
}

/** Handles nearer than this to each other (px) are told apart: the one that moves goes to the nearest clear place along its own line. */
export const HANDLE_CLEAR_PX = 20;

/**
 * The place nearest to (x, y) along one of the directions, at 0 to 6 steps, that is clear of every point in `avoid`. When none is (three
 * or more handles in one spot), the candidate farthest from the nearest of them, so the handles are told apart as much as the lines allow.
 */
export function clearSpot(x: number, y: number, dirs: ReadonlyArray<readonly [number, number]>, avoid: ReadonlyArray<{ x: number; y: number }>): [number, number] {
  const gap = (px: number, py: number): number => avoid.reduce((m, q) => Math.min(m, Math.hypot(q.x - px, q.y - py)), Infinity);
  if (gap(x, y) >= HANDLE_CLEAR_PX) return [x, y];
  let best: [number, number] = [x, y];
  let bestGap = gap(x, y);
  for (let n = 1; n <= 6; n++) {
    for (const [dx, dy] of dirs) {
      const px = x + dx * HANDLE_CLEAR_PX * n, py = y + dy * HANDLE_CLEAR_PX * n;
      const g = gap(px, py);
      if (g >= HANDLE_CLEAR_PX) return [px, py];
      if (g > bestGap) {
        best = [px, py];
        bestGap = g;
      }
    }
  }
  return best;
}

/**
 * `cornerHandles` kept off the other gizmos on screen, the gradient's handles and the selection box's (the one place the shape's gizmos
 * agree on where each is: what is drawn, what is hovered and what a press takes).
 */
export function shapeHandles(po: ProjectedObject, expanded: boolean, editor: { gradientFocus: "fill" | "stroke" | null; drawnHandles: ReadonlyArray<readonly [number, number]> }): CornerHandles | null {
  const q = po.obj.kind === "path" ? (po.obj as PathObject).params : undefined;
  if ((q?.balloon || q?.link) && !po.cover) {
    const p = po.proj;
    const points: Array<{ part: BalloonPart; tail: number; at: readonly [number, number]; dir?: readonly [number, number] }> = q.balloon ? balloonHandlePoints(q.box, q.balloon) : linkHandlePoints(q.box, q.link!).map((h) => ({ ...h, tail: -1 }));
    const balloon = points.map(({ part, tail, at, dir }) => {
      const [x, y] = outerAt(po, exactX(p, at[0]), exactY(p, at[1]));
      const step = 16 / p.ppu;
      const [ex, ey] = dir ? outerAt(po, exactX(p, at[0] + dir[0] * step), exactY(p, at[1] + dir[1] * step)) : [x + 1, y];
      return { part, tail, x, y, a: Math.atan2(ey - y, ex - x) };
    });
    return { main: null, corners: [], centre: null, ratio: null, count: null, balloon };
  }
  if (po.obj.kind === "text") return po.cover ? null : pathTextHandles(po);
  // (a shape this small on the screen shows only its box's resize handles: SMALL_GIZMO_PX)
  if (Math.max(po.box.maxX - po.box.minX, po.box.maxY - po.box.minY) < SMALL_GIZMO_PX) return null;
  return cornerHandles(po, expanded, [...(gradientHandles(po, editor.gradientFocus)?.pts ?? []), ...editor.drawnHandles.map(([x, y]) => ({ x, y }))]);
}

/** A text along a path's handles on screen: `along` on the curve where it is held, `lift` above its letters there (kept clear of `along`). */
function pathTextHandles(po: ProjectedObject): CornerHandles | null {
  const grips = pathTextGrips(po.obj as TextObject);
  if (!grips) return null;
  const p = po.proj;
  const screen = (x: number, y: number): [number, number] => outerAt(po, exactX(p, x), exactY(p, y));
  const [ax, ay] = screen(...grips.along);
  const [lx0, ly0] = screen(...grips.lift);
  const [ux, uy] = screen(grips.along[0] + grips.up[0], grips.along[1] + grips.up[1]);
  const len = Math.max(1e-9, Math.hypot(ux - ax, uy - ay));
  const dir: [number, number] = [(ux - ax) / len, (uy - ay) / len];
  const [lx, ly] = clearSpot(lx0, ly0, [dir], [{ x: ax, y: ay }]);
  const across = Math.atan2(dir[1], dir[0]);
  if (![ax, ay, lx, ly].every((v) => Math.abs(v) < FAR)) return null;
  return { main: null, corners: [], centre: null, ratio: null, count: null, pathText: [{ part: "along", x: ax, y: ay, a: across + Math.PI / 2 }, { part: "lift", x: lx, y: ly, a: across }] };
}

/**
 * The line a radius or ratio handle slides along, in screen px: the handle moves only along it, so it is drawn for the person to see
 * (ends included): a corner's dot along the bisector of its corner from the smallest to the biggest radius, the main dot of opened-out
 * corners sideways (a px of radius for a px moved), a star's ratio handle along the line from the middle through it.
 */
export function handleGuide(h: CornerHandles, pick: CornerPick, open: boolean): { x0: number; y0: number; x1: number; y1: number; arc?: { cx: number; cy: number; r: number; a0: number; a1: number } } | null {
  if (pick.what === "count" && h.count) {
    // The count handle goes round the middle: from a turn of 24 corners (the least) to a third of a turn (3).
    const q = h.count;
    const r = Math.hypot(q.x - q.cx, q.y - q.cy);
    const [a0, a1] = [q.a0 + (2 * Math.PI) / 24, q.a0 + (2 * Math.PI) / 3];
    return { x0: q.cx + r * Math.cos(a0), y0: q.cy + r * Math.sin(a0), x1: q.cx + r * Math.cos(a1), y1: q.cy + r * Math.sin(a1), arc: { cx: q.cx, cy: q.cy, r, a0, a1 } };
  }
  if (pick.what === "ratio" && h.ratio) {
    const q = h.ratio;
    const len = Math.max(1e-6, Math.hypot(q.x - q.cx, q.y - q.cy));
    const ux = (q.x - q.cx) / len, uy = (q.y - q.cy) / len;
    return { x0: q.cx + ux * 0.05 * q.outer, y0: q.cy + uy * 0.05 * q.outer, x1: q.cx + ux * 0.95 * q.outer, y1: q.cy + uy * 0.95 * q.outer };
  }
  const dot = pick.what === "corner" ? pick.dot : pick.what === "main" ? h.main : null;
  if (!dot) return null;
  if (pick.what === "main" && open) return { x0: dot.x - dot.px, y0: dot.y, x1: dot.x + (dot.maxAll - dot.px), y1: dot.y };
  const max = pick.what === "corner" ? dot.max : dot.maxAll;
  return { x0: dot.cx + dot.ux * MIN_DOT_PX, y0: dot.cy + dot.uy * MIN_DOT_PX, x1: dot.cx + (dot.ux * max) / dot.sinHalf, y1: dot.cy + (dot.uy * max) / dot.sinHalf };
}

export type CornerPick = { what: "pathtext"; handle: PathTextHandle } | { what: "balloon"; handle: BalloonHandle } | { what: "main" } | { what: "corner"; dot: CornerDot } | { what: "ratio" } | { what: "count" };

/** Which handle a press takes: a corner's own dot (when opened out), the ratio handle, or the main dot. */
export function hitCornerHandle(h: CornerHandles, x: number, y: number, expanded: boolean): CornerPick | null {
  const near = (q: { x: number; y: number } | null): number => (q ? Math.hypot(q.x - x, q.y - y) : Infinity);
  let best: CornerPick | null = null;
  let bestD = NODE_REACH_PX;
  const consider = (pick: CornerPick, d: number): void => {
    if (d <= bestD) {
      best = pick;
      bestD = d;
    }
  };
  for (const handle of h.balloon ?? []) consider({ what: "balloon", handle }, near(handle) - (handle.part === "tip" ? 1 : 0));
  for (const handle of h.pathText ?? []) consider({ what: "pathtext", handle }, near(handle));
  if (h.main) consider({ what: "main" }, near(h.main) - 2); // the main one wins a tie: it is the bigger
  if (expanded) for (const dot of h.corners) consider({ what: "corner", dot }, near(dot));
  if (h.ratio) consider({ what: "ratio" }, near(h.ratio));
  if (h.count) consider({ what: "count" }, near(h.count));
  return best;
}

/** What a text along a path's handle sets, as it reads over the handle (the names of Paragraph and box options). */
export const pathTextLabel = (part: PathTextHandle["part"], on: { start?: number; lift?: number }): string =>
  part === "along" ? `Start at ${Math.round((on.start ?? 0) * 100)}%` : `Off the path ${Math.round((on.lift ?? 0) * 100) / 100} em`;
