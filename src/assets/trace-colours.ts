import { simplifySub } from "../doc/fit-curve";
import type { SubPath } from "../doc/path";
import { extractPalette } from "./extract-palette";

/** One flat colour of a traced picture: its shape in the picture's px, holes and all. */
export interface TracedColour { colour: string; sub: SubPath[] }

/**
 * A picture as flat colour shapes: its `count` main colours, the one that covers the most at the back, each next one over it. A shape goes
 * on under the ones over it, so smoothed edges never leave a gap. Specks under `speck` px² are left out; see-through px make no shape.
 */
export function traceColours(rgba: Uint8ClampedArray, w: number, h: number, count: number, speck: number, tol = 0.9): TracedColour[] {
  const palette = [...new Set(extractPalette(rgba, count))];
  if (!palette.length) return [];
  const rgb = palette.map((c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16)) as [number, number, number]);
  const raw = new Int16Array(w * h).fill(-1);
  for (let i = 0; i < raw.length; i++) {
    if (rgba[i * 4 + 3]! < 128) continue;
    let best = Infinity;
    for (let k = 0; k < rgb.length; k++) {
      const r = rgba[i * 4]! - rgb[k]![0], g = rgba[i * 4 + 1]! - rgb[k]![1], b = rgba[i * 4 + 2]! - rgb[k]![2];
      const d = 2 * r * r + 4 * g * g + 3 * b * b; // (the eye's weights)
      if (d < best) (best = d), (raw[i] = k);
    }
  }
  // (a px alone among others takes their colour: noise and soft edges make no crumbs)
  const label = raw.slice(), near = new Uint8Array(rgb.length);
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
    const i = y * w + x;
    if (raw[i]! < 0) continue;
    near.fill(0);
    let top = raw[i]!;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const l = raw[i + dy * w + dx]!;
      if (l >= 0 && ++near[l]! > near[top]!) top = l;
    }
    label[i] = top;
  }
  const area = new Array<number>(rgb.length).fill(0);
  for (const l of label) if (l >= 0) area[l]!++;
  const order = palette.map((_, k) => k).filter((k) => area[k]! > 0).sort((a, b) => area[b]! - area[a]!);
  const rank = new Int16Array(rgb.length).fill(-1);
  order.forEach((k, i) => (rank[k] = i));
  return order.flatMap((k, i) => {
    const sub = outlines((x, y) => x >= 0 && y >= 0 && x < w && y < h && label[y * w + x]! >= 0 && rank[label[y * w + x]!]! >= i, w, h, speck, tol);
    return sub.length ? [{ colour: palette[k]!, sub }] : [];
  });
}

/** The outlines of the px that are `in`, holes the other way round: walked along the px edges, then smoothed within `tol`. */
function outlines(inside: (x: number, y: number) => boolean, w: number, h: number, speck: number, tol: number): SubPath[] {
  // (an edge leaves a corner of the px grid to the right, down, left or up, the px that are in on its right hand)
  const W = w + 1, edge = new Uint8Array(W * (h + 1) * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    if (!inside(x, y)) continue;
    if (!inside(x, y - 1)) edge[(y * W + x) * 4] = 1;
    if (!inside(x + 1, y)) edge[(y * W + x + 1) * 4 + 1] = 1;
    if (!inside(x, y + 1)) edge[((y + 1) * W + x + 1) * 4 + 2] = 1;
    if (!inside(x - 1, y)) edge[((y + 1) * W + x) * 4 + 3] = 1;
  }
  const DX = [1, 0, -1, 0], DY = [0, 1, 0, -1], out: SubPath[] = [];
  for (let s = 0; s < edge.length; s++) {
    if (!edge[s]) continue;
    const n: number[] = [];
    let e = s, twice = 0;
    do {
      edge[e] = 0;
      const d = e % 4, v = (e - d) / 4, x = v % W, y = (v - x) / W;
      const mx = x + DX[d]! / 2, my = y + DY[d]! / 2; // (the middle of each edge: a stair becomes a slope)
      n.push(mx, my, mx, my, mx, my);
      const x1 = x + DX[d]!, y1 = y + DY[d]!, to = (y1 * W + x1) * 4;
      twice += x * y1 - x1 * y;
      const next = [(d + 1) % 4, d, (d + 3) % 4].find((t) => edge[to + t]);
      if (next === undefined) break;
      e = to + next;
    } while (e !== s);
    if (Math.abs(twice) / 2 >= speck) out.push(simplifySub({ n, closed: true }, tol));
  }
  return out;
}
