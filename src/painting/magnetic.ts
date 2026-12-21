/**
 * The Magnetic Selection tool's edge finder, as the original's: the picture made grey, its edges found by a tight Laplacian of Gaussian
 * (worked out a 512 px square at a time, when first needed, each square's values stretched to 0–255), and the cheapest path between two
 * points over the 8 neighbours of each pixel, where a step costs its length plus how far from an edge it is (A*, the straight distance as
 * the guess), searched in the box round the two points grown by the search radius.
 */

export interface MagneticOptions {
  filterRadius: number;
  threshold: number;
  searchRadius: number;
  anchorGap: number;
}
export const MAGNETIC_DEFAULTS: MagneticOptions = { filterRadius: 3, threshold: 100, searchRadius: 30, anchorGap: 20 };
export function cleanMagnetic(o: Partial<Record<keyof MagneticOptions, unknown>> | undefined): MagneticOptions {
  const n = (v: unknown, lo: number, hi: number, d: number, step = 1): number => (typeof v === "number" && Number.isFinite(v) ? Math.max(lo, Math.min(hi, Math.round(v / step) * step)) : d);
  return { filterRadius: n(o?.filterRadius, 2.5, 100, MAGNETIC_DEFAULTS.filterRadius, 0.01), threshold: n(o?.threshold, 1, 255, MAGNETIC_DEFAULTS.threshold), searchRadius: n(o?.searchRadius, 20, 200, MAGNETIC_DEFAULTS.searchRadius), anchorGap: n(o?.anchorGap, 20, 200, MAGNETIC_DEFAULTS.anchorGap) };
}

/**
 * The Laplacian of Gaussian kernel for a radius, its positive part adding to 2 (then times `coeff`): tight (twice the radius across), or
 * `wide` (four times).
 */
export function logKernel(radius: number, coeff = -1, wide = false): { size: number; k: Float64Array } {
  const size = 2 * (wide ? 2 : 1) * Math.ceil(radius) + 1, c = size >> 1, k = new Float64Array(size * size);
  const s2 = radius * radius, mul = -1 / (Math.PI * s2 * s2), em = 1 / (2 * s2);
  let sum = 0;
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const d = em * ((c - x) ** 2 + (c - y) ** 2);
      k[y * size + x] = mul * (1 - d) * Math.exp(-d);
      sum += k[y * size + x]!;
    }
  k[c * size + c] = -(sum - k[c * size + c]!);
  let pos = 0;
  for (const v of k) if (v > 0) pos += v;
  const scale = (coeff * 2) / pos;
  for (let i = 0; i < k.length; i++) k[i]! *= scale;
  return { size, k };
}

const TILE = 512;

export class MagneticWorker {
  private readonly out: Uint8Array;
  private readonly done: Float64Array;
  private readonly cols: number;
  constructor(private readonly grey: Uint8Array, readonly w: number, readonly h: number) {
    this.out = new Uint8Array(w * h);
    this.cols = Math.ceil(w / TILE);
    this.done = new Float64Array(this.cols * Math.ceil(h / TILE)).fill(-1);
  }
  /** The squares under the box filtered at this radius, if they were not already. */
  private filter(radius: number, x0: number, y0: number, x1: number, y1: number): void {
    const { size, k } = logKernel(radius), c = size >> 1;
    for (let ty = Math.max(0, Math.floor(y0 / TILE)); ty <= Math.min(Math.ceil(this.h / TILE) - 1, Math.floor(y1 / TILE)); ty++)
      for (let tx = Math.max(0, Math.floor(x0 / TILE)); tx <= Math.min(this.cols - 1, Math.floor(x1 / TILE)); tx++) {
        const t = ty * this.cols + tx;
        if (this.done[t] === radius) continue;
        this.done[t] = radius;
        const bx = tx * TILE, by = ty * TILE, bw = Math.min(TILE, this.w - bx), bh = Math.min(TILE, this.h - by);
        let lo = 255, hi = 0;
        for (let y = by; y < by + bh; y++)
          for (let x = bx; x < bx + bw; x++) {
            let v = 0;
            for (let j = 0; j < size; j++) {
              const yy = Math.min(this.h - 1, Math.max(0, y + j - c)) * this.w;
              for (let i = 0; i < size; i++) v += k[j * size + i]! * this.grey[yy + Math.min(this.w - 1, Math.max(0, x + i - c))]!;
            }
            const q = Math.max(0, Math.min(255, Math.round(v)));
            this.out[y * this.w + x] = q;
            if (q < lo) lo = q;
            if (q > hi) hi = q;
          }
        // (each square stretched to the whole range, as the original does)
        const sc = hi > lo ? 255 / (hi - lo) : 0;
        for (let y = by; y < by + bh; y++) for (let x = bx; x < bx + bw; x++) this.out[y * this.w + x] = Math.floor((this.out[y * this.w + x]! - lo) * sc);
      }
  }
  intensity(x: number, y: number): number {
    const xi = Math.round(x), yi = Math.round(y);
    return xi < 0 || yi < 0 || xi >= this.w || yi >= this.h ? 0 : this.out[yi * this.w + xi]!;
  }
  /** The cheapest path from `a` to `b` along the edges, as pixels (a first). */
  edge(search: number, a: readonly [number, number], b: readonly [number, number], radius: number): Array<[number, number]> {
    const ax = Math.round(a[0]), ay = Math.round(a[1]), bx = Math.round(b[0]), by = Math.round(b[1]);
    const x0 = Math.max(0, Math.min(ax, bx) - search), y0 = Math.max(0, Math.min(ay, by) - search), x1 = Math.min(this.w - 1, Math.max(ax, bx) + search), y1 = Math.min(this.h - 1, Math.max(ay, by) + search);
    this.filter(radius, x0, y0, x1, y1);
    const rw = x1 - x0 + 1, rh = y1 - y0 + 1, n = rw * rh;
    const g = new Float64Array(n).fill(Infinity), from = new Int32Array(n).fill(-1), closed = new Uint8Array(n);
    const idx = (x: number, y: number): number => (y - y0) * rw + (x - x0);
    const start = idx(ax, ay), goal = idx(bx, by);
    const heap: number[] = [], fs: number[] = [];
    const push = (i: number, f: number): void => {
      heap.push(i);
      fs.push(f);
      let c = heap.length - 1;
      while (c > 0) {
        const p = (c - 1) >> 1;
        if (fs[p]! <= fs[c]!) break;
        [heap[p], heap[c]] = [heap[c]!, heap[p]!];
        [fs[p], fs[c]] = [fs[c]!, fs[p]!];
        c = p;
      }
    };
    const pop = (): number => {
      const top = heap[0]!, li = heap.pop()!, lf = fs.pop()!;
      if (heap.length) {
        heap[0] = li;
        fs[0] = lf;
        let c = 0;
        for (;;) {
          const l = 2 * c + 1, r = l + 1;
          let m = c;
          if (l < heap.length && fs[l]! < fs[m]!) m = l;
          if (r < heap.length && fs[r]! < fs[m]!) m = r;
          if (m === c) break;
          [heap[m], heap[c]] = [heap[c]!, heap[m]!];
          [fs[m], fs[c]] = [fs[c]!, fs[m]!];
          c = m;
        }
      }
      return top;
    };
    if (start < 0 || goal < 0 || start >= n || goal >= n) return [[ax, ay]];
    g[start] = 0;
    push(start, Math.hypot(bx - ax, by - ay));
    while (heap.length) {
      const u = pop();
      if (closed[u]) continue;
      if (u === goal) break;
      closed[u] = 1;
      const ux = (u % rw) + x0, uy = Math.floor(u / rw) + y0, iu = this.out[uy * this.w + ux]!;
      for (let dy = -1; dy <= 1; dy++)
        for (let dx = -1; dx <= 1; dx++) {
          if (!dx && !dy) continue;
          const vx = ux + dx, vy = uy + dy;
          if (vx < x0 || vy < y0 || vx > x1 || vy > y1) continue;
          const v = idx(vx, vy);
          if (closed[v]) continue;
          const cost = g[u]! + Math.hypot(dx, dy) + 255 - (iu + this.out[vy * this.w + vx]!) / 2;
          if (cost < g[v]!) {
            g[v] = cost;
            from[v] = u;
            push(v, cost + Math.hypot(bx - vx, by - vy));
          }
        }
    }
    const path: Array<[number, number]> = [];
    if (from[goal]! >= 0 || goal === start) for (let u = goal; u !== start && u >= 0; u = from[u]!) path.unshift([(u % rw) + x0, Math.floor(u / rw) + y0]);
    path.unshift([ax, ay]);
    return path;
  }
}

/** The picture's grey (its intensity, as the original reads each pixel). */
export function greyOf(rgba: Uint8ClampedArray, w: number, h: number): Uint8Array {
  const out = new Uint8Array(w * h);
  for (let i = 0, j = 0; i < out.length; i++, j += 4) out[i] = Math.round(0.299 * rgba[j]! + 0.587 * rgba[j + 1]! + 0.114 * rgba[j + 2]!);
  return out;
}
