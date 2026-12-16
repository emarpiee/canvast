/**
 * The surface of a material over what an object is filled with (noise, paper, canvas, wool, denim, leather): a tile of lights and darks made
 * once from a seed, laid over the object's own pixels and turned with it. A share of the object's size, so it grows with it at any zoom.
 */
import type { Adjust, SurfaceKind } from "../doc/adjust";

const TILE = 256;
const KEEP = 24;
const tiles = new Map<string, HTMLCanvasElement>();

/** Numbers 0 to 1 from a seed, the same every time. */
const random = (seed: number): (() => number) => {
  let s = (Math.imul(seed + 1, 0x9e3779b1) ^ 0x5bd1e995) >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

/** Smooth noise of `nx` by `ny` bumps over the tile, -1 to 1, that meets itself at the tile's edges. */
function bumps(rnd: () => number, nx: number, ny: number): (x: number, y: number) => number {
  const g = Float32Array.from({ length: nx * ny }, () => rnd() * 2 - 1);
  return (x, y) => {
    const u = (x / TILE) * nx, v = (y / TILE) * ny, i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j, p = a * a * (3 - 2 * a), q = b * b * (3 - 2 * b);
    const at = (m: number, n: number): number => g[(n % ny) * nx + (m % nx)]!;
    return (at(i, j) * (1 - p) + at(i + 1, j) * p) * (1 - q) + (at(i, j + 1) * (1 - p) + at(i + 1, j + 1) * p) * q;
  };
}

/** How light (over 0) or dark each point of the tile is, about -1 to 1. Every kind repeats without a seam. */
export function surfaceHeights(kind: SurfaceKind, seed: number): Float32Array {
  const rnd = random(seed), out = new Float32Array(TILE * TILE), each = (f: (x: number, y: number) => number): void => { for (let y = 0; y < TILE; y++) for (let x = 0; x < TILE; x++) out[y * TILE + x] = f(x, y); };
  const turn = (v: number, n: number): number => Math.cos((v / TILE) * n * 2 * Math.PI);
  if (kind === "noise") {
    const fine = bumps(rnd, 256, 256), soft = bumps(rnd, 100, 100);
    each((x, y) => fine(x, y) * 0.7 + soft(x, y) * 0.5);
  } else if (kind === "paper") {
    const a = bumps(rnd, 12, 12), b = bumps(rnd, 40, 40), c = bumps(rnd, 90, 90), d = bumps(rnd, 200, 200);
    each((x, y) => a(x, y) * 0.05 + b(x, y) * 0.1 + c(x, y) * 0.3 + d(x, y) * 0.4);
  } else if (kind === "canvas") {
    // threads over and under each other, none quite as thick as the next
    const N = 32, thick = bumps(rnd, 64, 4), other = bumps(rnd, 4, 64), fuzz = bumps(rnd, 180, 180);
    each((x, y) => {
      const i = Math.floor((x / TILE) * N), j = Math.floor((y / TILE) * N), over = (i + j) % 2 === 0, u = ((x / TILE) * N) % 1, v = ((y / TILE) * N) % 1;
      const across = over ? v : u, along = over ? u : v, round = Math.sin(across * Math.PI);
      return round * (0.55 + 0.45 * Math.sin(along * Math.PI)) * 1.5 - 0.85 + (over ? other(x, y) : thick(x, y)) * 0.25 + fuzz(x, y) * 0.2;
    });
  } else if (kind === "denim") {
    // steep diagonal ribs, with lighter threads showing here and there
    const along = bumps(rnd, 128, 10), fleck = bumps(rnd, 120, 24), fuzz = bumps(rnd, 200, 200);
    each((x, y) => Math.cos(((x * 2 + y) / TILE) * 32 * Math.PI) * 0.5 + Math.max(0, fleck(x, y) - 0.35) * 1.1 + along(x, y) * 0.3 + fuzz(x, y) * 0.25 + turn(x, 128) * 0.1 - 0.05);
  } else if (kind === "wool") {
    // short curled fibres lying every way, over soft clumps
    const clump = bumps(rnd, 30, 30), fuzz = bumps(rnd, 150, 150);
    for (let n = 0; n < 2600; n++) {
      let x = rnd() * TILE, y = rnd() * TILE, way = rnd() * 2 * Math.PI;
      const bend = (rnd() - 0.5) * 0.35, light = (rnd() - 0.45) * 0.9;
      for (let k = 0; k < 18; k++) {
        const i = (Math.floor(y + TILE) % TILE) * TILE + (Math.floor(x + TILE) % TILE);
        out[i] = out[i]! * 0.5 + light * Math.sin(((k + 1) / 19) * Math.PI);
        x = (x + Math.cos(way) + TILE) % TILE, y = (y + Math.sin(way) + TILE) % TILE, way += bend;
      }
    }
    each((x, y) => out[y * TILE + x]! * 0.75 + clump(x, y) * 0.05 + fuzz(x, y) * 0.3);
  } else {
    // leather: small raised cells with creases between them
    const N = 22, px: number[] = [], py: number[] = [], fine = bumps(rnd, 120, 120), broad = bumps(rnd, 8, 8);
    for (let i = 0; i < N * N; i++) px.push((i % N) + 0.15 + rnd() * 0.7), py.push(Math.floor(i / N) + 0.15 + rnd() * 0.7);
    each((x, y) => {
      const u = (x / TILE) * N, v = (y / TILE) * N, ci = Math.floor(u), cj = Math.floor(v);
      let a = 9, b = 9;
      for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) {
        const m = (ci + i + N) % N, n = (cj + j + N) % N, k = n * N + m, d = Math.hypot(px[k]! - m + ci + i - u, py[k]! - n + cj + j - v);
        if (d < a) (b = a), (a = d);
        else if (d < b) b = d;
      }
      const edge = Math.min(1, (b - a) / 0.3);
      return edge * (0.5 - a * 0.35) - (1 - edge) * 0.95 + fine(x, y) * 0.12 + broad(x, y) * 0.15;
    });
  }
  return out;
}

function tile(kind: SurfaceKind, seed: number): HTMLCanvasElement | null {
  const key = `${kind}|${seed}`, hit = tiles.get(key);
  if (hit) return hit;
  const c = document.createElement("canvas");
  c.width = c.height = TILE;
  const g = c.getContext("2d");
  if (!g) return null;
  const h = surfaceHeights(kind, seed), img = g.createImageData(TILE, TILE);
  for (let i = 0; i < h.length; i++) {
    // (white where it is raised, black where it is low: seen on any colour, and nothing is drawn where it is even)
    img.data.fill(h[i]! > 0 ? 255 : 0, i * 4, i * 4 + 3);
    img.data[i * 4 + 3] = 255 * Math.min(1, Math.abs(h[i]!));
  }
  g.putImageData(img, 0, 0);
  tiles.set(key, c);
  if (tiles.size > KEEP) tiles.delete(tiles.keys().next().value!);
  return c;
}

/** How wide (px) one tile of the surface is, for a Size (1 to 100) on an object `ref` px across: at 100 as wide as the object. */
export const surfacePx = (size: number | undefined, ref: number): number => ((size || 30) / 100) * ref;

/** The surface over what is drawn on `c`, only where something is. `at`: the object's corner there (px); `turn`: how far it is turned (radians). */
export function surfaceInto(c: HTMLCanvasElement, a: Adjust, ref: number, at: { x: number; y: number } = { x: 0, y: 0 }, turn = 0): void {
  if (!a.surfaceStrength) return;
  const wide = surfacePx(a.surfaceSize, ref);
  if (!(wide >= 24 && wide < 1e6)) return; // (so far out that only its even tone, none, would be seen)
  const g = c.getContext("2d"), t = tile(a.surface ?? "noise", a.surfaceSeed ?? 0), pat = g && t && g.createPattern(t, "repeat");
  if (!g || !pat) return;
  pat.setTransform(new DOMMatrix().translate(at.x, at.y).rotate((turn * 180) / Math.PI).scale(wide / TILE));
  g.save();
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.globalCompositeOperation = "source-atop";
  g.globalAlpha = Math.min(1, a.surfaceStrength / 100) * 0.7;
  g.imageSmoothingQuality = "high";
  g.fillStyle = pat;
  g.fillRect(0, 0, c.width, c.height);
  g.restore();
}

/** One tile of a surface as a PNG's data URL, for a file that repeats it; null without a page to make it on. */
export const surfaceTile = (a: Adjust): string | null => (typeof document === "undefined" ? null : (tile(a.surface ?? "noise", a.surfaceSeed ?? 0)?.toDataURL("image/png") ?? null));
