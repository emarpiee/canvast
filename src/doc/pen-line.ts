/**
 * Lines drawn with a pen (ADR 0037): a stroke is one item whatever its pen. It keeps its points and what the pen is (`StrokeObject.pen`), and
 * is drawn as the shape the pen makes of them: one outline whose width follows the pressure, the nib and the tapers, so it never shows
 * pieces or dots, however see-through it is. A pen that only lays an even line has no shape (`penShape` is null): the line is drawn as it is.
 * Everything is in the stroke's own units; nothing here knows the zoom.
 */
import { cosSin } from "../core/angle";
import { hexOf, isColour, stopsAt } from "./paint";
import type { PathObject, StrokeObject } from "./model";
import { strokePivot } from "./model";
import { type SubPath, geometryBounds } from "./path";

export const PEN_KINDS = ["fine", "pencil", "ink", "marker", "brush", "crayon", "watercolour", "highlighter", "dashed"] as const;
export type PenKind = (typeof PEN_KINDS)[number];
export const TAPERS = ["start", "end", "both"] as const;
export type Taper = (typeof TAPERS)[number];

/** What a stroke's pen is; every part but the kind is absent when it is the usual one. */
export interface PenLook {
  readonly kind: PenKind;
  /** The pressure at each point, 0 to 1 (absent: the same all along). */
  readonly p?: readonly number[];
  /** Thin at an end, or at both. */
  readonly taper?: Taper;
  /** How much the hand shakes, 1 to 100, and which shake it is. */
  readonly wobble?: number;
  readonly seed?: number;
  /** The way the nib is held, in radians (absent: half way between level and upright), for the pens that have one. */
  readonly nib?: number;
  /** A marker with a flat tip: broad across it, thin along it. */
  readonly flat?: true;
  /** Its colours from its start to its end (two to RAMP_MOST, each may be see-through), in place of the stroke's one. */
  readonly ramp?: readonly string[];
  /** As see-through as it was pressed lightly. */
  readonly fade?: true;
  /** One px of the screen when it was drawn, in the stroke's units: the grain of the paper is as big, and a saved pen's width is that many of them. */
  readonly px?: number;
}

export const RAMP_MOST = 8;
/** The colours of a line at `t`, 0 its start and 1 its end. */
export const rampAt = (ramp: readonly string[], t: number): string => hexOf(stopsAt(ramp.map((c, i) => ({ o: i / (ramp.length - 1), c })), t));
export const rampValid = (v: unknown): v is string[] => Array.isArray(v) && v.length >= 2 && v.length <= RAMP_MOST && v.every(isColour);

/** The pen of a stroke whose numbers are `k` times as many (scaled, or in another unit). */
export const scaledPen = (pen: PenLook | undefined, k: number): { pen?: PenLook } => (pen ? { pen: pen.px === undefined ? pen : { ...pen, px: pen.px * k } } : {});

const num = (v: unknown, lo: number, hi: number): boolean => typeof v === "number" && Number.isFinite(v) && v >= lo && v <= hi;
export function penValid(v: unknown, points: number): v is PenLook {
  if (typeof v !== "object" || v === null) return false;
  const p = v as Record<string, unknown>, opt = (k: string, ok: (x: unknown) => boolean): boolean => p[k] === undefined || ok(p[k]);
  return PEN_KINDS.includes(p["kind"] as PenKind) && opt("p", (x) => Array.isArray(x) && x.length === points && x.every((n) => num(n, 0, 1))) && opt("taper", (x) => TAPERS.includes(x as Taper))
    && opt("wobble", (x) => num(x, 0, 100)) && opt("seed", (x) => num(x, 0, 2 ** 31)) && opt("nib", (x) => num(x, -100, 100)) && opt("flat", (x) => x === true) && opt("ramp", rampValid) && opt("fade", (x) => x === true) && opt("px", (x) => num(x, Number.MIN_VALUE, 1e12));
}

/** Pens with a nib held at an angle, how much of their width is left along it, and those laid on grainy paper, and how rough their edge is. */
const NIB: Partial<Record<PenKind, number>> = { ink: 0.3, highlighter: 0.35 };
const ROUGH: Partial<Record<PenKind, number>> = { pencil: 0.22, crayon: 0.4 };
export const isGrainy = (k: PenKind): boolean => ROUGH[k] !== undefined;
const NIB_ANGLE = Math.PI / 4;
/** A turn sharper than this (its cosine) is a corner: the line is laid in two there, so its outside is round and whole. */
const CORNER = Math.cos((50 * Math.PI) / 180);
/** The most points a line's outline is worked out from. */
const MOST = 6000;

/** Deterministic noise in -1..1, smooth along `t`. */
function hash(i: number, seed: number): number {
  let h = (Math.imul(i | 0, 0x27d4eb2d) ^ Math.imul(seed | 0, 0x165667b1)) >>> 0;
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35) >>> 0;
  return ((h ^ (h >>> 16)) >>> 0) / 0x7fffffff - 1;
}
export function noise(t: number, seed: number): number {
  const i = Math.floor(t), f = t - i, s = f * f * (3 - 2 * f);
  return hash(i, seed) * (1 - s) + hash(i + 1, seed) * s;
}

/** How wide the pen is for a pressure (a share of its width). */
function pressed(kind: PenKind, p: number | undefined): number {
  switch (kind) {
    case "fine": return p === undefined ? 1 : 0.3 + 1.4 * p;
    case "ink": return p === undefined ? 1 : 0.45 + 1.1 * p;
    case "brush": return p === undefined ? 1 : Math.max(0.08, 2 * p);
    case "pencil": case "crayon": return p === undefined ? 1 : 0.7 + 0.6 * p;
    case "watercolour": return p === undefined ? 1 : 0.7 + 0.6 * p;
    default: return 1;
  }
}

/** The middle of the line with its width at each point, as the pen lays it: points no closer than needed, shaken, smoothed and tapered. */
function laid(o: { points: readonly number[]; width: number }, pen: PenLook): { x: number[]; y: number[]; r: number[]; corner: boolean[]; press: number[] } {
  const w = o.width, seed = pen.seed ?? 1, rough = isGrainy(pen.kind), n0 = o.points.length / 2, x: number[] = [], y: number[] = [], press: number[] = [], at: number[] = [];
  let long = 0;
  for (let i = 1; i < n0; i++) long += Math.hypot(o.points[2 * i]! - o.points[2 * i - 2]!, o.points[2 * i + 1]! - o.points[2 * i - 1]!);
  // (a rough or shaking edge needs points closer than the hand gave them)
  const step = rough || pen.wobble ? Math.max(w * (rough ? 0.3 : 0.6), long / MOST) : pen.ramp || pen.fade ? Math.max(w * 0.2, long / 60) : Infinity, least = Math.max(w * 0.02, long / MOST);
  const add = (px: number, py: number, pr: number): void => {
    const k = x.length - 1, d = k < 0 ? 0 : Math.hypot(px - x[k]!, py - y[k]!);
    if (k >= 0 && d < least) return;
    x.push(px), y.push(py), press.push(pr), at.push(k < 0 ? 0 : at[k]! + d);
  };
  const p = (i: number): number => pen.p?.[i] ?? 0.5;
  add(o.points[0]!, o.points[1]!, p(0));
  for (let i = 1; i < n0; i++) {
    const [ax, ay, bx, by] = [o.points[2 * i - 2]!, o.points[2 * i - 1]!, o.points[2 * i]!, o.points[2 * i + 1]!], d = Math.hypot(bx - ax, by - ay), m = Math.max(1, Math.ceil(d / step));
    for (let k = 1; k <= m; k++) add(ax + ((bx - ax) * k) / m, ay + ((by - ay) * k) / m, p(i - 1) + ((p(i) - p(i - 1)) * k) / m);
  }
  const n = x.length, dir = (i: number): [number, number] => {
    const a = Math.max(0, i - 1), b = Math.min(n - 1, i + 1), dx = x[b]! - x[a]!, dy = y[b]! - y[a]!, l = Math.hypot(dx, dy) || 1;
    return [dx / l, dy / l];
  };
  const corner = x.map((_, i) => {
    if (i === 0 || i === n - 1) return false;
    const ax = x[i]! - x[i - 1]!, ay = y[i]! - y[i - 1]!, bx = x[i + 1]! - x[i]!, by = y[i + 1]! - y[i]!;
    return ax * bx + ay * by < CORNER * Math.hypot(ax, ay) * Math.hypot(bx, by);
  });
  if (pen.wobble) {
    const amp = (pen.wobble / 100) * Math.max(w, Math.min(long * 0.02, w * 6)), [nx, ny]: [number[], number[]] = [[], []];
    for (let i = 0; i < n; i++) {
      const [ux, uy] = dir(i), t = at[i]! / (w * 5), off = (noise(t, seed) * 0.7 + noise(t * 2.7, seed + 7) * 0.3) * amp;
      nx.push(x[i]! - uy * off), ny.push(y[i]! + ux * off);
    }
    for (let i = 0; i < n; i++) (x[i] = nx[i]!), (y[i] = ny[i]!);
  }
  const thin = NIB[pen.kind] ?? (pen.kind === "marker" && pen.flat ? 0.35 : undefined), nib = pen.nib ?? NIB_ANGLE;
  const f = x.map((_, i) => {
    const [ux, uy] = dir(i), across = thin === undefined ? 1 : thin + (1 - thin) * Math.abs(Math.sin(Math.atan2(uy, ux) - nib));
    return pressed(pen.kind, pen.p ? press[i] : undefined) * across;
  });
  // the width changes smoothly along the line, past its corners too: both ways, so it neither lags nor leads
  const ease = (i: number, from: number): number => { const k = 1 - Math.exp(-Math.abs(at[i]! - at[from]!) / (w * 0.9)); return k; };
  for (let i = 1; i < n; i++) f[i] = f[i - 1]! + (f[i]! - f[i - 1]!) * ease(i, i - 1);
  for (let i = n - 2; i >= 0; i--) f[i] = f[i + 1]! + (f[i]! - f[i + 1]!) * ease(i, i + 1);
  const total = at[n - 1]!, taper = pen.taper ?? (pen.kind === "brush" ? "both" : undefined), reach = Math.min(total * (taper === "both" ? 0.45 : 0.8), w * 14);
  const end = (d: number): number => (reach > 0 ? Math.max(0.03, Math.sin((Math.PI / 2) * Math.min(1, d / reach))) : 1);
  const r = f.map((v, i) => (w / 2) * v * (taper === "start" || taper === "both" ? end(at[i]!) : 1) * (taper === "end" || taper === "both" ? end(total - at[i]!) : 1));
  return { x, y, r, corner, press };
}

/** A closed outline of points, smooth through them (`soft`) or straight between. */
function outline(p: readonly number[], soft: boolean): SubPath {
  const n = p.length / 2, out: number[] = [];
  for (let i = 0; i < n; i++) {
    const a = 2 * ((i + n - 1) % n), b = 2 * ((i + 1) % n), x = p[2 * i]!, y = p[2 * i + 1]!, hx = soft ? (p[b]! - p[a]!) / 6 : 0, hy = soft ? (p[b + 1]! - p[a + 1]!) / 6 : 0;
    out.push(x, y, x - hx, y - hy, x + hx, y + hy);
  }
  return { n: out, closed: true };
}

/** The outlines of a line: one from corner to corner, all the same way round, so together (non-zero) they are one whole. `k`: this share of its width. */
function outlines(l: ReturnType<typeof laid>, pen: PenLook, width: number, k = 1): SubPath[] {
  const out: SubPath[] = [], n = l.x.length, seed = pen.seed ?? 1, rough = (ROUGH[pen.kind] ?? 0) * (k < 1 ? 1.6 : 1), butt = pen.kind === "highlighter" || (pen.kind === "marker" && !!pen.flat);
  if (n === 1) {
    const ring = Array.from({ length: 16 }, (_, i) => [l.x[0]! + l.r[0]! * k * Math.cos((i * Math.PI) / 8), l.y[0]! + l.r[0]! * k * Math.sin((i * Math.PI) / 8)]).flat();
    return [outline(ring, true)];
  }
  for (let from = 0; from < n - 1; ) {
    let to = from + 1;
    while (to < n - 1 && !l.corner[to]) to++;
    const left: number[] = [], right: number[] = [], way = (i: number): [number, number] => {
      const a = Math.max(from, i - 1), b = Math.min(to, i + 1), dx = l.x[b]! - l.x[a]!, dy = l.y[b]! - l.y[a]!, s = Math.hypot(dx, dy) || 1;
      return [dx / s, dy / s];
    };
    for (let i = from; i <= to; i++) {
      const [ux, uy] = way(i), r = l.r[i]! * k, e = (side: number): number => (rough ? r * (1 + rough * noise(i * 0.9, seed + side)) : r), [a, b] = [e(11), e(23)];
      left.push(l.x[i]! + uy * a, l.y[i]! - ux * a);
      right.push(l.x[i]! - uy * b, l.y[i]! + ux * b);
    }
    /** The round end at point `i`, going on from the line's way there (or back from it). */
    const cap = (i: number, back: boolean): number[] => {
      const [ux, uy] = way(i), r = l.r[i]! * k, a0 = Math.atan2(back ? ux : -ux, back ? -uy : uy);
      if ((butt && (i === 0 || i === n - 1)) || r < width * 0.02) return [];
      return Array.from({ length: 5 }, (_, j) => { const a = a0 + (Math.PI * (j + 1)) / 6; return [l.x[i]! + r * Math.cos(a), l.y[i]! + r * Math.sin(a)]; }).flat();
    };
    const whole = [...left, ...cap(to, false)];
    for (let i = right.length - 2; i >= 0; i -= 2) whole.push(right[i]!, right[i + 1]!);
    whole.push(...cap(from, true));
    out.push(outline(whole, !rough && !(butt && left.length < 6)));
    from = to;
  }
  return out;
}

const alpha = (c: string, a: number): string => `${c.slice(0, 7)}${Math.round(a * (c.length === 9 ? parseInt(c.slice(7), 16) : 255)).toString(16).padStart(2, "0")}`;

interface Made { readonly pen: PenLook; readonly width: number; readonly rot: number | undefined; readonly sub: readonly SubPath[]; readonly core?: readonly SubPath[]; /** The middle of the line and its width there, with how far along and how hard it was pressed. */ readonly mid?: { x: number[]; y: number[]; r: number[]; t: number[]; press: number[] } }
/** By the points, which a stroke keeps while it is moved, recoloured or shown as it would be. */
const made = new WeakMap<readonly number[], Made>();
const shapes = new WeakMap<StrokeObject, PathObject>();

/** The line of the stroke itself is what is drawn: its pen has nothing to say about its width or look. */
const isPlain = (pen: PenLook): boolean => (pen.kind === "fine" || (pen.kind === "marker" && !pen.flat)) && !pen.p && !pen.taper && !pen.wobble && !pen.ramp && !pen.fade;

const MOST_COLOURS = 120;
/** The middle of a laid line, at no more places than its colours need. */
function middle(l: ReturnType<typeof laid>, turned: (subs: SubPath[]) => SubPath[]): NonNullable<Made["mid"]> {
  const n = l.x.length, every = Math.max(1, Math.ceil(n / MOST_COLOURS)), at = [0];
  for (let i = 1; i < n; i++) at.push(at[i - 1]! + Math.hypot(l.x[i]! - l.x[i - 1]!, l.y[i]! - l.y[i - 1]!));
  const keep = l.x.map((_, i) => i).filter((i) => i % every === 0 || i === n - 1), long = at[n - 1]! || 1;
  const { n: p } = turned([{ n: keep.flatMap((i) => [l.x[i]!, l.y[i]!, l.x[i]!, l.y[i]!, l.x[i]!, l.y[i]!]), closed: false }])[0]!;
  return { x: keep.map((_, k) => p[6 * k]!), y: keep.map((_, k) => p[6 * k + 1]!), r: keep.map((i) => l.r[i]!), t: keep.map((i) => at[i]! / long), press: keep.map((i) => l.press[i]!) };
}
/** The shape of a line with its colours along it: a gradient while the line is nearly straight, else laid place by place (render/along.ts). */
function alongIt(shape: PathObject, mid: NonNullable<Made["mid"]>, pen: PenLook, color: string): PathObject {
  const c = mid.t.map((t, i) => { const own = pen.ramp ? rampAt(pen.ramp, t) : color; return pen.fade ? alpha(own, pen.p ? mid.press[i]! : 1) : own; }), n = c.length;
  const dx = mid.x[n - 1]! - mid.x[0]!, dy = mid.y[n - 1]! - mid.y[0]!, l2 = dx * dx + dy * dy, l = Math.sqrt(l2);
  const straight = typeof shape.fill === "string" && shape.stroke === null && !shape.grain && l2 > 0 && mid.x.every((x, i) => Math.abs((x - mid.x[0]!) * dy - (mid.y[i]! - mid.y[0]!) * dx) / l < l * 0.08);
  if (!straight) return { ...shape, along: { x: mid.x, y: mid.y, r: mid.r, c } };
  const b = geometryBounds(shape.sub), w = b.maxX - b.minX || 1, h = b.maxY - b.minY || 1, every = Math.ceil(n / 30), stops: Array<{ o: number; c: string }> = [];
  for (let i = 0; i < n; i++) {
    if (i % every && i !== n - 1) continue;
    const o = Math.min(1, Math.max(0, ((mid.x[i]! - mid.x[0]!) * dx + (mid.y[i]! - mid.y[0]!) * dy) / l2));
    stops.push({ o: Math.max(o, stops.at(-1)?.o ?? 0), c: c[i]! });
  }
  return { ...shape, fill: { type: "linear", x0: (mid.x[0]! - b.minX) / w, y0: (mid.y[0]! - b.minY) / h, x1: (mid.x[n - 1]! - b.minX) / w, y1: (mid.y[n - 1]! - b.minY) / h, stops } };
}

/** A stroke as the shape its pen makes of it, the same item in all else; null: it is the plain line. */
export function penShape(o: StrokeObject): PathObject | null {
  const pen = o.pen;
  if (!pen || isPlain(pen)) return null;
  const had = shapes.get(o);
  if (had) return had;
  let m = made.get(o.points);
  if (!m || m.pen !== pen || m.width !== o.width || m.rot !== o.rot) {
    const l = laid(o, pen), dashed = pen.kind === "dashed";
    const centre = (): SubPath[] => [{ n: l.x.flatMap((x, i) => [x, l.y[i]!, x, l.y[i]!, x, l.y[i]!]), closed: false }];
    const pv = o.rot ? strokePivot(o) : null, { c, s } = cosSin(o.rot ?? 0);
    const turned = (subs: SubPath[]): SubPath[] => (pv ? subs.map((q) => ({ closed: q.closed, n: q.n.map((v, i) => { const dx = (i % 2 ? q.n[i - 1]! : v) - pv.x, dy = (i % 2 ? v : q.n[i + 1]!) - pv.y; return i % 2 ? pv.y + s * dx + c * dy : pv.x + c * dx - s * dy; }) })) : subs);
    // (where a pencil is pressed harder a darker line lies in the middle of it)
    const core = isGrainy(pen.kind) ? turned(outlines({ ...l, r: l.r.map((r, i) => r * Math.min(1, 0.25 + 0.9 * (pen.p ? l.press[i]! : 0.5))) }, { ...pen, seed: (pen.seed ?? 1) + 101 }, o.width, 0.8)) : undefined;
    m = { pen, width: o.width, rot: o.rot, sub: turned(dashed ? centre() : outlines(l, pen, o.width)), ...(core ? { core } : {}), ...(pen.ramp || pen.fade ? { mid: middle(l, turned) } : {}) };
    made.set(o.points, m);
  }
  const { points: _p, width: _w, color, rot: _r, pen: _pen, kind: _k, ...rest } = o;
  const water = pen.kind === "watercolour", line = pen.kind === "dashed";
  const shape: PathObject = {
    ...rest, kind: "path", sub: m.sub, fill: line ? null : water ? alpha(color, 0.45) : color, stroke: line ? color : water ? alpha(color, 0.5) : null, width: line ? o.width : water ? o.width * 0.1 : o.width * 1e-3,
    ...(line ? { dash: [2.5, 1.8] as const, cap: "butt" as const } : {}),
    ...(m.core ? { grain: { size: (pen.px ?? o.width / 12) * (pen.kind === "crayon" ? 1.4 : 1), seed: pen.seed ?? 1, core: m.core, coarse: pen.kind === "crayon" } } : {}),
  };
  const coloured = m.mid ? alongIt(shape, m.mid, pen, color) : shape;
  shapes.set(o, coloured);
  return coloured;
}
