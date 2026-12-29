// The Transform tool's free transform, as the original's: the box around what is moved, its eight handles, the pivot, and what a drag
// on each does (move, rotate, scale from an edge or a corner, shear along an edge, move the pivot), and its turn about X and Y, seen from
// a camera above the box (`Ctrl` and a drag, or the fields).

export type Pt = readonly [number, number];
/** A box in painting px. */
export interface Bounds {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}
/** What the transform is, as the original keeps it: the box's centre before and after, scale, shear, turn (radians, clockwise on the
 * screen), and the pivot as an offset from the centre before. */
export interface FreeArgs {
  oc: Pt;
  tc: Pt;
  sx: number;
  sy: number;
  shx: number;
  shy: number;
  az: number;
  pivot: Pt;
  /** The turns about X and Y (radians) and the camera's height above the picture, px (the original's 1024 when missing). */
  ax?: number;
  ay?: number;
  cam?: number;
}
/** A plane transform: x' = a x + c y + e, y' = b x + d y + f (a canvas's setTransform order). */
export type Matrix = readonly [number, number, number, number, number, number];

export const freeArgs = (b: Bounds): FreeArgs => {
  const c: Pt = [(b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2];
  return { oc: c, tc: c, sx: 1, sy: 1, shx: 0, shy: 0, az: 0, pivot: [0, 0] };
};
export const isIdentity = (a: FreeArgs): boolean =>
  flat(a) && a.sx === 1 && a.sy === 1 && a.shx === 0 && a.shy === 0 && Math.abs(a.az) < 1e-12 && a.tc[0] === a.oc[0] && a.tc[1] === a.oc[1];

/** The linear part: scale, then shear (x by y first, then y by x), then the turn. */
function linear(a: Pick<FreeArgs, "sx" | "sy" | "shx" | "shy" | "az">): [number, number, number, number] {
  // (a point (x, y) goes to M·(x, y): columns [m0 m1] and [m2 m3])
  const cos = Math.cos(a.az), sin = Math.sin(a.az);
  // scale then shear: (sx x + shx sy y, shy (sx x + shx sy y) + sy y)
  const p0 = a.sx, p2 = a.shx * a.sy, p1 = a.shy * a.sx, p3 = a.shy * a.shx * a.sy + a.sy;
  return [cos * p0 - sin * p1, sin * p0 + cos * p1, cos * p2 - sin * p3, sin * p2 + cos * p3];
}
/** No turn about X or Y: the transform is a plane one (`matrixOf` is all of it). */
export const flat = (a: FreeArgs): boolean => Math.abs(a.ax ?? 0) < 1e-12 && Math.abs(a.ay ?? 0) < 1e-12;
/**
 * The turns about X, Y and Z of the box's plane about its centre, as the camera sees them (the original's projected rotation): a point
 * turned in space, then drawn smaller the further it is from the camera.
 */
export function turnOf(a: FreeArgs): Projective {
  const [cx, sx] = [Math.cos(a.ax ?? 0), Math.sin(a.ax ?? 0)], [cy, sy] = [Math.cos(a.ay ?? 0), Math.sin(a.ay ?? 0)], [cz, sz] = [Math.cos(a.az), Math.sin(a.az)];
  // (Rx·Ry·Rz, its first two columns: a plane point has no depth)
  const r00 = cy * cz, r01 = -cy * sz, r10 = sx * sy * cz + cx * sz, r11 = -sx * sy * sz + cx * cz, r20 = -cx * sy * cz + sx * sz, r21 = cx * sy * sz + sx * cz, d = a.cam ?? 1024;
  return [r00, r01, 0, r10, r11, 0, -r20 / d, -r21 / d, 1];
}
/** The whole free transform, turns about X and Y included: from the centre, scale and shear, the turns, then to where the centre goes. */
export function fullOf(a: FreeArgs): Projective {
  if (flat(a)) return fromAffine(matrixOf(a));
  const [p0, p1, p2, p3] = linear({ ...a, az: 0 });
  return mulP([1, 0, a.tc[0], 0, 1, a.tc[1], 0, 0, 1], mulP(turnOf(a), [p0, p2, -(p0 * a.oc[0] + p2 * a.oc[1]), p1, p3, -(p1 * a.oc[0] + p3 * a.oc[1]), 0, 0, 1]));
}
/** A point through the whole transform (and back): the plane matrix when there is no turn about X or Y. */
export const mapA = (a: FreeArgs, q: Pt): [number, number] => (flat(a) ? apply(matrixOf(a), q) : (applyP(fullOf(a), q) ?? [q[0], q[1]]));
export function unmapA(a: FreeArgs, q: Pt): [number, number] | null {
  if (flat(a)) {
    const inv = invert(matrixOf(a));
    return inv ? apply(inv, q) : null;
  }
  const inv = invertP(fullOf(a));
  return inv ? applyP(inv, q) : null;
}
export function matrixOf(a: FreeArgs): Matrix {
  const [m0, m1, m2, m3] = linear(a);
  return [m0, m1, m2, m3, a.tc[0] - (m0 * a.oc[0] + m2 * a.oc[1]), a.tc[1] - (m1 * a.oc[0] + m3 * a.oc[1])];
}
export const apply = (m: Matrix, p: Pt): [number, number] => [m[0] * p[0] + m[2] * p[1] + m[4], m[1] * p[0] + m[3] * p[1] + m[5]];
export function invert(m: Matrix): Matrix | null {
  const det = m[0] * m[3] - m[1] * m[2];
  if (Math.abs(det) < 1e-12) return null;
  const a = m[3] / det, b = -m[1] / det, c = -m[2] / det, d = m[0] / det;
  return [a, b, c, d, -(a * m[4] + c * m[5]), -(b * m[4] + d * m[5])];
}

/** The pivot in painting px before the transform. */
export const pivotAt = (a: FreeArgs): [number, number] => [a.oc[0] + a.pivot[0], a.oc[1] + a.pivot[1]];
/** Keep one point where it shows while `change` alters the args (the original's anchor holder). */
export function keeping(a: FreeArgs, at: Pt, change: (x: FreeArgs) => FreeArgs): FreeArgs {
  const before = mapA(a, at), next = change(a), after = mapA(next, at);
  return { ...next, tc: [next.tc[0] + before[0] - after[0], next.tc[1] + before[1] - after[1]] };
}

export type Handle = "perspective" | "move" | "rotate" | "top" | "topRight" | "right" | "bottomRight" | "bottom" | "bottomLeft" | "left" | "topLeft" | "topShear" | "rightShear" | "bottomShear" | "leftShear" | "pivot";
const HANDLE_AT: ReadonlyArray<readonly [Handle, number, number]> = [
  ["top", 0.5, 0], ["topRight", 1, 0], ["right", 1, 0.5], ["bottomRight", 1, 1], ["bottom", 0.5, 1], ["bottomLeft", 0, 1], ["left", 0, 0.5], ["topLeft", 0, 0],
];
export const handlePoint = (b: Bounds, fx: number, fy: number): [number, number] => [b.x0 + (b.x1 - b.x0) * fx, b.y0 + (b.y1 - b.y0) * fy];
/** The eight handles in painting px before the transform, in the original's order. */
export const handles = (b: Bounds): Array<[Handle, [number, number]]> => HANDLE_AT.map(([h, fx, fy]) => [h, handlePoint(b, fx, fy)]);

function inPolygon(p: Pt, poly: readonly Pt[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i]!, [xj, yj] = poly[j]!;
    if (yi > p[1] !== yj > p[1] && p[0] < ((xj - xi) * (p[1] - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

/** What a press at `p` (painting px) does: the nearest handle within `r` px, else inside moves and outside turns; near an edge (in the
 * box's own space) it shears along it. */
export function handleAt(a: FreeArgs, b: Bounds, p: Pt, r: number): Handle {
  const corners = ([[b.x0, b.y0], [b.x1, b.y0], [b.x1, b.y1], [b.x0, b.y1]] as Pt[]).map((q) => mapA(a, q));
  let fn: Handle = inPolygon(p, corners) ? "move" : "rotate";
  // (the last within reach wins, as the original's chooser keeps the nearest, the pivot after the handles)
  let best = r;
  for (const [h, q] of [...handles(b), ["pivot", pivotAt(a)] as [Handle, [number, number]]]) {
    const s = mapA(a, q), d = Math.hypot(s[0] - p[0], s[1] - p[1]);
    if (d <= best) (best = d), (fn = h);
  }
  if (fn === "move" || fn === "rotate") {
    const t = unmapA(a, p);
    if (!t) return fn;
    // (the reach measured in the box's own px, as the original measures it)
    if (t[0] >= b.x0 && t[0] <= b.x1) {
      if (Math.abs(t[1] - b.y0) <= r) fn = "topShear";
      if (Math.abs(t[1] - b.y1) <= r) fn = "bottomShear";
    }
    if (t[1] >= b.y0 && t[1] <= b.y1) {
      if (Math.abs(t[0] - b.x0) <= r) fn = "leftShear";
      if (Math.abs(t[0] - b.x1) <= r) fn = "rightShear";
    }
  }
  return fn;
}

/** The shortest turn from one angle to another, signed. */
function shortest(from: number, to: number): number {
  let d = (to - from) % (2 * Math.PI);
  if (d > Math.PI) d -= 2 * Math.PI;
  if (d < -Math.PI) d += 2 * Math.PI;
  return d;
}

/** Solve a small linear system (Gaussian elimination with pivoting); null when it has no single answer. */
function solve(A: number[][], B: number[]): number[] | null {
  const n = B.length, M = A.map((r, i) => [...r, B[i]!]);
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(M[r]![c]!) > Math.abs(M[p]![c]!)) p = r;
    if (Math.abs(M[p]![c]!) < 1e-12) return null;
    [M[c], M[p]] = [M[p]!, M[c]!];
    for (let r = 0; r < n; r++) {
      if (r === c) continue;
      const k = M[r]![c]! / M[c]![c]!;
      for (let j = c; j <= n; j++) M[r]![j]! -= k * M[c]![j]!;
    }
  }
  return M.map((r, i) => r[n]! / r[i]!);
}
/** The scales and centre that put a fixed point and a moving point where they are wanted (the original's affine solution). */
function scale2D(a: FreeArgs, fixedSrc: Pt, fixedDst: Pt, movingSrc: Pt, movingDst: Pt): { sx: number; sy: number; tc: [number, number] } | null {
  // with the shear and turn as they are: dst = R·Sh·(sx px, sy py) + tc, p = src - oc
  const [r0, r1, r2, r3] = linear({ sx: 1, sy: 1, shx: a.shx, shy: a.shy, az: a.az });
  // (linear() with unit scale gives the turn and shear: its columns, times sx and sy, carry a point's x and y)
  const rows: number[][] = [], rhs: number[] = [];
  for (const [src, dst] of [[fixedSrc, fixedDst], [movingSrc, movingDst]] as const) {
    const px = src[0] - a.oc[0], py = src[1] - a.oc[1];
    rows.push([r0 * px, r2 * py, 1, 0], [r1 * px, r3 * py, 0, 1]);
    rhs.push(dst[0], dst[1]);
  }
  const x = solve(rows, rhs);
  return x ? { sx: x[0]!, sy: x[1]!, tc: [x[2]!, x[3]!] } : null;
}
/** One scale only (the other kept): least squares over both points. */
function scale1D(a: FreeArgs, axis: "x" | "y", fixedSrc: Pt, fixedDst: Pt, movingSrc: Pt, movingDst: Pt): { s: number; tc: [number, number] } | null {
  const [r0, r1, r2, r3] = linear({ sx: 1, sy: 1, shx: a.shx, shy: a.shy, az: a.az });
  const rows: number[][] = [], rhs: number[] = [];
  for (const [src, dst] of [[fixedSrc, fixedDst], [movingSrc, movingDst]] as const) {
    const px = src[0] - a.oc[0], py = src[1] - a.oc[1];
    if (axis === "x") rows.push([r0 * px, 1, 0], [r1 * px, 0, 1]), rhs.push(dst[0] - r2 * a.sy * py, dst[1] - r3 * a.sy * py);
    else rows.push([r2 * py, 1, 0], [r3 * py, 0, 1]), rhs.push(dst[0] - r0 * a.sx * px, dst[1] - r1 * a.sx * px);
  }
  // (normal equations: AᵀA x = Aᵀb)
  const At = [0, 1, 2].map((i) => rows.map((r) => r[i]!));
  const AtA = At.map((ri) => [0, 1, 2].map((j) => ri.reduce((s, v, k) => s + v * rows[k]![j]!, 0)));
  const Atb = At.map((ri) => ri.reduce((s, v, k) => s + v * rhs[k]!, 0));
  const x = solve(AtA, Atb);
  return x ? { s: x[0]!, tc: [x[1]!, x[2]!] } : null;
}

/**
 * The scales (those named) and centre that put a fixed point and a moving point where they are wanted, for a box turned about X or Y:
 * least squares by Gauss-Newton steps, as the original's numeric solution.
 */
function scaleTurned(a: FreeArgs, which: ReadonlyArray<"sx" | "sy">, fixedSrc: Pt, fixedDst: Pt, movingSrc: Pt, movingDst: Pt): FreeArgs | null {
  const of = (x: number[]): FreeArgs => {
    const o: FreeArgs = { ...a, tc: [x[which.length]!, x[which.length + 1]!] };
    which.forEach((k, i) => (o[k] = x[i]!));
    return o;
  };
  const res = (x: number[]): number[] => {
    const f = mapA(of(x), fixedSrc), m = mapA(of(x), movingSrc);
    return [f[0] - fixedDst[0], f[1] - fixedDst[1], m[0] - movingDst[0], m[1] - movingDst[1]];
  };
  let x = [...which.map((k) => a[k]), a.tc[0], a.tc[1]];
  for (let it = 0; it < 30; it++) {
    const r = res(x), J = x.map((_, j) => {
      const e = 1e-6 * Math.max(1, Math.abs(x[j]!)), y = [...x];
      y[j]! += e;
      return res(y).map((v, i) => (v - r[i]!) / e);
    });
    const JtJ = x.map((_, i) => x.map((_, j) => J[i]!.reduce((s, v, k) => s + v * J[j]![k]!, 0))), Jtr = x.map((_, i) => J[i]!.reduce((s, v, k) => s + v * r[k]!, 0));
    const step = solve(JtJ, Jtr);
    if (!step) return null;
    x = x.map((v, i) => v - step[i]!);
    if (step.every((v) => Math.abs(v) < 1e-9)) break;
  }
  return x.every(Number.isFinite) ? of(x) : null;
}
const normAngle = (v: number): number => ((v % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);

export interface Keys {
  shift: boolean;
  alt: boolean;
  /** Degrees a turn steps by while Shift is held: canvast's one rule for every selection box (15°), from the host. */
  turnStep?: number | null;
}
export interface DragOptions {
  /** Scale and the like turn about the pivot (Alt turns it the other way while held). */
  aroundPivot: boolean;
  keepAspect: boolean;
}

/** The args after a drag of `fn` from `from` to `to` (painting px), starting from the args at the press. */
export function drag(fn: Handle, click: FreeArgs, b: Bounds, from: Pt, to: Pt, keys: Keys, o: DragOptions): FreeArgs {
  const m = matrixOf(click), anchor = pivotAt(click), at = (q: Pt): [number, number] => mapA(click, q);
  switch (fn) {
    case "perspective": {
      // (Ctrl and a drag: up and down turns about X, across about Y, the pivot kept where it is, as the original's)
      const dx = to[0] - from[0], dy = to[1] - from[1], hh = (b.y1 - b.y0) / 2 || 1, hw = (b.x1 - b.x0) / 2 || 1;
      const ax = normAngle((click.ax ?? 0) - (dy * Math.PI) / hh / 2 / Math.abs(click.sy || 1));
      const sign = Math.abs(ax - Math.PI) < Math.PI / 2 ? -1 : 1;
      const ay = normAngle((click.ay ?? 0) + (sign * dx * Math.PI) / hw / 2 / Math.abs(click.sx || 1));
      return keeping(click, anchor, (x) => ({ ...x, ax, ay }));
    }
    case "move": {
      let dx = to[0] - from[0], dy = to[1] - from[1];
      if (keys.shift) {
        // (Shift: along the box's own x or y only)
        const [m0, m1, m2, m3] = linear({ ...click, sx: 1, sy: 1 }), det = m0 * m3 - m1 * m2;
        if (Math.abs(det) > 1e-12) {
          let ox = (m3 * dx - m2 * dy) / det, oy = (-m1 * dx + m0 * dy) / det;
          if (Math.abs(ox) >= Math.abs(oy)) oy = 0;
          else ox = 0;
          dx = m0 * ox + m2 * oy;
          dy = m1 * ox + m3 * oy;
        }
      }
      return { ...click, tc: [click.tc[0] + dx, click.tc[1] + dy] };
    }
    case "rotate": {
      const c0 = unmapA(click, from), c1 = unmapA(click, to);
      if (!c0 || !c1) return click;
      const a1 = Math.atan2(c0[1] - anchor[1], c0[0] - anchor[0]), a2 = Math.atan2(c1[1] - anchor[1], c1[0] - anchor[0]);
      const det = click.sx * click.sy;
      const theta = (det < 0 ? -1 : 1) * (a2 - a1);
      return keeping(click, anchor, (x) => {
        if (keys.shift) {
          // (whole steps of its own angle, as everything turned in canvast)
          const step = ((keys.turnStep ?? 15) * Math.PI) / 180;
          return { ...x, az: Math.round((click.az + theta) / step) * step };
        }
        const clockwise = (theta <= Math.PI && theta >= 0) || theta < -Math.PI;
        const d = Math.abs(shortest(x.az, x.az + theta));
        return { ...x, az: x.az + (clockwise ? d : -d) };
      });
    }
    case "top":
    case "bottom":
    case "left":
    case "right": {
      const vertical = fn === "top" || fn === "bottom";
      const pts: Record<string, Pt> = { top: handlePoint(b, 0.5, 0), bottom: handlePoint(b, 0.5, 1), left: handlePoint(b, 0, 0.5), right: handlePoint(b, 1, 0.5) };
      const opposite = { top: "bottom", bottom: "top", left: "right", right: "left" } as const;
      let fixed = pts[opposite[fn]]!;
      const moving = pts[fn]!;
      let fixedView = at(fixed);
      const movingView = at(moving);
      const len = Math.hypot(movingView[0] - fixedView[0], movingView[1] - fixedView[1]) || 1;
      const nx = (movingView[0] - fixedView[0]) / len, ny = (movingView[1] - fixedView[1]) / len;
      const proj = (to[0] - fixedView[0]) * nx + (to[1] - fixedView[1]) * ny;
      const target: Pt = [fixedView[0] + nx * proj, fixedView[1] + ny * proj];
      if (o.aroundPivot !== keys.alt && !(vertical ? Math.abs(anchor[1] - moving[1]) < 1e-9 : Math.abs(anchor[0] - moving[0]) < 1e-9)) {
        fixed = anchor;
        fixedView = at(fixed);
      }
      if (!flat(click)) {
        const k = vertical ? "sy" : "sx", r = scaleTurned(click, [k], fixed, fixedView, moving, target);
        if (!r) return click;
        if (keys.shift || o.keepAspect) return vertical ? { ...r, sx: (click.sx / click.sy) * r.sy } : { ...r, sy: (click.sy / click.sx) * r.sx };
        return r;
      }
      const r = scale1D(click, vertical ? "y" : "x", fixed, fixedView, moving, target);
      if (!r) return click;
      const out = { ...click, tc: r.tc };
      if (vertical) {
        out.sy = r.s;
        if (keys.shift || o.keepAspect) out.sx = (click.sx / click.sy) * r.s;
      } else {
        out.sx = r.s;
        if (keys.shift || o.keepAspect) out.sy = (click.sy / click.sx) * r.s;
      }
      return out;
    }
    case "topRight":
    case "bottomRight":
    case "topLeft":
    case "bottomLeft": {
      const pair = { topRight: [[0, 1], [1, 0]], bottomRight: [[0, 0], [1, 1]], topLeft: [[1, 1], [0, 0]], bottomLeft: [[1, 0], [0, 1]] }[fn];
      let fixed: Pt = handlePoint(b, pair[0]![0]!, pair[0]![1]!);
      const moving: Pt = handlePoint(b, pair[1]![0]!, pair[1]![1]!);
      if (o.aroundPivot !== keys.alt && !(Math.abs(anchor[0] - moving[0]) < 1e-9 || Math.abs(anchor[1] - moving[1]) < 1e-9)) fixed = anchor;
      const fixedView = at(fixed);
      let movingView: Pt = to;
      if (keys.shift || o.keepAspect) {
        const ref = at(moving), rx = ref[0] - fixedView[0], ry = ref[1] - fixedView[1], vx = to[0] - fixedView[0], vy = to[1] - fixedView[1];
        const k = (rx * vx + ry * vy) / (rx * rx + ry * ry || 1);
        movingView = [fixedView[0] + rx * k, fixedView[1] + ry * k];
      }
      if (!flat(click)) return scaleTurned(click, ["sx", "sy"], fixed, fixedView, moving, movingView) ?? click;
      const r = scale2D(click, fixed, fixedView, moving, movingView);
      return r ? { ...click, sx: r.sx, sy: r.sy, tc: r.tc } : click;
    }
    case "pivot": {
      let pt = unmapA(click, to);
      if (!pt) return click;
      if (keys.alt) pt = [Math.max(b.x0, Math.min(b.x1, pt[0])), Math.max(b.y0, Math.min(b.y1, pt[1]))];
      let off: [number, number] = [pt[0] - click.oc[0], pt[1] - click.oc[1]];
      if (keys.shift) off = Math.abs(off[0]) > Math.abs(off[1]) ? [off[0], 0] : [0, off[1]];
      return { ...click, pivot: off };
    }
    case "topShear":
    case "bottomShear": {
      const [m0, m1, m2, m3] = linear({ ...click, sx: 1, sy: 1, shx: 0, shy: 0 });
      // (the drag in the box's own axes: back through the turn and scale's shear-free part, as the original's S·P)
      const ddx = to[0] - from[0], ddy = to[1] - from[1], det = m0 * m3 - m1 * m2;
      if (Math.abs(det) < 1e-12) return click;
      const lx = flat(click) ? (m3 * ddx - m2 * ddy) / det : (applyP(invertP(turnOf(click)) ?? P_IDENTITY, [ddx, ddy]) ?? [0, 0])[0];
      const sign = fn === "bottomShear" ? 1 : -1, half = (b.y1 - b.y0) / 2 || 1;
      let dx = sign * click.shx * click.sy * half;
      dx += lx;
      return keeping(click, anchor, (x) => ({ ...x, shx: (sign * dx) / x.sy / half }));
    }
    case "leftShear":
    case "rightShear": {
      const [m0, m1, m2, m3] = linear({ ...click, sx: 1, sy: 1, shx: 0, shy: 0 });
      const ddx = to[0] - from[0], ddy = to[1] - from[1], det = m0 * m3 - m1 * m2;
      if (Math.abs(det) < 1e-12) return click;
      const ly = flat(click) ? (-m1 * ddx + m0 * ddy) / det : (applyP(invertP(turnOf(click)) ?? P_IDENTITY, [ddx, ddy]) ?? [0, 0])[1];
      const sign = fn === "rightShear" ? 1 : -1, half = (b.x1 - b.x0) / 2 || 1;
      let dy = sign * click.shy * click.sx * half;
      dy += ly;
      return keeping(click, anchor, (x) => ({ ...x, shy: (sign * dy) / click.sx / half }));
    }
  }
}

/** Flip or turn a quarter, about the pivot when transforming around it (the original's buttons). */
export function flip(a: FreeArgs, axis: "x" | "y", aroundPivot: boolean): FreeArgs {
  const change = (x: FreeArgs): FreeArgs => (axis === "x" ? { ...x, sx: -x.sx } : { ...x, sy: -x.sy });
  return aroundPivot ? keeping(a, pivotAt(a), change) : change(a);
}
export function quarterTurn(a: FreeArgs, clockwise: boolean, aroundPivot: boolean): FreeArgs {
  const norm = (v: number): number => ((v % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);
  const change = (x: FreeArgs): FreeArgs => ({ ...x, az: norm(x.az + (clockwise ? 1 : -1) * (Math.PI / 2)) });
  return aroundPivot ? keeping(a, pivotAt(a), change) : change(a);
}
/** The pivot on one of the nine points of the box (the original's grid: 0 right, then anticlockwise; 8 the centre). */
export const PIVOT_DIRS: ReadonlyArray<Pt> = [[1, 0], [1, -1], [0, -1], [-1, -1], [-1, 0], [-1, 1], [0, 1], [1, 1], [0, 0]];
export function pivotTo(a: FreeArgs, b: Bounds, index: number): FreeArgs {
  const d = PIVOT_DIRS[index];
  return d ? { ...a, pivot: [(d[0] * (b.x1 - b.x0)) / 2, (d[1] * (b.y1 - b.y0)) / 2] } : a;
}
/** The pivot's place on the screen's painting px (what the original's Position fields show and set). */
export const positionOf = (a: FreeArgs): [number, number] => mapA(a, pivotAt(a));
export function positionTo(a: FreeArgs, x: number, y: number): FreeArgs {
  const [px, py] = positionOf(a);
  return { ...a, tc: [a.tc[0] + x - px, a.tc[1] + y - py] };
}

// ---- the perspective transform, as the original's Perspective mode: four corners, the middles of the sides and the two vanishing points
// dragged; a projective matrix (x' = (a x + b y + c) / (g x + h y + i), row by row), applied after the free transform's

export type Projective = readonly [number, number, number, number, number, number, number, number, number];
export const P_IDENTITY: Projective = [1, 0, 0, 0, 1, 0, 0, 0, 1];
export const fromAffine = (m: Matrix): Projective => [m[0], m[2], m[4], m[1], m[3], m[5], 0, 0, 1];
export const isAffine = (h: Projective): boolean => Math.abs(h[6]) < 1e-12 && Math.abs(h[7]) < 1e-12;
export const toAffine = (h: Projective): Matrix => [h[0] / h[8], h[3] / h[8], h[1] / h[8], h[4] / h[8], h[2] / h[8], h[5] / h[8]];
export const isPIdentity = (h: Projective): boolean => h.every((v, i) => Math.abs(v - P_IDENTITY[i]!) < 1e-9);
export function mulP(a: Projective, b: Projective): Projective {
  const o: number[] = [];
  for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) o.push(a[r * 3]! * b[c]! + a[r * 3 + 1]! * b[3 + c]! + a[r * 3 + 2]! * b[6 + c]!);
  return o as unknown as Projective;
}
export function invertP(h: Projective): Projective | null {
  const [a, b, c, d, e, f, g, k, i] = h;
  const A = e * i - f * k, B = -(d * i - f * g), C = d * k - e * g, det = a * A + b * B + c * C;
  if (!Number.isFinite(det) || Math.abs(det) < 1e-12) return null;
  return [A / det, -(b * i - c * k) / det, (b * f - c * e) / det, B / det, (a * i - c * g) / det, -(a * f - c * d) / det, C / det, -(a * k - b * g) / det, (a * e - b * d) / det];
}
/** A point through the matrix; null where it goes to infinity (or behind). */
export function applyP(h: Projective, p: Pt): [number, number] | null {
  const w = h[6] * p[0] + h[7] * p[1] + h[8];
  if (Math.abs(w) < 1e-12) return null;
  return [(h[0] * p[0] + h[1] * p[1] + h[2]) / w, (h[3] * p[0] + h[4] * p[1] + h[5]) / w];
}
/** The original's transition matrix of four points (top left, top right, bottom left, bottom right): the square's corners onto them. */
function transition(q: readonly Pt[]): Projective | null {
  const [tl, tr, bl, br] = q as [Pt, Pt, Pt, Pt];
  const A: Projective = [tl[0], tr[0], bl[0], tl[1], tr[1], bl[1], 1, 1, 1], inv = invertP(A);
  if (!inv) return null;
  const k = [0, 1, 2].map((r) => inv[r * 3]! * br[0] + inv[r * 3 + 1]! * br[1] + inv[r * 3 + 2]!);
  return [tl[0] * k[0]!, tr[0] * k[1]!, bl[0] * k[2]!, tl[1] * k[0]!, tr[1] * k[1]!, bl[1] * k[2]!, k[0]!, k[1]!, k[2]!];
}
/** The projective matrix taking four points onto four others (both top left, top right, bottom left, bottom right). */
export function quadMap(src: readonly Pt[], dst: readonly Pt[]): Projective | null {
  const a = transition(src), b = transition(dst), ai = a && invertP(a);
  return ai && b ? mulP(b, ai) : null;
}
/** Whether a polygon is truly convex (every turn the same way, none straight), as the original refuses a drag that would fold it. */
export function trulyConvex(poly: readonly Pt[]): boolean {
  let sign = 0;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i]!, b = poly[(i + 1) % poly.length]!, c = poly[(i + 2) % poly.length]!;
    const cr = (b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]);
    if (Math.abs(cr) < 1e-9) return false;
    if (sign && Math.sign(cr) !== sign) return false;
    sign = Math.sign(cr);
  }
  return true;
}
/** The perspective's eight handles in the original's order: the corners (TL, TR, BL, BR), then the middles (top, bottom, left, right). */
export const perspSrc = (b: Bounds): Pt[] => {
  const mx = (b.x0 + b.x1) / 2, my = (b.y0 + b.y1) / 2;
  return [[b.x0, b.y0], [b.x1, b.y0], [b.x0, b.y1], [b.x1, b.y1], [mx, b.y0], [mx, b.y1], [b.x0, my], [b.x1, my]];
};
/** Where the box's X and Y directions meet (the vanishing points), null when a direction stays parallel. */
export function vanishing(h: Projective): { x: [number, number] | null; y: [number, number] | null } {
  const at = (u: number, v: number): [number, number] | null => (Math.abs(h[6] * u + h[7] * v) < 1e-12 ? null : [(h[0] * u + h[1] * v) / (h[6] * u + h[7] * v), (h[3] * u + h[4] * v) / (h[6] * u + h[7] * v)]);
  return { x: at(1, 0), y: at(0, 1) };
}
/** Where two lines (through a, b and through c, d, both unbounded) cross; null when parallel. */
function cross(a: Pt, b: Pt, c: Pt, d: Pt): [number, number] | null {
  const den = (a[0] - b[0]) * (c[1] - d[1]) - (a[1] - b[1]) * (c[0] - d[0]);
  if (Math.abs(den) < 1e-12) return null;
  const t = ((a[0] - c[0]) * (c[1] - d[1]) - (a[1] - c[1]) * (c[0] - d[0])) / den;
  return [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])];
}
export type PerspHandle = { kind: "move" } | { kind: "handle"; i: number } | { kind: "vanish"; axis: "x" | "y" };
/**
 * One drag of the Perspective mode, as the original's: a corner goes where the pointer is, a side's middle moves its two corners, a
 * vanishing point moves the far side's corners along their lines; refused (the matrix as it was) when the box would fold.
 */
export function perspDrag(fn: PerspHandle, click: Projective, b: Bounds, from: Pt, to: Pt): Projective {
  if (fn.kind === "move") return mulP([1, 0, to[0] - from[0], 0, 1, to[1] - from[1], 0, 0, 1], click);
  const src = perspSrc(b);
  if (fn.kind === "handle") {
    const dst = src.map((p) => applyP(click, p));
    if (dst.some((p) => !p)) return click;
    const d = dst as [number, number][];
    if (fn.i < 4) d[fn.i] = [to[0], to[1]];
    else {
      // (a middle: the pointer's move from where the middle is, given to its side's two corners)
      const at = d[fn.i]!, dx = to[0] - at[0], dy = to[1] - at[1], pair = [[0, 1], [2, 3], [0, 2], [1, 3]][fn.i - 4]!;
      for (const j of pair) d[j] = [d[j]![0] + dx, d[j]![1] + dy];
    }
    if (!trulyConvex([d[0]!, d[1]!, d[3]!, d[2]!])) return click;
    return quadMap(src.slice(0, 4), d.slice(0, 4)) ?? click;
  }
  const [tl, tr, bl, br] = src as [Pt, Pt, Pt, Pt], m = (p: Pt): [number, number] => applyP(click, p) ?? [0, 0];
  const tlD = m(tl), trD = m(tr), blD = m(bl), brD = m(br), v = vanishing(click);
  // (the other direction's vanishing point; at infinity it is the origin, as the original's affine vector of a zero weight)
  const vD = (fn.axis === "x" ? v.x : v.y) ?? [0, 0], otherD = (fn.axis === "x" ? v.y : v.x) ?? [0, 0];
  const d2 = (p: Pt, q: Pt): number => (p[0] - q[0]) ** 2 + (p[1] - q[1]) ** 2;
  let s: Pt[], d: Pt[];
  if (fn.axis === "x") [s, d] = d2(vD, tlD) > d2(vD, trD) ? [[tl, bl, tr, br], [tlD, blD, trD, brD]] : [[tr, br, tl, bl], [trD, brD, tlD, blD]];
  else [s, d] = d2(vD, tlD) > d2(vD, blD) ? [[tl, tr, bl, br], [tlD, trD, blD, brD]] : [[bl, br, tl, tr], [blD, brD, tlD, trD]];
  const near1 = cross(d[0]!, to, otherD, d[2]!) ?? d[2]!, near2 = cross(d[1]!, to, otherD, d[2]!) ?? d[3]!;
  return quadMap(s, [d[0]!, d[1]!, near1, near2]) ?? click;
}

/**
 * A picture drawn through a projective matrix over a canvas (each pixel read back through the inverse, mixed from the four round it by
 * their opacity): the canvas's own drawing cannot bend a picture so.
 */
/** `pixels`: `from`'s pixels, read already (a transform dragged reads them once). */
export function drawProjective(x: CanvasRenderingContext2D, from: HTMLCanvasElement, h: Projective, pixels?: Uint8ClampedArray): void {
  const inv = invertP(h), W = x.canvas.width, H = x.canvas.height, sw = from.width, sh = from.height;
  if (!inv) return;
  // (only the box the picture lands in; a corner going to infinity: the whole canvas)
  const box: Pt[] = [[0, 0], [sw, 0], [0, sh], [sw, sh]], ends = box.map((q) => applyP(h, q)), w0 = h[8];
  const corners = box.map(([u, v]) => h[6] * u + h[7] * v + h[8]);
  const whole = ends.some((q) => !q) || corners.some((w) => Math.sign(w) !== Math.sign(w0));
  const xs = whole ? [0, W] : ends.map((q) => q![0]), ys = whole ? [0, H] : ends.map((q) => q![1]);
  const x0 = Math.max(0, Math.floor(Math.min(...xs))), y0 = Math.max(0, Math.floor(Math.min(...ys))), x1 = Math.min(W, Math.ceil(Math.max(...xs))), y1 = Math.min(H, Math.ceil(Math.max(...ys)));
  if (x1 <= x0 || y1 <= y0) return;
  const src = pixels ?? from.getContext("2d")!.getImageData(0, 0, sw, sh).data, bw = x1 - x0, out = new ImageData(bw, y1 - y0), o = out.data;
  for (let y = y0; y < y1; y++)
    for (let xx = x0; xx < x1; xx++) {
      const px = xx + 0.5, py = y + 0.5, w = inv[6] * px + inv[7] * py + inv[8];
      if (Math.abs(w) < 1e-12) continue;
      const su = (inv[0] * px + inv[1] * py + inv[2]) / w, sv = (inv[3] * px + inv[4] * py + inv[5]) / w;
      // (a point that comes from behind the horizon is not the picture's)
      if (Math.sign(h[6] * su + h[7] * sv + h[8]) !== Math.sign(w0)) continue;
      const u = su - 0.5, v = sv - 0.5;
      if (u <= -1 || v <= -1 || u >= sw || v >= sh) continue;
      const iu = Math.floor(u), iv = Math.floor(v), fu = u - iu, fv = v - iv;
      let r = 0, g = 0, b = 0, a = 0;
      // (the four pixels round, in turn: the top left, the top right, the bottom left, the bottom right)
      for (let n = 0; n < 4; n++) {
        const sx = iu + (n & 1), sy = iv + (n >> 1), wt = (n & 1 ? fu : 1 - fu) * (n >> 1 ? fv : 1 - fv);
        if (sx < 0 || sy < 0 || sx >= sw || sy >= sh || !wt) continue;
        const k = (sy * sw + sx) * 4, al = src[k + 3]! * wt;
        r += src[k]! * al;
        g += src[k + 1]! * al;
        b += src[k + 2]! * al;
        a += al;
      }
      if (a <= 0) continue;
      const k = ((y - y0) * bw + (xx - x0)) * 4;
      o[k] = r / a;
      o[k + 1] = g / a;
      o[k + 2] = b / a;
      o[k + 3] = a;
    }
  const sheet = document.createElement("canvas");
  sheet.width = bw;
  sheet.height = y1 - y0;
  sheet.getContext("2d")!.putImageData(out, 0, 0);
  x.drawImage(sheet, x0, y0);
}

/** A transform mask's move, as the engine keeps it (`LayerMeta["transform"]`). */
export interface MaskMove { dx: number; dy: number; sx: number; sy: number; angle: number; shx?: number; shy?: number; ax?: number; ay?: number; cam?: number; br?: number; oc?: readonly [number, number]; persp?: readonly number[] }
/** Whether a transform mask needs the whole free transform (more than a move, scale and turn about the painting's centre). */
export const isFullMove = (t: MaskMove): boolean => !!(t.shx || t.shy || t.ax || t.ay || t.br || t.oc || (t.persp && t.persp.length === 9));
/**
 * A transform mask's whole matrix in the painting's pixels, as the original's free transform makes it: from its centre before, its box's
 * turn, scale, shear, then its turns as the camera sees them (or its four-point perspective), then to where its centre goes.
 */
export function moveMatrix(t: MaskMove, w: number, h: number): Projective {
  const oc: Pt = t.oc ?? [w / 2, h / 2], tc: Pt = [w / 2 + t.dx, h / 2 + t.dy];
  const [p0, p1, p2, p3] = linear({ sx: t.sx, sy: t.sy, shx: t.shx ?? 0, shy: t.shy ?? 0, az: 0 }), br = -(t.br ?? 0), c = Math.cos(br), s = Math.sin(br);
  const inner: Projective = [p0 * c + p2 * s, -p0 * s + p2 * c, 0, p1 * c + p3 * s, -p1 * s + p3 * c, 0, 0, 0, 1];
  const turn: Projective = t.persp && t.persp.length === 9 ? (t.persp as unknown as Projective) : turnOf({ oc, tc, sx: 1, sy: 1, shx: 0, shy: 0, az: (t.angle * Math.PI) / 180, pivot: [0, 0], ax: t.ax ?? 0, ay: t.ay ?? 0, cam: t.cam ?? 1024 });
  return mulP([1, 0, tc[0], 0, 1, tc[1], 0, 0, 1], mulP(turn, mulP(inner, [1, 0, -oc[0], 0, 1, -oc[1], 0, 0, 1])));
}
