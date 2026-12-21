/**
 * The Crop tool's rectangle, as the original keeps it: made by a drag, then each of its eight handles (or its inside) dragged, with its
 * width, height or ratio fixed if you like, growing from its middle (Center), and kept inside the painting unless it may grow past it
 * (Grow); the guides drawn over it (Thirds, Fifths, Passport photo, Crosshair); and where a pointer is on it.
 */
import type { PaintSetting } from "./tool-options";

/** A rectangle in whole painting px; its width and height may be below 0 while it is dragged. */
export interface IRect {
  x: number;
  y: number;
  w: number;
  h: number;
}
export type Handle = "none" | "upperLeft" | "upperRight" | "lowerLeft" | "lowerRight" | "upper" | "lower" | "left" | "right" | "inside" | "creation";

/** Rounding as the original's: halves up (-2.5 to -2). */
export const qRound = (v: number): number => Math.floor(v + 0.5);
const copysign = (a: number, b: number): number => (b < 0 ? -Math.abs(a) : Math.abs(a));

/** The rectangle turned the right way round. */
export function normalized(r: IRect): IRect {
  const o = { ...r };
  if (o.w < 0) (o.x += o.w), (o.w = -o.w);
  if (o.h < 0) (o.y += o.h), (o.h = -o.h);
  return o;
}
/** Where two rectangles overlap (empty: 0 × 0). */
export function intersect(a: IRect, b: IRect): IRect {
  const p = normalized(a), q = normalized(b);
  const x0 = Math.max(p.x, q.x), y0 = Math.max(p.y, q.y), x1 = Math.min(p.x + p.w, q.x + q.w), y1 = Math.min(p.y + p.h, q.y + q.h);
  return x1 <= x0 || y1 <= y0 ? { x: 0, y: 0, w: 0, h: 0 } : { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

export class ConstrainedRect {
  private r: IRect = { x: 0, y: 0, w: 0, h: 0 };
  /** The painting's bounds. */
  crop: IRect = { x: 0, y: 0, w: 0, h: 0 };
  centered = false;
  canGrow = true;
  private ratioValue = 1;
  private wLocked = false;
  private hLocked = false;
  private rLocked = false;

  get rect(): IRect {
    return normalized(this.r);
  }
  get ratio(): number {
    return Math.abs(this.ratioValue);
  }
  get widthLocked(): boolean {
    return this.wLocked;
  }
  get heightLocked(): boolean {
    return this.hLocked;
  }
  get ratioLocked(): boolean {
    return this.rLocked;
  }
  setWidthLocked(v: boolean): void {
    this.wLocked = v;
    this.rLocked &&= !(this.wLocked || this.hLocked);
  }
  setHeightLocked(v: boolean): void {
    this.hLocked = v;
    this.rLocked &&= !(this.wLocked || this.hLocked);
  }
  setRatioLocked(v: boolean): void {
    this.rLocked = v;
    this.wLocked &&= !this.rLocked;
    this.hLocked &&= !this.rLocked;
  }
  private storeRatio(w: number, h: number): void {
    this.ratioValue = Math.abs(w / h);
  }
  setRectInitial(r: IRect): void {
    this.r = { ...r };
    if (!this.rLocked) this.storeRatio(r.w, r.h);
  }
  normalize(): void {
    this.setRectInitial(normalized(this.r));
  }
  private wFromH(h: number, ratio: number, oldW: number): number {
    return copysign(qRound(h * ratio), oldW);
  }
  private hFromW(w: number, ratio: number, oldH: number): number {
    return copysign(qRound(w / ratio), oldH);
  }

  /** A handle dragged `offset` px from where it was in `old`. */
  moveHandle(handle: Handle, offset: readonly [number, number], old: IRect): void {
    let sw = old.w, sh = old.h, ox = old.x, oy = old.y;
    let xs = 1, ys = 1, xo = 1, yo = 1, base = 1, moveOnly = false;
    switch (handle) {
      case "upperLeft": [xs, ys, xo, yo] = [-1, -1, -1, -1]; break;
      case "upperRight": [xs, ys, xo, yo] = [1, -1, 0, -1]; break;
      case "creation": base = 0; [xs, ys, xo, yo] = [1, 1, 0, 0]; break;
      case "lowerRight": [xs, ys, xo, yo] = [1, 1, 0, 0]; break;
      case "lowerLeft": [xs, ys, xo, yo] = [-1, 1, -1, 0]; break;
      case "upper": [xs, ys, xo, yo] = [0, -1, -0.5, -1]; break;
      case "right": [xs, ys, xo, yo] = [1, 0, 0, -0.5]; break;
      case "lower": [xs, ys, xo, yo] = [0, 1, -0.5, 0]; break;
      case "left": [xs, ys, xo, yo] = [-1, 0, -1, -0.5]; break;
      case "inside": moveOnly = true; break;
      default: break;
    }
    let nw = sw, nh = sh;
    if (!moveOnly) {
      const cc = this.centered ? 2 : 1;
      if (this.centered) (xo = -0.5), (yo = -0.5);
      const dw = offset[0] * xs * cc, dh = offset[1] * ys * cc;
      const tw = base * sw + dw, th = base * sh + dh;
      const widthPreferable = Math.abs(tw) > Math.abs(th * this.ratioValue);
      if (this.rLocked) {
        if ((widthPreferable && xs !== 0) || ys === 0) {
          nw = tw;
          nh = this.hFromW(nw, this.ratioValue, th);
        } else if ((!widthPreferable && ys !== 0) || xs === 0) {
          nh = th;
          nw = this.wFromH(nh, this.ratioValue, tw);
        }
        if (!this.canGrow && Math.abs(nw) > this.crop.w) {
          nw = this.crop.w;
          nh = this.hFromW(nw, this.ratioValue, nh);
        }
        if (!this.canGrow && Math.abs(nh) > this.crop.h) {
          nh = this.crop.h;
          nw = this.wFromH(nh, this.ratioValue, nw);
        }
      } else if (this.wLocked && this.hLocked) {
        nw = copysign(nw, tw);
        nh = copysign(nh, th);
      } else if (this.wLocked) {
        nw = copysign(nw, tw);
        nh = th;
        this.storeRatio(nw, nh);
      } else if (this.hLocked) {
        nh = copysign(nh, th);
        nw = tw;
        this.storeRatio(nw, nh);
      } else {
        nw = tw;
        nh = th;
        this.storeRatio(nw, nh);
      }
      ox = old.x + Math.trunc((nw - base * sw) * xo);
      oy = old.y + Math.trunc((nh - base * sh) * yo);
    } else {
      ox = old.x + offset[0];
      oy = old.y + offset[1];
    }
    const prev = [ox, oy];
    if (!this.canGrow) {
      if (ox + nw > this.crop.w) ox = this.crop.w - nw;
      if (oy + nh > this.crop.h) oy = this.crop.h - nh;
      if (ox < this.crop.x) ox = this.crop.x;
      if (oy < this.crop.y) oy = this.crop.y;
    }
    if (!this.rLocked && !moveOnly) [ox, oy] = prev as [number, number];
    this.r = { x: ox, y: oy, w: nw, h: nh };
    if (!this.canGrow) {
      this.r = intersect(this.r, this.crop);
      if (this.rLocked && this.r.h) {
        if (this.r.w / this.r.h > this.ratioValue) this.r.w = this.wFromH(this.r.h, this.ratioValue, this.r.w);
        else this.r.h = this.hFromW(this.r.w, this.ratioValue, this.r.h);
      }
    }
  }

  /** The point a handle snaps the pointer to when its drag begins (a corner or an edge of the rectangle). */
  snapPoint(handle: Handle, at: readonly [number, number]): [number, number] {
    const r = this.r, p: [number, number] = [at[0], at[1]];
    switch (handle) {
      case "upperLeft": return [r.x, r.y];
      case "upperRight": return [r.x + r.w, r.y];
      case "lowerRight": return [r.x + r.w, r.y + r.h];
      case "lowerLeft": return [r.x, r.y + r.h];
      case "upper": return [p[0], r.y];
      case "right": return [r.x + r.w, p[1]];
      case "lower": return [p[0], r.y + r.h];
      case "left": return [r.x, p[1]];
      default: return p;
    }
  }

  setOffset(x: number, y: number): void {
    let n: IRect = { ...this.r, x, y };
    if (!this.canGrow) n = intersect(n, this.crop);
    if (n.w > 0 && n.h > 0) this.r = n;
  }
  private assign(w: number, h: number): void {
    if (this.centered) {
      this.r.x -= qRound((w - this.r.w) / 2);
      this.r.y -= qRound((h - this.r.h) / 2);
    }
    this.r.w = w;
    this.r.h = h;
    if (!this.canGrow) this.r = intersect(this.r, this.crop);
  }
  setRatio(v: number): void {
    if (v < 1e-7 || v > 1e7) return;
    let w = this.r.w, h = this.r.h;
    if (this.wLocked && this.hLocked) this.setHeightLocked(false);
    this.ratioValue = v;
    if (!this.wLocked && !this.hLocked) {
      w = qRound(Math.sqrt(this.r.w * this.r.h * v));
      h = qRound(w / v);
    } else if (this.wLocked) h = Math.trunc(w / v);
    else if (this.hLocked) w = Math.trunc(h * v);
    this.assign(w, h);
  }
  setWidth(v: number): void {
    const w = Math.max(0, Math.round(v));
    let h = this.r.h;
    if (this.rLocked) h = Math.trunc(w / this.ratioValue);
    else this.storeRatio(w, h);
    this.assign(w, h);
  }
  setHeight(v: number): void {
    const h = Math.max(0, Math.round(v));
    let w = this.r.w;
    if (this.rLocked) w = Math.trunc(h * this.ratioValue);
    else this.storeRatio(w, h);
    this.assign(w, h);
  }
}

/** The handle (or the inside) under a point of the screen, for a rectangle on the screen; handles are `size` px squares. */
export function handleAt(r: { x: number; y: number; w: number; h: number }, x: number, y: number, size = 13): Handle {
  const s = size / 2;
  const hit = (cx: number, cy: number): boolean => x >= cx - s && x < cx + s && y >= cy - s && y < cy + s;
  const l = r.x, t = r.y, rr = r.x + r.w, b = r.y + r.h, mx = r.x + r.w / 2, my = r.y + r.h / 2;
  if (hit(l, t)) return "upperLeft";
  if (hit(l, b)) return "lowerLeft";
  if (hit(rr, t)) return "upperRight";
  if (hit(rr, b)) return "lowerRight";
  if (hit(mx, t)) return "upper";
  if (hit(mx, b)) return "lower";
  if (hit(l, my)) return "left";
  if (hit(rr, my)) return "right";
  if (x >= l && x < rr && y >= t && y < b) return "inside";
  return "none";
}

/** The eight handles' middles on a rectangle. */
export const handleCentres = (r: { x: number; y: number; w: number; h: number }): Array<[number, number]> => [
  [r.x, r.y], [r.x + r.w, r.y], [r.x, r.y + r.h], [r.x + r.w, r.y + r.h], [r.x + r.w / 2, r.y], [r.x + r.w / 2, r.y + r.h], [r.x, r.y + r.h / 2], [r.x + r.w, r.y + r.h / 2],
];

/** The guides over the rectangle: Thirds, Fifths, Passport photo (a face's place, as passport photos have it) or Crosshair. */
export const DECORATIONS = ["none", "thirds", "fifths", "passport", "crosshair"] as const;
export type Decoration = (typeof DECORATIONS)[number];
export function decorationLines(d: Decoration, r: { x: number; y: number; w: number; h: number }): Array<[number, number, number, number]> {
  const W = r.w, H = r.h, out: Array<[number, number, number, number]> = [];
  const across = (f: number): void => void out.push([r.x, r.y + f * H, r.x + W, r.y + f * H]);
  const down = (f: number): void => void out.push([r.x + f * W, r.y, r.x + f * W, r.y + H]);
  if (d === "thirds") [0.3333, 0.6666].forEach((f) => (across(f), down(f)));
  else if (d === "fifths") [0.2, 0.4, 0.6, 0.8].forEach((f) => (across(f), down(f)));
  else if (d === "crosshair") (across(0.5), down(0.5));
  else if (d === "passport") {
    // (the photo's height is 45/35 of its width: the chin and crown lines, the eyes' and the face's sides, all as parts of the width)
    const k = (fx: number, fy: number, gx: number, gy: number): void => void out.push([r.x + fx * W, r.y + fy * W, r.x + gx * W, r.y + gy * W]);
    k(0, 45 / 35, 1, 45 / 35);
    k(0.2, 5 / 35, 0.8, 5 / 35);
    k(0.2, 40 / 35, 0.8, 40 / 35);
    k(0.25, 7 / 35, 0.75, 7 / 35);
    k(0.25, 38 / 35, 0.75, 38 / 35);
    out.push([r.x + (35 / 45) * H, r.y, r.x + (35 / 45) * H, r.y + H]);
  }
  return out;
}

/** The Crop tool's options kept for the workspace, as the original keeps them: Center, Grow, the decoration and what a crop applies to. */
export interface CropOptions {
  center: boolean;
  grow: boolean;
  decoration: Decoration;
  type: "image" | "layer";
}
export const CROP_DEFAULTS: CropOptions = { center: false, grow: true, decoration: "thirds", type: "image" };
export function cleanCrop(o: Partial<Record<keyof CropOptions, unknown>> | undefined): CropOptions {
  const v = o ?? {}, d = CROP_DEFAULTS;
  return {
    center: typeof v.center === "boolean" ? v.center : d.center,
    grow: typeof v.grow === "boolean" ? v.grow : d.grow,
    decoration: (DECORATIONS as readonly unknown[]).includes(v.decoration) ? (v.decoration as Decoration) : d.decoration,
    type: v.type === "layer" ? "layer" : "image",
  };
}

/** Its rows in Tool Options, with the original's names, ranges and tooltips (the rectangle's place and size are the rectangle's own). */
export const CROP_ROWS: readonly PaintSetting[] = [
  { k: "cropX", t: "range", label: "X", min: -30000, max: 30000, step: 1, def: 0, usual: [0, 4000], tip: "Horizontal Position", exp: 3 },
  { k: "cropY", t: "range", label: "Y", min: -30000, max: 30000, step: 1, def: 0, usual: [0, 4000], tip: "Vertical Position", exp: 3 },
  { k: "cropW", t: "range", label: "Width", min: 0, max: 30000, step: 1, def: 0, usual: [0, 4000], tip: "Width", exp: 3 },
  { k: "cropH", t: "range", label: "Height", min: 0, max: 30000, step: 1, def: 0, usual: [0, 4000], tip: "Height", exp: 3 },
  { k: "cropRatio", t: "range", label: "Ratio", min: 0, max: 99.99, step: 0.1, def: 1, usual: [0, 10], tip: "Aspect ratio", exp: 3 },
  { k: "center", t: "toggle", label: "Center", def: false, tip: "Resize keeping center fixed" },
  { k: "grow", t: "toggle", label: "Grow", def: true, tip: "Allow growing the image by dragging outside its bounds" },
  { k: "type", t: "choice", label: "Applies to", def: "image", opts: [["image", "Image"], ["layer", "Layer"]] },
  { k: "decoration", t: "choice", label: "Decoration", def: "thirds", opts: [["none", "None"], ["thirds", "Thirds"], ["fifths", "Fifths"], ["passport", "Passport photo"], ["crosshair", "Crosshair"]] },
];
