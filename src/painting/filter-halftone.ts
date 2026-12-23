/**
 * Halftone (Artistic): turns the layer into a printed-looking screen of dots or lines, as the original's Halftone filter. A pattern
 * generator (Screentone by default) makes a grey screen; each pixel's own value is pushed up or down by it, then cut by a hardness
 * curve. Three modes, as the original's:
 *  - Intensity: the pixel's brightness makes a mask that lays the foreground colour over the background colour (the layer's alpha kept);
 *  - Independent Channels: each colour channel screened on its own (by default at three screen angles, as in print);
 *  - Alpha: only the alpha channel screened.
 * Its screens: Color, Gradient, Multigrid, Pattern, Screentone and Simplex Noise (generators.ts), each page's chosen on its own.
 * The settings keep the original's configuration keys: each page's under its prefix ("intensity_", "RGBA_channel0_"… for blue, green,
 * red in that order, "alpha_"), and the page's generator's settings under "<prefix>generator_<generator id>_".
 */
import type { PaintSetting } from "./tool-options";
import { type FilterDef, type FilterIO, type FilterValues, bool, clamp, num, rgbOf, str, toU8 } from "./filter-kit";
import { GENERATORS, type GeneratorDef, overTable } from "./generators";

const qRound = (d: number): number => (d >= 0 ? Math.trunc(d + 0.5) : Math.trunc(d - 0.5));

/** The original's hardness curve over 0..255 (1: a hard threshold at the middle). */
export function hardnessTable(hardness: number): Uint8Array {
  const t = new Uint8Array(256);
  if (Math.abs(hardness - 1) * 1e12 <= Math.min(Math.abs(hardness), 1)) {
    for (let i = 0; i < 256; i++) t[i] = i < 128 ? 0 : 255;
    return t;
  }
  const m = 1 / (1 - hardness), b = -m * (hardness / 2);
  for (let i = 0; i < 256; i++) t[i] = clamp(qRound((m * (i / 255) + b) * 255), 0, 255);
  return t;
}
/** How strongly the screen moves each value (most in the middle greys), as the original's table. */
export function noiseWeightTable(hardness: number): Uint8Array {
  const t = new Uint8Array(256), h = hardness * 0.99;
  for (let i = 0; i < 256; i++) t[i] = clamp(qRound((2 - Math.abs(4 * (i / 255) - 2) + h) * 255), 0, 255);
  return t;
}

// The pages: the original's tabs (one per mode; Independent Channels shows one per colour channel, in the colour space's order).
interface Page {
  p: string;
  title: string;
  mode: string;
  /** The screentone's angle on this page by default (the original's per-channel screen angles). */
  rotation: number;
  /** The page shows foreground and background colours (Intensity only). */
  colours: boolean;
  /** The layer byte it screens (none: Intensity). */
  byte?: number;
}
const PAGES: readonly Page[] = [
  { p: "intensity_", title: "Intensity", mode: "intensity", rotation: 45, colours: true },
  { p: "RGBA_channel0_", title: "Blue", mode: "independent_channels", rotation: 15, colours: false, byte: 2 },
  { p: "RGBA_channel1_", title: "Green", mode: "independent_channels", rotation: 45, colours: false, byte: 1 },
  { p: "RGBA_channel2_", title: "Red", mode: "independent_channels", rotation: 75, colours: false, byte: 0 },
  { p: "alpha_", title: "Alpha", mode: "alpha", rotation: 45, colours: false, byte: 3 },
];

const genKey = (page: Page, g: GeneratorDef, k: string): string => `${page.p}generator_${g.id}_${k}`;
// Rows that have no `when` of their own show with their generator; rows that have one follow that row (which shows with the generator).
const genFirst = [...GENERATORS].sort((a, b) => +a.rows.some((r) => r.section) - +b.rows.some((r) => r.section));

function pageRows(page: Page): PaintSetting[] {
  const on = ["mode", page.mode], screen = `${page.title} › Screen Generator`, post = `${page.title} › Postprocessing`;
  const rows: PaintSetting[] = [
    { k: page.p + "generator", t: "choice", label: "Screen Generator", opts: [["", "None"], ...GENERATORS.map((g) => [g.id, g.name] as [string, string])], def: "screentone", when: on, section: screen },
  ];
  for (const g of genFirst)
    for (const r of g.rows) {
      const def = g.id === "screentone" && r.k === "rotation" ? page.rotation : g.id === "screentone" && r.k === "contrast" ? 50 : r.def;
      rows.push({
        ...r,
        k: genKey(page, g, r.k),
        def,
        when: r.when ? [genKey(page, g, r.when[0]!), ...r.when.slice(1)] : [page.p + "generator", g.id],
        section: r.section ? `${screen} › ${r.section}` : screen,
      } as PaintSetting);
    }
  rows.push(
    { k: page.p + "hardness", t: "range", label: "Hardness", min: 0, max: 100, step: 0.01, def: 80, usual: [0, 100], when: on, section: post },
    { k: page.p + "invert", t: "toggle", label: "Invert", def: false, when: on, section: post },
  );
  if (page.colours)
    rows.push(
      { k: page.p + "foreground_color", t: "colour", label: "Foreground", def: "#000000", when: on, section: post },
      { k: page.p + "foreground_opacity", t: "range", label: "Opacity", min: 0, max: 100, step: 1, def: 100, usual: [0, 100], when: on, section: post },
      { k: page.p + "background_color", t: "colour", label: "Background", def: "#ffffff", when: on, section: post },
      { k: page.p + "background_opacity", t: "range", label: "Opacity", min: 0, max: 100, step: 1, def: 100, usual: [0, 100], when: on, section: post },
    );
  return rows;
}

const HIDDEN: FilterValues = { color_model_id: "RGBA" };
for (const page of PAGES) for (const g of GENERATORS) for (const [k, v] of Object.entries(g.hidden ?? {})) HIDDEN[genKey(page, g, k)] = v;

// The page's generator painted in grey and alpha over the box (reused between runs).
let screenBuf = new Uint8ClampedArray(0);
function screenOf(io: FilterIO, p: string): Uint8ClampedArray | null {
  const g = GENERATORS.find((x) => x.id === str(io.v, p + "generator"));
  if (!g) return null;
  const n = io.w * io.h * 4;
  if (screenBuf.length < n) screenBuf = new Uint8ClampedArray(n);
  const out = screenBuf.subarray(0, n);
  g.fill({ out, w: io.w, h: io.h, x0: io.x0, y0: io.y0, width: io.width, height: io.height, v: io.v, p: `${p}generator_${g.id}_`, gray: true, res: io.res });
  return out;
}

/** One screened value: the value moved by the screen (grey `s`, alpha `sa`), then through the hardness curve, as the original. */
const screened = (d: number, s: number, sa: number, nw: Uint8Array, hl: Uint8Array): number => hl[clamp(d + Math.trunc(((s - 128) * nw[d]! * sa) / 0xfe01), 0, 255)]!;

function intensity(io: FilterIO, page: Page): void {
  const scr = screenOf(io, page.p);
  if (!scr) return;
  const v = io.v, p = page.p, h = num(v, p + "hardness") / 100, nw = noiseWeightTable(h), hl = hardnessTable(h), invert = bool(v, p + "invert");
  const lut = overTable(rgbOf(str(v, p + "foreground_color")), toU8(num(v, p + "foreground_opacity") / 100), rgbOf(str(v, p + "background_color")), toU8(num(v, p + "background_opacity") / 100), false);
  const d = io.out;
  for (let i = 0; i < d.length; i += 4) {
    const grey = Math.trunc((d[i]! * 30 + d[i + 1]! * 59 + d[i + 2]! * 11 + 50) / 100), r = screened(grey, scr[i]!, scr[i + 3]!, nw, hl);
    const m = (invert ? r : 255 - r) * 4, a = lut[m + 3]! * d[i + 3]! + 0x80;
    d[i] = lut[m]!;
    d[i + 1] = lut[m + 1]!;
    d[i + 2] = lut[m + 2]!;
    d[i + 3] = ((a >> 8) + a) >> 8; // the layer's alpha kept ("destination in")
  }
}

/** One byte of each pixel screened (a colour channel or the alpha). */
function channel(io: FilterIO, page: Page): void {
  const scr = screenOf(io, page.p);
  if (!scr) return;
  const v = io.v, h = num(v, page.p + "hardness") / 100, nw = noiseWeightTable(h), hl = hardnessTable(h), invert = bool(v, page.p + "invert");
  const d = io.out, b = page.byte!;
  for (let i = 0; i < d.length; i += 4) {
    const r = screened(invert ? d[i + b]! : 255 - d[i + b]!, scr[i]!, scr[i + 3]!, nw, hl);
    d[i + b] = invert ? r : 255 - r;
  }
}

export const HALFTONE_FILTERS: readonly FilterDef[] = [
  {
    id: "halftone",
    name: "Halftone",
    menu: "Halftone",
    group: "artistic",
    rows: [
      { k: "mode", t: "choice", label: "Mode", opts: [["intensity", "Intensity"], ["independent_channels", "Independent Channels"], ["alpha", "Alpha"]], def: "intensity" },
      ...PAGES.flatMap(pageRows),
    ],
    hidden: HIDDEN,
    // (a generator's gradient or pattern, picked on its page while that page's generator is it)
    widgets: PAGES.flatMap((page) => GENERATORS.flatMap((g) => (g.widgets ?? []).map((w) => ({ ...w, key: genKey(page, g, w.key), when: [page.p + "generator", g.id] })))),
    links: PAGES.flatMap((page) => GENERATORS.flatMap((g) => (g.links ?? []).map((l) => ({ key: genKey(page, g, l.key), a: genKey(page, g, l.a), b: genKey(page, g, l.b) })))),
    run(io) {
      const mode = str(io.v, "mode");
      if (mode === "intensity") intensity(io, PAGES[0]!);
      else if (mode === "independent_channels") for (const page of PAGES.slice(1, 4)) channel(io, page);
      else if (mode === "alpha") channel(io, PAGES[4]!);
    },
  },
];
