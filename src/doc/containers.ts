/**
 * Sheets (ADR 0108): a sheet is a rectangle path with `container`, and the objects on it name it as their `parent`. Membership is
 * stored on the child (like a group's), so moving a sheet is moving it and everything on it, and no second coordinate system exists.
 */
import type { CanvasObject, ObjectId, PathObject } from "./model";
import { isNeutral } from "./adjust";

export const MAX_SHEET_DEPTH = 32;

export const isContainer = (o: CanvasObject | undefined | null): o is PathObject & { container: NonNullable<PathObject["container"]> } => !!o && o.kind === "path" && !!o.container;

/**
 * A sheet's adjustments are made on it and everything on it, as one picture, as a frame's effects are in design tools: its inner shadow falls over
 * what is on it, its blur and colours change them too, its drop shadow is cast by all of it. The one rule the canvas and every export follow.
 */
export const adjustsContents = (o: CanvasObject | undefined | null): boolean => isContainer(o) && (!isNeutral(o.adjust) || (o.container.one === true && (o.opacity < 1 || !!o.blend)));

/** The sheets around `o`, innermost first. A sheet that is gone, or a loop in a hand-edited file, ends the chain. */
/** A sheet that is a clipping mask (ADR 0144): the picked shape cutting what is on it. It is one unit with what it cuts: a click on the output picks all of it, a double click goes in. */
export const isMaskSheet = (o: CanvasObject | undefined | null): o is PathObject & { container: { clip: boolean } } => isContainer(o) && (o.container.mask === true || /^Mask \d+$/.test(o.name ?? ""));

export function ancestorsOf(get: (id: ObjectId) => CanvasObject | undefined, o: CanvasObject): Array<PathObject & { container: { clip: boolean } }> {
  const out: Array<PathObject & { container: { clip: boolean } }> = [];
  let p = o.parent;
  while (p !== undefined && out.length < MAX_SHEET_DEPTH) {
    const f = get(p);
    if (!isContainer(f) || f.id === o.id || out.includes(f)) break;
    out.push(f);
    p = f.parent;
  }
  return out;
}

/** Every object on the sheets among `ids`, or attached to them or to what is on them (ADR 0109), at any depth, not counting `ids` themselves. */
export function descendantsOf(all: Iterable<CanvasObject>, ids: ReadonlySet<ObjectId>): ObjectId[] {
  const kids = new Map<ObjectId, ObjectId[]>();
  const hold = (up: ObjectId, id: ObjectId): void => void (kids.get(up) ?? kids.set(up, []).get(up)!).push(id);
  for (const o of all) {
    if (o.parent !== undefined) hold(o.parent, o.id);
    if (o.attachmentTargetId !== null) hold(o.attachmentTargetId, o.id);
  }
  const seen = new Set<ObjectId>(ids);
  const out: ObjectId[] = [];
  const stack = [...ids];
  while (stack.length) {
    for (const k of kids.get(stack.pop()!) ?? []) {
      if (seen.has(k)) continue;
      seen.add(k);
      out.push(k);
      stack.push(k);
    }
  }
  return out;
}

/** `ids` plus everything on the sheets among them. */
export function withDescendants(all: Iterable<CanvasObject>, ids: readonly ObjectId[]): ObjectId[] {
  const list = [...all];
  if (!list.some((o) => (isContainer(o) && ids.includes(o.id)) || o.attachmentTargetId !== null)) return [...ids];
  return [...ids, ...descendantsOf(list, new Set(ids))];
}

/** The objects of `objs` that are not inside another of them: the ones a move puts onto a (maybe different) sheet. */
export function rootsOf(objs: readonly CanvasObject[]): CanvasObject[] {
  const ids = new Set(objs.map((o) => o.id));
  return objs.filter((o) => o.parent === undefined || !ids.has(o.parent));
}
