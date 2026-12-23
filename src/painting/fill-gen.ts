/**
 * A fill layer's generator other than a plain colour: the original's Pattern generator, a pattern repeated over the whole layer under
 * its transform (offset, rotation, shear, scale), with its Align to pixel grid.
 */

export interface PatternGen {
  kind: "pattern";
  /** The pattern's name, as the Patterns panel lists it. */
  pattern: string;
  offsetX: number;
  offsetY: number;
  /** Degrees, round the axis that faces you. */
  rotation: number;
  shearX: number;
  shearY: number;
  scaleX: number;
  scaleY: number;
  /** Keep the scale's aspect: the vertical scale follows the horizontal one. */
  keepAspect: boolean;
  /** Align to pixel grid: so many repetitions across and down end on whole pixels. */
  align: boolean;
  alignX: number;
  alignY: number;
}
export type FillGen = PatternGen;

/** The Pattern generator's rows, as the original's form: its sizes and shear in %, its place in px, its turn in degrees. */
export const GEN_ROWS = [
  ["scaleX", "Size X", 0, 10000, 0, 500, 100],
  ["scaleY", "Size Y", 0, 10000, 0, 500, 100],
  ["offsetX", "Position X", -10000, 10000, -500, 500, 1],
  ["offsetY", "Position Y", -10000, 10000, -500, 500, 1],
  ["shearX", "Shear X", -500, 500, -100, 100, 100],
  ["shearY", "Shear Y", -500, 500, -100, 100, 100],
  ["rotation", "Rotation", -180, 180, -180, 180, 1],
  ["alignX", "Repetitions across", 1, 20, 1, 20, 1],
  ["alignY", "Repetitions down", 1, 20, 1, 20, 1],
] as const;

export const PATTERN_GEN: PatternGen = { kind: "pattern", pattern: "", offsetX: 0, offsetY: 0, rotation: 0, shearX: 0, shearY: 0, scaleX: 1, scaleY: 1, keepAspect: true, align: false, alignX: 1, alignY: 1 };

/** A generator as kept, each value checked; undefined when it is not one. */
export function cleanGen(v: unknown): FillGen | undefined {
  const o = v && typeof v === "object" ? (v as Record<string, unknown>) : null;
  if (!o || o["kind"] !== "pattern" || typeof o["pattern"] !== "string" || !o["pattern"]) return undefined;
  const d = PATTERN_GEN, n = (k: keyof PatternGen, lo: number, hi: number, int = false): number => {
    const x = o[k];
    return typeof x === "number" && Number.isFinite(x) ? Math.max(lo, Math.min(hi, int ? Math.round(x) : x)) : (d[k] as number);
  };
  return {
    kind: "pattern",
    pattern: o["pattern"].slice(0, 200),
    offsetX: n("offsetX", -100000, 100000, true),
    offsetY: n("offsetY", -100000, 100000, true),
    rotation: n("rotation", -360, 360),
    shearX: n("shearX", -5, 5),
    shearY: n("shearY", -5, 5),
    scaleX: n("scaleX", 0.0001, 100),
    scaleY: n("scaleY", 0.0001, 100),
    keepAspect: o["keepAspect"] !== false,
    align: o["align"] === true,
    alignX: n("alignX", 1, 20, true),
    alignY: n("alignY", 1, 20, true),
  };
}

type M = [number, number, number, number, number, number];
/** a then b (b's map applied first), as column vectors. */
const mul = (a: M, b: M): M => [a[0] * b[0] + a[2] * b[1], a[1] * b[0] + a[3] * b[1], a[0] * b[2] + a[2] * b[3], a[1] * b[2] + a[3] * b[3], a[0] * b[4] + a[2] * b[5] + a[4], a[1] * b[4] + a[3] * b[5] + a[5]];
const rot = (deg: number): M => {
  const r = (deg * Math.PI) / 180;
  return [Math.cos(r), Math.sin(r), -Math.sin(r), Math.cos(r), 0, 0];
};

/**
 * The pattern's transform, as the original builds it: shear, then scale, then rotation, then the offset in the pattern's own space
 * (the offset is applied to a point first). Aligned to the pixel grid, the repetition rectangle's sides are made whole pixels, moved
 * one pixel aside when they would fall on one line, and the offset is rounded.
 */
export function genMatrix(g: PatternGen, patW: number, patH: number): M {
  const sy = g.keepAspect ? g.scaleX : g.scaleY;
  const lin = mul(mul([1, g.shearY, g.shearX, 1, 0, 0], [g.scaleX, 0, 0, sy, 0, 0]), rot(g.rotation));
  if (!g.align || !patW || !patH) return mul(lin, [1, 0, 0, 1, g.offsetX, g.offsetY]);
  const W = g.alignX * patW, H = g.alignY * patH;
  const u1 = [lin[0] * W, lin[1] * W], u2 = [lin[2] * H, lin[3] * H];
  const v1 = [Math.round(u1[0]!), Math.round(u1[1]!)], v2 = [Math.round(u2[0]!), Math.round(u2[1]!)];
  // (the corners on one line: the one that moved further when rounded goes to its nearest neighbouring pixel)
  if (v1[1]! * v2[0]! === v2[1]! * v1[0]! && v1[0]! * v2[0]! + v1[1]! * v2[1]! !== 0) {
    const d1 = (u1[0]! - v1[0]!) ** 2 + (u1[1]! - v1[1]!) ** 2, d2 = (u2[0]! - v2[0]!) ** 2 + (u2[1]! - v2[1]!) ** 2;
    const [u, v] = d1 > d2 ? [u1, v1] : [u2, v2];
    const steps: Array<[number, number]> = [[0, -1], [1, 0], [0, 1], [-1, 0]];
    const best = steps.reduce((b, s) => ((u[0]! - v[0]! - s[0]) ** 2 + (u[1]! - v[1]! - s[1]) ** 2 < (u[0]! - v[0]! - b[0]) ** 2 + (u[1]! - v[1]! - b[1]) ** 2 ? s : b));
    v[0] = v[0]! + best[0];
    v[1] = v[1]! + best[1];
  }
  return mul([v1[0]! / W, v1[1]! / W, v2[0]! / H, v2[1]! / H, 0, 0], [1, 0, 0, 1, Math.round(g.offsetX), Math.round(g.offsetY)]);
}
