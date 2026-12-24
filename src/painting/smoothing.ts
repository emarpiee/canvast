import type { StrokePoint } from "./stroke";

/**
 * Brush smoothing, the freehand brush's first tool option: how the line made from the pen's points is calmed before it is painted.
 * - none: from point to point, as the pen gave them.
 * - basic: a curve through the points, each bend shaped by how fast the pen came into and went out of it.
 * - weighted: each point pulled toward the ones before it, by a bell-shaped weight that reaches `distanceMax` px back at the slowest and
 *   `distanceMin` px at the fastest; a light lift at the end bends the tail less (`tail`); the pressure averaged too when asked.
 * - stabilizer: the line is the average of the pen's last places (as many as the two distances say, read as counts at the stroke's start), sampled every millisecond while the pen is down (so it goes on
 *   catching up while the pen rests); with `delay`, it does not move until the pen is `delayDistance` px away from it; `finish` draws the
 *   rest of the way to the pen when it lifts; `sensors` averages pressure, tilt and the rest with the place.
 * Distances are on the screen and become painting pixels at the zoom when `scalable` is on (the stabilizer's sample count does not change).
 */
export type SmoothingType = "none" | "basic" | "weighted" | "stabilizer" | "pixel";
export const SMOOTHING_TYPES: readonly SmoothingType[] = ["none", "basic", "weighted", "stabilizer", "pixel"];

export interface SmoothingOptions {
  type: SmoothingType;
  /** Weighted: how far back it reaches at the fastest and the slowest, px (3 to 1000). */
  distanceMin: number;
  distanceMax: number;
  /** Weighted: the two distances linked (one moved, the other keeps its ratio to it). */
  linked: boolean;
  /** Weighted: how much a lifting pen bends the line's end less (0 to 1). */
  tail: number;
  smoothPressure: boolean;
  scalable: boolean;
  delay: boolean;
  /** Stabilizer: how far the pen goes before the line follows, px (0 to 500). */
  delayDistance: number;
  finish: boolean;
  sensors: boolean;
}

export const DEFAULT_SMOOTHING: SmoothingOptions = { type: "basic", distanceMin: 50, distanceMax: 50, linked: true, tail: 0.15, smoothPressure: false, scalable: true, delay: true, delayDistance: 50, finish: true, sensors: true };

/** Smoothing options read back from what was kept, each in its range. */
export function cleanSmoothing(o: Partial<Record<keyof SmoothingOptions, unknown>> | undefined): SmoothingOptions {
  const d = DEFAULT_SMOOTHING;
  const n = (v: unknown, lo: number, hi: number, def: number): number => (typeof v === "number" && Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : def);
  const b = (v: unknown, def: boolean): boolean => (typeof v === "boolean" ? v : def);
  return {
    type: (SMOOTHING_TYPES as readonly unknown[]).includes(o?.type) ? (o!.type as SmoothingType) : d.type,
    distanceMin: n(o?.distanceMin, 3, 1000, d.distanceMin),
    distanceMax: n(o?.distanceMax, 3, 1000, d.distanceMax),
    linked: b(o?.linked, d.linked),
    tail: n(o?.tail, 0, 1, d.tail),
    smoothPressure: b(o?.smoothPressure, d.smoothPressure),
    scalable: b(o?.scalable, d.scalable),
    delay: b(o?.delay, d.delay),
    delayDistance: n(o?.delayDistance, 0, 500, d.delayDistance),
    finish: b(o?.finish, d.finish),
    sensors: b(o?.sensors, d.sensors),
  };
}

type P = number[];
const pt = (q: P): StrokePoint => q as unknown as StrokePoint;
/** The pen's time of a point, ms (its 4th value; 0 when a mouse gave none). */
const timeOf = (q: P): number => q[3] ?? 0;
/** A point between two: `k` 0 is `a`, 1 is `b`; every value mixed. */
/** A point moved to the middle of a pixel, its pressure and the rest kept. */
const centre = (p: P, at: readonly [number, number]): P => [at[0] + 0.5, at[1] + 0.5, ...p.slice(2)];
const mix = (a: P, b: P, k: number): P => a.map((v, i) => v + ((b[i] ?? v) - v) * k);

/** Settings › Painting › Tablet, as the original's: the speed read as the fastest (px per ms), how many points it is averaged over, and
 *  degrees added to the pen's tilt direction. */
export const penSettings = { max: 30, samples: 3, tiltOffset: 0 };

/**
 * The pen's speed, as the original's speed smoother: the distance of the last few moves (at least `samples` of them and 5 px) over the
 * time they took, that time counted from a steady estimate of the pen's time between moves (the middle 80 % of the last 200), since the
 * moves' own times are not reliable. `next` gives px per ms; `normalized` that over the fastest, at most 1.
 */
export class SpeedSmoother {
  private readonly dist: number[] = [];
  private readonly gaps: number[] = [];
  private last: { x: number; y: number; t: number } | null = null;
  private speed = 0;
  clear(): void {
    this.dist.length = this.gaps.length = 0;
    this.last = null;
    this.speed = 0;
  }
  next(x: number, y: number, t: number): number {
    const l = this.last;
    if (!l) {
      this.last = { x, y, t };
      return (this.speed = 0);
    }
    const d = Math.hypot(x - l.x, y - l.y);
    // (the same place again is a move reported twice: skipped)
    if (d < 1e-9) return this.speed;
    this.gaps.push(t - l.t);
    if (this.gaps.length > 200) this.gaps.shift();
    this.dist.push(d);
    if (this.dist.length > 512) this.dist.shift();
    this.last = { x, y, t };
    const sorted = [...this.gaps].sort((a, b) => a - b), keep = Math.max(1, Math.round(0.8 * sorted.length)), cut = Math.round(0.5 * (sorted.length - keep));
    let sum = 0;
    for (let i = cut; i < cut + keep; i++) sum += sorted[i]!;
    const gap = sum / keep;
    let total = 0, time = 0, n = 0;
    for (let i = this.dist.length - 1; i >= 0; i--) {
      n++;
      total += this.dist[i]!;
      time += gap;
      if (n > penSettings.samples && total > 5) break;
    }
    if (time > 0) this.speed = total / time;
    return this.speed;
  }
  get normalized(): number {
    return Math.min(1, this.speed / Math.max(1, penSettings.max));
  }
}

export class Smoother {
  private readonly o: SmoothingOptions;
  /** Painting pixels per screen pixel: distances given on the screen are this many painting pixels when `scalable`. */
  private readonly per: number;
  private previous: P | null = null;
  private older: P | null = null;
  private prevTangent: [number, number] | null = null;
  private readonly history: P[] = [];
  private readonly distances: number[] = [];
  private readonly speeds = new SpeedSmoother();
  private get speed(): number {
    return this.speeds.normalized;
  }
  // pixel: the last pixel drawn, and the one held back while the next could make it a corner
  private drawn: [number, number] | null = null;
  private tentative: P | null = null;
  // the stabilizer
  private queue: P[] = [];
  private events: P[] = [];
  private lastEvent: P | null = null;
  private polled = 0;

  constructor(o: SmoothingOptions, zoom: number) {
    this.o = o;
    this.per = 1 / Math.max(1e-3, zoom);
  }
  /** The stabilizer samples on a clock while the pen is down: the view calls `tick` every 15 ms. */
  get ticking(): boolean {
    return this.o.type === "stabilizer";
  }

  /** The stroke begins at `q`: the points to paint now. */
  start(q: StrokePoint, now: number): StrokePoint[] {
    const p = [...q] as P;
    this.previous = p;
    this.older = p;
    this.speeds.clear();
    this.speeds.next(p[0]! / this.per, p[1]! / this.per, timeOf(p));
    if (this.o.type === "stabilizer") {
      // (as many samples as the two distances say, read as counts at the pen's speed now; the scalable box works the other way round
      // for them, as in the original)
      const per = this.o.scalable ? 1 : this.per, n = per * ((1 - this.speed) * this.o.distanceMax + this.speed * this.o.distanceMin);
      this.queue = Array.from({ length: Math.max(3, Math.round(n)) }, () => p);
      this.events = [p];
      this.lastEvent = p;
      this.polled = now;
    }
    if (this.o.type === "pixel") {
      this.drawn = [Math.floor(p[0]!), Math.floor(p[1]!)];
      this.tentative = null;
      return [pt(centre(p, this.drawn))];
    }
    return [pt(p)];
  }

  // ---- pixel: lines one pixel wide with no corner of three pixels (an L): a pixel next to the last one drawn waits, and is drawn only
  // when the pen moves on past it; one the pen reaches from it in a step is drawn in its place

  private pixel(p: P): StrokePoint[] {
    const at: [number, number] = [Math.floor(p[0]!), Math.floor(p[1]!)], out: StrokePoint[] = [];
    const near = (q: [number, number]): boolean => !!this.drawn && Math.abs(q[0] - this.drawn[0]) <= 1 && Math.abs(q[1] - this.drawn[1]) <= 1;
    let next = near(at);
    if (this.tentative && !next) {
      const t: [number, number] = [Math.floor(this.tentative[0]!), Math.floor(this.tentative[1]!)];
      out.push(pt(centre(this.tentative, t)));
      this.tentative = null;
      this.drawn = t;
      next = near(at);
    }
    if (next) this.tentative = p;
    else {
      out.push(pt(centre(p, at)));
      this.drawn = at;
    }
    this.previous = p;
    return out;
  }

  /** The pen moved to `q`: the points to paint now (few, many or none). */
  push(q: StrokePoint, now: number): StrokePoint[] {
    let p = [...q] as P;
    // (on the screen: painting px over painting px per screen px)
    this.speeds.next(p[0]! / this.per, p[1]! / this.per, timeOf(p));
    switch (this.o.type) {
      case "none":
        this.previous = p;
        return [pt(p)];
      case "stabilizer":
        this.events.push(p);
        return this.tick(now);
      case "weighted":
        // (the weighted point is drawn with the basic curve)
        return this.curveTo(this.weighted(p));
      case "basic":
        return this.curveTo(p);
      case "pixel":
        return this.pixel(p);
    }
  }

  /** The stabilizer's clock: a sample for every millisecond since the last, from the pen's points in between (the last one again when it rests). */
  tick(now: number): StrokePoint[] {
    if (this.o.type !== "stabilizer") return [];
    const elapsed = Math.max(0, Math.floor(now - this.polled));
    this.polled = now;
    return this.poll(elapsed);
  }

  /** The pen lifted at `q`: the rest of the line. */
  finish(q: StrokePoint | null, now: number): StrokePoint[] {
    if (this.o.type === "stabilizer") {
      if (q) this.events.push([...q] as P);
      // (the pen's last places are painted even when it lifts in the same millisecond as it last moved)
      const out = this.tick(Math.max(now, this.polled + (this.events.length ? 1 : 0)));
      // the finishing line: as many samples again as it averages, of the last place, so it reaches the pen
      if (this.o.finish) out.push(...this.poll(this.queue.length));
      return out;
    }
    // (the pixel still held back when the pen lifts is not drawn, as in the original)
    if (this.o.type === "pixel") return q && this.previous && (q[0] !== this.previous[0] || q[1] !== this.previous[1]) ? this.pixel([...q] as P) : [];
    if (this.o.type === "none") return q && this.previous && (q[0] !== this.previous[0] || q[1] !== this.previous[1]) ? [q] : [];
    const out: StrokePoint[] = [];
    if (q && this.previous && (q[0] !== this.previous[0] || q[1] !== this.previous[1])) out.push(...this.curveTo([...q] as P));
    // the last bend: from the point before to the last one, its tangent the way the pen went
    const prev = this.previous, older = this.older;
    if (prev && older && this.prevTangent && prev !== older) {
      const dt = Math.max(1, timeOf(prev) - timeOf(older));
      out.push(...this.bezier(older, prev, this.prevTangent, [(prev[0]! - older[0]!) / dt, (prev[1]! - older[1]!) / dt]));
    }
    return out;
  }

  // ---- basic: a curve through the points

  private curveTo(p: P): StrokePoint[] {
    const prev = this.previous!, older = this.older!;
    let out: StrokePoint[] = [];
    if (!this.prevTangent) {
      const dt = Math.max(1, timeOf(p) - timeOf(prev));
      this.prevTangent = [(p[0]! - prev[0]!) / dt, (p[1]! - prev[1]!) / dt];
    } else {
      const dt = Math.max(1, timeOf(p) - timeOf(older));
      const t2: [number, number] = [(p[0]! - older[0]!) / dt, (p[1]! - older[1]!) / dt];
      const nul = (t: [number, number]): boolean => t[0] === 0 && t[1] === 0;
      out = nul(t2) || nul(this.prevTangent) ? [pt(prev)] : this.bezier(older, prev, this.prevTangent, t2);
      this.prevTangent = t2;
    }
    this.older = prev;
    this.previous = p;
    return out;
  }

  /** The curve from `a` to `b`, leaving `a` along `t1` and reaching `b` along `t2`, as points about 2 px apart (`a` itself left out). */
  private bezier(a: P, b: P, t1: [number, number], t2: [number, number]): StrokePoint[] {
    const ax = a[0]!, ay = a[1]!, bx = b[0]!, by = b[1]!;
    const d1 = [ax + t1[0], ay + t1[1]], d2 = [bx - t2[0], by - t2[1]];
    let c1x: number, c1y: number, c2x: number, c2y: number;
    // (the control points on the far side of the chord: each goes half the chord along its tangent; else both at where the tangents meet)
    const hit = cross(d1, d2, [ax, ay], [bx, by]);
    if (hit) {
      const half = Math.hypot(bx - ax, by - ay) / 2, l1 = Math.hypot(t1[0], t1[1]) || 1, l2 = Math.hypot(t2[0], t2[1]) || 1;
      c1x = ax + (t1[0] / l1) * half;
      c1y = ay + (t1[1] / l1) * half;
      c2x = bx - (t2[0] / l2) * half;
      c2y = by - (t2[1] / l2) * half;
    } else {
      const m = meet([ax, ay], d1, [bx, by], d2);
      const at = m && Math.abs(m[0]!) + Math.abs(m[1]!) <= 1e6 ? m : [(ax + bx) / 2, (ay + by) / 2];
      c1x = c2x = at[0]!;
      c1y = c2y = at[1]!;
    }
    // how near the controls go to their targets: less when the pen came in and went out at the same speed (no corner-like curves)
    let coeff = 0.8;
    let v1 = Math.hypot(t1[0], t1[1]), v2 = Math.hypot(t2[0], t2[1]);
    if (v1 === 0 || v2 === 0) v1 = v2 = 1e-6;
    const similarity = Math.max(0.5, Math.min(v1 / v2, v2 / v1));
    coeff *= 1 - Math.max(0, similarity - 0.8);
    let k1: number, k2: number;
    if (v1 > v2) {
      k1 = coeff;
      k2 = coeff * similarity;
    } else {
      k2 = coeff;
      k1 = coeff * similarity;
    }
    const p1 = [ax * (1 - k1) + k1 * c1x, ay * (1 - k1) + k1 * c1y], p2 = [bx * (1 - k2) + k2 * c2x, by * (1 - k2) + k2 * c2y];
    const len = Math.hypot(p1[0]! - ax, p1[1]! - ay) + Math.hypot(p2[0]! - p1[0]!, p2[1]! - p1[1]!) + Math.hypot(bx - p2[0]!, by - p2[1]!);
    const n = Math.max(1, Math.min(200, Math.ceil(len / 2)));
    const out: StrokePoint[] = [];
    for (let i = 1; i <= n; i++) {
      const t = i / n, u = 1 - t;
      const q = mix(a, b, t);
      q[0] = u * u * u * ax + 3 * u * u * t * p1[0]! + 3 * u * t * t * p2[0]! + t * t * t * bx;
      q[1] = u * u * u * ay + 3 * u * u * t * p1[1]! + 3 * u * t * t * p2[1]! + t * t * t * by;
      out.push(pt(q));
    }
    return out;
  }

  // ---- weighted: each point pulled toward the ones before it

  private weighted(p: P): P {
    const o = this.o;
    if (o.distanceMin <= 0 && o.distanceMax <= 0) return p;
    const last = this.history[this.history.length - 1] ?? this.previous ?? p;
    this.distances.push(Math.hypot(p[0]! - last[0]!, p[1]! - last[1]!));
    this.history.push(p);
    if (this.history.length <= 3) return p;
    const dist = ((1 - this.speed) * o.distanceMax + this.speed * o.distanceMin) * (o.scalable ? this.per : 1);
    const sigma = dist / 3;
    const g = 1 / (Math.sqrt(2 * Math.PI) * sigma), g2 = sigma * sigma;
    let sum = 0, scale = 0, x = 0, y = 0, pressure = 0, base = 0;
    for (let i = this.history.length - 1; i >= 0; i--) {
      const q = this.history[i]!;
      let d = this.distances[i]!;
      if (i < this.history.length - 1) {
        let grad = q[2]! - this.history[i + 1]![2]!;
        if (grad > 0) {
          grad *= 40 * o.tail * (1 - q[2]!);
          d += grad * 3 * sigma;
        }
      }
      let rate = 0;
      if (g2 !== 0) {
        sum += d;
        rate = g * Math.exp((-sum * sum) / (2 * g2));
      }
      if (this.history.length - i === 1) base = rate;
      else if (base / rate > 100) break;
      scale += rate;
      x += rate * q[0]!;
      y += rate * q[1]!;
      if (o.smoothPressure) pressure += rate * q[2]!;
    }
    if (scale !== 0) {
      x /= scale;
      y /= scale;
      if (o.smoothPressure) pressure /= scale;
    }
    if ((x !== 0 && y !== 0) || (x === p[0] && y === p[1])) {
      const out = [...p];
      out[0] = x;
      out[1] = y;
      if (o.smoothPressure) out[2] = pressure;
      this.history[this.history.length - 1] = out;
      return out;
    }
    return p;
  }

  // ---- the stabilizer

  /** `elapsed` samples, one a millisecond, taken from the pen's points since the last poll (spread over them), else its last place. */
  private poll(elapsed: number): StrokePoint[] {
    // (no time gone since the last sample: the pen's places wait for the next one, never dropped unread. The browser gives several at
    // once, at one time, when a frame is late: dropping them drew straight lines with corners between the frames' points)
    if (elapsed <= 0) return [];
    const events = this.events, out: StrokePoint[] = [];
    const alpha = elapsed > 0 ? events.length / elapsed : 0;
    for (let i = 0; i < elapsed; i++) {
      const k = Math.floor(alpha * i);
      let s = k < events.length ? events[k]! : this.lastEvent!;
      let paint = true;
      if (this.o.delay) {
        const r = this.o.delayDistance * this.per, prev = this.previous!;
        if (!(Math.hypot(s[0]! - prev[0]!, s[1]! - prev[1]!) > r)) paint = false;
      }
      if (paint) {
        const n = this.average(s);
        out.push(pt(n));
        this.previous = n;
        this.queue.shift();
        this.queue.push(s);
      } else if (this.queue[0] !== this.previous) {
        // (the pen inside the delay: the line waits where it is, and starts again from there)
        this.queue = this.queue.map(() => this.previous!);
      }
    }
    if (events.length) this.lastEvent = events[events.length - 1]!;
    this.events = [];
    return out;
  }
  /** The pen's sample averaged with the queue (its first one left out): its place, and with `sensors` its pressure, tilt and the rest. */
  private average(s: P): P {
    const r = [...s];
    let i = 2;
    for (const q of this.queue.slice(1)) {
      const k = (i - 1) / i;
      const until = this.o.sensors ? r.length : 2;
      for (let j = 0; j < until; j++) if (j !== 3) r[j] = r[j]! * k + (q[j] ?? r[j]!) * (1 - k);
      i++;
    }
    return r;
  }
}

/** Where the lines through a-b and c-d meet (null when they are parallel). */
function meet(a: number[], b: number[], c: number[], d: number[]): number[] | null {
  const r = [b[0]! - a[0]!, b[1]! - a[1]!], s = [d[0]! - c[0]!, d[1]! - c[1]!], den = r[0]! * s[1]! - r[1]! * s[0]!;
  if (Math.abs(den) < 1e-12) return null;
  const t = ((c[0]! - a[0]!) * s[1]! - (c[1]! - a[1]!) * s[0]!) / den;
  return [a[0]! + t * r[0]!, a[1]! + t * r[1]!];
}
/** Whether the segments a-b and c-d cross. */
function cross(a: number[], b: number[], c: number[], d: number[]): boolean {
  const r = [b[0]! - a[0]!, b[1]! - a[1]!], s = [d[0]! - c[0]!, d[1]! - c[1]!], den = r[0]! * s[1]! - r[1]! * s[0]!;
  if (Math.abs(den) < 1e-12) return false;
  const t = ((c[0]! - a[0]!) * s[1]! - (c[1]! - a[1]!) * s[0]!) / den, u = ((c[0]! - a[0]!) * r[1]! - (c[1]! - a[1]!) * r[0]!) / den;
  return t >= 0 && t <= 1 && u >= 0 && u <= 1;
}
