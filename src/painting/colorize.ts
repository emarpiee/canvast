/**
 * The colorize mask as the original does it: key strokes of colour laid roughly inside line art, and the colours flowing from them over
 * a height map made from the line art (lines high, the rest low; blurred to close gaps, edges found in solid areas), the lowest first,
 * like water filling basins (a watershed), each pixel taking the colour that reaches it first; then key strokes that leaked over a line
 * are taken back (clean up).
 */
import { logKernel } from "./magnetic";

/** What a colorize mask keeps: its key strokes' colours (in order, one of them perhaps transparent) and its options. */
export interface ColorizeMeta {
  strokes: Array<{ colour: string; transparent: boolean }>;
  /** Edit key strokes: they show, and the layer shows prefiltered. */
  edit: boolean;
  /** Show output: the colouring shows. */
  showColoring: boolean;
  edgeDetection: boolean;
  /** Edge detection, px (the thinnest lines' width). */
  edgeSize: number;
  /** Gap close hint, as a radius: px. */
  fuzzyRadius: number;
  /** Clean up, 0 to 1. */
  cleanUp: number;
  /** Limit to layer bounds. */
  limit: boolean;
  /** How the colouring goes with the line art: behind it (line art with clear parts) or multiplied (line art on white). */
  op: "behind" | "multiply" | "normal";
}
export const COLORIZE_DEFAULTS: ColorizeMeta = { strokes: [], edit: true, showColoring: true, edgeDetection: false, edgeSize: 4, fuzzyRadius: 15, cleanUp: 0.7, limit: false, op: "behind" };

const HEX = /^#[0-9a-f]{6}$/i;
export function cleanColorize(o: Partial<Record<keyof ColorizeMeta, unknown>> | undefined): ColorizeMeta {
  const v = o ?? {}, d = COLORIZE_DEFAULTS;
  const n = (x: unknown, lo: number, hi: number, def: number): number => (typeof x === "number" && Number.isFinite(x) ? Math.max(lo, Math.min(hi, x)) : def);
  const strokes = Array.isArray(v.strokes) ? (v.strokes as unknown[]).filter((s): s is { colour: string; transparent?: unknown } => !!s && typeof s === "object" && typeof (s as { colour?: unknown }).colour === "string" && HEX.test((s as { colour: string }).colour)).slice(0, 64) : [];
  let seen = false;
  return {
    strokes: strokes.map((s) => {
      const t = s.transparent === true && !seen;
      if (t) seen = true;
      return { colour: s.colour.toLowerCase(), transparent: t };
    }),
    edit: v.edit !== false,
    showColoring: v.showColoring !== false,
    edgeDetection: v.edgeDetection === true,
    edgeSize: Math.round(n(v.edgeSize, 0, 100, d.edgeSize)),
    fuzzyRadius: n(v.fuzzyRadius, 0, 500, d.fuzzyRadius),
    cleanUp: n(v.cleanUp, 0, 1, d.cleanUp),
    limit: v.limit === true,
    op: v.op === "multiply" || v.op === "normal" ? v.op : "behind",
  };
}

/** For each pixel with paint in the key strokes' picture, which key stroke's colour it is nearest to (−1: none). */
export function keyIndex(d: Uint8ClampedArray, colours: readonly string[]): Int16Array {
  const rgb = colours.map((h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)] as const), out = new Int16Array(d.length / 4).fill(-1);
  if (!rgb.length) return out;
  for (let i = 0; i < out.length; i++) {
    if (!d[i * 4 + 3]) continue;
    let best = 0, bd = Infinity;
    for (let k = 0; k < rgb.length; k++) {
      const c = rgb[k]!, e = (d[i * 4]! - c[0]) ** 2 + (d[i * 4 + 1]! - c[1]) ** 2 + (d[i * 4 + 2]! - c[2]) ** 2;
      if (e < bd) (bd = e), (best = k);
    }
    out[i] = best;
  }
  return out;
}

/** What a colorize mask's colouring depends on besides pixels. */
export const colorizeSig = (c: ColorizeMeta): string => JSON.stringify([c.strokes, c.edgeDetection, c.edgeSize, c.fuzzyRadius, c.cleanUp, c.limit]);

export interface Rect {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

// ---- the prefilter: the line art's alpha, edges found, gaps blurred closed, then normalised and turned round (lines 0, the rest 255)

/** A one-channel picture convolved with a square kernel, its edges repeated, kept to 0..255. */
function convolve(src: Uint8Array, w: number, r: Rect, size: number, k: Float64Array, factor: number): Uint8Array {
  const out = src.slice(), c = size >> 1;
  for (let y = r.y0; y < r.y1; y++)
    for (let x = r.x0; x < r.x1; x++) {
      let acc = 0;
      for (let j = 0; j < size; j++) {
        const yy = Math.max(r.y0, Math.min(r.y1 - 1, y + j - c));
        for (let i = 0; i < size; i++) acc += k[j * size + i]! * src[yy * w + Math.max(r.x0, Math.min(r.x1 - 1, x + i - c))]!;
      }
      const v = Math.round(acc / factor);
      out[y * w + x] = v < 0 ? 0 : v > 255 ? 255 : v;
    }
  return out;
}

/** A Gaussian blur of a radius (its sigma 0.3 × radius + 0.3, as the original's), across then down, edges repeated. */
export function gaussian(src: Uint8Array, w: number, r: Rect, radius: number): Uint8Array {
  if (radius <= 0) return src.slice();
  const sigma = 0.3 * radius + 0.3, size = 6 * Math.ceil(sigma) + 1, c = size >> 1, k = new Float64Array(size);
  let sum = 0;
  for (let i = 0; i < size; i++) sum += k[i] = Math.exp(-((c - i) ** 2) / (2 * sigma * sigma));
  for (let i = 0; i < size; i++) k[i]! /= sum;
  const rw = r.x1 - r.x0, tmp = new Float64Array(rw * (r.y1 - r.y0)), out = src.slice();
  for (let y = r.y0; y < r.y1; y++)
    for (let x = r.x0; x < r.x1; x++) {
      let acc = 0;
      for (let i = 0; i < size; i++) acc += k[i]! * src[y * w + Math.max(r.x0, Math.min(r.x1 - 1, x + i - c))]!;
      tmp[(y - r.y0) * rw + (x - r.x0)] = acc;
    }
  for (let y = r.y0; y < r.y1; y++)
    for (let x = r.x0; x < r.x1; x++) {
      let acc = 0;
      for (let i = 0; i < size; i++) acc += k[i]! * tmp[(Math.max(r.y0, Math.min(r.y1 - 1, y + i - c)) - r.y0) * rw + (x - r.x0)]!;
      out[y * w + x] = Math.max(0, Math.min(255, Math.round(acc)));
    }
  return out;
}

const range = (a: Uint8Array, w: number, r: Rect): [number, number] => {
  let lo = 255, hi = 0;
  for (let y = r.y0; y < r.y1; y++)
    for (let x = r.x0; x < r.x1; x++) {
      const v = a[y * w + x]!;
      if (v < lo) lo = v;
      if (v > hi) hi = v;
    }
  return [lo, hi];
};

/**
 * The prefiltered source from the line art's alpha (1 byte a pixel, `w` wide), inside `r`: 0 on the lines, 255 far from them, as the
 * original's (its edge detection, its gap close blur laid under the lines themselves, then stretched to 0..255 and turned round, squared).
 */
export function prefilter(alpha: Uint8Array, w: number, r: Rect, o: Pick<ColorizeMeta, "edgeDetection" | "edgeSize" | "fuzzyRadius">): Uint8Array {
  let a: Uint8Array = alpha.slice();
  if (o.edgeDetection && o.edgeSize > 0) {
    const { size, k } = logKernel(0.5 * o.edgeSize, -1, true);
    a = convolve(a, w, r, size, k, 1);
    const [lo, hi] = range(a, w, r), s = hi > lo ? 255 / (hi - lo) : 0;
    for (let y = r.y0; y < r.y1; y++) for (let x = r.x0; x < r.x1; x++) a[y * w + x] = Math.trunc((a[y * w + x]! - lo) * s) & 255;
    a = gaussian(a, w, r, o.edgeSize);
  }
  if (o.fuzzyRadius > 0) {
    const saved = a;
    a = gaussian(a, w, r, o.fuzzyRadius);
    // (the lines themselves laid back over their blur)
    for (let y = r.y0; y < r.y1; y++)
      for (let x = r.x0; x < r.x1; x++) {
        const i = y * w + x, s = saved[i]!;
        a[i] = Math.round(s + (a[i]! * (255 - s)) / 255);
      }
  }
  const [lo, hi] = range(a, w, r), s = hi > lo ? 255 / (hi - lo) : 0;
  for (let y = r.y0; y < r.y1; y++)
    for (let x = r.x0; x < r.x1; x++) {
      const i = y * w + x, n = 255 - (Math.trunc((a[i]! - lo) * s) & 255);
      a[i] = Math.trunc((n * n) / 255);
    }
  return a;
}

// ---- the watershed

interface LevelData {
  positive: number;
  negative: number;
  foreign: number;
  ally: number;
  filled: number;
  narrow: boolean;
  /** For each group it meets on the same level: the points of the meeting, each with how many times it was met. */
  conflicts: Map<number, Map<number, number>>;
}
interface Group {
  colour: number;
  levels: Map<number, LevelData>;
}
const levelOf = (g: Group, level: number): LevelData => {
  let l = g.levels.get(level);
  if (!l) g.levels.set(level, (l = { positive: 0, negative: 0, foreign: 0, ally: 0, filled: 0, narrow: false, conflicts: new Map() }));
  return l;
};
const total = (l: LevelData): number => l.positive + l.negative + l.foreign + l.ally;

const FROM_NOWHERE = 0, FROM_RIGHT = 1, FROM_LEFT = 2, FROM_TOP = 3, FROM_BOTTOM = 4;
/** For each side a pixel was reached from: its four neighbours, which side each is reached from, and which only count its edges. */
const OFFSETS: ReadonlyArray<ReadonlyArray<readonly [number, boolean, number, number]>> = [
  [[FROM_RIGHT, false, -1, 0], [FROM_LEFT, false, 1, 0], [FROM_BOTTOM, false, 0, -1], [FROM_TOP, false, 0, 1]],
  [[FROM_RIGHT, false, -1, 0], [FROM_LEFT, true, 1, 0], [FROM_BOTTOM, false, 0, -1], [FROM_TOP, false, 0, 1]],
  [[FROM_RIGHT, true, -1, 0], [FROM_LEFT, false, 1, 0], [FROM_BOTTOM, false, 0, -1], [FROM_TOP, false, 0, 1]],
  [[FROM_RIGHT, false, -1, 0], [FROM_LEFT, false, 1, 0], [FROM_BOTTOM, true, 0, -1], [FROM_TOP, false, 0, 1]],
  [[FROM_RIGHT, false, -1, 0], [FROM_LEFT, false, 1, 0], [FROM_BOTTOM, false, 0, -1], [FROM_TOP, true, 0, 1]],
];

/** The points still to visit, the lowest level first, then the nearest. */
class Queue {
  private key = new Float64Array(1024);
  private pt = new Int32Array(1024 * 5);
  private n = 0;
  get size(): number {
    return this.n;
  }
  push(x: number, y: number, group: number, level: number, distance: number, from: number): void {
    if (this.n === this.key.length) {
      const k = new Float64Array(this.n * 2), p = new Int32Array(this.n * 10);
      k.set(this.key);
      p.set(this.pt);
      this.key = k;
      this.pt = p;
    }
    let i = this.n++;
    const key = level * 4294967296 + distance;
    while (i > 0) {
      const up = (i - 1) >> 1;
      if (this.key[up]! <= key) break;
      this.key[i] = this.key[up]!;
      this.pt.copyWithin(i * 5, up * 5, up * 5 + 5);
      i = up;
    }
    this.key[i] = key;
    this.pt.set([x, y, group, level, distance * 8 + from], i * 5);
  }
  /** The first point: x, y, group, level, distance, the side it was reached from. */
  pop(out: Int32Array): void {
    out[0] = this.pt[0]!;
    out[1] = this.pt[1]!;
    out[2] = this.pt[2]!;
    out[3] = this.pt[3]!;
    out[4] = this.pt[4]! >> 3;
    out[5] = this.pt[4]! & 7;
    const last = --this.n, key = this.key[last]!;
    if (!last) return;
    let i = 0;
    for (;;) {
      const l = 2 * i + 1, r = l + 1;
      let m = -1, mk = key;
      if (l < last && this.key[l]! < mk) (m = l), (mk = this.key[l]!);
      if (r < last && this.key[r]! < mk) m = r;
      if (m < 0) break;
      this.key[i] = this.key[m]!;
      this.pt.copyWithin(i * 5, m * 5, m * 5 + 5);
      i = m;
    }
    this.key[i] = key;
    this.pt.copyWithin(i * 5, last * 5, last * 5 + 5);
  }
}

/**
 * The colour index each pixel in `r` gets (−1: none), from the height map (1 byte a pixel, `w` wide; high on the lines) and the key
 * strokes (each 1 byte a pixel, in order: a later one wins where they overlap), cleaned up by `cleanUp` (0 to 1).
 */
/** The fill done at once (see `watershedSteps`). */
export function watershed(height: Uint8Array, w: number, h: number, r: Rect, strokes: readonly Uint8Array[], cleanUp: number): Int16Array {
  const g = watershedSteps(height, w, h, r, strokes, cleanUp);
  for (;;) {
    const n = g.next();
    if (n.done) return n.value;
  }
}

/** The fill in slices, as the original's update runs beside the work: it yields how far it is (0 to 1) every few thousand pixels. */
export function* watershedSteps(height: Uint8Array, w: number, h: number, r: Rect, strokes: readonly Uint8Array[], cleanUp: number): Generator<number, Int16Array> {
  const groups: Group[] = [{ colour: -1, levels: new Map() }];
  const map = new Int32Array(w * h);
  const inside = (x: number, y: number): boolean => x >= r.x0 && x < r.x1 && y >= r.y0 && y < r.y1;
  // (later strokes win where they overlap)
  const own = strokes.map((s) => s.slice());
  for (let k = own.length - 1; k > 0; k--) for (let j = 0; j < k; j++) for (let i = 0; i < w * h; i++) if (own[k]![i] && own[j]![i]) own[j]![i] = 0;
  // each stroke split into groups: its pixels of one height that touch (4 ways)
  for (let ci = 0; ci < own.length; ci++) {
    const s = own[ci]!;
    for (let i = 0; i < w * h; i++) if (s[i]) s[i] = Math.max(1, height[i]!);
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const i0 = y * w + x;
        if (!s[i0] || !inside(x, y)) continue;
        const ref = s[i0]!, gid = groups.length, stack = [i0];
        groups.push({ colour: ci, levels: new Map() });
        s[i0] = 0;
        map[i0] = gid;
        while (stack.length) {
          const i = stack.pop()!, py = (i / w) | 0, px = i - py * w;
          for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1]] as const) {
            const nx = px + dx, ny = py + dy;
            if (!inside(nx, ny)) continue;
            const j = ny * w + nx;
            if (s[j] !== ref) continue;
            s[j] = 0;
            map[j] = gid;
            stack.push(j);
          }
        }
      }
  }
  const queue = new Queue();
  for (let y = r.y0; y < r.y1; y++)
    for (let x = r.x0; x < r.x1; x++) {
      const i = y * w + x;
      if (map[i]! > 0) {
        queue.push(x, y, map[i]!, height[i]!, 0, FROM_NOWHERE);
        // (cleared, so the foreign edges are counted right)
        map[i] = 0;
      }
    }
  let background = 0, backgroundColour = -1, recolor = false;
  const conflictAdd = (l: LevelData, g: number, pt: number, by: number): void => {
    let m = l.conflicts.get(g);
    if (!m) l.conflicts.set(g, (m = new Map()));
    const v = (m.get(pt) ?? 0) + by;
    if (v > 0) m.set(pt, v);
    else m.delete(pt);
  };
  const addForeignAlly = (cg: number, pg: number, cur: Group, prev: Group, cl: LevelData, pl: LevelData, cpt: number, ppt: number, same: boolean, by: number): void => {
    if (cur.colour !== prev.colour || !same) {
      pl.foreign += by;
      cl.foreign += by;
      if (same) {
        conflictAdd(cl, pg, cpt, by);
        conflictAdd(pl, cg, ppt, by);
      }
    } else {
      pl.ally += by;
      cl.ally += by;
    }
  };
  const levelEdge = (cl: LevelData, pl: LevelData, clev: number, plev: number, by: number): void => {
    if (clev > plev) {
      cl.negative += by;
      pl.positive += by;
    } else {
      cl.positive += by;
      pl.negative += by;
    }
  };
  const visit = (cx: number, cy: number, px: number, py: number, from: number, pDist: number, pLevel: number, pg: number, prev: Group, pl: LevelData, ppg: number, pprev: Group, statsOnly: boolean): void => {
    if (!inside(cx, cy)) {
      pl.positive++;
      if (ppg > 0) levelOf(pprev, pLevel).positive--;
      return;
    }
    const ci = cy * w + cx, cg = map[ci]!, nLevel = height[ci]!, cur = groups[cg]!, cl = levelOf(cur, nLevel);
    const needsTask = !cg || (recolor && ((nLevel === pLevel && cg === background) || (nLevel >= pLevel && cur.colour === backgroundColour && cl.narrow)));
    if (needsTask && !statsOnly) queue.push(cx, cy, pg, nLevel, nLevel === pLevel ? pDist + 1 : 0, from);
    if (!cg) return;
    const same = pLevel === nLevel, cpt = ci, ppt = py * w + px;
    if ((!ppg || ppg === cg) && pg !== cg) addForeignAlly(cg, pg, cur, prev, cl, pl, cpt, ppt, same, 1);
    else if (ppg && ppg !== cg && pg === cg) addForeignAlly(cg, ppg, cur, pprev, cl, levelOf(pprev, pLevel), cpt, ppt, same, -1);
    else if (ppg && ppg !== cg && pg !== cg) {
      const pp = groups[ppg]!;
      addForeignAlly(cg, ppg, cur, pp, cl, levelOf(pp, pLevel), cpt, ppt, same, -1);
      addForeignAlly(cg, pg, cur, prev, cl, pl, cpt, ppt, same, 1);
    }
    if (!same) {
      if (pg === cg) levelEdge(cl, pl, nLevel, pLevel, 1);
      if (ppg === cg) levelEdge(cl, levelOf(cur, pLevel), nLevel, pLevel, -1);
    }
  };
  const t = new Int32Array(6);
  const area = Math.max(1, (r.x1 - r.x0) * (r.y1 - r.y0));
  let done = 0;
  // (the first fill is most of the work: 0 to 0.9; the clean up the rest)
  function* process(bg: number, at: number, span: number): Generator<number, void> {
    background = bg;
    backgroundColour = groups[bg]!.colour;
    recolor = bg > 1;
    if (recolor)
      for (const g of groups) for (const l of g.levels.values()) l.narrow = l.filled / total(l) < 2;
    while (queue.size) {
      queue.pop(t);
      const [x, y, group, level, dist, from] = t as unknown as [number, number, number, number, number, number];
      const i = y * w + x, pg = map[i]!, prev = groups[pg]!;
      if (!(pg === background || (recolor && prev.colour === backgroundColour))) continue;
      const cur = groups[group]!, cl = levelOf(cur, level);
      cl.filled++;
      if (pg > 0) levelOf(prev, level).filled--;
      for (const [nf, statsOnly, dx, dy] of OFFSETS[from]!) visit(x + dx, y + dy, x, y, nf, dist, level, group, cur, cl, pg, prev, statsOnly);
      map[i] = group;
      if (++done % 20000 === 0) yield at + span * Math.min(1, done / area);
    }
    background = 0;
    backgroundColour = -1;
    recolor = false;
  }
  yield* process(0, 0, 0.9);
  if (cleanUp > 0) {
    // (from the smallest edge up: a group's level mostly bordered by other colours, and smaller than those it meets, is given to them)
    const threshold = 0.05 + 0.45 * (1 - Math.max(0, Math.min(1, cleanUp)));
    const pairs: Array<[number, number, number]> = [];
    groups.forEach((g, gi) => {
      for (const [lev, l] of g.levels) if ([...l.conflicts.values()].some((m) => m.size)) pairs.push([total(l), gi, lev]);
    });
    // (one pair for each edge size, the last found kept, as a map by that size would)
    const bySize = new Map<number, [number, number]>();
    for (const [s, gi, lev] of pairs) bySize.set(s, [gi, lev]);
    for (const s of [...bySize.keys()].sort((a, b) => a - b)) {
      const [gi, lev] = bySize.get(s)!, l = levelOf(groups[gi]!, lev);
      const others = [...l.conflicts.keys()].map((g) => total(levelOf(groups[g]!, lev)));
      if (!others.length) break;
      const min = Math.min(...others) / s, mean = others.reduce((a, b) => a + b, 0) / others.length / s;
      if (!(l.foreign / s > threshold)) continue;
      if (min > 1 && mean > 1.2) {
        let any = false;
        for (const [g, pts] of [...l.conflicts].sort((x, y) => x[0] - y[0]))
          for (const pt of [...pts.keys()].sort((a, b) => a - b)) {
            queue.push(pt % w, (pt / w) | 0, g, lev, 0, FROM_NOWHERE);
            any = true;
          }
        if (any) {
          done = 0;
          yield* process(gi, 0.9, 0.1);
        }
      }
    }
  }
  const out = new Int16Array(w * h).fill(-1);
  for (let y = r.y0; y < r.y1; y++) for (let x = r.x0; x < r.x1; x++) out[y * w + x] = groups[map[y * w + x]!]!.colour;
  return out;
}
