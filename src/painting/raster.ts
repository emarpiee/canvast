/**
 * The paint of a stroke, worked out in numbers before it becomes pixels: each dab's coverage is computed at every pixel it reaches,
 * from its exact (sub-pixel) centre, and added up as fractions, so a soft brush fades smoothly however many dabs overlap, with no steps
 * from 8-bit rounding. Only when the stroke is shown does it become 8-bit pixels, with a little ordered noise so even a long, faint
 * gradient shows no bands. The dab's shape comes from its tip (`tip.ts`).
 */
import type { Shape } from "./tip";
import { nativeCoverBytes, nativeDab, nativeStamp, type NativeLay, type NativeTexture } from "./native-dab";
import { dabPool, layShared, tileArray } from "./dab-pool";
import type { DabPart } from "./dab-worker";
/** The coverage of a stroke is kept in pieces of this size (larger than a layer's squares: a dab reaches few of them). */
const TILE = 256;

/**
 * Settings › Painting › Brush flow mode, as the original's: Creamy (flow only thins each dab, the opacity caps the stroke) or Hard (its
 * older way: the flow also scales the opacity, and a thin dab still adds over what is there).
 */
export const flowMode = { hard: false };

/** How one dab is laid down. */
export interface StampLook {
  /** The shape's turn, radians, and its flips across its own axes. */
  angle: number;
  flipX: boolean;
  flipY: boolean;
  flow: number;
  /** Washing: coverage piles up only to `cap` (and, when the opacity has been higher in the stroke, toward `average`); building up:
   * each dab is laid over what is there at `cap` × `flow`. */
  wash: boolean;
  cap: number;
  average: number;
  /** Sharpness: coverage above 1 − this becomes full and the rest none (null: off). */
  threshold: number | null;
  /** Sharpness's Soften edge, 0 to 100: coverage a little under the threshold is kept as it is (0: none). */
  soften: number;
  /** The texture's part at a painting pixel, given the dab's coverage there (null: none). */
  texture: ((x: number, y: number, a: number) => number) | null;
  /** The part of the pixels that get paint, and noise in it (from the tip), with the dab's own chance. */
  density: number;
  randomness: number;
  random: () => number;
  /** The dab's own colour (0 to 255), when the brush changes it dab by dab (its colour options); left out, the stroke's colour. */
  colour?: readonly [number, number, number];
  /** Each pixel's own colour (0 to 255) by its place in the painting, for a source that colours a dab pixel by pixel (random, a pattern). */
  pixelColour?: (x: number, y: number) => readonly [number, number, number];
}
/**
 * A pixel's coverage through Sharpness, as the original's: above the threshold it is full, below the soft range under it none, and in
 * that range (Soften edge, a part of the threshold) it is kept. Worked in the original's 0 to 255 steps.
 */
export function sharpen(a: number, threshold: number, soften: number): number {
  const a8 = a * 255, tol = Math.trunc(255 - threshold * 255);
  if (a8 > tol) return 1;
  return a8 <= Math.trunc(((100 - soften) * tol) / 100) ? 0 : a;
}
export const plainLook = (flow = 1, cap = 1): StampLook => ({ angle: 0, flipX: false, flipY: false, flow, wash: true, cap, average: cap, threshold: null, soften: 0, texture: null, density: 1, randomness: 0, random: Math.random });

/** A paper grain, the same everywhere on the painting: 256 px square, repeated, soft at a few pixels' scale (value noise, two octaves). */
let grainTex: Float32Array | null = null;
export function grainAt(x: number, y: number): number {
  if (!grainTex) {
    const N = 256, t = new Float32Array(N * N), cell = (cx: number, cy: number, s: number): number => {
      let h = (((cx & 255) * 374761393 + (cy & 255) * 668265263 + s * 2246822519) >>> 0) ^ 0x9e3779b9;
      h = Math.imul(h ^ (h >>> 13), 1274126177);
      return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
    };
    for (const [scale, weight, seed] of [[3, 0.65, 1], [1.2, 0.35, 2]] as const)
      for (let j = 0; j < N; j++)
        for (let i = 0; i < N; i++) {
          const fx = i / scale, fy = j / scale, ix = Math.floor(fx), iy = Math.floor(fy), u = fx - ix, v = fy - iy;
          const w = Math.round(N / scale); // (the cells wrap so the texture repeats without a seam)
          const c00 = cell(ix % w, iy % w, seed), c10 = cell((ix + 1) % w, iy % w, seed), c01 = cell(ix % w, (iy + 1) % w, seed), c11 = cell((ix + 1) % w, (iy + 1) % w, seed);
          const su = u * u * (3 - 2 * u), sv = v * v * (3 - 2 * v);
          t[j * N + i] = t[j * N + i]! + weight * ((c00 * (1 - su) + c10 * su) * (1 - sv) + (c01 * (1 - su) + c11 * su) * sv);
        }
    grainTex = t;
  }
  return grainTex[((y & 255) << 8) | (x & 255)]!;
}

/** Ordered noise (a 4 × 4 Bayer matrix, 0 to 1) added before rounding to 8 bits, so smooth gradients show no bands. */
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map((v) => (v + 0.5) / 16);

/**
 * A stroke's coverage, 0 to 1 per pixel, as 32-bit floats in squares of the painting's tiles, made only where the stroke goes (a long
 * stroke on a large painting holds a few squares, not the whole sheet) and let go when the stroke ends.
 */
export class Coverage {
  private readonly tiles = new Map<number, Float32Array>();
  /** Each pixel's colour (r, g, b, 0 to 255), only for strokes whose dabs each have their own. */
  private readonly colours = new Map<number, Float32Array>();
  private readonly cols: number;
  constructor(readonly width: number, readonly height: number) {
    this.cols = Math.ceil(width / TILE);
  }
  private tile(tx: number, ty: number): Float32Array {
    const k = ty * this.cols + tx;
    let t = this.tiles.get(k);
    if (!t) this.tiles.set(k, (t = tileArray(TILE * TILE)));
    return t;
  }

  /**
   * One dab of `shape` centred at (cx, cy): each pixel it reaches gets its coverage there, piled up as `look` says. Returns false when it
   * reaches no pixel.
   */
  stamp(cx: number, cy: number, shape: Shape, look: StampLook): boolean {
    const g = this.stampSteps(cx, cy, shape, look);
    for (;;) {
      const r = g.next();
      if (r.done) return r.value;
    }
  }
  /**
   * `stamp` a square at a time: it stops after each of the dab's squares and goes on at the next `next()`, so a dab too big for one frame
   * is laid over several; the same values, in the same order.
   */
  *stampSteps(cx: number, cy: number, shape: Shape, look: StampLook): Generator<void, boolean, void> {
    const reach = shape.round ? shape.hw : Math.hypot(shape.hw, shape.hh);
    const x0 = Math.max(0, Math.floor(cx - reach)), y0 = Math.max(0, Math.floor(cy - reach));
    const x1 = Math.min(this.width, Math.ceil(cx + reach)), y1 = Math.min(this.height, Math.ceil(cy + reach));
    if (x0 >= x1 || y0 >= y1 || look.flow <= 0) return false;
    const cos = Math.cos(look.angle), sin = Math.sin(look.angle), fx = look.flipX ? -1 : 1, fy = look.flipY ? -1 : 1;
    const n = shape.samples, step = 1 / n, w8 = 1 / (n * n);
    const { flow, wash, threshold, texture } = look, hard = wash && flowMode.hard;
    const cap = hard ? look.cap * flow : look.cap, avg = Math.max(look.cap, look.average) * (hard ? flow : 1);
    const rough = look.randomness > 0 || look.density < 1;
    // (a dab with no noise or colour of its own, and no texture or one the compiled stamp reads, is laid down whole by the tip's compiled
    // loop, square by square)
    const own = shape.colourAt, each = look.pixelColour;
    const tex = texture ? ((texture as { native?: NativeTexture }).native ?? null) : null;
    // (its colour: the tip's own when it is a colour picture, else one colour; a colour for each pixel only here)
    const tint = own ? (shape.native?.rgb ? "tip" : undefined) : each ? undefined : (look.colour ?? null);
    const lay: NativeLay | null = shape.native && !rough && (!texture || tex) && tint !== undefined ? { reach: shape.round ? reach : -1, wash, hard, cap, avg, flow, threshold: threshold ?? -1, soften: look.soften, texture: tex, tint } : null;
    // (a big dab laid by the compiled stamp: its squares shared with the helpers on the other cores, all at once, `dab-pool.ts`)
    if (lay && dabPool.on && (Math.floor((x1 - 1) / TILE) - Math.floor(x0 / TILE) + 1) * (Math.floor((y1 - 1) / TILE) - Math.floor(y0 / TILE) + 1) >= 3) {
      const parts: DabPart[] = [];
      for (let ty = Math.floor(y0 / TILE); ty <= Math.floor((y1 - 1) / TILE); ty++)
        for (let tx = Math.floor(x0 / TILE); tx <= Math.floor((x1 - 1) / TILE); tx++) {
          const t = this.tile(tx, ty), bx = tx * TILE, by = ty * TILE, ck = ty * this.cols + tx;
          let ct = look.colour || own || each ? this.colours.get(ck) : undefined;
          if ((look.colour || own || each) && !ct) this.colours.set(ck, (ct = tileArray(TILE * TILE * 3)));
          parts.push([t, ct ?? null, bx, by, Math.max(x0, bx), Math.max(y0, by), Math.min(x1, bx + TILE), Math.min(y1, by + TILE)]);
        }
      if (layShared(shape.native!, parts, TILE, n, cx, cy, cos, sin, fx, fy, lay)) {
        yield;
        return true;
      }
    }
    for (let ty = Math.floor(y0 / TILE); ty <= Math.floor((y1 - 1) / TILE); ty++) {
      for (let tx = Math.floor(x0 / TILE); tx <= Math.floor((x1 - 1) / TILE); tx++) {
        const t = this.tile(tx, ty), bx = tx * TILE, by = ty * TILE;
        const ya = Math.max(y0, by), yb = Math.min(y1, by + TILE), xa = Math.max(x0, bx), xb = Math.min(x1, bx + TILE);
        const ck = ty * this.cols + tx, col = look.colour;
        let ct = col || own || each ? this.colours.get(ck) : undefined;
        if ((col || own || each) && !ct) this.colours.set(ck, (ct = tileArray(TILE * TILE * 3)));
        if (lay && nativeStamp(shape.native!, t, TILE, bx, by, xa, ya, xb, yb, n, cx, cy, cos, sin, fx, fy, lay, ct ?? null)) {
          yield;
          continue;
        }
        // (the tip's coverage over this square's part of the box, from its compiled loop when it has one)
        const bw = xb - xa, nat = shape.native ? nativeDab(shape.native, xa, ya, bw, yb - ya, n, cx, cy, cos, sin, fx, fy) : null;
        for (let y = ya; y < yb; y++) {
          const row = (y - by) * TILE - bx;
          // (a round dab reaches no pixel past its circle: each row is read only across it)
          let xs = xa, xe = xb;
          if (shape.round) {
            const ey = Math.max(0, Math.abs(y + 0.5 - cy) - 0.5), r2 = reach * reach - ey * ey;
            if (r2 < 0) continue;
            const across = Math.sqrt(r2) + 1;
            xs = Math.max(xa, Math.floor(cx - across));
            xe = Math.min(xb, Math.ceil(cx + across));
          }
          for (let x = xs; x < xe; x++) {
            let a = 0;
            if (nat) a = nat[(y - ya) * bw + x - xa]!;
            else if (n === 1) {
              const dx = x + 0.5 - cx, dy = y + 0.5 - cy, xr = (dx * cos + dy * sin) * fx, yr = (-dx * sin + dy * cos) * fy;
              a = shape.at(xr, yr);
            } else {
              for (let sy = 0; sy < n; sy++) {
                const dy = y + (sy + 0.5) * step - cy;
                for (let sx = 0; sx < n; sx++) {
                  const dx = x + (sx + 0.5) * step - cx;
                  a += shape.at((dx * cos + dy * sin) * fx, (-dx * sin + dy * cos) * fy);
                }
              }
              a *= w8;
            }
            if (a <= 0) continue;
            if (rough) {
              if (look.randomness > 0) a *= 1 - look.randomness + look.randomness * look.random();
              if (look.density < 1 && look.random() > look.density) continue;
            }
            if (threshold !== null) a = sharpen(a, threshold, look.soften);
            if (texture) a = texture(x, y, a);
            if (a <= 0) continue;
            const k = row + x, dst = t[k]!;
            if (ct) {
              // (its colour: the original's alpha darken when washing (mixed in by the dab's coverage times its opacity), over when building up;
              // a colour picture's own colour at this pixel's middle)
              const dx = x + 0.5 - cx, dy = y + 0.5 - cy;
              const pc = own ? own((dx * cos + dy * sin) * fx, (-dx * sin + dy * cos) * fy) : each ? each(x, y) : col!;
              const c = k * 3, f = dst <= 0 ? 1 : wash ? a * cap : (a * cap * flow) / (dst + (1 - dst) * a * cap * flow);
              ct[c] = ct[c]! + (pc[0] - ct[c]!) * f;
              ct[c + 1] = ct[c + 1]! + (pc[1] - ct[c + 1]!) * f;
              ct[c + 2] = ct[c + 2]! + (pc[2] - ct[c + 2]!) * f;
            }
            if (!wash) t[k] = dst + (1 - dst) * a * cap * flow;
            else {
              let full: number;
              if (avg > cap) full = avg > dst ? a * cap + (avg - a * cap) * (dst / avg) : dst;
              else full = cap > dst ? dst + (cap - dst) * a : dst;
              // (the original's alpha darken: with less than full flow, from what stays (Creamy) or the dab over it (Hard) toward `full`)
              const zero = hard ? a * cap + dst - a * cap * dst : dst;
              t[k] = zero + (full - zero) * flow;
            }
          }
        }
        yield;
      }
    }
    return true;
  }

  /**
   * The box as pixels: `rgb` everywhere, alpha the coverage (times the selection's, where there is one), rounded to 8 bits with
   * ordered noise. Ready for `putImageData` at the box's corner.
   */
  pixels(b: { x0: number; y0: number; x1: number; y1: number }, rgb: readonly [number, number, number], sel: Uint8Array | null, masked: { cov: Coverage; f: (m: number, a: number) => number } | null = null): ImageData {
    const w = b.x1 - b.x0, h = b.y1 - b.y0, img = new ImageData(w, h), out = img.data;
    const [R, G, B] = rgb;
    // (plain, the usual case: each square's part shown by the compiled loop, the same bytes)
    if (!masked && !sel && this.nativeBytes(b, rgb, out)) return img;
    for (let y = b.y0; y < b.y1; y++) {
      const ty = Math.floor(y / TILE), by = ty * TILE, brow = (y & 3) << 2;
      let o = (y - b.y0) * w * 4;
      for (let x = b.x0; x < b.x1; ) {
        const tx = Math.floor(x / TILE), bx = tx * TILE, end = Math.min(b.x1, bx + TILE);
        const t = this.tiles.get(ty * this.cols + tx);
        if (!t) {
          o += (end - x) * 4;
          x = end;
          continue;
        }
        const row = (y - by) * TILE - bx, ct = this.colours.get(ty * this.cols + tx);
        for (; x < end; x++, o += 4) {
          let a = t[row + x]!;
          if (a <= 0) continue;
          // (the masked brush's coverage changes the stroke's by its mode, as the original masks the stroke)
          if (masked) a = masked.f(masked.cov.at(x, y), a);
          if (sel) a *= sel[y * this.width + x]! / 255;
          const v = Math.floor(a * 255 + BAYER[brow + (x & 3)]!);
          if (v <= 0) continue;
          if (ct) {
            const c = (row + x) * 3;
            out[o] = ct[c]!;
            out[o + 1] = ct[c + 1]!;
            out[o + 2] = ct[c + 2]!;
          } else {
            out[o] = R;
            out[o + 1] = G;
            out[o + 2] = B;
          }
          out[o + 3] = v > 255 ? 255 : v;
        }
      }
    }
    return img;
  }

  /** `pixels` with no mask and no selection, a square at a time by the compiled loop; false when it cannot (`out` is then left to it). */
  private nativeBytes(b: { x0: number; y0: number; x1: number; y1: number }, rgb: readonly [number, number, number], out: Uint8ClampedArray): boolean {
    const w = b.x1 - b.x0;
    for (let ty = Math.floor(b.y0 / TILE); ty * TILE < b.y1; ty++)
      for (let tx = Math.floor(b.x0 / TILE); tx * TILE < b.x1; tx++) {
        const t = this.tiles.get(ty * this.cols + tx);
        if (!t) continue;
        const bx = tx * TILE, by = ty * TILE;
        const xa = Math.max(b.x0, bx), ya = Math.max(b.y0, by), xb = Math.min(b.x1, bx + TILE), yb = Math.min(b.y1, by + TILE);
        if (!nativeCoverBytes(t, this.colours.get(ty * this.cols + tx), rgb, TILE, bx, by, xa, ya, xb, yb, out, w, b.x0, b.y0)) {
          out.fill(0);
          return false;
        }
      }
    return true;
  }

  /** Coverage worked out elsewhere (the graphics card), `w` per row, laid over the box as it is. */
  put(b: { x0: number; y0: number; x1: number; y1: number }, v: Float32Array): void {
    const w = b.x1 - b.x0;
    for (let y = b.y0; y < b.y1; y++) {
      const ty = Math.floor(y / TILE), by = ty * TILE;
      for (let x = b.x0; x < b.x1; ) {
        const tx = Math.floor(x / TILE), bx = tx * TILE, end = Math.min(b.x1, bx + TILE);
        let o = (y - b.y0) * w + (x - b.x0), any = false;
        for (let i = x; i < end; i++) if (v[o + i - x]! > 0) (any = true);
        if (any || this.tiles.has(ty * this.cols + tx)) {
          const t = this.tile(tx, ty), row = (y - by) * TILE - bx;
          for (; x < end; x++, o++) t[row + x] = v[o]!;
        } else x = end;
      }
    }
  }

  /** The coverage at a pixel (0 where the stroke has not been). */
  at(x: number, y: number): number {
    const t = this.tiles.get(Math.floor(y / TILE) * this.cols + Math.floor(x / TILE));
    return t ? t[(y % TILE) * TILE + (x % TILE)]! : 0;
  }

  /** Let every square go (the stroke ended). */
  clear(): void {
    this.tiles.clear();
    this.colours.clear();
  }
  get squares(): number {
    return this.tiles.size;
  }
}

/** "#rrggbb" as numbers. */
export const rgbOf = (hex: string): [number, number, number] => {
  const n = parseInt(hex.slice(1, 7), 16) || 0;
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};

/**
 * The selection's edge as lines (x1, y1, x2, y2 …, in painting px): marching squares over the alpha at half coverage, each crossing
 * placed between the two pixels by their alpha, so an antialiased selection gets a smooth edge. Drawn as marching ants at the screen's
 * own sharpness at any zoom.
 */
export function outline(a: Uint8Array, w: number, h: number): Float32Array {
  const out: number[] = [];
  const T = 127.5;
  const at = (x: number, y: number): number => (x < 0 || y < 0 || x >= w || y >= h ? 0 : a[y * w + x]!);
  const cross = (va: number, vb: number): number => (va === vb ? 0.5 : (T - va) / (vb - va));
  // (cells between pixel centres, one ring outside the painting so an edge at its border closes)
  for (let y = -1; y < h; y++) {
    for (let x = -1; x < w; x++) {
      const tl = at(x, y), tr = at(x + 1, y), br = at(x + 1, y + 1), bl = at(x, y + 1);
      const c = (tl > T ? 8 : 0) | (tr > T ? 4 : 0) | (br > T ? 2 : 0) | (bl > T ? 1 : 0);
      if (c === 0 || c === 15) continue;
      const cx = x + 0.5, cy = y + 0.5;
      const top = (): [number, number] => [cx + cross(tl, tr), cy];
      const right = (): [number, number] => [cx + 1, cy + cross(tr, br)];
      const bottom = (): [number, number] => [cx + cross(bl, br), cy + 1];
      const left = (): [number, number] => [cx, cy + cross(tl, bl)];
      const seg = (p: [number, number], q: [number, number]): void => void out.push(p[0], p[1], q[0], q[1]);
      switch (c) {
        case 1: case 14: seg(left(), bottom()); break;
        case 2: case 13: seg(bottom(), right()); break;
        case 3: case 12: seg(left(), right()); break;
        case 4: case 11: seg(top(), right()); break;
        case 6: case 9: seg(top(), bottom()); break;
        case 7: case 8: seg(left(), top()); break;
        case 5: seg(left(), top()); seg(bottom(), right()); break;
        case 10: seg(top(), right()); seg(left(), bottom()); break;
      }
    }
  }
  return Float32Array.from(out);
}

/** The edge's lines joined end to end into paths (so dashes run along the edge), as a Path2D. */
export function edgePath(seg: Float32Array): Path2D {
  const key = (x: number, y: number): string => `${Math.round(x * 64)},${Math.round(y * 64)}`;
  const n = seg.length / 4, used = new Uint8Array(n), ends = new Map<string, number[]>();
  for (let i = 0; i < n; i++)
    for (const e of [0, 1]) {
      const k = key(seg[i * 4 + e * 2]!, seg[i * 4 + e * 2 + 1]!);
      const l = ends.get(k);
      if (l) l.push(i);
      else ends.set(k, [i]);
    }
  const path = new Path2D();
  for (let s = 0; s < n; s++) {
    if (used[s]) continue;
    used[s] = 1;
    path.moveTo(seg[s * 4]!, seg[s * 4 + 1]!);
    let x = seg[s * 4 + 2]!, y = seg[s * 4 + 3]!;
    path.lineTo(x, y);
    for (;;) {
      const next = ends.get(key(x, y))?.find((j) => !used[j]);
      if (next === undefined) break;
      used[next] = 1;
      const fwd = key(seg[next * 4]!, seg[next * 4 + 1]!) === key(x, y);
      x = seg[next * 4 + (fwd ? 2 : 0)]!;
      y = seg[next * 4 + (fwd ? 3 : 1)]!;
      path.lineTo(x, y);
    }
  }
  return path;
}
