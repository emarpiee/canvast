import type { PenKind, Taper } from "../doc/pen-line";

/** What the pens and their tapers are called, wherever one is chosen. */
export const PEN_NAMES: ReadonlyArray<[PenKind, string]> = [["fine", "Fine"], ["pencil", "Pencil"], ["ink", "Ink"], ["brush", "Brush"], ["marker", "Marker"], ["highlighter", "Highlighter"], ["crayon", "Crayon"], ["watercolour", "Watercolour"], ["dashed", "Dashed"]];
export const TAPER_NAMES: ReadonlyArray<[Taper | "none", string]> = [["none", "None"], ["start", "Thin start"], ["end", "Thin end"], ["both", "Both ends"]];
