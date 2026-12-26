/**
 * Every filter and fill layer generator, by id: the registry the page and the filter helpers (workers, `filter-band.ts`) both read. Kept
 * apart from the runner (`filters.ts`), which needs the painting.
 */
import type { FilterDef } from "./filter-kit";
import { ADJUST_FILTERS } from "./filter-adjust";
import { CONVOLVE_FILTERS } from "./filter-convolve";
import { ART_FILTERS } from "./filter-art";
import { MAP_FILTERS } from "./filter-map";
import { HALFTONE_FILTERS } from "./filter-halftone";
import { GENERATORS } from "./generators";

/** Every filter, by the original's id. */
export const FILTERS: Readonly<Record<string, FilterDef>> = Object.fromEntries([...ADJUST_FILTERS, ...CONVOLVE_FILTERS, ...ART_FILTERS, ...HALFTONE_FILTERS, ...MAP_FILTERS].map((d) => [d.id, d]));
export const FILTER_IDS: readonly string[] = Object.keys(FILTERS).sort();

/** The original's generators as a fill layer uses them (`gen:<id>`): settings the filter window's fields show, painted by the runner over
 *  the whole box. Kept out of the Filter menu; Color is a plain fill layer. */
export const GENERATOR_DEFS: Readonly<Record<string, FilterDef>> = Object.fromEntries(
  GENERATORS.filter((g) => g.id !== "color").map((g): [string, FilterDef] => [
    `gen:${g.id}`,
    {
      id: `gen:${g.id}`,
      name: g.name,
      menu: g.name,
      group: "other",
      rows: g.rows,
      ...(g.widgets ? { widgets: g.widgets } : {}),
      ...(g.links ? { links: g.links } : {}),
      ...(g.hidden ? { hidden: g.hidden } : {}),
      ...(g.bands === false ? { bands: false as const } : {}),
      run: (io) => g.fill({ out: io.out, w: io.w, h: io.h, x0: io.x0, y0: io.y0, width: io.width, height: io.height, v: io.v, res: io.res }),
    },
  ]),
);
export const GENERATOR_IDS: readonly string[] = Object.keys(GENERATOR_DEFS);
/** A filter or a fill layer generator, by id. */
export const filterDef = (id: string): FilterDef | undefined => FILTERS[id] ?? GENERATOR_DEFS[id];
