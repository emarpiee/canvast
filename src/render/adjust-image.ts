/**
 * A raster source with the adjustments of its instance applied (ADR 0118), made once per source and set of numbers and kept: moving,
 * zooming and turning draw the kept copy. The colour part is `adjustPixel` over every pixel; blur uses the canvas's own filter; sharpen
 * is a 3 x 3 unsharp mask; grain is the same noise on every draw (it is fixed to the pixel, not to the time).
 */
import { grainSizePx, sharpenRadiusPx } from "./adjust-filter";
import { type Box, pixelCell, pixelateInto, typedBlur } from "./blur-types";
import { surfaceInto } from "./surface";
import type { Adjust } from "../doc/adjust";
import type { ImageObject } from "../doc/model";
import { adjustKey, cropOf, isLayerColourNeutral, layersOf, prepare } from "../doc/adjust";
import type { RasterSource } from "./draw-objects";

/** Beyond this many pixels a source is adjusted at a smaller size (this many pixels): adjusting all of a big picture's pixels would stall a frame and hold too much memory. */
const MAX_PIXELS = 8_000_000;
const KEEP = 6;
const cache = new WeakMap<object, Map<string, HTMLCanvasElement>>();

const hash = (x: number, y: number): number => {
  let h = (Math.imul(x | 0, 0x27d4eb2d) ^ Math.imul(y | 0, 0x165667b1)) >>> 0;
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35) >>> 0;
  return ((h ^ (h >>> 16)) >>> 0) / 0xffffffff - 0.5;
};

/** One layer of a stack without the ones after it. */
const single = (l: Adjust): Adjust => {
  const { next: _n, ...rest } = l;
  return rest;
};

/** Each pixel's average over a square `r` px each way (two passes, a running sum: as quick for a wide radius as a narrow one). */
function boxBlur(d: Uint8ClampedArray, w: number, h: number, r: number): Float32Array {
  const tmp = new Float32Array(d.length), out = new Float32Array(d.length);
  for (let y = 0; y < h; y++) {
    for (let ch = 0; ch < 3; ch++) {
      let sum = 0;
      for (let x = -r; x <= r; x++) sum += d[(y * w + Math.min(w - 1, Math.max(0, x))) * 4 + ch]!;
      for (let x = 0; x < w; x++) {
        tmp[(y * w + x) * 4 + ch] = sum / (2 * r + 1);
        sum += d[(y * w + Math.min(w - 1, x + r + 1)) * 4 + ch]! - d[(y * w + Math.max(0, x - r)) * 4 + ch]!;
      }
    }
  }
  for (let x = 0; x < w; x++) {
    for (let ch = 0; ch < 3; ch++) {
      let sum = 0;
      for (let y = -r; y <= r; y++) sum += tmp[(Math.min(h - 1, Math.max(0, y)) * w + x) * 4 + ch]!;
      for (let y = 0; y < h; y++) {
        out[(y * w + x) * 4 + ch] = sum / (2 * r + 1);
        sum += tmp[(Math.min(h - 1, y + r + 1) * w + x) * 4 + ch]! - tmp[(Math.max(0, y - r) * w + x) * 4 + ch]!;
      }
    }
  }
  return out;
}

/** Draw into `c` what `draw` paints, adjusted: blur while drawing, then the colour of every pixel, sharpening and grain. */
/** `ref`: the size (px) a blur of 100 % is 2 % of; default the longer side of `c` (a shape passes its own, so blur does not depend on what part of it is drawn). */
/** `at`: where `c`'s first pixel is from where grain and pixel cells start (see `pixelateInto`); none: from `c`'s corner. */
export function adjustInto(c: HTMLCanvasElement, draw: (g: CanvasRenderingContext2D) => void, a: Adjust, ref?: number, at?: { x: number; y: number }, /** Where the whole object is on `c` (px) and how far it is turned; none: it is all of `c`, upright. */ whole?: Box & { turn: number }): boolean {
  // a stack: the first layer is made from the picture, each next one from the result before it
  const layers = layersOf(a);
  if (layers.length > 1) {
    if (!adjustInto(c, draw, single(layers[0]!), ref, at, whole)) return false;
    for (const l of layers.slice(1)) {
      const prev = document.createElement("canvas");
      prev.width = c.width;
      prev.height = c.height;
      prev.getContext("2d")!.drawImage(c, 0, 0);
      c.getContext("2d")!.clearRect(0, 0, c.width, c.height);
      if (!adjustInto(c, (g) => g.drawImage(prev, 0, 0), single(l), ref, at, whole)) return false;
    }
    return true;
  }
  const g = c.getContext("2d", { willReadFrequently: true });
  if (!g) return false;
  const w = c.width, h = c.height;
  const sigma = ((a.blur ?? 0) / 100) * 0.02 * (ref ?? Math.max(w, h));
  if (a.blur && !a.blurType) g.filter = `blur(${sigma.toFixed(2)}px)`;
  draw(g);
  g.filter = "none";
  if (a.blur && a.blurType) {
    // (a blur of another type, ADR 0189: from copies of what was drawn)
    const blurred = typedBlur(c, a.blurType, sigma, a, whole);
    g.clearRect(0, 0, w, h);
    g.drawImage(blurred, 0, 0);
  }
  const img = g.getImageData(0, 0, w, h);
  const d = img.data;
  const colour = !isLayerColourNeutral(a);
  if (colour) {
    const px = prepare(a);
    for (let i = 0; i < d.length; i += 4) if (d[i + 3] !== 0) px(d, i);
  }
  if (a.sharpen && a.sharpenRadius) {
    // a wider sharpening (ADR 0190): the pixel plus `amount` times its difference from the average round it, as wide as the radius
    const amount = (a.sharpen / 100) * 1.5;
    const avg = boxBlur(d, w, h, Math.round(sharpenRadiusPx(a.sharpenRadius)));
    for (let i = 0; i < d.length; i += 4) for (let ch = 0; ch < 3; ch++) d[i + ch] = d[i + ch]! + amount * (d[i + ch]! - avg[i + ch]!);
  } else if (a.sharpen) {
    // unsharp mask: the pixel plus `amount` times its difference from the average of its four neighbours
    const amount = (a.sharpen / 100) * 1.5;
    const copy = new Uint8ClampedArray(d);
    for (let y = 1; y < h - 1; y++) {
      for (let x = 1; x < w - 1; x++) {
        const i = (y * w + x) * 4;
        for (let ch = 0; ch < 3; ch++) {
          const avg = (copy[i + ch - 4]! + copy[i + ch + 4]! + copy[i + ch - w * 4]! + copy[i + ch + w * 4]!) / 4;
          d[i + ch] = copy[i + ch]! + amount * (copy[i + ch]! - avg);
        }
      }
    }
  }
  if (a.grain) {
    const amount = (a.grain / 100) * 60;
    const size = Math.max(1, Math.round(grainSizePx(a.grainSize ?? 0))), k = (a.grainColour ?? 0) / 100;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const i = (y * w + x) * 4;
        if (d[i + 3] === 0) continue;
        // (a grain as coarse as its size; with colour, each channel partly its own noise)
        const gx = Math.floor((x + (at?.x ?? 0)) / size), gy = Math.floor((y + (at?.y ?? 0)) / size);
        const n = hash(gx, gy) * amount;
        d[i] = d[i]! + n;
        d[i + 1] = d[i + 1]! + (k ? (1 - k) * n + k * hash(gx + 7919, gy) * amount : n);
        d[i + 2] = d[i + 2]! + (k ? (1 - k) * n + k * hash(gx, gy + 7919) * amount : n);
      }
    }
  }
  g.putImageData(img, 0, 0);
  if (a.pixelate) pixelateInto(c, pixelCell(a.pixelate, ref ?? Math.max(w, h)), a.pixelShape === "dots", at);
  surfaceInto(c, a, ref ?? Math.max(w, h), whole && { x: whole.x0, y: whole.y0 }, whole?.turn);
  return true;
}

/** While a slider is being dragged, pictures are adjusted at a smaller size (this many pixels at most), so the picture follows the hand; the full size is made when it is let go. */
const PREVIEW_PIXELS = 500_000;
let previewing = false;
export function setAdjustPreviewing(on: boolean): void {
  previewing = on;
}

/** The adjusted picture and how much smaller than the source it is (1: the same size; less while a slider is being dragged). */
export function adjustedSource(src: RasterSource, a: Adjust): { img: CanvasImageSource; f: number } {
  const px = src.pixelW * src.pixelH;
  const quick = previewing && px > PREVIEW_PIXELS;
  const key = adjustKey(a) + (quick ? "|p" : "");
  let per = cache.get(src.source as object);
  if (!per) cache.set(src.source as object, (per = new Map()));
  const hit = per.get(key);
  if (hit) return { img: hit, f: hit.width / src.pixelW };
  // (`pixelW` and `pixelH` are the pixels this source really has: a reduced copy is already smaller than the picture)
  // (a big picture, zoomed in where its whole source is drawn, is adjusted at a smaller size: shown adjusted, a little softer, never as it is)
  const f = quick ? Math.sqrt(PREVIEW_PIXELS / px) : px > MAX_PIXELS ? Math.sqrt(MAX_PIXELS / px) : 1;
  const w = Math.max(1, Math.round(src.pixelW * f)), h = Math.max(1, Math.round(src.pixelH * f));
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  if (!adjustInto(c, (g) => g.drawImage(src.source, 0, 0, w, h), a)) return { img: src.source, f: 1 };
  per.set(key, c);
  if (per.size > KEEP) per.delete(per.keys().next().value as string); // (the oldest numbers go: a slider being dragged makes many)
  return { img: c, f: w / src.pixelW };
}

/** Whether a stack changes only colours (each pixel on its own): no blur, sharpening, grain or pixelation, which need the pixels round it. */
export const colourOnly = (a: Adjust): boolean => layersOf(a).every((l) => !l.blur && !l.sharpen && !l.grain && !l.pixelate && !l.surfaceStrength);

/**
 * The colours of a window of source pixels (`x`, `y`, `w` x `h`, in the source's full-size pixels) as the adjusted picture has them: for a picture
 * magnified so far that its pixels are drawn one by one, with adjustments that need the pixels round each one (blur, sharpening, grain,
 * pixelation). An adjusted copy smaller than the source gives each source pixel the colour of the copy's pixel it falls in.
 */
export function adjustedPixels(src: RasterSource, a: Adjust, x: number, y: number, w: number, h: number): Uint8ClampedArray {
  const { img, f } = adjustedSource(src, a);
  if (!(img instanceof HTMLCanvasElement)) return src.readPixels(x, y, w, h);
  const ax = Math.floor(x * f), ay = Math.floor(y * f);
  const aw = Math.max(1, Math.min(img.width - ax, Math.ceil((x + w) * f) - ax + 1)), ah = Math.max(1, Math.min(img.height - ay, Math.ceil((y + h) * f) - ay + 1));
  const d = img.getContext("2d", { willReadFrequently: true })!.getImageData(ax, ay, aw, ah).data;
  if (f === 1 && aw === w && ah === h) return d;
  const out = new Uint8ClampedArray(w * h * 4);
  for (let j = 0; j < h; j++) {
    const sy = Math.min(ah - 1, Math.floor((y + j) * f) - ay);
    for (let i = 0; i < w; i++) {
      const sx = Math.min(aw - 1, Math.floor((x + i) * f) - ax);
      out.set(d.subarray((sy * aw + sx) * 4, (sy * aw + sx) * 4 + 4), (j * w + i) * 4);
    }
  }
  return out;
}

/** A picture as a PNG with its crop, flip and adjustments baked in, at the size of its source pixels (null: it could not be made). */
export async function renderedPicture(blob: Blob, o: Pick<ImageObject, "pixelW" | "pixelH" | "crop" | "adjust" | "flipX" | "flipY">): Promise<Blob | null> {
  const bmp = await createImageBitmap(blob).catch(() => null);
  if (!bmp) return null;
  const crop = cropOf(o), a = o.adjust;
  try {
    const c = document.createElement("canvas");
    c.width = crop.w;
    c.height = crop.h;
    const draw = (g: CanvasRenderingContext2D): void => {
      g.save(); // (composed with whatever placing the adjustments do)
      g.translate(o.flipX ? crop.w : 0, o.flipY ? crop.h : 0);
      g.scale(o.flipX ? -1 : 1, o.flipY ? -1 : 1);
      g.drawImage(bmp, crop.x, crop.y, crop.w, crop.h, 0, 0, crop.w, crop.h);
      g.restore();
    };
    const g0 = c.getContext("2d");
    const ok = a ? adjustInto(c, draw, a) : !!g0 && (draw(g0), true);
    return ok ? await new Promise<Blob | null>((res) => c.toBlob(res, "image/png")) : null;
  } finally {
    bmp.close();
  }
}
