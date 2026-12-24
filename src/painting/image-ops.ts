/**
 * The Image menu's changes to the whole painting, as the original's: turn, shear, mirror, offset, scale, canvas size and trims. Each
 * changes every layer and mask that holds pixels, and the selection, whatever their locks (as the original's image commands do).
 * A change that keeps the painting's size is one undo step on it; one that changes its size gives a new painting (the app keeps the
 * one before to go back to, as for a crop).
 */
import { blendLayer } from "./composite-ops";
import { type Canvas, type LayerMeta, type Painting, ctxOf, makeCanvas, MAX_SIDE, newId } from "./engine";
import { cut, devOf, exactBounds, filterById, mapRect, mirrored, offsetIn, transformDev, workerMatrix, type Dev, type FilterStrategy } from "./resample";

export type ImageChange = { ok: true; title: string; next?: Painting; what?: string } | { ok: false; error: string };
const no = (error: string): ImageChange => ({ ok: false, error });

type Transform = NonNullable<LayerMeta["transform"]>;

/** A canvas's pixels, at (0, 0). */
export const devOfCanvas = (c: Canvas): Dev => devOf(0, 0, c.width, c.height, ctxOf(c).getImageData(0, 0, c.width, c.height).data);
/** A picture drawn into a canvas where it lies (what falls outside is cut), the canvas cleared first. */
export function putDev(to: Canvas, v: Dev): void {
  const x = ctxOf(to);
  x.clearRect(0, 0, to.width, to.height);
  if (v.w > 0 && v.h > 0) x.putImageData(new ImageData(v.d, v.w, v.h), v.x, v.y);
}

type Guides = { h: number[]; v: number[] };
/**
 * The guides moved with a change of the whole painting, as the original's: by a matrix [a, b, c, d, e, f] (x' = a·x + c·y + e,
 * y' = b·x + d·y + f), its turn kept only when it is a quarter turn (a guide then may change direction), else only its scale and
 * move; a shear leaves them where they are.
 */
export function movedGuides(g: Guides, m: readonly [number, number, number, number, number, number]): Guides {
  const [a, b, c, d, e, f] = m, sx = Math.hypot(a, b), det = a * d - b * c;
  // (a shear, as the original reads one: a matrix with a turn whose rows are not square to each other)
  if (!sx || ((Math.abs(b) > 1e-12 || Math.abs(c) > 1e-12) && Math.abs(a * b + c * d) > 1e-12)) return g;
  const angle = (Math.atan2(b, a) * 180) / Math.PI, wrapped = ((angle % 90) + 90) % 90, eps = 1e-3;
  const quarter = wrapped <= eps || wrapped >= 90 - eps;
  // (scale, then the turn when it is a quarter, then the move)
  const sy = det / sx, wraps = quarter ? Math.round((((angle % 360) + 360) % 360) / 90) : 0;
  const map = quarter ? (x: number, y: number): [number, number] => [a * x + c * y + e, b * x + d * y + f] : (x: number, y: number): [number, number] => [sx * x + e, sy * y + f];
  const out: Guides = { h: [], v: [] };
  for (const y of g.h) {
    const [px, py] = map(0, y);
    if (wraps & 1) out.v.push(px);
    else out.h.push(py);
  }
  for (const x of g.v) {
    const [px, py] = map(x, 0);
    if (wraps & 1) out.h.push(py);
    else out.v.push(px);
  }
  return out;
}

/** Every pixel canvas of the painting: its layers' and masks'. */
const pixelCanvases = (p: Painting): Array<[string, Canvas]> => [...p.canvases].filter(([id]) => p.find(id));

/** Each canvas and the selection changed where they are, as one undo step. */
function inPlace(p: Painting, title: string, f: (v: Dev) => Dev, retransform?: (t: Transform) => Transform, guides?: Guides): ImageChange {
  p.change(title, () => {
    if (retransform) for (const n of p.all()) for (const m of n.masks ?? []) if (m.transform) m.transform = retransform(m.transform);
    if (guides) p.guides = { ...p.guides, ...guides };
    for (const [id, c] of pixelCanvases(p)) {
      putDev(c, f(devOfCanvas(c)));
      p.touched(id, { x0: 0, y0: 0, x1: p.width, y1: p.height });
    }
    if (p.selection) {
      putDev(p.selection, f(devOfCanvas(p.selection)));
      if (!p.selectionAlpha()?.some((v) => v)) p.selection = null;
      p.keepSelection();
    }
  });
  return { ok: true, title };
}

/** A new painting of a new size, each canvas drawn by `f`. */
function resized(p: Painting, title: string, w: number, h: number, f: (v: Dev) => Dev, retransform: (t: Transform) => Transform, shift?: readonly [number, number], guides?: Guides): ImageChange {
  if (w < 1 || h < 1) return no("That would leave nothing of the painting.");
  if (w > MAX_SIDE || h > MAX_SIDE) return no(`That would be ${w} × ${h} px; paintings here are at most ${MAX_SIDE} px a side.`);
  const next = p.remade(w, h, (from, to) => putDev(to, f(devOfCanvas(from))), retransform, shift, guides);
  return { ok: true, title, next, what: `${w} × ${h} px` };
}

/** A transform mask moved by a change of the painting's linear part `l` (its centre goes with the painting's middle). */
const linear = (l: readonly [number, number, number, number], swap = false) => (t: Transform): Transform => ({
  ...t,
  dx: l[0] * t.dx + l[2] * t.dy,
  dy: l[1] * t.dx + l[3] * t.dy,
  ...(swap ? { sx: t.sy, sy: t.sx } : {}),
});

/** Rotate Image (radians, clockwise): the painting grows to hold all of it; quarter turns are exact; Bicubic otherwise. */
export function rotateImage(p: Painting, radians: number): ImageChange {
  const m = workerMatrix({ turn: radians }), r = mapRect(m, { x: 0, y: 0, w: p.width, h: p.height });
  const tx = -r.x, ty = -r.y, filter = filterById("Bicubic");
  const f = (v: Dev): Dev => transformDev(v, { turn: radians, tx, ty, filter });
  const quarter = Math.round(((radians / (Math.PI / 2)) % 4 + 4) % 4);
  const retransform = linear([m[0], m[1], m[2], m[3]], quarter % 2 === 1 && Math.abs(radians - (quarter * Math.PI) / 2) < 1e-9);
  const guides = movedGuides(p.guides, [m[0], m[1], m[2], m[3], tx, ty]);
  return r.w === p.width && r.h === p.height ? inPlace(p, "Rotate Image", f, retransform, guides) : resized(p, "Rotate Image", r.w, r.h, f, retransform, undefined, guides);
}

/** Shear Image (whole degrees, −45 to 45 each): the painting grows to hold all of it; Bilinear. Nothing when the size would not change. */
export function shearImage(p: Painting, angleX: number, angleY: number): ImageChange {
  const shx = Math.tan((angleX * 3.1415926535897932385) / 180), shy = Math.tan((angleY * 3.1415926535897932385) / 180);
  const m = workerMatrix({ shx, shy }), r = mapRect(m, { x: 0, y: 0, w: p.width, h: p.height });
  if (r.w === p.width && r.h === p.height) return { ok: true, title: "Shear Image", what: "Nothing to shear" };
  const filter = filterById("Bilinear");
  return resized(p, "Shear Image", r.w, r.h, (v) => transformDev(v, { shx, shy, tx: -r.x, ty: -r.y, filter }), linear([m[0], m[1], m[2], m[3]]));
}

/** Mirror Image Horizontally (across) or Vertically, about the painting's middle. */
export function mirrorImage(p: Painting, across: boolean): ImageChange {
  const flip = (t: Transform): Transform => ({ ...t, angle: -t.angle, ...(across ? { dx: -t.dx } : { dy: -t.dy }) });
  const guides = movedGuides(p.guides, across ? [-1, 0, 0, 1, p.width, 0] : [1, 0, 0, -1, 0, p.height]);
  return inPlace(p, across ? "Mirror Image Horizontally" : "Mirror Image Vertically", (v) => mirrored(v, across ? p.width / 2 : p.height / 2, across), flip, guides);
}

/** The selection's exact box (any pixel selected at all), or null. */
function selectedRect(p: Painting): { x: number; y: number; w: number; h: number } | null {
  return p.selection ? exactBounds(devOfCanvas(p.selection)) : null;
}

/** Offset Image: every layer's pixels moved round inside the selection's box (the painting when nothing is selected). */
export function offsetImage(p: Painting, dx: number, dy: number): ImageChange {
  const box = selectedRect(p) ?? { x: 0, y: 0, w: p.width, h: p.height };
  return inPlace(p, "Offset Image", (v) => offsetIn(v, Math.round(dx), Math.round(dy), box));
}

/** The box Offset moves round in: the selection's, or the painting's. */
export const offsetBox = (p: Painting): { w: number; h: number } => selectedRect(p) ?? { w: p.width, h: p.height };

/** Resize Canvas: the painting w × h, what was there moved by (x, y). What falls past the new edges is cut. */
export function resizeCanvas(p: Painting, w: number, h: number, x: number, y: number): ImageChange {
  w = Math.round(w);
  h = Math.round(h);
  x = Math.round(x);
  y = Math.round(y);
  if (w === p.width && h === p.height && !x && !y) return { ok: true, title: "Resize Image", what: "No change" };
  const cx = p.width / 2, cy = p.height / 2;
  return resized(p, "Resize Image", w, h, (v) => ({ ...v, x: v.x + x, y: v.y + y }), (t) => ({ ...t, dx: cx + t.dx + x - w / 2, dy: cy + t.dy + y - h / 2, ...(t.oc ? { oc: [t.oc[0] + x, t.oc[1] + y] as const } : {}) }), [x, y]);
}

/** Scale Image To New Size: w × h px with the filter, at the resolution (pixels per inch). */
export function scaleImage(p: Painting, w: number, h: number, resolution: number, filter: FilterStrategy): ImageChange {
  w = Math.round(w);
  h = Math.round(h);
  const sizeChanged = w !== p.width || h !== p.height, resChanged = Math.abs(resolution - p.resolution) > 1e-9;
  if (!sizeChanged && !resChanged) return { ok: true, title: "Scale Image", what: "No change" };
  const sx = w / p.width, sy = h / p.height;
  const r = resized(p, sizeChanged ? "Scale Image" : "Change Image Resolution", w, h, sizeChanged ? (v) => transformDev(v, { sx, sy, filter }) : (v) => v, linear([sx, 0, 0, sy]), undefined, movedGuides(p.guides, [sx, 0, 0, sy, 0, 0]));
  if (r.ok && r.next) r.next.resolution = resolution;
  return r;
}

/** The painting cut to a box (the Image menu's trims). */
function cropTo(p: Painting, box: { x: number; y: number; w: number; h: number }): ImageChange {
  const next = p.cropped({ x0: box.x, y0: box.y, x1: box.x + box.w, y1: box.y + box.h });
  if (!next) return no("That holds nothing of the painting.");
  return { ok: true, title: "Crop Image", next, what: `${next.width} × ${next.height} px` };
}

/** Trim to Current Layer: the painting cut to where the active layer (with its masks) shows anything. */
export function trimToLayer(p: Painting, id = p.active): ImageChange {
  if (!p.find(id)) return no("There is no such layer.");
  const b = exactBounds(devOfCanvas(p.layerPicture(id)));
  if (!b) return no("Layer is empty");
  return cropTo(p, b);
}

/** A copy of the painting's pixels for Image Split and Separate Image to read. */
export const compositeDev = (p: Painting): Dev => devOfCanvas(p.comp);

/** The painting flattened at a size (Export Advanced's Resize: flattened first, then scaled, as the original does for a flat file). */
export function scaledComposite(p: Painting, w: number, h: number, filter: FilterStrategy): Canvas {
  w = Math.max(1, Math.round(w));
  h = Math.max(1, Math.round(h));
  return w === p.width && h === p.height ? p.comp : canvasOfDev(cut(transformDev(compositeDev(p), { sx: w / p.width, sy: h / p.height, filter }), 0, 0, w, h));
}

/** A canvas of a picture's box (for a new painting or a file). */
export function canvasOfDev(v: Dev): Canvas {
  const c = makeCanvas(Math.max(1, v.w), Math.max(1, v.h));
  putDev(c, { ...v, x: 0, y: 0 });
  return c;
}

export { cut };

// ---- Separate Image

export type SeparateAlpha = "copy" | "discard" | "separate";

/**
 * Separate Image, as the original's: each channel of the active layer's own pixels (or of what shows, "all") as a new layer at the bottom
 * of the stack, named Blue, Green, Red (and Alpha when it gets a layer of its own), Blue ending on top of them. A channel goes as grey, or
 * in its own colour (the others 0); its alpha copied from the source or opaque. One step ("Separate Image").
 */
export function separateImage(p: Painting, o: { source: "layer" | "all"; alpha: SeparateAlpha; toColor: boolean }): { ok: true } | { ok: false; error: string } {
  if (o.source === "layer" && !p.canvases.has(p.active)) return { ok: false, error: "The active layer has no pixels of its own." };
  const src = o.source === "all" ? p.comp : p.canvases.get(p.active)!;
  const s = ctxOf(src).getImageData(0, 0, p.width, p.height).data;
  // (the original's channel order: Blue, Green, Red, Alpha, at their places in the pixel)
  const channels: Array<[string, number]> = [["Blue", 2], ["Green", 1], ["Red", 0]];
  if (o.alpha === "separate") channels.push(["Alpha", 3]);
  p.change("Separate Image", () => {
    for (const [name, at] of channels) {
      const n = p.addPaintNode(name, []);
      p.nodes.unshift(n);
      const c = p.canvases.get(n.id)!, x = ctxOf(c), img = x.createImageData(p.width, p.height), d = img.data;
      const colour = o.toColor && at !== 3;
      for (let i = 0; i < d.length; i += 4) {
        const v = s[i + at]!;
        if (colour) d[i + at] = v;
        else d[i] = d[i + 1] = d[i + 2] = v;
        d[i + 3] = o.alpha === "copy" ? s[i + 3]! : 255;
      }
      x.putImageData(img, 0, 0);
      p.touched(n.id, { x0: 0, y0: 0, x1: p.width, y1: p.height });
    }
  });
  return { ok: true };
}

// ---- Wavelet Decompose

/**
 * One step of the original's wavelet blur, in place: each pixel ¼ the one `r` px before, ½ itself, ¼ the one `r` px after, across then
 * down, the edge pixels repeated past the edge; colour weighted by alpha, as its convolution does.
 */
export function waveletBlur(d: Uint8ClampedArray, w: number, h: number, r: number): void {
  const pass = (from: Float32Array, to: Float32Array, across: boolean): void => {
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const at = (dx: number): number => (across ? y * w + Math.min(w - 1, Math.max(0, x + dx)) : Math.min(h - 1, Math.max(0, y + dx)) * w + x) * 4;
        const a = at(-r), b = (y * w + x) * 4, c = at(r);
        for (let k = 0; k < 4; k++) to[b + k] = 0.25 * from[a + k]! + 0.5 * from[b + k]! + 0.25 * from[c + k]!;
      }
  };
  const pre = new Float32Array(d.length), mid = new Float32Array(d.length);
  for (let i = 0; i < d.length; i += 4) {
    const al = d[i + 3]!;
    (pre[i] = d[i]! * al), (pre[i + 1] = d[i + 1]! * al), (pre[i + 2] = d[i + 2]! * al), (pre[i + 3] = al);
  }
  pass(pre, mid, true);
  pass(mid, pre, false);
  for (let i = 0; i < d.length; i += 4) {
    const al = pre[i + 3]!;
    for (let k = 0; k < 3; k++) d[i + k] = al > 0 ? Math.round(pre[i + k]! / al) : 0;
    d[i + 3] = Math.round(al);
  }
}

/** The pictures Wavelet Decompose makes of `d`: the detail of each scale (what that step's blur took away, by Grain Extract), then the residual. */
export function waveletScales(d: Uint8ClampedArray, w: number, h: number, scales: number): { details: Uint8ClampedArray[]; residual: Uint8ClampedArray } {
  const details: Uint8ClampedArray[] = [];
  let original = new Uint8ClampedArray(d);
  for (let level = 0; level < scales; level++) {
    const blur = new Uint8ClampedArray(original);
    waveletBlur(blur, w, h, 1 << level);
    blendLayer(original, blur, "grain_extract", 1);
    details.push(original);
    original = blur;
  }
  return { details, residual: original };
}

/**
 * Wavelet Decompose, as the original's: what shows, split into `scales` (1 to 10) layers of detail in Grain Merge, "Scale 1" the finest on
 * top, over the "Residual" (what is left once blurred), in a group "Wavelet decompose" at the top of the stack. One step.
 */
export function waveletDecompose(p: Painting, scales: number): { ok: true } | { ok: false; error: string } {
  if (!Number.isInteger(scales) || scales < 1 || scales > 10) return { ok: false, error: "The wavelet scales are 1 to 10." };
  const { details, residual } = waveletScales(ctxOf(p.comp).getImageData(0, 0, p.width, p.height).data, p.width, p.height, scales);
  p.change("Wavelet decompose", () => {
    const g: LayerMeta = { id: newId("g"), name: "Wavelet decompose", kind: "group", visible: true, locked: false, alphaLock: false, opacity: 1, blend: "normal", children: [] };
    p.nodes.push(g);
    const add = (name: string, px: Uint8ClampedArray, blend: string): void => {
      const n = p.addPaintNode(name, []);
      n.blend = blend;
      g.children!.unshift(n);
      const x = ctxOf(p.canvases.get(n.id)!), img = x.createImageData(p.width, p.height);
      img.data.set(px);
      x.putImageData(img, 0, 0);
      p.touched(n.id, { x0: 0, y0: 0, x1: p.width, y1: p.height });
    };
    details.forEach((d, i) => add(`Scale ${i + 1}`, d, "grain_merge"));
    add("Residual", residual, "normal");
    p.active = g.id;
  });
  return { ok: true };
}

// ---- Image Split

/**
 * The pieces Image Split cuts the painting into, as the original's: `vertical` lines make that many + 1 columns and `horizontal` lines
 * rows, each piece the painting's size divided (rounded down; the last ones leave the rest out, as there), numbered row by row when the
 * sort is horizontal, else column by column. With `guides` (Use guides) its horizontal guides (`h`, as y) cut the rows and its vertical
 * ones (`v`, as x) the columns instead, in order (those outside the painting left out).
 */
export function splitRects(w: number, h: number, horizontal: number, vertical: number, sortHorizontal: boolean, guides: { h?: readonly number[]; v?: readonly number[] } = {}): Array<{ x: number; y: number; w: number; h: number }> {
  const lines = (g: readonly number[], size: number): number[] => [0, ...g.filter((x) => x > 0 && x < size).sort((a, b) => a - b), size];
  const ys = guides.h && lines(guides.h, h), xs = guides.v && lines(guides.v, w);
  if (ys) horizontal = ys.length - 2;
  if (xs) vertical = xs.length - 2;
  const pw = Math.trunc(w / (vertical + 1)), ph = Math.trunc(h / (horizontal + 1)), out: Array<{ x: number; y: number; w: number; h: number }> = [];
  const outer = sortHorizontal ? horizontal + 1 : vertical + 1, inner = sortHorizontal ? vertical + 1 : horizontal + 1;
  for (let i = 0; i < outer; i++)
    for (let j = 0; j < inner; j++) {
      const row = sortHorizontal ? i : j, column = sortHorizontal ? j : i;
      // (a guide's place cut to a whole pixel, as the original's)
      const x = xs ? Math.trunc(xs[column]!) : column * pw, y = ys ? Math.trunc(ys[row]!) : row * ph;
      out.push({ x, y, w: xs ? Math.trunc(xs[column + 1]! - x) : pw, h: ys ? Math.trunc(ys[row + 1]! - y) : ph });
    }
  return out;
}

// ---- the Layer menu's Transform and Transform All Layers

/**
 * The pixel canvases a layer transform changes, as the original's: each node given and everything in it (a group's layers, a layer's
 * masks), locked ones left out; null: every layer of the painting (Transform All Layers).
 */
function canvasesOf(p: Painting, ids: readonly string[] | null): Array<[string, Canvas]> {
  const out = new Map<string, Canvas>();
  const add = (n: LayerMeta): void => {
    if (n.locked) return;
    const c = p.canvases.get(n.id);
    if (c && n.tiles) out.set(n.id, c);
    n.children?.forEach(add);
    n.masks?.forEach(add);
  };
  if (ids === null) p.nodes.forEach(add);
  else for (const id of ids) {
    const f = p.find(id);
    if (f) add(f.node);
  }
  return [...out];
}

/** Each canvas changed by `f` where it is; with a selection (unless `whole`), only its selected pixels, put back over the rest. */
function eachLayer(p: Painting, title: string, list: Array<[string, Canvas]>, f: (v: Dev) => Dev, whole = false): ImageChange {
  if (!list.length) return no("There is no unlocked layer with pixels to change.");
  const sel = whole ? null : p.selection;
  p.change(title, () => {
    for (const [id, c] of list) {
      if (!sel) putDev(c, f(devOfCanvas(c)));
      else {
        const part = makeCanvas(p.width, p.height), px = ctxOf(part), cx = ctxOf(c);
        px.drawImage(c, 0, 0);
        px.globalCompositeOperation = "destination-in";
        px.drawImage(sel, 0, 0);
        cx.globalCompositeOperation = "destination-out";
        cx.drawImage(sel, 0, 0);
        cx.globalCompositeOperation = "source-over";
        const moved = makeCanvas(p.width, p.height);
        putDev(moved, f(devOfCanvas(part)));
        cx.drawImage(moved, 0, 0);
      }
      p.touched(id, { x0: 0, y0: 0, x1: p.width, y1: p.height });
    }
  });
  return { ok: true, title };
}

/** The box a layer transform turns round: the selection's, else what the layers hold (null: nothing). */
function layersBox(p: Painting, list: Array<[string, Canvas]>): { x: number; y: number; w: number; h: number } | null {
  const s = selectedRect(p);
  if (s) return s;
  let b: { x: number; y: number; w: number; h: number } | null = null;
  for (const [, c] of list) {
    const e = exactBounds(devOfCanvas(c));
    if (!e) continue;
    b = b ? { x: Math.min(b.x, e.x), y: Math.min(b.y, e.y), w: Math.max(b.x + b.w, e.x + e.w) - Math.min(b.x, e.x), h: Math.max(b.y + b.h, e.y + e.h) - Math.min(b.y, e.y) } : e;
  }
  return b;
}

export type LayerTarget = readonly string[] | null;
const layerTitle = (ids: LayerTarget, one: string, many: string, all: string): string => (ids === null ? all : ids.length > 1 ? many.replace("%1", String(ids.length)) : one);

/** Rotate Layer (radians, clockwise) round the middle of what it holds (or of the selection), the painting's size kept; Bicubic. */
export function rotateLayers(p: Painting, ids: LayerTarget, radians: number): ImageChange {
  const list = canvasesOf(p, ids), box = layersBox(p, list), title = layerTitle(ids, "Rotate Layer", "Rotate %1 Layers", "Rotate All Layers");
  if (!box) return { ok: true, title, what: "Nothing to rotate" };
  const m = workerMatrix({ turn: radians }), ox = box.x + box.w / 2, oy = box.y + box.h / 2, filter = filterById("Bicubic");
  const tx = ox - (m[0] * ox + m[2] * oy + m[4]), ty = oy - (m[1] * ox + m[3] * oy + m[5]);
  return eachLayer(p, title, list, (v) => transformDev(v, { turn: radians, tx, ty, filter }));
}

/** Shear Layer (whole degrees) round the middle of what it holds; nothing when its size would not change, as the original's. Bilinear. */
export function shearLayers(p: Painting, ids: LayerTarget, angleX: number, angleY: number): ImageChange {
  const list = canvasesOf(p, ids), box = layersBox(p, list), title = layerTitle(ids, "Shear Layer", "Shear %1 Layers", "Shear All Layers");
  if (!box) return { ok: true, title, what: "Nothing to shear" };
  const shx = Math.tan((angleX * 3.1415926535897932385) / 180), shy = Math.tan((angleY * 3.1415926535897932385) / 180);
  const m = workerMatrix({ shx, shy }), r = mapRect(m, box);
  if (r.w === box.w && r.h === box.h) return { ok: true, title, what: "Nothing to shear" };
  const ox = box.x + box.w / 2, oy = box.y + box.h / 2, filter = filterById("Bilinear");
  const tx = ox - (m[0] * ox + m[2] * oy + m[4]), ty = oy - (m[1] * ox + m[3] * oy + m[5]);
  return eachLayer(p, title, list, (v) => transformDev(v, { shx, shy, tx, ty, filter }));
}

/** Resize Layer: what it holds (or the selection's box) to w × h px round its middle, with the filter. */
export function scaleLayers(p: Painting, ids: LayerTarget, w: number, h: number, filter: FilterStrategy): ImageChange {
  const list = canvasesOf(p, ids), box = layersBox(p, list), title = layerTitle(ids, "Scale Layer", "Scale %1 Layers", "Scale All Layers");
  if (!box) return { ok: true, title, what: "Nothing to scale" };
  const sx = Math.max(1, Math.round(w)) / box.w, sy = Math.max(1, Math.round(h)) / box.h;
  if (sx === 1 && sy === 1) return { ok: true, title, what: "No change" };
  const ox = box.x + box.w / 2, oy = box.y + box.h / 2;
  return eachLayer(p, title, list, (v) => transformDev(v, { sx, sy, tx: ox - sx * ox, ty: oy - sy * oy, filter }));
}

/** Scale Selection (Select › Scale…): the selection to w × h px round its box's middle, with the filter, as the original scales its mask. */
export function scaleSelection(p: Painting, w: number, h: number, filter: FilterStrategy): ImageChange {
  const box = selectedRect(p), sel = p.selection;
  if (!box || !sel) return no("Nothing is selected.");
  const sx = Math.max(1, Math.round(w)) / box.w, sy = Math.max(1, Math.round(h)) / box.h;
  if (sx === 1 && sy === 1) return { ok: true, title: "Scale Selection", what: "No change" };
  const ox = box.x + box.w / 2, oy = box.y + box.h / 2;
  p.change("Scale Selection", () => {
    putDev(sel, transformDev(devOfCanvas(sel), { sx, sy, tx: ox - sx * ox, ty: oy - sy * oy, filter }));
    if (!p.selectionAlpha()?.some((v) => v)) p.selection = null;
    p.keepSelection();
  });
  return { ok: true, title: "Scale Selection" };
}
/** The selection's box size (Scale Selection opens at it), or null. */
export const selectionSize = (p: Painting): { w: number; h: number } | null => selectedRect(p);

/** The size of what a layer shows (its exact bounds; the painting's size when it shows nothing). */
export function shownSize(p: Painting, id: string): { w: number; h: number } {
  const e = exactBounds(devOfCanvas(p.layerPicture(id)));
  return e ? { w: e.w, h: e.h } : { w: p.width, h: p.height };
}

/** The size Resize Layer opens at: what the layers hold, or the selection's box. */
export const layersSize = (p: Painting, ids: LayerTarget): { w: number; h: number } => layersBox(p, canvasesOf(p, ids)) ?? { w: p.width, h: p.height };

/** Offset Layer: the layers' pixels moved round inside the selection's box (the painting when nothing is selected). */
export function offsetLayers(p: Painting, ids: LayerTarget, dx: number, dy: number): ImageChange {
  const list = canvasesOf(p, ids), box = selectedRect(p) ?? { x: 0, y: 0, w: p.width, h: p.height };
  // (the whole box moves round: the selection does not cut it again)
  return eachLayer(p, layerTitle(ids, "Offset Layer", "Offset %1 Layers", "Offset All Layers"), list, (v) => offsetIn(v, Math.round(dx), Math.round(dy), box), true);
}

/** Mirror Layer (or All Layers) Horizontally (across) or Vertically: about the painting's middle, or with a selection its selected pixels about its box's middle. */
export function mirrorLayers(p: Painting, ids: LayerTarget, across: boolean): ImageChange {
  const title = ids === null ? (across ? "Mirror All Layers Horizontally" : "Mirror All Layers Vertically") : across ? "Mirror Layer Horizontally" : "Mirror Layer Vertically";
  const box = selectedRect(p) ?? { x: 0, y: 0, w: p.width, h: p.height };
  return eachLayer(p, title, canvasesOf(p, ids), (v) => mirrored(v, across ? box.x + box.w / 2 : box.y + box.h / 2, across));
}
