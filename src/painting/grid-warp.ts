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
function backward(src: readonly Pt[], dst: readonly Pt[]): ((x: number, y: number, to: Float64Array) => void) | null {
  const ax = dst[1]![0] - dst[0]![0], ay = dst[1]![1] - dst[0]![1]; // AB
  const bx = dst[2]![0] - dst[1]![0], by = dst[2]![1] - dst[1]![1]; // BD
  const cx = dst[3]![0] - dst[0]![0], cy = dst[3]![1] - dst[0]![1]; // AC
  const dx = bx - cx, dy = by - cy;
  const qA = cx * dy - cy * dx, qBc = cx * ay - cy * ax, qDdiv = 1 / (2 * qA);
  const sx = src[0]![0], sy = src[0]![1], xCo = src[1]![0] - src[0]![0], yCo = src[3]![1] - src[0]![1];
  // (too thin to read back: the original leaves such a cell out)
  const tol = 0.01;
  if (Math.abs(qBc) + Math.abs(bx * (cy - by + ay) - by * (cx - bx + ax)) <= 2 * tol) return null;
  const good = (v: number): boolean => v >= 0 && v <= 1, eps = 1e-6, cen0 = sx + 0.5 * xCo, cen1 = sy + 0.5 * yCo;
  const ax0 = dst[0]![0], ay0 = dst[0]![1];
  return (x0, y0, to) => {
    const px = x0 - ax0, py = y0 - ay0;
    const qB = qBc - px * dy + py * dx, qC = -px * ay + py * ax;
    let nu = 0, sqD = 0, only = false;
    if (Math.abs(qA) < eps) (nu = -qC / qB), (only = true);
    else {
      const D = qB * qB - 4 * qA * qC;
      if (D > 0) (sqD = Math.sqrt(D)), (nu = (-qB - sqD) * qDdiv);
      else (nu = 0), (only = true);
    }
    // (the place in the cell: mu along x, nu along y)
    const put = (n: number, mu: number): void => void ((to[0] = sx + mu * xCo), (to[1] = sy + n * yCo));
    const nu1 = nu, xd1 = ax + nu1 * dx, xm1 = (px - nu1 * cx) / xd1;
    if (good(nu1) && good(xm1)) return put(nu1, xm1);
    const yd1 = ay + nu1 * dy, ym1 = (py - nu1 * cy) / yd1;
    if (good(nu1) && good(ym1)) return put(nu1, ym1);
    let nu2 = nu1, xd2 = xd1, xm2 = xm1, yd2 = yd1, ym2 = ym1;
    if (!only) {
      nu2 = (-qB + sqD) * qDdiv;
      xd2 = ax + nu2 * dx;
      xm2 = (px - nu2 * cx) / xd2;
      if (good(nu2) && good(xm2)) return put(nu2, xm2);
      yd2 = ay + nu2 * dy;
      ym2 = (px - nu2 * cx) / yd2; // (the original reads this one by x too)
      if (good(nu2) && good(ym2)) return put(nu2, ym2);
    }
    // (none fits: the one nearest the cell's middle)
    let found = false, bd = 0, bu = cen0, bv = cen1;
    for (let i = 0; i < (only ? 2 : 4); i++) {
      const den = i === 0 ? xd1 : i === 1 ? yd1 : i === 2 ? xd2 : yd2;
      if (Math.abs(den) < eps) continue;
      const n = i < 2 ? nu1 : nu2, mu = i === 0 ? xm1 : i === 1 ? ym1 : i === 2 ? xm2 : ym2;
      const ru = sx + mu * xCo, rv = sy + n * yCo, d = (cen0 - ru) ** 2 + (cen1 - rv) ** 2;
      if (!found || d < bd) (found = true), (bd = d), (bu = ru), (bv = rv);
    }
    to[0] = bu;
    to[1] = bv;
  };
}

/** Whether a point is inside a polygon (even-odd). */
export function insidePoly(poly: readonly Pt[], x: number, y: number): boolean {
  let on = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i]!, b = poly[j]!;
    if (a[1] > y !== b[1] > y && x < ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]) + a[0]) on = !on;
  }
  return on;
}

/** `pt` turned and scaled as `base1` turns and scales into `base2` (the original's transformAsBase). */
function asBase(pt: Pt, b1: Pt, b2: Pt): Pt {
  const l1 = b1[0] ** 2 + b1[1] ** 2;
  if (Math.sqrt(l1) < 1e-5) return pt;
  if (Math.hypot(b2[0], b2[1]) < 1e-5) return [0, 0];
  const rx = (b2[0] * b1[0] + b2[1] * b1[1]) / l1, ry = (b2[1] * b1[0] - b2[0] * b1[1]) / l1;
  return [pt[0] * rx - pt[1] * ry, pt[0] * ry + pt[1] * rx];
}

/**
 * Bend `src` (RGBA, `w` by `h`) through `fn` into `out` (RGBA, the same size, written where the bent picture lands): the box's pixels
 * (x0..x1, y0..y1 inclusive) are what is bent. A place outside the picture reads as clear. With `inside`, only grid places inside count
 * (the Cage mode's): a place outside next to the inside is carried on from the two inside places beyond it, as the original's.
 */
export function gridWarp(src: Uint8ClampedArray, w: number, h: number, box: { x0: number; y0: number; x1: number; y1: number }, fn: (x: number, y: number) => Pt, step: number, out: Uint8ClampedArray, inside?: (x: number, y: number) => boolean): void {
  warpCells(src, w, h, gridCells(box, fn, step, inside), out);
}
/** The grid's cells over `box`, each where it came from and where `fn` takes its corners (drawn by `warpCells`). */
export function gridCells(box: { x0: number; y0: number; x1: number; y1: number }, fn: (x: number, y: number) => Pt, step: number, inside?: (x: number, y: number) => boolean): Array<[Pt[], Pt[]]> {
  const cols = gridCoords(box.x0, box.x1, step), rows = gridCoords(box.y0, box.y1, step), nc = cols.length;
  const valid = rows.flatMap((y) => cols.map((x) => !inside || inside(x, y)));
  const dst: (Pt | null)[] = rows.flatMap((y, r) => cols.map((x, c) => (valid[r * nc + c] ? fn(x, y) : null)));
  const ok = (c: number, r: number): boolean => c >= 0 && r >= 0 && c < nc && r < rows.length && valid[r * nc + c]!;
  /** A place outside: carried on from its inside neighbours, straight across first, then on the diagonals. */
  const carried = (c: number, r: number): Pt | null => {
    const sp: Pt = [cols[c]!, rows[r]!];
    const ways = (dirs: readonly (readonly [number, number])[]): Pt[] =>
      dirs.flatMap(([dc, dr]) => {
        const n = [c + dc, r + dr] as const, f = [c + 2 * dc, r + 2 * dr] as const;
        if (!ok(...n) || !ok(...f)) return [];
        const nd = dst[n[1] * nc + n[0]]!, fd = dst[f[1] * nc + f[0]]!, ns: Pt = [cols[n[0]]!, rows[n[1]]!], fs: Pt = [cols[f[0]]!, rows[f[1]]!];
        const d = asBase([sp[0] - ns[0], sp[1] - ns[1]], [ns[0] - fs[0], ns[1] - fs[1]], [nd[0] - fd[0], nd[1] - fd[1]]);
        return [[nd[0] + d[0], nd[1] + d[1]] as Pt];
      });
    let got = ways([[-1, 0], [0, -1], [1, 0], [0, 1]]);
    if (!got.length) got = ways([[-1, -1], [1, -1], [1, 1], [-1, 1]]);
    return got.length ? [got.reduce((a, q) => a + q[0], 0) / got.length, got.reduce((a, q) => a + q[1], 0) / got.length] : null;
  };
  const at = (c: number, r: number): Pt | null => dst[r * nc + c] ?? carried(c, r);
  const cells: Array<[Pt[], Pt[]]> = [];
  for (let ri = 1; ri < rows.length; ri++)
    for (let ci = 1; ci < nc; ci++) {
      if (inside && !ok(ci - 1, ri - 1) && !ok(ci, ri - 1) && !ok(ci, ri) && !ok(ci - 1, ri)) continue;
      const d0 = at(ci - 1, ri - 1), d1 = at(ci, ri - 1), d2 = at(ci, ri), d3 = at(ci - 1, ri);
      if (!d0 || !d1 || !d2 || !d3) continue;
      const pc = cols[ci - 1]!, c = cols[ci]!, pr = rows[ri - 1]!, row = rows[ri]!;
      cells.push([[[pc, pr], [c, pr], [c, row], [pc, row]], [d0, d1, d2, d3]]);
    }
  return cells;
}
/** The pixels that cells land on (as `warpCells` fills them, inside a picture `w` by `h`), or null for none. */
export function cellsBox(cells: Iterable<readonly [readonly Pt[], readonly Pt[]]>, w: number, h: number): { x0: number; y0: number; x1: number; y1: number } | null {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const [, d] of cells) {
    let mx = Infinity, my = Infinity, Mx = -Infinity, My = -Infinity;
    for (const p of d) (mx = Math.min(mx, p[0])), (my = Math.min(my, p[1])), (Mx = Math.max(Mx, p[0])), (My = Math.max(My, p[1]));
    const bx0 = Math.max(0, Math.floor(mx)), by0 = Math.max(0, Math.floor(my)), bx1 = Math.min(w - 1, Math.ceil(Mx)), by1 = Math.min(h - 1, Math.ceil(My));
    if (bx1 < bx0 || by1 < by0) continue;
    (x0 = Math.min(x0, bx0)), (y0 = Math.min(y0, by0)), (x1 = Math.max(x1, bx1 + 1)), (y1 = Math.max(y1, by1 + 1));
  }
  return x1 > x0 && y1 > y0 ? { x0, y0, x1, y1 } : null;
}

/**
 * Cells of a picture drawn where they land: each pair is a cell where it came from and where it goes (four corners, in turn), filled
 * back through the four-point map, mixed from the four pixels round by their opacity. Shared by the grid above and the Mesh mode.
 */
/** `into`: `out` holds only that part of the picture (its own width), the rest left out; else `out` is the whole picture. */
export function warpCells(src: Uint8ClampedArray, w: number, h: number, cells: Iterable<readonly [readonly Pt[], readonly Pt[]]>, out: Uint8ClampedArray, into?: { x0: number; y0: number; x1: number; y1: number }): void {
  const ox = into?.x0 ?? 0, oy = into?.y0 ?? 0, ow = into ? into.x1 - into.x0 : w, cx0 = ox, cy0 = oy, cx1 = into ? into.x1 - 1 : w - 1, cy1 = into ? into.y1 - 1 : h - 1;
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
  const uv = new Float64Array(2);
  let cross = new Float64Array(4);
  for (const [s, d] of cells) {
    let mx = Infinity, my = Infinity, Mx = -Infinity, My = -Infinity;
    for (const p of d) (mx = Math.min(mx, p[0])), (my = Math.min(my, p[1])), (Mx = Math.max(Mx, p[0])), (My = Math.max(My, p[1]));
    const bx0 = Math.max(cx0, Math.floor(mx)), by0 = Math.max(cy0, Math.floor(my));
    const bx1 = Math.min(cx1, Math.ceil(Mx)), by1 = Math.min(cy1, Math.ceil(My));
    if (bx1 < bx0 || by1 < by0) continue;
    const same = s.every((p, i) => Math.abs(p[0] - d[i]![0]) < 1e-3 && Math.abs(p[1] - d[i]![1]) < 1e-3);
    const back = same ? null : backward(s, d);
    if (!same && !back) continue;
    if (cross.length < d.length) cross = new Float64Array(d.length);
    for (let y = by0; y <= by1; y++) {
      // (where each edge crosses the row, worked out once for the row as `insidePoly` works it out: the same test for every pixel)
      let nc = 0;
      for (let i = 0, j = d.length - 1; i < d.length; j = i++) {
        const a = d[i]!, b = d[j]!;
        if (a[1] > y !== b[1] > y) cross[nc++] = ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]) + a[0];
      }
      if (!nc) continue;
      for (let x = bx0; x <= bx1; x++) {
        let on = false;
        for (let k = 0; k < nc; k++) if (x < cross[k]!) on = !on;
        if (!on) continue;
        const o = ((y - oy) * ow + (x - ox)) * 4;
        if (same) for (let k = 0, f = (y * w + x) * 4; k < 4; k++) out[o + k] = src[f + k]!;
        else {
          back!(x, y, uv);
          read(uv[0]!, uv[1]!, o);
        }
      }
    }
  }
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

// ---- the Cage mode's maths, as the original's: Green coordinates (each place inside the cage made from its corners and its sides' normals)

/** 1 or -1: which way round a polygon goes (the original's). */
function turnOf(poly: readonly Pt[]): number {
  let sum = 0;
  for (let i = 1; i <= poly.length; i++) {
    const a = poly[i - 1]!, b = poly[i === poly.length ? 0 : i]!;
    sum += (b[0] - a[0]) * (b[1] + a[1]);
  }
  return sum >= 0 ? 1 : -1;
}
/** The unit normal of a side pointing into the polygon (the original's left normal by its turn). */
function inward(a: Pt, turn: number): Pt {
  let r: Pt = a[0] !== 0 ? [-a[1] / a[0], 1] : [-1, 0];
  const len = Math.hypot(r[0], r[1]), k = (a[0] * r[1] - a[1] * r[0] >= 0 ? 1 : -1) / len;
  r = [-r[0] * k, -r[1] * k];
  return [turn * r[0], turn * r[1]];
}
/** Where each place inside the cage `orig` goes when its corners move to `transf` (three corners at least). */
export function cageMap(orig: readonly Pt[], transf: readonly Pt[]): (x: number, y: number) => Pt {
  const n = orig.length, dir = turnOf(orig), tdir = turnOf(transf);
  const normals = orig.map((v1, i) => {
    const v2 = orig[(i + 1) % n]!, t1 = transf[i]!, t2 = transf[(i + 1) % n]!, e: Pt = [t2[0] - t1[0], t2[1] - t1[1]];
    const k = Math.hypot(e[0], e[1]) / Math.hypot(v2[0] - v1[0], v2[1] - v1[1]), u = inward(e, tdir);
    return [k * u[0], k * u[1]] as Pt;
  });
  const at = (x: number, y: number): Pt => {
    const phi = new Array<number>(n).fill(0), psi = new Array<number>(n).fill(0);
    for (let i = 0; i < n; i++) {
      const v1 = orig[i]!, v2 = orig[(i + 1) % n]!, a: Pt = [v2[0] - v1[0], v2[1] - v1[1]], b: Pt = [v1[0] - x, v1[1] - y];
      const Q = a[0] * a[0] + a[1] * a[1], S = b[0] * b[0] + b[1] * b[1], R = 2 * (a[0] * b[0] + a[1] * b[1]), na = Math.sqrt(Q), un = inward(a, dir);
      const BA = b[0] * na * un[0] + b[1] * na * un[1], SRT = Math.sqrt(4 * S * Q - R * R);
      const L0 = Math.log(S), L1 = Math.log(S + Q + R), A0 = Math.atan(R / SRT) / SRT, A1 = Math.atan((2 * Q + R) / SRT) / SRT, A10 = A1 - A0, L10 = L1 - L0;
      psi[i] = (na / (4 * Math.PI)) * ((4 * S - (R * R) / Q) * A10 + (R / (2 * Q)) * L10 + L1 - 2);
      phi[(i + 1) % n]! += (-BA / (2 * Math.PI)) * (L10 / (2 * Q) - (A10 * R) / Q);
      phi[i]! += (BA / (2 * Math.PI)) * (L10 / (2 * Q) - A10 * (2 + R / Q));
    }
    let rx = 0, ry = 0;
    for (let i = 0; i < n; i++) {
      rx += phi[i]! * transf[i]![0] + psi[i]! * normals[i]![0];
      ry += phi[i]! * transf[i]![1] + psi[i]! * normals[i]![1];
    }
    return [rx, ry];
  };
  return (x, y) => {
    // (on a side the sums have no value: a hair inside instead, as the original nudges such places)
    const r = at(x, y);
    if (Number.isFinite(r[0]) && Number.isFinite(r[1])) return r;
    for (const [dx, dy] of [[1e-3, 1e-3], [-1e-3, 1e-3], [1e-3, -1e-3], [-1e-3, -1e-3]] as const) {
      const q = at(x + dx, y + dy);
      if (insidePoly(orig, x + dx, y + dy) && Number.isFinite(q[0]) && Number.isFinite(q[1])) return q;
    }
    return [x, y];
  };
}

// ---- the Liquify mode's maths, as the original's: a fine grid over the box whose points a brush pushes, turns, grows or brings back

export type LiquifyMode = "move" | "scale" | "rotate" | "offset" | "undo";
export const LIQUIFY_MODES: readonly LiquifyMode[] = ["move", "rotate", "scale", "offset", "undo"];
export type LiquifyGrid = { readonly cols: number[]; readonly rows: number[]; readonly orig: Pt[]; transf: Pt[] };
/** The grid over the box: a point every `step` px, as the shared grid lays them. */
export function liquifyGrid(b: { x0: number; y0: number; x1: number; y1: number }, step = 8): LiquifyGrid {
  const cols = gridCoords(b.x0, b.x1, step), rows = gridCoords(b.y0, b.y1, step);
  const orig = rows.flatMap((y) => cols.map((x): Pt => [x, y]));
  return { cols, rows, orig, transf: orig.slice() };
}
/** Where each grid place went (a place not on the grid stays). */
export function liquifyMap(g: LiquifyGrid): (x: number, y: number) => Pt {
  const ci = new Map(g.cols.map((c, i) => [c, i])), ri = new Map(g.rows.map((r, i) => [r, i])), n = g.cols.length, t = g.transf.slice();
  return (x, y) => {
    const c = ci.get(x), r = ri.get(y);
    return c === undefined || r === undefined ? [x, y] : t[r * n + c]!;
  };
}
export const liquifyMoved = (g: LiquifyGrid): number => g.transf.reduce((k, q, i) => k + (Math.abs(q[0] - g.orig[i]![0]) + Math.abs(q[1] - g.orig[i]![1]) > 1e-6 ? 1 : 0), 0);
/**
 * One dab of the brush at `at` going `dir` (a unit vector), as the original's: `sigma` is a third of the brush's size, `amount` already
 * signed by Reverse. Build Up moves the points where they are now; Wash moves them toward the dab's own result, at Flow, only further.
 */
export function liquifyDab(g: LiquifyGrid, mode: LiquifyMode, at: Pt, dir: Pt, sigma: number, amount: number, wash: boolean, flow: number): void {
  const max = 3 * sigma, right = inward(dir, -1);
  const op = (pt: Pt, d: Pt, lam: number): Pt => {
    if (mode === "move" || mode === "offset") {
      const o = mode === "move" ? dir : right;
      return [pt[0] + lam * o[0] * sigma * amount, pt[1] + lam * o[1] * sigma * amount];
    }
    if (mode === "scale") return [at[0] + (1 + amount * lam) * d[0], at[1] + (1 + amount * lam) * d[1]];
    const a = 2 * Math.PI * amount * lam, s = Math.sin(a), c = Math.cos(a);
    return [at[0] + c * d[0] + s * d[1], at[1] - s * d[0] + c * d[1]];
  };
  for (let i = 0; i < g.orig.length; i++) {
    if (mode === "undo") {
      const q = g.transf[i]!, d = Math.hypot(q[0] - at[0], q[1] - at[1]);
      if (d > max) continue;
      const lam = Math.exp(-0.5 * (d / sigma) ** 2) * amount, o = g.orig[i]!;
      g.transf[i] = [o[0] * lam + q[0] * (1 - lam), o[1] * lam + q[1] * (1 - lam)];
    } else if (!wash) {
      const q = g.transf[i]!, d: Pt = [q[0] - at[0], q[1] - at[1]], dist = Math.hypot(d[0], d[1]);
      if (dist > max) continue;
      g.transf[i] = op(q, d, Math.exp(-0.5 * (dist / sigma) ** 2));
    } else {
      const o = g.orig[i]!, d: Pt = [o[0] - at[0], o[1] - at[1]], dist = Math.hypot(d[0], d[1]);
      if (dist > max) continue;
      const dst = op(o, d, Math.exp(-0.5 * (dist / sigma) ** 2)), q = g.transf[i]!;
      if (Math.hypot(dst[0] - o[0], dst[1] - o[1]) > Math.hypot(q[0] - o[0], q[1] - o[1])) g.transf[i] = [(1 - flow) * q[0] + flow * dst[0], (1 - flow) * q[1] + flow * dst[1]];
    }
  }
}
