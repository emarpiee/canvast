import type { WorldPoint } from "../core/camera";
import type { Frame } from "../core/frames";
import type { DocumentStore } from "../doc/document-store";
import { normalizeUnit } from "../doc/edit-ops";
import { groupObjects } from "../doc/groups";
import type { CanvasObject, ObjectId, StrokeObject } from "../doc/model";
import { homeObject, newObjectId } from "../doc/model";
import { expandStroke, type PenKind, type RawStroke } from "./pens";

/** One piece of a line drawn with a pen: its points from its anchor, in its own units. */
export interface PenPiece extends RawStroke {
  readonly frame: Frame;
  readonly anchor: WorldPoint;
  readonly unit: number;
  readonly color: string;
  readonly kind: PenKind;
}

/**
 * The strokes a pen makes of one line, over `z` (on the sheet `parent`, when given), not in the document yet: drawn by hand or by a
 * command, the same. A pen can make several of one line (pencil passes, ink pieces); they are grouped to act as one.
 */
export function penObjects(doc: DocumentStore, pieces: readonly PenPiece[], z: number, parent?: ObjectId): CanvasObject[] {
  let at = 0;
  const strokes = pieces.flatMap((d) =>
    expandStroke(d.kind, d).map((piece): CanvasObject => {
      const stroke: StrokeObject = {
        id: newObjectId(),
        kind: "stroke",
        ...(d.frame === doc.space.world ? {} : { frame: d.frame }),
        anchor: d.anchor,
        unit: d.unit,
        z: z + 1 + at++,
        opacity: piece.opacity,
        attachmentTargetId: null,
        points: piece.points,
        width: piece.width,
        color: d.color,
        ...(parent !== undefined && doc.get(parent) ? { parent } : {}),
      };
      return homeObject(normalizeUnit(stroke), doc.space);
    }),
  );
  return strokes.length > 1 && pieces.some((d) => d.kind !== "fine") ? groupObjects(strokes, 0) : strokes;
}
