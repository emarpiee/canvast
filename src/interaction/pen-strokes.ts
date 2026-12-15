import type { WorldPoint } from "../core/camera";
import type { Frame } from "../core/frames";
import type { DocumentStore } from "../doc/document-store";
import { normalizeUnit } from "../doc/edit-ops";
import { groupObjects } from "../doc/groups";
import type { CanvasObject, ObjectId, StrokeObject } from "../doc/model";
import { homeObject, newObjectId } from "../doc/model";
import { canvasIsDark } from "../render/ink";
import { type PenKind, type PenStroke, type RawStroke, strokeOf } from "./pens";

/** One piece of a line drawn with a pen: its points from its anchor, in its own units. */
export interface PenPiece extends RawStroke {
  readonly frame: Frame;
  readonly anchor: WorldPoint;
  readonly unit: number;
  readonly color: string;
  readonly kind: PenKind;
}

/** A line drawn in several pieces (the pen followed the zoom) is tapered at its own two ends only. */
export const tapered = <T extends Pick<RawStroke, "taper">>(d: T, i: number, of: number): T => {
  if (!d.taper || of < 2) return d;
  const start = i === 0 && d.taper !== "end", end = i === of - 1 && d.taper !== "start", { taper: _t, ...rest } = d;
  return (start || end ? { ...rest, taper: start ? "start" : "end" } : rest) as T;
};
export const drawnBy = (d: PenPiece): PenStroke | null => strokeOf(d.kind, d, canvasIsDark());

/**
 * The stroke a pen makes of one line, over `z` (on the sheet `parent`, when given), not in the document yet: drawn by hand or by a
 * command, the same. One, or, where the pen followed a zoom, one for each width, grouped to act as one.
 */
export function penObjects(doc: DocumentStore, pieces: readonly PenPiece[], z: number, parent?: ObjectId): CanvasObject[] {
  let at = 0;
  const strokes = pieces.flatMap((d, i): CanvasObject[] => {
    const made = drawnBy(tapered(d, i, pieces.length));
    if (!made) return [];
    const stroke: StrokeObject = {
      id: newObjectId(),
      kind: "stroke",
      ...(d.frame === doc.space.world ? {} : { frame: d.frame }),
      anchor: d.anchor,
      unit: d.unit,
      z: z + 1 + at++,
      attachmentTargetId: null,
      color: d.color,
      ...made,
      ...(parent !== undefined && doc.get(parent) ? { parent } : {}),
    };
    return [homeObject(normalizeUnit(stroke), doc.space)];
  });
  return strokes.length > 1 && pieces.some((d) => d.kind !== "fine") ? groupObjects(strokes, 0) : strokes;
}
