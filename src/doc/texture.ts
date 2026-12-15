/**
 * Texture fills (ADR 0154): a shape filled with a picture or with other objects repeated over it. One kind of paint for both, so one
 * set of controls and one drawing path: the *source* is a picture of the library (`asset`) or objects of the canvas (`objects`, repeated over the shape),
 * and the same placement says how it lies in the shape: how big, turned, moved, and whether it is repeated (and on what grid).
 *
 * Everything is measured in the shape's own box, like a gradient (ADR 0100): the tile of a repeated source is a share of the box's longer
 * side, offsets are shares of the box, so the texture follows the shape when it is moved, stretched or turned, and is exact at any depth.
 * This file is the pure part (the paint, its validation, and where the tile lies); drawing is `render/texture.ts`.
 */

export type TextureSource =
  | { readonly kind: "asset"; readonly hash: string }
  | { readonly kind: "objects"; readonly ids: readonly string[] };

/** How a picture lies in the shape: `fill` covers it (the overflow is cut), `fit` shows all of it, `crop` is `fill` with the controls free, `tile` repeats it. Objects are always `tile`. */
export type TextureMode = "fill" | "fit" | "crop" | "tile";
/** The grid of repeated tiles: rows one above the other, rows each half a tile across from the one above (`hex-h`), or columns half a tile down from the one beside (`hex-v`). */
export type TileType = "rect" | "hex-h" | "hex-v";
export type TileAlign = "start" | "center" | "end";

export interface TexturePaint {
  readonly type: "texture";
  readonly src: TextureSource;
  readonly mode: TextureMode;
  /** 1 = natural size: a repeated tile is a quarter of the box's longer side; a placed picture covers (`fill`) or fits (`fit`) the box. */
  readonly scale: number;
  /** Degrees clockwise, about the middle of the box (on top of the turn of the shape). */
  readonly rotation: number;
  /** Where the texture is moved to, in shares of the box (0.5 = half its width). */
  readonly offset: readonly [number, number];
  /** Repeated tiles only. */
  readonly tile: TileType;
  /** Space between tiles, in shares of the tile (0 = they touch). */
  readonly spacing: readonly [number, number];
  readonly align: TileAlign;
  /** The average colour of the source, "#rrggbb", shown where the texture itself cannot be (the density preview, a swatch, an SVG). */
  readonly avg: string;
  /** Repeated tiles only: the colour under them, in the gaps too; absent: what is behind the shape shows. */
  readonly background?: string;
  /** Repeated tiles only, not turned: the space between them grows a little so that a whole number of them fits the box, none cut at its sides. */
  readonly whole?: true;
  /** Each repeated copy varied by its own random values (ADR 0173); absent: every copy the same. */
  readonly vary?: TextureVary;
}

/**
 * How the copies of a repeated texture vary (ADR 0173). Each copy's values come from `seed` and its cell alone, so a copy is the same at
 * every zoom, after a reload and in an export, and editing a source changes how the copies look, never where they are.
 */
export interface TextureVary {
  /** Objects: a copy of each object in a cell of its own (true), or of all of them as they lie together (false, as without Vary). */
  readonly each: boolean;
  /** Turned by up to ± this many degrees; with `rotStep`, by whole steps of it. */
  readonly rotation: number;
  readonly rotStep: number;
  /** Bigger or smaller by up to ± this share. */
  readonly size: number;
  /** Moved in its cell by up to ± this share of the cell. */
  readonly jitter: number;
  /** Which object is in a cell: in turn, at random, or at random but never the same beside itself where there are enough of them (`each` only). */
  readonly order: VaryOrder;
  /** Copies never overlap: each is kept in its own cell, this share of a tile from its edges together, smaller if it must be. Absent: they may. */
  readonly gap?: number;
  readonly flip: boolean;
  /** This share of the cells is left empty. */
  readonly skip: number;
  readonly seed: number;
}

export type VaryOrder = "sequence" | "shuffle" | "apart";
export const VARY_ORDERS: readonly VaryOrder[] = ["sequence", "shuffle", "apart"];
export const MAX_VARY_GAP = 0.9;

/** The copies repeat after at least this many cells across and down (so a block of them can be drawn once and repeated, at any zoom). */
export const VARY_PERIOD = 16;
/** The repeat for `n` objects in turn: a whole number of turns, so the turn does not jump where the block repeats (more than 16 objects: 16). */
export const varyPeriod = (v: TextureVary, n: number): number => {
  const count = v.each ? Math.max(1, n) : 1;
  return count > VARY_PERIOD ? VARY_PERIOD : count * Math.ceil(VARY_PERIOD / count);
};
export const MAX_VARY_ROTATION = 180;
export const MAX_VARY_SIZE = 0.9;
export const MAX_VARY_JITTER = 0.5;
export const MAX_VARY_SKIP = 0.95;
export const noVary = (seed = 1): TextureVary => ({ each: true, rotation: 0, rotStep: 0, size: 0, jitter: 0, order: "sequence", flip: false, skip: 0, seed });

/** Whether `t` is drawn copy by copy: repeated, with Vary changing anything. */
export const isVaried = (t: TexturePaint): boolean => {
  const v = t.vary;
  return t.mode === "tile" && !!v && (v.each || v.rotation > 0 || v.size > 0 || v.jitter > 0 || v.flip || v.skip > 0 || v.order !== "sequence");
};

/** One copy: which object (index into the source's objects; -1: the cell is empty), how far it is moved (shares of the cell), turned (degrees), scaled and mirrored. */
export interface Copy {
  readonly src: number;
  readonly dx: number;
  readonly dy: number;
  readonly rot: number;
  readonly k: number;
  readonly flip: boolean;
}

const mod = (a: number, n: number): number => ((a % n) + n) % n;

/** A number in 0..1 for (seed, cell, slot, what): a hash, so each value is independent of the others and of the order they are asked in. */
function unit(seed: number, i: number, j: number, slot: number, what: number): number {
  let h = Math.imul(seed | 0, 0x9e3779b1) ^ Math.imul(i, 0x85ebca77) ^ Math.imul(j, 0xc2b2ae3d) ^ Math.imul(slot + 1, 0x27d4eb2f) ^ Math.imul(what + 7, 0x165667b1);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39);
  return ((h ^ (h >>> 15)) >>> 0) / 4294967296;
}

/** The tiles that touch tile `slot` of cell (i, j): the eight round it on a plain grid, the six of a brick one; those beside it first. */
function beside(grid: TileType, i: number, j: number, slot: number): ReadonlyArray<readonly [number, number, number]> {
  if (grid === "rect") return [[i - 1, j, 0], [i + 1, j, 0], [i, j - 1, 0], [i, j + 1, 0], [i - 1, j - 1, 0], [i + 1, j - 1, 0], [i - 1, j + 1, 0], [i + 1, j + 1, 0]];
  // (the second tile lies half a tile on, in the row or the column between this cell's and the next one's)
  const at = (along: number, row: number, s: number): readonly [number, number, number] => (grid === "hex-h" ? [along, row, s] : [row, along, s]);
  const [a, r] = grid === "hex-h" ? [i, j] : [j, i];
  return slot === 0 ? [at(a - 1, r, 0), at(a + 1, r, 0), at(a - 1, r - 1, 1), at(a, r - 1, 1), at(a - 1, r, 1), at(a, r, 1)] : [at(a - 1, r, 1), at(a + 1, r, 1), at(a, r, 0), at(a + 1, r, 0), at(a, r + 1, 0), at(a + 1, r + 1, 0)];
}

const aparts = new Map<string, Uint16Array>();
/**
 * Which object is in each tile of a block (`period` cells a side) so that none is beside itself: at random, then every tile that has its
 * like beside it takes the one that clashes the least, round after round (the block's edges meet its other side, so it repeats as well).
 */
function apartIn(seed: number, n: number, period: number, grid: TileType): Uint16Array {
  const key = `${seed}|${n}|${period}|${grid}`;
  const hit = aparts.get(key);
  if (hit) return hit;
  const slots = grid === "rect" ? 1 : 2, at = (i: number, j: number, s: number): number => (mod(j, period) * period + mod(i, period)) * slots + s;
  const of = new Uint16Array(period * period * slots);
  for (let j = 0; j < period; j++) for (let i = 0; i < period; i++) for (let s = 0; s < slots; s++) of[at(i, j, s)] = Math.floor(unit(seed, i, j, s, 1) * n) % n;
  const cost = new Float64Array(n);
  for (let round = 0, left = 1; round < 60 && left > 0; round++) {
    left = 0;
    for (let j = 0; j < period; j++) for (let i = 0; i < period; i++) for (let s = 0; s < slots; s++) {
      cost.fill(0);
      beside(grid, i, j, s).forEach(([x, y, z], k) => void (cost[of[at(x, y, z)]!]! += k < 4 || grid !== "rect" ? 3 : 1)); // (a corner matters less than a side)
      const now = of[at(i, j, s)]!;
      if (!cost[now]) continue;
      left++;
      let best = now, low = cost[now]! - 0.5;
      for (let k = 0; k < n; k++) {
        const c = cost[k]! + unit(seed + round, i, j, s, 20 + k) * 0.9; // (which of the equal ones: at random, so no diagonals appear)
        if (c < low) (low = c), (best = k);
      }
      of[at(i, j, s)] = best;
    }
  }
  aparts.set(key, of);
  if (aparts.size > 32) aparts.delete(aparts.keys().next().value!);
  return of;
}

/**
 * A copy kept in its own cell (`gap`, see TextureVary): `w` × `h` is its size before its turn and scale, the cell `cw` × `ch` is the
 * layout's and `cellW` × `cellH` what one tile has of it. Smaller when it is too big to fit, then moved back inside.
 */
export function keptApart(c: Copy, gap: number | undefined, l: Layout, grid: TileType, w: number, h: number): Copy {
  if (gap === undefined) return c;
  const cellW = grid === "hex-v" ? l.cw / 2 : l.cw, cellH = grid === "hex-h" ? l.ch / 2 : l.ch, g = gap * Math.min(l.tw, l.th);
  const a = (c.rot * Math.PI) / 180, cs = Math.abs(Math.cos(a)), sn = Math.abs(Math.sin(a));
  const ex = (cs * w + sn * h) / 2, ey = (sn * w + cs * h) / 2; // (half of the turned copy, across and down)
  const roomX = Math.max((cellW - g) / 2, cellW * 0.05), roomY = Math.max((cellH - g) / 2, cellH * 0.05);
  const k = Math.min(c.k, roomX / ex, roomY / ey);
  const in1 = (d: number, most: number): number => Math.max(-most, Math.min(most, d)) || 0;
  return { ...c, k, dx: in1(c.dx * l.cw, roomX - ex * k) / l.cw, dy: in1(c.dy * l.ch, roomY - ey * k) / l.ch };
}

/** The copy in cell (i, j), tile `slot` of the cell (a brick grid has two), of a source of `n` objects (or one arrangement). */
export function copyAt(v: TextureVary, n: number, i: number, j: number, slot: number, grid: TileType = "rect"): Copy {
  const period = varyPeriod(v, n);
  const [a, b] = [mod(i, period), mod(j, period)];
  const r = (what: number): number => unit(v.seed, a, b, slot, what);
  const count = v.each ? Math.max(1, n) : 1;
  if (v.skip > 0 && r(0) < v.skip) return { src: -1, dx: 0, dy: 0, rot: 0, k: 1, flip: false };
  const src = v.order === "apart" && count > 1 ? apartIn(v.seed, count, period, grid)[(b * period + a) * (grid === "rect" ? 1 : 2) + slot]! : v.order === "shuffle" ? Math.floor(r(1) * count) % count : mod(a + b + slot, count);
  const spread = (what: number, by: number): number => (r(what) * 2 - 1) * by || 0; // (|| 0: no -0)
  let rot = spread(2, v.rotation);
  if (v.rotStep > 0) rot = Math.round(rot / v.rotStep) * v.rotStep || 0;
  return { src, dx: spread(3, v.jitter), dy: spread(4, v.jitter), rot, k: 1 + spread(5, v.size), flip: v.flip && r(6) < 0.5 };
}

export const TEXTURE_MODES: readonly TextureMode[] = ["fill", "fit", "crop", "tile"];
export const TILE_TYPES: readonly TileType[] = ["rect", "hex-h", "hex-v"];
export const TILE_ALIGNS: readonly TileAlign[] = ["start", "center", "end"];
export const MAX_SOURCE_OBJECTS = 2000;
/** The share of the box's longer side that a repeated tile's longer side is at scale 1. */
export const TILE_SHARE = 0.25;
export const MIN_SCALE = 0.01;
export const MAX_SCALE = 100;
export const MAX_SPACING = 20;
/** Less than nothing, tiles overlap: by at most half a tile (each cell then draws its neighbours' tiles that reach into it). */
export const MIN_SPACING = -0.5;

const HASH = /^[0-9a-f]{64}$/;
const AVG = /^#[0-9a-f]{6}$/i;
const fin = (v: unknown, lo: number, hi: number): v is number => typeof v === "number" && Number.isFinite(v) && v >= lo && v <= hi;
const pair = (v: unknown, lo: number, hi: number): boolean => Array.isArray(v) && v.length === 2 && fin(v[0], lo, hi) && fin(v[1], lo, hi);

export const isTexture = (p: unknown): p is TexturePaint => typeof p === "object" && p !== null && (p as { type?: unknown }).type === "texture";

/** Whether `v` is a texture the document accepts. */
export function isTextureValid(v: unknown): v is TexturePaint {
  if (!isTexture(v)) return false;
  const t = v as unknown as Record<string, unknown>;
  const s = t["src"] as Record<string, unknown> | undefined;
  const srcOk = !!s && ((s["kind"] === "asset" && typeof s["hash"] === "string" && HASH.test(s["hash"])) || (s["kind"] === "objects" && Array.isArray(s["ids"]) && s["ids"].length >= 1 && s["ids"].length <= MAX_SOURCE_OBJECTS && s["ids"].every((i) => typeof i === "string" && i.length > 0 && i.length < 100)));
  return srcOk
    && TEXTURE_MODES.includes(t["mode"] as TextureMode)
    && (s!["kind"] === "asset" || t["mode"] === "tile")
    && fin(t["scale"], MIN_SCALE, MAX_SCALE)
    && fin(t["rotation"], -360, 360)
    && pair(t["offset"], -1000, 1000)
    && TILE_TYPES.includes(t["tile"] as TileType)
    && pair(t["spacing"], MIN_SPACING, MAX_SPACING)
    && TILE_ALIGNS.includes(t["align"] as TileAlign)
    && typeof t["avg"] === "string" && AVG.test(t["avg"])
    && (t["background"] === undefined || (typeof t["background"] === "string" && AVG.test(t["background"])))
    && (t["whole"] === undefined || t["whole"] === true)
    && (t["vary"] === undefined || isVaryValid(t["vary"]));
}

function isVaryValid(v: unknown): v is TextureVary {
  if (typeof v !== "object" || v === null) return false;
  const r = v as Record<string, unknown>;
  return typeof r["each"] === "boolean" && fin(r["rotation"], 0, MAX_VARY_ROTATION) && fin(r["rotStep"], 0, 180) && fin(r["size"], 0, MAX_VARY_SIZE)
    && fin(r["jitter"], 0, MAX_VARY_JITTER) && VARY_ORDERS.includes(r["order"] as VaryOrder) && (r["gap"] === undefined || fin(r["gap"], 0, MAX_VARY_GAP)) && typeof r["flip"] === "boolean"
    && fin(r["skip"], 0, MAX_VARY_SKIP) && Number.isInteger(r["seed"]) && fin(r["seed"], 0, 2 ** 31);
}

const SOURCE_DOC = 'src is {"kind": "objects", "ids": [items, sheets or groups]} or {"kind": "asset", "hash": a library picture}';
/**
 * A texture from what a caller gave of it, the rest at its usual values (an AI agent's `paint.set`), or what is wrong with it, by name.
 * `sources` turns the ids asked for into items of the canvas (a group into all of its own); `avg` is the average colour of a source.
 */
export function textureFrom(v: Readonly<Record<string, unknown>>, sources: (ids: readonly string[]) => readonly string[] | string, avg: (src: TextureSource) => string): TexturePaint | string {
  const KEYS = ["type", "src", "mode", "scale", "rotation", "offset", "tile", "spacing", "align", "avg", "background", "whole", "vary"];
  const odd = Object.keys(v).find((k) => !KEYS.includes(k));
  if (odd) return `A pattern fill has no "${odd}": ${KEYS.slice(1).join(", ")}.`;
  const s = v["src"] as Record<string, unknown> | undefined;
  let src: TextureSource;
  if (s?.["kind"] === "objects" && Array.isArray(s["ids"]) && s["ids"].length && s["ids"].every((x) => typeof x === "string")) {
    const ids = sources(s["ids"] as string[]);
    if (typeof ids === "string") return ids;
    if (ids.length > MAX_SOURCE_OBJECTS) return `A pattern is made of at most ${MAX_SOURCE_OBJECTS.toLocaleString()} items; these are ${ids.length.toLocaleString()}.`;
    src = { kind: "objects", ids };
  } else if (s?.["kind"] === "asset" && typeof s["hash"] === "string" && HASH.test(s["hash"])) src = { kind: "asset", hash: s["hash"] };
  else return `${SOURCE_DOC}.`;
  const bad = (name: string, what: string): string => `"${name}" is ${what}.`;
  const given = (o: Readonly<Record<string, unknown>>): Record<string, unknown> => Object.fromEntries(Object.entries(o).filter(([, x]) => x !== undefined && x !== null));
  const t = { ...newTexture(src), ...given(v), src } as unknown as Record<string, unknown>;
  if (!TEXTURE_MODES.includes(t["mode"] as TextureMode) || (src.kind === "objects" && t["mode"] !== "tile")) return bad("mode", src.kind === "objects" ? "tile for objects" : `one of ${TEXTURE_MODES.join(", ")}`);
  if (!TILE_TYPES.includes(t["tile"] as TileType)) return bad("tile", "rect (a grid), hex-h (brick rows, each half a tile on) or hex-v (brick columns: a half-drop)");
  if (!TILE_ALIGNS.includes(t["align"] as TileAlign)) return bad("align", `one of ${TILE_ALIGNS.join(", ")}`);
  if (!fin(t["scale"], MIN_SCALE, MAX_SCALE)) return bad("scale", `${MIN_SCALE} to ${MAX_SCALE}`);
  if (!fin(t["rotation"], -360, 360)) return bad("rotation", "-360 to 360 degrees");
  if (!pair(t["offset"], -1000, 1000)) return bad("offset", "[across, down], shares of the shape");
  if (!pair(t["spacing"], MIN_SPACING, MAX_SPACING)) return bad("spacing", `[across, down], shares of the tile, ${MIN_SPACING} to ${MAX_SPACING}`);
  if (t["background"] !== undefined && !(typeof t["background"] === "string" && AVG.test(t["background"]))) return bad("background", "a colour (#rrggbb) or null for none");
  if (t["whole"] === false) delete t["whole"];
  else if (t["whole"] !== undefined && t["whole"] !== true) return bad("whole", "true or false");
  if (t["vary"] !== undefined) {
    if (typeof t["vary"] !== "object") return bad("vary", "a set of named values");
    const base = { ...noVary(), each: src.kind === "objects" }, r: Record<string, unknown> = { ...base, ...given(t["vary"] as Record<string, unknown>) };
    const extra = Object.keys(r).find((k) => !(k in base) && k !== "gap");
    if (extra) return `"vary" has no "${extra}": ${[...Object.keys(base), "gap"].join(", ")}.`;
    for (const [k, hi] of [["rotation", MAX_VARY_ROTATION], ["rotStep", 180], ["size", MAX_VARY_SIZE], ["jitter", MAX_VARY_JITTER], ["skip", MAX_VARY_SKIP], ["gap", MAX_VARY_GAP]] as const) if (r[k] !== undefined && !fin(r[k], 0, hi)) return bad(`vary.${k}`, `0 to ${hi}`);
    for (const k of ["each", "flip"]) if (typeof r[k] !== "boolean") return bad(`vary.${k}`, "true or false");
    if (!VARY_ORDERS.includes(r["order"] as VaryOrder)) return bad("vary.order", "sequence (in turn), shuffle (at random) or apart (at random, never the same beside itself)");
    if (!Number.isInteger(r["seed"]) || !fin(r["seed"], 0, 2 ** 31)) return bad("vary.seed", "a whole number from 0");
    t["vary"] = r;
  }
  if (t["avg"] === undefined || !("avg" in v) || v["avg"] === null) t["avg"] = avg(src);
  return isTextureValid(t) ? t : bad("avg", "a colour (#rrggbb); left out, canvast works it out");
}

/** A texture with the usual starting values: a picture covers the shape, objects repeat. */
export function newTexture(src: TextureSource, avg = "#808080"): TexturePaint {
  return { type: "texture", src, mode: src.kind === "asset" ? "fill" : "tile", scale: 1, rotation: 0, offset: [0, 0], tile: "rect", spacing: [0, 0], align: "center", avg };
}

/** The same texture with another source (objects become `tile`, a picture keeps its mode). */
export const withSource = (t: TexturePaint, src: TextureSource, avg: string): TexturePaint => ({ ...t, src, avg, mode: src.kind === "objects" ? "tile" : t.mode });

/** Whether two textures draw the same (the average colour is not part of it). */
export const sameTexture = (a: TexturePaint, b: TexturePaint): boolean => JSON.stringify({ ...a, avg: 0 }) === JSON.stringify({ ...b, avg: 0 });

export interface Box {
  readonly w: number;
  readonly h: number;
}

/**
 * Where the texture's tiles lie, in the box's own frame: x to the right, y down, the origin at the middle of the box, before the turn.
 * `tw` × `th` is one tile; `cw` × `ch` is the cell that is repeated (the tile and its space, two rows or two columns for a hex grid);
 * `ox`, `oy` is the top left of the first tile's cell; `repeat` says whether the cell is repeated at all.
 */
export interface Layout {
  readonly tw: number;
  readonly th: number;
  readonly cw: number;
  readonly ch: number;
  readonly ox: number;
  readonly oy: number;
  readonly repeat: boolean;
  /** Where the tile lies in the cell (the cell holds one tile, or the two of a hex grid). */
  readonly tiles: ReadonlyArray<readonly [number, number]>;
}

/** The layout of `t` for a source of `aspect` (width ÷ height) in a box of `box`. */
export function layoutOf(t: TexturePaint, box: Box, aspect: number): Layout {
  const a = aspect > 0 && Number.isFinite(aspect) ? aspect : 1;
  const longer = Math.max(box.w, box.h);
  let tw: number, th: number;
  if (t.mode === "tile") {
    // the tile's longer side is a share of the box's longer side
    const side = TILE_SHARE * longer * t.scale;
    [tw, th] = a >= 1 ? [side, side / a] : [side * a, side];
  } else {
    // cover or contain: scale the picture so its width fills the box (or its height does), whichever the mode asks for
    const widthFills = t.mode === "fit" ? box.w / a <= box.h : box.w / a >= box.h;
    [tw, th] = widthFills ? [box.w, box.w / a] : [box.h * a, box.h];
    tw *= t.scale;
    th *= t.scale;
  }
  const ox = t.offset[0] * box.w, oy = t.offset[1] * box.h;
  if (t.mode !== "tile") return { tw, th, cw: tw, ch: th, ox: -tw / 2 + ox, oy: -th / 2 + oy, repeat: false, tiles: [[0, 0]] };
  // (`whole`: as many as fit, the room left over shared between them)
  const full = (room: number, cell: number): number => (t.whole && t.rotation === 0 && cell > 0 && room >= cell ? room / Math.floor(room / cell + 1e-6) : cell);
  const cellW = full(box.w, tw + t.spacing[0] * tw), cellH = full(box.h, th + t.spacing[1] * th), gx = cellW - tw;
  const ax = t.align === "start" ? 0 : t.align === "end" ? gx : gx / 2; // (the tile's place across its cell)
  const x0 = -box.w / 2 + ox, y0 = -box.h / 2 + oy;
  const ay = t.whole ? (cellH - th) / 2 : 0; // (the room left over, above and below alike)
  if (t.tile === "hex-h") return { tw, th, cw: cellW, ch: 2 * cellH, ox: x0, oy: y0, repeat: true, tiles: [[ax, ay], [ax + cellW / 2, ay + cellH]] };
  if (t.tile === "hex-v") return { tw, th, cw: 2 * cellW, ch: cellH, ox: x0, oy: y0, repeat: true, tiles: [[ax, ay], [ax + cellW, ay + cellH / 2]] };
  return { tw, th, cw: cellW, ch: cellH, ox: x0, oy: y0, repeat: true, tiles: [[ax, ay]] };
}

/**
 * The same layout moved by whole cells so that its first cell lies near (`nx`, `ny`) (the part of the box in view, in the box's own frame):
 * a repeated texture is the same wherever it starts, and small numbers keep the drawing exact when the view is far from the box's corner.
 */
export function nearOrigin(l: Layout, nx: number, ny: number, step = 1): Layout {
  if (!l.repeat || !(l.cw > 0) || !(l.ch > 0)) return l;
  // (by whole `step`s of cells: varied copies repeat only after a block of cells, so the first cell must stay one of the block's)
  const kx = Math.floor((nx - l.ox) / (l.cw * step)) * step, ky = Math.floor((ny - l.oy) / (l.ch * step)) * step;
  return kx === 0 && ky === 0 ? l : { ...l, ox: l.ox + kx * l.cw, oy: l.oy + ky * l.ch };
}
