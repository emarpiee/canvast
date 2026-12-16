/** Skew, perspective, bends, grids and pushes of points, pure: what `item.transform` and `item.warp` put every node of a shape through. */
import { through } from "./mesh";
import { NODE, type SubPath } from "./path";

export type PointMap = (x: number, y: number) => [number, number];
export interface Box { minX: number; minY: number; maxX: number; maxY: number }

/** Leaning by angles (degrees) about the middle of a box: `ax` moves the top against the bottom, `ay` the left against the right. */
export function skewOf(b: Box, ax: number, ay: number): PointMap {
  const cx = (b.minX + b.maxX) / 2, cy = (b.minY + b.maxY) / 2, tx = Math.tan((ax * Math.PI) / 180), ty = Math.tan((ay * Math.PI) / 180);
  return (x, y) => [x + tx * (y - cy), y + ty * (x - cx)];
}

/** A box seen in perspective, its corners (top left, top right, bottom right, bottom left) at these points; null: they are no such view (crossed, folded or flat). */
export function perspectiveOf(b: Box, q: ReadonlyArray<readonly number[]>): PointMap | null {
  const [[x0, y0], [x1, y1], [x2, y2], [x3, y3]] = q as unknown as [[number, number], [number, number], [number, number], [number, number]], w = b.maxX - b.minX, h = b.maxY - b.minY;
  if (!(w > 0 && h > 0)) return null;
  // (a view of a flat thing turns the same way at every corner)
  const turns = q.map((p, i) => { const n = q[(i + 1) % 4]!, m = q[(i + 2) % 4]!; return Math.sign((n[0]! - p[0]!) * (m[1]! - n[1]!) - (n[1]! - p[1]!) * (m[0]! - n[0]!)); });
  if (!turns[0] || turns.some((t) => t !== turns[0])) return null;
  const sx = x0 - x1 + x2 - x3, sy = y0 - y1 + y2 - y3, dx1 = x1 - x2, dx2 = x3 - x2, dy1 = y1 - y2, dy2 = y3 - y2, det = dx1 * dy2 - dx2 * dy1;
  const g = (sx * dy2 - dx2 * sy) / det, k = (dx1 * sy - sx * dy1) / det, a = x1 - x0 + g * x1, c = x3 - x0 + k * x3, d = y1 - y0 + g * y1, e = y3 - y0 + k * y3;
  return (x, y) => { const u = (x - b.minX) / w, v = (y - b.minY) / h, z = g * u + k * v + 1; return [(a * u + c * v + x0) / z, (d * u + e * v + y0) / z]; };
}

/** Where a box's corners go on a plane whose near edge is where it is and which goes away to a vanishing point. */
export function planeCorners(b: Box, to: readonly [number, number], near: "left" | "right" | "top" | "bottom", depth: number): number[][] | null {
  const [x, y] = to, wall = near === "left" || near === "right", long = wall ? b.maxX - b.minX : b.maxY - b.minY, edge = near === "left" ? b.minX : near === "right" ? b.maxX : near === "top" ? b.minY : b.maxY, sign = near === "left" || near === "top" ? 1 : -1;
  const far = wall ? x - edge : y - edge, t = (sign * long * depth) / far;
  // (the far edge lies between the near one and the point, never past it)
  if (!(far * sign > 0) || !(t > 0)) return null;
  const k = t / (1 + t), go = (px: number, py: number): number[] => [px + (x - px) * k, py + (y - py) * k], tl = [b.minX, b.minY], tr = [b.maxX, b.minY], br = [b.maxX, b.maxY], bl = [b.minX, b.maxY], g = (p: number[]): number[] => go(p[0]!, p[1]!);
  return near === "left" ? [tl, g(tl), g(bl), bl] : near === "right" ? [g(tr), tr, br, g(br)] : near === "top" ? [tl, tr, g(tr), g(tl)] : [g(bl), g(br), br, bl];
}

/** Each curve of a part in `n` pieces, the same line: a curve bends only as finely as it has nodes. */
export function finer(s: SubPath, n: number): SubPath {
  const m = s.n.length / NODE, ends = s.closed ? m : m - 1, out: number[][] = [Array.from(s.n.slice(0, NODE))];
  for (let i = 0; i < ends; i++) {
    const b = Array.from(s.n.slice(((i + 1) % m) * NODE, ((i + 1) % m) * NODE + NODE));
    let a = out.at(-1)!;
    for (let k = n; k > 1; k--) {
      const t = 1 / k, mix = (p: number[], q: number[]): number[] => [p[0]! + (q[0]! - p[0]!) * t, p[1]! + (q[1]! - p[1]!) * t];
      const p0 = [a[0]!, a[1]!], p1 = [a[4]!, a[5]!], p2 = [b[2]!, b[3]!], p3 = [b[0]!, b[1]!], q0 = mix(p0, p1), q1 = mix(p1, p2), q2 = mix(p2, p3), r0 = mix(q0, q1), r1 = mix(q1, q2), at = mix(r0, r1);
      (a[4] = q0[0]!), (a[5] = q0[1]!), (b[2] = q2[0]!), (b[3] = q2[1]!);
      out.push((a = [at[0]!, at[1]!, r0[0]!, r0[1]!, r1[0]!, r1[1]!]));
    }
    if (s.closed && i === ends - 1) (out[0]![2] = b[2]!), (out[0]![3] = b[3]!);
    else out.push(b);
  }
  return { closed: s.closed, n: out.flat() };
}

/** Bent into an arc along its width (`down`: along its height): 180 is half a circle, its ends down (below 0: up; `down`: to the left, or the right). */
export function bendOf(b: Box, degrees: number, down = false): PointMap {
  const turn = (degrees * Math.PI) / 180, long = down ? b.maxY - b.minY : b.maxX - b.minX, u0 = down ? (b.minY + b.maxY) / 2 : (b.minX + b.maxX) / 2, v0 = down ? (b.minX + b.maxX) / 2 : (b.minY + b.maxY) / 2;
  if (!turn || !(long > 0)) return (x, y) => [x, y];
  const r = long / turn, side = down ? -1 : 1;
  const at = (u: number, v: number): [number, number] => { const a = (u - u0) / r, far = r - side * (v - v0); return [u0 + far * Math.sin(a), v0 + side * (r - far * Math.cos(a))]; };
  return down ? (x, y) => { const [u, v] = at(y, x); return [v, u]; } : at;
}

/** Laid along a line: its width goes along it from its start (as long as the box is wide, or the whole line when `fit`), what is over its middle stays over the line. */
export function alongOf(b: Box, line: ReadonlyArray<readonly number[]>, fit: boolean): PointMap | null {
  const far = [0];
  for (let i = 1; i < line.length; i++) far.push(far[i - 1]! + Math.hypot(line[i]![0]! - line[i - 1]![0]!, line[i]![1]! - line[i - 1]![1]!));
  const whole = far.at(-1)!, w = b.maxX - b.minX, mid = (b.minY + b.maxY) / 2;
  if (!(whole > 0 && w > 0)) return null;
  /** The line's place and way `s` along it, going straight on past its ends. */
  const at = (s: number): [number, number, number, number] => {
    let lo = 0, hi = far.length - 2;
    while (lo < hi) { const m = (lo + hi + 1) >> 1; if (far[m]! <= s) lo = m; else hi = m - 1; }
    const p = line[lo]!, q = line[lo + 1]!, l = far[lo + 1]! - far[lo]! || 1, t = (s - far[lo]!) / l;
    return [p[0]! + (q[0]! - p[0]!) * t, p[1]! + (q[1]! - p[1]!) * t, (q[0]! - p[0]!) / l, (q[1]! - p[1]!) / l];
  };
  // (its way is the mean of a little before and after: a corner of the line fans out, and does not fold)
  const soft = Math.max(whole / 200, (b.maxY - b.minY) / 8);
  return (x, y) => {
    const s = ((x - b.minX) / w) * (fit ? whole : w), [px, py] = at(s), a = at(Math.max(-soft, s - soft)), z = at(s + soft), dx = a[2] + z[2], dy = a[3] + z[3], l = Math.hypot(dx, dy) || 1, up = y - mid;
    return [px - (dy / l) * up, py + (dx / l) * up];
  };
}

/** Bent by a grid laid over the box, its points (row by row) moved to these: smooth between them, what is past an edge goes on as it was going. */
export function gridOf(b: Box, cols: number, points: ReadonlyArray<readonly number[]>): PointMap {
  const rows = points.length / cols, w = b.maxX - b.minX || 1, h = b.maxY - b.minY || 1;
  const node = (i: number, j: number, k: number): number => {
    if (i < 0) return 2 * node(0, j, k) - node(1, j, k);
    if (i >= cols) return 2 * node(cols - 1, j, k) - node(cols - 2, j, k);
    if (j < 0) return 2 * node(i, 0, k) - node(i, 1, k);
    if (j >= rows) return 2 * node(i, rows - 1, k) - node(i, rows - 2, k);
    return points[j * cols + i]![k]!;
  };
  return (x, y) => {
    const u = ((x - b.minX) / w) * (cols - 1), v = ((y - b.minY) / h) * (rows - 1), i = Math.min(cols - 2, Math.max(0, Math.floor(u))), j = Math.min(rows - 2, Math.max(0, Math.floor(v)));
    const of = (k: number): number => { const row = (q: number): number => through(node(i - 1, q, k), node(i, q, k), node(i + 1, q, k), node(i + 2, q, k), u - i); return through(row(j - 1), row(j), row(j + 1), row(j + 2), v - j); };
    return [of(0), of(1)];
  };
}

/** Pushed along a line by a round brush: what is in its middle goes all the way with it (`strength` 1), what is at its edge stays. */
export function pushOf(line: ReadonlyArray<readonly number[]>, radius: number, strength: number): PointMap {
  // (in steps much shorter than the brush: one long one would fold what is before it over itself)
  const steps: number[][] = [];
  for (let i = 1; i < line.length; i++) {
    const a = line[i - 1]!, b = line[i]!, n = Math.max(1, Math.ceil(Math.hypot(b[0]! - a[0]!, b[1]! - a[1]!) / (radius / 5)));
    for (let k = 0; k < n; k++) steps.push([a[0]! + ((b[0]! - a[0]!) * k) / n, a[1]! + ((b[1]! - a[1]!) * k) / n, (b[0]! - a[0]!) / n, (b[1]! - a[1]!) / n]);
  }
  return (x, y) => {
    for (const [cx, cy, dx, dy] of steps as Array<[number, number, number, number]>) {
      const d = ((x - cx) ** 2 + (y - cy) ** 2) / (radius * radius);
      if (d < 1) { const k = strength * (1 - d) ** 2; (x += dx * k), (y += dy * k); }
    }
    return [x, y];
  };
}

/** Each curve longer than `most` cut into pieces no longer, where `near` says (a box): only as many nodes as the bend needs. */
export function cutTo(s: SubPath, most: number, near: Box | null = null): SubPath {
  const m = s.n.length / NODE, ends = s.closed ? m : m - 1, out: SubPath[] = [];
  let cut = false;
  for (let i = 0; i < ends; i++) {
    const at = (j: number): number[] => Array.from(s.n.slice((j % m) * NODE, (j % m) * NODE + NODE)), a = at(i), b = at(i + 1);
    // (a straight side with no handles: its pieces as long as each other)
    if (a[4] === a[0] && a[5] === a[1] && b[2] === b[0] && b[3] === b[1]) { const dx = (b[0]! - a[0]!) / 3, dy = (b[1]! - a[1]!) / 3; (a[4] = a[0]! + dx), (a[5] = a[1]! + dy), (b[2] = b[0]! - dx), (b[3] = b[1]! - dy); }
    const xs = [a[0]!, a[4]!, b[2]!, b[0]!], ys = [a[1]!, a[5]!, b[3]!, b[1]!];
    const long = Math.hypot(xs[1]! - xs[0]!, ys[1]! - ys[0]!) + Math.hypot(xs[2]! - xs[1]!, ys[2]! - ys[1]!) + Math.hypot(xs[3]! - xs[2]!, ys[3]! - ys[2]!);
    const apart = near && (Math.max(...xs) < near.minX || Math.min(...xs) > near.maxX || Math.max(...ys) < near.minY || Math.min(...ys) > near.maxY), n = apart ? 1 : Math.min(64, Math.max(1, Math.ceil(long / most - 1e-6)));
    cut ||= n > 1;
    out.push(n > 1 ? finer({ closed: false, n: [...a, ...b] }, n) : { closed: false, n: [...a, ...b] });
  }
  if (!cut) return s;
  // (joined again: where two pieces meet, the handle in is the one's and the handle out the next one's)
  const nodes: number[][] = [];
  out.forEach((p, i) => { for (let j = i ? NODE : 0; j < p.n.length; j += NODE) nodes.push(Array.from(p.n.slice(j, j + NODE))); if (i + 1 < out.length) { const q = nodes.at(-1)!, f = out[i + 1]!.n; (q[4] = f[4]!), (q[5] = f[5]!); } });
  if (s.closed) { const last = nodes.pop()!; (nodes[0]![2] = last[2]!), (nodes[0]![3] = last[3]!); }
  return { closed: s.closed, n: nodes.flat() };
}
