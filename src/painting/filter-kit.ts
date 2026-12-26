/**
 * What every filter of the Filter menu is made of, and the small helpers they share. A filter is one entry of a group's list (the files
 * filter-*.ts): its id and names as the original has them, its settings as rows, how far round the box it reads, and its work on the
 * pixels. The runner (filters.ts) gives it the layer's pixels round the box and keeps what it writes inside the box.
 */
import type { PaintSetting } from "./tool-options";

/** A filter setting's value: a number, a choice, a tick, a colour ("#rrggbb") or a curve as the original writes it ("0,0;1,1;"). */
export type FilterValue = number | string | boolean;
export type FilterValues = Record<string, FilterValue>;

/** The groups of the Filter menu, in the original's order (its menu file). */
export const FILTER_GROUP_IDS = ["adjust", "artistic", "blur", "color", "edge", "emboss", "enhance", "map", "other"] as const;
export type FilterGroup = (typeof FILTER_GROUP_IDS)[number];
export const FILTER_GROUP_NAMES: Record<FilterGroup, string> = { adjust: "Adjust", artistic: "Artistic", blur: "Blur", color: "Colors", edge: "Edge Detection", emboss: "Emboss", enhance: "Enhance", map: "Map", other: "Other" };

/** A setting that the app's rows cannot draw: drawn by the filter window itself. With `when` ([key, value, value…]), shown only while that
 *  row's value is one of those (and that row is shown), as a row's own `when`. */
export type FilterWidget = { when?: readonly string[] } & (
  /** One curve per channel (`curve0`…), the channel shown picked by `activeCh` (the original's Color Adjustment). */
  | { kind: "curves"; channels: readonly (readonly [id: string, label: string])[] }
  /** As `curves`, each curve with the channel that drives it (`driver0`…: the index of a channel) (Cross-channel). */
  | { kind: "crossCurves"; channels: readonly (readonly [id: string, label: string])[] }
  /** A gradient resource picked by name into `key` (Gradient Map). */
  | { kind: "gradient"; key: string }
  /** A palette resource picked by name into `key` (Palettize). */
  | { kind: "palette"; key: string }
  /** A list of colours edited in the window, kept in `key` as "#rrggbb,#rrggbb,…"; with `grid`, a fixed grid read row by row, each cell
   *  with its tick ("-#rrggbb" when off), as Index Colors' window. */
  | { kind: "colours"; key: string; grid?: { rows: readonly string[]; cols: number } }
  /** Levels' own window (levels-widget.ts): `key` is its mode. */
  | { kind: "levels"; key: "mode" }
  /** Threshold's histogram and slider (levels-widget.ts) over its `key` row. */
  | { kind: "threshold"; key: "threshold" }
  /** An image from the Library picked into `key` (Color Transfer). */
  | { kind: "image"; key: string }
  /** A pattern of the Patterns panel picked by name into `key` (dithering by pattern, Halftone's pattern screen). */
  | { kind: "pattern"; key: string }
);

/** What a filter is given to work on. */
export interface FilterIO {
  /** The layer's pixels round the box (RGBA, not premultiplied, 8 bits): `sw` × `sh`, the box at `ox`, `oy` inside it. */
  src: Uint8ClampedArray;
  sw: number;
  sh: number;
  ox: number;
  oy: number;
  /** The box: `w` × `h`. `out` holds the box's own pixels as they are when the work starts; the filter writes its result there. */
  w: number;
  h: number;
  out: Uint8ClampedArray;
  /** Where the box is in the painting (for what depends on the place: tiles, waves, noise seeded by position). */
  x0: number;
  y0: number;
  /** The whole painting's size (for what depends on the image's edges, as Round Corners). */
  width: number;
  height: number;
  /** The settings, each one there (the runner fills in defaults). */
  v: FilterValues;
  /** The resources a widget picked, read for the work (a gradient, a palette, an image's pixels), by the key that names them. */
  res: Record<string, unknown>;
  /** On a filter layer or mask: the result is the one over the whole painting, whatever box is worked out (see `layerMargin`). */
  whole?: boolean;
}

export interface FilterDef {
  /** The original's id (its KoID), so files and filter layers name it the same. */
  id: string;
  /** False: its result over a box is not the same worked out in bands of rows (it reads more than its margin): run whole (`filter-band.ts`). */
  bands?: false;
  /** The rows its work comes in, from the box's top (its bands are cut only between them, so their results are the same as whole). */
  bandStep?(v: FilterValues, w: number, h: number): number;
  /** Its name as the original's filter list and window title show it. */
  name: string;
  /** Its name in the Filter menu, as the original's menu entry (without its accelerator and "..."). */
  menu: string;
  group: FilterGroup;
  /** The original's default shortcut. */
  keys?: string;
  /** Its settings as the app's rows draw them (none: it runs at once, with no window, as the original's). */
  rows?: readonly PaintSetting[];
  /** Settings drawn by the window itself. */
  widgets?: readonly FilterWidget[];
  /** Two sizes linked by the chain button beside the first (its tick kept in `key`, no row of its own): the same value (as the original's
   *  blur radii), or the same ratio as when they were linked (`ratio`, as its multi-number widgets). */
  links?: readonly { key: string; a: string; b: string; ratio?: true }[];
  /** Values kept that no row shows (seeds, an active channel). */
  hidden?: FilterValues;
  /** Values the rows' `when` can name that no row keeps, worked out from the values (HSV Adjustment's ranges by type and Colorize). */
  view?(v: FilterValues): Record<string, string>;
  /** After a row changed `k` in the window (from `before`): what the filter's window changes with it (HSV Adjustment rescales its sliders
   *  when Colorize is switched, as the original). */
  follow?(k: string, v: FilterValues, before: FilterValue | undefined): void;
  /** The colours along a range row's bar, as a CSS gradient (HSV Adjustment's coloured sliders); undefined: the usual bar. */
  track?(k: string, v: FilterValues): string | undefined;
  /** It shows its window even with no settings (the original asks: "No configuration options"). */
  asks?: boolean;
  /** How many pixels round the box it reads (the original's neededRect). "all": the whole layer. */
  margin?: (v: FilterValues) => number | "all";
  /** On a filter layer or mask, where it works as its result over the whole painting (`io.whole`): how far round the box it reads then,
   *  when that is less than `margin` (a filter whose own result depends on the box it is given). */
  layerMargin?: (v: FilterValues) => number;
  /** The work. */
  run(io: FilterIO): void;
}

/** A value as a number, a string or a tick, whatever was kept. */
export const num = (v: FilterValues, k: string): number => {
  const x = v[k];
  return typeof x === "number" ? x : typeof x === "boolean" ? (x ? 1 : 0) : Number(x) || 0;
};
export const str = (v: FilterValues, k: string): string => String(v[k] ?? "");
export const bool = (v: FilterValues, k: string): boolean => v[k] === true || v[k] === "true" || v[k] === 1;

/** "#rrggbb" as 0..255 values. */
export function rgbOf(hex: string): [number, number, number] {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  const n = m ? parseInt(m[1]!, 16) : 0;
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export const clamp = (v: number, lo: number, hi: number): number => (v < lo ? lo : v > hi ? hi : v);
/** A number to a whole one as the original's float2int does: a half added, then cut toward 0. */
export const f2i = (x: number): number => Math.trunc(x + 0.5);
/** A 0..1 value to 8 bits, as the original scales a float to 8 bits (× 255, kept in range, then float2int). */
export const toU8 = (f: number): number => f2i(clamp(f * 255, 0, 255));
/** 8 bits to 16 and back, as the original's UINT8_TO_UINT16 and UINT16_TO_UINT8 (KoIntegerMaths.h). */
export const u8To16 = (v: number): number => v | (v << 8);
export const u16To8 = (c: number): number => (c - (c >> 8) + 128) >> 8;

/** What `io.res[key]` holds for each widget: a gradient (gradient.ts's Gradient, foreground and background already baked in), a
 *  palette's colours, an image's or a pattern's pixels (FilterImage). Missing (null) when nothing is picked or it cannot be read: the filter then leaves the box as it is. */
export interface FilterPalette {
  name: string;
  colours: ReadonlyArray<readonly [number, number, number]>;
}
export interface FilterImage {
  data: Uint8ClampedArray;
  width: number;
  height: number;
}

/**
 * The resources a widget or a layer style names, read for the work (a gradient baked with the colours, a palette, an image's or a pattern's
 * pixels): null while one is still being read (the app draws again once it is) or when it cannot be. Set by the app.
 */
let resolver: (kind: "gradient" | "palette" | "image" | "pattern", id: string) => unknown = () => null;
export const setFilterResources = (f: typeof resolver): void => void (resolver = f);
export const resolveResource = (kind: "gradient" | "palette" | "image" | "pattern", id: string): unknown => resolver(kind, id);
