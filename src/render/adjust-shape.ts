/**
 * Adjustments of a shape, a pen stroke or a text, and the shadows of any object: they have no pixels of their own, so the object is drawn on a
 * scratch layer the size of its box (cut to the canvas it is drawn on, with room for a blur or a shadow), adjusted there, given its inner shadow,
 * and put on the canvas with its drop shadow and its blend mode. The colour adjustments go through the SVG filter of the adjustments on the
 * graphics card (the pixels are never read back, so zooming stays smooth); where the canvas has no `filter` they are made on the pixels. Blur and
 * shadows are shares of the object's whole size on screen, so zooming does not change how they look.
 */
import { drawnBlend, type CanvasObject } from "../doc/model";
import { isGradient, type Paint } from "../doc/paint";
import type { Adjust } from "../doc/adjust";
import { ADJUSTMENTS, SHADOW_OFFSET, SHADOW_SOFT, hasShadow, isNeutral, layersOf, needsPixels, reachFraction, shadowOf } from "../doc/adjust";
import { adjustsContents } from "../doc/containers";
import { projectedWith, type FarView, type ProjectedObject, type SeenFar } from "./projection";
import { adjustInto } from "./adjust-image";
import { morphFilter, playingFilter } from "./adjust-filter";
import { withClipExtra } from "./draw-objects";
import { pixelCell, pixelateInto, typedBlur } from "./blur-types";
import { surfaceInto } from "./surface";
import { radiansFromAngle } from "../core/angle";

/** Largest scratch layer (device px at its own resolution): a bigger one is made smaller and drawn scaled up (what is blurred is smooth). */
const MAX_PIXELS = 4_000_000;
/** Room for antialiasing and sharpening beyond the box (px). */
const MARGIN = 6;
/** Farthest from the view (CSS px) a layer reaches: shapes are only drawn so far out (draw-objects.ts), so there is nothing to blur from beyond. */
const MAX_REACH = 2 ** 13 - 64;
/**
 * The size (CSS px) blur and shadows are shares of stops growing here. Zoomed far into an object it is millions of px wide, and a blur that wide would
 * need the shape drawn that far out of the view (it is drawn only a few thousand px past it): from here the blur keeps the width it has (about 330 px
 * at most), which is what the eye sees of it anyway: a soft edge near, and a flat colour once the edge is out of view.
 */
const REF_MAX = 2 ** 14;
/** A blur of this many px at the layer's own resolution is smooth enough that the layer can be made smaller. */
const SMOOTH_PX = 24;
/** The most a shadow is grown or shrunk by at the layer's own resolution (the filter that does it is slower the wider it is). */
const MAX_SPREAD_PX = 48;
const layers: HTMLCanvasElement[] = [];
/** Where this drawing's scratch layers start: a sheet adjusted with what is on it draws adjusted objects inside its own, on layers of their own. */
let base = 0;
const NESTED = 10;

/** A scratch canvas of this size, cleared (the context is plain: the pixels stay on the graphics card). */
function layer(i: number, w: number, h: number): CanvasRenderingContext2D {
  const c = (layers[base + i] ??= document.createElement("canvas"));
  c.width = w; // (also clears it, and resets the state)
  c.height = h;
  return c.getContext("2d")!;
}

/**
 * Finished layers, kept for the zoom they were made at: a pan draws thin strips and a zoom bands, and each had every blur it met made again whole
 * for a few pixels of it, hundreds a second, more than a graphics card keeps up with. One is kept only when it holds the whole object (nothing cut
 * off at the edge of the view), so it is the same wherever the view goes. An object changed is another object, so none is ever old.
 */
interface KeptLayer { readonly obj: CanvasObject; readonly a: number; readonly d: number; readonly bw: number; readonly bh: number; readonly fx: number; readonly fy: number; readonly s: number; /** A group's: the canvas's revision it was made at. */ readonly rev: number; /** From the layer's corner to the object's. */ readonly ox: number; readonly oy: number; readonly canvas: HTMLCanvasElement }
/** The most device px they have together (about 100 MB), one of them, and how many (zooms, pictures round the view) an object has. */
const KEPT_PX = 24_000_000, KEPT_ONE_PX = 1_500_000, KEPT_SIDE = 4096, KEPT_EACH = 3;
const kept = new Map<CanvasObject, KeptLayer[]>();
let keptPx = 0;
/** Objects drawn before: one drawn a single time (a step of a drag or of a slider is another object each) is not kept. */
const drawnOnce = new WeakSet<CanvasObject>();
/** Forget them (the graphics card dropped what it held). */
export const dropKeptLayers = (): void => (kept.clear(), void (keptPx = 0));
/** How many layers were made, and how many laid again (tests and benches). */
export const layerStats = { made: 0, laid: 0 };
const NEAR = 1 / 128;

/** Whether its look comes from itself alone, at this zoom: plain colours and gradients, no picture still to come, nothing of other objects in it. */
function keepable(po: ProjectedObject): boolean {
  const o = po.obj, plain = (p: Paint | null | undefined): boolean => p === null || p === undefined || typeof p === "string" || isGradient(p);
  if (po.exact || po.cover || po.rotated || po.synth || po.regionFills || po.fillPath || po.strokePolys || layersOf(o.adjust).some((l) => l.blurType || l.grain || l.surfaceStrength || l.pixelate || l.sharpen)) return false; // (a texture starts at its layer's corner: made whole, it would lie a little differently)
  return o.kind === "stroke" || (o.kind === "path" && !o.container && !o.along && !o.grain && !o.net && plain(o.fill) && plain(o.stroke));
}
/**
 * Whether its layer may be laid a part of a pixel from where it was made (a pan stops between pixels): only a plain blur, of this many device px or
 * more, with nothing sharp made after it. The next pixel of such a layer is nearly the same, so what is between two of them is too.
 */
const SOFT_PX = 2.5;
const soft = (a: Adjust, sigma: number): boolean => sigma >= SOFT_PX && Object.entries(a).every(([k, v]) => !v || k === "blur" || (ADJUSTMENTS as ReadonlyArray<{ key: string; pointwise: boolean }>).some((x) => x.key === k && x.pointwise));
/**
 * While a pan draws its strips, every kept layer may be laid to the nearest whole pixel: the strips are a part of a pixel off as it is, and the
 * picture is made exactly once the view rests. True when one was: the picture is then made again at rest.
 */
let moving = false, laidNear = false;
export function whileMoving(draw: () => void): boolean {
  (moving = true), (laidNear = false);
  try {
    draw();
  } finally {
    moving = false;
  }
  return laidNear;
}
function keep(e: KeptLayer): void {
  const list = kept.get(e.obj) ?? [];
  kept.delete(e.obj); // (the last used are last)
  list.push(e);
  keptPx += e.canvas.width * e.canvas.height;
  if (list.length > KEPT_EACH) { const old = list.shift()!; keptPx -= old.canvas.width * old.canvas.height; }
  kept.set(e.obj, list);
  for (const [o, l] of kept) {
    if (keptPx <= KEPT_PX || o === e.obj) break;
    for (const x of l) keptPx -= x.canvas.width * x.canvas.height;
    kept.delete(o);
  }
}

const maxBlur = (a: Adjust): number => Math.max(0, ...layersOf(a).map((l) => l.blur ?? 0));

/** The longer side of the object's box on screen (px), or `fallback` when it is unbounded. */
function refSize(po: ProjectedObject, fallback: number): number {
  const w = po.box.maxX - po.box.minX, h = po.box.maxY - po.box.minY;
  const m = Math.max(w, h);
  return Math.min(REF_MAX, Number.isFinite(m) && m > 0 ? m : fallback);
}

/** How far (CSS px) the adjustments spread the object past its box: what a tile must also take in (see TileCache). */
export function adjustReach(po: ProjectedObject, fallback = 1000): number {
  const a = po.obj.adjust;
  if (!a || (po.obj.kind === "image" && !hasShadow(a))) return 0;
  return Math.min(MAX_REACH, MARGIN + reachFraction(a, po.obj.kind === "image") * refSize(po, fallback));
}

const rgba = (hex: string, a: number): string => `rgba(${parseInt(hex.slice(1, 3), 16)},${parseInt(hex.slice(3, 5), 16)},${parseInt(hex.slice(5, 7), 16)},${a})`;

/**
 * Draw `body` (which paints the object on the context it is given, with the canvas transform of `ctx`) adjusted. `colour`: the adjustments of the
 * colours and the blur are made here too (a picture has them made in its own pixels already: only its shadows are).
 * A blur wider than SMOOTH_PX px (deep in, where it is as wide as the view) or a layer bigger than MAX_PIXELS is made at half, quarter ... the
 * resolution and drawn scaled up: what is blurred has no detail to lose, and the cost stays the same at any zoom.
 */
/** Paints the thing as it is seen now or, when given, as seen from farther out. */
type PaintSeen = (c: CanvasRenderingContext2D, far?: SeenFar) => void;

/** `at`: the place on `ctx` (device px) grain and pixel cells start from, so that a part made apart lines up with the rest (B30); none: the layer's corner. */
export function drawAdjusted(ctx: CanvasRenderingContext2D, po: ProjectedObject, a: Adjust, body: PaintSeen, colour = true, alpha = 1, at?: { x: number; y: number },
  /** `body` draws `po`'s own object and nothing else: its layer may be kept. A number: the object and all that is on it, wholly, as of this revision of the canvas. */
  own: boolean | number = false): void {
  const t = ctx.getTransform();
  const W = ctx.canvas.width, H = ctx.canvas.height;
  if (t.b !== 0 || t.c !== 0 || t.a <= 0 || t.d <= 0) return body(ctx); // (the canvas is only ever scaled and moved here)
  const far = po.cover || Math.max(po.box.maxX - po.box.minX, po.box.maxY - po.box.minY) > REF_MAX * 1.001 ? po.far?.() : undefined;
  if (far) return drawDeep(ctx, po, far, a, body, colour, alpha);
  const refCss = refSize(po, Math.max(W / t.a, H / t.d));
  // (an inner shadow is cast by what lies outside the thing, as far out as it is wide: with less room it paled, differently at every zoom)
  const inner = shadowOf(a, "inner");
  const pad = Math.max(adjustReach(po, refCss) || MARGIN, inner ? Math.min(MAX_REACH, MARGIN + innerReach(inner) * refCss) : 0);
  // the box in device px, with room, cut to the canvas and the room
  let x0 = Math.max(Math.floor(po.box.minX * t.a + t.e - pad * t.a), Math.floor(-pad * t.a));
  let y0 = Math.max(Math.floor(po.box.minY * t.d + t.f - pad * t.d), Math.floor(-pad * t.d));
  let x1 = Math.min(Math.ceil(po.box.maxX * t.a + t.e + pad * t.a), Math.ceil(W + pad * t.a));
  let y1 = Math.min(Math.ceil(po.box.maxY * t.d + t.f + pad * t.d), Math.ceil(H + pad * t.d));
  if (!(x1 > x0 && y1 > y0)) return;
  const refFull = refCss * t.a;
  // (Pixel cells start from the thing's own corner: from the layer's, which the view cuts, they moved over the thing as the view panned or zoomed, and its
  // colours with them. And what the view cuts holds whole cells: one cut in two was mixed with the nothing past the cut, and let through what is behind)
  const bx0 = po.box.minX * t.a + t.e, by0 = po.box.minY * t.d + t.f, corner = at ?? (a.pixelate ? { x: bx0, y: by0 } : undefined);
  const cellFull = colour ? pixelCell(a.pixelate ?? 0, refFull) : 0;
  if (corner && cellFull >= 2) {
    const before = (v: number, from: number): number => Math.floor(from + Math.floor((v - from) / cellFull) * cellFull), after = (v: number, from: number): number => Math.ceil(from + Math.ceil((v - from) / cellFull) * cellFull);
    (x0 = before(x0, corner.x)), (y0 = before(y0, corner.y)), (x1 = after(x1, corner.x)), (y1 = after(y1, corner.y));
  }
  let fw = x1 - x0, fh = y1 - y0;
  // how many times smaller the layer is made
  const sigma = colour ? (maxBlur(a) / 100) * 0.02 * refFull : 0;
  const spreadFull = Math.max(0, shadowOf(a, "drop")?.spread ?? 0, Math.abs(shadowOf(a, "inner")?.spread ?? 0)) * SHADOW_SOFT * refFull;
  let s = 1;
  while ((sigma / s > SMOOTH_PX || spreadFull / s > MAX_SPREAD_PX || (fw / s) * (fh / s) > MAX_PIXELS) && s < 1024) s *= 2;
  // The whole of it, past the edge of the view too, when that is no large layer: then it is kept, and laid again as it is.
  let extra = pad + (cellFull >= 2 ? cellFull / t.a : 0), keepAt: Omit<KeptLayer, "canvas"> | null = null;
  const may = typeof own === "number" || (own && keepable(po)), rev = typeof own === "number" ? own : -1;
  if (may && !drawnOnce.has(po.obj)) drawnOnce.add(po.obj);
  else if (may) {
    const bx = po.box.minX * t.a + t.e, by = po.box.minY * t.d + t.f, bw = (po.box.maxX - po.box.minX) * t.a, bh = (po.box.maxY - po.box.minY) * t.d;
    const X0 = Math.floor(bx - pad * t.a), Y0 = Math.floor(by - pad * t.d), X1 = Math.ceil(bx + bw + pad * t.a), Y1 = Math.ceil(by + bh + pad * t.d);
    const lw = (X1 - X0) / s, lh = (Y1 - Y0) / s;
    if (lw <= KEPT_SIDE && lh <= KEPT_SIDE && lw * lh <= KEPT_ONE_PX) {
      const fx = bx - Math.floor(bx), fy = by - Math.floor(by), had = kept.get(po.obj), any = soft(a, sigma) || moving;
      const e = had?.find((k) => k.rev === rev && k.a === t.a && k.d === t.d && k.s === s && Math.abs(k.bw - bw) < NEAR && Math.abs(k.bh - bh) < NEAR && (any || (Math.abs(k.fx - fx) < NEAR && Math.abs(k.fy - fy) < NEAR)));
      if (e) {
        kept.delete(po.obj), kept.set(po.obj, had!); // (used last)
        layerStats.laid++;
        // (its corner lies as far from the object's as when it was made)
        const whole = Math.abs(e.fx - fx) < NEAR && Math.abs(e.fy - fy) < NEAR, blurred = soft(a, sigma);
        if (!whole && !blurred) laidNear = true;
        const at = whole ? { x: X0, y: Y0 } : blurred ? { x: bx - e.ox, y: by - e.oy } : { x: Math.round(bx - e.ox), y: Math.round(by - e.oy) };
        return lay(ctx, po, e.canvas, at.x, at.y, s, alpha);
      }
      keepAt = { obj: po.obj, a: t.a, d: t.d, bw, bh, fx, fy, s, rev, ox: bx - X0, oy: by - Y0 };
      extra = Math.max(pad, -X0 / t.a, -Y0 / t.d, (X1 - W) / t.a, (Y1 - H) / t.d) + pad;
      x0 = X0, y0 = Y0, x1 = X1, y1 = Y1, fw = x1 - x0, fh = y1 - y0;
    }
  }
  // (cut by the edge of what is drawn, and its shadow wide: from farther out, rather than all that far past the edge)
  if (inner && !keepAt && (inner.blur * SHADOW_SOFT * refFull > SMOOTH_PX || (fw * fh > MAX_PIXELS)) && (po.box.minX * t.a + t.e < 0 || po.box.minY * t.d + t.f < 0 || po.box.maxX * t.a + t.e > W || po.box.maxY * t.d + t.f > H)) {
    const seen = po.far?.();
    if (seen) return drawDeep(ctx, po, seen, a, body, colour, alpha);
  }
  const w = Math.ceil(fw / s), h = Math.ceil(fh / s);
  const refDev = refFull / s; // (the size every blur and offset is a share of, at the layer's resolution)
  // (the layer's first pixel, from where the cells start, at its resolution)
  const from = corner && { x: (x0 - corner.x) / s, y: (y0 - corner.y) / s };
  const draw = (g: CanvasRenderingContext2D): void => {
    g.setTransform(t.a / s, 0, 0, t.d / s, (t.e - x0) / s, (t.f - y0) / s);
    base += NESTED;
    try {
      withClipExtra(extra, () => body(g));
    } finally {
      base -= NESTED;
    }
    g.setTransform(1, 0, 0, 1, 0, 0);
  };
  // (where the whole object is on the layer: what runs from one side of it to the other, or lies on it, stays with it as the view moves)
  const whole = { x0: (po.box.minX * t.a + t.e - x0) / s, y0: (po.box.minY * t.d + t.f - y0) / s, x1: (po.box.maxX * t.a + t.e - x0) / s, y1: (po.box.maxY * t.d + t.f - y0) / s, turn: radiansFromAngle(po.obj.rot ?? 0) };
  const placed = [whole.x0, whole.y0, whole.x1, whole.y1].every((v) => Math.abs(v) < 1e7) ? whole : { x0: 0, y0: 0, x1: w, y1: h, turn: 0 };
  let out: HTMLCanvasElement;
  // (a blur of another type is made after the colour, from copies of the layer: the filter then has no blur of its own)
  const typed = colour && a.blurType && maxBlur(a) ? a.blurType : null;
  // Saturation, vibrance and a gradient map keep how light each colour looks (OKLab, as on a picture), which a filter cannot: those are made
  // on the pixels, the whole stack, as a picture's are; the rest goes through the filter on the graphics card.
  const gpu = !colour || ("filter" in ctx && !needsPixels(a));
  const filter = colour && gpu ? playingFilter(typed ? { ...a, blur: 0 } : a, refDev) : "";
  if (gpu) {
    const g0 = layer(0, w, h);
    draw(g0);
    out = g0.canvas;
    if (filter) {
      // On the graphics card: the layer goes through the SVG filter of the adjustments as it is drawn.
      const g1 = layer(1, w, h);
      g1.filter = filter;
      g1.drawImage(out, 0, 0);
      g1.filter = "none";
      out = g1.canvas;
    }
  } else {
    // (no canvas filter here: the same adjustments are made on the pixels)
    const c = (layers[base] ??= document.createElement("canvas"));
    c.width = w;
    c.height = h;
    if (!adjustInto(c, draw, a, refDev, from, placed)) return body(ctx);
    out = c;
  }
  if (typed && gpu) out = typedBlur(out, typed, (maxBlur(a) / 100) * 0.02 * refDev, a, placed);
  if (colour && a.pixelate && gpu) pixelateInto(out, pixelCell(a.pixelate, refDev), a.pixelShape === "dots", from);
  if (colour && gpu) for (const l of layersOf(a)) surfaceInto(out, l, refDev, { x: placed.x0, y: placed.y0 }, placed.turn);
  if (inner) {
    const g3 = innerShade(out, inner, refDev);
    g3.globalCompositeOperation = "destination-in";
    g3.drawImage(out, 0, 0);
    const base = out.getContext("2d")!;
    base.globalCompositeOperation = "source-atop";
    base.globalAlpha = inner.opacity;
    base.drawImage(g3.canvas, 0, 0);
    base.globalAlpha = 1;
    base.globalCompositeOperation = "source-over";
  }
  const drop = shadowOf(a, "drop");
  let shown = out;
  if (drop) {
    // behind it: its shape (grown by the spread) in the shadow colour, moved, blurred, then the object over it
    const fin = castShadow(out, drop, refDev);
    fin.globalAlpha = 1;
    fin.drawImage(out, 0, 0);
    shown = fin.canvas;
  }
  layerStats.made++;
  lay(ctx, po, shown, x0, y0, s, alpha);
  // (the scratch layer it is on becomes the kept one: another is made in its place when next asked for)
  const i = keepAt ? layers.indexOf(shown) : -1;
  if (keepAt && i >= 0) {
    delete layers[i];
    keep({ ...keepAt, canvas: shown });
  }
}

type Shadow = NonNullable<ReturnType<typeof shadowOf>>;
/** How far out of the thing what casts its inner shadow lies, as a share of its size. */
const innerReach = (s: Shadow): number => Math.max(Math.abs(s.x), Math.abs(s.y)) * SHADOW_OFFSET + 3 * s.blur * SHADOW_SOFT + Math.abs(s.spread) * SHADOW_SOFT;

/** The shade an inner shadow lays over `out` (a layer holding the thing), not yet cut to it: what is not under the thing, made smaller by the spread, moved by the offset, blurred. */
function innerShade(out: HTMLCanvasElement, inner: Shadow, refDev: number): CanvasRenderingContext2D {
  const w = out.width, h = out.height;
  let hole = out;
  if (inner.spread) {
    const e = layer(4, w, h);
    e.filter = morphFilter(inner.spread > 0 ? "erode" : "dilate", Math.abs(inner.spread) * SHADOW_SOFT * refDev); // (less than nothing: the inner shadow drawn in from further out)
    e.drawImage(out, 0, 0);
    e.filter = "none";
    hole = e.canvas;
  }
  const g2 = layer(2, w, h);
  g2.fillStyle = rgba(inner.colour, 1);
  g2.fillRect(0, 0, w, h);
  g2.globalCompositeOperation = "destination-out";
  g2.drawImage(hole, inner.x * SHADOW_OFFSET * refDev, inner.y * SHADOW_OFFSET * refDev);
  const g3 = layer(3, w, h);
  if (inner.blur) g3.filter = `blur(${(inner.blur * SHADOW_SOFT * refDev).toFixed(2)}px)`;
  g3.drawImage(g2.canvas, 0, 0);
  g3.filter = "none";
  return g3;
}

/** The drop shadow of what `out` holds, on a layer of its own: its shape (grown by the spread) in the shadow's colour, moved, blurred. */
function castShadow(out: HTMLCanvasElement, drop: Shadow, refDev: number): CanvasRenderingContext2D {
  const w = out.width, h = out.height;
  const sh = layer(4, w, h);
  if (drop.spread) sh.filter = morphFilter(drop.spread > 0 ? "dilate" : "erode", Math.abs(drop.spread) * SHADOW_SOFT * refDev); // (less than nothing: the shadow shrunk)
  sh.drawImage(out, 0, 0);
  sh.filter = "none";
  sh.globalCompositeOperation = "source-in";
  sh.fillStyle = rgba(drop.colour, 1);
  sh.fillRect(0, 0, w, h);
  const fin = layer(5, w, h);
  if (drop.blur) fin.filter = `blur(${(drop.blur * SHADOW_SOFT * refDev).toFixed(2)}px)`;
  fin.globalAlpha = drop.opacity;
  fin.drawImage(sh.canvas, drop.x * SHADOW_OFFSET * refDev, drop.y * SHADOW_OFFSET * refDev);
  fin.filter = "none";
  return fin;
}

/** The most device px a cell of pixelate has in a picture made from farther out. */
const CELL_PX = 32;
/** The most such a picture is enlarged: past it the view lies within a quarter of one of its px, one colour, whatever more it would be. */
const MAX_ENLARGED = 4096;
const eachLayer = (a: Adjust, f: (l: Adjust) => Adjust): Adjust => ({ ...f(a), ...(a.next ? { next: eachLayer(a.next, f) } : {}) });
const noShadow = (l: Adjust): Adjust => ({ ...l, dropOpacity: 0, innerOpacity: 0 });
const textured = (l: Adjust): Adjust => ({ grain: l.grain, grainSize: l.grainSize, grainColour: l.grainColour, surface: l.surface, surfaceStrength: l.surfaceStrength, surfaceSize: l.surfaceSize, surfaceSeed: l.surfaceSeed }) as Adjust;
const untextured = (l: Adjust): Adjust => ({ ...noShadow(l), grain: 0, sharpen: 0, surface: undefined }) as unknown as Adjust;

/**
 * A thing far larger than the view, or with a wide inner shadow and cut by its edge (`ProjectedObject.far`). Its blur, its cells and its shadows are shares of its size, so thousands or millions of
 * px wide here, from edges far out of the view: each is made as it is from farther out, where it is small (`SMOOTH_PX`), all round the view, and
 * laid enlarged. They are smooth, so nothing is lost, and what the view shows is the same colour at any depth. The thing itself, where it has no
 * blur, is drawn at its full size, so its edges stay sharp.
 */
function drawDeep(ctx: CanvasRenderingContext2D, po: ProjectedObject, far: FarView, a: Adjust, body: PaintSeen, colour: boolean, alpha: number): void {
  const near = projectedWith(po, { far: undefined });
  const t = ctx.getTransform(), W = ctx.canvas.width, H = ctx.canvas.height;
  const spread = MARGIN + 2 ** Math.min(60, far.size) * reachFraction(a, !colour);
  const x0 = Math.max(0, Math.floor((po.box.minX - spread) * t.a + t.e)), y0 = Math.max(0, Math.floor((po.box.minY - spread) * t.d + t.f));
  const x1 = Math.min(W, Math.ceil((po.box.maxX + spread) * t.a + t.e)), y1 = Math.min(H, Math.ceil((po.box.maxY + spread) * t.d + t.f));
  const w = x1 - x0, h = y1 - y0;
  if (!(w > 0 && h > 0)) return;
  const size = far.size + Math.log2(t.a); // (log2 of its device px)
  const blur = colour ? (maxBlur(a) / 100) * 0.02 : 0, cell = colour ? pixelCell(a.pixelate ?? 0, 1) : 0; // (shares of its size, as are all below)
  const flat = eachLayer(a, untextured);
  const was = base;
  /** Lay on `g` what `make` makes of the thing seen from where the softest of it is small. */
  const fromFar = (g: CanvasRenderingContext2D, e: { blur: number; spread: number; x: number; y: number }, make: (out: HTMLCanvasElement, ref: number) => HTMLCanvasElement): void => {
    const u = Math.max(blur / SMOOTH_PX, cell / CELL_PX, e.blur / SMOOTH_PX, e.spread / MAX_SPREAD_PX);
    // shortcut: a shadow with no blur is drawn sharp to 2^40 px, and one grown or shrunk with no blur is soft from REF_MAX on; place their edges exactly if that is ever seen
    const out = Math.max(0, Math.ceil(size + Math.log2(Math.max(u, 1 / (u ? REF_MAX * t.a : 2 ** 40))))), k = 2 ** out, ref = 2 ** (size - out);
    const pad = Math.ceil((6 * blur + cell + 3 * e.blur + e.spread) * ref) + MARGIN;
    const cw = Math.ceil(w / k) + 2 * pad, ch = Math.ceil(h / k) + 2 * pad;
    const seen = far.at(out, cw / t.a, ch / t.d, ((x0 + w / 2 - t.e) / t.a - far.vp.width / 2) / k - (e.x * ref) / t.a, ((y0 + h / 2 - t.f) / t.d - far.vp.height / 2) / k - (e.y * ref) / t.d);
    base += NESTED;
    try {
      const f = layer(0, cw, ch);
      f.setTransform(t.a, 0, 0, t.d, 0, 0);
      base += NESTED;
      if (!colour) body(f, seen);
      else if (seen.po || seen.kids.length) {
        // (the sheet itself may lie out of this view, and only what is on it in it)
        const all = seen.po ?? projectedWith(near, { box: { minX: 0, minY: 0, maxX: Math.max(cw, ref) / t.a, maxY: Math.max(ch, ref) / t.d } });
        drawAdjusted(f, projectedWith(all, { far: undefined }), flat, (c) => body(c, seen), true, 1, seen.po ? { x: seen.po.box.minX * t.a, y: seen.po.box.minY * t.d } : undefined);
      }
      const made = make(f.canvas, ref), z = Math.min(k, MAX_ENLARGED);
      g.imageSmoothingQuality = "high";
      g.imageSmoothingEnabled = !(cell && !blur && made === f.canvas); // (cells keep their edges)
      g.drawImage(made, w / 2 - (cw / 2) * z, h / 2 - (ch / 2) * z, cw * z, ch * z);
      g.imageSmoothingEnabled = true;
    } finally {
      base = was;
    }
  };
  const own = layer(0, w, h);
  /** Drawn at its own size on `g`, where it lies. */
  const here = (g: CanvasRenderingContext2D, adj: Adjust | null, paint: PaintSeen): void => {
    g.setTransform(t.a, 0, 0, t.d, t.e - x0, t.f - y0);
    base += NESTED;
    try {
      if (adj) drawAdjusted(g, near, adj, paint);
      else paint(g);
    } finally {
      base = was;
    }
    g.setTransform(1, 0, 0, 1, 0, 0);
  };
  let shown = own;
  if (blur || cell) {
    fromFar(own, { blur: 0, spread: 0, x: 0, y: 0 }, (out) => out);
    const texture = eachLayer(a, textured);
    if (!po.cover && !isNeutral(texture)) {
      shown = layer(1, w, h);
      here(shown, texture, (c) => c.drawImage(own.canvas, (x0 - t.e) / t.a, (y0 - t.f) / t.d, w / t.a, h / t.d));
    }
  } else here(own, !colour || (po.cover && !adjustsContents(po.obj)) ? null : po.cover ? flat : eachLayer(a, noShadow), body); // (a colour over the whole view is adjusted as it is painted)
  const share = (s: Shadow): { blur: number; spread: number; x: number; y: number } => ({ blur: s.blur * SHADOW_SOFT, spread: Math.abs(s.spread) * SHADOW_SOFT, x: s.x * SHADOW_OFFSET, y: s.y * SHADOW_OFFSET });
  const inner = shadowOf(a, "inner"), drop = shadowOf(a, "drop");
  if (inner) {
    shown.globalCompositeOperation = "source-atop";
    shown.globalAlpha = inner.opacity;
    fromFar(shown, share(inner), (out, ref) => innerShade(out, { ...inner, x: 0, y: 0 }, ref).canvas);
    shown.globalAlpha = 1;
    shown.globalCompositeOperation = "source-over";
  }
  if (drop) {
    const under = layer(2, w, h);
    fromFar(under, share(drop), (out, ref) => castShadow(out, { ...drop, x: 0, y: 0 }, ref).canvas);
    under.drawImage(shown.canvas, 0, 0);
    shown = under;
  }
  layerStats.made++;
  lay(ctx, po, shown.canvas, x0, y0, 1, alpha);
}

/** log2 of a thing's size on screen from which its shadows and blurs change by less than one shade of colour across a view. */
const ONE_SHADE = 22;
/**
 * A thing (with all that is on it) that covers the view in one colour, adjusted: made on a few px and laid over all of it, instead of every filter
 * run over the whole view for one colour. False: its shadows or blur may still show a slope across the view.
 */
export function drawOneColour(ctx: CanvasRenderingContext2D, po: ProjectedObject, a: Adjust, paint: (c: CanvasRenderingContext2D, a: Adjust) => void): boolean {
  const t = ctx.getTransform();
  if (t.b !== 0 || t.c !== 0) return false;
  if (hasShadow(a) || maxBlur(a)) {
    const far = po.far?.();
    if (!far || far.size < ONE_SHADE) return false;
  }
  const n = 16, g = layer(9, n, n); // (9: none of the layers the drawing in it uses)
  g.setTransform(t.a, 0, 0, t.d, 0, 0);
  base += NESTED;
  try {
    paint(g, eachLayer(a, (l) => ({ ...l, grain: 0, sharpen: 0, surface: undefined }) as unknown as Adjust));
  } finally {
    base -= NESTED;
  }
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  if (po.obj.blend) ctx.globalCompositeOperation = drawnBlend(po.obj.blend);
  ctx.drawImage(g.canvas, n / 4, n / 4, n / 2, n / 2, 0, 0, ctx.canvas.width, ctx.canvas.height);
  ctx.restore();
  return true;
}

/** Put a finished layer, made `s` times smaller, on the canvas at (x0, y0) (device px). */
function lay(ctx: CanvasRenderingContext2D, po: ProjectedObject, shown: HTMLCanvasElement, x0: number, y0: number, s: number, alpha: number): void {
  const w = shown.width, h = shown.height;
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = alpha;
  if (po.obj.blend) ctx.globalCompositeOperation = drawnBlend(po.obj.blend);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(shown, 0, 0, w, h, x0, y0, w * s, h * s);
  ctx.restore();
}

/**
 * An adjustment shape (ADR 0188): what is already drawn under it on `ctx`, inside its outline (`outline` adds it to the context's path, in its
 * CSS px), made again with the adjustments. The pixels are taken from the canvas as far as it holds them (a tile is drawn with room for this: see
 * TileCache), with room round the outline for a blur to read what lies next to it. The shape's opacity is how much of the adjusted picture covers
 * the plain one; its shadows are not made (it has nothing of its own to cast one).
 */
export function drawBackdrop(ctx: CanvasRenderingContext2D, po: ProjectedObject, a: Adjust, outline: (c: CanvasRenderingContext2D) => void, evenodd = false,
  /** The only part being drawn (CSS px, a strip a pan uncovered): only it is made again, from what lies round it as far as the adjustments
   * reach. Made for the whole shape at each strip, one blur over the view took 40 ms a frame and grain 120 (B30). */
  area?: { minX: number; minY: number; maxX: number; maxY: number }): void {
  const t = ctx.getTransform();
  if (t.b !== 0 || t.c !== 0 || t.a <= 0 || t.d <= 0) return;
  const W = ctx.canvas.width, H = ctx.canvas.height;
  const pad = adjustReach(po, Math.max(W / t.a, H / t.d)) || MARGIN;
  // (what is written: the shape's box and its reach, on the canvas, in the area; what is read: that and the reach round it)
  const wx0 = Math.max(0, Math.floor((Math.max(po.box.minX - pad, area?.minX ?? -Infinity)) * t.a + t.e)), wy0 = Math.max(0, Math.floor((Math.max(po.box.minY - pad, area?.minY ?? -Infinity)) * t.d + t.f));
  const wx1 = Math.min(W, Math.ceil((Math.min(po.box.maxX + pad, area?.maxX ?? Infinity)) * t.a + t.e)), wy1 = Math.min(H, Math.ceil((Math.min(po.box.maxY + pad, area?.maxY ?? Infinity)) * t.d + t.f));
  if (!(wx1 > wx0 && wy1 > wy0)) return;
  const x0 = Math.max(0, Math.floor((po.box.minX - pad) * t.a + t.e), area ? wx0 - Math.ceil(pad * t.a) : 0), y0 = Math.max(0, Math.floor((po.box.minY - pad) * t.d + t.f), area ? wy0 - Math.ceil(pad * t.d) : 0);
  const x1 = Math.min(W, Math.ceil((po.box.maxX + pad) * t.a + t.e), area ? wx1 + Math.ceil(pad * t.a) : W), y1 = Math.min(H, Math.ceil((po.box.maxY + pad) * t.d + t.f), area ? wy1 + Math.ceil(pad * t.d) : H);
  const w = x1 - x0, h = y1 - y0;
  if (!(w > 0 && h > 0)) return;
  const snap = layer(6, w, h);
  snap.drawImage(ctx.canvas, x0, y0, w, h, 0, 0, w, h);
  const plain: Adjust = { ...a, dropOpacity: 0, innerOpacity: 0 };
  const strength = Math.max(0, Math.min(1, po.obj.opacity));
  // The adjusted picture of what is under it, on a layer of the snapshot's size (the canvas's transform, moved to the snapshot's corner).
  const adj = layer(7, w, h);
  adj.setTransform(t.a, 0, 0, t.d, t.e - x0, t.f - y0);
  // (grain and pixel cells start from the shape's corner, as it lies on the canvas: a strip made apart lines up with the rest)
  const corner = Number.isFinite(po.box.minX) && Number.isFinite(po.box.minY) ? { x: po.box.minX * t.a + t.e - x0, y: po.box.minY * t.d + t.f - y0 } : undefined;
  drawAdjusted(adj, projectedWith(po, { far: undefined }), plain, (g) => g.drawImage(snap.canvas, (x0 - t.e) / t.a, (y0 - t.f) / t.d, w / t.a, h / t.d), true, 1, corner);
  adj.setTransform(1, 0, 0, 1, 0, 0);
  let inside: CanvasRenderingContext2D = adj;
  if (strength < 1) {
    // (its opacity is the strength: the adjusted picture over the plain one, that much)
    inside = layer(8, w, h);
    inside.drawImage(snap.canvas, 0, 0);
    inside.globalAlpha = strength;
    inside.drawImage(adj.canvas, 0, 0);
    inside.globalAlpha = 1;
  }
  // The adjusted picture kept inside the outline and the plain one outside it, by the same soft edge, then added: at the edge they make up the
  // whole pixel between them. (Clearing the inside and drawing the adjusted picture over it each with its own soft edge left a seam: a thin
  // line of what lies beneath, the canvas's ground, round the shape.)
  const cut = (g: CanvasRenderingContext2D, op: GlobalCompositeOperation): void => {
    g.save();
    g.setTransform(t.a, 0, 0, t.d, t.e - x0, t.f - y0);
    g.globalCompositeOperation = op;
    g.beginPath();
    outline(g);
    g.fill(evenodd ? "evenodd" : "nonzero");
    g.restore();
  };
  cut(inside, "destination-in");
  cut(snap, "destination-out");
  snap.globalCompositeOperation = "lighter";
  snap.drawImage(inside.canvas, 0, 0);
  snap.globalCompositeOperation = "source-over";
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(wx0, wy0, wx1 - wx0, wy1 - wy0);
  ctx.drawImage(snap.canvas, wx0 - x0, wy0 - y0, wx1 - wx0, wy1 - wy0, wx0, wy0, wx1 - wx0, wy1 - wy0);
  ctx.restore();
}
