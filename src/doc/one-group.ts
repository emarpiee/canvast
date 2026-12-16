/**
 * Several items faded, blended or blurred as one picture (`container.one`): a sheet with no paint of its own that cuts nothing, picked as one
 * with what is on it, as a mask is. What is on it is drawn together first, so where two of them overlap nothing shows through, and no seam is left.
 */
import * as D from "../core/dyadic";
import { isContainer, rootsOf, withDescendants } from "./containers";
import type { DocumentStore } from "./document-store";
import { normalizeUnit, unionBounds } from "./edit-ops";
import { expressObjectIn, homeObject, newObjectId, type CanvasObject, type PathObject } from "./model";
import { rectSubs } from "./path";

export const isOne = (o: CanvasObject | undefined | null): o is PathObject & { container: { clip: boolean; one: true } } => isContainer(o) && (o as PathObject).container?.one === true;

/** The sheet with no paint that lies just under these and as large as they are; null: they cannot be measured together. */
export function holderFor(doc: Pick<DocumentStore, "space">, roots: readonly CanvasObject[], name: string): PathObject | null {
  const first = roots[0];
  if (!first) return null;
  const frame = first.frame ?? doc.space.world, b = unionBounds(roots.map((o) => expressObjectIn(o, frame)));
  if (!b) return null;
  const long = (a: D.Dyadic, z: D.Dyadic): number => D.toNumber(D.shift(D.sub(z, a), -first.unit)), w = long(b.min.x, b.max.x), h = long(b.min.y, b.max.y);
  if (!(Number.isFinite(w + h) && Math.max(w, h) > 0)) return null;
  const z = Math.min(...roots.map((o) => o.z)), few = Math.max(w, h) * 1e-6;
  // (in the groups all of them are in, so the group is taken whole with it)
  const all = first.groups ?? [], own = all.slice(0, all.findIndex((g, i) => !roots.every((o) => o.groups?.[i] === g)) >>> 0);
  return homeObject(normalizeUnit({
    id: newObjectId(), kind: "path", ...(first.frame ? { frame: first.frame } : {}), anchor: b.min, unit: first.unit, z: z - 1e-6 * Math.max(1, Math.abs(z)), opacity: 1, attachmentTargetId: null,
    sub: rectSubs(0, 0, Math.max(w, few), Math.max(h, few)), fill: null, stroke: null, width: few, container: { clip: false, mask: true, one: true }, name: name.slice(0, 200), ...(first.parent !== undefined ? { parent: first.parent } : {}),
    ...(own.length ? { groups: own, groupNames: Object.fromEntries(own.flatMap((g) => (first.groupNames?.[g] ? [[g, first.groupNames[g]!]] : []))) } : {}),
  } as PathObject), doc.space) as PathObject;
}

/** These items as one: the sheet that holds them (the one they have already, or a new one) and the items as they are on it; a sentence when they cannot be. */
export function asOne(doc: DocumentStore, ids: readonly string[]): { holder: PathObject; kids: CanvasObject[] } | string {
  const objs = ids.map((id) => doc.get(id)).filter((o): o is CanvasObject => !!o && !o.locked);
  if (!objs.length || objs.length < ids.length) return "One of those items is not on this canvas, or is locked.";
  const roots = rootsOf(objs), only = roots.length === 1 ? roots[0] : undefined, up = new Set(roots.map((o) => o.parent));
  if (isOne(only)) return { holder: only, kids: [] };
  if (up.size > 1) return "They are not all on one sheet.";
  const on = roots[0]!.parent !== undefined ? doc.get(roots[0]!.parent) : undefined, there = isOne(on) ? withDescendants(doc.all(), [on.id]) : [];
  if (isOne(on) && there.length - 1 === new Set([...ids].filter((id) => id !== on.id)).size) return { holder: on, kids: [] };
  if (roots.some((o) => o.isMask || o.mask)) return "Some of them are masked: fade or blur them one by one, or release the mask.";
  const g = roots[0]!.groups?.find((id) => roots.every((o) => o.groups?.includes(id))), holder = holderFor(doc, roots, (g && roots[0]!.groupNames?.[g]) || "Group");
  return holder ? { holder, kids: roots.map((o) => ({ ...o, parent: holder.id })) } : "They are too far apart to be one picture.";
}

/** `ids` without what lies on a sheet among them that shows it as one picture: the look of that sheet is the look of all of it. */
export function outOfOne(get: (id: string) => CanvasObject | undefined, ids: readonly string[]): string[] {
  const ones = new Set(ids.filter((id) => isOne(get(id))));
  if (!ones.size) return [...ids];
  return ids.filter((id) => { for (let p = get(id)?.parent, n = 0; p !== undefined && n < 32; p = get(p)?.parent, n++) if (ones.has(p)) return false; return true; });
}
