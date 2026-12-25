/**
 * The grid, the guides and snapping, as the original's: a painting's grid (rectangular, or isometric old and new) and its guides are kept with
 * it; how they look and what else snaps (the image's bounds, its centre, whole pixels) is the workspace's. A point snaps to the nearest thing
 * within 10 screen pixels, points before lines; Shift snaps nothing. Pure: no DOM.
 */
export type Pt = readonly [number, number];
export type LineType = "solid" | "dashed" | "dotted" | "none";
export type GridType = "rectangle" | "isoLegacy" | "iso";

/** A painting's grid (the original keeps it in the document). */
export interface GridConfig {
  show: boolean;
  snap: boolean;
  type: GridType;
  spacing: [number, number];
  xActive: boolean;
  yActive: boolean;
  spacingLocked: boolean;
  offsetActive: boolean;
  offset: [number, number];
  offsetLocked: boolean;
  subdivision: number;
  angleLeft: number;
  angleRight: number;
  angleLeftActive: boolean;
  angleRightActive: boolean;
  angleLocked: boolean;
  cellSpacing: number;
  cellSize: number;
}
export const GRID_DEFAULTS: GridConfig = { show: false, snap: false, type: "rectangle", spacing: [16, 16], xActive: true, yActive: true, spacingLocked: true, offsetActive: false, offset: [0, 0], offsetLocked: true, subdivision: 2, angleLeft: 45, angleRight: 45, angleLeftActive: true, angleRightActive: true, angleLocked: true, cellSpacing: 30, cellSize: 30 };

/** How a grid's lines look (the workspace's): its main lines, its subdivisions, an isometric grid's verticals. */
export interface GridLook {
  main: { colour: string; type: LineType };
  sub: { colour: string; type: LineType };
  vertical: { colour: string; type: LineType };
}
export const GRID_LOOK: GridLook = { main: { colour: "#636363", type: "solid" }, sub: { colour: "#969696", type: "dashed" }, vertical: { colour: "#969696", type: "solid" } };

/** A painting's guides: across (`h`, their y) and down (`v`, their x). */
export interface GuidesConfig {
  show: boolean;
  snap: boolean;
  lock: boolean;
  h: number[];
  v: number[];
}
export const GUIDES_DEFAULTS: GuidesConfig = { show: false, snap: false, lock: false, h: [], v: [] };
export interface GuidesLook {
  colour: string;
  type: Exclude<LineType, "none">;
}
export const GUIDES_LOOK: GuidesLook = { colour: "#636363", type: "solid" };

/** What else snaps (the workspace's). The original has eight; its Orthogonal, Node, Extension, Intersection and Bounding Box are about vector
 *  shapes, which here are the app's own items on a vector layer, snapped by the app's own tools. */
export interface SnapConfig {
  imageBounds: boolean;
  imageCenter: boolean;
  toPixel: boolean;
}
export const SNAP_DEFAULTS: SnapConfig = { imageBounds: false, imageCenter: false, toPixel: false };
/** The pixel grid: drawn from this zoom in (2400 %), white at half opacity, as the original's. */
export const PIXEL_GRID_FROM = 24;
/** How near, in screen pixels, a point snaps; and a guide is taken hold of. */
export const SNAP_PX = 10;
export const GUIDE_REACH_PX = 16;

const num = (v: unknown, d: number, lo: number, hi: number): number => (typeof v === "number" && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d);
const bool = (v: unknown, d: boolean): boolean => (typeof v === "boolean" ? v : d);
const pair = (v: unknown, d: [number, number], lo: number, hi: number): [number, number] => (Array.isArray(v) && v.length === 2 ? [Math.round(num(v[0], d[0], lo, hi)), Math.round(num(v[1], d[1], lo, hi))] : [...d]);

/** A grid as kept (in a file, a command): what fits kept, the rest the original's defaults. */
export function readGrid(v: unknown): GridConfig {
  const o = (v && typeof v === "object" ? v : {}) as Record<string, unknown>, d = GRID_DEFAULTS;
  return {
    show: bool(o["show"], d.show), snap: bool(o["snap"], d.snap), type: o["type"] === "isoLegacy" || o["type"] === "iso" ? o["type"] : "rectangle",
    spacing: pair(o["spacing"], d.spacing, 1, 10000), xActive: bool(o["xActive"], d.xActive), yActive: bool(o["yActive"], d.yActive), spacingLocked: bool(o["spacingLocked"], d.spacingLocked),
    offsetActive: bool(o["offsetActive"], d.offsetActive), offset: pair(o["offset"], d.offset, -10000, 10000), offsetLocked: bool(o["offsetLocked"], d.offsetLocked),
    subdivision: Math.round(num(o["subdivision"], d.subdivision, 1, 100)),
    angleLeft: num(o["angleLeft"], d.angleLeft, 0, 89), angleRight: num(o["angleRight"], d.angleRight, 0, 89), angleLeftActive: bool(o["angleLeftActive"], d.angleLeftActive), angleRightActive: bool(o["angleRightActive"], d.angleRightActive), angleLocked: bool(o["angleLocked"], d.angleLocked),
    cellSpacing: Math.round(num(o["cellSpacing"], d.cellSpacing, 1, 1000)), cellSize: Math.round(num(o["cellSize"], d.cellSize, 1, 1000)),
  };
}
export function readGuides(v: unknown): GuidesConfig {
  const o = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
  const list = (x: unknown): number[] => (Array.isArray(x) ? x.filter((n): n is number => typeof n === "number" && Number.isFinite(n)).slice(0, 1000) : []);
  return { show: bool(o["show"], false), snap: bool(o["snap"], false), lock: bool(o["lock"], false), h: list(o["h"]), v: list(o["v"]) };
}

// ---- snapping

interface Hit {
  p: Pt;
  point: boolean;
}
/** Lines across (y) and down (x): a point near both is that point; near one, on that line (the original's line strategy). */
function lineSnap(p: Pt, across: readonly number[], down: readonly number[], reach: number): Hit | null {
  let y: number | null = null, x: number | null = null, dy = Infinity, dx = Infinity;
  for (const l of across) if (Math.abs(p[1] - l) < reach && Math.abs(p[1] - l) < dy) (dy = Math.abs(p[1] - l)), (y = l);
  for (const l of down) if (Math.abs(p[0] - l) < reach && Math.abs(p[0] - l) < dx) (dx = Math.abs(p[0] - l)), (x = l);
  if (x === null && y === null) return null;
  let q: [number, number] = [x ?? p[0], y ?? p[1]];
  if (Math.hypot(q[0] - p[0], q[1] - p[1]) > reach) q = dx < dy ? [q[0], p[1]] : [p[0], q[1]];
  return { p: q, point: x !== null && y !== null };
}
/** The nearest point of a rectangular grid's main lines: the crossing when near enough, else the line (the original's grid strategy). */
function gridSnap(p: Pt, g: GridConfig, reach: number): Hit | null {
  const off: readonly [number, number] = g.offsetActive ? g.offset : [0, 0], [sx, sy] = g.spacing;
  const near = (v: number, o: number, s: number): number => {
    const i = Math.trunc((v - o) / s + 1e-10);
    return Math.abs(o + i * s - v) > Math.abs(o + (i + 1) * s - v) ? o + (i + 1) * s : o + i * s;
  };
  const cx = near(p[0], off[0], sx), cy = near(p[1], off[1], sy), dx = Math.abs(cx - p[0]), dy = Math.abs(cy - p[1]);
  if (dx * dx + dy * dy < reach * reach) return { p: [cx, cy], point: true };
  if (dy < reach) return { p: [p[0], cy], point: false };
  if (dx < reach) return { p: [cx, p[1]], point: false };
  return null;
}

export interface SnapSources {
  grid: GridConfig;
  guides: GuidesConfig;
  snap: SnapConfig;
  width: number;
  height: number;
  /** Painting pixels per screen pixel × SNAP_PX: how near counts. */
  reach: number;
  /** A line a drag keeps to (a guide being moved snaps back to where it was). */
  extra?: { across: number[]; down: number[] };
}
/**
 * A point snapped as the original's snap guide does: each source that snaps offers a place, a point before a line, then the nearest wins.
 * `off` (Shift held): it stays where it is.
 */
/** The middle of the stage, where the view's centre is drawn: on a whole screen pixel, so a painting at 100 % is drawn sharp (never
 *  across half pixels) whatever the stage's size; the view, its rulers and picking all take it from here. */
export function stageMid(r: { width: number; height: number }, dpr = window.devicePixelRatio || 1): [number, number] {
  return [Math.round((r.width / 2) * dpr) / dpr, Math.round((r.height / 2) * dpr) / dpr];
}

export function snapPoint(p: Pt, s: SnapSources, off = false): Pt {
  if (off) return p;
  const hits: Hit[] = [];
  const add = (h: Hit | null): void => void (h && hits.push(h));
  // (the grid snaps when its Snap to grid is on, whatever else is)
  if (s.grid.snap && s.grid.type === "rectangle") add(gridSnap(p, s.grid, s.reach));
  if (s.guides.snap) add(lineSnap(p, s.guides.h, s.guides.v, s.reach));
  if (s.snap.imageBounds) add(lineSnap(p, [0, s.height], [0, s.width], s.reach));
  if (s.snap.imageCenter) add(lineSnap(p, [s.height / 2], [s.width / 2], s.reach));
  if (s.snap.toPixel) add({ p: [Math.round(p[0]), Math.round(p[1])], point: true });
  if (s.extra) add(lineSnap(p, s.extra.across, s.extra.down, s.reach));
  let best: Hit | null = null, bd = Infinity;
  for (const h of hits) {
    const d = (h.p[0] - p[0]) ** 2 + (h.p[1] - p[1]) ** 2;
    if (!best || (h.point && !best.point) || (h.point === best.point && d < bd)) (best = h), (bd = d);
  }
  return best ? best.p : p;
}

/** The guide within reach (painting px) of a point: across or down, and which; null: none. */
export function guideAt(g: GuidesConfig, p: Pt, reach: number): { dir: "h" | "v"; i: number } | null {
  let best: { dir: "h" | "v"; i: number } | null = null, bd = reach;
  g.h.forEach((y, i) => void (Math.abs(p[1] - y) < bd && ((bd = Math.abs(p[1] - y)), (best = { dir: "h", i }))));
  g.v.forEach((x, i) => void (Math.abs(p[0] - x) < bd && ((bd = Math.abs(p[0] - x)), (best = { dir: "v", i }))));
  return best;
}

// ---- the grid's lines

export interface GridLine {
  a: Pt;
  b: Pt;
  kind: "main" | "sub" | "vertical";
}
/**
 * The grid's lines over a painting of `w` × `h`, seen at `scale` screen pixels a painting pixel, inside `box` (what shows), as the original
 * draws them: a rectangular grid thinned by powers of its subdivision (or 2) until a cell is more than 3 screen pixels; isometric grids at
 * their two angles, the new one with its subdivisions and verticals.
 */
export function gridLines(g: GridConfig, w: number, h: number, scale: number, box: { x0: number; y0: number; x1: number; y1: number }): GridLine[] {
  const out: GridLine[] = [];
  const x1 = Math.max(0, box.x0), y1 = Math.max(0, box.y0), x2 = Math.min(w, box.x1), y2 = Math.min(h, box.y1);
  if (x2 <= x1 || y2 <= y1) return out;
  if (g.type === "rectangle") {
    let coeff = 1, sub = g.subdivision;
    const eff = Math.min(g.spacing[0], g.spacing[1]);
    while (Math.floor(scale * coeff * eff) <= 3) {
      if (sub > 1) (coeff = sub), (sub = 1);
      else coeff *= 2;
      if (coeff > 32768) return out;
    }
    const off: readonly [number, number] = g.offsetActive ? g.offset : [0, 0];
    if (g.xActive) {
      const step = coeff * g.spacing[0];
      for (let i = Math.ceil((x1 - off[0]) / step); i <= Math.floor((x2 - off[0]) / step); i++) out.push({ a: [off[0] + i * step, y1], b: [off[0] + i * step, y2], kind: i % sub === 0 ? "main" : "sub" });
    }
    if (g.yActive) {
      const step = coeff * g.spacing[1];
      for (let i = Math.ceil((y1 - off[1]) / step); i <= Math.floor((y2 - off[1]) / step); i++) out.push({ a: [x1, off[1] + i * step], b: [x2, off[1] + i * step], kind: i % sub === 0 ? "main" : "sub" });
    }
    return out;
  }
  const rad = (d: number): number => (d * Math.PI) / 180, most = 20000;
  if (g.type === "isoLegacy") {
    const ox = g.offsetActive ? g.offset[0] : 0, oy = g.offsetActive ? g.offset[1] : 0;
    if (g.angleLeftActive) {
      const sp = g.angleLeft > 0 ? g.cellSpacing / Math.cos(rad(g.angleLeft)) : g.cellSpacing, len = Math.tan(rad(g.angleLeft)) * w;
      let c = Math.floor(-(ox + oy) / sp), fy = 0;
      for (let n = 0; fy < h && n < most; n++, c++) {
        const y = c * sp + oy + ox;
        fy = y - len;
        out.push({ a: [0, y], b: [w, fy], kind: "main" });
      }
    }
    if (g.angleRightActive) {
      const sp = g.angleRight > 0 ? g.cellSpacing / Math.cos(rad(g.angleRight)) : g.cellSpacing, len = Math.tan(rad(g.angleRight)) * w;
      const hi = -len, add = Math.ceil(hi / sp) * sp - hi;
      let c = Math.floor(-(oy - ox) / sp), fy = 0;
      for (let n = 0; fy < h && n < most; n++, c++) {
        const y = c * sp + oy - ox + add;
        fy = y - len;
        out.push({ a: [w, y], b: [0, fy], kind: "main" });
      }
    }
    return out;
  }
  // (the new isometric grid: the original's cached sizes from its two angles and cell size)
  const tanR = Math.tan(rad(g.angleRight)), tanL = Math.tan(rad(g.angleLeft)), cosR = Math.cos(rad(g.angleRight)), cosL = Math.cos(rad(g.angleLeft));
  const cellR = g.cellSize * (Math.sin(rad(g.angleLeft)) + cosL * tanR), cellL = g.cellSize * (Math.sin(rad(g.angleRight)) + cosR * tanL);
  const offRX = g.angleRight > 0 ? g.offset[0] * tanR : g.offset[0];
  const ox = g.offsetActive ? offRX : 0, oy = g.offsetActive ? g.offset[1] : 0;
  const side = (cell: number, tan: number, sign: 1 | -1, fromRight: boolean): void => {
    const len = tan * w, hi = -len, first = Math.ceil(hi / cell) * cell, add = first - hi;
    let k = Math.ceil(hi / cell), y = first + oy + sign * ox + add, fy = 0;
    for (let n = 0; fy < h && n < most; n++, k++, y += cell) {
      fy = y - len;
      out.push({ a: fromRight ? [w, y] : [0, y], b: fromRight ? [0, fy] : [w, fy], kind: Math.abs(k) % g.subdivision === 0 ? "main" : "sub" });
    }
  };
  if (cellL > 0 && g.angleLeftActive) side(cellL, tanL, 1, false);
  if (cellR > 0 && g.angleRightActive) side(cellR, tanR, -1, true);
  const vs = g.angleRight === g.angleLeft ? (g.subdivision * g.cellSize * (cosL + cosR)) / 2 : 0;
  if (vs > 0) {
    let px = w / (2 * vs);
    px = (g.offsetActive ? g.offset[0] : 0) + (px - Math.floor(px)) * vs;
    px -= vs * Math.floor(px / vs);
    for (let n = 0; px <= x2 && n < most; n++, px += vs) if (px > x1) out.push({ a: [px, y1], b: [px, y2], kind: "vertical" });
  }
  return out;
}

/** A line's dash, in screen pixels, as the original's pens: the grid's dashes of 5 and 5, the guides' of 4 and 2, dots of 1 and 2, or none. */
export const dashOf = (t: LineType, guide = false): number[] => (t === "dashed" ? (guide ? [4, 2] : [5, 5]) : t === "dotted" ? [1, 2] : []);

/** The undo step's name for guides moved from `a` to `b`, as the original's: Add Guide, Remove Guide, or Edit Guides. */
export function guidesTitle(a: { h: readonly number[]; v: readonly number[] }, b: { h: readonly number[]; v: readonly number[] }): string {
  const diff = (x: readonly number[], y: readonly number[]): "same" | "one" | "add" | "remove" | "other" => {
    if (x.length === y.length) {
      const n = x.filter((v, i) => v !== y[i]).length;
      return n === 0 ? "same" : n === 1 ? "one" : "other";
    }
    if (y.length - x.length === 1) return x.every((v, i) => v === y[i]) ? "add" : "other";
    if (x.length - y.length === 1) {
      const i = x.findIndex((v, k) => v !== y[k]);
      return [...x.slice(0, i < 0 ? x.length - 1 : i), ...x.slice((i < 0 ? x.length - 1 : i) + 1)].every((v, k) => v === y[k]) ? "remove" : "other";
    }
    return "other";
  };
  const dh = diff(a.h, b.h), dv = diff(a.v, b.v), one = (d: string): boolean => d !== "same";
  if (one(dh) && one(dv)) return "Edit Guides";
  const d = one(dh) ? dh : dv;
  return d === "add" ? "Add Guide" : d === "remove" ? "Remove Guide" : "Edit Guides";
}
