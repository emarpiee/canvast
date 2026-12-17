/** Perspective by hand, pure: four corners that are dragged, the points their sides go away to, and the points of a Perspective guide that lines and sides snap to (px). */
import { type Box, perspectiveOf } from "./warp";

export type Pt = readonly [number, number];
/** Corners: top left, top right, bottom right, bottom left. */
export type Quad = readonly [Pt, Pt, Pt, Pt];
export const quadOf = (b: Box): Quad => [[b.minX, b.minY], [b.maxX, b.minY], [b.maxX, b.maxY], [b.minX, b.maxY]];
const dist = (p: Pt, q: Pt): number => Math.hypot(p[0] - q[0], p[1] - q[1]);

/** Where the lines through a, b and c, d meet; null: side by side. */
export function meet(a: Pt, b: Pt, c: Pt, d: Pt): Pt | null {
  const ux = b[0] - a[0], uy = b[1] - a[1], vx = d[0] - c[0], vy = d[1] - c[1], det = ux * vy - uy * vx;
  if (Math.abs(det) < 1e-4 * Math.hypot(ux, uy) * Math.hypot(vx, vy)) return null;
  const t = ((c[0] - a[0]) * vy - (c[1] - a[1]) * vx) / det;
  return [a[0] + ux * t, a[1] + uy * t];
}

/** The two pairs of sides that can go away to a point: top and bottom, left and right, each from one corner to the other. */
const PAIRS = [[[0, 1], [3, 2]], [[0, 3], [1, 2]]] as const;
/** Where the top and bottom meet, and where the left and right do (null: side by side). */
export const vanishing = (q: Quad): [Pt | null, Pt | null] => PAIRS.map(([[a, b], [c, d]]) => meet(q[a], q[b], q[c], q[d])) as [Pt | null, Pt | null];

/** What a drag takes hold of: a corner (0 to 3), a side (4 top, 5 right, 6 bottom, 7 left), a vanishing point (8 across, 9 down) or all of it (10). */
export const WHOLE = 10;
export const sideMiddle = (q: Quad, i: number): Pt => { const a = q[i]!, b = q[(i + 1) % 4]!; return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; };
/** What of `q` a press at `p` takes hold of, within `reach`; -1: nothing, the press is outside it. */
export function handleAt(q: Quad, p: Pt, reach: number): number {
  const all: Array<Pt | null> = [...q, ...[0, 1, 2, 3].map((i) => sideMiddle(q, i)), ...vanishing(q)];
  let best = -1;
  all.forEach((at, i) => { if (at && dist(at, p) <= reach && (best < 0 || dist(at, p) < dist(all[best]!, p))) best = i; });
  if (best >= 0) return best;
  const sides = q.map((a, i) => { const b = q[(i + 1) % 4]!; return Math.sign((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0])); });
  return sides.every((s) => s === sides[0]) ? WHOLE : -1;
}

/** Whether `q` is a view of a flat thing. */
export const isView = (q: Quad): boolean => q.flat().every(Number.isFinite) && perspectiveOf({ minX: 0, minY: 0, maxX: 1, maxY: 1 }, q) !== null;

/** `q` with what a press took hold of (`handleAt`) moved from where it was to `to`; `even`: the corner beside it goes the other way, so the side stays level. */
export function dragQuad(q: Quad, handle: number, from: Pt, to: Pt, even = false): Quad {
  const dx = to[0] - from[0], dy = to[1] - from[1], out = q.map((p) => [...p]) as Array<[number, number]>;
  const by = (i: number, x: number, y: number): void => { out[i] = [out[i]![0] + x, out[i]![1] + y]; };
  if (handle < 4) {
    by(handle, dx, dy);
    if (even) { if (Math.abs(dy) > Math.abs(dx)) by([3, 2, 1, 0][handle]!, dx, -dy); else by([1, 0, 3, 2][handle]!, -dx, dy); }
  } else if (handle < 8) (by(handle - 4, dx, dy), by((handle - 3) % 4, dx, dy));
  else if (handle === WHOLE) for (let i = 0; i < 4; i++) by(i, dx, dy);
  else {
    // (the larger side stays; each corner of the other keeps its share of the way to the point)
    const pair = PAIRS[handle - 8]!, was = vanishing(q)[handle - 8];
    if (!was) return q;
    const at: Pt = [was[0] + dx, was[1] + dy], [[a, b], [c, d]] = pair, near = dist(q[a], q[c]) >= dist(q[b], q[d]) ? 0 : 1;
    for (const side of pair) {
      const n = q[side[near]]!, f = side[1 - near]!, t = dist(q[f]!, n) / (dist(was, n) || 1);
      out[f] = [n[0] + (at[0] - n[0]) * t, n[1] + (at[1] - n[1]) * t];
    }
  }
  return out as unknown as Quad;
}

/** How far (radians) a line may point away from a vanishing point and still snap to it. */
const SNAP_ANGLE = (4 * Math.PI) / 180;
/** The angle between the lines (not the ways) p→q and p→v. */
const apart = (p: Pt, q: Pt, v: Pt): number => { const a = Math.abs(Math.atan2(q[1] - p[1], q[0] - p[0]) - Math.atan2(v[1] - p[1], v[0] - p[0])) % Math.PI; return Math.min(a, Math.PI - a); };
/** `to`, the end of a line from `from`, put on the line through `from` and the point of `points` it points nearest to (or away from); null: it points at none. */
export function towards(from: Pt, to: Pt, points: readonly Pt[], reach = SNAP_ANGLE): Pt | null {
  let best: Pt | null = null, off = reach;
  if (dist(from, to) < 1e-9) return null;
  for (const v of points) if (dist(from, v) > 1e-9 && apart(from, to, v) <= off) (best = v), (off = apart(from, to, v));
  if (!best) return null;
  const ux = (best[0] - from[0]) / dist(best, from), uy = (best[1] - from[1]) / dist(best, from), t = (to[0] - from[0]) * ux + (to[1] - from[1]) * uy;
  return [from[0] + ux * t, from[1] + uy * t];
}

/** A dragged corner of `q` put where its sides point at `points`: both of them, where the two lines cross, or the one that nearly does. */
export function cornerTowards(q: Quad, corner: number, points: readonly Pt[]): Pt | null {
  const p = q[corner]!, lines = [(corner + 1) % 4, (corner + 3) % 4].flatMap((i) => { const at = towards(q[i]!, p, points); return at ? [[q[i]!, at] as const] : []; });
  if (lines.length === 2) { const x = meet(lines[0]![0], lines[0]![1], lines[1]![0], lines[1]![1]); if (x && dist(x, p) <= 24) return x; }
  return lines.sort((a, b) => dist(a[1], p) - dist(b[1], p))[0]?.[1] ?? null;
}

/** The guides that have vanishing points. */
export const VANISHING_GUIDES: ReadonlySet<string> = new Set(["perspective", "ground-plane"]);
/**
 * The vanishing points of a guide made with the settings `v`, from its lines as they lie now (each one's ends), turned by `turn` radians
 * in all: as the generator places them in its box (src/gen/guides.ts `perspective`, guides-more.ts `groundPlane`).
 */
export function guidePoints(id: string, v: Readonly<Record<string, number | string | boolean>>, ends: readonly Pt[], turn: number): Pt[] {
  if (!VANISHING_GUIDES.has(id) || !ends.length) return [];
  const n = (k: string, or: number): number => (typeof v[k] === "number" ? (v[k] as number) : or);
  const box = (of: readonly Pt[]): Box => of.reduce((b, [x, y]) => ({ minX: Math.min(b.minX, x), minY: Math.min(b.minY, y), maxX: Math.max(b.maxX, x), maxY: Math.max(b.maxY, y) }), { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity });
  if (id === "ground-plane") {
    // (its lines all start at its point: the end the most of them share)
    const near = 1e-3 * Math.max(box(ends).maxX - box(ends).minX, box(ends).maxY - box(ends).minY), key = (p: Pt): string => `${Math.round(p[0] / near)},${Math.round(p[1] / near)}`, many = new Map<string, { p: Pt; n: number }>();
    for (const p of ends) { const had = many.get(key(p)); if (had) had.n++; else many.set(key(p), { p, n: 1 }); }
    const most = [...many.values()].sort((a, b) => b.n - a.n)[0]!;
    return most.n > 2 ? [most.p] : [];
  }
  const all = box(ends), cx = (all.minX + all.maxX) / 2, cy = (all.minY + all.maxY) / 2;
  const spun = (p: Pt, a: number): Pt => { const c = Math.cos(a), s = Math.sin(a), x = p[0] - cx, y = p[1] - cy; return [cx + x * c - y * s, cy + x * s + y * c]; };
  const b = box(ends.map((p) => spun(p, -turn))), level = v["level"] !== "no", count = Number(v["points"] ?? 2), horizon = n("horizon", 50);
  const at = (x: number, y: number): Pt => spun([b.minX + (x / 100) * (b.maxX - b.minX), b.minY + (y / 100) * (b.maxY - b.minY)], turn);
  return [at(n("x1", 12), level ? horizon : n("y1", 50)), ...(count > 1 ? [at(n("x2", 88), level ? horizon : n("y2", 50))] : []), ...(count > 2 ? [at(n("x3", 50), n("y3", 130))] : [])];
}
