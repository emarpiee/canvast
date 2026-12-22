/**
 * Painting assistants as the original has them: guides placed on the painting (rulers, vanishing points) that a stroke can snap to. Each
 * assistant is points (its handles, which assistants can share) and what the original shares between an assistant's copies (snapping
 * on, locked, limited to an area, its own colour, its editor's offset, its kind's values). Only the handles and the list are undone, as
 * the original's undo keeps them; the rest stays as set.
 *
 * Coordinates are the painting's px; drawing is in the view's px (lines a screen pixel or two wide at any zoom, as the original's).
 */

export type Pt = [number, number];

export type AssistantKind = "twoPoint" | "concentricEllipse" | "curvilinear" | "ellipse" | "fisheyePoint" | "infiniteRuler" | "parallelRuler" | "perspective" | "perspectiveEllipse" | "ruler" | "spline" | "vanishingPoint";
/** The kinds by name, sorted by name as the original's Add list. */
export const ASSISTANT_KINDS: ReadonlyArray<readonly [AssistantKind, string]> = [
  ["twoPoint", "2 Point Perspective"],
  ["concentricEllipse", "Concentric Ellipse"],
  ["curvilinear", "Curvilinear Perspective"],
  ["ellipse", "Ellipse"],
  ["fisheyePoint", "Fish Eye Point"],
  ["infiniteRuler", "Infinite Ruler"],
  ["parallelRuler", "Parallel Ruler"],
  ["perspective", "Perspective"],
  ["perspectiveEllipse", "Perspective Ellipse"],
  ["ruler", "Ruler"],
  ["spline", "Spline"],
  ["vanishingPoint", "Vanishing Point"],
];
/** The kinds made of an ellipse: two ends of an axis and a point on it. */
export const ELLIPSE_KINDS: readonly AssistantKind[] = ["ellipse", "concentricEllipse", "fisheyePoint"];
/** The kinds that can be limited to an area (Limit assistant to area shows for these). */
export const LOCAL_KINDS: readonly AssistantKind[] = ["vanishingPoint", "parallelRuler", "twoPoint"];

/** One assistant: its kind and its handles (indices into the layout's points). */
export interface AssistItem {
  id: string;
  kind: AssistantKind;
  h: number[];
  side: number[];
}
/** The assistants of a painting, as undo keeps them. */
export interface AssistLayout {
  points: Pt[];
  list: AssistItem[];
}
/** What the original shares between an assistant's copies: not undone. */
export interface AssistShared {
  snap: boolean;
  locked: boolean;
  local: boolean;
  custom: boolean;
  /** #rrggbbaa */
  customColour: string;
  /** The editor's place from its usual one, painting px. */
  offset: Pt;
  subdivisions: number;
  minorSubdivisions: number;
  fixed: boolean;
  fixedLength: number;
  /** Vanishing point: an angle between reference lines, degrees. */
  density: number;
  /** 2 point perspective: how close its grid lines are, 0.1 to 4. */
  gridDensity: number;
  /** 2 point perspective: Enable vertical ruler. */
  vertical: boolean;
}
/** The original's default colour for assistants (and for a custom colour). */
export const ASSIST_COLOUR = "#b0b0b0ff";
export const SHARED_DEFAULTS: AssistShared = { snap: true, locked: false, local: false, custom: false, customColour: ASSIST_COLOUR, offset: [0, 0], subdivisions: 0, minorSubdivisions: 0, fixed: false, fixedLength: 0, density: 15, gridDensity: 1, vertical: true };

export const emptyLayout = (): AssistLayout => ({ points: [], list: [] });
export const cloneLayout = (l: AssistLayout): AssistLayout => ({ points: l.points.map((q) => [q[0], q[1]]), list: l.list.map((a) => ({ ...a, h: [...a.h], side: [...a.side] })) });

const num = (v: unknown, d: number, lo = -Infinity, hi = Infinity): number => (typeof v === "number" && Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : d);
const colour = (v: unknown, d: string): string => (typeof v === "string" && /^#[0-9a-f]{8}$/i.test(v) ? v.toLowerCase() : typeof v === "string" && /^#[0-9a-f]{6}$/i.test(v) ? `${v.toLowerCase()}ff` : d);
export function cleanShared(v: Partial<Record<keyof AssistShared, unknown>> | undefined): AssistShared {
  const o = v ?? {}, d = SHARED_DEFAULTS;
  const off = Array.isArray(o.offset) ? (o.offset as unknown[]) : [];
  return {
    snap: o.snap !== false,
    locked: o.locked === true,
    local: o.local === true,
    custom: o.custom === true,
    customColour: colour(o.customColour, d.customColour),
    offset: [num(off[0], 0), num(off[1], 0)],
    subdivisions: Math.round(num(o.subdivisions, d.subdivisions, 0, 100)),
    minorSubdivisions: Math.round(num(o.minorSubdivisions, d.minorSubdivisions, 0, 5)),
    fixed: o.fixed === true,
    fixedLength: num(o.fixedLength, d.fixedLength, 0),
    density: num(o.density, d.density, 1, 180),
    gridDensity: num(o.gridDensity, d.gridDensity, 0.1, 4),
    vertical: o.vertical !== false,
  };
}

/** A painting's assistants as a file and the command keep them: the layout with each assistant's shared values beside it. */
export interface AssistFile {
  points: Pt[];
  list: Array<AssistItem & Partial<AssistShared>>;
}
let made = 0;
export const newAssistId = (): string => `a${Date.now().toString(36)}${(++made).toString(36)}`;
/** A file's or a command's assistants, checked: points that are numbers, kinds this app knows, handles that exist and as many as the kind needs. */
export function readAssistants(v: unknown): { layout: AssistLayout; shared: Map<string, AssistShared> } | string {
  const o = v && typeof v === "object" ? (v as Record<string, unknown>) : null;
  if (!o || !Array.isArray(o["points"]) || !Array.isArray(o["list"])) return '"assistants" is { points: [[x, y], …], list: [{ kind, h: [point indices], side: […] }, …] }.';
  const points: Pt[] = [];
  for (const q of o["points"] as unknown[]) {
    if (!Array.isArray(q) || typeof q[0] !== "number" || typeof q[1] !== "number" || !Number.isFinite(q[0]) || !Number.isFinite(q[1])) return "Each point is [x, y], numbers.";
    points.push([q[0], q[1]]);
  }
  const list: AssistItem[] = [], shared = new Map<string, AssistShared>(), kinds = new Set(ASSISTANT_KINDS.map((k) => k[0]));
  for (const a of (o["list"] as unknown[]).slice(0, 200)) {
    const r = a && typeof a === "object" ? (a as Record<string, unknown>) : null;
    if (!r || !kinds.has(r["kind"] as AssistantKind)) return `An assistant's kind is one of: ${[...kinds].join(", ")}.`;
    const idx = (x: unknown): number[] | null => (Array.isArray(x) && x.every((i) => Number.isInteger(i) && i >= 0 && i < points.length) ? (x as number[]) : null);
    const h = idx(r["h"]), side = idx(r["side"] ?? []);
    if (!h || !side) return "An assistant's handles (h, side) are indices of its points.";
    const kind = r["kind"] as AssistantKind, sh = cleanShared(r as Partial<Record<keyof AssistShared, unknown>>);
    if (!sh.local || !LOCAL_KINDS.includes(kind)) sh.local = false;
    if (h.length !== handlesOf(kind, sh.local)) return `A ${kindName(kind)} has ${handlesOf(kind, sh.local)} handles.`;
    let id = typeof r["id"] === "string" && /^[\w-]{1,40}$/.test(r["id"]) ? r["id"] : newAssistId();
    while (shared.has(id)) id = newAssistId();
    const item: AssistItem = { id, kind, h: [...h], side: [...side] };
    // (a perspective's side handles are its sides' middles: made when missing)
    if (kind === "perspective" && item.side.length !== 4) {
      item.side = [0, 1, 2, 3].map((k) => points.length + k);
      points.push([0, 0], [0, 0], [0, 0], [0, 0]);
    }
    list.push(item);
    shared.set(id, sh);
  }
  for (const a of list) followPerspective({ points, list }, a);
  return { layout: { points, list }, shared };
}
export function writeAssistants(l: AssistLayout, shared: ReadonlyMap<string, AssistShared>): AssistFile {
  return { points: l.points.map((q) => [q[0], q[1]]), list: l.list.map((a) => ({ ...a, h: [...a.h], side: [...a.side], ...(shared.get(a.id) ?? SHARED_DEFAULTS) })) };
}

export const kindName = (k: AssistantKind): string => ASSISTANT_KINDS.find((x) => x[0] === k)?.[1] ?? k;
/** How many handles the kind is made of (a limited one has two more, its area's corners). */
export function handlesOf(k: AssistantKind, local: boolean): number {
  if (k === "vanishingPoint") return local ? 3 : 1;
  if (k === "parallelRuler") return local ? 4 : 2;
  if (k === "twoPoint") return local ? 5 : 3;
  if (ELLIPSE_KINDS.includes(k)) return 3;
  if (k === "spline" || k === "perspective" || k === "perspectiveEllipse") return 4;
  return 2;
}

// ---- geometry

const sub = (a: Pt, b: Pt): Pt => [a[0] - b[0], a[1] - b[1]];
const len = (a: Pt): number => Math.hypot(a[0], a[1]);
/** The point on the infinite line through a and b nearest to pt. */
function onLine(a: Pt, b: Pt, pt: Pt): Pt {
  const dx = b[0] - a[0], dy = b[1] - a[1], dx2 = dx * dx, dy2 = dy * dy, inv = 1 / (dx2 + dy2);
  return [(dx2 * pt[0] + dy2 * a[0] + dx * dy * (pt[1] - a[1])) * inv, (dx2 * a[1] + dy2 * pt[1] + dx * dy * (pt[0] - a[0])) * inv];
}
/** The point on the segment from a to b nearest to pt (its ends past them). */
function onSegment(a: Pt, b: Pt, pt: Pt): Pt {
  const u = sub(b, a), n = len(u);
  if (n === 0) return pt;
  const t = ((pt[0] - a[0]) * u[0] + (pt[1] - a[1]) * u[1]) / n;
  if (t < 0) return a;
  if (t > n) return b;
  return [a[0] + (u[0] / n) * t, a[1] + (u[1] / n) * t];
}
/** The point nearest to `point` on the ray from `start` at a multiple of `angle` (15° unless given), as the original's nice angles. */
export function niceAngle(point: Pt, start: Pt, angle = (2 * Math.PI) / 24): Pt {
  const v = sub(point, start);
  let a = Math.atan2(v[1], v[0]);
  if (a < 0) a += 2 * Math.PI;
  const c = Math.floor(a / angle + 0.5) * angle, l = len(v);
  return [start[0] + l * Math.cos(c), start[1] + l * Math.sin(c)];
}

/** An assistant as its geometry reads it: its points in order, its side points, its shared values. */
export interface Placed {
  item: AssistItem;
  pts: Pt[];
  side: Pt[];
  sh: AssistShared;
}
export const placed = (l: AssistLayout, a: AssistItem, sh: AssistShared): Placed => ({ item: a, pts: a.h.map((i) => l.points[i]!), side: a.side.map((i) => l.points[i]!), sh });
export const isComplete = (a: Placed): boolean => a.pts.length >= handlesOf(a.item.kind, a.sh.local);

/** Where the assistant's editor goes when not moved: its middle or its point, as the original's. */
export function defaultEditor(a: Placed): Pt {
  const p = a.pts;
  if (a.item.kind === "spline" && p.length >= 4) return bezierAt(0.5, p[0]!, p[2]!, p[3]!, p[1]!);
  // (a perspective's: the middle of its four corners)
  if ((a.item.kind === "perspective" || a.item.kind === "perspectiveEllipse") && p.length >= 4) return [(p[0]![0] + p[1]![0] + p[2]![0] + p[3]![0]) / 4, (p[0]![1] + p[1]![1] + p[2]![1] + p[3]![1]) / 4];
  // (a 2 point perspective's: its centre of vision)
  if (a.item.kind === "twoPoint") return p[2] ?? p[0] ?? [0, 0];
  if (a.item.kind === "ruler" || a.item.kind === "parallelRuler" || a.item.kind === "curvilinear" || ELLIPSE_KINDS.includes(a.item.kind)) return p.length > 1 ? [(p[0]![0] + p[1]![0]) / 2, (p[0]![1] + p[1]![1]) / 2] : (p[0] ?? [0, 0]);
  return p[0] ?? [0, 0];
}
export const editorAt = (a: Placed): Pt => {
  const d = defaultEditor(a);
  return [d[0] + a.sh.offset[0], d[1] + a.sh.offset[1]];
};
/** The area a limited assistant works in (null: everywhere). */
export function localRect(a: Placed): { x0: number; y0: number; x1: number; y1: number } | null {
  if (!a.sh.local) return null;
  const [i, j] = a.item.kind === "vanishingPoint" ? [1, 2] : a.item.kind === "parallelRuler" ? [2, 3] : a.item.kind === "twoPoint" ? [3, 4] : [-1, -1];
  const p = a.pts[i], q = a.pts[j];
  if (!p || !q) return null;
  return { x0: Math.min(p[0], q[0]), y0: Math.min(p[1], q[1]), x1: Math.max(p[0], q[0]), y1: Math.max(p[1], q[1]) };
}
const inRect = (r: { x0: number; y0: number; x1: number; y1: number }, p: Pt): boolean => p[0] >= r.x0 && p[0] <= r.x1 && p[1] >= r.y0 && p[1] <= r.y1;

/** What a stroke learns about an assistant as it goes: whether it has been inside the assistant's area yet. */
export interface RunState {
  inside: boolean;
  /** A spline: where it last snapped on its curve, and the stroke that was (it stays near there while the stroke goes on). */
  t?: number;
  begin?: Pt;
  /** A perspective: the grid line the stroke keeps to, once chosen. */
  line?: [Pt, Pt];
  /** A 2 point perspective: the vanishing point (2: the vertical) the stroke last kept to. */
  last?: number;
}

/** Where the assistant takes `pt` (null: it does not snap there), the stroke having begun at `begin`, as the original's; `any`: the
 *  stroke is not yet kept to one assistant (a perspective may still change its grid line). */
export function adjustPosition(a: Placed, pt: Pt, begin: Pt, threshold: number, run: RunState, any = true): Pt | null {
  if (!isComplete(a)) return null;
  const p = a.pts;
  if (a.item.kind === "twoPoint") return onTwoPoint(a, pt, begin, any, threshold, run);
  const local = localRect(a);
  if (local) {
    if (inRect(local, pt)) run.inside = true;
    else if (!run.inside) return null;
  }
  switch (a.item.kind) {
    case "ruler":
      return onSegment(p[0]!, p[1]!, pt);
    case "infiniteRuler":
      // (some movement allowed before it snaps)
      if (len(sub(pt, begin)) < threshold) return begin;
      return onLine(p[0]!, p[1]!, pt);
    case "parallelRuler": {
      const d = sub(begin, p[0]!);
      return onLine(begin, [p[1]![0] + d[0], p[1]![1] + d[1]], pt);
    }
    case "vanishingPoint":
      return onLine(p[0]!, begin, pt);
    case "ellipse":
      return ellipseOf(p[0]!, p[1]!, p[2]!).project(pt);
    case "concentricEllipse":
      return concentric(p, pt, begin);
    case "fisheyePoint":
      return fisheye(p, pt, begin);
    case "spline":
      return onSpline(p, pt, begin, run);
    case "perspective":
      return onPerspective(p, pt, begin, any, threshold, run);
    case "curvilinear": {
      // (round the circle through its vanishing points and where the stroke began)
      const c = curvilinearCircle(p[0]!, p[1]!, begin), r = len(sub(begin, c)), d = sub(pt, c), l = len(d);
      return l ? [c[0] + (d[0] / l) * r, c[1] + (d[1] / l) * r] : null;
    }
    case "perspectiveEllipse": {
      const e = perspectiveEllipse(p);
      return e.ellipse ? e.ellipse.project(pt) : null;
    }
  }
}
/** A straight line's two ends as the assistant takes them (null: it does not snap there), as the original's. */
export function adjustLine(a: Placed, pt: Pt, begin: Pt, run: RunState): [Pt, Pt] | null {
  if (!isComplete(a)) return null;
  const p = a.pts;
  switch (a.item.kind) {
    case "ruler":
      return [onSegment(p[0]!, p[1]!, pt), onSegment(p[0]!, p[1]!, begin)];
    case "infiniteRuler":
      return [onLine(p[0]!, p[1]!, pt), onLine(p[0]!, p[1]!, begin)];
    case "ellipse": {
      const e = ellipseOf(p[0]!, p[1]!, p[2]!);
      return [e.project(pt), e.project(begin)];
    }
    case "parallelRuler":
    case "vanishingPoint":
    case "concentricEllipse": {
      const q = adjustPosition(a, pt, begin, 0, run);
      return q ? [q, begin] : null;
    }
    case "perspective": {
      const q = onPerspective(p, pt, begin, true, 0, run);
      return q ? [q, begin] : null;
    }
    case "twoPoint": {
      const q = onTwoPoint(a, pt, begin, true, 0, run);
      return q ? [q, begin] : null;
    }
    // (lines do not snap to these, as the original's)
    case "curvilinear":
    case "perspectiveEllipse":
    case "fisheyePoint":
    case "spline":
      return null;
  }
}

/** An ellipse from the two ends of an axis and a point on it, as the original's: its middle, its turn, its two semi-axes (b ≤ 0: none). */
export interface EllipseFit {
  c: Pt;
  ang: number;
  a: number;
  b: number;
  valid: boolean;
  /** A point taken to the ellipse along the line from its middle (unchanged when there is no ellipse). */
  project(pt: Pt): Pt;
  /** The box round it, roughly, as the original's. */
  box(): Rect;
}
export function ellipseOf(p1: Pt, p2: Pt, p3: Pt): EllipseFit {
  const a = len(sub(p1, p2)) / 2, c: Pt = [(p1[0] + p2[0]) / 2, (p1[1] + p2[1]) / 2], ang = Math.atan2(p2[1] - p1[1], p2[0] - p1[0]);
  const cs = Math.cos(ang), sn = Math.sin(ang);
  const toLocal = (q: Pt): Pt => {
    const d = sub(q, c);
    return [d[0] * cs + d[1] * sn, -d[0] * sn + d[1] * cs];
  };
  const toWorld = (q: Pt): Pt => [c[0] + q[0] * cs - q[1] * sn, c[1] + q[0] * sn + q[1] * cs];
  const q = toLocal(p3), div = 1 - (q[0] * q[0]) / (a * a);
  const valid = div > 0 && a > 0;
  const b = valid ? Math.sqrt((q[1] * q[1]) / div) : -1;
  return {
    c,
    ang,
    a,
    b,
    valid,
    project(pt: Pt): Pt {
      if (a <= 0 || b <= 0) return pt;
      const l = toLocal(pt), d = Math.sqrt(a * a * l[1] * l[1] + b * b * l[0] * l[0]);
      if (d <= 0) return toWorld([a, 0]);
      return toWorld([(a * b * l[0]) / d, (a * b * l[1]) / d]);
    },
    box(): Rect {
      const k = (0.5 * b) / a, d: Pt = [(p2[1] - p1[1]) * k, -(p2[0] - p1[0]) * k];
      const xs = [p1[0] + d[0], p1[0] - d[0], p2[0] + d[0], p2[0] - d[0]], ys = [p1[1] + d[1], p1[1] - d[1], p2[1] + d[1], p2[1] - d[1]];
      return { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) };
    },
  };
}
/** A concentric ellipse: the ellipse grown or shrunk about its middle to pass where the stroke began. */
function concentricFor(p: readonly Pt[], at: Pt): EllipseFit {
  const e = ellipseOf(p[0]!, p[1]!, p[2]!), on = e.project(at), r = len(sub(at, e.c)) / len(sub(on, e.c));
  const grow = (q: Pt): Pt => [e.c[0] + (q[0] - e.c[0]) * r, e.c[1] + (q[1] - e.c[1]) * r];
  return ellipseOf(grow(p[0]!), grow(p[1]!), grow(p[2]!));
}
const concentric = (p: readonly Pt[], pt: Pt, begin: Pt): Pt => concentricFor(p, begin).project(pt);
/** A fish eye point: the ellipse through where the stroke began on the same axis, or on the axis' halves past either end. */
function fisheye(p: readonly Pt[], pt: Pt, begin: Pt): Pt | null {
  if (!ellipseOf(p[0]!, p[1]!, p[2]!).valid) return null;
  const [h0, h1] = [p[0]!, p[1]!];
  for (const [m1, m2] of [[h0, h1], [h1, [2 * h1[0] - h0[0], 2 * h1[1] - h0[1]]], [h0, [2 * h0[0] - h1[0], 2 * h0[1] - h1[1]]]] as Array<[Pt, Pt]>) {
    const e = ellipseOf(m1, m2, begin);
    if (e.valid) return e.project(pt);
  }
  return null;
}
/** The cubic curve from p0 to p3 with p1 and p2 its handles, at t. */
export function bezierAt(t: number, p0: Pt, p1: Pt, p2: Pt, p3: Pt): Pt {
  const u = 1 - t, a = u * u * u, b = 3 * u * u * t, c = 3 * u * t * t, d = t * t * t;
  return [a * p0[0] + b * p1[0] + c * p2[0] + d * p3[0], a * p0[1] + b * p1[1] + c * p2[1] + d * p3[1]];
}
/** Where on a spline (its ends the first two handles, its handles the last two) a point is nearest, as the original's: from the whole curve
 *  at a stroke's start, then within a tenth of the curve of where it was, so a stroke does not jump to another part of it. */
function onSpline(p: readonly Pt[], pt: Pt, begin: Pt, run: RunState): Pt {
  const [p0, p3, p1, p2] = [p[0]!, p[1]!, p[2]!, p[3]!];
  const d = (t: number): number => {
    const q = bezierAt(t, p0, p1, p2, p3);
    return (q[0] - pt[0]) ** 2 + (q[1] - pt[1]) ** 2;
  };
  const golden = (lo: number, hi: number, tol: number, iters: number): number => {
    const r = 1 - 2 / (1 + Math.sqrt(5));
    let x0 = 0, x1 = r, x2 = 1 - r, x3 = 1;
    const at = (x: number): number => x * (hi - lo) + lo;
    let f1 = d(at(x1)), f2 = d(at(x2));
    for (let i = 0; Math.abs(at(x2) - at(x1)) > tol && i < iters; i++) {
      if (f1 < f2) {
        x3 = x2;
        x2 = x1;
        f2 = f1;
        x1 = x0 + (x3 - x2);
        f1 = d(at(x1));
      } else {
        x0 = x1;
        x1 = x2;
        f1 = f2;
        x2 = x0 + (x3 - x1);
        f2 = d(at(x2));
      }
    }
    return (at(x1) + at(x2)) / 2;
  };
  let t: number;
  if (run.begin && run.begin[0] === begin[0] && run.begin[1] === begin[1] && run.t !== undefined) {
    t = golden(Math.max(0, Math.min(1, run.t - 0.1)), Math.max(0, Math.min(1, run.t + 0.1)), 1e-6, 100);
  } else {
    // (the nearest point of the whole curve: the best of many samples, then narrowed round it)
    let best = 0, bd = Infinity;
    for (let i = 0; i <= 200; i++) {
      const v = d(i / 200);
      if (v < bd) {
        bd = v;
        best = i / 200;
      }
    }
    t = golden(Math.max(0, best - 1 / 200), Math.min(1, best + 1 / 200), 1e-9, 200);
  }
  run.t = t;
  run.begin = [begin[0], begin[1]];
  return bezierAt(t, p0, p1, p2, p3);
}

/** The snapping of the assistants together, as the original's decoration: the nearest that can snap, or the one a stroke chose first. */
// ---- 2 point perspective

/** The frame a 2 point perspective is worked out in, as the original's: its centre of vision at the origin, its horizon level; and the
 *  distance of its station points from the horizon (NaN: its centre is not between its vanishing points). */
export function twoPointFrame(a: Pt, b: Pt, c: Pt): { to(p: Pt): Pt; from(p: Pt): Pt; size: number } {
  const ang = Math.atan2(-(b[1] - a[1]), b[0] - a[0]), cs = Math.cos(ang), sn = Math.sin(ang);
  const to = (p: Pt): Pt => {
    const x = p[0] - c[0], y = p[1] - c[1];
    return [x * cs - y * sn, x * sn + y * cs];
  };
  const from = (q: Pt): Pt => [q[0] * cs + q[1] * sn + c[0], -q[0] * sn + q[1] * cs + c[1]];
  const ta = to(a), tb = to(b), half = Math.abs(tb[0] - ta[0]) / 2, mid = (ta[0] + tb[0]) / 2;
  return { to, from, size: Math.sqrt(half * half - mid * mid) };
}
/** A line's normal, as the original's: from its first point, turned a quarter. */
const normal = (a: Pt, b: Pt): [Pt, Pt] => [a, [a[0] + (b[1] - a[1]), a[1] - (b[0] - a[0])]];
/** A stroke on a 2 point perspective, as the original's: toward whichever vanishing point (or up and down, Enable vertical ruler) is
 *  nearest the pointer, kept to that one once the stroke keeps to one assistant; a limited one only once the stroke has been in its area. */
function onTwoPoint(a: Placed, pt: Pt, begin: Pt, any: boolean, threshold: number, run: RunState): Pt | null {
  if (!isComplete(a)) return null;
  const h = a.pts, vertical = a.sh.vertical;
  const lastOk = run.last !== undefined && run.last >= 0 && (vertical ? run.last < 3 : run.last < 2);
  const local = a.sh.local && h.length === 5 ? localRect(a) : null;
  if (local) {
    const inside = inRect(local, pt);
    if (!inside && (!lastOk || !run.inside)) return null;
    if (inside) run.inside = true;
  }
  if (!lastOk && len(sub(pt, begin)) < threshold) return begin;
  const options = !any && lastOk ? [run.last!] : vertical ? [0, 1, 2] : [0, 1];
  let best = pt, bestDist = Infinity;
  for (const i of options) {
    const vp = h[i]!;
    let line: [Pt, Pt];
    if (vp[0] !== h[2]![0] || vp[1] !== h[2]![1]) line = [vp, begin];
    else {
      const n = normal(h[0]!, h[1]!);
      line = [begin, [begin[0] + n[1][0] - n[0][0], begin[1] + n[1][1] - n[0][1]]];
    }
    const q = onLine(line[0], line[1], pt), d = Math.abs(q[0] - pt[0]) + Math.abs(q[1] - pt[1]);
    if (d < bestDist) {
      best = q;
      bestDist = d;
      run.last = i;
    }
  }
  return best;
}
/** A new 2 point perspective set up as the original's: handles on top of each other spread a third of `span` either side of its centre;
 *  its centre put between its vanishing points when it is not; its eight side handles, two on each line from its station points to
 *  its vanishing points. */
export function twoPointSetUp(h: Pt[], span: number): Pt[] {
  if ((h[0]![0] === h[1]![0] && h[0]![1] === h[1]![1]) || (h[1]![0] === h[2]![0] && h[1]![1] === h[2]![1])) {
    h[0] = [h[2]![0] + span / 3, h[2]![1]];
    h[1] = [h[2]![0] - span / 3, h[2]![1]];
  }
  const [p1, p2] = [h[0]!, h[1]!];
  let f = twoPointFrame(p1, p2, h[2]!);
  if (f.to(p1)[0] * f.to(p2)[0] > 0) {
    h[2] = f.from([(f.to(p1)[0] + f.to(p2)[0]) / 2, 0]);
    f = twoPointFrame(p1, p2, h[2]);
  }
  const y = f.to(p1)[1], sides: Pt[] = [];
  for (const sp of [f.from([0, y + f.size]), f.from([0, y - f.size])])
    for (const vp of [p1, p2]) for (const t of [0.8, 0.4]) sides.push([sp[0] + (vp[0] - sp[0]) * t, sp[1] + (vp[1] - sp[1]) * t]);
  return sides;
}
/** When a handle of a 2 point perspective moved, its side handles follow as the original's: a far one moves its vanishing point to where
 *  its two lines meet; otherwise each far one stays on the line from its vanishing point through its near one, as far from it as it was. */
export function followTwoPoint(l: AssistLayout, a: AssistItem, moved: number): void {
  if (a.kind !== "twoPoint" || a.h.length < 3 || a.side.length !== 8) return;
  const P = l.points, h = a.h.map((i) => P[i]!), s = a.side.map((i) => P[i]!);
  const set = (q: Pt, v: Pt): void => {
    q[0] = v[0];
    q[1] = v[1];
  };
  const k = a.side.indexOf(moved);
  if (k === 1 || k === 3 || k === 5 || k === 7) {
    const m = k === 1 || k === 5 ? meet(s[0]!, s[1]!, s[4]!, s[5]!) : meet(s[3]!, s[2]!, s[6]!, s[7]!);
    if (m) set(k === 1 || k === 5 ? h[0]! : h[1]!, m);
    return;
  }
  for (const [vp, near, far] of [[h[0]!, s[0]!, s[1]!], [h[0]!, s[4]!, s[5]!], [h[1]!, s[2]!, s[3]!], [h[1]!, s[6]!, s[7]!]] as const) {
    const d = sub(near, vp), dl = len(d), l2 = len(sub(far, near));
    if (dl) set(far, [near[0] + (d[0] / dl) * l2, near[1] + (d[1] / dl) * l2]);
  }
}
/** A vanishing point of a 2 point perspective dragged with a key held, as the original's: Ctrl keeps its distortion, Ctrl+Shift the ratio
 *  of its left and right, Alt its horizon, each moving the other vanishing point to fit; a drag that would break it goes back to where it
 *  began. `prev`: where the dragged point was last set this way (or where it began). */
export function twoPointSnap(drag: Pt, opp: Pt, centre: Pt, prev: Pt, start: Pt, mode: "distortion" | "ratio" | "horizon" | null): { drag: Pt; opp: Pt; prev: Pt | null } {
  const f = twoPointFrame(prev, opp, centre), y = f.to(prev)[1], hz: [Pt, Pt] = [f.to(prev), [f.to(opp)[0], y]];
  const sp: Pt = [0, y + f.size], td = f.to(drag);
  let snap: Pt = [0, 0], oppLine: [Pt, Pt] | null = null;
  if (mode === "distortion") {
    oppLine = normal(sp, td);
    snap = meet(sp, td, hz[0], hz[1]) ?? snap;
  } else if (mode === "ratio") {
    const dir = sub(hz[0], sp), line: [Pt, Pt] = [td, [td[0] + dir[0], td[1] + dir[1]]], nsp = meet(line[0], line[1], [0, 0], [0, 1]) ?? [0, 0];
    const n = normal(line[0], line[1]);
    oppLine = [nsp, [nsp[0] + n[1][0] - n[0][0], nsp[1] + n[1][1] - n[0][1]]];
    snap = meet(line[0], line[1], hz[0], hz[1]) ?? snap;
  } else if (mode === "horizon") {
    snap = [td[0], y];
    oppLine = normal(sp, [f.to(prev)[0], y]);
  }
  const oppSnap = oppLine ? meet(oppLine[0], oppLine[1], hz[0], hz[1]) : null, o = oppSnap ?? [0, 0];
  const between = (snap[0] < 0 && o[0] > 0) || (snap[0] > 0 && o[0] < 0);
  const nullOpp = Math.abs(o[0]) <= 1e-12 || Math.abs(o[1]) <= 1e-12;
  const overlap = Math.abs(o[0] - snap[0]) * 1e12 <= Math.min(Math.abs(o[0]), Math.abs(snap[0]));
  if (!between || !oppSnap || nullOpp || overlap) {
    const ts = f.to(start);
    let line: [Pt, Pt];
    if (mode === "distortion") line = normal(sp, ts);
    else {
      const p2x = mode === "horizon" ? f.to(opp)[0] : -ts[0], half = Math.abs(p2x - ts[0]) / 2, mid = (ts[0] + p2x) / 2;
      line = normal([0, y + Math.sqrt(half * half - mid * mid)], ts);
    }
    const os = meet(line[0], line[1], hz[0], hz[1]) ?? [0, 0], back = f.from(os);
    // (a shape with no station point gives no point at all: the other vanishing point then stays)
    return { drag: start, opp: Number.isFinite(back[0]) && Number.isFinite(back[1]) ? back : opp, prev: null };
  }
  const d = f.from(snap);
  return { drag: d, opp: f.from(o), prev: d };
}

// ---- perspective

/** A plane's mapping, row by row: x = (m0·u + m1·v + m2) / (m6·u + m7·v + m8), y likewise with m3..m5. */
export type Homography = readonly number[];
export const mapH = (m: Homography, u: number, v: number): Pt => {
  const w = m[6]! * u + m[7]! * v + m[8]!;
  return [(m[0]! * u + m[1]! * v + m[2]!) / w, (m[3]! * u + m[4]! * v + m[5]!) / w];
};
/** The unit square onto the four corners in order (null: they make no such mapping). */
export function squareToQuad(q: readonly Pt[]): Homography | null {
  const [p0, p1, p2, p3] = q as [Pt, Pt, Pt, Pt];
  const ax = p0[0] - p1[0] + p2[0] - p3[0], ay = p0[1] - p1[1] + p2[1] - p3[1];
  if (ax === 0 && ay === 0) return [p1[0] - p0[0], p2[0] - p1[0], p0[0], p1[1] - p0[1], p2[1] - p1[1], p0[1], 0, 0, 1];
  const dx1 = p1[0] - p2[0], dx2 = p3[0] - p2[0], dy1 = p1[1] - p2[1], dy2 = p3[1] - p2[1], det = dx1 * dy2 - dx2 * dy1;
  if (det === 0) return null;
  const g = (ax * dy2 - dx2 * ay) / det, h = (dx1 * ay - ax * dy1) / det;
  return [p1[0] - p0[0] + g * p1[0], p3[0] - p0[0] + h * p3[0], p0[0], p1[1] - p0[1] + g * p1[1], p3[1] - p0[1] + h * p3[1], p0[1], g, h, 1];
}
export function invertH(m: Homography): Homography | null {
  const [a, b, c, d, e, f, g, h, i] = m as [number, number, number, number, number, number, number, number, number];
  const A = e * i - f * h, B = f * g - d * i, C = d * h - e * g, det = a * A + b * B + c * C;
  if (!det || !Number.isFinite(det)) return null;
  return [A / det, (c * h - b * i) / det, (b * f - c * e) / det, B / det, (a * i - c * g) / det, (c * d - a * f) / det, C / det, (b * g - a * h) / det, (a * e - b * d) / det];
}
const cross = (a: Pt, b: Pt): number => a[0] * b[1] - a[1] * b[0];
const sign = (x: number): number => (x > 0 ? 1 : x < 0 ? -1 : 0);
/** The corners as the grid reads them, as the original's: crossed ones uncrossed; a concave one, or a line, makes no grid (its outline
 *  then drops the inner corner). */
export function tetragon(handles: readonly Pt[], complete: boolean): { poly: Pt[]; ok: boolean } {
  const poly = handles.map((q): Pt => [q[0], q[1]]);
  if (!complete) return { poly, ok: false };
  const signs = [0, 1, 2, 3].map((i) => {
    const j = (i + 1) % 4, k = (j + 1) % 4;
    return sign(cross(sub(poly[j]!, poly[i]!), sub(poly[k]!, poly[j]!)));
  });
  const sum = signs.reduce((x, y) => x + y, 0);
  if (sum === 0) {
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4;
      if (signs[i]! * signs[j]! === -1) {
        [poly[i], poly[j]] = [poly[j]!, poly[i]!];
        return { poly, ok: true };
      }
    }
    return { poly, ok: false };
  }
  if (sum !== 4 && sum !== -4) {
    if (sum === 2 || sum === -2) {
      for (let i = 0; i < 4; i++)
        if (signs[i] !== sign(sum)) {
          poly.splice((i + 1) % 4, 1);
          break;
        }
    }
    return { poly, ok: false };
  }
  return { poly, ok: true };
}
/** A line's angle as the original measures it (degrees, counter-clockwise on screen, 0 to 360), folded to under 180. */
const fold = (a: Pt, b: Pt): number => {
  const d = (Math.atan2(-(b[1] - a[1]), b[0] - a[0]) * 180) / Math.PI;
  return (d < 0 ? d + 360 : d) % 180;
};
/** The grid's vanishing points: where its opposite sides meet, unless they are within 2° of parallel. */
export function vanishingPoints(poly: readonly Pt[]): Pt[] {
  const out: Pt[] = [];
  for (const [a, b, c, d] of [[0, 1, 2, 3], [1, 2, 3, 0]] as const) {
    const f1 = fold(poly[a]!, poly[b]!), f2 = fold(poly[c]!, poly[d]!);
    if (f1 < f2 + 2 && f1 > f2 - 2) continue;
    const m = meet(poly[a]!, poly[b]!, poly[c]!, poly[d]!);
    if (m) out.push(m);
  }
  return out;
}
export interface PerspectiveGrid {
  poly: Pt[];
  /** Square to painting, and back (null: no grid). */
  H: Homography | null;
  inv: Homography | null;
}
export function perspectiveGrid(handles: readonly Pt[], complete: boolean): PerspectiveGrid {
  const t = tetragon(handles, complete);
  const H = t.ok ? squareToQuad(t.poly) : null, inv = H ? invertH(H) : null;
  return { poly: t.poly, H: inv ? H : null, inv };
}
/** Whether p is inside the polygon (odd-even). */
export function inPoly(poly: readonly Pt[], p: Pt): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i]!, b = poly[j]!;
    if (a[1] > p[1] !== b[1] > p[1] && p[0] < ((b[0] - a[0]) * (p[1] - a[1])) / (b[1] - a[1]) + a[0]) inside = !inside;
  }
  return inside;
}
const lineDist2 = (a: Pt, b: Pt, p: Pt): number => {
  const q = onLine(a, b, p);
  return (q[0] - p[0]) ** 2 + (q[1] - p[1]) ** 2;
};
/** A stroke on a perspective, as the original's: it snaps only when it began inside the grid, after a little movement, along the grid line
 *  through its start (across or along) that is nearer to the pointer; that line kept once the stroke keeps to one assistant. */
function onPerspective(p: readonly Pt[], pt: Pt, begin: Pt, any: boolean, threshold: number, run: RunState): Pt | null {
  if (any || !run.line) {
    const g = perspectiveGrid(p, true);
    if (!g.H || !g.inv || !inPoly(g.poly, begin)) return null;
    if (len(sub(pt, begin)) < threshold) return begin;
    const s = mapH(g.inv, begin[0], begin[1]);
    const down: [Pt, Pt] = [begin, mapH(g.H, s[0], s[1] + 1)], across: [Pt, Pt] = [begin, mapH(g.H, s[0] + 1, s[1])];
    run.line = lineDist2(down[0], down[1], pt) < lineDist2(across[0], across[1], pt) ? down : across;
  }
  return onLine(run.line[0], run.line[1], pt);
}
/** A perspective's corners by place, as the original sorts them: top left, top right, bottom left, bottom right (indices of its handles). */
export function perspectiveCorners(q: readonly Pt[]): [number, number, number, number] {
  // (the handle opposite the first: the one whose diagonal with it crosses the other diagonal, as whole pixels)
  const r = q.map((p): Pt => [Math.round(p[0]), Math.round(p[1])]);
  const crosses = (a: number, b: number, c: number, d: number): boolean => {
    const s = sub(r[b]!, r[a]!), t = sub(r[d]!, r[c]!), den = cross(s, t);
    if (den === 0) return false;
    const u = cross(sub(r[c]!, r[a]!), t) / den, w = cross(sub(r[c]!, r[a]!), s) / den;
    return u >= 0 && u <= 1 && w >= 0 && w <= 1;
  };
  const opp = crosses(0, 1, 2, 3) ? 1 : crosses(0, 2, 1, 3) ? 2 : 3;
  const byX = [0, 1, 2, 3], byY = [0, 1, 2, 3];
  // (stable sorts, as the original's insertion sorts)
  byX.sort((a, b) => q[a]![0] - q[b]![0]);
  byY.sort((a, b) => q[a]![1] - q[b]![1]);
  let [tl, tr] = q[byY[0]!]![0] > q[byY[1]!]![0] ? [byY[1]!, byY[0]!] : [byY[0]!, byY[1]!];
  let [bl, br] = q[byY[2]!]![0] > q[byY[3]!]![0] ? [byY[3]!, byY[2]!] : [byY[2]!, byY[3]!];
  const fits = (tl === 0 && br === opp) || (tl === opp && br === 0) || (tr === 0 && bl === opp) || (tr === opp && bl === 0);
  if (!fits) {
    [tl, bl] = q[byX[0]!]![1] > q[byX[1]!]![1] ? [byX[1]!, byX[0]!] : [byX[0]!, byX[1]!];
    [tr, br] = q[byX[2]!]![1] > q[byX[3]!]![1] ? [byX[3]!, byX[2]!] : [byX[2]!, byX[3]!];
  }
  return [tl, tr, bl, br];
}
/** A perspective's side handles put at the middles of its sides, as the original's: right, left, bottom, top. */
export function followPerspective(l: AssistLayout, a: AssistItem): void {
  if (a.kind !== "perspective" || a.h.length !== 4 || a.side.length !== 4) return;
  const q = a.h.map((i) => l.points[i]!), [tl, tr, bl, br] = perspectiveCorners(q).map((k) => q[k]!) as [Pt, Pt, Pt, Pt];
  const mid = (x: Pt, y: Pt): Pt => [(x[0] + y[0]) / 2, (x[1] + y[1]) / 2];
  [mid(tr, br), mid(bl, tl), mid(bl, br), mid(tl, tr)].forEach((m, k) => {
    const s = l.points[a.side[k]!]!;
    s[0] = m[0];
    s[1] = m[1];
  });
}

/** The circle of a curvilinear perspective through its two vanishing points and `at`: its middle (as the original's). */
export function curvilinearCircle(p1: Pt, p2: Pt, at: Pt): Pt {
  const dx = p2[0] - p1[0], dy = p2[1] - p1[1], dist = Math.hypot(dx, dy), half = dist / 2;
  const ax = p1[0] + dx / 2, ay = p1[1] + dy / 2, ux = -dy / dist, uy = dx / dist, bx = at[0] - ax, by = at[1] - ay;
  const cd = (bx * bx + by * by - half * half) / (2 * ux * bx + 2 * uy * by);
  return [ax + cd * ux, ay + cd * uy];
}
/** A perspective ellipse, as the original's: the ellipse that touches its grid's four sides at their middles (null: its corners make
 *  none), its grid and the corners as the grid reads them. */
export function perspectiveEllipse(handles: readonly Pt[]): { ellipse: EllipseFit | null; grid: PerspectiveGrid } {
  const grid = perspectiveGrid(handles, handles.length >= 4);
  if (!grid.H) return { ellipse: null, grid };
  const H = grid.H, k = 0.5 - 1 / (2 * Math.SQRT2);
  const pts = [mapH(H, k, k), mapH(H, 0.5, 1), mapH(H, 1, 0.5), mapH(H, 0.5, 0), mapH(H, 0, 0.5)];
  // (x² + b·xy + c·y² + d·x + e·y + f = 0 through the five points)
  const A = pts.map((q) => [q[0] * q[1], q[1] * q[1], q[0], q[1], 1, -q[0] * q[0]]);
  for (let col = 0; col < 5; col++) {
    let piv = col;
    for (let r = col + 1; r < 5; r++) if (Math.abs(A[r]![col]!) > Math.abs(A[piv]![col]!)) piv = r;
    if (!A[piv]![col]) return { ellipse: null, grid };
    [A[col], A[piv]] = [A[piv]!, A[col]!];
    for (let r = 0; r < 5; r++) {
      if (r === col) continue;
      const m = A[r]![col]! / A[col]![col]!;
      for (let j = col; j < 6; j++) A[r]![j]! -= m * A[col]![j]!;
    }
  }
  const [b, c, d, e, f] = A.map((row, i) => row[5]! / row[i]!) as [number, number, number, number, number], a = 1;
  if (b * b - 4 * a * c >= 0) return { ellipse: null, grid };
  const cx = (b * e - 2 * c * d) / (4 * c - b * b), cy = (b * d - 2 * e) / (4 * c - b * b), ang = Math.atan2(b, a - c) / 2;
  const K = Math.cos(-ang), L = Math.sin(-ang);
  const ap = K * K * a - K * L * b + L * L * c, bp = 2 * K * L * a + K * K * b - L * L * b - 2 * K * L * c, cp = L * L * a + K * L * b + K * K * c;
  if (bp * bp - 4 * ap * cp >= 0) return { ellipse: null, grid };
  const rc: Pt = [K * cx - L * cy, K * cy + L * cx];
  const rx = Math.sqrt(rc[0] ** 2 + (rc[1] ** 2 * cp) / ap - f / ap), ry = Math.sqrt((rx * rx * ap) / cp);
  const back = (q: Pt): Pt => [K * q[0] + L * q[1], K * q[1] - L * q[0]];
  const el = ellipseOf(back([rc[0] - rx, rc[1]]), back([rc[0] + rx, rc[1]]), back([rc[0], rc[1] + ry]));
  return { ellipse: Number.isFinite(rx) && Number.isFinite(ry) && el.valid ? el : null, grid };
}
export class Snapper {
  private first: string | null = null;
  private readonly runs = new Map<string, RunState>();
  /** The assistants that followed the brush in this stroke, and where it went (their previews follow it). */
  readonly following = new Set<string>();
  adjusted: Pt | null = null;
  private run(id: string): RunState {
    let r = this.runs.get(id);
    if (!r) this.runs.set(id, (r = { inside: false }));
    return r;
  }
  /** `threshold`: 4 screen px in the painting's px. */
  adjust(list: readonly Placed[], pt: Pt, begin: Pt, threshold: number, onlyOne: boolean): Pt {
    if (!list.length) return pt;
    let best = pt;
    if (!onlyOne || !this.first) {
      let min = Infinity, second = Infinity, n = 0, bestId: string | null = null;
      for (const a of list) {
        if (!a.sh.snap) continue;
        const q = adjustPosition(a, pt, begin, threshold, this.run(a.item.id));
        if (!q || !Number.isFinite(q[0]) || !Number.isFinite(q[1])) continue;
        n++;
        const d = (q[0] - pt[0]) ** 2 + (q[1] - pt[1]) ** 2;
        if (d < min) {
          best = q;
          second = min;
          min = d;
          bestId = a.item.id;
        } else if (d < second) second = d;
        this.following.add(a.item.id);
      }
      // (two near choices at the start: the decision waits until the pen has moved out of the threshold)
      if (n > 1 && len(sub(pt, begin)) <= threshold && Math.sqrt(second) < threshold) return begin;
      if (n > 0 && onlyOne) this.first = bestId;
    } else {
      const a = list.find((x) => x.item.id === this.first);
      if (a?.sh.snap) {
        const q = adjustPosition(a, pt, begin, threshold, this.run(a.item.id), false);
        if (q && Number.isFinite(q[0]) && Number.isFinite(q[1])) best = q;
      }
    }
    return best;
  }
  /** A straight line's ends, to the assistant that moves them least. */
  adjustLine(list: readonly Placed[], pt: Pt, begin: Pt): [Pt, Pt] {
    let out: [Pt, Pt] = [pt, begin], valid = false, bestId: string | null = null;
    for (const a of list) {
      if (!a.sh.snap) continue;
      const r = adjustLine(a, pt, begin, this.run(a.item.id));
      if (!r) continue;
      // (as the original's: the last that can snap and moves the ends less than 10000 wins, the distance not kept for the next)
      if (valid && (r[0][0] - pt[0]) ** 2 + (r[0][1] - pt[1]) ** 2 + (r[1][0] - begin[0]) ** 2 + (r[1][1] - begin[1]) ** 2 >= 10000) continue;
      out = r;
      valid = true;
      bestId = a.item.id;
    }
    if (valid && bestId) this.following.add(bestId);
    return out;
  }
  end(): void {
    this.first = null;
    this.runs.clear();
    this.following.clear();
    this.adjusted = null;
  }
}

// ---- drawing

export interface Rect {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}
type Poly = readonly Pt[];
/**
 * The line through a and b clipped to a convex polygon (Cyrus-Beck), extended past a or b if asked; null when it misses. The polygon
 * goes either way round.
 */
export function clipLine(a: Pt, b: Pt, poly: Poly, extendFirst: boolean, extendSecond: boolean): [Pt, Pt] | null {
  let t0 = extendFirst ? -Infinity : 0, t1 = extendSecond ? Infinity : 1;
  const d = sub(b, a);
  let area = 0;
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i]!, q = poly[(i + 1) % poly.length]!;
    area += p[0] * q[1] - q[0] * p[1];
  }
  const s = area >= 0 ? 1 : -1;
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i]!, q = poly[(i + 1) % poly.length]!;
    // (the edge's inward normal)
    const n: Pt = [-(q[1] - p[1]) * s, (q[0] - p[0]) * s];
    const num0 = n[0] * (a[0] - p[0]) + n[1] * (a[1] - p[1]), den = n[0] * d[0] + n[1] * d[1];
    if (den === 0) {
      if (num0 < 0) return null;
      continue;
    }
    const t = -num0 / den;
    if (den > 0) t0 = Math.max(t0, t);
    else t1 = Math.min(t1, t);
  }
  if (t0 > t1 || !Number.isFinite(t0) || !Number.isFinite(t1)) return null;
  return [[a[0] + d[0] * t0, a[1] + d[1] * t0], [a[0] + d[0] * t1, a[1] + d[1] * t1]];
}
/** A convex polygon cut by another (Sutherland-Hodgman). */
export function cutPoly(subject: Poly, clip: Poly): Pt[] {
  let out: Pt[] = [...subject];
  let area = 0;
  for (let i = 0; i < clip.length; i++) area += clip[i]![0] * clip[(i + 1) % clip.length]![1] - clip[(i + 1) % clip.length]![0] * clip[i]![1];
  const s = area >= 0 ? 1 : -1;
  for (let i = 0; i < clip.length && out.length; i++) {
    const p = clip[i]!, q = clip[(i + 1) % clip.length]!;
    const side = (r: Pt): number => s * ((q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]));
    const was = out;
    out = [];
    for (let j = 0; j < was.length; j++) {
      const c = was[j]!, n = was[(j + 1) % was.length]!, sc = side(c), sn = side(n);
      if (sc >= 0) out.push(c);
      if (sc >= 0 !== sn >= 0) {
        const t = sc / (sc - sn);
        out.push([c[0] + (n[0] - c[0]) * t, c[1] + (n[1] - c[1]) * t]);
      }
    }
  }
  return out;
}

/** What the assistants are drawn with: the view's mapping, its size, and what is shown. */
export interface DrawView {
  /** Painting px to view px, and as a matrix. */
  toView(p: Pt): Pt;
  matrix: DOMMatrix;
  /** Where the pointer is, painting px (the ellipse's and the spline's previews show while it is over them), or null. */
  pointer: Pt | null;
  width: number;
  height: number;
  /** The assistant tool is in use (handles and editors shown, previews hidden). */
  editing: boolean;
  /** Show Painting Assistants. */
  assistantVisible: boolean;
  /** Show Assistant Previews, while a tool that snaps is in use and the assistants are not being edited. */
  previewVisible: boolean;
  /** Where the brush is, view px (where a snapped stroke put it while it follows one), or null. */
  brush(a: Placed): Pt | null;
  /** The colour assistants without their own colour are drawn in, #rrggbbaa. */
  colour: string;
}

const rgba = (hex: string, alphaScale = 1): string => {
  const n = parseInt(hex.slice(1), 16), a = (n & 255) / 255;
  return `rgba(${(n >>> 24) & 255},${(n >>> 16) & 255},${(n >>> 8) & 255},${a * alphaScale})`;
};
export const effectiveColour = (a: Placed, global: string): string => (a.sh.custom ? a.sh.customColour : global);

/** Draw one assistant, view px (the context's transform: the screen's pixel ratio only), as the original draws it. */
export function drawAssistant(x: CanvasRenderingContext2D, a: Placed, v: DrawView): void {
  if (!a.pts.length) return;
  const col = effectiveColour(a, v.colour), on = a.sh.snap;
  const main = (path: Path2D, snapping = true): void => {
    // (the main lines, 2 px; a fifth as strong while its snapping is off)
    x.save();
    x.lineWidth = 2;
    x.strokeStyle = rgba(col, snapping ? 1 : 0.2);
    x.stroke(path);
    x.restore();
  };
  const preview = (path: Path2D): void => {
    x.save();
    x.lineWidth = 1;
    x.strokeStyle = rgba(col);
    x.stroke(path);
    x.restore();
  };
  const view: Poly = [[0, 0], [v.width, 0], [v.width, v.height], [0, v.height]];
  const complete = isComplete(a), local = complete ? localRect(a) : null;
  const localPoly: Pt[] | null = local ? [v.toView([local.x0, local.y0]), v.toView([local.x1, local.y0]), v.toView([local.x1, local.y1]), v.toView([local.x0, local.y1])] : null;
  const area: Poly = localPoly ? cutPoly(view, localPoly) : view;
  const P = a.pts.map((q) => v.toView(q));
  const line = (p: Pt, q: Pt): Path2D => {
    const path = new Path2D();
    path.moveTo(p[0], p[1]);
    path.lineTo(q[0], q[1]);
    return path;
  };
  const localBox = (): void => {
    if (!v.assistantVisible || !localPoly) return;
    const path = new Path2D();
    path.moveTo(localPoly[0]![0], localPoly[0]![1]);
    for (const q of localPoly.slice(1)) path.lineTo(q[0], q[1]);
    path.closePath();
    main(path, on);
  };
  const kind = a.item.kind;
  if (kind === "ruler" || kind === "infiniteRuler") {
    if (kind === "infiniteRuler" && complete && on && v.previewVisible) {
      const c = clipLine(P[0]!, P[1]!, view, true, true);
      if (c) preview(line(c[0], c[1]));
      if (a.sh.subdivisions > 0) infiniteTicks(x, P[0]!, P[1]!, a.sh, view, main, preview);
    }
    if (v.assistantVisible && complete && a.sh.subdivisions > 0) rulerTicks(P[0]!, P[1]!, a.sh, v, (p) => main(p, on));
    if (v.editing && a.sh.fixed && complete) main(handleMarks(P[0]!, P[1]!));
    if (v.assistantVisible && complete) main(line(P[0]!, P[1]!), on);
    return;
  }
  if (kind === "parallelRuler") {
    localBox();
    if (complete && on && v.previewVisible) {
      const m = v.brush(a);
      if (m) {
        const d = sub(m, P[0]!), c = clipLine([P[0]![0] + d[0], P[0]![1] + d[1]], [P[1]![0] + d[0], P[1]![1] + d[1]], area, true, true);
        if (c) preview(line(c[0], c[1]));
      }
    }
    if (v.assistantVisible && P.length >= 2) main(line(P[0]!, P[1]!), on);
    return;
  }
  if (ELLIPSE_KINDS.includes(kind)) {
    const H = a.pts;
    if (complete && on && v.previewVisible) {
      const e = ellipseOf(H[0]!, H[1]!, H[2]!);
      if (e.valid) {
        if (kind === "ellipse") {
          const b = e.box(), m = v.pointer;
          if (m && m[0] >= b.x0 - 2 && m[0] <= b.x1 + 2 && m[1] >= b.y0 - 2 && m[1] <= b.y1 + 2) preview(ellipsePath(v.matrix, e));
        } else {
          const bp = v.brush(a);
          const m = bp ? (() => { const q = v.matrix.inverse().transformPoint(new DOMPoint(bp[0], bp[1])); return [q.x, q.y] as Pt; })() : null;
          if (m && kind === "concentricEllipse") {
            const on2 = e.project(m), r = len(sub(m, e.c)) / len(sub(on2, e.c));
            if (Number.isFinite(r)) preview(ellipsePath(v.matrix, { ...e, a: e.a * r, b: e.b * r }));
          } else if (m) {
            // (a fish eye point's: the ellipse through the pointer on its axis, and on the axis' halves past either end)
            const [h0, h1] = [H[0]!, H[1]!];
            const e1 = ellipseOf(h0, h1, m);
            if (e1.valid) preview(ellipsePath(v.matrix, { ...e, a: e1.a, b: e1.b }));
            for (const [m1, m2] of [[h1, [2 * h1[0] - h0[0], 2 * h1[1] - h0[1]]], [h0, [2 * h0[0] - h1[0], 2 * h0[1] - h1[1]]]] as Array<[Pt, Pt]>) {
              const ex = ellipseOf(m1, m2, m);
              if (ex.valid) preview(ellipsePath(v.matrix, ex));
            }
          }
        }
      }
    }
    if (!v.assistantVisible || H.length < 2) return;
    if (H.length === 2) return main(line(P[0]!, P[1]!), on);
    const e = ellipseOf(H[0]!, H[1]!, H[2]!);
    if (!e.valid) return;
    // (its axes and the ellipse; a fish eye point's: its major axis, and lines across at its ends and three times as far)
    const local = new Path2D(), A = e.a, B = e.b;
    if (kind === "fisheyePoint") {
      for (const x of [-A, A, -3 * A, 3 * A]) {
        local.moveTo(x, -B);
        local.lineTo(x, B);
      }
      local.moveTo(-A, 0);
      local.lineTo(A, 0);
    } else {
      local.moveTo(-A, 0);
      local.lineTo(A, 0);
      local.moveTo(0, -B);
      local.lineTo(0, B);
    }
    local.ellipse(0, 0, A, Math.max(0, B), 0, 0, Math.PI * 2);
    const path = new Path2D();
    path.addPath(local, ellipseFrame(v.matrix, e));
    return main(path, on);
  }
  if (kind === "spline") {
    if (P.length < 2) return;
    const H = a.pts, s2 = H.length >= 3 ? H[2]! : H[0]!, s3 = H.length >= 4 ? H[3]! : H.length >= 3 ? H[2]! : H[1]!;
    const curve = new Path2D(), q0 = v.toView(H[0]!), q1 = v.toView(H[1]!), q2 = v.toView(s2), q3 = v.toView(s3);
    curve.moveTo(q0[0], q0[1]);
    curve.bezierCurveTo(q2[0], q2[1], q3[0], q3[1], q1[0], q1[1]);
    if (on && v.previewVisible && v.pointer) {
      // (while the pointer is within the curve's box, as the original's)
      const xs = [H[0]![0], H[1]![0], s2[0], s3[0]], ys = [H[0]![1], H[1]![1], s2[1], s3[1]], m = v.pointer;
      if (m[0] >= Math.min(...xs) && m[0] <= Math.max(...xs) && m[1] >= Math.min(...ys) && m[1] <= Math.max(...ys)) preview(curve);
    }
    if (H.length <= 2 || !v.assistantVisible) return;
    if (v.editing) {
      // (its handles' lines, dotted, while it is edited)
      const bars = new Path2D();
      bars.moveTo(q0[0], q0[1]);
      bars.lineTo(q2[0], q2[1]);
      if (complete) {
        bars.moveTo(q1[0], q1[1]);
        bars.lineTo(q3[0], q3[1]);
      }
      x.save();
      x.setLineDash([2, 4]);
      main(bars, on);
      x.restore();
    }
    return main(curve, on);
  }
  if (kind === "curvilinear") {
    // (only while it snaps, as the original's: arcs through both vanishing points, fading near their line; one through the brush)
    if (!on || P.length < 2) return;
    const [p1, p2] = [a.pts[0]!, a.pts[1]!], dx = p2[0] - p1[0], dy = p2[1] - p1[1], dist = Math.hypot(dx, dy);
    if (!dist) return;
    const half = dist / 2, ax = p1[0] + dx / 2, ay = p1[1] + dy / 2, ux = -dy / dist, uy = dx / dist;
    const g0 = v.toView([p1[0] - dy, p1[1] + dx]), g1 = v.toView([p1[0] + dy, p1[1] - dx]), grad = x.createLinearGradient(g0[0], g0[1], g1[0], g1[1]);
    grad.addColorStop(0.42, rgba(col));
    grad.addColorStop(0.5, rgba(col, 0));
    grad.addColorStop(0.58, rgba(col));
    const local = new Path2D(), circle = (c: Pt, r: number): void => {
      local.moveTo(c[0] + r, c[1]);
      local.arc(c[0], c[1], r, 0, Math.PI * 2);
    };
    if (v.assistantVisible) {
      const res = Math.trunc(half / 3);
      for (let i = -res; i < res; i++) {
        if (i === 0) {
          local.moveTo(p1[0] - dx * 2, p1[1] - dy * 2);
          local.lineTo(p2[0] + dx * 2, p2[1] + dy * 2);
          continue;
        }
        const m = 1 / i, cd = (half * (1 - m * m)) / (2 * m), r = (half * (1 + m * m)) / (2 * m);
        circle([cd * ux + ax, cd * uy + ay], Math.abs(r));
      }
    }
    const bp = v.brush(a);
    if (v.previewVisible && bp) {
      const s1 = P[0]!, s2 = P[1]!;
      if ((bp[0] - s1[0]) ** 2 + (bp[1] - s1[1]) ** 2 > 9 && (bp[0] - s2[0]) ** 2 + (bp[1] - s2[1]) ** 2 > 9) {
        const d = v.matrix.inverse().transformPoint(new DOMPoint(bp[0], bp[1])), m: Pt = [d.x, d.y], c = curvilinearCircle(p1, p2, m), r = len(sub(m, c));
        if (Number.isFinite(r)) circle(c, r);
      }
    }
    const path = new Path2D();
    path.addPath(local, v.matrix);
    x.save();
    x.lineWidth = 1;
    x.strokeStyle = grad;
    x.stroke(path);
    x.restore();
    return;
  }
  if (kind === "perspectiveEllipse") {
    const { ellipse: el, grid } = perspectiveEllipse(a.pts), valid = complete && !!el && !!grid.H;
    const sq = (pts: Array<[number, number, number, number]>): Path2D => {
      const path = new Path2D();
      for (const [u0, w0, u1, w1] of pts) {
        const s0 = v.toView(mapH(grid.H!, u0, w0)), e0 = v.toView(mapH(grid.H!, u1, w1));
        path.moveTo(s0[0], s0[1]);
        path.lineTo(e0[0], e0[1]);
      }
      return path;
    };
    if (valid && v.assistantVisible)
      for (const q of vanishingPoints(grid.poly)) {
        const s0 = v.toView(q), xs = new Path2D();
        xs.moveTo(s0[0] - 5, s0[1] - 5);
        xs.lineTo(s0[0] + 5, s0[1] + 5);
        xs.moveTo(s0[0] - 5, s0[1] + 5);
        xs.lineTo(s0[0] + 5, s0[1] - 5);
        main(xs);
      }
    if (valid) {
      const path = ellipsePath(v.matrix, el!);
      if (v.assistantVisible || v.editing) main(path, on);
      else if (v.previewVisible && on) {
        const bp = v.brush(a), b = el!.box();
        const d = bp ? v.matrix.inverse().transformPoint(new DOMPoint(Math.round(bp[0]), Math.round(bp[1]))) : null;
        if (d && d.x > b.x0 - 2 && d.x < b.x1 + 2 && d.y > b.y0 - 2 && d.y < b.y1 + 2) preview(path);
      }
      if (v.editing) {
        // (its axes, dotted, while it is edited)
        const axes = new Path2D(), loc = new Path2D();
        loc.moveTo(-el!.a, 0);
        loc.lineTo(el!.a, 0);
        loc.moveTo(0, -el!.b);
        loc.lineTo(0, el!.b);
        axes.addPath(loc, ellipseFrame(v.matrix, el!));
        x.save();
        x.setLineDash([1.5, 3]);
        x.lineWidth = 1.5;
        x.strokeStyle = rgba(col, on ? 1 : 0.2);
        x.stroke(axes);
        x.restore();
      }
      // (the lines through its sides' middles, where it touches them)
      if (v.assistantVisible) main(sq([[0.5, 1, 0.5, 0], [1, 0.5, 0, 0.5]]), on);
    }
    if (!v.assistantVisible && !v.editing) return;
    if (!valid) {
      const path = new Path2D(), Q = a.pts.map((q) => v.toView(q));
      if (complete) {
        [0, 1, 2, 3, 0, 2, 1, 3].forEach((k, n) => (n ? path.lineTo(Q[k]![0], Q[k]![1]) : path.moveTo(Q[k]![0], Q[k]![1])));
        x.save();
        x.lineWidth = 2;
        x.strokeStyle = "rgba(255,0,0,0.49)";
        x.stroke(path);
        x.restore();
        return;
      }
      // (while placed: its handles so far, closed)
      [...Q, Q[0]!].forEach((q, n) => (n ? path.lineTo(q[0], q[1]) : path.moveTo(q[0], q[1])));
      return main(path, on);
    }
    return main(sq([[0, 0, 1, 0], [0, 1, 1, 1], [0, 0, 0, 1], [1, 0, 1, 1]]), on);
  }
  if (kind === "twoPoint") {
    const H = a.pts, editing = v.editing, ring = (c: Pt): void => {
      const path = new Path2D();
      path.ellipse(c[0], c[1], 15, 15, 0, 0, Math.PI * 2);
      main(path, on);
    };
    if (editing) {
      // (a ring round each handle, and round its centre of vision on the horizon)
      for (const q of P) ring(q);
      if (H.length === 3) {
        const n = normal(H[0]!, H[1]!), d = sub(n[1], n[0]), cov = meet(H[2]!, [H[2]![0] + d[0], H[2]![1] + d[1]], H[0]!, H[1]!) ?? [(H[0]![0] + H[1]![0]) / 2, (H[0]![1] + H[1]![1]) / 2];
        ring(v.toView(cov));
      }
      if (H.length <= 2) {
        // (short reference lines round its vanishing points while it is placed)
        const step = Math.max(1, Math.trunc(a.sh.gridDensity * 10)), spokes = new Path2D();
        for (const q of P)
          for (let deg = 0; deg <= 180; deg += step) {
            const u: Pt = [100 * Math.cos((deg * Math.PI) / 180), 100 * Math.sin((deg * Math.PI) / 180)];
            for (const e of [[q[0] + u[0], q[1] + u[1]], [q[0] - u[0], q[1] - u[1]]] as Pt[]) {
              const c = clipLine(q, e, view, false, false);
              if (c) {
                spokes.moveTo(c[0][0], c[0][1]);
                spokes.lineTo(c[1][0], c[1][1]);
              }
            }
          }
        preview(spokes);
      }
    }
    if (H.length < 2) return;
    const path = new Path2D(), pre = new Path2D(), m = v.brush(a);
    if (v.assistantVisible || editing) {
      const c = clipLine(P[0]!, P[1]!, area, true, true);
      if (c) {
        path.moveTo(c[0][0], c[0][1]);
        path.lineTo(c[1][0], c[1][1]);
      }
    }
    if (!editing && v.previewVisible && on && m) {
      // (lines from both vanishing points through the brush)
      for (const q of [P[0]!, P[1]!]) {
        const c = clipLine(q, m, area, false, true);
        if (c) {
          pre.moveTo(c[0][0], c[0][1]);
          pre.lineTo(c[1][0], c[1][1]);
        }
      }
    }
    if (editing && a.side.length === 8) {
      const S = a.side.map((q) => v.toView(q));
      for (const [vp, i, j] of [[P[0]!, 0, 1], [P[1]!, 2, 3], [P[0]!, 4, 5], [P[1]!, 6, 7]] as const) {
        path.moveTo(vp[0], vp[1]);
        path.lineTo(S[i]![0], S[i]![1]);
        path.lineTo(S[j]![0], S[j]![1]);
      }
    }
    if (localPoly && v.assistantVisible) {
      path.moveTo(localPoly[0]![0], localPoly[0]![1]);
      for (const q of [...localPoly.slice(1), localPoly[0]!]) path.lineTo(q[0], q[1]);
    }
    preview(pre);
    main(path, on);
    if (H.length < 3 || !on) return;
    const f = twoPointFrame(H[0]!, H[1]!, H[2]!), A = f.to(H[0]!), B = f.to(H[1]!), toV = (q: Pt): Pt => v.toView(f.from(q));
    if ((A[0] < 0 && B[0] > 0) || (A[0] > 0 && B[0] < 0)) {
      if (a.sh.vertical) {
        // (Enable vertical ruler: the line up and down through the brush, and a notch at its centre of vision)
        const vert = new Path2D(), p1 = toV([0, 0]), p2 = toV([0, -1]);
        const at = !editing && m ? m : p1, c = clipLine(at, [at[0] + p2[0] - p1[0], at[1] + p2[1] - p1[1]], area, true, true);
        if (v.previewVisible && c && (editing || m)) {
          vert.moveTo(c[0][0], c[0][1]);
          vert.lineTo(c[1][0], c[1][1]);
        }
        if (v.assistantVisible) {
          const n1 = toV([0, A[1] - 10]), n2 = toV([0, A[1] + 10]);
          vert.moveTo(n1[0], n1[1]);
          vert.lineTo(n2[0], n2[1]);
        }
        preview(vert);
      }
    }
    // (its grid toward both vanishing points from above and below, fading out at the horizon)
    if (!v.assistantVisible && !editing) return;
    const up: Pt = [0, A[1] + f.size], down: Pt = [0, A[1] - f.size];
    if (!Number.isFinite(f.size)) return;
    const g0 = toV(up), g1 = toV(down), grad = x.createLinearGradient(g0[0], g0[1], g1[0], g1[1]);
    grad.addColorStop(0.4, rgba(col));
    grad.addColorStop(0.5, rgba(col, 0));
    grad.addColorStop(0.6, rgba(col));
    const grid = new Path2D();
    for (const sp of [up, down])
      for (const vp of [A, B]) {
        const ang = (Math.atan2(-(vp[1] - sp[1]), vp[0] - sp[0]) * 180) / Math.PI, step = (f.size * a.sh.gridDensity) / Math.cos(((ang - 90) * Math.PI) / 180);
        for (const dir of [-1, 1])
          for (let i = 0; i <= 300; i++) {
            const st: Pt = [sp[0] + step * i * dir, sp[1]];
            let an = (Math.atan2(-(vp[1] - st[1]), vp[0] - st[0]) * 180) / Math.PI;
            if (an < 0) an += 360;
            if (an < 0.25 || an > 359.75 || (an < 180.25 && an > 179.75)) break;
            const c = clipLine(toV(st), toV(vp), area, true, false);
            if (c) {
              grid.moveTo(c[1][0], c[1][1]);
              grid.lineTo(c[0][0], c[0][1]);
            }
          }
      }
    x.save();
    x.lineWidth = 1;
    x.strokeStyle = grad;
    x.stroke(grid);
    x.restore();
    return;
  }
  if (kind === "perspective") {
    const g = perspectiveGrid(a.pts, complete);
    const xMark = (q: Pt): Path2D => {
      const s = v.toView(q), path = new Path2D();
      path.moveTo(s[0] - 5, s[1] - 5);
      path.lineTo(s[0] + 5, s[1] + 5);
      path.moveTo(s[0] - 5, s[1] + 5);
      path.lineTo(s[0] + 5, s[1] - 5);
      return path;
    };
    // (its vanishing points, marked)
    if (g.H && v.assistantVisible) for (const q of vanishingPoints(g.poly)) main(xMark(q));
    if (g.H && on && v.previewVisible) {
      // (while the brush is in the grid: lines from its vanishing points through the brush)
      const bp = v.brush(a);
      if (bp) {
        const d = v.matrix.inverse().transformPoint(new DOMPoint(bp[0], bp[1]));
        if (inPoly(g.poly, [d.x, d.y])) {
          const path = new Path2D();
          for (const q of vanishingPoints(g.poly)) {
            const c = clipLine(v.toView(q), bp, view, false, true);
            if (c) {
              path.moveTo(c[1][0], c[1][1]);
              path.lineTo(c[0][0], c[0][1]);
            }
          }
          preview(path);
        }
      }
    }
    if (!v.assistantVisible) return;
    const path = new Path2D();
    if (!g.H) {
      if (complete) {
        // (no grid: its handles all joined, in red, as the original's)
        const Q = a.pts.slice(0, 4).map((q) => v.toView(q)), order = [0, 1, 2, 3, 0, 2, 1, 3];
        order.forEach((k, n) => (n ? path.lineTo(Q[k]![0], Q[k]![1]) : path.moveTo(Q[k]![0], Q[k]![1])));
        x.save();
        x.lineWidth = 2;
        x.strokeStyle = "rgba(255,0,0,0.49)";
        x.stroke(path);
        x.restore();
        return;
      }
      g.poly.forEach((q, n) => {
        const s = v.toView(q);
        if (n) path.lineTo(s[0], s[1]);
        else path.moveTo(s[0], s[1]);
      });
      return main(path, on);
    }
    // (its grid: so many lines each way)
    const n = Math.max(1, a.sh.subdivisions);
    for (let k = 0; k <= n; k++) {
      for (const [u0, v0, u1, v1] of [[0, k / n, 1, k / n], [k / n, 0, k / n, 1]] as const) {
        const s = v.toView(mapH(g.H, u0, v0)), e = v.toView(mapH(g.H, u1, v1));
        path.moveTo(s[0], s[1]);
        path.lineTo(e[0], e[1]);
      }
    }
    return main(path, on);
  }
  // the vanishing point
  const p0 = P[0]!;
  if (!v.editing && complete && on && v.previewVisible) {
    const m = v.brush(a);
    if (m) {
      const c = clipLine(p0, m, area, false, true);
      if (c) preview(line(c[1], c[0]));
    }
  }
  if (v.editing && a.side.length >= 4) {
    const S = a.side.map((q) => v.toView(q));
    const ring = new Path2D();
    ring.ellipse(p0[0], p0[1], 15, 15, 0, 0, Math.PI * 2);
    main(ring, on);
    const bars = new Path2D();
    for (const [p, q] of [[p0, S[0]!], [p0, S[2]!], [S[0]!, S[1]!], [S[2]!, S[3]!]] as const) {
      bars.moveTo(p[0], p[1]);
      bars.lineTo(q[0], q[1]);
    }
    main(bars, on);
  }
  localBox();
  if (v.assistantVisible && on) {
    // (reference lines through it, every so many degrees, across the view or its area)
    const step = Math.max(1, a.sh.density);
    for (let deg = 0; deg <= 180; deg += step) {
      const r = (deg * Math.PI) / 180, c = clipLine(p0, [p0[0] + Math.cos(r), p0[1] + Math.sin(r)], area, true, true);
      if (c) preview(line(c[0], c[1]));
    }
  }
  if (v.assistantVisible && !v.editing && complete) {
    const xs = new Path2D();
    xs.moveTo(p0[0] - 10, p0[1] - 10);
    xs.lineTo(p0[0] + 10, p0[1] + 10);
    xs.moveTo(p0[0] - 10, p0[1] + 10);
    xs.lineTo(p0[0] + 10, p0[1] - 10);
    main(xs, on);
  }
}

/** An ellipse's own frame (its middle, turned with its axis) on the view. */
const ellipseFrame = (m: DOMMatrix, e: Pick<EllipseFit, "c" | "ang">): DOMMatrix => new DOMMatrix().multiply(m).translate(e.c[0], e.c[1]).rotate((e.ang * 180) / Math.PI);
function ellipsePath(m: DOMMatrix, e: Pick<EllipseFit, "c" | "ang" | "a" | "b">): Path2D {
  const local = new Path2D(), out = new Path2D();
  local.ellipse(0, 0, Math.max(0, e.a), Math.max(0, e.b), 0, 0, Math.PI * 2);
  out.addPath(local, ellipseFrame(m, e));
  return out;
}
/** A ruler's marks along it, 16 px across (the minor ones half that), left out where they would be closer than 3 px. */
function rulerTicks(p1: Pt, p2: Pt, sh: AssistShared, v: DrawView, stroke: (p: Path2D) => void): void {
  const scale = 8, minor = scale / 2, threshold = 3, n = sh.subdivisions, m = sh.minorSubdivisions;
  const d = sub(p2, p1), l = len(d), step = l / n;
  if (step < threshold) return;
  const nx = d[1] / l, ny = -d[0] / l, path = new Path2D();
  const inView = (q: Pt): boolean => q[0] >= -scale && q[0] <= v.width + scale && q[1] >= -scale && q[1] <= v.height + scale;
  for (let i = 0; i <= n; i++) {
    const q: Pt = [p1[0] + (d[0] * i) / n, p1[1] + (d[1] * i) / n];
    if (inView(q)) {
      path.moveTo(q[0] - nx * scale, q[1] - ny * scale);
      path.lineTo(q[0] + nx * scale, q[1] + ny * scale);
    }
    if (i === n || step / m < threshold) continue;
    for (let j = 1; j < m; j++) {
      const r: Pt = [q[0] + (d[0] * j) / (n * m), q[1] + (d[1] * j) / (n * m)];
      if (inView(r)) {
        path.moveTo(r[0] - nx * minor, r[1] - ny * minor);
        path.lineTo(r[0] + nx * minor, r[1] + ny * minor);
      }
    }
  }
  stroke(path);
}
/** An infinite ruler's marks past its ends, across the view: each whole ruler length strong, the rest thin. */
function infiniteTicks(x: CanvasRenderingContext2D, p1: Pt, p2: Pt, sh: AssistShared, view: Poly, main: (p: Path2D) => void, preview: (p: Path2D) => void): void {
  void x;
  const scale = 8, minor = scale / 2, threshold = 3, n = sh.subdivisions, m = sh.minorSubdivisions;
  const d = sub(p2, p1), l = len(d), step = l / n;
  if (step < threshold) return;
  const nx = d[1] / l, ny = -d[0] / l;
  // (the clip in the line's own measure, the view grown by a mark's length)
  const grown: Poly = [[view[0]![0] - scale, view[0]![1] - scale], [view[1]![0] + scale, view[1]![1] - scale], [view[2]![0] + scale, view[2]![1] + scale], [view[3]![0] - scale, view[3]![1] + scale]];
  const c = clipLine(p1, p2, grown, true, true);
  if (!c) return;
  const tOf = (q: Pt): number => (Math.abs(d[0]) > Math.abs(d[1]) ? (q[0] - p1[0]) / d[0] : (q[1] - p1[1]) / d[1]);
  const ta = tOf(c[0]), tb = tOf(c[1]);
  const i0 = Math.floor(Math.min(ta, tb) * n), i1 = Math.ceil(Math.max(ta, tb) * n);
  const thin = new Path2D(), strong = new Path2D();
  for (let i = i0; i < i1; i++) {
    if (i >= 0 && i < n) continue;
    const q: Pt = [p1[0] + (d[0] * i) / n, p1[1] + (d[1] * i) / n];
    if (i !== n) {
      const path = i % n === 0 ? strong : thin;
      path.moveTo(q[0] - nx * scale, q[1] - ny * scale);
      path.lineTo(q[0] + nx * scale, q[1] + ny * scale);
    }
    if (step / m < threshold) continue;
    for (let j = 1; j < m; j++) {
      const r: Pt = [q[0] + (d[0] * j) / (n * m), q[1] + (d[1] * j) / (n * m)];
      thin.moveTo(r[0] - nx * minor, r[1] - ny * minor);
      thin.lineTo(r[0] + nx * minor, r[1] + ny * minor);
    }
  }
  main(strong);
  preview(thin);
}
/** A fixed-length ruler's handles marked: arrows round the first (it moves the ruler), arcs round the second (it turns it). */
function handleMarks(center: Pt, handle: Pt): Path2D {
  const path = new Path2D();
  for (let i = 0; i < 4; i++) {
    const r = (i * Math.PI) / 2, c = Math.cos(r), s = Math.sin(r), at = (px: number, py: number): Pt => [center[0] + px * c - py * s, center[1] + px * s + py * c];
    const a = at(12, -3), b = at(9, 0), e = at(12, 3);
    path.moveTo(a[0], a[1]);
    path.lineTo(b[0], b[1]);
    path.lineTo(e[0], e[1]);
  }
  // (two quarter arcs, at the right going up and at the left going down, as the original's)
  path.moveTo(handle[0] + 11, handle[1]);
  path.arc(handle[0], handle[1], 11, 0, -Math.PI / 2, true);
  path.moveTo(handle[0] - 11, handle[1]);
  path.arc(handle[0], handle[1], 11, Math.PI, Math.PI / 2, true);
  return path;
}

/** A new vanishing point's side handles, as the original places them: two each side, 70 and 140 px away. */
export const vanishingSides = (p: Pt): Pt[] => [[p[0] - 70, p[1]], [p[0] - 140, p[1]], [p[0] + 70, p[1]], [p[0] + 140, p[1]]];

/** When a handle of a vanishing point moved, its other handles follow as the original's: an inner side handle carries its outer one; an
 *  outer one moves the point where the two lines meet; the point carries both outer ones. */
export function followVanishing(l: AssistLayout, a: AssistItem, moved: number): void {
  if (a.kind !== "vanishingPoint" || a.side.length !== 4) return;
  const P = l.points, vp = P[a.h[0]!]!, s = a.side.map((i) => P[i]!);
  const extend = (from: Pt, through: Pt, outer: Pt, inner: Pt): Pt => {
    const extra = Math.max(2, len(sub(outer, inner))), d = sub(through, from), dl = len(d) || 1, total = dl + extra;
    return [from[0] + (d[0] / dl) * total, from[1] + (d[1] / dl) * total];
  };
  const set = (i: number, q: Pt): void => {
    P[i]![0] = q[0];
    P[i]![1] = q[1];
  };
  if (moved === a.side[0]) set(a.side[1]!, extend(vp, s[0]!, s[1]!, s[0]!));
  else if (moved === a.side[2]) set(a.side[3]!, extend(vp, s[2]!, s[3]!, s[2]!));
  else if (moved === a.side[1] || moved === a.side[3]) {
    const m = meet(s[0]!, s[1]!, s[2]!, s[3]!);
    if (m) set(a.h[0]!, m);
  } else if (moved === a.h[0]) {
    set(a.side[1]!, extend(vp, s[0]!, s[1]!, s[0]!));
    set(a.side[3]!, extend(vp, s[2]!, s[3]!, s[2]!));
  }
}
/** Where the lines through a, b and c, d meet (null: they are parallel). */
export function meet(a: Pt, b: Pt, c: Pt, d: Pt): Pt | null {
  const r = sub(b, a), s = sub(d, c), den = r[0] * s[1] - r[1] * s[0];
  if (den === 0) return null;
  const t = ((c[0] - a[0]) * s[1] - (c[1] - a[1]) * s[0]) / den;
  return [a[0] + r[0] * t, a[1] + r[1] * t];
}
/** A fixed-length ruler kept at its length: the first handle carries the second; the second only turns about the first. */
export function keepLength(l: AssistLayout, a: AssistItem, sh: AssistShared, moved: number, was: Pt): void {
  if ((a.kind !== "ruler" && a.kind !== "infiniteRuler") || !sh.fixed || a.h.length < 2) return;
  const P = l.points, c = P[a.h[0]!]!, h = P[a.h[1]!]!;
  if (moved === a.h[0]) {
    h[0] += c[0] - was[0];
    h[1] += c[1] - was[1];
  } else if (moved === a.h[1]) ensureLength(l, a, sh);
}
/** A fixed-length ruler's second handle put at its length from the first, the way it points. */
export function ensureLength(l: AssistLayout, a: AssistItem, sh: AssistShared): void {
  if (!sh.fixed || sh.fixedLength < 1e-3 || a.h.length < 2) return;
  const c = l.points[a.h[0]!]!, h = l.points[a.h[1]!]!, d = sub(h, c), dl = len(d);
  if (!dl) return;
  h[0] = c[0] + (d[0] / dl) * sh.fixedLength;
  h[1] = c[1] + (d[1] / dl) * sh.fixedLength;
}

/** The editor's buttons, in the original's order, and which are shown (Control Widget Options). */
export type EditorButton = "move" | "snap" | "lock" | "duplicate" | "delete";
export const EDITOR_BUTTONS: ReadonlyArray<readonly [EditorButton, string]> = [
  ["move", "Show Move"],
  ["snap", "Show Snapping"],
  ["lock", "Show Lock"],
  ["duplicate", "Show Duplicate"],
  ["delete", "Show Delete"],
];
