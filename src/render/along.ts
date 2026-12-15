/**
 * A pen's line whose colour or opacity changes along it (doc/pen-line.ts, `along`): the line as its pen draws it is the mask, and its colours
 * are laid over each other from start to end, each from its place on, so they neither gap nor add up where they meet or where it bends.
 */
import * as D from "../core/dyadic";
import type { PathObject } from "../doc/model";
import type { ProjectedObject } from "./projection";

const layers: HTMLCanvasElement[] = [];
function layer(i: number, w: number, h: number): CanvasRenderingContext2D {
  const c = (layers[i] ??= document.createElement("canvas"));
  c.width = w;
  c.height = h;
  return c.getContext("2d")!;
}

export function drawAlong(ctx: CanvasRenderingContext2D, po: ProjectedObject, o: PathObject, body: (c: CanvasRenderingContext2D) => void): void {
  const t = ctx.getTransform(), p = po.proj, a = o.along!, dx = p.cx - D.toNumber(p.lx) * p.ppu, dy = p.cy - D.toNumber(p.ly) * p.ppu;
  if (t.b !== 0 || t.c !== 0 || t.a <= 0 || t.d <= 0 || !(p.ppu > 0 && p.ppu < 1e7 && Math.abs(dx) < 1e7 && Math.abs(dy) < 1e7)) return body(ctx);
  const room = 4, x0 = Math.max(0, Math.floor(po.box.minX * t.a + t.e) - room), y0 = Math.max(0, Math.floor(po.box.minY * t.d + t.f) - room);
  const w = Math.min(ctx.canvas.width, Math.ceil(po.box.maxX * t.a + t.e) + room) - x0, h = Math.min(ctx.canvas.height, Math.ceil(po.box.maxY * t.d + t.f) + room) - y0;
  if (!(w > 0 && h > 0)) return;
  const mask = layer(0, w, h), g = layer(1, w, h);
  for (const c of [mask, g]) c.setTransform(t.a, 0, 0, t.d, t.e - x0, t.f - y0);
  body(mask);
  g.transform(p.ppu, 0, 0, p.ppu, dx, dy);
  const n = a.x.length, wide = Math.max(...a.r) * 1.6 + 2 / p.ppu;
  for (let i = 0; i < Math.max(1, n - 1); i++) {
    const j = Math.min(n - 1, i + 1), l = Math.hypot(a.x[j]! - a.x[i]!, a.y[j]! - a.y[i]!) || 1, ux = n > 1 ? (a.x[j]! - a.x[i]!) / l : 1, uy = n > 1 ? (a.y[j]! - a.y[i]!) / l : 0;
    // (the first begins before the line's round end; each goes on past the next one's beginning, which then lies over it)
    const back = i === 0 ? wide : 0, on = l + wide, qx = a.x[i]! - ux * back, qy = a.y[i]! - uy * back, ex = a.x[i]! + ux * on, ey = a.y[i]! + uy * on;
    g.beginPath();
    g.moveTo(qx - uy * wide, qy + ux * wide);
    g.lineTo(ex - uy * wide, ey + ux * wide);
    g.lineTo(ex + uy * wide, ey - ux * wide);
    g.lineTo(qx + uy * wide, qy - ux * wide);
    g.closePath();
    g.globalCompositeOperation = "destination-out"; // (in place of what is there, see-through ones too)
    g.fillStyle = "#000";
    g.fill();
    g.globalCompositeOperation = "source-over";
    g.fillStyle = a.c[i]!;
    g.fill();
  }
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.globalCompositeOperation = "destination-in";
  g.drawImage(mask.canvas, 0, 0);
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.drawImage(g.canvas, x0, y0);
  ctx.restore();
}
