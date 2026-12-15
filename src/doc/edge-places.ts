/**
 * Places along the edge of a shape, or along a line (ADR 0154, the "edge" grid of a texture): evenly spaced, a whole number of them round a
 * closed edge, each turned so its top points out of the shape (to the left of an open line). Pure: plain numbers in the shape's own units.
 */
import { polylineOf } from "./fit-curve";
import type { SubPath } from "./path";

/** A place: x, y, and its turn in degrees. Every second one (from 1) lies halfway between two others. */
export type Place = readonly [number, number, number];

/** Whether a point is inside these closed outlines (holes left out). */
function within(lines: readonly (readonly number[])[], x: number, y: number): boolean {
  let odd = false;
  for (const p of lines) for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) {
    const [ax, ay, bx, by] = [p[i]!, p[i + 1]!, p[j]!, p[j + 1]!];
    if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) odd = !odd;
  }
  return odd;
}

/** The line moved to one side by `by` (its left, as it goes), corners kept sharp; what would come nearer to the line than that (past a corner, in a narrow part) is left out. */
function moved(p: readonly number[], closed: boolean, by: number): number[] {
  const n = p.length / 2, segs = closed ? n : n - 1;
  const dir = (i: number): [number, number] => {
    const a = ((i % segs) + segs) % segs, b = (a + 1) % n, dx = p[2 * b]! - p[2 * a]!, dy = p[2 * b + 1]! - p[2 * a + 1]!, l = Math.hypot(dx, dy) || 1;
    return [dx / l, dy / l];
  };
  const near = (x: number, y: number): boolean => {
    for (let i = 0; i < segs; i++) {
      const b = (i + 1) % n, [ax, ay] = [p[2 * i]!, p[2 * i + 1]!], dx = p[2 * b]! - ax, dy = p[2 * b + 1]! - ay, t = Math.min(1, Math.max(0, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)));
      if (Math.hypot(x - ax - t * dx, y - ay - t * dy) < Math.abs(by) * 0.97) return true;
    }
    return false;
  };
  const out: number[] = [];
  for (let i = 0; i < n; i++) {
    const a = dir(closed || i > 0 ? i - 1 : 0), b = dir(closed || i < n - 1 ? i : segs - 1);
    const mx = a[1] + b[1], my = -(a[0] + b[0]), k = by / Math.max(0.25, (mx * mx + my * my) / 4) / 2; // (a very sharp corner: no farther than four times as far)
    const x = p[2 * i]! + mx * k, y = p[2 * i + 1]! + my * k;
    if (!near(x, y)) out.push(x, y);
  }
  return out;
}

/**
 * The places along `subs`, about `step` apart: `inset` inside the edge of a closed shape (or to the right of an open line; less than nothing:
 * outside), the first of them `from` along it. At most `most` in all (null: there would be more).
 */
export function placesAlong(subs: readonly SubPath[], step: number, inset: number, from: number, most: number): Place[] | null {
  const tol = Math.max(step / 40, Number.MIN_VALUE), lines = subs.map((s) => {
    const all = polylineOf(s, tol), p: number[] = [];
    // (no point twice in a row: a side of no length has no way to go)
    for (let i = 0; i < all.length; i += 2) if (!p.length || Math.hypot(all[i]! - p[p.length - 2]!, all[i + 1]! - p[p.length - 1]!) > tol / 10) p.push(all[i]!, all[i + 1]!);
    while (s.closed && p.length > 4 && Math.hypot(p[0]! - p[p.length - 2]!, p[1]! - p[p.length - 1]!) <= tol / 10) p.length -= 2; // (a closed one ends where it starts)
    return p;
  });
  const closedOnes = lines.filter((_, i) => subs[i]!.closed), out: Place[] = [];
  for (const [i, p] of lines.entries()) {
    const closed = subs[i]!.closed;
    if (p.length < (closed ? 6 : 4) || !(step > 0)) continue;
    // which side is out: the one where the shape is not (asked at a few places)
    let left = 1;
    if (closed) {
      let votes = 0;
      for (let k = 0; k < 9; k++) {
        const a = 2 * Math.floor((k * (p.length / 2)) / 9), b = (a + 2) % p.length, dx = p[b]! - p[a]!, dy = p[b + 1]! - p[a + 1]!, l = Math.hypot(dx, dy) || 1, x = (p[a]! + p[b]!) / 2, y = (p[a + 1]! + p[b + 1]!) / 2;
        votes += within(closedOnes, x + (dy / l) * tol, y - (dx / l) * tol) ? -1 : 1;
      }
      left = votes < 0 ? -1 : 1;
    }
    const q = inset === 0 ? [...p] : moved(p, closed, -left * inset);
    const n = q.length / 2;
    if (n < 2) continue;
    const at = [0];
    for (let k = 1; k <= (closed ? n : n - 1); k++) at.push(at[k - 1]! + Math.hypot(q[2 * (k % n)]! - q[2 * k - 2]!, q[2 * (k % n) + 1]! - q[2 * k - 1]!));
    const long = at[at.length - 1]!, count = Math.max(1, Math.floor(long / step + 1e-6)), each = closed ? long / count : step, start = from + (closed ? 0 : (long - (count - 1) * step) / 2);
    if (!(long > 0)) continue;
    if (out.length / 2 + count > most) return null;
    const point = (s: number): [number, number] => {
      const d = closed ? ((s % long) + long) % long : Math.min(long, Math.max(0, s));
      let lo = 0, hi = at.length - 1;
      while (hi - lo > 1) { const m = (lo + hi) >> 1; if (at[m]! <= d) lo = m; else hi = m; }
      const f = (d - at[lo]!) / (at[hi]! - at[lo]! || 1), [x0, y0, x1, y1] = [q[2 * lo]!, q[2 * lo + 1]!, q[2 * (hi % n)]!, q[2 * (hi % n) + 1]!];
      return [x0 + (x1 - x0) * f, y0 + (y1 - y0) * f];
    };
    for (let k = 0; k < 2 * count; k++) {
      const s = start + (k * each) / 2;
      if (!closed && (s < -1e-9 || s > long + 1e-9)) { out.push([NaN, NaN, 0]); continue; } // (past the end of an open line: no place, the count kept)
      const [x, y] = point(s), [ax, ay] = point(s - step / 4), [bx, by] = point(s + step / 4), dx = bx - ax, dy = by - ay;
      out.push([x, y, (Math.atan2(left * dy, left * dx) * 180) / Math.PI]);
    }
  }
  return out;
}
