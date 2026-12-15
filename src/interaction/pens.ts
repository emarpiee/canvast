/**
 * Pens (ADR 0037): what a gesture's points, pressure, speed and lean make of the pen in hand: one stroke, whatever the pen, its line drawn
 * as `doc/pen-line.ts` says. All values are in the draft's own units (as `points` and `width`), but `px`, one screen px in them.
 */
import { type PenKind, type PenLook, type Taper, isGrainy } from "../doc/pen-line";
import type { BlendMode } from "../doc/model";

export { PEN_KINDS, TAPERS, type PenKind, type Taper } from "../doc/pen-line";

/** A lean of this many degrees counts as fully tilted. */
export const TILT_FULL_DEG = 70;
/** Below this lean the pen is taken as upright: the nib keeps its fixed angle. */
const TILT_UPRIGHT = 0.12;
/** Typical writing speed (CSS px per ms) at which a pen that has no pressure has thinned by half of its speed range. */
const SPEED_REF = 1.6;

/** How wide a pen lays its line for the size chosen by hand: a marker is a broad thing, whatever the size of a pencil. (A command's width is the line's own.) */
export const HAND_WIDTH: Readonly<Record<PenKind, number>> = { fine: 1, pencil: 1.1, ink: 1.6, marker: 3.2, brush: 2.4, crayon: 2.4, watercolour: 5, highlighter: 4.5, dashed: 1 };
/** The pens whose pressure, speed and lean count when drawn by hand. */
export const FEELS: ReadonlySet<PenKind> = new Set(["ink", "brush", "pencil", "crayon", "watercolour"]);

/** What a line can have with any pen. */
export interface PenOptions { readonly taper?: Taper; readonly wobble?: number; readonly seed?: number; readonly flat?: true; readonly ramp?: readonly string[]; readonly fade?: true }

export interface RawStroke extends PenOptions {
  /** x, y pairs. */
  points: readonly number[];
  width: number;
  /** One px of the screen, in these units. */
  px?: number;
  /** Per point, 0..1, when the device reports pressure. */
  pressure?: readonly number[];
  /** Per point, CSS px per ms, when known. */
  speed?: readonly number[];
  /** Per point, how far the pen leans (0..1) and the way (radians), when the device reports it (ADR 0113). */
  tilt?: readonly number[];
  tiltAz?: readonly number[];
}

/** What the stroke is, but for where it is and its colour. `onDark`: the canvas is dark, where a marker cannot darken what is under it. */
export interface PenStroke { points: number[]; width: number; opacity: number; pen?: PenLook; blend?: BlendMode }

const hundredth = (v: number): number => Math.round(v * 100) / 100;

export function strokeOf(kind: PenKind, s: RawStroke, onDark = false): PenStroke | null {
  const n = s.points.length / 2;
  if (n < 1) return null;
  const lean = s.tilt?.length ? s.tilt.reduce((a, b) => a + b, 0) / s.tilt.length : 0;
  // (pressure where the device has it; else a quick stroke is lighter than a slow one)
  const felt = s.pressure?.some((p) => p > 0) ? s.pressure : s.speed?.length && kind !== "pencil" && kind !== "crayon" ? s.speed.map((v) => 0.65 - 0.4 * Math.min(1, v / SPEED_REF)) : undefined;
  const p = felt && felt.length === n && felt.some((v) => Math.abs(v - 0.5) > 0.005) ? felt.map((v) => hundredth(Math.min(1, Math.max(0, v)))) : undefined;
  // the nib is held the way the pen leans (the middle of the ways it leant, so it does not jump)
  const ways = s.tiltAz?.length && lean > TILT_UPRIGHT ? [...s.tiltAz].sort((a, b) => a - b)[s.tiltAz.length >> 1] : undefined;
  const pen: PenLook = {
    kind, ...(p ? { p } : {}), ...(s.taper ? { taper: s.taper } : {}), ...(s.wobble ? { wobble: s.wobble } : {}), ...(s.wobble || isGrainy(kind) ? { seed: s.seed ?? 1 + (Math.round(Math.abs(s.points[0]! * 1e3 + s.points[1]! * 7e3)) % 1e6) } : {}),
    ...(ways !== undefined && kind === "ink" ? { nib: hundredth(ways) } : {}), ...(s.flat && kind === "marker" ? { flat: true as const } : {}), ...(s.ramp ? { ramp: s.ramp } : {}), ...(s.fade ? { fade: true as const } : {}), ...(s.px !== undefined && kind !== "fine" ? { px: s.px } : {}),
  };
  const dark = kind === "marker" || kind === "highlighter", plain = kind === "fine" && Object.keys(pen).length === 1;
  return {
    points: [...s.points], width: s.width * (kind === "pencil" ? 1 + 1.2 * lean : kind === "ink" ? 1 + 0.8 * lean : 1),
    opacity: dark ? (onDark ? 0.5 : kind === "marker" ? 0.8 : 0.6) : kind === "pencil" ? 1 - 0.35 * lean : 1,
    ...(plain ? {} : { pen }), ...(dark && !onDark ? { blend: "multiply" as const } : {}),
  };
}
