/**
 * The pointer over the painting, as Settings › Painting › Cursor sets it: the cursor icon the system draws, and the brush outline the
 * view draws itself. The same for the mouse and the pen: both are told the same CSS cursor, and the outline follows whichever moved.
 */
import { edgePath, outline } from "./raster";
import { autoShape, autoTip, tipPictureOf, type Tip } from "./tip";
import { CURSOR_PICTURES, type CursorPicture } from "./cursor-pictures";

// The cursor pictures are the original's own (cursor-pictures.ts), each held where the original holds it: its point given, else its middle.
const sizeCache = new Map<string, [number, number]>();
const sizeOf = (name: CursorPicture): [number, number] => {
  let s = sizeCache.get(name);
  if (!s) {
    const svg = CURSOR_PICTURES[name];
    s = [Number(/width="([\d.]+)"/.exec(svg)?.[1] ?? 32), Number(/height="([\d.]+)"/.exec(svg)?.[1] ?? 32)];
    sizeCache.set(name, s);
  }
  return s;
};
const css = new Map<string, string>();
/**
 * The CSS cursor of one of the original's pictures: `hot` its point (the original's hotspot; none: its middle, as the original's
 * `width / 2`), `otherwise` what shows where the browser draws no picture, `turn` degrees clockwise (the picture turned round its middle in
 * a box that holds it, its point that box's middle, as the original's turned pixmaps).
 */
export function pictureCursor(name: CursorPicture, hot: readonly [number, number] | null = null, otherwise = "default", turn = 0): string {
  const deg = Math.round((((turn % 360) + 360) % 360) * 10) / 10;
  const key = `${name}|${hot?.join(",") ?? ""}|${otherwise}|${deg}`;
  let v = css.get(key);
  if (v) return v;
  const [w, h] = sizeOf(name);
  let svg: string = CURSOR_PICTURES[name], at: [number, number] = hot ? [hot[0], hot[1]] : [Math.floor(w / 2), Math.floor(h / 2)];
  if (deg) {
    const r = (deg * Math.PI) / 180, W = Math.ceil(Math.abs(w * Math.cos(r)) + Math.abs(h * Math.sin(r)) - 1e-9), H = Math.ceil(Math.abs(w * Math.sin(r)) + Math.abs(h * Math.cos(r)) - 1e-9);
    svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}"><g transform="translate(${W / 2} ${H / 2}) rotate(${deg}) translate(${-w / 2} ${-h / 2})">${svg}</g></svg>`;
    at = [Math.floor(W / 2), Math.floor(H / 2)];
  }
  v = `url("data:image/svg+xml;utf8,${encodeURIComponent(svg)}") ${at[0]} ${at[1]}, ${otherwise}`;
  if (css.size > 256) css.clear(), names.clear();
  css.set(key, v);
  names.set(v, deg ? `${name}@${deg}` : name);
  return v;
}
const names = new Map<string, string>();
/** What a CSS cursor shows, in words (the view's data-cursor, for tests): a picture's name (and its turn after an @), "outline" for the
 *  brush outline as the pointer's picture, else the cursor's own keyword. */
export function cursorName(v: string): string {
  return names.get(v) ?? (/^(url\("data:image\/png|image-set)/.test(v) ? "outline" : v || "crosshair");
}

/** The cursor icons (their names are Settings' own: No cursor, Tool icon, Arrow … and, for the eraser alone, Eraser). */
export type CursorIcon = "none" | "tool" | "arrow" | "circle" | "crosshair" | "triangleRight" | "triangleLeft" | "blackPixel" | "whitePixel" | "eraser";
/** The outline's shapes: none, a circle round the tip, the tip's own shape, or the circle with a mark of the pen's lean. */
export type OutlineShape = "none" | "circle" | "preview" | "tilt";
const ICON_PICTURE: Partial<Record<CursorIcon, [CursorPicture, [number, number] | null]>> = {
  circle: ["cursor-round", null],
  crosshair: ["cursor-cross", null],
  triangleRight: ["cursor-triangle_righthanded", null],
  triangleLeft: ["cursor-triangle_lefthanded", null],
  blackPixel: ["cursor-pixel-black", null],
  whitePixel: ["cursor-pixel-white", null],
  eraser: ["cursor-eraser", [2, 2]],
};

/** The CSS cursor for an icon; `tool` is the tool's own cursor. */
export function cursorCss(icon: CursorIcon, tool: string): string {
  if (icon === "none") return "none";
  if (icon === "arrow") return "default";
  if (icon === "tool") return tool;
  const p = ICON_PICTURE[icon];
  return p ? pictureCursor(p[0], p[1], "crosshair") : "crosshair";
}
/** The original's cross (its crossCursor: the measure tool, picking several points, the multibrush's axes). */
export const crossCursor = (): string => pictureCursor("cursor-cross", null, "crosshair");
/** The original's move cursor (the Move tool, and what moves the whole of a transform). */
export const moveCursor = (): string => pictureCursor("move-tool", null, "move");
/** The original's turn cursor (a transform turned). */
export const rotateCursor = (): string => pictureCursor("rotate_cursor", null, "grab");
/** The colour sampler's cursor: from the whole picture or the layer, for the paint colour or the second one (the background). */
export const samplerCursor = (from: "merged" | "layer", second: boolean): string =>
  pictureCursor(`color-sampler_${from === "layer" ? "layer" : "image"}_${second ? "background" : "foreground"}`, [8, 23], "crosshair");

/** The view's own modes while a key or a button is held: moving it, zooming it (smoothly or a level at a time), turning it (smoothly or
 *  15 degrees at a time). Each has its own cursor, as the original's: the hand open while only held, closed while it drags. */
export type ViewMode = "pan" | "zoom" | "zoomStep" | "turn" | "turnStep";
const VIEW_PICTURE: Record<Exclude<ViewMode, "pan">, CursorPicture> = { zoom: "zoom_smooth", zoomStep: "zoom_discrete", turn: "rotate_smooth", turnStep: "rotate_discrete" };
/** The CSS cursor of a view mode; `dragging`: the hand closed. */
export function viewCursorCss(mode: ViewMode, dragging: boolean): string {
  if (mode === "pan") return dragging ? "grabbing" : "grab";
  return pictureCursor(VIEW_PICTURE[mode], null, mode.startsWith("zoom") ? "zoom-in" : "move");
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
