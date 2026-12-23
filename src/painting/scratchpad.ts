import { Painting, ctxOf, makeCanvas, type Canvas, type StrokeSession } from "./engine";
import type { Gradient } from "./gradient";
import * as ops from "./ops";
import type { StrokePoint } from "./stroke";

/** The brush editor's scratchpad, as the original's: one layer to try the brush on (white at first), painted with the brush in use;
 * the left button paints, the middle one moves the view, the right one picks a colour; its buttons fill it with the preset's picture
 * (in the square marked on it), the image, the gradient, the background colour, or white again. It is kept while the app runs. Its zoom
 * is the painting's, as the original's brush editor links it (so a brush looks there as large as it paints). */
export class Scratchpad {
  readonly p: Painting;
  /** The view's top left on the pad (moved with the middle button). */
  panX = 0;
  panY = 0;
  /** The view's zoom: the painting's (pad pixels to view pixels). */
  scale = 1;
  private stroke: StrokeSession | null = null;
  private panFrom: [number, number] | null = null;

  constructor(readonly width = 1024, readonly height = 1024) {
    this.p = Painting.blank(width, height, "#00000000");
    this.fillColour("#ffffff");
  }

  /** The original's square for the preset's picture, in view pixels. */
  static readonly CUTOUT = { x: 25, y: 25, w: 200, h: 200 } as const;

  private layer(): Canvas {
    return this.p.canvases.get(this.p.active)!;
  }
  /** The layer changed outside a stroke: its tiles marked and the picture put together again. */
  private touched(): void {
    const all = { x0: 0, y0: 0, x1: this.width, y1: this.height };
    this.p.touched(this.p.active, all);
    this.p.recompose(all);
  }
  /** The pad cleared to one colour (white: Reset area to white; the background colour: Fill area with background color). */
  fillColour(hex: string): void {
    const c = ctxOf(this.layer());
    c.clearRect(0, 0, this.width, this.height);
    c.fillStyle = hex;
    c.fillRect(0, 0, this.width, this.height);
    this.touched();
  }
  /** The pad cleared and filled with the gradient in use, linear from the view's top left to its bottom right, not repeated. */
  fillGradient(g: Gradient, viewW: number, viewH: number): void {
    (viewW /= this.scale), (viewH /= this.scale);
    ctxOf(this.layer()).clearRect(0, 0, this.width, this.height);
    this.touched();
    ops.drawGradient(this.p, g, { shape: "linear", repeat: "none", antiAlias: 0.2, reverse: false, dither: false }, [this.panX, this.panY], [this.panX + viewW, this.panY + viewH], { opacity: 1, blend: "normal" });
  }
  /** The pad cleared and filled with a picture, fitted whole to its view (a brush preset's thumbnail loaded into the Save window). */
  fillWhole(pic: CanvasImageSource & { width: number; height: number }, viewW: number, viewH: number): void {
    const c = ctxOf(this.layer());
    c.clearRect(0, 0, this.width, this.height);
    c.imageSmoothingQuality = "high";
    c.drawImage(pic, this.panX, this.panY, viewW / this.scale, viewH / this.scale);
    this.touched();
  }
  /** What is in the square marked on the view (the preset's picture's place), as its own canvas. */
  cutout(): Canvas {
    const q = Scratchpad.CUTOUT, k = this.scale, out = makeCanvas(q.w, q.h), c = ctxOf(out);
    c.drawImage(this.p.comp as CanvasImageSource, this.panX + q.x / k, this.panY + q.y / k, q.w / k, q.h / k, 0, 0, q.w, q.h);
    return out;
  }
  /** The image as it is, its top left part the size of the view, laid at the pad's top left (Fill area with current image). */
  fillImage(image: Canvas, viewW: number, viewH: number): void {
    const w = Math.min(viewW / this.scale, image.width), h = Math.min(viewH / this.scale, image.height);
    if (w > 0 && h > 0) ctxOf(this.layer()).drawImage(image as CanvasImageSource, 0, 0, w, h, 0, 0, w, h);
    this.touched();
  }
  /** The preset's picture laid over the marked square (Fill area with brush preset icon). */
  fillIcon(icon: CanvasImageSource): void {
    const q = Scratchpad.CUTOUT, k = this.scale, c = ctxOf(this.layer());
    c.imageSmoothingQuality = "high";
    c.clearRect(this.panX + q.x / k, this.panY + q.y / k, q.w / k, q.h / k);
    c.drawImage(icon, this.panX + q.x / k, this.panY + q.y / k, q.w / k, q.h / k);
    this.touched();
  }

  /** A stroke at a view point (the style is the brush in use, as on the canvas). */
  begin(style: Parameters<Painting["begin"]>[0], x: number, y: number, pressure: number): void {
    const s = this.p.begin(style);
    if (typeof s === "string") return;
    this.stroke = s;
    this.p.change("", () => s.add([[x / this.scale + this.panX, y / this.scale + this.panY, pressure]]));
  }
  add(x: number, y: number, pressure: number): void {
    const s = this.stroke;
    if (!s) return;
    const pt: StrokePoint = [x / this.scale + this.panX, y / this.scale + this.panY, pressure];
    this.p.change("", () => s.add([pt]));
  }
  end(): void {
    const s = this.stroke;
    this.stroke = null;
    if (s) this.p.change("", () => s.end());
  }
  get painting(): boolean {
    return !!this.stroke;
  }

  panStart(x: number, y: number): void {
    this.panFrom = [x / this.scale + this.panX, y / this.scale + this.panY];
  }
  /** The view moved with the pointer, kept on the pad. */
  panTo(x: number, y: number, viewW: number, viewH: number): void {
    if (!this.panFrom) return;
    const k = this.scale;
    this.panX = Math.max(0, Math.min(this.width - viewW / k, this.panFrom[0] - x / k));
    this.panY = Math.max(0, Math.min(this.height - viewH / k, this.panFrom[1] - y / k));
  }
  panEnd(): void {
    this.panFrom = null;
  }

  /** The colour under a view point, as #rrggbb (none where the pad is clear). */
  pick(x: number, y: number): string | null {
    const px = Math.floor(x / this.scale + this.panX), py = Math.floor(y / this.scale + this.panY);
    if (px < 0 || py < 0 || px >= this.width || py >= this.height) return null;
    const d = ctxOf(this.p.comp).getImageData(px, py, 1, 1).data;
    if (d[3] === 0) return null;
    return `#${[d[0]!, d[1]!, d[2]!].map((v) => v.toString(16).padStart(2, "0")).join("")}`;
  }

  /** The pad drawn into its view (over the checkers its element shows), with the square for the preset's picture marked (`marked`). */
  draw(view: HTMLCanvasElement, marked = true): void {
    const c = view.getContext("2d")!;
    c.clearRect(0, 0, view.width, view.height);
    const k = this.scale;
    // (the view kept on the pad at this zoom)
    this.panX = Math.max(0, Math.min(this.width - view.width / k, this.panX));
    this.panY = Math.max(0, Math.min(this.height - view.height / k, this.panY));
    c.imageSmoothingEnabled = k < 1;
    c.drawImage(this.p.comp as CanvasImageSource, this.panX, this.panY, view.width / k, view.height / k, 0, 0, view.width, view.height);
    if (!marked) return;
    const q = Scratchpad.CUTOUT;
    c.save();
    // (a light grey dotted line, as the original's)
    c.setLineDash([1, 2]);
    c.strokeStyle = "#c0c0c0";
    c.strokeRect(q.x + 0.5, q.y + 0.5, q.w - 1, q.h - 1);
    c.restore();
  }
}

/** A scratchpad's view: the left button paints with the brush in use, the middle one moves its view, the right one picks a colour (the
 * brush editor's scratchpad and the Save window's thumbnail alike). */
export function attachPad(view: HTMLCanvasElement, o: { pad(): Scratchpad; style(): Parameters<Painting["begin"]>[0]; pick(hex: string): void; drawn(): void }): void {
  // view-state: (trying the brush on the pad, not on the painting: the left button paints, the middle one moves its view, the right one picks a colour with painting.colour)
  view.addEventListener("pointerdown", (e) => {
    const sp = o.pad(), r = view.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
    e.preventDefault();
    if (e.button === 2) {
      const hex = sp.pick(x, y);
      if (hex) o.pick(hex);
      return;
    }
    view.setPointerCapture(e.pointerId);
    if (e.button === 1) sp.panStart(x, y);
    else if (e.button === 0) sp.begin(o.style(), x, y, e.pointerType === "mouse" ? 1 : e.pressure);
    o.drawn();
  });
  // view-state: (the pad's stroke or its view following the pointer)
  view.addEventListener("pointermove", (e) => {
    if (!view.hasPointerCapture(e.pointerId)) return;
    const sp = o.pad(), r = view.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
    if (sp.painting) for (const ev of e.getCoalescedEvents?.() ?? [e]) sp.add(ev.clientX - r.left, ev.clientY - r.top, ev.pointerType === "mouse" ? 1 : ev.pressure);
    else sp.panTo(x, y, view.width, view.height);
    o.drawn();
  });
  const up = (e: PointerEvent): void => {
    const sp = o.pad();
    sp.end();
    sp.panEnd();
    if (view.hasPointerCapture(e.pointerId)) view.releasePointerCapture(e.pointerId);
    o.drawn();
  };
  // view-state: (the pad's stroke or move ended)
  view.addEventListener("pointerup", up);
  // view-state: (the same, when the pointer is taken away)
  view.addEventListener("pointercancel", up);
  // view-state: (the right button picks a colour there: no menu)
  view.addEventListener("contextmenu", (e) => e.preventDefault());
}
