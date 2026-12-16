import { oklchToRgb, parseHex, rgbToHex, rgbToOklch } from "../colour-picker/colour";
import type { CanvasObject } from "./model";
import { localBounds } from "./model";
import { type Gradient, isGradient, type LinearGradient, type Paint } from "./paint";

/** A whole drawing in other colours: its main colours become others, every shade moved as far as the main one nearest to it, and its lights and darks kept. Pure. */
type Lab = readonly [L: number, a: number, b: number];
const labOf = (hex: string): Lab | null => { const c = parseHex(hex.slice(0, 7)), o = c && rgbToOklch(c); return o ? [o.L, o.C * Math.cos((o.h * Math.PI) / 180), o.C * Math.sin((o.h * Math.PI) / 180)] : null; };
const hexOfLab = ([L, a, b]: Lab): string => rgbToHex(oklchToRgb(Math.min(1, Math.max(0, L)), Math.hypot(a, b), ((Math.atan2(b, a) * 180) / Math.PI + 360) % 360));
const apart = (p: Lab, q: Lab): number => Math.hypot(p[0] - q[0], (p[1] - q[1]) * 2, (p[2] - q[2]) * 2);

/** An object with every colour it is painted in put through `f` (fills, outlines, pens, letters, gradients, meshes, shadows). */
export function eachColour(o: CanvasObject, f: (hex: string) => string): CanvasObject {
  const paint = (p: Paint | null | undefined): Paint | null | undefined => {
    if (typeof p === "string") return f(p);
    if (!p || !isGradient(p)) return p;
    const mesh = (p as LinearGradient).mesh;
    return { ...(p as Gradient), stops: (p as Gradient).stops.map((s) => ({ ...s, c: f(s.c) })), ...(mesh ? { mesh: { ...mesh, points: mesh.points.map(([x, y, c]) => [x, y, f(c)] as const) } } : {}) } as Paint;
  };
  if (o.kind === "path") return { ...o, fill: paint(o.fill) ?? null, stroke: paint(o.stroke) ?? null, ...(o.regions ? { regions: { ...o.regions, fills: o.regions.fills.map(([i, p]) => [i, paint(p) ?? null] as const) } } : {}) };
  if (o.kind === "stroke") { const colors = (o.pen as { colors?: readonly string[] } | undefined)?.colors; return { ...o, color: f(o.color), ...(colors ? { pen: { ...o.pen!, colors: colors.map(f) } } : {}) } as CanvasObject; }
  if (o.kind === "text") return { ...o, color: f(o.color), ...(o.gradient ? { gradient: paint(o.gradient) } : {}) } as CanvasObject;
  return o;
}

/** The main colours of a drawing, at most `most`, the one that covers the most first (shades near one another are one). */
export function mainColours(objs: readonly CanvasObject[], most: number): string[] {
  const area = new Map<string, number>(), unit = objs[0]?.unit ?? 0;
  for (const o of objs) {
    const b = localBounds(o), k = 2 ** (o.unit - unit), size = Math.max(1e-9, (b.maxX - b.minX) * (b.maxY - b.minY) * k * k), got = new Set<string>();
    eachColour(o, (c) => (got.add(c.slice(0, 7).toLowerCase()), c));
    const thin = o.kind === "stroke" || (o.kind === "path" && o.fill === null) ? 0.15 : 1;
    for (const c of got) area.set(c, (area.get(c) ?? 0) + (size * thin) / got.size);
  }
  const out: Array<{ c: string; lab: Lab }> = [];
  for (const near of [0.16, 0.08, 0.03]) for (const [c] of [...area].sort((a, b) => b[1] - a[1])) { const lab = labOf(c); if (lab && out.length < most && out.every((x) => apart(x.lab, lab) > near)) out.push({ c, lab }); }
  return out.map((x) => x.c);
}

/** What each colour becomes when every `from` becomes its `to`: the nearest one's change, its own difference from it kept. */
export function colourChange(pairs: ReadonlyArray<readonly [from: string, to: string]>): (hex: string) => string {
  const list = pairs.flatMap(([a, b]) => { const from = labOf(a), to = labOf(b); return from && to ? [{ a: a.slice(0, 7).toLowerCase(), b: b.toLowerCase(), from, to }] : []; }), seen = new Map<string, string>();
  return (hex) => {
    const c = hex.slice(0, 7).toLowerCase(), see = hex.slice(7), hit = seen.get(c), lab = hit ? null : labOf(c);
    if (hit) return hit + see;
    if (!lab || !list.length) return hex;
    const p = list.find((x) => x.a === c) ?? list.reduce((m, x) => (apart(x.from, lab) < apart(m.from, lab) ? x : m)), chroma = (l: Lab): number => Math.hypot(l[1], l[2]), k = chroma(p.from) > 0.03 ? Math.min(2, chroma(lab) / chroma(p.from)) : 1;
    // (its light as far from the new one's as it was from the old one's; as strong a colour, for the new one, as it was)
    const out = p.a === c ? p.b.slice(0, 7) : hexOfLab([p.to[0] + lab[0] - p.from[0], p.to[1] * k, p.to[2] * k]);
    seen.set(c, out);
    return out + see;
  };
}
/** New colours for the main ones, the lightest for the lightest and so on: the drawing's lights and darks stay where they are. */
export function byLight(from: readonly string[], to: readonly string[]): Array<[string, string]> {
  const light = (l: readonly string[]): string[] => [...l].sort((a, b) => (labOf(b)?.[0] ?? 0) - (labOf(a)?.[0] ?? 0)), a = light(from), b = light(to);
  return a.map((c, i) => [c, b[a.length > 1 ? Math.round((i * (b.length - 1)) / (a.length - 1)) : 0]!]);
}
