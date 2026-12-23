/**
 * A picture bent by a point function, as the original's grid tools draw its Warp, Cage, Liquify and Mesh transforms: the function maps
 * every `step`-th pixel of the box (and its last row and column); each cell's four mapped corners make a quad, and each pixel inside a
 * quad is read back where it came from (the cell's bilinear map turned round) and mixed from the four pixels round that place by their
 * opacity. One module for every mode that bends a picture.
 */

export type Pt = readonly [number, number];

/** The grid's places along one side, as the original's: the start, then each multiple of the step, and the end. */
export function gridCoords(start: number, end: number, step: number): number[] {
  const out: number[] = [];
  for (let c = start; c <= end; ) {
    out.push(c);
    c += step;
    if (c > end && c <= end + step - 1) c = end;
    else c -= ((c % step) + step) % step;
  }
  return out;
}

/** The original's backward four-point interpolator: a point of the destination quad (A, B, D, C) back to its cell (a rectangle). */
function backward(src: readonly Pt[], dst: readonly Pt[]): ((x: number, y: number) => [number, number]) | null {
  const ax = dst[1]![0] - dst[0]![0], ay = dst[1]![1] - dst[0]![1]; // AB
  const bx = dst[2]![0] - dst[1]![0], by = dst[2]![1] - dst[1]![1]; // BD
  const cx = dst[3]![0] - dst[0]![0], cy = dst[3]![1] - dst[0]![1]; // AC
  const dx = bx - cx, dy = by - cy;
  const qA = cx * dy - cy * dx, qBc = cx * ay - cy * ax, qDdiv = 1 / (2 * qA);
  const sx = src[0]![0], sy = src[0]![1], xCo = src[1]![0] - src[0]![0], yCo = src[3]![1] - src[0]![1];
  // (too thin to read back: the original leaves such a cell out)
  const tol = 0.01;
  if (Math.abs(qBc) + Math.abs(bx * (cy - by + ay) - by * (cx - bx + ax)) <= 2 * tol) return null;
  const good = (v: number): boolean => v >= 0 && v <= 1, eps = 1e-6, cen: [number, number] = [sx + 0.5 * xCo, sy + 0.5 * yCo];
  const res = (nu: number, mu: number): [number, number] => [sx + mu * xCo, sy + nu * yCo];
  return (x0, y0) => {
    const px = x0 - dst[0]![0], py = y0 - dst[0]![1];
    const qB = qBc - px * dy + py * dx, qC = -px * ay + py * ax;
    let nu = 0, sqD = 0, only = false;
    if (Math.abs(qA) < eps) (nu = -qC / qB), (only = true);
    else {
      const D = qB * qB - 4 * qA * qC;
      if (D > 0) (sqD = Math.sqrt(D)), (nu = (-qB - sqD) * qDdiv);
      else (nu = 0), (only = true);
    }
    const xd = (n: number): number => ax + n * dx, yd = (n: number): number => ay + n * dy;
    const xm = (n: number, d: number): number => (px - n * cx) / d, ym = (n: number, d: number): number => (py - n * cy) / d;
    const nu1 = nu, xd1 = xd(nu1), xm1 = xm(nu1, xd1);
    if (good(nu1) && good(xm1)) return res(nu1, xm1);
    const yd1 = yd(nu1), ym1 = ym(nu1, yd1);
    if (good(nu1) && good(ym1)) return res(nu1, ym1);
    let nu2 = nu1, xd2 = xd1, xm2 = xm1, yd2 = yd1, ym2 = ym1;
    if (!only) {
      nu2 = (-qB + sqD) * qDdiv;
      xd2 = xd(nu2);
      xm2 = xm(nu2, xd2);
      if (good(nu2) && good(xm2)) return res(nu2, xm2);
      yd2 = yd(nu2);
      ym2 = xm(nu2, yd2); // (the original reads this one by x too)
      if (good(nu2) && good(ym2)) return res(nu2, ym2);
    }
    const dens = [xd1, yd1, xd2, yd2], mus = [xm1, ym1, xm2, ym2], nus = [nu1, nu1, nu2, nu2];
    let best: [number, number] | null = null, bd = 0;
    for (let i = 0; i < (only ? 2 : 4); i++) {
      if (Math.abs(dens[i]!) < eps) continue;
      const r = res(nus[i]!, mus[i]!), d = (cen[0] - r[0]) ** 2 + (cen[1] - r[1]) ** 2;
      if (!best || d < bd) (bd = d), (best = r);
    }
    return best ?? cen;
  };
}

/** Whether a point is inside a polygon (even-odd). */
function inside(poly: readonly Pt[], x: number, y: number): boolean {
  let on = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i]!, b = poly[j]!;
    if (a[1] > y !== b[1] > y && x < ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]) + a[0]) on = !on;
  }
  return on;
}

/**
 * Bend `src` (RGBA, `w` by `h`) through `fn` into `out` (RGBA, the same size, written where the bent picture lands): the box's pixels
 * (x0..x1, y0..y1 inclusive) are what is bent. A place outside the picture reads as clear.
 */
export function gridWarp(src: Uint8ClampedArray, w: number, h: number, box: { x0: number; y0: number; x1: number; y1: number }, fn: (x: number, y: number) => Pt, step: number, out: Uint8ClampedArray): void {
  const cols = gridCoords(box.x0, box.x1, step), rows = gridCoords(box.y0, box.y1, step);
  let prev: Pt[] = [];
  const read = (u: number, v: number, o: number): void => {
    const iu = Math.floor(u), iv = Math.floor(v), fu = u - iu, fv = v - iv;
    let r = 0, g = 0, b = 0, a = 0;
    for (let k = 0; k < 4; k++) {
      const xx = iu + (k & 1), yy = iv + (k >> 1), wt = (k & 1 ? fu : 1 - fu) * (k >> 1 ? fv : 1 - fv);
      if (!wt || xx < 0 || yy < 0 || xx >= w || yy >= h) continue;
      const i = (yy * w + xx) * 4, al = src[i + 3]! * wt;
      r += src[i]! * al;
      g += src[i + 1]! * al;
      b += src[i + 2]! * al;
      a += al;
    }
    if (a <= 0) return void (out[o] = out[o + 1] = out[o + 2] = out[o + 3] = 0);
    out[o] = r / a;
    out[o + 1] = g / a;
    out[o + 2] = b / a;
    out[o + 3] = a;
  };
  rows.forEach((row, ri) => {
    const cur = cols.map((col) => fn(col, row));
    if (ri > 0)
      for (let ci = 1; ci < cols.length; ci++) {
        const pc = cols[ci - 1]!, c = cols[ci]!, pr = rows[ri - 1]!;
        const s: Pt[] = [[pc, pr], [c, pr], [c, row], [pc, row]], d: Pt[] = [prev[ci - 1]!, prev[ci]!, cur[ci]!, cur[ci - 1]!];
        const xs = d.map((p) => p[0]), ys = d.map((p) => p[1]);
        const bx0 = Math.max(0, Math.floor(Math.min(...xs))), by0 = Math.max(0, Math.floor(Math.min(...ys)));
        const bx1 = Math.min(w - 1, Math.ceil(Math.max(...xs))), by1 = Math.min(h - 1, Math.ceil(Math.max(...ys)));
        if (bx1 < bx0 || by1 < by0) continue;
        const same = s.every((p, i) => Math.abs(p[0] - d[i]![0]) < 1e-3 && Math.abs(p[1] - d[i]![1]) < 1e-3);
        const back = same ? null : backward(s, d);
        if (!same && !back) continue;
        for (let y = by0; y <= by1; y++)
          for (let x = bx0; x <= bx1; x++) {
            if (!inside(d, x, y)) continue;
            const o = (y * w + x) * 4;
            if (same) for (let k = 0; k < 4; k++) out[o + k] = src[o + k]!;
            else {
              const [u, v] = back!(x, y);
              read(u, v, o);
            }
          }
      }
    prev = cur;
  });
}

// ---- the Warp mode's maths, as the original's three kinds (moving least squares: each place follows its nearby points the most)

export type WarpType = "affine" | "similitude" | "rigid";
/** Where `v` goes when the points `p` move to `q`, with the anchors' pull falling off by `alpha` (Anchor Strength). */
export function warpPoint(type: WarpType, v: Pt, p: readonly Pt[], q: readonly Pt[], alpha: number): Pt {
  const n = p.length, wt: number[] = [];
  // (no point: nothing moves; one point: the whole picture follows it, as the original's)
  if (!n) return v;
  if (n === 1) return [v[0] + q[0]![0] - p[0]![0], v[1] + q[0]![1] - p[0]![1]];
  let sw = 0, psx = 0, psy = 0, qsx = 0, qsy = 0;
  for (let i = 0; i < n; i++) {
    if (v[0] === p[i]![0] && v[1] === p[i]![1]) return q[i]!;
    const w = 1 / Math.pow((p[i]![0] - v[0]) ** 2 + (p[i]![1] - v[1]) ** 2, alpha);
    wt.push(w);
    psx += w * p[i]![0];
    psy += w * p[i]![1];
    qsx += w * q[i]![0];
    qsy += w * q[i]![1];
    sw += w;
  }
  psx /= sw;
  psy /= sw;
  qsx /= sw;
  qsy /= sw;
  const ph = p.map((pp) => [pp[0] - psx, pp[1] - psy] as const), qh = q.map((qq) => [qq[0] - qsx, qq[1] - qsy] as const);
  const tx = v[0] - psx, ty = v[1] - psy;
  if (type === "affine") {
    let a0 = 0, a3 = 0, a1 = 0;
    for (let i = 0; i < n; i++) {
      a0 += wt[i]! * ph[i]![0] ** 2;
      a3 += wt[i]! * ph[i]![1] ** 2;
      a1 += wt[i]! * ph[i]![0] * ph[i]![1];
    }
    const det = a0 * a3 - a1 * a1;
    if (det === 0) return v;
    const i0 = a3 / det, i1 = -a1 / det, i3 = a0 / det, ax = tx * i0 + ty * i1, ay = tx * i1 + ty * i3;
    let rx = qsx, ry = qsy;
    for (let j = 0; j < n; j++) {
      const aj = ax * ph[j]![0] + ay * ph[j]![1];
      rx += wt[j]! * aj * qh[j]![0];
      ry += wt[j]! * aj * qh[j]![1];
    }
    return [rx, ry];
  }
  let mu = 0, rx = 0, ry = 0;
  for (let i = 0; i < n; i++) {
    mu += wt[i]! * (ph[i]![0] ** 2 + ph[i]![1] ** 2);
    const qx = wt[i]! * qh[i]![0], qy = wt[i]! * qh[i]![1], px = ph[i]![0], py = ph[i]![1];
    rx += qx * px + qy * py;
    ry += qx * py - qy * px;
  }
  if (type === "similitude") (rx /= mu), (ry /= mu);
  else {
    // (rigid: only the turn, its length set to one; a zero vector stays zero, as the original's normalised vector)
    const len = Math.hypot(rx, ry);
    if (len > 0) (rx /= len), (ry /= len);
  }
  return [rx * tx + ry * ty + qsx, rx * ty - ry * tx + qsy];
}

/** The Warp mode's starting points: a grid of `perLine` by `perLine` over the box (one point: its middle). */
export function warpGrid(perLine: number, b: { x0: number; y0: number; x1: number; y1: number }): Pt[] {
  if (perLine <= 0) return [];
  if (perLine === 1) return [[(b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2]];
  const gx = (b.x1 - b.x0) / (perLine - 1), gy = (b.y1 - b.y0) / (perLine - 1), out: Pt[] = [];
  let y = b.y0;
  for (let i = 0; i < perLine; i++) {
    let x = b.x0;
    for (let j = 0; j < perLine; j++) {
      out.push([x, y]);
      x += gx;
    }
    y += gy;
  }
  return out;
}

// ---- the Warp mode's handles, as the original's: a point dragged (Ctrl: picked with others), inside the points' box all moved, outside turned
// (Ctrl: scaled); while points are being placed, a press adds one

export type WarpFn = { kind: "point" | "multi"; i: number } | { kind: "move" | "rotate" | "scale" | "add" };
export function warpFnAt(pts: readonly Pt[], editing: boolean, q: Pt, r: number, ctrl: boolean): WarpFn | null {
  let best = -1, bd = r * r;
  pts.forEach((p, i) => {
    const d = (p[0] - q[0]) ** 2 + (p[1] - q[1]) ** 2;
    if (d <= bd) (bd = d), (best = i);
  });
  if (best >= 0) return { kind: ctrl && !editing ? "multi" : "point", i: best };
  if (editing) return { kind: "add" };
  if (!pts.length) return null;
  const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
  const inBox = q[0] >= Math.min(...xs) && q[0] <= Math.max(...xs) && q[1] >= Math.min(...ys) && q[1] <= Math.max(...ys);
  return { kind: inBox ? "move" : ctrl ? "scale" : "rotate" };
}

/** The points a move, turn or scale takes: the picked ones when more than one is picked, else all; and the middle of their box. */
function picked(pts: readonly Pt[], sel: readonly number[], only: boolean): { ids: number[]; mid: Pt } {
  const ids = only || sel.length > 1 ? [...sel] : pts.map((_, i) => i);
  const xs = ids.map((i) => pts[i]![0]), ys = ids.map((i) => pts[i]![1]);
  return { ids, mid: [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2] };
}
/** The points after a drag step from `last` to `now`: moved, turned round or scaled from their middle (scale by the drag down, over the box's size). */
export function warpStep(kind: "move" | "rotate" | "scale", pts: readonly Pt[], sel: readonly number[], last: Pt, now: Pt, size: number): Pt[] {
  const { ids, mid } = picked(pts, sel, false), out = pts.slice();
  if (!ids.length) return out;
  let f: (p: Pt) => Pt;
  if (kind === "move") f = (p) => [p[0] + now[0] - last[0], p[1] + now[1] - last[1]];
  else if (kind === "rotate") {
    const a = Math.atan2(now[1] - mid[1], now[0] - mid[0]) - Math.atan2(last[1] - mid[1], last[0] - mid[0]), c = Math.cos(a), s = Math.sin(a);
    f = (p) => [mid[0] + (p[0] - mid[0]) * c - (p[1] - mid[1]) * s, mid[1] + (p[0] - mid[0]) * s + (p[1] - mid[1]) * c];
  } else {
    const k = 1 - (now[1] - last[1]) / (size || 1);
    f = (p) => [mid[0] + (p[0] - mid[0]) * k, mid[1] + (p[1] - mid[1]) * k];
  }
  for (const i of ids) out[i] = f(pts[i]!);
  return out;
}
/** The picked points (shown filled: red when more than one). */
export const warpPicked = (pts: readonly Pt[], sel: readonly number[]): number[] => picked(pts, sel, true).ids;
