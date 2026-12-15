import type { OptionSpec } from "../commands/types";
import type { FontChoice } from "../ui/font-choice";

/** What several commands say the same way to who calls them by numbers: a gradient, a sheet, a font by its name. */
export interface FontRow { id: string | null; name: string; family: string; style: string; weight: number; italic: boolean; /** handwriting, serif, sans-serif or monospace, when the font says. */ category?: string }

/** The font a name means: its whole name, else its family (its regular, upright face before others). */
export function fontNamed<T extends { name: string; family: string; weight: number; italic: boolean }>(fonts: readonly T[], name: string): T | undefined {
  const n = name.trim().toLowerCase();
  const of = fonts.filter((f) => f.family.toLowerCase() === n);
  return fonts.find((f) => f.name.toLowerCase() === n) ?? [...of].sort((a, b) => Number(a.italic) - Number(b.italic) || Math.abs(a.weight - 400) - Math.abs(b.weight - 400))[0];
}
export const noFont = (name: string, fonts: readonly { family: string }[]): string => `No font "${name}" in the library. It has: ${[...new Set(fonts.map((f) => f.family))].slice(0, 20).join(", ")}.`;
export const fontRows = (list: readonly FontChoice[], namesOf: (hash: string) => { family: string; style: string; weight: number; italic: boolean; category?: string }): FontRow[] => [
  { id: null, name: "Inter", family: "Inter", style: "Regular", weight: 400, italic: false, category: "sans-serif" },
  ...list.filter((f) => !f.unusable).map((f) => {
    const n = namesOf(f.hash);
    return { id: f.hash, name: f.name, family: n.family || f.name, style: n.style || "Regular", weight: n.weight, italic: n.italic, ...(n.category ? { category: n.category } : {}) };
  }),
];

export const GRADIENT_DOC = 'a gradient: {"type":"linear","x0":0,"y0":0,"x1":1,"y1":1,"stops":[{"o":0,"c":"#ff8800"},{"o":1,"c":"#3e63dd"}]} (0 to 1 over its box; or "radial" with cx, cy, r; "angular" with cx, cy, angle); a stop can be see-through (#rrggbbaa)';
export const SHEET: OptionSpec = { name: "sheet", type: "id", doc: "a sheet to put it on: numbers are then px from that sheet's corner at 100%, whatever the view shows (read.item gives its size)" };
