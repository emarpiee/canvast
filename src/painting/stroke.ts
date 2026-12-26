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
 * each dab as it is placed. With `updates`, the spacing is worked out again (`updates.at`) at the end of a move once `updates.every` ms
 * have gone by with no dab, as the original does between dabs; its time carried over comes back as `carryUpdate`. */
export function placeDabs(
  points: readonly StrokePoint[],
  spacing: (p: number, angle: number) => number,
  carry = 0,
  first = true,
  gone = 0,
  onDab?: (d: Dab) => Generator<void, void, void> | void,
  timing?: Timing,
  updates?: SpacingUpdates,
): { dabs: Dab[]; carry: number; gone: number; carryTime: number; carryUpdate: number } {
  const g = placeDabsSteps(points, spacing, carry, first, gone, onDab, timing, updates);
  for (;;) {
    const r = g.next();
    if (r.done) return r.value;
  }
}
/**
 * `placeDabs` a dab at a time: it stops after each dab is told (`onDab`), and goes on from there at the next `next()`, so a stroke of
 * slow dabs can be laid over several frames; the dabs, their order and all they work out are the same as laid at once.
 */
export function* placeDabsSteps(
  points: readonly StrokePoint[],
  spacing: (p: number, angle: number) => number,
  carry = 0,
  first = true,
  gone = 0,
  onDab?: (d: Dab) => Generator<void, void, void> | void,
  timing?: Timing,
  updates?: SpacingUpdates,
): Generator<void, { dabs: Dab[]; carry: number; gone: number; carryTime: number; carryUpdate: number }, void> {
  const dabs: Dab[] = [];
  // (each dab told at once, so the next one's spacing can come from it; a dab laid in steps is laid whole before the next is placed)
  function* push(d: Dab): Generator<void, void, void> {
    dabs.push(d);
    const steps = onDab?.(d);
    if (steps) yield* steps;
  }
  let sinceTime = timing?.carry ?? 0;
  let sinceUpdate = updates?.carry ?? 0;
  if (!points.length) return { dabs, carry, gone, carryTime: sinceTime, carryUpdate: sinceUpdate };
  const at = (q: StrokePoint, i: number): number => q[i] ?? 0;
  let prev = points[0]!;
  let angle = 0;
  let since = carry;
  let total = gone;
  if (first) {
    yield* push({ x: prev[0], y: prev[1], p: prev[2], angle, time: at(prev, 3), tiltX: at(prev, 4), tiltY: at(prev, 5), twist: at(prev, 6), tangential: at(prev, 7), distance: total });
    yield;
  }
  // (by distance, and with an airbrush by time too: a dab where either comes first, as the original places them; its spacing can be
  // left out, and then only time places them, also while the pen rests)
  const byDistance = !timing || timing.distance;
  for (let i = 1; i < points.length; i++) {
    const q = points[i]!;
    const dx = q[0] - prev[0], dy = q[1] - prev[1], len = Math.hypot(dx, dy), dt = timing ? Math.max(0, at(q, 3) - at(prev, 3)) : 0;
    // (the time since the last dab, for the spacing's update: what is left of the move after its last dab, then checked at its end)
    let lastU = 0;
    const update = (): void => {
      if (!updates) return;
      sinceUpdate += (1 - lastU) * Math.max(0, at(q, 3) - at(prev, 3));
      if (sinceUpdate < updates.every) return;
      sinceUpdate = 0;
      updates.at({ x: q[0], y: q[1], p: q[2], angle, time: at(q, 3), tiltX: at(q, 4), tiltY: at(q, 5), twist: at(q, 6), tangential: at(q, 7), distance: total + len });
    };
    if (len < 1e-6 && !(dt > 0)) {
      update();
      prev = q;
      continue;
    }
    if (len >= 1e-6) angle = Math.atan2(dy, dx);
    let u = 0;
    for (;;) {
      const p = prev[2] + (q[2] - prev[2]) * u;
      const uD = byDistance && len >= 1e-6 ? u + (Math.max(0.5, spacing(p, angle)) - since) / len : Infinity;
      const interval = timing ? Math.max(1, timing.interval()) : Infinity;
      const uT = timing && dt > 0 && Number.isFinite(interval) ? u + (interval - sinceTime) / dt : Infinity;
      const next = Math.max(u, Math.min(uD, uT));
      if (!(next <= 1)) {
        since += (1 - u) * len;
        sinceTime += (1 - u) * dt;
        break;
      }
      u = next;
      since = 0;
      sinceTime = 0;
      sinceUpdate = 0;
      lastU = u;
      const mix = (k: number): number => at(prev, k) + (at(q, k) - at(prev, k)) * u;
      yield* push({ x: prev[0] + dx * u, y: prev[1] + dy * u, p: mix(2), angle, time: mix(3), tiltX: mix(4), tiltY: mix(5), twist: mix(6), tangential: mix(7), distance: total + u * len });
      yield; // (a dab laid: the caller may stop here and go on later, from exactly here)
    }
    update();
    total += len;
    prev = q;
  }
  return { dabs, carry: since, gone: total, carryTime: sinceTime, carryUpdate: sinceUpdate };
}
/** The spacing's update between dabs: after how many ms with no dab, what to do then (work it out from the pen there), and the time
 * carried over. */
export interface SpacingUpdates {
  every: number;
  at: (d: Dab) => void;
  carry: number;
}
/** An airbrush's timing: the time between dabs now (ms; Infinity: none), whether spacing places dabs too, and the time carried over. */
export interface Timing {
  interval: () => number;
  distance: boolean;
  carry: number;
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
