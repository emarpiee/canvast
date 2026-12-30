/**
 * Equal spacing while something moves (as design tools' smart guides): the moving box catches where its gap to a neighbour in its row (or
 * column) is the same as a gap already between two others in that row, or where it sits in the middle between two, with the same gap on
 * both sides. One rule for every tool that moves a box: the canvas's Select tool (and so a vector layer's shapes), and the painting's Move
 * and Transform tools. Everything here is along one axis at a time, in screen px; the caller makes the move exact and draws the marks.
 */
import { SNAP_PX } from "./snap";

/** A box along one axis: where it starts and ends on it (`min`, `max`), and on the other axis (`lo`, `hi`). */
export interface Span {
  min: number;
  max: number;
  lo: number;
  hi: number;
}

/** A gap to show: along the axis from `a` to `b`, at `at` on the other axis. */
export interface GapMark {
  a: number;
  b: number;
  at: number;
}

/**
 * How the moving box caught. `between`: in the middle between `near` (before it) and `far` (after it). `after`: after `near`, at the gap
 * between targets `pair[0]` and `pair[1]`. `before`: before `near`, at that gap.
 */
export interface GapSnap {
  kind: "between" | "after" | "before";
  near: number;
  far?: number;
  pair?: readonly [number, number];
  /** What to add to the moving box along the axis (px), and how far that is. */
  move: number;
  dist: number;
  /** The gaps that are now the same, after the move (px). */
  marks: GapMark[];
}

/** More boxes in the row than this are not looked at (the nearest are kept): a dense row would make every pointer move slow. */
export const MAX_GAP_TARGETS = 2000;
/** Gaps this close (px) are the same gap. */
const SAME = 0.5;

const across = (a: Span, b: Span): boolean => a.lo < b.hi && a.hi > b.lo;
/** The middle of where two boxes overlap on the other axis (or between them when they do not). */
const midOf = (a: Span, b: Span): number => (Math.max(a.lo, b.lo) + Math.min(a.hi, b.hi)) / 2;

/**
 * The equal-spacing catch nearest to where the moving box `m` is now (already moved by the pointer), within `threshold` px; null when there is
 * none. `targets`: the other boxes (null or not finite: not a box). `held`: the catch of the last move of this gesture, kept until pulled twice
 * the reach away, as a line snap is (snap.ts).
 */
export function bestGapSnap(m: Span, targets: ReadonlyArray<Span | null>, threshold = SNAP_PX, held: GapSnap | null = null): GapSnap | null {
  const ok = (t: Span | null | undefined): t is Span => !!t && [t.min, t.max, t.lo, t.hi].every(Number.isFinite) && t.max > t.min && t.hi > t.lo;
  // The row: boxes beside the moving one on the other axis, that neither hold it nor overlap it along the axis by more than the reach.
  let row: number[] = [];
  for (let i = 0; i < targets.length; i++) {
    const t = targets[i];
    if (!ok(t) || !across(t, m)) continue;
    if (t.min <= m.min && t.max >= m.max) continue; // (what holds it, a sheet or the painting: no neighbour)
    if (t.max > m.min + threshold && t.min < m.max - threshold) continue; // (on it)
    row.push(i);
  }
  if (!row.length) return null;
  const T = (i: number): Span => targets[i]!;
  if (row.length > MAX_GAP_TARGETS) {
    const d = (i: number): number => Math.max(0, T(i).min - m.max, m.min - T(i).max);
    row = row.sort((a, b) => d(a) - d(b)).slice(0, MAX_GAP_TARGETS);
  }
  const w = m.max - m.min;
  // The gaps already in the row: each box and the nearest one after it (its start the first at or past this one's end).
  const byMin = [...row].sort((a, b) => T(a).min - T(b).min);
  const gaps: Array<{ i: number; j: number; g: number }> = [];
  for (let k = 0; k < byMin.length; k++) {
    const i = byMin[k]!, end = T(i).max;
    let lo = 0, hi = byMin.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (T(byMin[mid]!).min < end) lo = mid + 1;
      else hi = mid;
    }
    if (lo >= byMin.length) continue;
    // (the next box's start; of several starting there, any one is the gap)
    const j = byMin[lo]!, g = T(j).min - end;
    if (g > SAME) gaps.push({ i, j, g });
  }
  // The neighbours: the nearest box before the moving one and the nearest after it.
  let before = -1, after = -1;
  for (const i of row) {
    const t = T(i);
    if (t.max <= m.min + threshold && t.min < m.min && (before < 0 || t.max > T(before).max)) before = i;
    if (t.min >= m.max - threshold && t.max > m.max && (after < 0 || t.min < T(after).min)) after = i;
  }
  const at = (move: number): Span => ({ min: m.min + move, max: m.max + move, lo: m.lo, hi: m.hi });
  /** The gaps equal to `g` in the row, and the moved box's own, as marks. */
  const marksOf = (g: number, own: Array<[Span, Span]>): GapMark[] => {
    const out: GapMark[] = own.map(([a, b]) => ({ a: a.max, b: b.min, at: midOf(a, b) }));
    for (const p of gaps) if (Math.abs(p.g - g) <= SAME) out.push({ a: T(p.i).max, b: T(p.j).min, at: midOf(T(p.i), T(p.j)) });
    return out;
  };
  const cands: GapSnap[] = [];
  if (before >= 0 && after >= 0) {
    const room = T(after).min - T(before).max;
    if (room > w) {
      const move = T(before).max + (room - w) / 2 - m.min;
      cands.push({ kind: "between", near: before, far: after, move, dist: Math.abs(move), marks: [] });
    }
  }
  for (const p of gaps) {
    if (before >= 0 && p.j !== after) {
      const move = T(before).max + p.g - m.min;
      // (not onto the box after it)
      if (after < 0 || m.max + move <= T(after).min + SAME) cands.push({ kind: "after", near: before, pair: [p.i, p.j], move, dist: Math.abs(move), marks: [] });
    }
    if (after >= 0 && p.i !== before) {
      const move = T(after).min - p.g - m.max;
      if (before < 0 || m.min + move >= T(before).max - SAME) cands.push({ kind: "before", near: after, pair: [p.i, p.j], move, dist: Math.abs(move), marks: [] });
    }
  }
  let best: GapSnap | null = null;
  for (const c of cands) if (c.dist <= threshold && (!best || c.dist < best.dist)) best = c;
  if (!best && held) {
    // (the same catch again, if its boxes are still where they were: it holds to twice the reach)
    const again = cands.find((c) => c.kind === held.kind && c.near === held.near && c.far === held.far && c.pair?.[0] === held.pair?.[0] && c.pair?.[1] === held.pair?.[1]);
    if (again && again.dist <= 2 * threshold) best = again;
  }
  if (!best) return null;
  const moved = at(best.move);
  const gap = best.kind === "between" ? moved.min - T(best.near).max : T(best.pair![1]).min - T(best.pair![0]).max;
  const own: Array<[Span, Span]> = best.kind === "between" ? [[T(best.near), moved], [moved, T(best.far!)]] : best.kind === "after" ? [[T(best.near), moved]] : [[moved, T(best.near)]];
  best.marks = marksOf(gap, own);
  return best;
}

/**
 * The marks of a catch, as drawn: a line along each gap with a short bar across each end, and the gap's size by it. `along` is "x" for a row,
 * "y" for a column. `map` takes a mark's points to the context's px (the painting's view turns and zooms them); the bars and the size are
 * drawn in px, upright, at any turn.
 */
export function drawGapMarks(
  ctx: CanvasRenderingContext2D,
  along: "x" | "y",
  marks: readonly GapMark[],
  colour: string,
  label?: { text: string; ink: string; font: string },
  map: (x: number, y: number) => readonly [number, number] = (x, y) => [x, y],
): void {
  if (!marks.length) return;
  const END = 4;
  ctx.save();
  ctx.strokeStyle = colour;
  ctx.lineWidth = 1;
  ctx.setLineDash([]);
  const ends = marks.map((k) => (along === "x" ? [map(k.a, k.at), map(k.b, k.at)] : [map(k.at, k.a), map(k.at, k.b)]) as [readonly [number, number], readonly [number, number]]);
  ctx.beginPath();
  for (const [a, b] of ends) {
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, nx = -(b[1] - a[1]) / len, ny = (b[0] - a[0]) / len;
    ctx.moveTo(a[0], a[1]);
    ctx.lineTo(b[0], b[1]);
    for (const p of [a, b]) {
      ctx.moveTo(p[0] - nx * END, p[1] - ny * END);
      ctx.lineTo(p[0] + nx * END, p[1] + ny * END);
    }
  }
  ctx.stroke();
  if (label) {
    // (the gap's size by each mark, as a small tag beside it)
    ctx.font = label.font;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    const tw = ctx.measureText(label.text).width + 8, th = 16;
    for (const [a, b] of ends) {
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      let nx = -(b[1] - a[1]) / len, ny = (b[0] - a[0]) / len;
      if (ny < 0 || (ny === 0 && nx < 0)) (nx = -nx), (ny = -ny); // (below a row, right of a column, as the screen shows it)
      const off = END + 2 + (Math.abs(nx) * tw + Math.abs(ny) * th) / 2;
      const x = (a[0] + b[0]) / 2 + nx * off, y = (a[1] + b[1]) / 2 + ny * off;
      ctx.fillStyle = colour;
      ctx.beginPath();
      ctx.roundRect(x - tw / 2, y - th / 2, tw, th, 3);
      ctx.fill();
      ctx.fillStyle = label.ink;
      ctx.fillText(label.text, x, y + 0.5);
    }
  }
  ctx.restore();
}
