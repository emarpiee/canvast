/**
 * The controls of a texture fill (ADR 0154), shown in the paint chooser under Image and Objects: where the source comes from, how it lies
 * in the shape, and (when it is repeated) on what grid. Both kinds share every control; the source row and the Mode choice are the only
 * differences. The fields are one table, so each is made and read the same way.
 */
import { esc } from "./format";
import { scrubNumbers } from "../colour-picker/scrub";
import { ICONS } from "./icons";
import type { TextureMode, TextureSource, TexturePaint, TextureVary, Across, TileAlign, TileType, VaryOrder } from "../doc/texture";
import { varyOf, withSource, LOOKS, MAX_WEIGHT, isLaid, repeats, MAX_COLOURS, MIN_FILLER, withLook, MAX_SCALE, MAX_SPACING, MIN_SPACING, MAX_VARY_JITTER, MAX_VARY_ROTATION, MAX_VARY_SIZE, MAX_VARY_SKIP, MIN_SCALE, TEXTURE_MODES, TILE_ALIGNS, TILE_TYPES, noVary , newTexture } from "../doc/texture";
import { pressCommand } from "../commands/registry";
import { morph } from "./redraw";
import { capList, showMoreButton } from "./show-more";

/** What the app gives the editor: the person's choices on the canvas and in files, and words for a source. */
export interface TextureHooks {
  /** Wait for a click on the canvas: a picture (`image`) or the objects under the pointer (`objects`). null: cancelled. */
  /** `now`: the objects it has, selected to start with. */
  pickSource(kind: "image" | "objects", now?: readonly string[]): Promise<TextureSource | null>;
  /** Choose one of the pictures already in the library (a panel beside `anchor`). null: none was chosen. */
  chooseFromLibrary(anchor: HTMLElement): Promise<TextureSource | null>;
  /** A picture file put in the library. null: it could not be. */
  importFile(file: File): Promise<TextureSource | null>;
  /** The average colour of a source (for the swatches and the density preview). */
  avg(src: TextureSource): string;
  /** The main colour of each motif of a source (so a look's background is one they can be seen on). */
  mains(src: TextureSource): string[];
  /** Each motif of a source: its items, and what the Layers call it. */
  motifs(src: TextureSource): Array<{ ids: readonly string[]; name: string }>;
  /** A few words for a source ("Picture sunset.png", "3 objects"). */
  describe(src: TextureSource): string;
}

let hooks: TextureHooks | null = null;
export const setTextureHooks = (h: TextureHooks | null): void => {
  hooks = h;
};
export const textureHooks = (): TextureHooks | null => hooks;

const LABEL: Record<TextureMode, string> = { fill: "Fill", fit: "Fit", crop: "Crop", tile: "Tile" };
const TILE_LABEL: Record<TileType, string> = { rect: "Grid", "hex-h": "Brick rows", "hex-v": "Brick columns", mirror: "Mirrored", pinwheel: "Pinwheel", scatter: "Scattered", stripes: "Stripes", rings: "Rings", kaleidoscope: "Kaleidoscope", edge: "Along edge" };
const ALIGN_LABEL: Record<TileAlign, string> = { start: "Start", center: "Centre", end: "End" };

const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));

interface Field {
  readonly key: string;
  readonly label: string;
  readonly min: number;
  readonly max: number;
  readonly step: number;
  readonly tiled?: true;
  /** Shown for objects only (a picture has one piece: nothing to choose between). */
  readonly objects?: true;
  get(t: TexturePaint): number;
  set(t: TexturePaint, v: number): TexturePaint;
}

/** Vary (ADR 0173): the values of the texture, or none varied yet. */
const varied = (t: TexturePaint): TextureVary => t.vary ?? noVary();
/** Without a motif named for each cell: an order is chosen instead. */
const noCells = (t: TexturePaint): TexturePaint => { const { cells: _c, ...vary } = varied(t); return { ...t, vary }; };
const withVary = (t: TexturePaint, patch: Partial<TextureVary>): TexturePaint => ({ ...t, vary: { ...varied(t), ...patch } });
const SEED_MAX = 2 ** 31 - 1;
const newSeed = (): number => 1 + Math.floor(Math.random() * (SEED_MAX - 1));

/** The number fields, in the order shown: percentages of the natural size, the box or the tile; the rotation in degrees. */
const FIELDS: readonly Field[] = [
  { key: "scale", label: "Scale %", min: MIN_SCALE * 100, max: MAX_SCALE * 100, step: 1, get: (t) => t.scale * 100, set: (t, v) => ({ ...t, scale: clamp(v / 100, MIN_SCALE, MAX_SCALE) }) },
  { key: "rotation", label: "Rotation °", min: -360, max: 360, step: 1, get: (t) => t.rotation, set: (t, v) => ({ ...t, rotation: clamp(v, -360, 360) }) },
  { key: "ox", label: "Offset X %", min: -1000, max: 1000, step: 1, get: (t) => t.offset[0] * 100, set: (t, v) => ({ ...t, offset: [clamp(v / 100, -1000, 1000), t.offset[1]] }) },
  { key: "oy", label: "Offset Y %", min: -1000, max: 1000, step: 1, get: (t) => t.offset[1] * 100, set: (t, v) => ({ ...t, offset: [t.offset[0], clamp(v / 100, -1000, 1000)] }) },
  { key: "sx", label: "Space across %", min: MIN_SPACING * 100, max: MAX_SPACING * 100, step: 1, tiled: true, get: (t) => t.spacing[0] * 100, set: (t, v) => ({ ...t, spacing: [clamp(v / 100, MIN_SPACING, MAX_SPACING), t.spacing[1]] }) },
  { key: "sy", label: "Space down %", min: MIN_SPACING * 100, max: MAX_SPACING * 100, step: 1, tiled: true, get: (t) => t.spacing[1] * 100, set: (t, v) => ({ ...t, spacing: [t.spacing[0], clamp(v / 100, MIN_SPACING, MAX_SPACING)] }) },
];
/** Vary each copy (ADR 0173): shown under the grid, when the texture is repeated. */
const VARY_FIELDS: readonly Field[] = [
  { key: "vrot", label: "Rotation ± °", min: 0, max: MAX_VARY_ROTATION, step: 1, tiled: true, get: (t) => varied(t).rotation, set: (t, v) => withVary(t, { rotation: clamp(v, 0, MAX_VARY_ROTATION) }) },
  { key: "vstep", label: "Rotation steps °", min: 0, max: 180, step: 1, tiled: true, get: (t) => varied(t).rotStep, set: (t, v) => withVary(t, { rotStep: clamp(v, 0, 180) }) },
  { key: "vsize", label: "Size ± %", min: 0, max: MAX_VARY_SIZE * 100, step: 1, tiled: true, get: (t) => varied(t).size * 100, set: (t, v) => withVary(t, { size: clamp(v / 100, 0, MAX_VARY_SIZE) }) },
  { key: "vjit", label: "Position ± %", min: 0, max: MAX_VARY_JITTER * 100, step: 1, tiled: true, get: (t) => varied(t).jitter * 100, set: (t, v) => withVary(t, { jitter: clamp(v / 100, 0, MAX_VARY_JITTER) }) },
  { key: "vskip", label: "Leave out %", min: 0, max: MAX_VARY_SKIP * 100, step: 1, tiled: true, get: (t) => varied(t).skip * 100, set: (t, v) => withVary(t, { skip: clamp(v / 100, 0, MAX_VARY_SKIP) }) },
  { key: "vseed", label: "Seed", min: 1, max: SEED_MAX, step: 1, tiled: true, get: (t) => varied(t).seed, set: (t, v) => withVary(t, { seed: clamp(Math.round(v), 1, SEED_MAX) }) },
];
/** How the pattern changes from one side of the shape to the other: nothing by default. */
const withAcross = (t: TexturePaint, patch: Partial<Across>): TexturePaint => {
  const { across: now, ...rest } = t, next = { angle: 0, size: 0, skip: 0, fade: 0, ...now, ...patch };
  return next.size || next.skip || next.fade ? { ...rest, across: next } : rest;
};
const ACROSS_FIELDS: readonly Field[] = [
  ...([["asize", "Smaller by %", "size"], ["askip", "Fewer by %", "skip"], ["afade", "Paler by %", "fade"]] as const).map(([key, label, k]): Field => ({ key, label, min: 0, max: 100, step: 1, tiled: true, get: (t) => (t.across?.[k] ?? 0) * 100, set: (t, v) => withAcross(t, { [k]: clamp(v / 100, 0, 1) }) })),
  { key: "adir", label: "Towards °", min: -360, max: 360, step: 15, tiled: true, get: (t) => t.across?.angle ?? 0, set: (t, v) => withAcross(t, { angle: clamp(v, -360, 360) }) },
];
const NUMBERS: readonly Field[] = [...FIELDS, ...VARY_FIELDS, ...ACROSS_FIELDS];
/** The motifs shown before "Show N more". */
const MOTIFS_SHOWN = 6;

interface Choice {
  readonly key: string;
  readonly label: string;
  readonly items: ReadonlyArray<readonly [string, string]>;
  readonly tiled?: true;
  readonly objects?: true;
  /** Shown for a picture only. */
  readonly image?: true;
  get(t: TexturePaint): string;
  set(t: TexturePaint, v: string): TexturePaint;
}
const CHOICES: readonly Choice[] = [
  { key: "mode", label: "Mode", image: true, items: TEXTURE_MODES.map((m) => [m, LABEL[m]] as const), get: (t) => t.mode, set: (t, v) => ({ ...t, mode: v as TextureMode }) },
  { key: "tile", label: "Grid", tiled: true, items: TILE_TYPES.map((m) => [m, TILE_LABEL[m]] as const), get: (t) => t.tile, set: (t, v) => ({ ...t, tile: v as TileType, ...(!t.vary && t.src.kind === "objects" && (v === "scatter" || v === "pinwheel" || v === "stripes" || isLaid(v as TileType)) ? { vary: noVary() } : {}) }) }, // (those are for separate motifs)
  { key: "align", label: "Align", tiled: true, items: TILE_ALIGNS.map((m) => [m, ALIGN_LABEL[m]] as const), get: (t) => t.align, set: (t, v) => ({ ...t, align: v as TileAlign }) },
  { key: "whole", label: "At the edges", tiled: true, items: [["cut", "Cut"], ["whole", "Whole tiles"]], get: (t) => (t.whole ? "whole" : "cut"), set: (t, v) => { const { whole: _w, ...rest } = t; return v === "whole" ? { ...rest, whole: true } : rest; } },
  { key: "fixed", label: "On resize", tiled: true, items: [["with", "Grows with it"], ["fixed", "Keeps its size"]], get: (t) => (t.fixed ? "fixed" : "with"), set: (t, v) => { const { fixed: _f, ...rest } = t; return v === "fixed" ? { ...rest, fixed: true } : rest; } },
];
/** The small motifs in the gaps. */
const FILLER_SIZE: Field = { key: "fsize", label: "Filler size %", min: MIN_FILLER * 100, max: 100, step: 1, tiled: true, get: (t) => (t.filler?.size ?? 0.3) * 100, set: (t, v) => (t.filler ? { ...t, filler: { ...t.filler, size: clamp(v / 100, MIN_FILLER, 1) } } : t) };
const VARY_CHOICES: readonly Choice[] = [
  { key: "veach", label: "Copies of", tiled: true, objects: true, items: [["all", "The arrangement"], ["each", "Each object"], ["parts", "Each shape"]], get: (t) => (!varyOf(t).each ? "all" : t.src.kind === "objects" && t.src.parts ? "parts" : "each"), set: (t, v) => {
    if (t.src.kind !== "objects") return t;
    const { parts: _p, ...src } = t.src;
    return withVary({ ...t, src: v === "parts" ? { ...src, parts: true } : src }, { each: v !== "all" });
  } },
  { key: "vorder", label: "Order", tiled: true, objects: true, items: [["sequence", "In turn"], ["shuffle", "Shuffled"], ["apart", "Never side by side"]], get: (t) => varied(t).order, set: (t, v) => withVary(noCells(t), { order: v as VaryOrder }) },
  { key: "vsizes", label: "Motif sizes", tiled: true, objects: true, items: [["same", "All the same"], ["drawn", "As drawn"]], get: (t) => varied(t).sizes ?? "same", set: (t, v) => { const { sizes: _s, ...rest } = varied(t); return { ...t, vary: v === "drawn" ? { ...rest, sizes: "drawn" } : rest }; } },
  { key: "vgap", label: "Overlap", tiled: true, items: [["may", "Allowed"], ["never", "Never"]], get: (t) => (varied(t).gap === undefined ? "may" : "never"), set: (t, v) => { const { gap, ...rest } = varied(t); return { ...t, vary: v === "never" ? { ...rest, gap: gap ?? 0.05 } : rest }; } },
  { key: "vflip", label: "Random flip", tiled: true, items: [["no", "No"], ["yes", "Yes"]], get: (t) => (varied(t).flip ? "yes" : "no"), set: (t, v) => withVary(t, { flip: v === "yes" }) },
];
const FILLER_PLACE: Choice = { key: "fplace", label: "Fillers go", tiled: true, items: [["gaps", "In the widest gaps"], ["between", "Between neighbours"]], get: (t) => t.filler?.place ?? "gaps", set: (t, v) => { if (!t.filler) return t; const { place: _p, ...rest } = t.filler; return { ...t, filler: v === "between" ? { ...rest, place: "between" } : rest }; } };
const SELECTS = [...CHOICES, ...VARY_CHOICES, FILLER_PLACE];

export interface TextureEditorOptions {
  kind: "image" | "objects";
  /** The texture now; null while no source has been chosen yet. */
  value: TexturePaint | null;
  /** A source was chosen (and `avg` is its average colour): the first texture, or the same one with another source. */
  onSource(src: TextureSource, avg: string): void;
  /** Every step while a number is typed, and once when it is settled. */
  onInput(t: TexturePaint): void;
  onChange(t: TexturePaint): void;
  /** A colour chosen beside this editor, from its button (a second press closes it). */
  pickColour?(from: HTMLElement, c: { name: string; value: string; onInput(hex: string): void; onChange(hex: string): void }): void;
  /** The size changed (a source row appeared): the popover is put in place again. */
  onResize?(): void;
}

/** The editor as an element; `destroy` takes it down. */
export function createTextureEditor(o: TextureEditorOptions): { el: HTMLElement; destroy(): void } {
  const el = document.createElement("div");
  el.className = "tex-editor";
  let t = o.value;
  /** Every motif is shown under How often, not the first few only. */
  let allMotifs = false;
  const shows = (f: { tiled?: true; objects?: true; image?: true }): boolean => (!f.objects || o.kind === "objects") && (!f.image || o.kind === "image");
  const number = (f: Field, extra = ""): string =>
    shows(f) ? `<div class="adj-row" data-tex-row="${f.key}"${f.tiled ? " data-tiled" : ""}><label class="adj-label" title="Double-click to reset" for="tex-${f.key}">${f.label}</label>${extra || "<span></span>"}<input type="number" class="adj-num" id="tex-${f.key}" data-tex-num="${f.key}" min="${f.min}" max="${f.max}" step="${f.step}" aria-label="${f.label}"></div>` : "";
  const select = (c: Choice): string =>
    shows(c) ? `<div class="adj-row has-select" data-tex-row="${c.key}"${c.tiled ? " data-tiled" : ""}><label class="adj-label" title="Double-click to reset" for="tex-${c.key}">${c.label}</label><select id="tex-${c.key}" data-tex-sel="${c.key}" aria-label="${c.label}">${c.items.map(([v, l]) => `<option value="${v}">${esc(l)}</option>`).join("")}</select><span></span></div>` : "";
  const vary = [VARY_CHOICES[0]!, ...VARY_FIELDS.slice(0, -1)].map((f) => ("items" in f ? select(f) : number(f))).join("") + VARY_CHOICES.slice(1).map(select).join("")
    + number(VARY_FIELDS.at(-1)!, `<button type="button" class="tex-newseed" data-tex-newseed aria-label="New seed" title="New seed: the same settings, other copies">${ICONS.shuffle}</button>`);
  el.innerHTML = `
    <div class="tex-source">
      ${o.kind === "image" ? `<button type="button" class="colour-save is-first" data-tex-lib>Choose from library…</button>` : ""}
      <button type="button" class="colour-save" data-tex-pick title="On the canvas or in the Layers">${o.kind === "image" ? "Select picture" : "Select objects"}</button>
      ${o.kind === "image" ? `<button type="button" class="colour-save" data-tex-file>Choose a file…</button><input type="file" accept="image/*" hidden data-tex-input>` : ""}
      <p class="op-note" data-tex-note role="status"></p>
    </div>
    <div class="tex-fields">
      ${o.kind === "objects" ? `<div class="adj-row has-select" data-tex-row="look"><label class="adj-label" for="tex-look">Look</label><select id="tex-look" data-tex-look title="A ready-made look: change anything after"><option value="">Choose a look</option>${LOOKS.map((l) => `<option value="${l.id}">${l.label}</option>`).join("")}</select></div>` : ""}
      <div class="tex-random"><button type="button" class="colour-save" data-tex-random title="Randomize">${ICONS.dice5}<span>Randomize</span></button><button type="button" class="colour-save" data-tex-reset data-testid="tex-reset" title="Reset the options; or double-click one's name for that one">${ICONS.listRestart}<span>Reset</span></button></div>
      ${select(CHOICES[0]!)}
      ${FIELDS.map((f) => number(f)).join("")}
      ${select(CHOICES[1]!)}
      ${select(CHOICES[2]!)}
      ${select(CHOICES[3]!)}
      ${select(CHOICES[4]!)}
      <div class="adj-row" data-tex-row="filler" data-tiled><span class="adj-label" title="Small objects in the gaps between the others">Fillers</span><span class="tex-parts"><button type="button" class="colour-save" data-tex-filler title="Select small objects to put in the gaps"></button><button type="button" class="colour-save" data-tex-filler-off aria-label="No fillers" title="No fillers">${ICONS.x}</button></span></div>
      ${number(FILLER_SIZE)}
      ${select(FILLER_PLACE)}
      ${o.kind === "objects" ? `<div class="adj-row" data-tex-row="colours" data-tiled><span class="adj-label" title="Each copy in one of these, in place of its main colour">Colours</span><span class="tex-parts" data-tex-colours></span></div>` : ""}
      <div class="adj-row" data-tex-row="background" data-tiled><label class="adj-label" title="Double-click for none" for="tex-background">Background</label><button type="button" class="set-colour" id="tex-background" data-tex-background aria-haspopup="dialog" aria-expanded="false" aria-label="Background colour" title="The colour under the tiles"><span class="set-colour-dot"></span><span class="set-colour-hex"></span></button></div>
      <p class="tex-vary-title" data-tiled>Vary each copy</p>
      ${vary}
      ${o.kind === "objects" ? `<div data-tex-motifs data-tiled><p class="tex-vary-title" title="1 as the others, 2 twice as often, 0 left out">How often</p><div class="tex-motifs" data-tex-weights></div></div>` : ""}
      <p class="tex-vary-title" data-tiled title="It changes from one side of the shape to the other">Towards one side</p>
      ${ACROSS_FIELDS.map((f) => number(f)).join("")}
      <button type="button" class="colour-save" data-tex-tile data-tiled data-command="fill.makeTile" title="One repeat of the pattern, beside the shape, to export">Make seamless tile</button>
    </div>`;
  const q = <T extends HTMLElement>(s: string): T => el.querySelector<T>(s)!;
  scrubNumbers(el); // (drag a name to change its number, as everywhere)
  const note = q("[data-tex-note]");
  const sync = (): void => {
    q(".tex-fields").hidden = !t;
    note.textContent = t ? (hooks?.describe(t.src) ?? "") : o.kind === "image" ? "Choose a picture to fill the shape with." : "Choose the objects to repeat over the shape.";
    if (!t) return;
    const tiled = t.mode === "tile";
    for (const r of el.querySelectorAll<HTMLElement>("[data-tiled]")) r.hidden = !tiled;
    for (const f of NUMBERS) {
      const i = el.querySelector<HTMLInputElement>(`[data-tex-num="${f.key}"]`);
      if (i && document.activeElement !== i) i.value = String(Math.round(f.get(t) * 100) / 100);
    }
    for (const c of SELECTS) {
      const s = el.querySelector<HTMLSelectElement>(`[data-tex-sel="${c.key}"]`);
      if (s) s.value = c.get(t);
    }
    const filler = q("[data-tex-filler]");
    filler.textContent = t.filler ? hooks?.describe({ ...t.filler, kind: "objects" }) ?? "" : "Select objects";
    filler.title = t.filler ? `${filler.textContent}: select others` : "Select small objects to put in the gaps";
    q("[data-tex-filler-off]").hidden = !t.filler;
    for (const k of ["fsize", "fplace"]) q(`[data-tex-row="${k}"]`).hidden = !tiled || !t.filler;
    const size = el.querySelector<HTMLInputElement>('[data-tex-num="fsize"]')!;
    if (document.activeElement !== size) size.value = String(Math.round(FILLER_SIZE.get(t)));
    const colours = el.querySelector<HTMLElement>("[data-tex-colours]"), list = t.vary?.colours ?? [];
    if (colours)
      morph(colours, list.map((c, i) => `<button type="button" class="pl-swatch" data-tex-colour="${i}" style="--sw:${c}" aria-label="Colour ${i + 1}: ${c}" title="Change it; a double-click takes it out"></button>`).join("") + (list.length < MAX_COLOURS ? `<button type="button" class="colour-save" data-tex-colour="${list.length}" aria-label="Add a colour" title="Add a colour">${ICONS.plus}</button>` : ""));
    q("[data-tex-tile]").hidden = !repeats(t);
    const weights = el.querySelector<HTMLElement>("[data-tex-weights]"), motifs = weights && tiled && varied(t).each ? (hooks?.motifs(t.src) ?? []) : [];
    if (weights) {
      weights.parentElement!.hidden = motifs.length < 2;
      const { shown, hidden, long } = capList(motifs, MOTIFS_SHOWN, allMotifs), own = varied(t).weights ?? {};
      // (a number being typed is left as it is)
      if (!weights.contains(document.activeElement) || (document.activeElement as HTMLElement).matches(".show-more")) morph(weights, shown.map((m, i) => {
        const id = m.ids.find((x) => x in own);
        return `<div class="adj-row"><label class="adj-label tex-motif" for="tex-w-${i}" title="${esc(m.name)}">${esc(m.name)}</label><input type="number" class="adj-num" id="tex-w-${i}" data-tex-weight="${i}" min="0" max="${MAX_WEIGHT}" step="1" value="${id === undefined ? 1 : own[id]}" aria-label="How often: ${esc(m.name)}"></div>`;
      }).join("") + (long ? showMoreButton({ open: allMotifs, hidden, attrs: "data-tex-more" }) : ""));
      for (const i of weights.querySelectorAll<HTMLInputElement>("[data-tex-weight]")) if (i !== document.activeElement) i.value = i.getAttribute("value")!; // (a number typed before is the field's own)
    }
    const under = q("[data-tex-background]");
    under.querySelector<HTMLElement>(".set-colour-dot")!.style.background = t.background ?? "transparent";
    under.querySelector<HTMLElement>(".set-colour-hex")!.textContent = t.background ?? "None";
    // (whole tiles only lie along the shape's sides when they are not turned)
    const laid = isLaid(t.tile), off: Record<string, string> = {
      whole: laid ? "Not for a pattern with no rows" : t.rotation !== 0 ? "Not while the pattern is turned" : "",
      align: laid ? "Not for a pattern with no rows" : "",
      fplace: laid || t.tile === "scatter" ? "Their gaps are found by the grid" : "",
      adir: t.across ? "" : "Set one of the three above first",
    };
    for (const [key, why] of Object.entries(off)) {
      const i = el.querySelector<HTMLInputElement | HTMLSelectElement>(`[data-tex-sel="${key}"], [data-tex-num="${key}"]`);
      if (i) (i.disabled = !!why), (i.title = why);
    }
    // the order is a choice only between several objects copied one by one
    const order = el.querySelector<HTMLElement>('[data-tex-row="vorder"]');
    if (order && tiled) order.hidden = !varied(t).each;
    const sizes = el.querySelector<HTMLElement>('[data-tex-row="vsizes"]');
    if (sizes && tiled) sizes.hidden = !varied(t).each;
    o.onResize?.();
  };
  const take = async (pick: Promise<TextureSource | null>): Promise<void> => {
    const src = await pick;
    if (!src || !hooks) return;
    const avg = hooks.avg(src);
    t = t ? withSource(t, src, avg) : null;
    o.onSource(src, avg);
  };
  // view-state: (a chooser's own control: what it gives goes to the command that opened it)
  q("[data-tex-pick]").addEventListener("click", () => void take(hooks!.pickSource(o.kind, t?.src.kind === "objects" ? t.src.ids : [])));
  // view-state: (a chooser's own control: what it gives goes to the command that opened it)
  el.querySelector<HTMLElement>("[data-tex-lib]")?.addEventListener("click", (e) => void take(hooks!.chooseFromLibrary(e.currentTarget as HTMLElement)));
  const file = el.querySelector<HTMLInputElement>("[data-tex-input]");
  // view-state: (a chooser's own control: what it gives goes to the command that opened it)
  el.querySelector("[data-tex-file]")?.addEventListener("click", () => file!.click());
  // view-state: (a chooser's own control: what it gives goes to the command that opened it)
  file?.addEventListener("change", () => {
    const f = file.files?.[0];
    if (f) void take(hooks!.importFile(f));
    file.value = "";
  });
  // Randomize: any mode (a picture), scale, turn, place, space, grid and align; one undo step.
  const pickOf = <T>(list: readonly T[]): T => list[Math.floor(Math.random() * list.length)]!;
  const between = (lo: number, hi: number): number => lo + Math.random() * (hi - lo);
  // Reset: as a new texture of this source; a double-click on a name: only that setting.
  const usual = (now: TexturePaint): TexturePaint => newTexture(now.src, hooks?.avg(now.src) ?? "#808080");
  // view-state: (a chooser's own control: what it gives goes to the command that opened it)
  q("[data-tex-reset]").addEventListener("click", () => void (t && change(usual(t), true)));
  // view-state: (a chooser's own control: what it gives goes to the command that opened it)
  el.addEventListener("dblclick", (e) => {
    const key = (e.target as HTMLElement).closest(".adj-label") && (e.target as HTMLElement).closest<HTMLElement>("[data-tex-row]")?.dataset["texRow"];
    if (!key || !t) return;
    const field = NUMBERS.find((f) => f.key === key);
    const choice = SELECTS.find((c) => c.key === key);
    if (key === "background") {
      const { background: _b, ...rest } = t;
      change(rest, true);
    } else if (field) change(field.set(t, field.get(usual(t))), true);
    else if (choice) change(choice.set(t, choice.get(usual(t))), true);
  });
  // view-state: (a chooser's own control: what it gives goes to the command that opened it)
  q("[data-tex-random]").addEventListener("click", () => {
    if (!t) return;
    const mode: TextureMode = o.kind === "image" ? pickOf(TEXTURE_MODES) : "tile";
    const tiled = mode === "tile";
    change(
      {
        ...t,
        mode,
        scale: clamp(Math.round(between(tiled ? 0.2 : 1, tiled ? 2.5 : 2) * 100) / 100, MIN_SCALE, MAX_SCALE),
        rotation: Math.round(between(-180, 180)),
        offset: [Math.round(between(-0.5, 0.5) * 100) / 100, Math.round(between(-0.5, 0.5) * 100) / 100],
        tile: tiled ? pickOf(TILE_TYPES.filter((x) => !isLaid(x))) : t.tile,
        spacing: tiled ? [Math.round(between(0, 0.6) * 100) / 100, Math.round(between(0, 0.6) * 100) / 100] : t.spacing,
        align: tiled ? pickOf(TILE_ALIGNS) : t.align,
        ...(tiled ? { vary: { ...varied(t), rotation: pickOf([0, 15, 45, 180]), size: pickOf([0, 0.2, 0.4]), jitter: pickOf([0, 0.1, 0.3]), skip: pickOf([0, 0, 0.2]), flip: Math.random() < 0.3, order: pickOf(["sequence", "shuffle"] as const), seed: newSeed() } } : {}),
      },
      true,
    );
  });
  // view-state: (a chooser's own control: what it gives goes to the command that opened it)
  q("[data-tex-filler]").addEventListener("click", () => void hooks!.pickSource("objects", t?.filler?.ids).then((src) => {
    if (t && src?.kind === "objects") change({ ...t, filler: { size: 0.3, ...(t.filler ? { size: t.filler.size, ...(t.filler.place ? { place: t.filler.place } : {}) } : {}), ids: src.ids, ...(src.parts ? { parts: true } : {}) } }, true);
  }));
  // view-state: (a chooser's own control: what it gives goes to the command that opened it)
  q("[data-tex-filler-off]").addEventListener("click", () => {
    if (!t) return;
    const { filler: _f, ...rest } = t;
    change(rest, true);
  });
  // view-state: (a chooser's own control: what it gives goes to the command that opened it)
  el.querySelector("[data-tex-look]")?.addEventListener("change", (e) => {
    const s = e.target as HTMLSelectElement;
    if (t && s.value) change(withLook(t, s.value, hooks?.mains(t.src)), true);
    s.value = "";
    e.stopPropagation();
  });
  // view-state: (a chooser's own control: what it gives goes to the command that opened it)
  el.querySelector("[data-tex-weights]")?.addEventListener("click", (e) => {
    if (!(e.target as HTMLElement).closest("[data-tex-more]")) return;
    allMotifs = !allMotifs;
    sync();
  });
  /** A motif's number: kept by one of its items, the one it was kept by before or its first. */
  const setWeight = (i: HTMLInputElement, final: boolean): void => {
    const m = t && hooks?.motifs(t.src)[Number(i.dataset["texWeight"])];
    if (!t || !m || i.value === "" || !Number.isFinite(Number(i.value))) return final ? sync() : undefined;
    const { weights: now, ...rest } = varied(t), w = clamp(Math.round(Number(i.value)), 0, MAX_WEIGHT), next = { ...now };
    for (const id of m.ids) delete next[id];
    if (w !== 1) next[m.ids[0]!] = w;
    change({ ...t, vary: { ...rest, ...(Object.keys(next).length ? { weights: next } : {}) } }, final);
  };
  const setColours = (colours: readonly string[], final: boolean): void => {
    if (!t) return;
    const { colours: _c, ...rest } = varied(t);
    change({ ...t, vary: { ...rest, ...(colours.length ? { colours } : {}) } }, final);
  };
  const colourRow = el.querySelector<HTMLElement>("[data-tex-colours]");
  // view-state: (a chooser's own control: what it gives goes to the command that opened it)
  colourRow?.addEventListener("click", (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>("[data-tex-colour]");
    if (!b || !t || e.detail > 1) return;
    const i = Number(b.dataset["texColour"]), now = (): string[] => [...(t?.vary?.colours ?? [])];
    const put = (hex: string, final: boolean): void => { const l = now(); l[i] = hex; setColours(l, final); };
    if (i === now().length) put("#3e63dd", true);
    o.pickColour?.(b, { name: "Colour", value: now()[i] ?? "#3e63dd", onInput: (hex) => put(hex, false), onChange: (hex) => put(hex, true) });
  });
  // view-state: (a chooser's own control: what it gives goes to the command that opened it)
  colourRow?.addEventListener("dblclick", (e) => {
    const i = Number((e.target as HTMLElement).closest<HTMLElement>("[data-tex-colour]")?.dataset["texColour"] ?? NaN), l = [...(t?.vary?.colours ?? [])];
    e.stopPropagation();
    if (i < l.length) l.splice(i, 1), setColours(l, true);
  });
  // commands: fill.makeTile
  q("[data-tex-tile]").addEventListener("click", () => void pressCommand("fill.makeTile"));
  // view-state: (a chooser's own control: what it gives goes to the command that opened it)
  q("[data-tex-background]").addEventListener("click", (e) => {
    const b = e.currentTarget as HTMLElement;
    o.pickColour?.(b, {
      name: "Background colour", value: t?.background ?? "#ffffff",
      onInput: (background) => t && change({ ...t, background }, false),
      onChange: (background) => t && change({ ...t, background }, true),
    });
  });
  // view-state: (a chooser's own control: what it gives goes to the command that opened it)
  q("[data-tex-newseed]")?.addEventListener("click", () => {
    if (t) change(withVary(t, { seed: newSeed() }), true);
  });
  const change = (next: TexturePaint, final: boolean): void => {
    t = next;
    sync();
    (final ? o.onChange : o.onInput)(next);
  };
  // view-state: (a chooser's own control: what it gives goes to the command that opened it)
  el.addEventListener("input", (e) => {
    const w = (e.target as HTMLElement).closest<HTMLInputElement>("[data-tex-weight]");
    if (w) return setWeight(w, false);
    const i = (e.target as HTMLElement).closest<HTMLInputElement>("[data-tex-num]");
    const f = i && [...NUMBERS, FILLER_SIZE].find((x) => x.key === i.dataset["texNum"]);
    if (t && f && i.value !== "" && Number.isFinite(Number(i.value))) change(f.set(t, Number(i.value)), false);
  });
  // view-state: (a chooser's own control: what it gives goes to the command that opened it)
  el.addEventListener("change", (e) => {
    const target = e.target as HTMLElement;
    const i = target.closest<HTMLInputElement>("[data-tex-num]");
    const s = target.closest<HTMLSelectElement>("[data-tex-sel]");
    if (!t) return;
    const w = target.closest<HTMLInputElement>("[data-tex-weight]");
    if (w) return setWeight(w, true);
    if (i) {
      const f = [...NUMBERS, FILLER_SIZE].find((x) => x.key === i.dataset["texNum"])!;
      if (i.value === "" || !Number.isFinite(Number(i.value))) return sync();
      change(f.set(t, Number(i.value)), true);
    } else if (s) {
      const c = SELECTS.find((x) => x.key === s.dataset["texSel"]);
      if (c) change(c.set(t, s.value), true);
    }
  });
  sync();
  return { el, destroy: () => el.remove() };
}
