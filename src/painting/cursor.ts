/**
 * The pointer over the painting, as Settings › Painting › Cursor sets it: the cursor icon the system draws, and the brush outline the
 * view draws itself. The same for the mouse and the pen: both are told the same CSS cursor, and the outline follows whichever moved.
 */
import { edgePath, outline } from "./raster";
import { autoShape, autoTip, tipPictureOf, type Tip } from "./tip";

/** The cursor icons (their names are Settings' own: No cursor, Tool icon, Arrow … and, for the eraser alone, Eraser). */
export type CursorIcon = "none" | "tool" | "arrow" | "circle" | "crosshair" | "triangleRight" | "triangleLeft" | "blackPixel" | "whitePixel" | "eraser";
/** The outline's shapes: none, a circle round the tip, the tip's own shape, or the circle with a mark of the pen's lean. */
export type OutlineShape = "none" | "circle" | "preview" | "tilt";

// The small icons, drawn here: 31 px with the middle as the point that paints, black with a white inside so they read on any colour.
const SVG = (body: string, size = 31): string => `<svg xmlns='http://www.w3.org/2000/svg' width='${size}' height='${size}' viewBox='0 0 ${size} ${size}' shape-rendering='crispEdges'>${body}</svg>`;
const ICON_SVG: Partial<Record<CursorIcon, { svg: string; hot: [number, number] }>> = {
  circle: { svg: SVG("<rect x='13.5' y='13.5' width='4' height='4' rx='2' fill='none' stroke='black'/><rect x='14.5' y='14.5' width='2' height='2' rx='1' fill='none' stroke='white'/>"), hot: [15, 15] },
  crosshair: {
    svg: SVG(
      ["M15.5 1v10", "M15.5 20v10", "M1 15.5h10", "M20 15.5h10"].map((d) => `<path d='${d}' stroke='black' stroke-width='3'/><path d='${d}' stroke='white'/>`).join("") + "<rect x='15' y='15' width='1' height='1' fill='black'/>",
    ),
    hot: [15, 15],
  },
  triangleRight: { svg: SVG("<path d='M15.5 15.5v11l3-3h5z' fill='white' stroke='black' stroke-linejoin='miter'/>"), hot: [15, 15] },
  triangleLeft: { svg: SVG("<path d='M15.5 15.5v11l-3-3h-5z' fill='white' stroke='black' stroke-linejoin='miter'/>"), hot: [15, 15] },
  blackPixel: { svg: SVG("<rect x='14' y='14' width='3' height='3' fill='black'/>"), hot: [15, 15] },
  whitePixel: { svg: SVG("<rect x='14' y='14' width='3' height='3' fill='white'/>"), hot: [15, 15] },
  eraser: { svg: SVG("<path d='M2.5 6.5l4-4 10 10-4 4z' fill='white' stroke='black' stroke-linejoin='round'/><path d='M2.5 6.5l4-4 3 3-4 4z' fill='black' stroke='black' stroke-linejoin='round'/>", 32), hot: [2, 2] },
};

/** The CSS cursor for an icon; `tool` is the tool's own cursor (made by the host, as every canvas tool's). */
export function cursorCss(icon: CursorIcon, tool: string): string {
  if (icon === "none") return "none";
  if (icon === "arrow") return "default";
  if (icon === "tool") return tool;
  const s = ICON_SVG[icon];
  return s ? `url("data:image/svg+xml;utf8,${encodeURIComponent(s.svg)}") ${s.hot[0]} ${s.hot[1]}, crosshair` : "crosshair";
}

/** The view's own modes while a key or a button is held: moving it, zooming it (smoothly or a level at a time), turning it (smoothly or
 *  15 degrees at a time). Each has its own cursor, as the original's: the hand open while only held, closed while it drags. */
export type ViewMode = "pan" | "zoom" | "zoomStep" | "turn" | "turnStep";
const BOLD = (d: string): string => `<path d='${d}' fill='none' stroke='white' stroke-width='4' stroke-linecap='round' stroke-linejoin='round'/><path d='${d}' fill='none' stroke='black' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'/>`;
const HEAD = (d: string): string => `<path d='${d}' fill='black' stroke='white' stroke-linejoin='round'/>`;
const VIEW_SVG: Record<Exclude<ViewMode, "pan">, string> = {
  // (a lens: round to zoom smoothly, a diamond to zoom a level at a time; its handle down to the right)
  zoom: SVG(`${BOLD("M15.5 15.5l9 9")}<circle cx='11' cy='11' r='7' fill='white' stroke='black' stroke-width='2'/>`, 31),
  zoomStep: SVG(`${BOLD("M15.5 15.5l9 9")}<path d='M11 3l8 8-8 8-8-8z' fill='white' stroke='black' stroke-width='2' stroke-linejoin='round'/>`, 31),
  // (two arrows going round: curved to turn smoothly, square-cornered to turn in steps)
  turn: SVG(`${BOLD("M7 12a9 9 0 0 1 14-6")}${HEAD("M24 3l-1 7-6-3z")}${BOLD("M24 19a9 9 0 0 1-14 6")}${HEAD("M7 28l1-7 6 3z")}`, 31),
  turnStep: SVG(`${BOLD("M6 13V6h17")}${HEAD("M27 6l-5 4V2z")}${BOLD("M25 18v7H8")}${HEAD("M4 25l5-4v8z")}`, 31),
};
/** The CSS cursor of a view mode; `dragging`: the hand closed. */
export function viewCursorCss(mode: ViewMode, dragging: boolean): string {
  if (mode === "pan") return dragging ? "grabbing" : "grab";
  return `url("data:image/svg+xml;utf8,${encodeURIComponent(VIEW_SVG[mode])}") 15 15, ${mode.startsWith("zoom") ? "zoom-in" : "move"}`;
}

/** The edges of a tip `w` × `h` px (painting px, centred on 0, before its turn), as lines. */
export interface TipEdge {
  path: Path2D;
  w: number;
  h: number;
}
const edges = new Map<string, TipEdge>();
/** The largest mask a picture tip's or a star tip's edge is read from: a bigger tip has the same edge, scaled. */
const MAX_MASK = 256;

/**
 * The tip's own outline, as the brush shows it: a plain round or square automatic tip is its ellipse or rectangle; a picture, a star,
 * or any tip zoomed in to 200 % or more is the line round every pixel it paints.
 */
export function tipEdge(tip: Tip, size: number, precise: boolean): TipEdge {
  const pic = tipPictureOf(tip);
  const t = tip.type === "auto" ? tip : autoTip();
  // (a picture's size is its longer side, as a dab's)
  const long = pic ? Math.max(1, pic.w, pic.h) : 1, w = pic ? (size * pic.w) / long : size, h = pic ? (size * pic.h) / long : size * t.ratio;
  if (!pic && t.spikes <= 2 && !precise) {
    const path = new Path2D();
    if (t.shape === "circle") path.ellipse(0, 0, w / 2, h / 2, 0, 0, Math.PI * 2);
    else path.rect(-w / 2, -h / 2, w, h);
    return { path, w, h };
  }
  // the line round what paints at all, read from a mask no bigger than MAX_MASK and drawn at the tip's size
  const k = Math.min(1, MAX_MASK / Math.max(w, h, 1)), mw = Math.max(1, Math.ceil(w * k)), mh = Math.max(1, Math.ceil(h * k));
  const key = `${pic ? `p${tip.type === "image" ? tip.file : JSON.stringify(tip)}` : JSON.stringify(t)}|${mw}x${mh}`;
  let e = edges.get(key);
  if (!e) {
    const a = new Uint8Array(mw * mh);
    if (pic) {
      const sx = pic.w / mw, sy = pic.h / mh;
      for (let y = 0; y < mh; y++) for (let x = 0; x < mw; x++) a[y * mw + x] = pic.a[Math.min(pic.h - 1, Math.floor((y + 0.5) * sy)) * pic.w + Math.min(pic.w - 1, Math.floor((x + 0.5) * sx))]! > 0 ? 255 : 0;
    } else {
      const s = autoShape(t, mw, mh / mw);
      for (let y = 0; y < mh; y++) for (let x = 0; x < mw; x++) a[y * mw + x] = s.at(x + 0.5 - mw / 2, y + 0.5 - mh / 2) > 0 ? 255 : 0;
    }
    const seg = outline(a, mw, mh);
    for (let i = 0; i < seg.length; i += 2) {
      seg[i] = seg[i]! - mw / 2;
      seg[i + 1] = seg[i + 1]! - mh / 2;
    }
    e = { path: edgePath(seg), w: mw, h: mh };
    if (edges.size > 64) edges.clear();
    edges.set(key, e);
  }
  // (scaled from the mask's size to the tip's)
  const path = new Path2D();
  path.addPath(e.path, new DOMMatrix().scale(w / e.w, h / e.h));
  return { path, w, h };
}

/**
 * The mark of the pen's lean beside a tilt outline: a thin wedge from the middle toward where the pen leans, longer the more it leans
 * (`tiltX`, `tiltY` in degrees as the pen reports them, `w` the tip's width in px). Upright, it points to 3 o'clock with no length.
 */
export function tiltMark(tiltX: number, tiltY: number, w: number): Path2D {
  const clamp = (v: number): number => Math.max(-1, Math.min(1, v));
  const x = clamp(tiltX / 60), y = clamp(tiltY / 60);
  const e = Math.abs(x) > Math.abs(y) ? Math.sqrt(1 + y * y) : Math.sqrt(1 + x * x);
  const elevation = Math.acos(Math.min(1, Math.sqrt(x * x + y * y) / e)) / (Math.PI / 2);
  const sign = (v: number): number => (v >= 0 ? 1 : -1);
  const dir = tiltX === 0 && tiltY === 0 ? -sign(tiltX) * sign(tiltY) * (Math.PI / 2) : Math.atan2(-tiltX, tiltY);
  const base = 360 - ((((dir / (2 * Math.PI) + 0.5) * 360 + 270) % 360 + 360) % 360);
  const len = Math.max(w * 0.5, 50) * (1 - elevation);
  // (angles counter-clockwise from 3 o'clock with y down, as the original's lines are drawn)
  const end = (deg: number): [number, number] => [len * Math.cos((deg * Math.PI) / 180), -len * Math.sin((deg * Math.PI) / 180)];
  const a = end(base + 3), b = end(base - 3), path = new Path2D();
  path.moveTo(0, 0);
  path.lineTo(a[0], a[1]);
  path.lineTo(b[0], b[1]);
  path.lineTo(0, 0);
  return path;
}
