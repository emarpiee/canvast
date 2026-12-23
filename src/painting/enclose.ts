/**
 * Enclose and fill as the original does it: an area drawn around part of the painting (the enclosing area), and which regions inside it
 * are filled (all of them, those of a colour or clear, all but those, or those a colour or clearness surrounds), the regions that touch
 * the area's edge left out unless asked for. A region is a byte a pixel (0 not taken, 255 taken).
 */
import { differencer, floodRegion, opacityOf, orTransparentDiff, type Pixels } from "./fill";

export type EncloseMethod = "rect" | "ellipse" | "path" | "lasso" | "brush";
export const ENCLOSE_METHODS: readonly EncloseMethod[] = ["rect", "ellipse", "path", "lasso", "brush"];

/** Which regions inside the enclosing area are filled, in the original's order. */
export type TargetRegions =
  | "all"
  | "colour"
  | "transparent"
  | "colourOrTransparent"
  | "allExceptColour"
  | "allExceptTransparent"
  | "allExceptColourOrTransparent"
  | "surroundedColour"
  | "surroundedTransparent"
  | "surroundedColourOrTransparent";
export const TARGET_REGIONS: readonly TargetRegions[] = ["all", "colour", "transparent", "colourOrTransparent", "allExceptColour", "allExceptTransparent", "allExceptColourOrTransparent", "surroundedColour", "surroundedTransparent", "surroundedColourOrTransparent"];
/** The targets that look at the region colour, and those that can leave out the regions touching the edge. */
export const TARGETS_WITH_COLOUR: readonly TargetRegions[] = ["colour", "colourOrTransparent", "allExceptColour", "allExceptColourOrTransparent", "surroundedColour", "surroundedColourOrTransparent"];
export const TARGETS_WITH_CONTOUR: readonly TargetRegions[] = ["all", "colour", "transparent", "colourOrTransparent", "allExceptColour", "allExceptTransparent", "allExceptColourOrTransparent"];

export interface EncloseRegionOptions {
  target: TargetRegions;
  /** The region colour, red, green, blue (opaque). */
  colour: readonly [number, number, number];
  invert: boolean;
  includeContour: boolean;
  threshold: number;
  spread: number;
  closeGap: number;
}

type Diff = (d: ArrayLike<number>, i: number) => number;
const alphaDiff: Diff = (d, i) => Math.trunc((d[i + 3]! * 100) / 255);
/** The pixels of the area on its edge: inside it, with one of the eight around them outside (or past the picture). */
export function contourOf(area: Uint8Array, w: number, h: number): number[] {
  const out: number[] = [];
  const outside = (x: number, y: number): boolean => x < 0 || y < 0 || x >= w || y >= h || area[y * w + x] === 0;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      if (!area[y * w + x]) continue;
      if (outside(x - 1, y - 1) || outside(x, y - 1) || outside(x + 1, y - 1) || outside(x - 1, y) || outside(x + 1, y) || outside(x - 1, y + 1) || outside(x, y + 1) || outside(x + 1, y + 1)) out.push(y * w + x);
    }
  return out;
}

const add = (dst: Uint8Array, src: Uint8Array): void => {
  for (let i = 0; i < dst.length; i++) if (src[i]) dst[i] = Math.min(255, dst[i]! + src[i]!);
};
const subtract = (dst: Uint8Array, src: Uint8Array): void => {
  for (let i = 0; i < dst.length; i++) if (src[i]) dst[i] = Math.max(0, dst[i]! - src[i]!);
};
const intersect = (dst: Uint8Array, src: Uint8Array): void => {
  for (let i = 0; i < dst.length; i++) dst[i] = Math.min(dst[i]!, src[i]!);
};
const invert = (m: Uint8Array): void => {
  for (let i = 0; i < m.length; i++) m[i] = 255 - m[i]!;
};

/** The regions that inside the area every point of its edge reaches: each a fill from that point, up to `boundary` if given. */
function fromContour(ref: Pixels, area: Uint8Array, contour: readonly number[], o: EncloseRegionOptions, boundary?: { rgba: readonly [number, number, number, number]; orTransparent: boolean }): Uint8Array {
  const out = new Uint8Array(area.length);
  for (const i of contour) {
    if (out[i] === 255) continue;
    const y = (i / ref.w) | 0, x = i - y * ref.w;
    add(out, floodRegion(ref, x, y, { threshold: o.threshold, spread: o.spread, closeGap: o.closeGap, within: area, ...(boundary ? { boundary: boundary.rgba, orTransparent: boundary.orTransparent } : {}) }));
  }
  return out;
}

/** Each pixel inside the area, taken by how like it is (`similar`) or how unlike. */
function byColour(ref: Pixels, area: Uint8Array, diff: Diff, take: (d: number) => number, similar: boolean): { m: Uint8Array; n: number } {
  const m = new Uint8Array(area.length);
  let n = 0;
  for (let i = 0; i < m.length; i++) {
    if (!area[i]) continue;
    const v = similar ? take(diff(ref.d, i * 4)) : 255 - take(diff(ref.d, i * 4));
    if (v) {
      m[i] = v;
      n++;
    }
  }
  return { m, n };
}

/**
 * The regions inside the enclosing `area` (non-zero where enclosed) that the target picks in `ref`, turned round when asked for (inside the
 * area only): before the selection as a boundary and the grow, feather or smoothing, which the caller does after.
 */
export function encloseRegions(ref: Pixels, area: Uint8Array, o: EncloseRegionOptions): Uint8Array {
  const n = area.length;
  let out: Uint8Array = new Uint8Array(n);
  if (!area.some((v) => v)) return out;
  const contour = contourOf(area, ref.w, ref.h);
  const rgba = [o.colour[0], o.colour[1], o.colour[2], 255] as const;
  const take = opacityOf(o.threshold, o.spread, false), hard = opacityOf(o.threshold, 0, false);
  // (the original's difference with alpha has no exact-match case at a threshold of 1, unlike its fill: any threshold over 1 here is that)
  const specific = differencer(rgba, 2), orTransparent = orTransparentDiff(rgba, 2);
  const halos: Diff = (d, i) => (d[i + 3] === 255 ? 100 : orTransparent(d, i));
  const t = o.target;
  if (t === "all") {
    if (o.includeContour && o.invert) return out;
    out.set(area);
    if (!o.includeContour) subtract(out, fromContour(ref, area, contour, o));
  } else if (t === "colour" || t === "transparent" || t === "colourOrTransparent") {
    if (t === "colourOrTransparent") {
      // (the colour and the clear parts found apart, so the regions on the edge go whichever they are, and then put together)
      const a = byColour(ref, area, specific, take, true), b = byColour(ref, area, halos, hard, true);
      if (a.n && !o.includeContour) subtract(a.m, fromContour(ref, area, contour, o));
      if (b.n && !o.includeContour) subtract(b.m, fromContour(ref, area, contour, o));
      out = a.m;
      add(out, b.m);
    } else {
      const r = byColour(ref, area, t === "colour" ? specific : alphaDiff, take, true);
      if (!r.n) return out;
      out = r.m;
      if (!o.includeContour) subtract(out, fromContour(ref, area, contour, o));
    }
  } else if (t === "allExceptColour" || t === "allExceptTransparent" || t === "allExceptColourOrTransparent") {
    const r = byColour(ref, area, t === "allExceptColour" ? specific : t === "allExceptTransparent" ? alphaDiff : orTransparent, take, false);
    if (!r.n) return out;
    out = r.m;
    if (!o.includeContour) subtract(out, fromContour(ref, area, contour, o));
  } else {
    // (surrounded: from the edge inward up to the colour, turned round, inside the area; then the surrounding colour itself taken away)
    if (!contour.length) return out;
    const tr = t === "surroundedTransparent", both = t === "surroundedColourOrTransparent";
    out = fromContour(ref, area, contour, o, { rgba: tr ? [0, 0, 0, 0] : rgba, orTransparent: both });
    invert(out);
    intersect(out, area);
    subtract(out, byColour(ref, area, tr ? alphaDiff : both ? orTransparent : specific, take, true).m);
  }
  if (o.invert) {
    invert(out);
    intersect(out, area);
  }
  return out;
}

/** The enclosing area a brush makes along `pts` (each [x, y, pressure]) at `size` px across, as the original's: a disc at each point, joined. */
export function brushArea(x: CanvasRenderingContext2D, pts: ReadonlyArray<readonly [number, number, number]>, size: number): void {
  const disc = (p: readonly [number, number, number]): void => {
    const r = (p[2] * size) / 2;
    if (r <= 0) return;
    x.moveTo(p[0] + r, p[1]);
    x.arc(p[0], p[1], r, 0, Math.PI * 2);
  };
  x.beginPath();
  if (pts[0]) disc(pts[0]);
  for (let k = 1; k < pts.length; k++) {
    const q = segment(pts[k - 1]!, pts[k]!, size);
    if (q) {
      x.moveTo(q[0]![0], q[0]![1]);
      for (const c of q.slice(1)) x.lineTo(c[0], c[1]);
      x.closePath();
    }
    disc(pts[k]!);
  }
  x.fill("nonzero");
}

/** The four points where the lines touching both discs touch them (null when one disc holds the other). */
export function segment(a: readonly [number, number, number], b: readonly [number, number, number], size: number): [number, number][] | null {
  const ra = (a[2] * size) / 2, rb = (b[2] * size) / 2;
  const [p1, r1, p2, r2] = ra < rb ? [b, rb, a, ra] : [a, ra, b, rb];
  const dx = p2[0] - p1[0], dy = p2[1] - p1[1], len = Math.hypot(dx, dy);
  if (len <= r1 - r2 || len === 0) return null;
  if (Math.abs(r1 - r2) < 1e-9) {
    const nx = dy / len, ny = -dx / len;
    return [[p1[0] + nx * r1, p1[1] + ny * r1], [p2[0] + nx * r2, p2[1] + ny * r2], [p2[0] - nx * r2, p2[1] - ny * r2], [p1[0] - nx * r1, p1[1] - ny * r1]];
  }
  // (where the two touching lines meet, then each disc's touching points from there)
  const dr = r1 - r2, cx = (p2[0] * r1 - p1[0] * r2) / dr, cy = (p2[1] * r1 - p1[1] * r2) / dr;
  const touch = (p: readonly [number, number, number], r: number): [[number, number], [number, number]] => {
    const vx = cx - p[0], vy = cy - p[1], l2 = vx * vx + vy * vy, s = r * Math.sqrt(Math.max(0, l2 - r * r));
    return [
      [(r * r * vx + s * vy) / l2 + p[0], (r * r * vy - s * vx) / l2 + p[1]],
      [(r * r * vx - s * vy) / l2 + p[0], (r * r * vy + s * vx) / l2 + p[1]],
    ];
  };
  const [t11, t12] = touch(p1, r1), [t21, t22] = touch(p2, r2);
  return [t11, t21, t22, t12];
}
