/**
 * Moving pixels to a new place, size or slant, as the original's image commands do: its filter strategies (the scaling filters a person
 * picks from), its weights cache, its one-line resampling pass and its transform worker (exact quarter turns first, then an X pass and a
 * Y pass), with the same fixed point maths (8 bits of fraction) and the same colour mixing (colour weighted by alpha, rounded, clamped).
 * Pixels are RGBA, not premultiplied, as the canvas gives them; a picture may lie anywhere (its x and y can be negative).
 */

/** A picture placed at (x, y): w × h RGBA pixels. */
export interface Dev {
  x: number;
  y: number;
  w: number;
  h: number;
  d: Uint8ClampedArray<ArrayBuffer>;
}

export const devOf = (x: number, y: number, w: number, h: number, d?: Uint8ClampedArray<ArrayBuffer>): Dev => ({ x, y, w, h, d: d ?? new Uint8ClampedArray(Math.max(0, w * h * 4)) });

/** The box of the pixels that are not clear (null: none). */
export function exactBounds(v: Dev): { x: number; y: number; w: number; h: number } | null {
  let x0 = v.w, y0 = v.h, x1 = -1, y1 = -1;
  for (let y = 0; y < v.h; y++) {
    const row = y * v.w * 4;
    for (let x = 0; x < v.w; x++) {
      if (!v.d[row + x * 4 + 3]) continue;
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      y1 = y;
    }
  }
  return x1 < 0 ? null : { x: v.x + x0, y: v.y + y0, w: x1 - x0 + 1, h: y1 - y0 + 1 };
}

/** The part of a picture in a box (what is outside it, clear). */
export function cut(v: Dev, x: number, y: number, w: number, h: number): Dev {
  const o = devOf(x, y, w, h);
  for (let yy = 0; yy < h; yy++) {
    const sy = y + yy - v.y;
    if (sy < 0 || sy >= v.h) continue;
    const sx0 = Math.max(0, x - v.x), sx1 = Math.min(v.w, x + w - v.x);
    if (sx1 <= sx0) continue;
    o.d.set(v.d.subarray((sy * v.w + sx0) * 4, (sy * v.w + sx1) * 4), (yy * w + (v.x + sx0 - x)) * 4);
  }
  return o;
}

// ---- Qt's rounding, as the original's release (Qt 6) has it

/** qRound: halves away from zero. */
export const qRound = (v: number): number => (v >= 0 ? Math.floor(v + 0.5) : -Math.floor(-v + 0.5));

/** QTransform::mapRect of an integer box under (x' = a x + c y + e, y' = b x + d y + f), with QRectF::toRect's rounding. */
export function mapRect(m: readonly [number, number, number, number, number, number], r: { x: number; y: number; w: number; h: number }): { x: number; y: number; w: number; h: number } {
  const [a, b, c, d, e, f] = m;
  const xs: number[] = [], ys: number[] = [];
  for (const [px, py] of [[r.x, r.y], [r.x + r.w, r.y], [r.x, r.y + r.h], [r.x + r.w, r.y + r.h]] as const) {
    xs.push(a * px + c * py + e);
    ys.push(b * px + d * py + f);
  }
  const xp = Math.min(...xs), yp = Math.min(...ys), w = Math.max(...xs) - xp, h = Math.max(...ys) - yp;
  const nx = qRound(xp), ny = qRound(yp);
  return { x: nx, y: ny, w: qRound(w + (xp - nx) / 2), h: qRound(h + (yp - ny) / 2) };
}

// ---- the filter strategies

export interface FilterStrategy {
  id: string;
  name: string;
  description: string;
  support(wps: number): number;
  intSupport(wps: number): number;
  /** The weight (255ths) at t (256ths of a pixel). */
  intValueAt(t: number, wps: number): number;
}

const fromValue = (f: (t: number, wps: number) => number) => (t: number, wps: number): number => Math.trunc(255 * f(t / 256, wps));
/** Fixed point (.24) to .8, then to the 8-bit scale, as the original's integer filters do. */
const to8 = (t: number): number => {
  t = (t + 0x8000) >> 16;
  return t >= 128 ? t - 1 : t;
};
const sinc = (x: number): number => (x *= 3.1415926535897932385, x !== 0 ? Math.sin(x) / x : 1);
const plain = (id: string, name: string, supportVal: number, intSupportVal: number, intValueAt: FilterStrategy["intValueAt"], description = ""): FilterStrategy => ({ id, name, description, support: () => supportVal, intSupport: () => intSupportVal, intValueAt });

/** In the original's registry order (Nearest Neighbor answers to "Box" too). */
export const FILTERS: readonly FilterStrategy[] = [
  {
    id: "NearestNeighbor", name: "Nearest Neighbour", description: "Replicate pixels in the image. Preserves all the original detail, but can produce jagged effects.",
    support: (wps) => 0.51 * wps,
    intSupport: (wps) => Math.ceil(129 * wps),
    intValueAt: (t, wps) => (t >= -128 * wps && t < 128 * wps ? 255 : 0),
  },
  plain("Hermite", "Hermite", 1, 256, (t) => {
    if (t < 0) t = -t;
    return t < 256 ? to8((2 * t - 3 * 256) * t * t + (256 << 16)) : 0;
  }),
  plain("Bicubic", "Bicubic", 2, 512, (t) => {
    if (t < 0) t = -t;
    if (t < 256) return to8(Math.trunc(((3 * t - 5 * 256) * t * t) / 2) + (256 << 16));
    if (t < 512) return to8((Math.trunc(((-t + 5 * 256) * t) / 2) - 4 * 256 * 256) * t + ((2 * 256) << 16));
    return 0;
  }, "Adds pixels using the colour of surrounding pixels. Produces smoother tonal gradations than Bilinear."),
  plain("Bilinear", "Bilinear", 1, 256, (t) => {
    if (t < 0) t = -t;
    return t < 256 ? (t >= 128 ? 256 - t : 255 - t) : 0;
  }, "Adds pixels averaging the colour values of surrounding pixels. Produces medium quality results when the image is scaled from half to two times the original size."),
  plain("Bell", "Bell", 1.5, 128 + 256, fromValue((t) => {
    if (t < 0) t = -t;
    if (t < 0.5) return 0.75 - t * t;
    if (t < 1.5) return (t -= 1.5, 0.5 * (t * t));
    return 0;
  })),
  plain("BSpline", "BSpline", 2, 512, fromValue((t) => {
    if (t < 0) t = -t;
    if (t < 1) {
      const tt = t * t;
      return 0.5 * tt * t - tt + 2 / 3;
    }
    if (t < 2) return (t = 2 - t, (1 / 6) * (t * t * t));
    return 0;
  })),
  plain("Lanczos3", "Lanczos3", 3, 768, fromValue((t) => {
    if (t < 0) t = -t;
    return t < 3 ? sinc(t) * sinc(t / 3) : 0;
  }), "Offers similar results than Bicubic, but maybe a little bit sharper. Can produce light and dark halos along strong edges."),
  // (its integer support is 256 while its support is 2, as in the original)
  plain("Mitchell", "Mitchell", 2, 256, fromValue((t) => {
    const B = 1 / 3, C = 1 / 3, tt = t * t;
    if (t < 0) t = -t;
    if (t < 1) return ((12 - 9 * B - 6 * C) * (t * tt) + (-18 + 12 * B + 6 * C) * tt + (6 - 2 * B)) / 6;
    if (t < 2) return ((-1 * B - 6 * C) * (t * tt) + (6 * B + 30 * C) * tt + (-12 * B - 48 * C) * t + (8 * B + 24 * C)) / 6;
    return 0;
  })),
];

export const filterById = (id: string): FilterStrategy => FILTERS.find((f) => f.id === id || (id === "Box" && f.id === "NearestNeighbor")) ?? FILTERS[2]!;

/** The filter Auto picks: nearest neighbour for small pictures (pixel art), bicubic otherwise. */
export function autoFilter(from: { w: number; h: number }, to: { w: number; h: number }): FilterStrategy {
  if (from.w <= 256 || from.h <= 256) return filterById("NearestNeighbor");
  const sx = to.w / from.w, sy = to.h / from.h;
  return filterById(sx > 1 || sy > 1 || sx < 1 || sy < 1 ? "Bicubic" : "NearestNeighbor");
}

// ---- fixed point, 8 bits of fraction (values are its `d`)

const fp = (v: number): number => Math.trunc(v * 256);
const fpInt = (d: number): number => (d >= 0 ? d >> 8 : -((-d) >> 8));
const fpCeil = (d: number): number => (d >= 0 ? (d + 255) >> 8 : -((-d) >> 8));
const fpFloor = (d: number): number => (d >= 0 ? d >> 8 : -((-d + 255) >> 8));
const fpMul = (a: number, b: number): number => Math.floor((a * b) / 256);
const fpDiv = (a: number, b: number): number => Math.trunc((a * 256) / b);
const fpIsInt = (d: number): boolean => (d & 255) === 0;

/** The weights of the pixels around one, for each of 256 offsets: summing to 255. */
interface Weights {
  weight: Int16Array;
  span: number;
  centerIndex: number;
}

function weightsBuffer(filter: FilterStrategy, realScale: number): { table: Weights[]; wps: number } {
  let wps = 256, supportSrc: number, supportDst: number;
  if (realScale < 1 && realScale > 1 / 256) {
    wps = fp(realScale);
    supportSrc = Math.trunc(filter.intSupport(wps / 256) / realScale);
    supportDst = filter.intSupport(wps / 256);
  } else supportSrc = supportDst = filter.intSupport(wps / 256);
  void supportDst;
  const table: Weights[] = [];
  for (let i = 0; i < 256; i++) {
    const beginSrc = -supportSrc - fpDiv(i, wps), endSrc = supportSrc - fpDiv(i, wps);
    const span = fpInt(fpMul(512, supportSrc)) + (fpIsInt(beginSrc) && fpIsInt(endSrc) ? 1 : 0);
    const centerIndex = -fpInt(beginSrc), weight = new Int16Array(span);
    let scaled = i + fpInt(beginSrc) * wps, sum = 0;
    for (let j = 0; j < span; j++, scaled += wps) sum += weight[j] = filter.intValueAt(scaled, wps / 256);
    if (sum !== 255 && sum > 0) {
      const k = 255 / sum;
      sum = 0;
      for (let j = 0; j < span; j++) sum += weight[j] = qRound(weight[j]! * k);
    }
    while (sum !== 255) {
      const diff = sum < 255 ? 1 : -1;
      let at = 0;
      for (let j = 1; j < span; j++) if (weight[j]! > weight[at]!) at = j;
      weight[at] = weight[at]! + diff;
      sum += diff;
    }
    table.push({ weight, span, centerIndex });
  }
  return { table, wps };
}

/**
 * One pass along lines (rows, or columns with `vertical`): each line's pixels to x' = scale·x + shear·line + dx, resampled by the filter.
 * Gives the new picture and the span its lines took.
 */
function pass(v: Dev, vertical: boolean, scale: number, shear: number, dx: number, filter: FilterStrategy): Dev {
  const clamp = shear === 0;
  const { table, wps } = weightsBuffer(filter, Math.abs(scale));
  const support = filter.support(wps / 256);
  const srcToDst = (s: number, line: number): number => s * scale + dx + line * shear;
  const dstToSrc = (d: number, line: number): number => (d - dx - line * shear) / scale;
  const span = (dstL: number, line: number): { w: Weights; first: number } => {
    const c = fp(dstToSrc(dstL + 0.5, line));
    const next = fpCeil(c - 128) * 256 + 128;
    const w = table[fpMul(next - c, wps)]!;
    return { w, first: fpFloor(next) - w.centerIndex };
  };
  const dstStartOf = (s: number, line: number): number => (clamp ? qRound(srcToDst(s, line)) : qRound(srcToDst(s, line) - support));
  const dstEndOf = (s: number, line: number): number => (clamp ? qRound(srcToDst(s, line)) : qRound(srcToDst(s, line) + support));
  const start = vertical ? v.y : v.x, len = vertical ? v.h : v.w, first = vertical ? v.x : v.y, lines = vertical ? v.w : v.h;
  const out: Array<{ at: number; px: Uint8ClampedArray } | null> = [];
  let lo = Infinity, hi = -Infinity;
  const buf: number[] = [];
  for (let li = 0; li < lines; li++) {
    const line = first + li;
    let dstStart: number, dstEnd: number, left: number, right: number;
    if (scale >= 0) {
      dstStart = dstStartOf(start, line);
      dstEnd = dstEndOf(start + len, line);
      if (dstStart === dstEnd) dstEnd = dstStart + 1;
      left = span(dstStart, line).first;
      const r = span(dstEnd - 1, line);
      right = r.first + r.w.span;
    } else {
      dstStart = dstStartOf(start + len, line);
      dstEnd = dstEndOf(start, line);
      if (dstStart === dstEnd) dstEnd = dstStart + 1;
      left = span(dstEnd - 1, line).first;
      const r = span(dstStart, line);
      right = r.first + r.w.span;
    }
    if (dstStart >= dstEnd || left >= right) {
      out.push(null);
      continue;
    }
    left = Math.min(left, start);
    right = Math.max(right, start + len);
    // (the line, with its ends carried on past the picture when there is no shear: clear otherwise)
    buf.length = 0;
    const at = (i: number): number => (vertical ? ((i - v.y) * v.w + li) * 4 : (li * v.w + (i - v.x)) * 4);
    for (let i = left; i < right; i++) {
      const s = i < start ? (clamp ? at(start) : -1) : i >= start + len ? (clamp ? at(start + len - 1) : -1) : at(i);
      if (s < 0) buf.push(0, 0, 0, 0);
      else buf.push(v.d[s]!, v.d[s + 1]!, v.d[s + 2]!, v.d[s + 3]!);
    }
    const px = new Uint8ClampedArray((dstEnd - dstStart) * 4);
    for (let i = dstStart; i < dstEnd; i++) {
      const { w, first: f0 } = span(i, line);
      let r = 0, g = 0, b = 0, ta = 0;
      for (let k = 0; k < w.span; k++) {
        const o = (f0 - left + k) * 4, aw = buf[o + 3]! * w.weight[k]!;
        r += buf[o]! * aw;
        g += buf[o + 1]! * aw;
        b += buf[o + 2]! * aw;
        ta += aw;
      }
      if (ta > 0) {
        const h = Math.trunc(ta / 2), o = (i - dstStart) * 4;
        px[o] = Math.trunc((r + h) / ta);
        px[o + 1] = Math.trunc((g + h) / ta);
        px[o + 2] = Math.trunc((b + h) / ta);
        px[o + 3] = Math.trunc((ta + 127) / 255);
      }
    }
    out.push({ at: dstStart, px });
    lo = Math.min(lo, dstStart);
    hi = Math.max(hi, dstEnd);
  }
  if (lo >= hi) return devOf(v.x, v.y, 0, 0);
  const n = hi - lo;
  const o = vertical ? devOf(v.x, lo, v.w, n) : devOf(lo, v.y, n, v.h);
  out.forEach((l, li) => {
    if (!l) return;
    for (let i = 0; i < l.px.length / 4; i++) {
      const t = vertical ? ((l.at - lo + i) * o.w + li) * 4 : (li * o.w + (l.at - lo + i)) * 4;
      o.d[t] = l.px[i * 4]!;
      o.d[t + 1] = l.px[i * 4 + 1]!;
      o.d[t + 2] = l.px[i * 4 + 2]!;
      o.d[t + 3] = l.px[i * 4 + 3]!;
    }
  });
  return o;
}

/** A quarter turn, exactly (turns 1: right, 2: around, 3: left), as the original's: pixel (x, y) to (−y−1, x) for a right turn. */
export function quarterTurn(v: Dev, turns: number): Dev {
  const q = ((turns % 4) + 4) % 4;
  if (!q) return v;
  const w = q === 2 ? v.w : v.h, h = q === 2 ? v.h : v.w;
  const x0 = q === 1 ? -v.y - v.h : q === 2 ? -v.x - v.w : v.y;
  const y0 = q === 1 ? v.x : q === 2 ? -v.y - v.h : -v.x - v.w;
  const o = devOf(x0, y0, w, h);
  for (let y = 0; y < v.h; y++)
    for (let x = 0; x < v.w; x++) {
      const X = v.x + x, Y = v.y + y;
      const [nx, ny] = q === 1 ? [-Y - 1, X] : q === 2 ? [-X - 1, -Y - 1] : [Y, -X - 1];
      const s = (y * v.w + x) * 4, t = ((ny - y0) * w + (nx - x0)) * 4;
      o.d[t] = v.d[s]!;
      o.d[t + 1] = v.d[s + 1]!;
      o.d[t + 2] = v.d[s + 2]!;
      o.d[t + 3] = v.d[s + 3]!;
    }
  return o;
}

const moved = (v: Dev, dx: number, dy: number): Dev => ({ ...v, x: v.x + dx, y: v.y + dy });

/** Mirrored across an axis (x' = 2·axis − x − 1 across, or the same for y), as the original's mirror. */
export function mirrored(v: Dev, axis: number, across: boolean): Dev {
  const o = devOf(across ? Math.round(2 * axis - v.x - v.w) : v.x, across ? v.y : Math.round(2 * axis - v.y - v.h), v.w, v.h);
  for (let y = 0; y < v.h; y++)
    for (let x = 0; x < v.w; x++) {
      const s = (y * v.w + x) * 4, t = across ? (y * v.w + (v.w - 1 - x)) * 4 : ((v.h - 1 - y) * v.w + x) * 4;
      o.d.set(v.d.subarray(s, s + 4), t);
    }
  return o;
}

/**
 * The original's transform worker: scale, shear (tangents), turn (radians, clockwise) and move. Shears are done first in their own
 * passes; the turn is brought within ±45° by exact quarter turns; a plain move (no turn left, no scale) is rounded to whole pixels;
 * anything else is an X pass and a Y pass with the filter.
 */
export function transformDev(v: Dev, o: { sx?: number; sy?: number; shx?: number; shy?: number; turn?: number; tx?: number; ty?: number; filter: FilterStrategy }): Dev {
  let xscale = o.sx ?? 1, yscale = o.sy ?? 1, rotation = o.turn ?? 0, tx = o.tx ?? 0, ty = o.ty ?? 0;
  const xshear = o.shx ?? 0, yshear = o.shy ?? 0;
  const b = exactBounds(v);
  if (!b) return devOf(0, 0, 0, 0);
  let d = cut(v, b.x, b.y, b.w, b.h);
  const fuzzy = (a: number, c: number): boolean => Math.abs(a - c) <= 1e-12 * Math.min(Math.abs(a), Math.abs(c)) || a === c;
  const fuzzy0 = (a: number): boolean => Math.abs(a) < 1e-12;
  if (xshear !== 0 || yshear !== 0) {
    const scaled = !(fuzzy(xscale, 1) && fuzzy(yscale, 1)), hx = !fuzzy0(xshear), hy = !fuzzy0(yshear);
    if (scaled || (hx && hy)) {
      d = pass(d, false, xscale, yscale * xshear, 0, o.filter);
      d = pass(d, true, yscale, yshear, 0, o.filter);
    } else if (hx) d = pass(d, false, xscale, xshear, 0, o.filter);
    else if (hy) d = pass(d, true, yscale, yshear, 0, o.filter);
    xscale = yscale = 1;
  }
  rotation = rotation < 0 ? -((-rotation) % (2 * Math.PI)) + 2 * Math.PI : rotation % (2 * Math.PI);
  const quad = Math.trunc(rotation / (Math.PI / 2) + 0.5) & 3;
  rotation -= (quad * Math.PI) / 2;
  const simple = fuzzy0(rotation) && (fuzzy(xscale, 1) || fuzzy(xscale, -1)) && (fuzzy(yscale, 1) || fuzzy(yscale, -1));
  if (quad === 1 || quad === 3) [xscale, yscale] = [yscale, xscale];
  d = quarterTurn(d, quad);
  if (simple) {
    if (fuzzy(xscale, -1)) {
      const e = exactBounds(d);
      if (e) (tx -= 2 * (e.x + e.w / 2), (d = mirrored(d, e.x + e.w / 2, true)));
    }
    if (fuzzy(yscale, -1)) {
      const e = exactBounds(d);
      if (e) (ty -= 2 * (e.y + e.h / 2), (d = mirrored(d, e.y + e.h / 2, false)));
    }
    return moved(d, qRound(tx), qRound(ty));
  }
  // m = SC · R · T, split into an X pass then a Y pass (the original's decomposition)
  const cos = Math.cos(rotation), sin = Math.sin(rotation);
  const m11 = xscale * cos, m12 = xscale * sin, m21 = -yscale * sin, m22 = yscale * cos;
  const a = m11, bb = m21, c = tx, dd = m12 / m11, e = m22 - (m21 * m12) / m11, f = ty - (tx * m12) / m11;
  d = pass(d, false, a, bb, c, o.filter);
  return pass(d, true, e, dd, f, o.filter);
}

/** The matrix of the worker's settings (x' = a x + c y + e, y' = b x + d y + f), as QTransform builds it: SC · S · R · T. */
export function workerMatrix(o: { sx?: number; sy?: number; shx?: number; shy?: number; turn?: number; tx?: number; ty?: number }): [number, number, number, number, number, number] {
  const sx = o.sx ?? 1, sy = o.sy ?? 1, hx = o.shx ?? 0, hy = o.shy ?? 0, t = o.turn ?? 0, cos = Math.cos(t), sin = Math.sin(t);
  // S: x' = x + hx·y, y' = hy·x + (1 + hx·hy)·y; then R; scale first, move last
  const s11 = sx, s12 = sx * hy, s21 = sy * hx, s22 = sy * (1 + hx * hy);
  const m11 = s11 * cos - s12 * sin, m12 = s11 * sin + s12 * cos, m21 = s21 * cos - s22 * sin, m22 = s21 * sin + s22 * cos;
  return [m11, m12, m21, m22, o.tx ?? 0, o.ty ?? 0];
}

/** Moved round, inside a box (x and y offsets, whole pixels), as the original's Offset: what goes past an edge comes back at the other. */
export function offsetIn(v: Dev, dx: number, dy: number, box: { x: number; y: number; w: number; h: number }): Dev {
  const o = devOf(v.x, v.y, v.w, v.h, new Uint8ClampedArray(v.d));
  if (box.w <= 0 || box.h <= 0) return o;
  const mx = ((dx % box.w) + box.w) % box.w, my = ((dy % box.h) + box.h) % box.h;
  if (!mx && !my) return o;
  for (let y = box.y; y < box.y + box.h; y++)
    for (let x = box.x; x < box.x + box.w; x++) {
      const tx = x - v.x, ty = y - v.y;
      if (tx < 0 || ty < 0 || tx >= v.w || ty >= v.h) continue;
      const sx = box.x + ((x - box.x - mx + box.w) % box.w) - v.x, sy = box.y + ((y - box.y - my + box.h) % box.h) - v.y;
      const t = (ty * v.w + tx) * 4;
      if (sx < 0 || sy < 0 || sx >= v.w || sy >= v.h) o.d.fill(0, t, t + 4);
      else o.d.set(v.d.subarray((sy * v.w + sx) * 4, (sy * v.w + sx) * 4 + 4), t);
    }
  return o;
}
