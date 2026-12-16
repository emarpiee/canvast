/** Skew and perspective of points, pure: what `item.transform` puts every node of a shape through. */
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
