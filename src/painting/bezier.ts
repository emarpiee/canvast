/**
 * The Bezier Curve tool's path, as the original's: nodes with up to two handles; a segment is a line, a quadratic or a cubic curve as its
 * ends have handles; and the path laid out as points along it for painting.
 */
export type Pt = [number, number];
export interface BezierNode {
  p: Pt;
  c1?: Pt;
  c2?: Pt;
}

/** The node's handles put on one line through it, each keeping its length's share, as the original makes a node smooth. */
export function makeSmooth(n: BezierNode): void {
  if (!n.c1 || !n.c2) return;
  const d1: Pt = [n.c1[0] - n.p[0], n.c1[1] - n.p[1]], d2: Pt = [n.c2[0] - n.p[0], n.c2[1] - n.p[1]];
  const l1 = Math.hypot(d1[0], d1[1]), l2 = Math.hypot(d2[0], d2[1]);
  if (!l1 || !l2) return;
  const u1: Pt = [d1[0] / l1, d1[1] / l1], u2: Pt = [d2[0] / l2, d2[1] / l2];
  n.c1 = [n.p[0] + 0.5 * l1 * (u1[0] - u2[0]), n.p[1] + 0.5 * l1 * (u1[1] - u2[1])];
  n.c2 = [n.p[0] + 0.5 * l2 * (u2[0] - u1[0]), n.p[1] + 0.5 * l2 * (u2[1] - u1[1])];
}

/** Points along one segment, about every 2 px. */
function segment(a: BezierNode, b: BezierNode, out: Pt[]): void {
  const p0 = a.p, p3 = b.p, h1 = a.c2, h2 = b.c1;
  if (!h1 && !h2) return void out.push([p3[0], p3[1]]);
  const q = (t: number): Pt => {
    const u = 1 - t;
    if (h1 && h2) return [u * u * u * p0[0] + 3 * u * u * t * h1[0] + 3 * u * t * t * h2[0] + t * t * t * p3[0], u * u * u * p0[1] + 3 * u * u * t * h1[1] + 3 * u * t * t * h2[1] + t * t * t * p3[1]];
    const c = (h1 ?? h2)!;
    return [u * u * p0[0] + 2 * u * t * c[0] + t * t * p3[0], u * u * p0[1] + 2 * u * t * c[1] + t * t * p3[1]];
  };
  const ctl = [p0, h1 ?? p0, h2 ?? p3, p3];
  let len = 0;
  for (let i = 1; i < 4; i++) len += Math.hypot(ctl[i]![0] - ctl[i - 1]![0], ctl[i]![1] - ctl[i - 1]![1]);
  const n = Math.max(2, Math.min(2000, Math.ceil(len / 2)));
  for (let i = 1; i <= n; i++) out.push(q(i / n));
}

/** The path as points along it (back to the start when it is closed). */
export function flatten(nodes: readonly BezierNode[], closed: boolean): Pt[] {
  if (!nodes.length) return [];
  const out: Pt[] = [[nodes[0]!.p[0], nodes[0]!.p[1]]];
  for (let i = 1; i < nodes.length; i++) segment(nodes[i - 1]!, nodes[i]!, out);
  if (closed && nodes.length > 1) segment(nodes[nodes.length - 1]!, nodes[0]!, out);
  return out;
}

/** Nodes from a command's list made safe: [x, y] or {"p": [x, y], "c1": [x, y], "c2": [x, y]}. */
export function cleanNodes(v: unknown): BezierNode[] | null {
  if (!Array.isArray(v) || v.length < 2 || v.length > 5000) return null;
  const pt = (q: unknown): Pt | undefined => (Array.isArray(q) && q.length === 2 && q.every((x) => typeof x === "number" && Number.isFinite(x)) ? [q[0] as number, q[1] as number] : undefined);
  const out: BezierNode[] = [];
  for (const n of v) {
    const r = n as Record<string, unknown> | unknown[];
    const p = Array.isArray(r) ? pt(r) : pt(r["p"]);
    if (!p) return null;
    const node: BezierNode = { p };
    if (!Array.isArray(r)) {
      const c1 = pt(r["c1"]), c2 = pt(r["c2"]);
      if (c1) node.c1 = c1;
      if (c2) node.c2 = c2;
    }
    out.push(node);
  }
  return out;
}

/** Where the pointer snaps to on a line from `start` at a step of `delta`°, within `reach` (the original's angle snap), or null. */
export function angleSnap(start: Pt, at: Pt, delta: number, reach: number): Pt | null {
  const dx = at[0] - start[0], dy = at[1] - start[1], len = Math.hypot(dx, dy);
  if (!len) return null;
  // (angles as the original measures them: counter-clockwise, 0 to 360)
  let cur = (Math.atan2(-dy, dx) * 180) / Math.PI;
  if (cur < 0) cur += 360;
  const prev = Math.floor(Math.abs(cur / delta)) * delta, next = prev + delta;
  const a = (Math.abs(cur - prev) <= Math.abs(cur - next) ? prev : next) * (Math.PI / 180);
  const p: Pt = [start[0] + len * Math.cos(a), start[1] - len * Math.sin(a)];
  return Math.hypot(p[0] - at[0], p[1] - at[1]) <= reach ? p : null;
}
