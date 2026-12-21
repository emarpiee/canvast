/**
 * The Multibrush tool's hands, as the original's: the transforms that copy each point of a stroke (by symmetry round the origin,
 * mirrored across its axes, scattered round it, as a snowflake, moved to points added, or repeated at intervals), and what each
 * transform does to a dab (its turn and its flips).
 */

/** An affine transform: x' = a·x + c·y + e, y' = b·x + d·y + f. */
export type Hand = readonly [number, number, number, number, number, number];
export type MultiType = "symmetry" | "mirror" | "translate" | "snowflake" | "copy" | "intervals";
export interface MultiOptions {
  type: MultiType;
  /** Brushes, 1 to 50 (symmetry, translate, snowflake). */
  count: number;
  /** The axes' turn, 0 to 90°, counter-clockwise. */
  angle: number;
  horizontal: boolean;
  vertical: boolean;
  /** Translate's radius, 0 to 200 px. */
  radius: number;
  intervalX: number;
  intervalY: number;
  intervalLinked: boolean;
  showOrigin: boolean;
}
export const MULTI_DEFAULTS: MultiOptions = { type: "symmetry", count: 4, angle: 0, horizontal: false, vertical: false, radius: 0, intervalX: 0, intervalY: 0, intervalLinked: false, showOrigin: false };
export const MAX_HANDS = 50;

const ID: Hand = [1, 0, 0, 1, 0, 0];
/** `m` then `n` (a point through m first). */
const then = (m: Hand, n: Hand): Hand => [m[0] * n[0] + m[1] * n[2], m[0] * n[1] + m[1] * n[3], m[2] * n[0] + m[3] * n[2], m[2] * n[1] + m[3] * n[3], m[4] * n[0] + m[5] * n[2] + n[4], m[4] * n[1] + m[5] * n[3] + n[5]];
const move = (x: number, y: number): Hand => [1, 0, 0, 1, x, y];
const turn = (r: number): Hand => [Math.cos(r), Math.sin(r), -Math.sin(r), Math.cos(r), 0, 0];
const scale = (x: number, y: number): Hand => [x, 0, 0, y, 0, 0];
/** Steps applied round a point: moved there, the steps, moved back (the original's translate · … · translate back). */
const round = (o: readonly [number, number], ...steps: Hand[]): Hand => [move(-o[0], -o[1]), ...steps.reverse(), move(o[0], o[1])].reduce(then, ID);

export const mapPoint = (m: Hand, x: number, y: number): [number, number] => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];

/** The places a stroke is repeated at, at intervals across the box (none past 50 brushes). */
export function intervalPlaces(o: MultiOptions, box: { x: number; y: number; w: number; h: number }): Array<[number, number]> {
  const n = (o.intervalX ? Math.floor(box.w / o.intervalX) : 0) + (o.intervalY ? Math.floor(box.h / o.intervalY) : 0);
  if (n > MAX_HANDS) return [];
  const out: Array<[number, number]> = [];
  for (let x = box.x; x <= box.x + box.w - 1; x += o.intervalX) {
    for (let y = box.y; y <= box.y + box.h - 1; y += o.intervalY) {
      out.push([x, y]);
      if (!o.intervalY) break;
    }
    if (!o.intervalX) break;
  }
  return out;
}

/** The hands for a stroke starting now, round the origin `o` (`box`: the selection's or the image's, for intervals; `start`: where the stroke starts). */
export function handsFor(opt: MultiOptions, o: readonly [number, number], extra: { subs: ReadonlyArray<readonly [number, number]>; box: { x: number; y: number; w: number; h: number }; start: readonly [number, number]; rand: () => number }): Hand[] {
  // (the original keeps the angle negated, so the axes turn counter-clockwise)
  const a = (-opt.angle * Math.PI) / 180, n = Math.max(1, Math.min(MAX_HANDS, Math.round(opt.count)));
  const out: Hand[] = [];
  switch (opt.type) {
    case "symmetry":
      for (let i = 0; i < n; i++) out.push(round(o, turn((2 * Math.PI * i) / n)));
      break;
    case "mirror":
      out.push(ID);
      if (opt.horizontal) out.push(round(o, turn(a), scale(-1, 1), turn(-a)));
      if (opt.vertical) out.push(round(o, turn(a), scale(1, -1), turn(-a)));
      if (opt.horizontal && opt.vertical) out.push(round(o, turn(a), scale(-1, -1), turn(-a)));
      break;
    case "snowflake": {
      const step = (2 * Math.PI) / n / 4;
      let ang = 0;
      for (let i = 0; i < n * 4; i++) {
        out.push(i % 2 ? round(o, turn(a - step), turn(ang), scale(-1, 1), turn(-a + step)) : round(o, turn(a - step), turn(ang), turn(-a + step)));
        ang += step * 2;
      }
      break;
    }
    case "translate":
      for (let i = 0; i < n; i++) {
        const t = extra.rand() * 2 * Math.PI, len = extra.rand();
        out.push(round(o, turn(a), move(opt.radius * Math.cos(t) * len, opt.radius * Math.sin(t) * len), turn(-a)));
      }
      break;
    case "copy":
      out.push(ID);
      for (const s of extra.subs) out.push(move(s[0] - o[0], s[1] - o[1]));
      break;
    case "intervals": {
      // (the stroke's own cell's corner, then each place moved to from it)
      const b = extra.box, s = extra.start;
      const d = [b.x + (opt.intervalX ? opt.intervalX * Math.floor((s[0] - b.x) / opt.intervalX) : 0), b.y + (opt.intervalY ? opt.intervalY * Math.floor((s[1] - b.y) / opt.intervalY) : 0)];
      for (const p of intervalPlaces(opt, b)) out.push(move(p[0] - d[0]!, p[1] - d[1]!));
      break;
    }
  }
  return out;
}

/** What a hand does to a dab, as the original reads it off the transform: its turn in degrees and whether it flips either way. */
export function handLook(m: Hand): { turn: number; flipX: boolean; flipY: boolean } {
  let [r0x, r0y, r1x, r1y] = [m[0], m[1], m[2], m[3]];
  let sx = Math.hypot(r0x, r0y);
  if (!sx) return { turn: 0, flipX: false, flipY: false };
  r0x /= sx;
  r0y /= sx;
  const sh = r0x * r1x + r0y * r1y;
  r1x -= sh * r0x;
  r1y -= sh * r0y;
  let sy = Math.hypot(r1x, r1y);
  if (!sy) return { turn: 0, flipX: false, flipY: false };
  r1x /= sy;
  r1y /= sy;
  if (r0x * r1y - r0y * r1x < 0) {
    if (r0x < r1y) {
      sx = -sx;
      r0x = -r0x;
      r0y = -r0y;
    } else sy = -sy;
  }
  return { turn: (Math.atan2(r0y, r0x) * 180) / Math.PI, flipX: sx < 0, flipY: sy < 0 };
}

const TYPES: readonly MultiType[] = ["symmetry", "mirror", "translate", "snowflake", "copy", "intervals"];
const int = (v: unknown, lo: number, hi: number, d: number): number => (typeof v === "number" && Number.isFinite(v) ? Math.max(lo, Math.min(hi, Math.round(v))) : d);
/** Stored options made safe: each in its range, the original's defaults for the rest. */
export function cleanMulti(o: Partial<Record<keyof MultiOptions, unknown>> | undefined): MultiOptions {
  const d = MULTI_DEFAULTS;
  return {
    type: TYPES.includes(o?.type as MultiType) ? (o!.type as MultiType) : d.type,
    count: int(o?.count, 1, MAX_HANDS, d.count),
    angle: typeof o?.angle === "number" && Number.isFinite(o.angle) ? Math.max(0, Math.min(90, Math.round(o.angle * 10) / 10)) : d.angle,
    horizontal: o?.horizontal === true,
    vertical: o?.vertical === true,
    radius: int(o?.radius, 0, 200, d.radius),
    intervalX: int(o?.intervalX, 0, 2000, d.intervalX),
    intervalY: int(o?.intervalY, 0, 2000, d.intervalY),
    intervalLinked: o?.intervalLinked === true,
    showOrigin: o?.showOrigin === true,
  };
}
