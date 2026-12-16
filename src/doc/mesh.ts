/**
 * A gradient mesh: a grid of points over a shape's box, each with its own colour, smooth between them in every direction (skin, folds of cloth,
 * curved metal). It is kept on a linear gradient (`LinearGradient.mesh`) whose two colours are those of its top and bottom, so whatever knows
 * nothing of it still shows something near.
 */
import { type GradientStop, type LinearGradient, type Rgba, hexOf, isColour, rgbaOf } from "./paint";

export interface Mesh {
  readonly cols: number;
  /** Row by row: [x, y, colour], x and y shares of the shape's box. */
  readonly points: ReadonlyArray<readonly [number, number, string]>;
}
export const MESH_MOST = 16;
const share = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v) && v >= -1 && v <= 2;

export function isMeshValid(v: unknown): v is Mesh {
  const m = v as { cols?: unknown; points?: unknown } | null;
  if (!m || typeof m !== "object" || !Number.isInteger(m.cols) || (m.cols as number) < 2 || (m.cols as number) > MESH_MOST || !Array.isArray(m.points)) return false;
  const rows = m.points.length / (m.cols as number);
  return Number.isInteger(rows) && rows >= 2 && rows <= MESH_MOST && m.points.every((p) => Array.isArray(p) && p.length === 3 && share(p[0]) && share(p[1]) && isColour(p[2]));
}

/** A mesh as it is asked for ({ colours: rows of colours, points?: rows of [x, y] }), as the paint it is, or what is wrong with it. */
export function meshFrom(v: Readonly<Record<string, unknown>>): LinearGradient | string {
  const colours = v["colours"] ?? v["colors"], at = v["points"], odd = Object.keys(v).find((k) => !["type", "colours", "colors", "points"].includes(k));
  if (odd) return `A mesh has no "${odd}": colours and points.`;
  const grid = (g: unknown, ok: (x: unknown) => boolean): g is unknown[][] => Array.isArray(g) && g.length >= 2 && g.length <= MESH_MOST && g.every((r) => Array.isArray(r) && r.length === (g[0] as unknown[]).length && r.length >= 2 && r.length <= MESH_MOST && r.every(ok));
  if (!grid(colours, isColour)) return `A mesh's colours are 2 to ${MESH_MOST} rows, each of as many colours (2 to ${MESH_MOST}), #rrggbb or #rrggbbaa.`;
  const rows = colours.length, cols = colours[0]!.length;
  if (at !== undefined && !(grid(at, (p) => Array.isArray(p) && p.length === 2 && p.every(share)) && at.length === rows && at[0]!.length === cols)) return "A mesh's points are as many rows and columns of [x, y] as its colours, 0 to 1 over the shape's box (-1 to 2 at most).";
  const points = colours.flatMap((r, j) => r.map((c, i): [number, number, string] => { const p = at ? (at as number[][][])[j]![i]! : [i / (cols - 1), j / (rows - 1)]; return [p[0]!, p[1]!, (c as string).toLowerCase()]; }));
  return meshPaint({ cols, points });
}

export function meshPaint(mesh: Mesh): LinearGradient {
  const mean = (l: Mesh["points"]): string => { const s = [0, 0, 0, 0]; for (const p of l) { const c = rgbaOf(p[2]); s[0]! += c[0] * c[3], s[1]! += c[1] * c[3], s[2]! += c[2] * c[3], s[3]! += c[3]; } return s[3] ? hexOf([s[0]! / s[3]!, s[1]! / s[3]!, s[2]! / s[3]!, s[3]! / l.length] as unknown as Rgba) : "#00000000"; };
  const stops: GradientStop[] = [{ o: 0, c: mean(mesh.points.slice(0, mesh.cols)) }, { o: 1, c: mean(mesh.points.slice(-mesh.cols)) }];
  return { type: "linear", x0: 0.5, y0: 0, x1: 0.5, y1: 1, stops, mesh };
}

/** Between four values one after the other, `t` from the second to the third, passing through both (Catmull-Rom). */
export const through = (a: number, b: number, c: number, d: number, t: number): number => b + 0.5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a)));
/** How many pieces each side of a cell is drawn in. */
const FINE = 10;

/** The mesh over its whole box as `w` by `h` px, red, green, blue and opacity; what its points leave out is clear. */
export function meshPixels(m: Mesh, w: number, h: number): Uint8ClampedArray<ArrayBuffer> {
  const { cols } = m, rows = m.points.length / cols, flat = m.points.map(([x, y, c]) => { const k = rgbaOf(c); return [x * w, y * h, k[0] * k[3], k[1] * k[3], k[2] * k[3], k[3]]; });
  // (past an edge the grid goes on as it was going, so it ends exactly on its outer points)
  const node = (i: number, j: number, k: number): number => {
    if (i < 0) return 2 * node(0, j, k) - node(1, j, k);
    if (i >= cols) return 2 * node(cols - 1, j, k) - node(cols - 2, j, k);
    if (j < 0) return 2 * node(i, 0, k) - node(i, 1, k);
    if (j >= rows) return 2 * node(i, rows - 1, k) - node(i, rows - 2, k);
    return flat[j * cols + i]![k]!;
  };
  const nx = (cols - 1) * FINE + 1, ny = (rows - 1) * FINE + 1, fine = new Float64Array(nx * ny * 6);
  for (let b = 0; b < ny; b++) for (let a = 0; a < nx; a++) {
    const i = Math.min(cols - 2, Math.floor(a / FINE)), j = Math.min(rows - 2, Math.floor(b / FINE)), s = a / FINE - i, t = b / FINE - j;
    for (let k = 0; k < 6; k++) {
      const row = (q: number): number => through(node(i - 1, q, k), node(i, q, k), node(i + 1, q, k), node(i + 2, q, k), s);
      fine[(b * nx + a) * 6 + k] = through(row(j - 1), row(j), row(j + 1), row(j + 2), t);
    }
  }
  const out = new Uint8ClampedArray(w * h * 4);
  const corner = (p: number, q: number, r: number): void => {
    const [P, Q, R] = [p * 6, q * 6, r * 6], [x0, y0, x1, y1, x2, y2] = [fine[P]!, fine[P + 1]!, fine[Q]!, fine[Q + 1]!, fine[R]!, fine[R + 1]!], area = (x1 - x0) * (y2 - y0) - (x2 - x0) * (y1 - y0);
    if (!area) return;
    for (let y = Math.max(0, Math.ceil(Math.min(y0, y1, y2) - 0.5)); y < Math.min(h, Math.max(y0, y1, y2) + 0.5); y++) for (let x = Math.max(0, Math.ceil(Math.min(x0, x1, x2) - 0.5)); x < Math.min(w, Math.max(x0, x1, x2) + 0.5); x++) {
      const X = x + 0.5, Y = y + 0.5, v = ((X - x0) * (y2 - y0) - (x2 - x0) * (Y - y0)) / area, u = ((x1 - x0) * (Y - y0) - (X - x0) * (y1 - y0)) / area, e = 1e-6;
      if (v < -e || u < -e || v + u > 1 + e) continue;
      const of = (k: number): number => fine[P + k]! * (1 - v - u) + fine[Q + k]! * v + fine[R + k]! * u, a = Math.min(1, Math.max(0, of(5))), i = (y * w + x) * 4;
      out[i] = a ? of(2) / a : 0, out[i + 1] = a ? of(3) / a : 0, out[i + 2] = a ? of(4) / a : 0, out[i + 3] = a * 255;
    }
  };
  for (let b = 0; b + 1 < ny; b++) for (let a = 0; a + 1 < nx; a++) { const p = b * nx + a; corner(p, p + 1, p + nx); corner(p + 1, p + nx + 1, p + nx); }
  return out;
}
