import { simplifySub } from "../doc/fit-curve";
import { NODE, type SubPath } from "../doc/path";
import { extractPalette } from "./extract-palette";
import { nodesAt, outlines, unstepped } from "./trace-colours";

/** Shapes and lines read from a picture's px: one thing in it as a closed outline, and its contours as open lines. Pure. */

type Rgb = readonly [number, number, number];
const rgbOf = (c: string): Rgb => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16)) as unknown as Rgb;
/** How far apart two colours look (the eye's weights), 0 to about 765. */
const apart = (d: Uint8ClampedArray, i: number, c: Rgb): number => Math.sqrt(2 * (d[i]! - c[0]) ** 2 + 4 * (d[i + 1]! - c[1]) ** 2 + 3 * (d[i + 2]! - c[2]) ** 2);

/** The px connected to `from` among those that are 1, made `mark`: how many. */
function flood(px: Uint8Array, w: number, from: number, mark: number): number {
  const todo = [from];
  let n = 0;
  px[from] = mark;
  const on = (j: number): void => { if (px[j] === 1) (px[j] = mark), todo.push(j); };
  while (todo.length) {
    const i = todo.pop()!, x = i % w;
    n++;
    if (x > 0) on(i - 1);
    if (x < w - 1) on(i + 1);
    on(i - w);
    on(i + w);
  }
  return n;
}

/** The thing around a point: the px connected to it whose colour is within `tolerance` (0 to 100) of the colour there. */
export function thingAt(d: Uint8ClampedArray, w: number, h: number, x: number, y: number, tolerance: number): Uint8Array {
  const sum = [0, 0, 0], inside = new Uint8Array(w * h);
  let n = 0;
  for (let b = Math.max(0, y - 1); b <= Math.min(h - 1, y + 1); b++) for (let a = Math.max(0, x - 1); a <= Math.min(w - 1, x + 1); a++) { const i = (b * w + a) * 4; if (d[i + 3]! < 128) continue; n++; for (let k = 0; k < 3; k++) sum[k]! += d[i + k]!; }
  if (!n) return inside;
  const c = sum.map((v) => v / n) as unknown as Rgb, most = Math.max(1, tolerance * 7.65);
  for (let i = 0; i < inside.length; i++) inside[i] = d[i * 4 + 3]! >= 128 && apart(d, i * 4, c) <= most ? 1 : 0;
  inside[y * w + x] = 1;
  flood(inside, w, y * w + x, 2);
  return inside.map((v) => (v === 2 ? 1 : 0));
}

/** The thing in the middle of a picture: the px nearer in colour to what is in its middle than to what runs round its edge, its largest piece. */
export function thingIn(d: Uint8ClampedArray, w: number, h: number): Uint8Array {
  const rim = Math.max(1, Math.round(Math.min(w, h) * 0.04)), taken = (keep: (x: number, y: number) => boolean): Rgb[] => {
    const px: number[] = [];
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (keep(x, y)) { const i = (y * w + x) * 4; px.push(d[i]!, d[i + 1]!, d[i + 2]!, d[i + 3]!); }
    return extractPalette(Uint8ClampedArray.from(px), 8).map(rgbOf);
  };
  const back = taken((x, y) => x < rim || y < rim || x >= w - rim || y >= h - rim), inside = new Uint8Array(w * h);
  let front = taken((x, y) => Math.abs(x / w - 0.5) < 0.2 && Math.abs(y / h - 0.5) < 0.2);
  const near = (i: number, list: readonly Rgb[]): number => list.reduce((m, c) => Math.min(m, apart(d, i, c)), Infinity);
  // (what was found tells its colours better than its middle alone: twice is enough)
  for (let round = 0; round < 3; round++) {
    for (let i = 0; i < inside.length; i++) inside[i] = d[i * 4 + 3]! >= 128 && near(i * 4, front) < near(i * 4, back) ? 1 : 0;
    if (round < 2) { const found = taken((x, y) => inside[y * w + x] === 1 && x >= rim && y >= rim && x < w - rim && y < h - rim); if (found.length) front = found; }
  }
  let at = -1, most = 0;
  const left = inside.slice();
  for (let i = 0; i < left.length; i++) if (left[i] === 1) { const n = flood(left, w, i, 2); if (n > most) (most = n), (at = i); }
  if (at < 0) return inside;
  flood(inside, w, at, 2);
  return inside.map((v) => (v === 2 ? 1 : 0));
}

/** Px that are in, as smooth closed outlines: the largest first; its holes too when asked for. `smooth`: how many px it may stray, for fewer nodes. */
export function outlineOf(mask: Uint8Array, w: number, h: number, smooth: number, holes: boolean): SubPath[] {
  // (each px as most of those round it are: no crumbs along a soft edge)
  let m = mask;
  for (let round = 0; round < 2; round++) {
    const next = new Uint8Array(m.length);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      let n = 0, of = 0;
      for (let b = Math.max(0, y - 1); b <= Math.min(h - 1, y + 1); b++) for (let a = Math.max(0, x - 1); a <= Math.min(w - 1, x + 1); a++) (of++), (n += m[b * w + a]!);
      next[y * w + x] = n * 2 > of ? 1 : 0;
    }
    m = next;
  }
  const all = outlines((x, y) => x >= 0 && y >= 0 && x < w && y < h && m[y * w + x] === 1, w, h, (w * h) / 4000, smooth);
  const area = (s: SubPath): number => { let t = 0; const n = s.n.length; for (let i = 0; i < n; i += NODE) t += s.n[i]! * s.n[(i + NODE + 1) % n]! - s.n[(i + NODE) % n]! * s.n[i + 1]!; return Math.abs(t); };
  all.sort((a, b) => area(b) - area(a));
  return holes ? all : all.slice(0, 1);
}

/** The main contours of a picture as open lines (Canny): `detail` 0 (only the strongest) to 1; lines shorter than `least` px are left out. */
export function contoursOf(d: Uint8ClampedArray, w: number, h: number, detail: number, least: number, tol = 0.9): SubPath[] {
  const N = w * h, size = new Float32Array(N), gx = new Float32Array(N), gy = new Float32Array(N), sigma = 2.2 - detail * 1.2, r = Math.ceil(sigma * 2.5);
  const kernel = Array.from({ length: 2 * r + 1 }, (_, i) => Math.exp(-((i - r) ** 2) / (2 * sigma * sigma))), total = kernel.reduce((a, b) => a + b, 0);
  for (let k = 0; k < 3; k++) {
    // (one colour channel at a time, on white where nothing is: two colours as bright as each other have an edge too)
    const a = new Float32Array(N), b = new Float32Array(N);
    for (let i = 0; i < N; i++) { const o = d[i * 4 + 3]! / 255; a[i] = d[i * 4 + k]! * o + 255 * (1 - o); }
    for (const [from, to, dx, dy] of [[a, b, 1, 0], [b, a, 0, 1]] as const) for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      let s = 0;
      for (let j = -r; j <= r; j++) s += kernel[j + r]! * from[Math.min(h - 1, Math.max(0, y + j * dy)) * w + Math.min(w - 1, Math.max(0, x + j * dx))]!;
      to[y * w + x] = s / total;
    }
    for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
      const i = y * w + x, u = a[i - w + 1]! + 2 * a[i + 1]! + a[i + w + 1]! - a[i - w - 1]! - 2 * a[i - 1]! - a[i + w - 1]!, v = a[i + w - 1]! + 2 * a[i + w]! + a[i + w + 1]! - a[i - w - 1]! - 2 * a[i - w]! - a[i - w + 1]!, g = Math.hypot(u, v);
      if (g > size[i]!) (size[i] = g), (gx[i] = u), (gy[i] = v);
    }
  }
  const ridge = new Float32Array(N), seen: number[] = [];
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
    const i = y * w + x, g = size[i]!;
    if (g < 8) continue;
    const t = Math.abs(gx[i]!), q = Math.abs(gy[i]!), step = q < t * 0.4142 ? 1 : t < q * 0.4142 ? w : gx[i]! * gy[i]! > 0 ? w + 1 : w - 1;
    if (g >= size[i - step]! && g > size[i + step]!) (ridge[i] = g), seen.push(g);
  }
  if (!seen.length) return [];
  seen.sort((a, b) => a - b);
  const strong = Math.max(24, seen[Math.floor(seen.length * 0.98)]! * (0.55 - 0.42 * detail)), weak = strong * 0.4, left = new Uint8Array(N);
  // (a faint part of a strong line stays with it)
  const todo: number[] = [], round = [-w - 1, -w, -w + 1, -1, 1, w - 1, w, w + 1];
  for (let i = 0; i < N; i++) if (ridge[i]! >= strong) (left[i] = 1), todo.push(i);
  while (todo.length) { const i = todo.pop()!; for (const s of round) if (ridge[i + s]! >= weak && !left[i + s]) (left[i + s] = 1), todo.push(i + s); }
  const next = (i: number, way: number): number => {
    // (straight on before a turn, and never sharply back)
    let best = 0, at = -2;
    for (const s of round) {
      if (!left[i + s]) continue;
      const sx = ((s + w + 1 + w) % w) - 1, sy = Math.round((s - sx) / w), wx = way ? ((way + w + 1 + w) % w) - 1 : 0, wy = way ? Math.round((way - wx) / w) : 0, on = way ? (sx * wx + sy * wy) / (Math.hypot(sx, sy) * Math.hypot(wx, wy)) : -Math.hypot(sx, sy) / 2;
      if (on > at) (at = on), (best = s);
    }
    return way && at < -0.1 ? 0 : best;
  };
  const out: SubPath[] = [];
  for (let i = 0; i < N; i++) {
    if (!left[i]) continue;
    left[i] = 0;
    const line = [i], walk = (from: number, way: number, add: (j: number) => void): void => { for (let j = from, s = next(j, way); s; s = next(j, s)) (j += s), (left[j] = 0), add(j); };
    walk(i, 0, (j) => void line.push(j));
    const back = line.length > 1 ? line[0]! - line[1]! : 0;
    if (back) walk(i, back, (j) => void line.unshift(j));
    if (line.length < least) continue;
    out.push(simplifySub({ closed: false, n: nodesAt(unstepped(line.flatMap((j) => [(j % w) + 0.5, Math.floor(j / w) + 0.5]), false)) }, tol));
  }
  return out;
}
