/**
 * The grain of a pencil's or a crayon's line (doc/pen-line.ts): its colour through a tile of noise that lies still on the canvas, so it is
 * as fine beside the line at every zoom. Too small to see, or too far in for the canvas to place, it is the line's even tone.
 */
import * as D from "../core/dyadic";
import type { PathObject } from "../doc/model";
import { type SubPath, NODE } from "../doc/path";
import type { Projection } from "./projection";

const TILE = 128;
const tiles = new Map<string, HTMLCanvasElement>();

/** How much of the colour shows on average: what the even tone is. */
const TONE = { fine: 0.62, coarse: 0.6 };

function tile(colour: string, coarse: boolean): HTMLCanvasElement | null {
  const key = `${colour}|${coarse}`, hit = tiles.get(key);
  if (hit) return hit;
  const c = document.createElement("canvas");
  c.width = c.height = TILE;
  const g = c.getContext("2d");
  if (!g) return null;
  const [r, gr, b] = [1, 3, 5].map((i) => parseInt(colour.slice(i, i + 2), 16)), a = colour.length === 9 ? parseInt(colour.slice(7), 16) / 255 : 1;
  let seed = coarse ? 77 : 31;
  const rnd = (): number => ((seed = (Math.imul(seed, 1103515245) + 12345) >>> 0) >>> 8) / 0xffffff;
  const raw = Float32Array.from({ length: TILE * TILE }, rnd), at = (x: number, y: number): number => raw[((y + TILE) % TILE) * TILE + ((x + TILE) % TILE)]!;
  const img = g.createImageData(TILE, TILE), gap = coarse ? 0.46 : 0.4, hard = coarse ? 9 : 5;
  for (let y = 0; y < TILE; y++) for (let x = 0; x < TILE; x++) {
    // (a little of its neighbours: grains, not dots)
    const v = at(x, y) * 0.4 + (at(x - 1, y) + at(x + 1, y) + at(x, y - 1) + at(x, y + 1)) * 0.15, i = (y * TILE + x) * 4;
    img.data[i] = r!, img.data[i + 1] = gr!, img.data[i + 2] = b!;
    img.data[i + 3] = 255 * a * Math.min(1, Math.max(0.06, 0.5 + (v - gap) * hard));
  }
  g.putImageData(img, 0, 0);
  tiles.set(key, c);
  if (tiles.size > 24) tiles.delete(tiles.keys().next().value!);
  return c;
}

const toned = (colour: string, k: number): string => `${colour.slice(0, 7)}${Math.round(k * (colour.length === 9 ? parseInt(colour.slice(7), 16) : 255)).toString(16).padStart(2, "0")}`;

/** The grain as a fill for lines given in the object's own units (`local`), or for outlines on the screen. */
function grainFill(c: CanvasRenderingContext2D, o: PathObject, p: Projection, local: boolean): CanvasPattern | string {
  const gr = o.grain!, colour = o.fill as string, px = gr.size * p.ppu * (gr.coarse ? 1.6 : 1), flat = toned(colour, gr.coarse ? TONE.coarse : TONE.fine);
  if (!(px >= 0.4 && px < 4096)) return flat;
  const t = tile(colour, gr.coarse), pat = t && c.createPattern(t, "repeat"), unit = px / p.ppu, span = unit * TILE;
  if (!pat) return flat;
  // (moved by whole tiles to near the view, so its numbers stay small)
  const lx = D.toNumber(p.lx), ly = D.toNumber(p.ly), x = Math.floor(lx / span) * span, y = Math.floor(ly / span) * span;
  pat.setTransform(local ? new DOMMatrix([unit, 0, 0, unit, x, y]) : new DOMMatrix([px, 0, 0, px, p.cx + (x - lx) * p.ppu, p.cy + (y - ly) * p.ppu]));
  return pat;
}
export const grainPaint = (c: CanvasRenderingContext2D, o: PathObject, p: Projection): CanvasPattern | string => grainFill(c, o, p, false);

const cores = new WeakMap<readonly SubPath[], Path2D>();
/** The darker line in the middle of a grainy one, over it. Not drawn where the canvas could not place it. */
export function drawGrainCore(c: CanvasRenderingContext2D, o: PathObject, p: Projection): void {
  const core = o.grain!.core, dx = p.cx - D.toNumber(p.lx) * p.ppu, dy = p.cy - D.toNumber(p.ly) * p.ppu;
  if (!(p.ppu > 0 && Math.abs(dx) < 1e7 && Math.abs(dy) < 1e7 && p.ppu < 1e7)) return;
  let path = cores.get(core);
  if (!path) {
    path = new Path2D();
    for (const { n } of core) {
      path.moveTo(n[0]!, n[1]!);
      for (let i = 0, m = n.length / NODE; i < m; i++) { const a = i * NODE, b = ((i + 1) % m) * NODE; path.bezierCurveTo(n[a + 4]!, n[a + 5]!, n[b + 2]!, n[b + 3]!, n[b]!, n[b + 1]!); }
      path.closePath();
    }
    cores.set(core, path);
  }
  c.save();
  c.transform(p.ppu, 0, 0, p.ppu, dx, dy);
  c.fillStyle = grainFill(c, o, p, true);
  c.fill(path);
  c.restore();
}
