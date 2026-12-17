import { type Viewport, type WorldPoint, worldToScreen } from "../core/camera";
import type { FrameCamera } from "../core/frames";
import type { PerspectiveWork } from "../app/editor-state";
import { type Quad, sideMiddle, vanishing } from "../doc/vanish";
import { perspectiveOf } from "../doc/warp";
import { cameraIn } from "../scene/frame-index";

/** How many squares the grid over what is in hand has each way, and how far off (px) a vanishing point is still shown. */
const GRID = 4, SEEN_PX = 20_000;

/** Its corners on the screen now; null: too far from the view to say. */
export function quadIn(w: PerspectiveWork, fc: FrameCamera, vp: Viewport): Quad | null {
  const cam = cameraIn(fc, w.frame), q = cam && w.corners.map((p) => { const s = worldToScreen(cam, vp, p); return [s.x, s.y] as const; });
  return q && q.flat().every((v) => Number.isFinite(v) && Math.abs(v) < 1e7) ? (q as unknown as Quad) : null;
}

/** What is in hand to be put in perspective: its pictures as they will be, a grid, the corners and sides to drag, and the points its sides go away to. */
export function drawPerspective(ctx: CanvasRenderingContext2D, w: PerspectiveWork, fc: FrameCamera, vp: Viewport, line: string, fill: string): void {
  const q = quadIn(w, fc, vp), cam = cameraIn(fc, w.frame);
  if (!q || !cam) return;
  ctx.save();
  for (const b of w.bent) {
    const at = (p: WorldPoint) => worldToScreen(cam, vp, p), a = at(b.min), z = at(b.max);
    ctx.drawImage(b.picture, a.x, a.y, z.x - a.x, z.y - a.y);
  }
  ctx.strokeStyle = line;
  ctx.fillStyle = fill;
  const to = perspectiveOf({ minX: 0, minY: 0, maxX: GRID, maxY: GRID }, q);
  for (const inner of [true, false]) {
    ctx.globalAlpha = inner ? 0.4 : 1;
    ctx.lineWidth = inner ? 1 : 1.5;
    ctx.beginPath();
    if (to) for (let i = 0; i <= GRID; i++) if ((i > 0 && i < GRID) === inner) for (const [a, b] of [[to(i, 0), to(i, GRID)], [to(0, i), to(GRID, i)]] as const) { ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); }
    ctx.stroke();
  }
  const dot = (x: number, y: number, r: number): void => { ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill(); ctx.stroke(); };
  vanishing(q).forEach((v, i) => {
    if (!v || Math.hypot(v[0] - q[0][0], v[1] - q[0][1]) > SEEN_PX) return;
    // (from the far end of each of the two sides to the point they meet at)
    ctx.setLineDash([4, 4]);
    ctx.globalAlpha = 0.6;
    ctx.beginPath();
    for (const pair of i ? [[0, 3], [1, 2]] as const : [[0, 1], [3, 2]] as const) {
      const [a, b] = pair.map((k) => q[k]!) as [Quad[0], Quad[0]], far = Math.hypot(a[0] - v[0], a[1] - v[1]) < Math.hypot(b[0] - v[0], b[1] - v[1]) ? a : b;
      ctx.moveTo(far[0], far[1]);
      ctx.lineTo(v[0], v[1]);
    }
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.globalAlpha = 1;
    dot(v[0], v[1], 6);
    dot(v[0], v[1], 2);
  });
  ctx.globalAlpha = 1;
  for (let i = 0; i < 4; i++) { const [x, y] = sideMiddle(q, i); dot(x, y, 3.5); }
  for (const [x, y] of q) dot(x, y, 5.5);
  ctx.restore();
}
