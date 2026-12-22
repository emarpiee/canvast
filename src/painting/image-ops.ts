/**
 * The Image menu's changes to the whole painting, as the original's: turn, shear, mirror, offset, scale, canvas size and trims. Each
 * changes every layer and mask that holds pixels, and the selection, whatever their locks (as the original's image commands do).
 * A change that keeps the painting's size is one undo step on it; one that changes its size gives a new painting (the app keeps the
 * one before to go back to, as for a crop).
 */
import { type Canvas, type LayerMeta, type Painting, ctxOf, makeCanvas, MAX_SIDE } from "./engine";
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

/** Every pixel canvas of the painting: its layers' and masks'. */
const pixelCanvases = (p: Painting): Array<[string, Canvas]> => [...p.canvases].filter(([id]) => p.find(id));

/** Each canvas and the selection changed where they are, as one undo step. */
function inPlace(p: Painting, title: string, f: (v: Dev) => Dev, retransform?: (t: Transform) => Transform): ImageChange {
  p.change(title, () => {
    if (retransform) for (const n of p.all()) for (const m of n.masks ?? []) if (m.transform) m.transform = retransform(m.transform);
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
function resized(p: Painting, title: string, w: number, h: number, f: (v: Dev) => Dev, retransform: (t: Transform) => Transform): ImageChange {
  if (w < 1 || h < 1) return no("That would leave nothing of the painting.");
  if (w > MAX_SIDE || h > MAX_SIDE) return no(`That would be ${w} × ${h} px; paintings here are at most ${MAX_SIDE} px a side.`);
  const next = p.remade(w, h, (from, to) => putDev(to, f(devOfCanvas(from))), retransform);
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
  return r.w === p.width && r.h === p.height ? inPlace(p, "Rotate Image", f, retransform) : resized(p, "Rotate Image", r.w, r.h, f, retransform);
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
  return inPlace(p, across ? "Mirror Image Horizontally" : "Mirror Image Vertically", (v) => mirrored(v, across ? p.width / 2 : p.height / 2, across), flip);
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
  return resized(p, "Resize Image", w, h, (v) => ({ ...v, x: v.x + x, y: v.y + y }), (t) => ({ ...t, dx: cx + t.dx + x - w / 2, dy: cy + t.dy + y - h / 2 }));
}

/** Scale Image To New Size: w × h px with the filter, at the resolution (pixels per inch). */
export function scaleImage(p: Painting, w: number, h: number, resolution: number, filter: FilterStrategy): ImageChange {
  w = Math.round(w);
  h = Math.round(h);
  const sizeChanged = w !== p.width || h !== p.height, resChanged = Math.abs(resolution - p.resolution) > 1e-9;
  if (!sizeChanged && !resChanged) return { ok: true, title: "Scale Image", what: "No change" };
  const sx = w / p.width, sy = h / p.height;
  const r = resized(p, sizeChanged ? "Scale Image" : "Change Image Resolution", w, h, sizeChanged ? (v) => transformDev(v, { sx, sy, filter }) : (v) => v, linear([sx, 0, 0, sy]));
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

/** A canvas of a picture's box (for a new painting or a file). */
export function canvasOfDev(v: Dev): Canvas {
  const c = makeCanvas(Math.max(1, v.w), Math.max(1, v.h));
  putDev(c, { ...v, x: 0, y: 0 });
  return c;
}

export { cut };
