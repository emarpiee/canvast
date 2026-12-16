import type { OptionSpec } from "../commands/types";
import { LOOKS } from "../doc/texture";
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

/** How a paint is written, named by the commands that take one: said whole in `read.paints` alone, it was most of every list of commands. */
export const PAINT_WORDS = 'a gradient, a mesh, or an objects fill (your own items repeated): read.paints says how each is written';
export const GRADIENT_DOC = 'a gradient: {"type":"linear","x0":0,"y0":0,"x1":1,"y1":1,"stops":[{"o":0,"c":"#ff8800"},{"o":1,"c":"#3e63dd"}]} (0 to 1 over its box; or "radial" with cx, cy, r, and for an oval ry and turn in degrees; "angular" with cx, cy, angle); a stop can be see-through (#rrggbbaa), or a saved colour it then follows: "c": {"style": id}; or a gradient mesh, colours that change every way at once (skin, folds, curved metal): {"type":"mesh","colours":[["#f4c9a8","#e8b08c"],["#d99a78","#b87758"]]}, 2 to 16 rows of 2 to 16, smooth between them, each see-through if wanted; "points": as many rows of [x, y], 0 to 1 over its box, moves them (default: evenly)';
/** A paint given by what it is made from, not as it is kept: an objects fill, a mesh. */
export const madeByName = (v: unknown): boolean => ["texture", "mesh"].includes(String((v as { type?: unknown } | null)?.type));
/** A paint made of the canvas's own items, said once for every command that takes one. */
export const PATTERN_DOC = [
  'an objects fill: your own items repeated as a pattern, live, on a shape, its outline, a picture\'s outline or a text\'s letters: {"type":"texture","src":{"kind":"objects","ids":[items, sheets or groups: each is one motif; "parts": true beside ids takes them apart, each shape one]}}, each of these optional: "look": a ready-made one to start from (' + LOOKS.map((l) => l.id).join(", ") + ")",
  '"tile": rect (grid), hex-h (brick rows), hex-v (half-drop columns), mirror, pinwheel, scatter (even, no grid to be seen), stripes (a row of each motif), rings or kaleidoscope (round the middle), edge (a border along the shape\'s edge; on an outline, along the line, as high as it is wide at scale 1); the last three do not repeat',
  '"scale" 0.01 to 100 (1: a motif is a quarter of the shape\'s longer side, with half the width of its widest outline counted in on every side: without outlines exactly that), "rotation" degrees, "offset" [x, y] shares of the shape, "spacing" [x, y] shares of a tile, -0.5 to 20, "align" start, center or end',
  '"background" "#rrggbb" or {"style": id} under the motifs, "filler" {"ids", "size" 0.05 to 1, "place" gaps (the widest) or between (neighbours)}: small motifs between the others, "whole" true: a whole number of tiles across, none cut, "fixed" true: keeps its size when the shape is resized',
  '"across" {"angle" degrees (0 the right, 90 down), "size", "skip", "fade"}: towards that side motifs get smaller, fewer or paler, each by 0 to 1',
  '"vary" {"each" true (each motif on its own; false: all as they lie), "order" sequence, shuffle or apart (never beside itself: the default with 3 ids or more), "cells" [["id", "id"], ["id", null]]: which motif is in which cell instead, as rows of a block that repeats (every id in src too; hex-v: every other column half a tile down; hex-h: every other row half a tile on), "weights" {"id": 0 to 20, …}: how often each motif comes (0 leaves it out, 1 when not named), "sizes" same or drawn (as big beside each other as on the canvas: for parts), "colours" ["#rrggbb" or {"style": id}, …]: each copy in one of them in place of its main colour, "rotation" ± degrees, "rotStep", "size" ± 0 to 0.9, "jitter" ± 0 to 0.5, "gap" 0 to 0.9: never overlapping, "flip" true, "skip" 0 to 0.95, "repeat": comes round after so many motifs, "seed"}',
  'a library picture (shapes only): "src":{"kind":"asset","hash"}, "mode" fill, fit, crop or tile. fill.makeTile makes one seamless tile of it',
].join("; ");
export const SHEET: OptionSpec = { name: "sheet", type: "id", doc: "a sheet to put it on: numbers are then px from that sheet's corner at 100%, whatever the view shows (read.item gives its size); or \"canvas\": on no sheet, in px of the canvas at 100% from a point that never moves (boxOnCanvas in read.item, read.items with sheet \"canvas\"). Left out: px of the view, which change as the person pans and zooms" };
