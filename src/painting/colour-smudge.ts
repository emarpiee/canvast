/**
 * Colour smudge, as the original's colour smudge engine paints it. Each dab takes the paint from where the last dab was (smearing) or
 * one colour sampled there (dulling), mixes it with the paint under the dab by the smudge length, adds the paint colour by the colour
 * rate, and lays the result inside the dab's shape. The layer is worked on as exact numbers for the whole stroke (premultiplied, 0 to
 * 1), so paint dragged a long way does not wash out to 8-bit rounding; each dab's pixels go back to the layer as it is painted.
 *
 * Two ways of mixing, as the original's: its newer one (Use new smudge algorithm), and its older one, kept for brushes made with it.
 */

const TILE = 64;
const near1 = (v: number): boolean => Math.abs(v - 1) < 1e-6;
const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);

/** A rectangle of whole pixels. */
export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Pixels as exact numbers while a stroke works on them: premultiplied RGBA, 0 to 1, read from 8-bit pixels when first touched. */
export class ExactPixels {
  private readonly tiles = new Map<number, Float32Array>();
  /** `fetch` gives the 8-bit pixels (not premultiplied) of a box inside the bounds. */
  constructor(
    readonly width: number,
    readonly height: number,
    private readonly fetch: (x: number, y: number, w: number, h: number) => ArrayLike<number>,
  ) {}
  private tile(tx: number, ty: number): Float32Array {
    const k = (ty + 32768) * 65536 + (tx + 32768);
    let t = this.tiles.get(k);
    if (t) return t;
    t = new Float32Array(TILE * TILE * 4);
    this.tiles.set(k, t);
    const x0 = Math.max(0, tx * TILE), y0 = Math.max(0, ty * TILE), x1 = Math.min(this.width, (tx + 1) * TILE), y1 = Math.min(this.height, (ty + 1) * TILE);
    if (x0 >= x1 || y0 >= y1) return t;
    const px = this.fetch(x0, y0, x1 - x0, y1 - y0), w = x1 - x0;
    for (let y = y0; y < y1; y++)
      for (let x = x0; x < x1; x++) {
        const s = ((y - y0) * w + (x - x0)) * 4, d = ((y - ty * TILE) * TILE + (x - tx * TILE)) * 4, a = px[s + 3]! / 255;
        t[d] = (px[s]! / 255) * a;
        t[d + 1] = (px[s + 1]! / 255) * a;
        t[d + 2] = (px[s + 2]! / 255) * a;
        t[d + 3] = a;
      }
    return t;
  }
  /** The pixels of a rectangle, a row after another (outside the picture: what the stroke left there, else nothing). */
  read(r: Rect, out = new Float32Array(r.w * r.h * 4)): Float32Array {
    this.rows(r, (t, ti, i, n) => out.set(t.subarray(ti, ti + n), i));
    return out;
  }
  /**
   * Every square over the rectangle made (as `read` makes them), and a reader of its pixels one at a time, with nothing copied: for
   * pixel (x, y) of the rectangle it sets `square` to the square holding it and returns where its four numbers start in it.
   */
  pixels(r: Rect): (x: number, y: number) => number {
    this.rows(r, () => {});
    const tx0 = Math.floor(r.x / TILE), ty0 = Math.floor(r.y / TILE), cols = Math.floor((r.x + r.w - 1) / TILE) - tx0 + 1;
    const grid: Float32Array[] = [];
    for (let ty = ty0; ty <= Math.floor((r.y + r.h - 1) / TILE); ty++) for (let tx = tx0; tx < tx0 + cols; tx++) grid.push(this.tile(tx, ty));
    return (x, y) => {
      const ax = r.x + x, ay = r.y + y, tx = Math.floor(ax / TILE), ty = Math.floor(ay / TILE);
      this.square = grid[(ty - ty0) * cols + tx - tx0]!;
      return ((ay - ty * TILE) * TILE + (ax - tx * TILE)) * 4;
    };
  }
  /** The square of the last pixel `pixels`' reader found. */
  square: Float32Array = new Float32Array(0);
  write(r: Rect, data: Float32Array): void {
    this.rows(r, (t, ti, i, n) => t.set(data.subarray(i, i + n), ti));
  }
  /** Each row of the rectangle inside each tile: the tile, where the row starts in it and in the rectangle's pixels, and its length (×4). */
  rows(r: Rect, f: (t: Float32Array, ti: number, i: number, n: number) => void): void {
    for (let ty = Math.floor(r.y / TILE); ty <= Math.floor((r.y + r.h - 1) / TILE); ty++)
      for (let tx = Math.floor(r.x / TILE); tx <= Math.floor((r.x + r.w - 1) / TILE); tx++) {
        const t = this.tile(tx, ty), bx = tx * TILE, by = ty * TILE;
        const ya = Math.max(r.y, by), yb = Math.min(r.y + r.h, by + TILE), xa = Math.max(r.x, bx), xb = Math.min(r.x + r.w, bx + TILE);
        if (xa >= xb) continue;
        for (let y = ya; y < yb; y++) f(t, ((y - by) * TILE + (xa - bx)) * 4, ((y - r.y) * r.w + (xa - r.x)) * 4, (xb - xa) * 4);
      }
  }
  /** A rectangle's pixels as 8-bit ones (not premultiplied), for the layer. */
  bytes(r: Rect): Uint8ClampedArray {
    // (straight from the squares, a row at a time: no copy of the rectangle's numbers first)
    const out = new Uint8ClampedArray(r.w * r.h * 4);
    this.rows(r, (f, ti, i, n) => {
      for (let k = 0; k < n; k += 4) {
        const a = f[ti + k + 3]!;
        if (a <= 0) continue;
        out[i + k] = Math.round((f[ti + k]! / a) * 255);
        out[i + k + 1] = Math.round((f[ti + k + 1]! / a) * 255);
        out[i + k + 2] = Math.round((f[ti + k + 2]! / a) * 255);
        out[i + k + 3] = Math.round(a * 255);
      }
    });
    return out;
  }
}

// ---- how two pixels mix (the original's composite modes, on premultiplied pixels)

/** One pixel `s` (at `si`) laid on `d` (at `di`) by `op` (0 to 1). */
export type Composite = (d: Float32Array, di: number, s: Float32Array, si: number, op: number) => void;

/** Copy: what is there becomes the new pixel by `op`. */
export const copyOp: Composite = (d, di, s, si, op) => {
  if (op <= 0) return;
  if (op >= 1) {
    d[di] = s[si]!;
    d[di + 1] = s[si + 1]!;
    d[di + 2] = s[si + 2]!;
    d[di + 3] = s[si + 3]!;
    return;
  }
  for (let k = 0; k < 4; k++) d[di + k] = d[di + k]! + (s[si + k]! - d[di + k]!) * op;
};
/** Over: the new pixel laid on top. */
export const overOp: Composite = (d, di, s, si, op) => {
  const sa = s[si + 3]! * op;
  if (sa <= 0) return;
  const k = 1 - sa;
  d[di] = s[si]! * op + d[di]! * k;
  d[di + 1] = s[si + 1]! * op + d[di + 1]! * k;
  d[di + 2] = s[si + 2]! * op + d[di + 2]! * k;
  d[di + 3] = sa + d[di + 3]! * k;
};
const eraseOp: Composite = (d, di, s, si, op) => {
  const k = 1 - s[si + 3]! * op;
  for (let j = 0; j < 4; j++) d[di + j] = d[di + j]! * k;
};

type Channel = (s: number, d: number) => number;
const soft: Channel = (s, d) => (s <= 0.5 ? d - (1 - 2 * s) * d * (1 - d) : d + (2 * s - 1) * ((d <= 0.25 ? ((16 * d - 12) * d + 4) * d : Math.sqrt(d)) - d));
const CHANNEL: Record<string, Channel> = {
  multiply: (s, d) => s * d,
  screen: (s, d) => s + d - s * d,
  overlay: (s, d) => (d <= 0.5 ? 2 * s * d : 1 - 2 * (1 - s) * (1 - d)),
  darken: Math.min,
  lighten: Math.max,
  "color-dodge": (s, d) => (d <= 0 ? 0 : s >= 1 ? 1 : Math.min(1, d / (1 - s))),
  "color-burn": (s, d) => (d >= 1 ? 1 : s <= 0 ? 0 : 1 - Math.min(1, (1 - d) / s)),
  "hard-light": (s, d) => (s <= 0.5 ? 2 * s * d : 1 - 2 * (1 - s) * (1 - d)),
  "soft-light": soft,
  difference: (s, d) => Math.abs(s - d),
  exclusion: (s, d) => s + d - 2 * s * d,
  add: (s, d) => Math.min(1, s + d),
};
const lum = (r: number, g: number, b: number): number => 0.3 * r + 0.59 * g + 0.11 * b;
function clipColour(c: number[]): number[] {
  const l = lum(c[0]!, c[1]!, c[2]!), n = Math.min(...c), x = Math.max(...c);
  return c.map((v) => (n < 0 ? l + ((v - l) * l) / (l - n) : v)).map((v) => (x > 1 ? l + ((v - l) * (1 - l)) / (x - l) : v));
}
const setLum = (c: number[], l: number): number[] => {
  const d = l - lum(c[0]!, c[1]!, c[2]!);
  return clipColour(c.map((v) => v + d));
};
const sat = (c: number[]): number => Math.max(...c) - Math.min(...c);
function setSat(c: number[], s: number): number[] {
  const mx = Math.max(...c), mn = Math.min(...c), out = [0, 0, 0];
  if (mx <= mn) return out;
  for (let i = 0; i < 3; i++) out[i] = c[i] === mx ? s : c[i] === mn ? 0 : ((c[i]! - mn) * s) / (mx - mn);
  return out;
}
const WHOLE: Record<string, (s: number[], d: number[]) => number[]> = {
  hue: (s, d) => setLum(setSat(s, sat(d)), lum(d[0]!, d[1]!, d[2]!)),
  saturation: (s, d) => setLum(setSat(d, sat(s)), lum(d[0]!, d[1]!, d[2]!)),
  color: (s, d) => setLum(s, lum(d[0]!, d[1]!, d[2]!)),
  luminosity: (s, d) => setLum(d, lum(s[0]!, s[1]!, s[2]!)),
};
/** The mode the paint colour is mixed in with (the brush's blending mode). */
export function compositeOf(mode: string): Composite {
  if (mode === "erase") return eraseOp;
  const ch = CHANNEL[mode], whole = WHOLE[mode];
  if (!ch && !whole) return overOp;
  return (d, di, s, si, op) => {
    const sa = s[si + 3]! * op, da = d[di + 3]!;
    if (sa <= 0) return;
    const na = sa + da - sa * da;
    if (da <= 0) {
      for (let k = 0; k < 3; k++) d[di + k] = (s[si + k]! / s[si + 3]!) * sa;
      d[di + 3] = sa;
      return;
    }
    const sc = [0, 1, 2].map((k) => s[si + k]! / s[si + 3]!), dc = [0, 1, 2].map((k) => d[di + k]! / da);
    const f = whole ? whole(sc, dc) : sc.map((v, k) => ch!(v, dc[k]!));
    for (let k = 0; k < 3; k++) d[di + k] = dc[k]! * da * (1 - sa) + sc[k]! * sa * (1 - da) + clamp01(f[k]!) * sa * da;
    d[di + 3] = na;
  };
}

// ---- sampling one colour (dulling)

/** The original's Halton sequence: spread-out points that fill a range evenly. */
export class Halton {
  private n = 0;
  private d = 1;
  constructor(private readonly base: number) {}
  next(maxRange: number): number {
    const x = this.d - this.n;
    if (x === 1) {
      this.n = 1;
      this.d *= this.base;
    } else {
      let y = Math.trunc(this.d / this.base);
      while (x <= y) y = Math.trunc(y / this.base);
      this.n = (this.base + 1) * y - x;
    }
    return Math.trunc((this.n * maxRange + Math.trunc(this.d / 2)) / this.d);
  }
}

/** The centre pixel of a rectangle, as the original rounds it. */
const centreOf = (r: Rect): Rect => ({ x: Math.trunc((2 * r.x + r.w - 1) / 2), y: Math.trunc((2 * r.y + r.h - 1) / 2), w: 1, h: 1 });
function unite(a: Rect, b: Rect): Rect {
  if (a.w <= 0 || a.h <= 0) return b;
  const x = Math.min(a.x, b.x), y = Math.min(a.y, b.y);
  return { x, y, w: Math.max(a.x + a.w, b.x + b.w) - x, h: Math.max(a.y + a.h, b.y + b.h) - y };
}
/** A rectangle grown (or shrunk) by `k` of its size on each side, in whole pixels. */
function blow(r: Rect, k: number): Rect {
  const w = Math.trunc(r.w * k), h = Math.trunc(r.h * k);
  return { x: r.x - w, y: r.y - h, w: r.w + 2 * w, h: r.h + 2 * h };
}

/**
 * One colour sampled from `src` in `r`, as the original samples it: spread-out pixels until the colour settles. Weighted: each pixel
 * counts as much as the dab's mask there (`mask`, `r`'s size), and the area grows when the mask hides them all; else all count the same
 * and `radius` may reach to 3 times the dab.
 */
export function sampleColour(src: ExactPixels, r: Rect, radius: number, mask: Float32Array | null, out: Float32Array): void {
  if (mask && radius > 1) radius = 1;
  const minimal = centreOf(r);
  for (;;) {
    const sr = radius > 0 ? unite(blow(r, 0.5 * (radius - 1)), minimal) : minimal;
    // (only the pixels sampled are read, from the squares a whole copy would have been made from)
    const at = src.pixels(sr), n = sr.w * sr.h;
    const hx = new Halton(2), hy = new Halton(3);
    let c0 = 0, c1 = 0, c2 = 0, ta = 0, norm = 0;
    const take = (): void => {
      const x = hx.next(sr.w - 1), y = hy.next(sr.h - 1);
      let w = 1;
      if (mask) {
        const mx = sr.x + x - r.x, my = sr.y + y - r.y;
        w = Math.round((mask[my * r.w + mx] ?? 0) * 255);
      }
      const i = at(x, y), px = src.square;
      c0 += px[i]! * w;
      c1 += px[i + 1]! * w;
      c2 += px[i + 2]! * w;
      ta += px[i + 3]! * w;
      norm += w;
    };
    const result = (): void => {
      if (ta > 0 && norm > 0) {
        out[0] = c0 / norm;
        out[1] = c1 / norm;
        out[2] = c2 / norm;
        out[3] = Math.min(1, ta / norm);
      } else out.fill(0);
    };
    const minSamples = Math.min(n, Math.max(64, Math.round(0.02 * n)));
    for (let i = 0; i < minSamples; i++) take();
    result();
    let last = Array.from(out), left = n - minSamples;
    while (left > 0) {
      const batch = Math.min(left, 16);
      for (let i = 0; i < batch; i++) take();
      result();
      if (differs(out, last) <= 2) break;
      last = Array.from(out);
      left -= batch;
    }
    if (!mask || norm >= 128 || radius >= 1) return;
    radius = Math.min(1, radius + 0.05);
  }
}
/** How far apart two colours are, in 8-bit steps (their channels, not premultiplied, and their alpha). */
function differs(a: ArrayLike<number>, b: ArrayLike<number>): number {
  const aa = a[3]!, ba = b[3]!;
  let m = Math.abs(aa - ba);
  for (let k = 0; k < 3; k++) m = Math.max(m, Math.abs((aa > 0 ? a[k]! / aa : 0) - (ba > 0 ? b[k]! / ba : 0)));
  return m * 255;
}

// ---- one dab

export interface SmudgeEngine {
  /** Dulling (one colour sampled where the last dab was) or smearing (the paint itself dragged). */
  dulling: boolean;
  /** Smear alpha: transparency is smudged too. */
  smearAlpha: boolean;
  /** The older way of mixing (the brush did not ask for the new smudge algorithm). */
  legacy: boolean;
  /** The brush's blending mode, which the paint colour is mixed in with. */
  colourOp: Composite;
}
export interface SmudgeDab {
  /** Where the dab is laid and where its paint is taken from (the last dab's place). */
  dst: Rect;
  src: Rect;
  /** The dab's shape, `dst`'s size, 0 to 1 (with the selection already in it). */
  mask: Float32Array;
  /** The paint colour, premultiplied. */
  colour: Float32Array;
  /** A colour picture tip's own colours (premultiplied, `dst`'s size), laid in by the colour rate in place of the paint colour. */
  stamp?: Float32Array;
  opacity: number;
  colourRate: number;
  smudgeRate: number;
  /** The smudge length's strength: the most it can reach. */
  maxSmudgeRate: number;
  radius: number;
}

/**
 * One dab of colour smudge: its paint mixed as the original mixes it, then laid in its shape on `layer` (and on `image` too in overlay
 * mode, where the paint is taken from the whole picture). `source` is where the paint is taken from. Returns nothing: the caller puts
 * `dst` back on the layer.
 */
/**
 * `op(d, i, s, each ? i : 0, rate)` for every pixel of `d` (`len` numbers): the copy and over modes in loops of their own (the same
 * arithmetic, without a call a pixel), any other mode pixel by pixel.
 */
function mixAll(op: Composite, d: Float32Array, s: Float32Array, each: boolean, rate: number, len: number): void {
  if (op === copyOp) {
    if (rate <= 0) return;
    if (rate >= 1) {
      if (each) d.set(s.subarray(0, len));
      else for (let i = 0; i < len; i += 4) (d[i] = s[0]!), (d[i + 1] = s[1]!), (d[i + 2] = s[2]!), (d[i + 3] = s[3]!);
      return;
    }
    for (let i = 0; i < len; i += 4) {
      const j = each ? i : 0;
      for (let k = 0; k < 4; k++) d[i + k] = d[i + k]! + (s[j + k]! - d[i + k]!) * rate;
    }
    return;
  }
  if (op === overOp) {
    for (let i = 0; i < len; i += 4) {
      const j = each ? i : 0, sa = s[j + 3]! * rate;
      if (sa <= 0) continue;
      const k = 1 - sa;
      d[i] = s[j]! * rate + d[i]! * k;
      d[i + 1] = s[j + 1]! * rate + d[i + 1]! * k;
      d[i + 2] = s[j + 2]! * rate + d[i + 2]! * k;
      d[i + 3] = sa + d[i + 3]! * k;
    }
    return;
  }
  for (let i = 0; i < len; i += 4) op(d, i, s, each ? i : 0, rate);
}

/** A dab's working pixels, kept for the next dab (each fully written before it is read): slot 0 the blend, 1 the source moved. */
const pool: Float32Array<ArrayBuffer>[] = [];
const scratch = (k: number, len: number): Float32Array<ArrayBuffer> => {
  let b = pool[k];
  if (!b || b.length < len) pool[k] = b = new Float32Array(len);
  return b.subarray(0, len);
};
export function smudgeDab(e: SmudgeEngine, source: ExactPixels, targets: readonly ExactPixels[], dab: SmudgeDab, alphaLocked: boolean, dulled: Float32Array): void {
  const { dst, src, mask, colour, opacity, smudgeRate } = dab;
  const n = dst.w * dst.h;
  const smearOp: Composite = e.legacy || e.smearAlpha ? copyOp : overOp;
  const colourRateOpacity = e.legacy
    ? clamp01(Math.max(1 - dab.maxSmudgeRate, 0.2) * dab.colourRate * opacity)
    : dab.colourRate * dab.colourRate * opacity;
  if (e.dulling) sampleColour(source, src, dab.radius, e.legacy ? null : mask, dulled);
  const dullingRate = e.legacy ? 1 : 0.8 * smudgeRate * opacity;
  // (one colour over the whole dab: its four numbers, then what is filled copied after itself, doubling: a few copies, not one a pixel)
  const fill = (c: Float32Array): Float32Array => {
    const b = scratch(0, n * 4);
    b.set(c.subarray(0, 4), 0);
    for (let done = 4; done < n * 4; done *= 2) b.copyWithin(done, 0, Math.min(done, n * 4 - done));
    return b;
  };
  const isOver = e.colourOp === overOp;
  // (what the dab lays in: `base` (null: the layer's own pixels under the dab), then each step mixed over it, as `mixAll` mixes)
  let base: Float32Array | null = null;
  const steps: Array<[op: Composite, s: Float32Array, each: boolean, rate: number]> = [];
  if (colourRateOpacity > 0 && e.dulling && !dab.stamp && ((smearOp === overOp && isOver) || (smearOp === copyOp && near1(dullingRate)))) {
    // (the colour sampled and the paint colour mixed once, then laid in: the original's quicker way, the same result)
    const mixed = Float32Array.from(dulled);
    e.colourOp(mixed, 0, colour, 0, colourRateOpacity);
    if (smearOp === copyOp && near1(dullingRate)) base = fill(mixed);
    else steps.push([smearOp, mixed, false, dullingRate]);
  } else {
    if (!e.dulling) {
      const rate = e.legacy ? 1 : smudgeRate * opacity;
      if (smearOp === copyOp && near1(rate)) base = source.read(src, scratch(1, n * 4));
      else steps.push([smearOp, source.read(src, scratch(1, n * 4)), true, rate]);
    } else if (smearOp === copyOp && near1(dullingRate)) base = fill(dulled);
    else steps.push([smearOp, dulled, false, dullingRate]);
    if (colourRateOpacity > 0) {
      const st = dab.stamp;
      steps.push([e.colourOp, st ?? colour, !!st, colourRateOpacity]);
    }
  }
  // (laid in the dab's shape: copied in the new way, and in the older way copied or put over, by the smudge length)
  const finalOp: Composite = e.legacy && !e.smearAlpha ? overOp : copyOp;
  const finalOpacity = e.legacy ? clamp01(smudgeRate * opacity) : 1, copy = finalOp === copyOp;
  // (the steps as kinds: 0 nothing, 1 copied part way, 2 copied all, 3 put over; another mode is mixed over the whole dab below)
  const kinds = steps.map(([op, , , rate]) => (op === copyOp ? (rate <= 0 ? 0 : rate >= 1 ? 2 : 1) : op === overOp ? 3 : -1));
  if (copy && !alphaLocked && targets.length === 1 && (base || targets[0] === source) && !kinds.includes(-1)) {
    // (one layer written: each pixel under the dab mixed and laid in one go, where the dab reaches, from `base` or else the layer's own
    // pixel (the layer is its own paint: each is read before it is written); what the steps over the whole dab, then laying it in,
    // would write: `mixAll`'s arithmetic, each value rounded to 32 bits as it is kept there)
    const from = base, f = Math.fround, ns = steps.length;
    const sv = steps.map((x) => x[1]), each = steps.map((x) => x[2]), rate = steps.map((x) => x[3]);
    targets[0]!.rows(dst, (px, ti, bi, len) => {
      for (let i = ti, b = bi, j = bi >> 2, end = ti + len; i < end; i += 4, b += 4, j++) {
        const m = mask[j]! * finalOpacity;
        if (m <= 0) continue;
        const p0 = px[i]!, p1 = px[i + 1]!, p2 = px[i + 2]!, p3 = px[i + 3]!;
        let v0 = p0, v1 = p1, v2 = p2, v3 = p3;
        if (from) (v0 = from[b]!), (v1 = from[b + 1]!), (v2 = from[b + 2]!), (v3 = from[b + 3]!);
        for (let q = 0; q < ns; q++) {
          const kd = kinds[q]!, s = sv[q]!, r = rate[q]!, o = each[q] ? b : 0;
          if (kd === 1) (v0 = f(v0 + (s[o]! - v0) * r)), (v1 = f(v1 + (s[o + 1]! - v1) * r)), (v2 = f(v2 + (s[o + 2]! - v2) * r)), (v3 = f(v3 + (s[o + 3]! - v3) * r));
          else if (kd === 2) (v0 = s[o]!), (v1 = s[o + 1]!), (v2 = s[o + 2]!), (v3 = s[o + 3]!);
          else if (kd === 3) {
            const sa = s[o + 3]! * r;
            if (sa <= 0) continue;
            const k = 1 - sa;
            v0 = f(s[o]! * r + v0 * k);
            v1 = f(s[o + 1]! * r + v1 * k);
            v2 = f(s[o + 2]! * r + v2 * k);
            v3 = f(sa + v3 * k);
          }
        }
        if (m >= 1) (px[i] = v0), (px[i + 1] = v1), (px[i + 2] = v2), (px[i + 3] = v3);
        else {
          px[i] = p0 + (v0 - p0) * m;
          px[i + 1] = p1 + (v1 - p1) * m;
          px[i + 2] = p2 + (v2 - p2) * m;
          px[i + 3] = p3 + (v3 - p3) * m;
        }
      }
    });
    return;
  }
  const blend = base ?? source.read(dst, scratch(0, n * 4));
  for (const [op, sv, each, rate] of steps) mixAll(op, blend, sv, each, rate, n * 4);
  for (const t of targets) t.rows(dst, copy && !alphaLocked ? (px, ti, bi, len) => {
    // (copied in, the most used way, written out on its own: the same numbers)
    for (let i = ti, b = bi, j = bi >> 2, end = ti + len; i < end; i += 4, b += 4, j++) {
      const m = mask[j]! * finalOpacity;
      if (m <= 0) continue;
      if (m >= 1) {
        px[i] = blend[b]!;
        px[i + 1] = blend[b + 1]!;
        px[i + 2] = blend[b + 2]!;
        px[i + 3] = blend[b + 3]!;
      } else {
        const p0 = px[i]!, p1 = px[i + 1]!, p2 = px[i + 2]!, p3 = px[i + 3]!;
        px[i] = p0 + (blend[b]! - p0) * m;
        px[i + 1] = p1 + (blend[b + 1]! - p1) * m;
        px[i + 2] = p2 + (blend[b + 2]! - p2) * m;
        px[i + 3] = p3 + (blend[b + 3]! - p3) * m;
      }
    }
  } : (px, ti, bi, len) => {
    // (mixed straight into the squares the pixels are kept in, a row at a time: `px` at `i`, the dab's pixel at `b`)
    for (let i = ti, b = bi, j = bi >> 2; i < ti + len; i += 4, b += 4, j++) {
      const m = mask[j]! * finalOpacity;
      if (m <= 0) continue;
      if (alphaLocked) {
        const a = px[i + 3]!;
        if (blend[b + 3]! <= 0) continue;
        finalOp(px, i, blend, b, m);
        const na = px[i + 3]!;
        if (na > 0) for (let k = 0; k < 3; k++) px[i + k] = (px[i + k]! / na) * a;
        px[i + 3] = a;
      } else if (copy) {
        // (copyOp, written out)
        if (m >= 1) (px[i] = blend[b]!), (px[i + 1] = blend[b + 1]!), (px[i + 2] = blend[b + 2]!), (px[i + 3] = blend[b + 3]!);
        else for (let k = 0; k < 4; k++) px[i + k] = px[i + k]! + (blend[b + k]! - px[i + k]!) * m;
      } else finalOp(px, i, blend, b, m);
    }
  });
}

/**
 * Where a dab of `w` × `h` (its turned size) at (cx, cy) is laid, as the original places it: its corner on a whole pixel, and what is
 * left of its centre kept to draw the shape (none when smearing, which reads whole pixels).
 */
export function dabRect(cx: number, cy: number, bw: number, bh: number, subpixel: boolean): { rect: Rect; ox: number; oy: number } {
  const hw = Math.max(1, Math.round(bw)) / 2, hh = Math.max(1, Math.round(bh)) / 2;
  const px = cx - hw, py = cy - hh, x = Math.floor(px), y = Math.floor(py);
  const sx = subpixel ? px - x : 0, sy = subpixel ? py - y : 0;
  return { rect: { x, y, w: Math.max(1, Math.round(bw + sx)), h: Math.max(1, Math.round(bh + sy)) }, ox: hw + sx, oy: hh + sy };
}
/** Where the next dab takes its paint from: its own place moved back to the last dab's centre (whole pixels, as the original rounds). */
export function sourceRect(dst: Rect, last: { x: number; y: number }): Rect {
  const cx = dst.x + dst.w / 2, cy = dst.y + dst.h / 2;
  return { ...dst, x: dst.x + qRound(last.x - cx), y: dst.y + qRound(last.y - cy) };
}
/** Qt's rounding (halves up). */
const qRound = (v: number): number => Math.floor(v + 0.5);
