/**
 * The kinds of blur besides the usual soft one, and pixelate (ADR 0189). A soft blur is the canvas's own filter; these are made from copies of the
 * layer laid over each other on the graphics card (shifted along a line, scaled out from the middle, or turned round it), each the average of what
 * came before, then softened a little so the copies do not show as steps. Nothing is read back from the graphics card.
 */
import type { Adjust, BlurType } from "../doc/adjust";

const scratch: HTMLCanvasElement[] = [];
function layer(i: number, w: number, h: number): CanvasRenderingContext2D {
  const c = (scratch[i] ??= document.createElement("canvas"));
  c.width = w; // (also clears it)
  c.height = h;
  return c.getContext("2d")!;
}

/** Most copies laid over each other: enough for a smooth streak, few enough to stay quick. */
const MAX_COPIES = 40;

export interface Box { x0: number; y0: number; x1: number; y1: number }
/** How many blurs, each softer than the last, a blur to one side is made of. */
const SIDE_STEPS = 7;
/**
 * `src` sharp on one side of `box` (or soft by the share `near`) and as soft as `sigma` on the other, along `rad`: blurs of growing softness,
 * each shown in its own band, the bands fading into each other so that everywhere they add up to one whole.
 */
function sideBlur(src: HTMLCanvasElement, sigma: number, near: number, rad: number, box: Box): HTMLCanvasElement {
  const w = src.width, h = src.height, out = layer(1, w, h), ux = Math.cos(rad), uy = Math.sin(rad), cx = (box.x0 + box.x1) / 2, cy = (box.y0 + box.y1) / 2;
  const half = (Math.abs(ux) * (box.x1 - box.x0) + Math.abs(uy) * (box.y1 - box.y0)) / 2, at = 1 / (SIDE_STEPS - 1);
  out.globalCompositeOperation = "lighter";
  for (let k = 0; k < SIDE_STEPS; k++) {
    const g = layer(0, w, h), s = sigma * (near + (1 - near) * k * at);
    if (s > 0.05) g.filter = `blur(${s.toFixed(2)}px)`;
    g.drawImage(src, 0, 0);
    g.filter = "none";
    const band = g.createLinearGradient(cx - ux * half, cy - uy * half, cx + ux * half, cy + uy * half);
    if (k > 0) band.addColorStop((k - 1) * at, "rgba(0,0,0,0)");
    band.addColorStop(Math.min(1, k * at), "#000");
    if (k < SIDE_STEPS - 1) band.addColorStop(Math.min(1, (k + 1) * at), "rgba(0,0,0,0)");
    g.globalCompositeOperation = "destination-in";
    g.fillStyle = band;
    g.fillRect(0, 0, w, h);
    out.drawImage(g.canvas, 0, 0);
  }
  return out.canvas;
}

/**
 * `src` blurred by `type`, as wide as a soft blur of standard deviation `sigma` (px) spreads (about 6 sigma end to end): a motion blur along
 * `angle` (degrees), a zoom blur out from the middle, a spin blur round it. Returns a canvas of the same size (one of this module's own).
 */
export function typedBlur(src: HTMLCanvasElement, type: BlurType, sigma: number, o: Pick<Adjust, "blurAngle" | "blurOffset" | "blurQuality" | "blurCenterX" | "blurCenterY" | "blurNear"> = {}, /** Where the whole object is on `src` (px), when it is not all of it. */ box?: Box): HTMLCanvasElement {
  const w = src.width, h = src.height;
  if (type === "side") return sideBlur(src, sigma, (o.blurNear ?? 0) / 100, ((o.blurAngle ?? 0) * Math.PI) / 180, box ?? { x0: 0, y0: 0, x1: w, y1: h });
  const len = 6 * sigma;
  const half = Math.max(1, Math.max(w, h) / 2);
  // (Quality: fewer or more copies than the usual, ADR 0190)
  const q = 2 ** ((o.blurQuality ?? 0) / 50);
  const n = Math.max(4, Math.min(MAX_COPIES * 4, Math.ceil(Math.max(6, Math.min(MAX_COPIES, Math.ceil(len / 2))) * q)));
  const g = layer(0, w, h);
  // (Centre: the middle of a zoom or spin, a share of half the layer from its middle)
  const cx = w / 2 + ((o.blurCenterX ?? 0) / 100) * (w / 2), cy = h / 2 + ((o.blurCenterY ?? 0) / 100) * (h / 2);
  const rad = ((o.blurAngle ?? 0) * Math.PI) / 180;
  const shift = (o.blurOffset ?? 0) / 200; // (Offset: the streak behind or ahead of the picture instead of on both sides)
  for (let k = 0; k < n; k++) {
    const f = k / (n - 1) - 0.5 + shift; // (from -½ to ½ of the streak, moved by the offset)
    g.globalAlpha = 1 / (k + 1); // (each copy the average of those before it)
    if (type === "motion") g.setTransform(1, 0, 0, 1, Math.cos(rad) * len * f, Math.sin(rad) * len * f);
    else if (type === "zoom") {
      const s = 1 + Math.min(1, len / half) * (f + 0.5); // (outward only: the middle stays where it is)
      g.setTransform(s, 0, 0, s, cx - cx * s, cy - cy * s);
    } else {
      const t = Math.min(Math.PI / 2, len / half) * f;
      const c = Math.cos(t), si = Math.sin(t);
      g.setTransform(c, si, -si, c, cx - c * cx + si * cy, cy - si * cx - c * cy);
    }
    g.drawImage(src, 0, 0);
  }
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.globalAlpha = 1;
  // (softened by the step between copies, so the streak is smooth)
  const out = layer(1, w, h);
  const step = len / n;
  if (step > 0.5) out.filter = `blur(${(step / 2).toFixed(2)}px)`;
  out.drawImage(g.canvas, 0, 0);
  out.filter = "none";
  return out.canvas;
}

/**
 * `c` made of square cells `cell` px wide (each one colour): drawn small with no smoothing, then large again; `dots`: each cell a round dot.
 * `at`: where `c`'s first pixel is from where the cells start (px of `c`), so that any part of a larger picture made apart (a strip of it
 * uncovered by a pan, B30) has its cells where the whole one has them; without it the cells are stretched to fill `c` exactly.
 */
export function pixelateInto(c: HTMLCanvasElement, cell: number, dots = false, at?: { x: number; y: number }): void {
  if (!(cell >= 2)) return;
  const w = c.width, h = c.height;
  const fx = at ? Math.floor(at.x / cell) * cell - at.x : 0, fy = at ? Math.floor(at.y / cell) * cell - at.y : 0; // (where the first cell starts in `c`)
  const sw = Math.max(1, at ? Math.ceil((w - fx) / cell) : Math.round(w / cell)), sh = Math.max(1, at ? Math.ceil((h - fy) / cell) : Math.round(h / cell));
  const cw = at ? cell : w / sw, ch = at ? cell : h / sh; // (a cell's size in `c`)
  const small = layer(2, sw, sh);
  small.imageSmoothingEnabled = true;
  small.imageSmoothingQuality = "high";
  small.drawImage(c, fx, fy, sw * cw, sh * ch, 0, 0, sw, sh);
  const g = c.getContext("2d")!;
  g.save();
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.clearRect(0, 0, w, h);
  g.imageSmoothingEnabled = false;
  g.drawImage(small.canvas, 0, 0, sw, sh, fx, fy, sw * cw, sh * ch);
  if (dots) {
    // (round cells: a dot in each, the rest cleared; one pattern stretched to the cells, so it is one draw however many there are)
    const DOT = 64;
    const d = layer(3, DOT, DOT);
    d.beginPath();
    d.arc(DOT / 2, DOT / 2, DOT * 0.46, 0, Math.PI * 2);
    d.fill();
    const pat = g.createPattern(d.canvas, "repeat");
    if (pat) {
      pat.setTransform(new DOMMatrix().translate(fx, fy).scale(cw / DOT, ch / DOT));
      g.globalCompositeOperation = "destination-in";
      g.fillStyle = pat;
      g.fillRect(0, 0, w, h);
    }
  }
  g.restore();
}

/** A pixelate cell (px) for a pixelate of `amount` (0 to 100) on an object `ref` px across: at 100 a tenth of it. */
export const pixelCell = (amount: number, ref: number): number => (amount / 100) * 0.1 * ref;
