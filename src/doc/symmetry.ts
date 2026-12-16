import type { PointMap } from "./warp";

/** Drawing with symmetry: what is drawn is there again turned about a middle `parts` times, and mirrored too. Pure. */
export interface Symmetry { readonly parts: number; readonly mirror: boolean }
export const SYMMETRY_MOST = 32;

/** The copies beside the one drawn, as maps of points about (cx, cy) (px); the mirror line stands upright through it. */
export function copiesOf(s: Symmetry, cx: number, cy: number): PointMap[] {
  const n = Math.min(SYMMETRY_MOST, Math.max(1, Math.round(s.parts))), out: PointMap[] = [];
  for (const flip of s.mirror ? [1, -1] : [1]) for (let i = 0; i < n; i++) {
    if (flip === 1 && i === 0) continue;
    const a = (i * 2 * Math.PI) / n, c = Math.cos(a), k = Math.sin(a);
    out.push((x, y) => { const u = (x - cx) * flip, v = y - cy; return [cx + u * c - v * k, cy + u * k + v * c]; });
  }
  return out;
}
/** A map of points as a drawing surface's transform. */
export const matrixOf = (m: PointMap): [number, number, number, number, number, number] => { const [e, f] = m(0, 0), [a, b] = m(1, 0), [c, d] = m(0, 1); return [a - e, b - f, c - e, d - f, e, f]; };
