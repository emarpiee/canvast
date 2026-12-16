/** Px as print or film shows them, in place: dots, hatched lines, film grain, inks a little apart. Pure. What was clear stays clear. */
export type PrintLook = "halftone" | "hatching" | "film" | "shift";
export const PRINT_LOOKS: readonly PrintLook[] = ["halftone", "hatching", "film", "shift"];
export interface PrintOptions { /** One dot or line to the next, px. */ readonly size: number; /** Degrees. */ readonly angle: number; /** 0 to 1. */ readonly strength: number; /** Dots or lines of one ink on one paper, in place of the picture's own colours. */ readonly ink?: readonly [number, number, number]; readonly paper?: readonly [number, number, number]; readonly seed: number }

const hash = (x: number, y: number, seed: number): number => { let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(seed + 1, 2147483647); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
const soft = (v: number): number => Math.min(1, Math.max(0, v));

export function printLook(d: Uint8ClampedArray, w: number, h: number, look: PrintLook, o: PrintOptions): void {
  const was = d.slice(), k = soft(o.strength), size = Math.max(2, o.size), a = (o.angle * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a);
  const at = (x: number, y: number): number => (Math.min(h - 1, Math.max(0, Math.round(y))) * w + Math.min(w - 1, Math.max(0, Math.round(x)))) * 4;
  /** How dark it is round a place, 0 (white, or nothing there) to 1, for one ink (0 to 2) or all (3). */
  const dark = (x: number, y: number, ink: number): number => { const i = at(x, y), see = was[i + 3]! / 255, v = ink < 3 ? was[i + ink]! : 0.3 * was[i]! + 0.59 * was[i + 1]! + 0.11 * was[i + 2]!; return (1 - v / 255) * see; };
  const put = (i: number, rgb: readonly number[]): void => { for (let n = 0; n < 3; n++) d[i + n] = was[i + n]! + (rgb[n]! - was[i + n]!) * k; };
  if (look === "shift") {
    const dx = c * size, dy = s * size;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = (y * w + x) * 4, p = at(x - dx, y - dy), q = at(x + dx, y + dy), see = Math.max(was[i + 3]!, was[p + 3]!, was[q + 3]!), on = (j: number, n: number): number => (was[j + 3]! ? was[j + n]! : 255); put(i, [on(p, 0), on(i, 1), on(q, 2)]); d[i + 3] = was[i + 3]! + (see - was[i + 3]!) * k; }
    return;
  }
  if (look === "film") {
    // (coarser in the middle tones, as on film; a little warm in the lights and lifted in the darks)
    const g = size / 2;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      if (!was[i + 3]) continue;
      const u = x / g, v = y / g, x0 = Math.floor(u), y0 = Math.floor(v), p = u - x0, q = v - y0, n = (hash(x0, y0, o.seed) * (1 - p) + hash(x0 + 1, y0, o.seed) * p) * (1 - q) + (hash(x0, y0 + 1, o.seed) * (1 - p) + hash(x0 + 1, y0 + 1, o.seed) * p) * q - 0.5;
      const l = (0.3 * was[i]! + 0.59 * was[i + 1]! + 0.11 * was[i + 2]!) / 255, grain = n * 110 * (0.35 + 2.6 * l * (1 - l));
      put(i, [was[i]! * 0.93 + 14 + grain + l * 8, was[i + 1]! * 0.93 + 12 + grain, was[i + 2]! * 0.9 + 14 + grain]);
    }
    return;
  }
  const paper = o.paper ?? [255, 255, 255];
  /** How much of a place one ink covers (0 to 1), soft over about a px. */
  const dots = (x: number, y: number, way: number, ink: number): number => {
    const cw = Math.cos(way), sw = Math.sin(way), u = (x * cw + y * sw) / size, v = (-x * sw + y * cw) / size, i = Math.floor(u) + 0.5, j = Math.floor(v) + 0.5;
    const mx = (i * cw - j * sw) * size, my = (i * sw + j * cw) * size, r = Math.sqrt(dark(mx, my, ink) / Math.PI) * 1.12;
    return soft((r - Math.hypot(u - i, v - j)) * size + 0.5);
  };
  const lines = (x: number, y: number): number => {
    // (more ways of lines the darker it is)
    let cover = 0;
    const t = dark(x, y, 3);
    for (const [turn, from] of [[0, 0.12], [Math.PI / 2, 0.45], [Math.PI / 4, 0.72]] as const) {
      const n = soft((t - from) / (1 - from));
      if (n <= 0) continue;
      const v = (-x * Math.sin(a + turn) + y * Math.cos(a + turn)) / size, off = Math.abs(v - Math.floor(v) - 0.5);
      cover = Math.max(cover, soft(((0.1 + n * 0.28) - off) * size + 0.5));
    }
    return cover;
  };
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = (y * w + x) * 4;
    if (look === "hatching") { const n = lines(x, y), ink = o.ink ?? [24, 24, 28]; put(i, paper.map((p, m) => p + (ink[m]! - p) * n)); }
    else if (o.ink) { const n = dots(x, y, a, 3); put(i, paper.map((p, m) => p + (o.ink![m]! - p) * n)); }
    else put(i, paper.map((p, m) => p * (1 - dots(x, y, a + [0.26, 1.31, 0][m]!, m)))); // (cyan, magenta and yellow, each turned its own way)
  }
}
