/**
 * The selection made bigger, smaller, softer or turned into its edge, as the original's Select menu does it, a byte a pixel (0 not
 * selected, 255 selected). Each works on the box round what is selected, widened by its radius, as the original does, so a change
 * costs as much as the selection is big, not the painting.
 */

import { nativeSelEdit } from "./native-dab";

/** A selection's bytes, `w` by `h`. */
export interface SelMask {
  readonly w: number;
  readonly h: number;
  readonly a: Uint8Array;
}

/** The box round every pixel that is selected at all (null: none). */
export function exactBox(m: SelMask): { x0: number; y0: number; x1: number; y1: number } | null {
  let x0 = m.w, y0 = m.h, x1 = -1, y1 = -1;
  for (let y = 0; y < m.h; y++) {
    const row = y * m.w;
    for (let x = 0; x < m.w; x++) {
      if (!m.a[row + x]) continue;
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      y1 = y;
    }
  }
  return x1 < 0 ? null : { x0, y0, x1: x1 + 1, y1: y1 + 1 };
}

/** The height of the round brush's column `i` from its middle (radius `r` both ways), rounded half up. */
const circ = (r: number, i: number): number => {
  const t = i === 0 ? 0 : Math.abs(i) - 0.5;
  return Math.floor(Math.sqrt(r * r - t * t) + 0.5);
};

/** A part of the mask: its box, clamped to the painting. */
interface Part {
  x: number;
  y: number;
  w: number;
  h: number;
  a: Uint8Array;
}
const partOf = (m: SelMask, x0: number, y0: number, x1: number, y1: number): Part => {
  x0 = Math.max(0, x0);
  y0 = Math.max(0, y0);
  x1 = Math.min(m.w, x1);
  y1 = Math.min(m.h, y1);
  const w = Math.max(0, x1 - x0), h = Math.max(0, y1 - y0), a = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) a.set(m.a.subarray((y0 + y) * m.w + x0, (y0 + y) * m.w + x0 + w), y * w);
  return { x: x0, y: y0, w, h, a };
};
const putPart = (m: SelMask, p: Part, out: Uint8Array): void => {
  for (let y = 0; y < p.h; y++) m.a.set(out.subarray(y * p.w, y * p.w + p.w), (p.y + y) * m.w + p.x);
};

/**
 * The largest (grow) or smallest (shrink) value under a round brush of radius `r` at each pixel of the part. Outside the part is
 * not selected, or (shrink with `edge`) the part's edge pixels go on outward.
 */
function roundFilter(p: Part, r: number, grow: boolean, edge: boolean): Uint8Array {
  const { w, h, a } = p, out = new Uint8Array(w * h);
  if (!w || !h) return out;
  const pick = grow ? Math.max : Math.min;
  // (a column's best over a window of rows ±j, for each j up to J: rows further than the part holds change nothing)
  const J = Math.min(r, h), I = Math.min(r, w);
  const col = new Uint8Array((J + 1) * w);
  const at = (x: number, y: number): number => {
    if (y < 0) return edge ? a[x]! : 0;
    if (y >= h) return edge ? a[(h - 1) * w + x]! : 0;
    return a[y * w + x]!;
  };
  // (before the first row: the window round row -1)
  for (let x = 0; x < w; x++) {
    let v = at(x, -1);
    col[x] = v;
    for (let j = 1; j <= J; j++) {
      v = pick(v, at(x, j - 1));
      col[j * w + x] = v;
    }
  }
  const c = new Int32Array(2 * I + 1);
  for (let i = -I; i <= I; i++) c[i + I] = Math.min(circ(r, i), J);
  const outside = edge ? -1 : 0;
  const get = (x: number, i: number): number => {
    if (x < 0 || x >= w) return outside < 0 ? col[c[i + I]! * w + (x < 0 ? 0 : w - 1)]! : 0;
    return col[c[i + I]! * w + x]!;
  };
  const full = grow ? 255 : 0;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      for (let j = J; j > 0; j--) col[j * w + x] = pick(pick(col[(j - 1) * w + x]!, at(x, y + j - 1)), at(x, y + j));
      col[x] = at(x, y);
    }
    const row = y * w;
    // (the best so far and where it was: while it is still under the brush, only the brush's right half is new)
    let best = get(0, -1 < -I ? 0 : -1), idx = grow ? 1 : 0;
    for (let x = 0; x < w; x++) {
      idx--;
      if (idx >= 0) {
        if (best === full) out[row + x] = full;
        else {
          best = grow ? 0 : 255;
          for (let i = I; i >= 0; i--) {
            const v = get(x + i, i);
            if (grow ? v > best : v < best) {
              best = v;
              idx = i;
            }
          }
          out[row + x] = best;
        }
      } else {
        idx = I;
        best = get(x + I, I);
        for (let i = I - 1; i >= -I; i--) {
          const v = get(x + i, i);
          if (grow ? v > best : v < best) {
            best = v;
            idx = i;
          }
        }
        out[row + x] = best;
      }
    }
  }
  return out;
}

/** Grow Selection: the selection widened by `r` px all round (a round brush). */
export function growMask(m: SelMask, r: number): void {
  const b = exactBox(m);
  if (!b || r <= 0) return;
  const p = partOf(m, b.x0 - r, b.y0 - r, b.x1 + r, b.y1 + r);
  putPart(m, p, nativeSelEdit(p.a, p.w, p.h, { kind: "round", r, grow: true, edge: false }) ?? roundFilter(p, r, true, false));
}

/** Shrink Selection: the selection narrowed by `r` px all round; `fromBorder` false keeps it where it meets the painting's edge. */
export function shrinkMask(m: SelMask, r: number, fromBorder: boolean): void {
  if (r <= 0) return;
  const b = fromBorder ? exactBox(m) : { x0: 0, y0: 0, x1: m.w, y1: m.h };
  if (!b) return;
  const p = partOf(m, b.x0, b.y0, b.x1, b.y1);
  // (from the border: outside the box nothing is selected; else the painting's edge pixels go on outward)
  putPart(m, p, nativeSelEdit(p.a, p.w, p.h, { kind: "round", r, grow: false, edge: !fromBorder }) ?? roundFilter(p, r, false, !fromBorder));
}

/** Whether a pixel is on the selection's edge: selected (half or more), with a pixel round it that is not (outside: not selected). */
function edges(p: Part): Uint8Array {
  const { w, h, a } = p, t = new Uint8Array(w * h);
  const v = (x: number, y: number): number => (x < 0 || y < 0 || x >= w || y >= h ? 0 : a[y * w + x]!);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      if (a[y * w + x]! < 128) continue;
      if (v(x - 1, y - 1) < 128 || v(x, y - 1) < 128 || v(x + 1, y - 1) < 128 || v(x - 1, y) < 128 || v(x + 1, y) < 128 || v(x - 1, y + 1) < 128 || v(x, y + 1) < 128 || v(x + 1, y + 1) < 128) t[y * w + x] = 1;
    }
  return t;
}

/** Border Selection: a band `r` px wide round the selection's edge (softened at its outer side with `smooth`, when `r` > 1). */
export function borderMask(m: SelMask, r: number, smooth: boolean): void {
  const b = exactBox(m);
  if (!b || r <= 0) return;
  const p = partOf(m, b.x0 - r, b.y0 - r, b.x1 + r, b.y1 + r), { w, h } = p;
  // (in the compiled code when it is ready: the same bytes)
  const fast = nativeSelEdit(p.a, w, h, { kind: "border", r, smooth });
  if (fast) return putPart(m, p, fast);
  const t = edges(p), out = new Uint8Array(w * h);
  if (r === 1) {
    for (let i = 0; i < t.length; i++) out[i] = t[i] ? 255 : 0;
    return putPart(m, p, out);
  }
  // (how much a pixel i across and j down from an edge pixel is in the band)
  const dens = new Uint8Array((r + 1) * (r + 1));
  for (let i = 0; i <= r; i++)
    for (let j = 0; j <= r; j++) {
      if (smooth) {
        const d = Math.sqrt(i * i + j * j);
        dens[i * (r + 1) + j] = d > r ? 0 : d > r - 1 ? Math.floor((1 - d + r - 1) * 255 + 0.5) : 255;
      } else {
        const tx = i > 0 ? i - 0.5 : 0, ty = j > 0 ? j - 0.5 : 0;
        dens[i * (r + 1) + j] = (ty * ty) / (r * r) + (tx * tx) / (r * r) <= 1 ? 255 : 0;
      }
    }
  // (each column's nearest edge pixel up or down, to r + 1)
  const near = new Int32Array(w * h).fill(r + 1);
  for (let x = 0; x < w; x++) {
    let last = -Infinity;
    for (let y = 0; y < h; y++) {
      if (t[y * w + x]) last = y;
      near[y * w + x] = Math.min(r + 1, y - last);
    }
    last = Infinity;
    for (let y = h - 1; y >= 0; y--) {
      if (t[y * w + x]) last = y;
      near[y * w + x] = Math.min(near[y * w + x]!, r + 1, last - y);
    }
  }
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      let best = 0;
      for (let i = Math.max(-r, -x); i <= Math.min(r, w - 1 - x) && best < 255; i++) {
        const d = near[y * w + x + i]!;
        if (d <= r) best = Math.max(best, dens[Math.abs(i) * (r + 1) + d]!);
      }
      out[y * w + x] = best;
    }
  putPart(m, p, out);
}

/** Feather Selection: the selection's edge softened with a bell curve `r` px each way. */
export function featherMask(m: SelMask, r: number): void {
  const b = exactBox(m);
  if (!b || r <= 0) return;
  const p = partOf(m, b.x0 - r, b.y0 - r, b.x1 + r, b.y1 + r), { w, h, a } = p;
  const k = new Float64Array(2 * r + 1);
  let sum = 0;
  for (let i = -r; i <= r; i++) sum += k[i + r] = Math.exp(-(i * i) / (2 * r * r));
  for (let i = 0; i < k.length; i++) k[i]! /= sum;
  const fast = nativeSelEdit(a, w, h, { kind: "feather", r, k });
  if (fast) return putPart(m, p, fast);
  // (across, then down; each pass kept as bytes, outside not selected)
  const mid = new Uint8Array(w * h), out = new Uint8Array(w * h);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      let s = 0;
      for (let i = Math.max(-r, -x); i <= Math.min(r, w - 1 - x); i++) s += a[y * w + x + i]! * k[i + r]!;
      mid[y * w + x] = Math.min(255, Math.round(s));
    }
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      let s = 0;
      for (let j = Math.max(-r, -y); j <= Math.min(r, h - 1 - y); j++) s += mid[(y + j) * w + x]! * k[j + r]!;
      out[y * w + x] = Math.min(255, Math.round(s));
    }
  putPart(m, p, out);
}

/** Smooth: each pixel the average of the 3 by 3 round it (rounded down). */
export function smoothMask(m: SelMask): void {
  const b = exactBox(m);
  if (!b) return;
  const p = partOf(m, b.x0 - 1, b.y0 - 1, b.x1 + 1, b.y1 + 1), { w, h, a } = p, out = new Uint8Array(w * h);
  // (the box is a pixel wider than what is selected, and beyond the painting nothing is selected: round it, nothing)
  const v = (x: number, y: number): number => (x < 0 || y < 0 || x >= w || y >= h ? 0 : a[y * w + x]!);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      let s = 0;
      for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) s += v(x + i, y + j);
      out[y * w + x] = Math.floor(s / 9);
    }
  putPart(m, p, out);
}
