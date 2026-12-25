/**
 * The selection box's look, one for the app (the canvas's selection and the painting's reference images alike): its outline, its square
 * resize handles (the corners, and the middle of each side when the side is long enough), the round turn handle on its stem, and the tag
 * beside the pointer that names what a handle does. Drawing only: where a press lands is `tool-geometry.ts`.
 */
import { rotateStemFrom, type SelectionFrame } from "./selection-frame";

type Pt = readonly [number, number];
/** The box's colours (the canvas theme's), and whether its round parts are square (the Sharp corners look). */
export interface GizmoLook {
  selection: string;
  handleFill: string;
  sharp?: boolean;
}
/** A resize handle's side, px (a turn handle's is the same, round). */
export const HANDLE_SIZE_PX = 9;

/** The resize handles of a box: its corners, then the middle of each side when both sides hold a handle beside the corners. */
export function boxHandles(corners: SelectionFrame["corners"]): Array<[number, number]> {
  const handles: Array<[number, number]> = corners.map((c) => [c[0], c[1]] as [number, number]);
  const [c0, c1, c2, c3] = corners;
  if (Math.hypot(c1[0] - c0[0], c1[1] - c0[1]) >= 3 * HANDLE_SIZE_PX && Math.hypot(c3[0] - c0[0], c3[1] - c0[1]) >= 3 * HANDLE_SIZE_PX) {
    const mid = (a: Pt, b: Pt): [number, number] => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    handles.push(mid(c0, c1), mid(c3, c2), mid(c1, c2), mid(c0, c3));
  }
  return handles;
}

/** The box's outline, in the selection's colour, 1 px (the stroke style is set here and kept for what follows). */
export function drawBoxOutline(ctx: CanvasRenderingContext2D, corners: SelectionFrame["corners"], look: GizmoLook): void {
  ctx.strokeStyle = look.selection;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(corners[0][0], corners[0][1]);
  for (let i = 1; i < 4; i++) ctx.lineTo(corners[i]![0], corners[i]![1]);
  ctx.closePath();
  ctx.stroke();
}

/** Sets the handles' fill and line (after the outline); then `drawSquares` and `drawTurnHandle`. */
export function handleStyle(ctx: CanvasRenderingContext2D, look: GizmoLook): void {
  ctx.strokeStyle = look.selection;
  ctx.fillStyle = look.handleFill;
  ctx.lineWidth = 1.25;
}

/** The square resize handles. */
export function drawSquares(ctx: CanvasRenderingContext2D, handles: ReadonlyArray<Pt>): void {
  const h = HANDLE_SIZE_PX;
  for (const [x, y] of handles) {
    ctx.fillRect(x - h / 2, y - h / 2, h, h);
    ctx.strokeRect(x - h / 2, y - h / 2, h, h);
  }
}

/** A handle's dot (round, or square in the Sharp look), as a path to fill and stroke. */
export function dotPath(ctx: CanvasRenderingContext2D, look: GizmoLook, x: number, y: number, r: number): void {
  if (look.sharp) ctx.rect(x - r, y - r, 2 * r, 2 * r);
  else ctx.arc(x, y, r, 0, Math.PI * 2);
}

/** The turn handle: its stem from the nearer edge's middle, and its dot. */
export function drawTurnHandle(ctx: CanvasRenderingContext2D, frame: SelectionFrame, handle: Pt, look: GizmoLook): void {
  const from = rotateStemFrom(frame, [handle[0], handle[1]]);
  ctx.beginPath();
  ctx.moveTo(handle[0], handle[1]);
  ctx.lineTo(from[0], from[1]);
  ctx.stroke();
  ctx.beginPath();
  dotPath(ctx, look, handle[0], handle[1], HANDLE_SIZE_PX / 2 + 1);
  ctx.fill();
  ctx.stroke();
}

/** What a handle does (or is set to), in a tag beside the pointer at (x, y). */
export function drawHandleTag(ctx: CanvasRenderingContext2D, x: number, y: number, text: string, look: GizmoLook): void {
  ctx.save();
  ctx.font = "600 12px system-ui, sans-serif";
  const w = ctx.measureText(text).width + 12;
  ctx.fillStyle = look.selection;
  ctx.beginPath();
  ctx.roundRect(x + 14, y - 26, w, 20, 5);
  ctx.fill();
  ctx.fillStyle = look.handleFill;
  ctx.textBaseline = "middle";
  ctx.fillText(text, x + 20, y - 16);
  ctx.restore();
}
