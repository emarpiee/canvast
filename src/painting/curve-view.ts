/**
 * A curve drawn to be bent: a grid of quarters, the curve, and its points as dots. A press near a point picks it; a press on the line
 * elsewhere adds a point there. Used by the pressure curve (Tablet Settings), the brush editor's curves and Curves (filters).
 */
import { type Curve, curveAt, movePoint } from "./curve";

const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);

/** Draw the curve (`at`: how its line is worked out, by default the pressure curves' own spline; `under`: drawn first, as a filter's
 *  histogram behind its curve). */
/** The room kept round the curve inside its canvas, in the canvas's shown px: a point at a corner is drawn whole. */
const EDGE = 7;

export function drawCurve(c: HTMLCanvasElement, cur: Curve, at: (cur: Curve, x: number) => number = curveAt, under?: (x: CanvasRenderingContext2D, w: number, h: number) => void): void {
  const x = c.getContext("2d")!;
  const css = getComputedStyle(c);
  // (as sharp as the screen shows it: its pixels as many as its shown size has, drawn in its shown px; not laid out yet, in its own)
  const sw = c.clientWidth, sh = c.clientHeight, dpr = typeof devicePixelRatio === "number" ? devicePixelRatio : 1;
  if (sw > 0 && sh > 0 && (c.width !== Math.round(sw * dpr) || c.height !== Math.round(sh * dpr))) (c.width = Math.round(sw * dpr)), (c.height = Math.round(sh * dpr));
  const W = sw > 0 ? sw : c.width, H = sh > 0 ? sh : c.height;
  x.setTransform(c.width / W, 0, 0, c.height / H, 0, 0);
  x.clearRect(0, 0, W, H);
  // (drawn inside the room kept round it: 0 and 1 are EDGE in from the canvas's sides)
  x.translate(EDGE, EDGE);
  const w = W - 2 * EDGE, h = H - 2 * EDGE;
  under?.(x, w, h);
  x.strokeStyle = css.getPropertyValue("--pt-grid") || "rgba(128,128,128,.35)";
  x.lineWidth = 1;
  for (let i = 1; i < 4; i++) {
    x.beginPath();
    x.moveTo((w * i) / 4, 0);
    x.lineTo((w * i) / 4, h);
    x.moveTo(0, (h * i) / 4);
    x.lineTo(w, (h * i) / 4);
    x.stroke();
  }
  x.strokeStyle = css.color || "#888";
  x.lineWidth = 2;
  x.beginPath();
  for (let i = 0; i <= 50; i++) {
    const t = i / 50, y = Math.max(0, Math.min(1, at(cur, t)));
    if (i) x.lineTo(t * w, h - y * h);
    else x.moveTo(0, h - y * h);
  }
  x.stroke();
  x.fillStyle = css.color || "#888";
  for (const [px, py] of cur) {
    x.beginPath();
    x.arc(px * w, h - py * h, 5, 0, Math.PI * 2);
    x.fill();
  }
}

/** Where a pointer is on the curve's canvas, 0 to 1 across and up. */
export function curvePoint(c: HTMLCanvasElement, e: PointerEvent): [number, number] {
  const r = c.getBoundingClientRect(), ex = (EDGE / (c.clientWidth || c.width)) * r.width, ey = (EDGE / (c.clientHeight || c.height)) * r.height;
  return [clamp01((e.clientX - r.left - ex) / (r.width - 2 * ex)), clamp01(1 - (e.clientY - r.top - ey) / (r.height - 2 * ey))];
}

/** The point a press at (x, y) picks, or a new one there when none is near (at most `max` points); -1 when none. */
export function pickPoint(cur: Curve, x: number, y: number, max = 8): { curve: Curve; index: number } {
  let best = -1, bd = 0.08;
  cur.forEach(([px, py], i) => {
    const d = Math.hypot(px - x, py - y);
    if (d < bd) (bd = d), (best = i);
  });
  if (best >= 0 || cur.length >= max) return { curve: cur, index: best };
  const next = [...cur, [x, y] as const].sort((a, b) => a[0] - b[0]);
  return { curve: next, index: next.findIndex((p) => p[0] === x && p[1] === y) };
}

/**
 * Make the curves in `area` (those matching `sel`) bendable: a point dragged shows as it moves (`show`), and the curve is kept when it is
 * let go (`keep`). `get` gives the curve as it is kept.
 */
export function editCurve(area: HTMLElement, sel: string, get: () => Curve, show: (c: HTMLCanvasElement, cur: Curve) => void, keep: (cur: Curve) => void, /** The most points (a filter's curves: the original sets none; this keeps one usable). */ max = 8, /** The point pressed (its index; -1: none), for numbers that show it. */ pick?: (i: number) => void): void {
  let drag = -1;
  let live: Curve | null = null;
  // view-state: (a point of the curve picked, or added where the line is pressed)
  area.addEventListener("pointerdown", (e) => {
    const c = (e.target as HTMLElement).closest<HTMLCanvasElement>(sel);
    if (!c) return;
    const [x, y] = curvePoint(c, e);
    const got = pickPoint(get(), x, y, max);
    live = got.curve !== get() ? got.curve : null;
    drag = got.index;
    pick?.(got.index);
    if (live) show(c, live);
    c.setPointerCapture(e.pointerId);
  });
  // view-state: (the curve follows the point being dragged)
  area.addEventListener("pointermove", (e) => {
    const c = (e.target as HTMLElement).closest<HTMLCanvasElement>(sel);
    if (!c || drag < 0) return;
    const [x, y] = curvePoint(c, e);
    live = movePoint(live ?? get(), drag, x, y);
    show(c, live);
  });
  // view-state: (the curve kept when its point is let go, by the caller's command)
  area.addEventListener("pointerup", () => {
    if (drag < 0) return;
    drag = -1;
    const c = live;
    live = null;
    if (c) keep(c);
  });
}
