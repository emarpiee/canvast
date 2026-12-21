/**
 * A stroke as the pen drew it, and the dabs a brush puts down along it. A point is where the pen was, in the painting's pixels, and how
 * hard it was pressed (0 to 1). Dabs are placed at even steps along the line (a part of the brush's size), the pressure taken between
 * the two points around each one, so the same points always give the same dabs: a stroke run again (undo, an agent in a test, a replay)
 * paints the same picture.
 */
export type StrokePoint = readonly [x: number, y: number, pressure: number, time?: number, tiltX?: number, tiltY?: number, twist?: number, tangential?: number];

export interface Dab {
  x: number;
  y: number;
  /** Pressure at the dab, 0 to 1. */
  p: number;
  /** Direction of travel, in radians. */
  angle: number;
  /** ms since the stroke began (when the points say), the pen's tilt (degrees), twist (degrees) and wheel (-1 to 1) there. */
  time: number;
  tiltX: number;
  tiltY: number;
  twist: number;
  tangential: number;
  /** px along the stroke. */
  distance: number;
}

/** The dabs along `points`, `spacing(p, angle)` px apart (at least 0.5 px), with one on the first point when `first`. To go on a stroke
 * drawn in parts, pass its last point again first, `first` false and `carry`: how far past its last dab the line already went, and
 * `gone`: how far the stroke has gone; the result says how far past its last dab it ends, and how far it has gone. `onDab` hears of
 * each dab as it is placed. */
export function placeDabs(points: readonly StrokePoint[], spacing: (p: number, angle: number) => number, carry = 0, first = true, gone = 0, onDab?: (d: Dab) => void): { dabs: Dab[]; carry: number; gone: number } {
  const dabs: Dab[] = [];
  const push = (d: Dab): void => {
    dabs.push(d);
    onDab?.(d); // (each dab told at once, so the next one's spacing can come from it)
  };
  if (!points.length) return { dabs, carry, gone };
  const at = (q: StrokePoint, i: number): number => q[i] ?? 0;
  let prev = points[0]!;
  let angle = 0;
  let since = carry;
  let total = gone;
  if (first) push({ x: prev[0], y: prev[1], p: prev[2], angle, time: at(prev, 3), tiltX: at(prev, 4), tiltY: at(prev, 5), twist: at(prev, 6), tangential: at(prev, 7), distance: total });
  for (let i = 1; i < points.length; i++) {
    const q = points[i]!;
    const dx = q[0] - prev[0], dy = q[1] - prev[1], len = Math.hypot(dx, dy);
    if (len < 1e-6) {
      prev = q;
      continue;
    }
    angle = Math.atan2(dy, dx);
    let pos = 0;
    for (;;) {
      const step = Math.max(0.5, spacing(prev[2] + ((q[2] - prev[2]) * pos) / len, angle)) - since;
      if (pos + step > len) {
        since += len - pos;
        break;
      }
      pos += step;
      since = 0;
      const t = pos / len, mix = (k: number): number => at(prev, k) + (at(q, k) - at(prev, k)) * t;
      push({ x: prev[0] + dx * t, y: prev[1] + dy * t, p: mix(2), angle, time: mix(3), tiltX: mix(4), tiltY: mix(5), twist: mix(6), tangential: mix(7), distance: total + pos });
    }
    total += len;
    prev = q;
  }
  return { dabs, carry: since, gone: total };
}

/**
 * The stabilizer: the line follows the pen at a distance, as on a string (a lazy line), so a shaky hand draws a calm line and sharp
 * corners stay sharp once the pen is past them. `strength` 0 is off, 1 the longest string. `dead` is a small radius in which the pen can
 * wobble without moving the line at all.
 */
export class Stabilizer {
  private x = 0;
  private y = 0;
  private started = false;
  constructor(private readonly strength: number, private readonly dead = 0) {}
  /** The string's length in px for this strength. */
  get length(): number {
    return Math.max(0, Math.min(1, this.strength)) * 60;
  }
  /** Where the line is, after the pen moved to (x, y). */
  push(x: number, y: number, p: number, rest: readonly number[] = []): StrokePoint {
    if (!this.started || this.length === 0) {
      this.started = true;
      this.x = x;
      this.y = y;
      return [x, y, p, ...rest] as unknown as StrokePoint;
    }
    const dx = x - this.x, dy = y - this.y, d = Math.hypot(dx, dy), reach = this.length + this.dead;
    if (d > reach) {
      const k = (d - reach) / d;
      this.x += dx * k;
      this.y += dy * k;
    }
    return [this.x, this.y, p, ...rest] as unknown as StrokePoint;
  }
  /** The pen lifted: the line goes the rest of the way to where it is. */
  finish(x: number, y: number, p: number, rest: readonly number[] = []): StrokePoint[] {
    if (!this.started || (this.x === x && this.y === y)) return [];
    this.x = x;
    this.y = y;
    return [[x, y, p, ...rest] as unknown as StrokePoint];
  }
}

/** Points made safe for a stroke command: a list of [x, y, pressure] (and, when known, ms since the stroke began, the pen's tilt across
 * and down in degrees, its twist in degrees and its wheel), numbers only, pressure in 0 to 1, at most 100 000. Null when not. */
export function cleanPoints(raw: unknown): StrokePoint[] | null {
  if (!Array.isArray(raw) || raw.length === 0 || raw.length > 100_000) return null;
  const out: StrokePoint[] = [];
  for (const q of raw) {
    if (!Array.isArray(q) || q.length < 2) return null;
    const x = Number(q[0]), y = Number(q[1]), p = q.length > 2 ? Number(q[2]) : 0.5;
    if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(p) || Math.abs(x) > 1e6 || Math.abs(y) > 1e6) return null;
    if (q.length <= 3) {
      out.push([x, y, Math.max(0, Math.min(1, p))]);
      continue;
    }
    const n = (i: number, lo: number, hi: number): number => {
      const v = Number(q[i] ?? 0);
      return Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : 0;
    };
    out.push([x, y, Math.max(0, Math.min(1, p)), n(3, 0, 1e9), n(4, -90, 90), n(5, -90, 90), n(6, -180, 180), n(7, -1, 1)]);
  }
  return out;
}

/** The box round the dabs of a stroke, `r` px out (where a stroke can have painted). */
export function dabBox(dabs: readonly Dab[], r: number): { x0: number; y0: number; x1: number; y1: number } | null {
  if (!dabs.length) return null;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const d of dabs) {
    if (d.x < x0) x0 = d.x;
    if (d.y < y0) y0 = d.y;
    if (d.x > x1) x1 = d.x;
    if (d.y > y1) y1 = d.y;
  }
  return { x0: Math.floor(x0 - r - 1), y0: Math.floor(y0 - r - 1), x1: Math.ceil(x1 + r + 1), y1: Math.ceil(y1 + r + 1) };
}
