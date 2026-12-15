/**
 * A pen's stroke changed after it was drawn (ADR 0037): another pen, width, taper or shake, its line smoothed or with fewer points, or a
 * part of it erased. Pure; everything is in the stroke's own units.
 */
import type { PenStyle } from "../assets/styles";
import { polylineOf, fitPolyline } from "./fit-curve";
import type { StrokeObject } from "./model";
import { newObjectId, strokePoints } from "./model";
import type { PenKind, PenLook, Taper } from "./pen-line";
import { isGrainy } from "./pen-line";
import { type Pt, cutPen, cutStroke } from "./stroke-cut";

export interface PenChange { readonly kind?: PenKind; readonly taper?: Taper | null; readonly wobble?: number; readonly seed?: number; readonly flat?: boolean; readonly color?: string; /** Its colours along it; null: its one colour. */ readonly ramp?: readonly string[] | null; readonly fade?: boolean; readonly width?: number; /** 0 to 100. */ readonly smooth?: number }

/** How see-through each pen is, and whether it darkens what is under it: what changing a stroke's pen changes with it. */
const DARKENS: ReadonlySet<PenKind> = new Set(["marker", "highlighter"]);
const opacityOf = (k: PenKind): number => (k === "marker" ? 0.8 : k === "highlighter" ? 0.6 : 1);

/** The same stroke with another pen: what is not given stays; `px`: one px of the view, for a stroke that does not know it. */
export function penChanged(o: StrokeObject, c: PenChange, px?: number): StrokeObject {
  const was: PenLook = o.pen ?? { kind: "fine" }, kind = c.kind ?? was.kind, { taper: _t, wobble: _w, seed: _s, flat: _f, nib: _n, ramp: _r, fade: _o, ...rest } = was, ramp = c.ramp === undefined ? (c.color ? undefined : was.ramp) : c.ramp, fade = c.fade ?? was.fade;
  const taper = c.taper === undefined ? was.taper : c.taper, wobble = c.wobble ?? was.wobble, flat = c.flat ?? was.flat, own = was.px ?? px;
  const pen: PenLook = {
    ...rest, kind, ...(own !== undefined ? { px: own } : {}), ...(taper ? { taper } : {}), ...(wobble ? { wobble } : {}), ...(flat && kind === "marker" ? { flat: true as const } : {}), ...(was.nib !== undefined && kind === "ink" ? { nib: was.nib } : {}),
    ...(ramp ? { ramp } : {}), ...(fade ? { fade: true as const } : {}),
    ...(wobble || isGrainy(kind) ? { seed: c.seed ?? was.seed ?? 1 } : {}),
  };
  let next: StrokeObject = { ...o, pen, ...(c.color ? { color: c.color } : {}), ...(c.width ? { width: c.width } : {}) };
  if (kind !== was.kind) {
    const { blend: _b, ...plain } = next;
    next = { ...plain, opacity: Math.min(1, (o.opacity / opacityOf(was.kind)) * opacityOf(kind)), ...(DARKENS.has(kind) ? { blend: o.blend ?? "multiply" } : o.blend && !DARKENS.has(was.kind) ? { blend: o.blend } : {}) } as StrokeObject;
  }
  if (c.smooth && o.points.length >= 6) {
    // (a curve with as few turns as keep it this near the line, and points along that again)
    const tol = (c.smooth / 100) * o.width * 2 + o.width * 0.02, points = polylineOf(fitPolyline(o.points, tol), o.width * 0.05);
    next = { ...next, points, pen: cutPen(next.pen!, o.points, points, 0, 1) };
  }
  return next;
}

/** A stroke as a saved pen says, its width in the px it was drawn at. */
export function withPen(o: StrokeObject, s: PenStyle): StrokeObject {
  const px = o.pen?.px;
  return penChanged(o, { kind: s.kind, taper: s.taper ?? null, wobble: s.wobble ?? 0, flat: !!s.flat, ...(s.color ? { color: s.color } : {}), ...(px !== undefined ? { width: s.widthPx * px } : {}) });
}

/** What is left of a stroke when an eraser `radius` wide went along `trail`; null: it touched none of it. */
export function erased(o: StrokeObject, radius: number, trail: readonly Pt[]): StrokeObject[] | null {
  const line = strokePoints(o), runs = cutStroke(line, radius + o.width / 2, trail), { rot: _turned, ...flat } = o;
  return runs && runs.map((run, i) => ({ ...flat, id: newObjectId(), points: run, ...(o.pen ? { pen: cutPen(o.pen, line, run, i, runs.length) } : {}) }));
}
