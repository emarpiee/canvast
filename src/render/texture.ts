/**
 * Texture fills, drawn (ADR 0154): a picture of the library or objects of the canvas as the fill of a shape. `canvasPaint` (render/gradient.ts)
 * is the one place a paint becomes something to fill with; for a texture it comes here and gets a `CanvasPattern` placed by a matrix, so
 * fills, the density preview, Export and every other drawing of a shape show it without knowing about it. The layout (where the tile lies,
 * how big, on what grid) is `doc/texture.ts`; here it is turned into pixels.
 *
 * The app tells this module where pictures and objects come from once, with `setTextureHost`; nothing else here needs the document.
 */
import { radiansFromAngle } from "../core/angle";
import * as D from "../core/dyadic";
import type { Viewport } from "../core/camera";
import type { PathObject } from "../doc/model";
import { geometryBounds, mapSubs } from "../doc/path";
import { alignOf } from "../doc/model";
import { type Place, placesAlong } from "../doc/edge-places";
import type { Layout, PlacedCopy, Sizes, TexturePaint, TextureVary } from "../doc/texture";
import { MAX_ROUND, TILE_SHARE, cellsOver, eachCopy, isVaried, layoutOf, nearOrigin, noVary, repeats, smallestRepeat, turnOf, varyOf, varyPeriod } from "../doc/texture";
import { boxToLocal } from "./gradient";
import type { Projection } from "./projection";

export interface TextureHost {
  /** A decoded picture of the library, or null while it is still being decoded (the host asks for a redraw when it is ready). `shownPx`: how big it is drawn, for a reduced copy. */
  picture(hash: string, shownPx: number): { readonly source: CanvasImageSource; readonly w: number; readonly h: number } | null;
  /** Width ÷ height of the objects as they are drawn as a tile, or null when none of them can be drawn. */
  aspect(ids: readonly string[]): number | null;
  /** How big these are on the canvas, beside each other: the longer side, as a power of two. */
  longSide(ids: readonly string[]): number;
  /** What each motif of these objects is: a group or a sheet with all of its own is one, whatever else is alone one each. */
  units(ids: readonly string[], parts?: boolean): ReadonlyArray<readonly string[]>;
  /** The objects drawn on a transparent canvas whose longer side is `px` pixels, or null. `version` changes when the drawing would. */
  objects(ids: readonly string[], px: number, /** In this colour (doc/motif-colours.ts). */ colour?: string): { readonly canvas: CanvasImageSource; readonly version: string } | null;
  /**
   * The part `u0`..`u1` × `v0`..`v1` (shares of their box) of the objects, drawn again as they are (vectors) on a `w` × `h` canvas: a copy
   * shown far larger than its tile could hold stays sharp at any depth. Null when it cannot be drawn.
   */
  objectsPart?(ids: readonly string[], u0: number, v0: number, u1: number, v1: number, w: number, h: number, colour?: string): { readonly canvas: CanvasImageSource; readonly pending: boolean } | null;
}

let host: TextureHost | null = null;
/** The motifs of a pattern of objects (see TextureHost.units). */
export const textureUnits = (ids: readonly string[], parts = false): ReadonlyArray<readonly string[]> => host?.units(ids, parts) ?? ids.map((id) => [id]);
export const setTextureHost = (h: TextureHost | null): void => {
  host = h;
  cells.clear();
  samples.clear();
  lastPattern.clear();
};

/** Set when a texture was drawn as its average colour because its picture or tile was not ready; `drawObjects` reads it, so the drawing is not kept as final. */
let notReady = false;
export const takeTexturePending = (): boolean => {
  const v = notReady;
  notReady = false;
  return v;
};

/** The shapes whose tile is being drawn (an objects fill whose source holds an objects fill): a shape already in it, or a fourth level, is its average colour, so a cycle cannot loop. */
const drawing: string[] = [];
const MAX_NESTING = 3;

/** The smallest tile, in px, that is drawn as itself; smaller is the average colour (it would only be noise). */
const MIN_TILE_PX = 2;
const MAX_CELL_PX = 4096;
const CELL_CACHE = 24;
const cells = new Map<string, HTMLCanvasElement>();

const pow2 = (v: number): number => 2 ** Math.ceil(Math.log2(Math.max(1, v)));

/** The colour of a source on average, "#rrggbb": it is drawn into one pixel. */
export function averageColour(source: CanvasImageSource): string {
  const N = 16;
  const c = document.createElement("canvas");
  c.width = c.height = N;
  const g = c.getContext("2d", { willReadFrequently: true });
  if (!g) return "#808080";
  g.imageSmoothingEnabled = true;
  g.imageSmoothingQuality = "high";
  g.drawImage(source, 0, 0, N, N);
  const d = g.getImageData(0, 0, N, N).data;
  // The colour of what is there, each pixel by its alpha (getImageData is not premultiplied). A 1 x 1 reduction is rounded to 8 bits at its own tiny alpha,
  // so a sparse source, a few small shapes in clear space, came out pale or white.
  let r = 0, gr = 0, b = 0, a = 0;
  for (let i = 0; i < d.length; i += 4) {
    const w = d[i + 3]!;
    r += d[i]! * w;
    gr += d[i + 1]! * w;
    b += d[i + 2]! * w;
    a += w;
  }
  return a > 0 ? `#${[r, gr, b].map((v) => Math.round(v / a).toString(16).padStart(2, "0")).join("")}` : "#808080";
}

/** The flat colour of a texture: its stored average, but for objects the live one (documents made before the average was fixed hold pale values). Not while a tile is drawn, so a cycle cannot recurse. */
const flats = new Map<string, string>();
let measuring = false;
function flat(t: TexturePaint): string {
  if (t.background && t.mode === "tile") return t.background;
  if (!host || t.src.kind !== "objects" || measuring || drawing.length) return t.avg;
  measuring = true;
  try {
    const tile = host.objects(t.src.ids, 16);
    if (!tile || tile.version.endsWith("p")) return t.avg;
    const key = `${t.src.ids.join(",")}|${tile.version}`;
    let v = flats.get(key);
    if (v === undefined) {
      v = averageColour(tile.canvas);
      flats.set(key, v);
      if (flats.size > 64) flats.delete(flats.keys().next().value!);
    }
    return v;
  } finally {
    measuring = false;
  }
}

/** An objects fill as what an SVG `<pattern>` needs (ADR 0154): the cell and its tiles, the matrix from the cell to the SVG's units, and the tile as a PNG. Null for a picture or tile not ready (an average colour is written then). */
export interface SvgTexture {
  readonly cw: number;
  readonly ch: number;
  readonly tw: number;
  readonly th: number;
  readonly tiles: ReadonlyArray<readonly [number, number]>;
  readonly matrix: readonly [number, number, number, number, number, number];
  readonly href: string;
  /** False for a picture that fits or covers the shape once (one cell, no repeat). */
  readonly repeat: boolean;
  /** Varied copies (ADR 0173): the cell and tiles above are one cell's, and `href` is the block they repeat after (`period` cells a side). */
  readonly vary?: { readonly layout: Layout; readonly sizes: Sizes; readonly period: number };
}
export function svgTexture(o: PathObject, t: TexturePaint, toSvg: (x: number, y: number) => [number, number], withTile = true): SvgTexture | null {
  if (!host) return null;
  const box = geometryBounds(o.base ?? o.sub);
  const [bw, bh] = [box.maxX - box.minX, box.maxY - box.minY];
  // a picture: its decoded copy (null while it is still being decoded: the average is written, and the next export has it), as a PNG of at most 2048 px
  const pic = t.src.kind === "asset" ? host.picture(t.src.hash, SVG_PICTURE_PX) : null;
  const aspect = t.src.kind === "asset" ? (pic ? pic.w / pic.h : null) : host.aspect(t.src.ids);
  if (!hasRoom(o, t, bw, bh) || aspect === null) return null;
  const lay = layoutOf(t, { w: bw, h: bh }, aspect);
  // local units to the SVG's: from where three local points go
  const [x0, y0] = toSvg(0, 0), [x1, y1] = toSvg(1, 0), [x2, y2] = toSvg(0, 1);
  const tilePx = Math.max(lay.tw, lay.th) * Math.hypot(x1 - x0, y1 - y0);
  const vl = isVaried(t) ? variedLayout(o, t) : null;
  if (vl) {
    // varied copies: one cell's layout, and the block they repeat after as a picture (for many copies)
    const { lay0: lv, period } = vl, got = piecesOf(o, t, withTile ? Math.min(Math.max(pow2(tilePx * 2), 64), 1024) : 16);
    if (!got || (withTile && got.pending)) return null;
    const m = new DOMMatrix([x1 - x0, y1 - y0, x2 - x0, y2 - y0, x0, y0]).translateSelf(vl.mx, vl.my).rotateSelf((vl.theta * 180) / Math.PI).translateSelf(lv.ox, lv.oy);
    const round = lv.mid && lv.reach ? 2 * lv.reach : 0;
    const k = Math.min(Math.min(Math.max(pow2(tilePx * 2), 64), 1024) / Math.max(lv.tw, lv.th), MAX_BLOCK_PX / (round || period * Math.max(lv.cw, lv.ch)));
    const block = withTile ? blockCanvas("svg", lv, t, got, period, k) : null, href = block ? block.toDataURL("image/png") : "";
    if (round && withTile) {
      // laid round a middle: one picture of all of it
      m.translateSelf(lv.mid![0] - lv.reach!, lv.mid![1] - lv.reach!);
      return { cw: round, ch: round, tw: round, th: round, tiles: [[0, 0]], matrix: [m.a, m.b, m.c, m.d, m.e, m.f], href, repeat: false };
    }
    return { cw: lv.cw, ch: lv.ch, tw: lv.tw, th: lv.th, tiles: lv.tiles, matrix: [m.a, m.b, m.c, m.d, m.e, m.f], href, repeat: true, vary: { layout: lv, sizes: got.sizes, period } };
  }
  const tile = withTile && t.src.kind === "objects" ? host.objects(t.src.ids, Math.min(Math.max(pow2(tilePx * 2), 64), 1024)) : null;
  if (withTile && t.src.kind === "objects" && (!tile || tile.version.endsWith("p"))) return null;
  let href = tile ? (tile.canvas as HTMLCanvasElement).toDataURL("image/png") : "";
  if (pic) {
    const k = Math.min(1, SVG_PICTURE_PX / Math.max(pic.w, pic.h));
    const c = document.createElement("canvas");
    c.width = Math.max(1, Math.round(pic.w * k));
    c.height = Math.max(1, Math.round(pic.h * k));
    const g = c.getContext("2d");
    if (!g) return null;
    g.imageSmoothingQuality = "high";
    g.drawImage(pic.source, 0, 0, c.width, c.height);
    href = c.toDataURL("image/png");
  }
  const [mx, my] = boxToLocal(o, 0.5, 0.5);
  const theta = (o.rot ? radiansFromAngle(o.rot) : 0) + (t.rotation * Math.PI) / 180;
  const m = new DOMMatrix([x1 - x0, y1 - y0, x2 - x0, y2 - y0, x0, y0]).translateSelf(mx, my).rotateSelf((theta * 180) / Math.PI).translateSelf(lay.ox, lay.oy);
  return { cw: lay.cw, ch: lay.ch, tw: lay.tw, th: lay.th, tiles: lay.tiles, matrix: [m.a, m.b, m.c, m.d, m.e, m.f], href, repeat: lay.repeat };
}
const SVG_PICTURE_PX = 2048;

const samples = new Map<string, ImageData | null>();

/** The last pattern made for each shape: shown instead of the flat average while the next one is not ready (a picture still being decoded at a new size), so a fill never blinks. */
const lastPattern = new Map<string, CanvasPattern>();
const KEEP_PATTERNS = 64;
/** The width of the line `t` paints, when it is the outline's (else undefined: it fills the shape). */
const lineOf = (o: PathObject, t: TexturePaint): number | undefined => (t === o.stroke && t !== o.fill ? o.width : undefined);
/** Whether a box this big can be painted: a shape has both sides, a straight line only one. */
const hasRoom = (o: PathObject, t: TexturePaint, w: number, h: number): boolean => (lineOf(o, t) === undefined ? w > 0 && h > 0 : Math.max(w, h) > 0);
const lastKey = (o: PathObject, t: TexturePaint): string => (lineOf(o, t) === undefined ? o.id : `${o.id}|line`);
/** The last canvas of copies drawn one by one, reused by the other tiles of the same frame. */
let oneByOneLast: { key: string; canvas: HTMLCanvasElement } | null = null;

/** The pixels of a source at a small size, kept (a picture by its hash; objects by their ids and the document's revision, which `version` tells). */
function pixelsOf(key: string, source: CanvasImageSource, w: number, h: number): ImageData | null {
  const hit = samples.get(key);
  if (hit !== undefined) return hit;
  const c = document.createElement("canvas");
  const k = 64 / Math.max(w, h, 1);
  c.width = Math.max(1, Math.round(w * k));
  c.height = Math.max(1, Math.round(h * k));
  const g = c.getContext("2d", { willReadFrequently: true });
  let data: ImageData | null = null;
  if (g) {
    g.drawImage(source, 0, 0, c.width, c.height);
    data = g.getImageData(0, 0, c.width, c.height);
  }
  samples.set(key, data);
  if (samples.size > 32) samples.delete(samples.keys().next().value!);
  return data;
}

/**
 * The colour a texture has at a point of its shape, in the shape's own units, for the places too deep to draw it (the coarse view): the
 * colour of the texture right there, not the average of the whole. "transparent" where a tile has a gap or a placed picture does not reach.
 */
export function textureColourAt(o: PathObject, t: TexturePaint, x: number, y: number): string {
  if (!host) return flat(t);
  if (isVaried(t)) return variedColourAt(o, t, x, y);
  const box = geometryBounds(o.base ?? o.sub);
  const bw = box.maxX - box.minX, bh = box.maxY - box.minY;
  if (!hasRoom(o, t, bw, bh)) return flat(t);
  let source: CanvasImageSource;
  let sw: number, sh: number, key: string;
  if (t.src.kind === "asset") {
    const pic = host.picture(t.src.hash, 64);
    if (!pic) return flat(t);
    [source, sw, sh, key] = [pic.source, pic.w, pic.h, t.src.hash];
  } else {
    const a = host.aspect(t.src.ids);
    const tile = a === null ? null : host.objects(t.src.ids, 64);
    if (a === null || !tile) return flat(t);
    [source, sw, sh, key] = [tile.canvas, a >= 1 ? 64 : 64 * a, a >= 1 ? 64 / a : 64, `${t.src.ids.join(",")}|${tile.version}`];
  }
  const [mx, my] = boxToLocal(o, 0.5, 0.5);
  const theta = (o.rot ? radiansFromAngle(o.rot) : 0) + (t.rotation * Math.PI) / 180;
  const c = Math.cos(theta), s = Math.sin(theta);
  const u = c * (x - mx) + s * (y - my), v = -s * (x - mx) + c * (y - my);
  const lay = nearOrigin(layoutOf(t, { w: bw, h: bh }, sw / sh), u, v);
  let pu = u - lay.ox, pv = v - lay.oy;
  if (lay.repeat) {
    pu -= Math.floor(pu / lay.cw) * lay.cw;
    pv -= Math.floor(pv / lay.ch) * lay.ch;
  }
  const at = lay.tiles.find(([tx, ty]) => pu >= tx && pu < tx + lay.tw && pv >= ty && pv < ty + lay.th);
  if (!at) return (lay.repeat && t.background) || "transparent";
  const px = pixelsOf(key, source, sw, sh);
  if (!px) return flat(t);
  const i = Math.min(px.width - 1, Math.max(0, Math.floor(((pu - at[0]) / lay.tw) * px.width)));
  const j = Math.min(px.height - 1, Math.max(0, Math.floor(((pv - at[1]) / lay.th) * px.height)));
  const d = px.data, n = (j * px.width + i) * 4;
  if (d[n + 3]! < 8) return (lay.repeat && t.background) || "transparent";
  return `#${[d[n]!, d[n + 1]!, d[n + 2]!].map((q) => q.toString(16).padStart(2, "0")).join("")}`;
}

/**
 * The cell that is repeated, as a canvas: the tile at each place the layout gives it, and the copies that cross the cell's edges (so a hex
 * grid joins up). `k`: px per local unit. Made once for each source, size and grid (the cache is small and least recently used first).
 */
function cellCanvas(name: string, l: Layout, k: number, tile: CanvasImageSource, background?: string): HTMLCanvasElement | null {
  const key = `${name}|${background ?? ""}|${l.cw}|${l.ch}`;
  const hit = cells.get(key);
  if (hit) {
    cells.delete(key);
    cells.set(key, hit);
    return hit;
  }
  const w = Math.max(1, Math.round(l.cw * k)), h = Math.max(1, Math.round(l.ch * k));
  if (w > MAX_CELL_PX || h > MAX_CELL_PX) return null;
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const g = c.getContext("2d");
  if (!g) return null;
  g.imageSmoothingQuality = "high";
  if (background) (g.fillStyle = background), g.fillRect(0, 0, w, h);
  for (const [tx, ty] of l.tiles) {
    for (let i = -1; i <= 1; i++) {
      for (let j = -1; j <= 1; j++) {
        const x = (tx + i * l.cw) * k, y = (ty + j * l.ch) * k;
        if (x < w && x + l.tw * k > 0 && y < h && y + l.th * k > 0) g.drawImage(tile, x, y, l.tw * k, l.th * k);
      }
    }
  }
  cells.set(key, c);
  if (cells.size > CELL_CACHE) cells.delete(cells.keys().next().value!);
  return c;
}

/**
 * What to fill the shape `o` with for texture `t`, in the view described by `p`: a pattern placed on the shape's box (turned with the shape),
 * or the texture's average colour where it cannot be drawn (not decoded yet, tiles too small to see, deeper than doubles can tell).
 */
export function texturePaint(ctx: CanvasRenderingContext2D, o: PathObject, t: TexturePaint, p: Projection, vp: Viewport): CanvasPattern | string {
  if (!host || drawing.includes(o.id) || drawing.length >= MAX_NESTING) return flat(t);
  if (isVaried(t)) return variedPaint(ctx, o, t, p, vp);
  // an objects fill shown larger than its tile can hold: copy by copy with nothing varied, each drawn again from its objects (sharp at any depth)
  if (t.src.kind === "objects" && host.objectsPart && plainTilePx(o, t, p) > 2048 * SHARPER) return variedPaint(ctx, o, { ...t, vary: { ...noVary(), each: false } }, p, vp, true);
  const box = geometryBounds(o.base ?? o.sub);
  const bw = box.maxX - box.minX, bh = box.maxY - box.minY;
  const ppu = p.ppu;
  if (!(hasRoom(o, t, bw, bh) && ppu > 0 && Number.isFinite(ppu))) return flat(t);
  const dpr = typeof window === "undefined" ? 1 : window.devicePixelRatio || 1;
  // The source: a picture, or the objects drawn as one.
  let pendingTile = false;
  let aspect: number;
  let pic: ReturnType<TextureHost["picture"]> = null;
  if (t.src.kind === "asset") {
    pic = host.picture(t.src.hash, Math.min(bw, bh) * ppu * t.scale);
    if (!pic) {
      notReady = true;
      return lastPattern.get(lastKey(o, t)) ?? flat(t);
    }
    aspect = pic.w / pic.h;
  } else {
    const a = host.aspect(t.src.ids);
    if (a === null) return flat(t);
    aspect = a;
  }
  const lay0 = layoutOf(t, { w: bw, h: bh }, aspect);
  const tilePx = Math.max(lay0.tw, lay0.th) * ppu;
  if (!(tilePx >= MIN_TILE_PX) && lay0.repeat) return flat(t);
  if (!Number.isFinite(tilePx)) return flat(t);
  // The box's own frame: the origin at its middle, turned by the shape's turn and the texture's.
  const [mx, my] = boxToLocal(o, 0.5, 0.5);
  const theta = (o.rot ? radiansFromAngle(o.rot) : 0) + (t.rotation * Math.PI) / 180;
  // where the middle of the view is in local units (the projection's own point need not be the middle)
  const vx = D.toNumber(p.lx) + (vp.width / 2 - p.cx) / ppu - mx, vy = D.toNumber(p.ly) + (vp.height / 2 - p.cy) / ppu - my;
  const c = Math.cos(theta), s = Math.sin(theta);
  const lay = nearOrigin(lay0, c * vx + s * vy, -s * vx + c * vy); // (the view's middle in the box's frame)
  // The cell: the picture itself when it is one tile on a plain grid, else a canvas made of the tiles and the space between them.
  let cell: CanvasImageSource;
  let cw: number, ch: number; // the cell's size in px of its own
  const plain = lay.tiles.length === 1 && lay.tiles[0]![0] === 0 && lay.tiles[0]![1] === 0 && lay.cw === lay.tw && lay.ch === lay.th && !(t.background && lay.repeat);
  if (t.src.kind === "asset") {
    const px = pic!;
    if (plain) {
      cell = px.source;
      cw = px.w;
      ch = px.h;
    } else {
      const k = Math.min(pow2(tilePx * dpr), 2048) / Math.max(lay.tw, lay.th);
      const made = cellCanvas(`${t.src.hash}|${Math.round(k * 1e6)}|${t.tile}|${t.spacing}|${t.align}|${lay.tw}`, lay, k, px.source, lay.repeat ? t.background : undefined);
      if (!made) return lastPattern.get(lastKey(o, t)) ?? flat(t);
      [cell, cw, ch] = [made, made.width, made.height];
    }
  } else {
    const res = Math.min(pow2(tilePx * dpr), 2048);
    drawing.push(o.id);
    let tile: ReturnType<TextureHost["objects"]>;
    try {
      tile = host.objects(t.src.ids, res);
    } finally {
      drawing.pop();
    }
    if (!tile) return lastPattern.get(lastKey(o, t)) ?? flat(t);
    if (tile.version.endsWith("p")) {
      notReady = true; // (its pictures are still being decoded)
      pendingTile = true;
    }
    const k = res / Math.max(lay.tw, lay.th);
    if (plain) {
      cell = tile.canvas;
      cw = (tile.canvas as HTMLCanvasElement).width;
      ch = (tile.canvas as HTMLCanvasElement).height;
    } else {
      const made = cellCanvas(`${t.src.ids.join(",")}|${tile.version}|${res}|${t.tile}|${t.spacing}|${t.align}|${lay.tw}`, lay, k, tile.canvas, t.background);
      if (!made) return flat(t);
      [cell, cw, ch] = [made, made.width, made.height];
    }
  }
  const pat = ctx.createPattern(cell, lay.repeat ? "repeat" : "no-repeat");
  if (!pat) return lastPattern.get(lastKey(o, t)) ?? flat(t);
  // a canvas pattern still waiting for its pictures is not kept as the one to show later (a half-drawn tile would stay)
  if (!pendingTile) {
    lastPattern.delete(lastKey(o, t));
    lastPattern.set(lastKey(o, t), pat);
    if (lastPattern.size > KEEP_PATTERNS) lastPattern.delete(lastPattern.keys().next().value!);
  }
  // local units → screen px (the view's middle is `p.lx`, `p.ly`), then the box's frame, then the cell's own pixels.
  const sx = p.cx, sy = p.cy;
  pat.setTransform(
    new DOMMatrix()
      .translateSelf(sx - D.toNumber(p.lx) * ppu, sy - D.toNumber(p.ly) * ppu)
      .scaleSelf(ppu)
      .translateSelf(mx, my)
      .rotateSelf((theta * 180) / Math.PI)
      .translateSelf(lay.ox, lay.oy)
      .scaleSelf(lay.cw / cw, lay.ch / ch),
  );
  return pat;
}


// ---- Varied copies (ADR 0173) -----------------------------------------------------------------------------------------------------

/**
 * A 2D affine map [a, b, c, d, e, f] (as a canvas transform), multiplied out here in doubles. A copy shown a billion times enlarged has
 * offsets near 10^11 px that cancel to a few px on the screen; DOMMatrix did not keep that (the offsets came out wrong), so the maths is
 * done here and only the final, small numbers go to the canvas.
 */
type Affine = readonly [number, number, number, number, number, number];
const ID: Affine = [1, 0, 0, 1, 0, 0];
const mul = ([a, b, c, d, e, f]: Affine, [a2, b2, c2, d2, e2, f2]: Affine): Affine => [a * a2 + c * b2, b * a2 + d * b2, a * c2 + c * d2, b * c2 + d * d2, a * e2 + c * f2 + e, b * e2 + d * f2 + f];
const move = (m: Affine, x: number, y: number): Affine => mul(m, [1, 0, 0, 1, x, y]);
const grow = (m: Affine, sx: number, sy = sx): Affine => mul(m, [sx, 0, 0, sy, 0, 0]);
const turn = (m: Affine, deg: number): Affine => {
  const r = (deg * Math.PI) / 180, cs = Math.cos(r), sn = Math.sin(r);
  return mul(m, [cs, sn, -sn, cs, 0, 0]);
};
const invert = ([a, b, c, d, e, f]: Affine): Affine => {
  const det = a * d - b * c;
  return [d / det, -b / det, -c / det, a / det, (c * f - d * e) / det, (b * e - a * f) / det];
};
const apply = ([a, b, c, d, e, f]: Affine, x: number, y: number): [number, number] => [a * x + c * y + e, b * x + d * y + f];
const asDom = (m: Affine): DOMMatrix => new DOMMatrix([...m]);

/** What the copies are drawn from: the picture, each motif (Vary's "each"), or the objects as they lie together; with width ÷ height. */
interface Piece {
  readonly img: CanvasImageSource;
  readonly aspect: number;
  /** The objects it is a picture of (so a copy shown large can be drawn from them again), and the colour they are in; absent for a picture of the library. */
  readonly ids?: readonly string[];
  readonly colour?: string;
}
/** The pieces of a pattern: each motif in each colour (`main[motif * colours + colour]`), and the fillers. */
interface Pieces {
  readonly main: readonly Piece[];
  readonly colours: number;
  readonly filler: readonly Piece[];
  readonly sizes: Sizes;
  readonly pending: boolean;
  readonly version: string;
}
/** All the pieces of one pattern are at most this many px together (64 MB), so many motifs in many colours are each a little smaller. */
const PIECES_PX = 16_000_000;

/** The pieces of `t` at `px` on their longer side; `pending` when a picture in them is still being decoded. Null: nothing to draw. */
function piecesOf(o: PathObject, t: TexturePaint, px: number): Pieces | null {
  if (!host) return null;
  const main: Piece[] = [], filler: Piece[] = [], versions: string[] = [], weights: number[] = [], long: number[] = [];
  /** Which motif an item is in, for the cells that name one. */
  const whose = new Map<string, number>();
  let pending = false, colours = 1;
  const v = varyOf(t);
  const add = (to: Piece[], ids: readonly string[], size: number, paints: readonly (string | undefined)[]): boolean => {
    const a = host!.aspect(ids);
    const tiles = a === null ? [] : paints.map((colour) => host!.objects(ids, size, colour));
    if (a === null || tiles.some((x) => !x)) return false; // (objects that cannot be drawn: the others still are)
    tiles.forEach((tile, k) => {
      to.push({ img: tile!.canvas, aspect: a, ids, ...(paints[k] ? { colour: paints[k]! } : {}) });
      pending ||= tile!.version.endsWith("p");
    });
    versions.push(`${ids}@${tiles[0]!.version}`); // (which objects too: two shapes alike but for those are not one drawing)
    return true;
  };
  drawing.push(o.id);
  try {
    const small = t.filler ? host.units(t.filler.ids, t.filler.parts) : [];
    if (t.src.kind === "asset") {
      const pic = host.picture(t.src.hash, px);
      if (!pic) return null;
      main.push({ img: pic.source, aspect: pic.w / pic.h });
      versions.push(t.src.hash);
    } else {
      const groups = v.each ? host.units(t.src.ids, t.src.parts) : [t.src.ids], paints = t.vary?.colours?.length ? t.vary.colours : [undefined];
      colours = paints.length;
      const size = Math.max(16, Math.min(px, Math.floor(Math.sqrt(PIECES_PX / (groups.length * colours + small.length)))));
      for (const ids of groups) {
        if (!add(main, ids, size, paints)) continue;
        for (const id of ids) whose.set(id, weights.length);
        const own = v.weights && ids.find((id) => id in v.weights!);
        weights.push(own === undefined ? 1 : v.weights![own]!);
        if (v.sizes) long.push(host.longSide(ids));
      }
    }
    for (const ids of small) add(filler, ids, Math.max(16, Math.ceil(px * t.filler!.size)), [undefined]);
  } finally {
    drawing.pop();
  }
  const most = Math.max(...long);
  return main.length ? { main, colours, filler, sizes: { ...(v.each && v.weights ? { weights } : {}), ...(v.each && v.cells ? { cells: v.cells.map((r) => r.map((id) => (id === null ? -1 : (whose.get(id) ?? -1)))) } : {}), ...(v.each && long.length ? { rel: long.map((l) => Math.max(0.02, 2 ** (l - most))) } : {}), main: main.filter((_, k) => k % colours === 0).map((x) => x.aspect), filler: filler.map((x) => x.aspect) }, pending, version: versions.join(",") } : null;
}
const pieceFor = (got: Pieces, c: PlacedCopy): Piece | undefined => (c.filler ? got.filler[c.src] : got.main[c.src * got.colours + (got.colours > 1 ? c.colour : 0)]);

/**
 * The copies of these cells drawn on `g`, whose transform `base` takes the layout's cell space (units of the box, the first cell's top
 * left at 0, 0) to its pixels. Where each lies is `eachCopy`'s.
 */
function drawCopies(g: CanvasRenderingContext2D, base: Affine, l: Layout, t: TexturePaint, got: Pieces, cells: readonly [number, number, number, number], sharp = false): { pending: boolean } {
  let pending = false;
  const W = g.canvas.width, H = g.canvas.height;
  eachCopy(t, l, got.sizes, cells, (c) => {
    const pc = pieceFor(got, c);
    if (!pc) return;
    const { w, h } = c;
    const m = grow(turn(move(base, c.x, c.y), c.rot), c.k * (c.flip ? -1 : 1), c.k);
    const scale = Math.hypot(m[0], m[1]), reach = (Math.hypot(w, h) / 2) * scale;
    if (m[4] + reach < 0 || m[5] + reach < 0 || m[4] - reach > W || m[5] - reach > H) return; // (off the canvas)
    // shown larger than its picture (in a view drawn copy by copy): the part of it in the canvas, drawn again from the objects at that size
    const px = scale * w, src = pc.img as { width?: number };
    if (sharp && pc.ids && host?.objectsPart && px > (src.width ?? Infinity) * SHARPER) {
      const inv = invert(m);
      const qs = [[0, 0], [W, 0], [0, H], [W, H]].map(([x, y]) => { const [qx, qy] = apply(inv, x!, y!); return { x: qx, y: qy }; });
      const u0 = Math.max(0, (Math.min(...qs.map((q) => q.x)) + w / 2) / w), u1 = Math.min(1, (Math.max(...qs.map((q) => q.x)) + w / 2) / w);
      const v0 = Math.max(0, (Math.min(...qs.map((q) => q.y)) + h / 2) / h), v1 = Math.min(1, (Math.max(...qs.map((q) => q.y)) + h / 2) / h);
      if (!(u1 > u0 && v1 > v0)) return;
      const part = host.objectsPart(pc.ids, u0, v0, u1, v1, Math.min(MAX_BLOCK_PX, Math.ceil((u1 - u0) * w * scale)), Math.min(MAX_BLOCK_PX, Math.ceil((v1 - v0) * h * scale)), pc.colour);
      if (part) {
        pending ||= part.pending;
        // the part's own pixels → the canvas, multiplied out here in doubles: the canvas keeps a transform in single precision, so the
        // huge offsets of a copy shown a billion times enlarged must not reach it (the part itself lies on the canvas: small numbers)
        const pc2 = part.canvas as { width: number; height: number };
        g.setTransform(...grow(move(m, -w / 2 + u0 * w, -h / 2 + v0 * h), ((u1 - u0) * w) / pc2.width, ((v1 - v0) * h) / pc2.height));
        g.globalAlpha = c.alpha ?? 1;
        g.drawImage(part.canvas, 0, 0);
        g.globalAlpha = 1;
        return;
      }
    }
    g.setTransform(...m);
    g.globalAlpha = c.alpha ?? 1;
    g.drawImage(pc.img, -w / 2, -h / 2, w, h);
    g.globalAlpha = 1;
  });
  return { pending };
}
/** A copy is drawn again from its objects once it is shown this many times larger than its picture. */
const SHARPER = 1.5;

/** Most px on a side of a block of varied cells (beyond, the copies are drawn one by one in the view). */
const MAX_BLOCK_PX = 4096;
/** Most copies drawn one by one in a view (beyond, the block is used even if its copies are smaller than they are shown). */
const MAX_VIEW_COPIES = 6000;
/** Cells drawn beyond each edge, for copies that are moved, turned or enlarged past their own cell. */
const marginOf = (t: TexturePaint): number => (t.tile === "scatter" ? 3 : 2);

/** The places along a shape's edge, worked out once for each shape and fill; and a number for each such list, to tell drawings of them apart. */
const edges = new WeakMap<PathObject, { readonly t: TexturePaint; readonly places: readonly Place[] }>();
const numbers = new WeakMap<readonly Place[], number>();
let lastNumber = 0;
const numberOf = (p: readonly Place[]): number => numbers.get(p) ?? (numbers.set(p, ++lastNumber), lastNumber);
function placesOf(o: PathObject, t: TexturePaint, step: number, inset: number, from: number, x: number, y: number): readonly Place[] {
  const hit = edges.get(o);
  if (hit?.t === t) return hit.places;
  const places = step > 0 ? (placesAlong(mapSubs(o.sub, (px, py) => [px - x, py - y]), step, inset, from, MAX_ROUND) ?? []) : [];
  edges.set(o, { t, places });
  return places;
}

/** What a drawing of a pattern's copies depends on, beside their size. */
const lookKey = (t: TexturePaint, l: Layout): string => `${JSON.stringify(varyOf(t))}|${t.tile}|${t.background ?? ""}|${t.filler?.size ?? ""}${t.filler?.place ?? ""}|${JSON.stringify(l.across ?? "")}|${l.places ? `${t.rotation}|${numberOf(l.places)}` : ""}|${l.tw}|${l.th}|${l.cw}|${l.ch}|${l.tiles}`;
const keep = (key: string, c: HTMLCanvasElement): HTMLCanvasElement => {
  cells.set(key, c);
  if (cells.size > CELL_CACHE) cells.delete(cells.keys().next().value!);
  return c;
};

/** A whole block of varied cells (they repeat after it) as a canvas, `k` px per box unit; laid round a middle, all of it, `reach` each way. */
function blockCanvas(name: string, l: Layout, t: TexturePaint, got: Pieces, period: number, k: number): HTMLCanvasElement | null {
  const round = l.mid && l.reach ? 2 * l.reach : 0;
  const key = `${name}|${got.version}|${lookKey(t, l)}|${round}|${period}|${Math.round(k * 1e6)}`;
  const hit = cells.get(key);
  if (hit) return hit;
  const uw = round || period * l.cw, uh = round || period * l.ch, w = Math.max(1, Math.round(uw * k)), h = Math.max(1, Math.round(uh * k));
  if (w > MAX_BLOCK_PX || h > MAX_BLOCK_PX) return null;
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const g = c.getContext("2d");
  if (!g) return null;
  g.imageSmoothingQuality = "high";
  if (t.background) (g.fillStyle = t.background), g.fillRect(0, 0, w, h);
  // (the scale is the block's own, so it repeats without a seam; the cells past its edges are the next block's, which copyAt repeats)
  const base = grow(ID, w / uw, h / uh), M = marginOf(t);
  if (round) drawCopies(g, move(base, l.reach! - l.mid![0], l.reach! - l.mid![1]), l, t, got, cellsOver(l, l.mid![0] - l.reach!, l.mid![1] - l.reach!, l.mid![0] + l.reach!, l.mid![1] + l.reach!, M));
  else drawCopies(g, base, l, t, got, [-M, period - 1 + M, -M, period - 1 + M]);
  return keep(key, c);
}

/** A varied texture (ADR 0173): a repeated block of varied cells, or, when its copies are shown larger than the block can hold, the copies in view drawn one by one. */
function variedPaint(ctx: CanvasRenderingContext2D, o: PathObject, t: TexturePaint, p: Projection, vp: Viewport, oneByOne = false): CanvasPattern | string {
  const vl = variedLayout(o, t);
  const ppu = p.ppu;
  if (!vl || !(ppu > 0 && Number.isFinite(ppu))) return flat(t);
  const { lay0, period, mx, my, theta } = vl;
  const dpr = typeof window === "undefined" ? 1 : window.devicePixelRatio || 1;
  const tilePx = Math.max(lay0.tw, lay0.th) * ppu, round = !!lay0.mid;
  // copies too small to see one by one: the block is still drawn while it is a few px, so the shape keeps its pattern's look far out
  if (!(period * tilePx >= MIN_TILE_PX) || !Number.isFinite(tilePx)) return flat(t);
  const vx = D.toNumber(p.lx) + (vp.width / 2 - p.cx) / ppu - mx, vy = D.toNumber(p.ly) + (vp.height / 2 - p.cy) / ppu - my;
  const cs = Math.cos(theta), sn = Math.sin(theta);
  const lay = nearOrigin(lay0, cs * vx + sn * vy, -sn * vx + cs * vy, period);
  // cell space → the ctx's own units (as the pattern of a plain texture is placed)
  const toUser = move(turn(move(grow(move(ID, p.cx - D.toNumber(p.lx) * ppu, p.cy - D.toNumber(p.ly) * ppu), ppu), mx, my), (theta * 180) / Math.PI), lay.ox, lay.oy);
  const res = Math.min(Math.max(pow2(tilePx * dpr), 8), 2048);
  const got = piecesOf(o, t, res);
  if (!got) return lastPattern.get(lastKey(o, t)) ?? flat(t);
  if (got.pending) notReady = true;
  const want = res / Math.max(lay.tw, lay.th); // px per box unit the copies need
  const uw = round ? 2 * lay.reach! : period * lay.cw, uh = round ? 2 * lay.reach! : period * lay.ch;
  const fits = !oneByOne && want * Math.max(uw, uh) <= MAX_BLOCK_PX;
  // the cells in view, in cell space
  const inv = invert(toUser), M = marginOf(t);
  const corners = [[0, 0], [vp.width, 0], [0, vp.height], [vp.width, vp.height]].map(([x, y]) => { const [qx, qy] = apply(inv, x!, y!); return { x: qx, y: qy }; });
  // (what is shown once has the one cell)
  const over = (axis: "x" | "y", at: 0 | 1): [number, number] => {
    const q = corners.map((c) => c[axis]), [lo, hi] = [Math.min(...q), Math.max(...q)];
    return lay.mid ? [Math.max(lo, lay.mid[at] - lay.reach!), Math.min(hi, lay.mid[at] + lay.reach!)] : [lo, hi]; // (drawn once: no farther than it reaches)
  };
  const [x0, x1] = over("x", 0), [y0, y1] = over("y", 1);
  const [i0, i1, j0, j1] = lay.repeat || (lay.across && x1 >= x0 && y1 >= y0) ? cellsOver(lay, x0, y0, x1, y1, M) : [0, 0, 0, 0];
  const copies = (i1 - i0 + 1) * (j1 - j0 + 1) * lay.tiles.length;
  let pat: CanvasPattern | null;
  if (fits || !(copies <= MAX_VIEW_COPIES)) {
    const k = Math.min(want, MAX_BLOCK_PX / Math.max(uw, uh));
    const block = blockCanvas("vary", lay, t, got, period, k);
    if (!block) return flat(t);
    pat = ctx.createPattern(block, round ? "no-repeat" : "repeat");
    const from = round ? move(toUser, lay.mid![0] - lay.reach!, lay.mid![1] - lay.reach!) : toUser;
    pat?.setTransform(asDom(grow(from, uw / block.width, uh / block.height)));
  } else {
    // shown large: the copies in view, one by one, at the size they are shown. Every tile of a frame asks for the same view (each one drew
    // all of it again, ~100 ms a time at DPR 2), so the last one is kept while the shape, the view and the pieces stay the same
    const key = `${o.id}|${got.version}|${lookKey(t, lay)}|${lay.ox}|${lay.oy}|${toUser.join(",")}|${vp.width}x${vp.height}|${dpr}|${i0},${i1},${j0},${j1}`;
    let c = oneByOneLast?.key === key ? oneByOneLast.canvas : null;
    if (!c) {
      c = document.createElement("canvas");
      c.width = Math.max(1, Math.ceil(vp.width * dpr));
      c.height = Math.max(1, Math.ceil(vp.height * dpr));
      const g = c.getContext("2d");
      if (!g) return flat(t);
      g.imageSmoothingQuality = "high";
      if (t.background && t.mode === "tile") (g.fillStyle = t.background), g.fillRect(0, 0, c.width, c.height);
      const pending = drawCopies(g, mul([dpr, 0, 0, dpr, 0, 0], toUser), lay, t, got, [i0, i1, j0, j1], true).pending;
      if (pending) notReady = true;
      oneByOneLast = pending || got.pending ? null : { key, canvas: c };
    }
    pat = ctx.createPattern(c, "no-repeat");
    pat?.setTransform(new DOMMatrix().scaleSelf(1 / dpr));
  }
  if (!pat) return lastPattern.get(lastKey(o, t)) ?? flat(t);
  if (!got.pending) {
    lastPattern.delete(lastKey(o, t));
    lastPattern.set(lastKey(o, t), pat);
    if (lastPattern.size > KEEP_PATTERNS) lastPattern.delete(lastPattern.keys().next().value!);
  }
  return pat;
}

/** How a varied texture lies in its shape: the plain layout of its cells (square cells for each object), the block, the box's middle and turn. */
function variedLayout(o: PathObject, t: TexturePaint): { v: TextureVary; n: number; lay0: Layout; period: number; mx: number; my: number; theta: number } | null {
  const v = varyOf(t);
  const box = geometryBounds(o.base ?? o.sub);
  const bw = box.maxX - box.minX, bh = box.maxY - box.minY;
  if (!host || !hasRoom(o, t, bw, bh)) return null;
  // each object in a square cell of its own; else the cell has the shape of the arrangement (or picture), as without Vary
  const units = t.src.kind === "objects" && v.each ? host.units(t.src.ids, t.src.parts) : null, n = turnOf(units?.length ?? 1, units && v.weights ? units.map((u) => v.weights![u.find((id) => id in v.weights!) ?? ""] ?? 1) : undefined).length;
  const pic = t.src.kind === "asset" ? host.picture(t.src.hash, 64) : null;
  const aspect = t.src.kind === "asset" ? (pic ? pic.w / pic.h : null) : v.each ? 1 : host.aspect(t.src.ids);
  if (aspect === null) return null;
  const [mx, my] = boxToLocal(o, 0.5, 0.5);
  const line = lineOf(o, t), l = layoutOf(t, { w: bw, h: bh }, aspect, line), turned = o.rot ? radiansFromAngle(o.rot) : 0;
  if (t.tile === "edge" && t.mode === "tile") {
    // along the edge: just inside it, or on the line itself (of an outline kept inside or outside the edge, in the middle of that)
    const side = alignOf(o), inset = (line === undefined ? l.th / 2 : side ? (side === "inside" ? line : -line) / 2 : 0) + t.offset[1] * bh;
    return { v, n, lay0: { ...l, places: placesOf(o, t, l.cw, inset, t.offset[0] * bw, box.minX, box.minY) }, period: 1, mx, my, theta: turned };
  }
  return { v, n, lay0: l, period: varyPeriod(v, n, t.tile, v.order === "shuffle" || !t.filler ? 0 : host.units(t.filler.ids, t.filler.parts).length), mx, my, theta: turned + (t.rotation * Math.PI) / 180 };
}

/**
 * The colour of a varied texture at a point (shape units), for the places too deep to draw it: the copy that is on top there, as `drawCopies`
 * puts it (later cells over earlier ones), read from a small picture of its piece; "transparent" between copies.
 */
function variedColourAt(o: PathObject, t: TexturePaint, x: number, y: number): string {
  const vl = variedLayout(o, t);
  const got = vl && piecesOf(o, t, 64);
  if (!vl || !got) return flat(t);
  const { lay0: l, mx, my, theta } = vl;
  const cs = Math.cos(theta), sn = Math.sin(theta), M = marginOf(t);
  const pu = cs * (x - mx) + sn * (y - my) - l.ox, pv = -sn * (x - mx) + cs * (y - my) - l.oy;
  const ci = Math.floor(pu / l.cw), cj = Math.floor(pv / l.ch);
  let hit = t.background ?? "transparent";
  eachCopy(t, l, got.sizes, [ci - M, ci + M, cj - M, cj + M], (c) => {
    const pc = pieceFor(got, c);
    if (!pc) return;
    // the point in the copy's own frame: back from its place, turn and scale
    const dx = pu - c.x, dy = pv - c.y, r = (-c.rot * Math.PI) / 180, { w, h } = c;
    const qx = ((Math.cos(r) * dx - Math.sin(r) * dy) / c.k) * (c.flip ? -1 : 1), qy = (Math.sin(r) * dx + Math.cos(r) * dy) / c.k;
    if (Math.abs(qx) >= w / 2 || Math.abs(qy) >= h / 2) return;
    const s = pc.img as { width?: number; height?: number };
    const px = pixelsOf(`vary|${got.version}|${c.filler}|${c.src}|${c.colour}`, pc.img, s.width ?? 64, s.height ?? 64);
    if (!px) return;
    const a = Math.min(px.width - 1, Math.floor(((qx + w / 2) / w) * px.width)), b = Math.min(px.height - 1, Math.floor(((qy + h / 2) / h) * px.height));
    const d = px.data, n = (b * px.width + a) * 4;
    if (d[n + 3]! >= 8) hit = `#${[d[n]!, d[n + 1]!, d[n + 2]!].map((q) => q.toString(16).padStart(2, "0")).join("")}`;
  });
  return hit;
}

/** One whole repeat of a shape's pattern as a shape of its own would have it (it meets itself edge to edge): its size in the shape's units and its fill; null when it does not repeat. */
export function repeatOf(o: PathObject, t: TexturePaint): { w: number; h: number; fill: TexturePaint } | null {
  if (!host || !repeats(t)) return null;
  const varied = isVaried(t), vl = varied ? variedLayout(o, t) : null, box = geometryBounds(o.base ?? o.sub);
  const pic = t.src.kind === "asset" ? host.picture(t.src.hash, 64) : null, aspect = t.src.kind === "asset" ? (pic ? pic.w / pic.h : null) : host.aspect(t.src.ids);
  const l = vl?.lay0 ?? (aspect === null || varied ? null : layoutOf(t, { w: box.maxX - box.minX, h: box.maxY - box.minY }, aspect));
  if (!l) return null;
  const got = vl && piecesOf(o, t, 16), [across, down] = vl ? (got ? smallestRepeat(t, l, got.sizes, vl.period) : [vl.period, vl.period]) : [1, 1];
  const w = across * l.cw, h = down * l.ch, cellW = t.tile === "hex-v" ? l.cw / 2 : l.cw, cellH = t.tile === "hex-h" ? l.ch / 2 : l.ch;
  const { whole: _w, ...rest } = t;
  return { w, h, fill: { ...rest, rotation: 0, offset: [0, 0], scale: Math.max(l.tw, l.th) / (TILE_SHARE * Math.max(w, h)), spacing: [cellW / l.tw - 1, cellH / l.th - 1] } };
}

/** The px a plain objects tile is shown at (its longer side). */
function plainTilePx(o: PathObject, t: TexturePaint, p: Projection): number {
  const box = geometryBounds(o.base ?? o.sub);
  const a = t.src.kind === "objects" ? host?.aspect(t.src.ids) : null;
  if (!a) return 0;
  const l = layoutOf(t, { w: box.maxX - box.minX, h: box.maxY - box.minY }, a);
  return Math.max(l.tw, l.th) * p.ppu * (typeof window === "undefined" ? 1 : window.devicePixelRatio || 1);
}
