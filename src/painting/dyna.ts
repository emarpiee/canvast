/**
 * The Dynamic Brush tool's filter, as the original's: the brush is a weight pulled by the pointer on a spring, with a mass that slows how
 * fast it follows and a drag that slows it down; the stroke follows the weight, so it overshoots and rounds off corners.
 */

export interface DynaOptions {
  /** 0 to 1: how heavy the weight is. */
  mass: number;
  /** 0 to 1: how much it is slowed each step. */
  drag: number;
}
export const DYNA_DEFAULTS: DynaOptions = { mass: 0.01, drag: 0.98 };

const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
const MIN = 0.000001;

export function cleanDyna(o: Partial<Record<keyof DynaOptions, unknown>> | undefined): DynaOptions {
  const v = (x: unknown, d: number): number => (typeof x === "number" && Number.isFinite(x) ? Math.max(0, Math.min(1, Math.round(x * 100) / 100)) : d);
  return { mass: v(o?.mass, DYNA_DEFAULTS.mass), drag: v(o?.drag, DYNA_DEFAULTS.drag) };
}

/** The weight's path through the pointer's: each place the pointer reaches gives the weight's next place, or none while it does not move. */
export class Dyna {
  private cx: number;
  private cy: number;
  private vx = 0;
  private vy = 0;
  private readonly mass: number;
  private readonly drag: number;
  /** In the original the weight works in parts of the painting's width and height, so its feel is the same at any size. */
  constructor(o: DynaOptions, private readonly w: number, private readonly h: number, x: number, y: number) {
    this.mass = lerp(1, 160, o.mass);
    this.drag = lerp(0, 0.5, o.drag * o.drag);
    this.cx = x / w;
    this.cy = y / h;
  }
  push(x: number, y: number): [number, number] | null {
    const fx = x / this.w - this.cx, fy = y / this.h - this.cy;
    if (Math.hypot(fx, fy) < MIN) return null;
    this.vx += fx / this.mass;
    this.vy += fy / this.mass;
    if (Math.hypot(this.vx, this.vy) < MIN) return null;
    this.vx *= 1 - this.drag;
    this.vy *= 1 - this.drag;
    this.cx += this.vx;
    this.cy += this.vy;
    return [this.cx * this.w, this.cy * this.h];
  }
}
