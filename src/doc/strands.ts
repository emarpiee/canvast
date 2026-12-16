/**
 * Many fine lines growing from inside a shape (hair, fur, grass, threads), and the shapes between two shapes. Pure: polygons and lines in px,
 * the same for the same seed.
 */
import { insidePolygon } from "./gaps";
import { noise } from "./pen-line";

export type Polygon = readonly number[];
type Nodes = ReadonlyArray<readonly number[]>;

/** A part of a path by its nodes ([x, y, inX, inY, outX, outY]) as a polygon of x, y pairs, `steps` to a curve. */
export function polygonOf(nodes: Nodes, steps = 12): number[] {
  const out: number[] = [], n = nodes.length;
  for (let i = 0; i < n; i++) {
    const a = nodes[i]!, b = nodes[(i + 1) % n]!, [ax, ay, , , px, py] = a as number[], [bx, by, qx, qy] = b as number[];
    const straight = px === ax && py === ay && qx === bx && qy === by, m = straight ? 1 : steps;
    for (let k = 0; k < m; k++) {
      const t = k / m, u = 1 - t;
      for (const [p0, p1, p2, p3] of [[ax!, px!, qx!, bx!], [ay!, py!, qy!, by!]] as const) out.push(u * u * u * p0 + 3 * u * u * t * p1 + 3 * u * t * t * p2 + t * t * t * p3);
    }
  }
  return out;
}

/** Whether a point is inside a shape of several parts (a part inside another is a hole). */
const within = (shape: readonly Polygon[], x: number, y: number): boolean => shape.reduce((v, p) => v !== insidePolygon(p, x, y), false);

export interface Strands {
  readonly count: number;
  readonly length: number;
  /** The way they grow, degrees (0 right, 90 down), when no line of `flow` says it. */
  readonly direction: number;
  readonly flow?: ReadonlyArray<ReadonlyArray<readonly number[]>>;
  /** How far each may lean from that way, degrees; how unlike their lengths are, 0 to 1. */
  readonly spread: number;
  readonly uneven: number;
  /** 0 straight to 100. */
  readonly curl: number;
  /** Cut where the shape ends. */
  readonly inside: boolean;
  readonly seed: number;
}

/** The way at a point of the nearest line of `flow`, radians. */
function wayAt(flow: NonNullable<Strands["flow"]>, x: number, y: number): number {
  let least = Infinity, way = 0;
  for (const l of flow) for (let i = 1; i < l.length; i++) {
    const [ax, ay] = l[i - 1]! as [number, number], [bx, by] = l[i]! as [number, number], dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy;
    if (!l2) continue;
    const t = Math.min(1, Math.max(0, ((x - ax) * dx + (y - ay) * dy) / l2)), d = Math.hypot(x - ax - t * dx, y - ay - t * dy);
    if (d < least) (least = d), (way = Math.atan2(dy, dx));
  }
  return way;
}

const halton = (i: number, b: number): number => { let f = 1, r = 0; for (let n = i; n > 0; n = Math.floor(n / b)) (f /= b), (r += f * (n % b)); return r; };
const STEPS = 7;

/** The lines, the ones that lie under first; `at`: 0 to 1, each one's own number (for its colour). */
export function strandsIn(shape: readonly Polygon[], s: Strands): Array<{ points: number[][]; at: number }> {
  const xs = shape.flatMap((p) => p.filter((_, i) => i % 2 === 0)), ys = shape.flatMap((p) => p.filter((_, i) => i % 2 === 1));
  const x0 = xs.reduce((a, b) => Math.min(a, b), Infinity), x1 = xs.reduce((a, b) => Math.max(a, b), -Infinity), y0 = ys.reduce((a, b) => Math.min(a, b), Infinity), y1 = ys.reduce((a, b) => Math.max(a, b), -Infinity);
  const out: Array<{ points: number[][]; at: number; down: number }> = [], rnd = (n: number, k: number): number => (noise(n, s.seed * 13 + k * 101) + 1) / 2, size = Math.max(x1 - x0, y1 - y0);
  // (their roots evenly over the shape, as no grid: the same spread however many there are)
  for (let i = 1, n = 0; n < s.count && i < s.count * 60 + 1000; i++) {
    const x = x0 + (x1 - x0) * ((halton(i, 2) + (s.seed % 97) / 97) % 1), y = y0 + (y1 - y0) * ((halton(i, 3) + (s.seed % 89) / 89) % 1);
    if (!within(shape, x, y)) continue;
    const base = s.flow?.length ? wayAt(s.flow, x, y) : (s.direction * Math.PI) / 180, lean = ((rnd(n, 1) * 2 - 1) * s.spread * Math.PI) / 180, long = s.length * (1 - s.uneven * rnd(n, 2));
    // (near ones curl alike, so they lie in locks)
    const bend = (s.curl / 100) * Math.PI * 1.6 * (noise((x / size) * 5, s.seed + 5) * 0.6 + noise((y / size) * 5, s.seed + 9) * 0.6 + (rnd(n, 3) - 0.5) * 0.5);
    const points = [[x, y]];
    let px = x, py = y;
    for (let k = 0; k < STEPS; k++) {
      const way = (s.flow?.length ? wayAt(s.flow, px, py) : base) + lean + bend * ((k + 0.5) / STEPS);
      (px += (Math.cos(way) * long) / STEPS), (py += (Math.sin(way) * long) / STEPS);
      if (s.inside && !within(shape, px, py)) break;
      points.push([px, py]);
    }
    if (points.length < 2) continue;
    out.push({ points: points.map((p) => p.map((v) => Math.round(v * 100) / 100)), at: rnd(n, 4), down: x * Math.cos(base) + y * Math.sin(base) });
    n++;
  }
  return out.sort((a, b) => b.down - a.down).map(({ points, at }) => ({ points, at })); // (as on a head: what grows higher lies over what grows lower)
}

/** `n` points evenly along a closed polygon. */
function evenly(p: Polygon, n: number): number[][] {
  const m = p.length / 2, at = [0];
  for (let i = 0; i < m; i++) at.push(at[i]! + Math.hypot(p[(2 * i + 2) % p.length]! - p[2 * i]!, p[(2 * i + 3) % p.length]! - p[2 * i + 1]!));
  const long = at[m]!, out: number[][] = [];
  for (let k = 0, i = 0; k < n; k++) {
    const d = (k / n) * long;
    while (i < m - 1 && at[i + 1]! < d) i++;
    const t = (d - at[i]!) / (at[i + 1]! - at[i]! || 1), a = 2 * i, b = (2 * i + 2) % p.length;
    out.push([p[a]! + (p[b]! - p[a]!) * t, p[a + 1]! + (p[b + 1]! - p[a + 1]!) * t]);
  }
  return out;
}
const areaOf = (p: readonly (readonly number[])[]): number => p.reduce((s, [x, y], i) => { const [u, v] = p[(i + 1) % p.length]!; return s + (x! * v! - u! * y!) / 2; }, 0);
const BLEND_POINTS = 120;

/** The outlines `steps` between two closed polygons, the first's neighbour first: each point goes to the one nearest its place on the other. */
export function shapesBetween(a: Polygon, b: Polygon, steps: number): number[][][] {
  const p = evenly(a, BLEND_POINTS), q = evenly(b, BLEND_POINTS);
  if (Math.sign(areaOf(p)) !== Math.sign(areaOf(q))) q.reverse();
  const mid = (l: number[][]): [number, number] => [l.reduce((s, v) => s + v[0]!, 0) / l.length, l.reduce((s, v) => s + v[1]!, 0) / l.length], [px, py] = mid(p), [qx, qy] = mid(q);
  let best = 0, least = Infinity;
  for (let o = 0; o < BLEND_POINTS; o++) {
    let d = 0;
    for (let i = 0; i < BLEND_POINTS; i++) { const v = q[(i + o) % BLEND_POINTS]!; d += (v[0]! - qx - p[i]![0]! + px) ** 2 + (v[1]! - qy - p[i]![1]! + py) ** 2; }
    if (d < least) (least = d), (best = o);
  }
  return Array.from({ length: steps }, (_, s) => { const t = (s + 1) / (steps + 1); return p.map((v, i) => { const w = q[(i + best) % BLEND_POINTS]!; return [v[0]! + (w[0]! - v[0]!) * t, v[1]! + (w[1]! - v[1]!) * t]; }); });
}

/** A closed smooth line through points, as SVG path data. */
export function smoothData(p: readonly (readonly number[])[]): string {
  const n = p.length, r = (v: number): string => String(Math.round(v * 100) / 100), at = (i: number): readonly number[] => p[(i + n) % n]!;
  let d = `M${r(p[0]![0]!)} ${r(p[0]![1]!)}`;
  for (let i = 0; i < n; i++) {
    const [a, b, c, e] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
    d += `C${r(b[0]! + (c[0]! - a[0]!) / 6)} ${r(b[1]! + (c[1]! - a[1]!) / 6)} ${r(c[0]! - (e[0]! - b[0]!) / 6)} ${r(c[1]! - (e[1]! - b[1]!) / 6)} ${r(c[0]!)} ${r(c[1]!)}`;
  }
  return `${d}Z`;
}

/** The outline of one strand as SVG path data: `width` at its widest, thin where it tapers (end, start, both, none). */
export function strandData(points: readonly (readonly number[])[], width: number, taper: string): string {
  const n = points.length, side = (i: number, s: number): number[] => {
    const a = points[Math.max(0, i - 1)]!, b = points[Math.min(n - 1, i + 1)]!, x = b[0]! - a[0]!, y = b[1]! - a[1]!, l = Math.hypot(x, y) || 1, t = i / (n - 1);
    const thin = (taper === "end" || taper === "both" ? Math.sin((Math.PI / 2) * Math.min(1, (1 - t) * 1.25)) : 1) * (taper === "start" || taper === "both" ? Math.sin((Math.PI / 2) * Math.min(1, t * 2)) : 1), w = (width / 2) * Math.max(0.04, thin) * s;
    return [points[i]![0]! - (y / l) * w, points[i]![1]! + (x / l) * w];
  };
  return smoothData([...points.map((_, i) => side(i, 1)), ...points.map((_, i) => side(n - 1 - i, -1))]);
}
