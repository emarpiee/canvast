import { oklchToRgb, parseHex, rgbToHex, rgbToOklch } from "../colour-picker/colour";
import type { CanvasObject } from "./model";
import { localBounds } from "./model";
import type { Gradient, Paint } from "./paint";
import { isGradient } from "./paint";

/** The main colour of a drawing: the plain fill (or the ink of its lines) that covers the most of it; null when nothing in it has one. */
export function mainColour(objs: readonly CanvasObject[]): string | null {
  const area = new Map<string, number>(), unit = objs[0]?.unit ?? 0;
  for (const o of objs) {
    const line = o.kind === "stroke" || (o.kind === "path" && o.fill === null);
    const colour = o.kind === "image" ? null : o.kind === "path" ? (line ? o.stroke : o.fill) : o.color;
    if (typeof colour !== "string") continue;
    const b = localBounds(o), k = 2 ** (o.unit - unit), key = colour.slice(0, 7).toLowerCase();
    area.set(key, (area.get(key) ?? 0) + (b.maxX - b.minX) * (b.maxY - b.minY) * k * k * (line ? 0.15 : 1)); // (a line covers little of its box)
  }
  return [...area].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
}

/** Colours this close in hue to the main one (degrees) are its shades, and change with it. */
const FAMILY = 28;
/** Under this much colour, it is a grey: no hue of its own. */
const GREY = 0.03;

/** A drawing in another colour: its main colour becomes `to`, the shades of it keep how much lighter and darker they were, every other colour stays. */
export function recoloured(objs: readonly CanvasObject[], to: string): (o: CanvasObject) => CanvasObject {
  const main = mainColour(objs), from = main && parseHex(main), goal = parseHex(to);
  if (!main || !from || !goal) return (o) => o;
  const a = rgbToOklch(from), b = rgbToOklch(goal);
  const seen = new Map<string, string>();
  const change = (c: string): string => {
    const hit = seen.get(c);
    if (hit) return hit;
    const rgb = parseHex(c.slice(0, 7));
    let out = c;
    if (c.slice(0, 7).toLowerCase() === main) out = to + c.slice(7);
    else if (rgb && a.C > GREY) {
      const x = rgbToOklch(rgb), far = Math.abs(((x.h - a.h + 540) % 360) - 180);
      if (x.C > GREY && far < FAMILY) out = rgbToHex(oklchToRgb(Math.min(0.99, Math.max(0.02, b.L + x.L - a.L)), (x.C * b.C) / a.C, b.h + x.h - a.h)) + c.slice(7);
    }
    seen.set(c, out);
    return out;
  };
  const paint = <T extends Paint | null>(p: T): T => (typeof p === "string" ? (change(p) as T) : isGradient(p) ? ({ ...(p as Gradient), stops: (p as Gradient).stops.map((s) => ({ ...s, c: change(s.c) })) } as Paint as T) : p);
  return (o) => {
    if (o.kind === "path") return { ...o, fill: paint(o.fill), stroke: paint(o.stroke) };
    if (o.kind === "stroke") return { ...o, color: change(o.color) };
    if (o.kind === "text") return { ...o, color: change(o.color), ...(o.gradient ? { gradient: paint(o.gradient) } : {}) } as CanvasObject;
    return o;
  };
}
