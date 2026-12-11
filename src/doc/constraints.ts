/**
 * What happens to the objects on a sheet when the sheet is resized (ADR 0108): each follows its constraint, per axis. Left (or top) and
 * right (bottom) keep the distance to that edge, both keep the two distances (the object stretches), centre keeps the middle, scale keeps the
 * place and size as a fraction of the sheet. The default is left and top, so an object stays where it is from the sheet's top-left corner.
 */
import * as D from "../core/dyadic";
import type { WorldPoint } from "../core/camera";
import { expressExactIn } from "../core/frames";
import type { Frame, FrameSpace } from "../core/frames";
import type { CanvasObject, ObjectId } from "./model";
import { isContainer } from "./containers";
import { rotateAbout, scaleAbout, translate, worldBounds } from "./edit-ops";
import { expressObjectIn, homeObject, pivotOf } from "./model";
import { cosSin } from "../core/angle";

export type HConstraint = "left" | "right" | "both" | "center" | "scale";
export type VConstraint = "top" | "bottom" | "both" | "center" | "scale";
export interface Constraint {
  readonly h: HConstraint;
  readonly v: VConstraint;
}
export const DEFAULT_CONSTRAINT: Constraint = { h: "left", v: "top" };
export const H_CONSTRAINTS: readonly HConstraint[] = ["left", "right", "both", "center", "scale"];
export const V_CONSTRAINTS: readonly VConstraint[] = ["top", "bottom", "both", "center", "scale"];

export const constraintOf = (o: CanvasObject): Constraint => o.constraint ?? DEFAULT_CONSTRAINT;

/** Where the span [c0, c1] of an object goes when the sheet's length along the axis changes from L0 to L1 (all measured from the sheet's start edge). */
export function constrainSpan(kind: HConstraint | VConstraint, L0: number, L1: number, c0: number, c1: number): [number, number] {
  const w = c1 - c0;
  const room = Math.max(w * 1e-6, 1e-12); // (an object squeezed to nothing stays visible)
  switch (kind) {
    case "left":
    case "top":
      return [c0, c1];
    case "right":
    case "bottom": {
      const end = L1 - (L0 - c1);
      return [end - w, end];
    }
    case "both": {
      const end = L1 - (L0 - c1);
      return [c0, Math.max(end, c0 + room)];
    }
    case "center": {
      const mid = (c0 + c1) / 2 - L0 / 2 + L1 / 2;
      return [mid - w / 2, mid + w / 2];
    }
    case "scale": {
      const k = L0 > 0 ? L1 / L0 : 1;
      return [c0 * k, Math.max(c1 * k, c0 * k + room)];
    }
  }
}

/** The point an object turns about. */
function worldPivot(o: CanvasObject): WorldPoint {
  const p = pivotOf(o);
  return { x: D.add(o.anchor.x, D.shift(D.fromNumber(p.x), o.unit)), y: D.add(o.anchor.y, D.shift(D.fromNumber(p.y), o.unit)) };
}

/**
 * The new state of everything in `objs` when their top ones are scaled about `fixed`: the sheets and plain objects among them are scaled,
 * what is on a sheet is moved (and stretched) by its constraint to the sheet's old and new box, level by level (a sheet with `container.scale`: all of it,
 * the sheets on it and what is on them too, scales with the sheet, whatever the pins say). An object homed in another frame than its sheet (deep in a zoom, near objects can be filed in
 * different frames) is expressed in the sheet's frame, scaled there, and homed again.
 */
export function planSheetScale(objs: readonly CanvasObject[], fixed: WorldPoint, kx: number, ky: number, keepWidth: boolean, keepRadius: boolean, /** The frame `fixed` is in, when it can differ from the objects' (a handle dragged in the view). */ frame?: Frame): Map<ObjectId, CanvasObject> {
  const byId = new Map(objs.map((o) => [o.id, o]));
  const out = new Map<ObjectId, CanvasObject>();
  const kids = new Map<ObjectId, CanvasObject[]>();
  for (const o of objs) {
    if (o.parent !== undefined && byId.has(o.parent)) (kids.get(o.parent) ?? kids.set(o.parent, []).get(o.parent)!).push(o);
    else {
      // (each scaled about the same place, as it is written in the frame the object is filed in)
      const f = o.frame ?? frame?.space.world;
      out.set(o.id, scaleAbout(o, frame && f && f !== frame ? expressExactIn(f.space, frame, fixed, f) : fixed, kx, o.kind === "stroke" ? kx : ky, keepWidth, keepRadius));
    }
  }
  // the groups made by a pattern generator (ADR 0162): their pieces grow with the sheet while it is resized; on release the pattern is made
  // again at the new size (app/pattern.ts remadePatterns)
  const generated = new Set(objs.flatMap((o) => (o.gen ? [o.gen.gid] : [])));
  const rehomed = new Map<ObjectId, FrameSpace>();
  /** The sheets all of whose contents scale: those with Scale contents, and every sheet on one (a clipped part of a drawing is a sheet too). */
  const scaling = new Set<ObjectId>();
  const queue = [...out.keys()];
  for (let q = 0; q < queue.length; q++) {
    const pid = queue[q]!;
    const old = byId.get(pid)!;
    const now = out.get(pid)!;
    const list = kids.get(pid);
    if (!list || !isContainer(old)) continue;
    if (old.container.scale === true || (old.parent !== undefined && scaling.has(old.parent))) scaling.add(pid);
    // (a turned sheet: all of it is worked out as if not turned, about the middle it turns on, and turned again about its new middle)
    const turn = old.rot ?? 0;
    const was = worldPivot(old), is = worldPivot(now);
    const ob = worldBounds(turn ? rotateAbout(old, was, -turn) : old);
    const nb = worldBounds(turn ? rotateAbout(now, is, -turn) : now);
    const u = old.unit;
    const rel = (a: D.Dyadic, from: D.Dyadic): number => D.toNumber(D.shift(D.sub(a, from), -u));
    const Lx0 = rel(ob.max.x, ob.min.x), Ly0 = rel(ob.max.y, ob.min.y);
    const Lx1 = rel(nb.max.x, nb.min.x), Ly1 = rel(nb.max.y, nb.min.y);
    for (const c0 of list) {
      let c = c0;
      if (c.frame !== old.frame) {
        const space = (c.frame ?? old.frame)!.space;
        c = expressObjectIn(c, old.frame ?? space.world);
        byId.set(c.id, c); // (its own contents are then taken in the same frame)
        rehomed.set(c.id, space);
      }
      queue.push(c.id);
      if (turn) c = rotateAbout(c, was, -turn);
      const cb = worldBounds(c);
      const x0 = rel(cb.min.x, ob.min.x), x1 = rel(cb.max.x, ob.min.x);
      const y0 = rel(cb.min.y, ob.min.y), y1 = rel(cb.max.y, ob.min.y);
      const k = scaling.has(pid) || c.groups?.some((g) => generated.has(g)) ? ({ h: "scale", v: "scale" } as const) : constraintOf(c); // (scale contents: whatever the pins say, everything grows with the sheet)
      const at = (r: number, axis: "x" | "y"): D.Dyadic => D.add(nb.min[axis], D.shift(D.fromNumber(r), u));
      const put = (o: CanvasObject): void => void out.set(c.id, turn ? rotateAbout(o, is, turn) : o);
      if (c.rot && k.h === "scale" && k.v === "scale" && Lx0 > 0 && Ly0 > 0) {
        // (turned on its sheet: the point it turns about goes where the sheet's stretch takes it, and it stretches along its own sides by what
        // the stretch does to each; strokes and text only as a whole)
        const fx = Lx1 / Lx0, fy = Ly1 / Ly0, { c: co, s: si } = cosSin(c.rot), mid = worldPivot(c);
        const whole = c.kind === "stroke" || c.kind === "text" || Math.abs(fx - fy) < 1e-9 * fx;
        const a = whole ? Math.sqrt(fx * fy) : Math.hypot(fx * co, fy * si), b = whole ? a : Math.hypot(fx * si, fy * co);
        put(translate(scaleAbout(c, mid, a, b, keepWidth, keepRadius), D.sub(at(rel(mid.x, ob.min.x) * fx, "x"), mid.x), D.sub(at(rel(mid.y, ob.min.y) * fy, "y"), mid.y)));
        continue;
      }
      let [nx0, nx1] = constrainSpan(k.h, Lx0, Lx1, x0, x1);
      let [ny0, ny1] = constrainSpan(k.v, Ly0, Ly1, y0, y1);
      const sx = x1 > x0 ? (nx1 - nx0) / (x1 - x0) : 1;
      const sy = y1 > y0 ? (ny1 - ny0) / (y1 - y0) : 1;
      let kxc = sx, kyc = sy;
      // Strokes and text keep their shape (they only scale as a whole); objects turned on their sheet are only moved.
      if (c.kind === "stroke" || c.kind === "text") kxc = kyc = Math.sqrt(sx * sy);
      if (c.rot) kxc = kyc = 1;
      if (Math.abs(kxc - 1) < 1e-12) kxc = 1;
      if (Math.abs(kyc - 1) < 1e-12) kyc = 1;
      // (an object that kept its size sits where its start edge went; one that changed size is scaled about its old corner, then moved)
      if (kxc === 1) nx1 = nx0 + (x1 - x0);
      if (kyc === 1) ny1 = ny0 + (y1 - y0);
      const scaled = kxc !== 1 || kyc !== 1 ? scaleAbout(c, cb.min, kxc, kyc, keepWidth, keepRadius) : c;
      put(translate(scaled, D.sub(at(nx0, "x"), cb.min.x), D.sub(at(ny0, "y"), cb.min.y)));
    }
  }
  for (const [id, space] of rehomed) out.set(id, homeObject(out.get(id)!, space));
  return out;
}
