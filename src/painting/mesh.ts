/**
 * The Transform tool's Mesh mode, as the original's bezier transform mesh: a grid of nodes, each with up to four handles, whose sides are
 * cubic curves; each patch between four nodes bends the part of the picture it started on. Pure maths: the app keeps the state and draws.
 */
import type { Pt } from "./grid-warp";

export type MeshNode = { n: Pt; l: Pt; t: Pt; r: Pt; b: Pt };
export type Ctl = "n" | "l" | "t" | "r" | "b";
export type MeshBox = { x0: number; y0: number; x1: number; y1: number };
/** `cols` and `rows` are where each node line started, as a share of the box. */
export type Mesh = { w: number; h: number; nodes: MeshNode[]; cols: number[]; rows: number[]; box: MeshBox };
export type CtlIndex = { c: number; r: number; k: Ctl };
export type Seg = { c: number; r: number; horiz: boolean };

const add = (a: Pt, b: Pt): Pt => [a[0] + b[0], a[1] + b[1]];
const sub = (a: Pt, b: Pt): Pt => [a[0] - b[0], a[1] - b[1]];
const mul = (a: Pt, k: number): Pt => [a[0] * k, a[1] * k];
const lerp = (a: Pt, b: Pt, t: number): Pt => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
const dist = (a: Pt, b: Pt): number => Math.hypot(a[0] - b[0], a[1] - b[1]);
const lerpN = (a: number, b: number, t: number): number => a + (b - a) * t;
/** The original's linear reshape: x from [x0, x1] to [y0, y1]. */
const reshape = (x: number, x0: number, x1: number, y0: number, y1: number): number => y0 + ((y1 - y0) * (x - x0)) / (x1 - x0);

// ---- curves

export function bez(p0: Pt, p1: Pt, p2: Pt, p3: Pt, t: number): Pt {
  const u = 1 - t;
  return [u * u * u * p0[0] + 3 * u * u * t * p1[0] + 3 * u * t * t * p2[0] + t * t * t * p3[0], u * u * u * p0[1] + 3 * u * u * t * p1[1] + 3 * u * t * t * p2[1] + t * t * t * p3[1]];
}
/** A curve split at t: the left part's two handles and the split point, then the right part's two handles. */
export function deCasteljau(q0: Pt, q1: Pt, q2: Pt, q3: Pt, t: number): [Pt, Pt, Pt, Pt, Pt] {
  const a = lerp(q0, q1, t), b = lerp(q1, q2, t), c = lerp(q2, q3, t), d = lerp(a, b, t), e = lerp(b, c, t);
  return [a, d, lerp(d, e, t), e, c];
}
/** The original's curve length: the polygon and chord halved, split until they agree within `err`. */
export function curveLength(p0: Pt, p1: Pt, p2: Pt, p3: Pt, err = 0.01, depth = 0): number {
  const chord = dist(p0, p3), poly = dist(p0, p1) + dist(p1, p2) + dist(p2, p3);
  if (poly - chord > err && depth < 16) {
    const [q0, q1, q2, q3, q4] = deCasteljau(p0, p1, p2, p3, 0.5);
    return curveLength(p0, q0, q1, q2, err, depth + 1) + curveLength(q2, q3, q4, p3, err, depth + 1);
  }
  return 0.5 * chord + 0.5 * poly;
}
export const lengthAt = (p0: Pt, p1: Pt, p2: Pt, p3: Pt, t: number, err = 0.01): number => {
  const [q0, q1, q2] = deCasteljau(p0, p1, p2, p3, t);
  return curveLength(p0, q0, q1, q2, err);
};
export function paramByProportion(p0: Pt, p1: Pt, p2: Pt, p3: Pt, prop: number, err = 0.01): number {
  const total = curveLength(p0, p1, p2, p3, err);
  if (total <= 0) return prop;
  let lo = 0, hi = 1;
  for (let i = 0; i < 40; i++) {
    const mid = (lo + hi) / 2;
    if (lengthAt(p0, p1, p2, p3, mid, err) < prop * total) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
}
export const proportionByParam = (p0: Pt, p1: Pt, p2: Pt, p3: Pt, t: number, err = 0.01): number => {
  const total = curveLength(p0, p1, p2, p3, err);
  return total > 0 ? lengthAt(p0, p1, p2, p3, t, err) / total : t;
};
/** The nearest place of a curve to a point: its parameter and distance (sampled, then narrowed). */
export function nearestOnCurve(p: [Pt, Pt, Pt, Pt], q: Pt): { t: number; d: number } {
  let bt = 0, bd = Infinity;
  for (let i = 0; i <= 32; i++) {
    const d = dist(bez(...p, i / 32), q);
    if (d < bd) (bd = d), (bt = i / 32);
  }
  let step = 1 / 64;
  for (let k = 0; k < 20; k++, step /= 2)
    for (const t of [bt - step, bt + step]) {
      if (t < 0 || t > 1) continue;
      const d = dist(bez(...p, t), q);
      if (d < bd) (bd = d), (bt = t);
    }
  return { t: bt, d: bd };
}
/** How a drag at t of a curve moves its two handles (the shared method of path editors, as the original's). */
export function offsetSegment(t: number, off: Pt): [Pt, Pt] {
  const fg = t <= 1 / 6 ? 0 : t <= 0.5 ? ((6 * t - 1) / 2) ** 3 / 2 : t <= 5 / 6 ? (1 - ((6 * (1 - t) - 1) / 2) ** 3) / 2 + 0.5 : 1;
  const a = t > 0 && t < 1 ? (1 - fg) / (3 * t * (1 - t) * (1 - t)) : 0, b = t > 0 && t < 1 ? fg / (3 * t * t * (1 - t)) : 0;
  return [mul(off, a), mul(off, b)];
}

// small matrices for the node removal
type M = number[][];
const mm = (a: M, b: M): M => a.map((row) => b[0]!.map((_, j) => row.reduce((s, v, k) => s + v * b[k]![j]!, 0)));
const tr = (a: M): M => a[0]!.map((_, j) => a.map((row) => row[j]!));
function inv(a: M): M {
  const n = a.length, m = a.map((row, i) => [...row, ...row.map((_, j) => (i === j ? 1 : 0))]);
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(m[r]![c]!) > Math.abs(m[p]![c]!)) p = r;
    [m[c], m[p]] = [m[p]!, m[c]!];
    const d = m[c]![c]! || 1e-12;
    m[c] = m[c]!.map((v) => v / d);
    for (let r = 0; r < n; r++) if (r !== c) m[r] = m[r]!.map((v, j) => v - m[r]![c]! * m[c]![j]!);
  }
  return m.map((row) => row.slice(n));
}
/** The two handles of one curve standing in for two joined ones once their middle node goes: least squares, as the original's. */
export function removeBezierNode(p0: Pt, p1: Pt, p2: Pt, p3: Pt, q1: Pt, q2: Pt, q3: Pt): [Pt, Pt] {
  const lp = curveLength(p0, p1, p2, p3, 0.001), lq = curveLength(p3, q1, q2, q3, 0.001), z = lp + lq > 0 ? lp / (lp + lq) : 0.5;
  const B: M = [[1, 0, 0, 0], [-3, 3, 0, 0], [3, -6, 3, 0], [-1, 3, -3, 1]], Bi = inv(B);
  const Z1: M = [[1, 0, 0, 0], [0, z, 0, 0], [0, 0, z * z, 0], [0, 0, 0, z ** 3]];
  const Z2: M = [[1, z, z * z, z ** 3], [0, 1 - z, 2 * z * (1 - z), 3 * z * z * (1 - z)], [0, 0, (1 - z) ** 2, 3 * z * (1 - z) ** 2], [0, 0, 0, (1 - z) ** 3]];
  const C = [...mm(mm(Bi, Z1), B), ...mm(mm(Bi, Z2), B)];
  const R: M = [p0, p1, p2, p3, p3, q1, q2, q3].map((q) => [q[0], q[1]]);
  const Bc: M = [[p0[0], p0[1]], [q3[0], q3[1]]];
  const Cc = C.map((row) => [row[0]!, row[3]!]), Cv = C.map((row) => [row[1]!, row[2]!]);
  const Rv = R.map((row, i) => [row[0]! - (Cc[i]![0]! * Bc[0]![0]! + Cc[i]![1]! * Bc[1]![0]!), row[1]! - (Cc[i]![0]! * Bc[0]![1]! + Cc[i]![1]! * Bc[1]![1]!)]);
  const Cr = Cv.slice(1, 7), Rr = Rv.slice(1, 7), res = mm(mm(inv(mm(tr(Cr), Cr)), tr(Cr)), Rr);
  return [[res[0]![0]!, res[0]![1]!], [res[1]![0]!, res[1]![1]!]];
}

// ---- the mesh

/** A mesh over the box: `w` by `h` nodes, handles a fifth of a cell long, as the original's. */
export function makeMesh(box: MeshBox, w = 2, h = 2): Mesh {
  const W = box.x1 - box.x0, H = box.y1 - box.y0, xo = 0.2 * (W / w), yo = 0.2 * (H / h), nodes: MeshNode[] = [];
  for (let r = 0; r < h; r++)
    for (let c = 0; c < w; c++) {
      const n: Pt = [box.x0 + (c / (w - 1)) * W, box.y0 + (r / (h - 1)) * H];
      nodes.push({ n, l: [n[0] - xo, n[1]], r: [n[0] + xo, n[1]], t: [n[0], n[1] - yo], b: [n[0], n[1] + yo] });
    }
  return { w, h, nodes, cols: Array.from({ length: w }, (_, i) => i / (w - 1)), rows: Array.from({ length: h }, (_, i) => i / (h - 1)), box };
}
export const cloneMesh = (m: Mesh): Mesh => ({ ...m, nodes: m.nodes.map((n) => ({ ...n })), cols: [...m.cols], rows: [...m.rows] });
export const nodeAt = (m: Mesh, c: number, r: number): MeshNode => m.nodes[r * m.w + c]!;
export const ctlValid = (m: Mesh, i: CtlIndex): boolean =>
  i.c >= 0 && i.r >= 0 && i.c < m.w && i.r < m.h && !(i.c === 0 && i.k === "l") && !(i.c === m.w - 1 && i.k === "r") && !(i.r === 0 && i.k === "t") && !(i.r === m.h - 1 && i.k === "b");
const SYM: Record<Ctl, Ctl> = { n: "n", l: "r", r: "l", t: "b", b: "t" };
export const isBorder = (m: Mesh, c: number, r: number): boolean => c === 0 || r === 0 || c === m.w - 1 || r === m.h - 1;
export const isCorner = (m: Mesh, c: number, r: number): boolean => (c === 0 || c === m.w - 1) && (r === 0 || r === m.h - 1);
export const segValid = (m: Mesh, s: Seg): boolean => s.c >= 0 && s.r >= 0 && s.c < m.w && s.r < m.h && !(s.horiz && s.c === m.w - 1) && !(!s.horiz && s.r === m.h - 1);
export function segPoints(m: Mesh, s: Seg): [Pt, Pt, Pt, Pt] {
  const a = nodeAt(m, s.c, s.r), b = s.horiz ? nodeAt(m, s.c + 1, s.r) : nodeAt(m, s.c, s.r + 1);
  return s.horiz ? [a.n, a.r, b.l, b.n] : [a.n, a.b, b.t, b.n];
}
export function segments(m: Mesh): Seg[] {
  const out: Seg[] = [];
  for (let r = 0; r < m.h; r++) for (let c = 0; c < m.w; c++) for (const horiz of [true, false]) if (segValid(m, { c, r, horiz })) out.push({ c, r, horiz });
  return out;
}
/** A patch's twelve points, in the original's order: TL, its two handles, TR, BL, BR (each with its across and down handle). */
export type Patch = { pts: Pt[]; src: MeshBox };
const TL = 0, TL_HC = 1, TL_VC = 2, TR = 3, TR_HC = 4, TR_VC = 5, BL = 6, BL_HC = 7, BL_VC = 8, BR = 9, BR_HC = 10, BR_VC = 11;
export function patchAt(m: Mesh, c: number, r: number): Patch {
  const tl = nodeAt(m, c, r), trn = nodeAt(m, c + 1, r), bl = nodeAt(m, c, r + 1), br = nodeAt(m, c + 1, r + 1), b = m.box, W = b.x1 - b.x0, H = b.y1 - b.y0;
  return {
    pts: [tl.n, tl.r, tl.b, trn.n, trn.l, trn.b, bl.n, bl.r, bl.t, br.n, br.l, br.t],
    src: { x0: b.x0 + m.cols[c]! * W, y0: b.y0 + m.rows[r]! * H, x1: b.x0 + m.cols[c + 1]! * W, y1: b.y0 + m.rows[r + 1]! * H },
  };
}
/** A place of a patch at (u, v) of its own square: the mean of its two ways across, as the original's level-based patch. */
export function patchPoint(P: Pt[], u: number, v: number): Pt {
  const p0 = bez(P[TL]!, P[TL_VC]!, P[BL_VC]!, P[BL]!, v), p3 = bez(P[TR]!, P[TR_VC]!, P[BR_VC]!, P[BR]!, v);
  const r1 = lerp(sub(P[TL_HC]!, P[TL]!), sub(P[BL_HC]!, P[BL]!), v), r2 = lerp(sub(P[TR_HC]!, P[TR]!), sub(P[BR_HC]!, P[BR]!), v);
  const q0 = bez(P[TL]!, P[TL_HC]!, P[TR_HC]!, P[TR]!, u), q3 = bez(P[BL]!, P[BL_HC]!, P[BR_HC]!, P[BR]!, u);
  const s1 = lerp(sub(P[TL_VC]!, P[TL]!), sub(P[TR_VC]!, P[TR]!), u), s2 = lerp(sub(P[BL_VC]!, P[BL]!), sub(P[BR_VC]!, P[BR]!), u);
  const a = bez(p0, add(p0, r1), add(p3, r2), p3, u), b = bez(q0, add(q0, s1), add(q3, s2), q3, v);
  return lerp(a, b, 0.5);
}
const boundsOf = (pts: Pt[]): MeshBox => ({ x0: Math.min(...pts.map((p) => p[0])), y0: Math.min(...pts.map((p) => p[1])), x1: Math.max(...pts.map((p) => p[0])), y1: Math.max(...pts.map((p) => p[1])) });
/**
 * A patch sampled on a grid about `step` px apart where it lands, as the original's: for each place where it came from (by its sides'
 * lengths) and where it goes. The pairs of cells are what the shared grid draws.
 */
export function patchCells(p: Patch, step = 8): Array<[Pt[], Pt[]]> {
  const P = p.pts, bb = boundsOf(P), gw = Math.max(2, Math.ceil((bb.x1 - bb.x0) / step)), gh = Math.max(2, Math.ceil((bb.y1 - bb.y0) / step));
  const top = curveLength(P[TL]!, P[TL_HC]!, P[TR_HC]!, P[TR]!), bottom = curveLength(P[BL]!, P[BL_HC]!, P[BR_HC]!, P[BR]!);
  const left = curveLength(P[TL]!, P[TL_VC]!, P[BL_VC]!, P[BL]!), right = curveLength(P[TR]!, P[TR_VC]!, P[BR_VC]!, P[BR]!);
  const share = (l: number, at: (t: number) => number, t: number): number => (l > 0 ? at(t) / l : t);
  const ys = Array.from({ length: gh }, (_, y) => {
    const t = y / (gh - 1);
    return { t, c1: share(left, (s) => lengthAt(P[TL]!, P[TL_VC]!, P[BL_VC]!, P[BL]!, s), t), c2: share(right, (s) => lengthAt(P[TR]!, P[TR_VC]!, P[BR_VC]!, P[BR]!, s), t) };
  });
  const xs = Array.from({ length: gw }, (_, x) => {
    const t = x / (gw - 1);
    return { t, c1: share(top, (s) => lengthAt(P[TL]!, P[TL_HC]!, P[TR_HC]!, P[TR]!, s), t), c2: share(bottom, (s) => lengthAt(P[BL]!, P[BL_HC]!, P[BR_HC]!, P[BR]!, s), t) };
  });
  const s = p.src, orig: Pt[] = [], dst: Pt[] = [];
  for (const y of ys)
    for (const x of xs) {
      dst.push(patchPoint(P, x.t, y.t));
      orig.push([s.x0 + lerpN(x.c1, x.c2, y.t) * (s.x1 - s.x0), s.y0 + lerpN(y.c1, y.c2, x.t) * (s.y1 - s.y0)]);
    }
  const cells: Array<[Pt[], Pt[]]> = [];
  for (let y = 1; y < gh; y++)
    for (let x = 1; x < gw; x++) {
      const i = [(y - 1) * gw + x - 1, (y - 1) * gw + x, y * gw + x, y * gw + x - 1];
      cells.push([i.map((k) => orig[k]!), i.map((k) => dst[k]!)]);
    }
  return cells;
}
export function meshCells(m: Mesh, step = 8): Array<[Pt[], Pt[]]> {
  const out: Array<[Pt[], Pt[]]> = [];
  for (let r = 0; r < m.h - 1; r++) for (let c = 0; c < m.w - 1; c++) out.push(...patchCells(patchAt(m, c, r), step));
  return out;
}
/** Where a place lies in a patch's own square (sampled, then narrowed by Newton's steps), or null when it is outside. */
export function patchLocal(P: Pt[], q: Pt): Pt | null {
  let best: Pt = [0.5, 0.5], bd = Infinity;
  for (let i = 0; i <= 16; i++)
    for (let j = 0; j <= 16; j++) {
      const d = dist(patchPoint(P, i / 16, j / 16), q);
      if (d < bd) (bd = d), (best = [i / 16, j / 16]);
    }
  let [u, v] = best;
  for (let k = 0; k < 12; k++) {
    const f = patchPoint(P, u, v), e = 1e-4, fu = sub(patchPoint(P, u + e, v), f), fv = sub(patchPoint(P, u, v + e), f);
    const det = (fu[0] * fv[1] - fu[1] * fv[0]) / (e * e);
    if (Math.abs(det) < 1e-12) break;
    const dx = q[0] - f[0], dy = q[1] - f[1];
    u += ((dx * fv[1] - dy * fv[0]) / e) / det;
    v += ((fu[0] * dy - fu[1] * dx) / e) / det;
  }
  return u >= 0 && u <= 1 && v >= 0 && v <= 1 && dist(patchPoint(P, u, v), q) < 1 ? [u, v] : null;
}

// ---- changing the mesh

function splitH(left: MeshNode, right: MeshNode, t: number): MeshNode {
  const [p1, p2, p3, q1, q2] = deCasteljau(left.n, left.r, right.l, right.n, t);
  left.r = p1;
  right.l = q2;
  return { l: p2, n: p3, r: q1, t: add(p3, lerp(sub(left.t, left.n), sub(right.t, right.n), t)), b: add(p3, lerp(sub(left.b, left.n), sub(right.b, right.n), t)) };
}
function splitV(top: MeshNode, bottom: MeshNode, t: number): MeshNode {
  const [p1, p2, p3, q1, q2] = deCasteljau(top.n, top.b, bottom.t, bottom.n, t);
  top.b = p1;
  bottom.t = q2;
  return { t: p2, n: p3, b: q1, l: add(p3, lerp(sub(top.l, top.n), sub(bottom.l, bottom.n), t)), r: add(p3, lerp(sub(top.r, top.n), sub(bottom.r, bottom.n), t)) };
}
/** A new column between `left` and the next, at a share of the way along (by length): its index. */
export function subdivideColumn(m: Mesh, left: number, rel: number): number {
  const col: MeshNode[] = [];
  for (let r = 0; r < m.h; r++) {
    const a = nodeAt(m, left, r), b = nodeAt(m, left + 1, r);
    col.push(splitH(a, b, paramByProportion(a.n, a.r, b.l, b.n, rel)));
  }
  const nodes: MeshNode[] = [];
  for (let r = 0; r < m.h; r++) nodes.push(...m.nodes.slice(r * m.w, r * m.w + left + 1), col[r]!, ...m.nodes.slice(r * m.w + left + 1, (r + 1) * m.w));
  m.nodes = nodes;
  m.w++;
  m.cols.splice(left + 1, 0, lerpN(m.cols[left]!, m.cols[left + 1]!, rel));
  return left + 1;
}
export function subdivideRow(m: Mesh, top: number, rel: number): number {
  const row: MeshNode[] = [];
  for (let c = 0; c < m.w; c++) {
    const a = nodeAt(m, c, top), b = nodeAt(m, c, top + 1);
    row.push(splitV(a, b, paramByProportion(a.n, a.b, b.t, b.n, rel)));
  }
  m.nodes.splice((top + 1) * m.w, 0, ...row);
  m.h++;
  m.rows.splice(top + 1, 0, lerpN(m.rows[top]!, m.rows[top + 1]!, rel));
  return top + 1;
}
/** A column (or row) at a share of the whole box, or the one already there. */
function subdivideAt(m: Mesh, at: number, cols: boolean): number {
  const list = cols ? m.cols : m.rows, found = list.indexOf(at);
  if (found >= 0) return found;
  let i = 0;
  while (i < list.length - 2 && list[i + 1]! <= at) i++;
  const rel = (at - list[i]!) / (list[i + 1]! - list[i]!);
  return cols ? subdivideColumn(m, i, rel) : subdivideRow(m, i, rel);
}
export function removeColumn(m: Mesh, c: number): void {
  if (c > 0 && c < m.w - 1)
    for (let r = 0; r < m.h; r++) {
      const a = nodeAt(m, c - 1, r), n = nodeAt(m, c, r), b = nodeAt(m, c + 1, r);
      [a.r, b.l] = removeBezierNode(a.n, a.r, n.l, n.n, n.r, b.l, b.n);
    }
  m.nodes = m.nodes.filter((_, i) => i % m.w !== c);
  m.w--;
  m.cols.splice(c, 1);
}
export function removeRow(m: Mesh, r: number): void {
  if (r > 0 && r < m.h - 1)
    for (let c = 0; c < m.w; c++) {
      const a = nodeAt(m, c, r - 1), n = nodeAt(m, c, r), b = nodeAt(m, c, r + 1);
      [a.b, b.t] = removeBezierNode(a.n, a.b, n.t, n.n, n.b, b.t, b.n);
    }
  m.nodes.splice(r * m.w, m.w);
  m.h--;
  m.rows.splice(r, 1);
}
/** The mesh made `n` nodes across (or down), evenly, keeping its shape, as the original's Columns and Rows. */
export function reshapeMesh(m: Mesh, n: number, cols: boolean): void {
  const kept: number[] = [];
  for (let i = 1; i < n - 1; i++) {
    // (each new line is right of (below) the ones kept so far, so their indexes stay)
    kept.push(subdivideAt(m, i / (n - 1), cols));
  }
  for (let i = (cols ? m.cols : m.rows).length - 2; i >= 1; i--) if (!kept.includes(i)) (cols ? removeColumn : removeRow)(m, i);
}
export function subdivideSegment(m: Mesh, s: Seg, prop: number): void {
  if (s.horiz) subdivideColumn(m, s.c, prop);
  else subdivideRow(m, s.r, prop);
}
const ctlGet = (m: Mesh, i: CtlIndex): Pt => nodeAt(m, i.c, i.r)[i.k];
const ctlSet = (m: Mesh, i: CtlIndex, p: Pt): void => void (nodeAt(m, i.c, i.r)[i.k] = p);
const turnAbout = (p: Pt, at: Pt, a: number): Pt => {
  const c = Math.cos(a), s = Math.sin(a), d = sub(p, at);
  return [at[0] + d[0] * c - d[1] * s, at[1] + d[0] * s + d[1] * c];
};
const angleBetween = (a: Pt, b: Pt): number => Math.atan2(b[1], b[0]) - Math.atan2(a[1], a[0]);
export const moveNode = (n: MeshNode, d: Pt): void => void (["n", "l", "t", "r", "b"] as const).forEach((k) => (n[k] = add(n[k], d)));
export const mapNode = (n: MeshNode, f: (p: Pt) => Pt): void => void (["n", "l", "t", "r", "b"] as const).forEach((k) => (n[k] = f(n[k])));
/**
 * A node or handle moved, as the original's smart move: a node takes its handles with it (with Scale handles proportionally, its curves'
 * far handles are scaled to suit); a handle with its opposite turned the same way about the node when locked symmetrically.
 */
export function smartMove(m: Mesh, i: CtlIndex, move: Pt, symmetric: boolean, scaleHandles: boolean): void {
  if (!ctlValid(m, i)) return;
  if (i.k === "n") {
    if (scaleHandles) {
      const pre = (s: Seg, off: Pt): void => {
        if (!segValid(m, s)) return;
        const [p0, p1, p2, p3] = segPoints(m, s), b1 = sub(p3, p0), b2 = sub(sub(p3, p0), off), d0 = Math.hypot(...b1);
        if (!d0) return;
        const k = (b2[0] * b1[0] + b2[1] * b1[1]) / d0 / d0, a = nodeAt(m, s.c, s.r), b = s.horiz ? nodeAt(m, s.c + 1, s.r) : nodeAt(m, s.c, s.r + 1);
        if (s.horiz) (a.r = add(p0, mul(sub(p1, p0), k))), (b.l = add(p3, mul(sub(p2, p3), k)));
        else (a.b = add(p0, mul(sub(p1, p0), k))), (b.t = add(p3, mul(sub(p2, p3), k)));
      };
      pre({ c: i.c, r: i.r - 1, horiz: false }, mul(move, -1));
      pre({ c: i.c - 1, r: i.r, horiz: true }, mul(move, -1));
      pre({ c: i.c, r: i.r, horiz: false }, move);
      pre({ c: i.c, r: i.r, horiz: true }, move);
    }
    moveNode(nodeAt(m, i.c, i.r), move);
    return;
  }
  const node = nodeAt(m, i.c, i.r).n, now = ctlGet(m, i), next = add(now, move);
  if (symmetric) {
    const o = { ...i, k: SYM[i.k] };
    if (ctlValid(m, o)) ctlSet(m, o, turnAbout(ctlGet(m, o), node, angleBetween(sub(now, node), sub(next, node))));
  }
  ctlSet(m, i, next);
}

// ---- what is under the pointer

export function hitPoint(m: Mesh, q: Pt, r: number, nodes: boolean): CtlIndex | null {
  let best: CtlIndex | null = null, bd = r * r;
  for (let row = 0; row < m.h; row++)
    for (let c = 0; c < m.w; c++)
      for (const k of nodes ? (["n"] as const) : (["l", "t", "r", "b"] as const)) {
        const i = { c, r: row, k };
        if (!ctlValid(m, i)) continue;
        const p = ctlGet(m, i), d = (p[0] - q[0]) ** 2 + (p[1] - q[1]) ** 2;
        if (d < bd) (bd = d), (best = i);
      }
  return best;
}
export function hitSegment(m: Mesh, q: Pt, r: number): { s: Seg; t: number } | null {
  let best: { s: Seg; t: number } | null = null, bd = r;
  for (const s of segments(m)) {
    const { t, d } = nearestOnCurve(segPoints(m, s), q);
    if (d < bd) (bd = d), (best = { s, t });
  }
  return best;
}
export function hitPatch(m: Mesh, q: Pt): { c: number; r: number; local: Pt } | null {
  for (let r = 0; r < m.h - 1; r++)
    for (let c = 0; c < m.w - 1; c++) {
      const P = patchAt(m, c, r).pts, b = boundsOf(P);
      if (q[0] < b.x0 || q[0] > b.x1 || q[1] < b.y0 || q[1] > b.y1) continue;
      const local = patchLocal(P, q);
      if (local) return { c, r, local };
    }
  return null;
}

// ---- the Mesh mode's actions, as the original's

export type MeshMode = "point" | "pointSym" | "node" | "nodeLine" | "segment" | "segmentSym" | "patch" | "patchLocked" | "split" | "multi" | "move" | "rotate" | "scale";
export type MeshHover = { mode: MeshMode; ctl?: CtlIndex; seg?: Seg; t?: number; patch?: { c: number; r: number; local: Pt } } | null;
export type MeshOptions = { showHandles: boolean; symmetrical: boolean; scaleHandles: boolean };
export const nodeKey = (c: number, r: number): string => `${c},${r}`;
/** What a press there does: a handle, a node, a side or a patch, with Shift, Ctrl and Alt as the original reads them. */
export function meshHover(m: Mesh, q: Pt, r: number, mods: { shift: boolean; ctrl: boolean; alt: boolean }, o: MeshOptions, sel: readonly string[]): MeshHover {
  const sym = mods.shift !== o.symmetrical;
  let h: MeshHover = null;
  const ctl = o.showHandles ? hitPoint(m, q, r, false) : null;
  if (ctl) h = { mode: sym ? "pointSym" : "point", ctl };
  if (!h) {
    const n = hitPoint(m, q, r, true);
    if (n) h = { mode: mods.shift && isBorder(m, n.c, n.r) && !isCorner(m, n.c, n.r) ? "nodeLine" : "node", ctl: n };
  }
  if (!h) {
    const s = hitSegment(m, q, r);
    if (s) h = { mode: sym ? "segmentSym" : "segment", seg: s.s, t: s.t };
  }
  if (!h) {
    const p = hitPatch(m, q);
    if (p) h = { mode: mods.shift ? "patchLocked" : "patch", patch: p };
  }
  const onNode = h?.ctl && h.ctl.k === "n";
  if (mods.alt && ((onNode && isBorder(m, h!.ctl!.c, h!.ctl!.r) && !isCorner(m, h!.ctl!.c, h!.ctl!.r)) || h?.seg)) return { ...h!, mode: "split" };
  if (h?.ctl || h?.seg) {
    if (mods.ctrl) return { ...h, mode: "multi" };
    if (onNode && sel.length > 1 && sel.includes(nodeKey(h.ctl!.c, h.ctl!.r))) return { ...h, mode: "move" };
    return h;
  }
  if (!h) return { mode: mods.ctrl ? "scale" : mods.shift ? "move" : "rotate" };
  return h;
}
/**
 * Alt on a side: a new line through the place clicked; on a border node: its line moved to the nearest place of the sides beside it
 * (taken away when that is too far or at an end), as the original's split.
 */
export function meshSplit(m: Mesh, h: NonNullable<MeshHover>, q: Pt, grab: number): void {
  const far = (d: number, t: number): boolean => d > 10 * grab || Math.abs(t) < 1e-9 || Math.abs(t - 1) < 1e-9;
  if (h.ctl) {
    const { c, r } = h.ctl, acrossTopBottom = r === 0 || r === m.h - 1;
    const tries: Array<[Seg, number]> = acrossTopBottom
      ? [[{ c: c - 1, r, horiz: true }, 2], [{ c, r, horiz: true }, 0]]
      : [[{ c, r: r - 1, horiz: false }, 2], [{ c, r, horiz: false }, 0]];
    let best: { s: Seg; t: number; d: number; removed: number } | null = null;
    for (const [s, off] of tries) {
      if (!segValid(m, s)) continue;
      const { t, d } = nearestOnCurve(segPoints(m, s), q);
      if (!best || d < best.d) best = { s, t, d, removed: (s.horiz ? s.c : s.r) + off };
    }
    if (!best) return;
    if (!far(best.d, best.t)) {
      subdivideSegment(m, best.s, proportionByParam(...segPoints(m, best.s), best.t));
      (best.s.horiz ? removeColumn : removeRow)(m, best.removed);
    } else (best.s.horiz ? removeColumn : removeRow)(m, best.s.horiz ? c : r);
  } else if (h.seg && segValid(m, h.seg)) {
    const { t, d } = nearestOnCurve(segPoints(m, h.seg), q);
    if (!far(d, t)) subdivideSegment(m, h.seg, proportionByParam(...segPoints(m, h.seg), t));
  }
}
/** A patch dragged from `click` to `now`, worked out again from the mesh as it was at the press, as the original's. */
export function meshPatchDrag(m: Mesh, start: Mesh, h: NonNullable<MeshHover>, click: Pt, now: Pt, scaleHandles: boolean): Mesh {
  const out = cloneMesh(start), p = h.patch!, locked = h.mode === "patchLocked";
  let off = sub(now, click);
  const center = patchPoint(patchAt(out, p.c, p.r).pts, 0.5, 0.5), cd = dist(click, center);
  const sides: Array<[Seg, number]> = [[{ c: p.c, r: p.r, horiz: true }, p.local[0]], [{ c: p.c, r: p.r + 1, horiz: true }, p.local[0]], [{ c: p.c, r: p.r, horiz: false }, p.local[1]], [{ c: p.c + 1, r: p.r, horiz: false }, p.local[1]]];
  let near: { s: Seg; t: number; sig: number; dsig: number } | null = null, nd = Infinity;
  for (const [s, t] of sides) {
    const pts = segPoints(out, s), d = dist(click, bez(...pts, t));
    if (d >= nd) continue;
    const prop = proportionByParam(...pts, t, 0.1);
    let dsig = cd / (cd + d);
    if (dsig > 0.6) dsig = Math.min(1, reshape(dsig, 0.6, 0.75, 0.6, 1));
    const dir = 1 - Math.min(1, Math.abs(prop - 0.5) / 0.4);
    nd = d;
    near = { s, t, sig: locked ? 0 : dsig * dir, dsig };
  }
  if (!near) return out;
  const tk = Math.min(1, Math.max(0, reshape(1 - near.dsig, 0.95, 0.75, 1, 0))), trans = mul(off, tk);
  off = sub(off, trans);
  let segOff: Pt = [0, 0];
  if (near.sig > 0) (segOff = mul(off, near.sig)), (off = sub(off, segOff));
  const alpha = 1 - proportionByParam(...segPoints(out, near.s), near.t, 0.1);
  const k1 = alpha > 0.5 ? Math.max(0, reshape(alpha, 0.6, 0.75, 1, 0)) : 1, k0 = alpha < 0.5 ? Math.max(0, reshape(alpha, 0.25, 0.4, 0, 1)) : 1;
  const a = { c: near.s.c, r: near.s.r, k: "n" as Ctl }, b = near.s.horiz ? { c: near.s.c + 1, r: near.s.r, k: "n" as Ctl } : { c: near.s.c, r: near.s.r + 1, k: "n" as Ctl };
  smartMove(out, a, mul(off, k0), true, scaleHandles);
  smartMove(out, b, mul(off, k1), true, scaleHandles);
  for (const [dc, dr] of [[0, 0], [1, 0], [0, 1], [1, 1]] as const) smartMove(out, { c: p.c + dc, r: p.r + dr, k: "n" }, trans, true, scaleHandles);
  const [o1, o2] = offsetSegment(near.t, segOff);
  smartMove(out, { c: near.s.c, r: near.s.r, k: near.s.horiz ? "r" : "b" }, o1, true, scaleHandles);
  smartMove(out, near.s.horiz ? { c: near.s.c + 1, r: near.s.r, k: "l" } : { c: near.s.c, r: near.s.r + 1, k: "t" }, o2, true, scaleHandles);
  return out;
}
/** The mesh's box where it lands (its nodes and handles). */
export const meshBounds = (m: Mesh): MeshBox => boundsOf(m.nodes.flatMap((n) => [n.n, n.l, n.t, n.r, n.b]));
