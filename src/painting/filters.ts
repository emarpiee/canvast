/**
 * Filters and adjustments of a layer: colour changes worked out pixel by pixel, and blur and sharpen. Each works on the layer inside
 * the selection (its soft edge blends the change in) or on the whole layer, shows a preview as its values change, and is one undo step
 * when applied.
 */
import { type Box, type Canvas, type Painting, ctxOf, makeCanvas, setFilterRunner } from "./engine";
import { type Curve, curveAt } from "./curve";
import { selectionBox, type Done } from "./ops";

export type FilterId = "invert" | "desaturate" | "brightness" | "hsv" | "levels" | "curves" | "balance" | "threshold" | "posterize" | "blur" | "sharpen";

export interface FilterParam {
  key: string;
  label: string;
  min: number;
  max: number;
  step: number;
  def: number;
  unit?: string;
}

export interface FilterSpec {
  title: string;
  /** Its keys, as shown in its menu ("Ctrl+U"). */
  keys?: string;
  params: readonly FilterParam[];
  /** It has a curve to bend (Curves). */
  curve?: boolean;
}

export const FILTERS: Record<FilterId, FilterSpec> = {
  invert: { title: "Invert", keys: "Ctrl+I", params: [] },
  desaturate: { title: "Desaturate", keys: "Ctrl+Shift+U", params: [] },
  brightness: { title: "Brightness and contrast", params: [{ key: "brightness", label: "Brightness", min: -100, max: 100, step: 1, def: 0 }, { key: "contrast", label: "Contrast", min: -100, max: 100, step: 1, def: 0 }] },
  hsv: { title: "Hue, saturation, value", keys: "Ctrl+U", params: [{ key: "hue", label: "Hue", min: -180, max: 180, step: 1, def: 0, unit: "°" }, { key: "saturation", label: "Saturation", min: -100, max: 100, step: 1, def: 0 }, { key: "value", label: "Value", min: -100, max: 100, step: 1, def: 0 }] },
  levels: { title: "Levels", keys: "Ctrl+L", params: [{ key: "inLow", label: "Input black", min: 0, max: 254, step: 1, def: 0 }, { key: "inHigh", label: "Input white", min: 1, max: 255, step: 1, def: 255 }, { key: "gamma", label: "Midtones", min: 0.1, max: 5, step: 0.01, def: 1 }, { key: "outLow", label: "Output black", min: 0, max: 255, step: 1, def: 0 }, { key: "outHigh", label: "Output white", min: 0, max: 255, step: 1, def: 255 }] },
  curves: { title: "Curves", keys: "Ctrl+M", params: [], curve: true },
  balance: { title: "Colour balance", keys: "Ctrl+B", params: [{ key: "cr", label: "Cyan to red", min: -100, max: 100, step: 1, def: 0 }, { key: "mg", label: "Magenta to green", min: -100, max: 100, step: 1, def: 0 }, { key: "yb", label: "Yellow to blue", min: -100, max: 100, step: 1, def: 0 }] },
  threshold: { title: "Threshold", params: [{ key: "threshold", label: "Threshold", min: 0, max: 255, step: 1, def: 128 }] },
  posterize: { title: "Posterize", params: [{ key: "steps", label: "Steps", min: 2, max: 128, step: 1, def: 16 }] },
  blur: { title: "Gaussian blur", params: [{ key: "radius", label: "Radius", min: 0.5, max: 100, step: 0.5, def: 4, unit: "px" }] },
  sharpen: { title: "Unsharp mask", params: [{ key: "amount", label: "Amount", min: 1, max: 300, step: 1, def: 80 }, { key: "radius", label: "Radius", min: 0.5, max: 10, step: 0.5, def: 1.5, unit: "px" }] },
};
export const FILTER_IDS = Object.keys(FILTERS) as FilterId[];

/** The Filter menu's groups, each in the order of its names. */
export const FILTER_GROUPS: ReadonlyArray<{ name: string; ids: readonly FilterId[] }> = [
  { name: "Adjust", ids: ["brightness", "balance", "curves", "desaturate", "hsv", "invert", "levels", "threshold"] },
  { name: "Artistic", ids: ["posterize"] },
  { name: "Blur", ids: ["blur"] },
  { name: "Enhance", ids: ["sharpen"] },
];

/** Whether the filter has anything to set (one with nothing is run at once). */
export const asks = (id: FilterId): boolean => FILTERS[id].params.length > 0 || !!FILTERS[id].curve;

/** The filter's values at their defaults. */
export const defaultValues = (id: FilterId): Record<string, number> => Object.fromEntries(FILTERS[id].params.map((q) => [q.key, q.def]));

export interface FilterRun {
  filter: FilterId;
  values: Record<string, number>;
  curve?: Curve;
}

const clamp = (v: number, lo: number, hi: number): number => (v < lo ? lo : v > hi ? hi : v);
const val = (r: FilterRun, k: string): number => {
  const spec = FILTERS[r.filter].params.find((q) => q.key === k)!;
  const v = r.values[k];
  return typeof v === "number" && Number.isFinite(v) ? clamp(v, spec.min, spec.max) : spec.def;
};

/** A lookup of 256 values for each of r, g, b (the colour changes that act on each channel alone). */
function tables(r: FilterRun): [Uint8ClampedArray, Uint8ClampedArray, Uint8ClampedArray] | null {
  const t = [new Uint8ClampedArray(256), new Uint8ClampedArray(256), new Uint8ClampedArray(256)] as [Uint8ClampedArray, Uint8ClampedArray, Uint8ClampedArray];
  const each = (f: (v: number, ch: number) => number): typeof t => {
    for (let ch = 0; ch < 3; ch++) for (let v = 0; v < 256; v++) t[ch]![v] = Math.round(f(v, ch));
    return t;
  };
  switch (r.filter) {
    case "invert":
      return each((v) => 255 - v);
    case "brightness": {
      const b = val(r, "brightness") * 1.275, c = val(r, "contrast") / 100;
      const k = c >= 0 ? 1 / Math.max(0.01, 1 - c) : 1 + c;
      return each((v) => (v + b - 127.5) * k + 127.5);
    }
    case "levels": {
      const lo = val(r, "inLow"), hi = Math.max(lo + 1, val(r, "inHigh")), g = val(r, "gamma"), olo = val(r, "outLow"), ohi = val(r, "outHigh");
      return each((v) => olo + (ohi - olo) * clamp((v - lo) / (hi - lo), 0, 1) ** (1 / g));
    }
    case "curves": {
      const curve = r.curve;
      if (!curve) return null;
      return each((v) => curveAt(curve, v / 255) * 255);
    }
    case "posterize": {
      // (each value, in 16 bits, to the nearest of the steps' multiples)
      const step = Math.floor(65535 / Math.round(val(r, "steps"))), half = Math.floor(step / 2);
      return each((v) => {
        const w = v * 257, m = w % step;
        return Math.min(65535, w + (m > half ? step - m : -m)) / 257;
      });
    }
    case "balance": {
      // (the midtones moved most, the shadows and highlights least: a bell over the value)
      const s = [val(r, "cr"), val(r, "mg"), val(r, "yb")].map((x) => x * 0.5);
      return each((v, ch) => {
        const w = 1 - ((v - 127.5) / 127.5) ** 2;
        return v + s[ch]! * w;
      });
    }
    default:
      return null;
  }
}

/** Hue, saturation and value of one pixel, changed. */
function hsvPixel(px: Uint8ClampedArray, i: number, dh: number, ds: number, dv: number): void {
  const r = px[i]! / 255, g = px[i + 1]! / 255, b = px[i + 2]! / 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
  let h = d === 0 ? 0 : max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  h = (h * 60 + dh + 720) % 360;
  let s = max === 0 ? 0 : d / max, v = max;
  s = clamp(ds >= 0 ? s + (1 - s) * ds : s * (1 + ds), 0, 1);
  v = clamp(dv >= 0 ? v + (1 - v) * dv : v * (1 + dv), 0, 1);
  const c = v * s, x = c * (1 - Math.abs(((h / 60) % 2) - 1)), m = v - c;
  const [rr, gg, bb] = h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x] : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x];
  px[i] = (rr + m) * 255;
  px[i + 1] = (gg + m) * 255;
  px[i + 2] = (bb + m) * 255;
}

let blurWorks: boolean | null = null;
function canBlur(): boolean {
  if (blurWorks !== null) return blurWorks;
  const c = makeCanvas(8, 1), x = c.getContext("2d", { willReadFrequently: true })!;
  x.filter = "blur(2px)";
  x.fillStyle = "#fff";
  x.fillRect(0, 0, 1, 1);
  blurWorks = x.getImageData(3, 0, 1, 1).data[3]! > 0;
  return blurWorks;
}

/** The box blurred, as a canvas the size of the box (with room round it so the edge blurs in from outside). */
function blurred(src: Canvas, b: Box, radius: number): Canvas {
  const w = b.x1 - b.x0, h = b.y1 - b.y0, out = makeCanvas(w, h), x = ctxOf(out);
  if (canBlur()) {
    x.filter = `blur(${radius.toFixed(2)}px)`;
    x.drawImage(src, -b.x0, -b.y0);
    x.filter = "none";
  } else {
    // (where the canvas has no blur: smaller and back, a few times)
    const k = Math.max(1, Math.round(radius)), small = makeCanvas(Math.max(1, w / k), Math.max(1, h / k));
    const sx = ctxOf(small);
    sx.imageSmoothingQuality = "high";
    sx.drawImage(src, b.x0, b.y0, w, h, 0, 0, small.width, small.height);
    x.imageSmoothingQuality = "high";
    x.drawImage(small, 0, 0, w, h);
  }
  return out;
}

/** Where a filter works: the selection's box, or the whole painting. */
export function filterBox(p: Painting): Box {
  return selectionBox(p) ?? { x0: 0, y0: 0, x1: p.width, y1: p.height };
}

/** The layer's pixels in the box with the filter run on them, blended in by the selection's alpha (none: no painting given). */
export function filtered(p: Painting | null, layer: Canvas, run: FilterRun, b: Box): ImageData {
  const w = b.x1 - b.x0, h = b.y1 - b.y0, x = ctxOf(layer);
  const before = x.getImageData(b.x0, b.y0, w, h), after = new ImageData(new Uint8ClampedArray(before.data), w, h), px = after.data;
  if (run.filter === "blur" || run.filter === "sharpen") {
    const bl = ctxOf(blurred(layer, b, val(run, "radius"))).getImageData(0, 0, w, h).data;
    if (run.filter === "blur") px.set(bl);
    else {
      const amt = val(run, "amount") / 100;
      for (let i = 0; i < px.length; i += 4) for (let c = 0; c < 3; c++) px[i + c] = px[i + c]! + (px[i + c]! - bl[i + c]!) * amt;
    }
  } else if (run.filter === "desaturate") {
    for (let i = 0; i < px.length; i += 4) {
      const l = (Math.max(px[i]!, px[i + 1]!, px[i + 2]!) + Math.min(px[i]!, px[i + 1]!, px[i + 2]!)) / 2;
      px[i] = px[i + 1] = px[i + 2] = l;
    }
  } else if (run.filter === "threshold") {
    // (each pixel black or white by its lightness; its alpha kept)
    const t = val(run, "threshold");
    for (let i = 0; i < px.length; i += 4) px[i] = px[i + 1] = px[i + 2] = px[i]! * 0.299 + px[i + 1]! * 0.587 + px[i + 2]! * 0.114 > t ? 255 : 0;
  } else if (run.filter === "hsv") {
    const dh = val(run, "hue"), ds = val(run, "saturation") / 100, dv = val(run, "value") / 100;
    for (let i = 0; i < px.length; i += 4) if (px[i + 3]) hsvPixel(px, i, dh, ds, dv);
  } else {
    const t = tables(run);
    if (t)
      for (let i = 0; i < px.length; i += 4) {
        px[i] = t[0][px[i]!]!;
        px[i + 1] = t[1][px[i + 1]!]!;
        px[i + 2] = t[2][px[i + 2]!]!;
        // (posterize steps the alpha too)
        if (run.filter === "posterize") px[i + 3] = t[0][px[i + 3]!]!;
      }
  }
  const sel = p?.selectionAlpha();
  if (p && sel) {
    const b0 = before.data;
    for (let yy = 0; yy < h; yy++)
      for (let xx = 0; xx < w; xx++) {
        const m = sel[(b.y0 + yy) * p.width + b.x0 + xx]! / 255, i = (yy * w + xx) * 4;
        if (m >= 1) continue;
        for (let c = 0; c < 4; c++) px[i + c] = b0[i + c]! + (px[i + c]! - b0[i + c]!) * m;
      }
  }
  return after;
}

/** The layer with the filter on it, as a sheet to show in its place while the values change (the preview). */
export function previewSheet(p: Painting, id: string, run: FilterRun, sheet: Canvas | null): Canvas | null {
  const layer = p.canvases.get(id);
  if (!layer) return null;
  const out = sheet && sheet.width === p.width && sheet.height === p.height ? sheet : makeCanvas(p.width, p.height), x = ctxOf(out);
  x.globalCompositeOperation = "copy";
  x.drawImage(layer, 0, 0);
  x.globalCompositeOperation = "source-over";
  const b = filterBox(p);
  x.putImageData(filtered(p, layer, run, b), b.x0, b.y0);
  return out;
}

/** Run the filter on the layer, as one undo step. */
export function applyFilter(p: Painting, id: string, run: FilterRun): Done {
  const f = p.find(id);
  if (!f || f.node.kind !== "paint") return { ok: false, error: "Pick a paint layer." };
  if (f.node.locked) return { ok: false, error: `“${f.node.name}” is locked.` };
  if (!FILTERS[run.filter]) return { ok: false, error: `A filter is one of: ${FILTER_IDS.join(", ")}.` };
  if (run.filter === "curves" && !run.curve) return { ok: false, error: "Curves needs a curve." };
  const layer = p.canvases.get(id)!, b = filterBox(p);
  p.change(FILTERS[run.filter].title, () => {
    ctxOf(layer).putImageData(filtered(p, layer, run, b), b.x0, b.y0);
    p.touched(id, b);
  });
  return { ok: true, what: FILTERS[run.filter].title };
}

// (filter layers and filter masks draw with these filters)
setFilterRunner((src, f, b) => (FILTERS[f.id as FilterId] ? filtered(null, src, { filter: f.id as FilterId, values: f.values, ...(f.curve ? { curve: f.curve as Curve } : {}) }, b) : ctxOf(src).getImageData(b.x0, b.y0, b.x1 - b.x0, b.y1 - b.y0)));
