/**
 * Filling as the original does it: which pixels a click reaches (a region of colours like the one clicked, or every region up to a
 * boundary colour), how much of each is taken (the threshold and the spread), gaps in line art closed, every region of a similar colour,
 * and the region grown, shrunk, softened or smoothed after. A region is a byte a pixel (0 not taken, 255 taken).
 */
import { featherMask, growMask, shrinkMask, type SelMask } from "./select-filters";
import { LAB_LINE, LIN, RGB_XYZ, WX, WZ, labOf } from "./lab";
import { nativeFill } from "./native-dab";

/** The Lab constants the compiled code reads (its order: LIN, the matrix, WX, WZ, fLab's line). */
export const LAB_K: readonly number[] = [...LIN, ...RGB_XYZ.flat(), WX, WZ, ...LAB_LINE];
const byteColour = (c: readonly number[]): boolean => c.length === 4 && c.every((v) => Number.isInteger(v) && v >= 0 && v <= 255);

/** A picture's pixels, four bytes each (red, green, blue, alpha, not premultiplied), `w` by `h`. */
export interface Pixels {
  readonly w: number;
  readonly h: number;
  readonly d: Uint8ClampedArray | Uint8Array;
}

// ---- how different two colours are: their distance in Lab (and in alpha), 0 to 255

/**
 * A difference of each colour worked out once: the last colour asked, then a table of 65536 places by colour (a colour sharing its place
 * with another is worked out again). `of` gives 0 to 255.
 */
function byColour(of: (r: number, g: number, b: number, a: number) => number): (d: ArrayLike<number>, i: number) => number {
  const keys = new Uint32Array(65536), vals = new Int16Array(65536).fill(-1);
  let lastKey = -1, lastV = 0;
  return (d, i) => {
    const r = d[i]!, g = d[i + 1]!, b = d[i + 2]!, a = d[i + 3]!, key = ((r << 24) | (g << 16) | (b << 8) | a) >>> 0;
    if (key === lastKey) return lastV;
    const at = (key ^ (key >>> 15) ^ (key >>> 26)) & 0xffff;
    let v = vals[at]!;
    if (v < 0 || keys[at] !== key) {
      v = of(r, g, b, a);
      keys[at] = key;
      vals[at] = v;
    }
    lastKey = key;
    return (lastV = v);
  };
}

/** How different a colour is from the reference: exactly the same or not with a threshold of 1, else their distance. */
export function differencer(ref: readonly [number, number, number, number], threshold: number): (d: ArrayLike<number>, i: number) => number {
  const [r0, g0, b0, a0] = ref, lab0 = labOf(r0, g0, b0);
  return byColour((r, g, b, a) => {
    let v: number;
    if (threshold === 1) v = (a0 === 0 && a === 0) || (r === r0 && g === g0 && b === b0 && a === a0) ? 0 : 255;
    else if (a0 === 0 || a === 0) v = Math.round((100 / 255) * Math.abs(a0 - a));
    else {
      const lab = labOf(r, g, b), da = Math.abs(a0 - a) * (100 / 255);
      const diff = Math.sqrt((lab[0] - lab0[0]) ** 2 + (lab[1] - lab0[1]) ** 2 + (lab[2] - lab0[2]) ** 2 + da * da);
      v = diff > 255 ? 255 : Math.floor(diff);
    }
    return v;
  });
}

/** How different a colour is from the reference or from clear, whichever is nearer (the reference's alpha left out). */
export function orTransparentDiff(ref: readonly [number, number, number, number], threshold: number): (d: ArrayLike<number>, i: number) => number {
  const [r0, g0, b0, a0] = ref, lab0 = labOf(r0, g0, b0);
  return byColour((r, g, b, a) => {
    let v: number;
    if (threshold === 1) v = a === 0 || (r === r0 && g === g0 && b === b0 && a === a0) ? 0 : 255;
    else {
      const lab = labOf(r, g, b);
      v = Math.min(Math.min(255, Math.floor(Math.sqrt((lab[0] - lab0[0]) ** 2 + (lab[1] - lab0[1]) ** 2 + (lab[2] - lab0[2]) ** 2))), Math.trunc((a * 100) / 255));
    }
    return v;
  });
}

/**
 * How much of a pixel is taken from its difference: all of it within the threshold (no spread), or less the further it is (spread);
 * `until` turns it round (everything but colours like the boundary colour).
 */
export function opacityOf(threshold: number, spread: number, until: boolean): (diff: number) => number {
  const soft = 100 - spread;
  if (!soft) return until ? (d) => (d > threshold ? 255 : 0) : (d) => (d <= threshold ? 255 : 0);
  if (until)
    return (d) => {
      if (threshold === 0) return 255;
      if (d >= threshold) return 255;
      const v = 255 - Math.trunc(((threshold - d) * 255 * 100) / (threshold * soft));
      return v < 0 ? 0 : v;
    };
  return (d) => {
    if (threshold === 0 || d >= threshold) return 0;
    const v = Math.trunc(((threshold - d) * 255 * 100) / (threshold * soft));
    return v > 255 ? 255 : v;
  };
}

// ---- closing gaps: how near each pixel is to a gap between two pieces of line art (the squared length of the gap, or none)

const INF = 65535;

/** Each pixel's gap distance: lines up to `gap` px long between pixels that cannot be filled, drawn through the pixels between. */
function gapMap(w: number, h: number, gap: number, wall: Uint8Array): Uint16Array {
  const dist = new Uint16Array(w * h).fill(INF);
  const opaque = (x: number, y: number): boolean => x >= 0 && y >= 0 && x < w && y < h && wall[y * w + x] === 1;
  const put = (x: number, y: number, v: number): void => {
    if (x < 0 || y < 0 || x >= w || y >= h) return;
    const i = y * w + x;
    if (dist[i]! > v) dist[i] = v;
  };
  // (four ways round, each searching up and to one side from a wall pixel)
  const ways: ReadonlyArray<(x: number, y: number, ox: number, oy: number) => [number, number]> = [
    (x, y, ox, oy) => [x + ox, y + oy],
    (x, y, ox, oy) => [x - oy, y - ox],
    (x, y, ox, oy) => [x - oy, y + ox],
    (x, y, ox, oy) => [x + ox, y - oy],
  ];
  const limit = 1 + gap * gap;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      if (!wall[y * w + x]) continue;
      for (const op of ways) {
        if (opaque(...op(x, y, 0, -1)) || opaque(...op(x, y, 1, -1))) continue;
        for (let yo = 2; yo < gap + 2; yo++) {
          const ySq = (yo - 1) * (yo - 1);
          for (let xo = 0; xo <= yo; xo++) {
            const d = ySq + xo * xo;
            if (d >= limit) break;
            if (!opaque(...op(x, y, xo, -yo))) continue;
            const dx = Math.fround(xo / (yo - 1));
            let tx = 0, cx = 0;
            for (let cy = 1; cy < yo; cy++) {
              put(...op(x, y, cx, -cy), d);
              tx = Math.fround(tx + dx);
              if (Math.trunc(tx) > cx) {
                cx++;
                put(...op(x, y, cx, -cy), d);
              }
              put(...op(x, y, cx + 1, -cy), d);
            }
          }
        }
      }
    }
  return dist;
}

export interface FloodOptions {
  /** Colour similarity, 1 to 100. */
  threshold: number;
  /** How far the taken part reaches, 0 to 100 (100: all of it is taken). */
  spread: number;
  /** Gaps in the line art closed up to this many px (0: none). */
  closeGap?: number;
  /** Every region up to this colour (not the region like the clicked pixel). */
  boundary?: readonly [number, number, number, number] | null;
  /** With a boundary colour: a clear pixel counts as that colour too. */
  orTransparent?: boolean;
  /** Only where this is selected can the region reach (the selection as a boundary). */
  within?: Uint8Array | null;
}

/** The region a click at (sx, sy) reaches in `src`, as the original's scanline fill finds it. */
export function floodRegion(src: Pixels, sx: number, sy: number, o: FloodOptions): Uint8Array {
  const { w, h, d } = src, out = new Uint8Array(w * h);
  if (sx < 0 || sy < 0 || sx >= w || sy >= h) return out;
  const s = (sy * w + sx) * 4;
  const ref = o.boundary ?? ([d[s]!, d[s + 1]!, d[s + 2]!, d[s + 3]!] as const);
  const within = o.within ?? null;
  const gap = Math.max(0, Math.min(32, Math.round(o.closeGap ?? 0)));
  // (in the compiled code when it is ready: every pixel's share, then the fill; the same region)
  const nat = byteColour(ref) && (!within || within.length >= w * h) ? nativeFill(d, w, h, LAB_K) : null;
  const shares = nat?.shares(o.boundary && o.orTransparent ? 1 : 0, ref, o.threshold, o.spread, !!o.boundary, within);
  if (nat && shares) {
    const got = nat.flood(sx, sy, gap);
    if (got) return got.slice();
  }
  const diff = o.boundary && o.orTransparent ? orTransparentDiff(ref, o.threshold) : differencer(ref, o.threshold), take = opacityOf(o.threshold, o.spread, !!o.boundary);
  // (each pixel's share, worked out once)
  const share = new Int16Array(w * h).fill(-1);
  const opacity = (i: number): number => {
    let v = share[i]!;
    if (v < 0) {
      v = within && !within[i] ? 0 : take(diff(d, i * 4));
      share[i] = v;
    }
    return v;
  };
  let dist: Uint16Array | null = null;
  if (gap > 0) {
    const wall = new Uint8Array(w * h);
    for (let i = 0; i < w * h; i++) wall[i] = opacity(i) === 0 ? 1 : 0;
    dist = gapMap(w, h, gap, wall);
  }
  // (pixels near a gap wait for the gap-closing fill, the nearest gaps first)
  type Seed = { x: number; y: number; d: number; expand: boolean };
  const queue: Seed[] = [];
  const before = (a: Seed, b: Seed): boolean => (a.expand !== b.expand ? a.expand : a.d !== b.d ? a.d < b.d : a.y !== b.y ? a.y < b.y : a.x < b.x);
  const push = (q: Seed): void => {
    queue.push(q);
    let i = queue.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (!before(queue[i]!, queue[p]!)) break;
      [queue[i], queue[p]] = [queue[p]!, queue[i]!];
      i = p;
    }
  };
  const pop = (): Seed => {
    const top = queue[0]!, last = queue.pop()!;
    if (queue.length) {
      queue[0] = last;
      let i = 0;
      for (;;) {
        const l = 2 * i + 1, r = l + 1;
        let m = i;
        if (l < queue.length && before(queue[l]!, queue[m]!)) m = l;
        if (r < queue.length && before(queue[r]!, queue[m]!)) m = r;
        if (m === i) break;
        [queue[i], queue[m]] = [queue[m]!, queue[i]!];
        i = m;
      }
    }
    return top;
  };
  const nearGap = (x: number, y: number, expand: boolean): boolean => {
    if (!dist) return false;
    const v = dist[y * w + x]!;
    if (v === INF) return false;
    push({ x, y, d: v, expand });
    return true;
  };
  // (the scanline fill: a run of pixels along a row, then the runs above and below it)
  let stack = new Int32Array(1024), top = 0;
  const seen = new Uint8Array(w * h);
  const stackPush = (i: number): void => {
    if (top === stack.length) {
      const more = new Int32Array(stack.length * 2);
      more.set(stack);
      stack = more;
    }
    stack[top++] = i;
  };
  /** Whether the pixel can be filled by the scanline fill (one near a gap waits for the gap-closing fill). */
  const open = (x: number, y: number): boolean => !nearGap(x, y, false) && opacity(y * w + x) > 0;
  const scan = (x0: number, y0: number): void => {
    stackPush(y0 * w + x0);
    while (top) {
      const i = stack[--top]!, y = (i / w) | 0, x = i - y * w;
      if (seen[i]) continue;
      seen[i] = 1;
      if (!open(x, y)) continue;
      out[i] = opacity(i);
      let l = x, r = x;
      while (l > 0 && !seen[i - (x - l) - 1]) {
        const j = i - (x - l) - 1;
        seen[j] = 1;
        if (!open(l - 1, y)) break;
        out[j] = opacity(j);
        l--;
      }
      while (r < w - 1 && !seen[i + (r - x) + 1]) {
        const j = i + (r - x) + 1;
        seen[j] = 1;
        if (!open(r + 1, y)) break;
        out[j] = opacity(j);
        r++;
      }
      for (const ny of [y - 1, y + 1]) {
        if (ny < 0 || ny >= h) continue;
        // (one pixel for each run of the row there that is not looked at yet)
        let k = l;
        while (k <= r) {
          if (seen[ny * w + k]) {
            k++;
            continue;
          }
          stackPush(ny * w + k);
          k++;
          while (k <= r && !seen[ny * w + k] && dist === null && opacity(ny * w + k) > 0 && opacity(ny * w + k - 1) > 0) k++;
        }
      }
    }
  };
  if (!nearGap(sx, sy, true)) scan(sx, sy);
  // (then the gap-closing fill, which can hand back one pixel in the open for the scanline fill to go on from)
  while (queue.length) {
    let resume: [number, number] | null = null;
    while (queue.length) {
      const q = pop();
      if (q.x < 0 || q.y < 0 || q.x >= w || q.y >= h) continue;
      const i = q.y * w + q.x, v = opacity(i);
      if (!v || out[i] === v) continue;
      const dv = dist![i]!, expand = q.expand && dv >= q.d;
      if (!(Math.fround(dv / q.d) < Math.fround(1.3) || expand)) continue;
      if (dv === INF) {
        if (!resume) resume = [q.x, q.y];
        continue;
      }
      out[i] = v;
      seen[i] = 1;
      for (const [nx, ny] of [[q.x - 1, q.y], [q.x + 1, q.y], [q.x, q.y - 1], [q.x, q.y + 1]] as const) push({ x: nx, y: ny, d: dv, expand });
    }
    if (resume) {
      seen[resume[1] * w + resume[0]] = 0;
      scan(resume[0], resume[1]);
    }
  }
  return out;
}

/** Every pixel of a colour like `ref` (only where `within` is selected, if given). */
export function similarRegion(src: Pixels, ref: readonly [number, number, number, number], threshold: number, spread: number, within?: Uint8Array | null): Uint8Array {
  const { w, h, d } = src;
  // (in the compiled code when it is ready: the same shares)
  const got = byteColour(ref) && (!within || within.length >= w * h) ? nativeFill(d, w, h, LAB_K)?.shares(0, ref, threshold, spread, false, within ?? null) : null;
  if (got) return got.slice();
  const out = new Uint8Array(w * h);
  const diff = differencer(ref, threshold), take = opacityOf(threshold, spread, false);
  for (let i = 0; i < w * h; i++) if (!within || within[i]) out[i] = take(diff(d, i * 4));
  return out;
}

// ---- the region adjusted after it is found

/** Anti-aliasing: the stair steps of a region's edge smoothed along each run of the edge, as the original's. */
export function antiAliasMask(m: SelMask): void {
  const { w, h, a } = m;
  const OFFSETS = [1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2];
  const px = (x: number, y: number): number => (x < 0 || y < 0 || x >= w || y >= h ? 0 : a[y * w + x]!);
  const out = new Uint8Array(a);
  const extreme = (x: number, y: number, off: number, rm: number, cm: number, dir: number, avg: number, grad: number, cur: number): { dist: number; diff: number; valid: boolean } => {
    let dist = 0, diff = 0, valid = true;
    for (const o of OFFSETS) {
      dist += o;
      const r1 = y + dir * dist * rm, c1 = x + dir * dist * cm, r2 = r1 + off * cm, c2 = c1 + off * rm;
      const p1 = px(c1, r1), p2 = px(c2, r2);
      diff = ((p1 + p2) >> 1) - avg;
      if (Math.abs(diff) > grad) {
        let d2: number;
        if ((cur < 0 && diff < 0) || (cur > 0 && diff > 0)) d2 = ((p2 + px(c2 + off * rm, r2 + off * cm)) >> 1) - avg;
        else d2 = ((p1 + px(c1 - off * rm, r1 - off * cm)) >> 1) - avg;
        valid = !(Math.abs(d2) > grad);
        break;
      }
    }
    return { dist, diff, valid };
  };
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const nw = px(x - 1, y - 1), n = px(x, y - 1), ne = px(x + 1, y - 1), wv = px(x - 1, y), mv = px(x, y), e = px(x + 1, y), sw = px(x - 1, y + 1), s = px(x, y + 1), se = px(x + 1, y + 1);
      const rowN = (nw >> 2) + (n >> 1) + (ne >> 2), rowM = (wv >> 2) + (mv >> 1) + (e >> 2), rowS = (sw >> 2) + (s >> 1) + (se >> 2);
      const colW = (nw >> 2) + (wv >> 1) + (sw >> 2), colM = (n >> 2) + (mv >> 1) + (s >> 2), colE = (ne >> 2) + (e >> 1) + (se >> 2);
      const gN = Math.abs(rowM - rowN), gS = Math.abs(rowS - rowM), gW = Math.abs(colM - colW), gE = Math.abs(colE - colM);
      const ns = Math.max(gN, gS), we = Math.max(gW, gE);
      if (Math.max(ns, we) < 4) continue;
      let nb: number, grad: number, off: number, rm: number, cm: number;
      if (ns > we) {
        [nb, grad, off] = gN > gS ? [n, gN, -1] : [s, gS, 1];
        rm = 0;
        cm = 1;
      } else {
        [nb, grad, off] = gW > gE ? [wv, gW, -1] : [e, gE, 1];
        rm = 1;
        cm = 0;
      }
      const avg = (nb + mv) >> 1, cur = mv - avg;
      const neg = extreme(x, y, off, rm, cm, -1, avg, grad >> 2, cur), pos = extreme(x, y, off, rm, cm, 1, avg, grad >> 2, cur);
      let dist: number;
      if (neg.dist < pos.dist) {
        if (!neg.valid || cur < 0 === neg.diff < 0) continue;
        dist = neg.dist;
      } else {
        if (!pos.valid || cur < 0 === pos.diff < 0) continue;
        dist = pos.dist;
      }
      const t = Math.trunc((dist << 8) / (pos.dist + neg.dist)) + 128;
      if (t < 0) continue;
      out[y * w + x] = nb + ((mv - nb) * t >> 8);
    }
  a.set(out);
}

/** Grow, but each pixel only where a taken neighbour is no darker and no more opaque in `ref` (it stops at the darkest pixels). */
export function growToDarkest(m: SelMask, r: number, ref: Pixels): void {
  const { w, h, a } = m;
  const mask = a.slice();
  growMask(m, r);
  const d = ref.d;
  const op = (i: number): number => d[i * 4 + 3]!;
  const inten = (i: number): number => Math.trunc((d[i * 4]! * 30 + d[i * 4 + 1]! * 59 + d[i * 4 + 2]! * 11 + 50) / 100);
  const test = (pi: number, ti: number): boolean => {
    if (!mask[ti]) return false;
    const to = op(ti);
    if (op(pi) < to) return false;
    return to === 0 || inten(pi) <= inten(ti);
  };
  const step = (x: number, y: number, ns: ReadonlyArray<readonly [number, number]>): void => {
    const i = y * w + x;
    if (mask[i] || !a[i]) return;
    for (const [dx, dy] of ns) {
      const nx = x + dx, ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
      if (test(i, ny * w + nx)) {
        mask[i] = 255;
        return;
      }
    }
  };
  // (top left to bottom right: the pixels above and the one to the left; then back: below and to the right)
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) step(x, y, y === 0 ? [[-1, 0]] : [[-1, -1], [0, -1], [1, -1], [-1, 0]]);
  for (let y = h - 1; y >= 0; y--) for (let x = w - 1; x >= 0; x--) step(x, y, y === h - 1 ? [[1, 0]] : [[1, 1], [0, 1], [-1, 1], [1, 0]]);
  for (let i = 0; i < a.length; i++) if (!mask[i]) a[i] = 0;
}

export interface Adjust {
  /** Grow (over 0) or shrink (under 0), px. */
  grow: number;
  stopAtDarkest: boolean;
  feather: number;
  antiAlias: boolean;
}

/** The region grown or shrunk, then softened (feather) or its edge smoothed (anti-aliasing), as the original does after a fill. */
export function adjustRegion(m: SelMask, o: Adjust, ref: Pixels | null): void {
  if (o.grow > 0) {
    if (o.stopAtDarkest && ref) growToDarkest(m, o.grow, ref);
    else growMask(m, o.grow);
  } else if (o.grow < 0) shrinkMask(m, -o.grow, true);
  if (o.feather > 0) featherMask(m, o.feather);
  else if (o.antiAlias) antiAliasMask(m);
}
