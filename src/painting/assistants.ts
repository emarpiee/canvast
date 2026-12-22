/**
 * Painting assistants as the original has them: guides placed on the painting (rulers, vanishing points) that a stroke can snap to. Each
 * assistant is points (its handles, which assistants can share) and what the original shares between an assistant's copies (snapping
 * on, locked, limited to an area, its own colour, its editor's offset, its kind's values). Only the handles and the list are undone, as
 * the original's undo keeps them; the rest stays as set.
 *
 * Coordinates are the painting's px; drawing is in the view's px (lines a screen pixel or two wide at any zoom, as the original's).
 */

export type Pt = [number, number];

export type AssistantKind = "infiniteRuler" | "parallelRuler" | "ruler" | "vanishingPoint";
/** The kinds by name, sorted by name as the original's Add list. */
export const ASSISTANT_KINDS: ReadonlyArray<readonly [AssistantKind, string]> = [
  ["infiniteRuler", "Infinite Ruler"],
  ["parallelRuler", "Parallel Ruler"],
  ["ruler", "Ruler"],
  ["vanishingPoint", "Vanishing Point"],
];
/** The kinds that can be limited to an area (Limit assistant to area shows for these). */
export const LOCAL_KINDS: readonly AssistantKind[] = ["vanishingPoint", "parallelRuler"];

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
}
/** The original's default colour for assistants (and for a custom colour). */
export const ASSIST_COLOUR = "#b0b0b0ff";
export const SHARED_DEFAULTS: AssistShared = { snap: true, locked: false, local: false, custom: false, customColour: ASSIST_COLOUR, offset: [0, 0], subdivisions: 0, minorSubdivisions: 0, fixed: false, fixedLength: 0, density: 15 };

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
    list.push({ id, kind, h: [...h], side: [...side] });
    shared.set(id, sh);
  }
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
  if (a.item.kind === "ruler" || a.item.kind === "parallelRuler") return p.length > 1 ? [(p[0]![0] + p[1]![0]) / 2, (p[0]![1] + p[1]![1]) / 2] : (p[0] ?? [0, 0]);
  return p[0] ?? [0, 0];
}
export const editorAt = (a: Placed): Pt => {
  const d = defaultEditor(a);
  return [d[0] + a.sh.offset[0], d[1] + a.sh.offset[1]];
};
/** The area a limited assistant works in (null: everywhere). */
export function localRect(a: Placed): { x0: number; y0: number; x1: number; y1: number } | null {
  if (!a.sh.local) return null;
  const [i, j] = a.item.kind === "vanishingPoint" ? [1, 2] : a.item.kind === "parallelRuler" ? [2, 3] : [-1, -1];
  const p = a.pts[i], q = a.pts[j];
  if (!p || !q) return null;
  return { x0: Math.min(p[0], q[0]), y0: Math.min(p[1], q[1]), x1: Math.max(p[0], q[0]), y1: Math.max(p[1], q[1]) };
}
const inRect = (r: { x0: number; y0: number; x1: number; y1: number }, p: Pt): boolean => p[0] >= r.x0 && p[0] <= r.x1 && p[1] >= r.y0 && p[1] <= r.y1;

/** What a stroke learns about an assistant as it goes: whether it has been inside the assistant's area yet. */
export interface RunState {
  inside: boolean;
}

/** Where the assistant takes `pt` (null: it does not snap there), the stroke having begun at `begin`, as the original's. */
export function adjustPosition(a: Placed, pt: Pt, begin: Pt, threshold: number, run: RunState): Pt | null {
  if (!isComplete(a)) return null;
  const p = a.pts;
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
    case "parallelRuler":
    case "vanishingPoint": {
      const q = adjustPosition(a, pt, begin, 0, run);
      return q ? [q, begin] : null;
    }
  }
}

/** The snapping of the assistants together, as the original's decoration: the nearest that can snap, or the one a stroke chose first. */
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
        const q = adjustPosition(a, pt, begin, threshold, this.run(a.item.id));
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
  /** Painting px to view px. */
  toView(p: Pt): Pt;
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
