/**
 * The surface of a material over what an object is filled with (noise, paper, canvas, wool, leather, straw, wood, brick and more): a tile of lights and darks made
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
  } else if (kind === "straw") {
    // flat strands, three side by side, over and under three others
    const N = 8, S = 3, grainA = bumps(rnd, 6, 170), grainB = bumps(rnd, 170, 6), lone = Float32Array.from({ length: N * N * S }, () => rnd() - 0.5);
    each((x, y) => {
      const i = Math.floor((x / TILE) * N), j = Math.floor((y / TILE) * N), over = (i + j) % 2 === 0, u = ((x / TILE) * N) % 1, v = ((y / TILE) * N) % 1, across = over ? v : u, along = over ? u : v, k = Math.min(S - 1, Math.floor(across * S)), s = (across * S) % 1;
      return (0.35 + 0.65 * Math.sin(s * Math.PI) ** 0.5) * (0.35 + 0.65 * Math.sin(along * Math.PI) ** 0.6) * 1.5 - 0.95 + lone[(j * N + i) * S + k]! * 0.35 + (over ? grainA(x, y) : grainB(x, y)) * 0.22;
    });
  } else if (kind === "wood") {
    // long grain, drawn out and waved, with pores along it
    const wave = bumps(rnd, 3, 5), slow = bumps(rnd, 2, 9), pores = bumps(rnd, 14, 200), fine = bumps(rnd, 8, 128);
    each((x, y) => Math.sin(((y / TILE) * 9 + wave(x, y) * 0.55 + slow(x, y) * 0.5) * 2 * Math.PI) * 0.42 + fine(x, y) * 0.35 - Math.max(0, pores(x, y) - 0.45) * 1.1);
  } else if (kind === "brick") {
    // rows of bricks, each its own tone, the joints low
    const R = 8, C = 4, tone = Float32Array.from({ length: R * C }, () => rnd() - 0.5), rough = bumps(rnd, 90, 90), edge = bumps(rnd, 40, 40);
    each((x, y) => {
      const v = (y / TILE) * R, j = Math.floor(v), u = (x / TILE) * C + (j % 2) / 2, i = Math.floor(u) % C, dx = Math.min(u % 1, 1 - (u % 1)) / C, dy = Math.min(v % 1, 1 - (v % 1)) / R, d = Math.min(dx, dy) * TILE + edge(x, y) * 0.9;
      return d < 1.6 ? -0.85 + rough(x, y) * 0.15 : Math.min(1, (d - 1.6) / 2) * (0.15 + tone[j * C + i]! * 0.7) + rough(x, y) * 0.3;
    });
  } else if (kind === "concrete") {
    const a = bumps(rnd, 5, 5), b = bumps(rnd, 18, 18), c = bumps(rnd, 170, 170), holes = bumps(rnd, 44, 44);
    each((x, y) => a(x, y) * 0.25 + b(x, y) * 0.22 + c(x, y) * 0.25 - Math.max(0, holes(x, y) - 0.62) * 3);
  } else if (kind === "metal") {
    const long = bumps(rnd, 3, 256), short = bumps(rnd, 12, 200), sheen = bumps(rnd, 1, 4);
    each((x, y) => long(x, y) * 0.5 + short(x, y) * 0.3 + sheen(x, y) * 0.3);
  } else if (kind === "rust") {
    const a = bumps(rnd, 6, 6), b = bumps(rnd, 16, 16), c = bumps(rnd, 50, 50), d = bumps(rnd, 180, 180);
    each((x, y) => { const t = a(x, y) * 0.6 + b(x, y) * 0.5 + c(x, y) * 0.3; return (t > 0 ? -0.55 - t * 0.3 : 0.15) + c(x, y) * 0.35 + d(x, y) * 0.35; });
  } else if (kind === "marble") {
    // thin dark veins where a folded wave crosses nothing
    const a = bumps(rnd, 3, 3), b = bumps(rnd, 7, 7), c = bumps(rnd, 18, 18), soft = bumps(rnd, 4, 4);
    each((x, y) => { const t = Math.abs(Math.sin(((x + y) / TILE + a(x, y) * 0.8 + b(x, y) * 0.35 + c(x, y) * 0.1) * 2 * Math.PI)); return 0.22 + soft(x, y) * 0.2 - Math.max(0, 1 - t * 5) * 0.95 - Math.max(0, 1 - t * 1.6) * 0.25; });
  } else if (kind === "water") {
    // light drawn together in a net of bright lines
    const a = bumps(rnd, 5, 7), b = bumps(rnd, 9, 12), c = bumps(rnd, 6, 9);
    each((x, y) => { const t = 1 - Math.abs(a(x, y) * 0.7 + b(x, y) * 0.5), u = 1 - Math.abs(c(x, y) * 0.8 - b(x, y) * 0.4); return t ** 9 * 0.8 + u ** 12 * 0.5 - 0.35; });
  } else {
    // leather: small raised cells with creases between them; skin: far finer and softer ones, with pores
    const N = kind === "skin" ? 44 : 22, px: number[] = [], py: number[] = [], fine = bumps(rnd, 120, 120), broad = bumps(rnd, 8, 8);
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
      if (kind === "skin") return edge * 0.22 - (1 - edge) * 0.3 - Math.max(0, 0.16 - a) * 2.4 * (px[cj * N + ci]! % 1 > 0.5 ? 1 : 0) + fine(x, y) * 0.1 + broad(x, y) * 0.12;
      return edge * (0.5 - a * 0.35) - (1 - edge) * 0.95 + fine(x, y) * 0.12 + broad(x, y) * 0.15;
    });
  }
  // (neither lighter nor darker in all; the first ones are as they were)
  if (!["noise", "paper", "canvas", "wool", "denim", "leather"].includes(kind)) { const mean = out.reduce((p, q) => p + q, 0) / out.length; for (let i = 0; i < out.length; i++) out[i]! -= mean; }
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
