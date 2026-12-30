/**
 * canvast's selection box for the Painting view (its reference images): the same look (render/gizmo.ts), the same round turn handle and the
 * same places a press turns (interaction/tool-geometry.ts) as everything selected on the canvas, on the painting's stage.
 */
import { boxHandles, drawBoxOutline, drawHandleTag, drawSquares, drawTurnHandle, handleStyle, type GizmoLook } from "../render/gizmo";
import { ROTATE_HANDLE_OFFSET, frameIsSmall, type SelectionFrame } from "../render/selection-frame";
import { gizmoKeys, inRotateZone } from "../interaction/tool-geometry";
import { SNAP_PX } from "../interaction/snap";
import { bestGapSnap, drawGapMarks, type GapMark, type GapSnap, type Span } from "../interaction/gap-snap";
import { LABEL_FONT } from "../render/item-label";

/** The canvas theme's selection colours, read when drawn (they follow the theme and the accent). */
function look(): GizmoLook {
  const css = getComputedStyle(document.documentElement);
  return { selection: css.getPropertyValue("--canvas-selection").trim(), handleFill: css.getPropertyValue("--canvas-handle-fill").trim(), sharp: document.documentElement.dataset["corners"] === "sharp" };
}

function frameOf(q: StageQuad): SelectionFrame {
  const [c0, c1, c2, c3] = q;
  return {
    angle: Math.atan2(c1[1] - c0[1], c1[0] - c0[0]),
    corners: [[c0[0], c0[1]], [c1[0], c1[1]], [c2[0], c2[1]], [c3[0], c3[1]]],
    centre: [(c0[0] + c2[0]) / 2, (c0[1] + c2[1]) / 2],
  };
}

type Pt = readonly [number, number];
/** A box on the painting's stage: top-left, top-right, bottom-right, bottom-left (the painting's RefGizmo, which the host passes on). */
type StageQuad = readonly [Pt, Pt, Pt, Pt];
type Keys = { shiftKey: boolean; altKey: boolean; ctrlKey: boolean; metaKey: boolean };

export const paintingGizmo = {
  turnAt(q: StageQuad): [number, number] | null {
    const f = frameOf(q);
    if (frameIsSmall(f)) return null; // (a small box only resizes, as on the canvas)
    const [c0, c1, c2, c3] = f.corners;
    const top: [number, number] = [(c0[0] + c1[0]) / 2 + Math.sin(f.angle) * ROTATE_HANDLE_OFFSET, (c0[1] + c1[1]) / 2 - Math.cos(f.angle) * ROTATE_HANDLE_OFFSET];
    // (no room above the box on the stage: below it, as on the canvas)
    if (top[1] >= 8) return top;
    return [(c2[0] + c3[0]) / 2 - Math.sin(f.angle) * ROTATE_HANDLE_OFFSET, (c2[1] + c3[1]) / 2 + Math.cos(f.angle) * ROTATE_HANDLE_OFFSET];
  },
  inTurn(at: Pt, q: StageQuad, handle: Pt | null): boolean {
    const f = frameOf(q);
    return inRotateZone({ x: at[0], y: at[1] }, f, handle ?? [Infinity, Infinity]);
  },
  outline(x: CanvasRenderingContext2D, q: StageQuad, dashed = false): void {
    x.save();
    if (dashed) x.setLineDash([4, 3]);
    drawBoxOutline(x, frameOf(q).corners, look());
    x.restore();
  },
  draw(x: CanvasRenderingContext2D, q: StageQuad, handle: Pt | null, points?: readonly Pt[]): void {
    const f = frameOf(q), l = look();
    x.save();
    drawBoxOutline(x, f.corners, l);
    handleStyle(x, l);
    drawSquares(x, points ?? boxHandles(f.corners));
    if (handle) drawTurnHandle(x, f, handle, l);
    x.restore();
  },
  mark(x: CanvasRenderingContext2D, at: Pt): void {
    const l = look();
    x.save();
    handleStyle(x, l);
    x.beginPath();
    x.arc(at[0], at[1], 4, 0, Math.PI * 2);
    x.fill();
    x.stroke();
    x.beginPath();
    for (const [dx, dy] of [[1, 0], [0, 1]] as const) {
      x.moveTo(at[0] - dx * 8, at[1] - dy * 8);
      x.lineTo(at[0] - dx * 5, at[1] - dy * 5);
      x.moveTo(at[0] + dx * 5, at[1] + dy * 5);
      x.lineTo(at[0] + dx * 8, at[1] + dy * 8);
    }
    x.stroke();
    x.restore();
  },
  keys: (e: Keys) => gizmoKeys({ shift: e.shiftKey, alt: e.altKey, ctrl: e.ctrlKey || e.metaKey }),
  tag(x: CanvasRenderingContext2D, at: Pt, text: string): void {
    drawHandleTag(x, at[0], at[1], text, look());
  },
};

/**
 * canvast's equal spacing for the Painting view (its Move and Transform tools): the same catch (interaction/gap-snap.ts) and the same marks,
 * in the same colour, as a move on the canvas shows.
 */
export const paintingGaps = {
  reach: (): number => SNAP_PX,
  best: (m: Span, targets: readonly Span[], reach: number, held: { move: number; dist: number; marks: readonly GapMark[] } | null): GapSnap | null => bestGapSnap(m, targets, reach, held as GapSnap | null),
  draw(ctx: CanvasRenderingContext2D, along: "x" | "y", marks: readonly GapMark[], size: string | null, map: (x: number, y: number) => readonly [number, number]): void {
    const css = getComputedStyle(document.documentElement);
    drawGapMarks(ctx, along, marks, css.getPropertyValue("--canvas-guide").trim(), size === null ? undefined : { text: size, ink: css.getPropertyValue("--canvas-handle-fill").trim(), font: LABEL_FONT }, map);
  },
};
