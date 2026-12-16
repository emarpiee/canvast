/**
 * Texture fills (ADR 0154): a shape filled with a picture or with other objects repeated over it. One kind of paint for both, so one
 * set of controls and one drawing path: the *source* is a picture of the library (`asset`) or objects of the canvas (`objects`, repeated over the shape),
 * and the same placement says how it lies in the shape: how big, turned, moved, and whether it is repeated (and on what grid).
 *
 * Everything is measured in the shape's own box, like a gradient (ADR 0100): the tile of a repeated source is a share of the box's longer
 * side, offsets are shares of the box, so the texture follows the shape when it is moved, stretched or turned, and is exact at any depth.
 * This file is the pure part (the paint, its validation, and where the tile lies); drawing is `render/texture.ts`.
 */
import { parseHex, rgbToOklch } from "../colour-picker/colour";
import { type Place } from "./edge-places";
import type { CanvasObject } from "./model";

export type TextureSource =
  | { readonly kind: "asset"; readonly hash: string }
  /** `parts`: groups and sheets are taken apart, each shape in them repeated on its own. */
  | ({ readonly kind: "objects" } & MotifIds);

/** The items motifs are made of. `motifs`: how many of them, one after the other, each motif has, when it was said what each is (absent: as their groups and sheets say). */
export interface MotifIds { readonly ids: readonly string[]; readonly parts?: true; readonly motifs?: readonly number[] }

/** How a picture lies in the shape: `fill` covers it (the overflow is cut), `fit` shows all of it, `crop` is `fill` with the controls free, `tile` repeats it. Objects are always `tile`. */
export type TextureMode = "fill" | "fit" | "crop" | "tile";
/** The grid of repeated tiles: rows one above the other, rows each half a tile across from the one above (`hex-h`), or columns half a tile down from the one beside (`hex-v`). */
export type GridType = "rect" | "hex-h" | "hex-v";
/**
 * How repeated tiles are laid: a grid (above); each next one mirrored, so edges meet (`mirror`), or a quarter turn on (`pinwheel`); spread
 * evenly with no grid to be seen (`scatter`, which repeats all the same); or round a middle, in rings (`rings`) or rings of mirrored pairs
 * (`kaleidoscope`), which do not repeat: they fill the shape; a row of each motif in turn (`stripes`); or one line of them along the shape's
 * edge, or along the line itself when it is an outline's (`edge`), which does not repeat either.
 */
export type TileType = GridType | "mirror" | "pinwheel" | "scatter" | "stripes" | "rings" | "kaleidoscope" | "edge";
export const isRadial = (t: TileType): boolean => t === "rings" || t === "kaleidoscope";
/** Laid by a place of its own, not in cells. */
export const isLaid = (t: TileType): boolean => isRadial(t) || t === "edge";
/** Whether the pattern comes round again, so one repeat of it can be a seamless tile. */
export const repeats = (t: TexturePaint): boolean => t.mode === "tile" && !isLaid(t.tile) && !t.across;
const gridOf = (t: TileType): GridType => (t === "hex-h" || t === "hex-v" ? t : "rect");
export type TileAlign = "start" | "center" | "end";

/** `place`: in the widest gaps (absent), or halfway between two neighbours (`between`). */
export interface Filler extends MotifIds { readonly size: number; readonly place?: "between" }

/** How a pattern changes from one side of its shape to the other, towards `angle` (degrees; 0: the right, 90: down): at the far side its copies are smaller by this share, this share of them is left out, and they are paler by this one (0 to 1 each). */
export interface Across { readonly angle: number; readonly size: number; readonly skip: number; readonly fade: number }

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
  /** The pattern keeps its size on the canvas when the shape is resized (else it grows and shrinks with it). */
  readonly fixed?: true;
  /** The saved colours its background and its copies' colours follow (the place in `vary.colours`: the link). */
  readonly links?: { readonly background?: string; readonly colours?: Readonly<Record<string, string>> };
  /** Small motifs in the gaps between the others, under them: each item, group or sheet one, `size` a share of a tile. */
  readonly filler?: Filler;
  /** Repeated tiles only: it changes across the shape, so it does not repeat. */
  readonly across?: Across;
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
  /** Objects: each copy in one of these colours, put in place of the object's main colour (its shades go with it, its other colours stay). */
  readonly colours?: readonly string[];
  /** Objects: how often each motif comes, by the id of one of its items (0: left out; absent: 1). */
  readonly weights?: Readonly<Record<string, number>>;
  /** Objects: the motifs as big beside each other as they are on the canvas (absent: each as big as its tile). */
  readonly sizes?: "drawn";
  /** Objects: which motif is in which cell, by the id of one of its items (null: none), as rows of a block that repeats, in place of an order. */
  readonly cells?: readonly (readonly (string | null)[])[];
  /** The copies repeat after this many cells (absent: as many as they need, VARY_PERIOD at least): fewer, a smaller seamless tile. */
  readonly repeat?: number;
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
/** The repeat for `n` places in a turn: a whole number of turns, so the turn does not jump where the block repeats (more than 16: 16), of the fillers' turn too when that is short. */
export const varyPeriod = (v: TextureVary, n: number, tile: TileType = "rect", fillers = 0): number => {
  const even = (p: number): number => ((tile === "mirror" || tile === "pinwheel") && p % 2 ? 2 * p : p); // (those come round after two)
  if (v.repeat && !v.cells) return even(v.repeat);
  const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : a), both = (a: number, b: number): number => (a * b) / gcd(a, b);
  if (v.cells) return even(both(v.cells.length, v.cells[0]!.length));
  const own = v.each ? Math.max(1, n) : 1, count = fillers && both(own, fillers) <= VARY_PERIOD ? both(own, fillers) : own;
  return even(count > VARY_PERIOD ? VARY_PERIOD : count * Math.ceil(VARY_PERIOD / count));
};
/** The most times as often one motif comes as another. */
export const MAX_WEIGHT = 20;
export const MAX_REPEAT = 64;
const turns = new Map<string, readonly number[]>();
/** The motifs in turn, each as many times as its weight says and spread evenly: of two, the first twice as often, 0 1 0. */
export function turnOf(n: number, weights?: readonly number[]): readonly number[] {
  const key = `${n}|${weights ?? ""}`, hit = turns.get(key);
  if (hit) return hit;
  let w = Array.from({ length: Math.max(1, n) }, (_, i) => Math.max(0, Math.round(weights?.[i] ?? 1)));
  if (!w.some((x) => x > 0)) w = w.map(() => 1);
  const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : a), all = w.reduce(gcd, 0);
  const out = w.flatMap((x, i) => Array.from({ length: x / all }, (_, k) => ({ i, at: (k + 0.5) / (x / all) }))).sort((a, b) => a.at - b.at || a.i - b.i).map((x) => x.i);
  turns.set(key, out);
  if (turns.size > 32) turns.delete(turns.keys().next().value!);
  return out;
}
export const MAX_COLOURS = 12;
/** How a texture varies; with no Vary of its own, all its objects as they lie together. */
export const varyOf = (t: TexturePaint): TextureVary => t.vary ?? { ...noVary(), each: false };
export const MAX_VARY_ROTATION = 180;
export const MAX_VARY_SIZE = 0.9;
export const MAX_VARY_JITTER = 0.5;
export const MAX_VARY_SKIP = 0.95;
export const noVary = (seed = 1): TextureVary => ({ each: true, rotation: 0, rotStep: 0, size: 0, jitter: 0, order: "sequence", flip: false, skip: 0, seed });

/** Whether `t` is drawn copy by copy: repeated, with Vary changing anything. */
export const isVaried = (t: TexturePaint): boolean => {
  const v = t.vary;
  if (t.mode !== "tile") return false;
  if (gridOf(t.tile) !== t.tile || t.filler || t.across || v?.colours?.length) return true;
  return !!v && (v.each || v.rotation > 0 || v.size > 0 || v.jitter > 0 || v.flip || v.skip > 0 || v.order !== "sequence");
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
function beside(grid: GridType, i: number, j: number, slot: number): ReadonlyArray<readonly [number, number, number]> {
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
function apartIn(seed: number, turn: readonly number[], period: number, grid: GridType): Uint16Array {
  const n = turn.length, key = `${seed}|${turn}|${period}|${grid}`;
  const hit = aparts.get(key);
  if (hit) return hit;
  const slots = grid === "rect" ? 1 : 2, at = (i: number, j: number, s: number): number => (mod(j, period) * period + mod(i, period)) * slots + s;
  const of = new Uint16Array(period * period * slots);
  if (new Set(turn).size < n) return keepApart(key, weighed(of, seed, turn, period, grid, at));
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
  // (few objects can get stuck so: then the one regular order that never puts one beside itself, which is which at random)
  const clash = (): boolean => {
    for (let j = 0; j < period; j++) for (let i = 0; i < period; i++) for (let s = 0; s < slots; s++) if (beside(grid, i, j, s).slice(0, grid === "rect" ? 4 : 6).some(([x, y, z]) => of[at(x, y, z)] === of[at(i, j, s)])) return true;
    return false;
  };
  if (n >= 3 && period % n === 0 && clash()) {
    const name = Array.from({ length: n }, (_, k) => k).sort((a, b) => unit(seed, a, 0, 0, 70) - unit(seed, b, 0, 0, 70));
    for (let j = 0; j < period; j++) for (let i = 0; i < period; i++) for (let s = 0; s < slots; s++) {
      const [a, r] = grid === "hex-v" ? [j, i] : [i, j];
      of[at(i, j, s)] = name[(grid === "rect" ? i + (n === 3 ? 1 : 2) * j : a + 3 * r + 2 * s) % n]!;
    }
  }
  return keepApart(key, of.map((k) => turn[k]!));
}
function keepApart(key: string, of: Uint16Array): Uint16Array {
  aparts.set(key, of);
  if (aparts.size > 32) aparts.delete(aparts.keys().next().value!);
  return of;
}
/** Some motifs more often than others: as many of each as its weight says, at random, then two tiles trade places while that puts fewer beside their like. */
function weighed(of: Uint16Array, seed: number, turn: readonly number[], period: number, grid: GridType, at: (i: number, j: number, s: number) => number): Uint16Array {
  const N = of.length, slots = grid === "rect" ? 1 : 2;
  for (let k = 0; k < N; k++) of[k] = turn[k % turn.length]!;
  const r = (a: number, b: number, what: number): number => Math.floor(unit(seed, a, b, 0, what) * N) % N;
  for (let k = N - 1; k > 0; k--) { const x = r(k, 0, 80) % (k + 1), was = of[k]!; (of[k] = of[x]!), (of[x] = was); }
  const round = Array.from({ length: N }, (_, k) => beside(grid, Math.floor(k / slots) % period, Math.floor(k / slots / period), k % slots).map(([x, y, z]) => at(x, y, z)));
  const cost = (k: number): number => round[k]!.reduce((sum, o, i) => sum + (of[o] === of[k] ? (i < 4 || grid !== "rect" ? 3 : 1) : 0), 0);
  for (let turnNo = 0, moved = true; turnNo < 30 && moved; turnNo++) {
    moved = false;
    for (let k = 0; k < N; k++) for (let tries = 0; tries < 12 && cost(k) > 0; tries++) {
      const x = r(k, turnNo * 16 + tries, 81);
      if (of[x] === of[k]) continue;
      const before = cost(k) + cost(x), was = of[k]!;
      (of[k] = of[x]!), (of[x] = was);
      if (cost(k) + cost(x) <= before) moved = true; // (as good is taken too: it moves on from where no single trade helps)
      else (of[x] = of[k]!), (of[k] = was);
    }
  }
  return of;
}

/** The copy in cell (i, j), tile `slot` of the cell (a brick grid has two), of a source of `motifs` objects, or the turn they come in (`turnOf`), or one arrangement. */
export function copyAt(v: TextureVary, motifs: number | readonly number[], i: number, j: number, slot: number, tile: TileType = "rect", period = varyPeriod(v, typeof motifs === "number" ? motifs : motifs.length, tile), /** The motif of each cell of `v.cells` (-1: none). */ cells?: readonly (readonly number[])[]): Copy {
  const grid = gridOf(tile), turn = v.each ? (typeof motifs === "number" ? turnOf(motifs) : motifs) : [0], count = turn.length;
  const [a, b] = [mod(i, period), mod(j, period)];
  const r = (what: number): number => unit(v.seed, a, b, slot, what);
  if (v.skip > 0 && r(0) < v.skip) return { src: -1, dx: 0, dy: 0, rot: 0, k: 1, flip: false };
  // (stripes: one motif a row, in turn, or at random)
  // (cells: rows and columns as they are seen, two to a cell of the layout where every other one is moved half a tile)
  const src = cells ? cells[(grid === "hex-h" ? 2 * b + slot : b) % cells.length]![(grid === "hex-v" ? 2 * a + slot : a) % cells[0]!.length]! : tile === "stripes" ? turn[v.order === "shuffle" ? Math.floor(unit(v.seed, 0, b, 0, 1) * count) % count : b % count]!
    : v.order === "apart" && count > 1 ? apartIn(v.seed, turn, period, grid)[(b * period + a) * (grid === "rect" ? 1 : 2) + slot]! : turn[v.order === "shuffle" ? Math.floor(r(1) * count) % count : mod(a + b + slot, count)]!;
  const spread = (what: number, by: number): number => (r(what) * 2 - 1) * by || 0; // (|| 0: no -0)
  let rot = spread(2, v.rotation);
  if (v.rotStep > 0) rot = Math.round(rot / v.rotStep) * v.rotStep || 0;
  return { src, dx: spread(3, v.jitter), dy: spread(4, v.jitter), rot, k: 1 + spread(5, v.size), flip: v.flip && r(6) < 0.5 };
}

/** A copy where it is drawn, in the layout's cell space: its middle, its box before its turn and scale, and which motif (of the fillers: `filler`) in which colour. */
export interface PlacedCopy {
  readonly src: number;
  readonly filler: boolean;
  /** An index into `vary.colours` (0 without them). */
  readonly colour: number;
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
  readonly rot: number;
  readonly k: number;
  readonly flip: boolean;
  /** How much of it shows, 0 to 1 (absent: all of it). */
  readonly alpha?: number;
}

/** What the copies are made of: the width ÷ height of each motif and filler, how big each motif is beside the biggest (absent: all the same), and how often it comes. */
export interface Sizes { readonly main: readonly number[]; readonly filler: readonly number[]; readonly rel?: readonly number[]; readonly weights?: readonly number[]; readonly cells?: readonly (readonly number[])[] }

interface Scatter { readonly x: Float32Array; readonly y: Float32Array; /** How far the nearest one is, in cells across. */ readonly near: Float32Array; readonly gx: Float32Array; readonly gy: Float32Array }
const scatters = new Map<string, Scatter>();
/**
 * Places spread evenly with no grid to be seen, one for each cell of a block that repeats without a seam: at random, then pushed off each
 * other until none crowds another. `gx`, `gy`: the middles of the gaps between them, as many. All in cells, from the middle of their own.
 */
function scatterIn(seed: number, period: number, ratio: number): Scatter {
  const key = `${seed}|${period}|${ratio.toFixed(3)}`;
  const hit = scatters.get(key);
  if (hit) return hit;
  const P = period * period, x = new Float32Array(P), y = new Float32Array(P), near = new Float32Array(P).fill(9), gx = new Float32Array(P).fill(0.5), gy = new Float32Array(P).fill(0.5);
  for (let i = 0; i < P; i++) (x[i] = unit(seed, i % period, Math.floor(i / period), 0, 40) - 0.5), (y[i] = unit(seed, i % period, Math.floor(i / period), 0, 41) - 0.5);
  const most = (v: number): number => Math.max(-0.9, Math.min(0.9, v));
  /** The places round `i`, as steps from (`px`, `py`) of its own. */
  const round = (i: number, px: number, py: number, fn: (dx: number, dy: number, d: number, at: number) => void, self = false): void => {
    const a = i % period, b = Math.floor(i / period);
    for (let v = -2; v <= 2; v++) for (let u = -2; u <= 2; u++) {
      const at = mod(b + v, period) * period + mod(a + u, period);
      if (!self && u === 0 && v === 0) continue;
      const dx = px - (u + x[at]!), dy = (py - (v + y[at]!)) * ratio;
      fn(dx, dy, Math.hypot(dx, dy) || 1e-6, at);
    }
  };
  const ideal = Math.sqrt((2 / Math.sqrt(3)) * ratio); // (how far apart they would be, spread perfectly)
  for (let turn = 0; turn < 40; turn++) for (let i = 0; i < P; i++) {
    let mx = 0, my = 0;
    round(i, x[i]!, y[i]!, (dx, dy, d) => { if (d < ideal) (mx += (dx / d) * (ideal - d) * 0.25), (my += ((dy / d) * (ideal - d) * 0.25) / ratio); });
    x[i] = most(x[i]! + mx);
    y[i] = most(y[i]! + my);
  }
  for (let i = 0; i < P; i++) round(i, x[i]!, y[i]!, (_x, _y, d) => void (near[i] = Math.min(near[i]!, d)));
  for (let turn = 0; turn < 16; turn++) for (let i = 0; i < P; i++) {
    let mx = 0, my = 0;
    round(i, gx[i]!, gy[i]!, (dx, dy, d) => { if (d < ideal * 0.75) (mx += (dx / d) * (ideal * 0.75 - d) * 0.3), (my += ((dy / d) * (ideal * 0.75 - d) * 0.3) / ratio); }, true);
    gx[i] = most(gx[i]! + mx);
    gy[i] = most(gy[i]! + my);
  }
  const made = { x, y, near, gx, gy };
  scatters.set(key, made);
  if (scatters.size > 16) scatters.delete(scatters.keys().next().value!);
  return made;
}

/** The most copies of a pattern laid round a middle. */
export const MAX_ROUND = 6000;
/** Mirrored pairs round the middle of a kaleidoscope. */
const PAIRS = 6;

/**
 * Where the fillers of one motif go, from its middle: the points farthest from every motif round them (the middle of the circle through
 * three neighbours). Brick rows and columns have two a motif, one each side of where two of a line meet; too near each other for their
 * size, or with no such point, one halfway.
 */
function gapsOf(grid: GridType, w: number, h: number, size: number, between: boolean): ReadonlyArray<readonly [number, number]> {
  if (grid === "rect") return between ? [[w / 2, 0]] : [[w / 2, h / 2]];
  const [across, along] = grid === "hex-v" ? [w, h] : [h, w];
  const off = between ? 0 : across / 2 - (along * along) / (8 * across);
  const two = 2 * off >= size * 1.1 ? [off, -off] : [0];
  return two.map((o) => (grid === "hex-v" ? [o, along / 2] : [along / 2, o]));
}

/** For place `q` of `m` on a ring: the first motif from `from` on in their turn that is not beside itself, in the ring or against the one within; else the one with the fewest such. */
function besideNone(turn: readonly number[], from: number, inner: readonly number[], now: readonly number[], q: number, m: number): number {
  const at = (q / m) * inner.length, near = [now[q - 1], q === m - 1 ? now[0] : undefined, inner[Math.floor(at)], inner[Math.ceil(at) % inner.length]], count = turn.length;
  let best = turn[mod(from, count)]!, least = Infinity;
  for (let i = 0; i < count && least > 0; i++) {
    const s = turn[mod(from + i, count)]!, n = near.filter((x) => x === s).length;
    if (n < least) (best = s), (least = n);
  }
  return best;
}

/**
 * Every copy of `t` that is in cells `i0`..`i1` × `j0`..`j1` of its layout, or, laid round a middle or along an edge, all of them: the fillers
 * first, as they lie under the others. The one place copies are put: the canvas, the colour deep
 * inside a shape and the SVG all ask it.
 */
export function eachCopy(t: TexturePaint, l: Layout, sizes: Sizes, [i0, i1, j0, j1]: readonly [number, number, number, number], put: (c: PlacedCopy) => void): void {
  const v = varyOf(t), n = sizes.main.length, turn = turnOf(v.each ? n : 1, v.each ? sizes.weights : undefined), grid = gridOf(t.tile), colours = v.colours?.length ?? 0, side = Math.min(l.tw, l.th);
  const cellW = grid === "hex-v" ? l.cw / 2 : l.cw, cellH = grid === "hex-h" ? l.ch / 2 : l.ch, gap = v.gap === undefined ? undefined : v.gap * side;
  const fit = (a: number, w: number, h: number): [number, number] => (a >= w / h ? [w, w / a] : [h * a, h]);
  const motif = (src: number, w: number, h: number): [number, number] => { const k = sizes.rel?.[src] ?? 1; return fit(sizes.main[src]!, w * k, h * k); };
  // (a pattern that changes across its shape: each copy by how far towards that side it is; `i`, `j`, `s` tell the copies apart)
  const x = l.across, fn = (c: PlacedCopy, i: number, j: number, s: number): void => {
    if (!x || !t.across) return put(c);
    const far = Math.min(1, Math.max(0, 0.5 + ((c.x - x.x) * x.ux + (c.y - x.y) * x.uy) / (2 * x.half || 1)));
    if (t.across.skip > 0 && unit(v.seed, i, j, s, 61) < t.across.skip * far) return;
    const k = c.k * (1 - t.across.size * far), alpha = 1 - t.across.fade * far;
    if (k > 0 && alpha > 0) put({ ...c, k, ...(alpha < 1 ? { alpha } : {}) });
  };
  /** A filler: in turn, so they come as regularly as the motifs do, or at random as those. `s`: its tile, and which of the tile's gaps. */
  const small = (seed: number, a: number, b: number, s: number, x: number, y: number, turn = 0, i = a, j = b): void => {
    const f = sizes.filler.length;
    if (!f) return;
    const src = v.order === "shuffle" ? Math.floor(unit(seed, a, b, s, 50) * f) % f : (a + b + (s & 1) + (s >> 1)) % f, box = side * t.filler!.size, [w, h] = fit(sizes.filler[src]!, box, box);
    fn({ src, filler: true, colour: 0, x, y, w, h, rot: turn + ((unit(seed, a, b, s, 51) * 2 - 1) * v.rotation || 0), k: 1 + ((unit(seed, a, b, s, 52) * 2 - 1) * v.size || 0), flip: v.flip && unit(seed, a, b, s, 53) < 0.5 }, i, j, 4 + s);
  };
  if (t.tile === "edge") {
    // one line of them, each turned with the edge; its fillers halfway between
    const places = l.places ?? [], m = places.length / 2, now: number[] = [];
    if (!n) return;
    places.forEach(([x, y, rot], k) => { if (k % 2 && x === x) small(v.seed, k >> 1, 0, 0, x, y, rot + t.rotation); });
    for (let q = 0; q < m; q++) {
      const [x, y, rot] = places[2 * q]!, u = (what: number): number => unit(v.seed, q, 0, 0, what), s = (what: number, by: number): number => (u(what) * 2 - 1) * by || 0;
      const src = v.order === "shuffle" ? turn[Math.floor(u(1) * turn.length) % turn.length]! : besideNone(turn, q, [], now, q, m);
      now.push(src);
      if ((v.skip > 0 && u(0) < v.skip) || x !== x || !(sizes.main[src]! > 0)) continue;
      const [w, h] = motif(src, l.tw, l.th), cs = Math.cos((rot * Math.PI) / 180), sn = Math.sin((rot * Math.PI) / 180), dx = s(3, v.jitter) * Math.max(0, gap === undefined ? cellW : cellW - w - gap), dy = gap === undefined ? s(4, v.jitter) * l.th : 0;
      const step = s(2, v.rotation), k = 1 + s(5, v.size);
      fn({ src, filler: false, colour: colours ? q % colours : 0, x: x + dx * cs - dy * sn, y: y + dx * sn + dy * cs, w, h, rot: rot + t.rotation + (v.rotStep > 0 ? Math.round(step / v.rotStep) * v.rotStep || 0 : step), k: gap === undefined ? k : Math.min(1, k), flip: v.flip && u(6) < 0.5 }, q, 0, 0);
    }
    return;
  }
  if (isRadial(t.tile)) {
    if (!n || !l.mid || !(cellW > 0 && cellH > 0)) return;
    const pairs = t.tile === "kaleidoscope", rings = Math.ceil((l.reach ?? 0) / cellH) + 1;
    if ((Math.PI * rings * rings * cellH) / cellW > MAX_ROUND) return;
    let inner: number[] = [], now: number[] = []; // (the motifs of the ring within, and of this one so far)
    for (const filling of [true, false]) for (let r = 0; r <= rings; r++) {
      (inner = now), (now = []);
      const radius = r * cellH, room = r === 0 ? 1 : Math.max(1, Math.floor((2 * Math.PI * radius) / cellW)), m = r > 0 && pairs ? 2 * PAIRS * Math.max(1, Math.round(room / (2 * PAIRS))) : room;
      const step = 360 / m;
      for (let q = 0; q < m; q++) {
        // (a kaleidoscope's ring is one motif, the same each time, its pairs facing each other)
        const own = pairs ? 0 : q, at = (pairs && r > 0 ? (q + 0.5) * step : q * step) - 90, u = (what: number): number => unit(v.seed, own, r, 0, what);
        const flip = pairs && r > 0 && q % 2 === 1, put = (rad: number, deg: number): [number, number] => [l.mid![0] + rad * Math.cos((deg * Math.PI) / 180), l.mid![1] + rad * Math.sin((deg * Math.PI) / 180)];
        if (filling) {
          if (sizes.filler.length) small(v.seed, pairs ? 0 : q, r, 1, ...put(radius + cellH / 2, at + step / 2), at + step / 2 + 90);
          continue;
        }
        const count = turn.length, src = v.order === "shuffle" ? turn[Math.floor(u(1) * count) % count]! : pairs ? turn[mod(r, count)]! : besideNone(turn, q + 2 * r, inner, now, q, m);
        now.push(src);
        if (v.skip > 0 && u(0) < v.skip) continue;
        if (!(sizes.main[src]! > 0)) continue;
        const crowd = r > 0 ? Math.min(1, (2 * Math.PI * radius) / m / cellW) : 1; // (more of them than have room: smaller)
        const [w, h] = motif(src, l.tw * crowd, l.th * crowd), s = (what: number, by: number): number => (u(what) * 2 - 1) * by || 0;
        const lean = s(2, v.rotation), [x, y] = put(radius + s(4, v.jitter) * (gap === undefined ? cellH : Math.max(0, cellH - h - gap)), at);
        fn({ src, filler: false, colour: colours ? Math.floor(u(60) * colours) % colours : 0, x, y, w, h, rot: at + 90 + (flip ? -lean : lean), k: gap === undefined ? 1 + s(5, v.size) : Math.min(1, 1 + s(5, v.size)), flip: flip !== (v.flip && u(6) < 0.5) }, q, r, 0);
      }
    }
    return;
  }
  const period = varyPeriod(v, turn.length, t.tile, v.order === "shuffle" ? 0 : sizes.filler.length), slots = grid === "rect" ? 1 : 2, spread = t.tile === "scatter" ? scatterIn(v.seed, period, cellH / cellW) : null;
  const gaps = gapsOf(grid, cellW, cellH, side * (t.filler?.size ?? 0), t.filler?.place === "between");
  const paints = colours > 1 ? apartIn(v.seed + 1009, turnOf(colours), period, grid) : null;
  for (const filling of sizes.filler.length ? [true, false] : [false]) for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
    const a = mod(i, period), b = mod(j, period), cell = b * period + a;
    l.tiles.forEach(([tx, ty], slot) => {
      const x = i * l.cw + tx + l.tw / 2, y = j * l.ch + ty + l.th / 2;
      if (filling) {
        if (spread) small(v.seed, a, b, slot, x + spread.gx[cell]! * cellW, y + spread.gy[cell]! * cellH, 0, i, j);
        else gaps.forEach(([gx, gy], s) => small(v.seed, a, b, slot + 2 * s, x + gx, y + gy, 0, i, j));
        return;
      }
      const c = copyAt(v, turn, i, j, slot, t.tile, period, sizes.cells);
      if (c.src < 0 || !(sizes.main[c.src]! > 0)) return;
      let [w, h] = motif(c.src, l.tw, l.th), { rot, flip, k } = c, dx = c.dx * l.cw, dy = c.dy * l.ch;
      if (t.tile === "mirror") {
        if (b % 2) rot += 180;
        if (a % 2 !== b % 2) flip = !flip;
      } else if (t.tile === "pinwheel") {
        const quarter = b % 2 ? 3 - (a % 2) : a % 2;
        rot += 90 * quarter;
        if (quarter % 2) { const s = Math.min(1, l.tw / h, l.th / w); (w *= s), (h *= s); }
      }
      if (spread) {
        if (gap !== undefined) (dx = dy = 0), (k = Math.min(k, Math.max((spread.near[cell]! * cellW - gap) / Math.hypot(w, h), 0.05)));
        dx += spread.x[cell]! * cellW;
        dy += spread.y[cell]! * cellH;
      } else if (gap !== undefined) {
        // kept in its own cell: smaller when it is too big to fit, then moved back inside
        const r = (rot * Math.PI) / 180, cs = Math.abs(Math.cos(r)), sn = Math.abs(Math.sin(r)), ex = (cs * w + sn * h) / 2, ey = (sn * w + cs * h) / 2;
        const roomX = Math.max((cellW - gap) / 2, cellW * 0.05), roomY = Math.max((cellH - gap) / 2, cellH * 0.05);
        k = Math.min(k, roomX / ex, roomY / ey);
        dx = Math.max(-(roomX - ex * k), Math.min(roomX - ex * k, dx)) || 0;
        dy = Math.max(-(roomY - ey * k), Math.min(roomY - ey * k, dy)) || 0;
      }
      fn({ src: c.src, filler: false, colour: paints ? paints[cell * slots + slot]! : 0, x: x + dx, y: y + dy, w, h, rot, k, flip }, i, j, slot);
    });
  }
}

/** The cells of a layout that reach into a part of it (in its cell space), and `margin` more each way. */
export const cellsOver = (l: Layout, x0: number, y0: number, x1: number, y1: number, margin: number): [number, number, number, number] => [Math.floor(x0 / l.cw) - margin, Math.ceil(x1 / l.cw) + margin, Math.floor(y0 / l.ch) - margin, Math.ceil(y1 / l.ch) + margin];

/** After how many cells across and down the copies come round exactly: the fewest, of `period` at most. */
export function smallestRepeat(t: TexturePaint, l: Layout, sizes: Sizes, period: number): [number, number] {
  const cell = new Map<string, string>(), near = (n: number): number => Math.round(n * 1e4 / Math.max(l.tw, l.th));
  for (let j = 0; j < period; j++) for (let i = 0; i < period; i++) {
    const own: string[] = [];
    eachCopy(t, l, sizes, [i, i, j, j], (c) => void own.push([c.filler, c.src, c.colour, near(c.x - i * l.cw), near(c.y - j * l.ch), near(c.w * c.k), near(c.h * c.k), Math.round(mod(c.rot, 360) * 10), c.flip].join()));
    cell.set(`${i},${j}`, own.join(";"));
  }
  const least = (same: (i: number, j: number, by: number) => boolean): number => {
    for (let by = 1; by < period; by++) {
      if (period % by) continue;
      let all = true;
      for (let j = 0; all && j < period; j++) for (let i = 0; all && i < period; i++) all = same(i, j, by);
      if (all) return by;
    }
    return period;
  };
  return [least((i, j, by) => cell.get(`${i},${j}`) === cell.get(`${(i + by) % period},${j}`)), least((i, j, by) => cell.get(`${i},${j}`) === cell.get(`${i},${(j + by) % period}`))];
}

/** Ready-made looks: what each sets; the objects, the colours, the fillers and what is under them stay as they are. */
export const LOOKS: ReadonlyArray<{ readonly id: string; readonly label: string; readonly set: Partial<Pick<TexturePaint, "tile" | "scale" | "spacing" | "rotation">>; readonly vary: Partial<TextureVary>; /** Its own colour under them (the first one its motifs can be seen on), and small copies of the same motifs in the gaps: for a pattern with none. */ readonly background?: readonly string[]; readonly small?: number }> = [
  { id: "wallpaper", label: "Wallpaper", set: { tile: "hex-v", scale: 0.9, spacing: [0.35, 0.35] }, vary: { each: true, order: "apart", flip: true, gap: 0.1 } },
  { id: "scattered", label: "Scattered", set: { tile: "scatter", scale: 0.75, spacing: [0.2, 0.2] }, vary: { each: true, order: "apart", rotation: 180, size: 0.25, gap: 0.05 } },
  { id: "fabric", label: "Fabric", set: { tile: "hex-h", scale: 0.4, spacing: [0.7, 0.7] }, vary: { each: true, order: "apart" } },
  { id: "giftwrap", label: "Gift wrap", set: { tile: "hex-h", scale: 0.8, spacing: [0.25, 0.25], rotation: -30 }, vary: { each: true, order: "apart", rotation: 12, size: 0.1, gap: 0.05 } },
  { id: "tiles", label: "Mirrored tiles", set: { tile: "mirror", scale: 1, spacing: [0.15, 0.15] }, vary: { each: false } },
  { id: "pinwheel", label: "Pinwheel", set: { tile: "pinwheel", scale: 0.8, spacing: [0.1, 0.1] }, vary: { each: true, order: "apart" } },
  { id: "rings", label: "Rings", set: { tile: "rings", scale: 0.6, spacing: [0.15, 0.15] }, vary: { each: true, order: "sequence" } },
  { id: "kaleidoscope", label: "Kaleidoscope", set: { tile: "kaleidoscope", scale: 0.6, spacing: [0.1, 0.1] }, vary: { each: true, order: "sequence" } },
  { id: "stripes", label: "Stripes", set: { tile: "stripes", scale: 0.6, spacing: [0.1, 0.35] }, vary: { each: true, order: "sequence" } },
  { id: "border", label: "Border", set: { tile: "edge", scale: 0.5, spacing: [0.15, 0.15] }, vary: { each: true, order: "sequence" } },
  { id: "garden", label: "Garden", set: { tile: "hex-v", scale: 0.9, spacing: [0.4, 0.4] }, vary: { each: true, order: "apart", flip: true, rotation: 10, gap: 0.1 }, background: ["#f6f0e1", "#7d9b76", "#2f4a3a"], small: 0.3 },
  { id: "night", label: "Night", set: { tile: "scatter", scale: 0.75, spacing: [0.25, 0.25] }, vary: { each: true, order: "apart", rotation: 180, size: 0.2, gap: 0.05 }, background: ["#1f2a44", "#56689a", "#dfe6f3"], small: 0.25 },
];
/** How far apart two colours look (OKLab: 0 the same, 1 black and white). */
function apartness(a: string, b: string): number {
  const [x, y] = [a, b].map((c) => { const { L, C, h } = rgbToOklch(parseHex(c.slice(0, 7)) ?? [128, 128, 128]); return [L, C * Math.cos((h * Math.PI) / 180), C * Math.sin((h * Math.PI) / 180)] as const; });
  return Math.hypot(x![0] - y![0], x![1] - y![1], x![2] - y![2]);
}
/** Under this, a motif is hard to see on its background. */
const SEEN = 0.13;
/** The first of these colours every one of `on` can be seen on, else the one the least visible of them is seen best on. */
export function groundFor(grounds: readonly string[], on: readonly string[]): string {
  const least = grounds.map((g) => Math.min(1, ...on.map((c) => apartness(g, c))));
  const clear = least.findIndex((d) => d >= SEEN);
  return grounds[clear >= 0 ? clear : least.indexOf(Math.max(...least))]!;
}
/** `t` with a ready-made look; `mains`: the main colour of each of its motifs, so a look's own background is one they can be seen on. */
export function withLook(t: TexturePaint, id: string, mains: readonly string[] = []): TexturePaint {
  const look = LOOKS.find((l) => l.id === id);
  if (!look) return t;
  const { whole: _w, background: under, filler, ...rest } = t, v = varyOf(t), ids = t.src.kind === "objects" ? t.src.ids : null, motifs = t.src.kind === "objects" && t.src.motifs ? { motifs: t.src.motifs } : {};
  // (what another look put there goes with it; what was chosen stays)
  const ground = look.background && groundFor(look.background, v.colours?.length ? v.colours : mains);
  const background = LOOKS.some((l) => under !== undefined && l.background?.includes(under)) ? ground : (under ?? ground);
  const own = filler && !LOOKS.some((l) => l.small === filler.size && filler.ids.join() === ids?.join()) ? filler : look.small && ids ? { ids, ...motifs, size: look.small } : undefined;
  return { ...rest, ...(background ? { background } : {}), ...(own ? { filler: own } : {}), mode: "tile", rotation: 0, offset: [0, 0], align: "center", ...look.set, vary: { ...noVary(v.seed), ...look.vary, ...(v.colours ? { colours: v.colours } : {}), ...(v.weights ? { weights: v.weights } : {}) } };
}
/** The textures an item is painted with: a shape's fill and outline, a picture's outline, a text's letters. */
export const texturesOf = (o: CanvasObject | undefined): TexturePaint[] => (o?.kind === "path" ? [o.fill, o.stroke] : o?.kind === "image" ? [o.stroke] : o?.kind === "text" ? [o.gradient] : []).filter(isTexture);
/** Whether painting these items with `t` would have a texture show itself: it is made of one of them, of a sheet they are on, or of something painted with them. */
export function showsItself(get: (id: string) => CanvasObject | undefined, t: TexturePaint, ids: readonly string[]): boolean {
  const on = new Set(ids), seen = new Set<string>(), left = [...sourceIds(t)];
  for (const id of ids) for (let up = get(id)?.parent; up !== undefined && !on.has(up); up = get(up)?.parent) on.add(up); // (the sheets they are on)
  for (let id = left.pop(); id !== undefined; id = left.pop()) {
    if (on.has(id)) return true;
    if (seen.has(id)) continue;
    seen.add(id);
    left.push(...texturesOf(get(id)).flatMap(sourceIds));
  }
  return false;
}
/** The items of the canvas a texture is made of, its fillers too. */
export const sourceIds = (t: TexturePaint): readonly string[] => [...(t.src.kind === "objects" ? t.src.ids : []), ...(t.filler?.ids ?? [])];

export const TEXTURE_MODES: readonly TextureMode[] = ["fill", "fit", "crop", "tile"];
export const TILE_TYPES: readonly TileType[] = ["rect", "hex-h", "hex-v", "mirror", "pinwheel", "scatter", "stripes", "rings", "kaleidoscope", "edge"];
export const MIN_FILLER = 0.05;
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
  const srcOk = !!s && ((s["kind"] === "asset" && typeof s["hash"] === "string" && HASH.test(s["hash"])) || (s["kind"] === "objects" && Array.isArray(s["ids"]) && s["ids"].length >= 1 && s["ids"].length <= MAX_SOURCE_OBJECTS && s["ids"].every((i) => typeof i === "string" && i.length > 0 && i.length < 100) && (s["parts"] === undefined || s["parts"] === true)));
  return srcOk
    && (s!["kind"] !== "objects" || motifsOk(s!))
    && TEXTURE_MODES.includes(t["mode"] as TextureMode)
    && (s!["kind"] === "asset" || t["mode"] === "tile" || t["mode"] === "fit") // (objects once, all of them: a linked copy)
    && fin(t["scale"], MIN_SCALE, MAX_SCALE)
    && fin(t["rotation"], -360, 360)
    && pair(t["offset"], -1000, 1000)
    && TILE_TYPES.includes(t["tile"] as TileType)
    && pair(t["spacing"], MIN_SPACING, MAX_SPACING)
    && TILE_ALIGNS.includes(t["align"] as TileAlign)
    && typeof t["avg"] === "string" && AVG.test(t["avg"])
    && (t["background"] === undefined || (typeof t["background"] === "string" && AVG.test(t["background"])))
    && (t["whole"] === undefined || t["whole"] === true)
    && (t["fixed"] === undefined || t["fixed"] === true)
    && (t["filler"] === undefined || isFillerValid(t["filler"]))
    && (t["links"] === undefined || (typeof t["links"] === "object" && t["links"] !== null && [(t["links"] as Record<string, unknown>)["background"], ...Object.values((t["links"] as { colours?: object }).colours ?? {})].every((l) => l === undefined || (typeof l === "string" && l.length < 60))))
    && (t["across"] === undefined || isAcrossValid(t["across"]))
    && (t["vary"] === undefined || isVaryValid(t["vary"]));
}

const idsOk = (v: unknown): v is string[] => Array.isArray(v) && v.length >= 1 && v.length <= MAX_SOURCE_OBJECTS && v.every((i) => typeof i === "string" && i.length > 0);
/** Whether `motifs`, when it is said, shares out all of `ids`. */
const motifsOk = (v: Record<string, unknown>): boolean => v["motifs"] === undefined || (Array.isArray(v["motifs"]) && v["motifs"].every((n) => Number.isInteger(n) && n >= 1) && (v["motifs"] as number[]).reduce((a, b) => a + b, 0) === (v["ids"] as unknown[]).length);
const isFillerValid = (v: unknown): boolean => typeof v === "object" && v !== null && idsOk((v as Record<string, unknown>)["ids"]) && motifsOk(v as Record<string, unknown>) && fin((v as Record<string, unknown>)["size"], MIN_FILLER, 1) && [undefined, "between"].includes((v as Record<string, unknown>)["place"] as undefined) && [undefined, true].includes((v as Record<string, unknown>)["parts"] as undefined);

const isAcrossValid = (v: unknown): boolean => typeof v === "object" && v !== null && fin((v as Record<string, unknown>)["angle"], -360, 360) && ["size", "skip", "fade"].every((k) => fin((v as Record<string, unknown>)[k], 0, 1));
const CELL_TILES: readonly TileType[] = ["rect", "hex-h", "hex-v", "mirror", "pinwheel", "scatter"];
const isCellsValid = (v: unknown): v is (string | null)[][] => Array.isArray(v) && v.length >= 1 && v.length <= MAX_REPEAT && v.every((r) => Array.isArray(r) && r.length === (v[0] as unknown[]).length && r.length >= 1 && r.length <= MAX_REPEAT && r.every((c) => c === null || (typeof c === "string" && c.length > 0)))
  && varyPeriod({ ...noVary(), cells: v as string[][] }, 1) <= MAX_REPEAT && v.some((r) => (r as unknown[]).some((c) => c !== null));
const isWeightsValid = (v: unknown): boolean => typeof v === "object" && v !== null && !Array.isArray(v) && Object.keys(v).length <= MAX_SOURCE_OBJECTS && Object.values(v).every((w) => Number.isInteger(w) && fin(w, 0, MAX_WEIGHT));

function isVaryValid(v: unknown): v is TextureVary {
  if (typeof v !== "object" || v === null) return false;
  const r = v as Record<string, unknown>;
  return typeof r["each"] === "boolean" && fin(r["rotation"], 0, MAX_VARY_ROTATION) && fin(r["rotStep"], 0, 180) && fin(r["size"], 0, MAX_VARY_SIZE)
    && fin(r["jitter"], 0, MAX_VARY_JITTER) && VARY_ORDERS.includes(r["order"] as VaryOrder) && (r["gap"] === undefined || fin(r["gap"], 0, MAX_VARY_GAP)) && (r["colours"] === undefined || (Array.isArray(r["colours"]) && r["colours"].length >= 1 && r["colours"].length <= MAX_COLOURS && r["colours"].every((c) => typeof c === "string" && AVG.test(c)))) && typeof r["flip"] === "boolean"
    && (r["weights"] === undefined || isWeightsValid(r["weights"])) && (r["cells"] === undefined || isCellsValid(r["cells"])) && (r["sizes"] === undefined || r["sizes"] === "drawn") && (r["repeat"] === undefined || (Number.isInteger(r["repeat"]) && fin(r["repeat"], 1, MAX_REPEAT)))
    && fin(r["skip"], 0, MAX_VARY_SKIP) && Number.isInteger(r["seed"]) && fin(r["seed"], 0, 2 ** 31);
}

const SOURCE_DOC = 'src is {"kind": "objects", "ids": [items, sheets or groups]} or {"kind": "asset", "hash": a library picture}';
/**
 * A texture from what a caller gave of it, the rest at its usual values (an AI agent's `paint.set`), or what is wrong with it, by name.
 * `mains`: the main colours of a source's motifs (`withLook`). `sources` turns the ids asked for into items of the canvas (a group into all of its own); `avg` is the average colour of a source.
 */
export function textureFrom(v: Readonly<Record<string, unknown>>, sources: (ids: readonly string[]) => readonly string[] | string, avg: (src: TextureSource) => string, mains: (src: TextureSource) => readonly string[] = () => []): TexturePaint | string {
  const KEYS = ["type", "src", "mode", "scale", "rotation", "offset", "tile", "spacing", "align", "avg", "background", "whole", "fixed", "filler", "across", "vary", "look", "links"];
  const odd = Object.keys(v).find((k) => !KEYS.includes(k));
  if (odd) return `An objects fill has no "${odd}": ${KEYS.slice(1).join(", ")}.`;
  const s = v["src"] as Record<string, unknown> | undefined;
  // (each id is one motif, whatever groups it is in: its items one after the other, and how many they are)
  const asked = (list: readonly string[]): { ids: string[]; motifs: number[] } | string => {
    const had = new Set<string>(), motifs: number[] = [];
    for (const id of list) {
      const items = sources([id]);
      if (typeof items === "string") return items;
      const own = items.filter((i) => !had.has(i));
      for (const i of own) had.add(i);
      if (own.length) motifs.push(own.length);
    }
    return { ids: [...had], motifs };
  };
  let src: TextureSource;
  if (s?.["kind"] === "objects" && Array.isArray(s["ids"]) && s["ids"].length && s["ids"].every((x) => typeof x === "string")) {
    const all = sources(s["ids"] as string[]), of = typeof all === "string" ? all : asked(s["ids"] as string[]); // (first together: every one that is gone is named at once)
    if (typeof of === "string") return of;
    const { ids } = of;
    if (ids.length > MAX_SOURCE_OBJECTS) return `An objects fill is made of at most ${MAX_SOURCE_OBJECTS.toLocaleString()} items; these are ${ids.length.toLocaleString()}.`;
    if (s["parts"] !== undefined && typeof s["parts"] !== "boolean") return '"src.parts" is true (each shape in the groups and sheets on its own) or false.';
    src = { kind: "objects", ids, ...(s["parts"] === true ? { parts: true as const } : { motifs: of.motifs }) };
  } else if (s?.["kind"] === "asset" && typeof s["hash"] === "string" && HASH.test(s["hash"])) src = { kind: "asset", hash: s["hash"] };
  else return `${SOURCE_DOC}.`;
  const bad = (name: string, what: string): string => `"${name}" is ${what}.`;
  const given = (o: Readonly<Record<string, unknown>>): Record<string, unknown> => Object.fromEntries(Object.entries(o).filter(([, x]) => x !== undefined && x !== null));
  const look = v["look"];
  if (look !== undefined && look !== null && !LOOKS.some((l) => l.id === look)) return bad("look", `one of ${LOOKS.map((l) => l.id).join(", ")}`);
  const start = typeof look === "string" ? withLook({ ...newTexture(src), ...(Array.isArray((v["vary"] as TextureVary | undefined)?.colours) ? { vary: { ...noVary(), colours: ((v["vary"] as TextureVary).colours ?? []).filter((c) => typeof c === "string" && AVG.test(c)) } } : {}) }, look, mains(src)) : newTexture(src);
  const { look: _look, ...own } = given(v);
  const t = { ...start, ...own, src } as unknown as Record<string, unknown>;
  if (!TEXTURE_MODES.includes(t["mode"] as TextureMode) || (src.kind === "objects" && t["mode"] !== "tile" && t["mode"] !== "fit")) return bad("mode", src.kind === "objects" ? "tile, or fit (once, all of them) for objects" : `one of ${TEXTURE_MODES.join(", ")}`);
  if (!TILE_TYPES.includes(t["tile"] as TileType)) return bad("tile", "rect (a grid), hex-h (brick rows, each half a tile on), hex-v (brick columns: a half-drop), mirror, pinwheel, scatter (no grid to be seen), stripes (a row of each motif), rings, kaleidoscope or edge (along the shape's edge, or along the line of an outline)");
  if (!TILE_ALIGNS.includes(t["align"] as TileAlign)) return bad("align", `one of ${TILE_ALIGNS.join(", ")}`);
  if (!fin(t["scale"], MIN_SCALE, MAX_SCALE)) return bad("scale", `${MIN_SCALE} to ${MAX_SCALE}`);
  if (!fin(t["rotation"], -360, 360)) return bad("rotation", "-360 to 360 degrees");
  if (!pair(t["offset"], -1000, 1000)) return bad("offset", "[across, down], shares of the shape");
  if (!pair(t["spacing"], MIN_SPACING, MAX_SPACING)) return bad("spacing", `[across, down], shares of the tile, ${MIN_SPACING} to ${MAX_SPACING}`);
  if (t["background"] !== undefined && !(typeof t["background"] === "string" && AVG.test(t["background"]))) return bad("background", "a colour (#rrggbb) or null for none");
  for (const k of ["whole", "fixed"]) {
    if (t[k] === false) delete t[k];
    else if (t[k] !== undefined && t[k] !== true) return bad(k, "true or false");
  }
  if (t["filler"] !== undefined) {
    const f = t["filler"] as Record<string, unknown>;
    if (typeof f !== "object" || !idsOk(f["ids"])) return bad("filler", 'small motifs for the gaps: {"ids": [items, sheets or groups], "size": 0.05 to 1 of a tile, "place": gaps or between}');
    const of = asked(f["ids"]);
    if (typeof of === "string") return of;
    if (f["size"] !== undefined && !fin(f["size"], MIN_FILLER, 1)) return bad("filler.size", `${MIN_FILLER} to 1, a share of a tile`);
    if (f["place"] !== undefined && f["place"] !== "gaps" && f["place"] !== "between") return bad("filler.place", "gaps (the widest, the default) or between (halfway between neighbours)");
    if (f["parts"] !== undefined && typeof f["parts"] !== "boolean") return bad("filler.parts", "true (each shape in its groups and sheets on its own) or false");
    t["filler"] = { ids: of.ids, ...(f["parts"] === true ? { parts: true } : { motifs: of.motifs }), size: f["size"] ?? 0.3, ...(f["place"] === "between" ? { place: "between" } : {}) };
  }
  if (t["across"] !== undefined) {
    const a = { angle: 0, size: 0, skip: 0, fade: 0, ...(typeof t["across"] === "object" ? (t["across"] as object) : { bad: 1 }) };
    if (Object.keys(a).length > 4 || !isAcrossValid(a)) return bad("across", '{"angle": towards which side (degrees; 0 the right, 90 down), "size": smaller there by 0 to 1, "skip": this share left out there, "fade": paler there by 0 to 1}');
    if (a.size || a.skip || a.fade) t["across"] = a;
    else delete t["across"];
  }
  // (three motifs or more: never the same side by side, unless an order is asked for)
  if (src.kind === "objects" && typeof look !== "string" && (s!["ids"] as string[]).length >= 3 && (t["vary"] as Record<string, unknown> | undefined)?.["order"] === undefined && (t["vary"] === undefined || typeof t["vary"] === "object")) t["vary"] = { order: "apart", ...(t["vary"] as object) };
  if (t["vary"] !== undefined) {
    if (typeof t["vary"] !== "object") return bad("vary", "a set of named values");
    const base = { ...noVary(), each: src.kind === "objects", ...(start.vary ?? {}) }, r: Record<string, unknown> = { ...base, ...given(t["vary"] as Record<string, unknown>) };
    const MORE = ["gap", "colours", "weights", "sizes", "repeat", "cells"];
    const extra = Object.keys(r).find((k) => !(k in base) && !MORE.includes(k));
    if (extra) return `"vary" has no "${extra}": ${[...new Set([...Object.keys(base), ...MORE])].join(", ")}.`;
    if (r["colours"] !== undefined && !(Array.isArray(r["colours"]) && r["colours"].length >= 1 && r["colours"].length <= MAX_COLOURS && r["colours"].every((c) => typeof c === "string" && AVG.test(c)))) return bad("vary.colours", `1 to ${MAX_COLOURS} colours (#rrggbb)`);
    if (r["sizes"] === "same") delete r["sizes"];
    else if (r["sizes"] !== undefined && r["sizes"] !== "drawn") return bad("vary.sizes", "same (each motif as big as a tile) or drawn (as big beside each other as they are on the canvas)");
    if (r["repeat"] !== undefined && !(Number.isInteger(r["repeat"]) && fin(r["repeat"], 1, MAX_REPEAT))) return bad("vary.repeat", `a whole number of cells, 1 to ${MAX_REPEAT}`);
    if (r["cells"] !== undefined) {
      if (src.kind !== "objects" || !isCellsValid(r["cells"])) return bad("vary.cells", `rows of ids, all as long: [["id", "id"], ["id", null]], null an empty cell; their rows and columns come round together within ${MAX_REPEAT} cells`);
      if (!CELL_TILES.includes(t["tile"] as TileType)) return bad("vary.cells", `for a tile of ${CELL_TILES.join(", ")}`);
      const named = new Map<string, string>();
      for (const id of new Set(r["cells"].flat())) {
        if (id === null) continue;
        const items = sources([id]);
        if (typeof items === "string") return items;
        const own = items.find((i) => src.ids.includes(i));
        if (!own) return `"${id}" of vary.cells is not among src's ids: name every motif there too.`;
        named.set(id, own);
      }
      r["cells"] = r["cells"].map((row) => row.map((id) => (id === null ? null : named.get(id)!)));
      r["each"] = true;
    }
    if (r["weights"] !== undefined) {
      if (!isWeightsValid(r["weights"])) return bad("vary.weights", `how often each motif comes: {"its id": 0 (left out) to ${MAX_WEIGHT}, …}, whole numbers; what is not in it is 1`);
      const own: Record<string, number> = {}, each = src.kind === "objects" && src.parts;
      for (const [id, w] of Object.entries(r["weights"] as Record<string, number>)) {
        const items = sources([id]);
        if (typeof items === "string") return items;
        for (const i of each ? items : items.slice(0, 1)) own[i] = w; // (a motif is found by any of its items)
      }
      r["weights"] = own;
    }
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
  return { type: "texture", src, mode: src.kind === "asset" ? "fill" : "tile", scale: 1, rotation: 0, offset: [0, 0], tile: "rect", spacing: [0, 0], align: "center", avg, ...(src.kind === "objects" && src.parts ? { vary: noVary() } : {}) };
}

/** The same texture with another source (objects become `tile`, a picture keeps its mode). */
export const withSource = (t: TexturePaint, src: TextureSource, avg: string): TexturePaint => ({ ...t, src, avg, mode: src.kind === "objects" ? "tile" : t.mode, ...(src.kind === "objects" && src.parts ? { vary: { ...(t.vary ?? noVary()), each: true } } : {}) });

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
  /** Laid round a middle: where that is in cell space, and how far out the shape reaches from it. */
  readonly mid?: readonly [number, number];
  readonly reach?: number;
  /** Along an edge: where each copy goes, and between them the fillers (edge-places.ts). */
  readonly places?: readonly Place[];
  /** It changes across the shape: the middle of the box in cell space, the way it changes, and how far the box reaches that way from its middle. */
  readonly across?: { readonly x: number; readonly y: number; readonly ux: number; readonly uy: number; readonly half: number };
}
/** The most cells of a pattern that changes across its shape (more, too small to see them change: it is the same all over). */
const MAX_ACROSS = 20_000;

/** The layout of `t` for a source of `aspect` (width ÷ height) in a box of `box`. `line`: it paints a line this wide, and its tiles along the line are as high as that. */
export function layoutOf(t: TexturePaint, box: Box, aspect: number, line?: number): Layout {
  const l = gridLayout(t, box, aspect, line);
  if (!t.across || t.mode !== "tile" || !(l.cw > 0 && l.ch > 0)) return l;
  const round = Math.hypot(box.w, box.h) / 2;
  if (!l.mid && (4 * round * round) / (l.cw * l.ch) > MAX_ACROSS) return l;
  // (its box is drawn whole, once; the way it changes is the shape's, whichever way the pattern is turned)
  const way = (t.across.angle * Math.PI) / 180, on = way - (t.tile === "edge" ? 0 : (t.rotation * Math.PI) / 180), x = -l.ox, y = -l.oy;
  return { ...l, repeat: false, mid: l.mid ?? [x, y], reach: l.reach ?? round, across: { x, y, ux: Math.cos(on), uy: Math.sin(on), half: (Math.abs(Math.cos(way)) * box.w + Math.abs(Math.sin(way)) * box.h) / 2 } };
}
function gridLayout(t: TexturePaint, box: Box, aspect: number, line?: number): Layout {
  const a = aspect > 0 && Number.isFinite(aspect) ? aspect : 1;
  const longer = Math.max(box.w, box.h);
  let tw: number, th: number;
  if (t.mode === "tile") {
    // the tile's longer side is a share of the box's longer side
    const side = TILE_SHARE * longer * t.scale;
    [tw, th] = line !== undefined && t.tile === "edge" ? [line * t.scale * a, line * t.scale] : a >= 1 ? [side, side / a] : [side * a, side];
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
  if (isRadial(t.tile)) return { tw, th, cw: cellW, ch: cellH, ox: x0, oy: y0, repeat: false, tiles: [[0, 0]], mid: [box.w / 2, box.h / 2], reach: Math.hypot(box.w, box.h) / 2 + Math.hypot(ox, oy) };
  if (t.tile === "edge") return { tw, th, cw: cellW, ch: cellH, ox: -box.w / 2, oy: -box.h / 2, repeat: false, tiles: [[0, 0]], mid: [box.w / 2, box.h / 2], reach: Math.max(box.w, box.h) / 2 + (line ?? 0) + Math.abs(oy) };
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
