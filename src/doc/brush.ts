import { makeRng } from "../gen/rng";
import type { SubPath } from "./path";

/**
 * Own brushes: things drawn on the canvas, kept small (their longer side is 1, their middle at 0, 0), set again and again along a line.
 * Pure: where each one lies, how large, how turned. Kept as a saved style of the kind "brush".
 */
export interface BrushShape { readonly sub: ReadonlyArray<{ readonly closed: boolean; readonly n: readonly number[] }>; readonly look: Readonly<Record<string, unknown>> }
export interface BrushPicture { readonly assetId: string; readonly x: number; readonly y: number; readonly w: number; readonly h: number; readonly rot: number; readonly look: Readonly<Record<string, unknown>> }
export interface BrushOptions {
  /** From one to the next, percent of its size. */ readonly spacing: number;
  /** How far off the line, percent of its size. */ readonly scatter: number;
  /** Turned by chance, up to so many degrees either way. */ readonly turn: number;
  /** How much the sizes differ, percent. */ readonly vary: number;
  /** How much the opacities differ, percent. */ readonly fade: number;
  /** Turned with the line. */ readonly follow: boolean;
}
export interface Brush extends BrushOptions { readonly parts: ReadonlyArray<BrushShape | BrushPicture>; /** Its largest shape's colour becomes one of these, by chance. */ readonly colours?: readonly string[] }
export const BRUSH_DEFAULTS: BrushOptions = { spacing: 100, scatter: 0, turn: 0, vary: 0, fade: 0, follow: true };
export const BRUSH_PARTS = 60;
/** The looks a part keeps. */
export const BRUSH_LOOK = ["fill", "stroke", "width", "opacity", "blend", "adjust", "join", "cap", "align", "evenodd", "miterAngle", "pixelW", "pixelH", "crop", "flipX", "flipY", "page", "preview"] as const;

const between = (v: unknown, a: number, b: number, or: number): number => (typeof v === "number" && Number.isFinite(v) ? Math.min(b, Math.max(a, v)) : or);
export const brushOptions = (v: Readonly<Record<string, unknown>>): BrushOptions => ({
  spacing: between(v["spacing"], 5, 2000, BRUSH_DEFAULTS.spacing), scatter: between(v["scatter"], 0, 1000, 0), turn: between(v["turn"], 0, 180, 0), vary: between(v["vary"], 0, 95, 0), fade: between(v["fade"], 0, 95, 0), follow: v["follow"] !== false,
});

/** What was kept as a brush, when it is one. */
export function cleanBrush(raw: unknown): Brush | null {
  const b = raw as Record<string, unknown> | null, num = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v) && Math.abs(v) < 1e4;
  if (!b || typeof b !== "object" || !Array.isArray(b["parts"]) || !b["parts"].length || b["parts"].length > BRUSH_PARTS) return null;
  const parts: Array<BrushShape | BrushPicture> = [];
  for (const p of b["parts"] as Array<Record<string, unknown>>) {
    if (!p || typeof p !== "object") return null;
    const look = Object.fromEntries(Object.entries((p["look"] ?? {}) as Record<string, unknown>).filter(([k]) => (BRUSH_LOOK as readonly string[]).includes(k)));
    if (typeof p["assetId"] === "string") {
      if (!/^[0-9a-f]{64}$/.test(p["assetId"]) || ![p["x"], p["y"], p["w"], p["h"], p["rot"]].every(num)) return null;
      parts.push({ assetId: p["assetId"], x: p["x"] as number, y: p["y"] as number, w: p["w"] as number, h: p["h"] as number, rot: p["rot"] as number, look });
    } else {
      const sub = p["sub"] as Array<{ closed: unknown; n: unknown }> | undefined;
      if (!Array.isArray(sub) || !sub.length || !sub.every((s) => Array.isArray(s?.n) && s.n.length >= 6 && s.n.length % 6 === 0 && s.n.every(num))) return null;
      parts.push({ sub: sub.map((s) => ({ closed: s.closed === true, n: s.n as number[] })), look });
    }
  }
  const colours = Array.isArray(b["colours"]) ? (b["colours"] as unknown[]).filter((c): c is string => typeof c === "string" && /^#[0-9a-f]{6}([0-9a-f]{2})?$/i.test(c)).slice(0, 16) : [];
  return { ...brushOptions(b), parts, ...(colours.length ? { colours } : {}) };
}

export interface Stamp { x: number; y: number; angle: number; size: number; opacity: number; /** 0 to 1, by chance: which colour. */ pick: number }
/** Where a brush of `size` px sets itself along a line of [x, y] or [x, y, pressure] (lighter is smaller), at most `most`. */
export function stampsAlong(line: ReadonlyArray<readonly number[]>, size: number, o: BrushOptions, seed: number, most: number): Stamp[] {
  const rng = makeRng(seed), out: Stamp[] = [], step = Math.max(0.5, (size * o.spacing) / 100);
  let left = 0;
  const set = (x: number, y: number, way: number, press: number): void => {
    const off = (size * o.scatter) / 100, s = size * press * (1 - rng() * (o.vary / 100));
    const at = { x: x + rng.range(-off, off), y: y + rng.range(-off, off) };
    out.push({ ...at, angle: (o.follow ? way : 0) + (rng.range(-o.turn, o.turn) * Math.PI) / 180, size: Math.max(0.1, s), opacity: 1 - rng() * (o.fade / 100), pick: rng() });
  };
  if (line.length === 1) set(line[0]![0]!, line[0]![1]!, 0, line[0]![2] ?? 1);
  for (let i = 1; i < line.length && out.length < most; i++) {
    const a = line[i - 1]!, b = line[i]!, dx = b[0]! - a[0]!, dy = b[1]! - a[1]!, l = Math.hypot(dx, dy);
    // (a pressure of 0: the device tells none)
    for (; left <= l && l > 0 && out.length < most; left += step) { const t = left / l, p = (a[2] ?? 1) + ((b[2] ?? 1) - (a[2] ?? 1)) * t; set(a[0]! + dx * t, a[1]! + dy * t, Math.atan2(dy, dx), p > 0 ? Math.max(0.15, p) : 1); }
    left -= l;
  }
  return out;
}

/** A part's outline where a stamp puts it, in px. */
export const stamped = (p: BrushShape, s: Stamp): SubPath[] => {
  const c = Math.cos(s.angle) * s.size, n = Math.sin(s.angle) * s.size;
  return p.sub.map((q) => ({ closed: q.closed, n: Array.from({ length: q.n.length }, (_, i) => (i % 2 ? q.n[i - 1]! * n + q.n[i]! * c + s.y : q.n[i]! * c - q.n[i + 1]! * n + s.x)) }));
};
