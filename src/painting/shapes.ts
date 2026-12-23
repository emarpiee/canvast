/**
 * The shape tools' geometry, as the original's: a rectangle or ellipse dragged out (Shift keeps its ratio or makes it square, Alt moves
 * it, Ctrl grows it from its middle, Ctrl and Alt turn it; a ratio, width or height can be fixed), a straight line (Shift: in steps of
 * 15°, Alt moves it), a polygon or polyline clicked point by point; and the points along each outline that the brush paints.
 */

export type Pt = readonly [number, number];

/** A rectangle or ellipse's fixed sizes and its corners' rounding (Tool Options). */
export interface Constraints {
  lockRatio: boolean;
  ratio: number;
  lockWidth: boolean;
  width: number;
  lockHeight: boolean;
  height: number;
}

/** A rectangle or ellipse being dragged out: where it started, where it ends, its middle and its turn. */
export class BoxDrag {
  start: [number, number];
  end: [number, number];
  centre: [number, number];
  angle = 0;
  private angleBuffer = 0;
  private rotating = false;
  private refAngle = 0;
  constructor(at: Pt, private readonly c: Constraints) {
    this.start = [at[0], at[1]];
    const area = this.applied([0, 0], false);
    this.end = [at[0] + area[0], at[1] + area[1]];
    this.centre = [(this.start[0] + this.end[0]) / 2, (this.start[1] + this.end[1]) / 2];
  }
  private fixed(): boolean {
    const c = this.c;
    return (c.lockWidth && c.lockHeight) || (c.lockRatio && (c.lockWidth || c.lockHeight));
  }
  private applied(area: [number, number], overrideRatio: boolean): [number, number] {
    const c = this.c;
    let [w, h] = area;
    if (c.lockWidth) w = c.width;
    if (c.lockHeight) h = c.height;
    if (c.lockHeight && c.lockWidth) return [w, h];
    if (c.lockRatio || overrideRatio) {
      const ratio = c.lockRatio ? Math.max(0.01, c.ratio) : 1;
      if (c.lockWidth) h = w / ratio;
      else w = h * ratio;
    }
    return [w, h];
  }
  get turn(): number {
    return this.angle + this.angleBuffer;
  }
  /** The pointer at `pos`, with the keys pressed since the drag began. */
  move(pos: Pt, keys: { shift: boolean; alt: boolean; ctrl: boolean }): void {
    const toggle = keys.shift, translate = keys.alt, fromCentre = keys.ctrl, rotate = fromCentre && translate;
    const fixed = this.fixed() && !toggle;
    if (rotate) {
      if (!this.rotating) {
        this.rotating = true;
        const v = fixed ? this.end : pos;
        this.refAngle = Math.atan2(v[1] - this.start[1], v[0] - this.start[0]);
      }
      this.angleBuffer = Math.atan2(pos[1] - this.start[1], pos[0] - this.start[0]) - this.refAngle;
    } else {
      this.rotating = false;
      this.angle += this.angleBuffer;
      this.angleBuffer = 0;
    }
    if (fixed && !rotate) this.start = [pos[0], pos[1]];
    else if (translate && !rotate) {
      const tx = pos[0] - this.end[0], ty = pos[1] - this.end[1];
      this.start = [this.start[0] + tx, this.start[1] + ty];
      this.end = [this.end[0] + tx, this.end[1] + ty];
    }
    let dx = pos[0] - this.start[0], dy = pos[1] - this.start[1];
    const a = this.turn, cos = Math.cos(a), sin = Math.sin(a);
    // (in the shape's own turned axes)
    let bx = dx * cos + dy * sin, by = -dx * sin + dy * cos;
    let area: [number, number] = [Math.abs(bx), Math.abs(by)];
    const override = toggle && !(this.c.lockHeight || this.c.lockWidth || this.c.lockRatio);
    if (!toggle || override) area = this.applied(area, override);
    bx = bx < 0 ? -area[0] : area[0];
    by = by < 0 ? -area[1] : area[1];
    dx = bx * cos - by * sin;
    dy = bx * sin + by * cos;
    if (fromCentre && !fixed && !rotate) {
      this.start = [this.centre[0] - dx / 2, this.centre[1] - dy / 2];
      this.end = [this.centre[0] + dx / 2, this.centre[1] + dy / 2];
    } else this.end = [this.start[0] + dx, this.start[1] + dy];
    this.centre = [(this.start[0] + this.end[0]) / 2, (this.start[1] + this.end[1]) / 2];
  }
  /** The finished box, as the original makes it: its corners on whole pixels in its own axes, its middle where it was, and its turn. */
  box(): { x: number; y: number; w: number; h: number; angle: number } {
    const a = this.turn, s = this.start, e = this.end;
    // (the end in the box's own axes, round the start)
    const cos = Math.cos(-a), sin = Math.sin(-a), ex = s[0] + (e[0] - s[0]) * cos - (e[1] - s[1]) * sin, ey = s[1] + (e[0] - s[0]) * sin + (e[1] - s[1]) * cos;
    const x0 = Math.round(s[0]), y0 = Math.round(s[1]), x1 = Math.round(ex), y1 = Math.round(ey);
    const w = Math.abs(x1 - x0), h = Math.abs(y1 - y0);
    // (its middle turned back about the start)
    const mx = (x0 + x1) / 2 - s[0], my = (y0 + y1) / 2 - s[1], c2 = Math.cos(a), s2 = Math.sin(a);
    const cx = s[0] + mx * c2 - my * s2, cy = s[1] + mx * s2 + my * c2;
    return { x: cx - w / 2, y: cy - h / 2, w, h, angle: a };
  }
}

/** A straight line's end in steps of 15° from its start (Shift), as the original's. */
export function straightLine(start: Pt, p: Pt): [number, number] {
  const vx = p[0] - start[0], vy = p[1] - start[1];
  let ang = Math.atan2(vy, vx);
  if (ang < 0) ang += 2 * Math.PI;
  const step = (2 * Math.PI) / 24, k = Math.floor(ang / step + 0.5), a = k * step, len = Math.hypot(vx, vy);
  return [start[0] + len * Math.cos(a), start[1] + len * Math.sin(a)];
}

/** A point of a line with the pen's pressure there (1 without sensors). */
export type LinePoint = [number, number, number];

/**
 * The line's points as the pointer moves, as the original keeps them: each new one at the end, the ones before it moved onto the
 * straight line from the start (those beyond the new end dropped), so the pressure along the drag is kept along the line.
 */
export function addLinePoint(points: LinePoint[], p: LinePoint): void {
  if (points.length > 1) {
    const s = points[0]!, d = Math.hypot(p[0] - s[0], p[1] - s[1]);
    if (d > 1e-9) {
      const ux = (p[0] - s[0]) / d, uy = (p[1] - s[1]) / d;
      for (let i = 1; i < points.length; ) {
        const q = points[i]!, dist = Math.hypot(q[0] - s[0], q[1] - s[1]);
        if (dist < d) {
          points[i] = [s[0] + ux * dist, s[1] + uy * dist, q[2]];
          i++;
        } else points.splice(i, 1);
      }
    } else points.length = 0;
  }
  points.push(p);
}

/** The line's points moved onto the line from `start` to `end` (the end moved without Shift). */
export function moveLineTo(points: LinePoint[], start: Pt, end: Pt): void {
  if (points.length <= 1) return;
  const d = Math.hypot(end[0] - start[0], end[1] - start[1]);
  if (d < 1e-9) return;
  const ux = (end[0] - start[0]) / d, uy = (end[1] - start[1]) / d;
  for (let i = 1; i < points.length; i++) {
    const q = points[i]!, dist = Math.hypot(q[0] - start[0], q[1] - start[1]);
    points[i] = [start[0] + ux * dist, start[1] + uy * dist, q[2]];
  }
}

/** The points round a turned rectangle (its corners rounded by rx and ry) or ellipse, closed, for the brush and the fill. */
export function outline(kind: "rect" | "ellipse", b: { x: number; y: number; w: number; h: number; angle: number }, rx = 0, ry = 0): Pt[] {
  const cx = b.x + b.w / 2, cy = b.y + b.h / 2, cos = Math.cos(b.angle), sin = Math.sin(b.angle);
  const turn = (x: number, y: number): Pt => [cx + (x - cx) * cos - (y - cy) * sin, cy + (x - cx) * sin + (y - cy) * cos];
  const pts: Pt[] = [];
  const arc = (ox: number, oy: number, ax: number, ay: number, a0: number): void => {
    const n = Math.max(2, Math.ceil((Math.max(ax, ay) * Math.PI) / 2 / 2));
    for (let i = 0; i <= n; i++) {
      const t = a0 + (i / n) * (Math.PI / 2);
      pts.push(turn(ox + ax * Math.cos(t), oy + ay * Math.sin(t)));
    }
  };
  if (kind === "ellipse") {
    const ax = b.w / 2, ay = b.h / 2, n = Math.max(8, Math.ceil((Math.PI * (ax + ay)) / 2));
    for (let i = 0; i <= n; i++) {
      const t = (i / n) * Math.PI * 2;
      pts.push(turn(cx + ax * Math.cos(t), cy + ay * Math.sin(t)));
    }
    return pts;
  }
  const r1 = Math.min(rx, b.w / 2), r2 = Math.min(ry, b.h / 2);
  if (r1 > 0 && r2 > 0) {
    arc(b.x + b.w - r1, b.y + r2, r1, r2, -Math.PI / 2);
    arc(b.x + b.w - r1, b.y + b.h - r2, r1, r2, 0);
    arc(b.x + r1, b.y + b.h - r2, r1, r2, Math.PI / 2);
    arc(b.x + r1, b.y + r2, r1, r2, Math.PI);
  } else for (const [x, y] of [[b.x, b.y], [b.x + b.w, b.y], [b.x + b.w, b.y + b.h], [b.x, b.y + b.h]] as const) pts.push(turn(x, y));
  pts.push(pts[0]!);
  return pts;
}
