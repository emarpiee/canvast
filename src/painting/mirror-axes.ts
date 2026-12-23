/**
 * Mirror painting, as the original's two mirror tools on the brush bar: a stroke is painted again mirrored across a line down the
 * painting (Horizontal Mirror Tool), one across it (Vertical Mirror Tool), or both. Each line shows across the view, dashed, with a round
 * handle that moves it (to the half pixel), unless that line is locked or hidden; its menu hides it, locks it or moves it to the canvas
 * center. Where the lines cross belongs to the painting; what is on, locked and hidden to the brush, as the original's canvas resources.
 */
import type { Painting } from "./engine";
import type { Hand } from "./hands";

export interface MirrorConfig {
  x: boolean;
  y: boolean;
  lockX: boolean;
  lockY: boolean;
  hideX: boolean;
  hideY: boolean;
}
export const MIRROR_DEFAULTS: MirrorConfig = { x: false, y: false, lockX: false, lockY: false, hideX: false, hideY: false };
/** The original's handle: 32 px across, 10 px from the view's edge besides its own size, first 64 px along its line. */
const HANDLE = 32, MIN_ALONG = 10 + HANDLE, FIRST_ALONG = 64;

/** The copies of a stroke the mirror lines make, the stroke itself first (none on: the stroke alone, undefined). */
export function mirrorHands(c: Pick<MirrorConfig, "x" | "y">, ax: number, ay: number): Hand[] | undefined {
  if (!c.x && !c.y) return undefined;
  const out: Hand[] = [[1, 0, 0, 1, 0, 0]];
  if (c.x) out.push([-1, 0, 0, 1, 2 * ax, 0]);
  if (c.y) out.push([1, 0, 0, -1, 0, 2 * ay]);
  if (c.x && c.y) out.push([-1, 0, 0, -1, 2 * ax, 2 * ay]);
  return out;
}
/** Each of `a` followed by each of `b` (a Multibrush's copies, each mirrored). */
export function combineHands(a: readonly Hand[], b: readonly Hand[]): Hand[] {
  return a.flatMap((m) => b.map((n): Hand => [m[0] * n[0] + m[1] * n[2], m[0] * n[1] + m[1] * n[3], m[2] * n[0] + m[3] * n[2], m[2] * n[1] + m[3] * n[3], m[4] * n[0] + m[5] * n[2] + n[4], m[4] * n[1] + m[5] * n[3] + n[5]]));
}
export type WrapDirection = "both" | "horizontal" | "vertical";
/**
 * Wrap Around Mode: a stroke starting at `start` painted in the copy of the painting it starts in and in the ones around it, so what
 * goes past an edge comes in at the other (the original wraps the pixels themselves; the same strokes land).
 */
export function wrapHands(start: readonly [number, number], w: number, h: number, dir: WrapDirection): Hand[] {
  const across = dir !== "vertical", down = dir !== "horizontal";
  const bx = across ? -Math.floor(start[0] / w) * w : 0, by = down ? -Math.floor(start[1] / h) * h : 0;
  const out: Hand[] = [];
  for (const i of across ? [0, -1, 1] : [0]) for (const j of down ? [0, -1, 1] : [0]) out.push([1, 0, 0, 1, bx + i * w, by + j * h]);
  return out;
}
/** The copies of the painting the view shows in Wrap Around Mode, as moves (each axis at most 41 copies). */
export function wrapTiles(box: { x0: number; y0: number; x1: number; y1: number }, w: number, h: number, dir: WrapDirection): Array<[number, number]> {
  const span = (a: number, b: number, s: number): number[] => {
    const lo = Math.max(-20, Math.floor(a / s)), hi = Math.min(20, Math.floor(b / s));
    return Array.from({ length: Math.max(0, hi - lo + 1) }, (_, k) => (lo + k) * s);
  };
  const xs = dir !== "vertical" ? span(box.x0, box.x1, w) : [0], ys = dir !== "horizontal" ? span(box.y0, box.y1, h) : [0];
  return xs.flatMap((x) => ys.map((y): [number, number] => [x, y]));
}
/** A line's place as the original takes it from the pointer: to the nearest half pixel. */
export const halfPixel = (v: number): number => Math.round(v * 2) / 2;

/** The part of the line through `a` and `b` inside the box 0..w × 0..h (null: it misses the box). */
type Pt = { x: number; y: number };
export function clipLine(a: Pt, b: Pt, w: number, h: number): [Pt, Pt] | null {
  const dx = b.x - a.x, dy = b.y - a.y;
  let t0 = -Infinity, t1 = Infinity;
  for (const [p, q] of [[-dx, a.x], [dx, w - a.x], [-dy, a.y], [dy, h - a.y]] as const) {
    if (p === 0) {
      if (q < 0) return null;
      continue;
    }
    const t = q / p;
    if (p < 0) t0 = Math.max(t0, t);
    else t1 = Math.min(t1, t);
  }
  if (!(t0 < t1) || !Number.isFinite(t0) || !Number.isFinite(t1)) return null;
  return [{ x: a.x + dx * t0, y: a.y + dy * t0 }, { x: a.x + dx * t1, y: a.y + dy * t1 }];
}

export interface MirrorAxesCtx {
  stage: HTMLElement;
  painting(): Painting | null;
  /** Painting px → the stage's CSS px. */
  matrix(): DOMMatrix;
  config(): MirrorConfig;
  /** A line moved to its place, by its command (at the end of a drag). */
  commit(axis: "x" | "y", at: number): void;
  redrawOver(): void;
  placeCursor(): void;
  say(text: string): void;
}

export function createMirrorAxes(c: MirrorAxesCtx): {
  /** Where the lines cross on a painting (the canvas center until moved). */
  at(p: Painting): [number, number];
  setAt(p: Painting, x: number, y: number): void;
  /** The copies a stroke starting now makes (undefined: no mirror on). */
  hands(): Hand[] | undefined;
  draw(ox: CanvasRenderingContext2D, dpr: number): void;
  press(e: PointerEvent): boolean;
  move(e: PointerEvent): boolean;
  up(e: PointerEvent): boolean;
  cancel(): void;
  cursor(): string | null;
} {
  const places = new WeakMap<Painting, [number, number]>();
  /** How far along each line its handle is (screen px), as the original keeps it while it is dragged. */
  const along = { x: FIRST_ALONG, y: FIRST_ALONG };
  let handles: { x: { cx: number; cy: number } | null; y: { cx: number; cy: number } | null } = { x: null, y: null };
  let drag: { axis: "x" | "y"; pointer: number; was: number } | null = null;
  let hover: "x" | "y" | null = null;

  const at = (p: Painting): [number, number] => places.get(p) ?? [p.width / 2, p.height / 2];
  const local = (e: { clientX: number; clientY: number }): DOMPoint => {
    const r = c.stage.getBoundingClientRect();
    return new DOMPoint(e.clientX - r.left, e.clientY - r.top);
  };
  /** Each shown line's ends on the view (CSS px). */
  const lines = (p: Painting): { x: [Pt, Pt] | null; y: [Pt, Pt] | null } => {
    const m = c.matrix(), r = c.stage.getBoundingClientRect(), [ax, ay] = at(p), cfg = c.config();
    const ends = (u: DOMPoint, v: DOMPoint): [Pt, Pt] | null => clipLine(m.transformPoint(u), m.transformPoint(v), r.width, r.height);
    return { x: cfg.x && !cfg.hideX ? ends(new DOMPoint(ax, 0), new DOMPoint(ax, 100)) : null, y: cfg.y && !cfg.hideY ? ends(new DOMPoint(0, ay), new DOMPoint(100, ay)) : null };
  };
  const handleOn = (l: [Pt, Pt], pos: number): { cx: number; cy: number } => {
    const len = Math.hypot(l[1].x - l[0].x, l[1].y - l[0].y), d = Math.max(MIN_ALONG, Math.min(pos, len - MIN_ALONG));
    return { cx: l[0].x + ((l[1].x - l[0].x) / (len || 1)) * d, cy: l[0].y + ((l[1].y - l[0].y) / (len || 1)) * d };
  };
  const hit = (q: DOMPoint): "x" | "y" | null => {
    const cfg = c.config();
    for (const a of ["x", "y"] as const) {
      const h = handles[a];
      if (h && !(a === "x" ? cfg.lockX : cfg.lockY) && Math.abs(q.x - h.cx) <= HANDLE / 2 && Math.abs(q.y - h.cy) <= HANDLE / 2) return a;
    }
    return null;
  };

  return {
    at,
    setAt(p, x, y) {
      places.set(p, [x, y]);
      c.redrawOver();
    },
    hands() {
      const p = c.painting();
      if (!p) return undefined;
      const [ax, ay] = at(p);
      return mirrorHands(c.config(), ax, ay);
    },
    draw(ox, dpr) {
      const p = c.painting();
      handles = { x: null, y: null };
      if (!p) return;
      const cfg = c.config(), l = lines(p);
      ox.save();
      ox.setTransform(dpr, 0, 0, dpr, 0, 0);
      ox.lineCap = ox.lineJoin = "round";
      for (const a of ["x", "y"] as const) {
        const seg = l[a];
        if (!seg) continue;
        // (the original's pens: the line dash-dot-dotted, black at a quarter; the handle white, its edge black at half)
        ox.strokeStyle = "rgba(0,0,0,.25)";
        ox.lineWidth = 2;
        ox.setLineDash([6, 4, 2, 4, 2, 4]);
        ox.beginPath();
        ox.moveTo(seg[0].x, seg[0].y);
        ox.lineTo(seg[1].x, seg[1].y);
        ox.stroke();
        if (a === "x" ? cfg.lockX : cfg.lockY) continue;
        const h = handleOn(seg, along[a]);
        handles[a] = h;
        ox.setLineDash([]);
        ox.lineWidth = 1;
        ox.strokeStyle = "rgba(0,0,0,.5)";
        ox.fillStyle = "#fff";
        ox.beginPath();
        ox.arc(h.cx, h.cy, HANDLE / 2, 0, Math.PI * 2);
        ox.fill();
        ox.stroke();
        // (its mark: arrows across the line, the way it moves)
        const ux = (seg[1].x - seg[0].x) / Math.hypot(seg[1].x - seg[0].x, seg[1].y - seg[0].y), uy = (seg[1].y - seg[0].y) / Math.hypot(seg[1].x - seg[0].x, seg[1].y - seg[0].y);
        const nx = -uy, ny = ux, s = 8;
        ox.beginPath();
        ox.moveTo(h.cx - nx * s, h.cy - ny * s);
        ox.lineTo(h.cx + nx * s, h.cy + ny * s);
        for (const k of [1, -1]) {
          ox.moveTo(h.cx + k * nx * s, h.cy + k * ny * s);
          ox.lineTo(h.cx + k * nx * (s - 3) + ux * 3, h.cy + k * ny * (s - 3) + uy * 3);
          ox.moveTo(h.cx + k * nx * s, h.cy + k * ny * s);
          ox.lineTo(h.cx + k * nx * (s - 3) - ux * 3, h.cy + k * ny * (s - 3) - uy * 3);
        }
        ox.stroke();
      }
      ox.restore();
    },
    press(e) {
      const p = c.painting();
      if (!p || e.button !== 0) return false;
      const a = hit(local(e));
      if (!a) return false;
      drag = { axis: a, pointer: e.pointerId, was: at(p)[a === "x" ? 0 : 1] };
      c.placeCursor();
      return true;
    },
    move(e) {
      const p = c.painting();
      if (drag && drag.pointer === e.pointerId && p) {
        const q = local(e), img = c.matrix().inverse().transformPoint(q), [ax, ay] = at(p), a = drag.axis;
        const v = halfPixel(a === "x" ? img.x : img.y);
        places.set(p, a === "x" ? [v, ay] : [ax, v]);
        // (the handle follows the pointer along its line)
        const seg = lines(p)[a];
        if (seg) {
          const len = Math.hypot(seg[1].x - seg[0].x, seg[1].y - seg[0].y) || 1;
          along[a] = ((q.x - seg[0].x) * (seg[1].x - seg[0].x) + (q.y - seg[0].y) * (seg[1].y - seg[0].y)) / len;
        }
        c.say(`${a === "x" ? "X" : "Y"}: ${v.toFixed(1)} px`);
        c.redrawOver();
        return true;
      }
      const was = hover;
      hover = p ? hit(local(e)) : null;
      if (hover !== was) c.placeCursor();
      return false;
    },
    up(e) {
      const p = c.painting();
      if (!drag || drag.pointer !== e.pointerId) return false;
      const a = drag.axis;
      drag = null;
      c.placeCursor();
      if (p) c.commit(a, at(p)[a === "x" ? 0 : 1]);
      return true;
    },
    cancel() {
      const p = c.painting();
      if (!drag) return;
      if (p) {
        const [ax, ay] = at(p);
        places.set(p, drag.axis === "x" ? [drag.was, ay] : [ax, drag.was]);
      }
      drag = null;
      c.redrawOver();
    },
    cursor: () => (drag ? "grabbing" : hover ? "grab" : null),
  };
}
