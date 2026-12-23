import { Painting, ctxOf, type Canvas, type StrokeSession } from "./engine";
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

  /** The pad drawn into its view (over the checkers its element shows), with the square for the preset's picture marked. */
  draw(view: HTMLCanvasElement): void {
    const c = view.getContext("2d")!;
    c.clearRect(0, 0, view.width, view.height);
    const k = this.scale;
    // (the view kept on the pad at this zoom)
    this.panX = Math.max(0, Math.min(this.width - view.width / k, this.panX));
    this.panY = Math.max(0, Math.min(this.height - view.height / k, this.panY));
    c.imageSmoothingEnabled = k < 1;
    c.drawImage(this.p.comp as CanvasImageSource, this.panX, this.panY, view.width / k, view.height / k, 0, 0, view.width, view.height);
    const q = Scratchpad.CUTOUT;
    c.save();
    // (a light grey dotted line, as the original's)
    c.setLineDash([1, 2]);
    c.strokeStyle = "#c0c0c0";
    c.strokeRect(q.x + 0.5, q.y + 0.5, q.w - 1, q.h - 1);
    c.restore();
  }
}
