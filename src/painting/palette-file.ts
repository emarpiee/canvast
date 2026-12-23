/**
 * Palettes as files keep them, read as the original's colour-set reader reads its own palettes (.kpl: a zip holding colorset.xml) and GIMP
 * palettes (.gpl): their name and their colours, in the order the file lists them. Only colours written in RGB (8 bits or floats) and grey
 * are read; a swatch in another colour model (Lab, CMYK, XYZ) is left out.
 */
import { f2i, type FilterPalette } from "./filter-kit";
import { parseXml } from "./ora";
import type { BundleReader } from "./brush-file";

const clamp8 = (v: number): number => f2i(v < 0 ? 0 : v > 255 ? 255 : v);
/** A whole number as text, or 0 when it is not one (as a string's toInt reads it). */
const toInt = (x: string): number => (/^[+-]?\d+$/.test(x) ? parseInt(x, 10) : 0);

/** A GIMP palette: "GIMP Palette", an optional "Name:" and "Columns:" line, "#" comments, then "r g b name" lines (each value kept in 0..255). */
export function readGpl(text: string, fileName: string): FilterPalette | null {
  const lines = text.split(/\r\n|\r|\n/);
  if (text.length < 12 || !lines[0]!.startsWith("GIMP Palette")) return null;
  let i = 1, name = fileName.replace(/\.[^.]+$/, "");
  if (lines[1]?.startsWith("Name: ")) {
    name = lines[1].split(":")[1]!.trim();
    i = 2;
    if (lines[2]?.startsWith("Columns: ")) i = 3;
  }
  const colours: Array<[number, number, number]> = [];
  for (; i < lines.length; i++) {
    const l = lines[i]!;
    if (l.startsWith("#") || !l) continue;
    const a = l.replace(/\t/g, " ").split(" ").filter(Boolean);
    if (a.length < 3) continue;
    const n = a.slice(0, 3).map((x) => Math.min(255, Math.max(0, toInt(x))));
    colours.push([n[0]!, n[1]!, n[2]!]);
  }
  return { name, colours };
}

/** A swatch's colour as the colour-set file writes it: an RGB element (r, g, b from 0 to 1) or a Gray one (g). */
function swatchColour(tag: { name: string; attrs: Record<string, string> }): [number, number, number] | null {
  const f = (k: string): number => Number(tag.attrs[k]);
  if (tag.name === "RGB") {
    const [r, g, b] = [f("r"), f("g"), f("b")];
    return [r, g, b].every(Number.isFinite) ? [clamp8(r * 255), clamp8(g * 255), clamp8(b * 255)] : null;
  }
  if (tag.name === "Gray") {
    const g = f("g");
    return Number.isFinite(g) ? [clamp8(g * 255), clamp8(g * 255), clamp8(g * 255)] : null;
  }
  return null;
}

/** A colour set's colorset.xml: its name, the colours of its main group, then of each named group. */
export function readColorsetXml(xml: string): FilterPalette | null {
  const root = parseXml(xml);
  if (!root || root.name !== "ColorSet") return null;
  const colours: Array<readonly [number, number, number]> = [];
  const group = (g: typeof root): void => {
    for (const s of g.children) {
      if (s.name !== "ColorSetEntry") continue;
      const c = s.children[0] ? swatchColour(s.children[0]) : null;
      if (c) colours.push(c);
    }
  };
  group(root);
  for (const g of root.children) if (g.name === "Group") group(g);
  return { name: root.attrs["name"] ?? "", colours };
}

/** A palette file's colours (.gpl, or a .kpl opened as a zip), or null when it is not one this reads. */
export async function readPaletteFile(name: string, bytes: Uint8Array, openZip: (b: Uint8Array) => Promise<BundleReader | null>): Promise<FilterPalette | null> {
  const head = new TextDecoder().decode(bytes.subarray(0, 12));
  if (head.startsWith("GIMP Palette")) return readGpl(new TextDecoder().decode(bytes), name);
  if (!/\.kpl$/i.test(name)) return null;
  const z = await openZip(bytes);
  const xml = z?.names.includes("colorset.xml") ? await z.read("colorset.xml") : null;
  const p = xml ? readColorsetXml(new TextDecoder().decode(xml)) : null;
  return p ? { ...p, name: p.name || name.replace(/\.[^.]+$/, "") } : null;
}

// ---- a palette as the Palette panel edits it: groups of swatches at their places in a grid, as the original's colour set

/** A swatch: its colour, name, id and whether it is a spot colour. */
export interface Swatch {
  hex: string;
  name: string;
  id: string;
  spot: boolean;
}
/** A group of swatches: its name ("" for the palette's own, shown first with no heading), its rows, and the swatches by "column,row". */
export interface SwatchGroup {
  name: string;
  rows: number;
  cells: Record<string, Swatch>;
}
export interface PaletteDoc {
  name: string;
  columns: number;
  comment: string;
  groups: SwatchGroup[];
  /** Kept as a GIMP palette (.gpl), which keeps only the palette's own group. */
  gpl: boolean;
}
/** The original's sizes: 16 columns and 20 rows for a new group, at most 4096 columns. */
export const PALETTE_COLUMNS = 16, PALETTE_ROWS = 20, MAX_PALETTE_COLUMNS = 4096;
const hex2 = (v: number): string => v.toString(16).padStart(2, "0");
const hexOf = (c: readonly [number, number, number]): string => `#${hex2(c[0])}${hex2(c[1])}${hex2(c[2])}`;
const key = (col: number, row: number): string => `${col},${row}`;

export const newPalette = (name: string, gpl = false): PaletteDoc => ({ name, columns: PALETTE_COLUMNS, comment: "", groups: [{ name: "", rows: PALETTE_ROWS, cells: {} }], gpl });
export const swatchAt = (g: SwatchGroup, col: number, row: number): Swatch | undefined => (row < g.rows ? g.cells[key(col, row)] : undefined);
/** Every swatch of the palette, in its groups' order and each row by row. */
export function swatchesOf(d: PaletteDoc): Array<{ group: string; col: number; row: number; s: Swatch }> {
  const out: Array<{ group: string; col: number; row: number; s: Swatch }> = [];
  for (const g of d.groups)
    for (let row = 0; row < g.rows; row++)
      for (let col = 0; col < d.columns; col++) {
        const s = g.cells[key(col, row)];
        if (s) out.push({ group: g.name, col, row, s });
      }
  return out;
}
/** A swatch put at a place: the group grows to hold its row, as the original's (which grows it when the row is past the last). */
export function setSwatch(g: SwatchGroup, col: number, row: number, s: Swatch): void {
  if (row + 1 >= g.rows) g.rows = row + 1;
  g.cells[key(col, row)] = s;
}
export const removeSwatch = (g: SwatchGroup, col: number, row: number): boolean => delete g.cells[key(col, row)];
/** A swatch put in the group's first empty place, row by row, as the original's; where it went. */
export function addSwatch(d: PaletteDoc, g: SwatchGroup, s: Swatch): [number, number] {
  if (d.columns === 0) d.columns = PALETTE_COLUMNS;
  let x = 0, y = 0;
  while (g.cells[key(x, y)] && y < g.rows) if (++x === d.columns) (x = 0), ++y;
  setSwatch(g, x, y, s);
  return [x, y];
}
/** The group's rows changed: swatches past the last row go, as the original's. */
export function setRows(g: SwatchGroup, rows: number): void {
  g.rows = rows;
  for (const k of Object.keys(g.cells)) if (Number(k.split(",")[1]) >= rows) delete g.cells[k];
}
/** The palette's columns changed: swatches past the last column go. */
export function setColumns(d: PaletteDoc, columns: number): void {
  d.columns = Math.max(1, Math.min(MAX_PALETTE_COLUMNS, Math.trunc(columns)));
  for (const g of d.groups) for (const k of Object.keys(g.cells)) if (Number(k.split(",")[0]) >= d.columns) delete g.cells[k];
}
/** A named group taken away; with `keep` its swatches go into the palette's own group, each in its first empty place. */
export function removeGroup(d: PaletteDoc, name: string, keep: boolean): boolean {
  const at = d.groups.findIndex((g) => g.name === name);
  if (at <= 0) return false;
  const [g] = d.groups.splice(at, 1);
  if (keep) for (let row = 0; row < g!.rows; row++) for (let col = 0; col < d.columns; col++) { const s = g!.cells[key(col, row)]; if (s) addSwatch(d, d.groups[0]!, s); }
  return true;
}
/** The original's name for a new group: "New Group 1", 2… the first not taken. */
export function newGroupName(d: PaletteDoc): string {
  let i = 1;
  while (d.groups.some((g) => g.name === `New Group ${i}`)) i++;
  return `New Group ${i}`;
}
export const colourCount = (d: PaletteDoc): number => d.groups.reduce((n, g) => n + Object.keys(g.cells).filter((k) => Number(k.split(",")[1]) < g.rows).length, 0);

/** A palette from outside (a command's options): checked and cut to what a palette can hold, or null when it is not one. */
export function cleanPaletteDoc(x: unknown, gpl: boolean): PaletteDoc | null {
  if (!x || typeof x !== "object" || Array.isArray(x)) return null;
  const o = x as Record<string, unknown>, text = (v: unknown): string => (typeof v === "string" ? v.slice(0, 200) : "");
  const columns = typeof o["columns"] === "number" && Number.isFinite(o["columns"]) ? Math.max(1, Math.min(MAX_PALETTE_COLUMNS, Math.trunc(o["columns"]))) : NaN;
  if (typeof o["name"] !== "string" || !o["name"].trim() || Number.isNaN(columns) || !Array.isArray(o["groups"]) || !o["groups"].length || o["groups"].length > 1000) return null;
  const groups: SwatchGroup[] = [];
  for (const [i, g] of (o["groups"] as unknown[]).entries()) {
    if (!g || typeof g !== "object") return null;
    const r = g as Record<string, unknown>, name = text(r["name"]);
    if ((i === 0) !== (name === "") || groups.some((x) => x.name === name)) return null;
    const rows = typeof r["rows"] === "number" && Number.isFinite(r["rows"]) ? Math.max(0, Math.min(100000, Math.trunc(r["rows"]))) : PALETTE_ROWS;
    const cells: Record<string, Swatch> = {};
    for (const [k, s] of Object.entries(typeof r["cells"] === "object" && r["cells"] ? (r["cells"] as Record<string, unknown>) : {})) {
      const m = /^(\d+),(\d+)$/.exec(k), sw = s as Record<string, unknown> | null;
      if (!m || Number(m[1]) >= columns || Number(m[2]) >= rows || !sw || typeof sw["hex"] !== "string" || !/^#[0-9a-f]{6}$/i.test(sw["hex"])) return null;
      cells[k] = { hex: sw["hex"].toLowerCase(), name: text(sw["name"]), id: text(sw["id"]), spot: sw["spot"] === true };
    }
    groups.push({ name, rows, cells });
  }
  if (gpl && groups.length > 1) return null;
  return { name: o["name"].trim().slice(0, 200), columns, comment: text(o["comment"]), groups, gpl };
}

/** A colour set's colorset.xml as the Palette panel edits it: its groups, each swatch at its place (an old file without places: in order). */
export function readPaletteXml(xml: string): PaletteDoc | null {
  const root = parseXml(xml);
  if (!root || root.name !== "ColorSet") return null;
  const columns = Math.min(MAX_PALETTE_COLUMNS, Math.max(0, toInt(root.attrs["columns"] ?? "")));
  const d: PaletteDoc = { name: root.attrs["name"] ?? "", columns, comment: root.attrs["comment"] ?? "", groups: [], gpl: false };
  const group = (el: typeof root, name: string): void => {
    const g: SwatchGroup = { name, rows: el.attrs["rows"] !== undefined ? Math.max(0, toInt(el.attrs["rows"])) : PALETTE_ROWS, cells: {} };
    d.groups.push(g);
    for (const s of el.children) {
      if (s.name !== "ColorSetEntry") continue;
      const tag = s.children.find((c) => c.name === "RGB" || c.name === "Gray"), c = tag ? swatchColour(tag) : null;
      if (!c) continue;
      const sw: Swatch = { hex: hexOf(c), name: s.attrs["name"] ?? "", id: s.attrs["id"] ?? "", spot: s.attrs["spot"] === "true" };
      const pos = s.children.find((p) => p.name === "Position");
      const col = pos ? toInt(pos.attrs["column"] ?? "") : -1, row = pos ? toInt(pos.attrs["row"] ?? "") : -1;
      if (col >= 0 && row >= 0 && col < (d.columns || PALETTE_COLUMNS)) setSwatch(g, col, row, sw);
      else addSwatch(d, g, sw);
    }
  };
  group(root, "");
  for (const g of root.children) if (g.name === "Group") group(g, g.attrs["name"] ?? "");
  return d;
}
/** A GIMP palette as the Palette panel edits it: its colours in order in the palette's own group, its Columns line kept. */
export function readGplDoc(text: string, fileName: string): PaletteDoc | null {
  const lines = text.split(/\r\n|\r|\n/);
  if (text.length < 12 || !lines[0]!.startsWith("GIMP Palette")) return null;
  const d = newPalette(fileName.replace(/\.[^.]+$/, ""), true);
  let i = 1;
  if (lines[1]?.startsWith("Name: ")) {
    d.name = lines[1].split(":")[1]!.trim();
    i = 2;
    if (lines[2]?.startsWith("Columns: ")) {
      d.columns = Math.min(MAX_PALETTE_COLUMNS, Math.max(0, toInt(lines[2].split(":")[1]!.trim())));
      i = 3;
    }
  }
  for (; i < lines.length; i++) {
    const l = lines[i]!;
    if (l.startsWith("#") || !l) continue;
    const a = l.replace(/\t/g, " ").split(" ").filter(Boolean);
    if (a.length < 3) continue;
    const n = a.slice(0, 3).map((x) => Math.min(255, Math.max(0, toInt(x))));
    addSwatch(d, d.groups[0]!, { hex: hexOf([n[0]!, n[1]!, n[2]!]), name: a.slice(3).join(" "), id: "", spot: false });
  }
  return d;
}
/** A palette file as the Palette panel edits it (.gpl, or a .kpl opened as a zip), or null. */
export async function readPaletteDoc(name: string, bytes: Uint8Array, openZip: (b: Uint8Array) => Promise<BundleReader | null>): Promise<PaletteDoc | null> {
  const head = new TextDecoder().decode(bytes.subarray(0, 12));
  if (head.startsWith("GIMP Palette")) return readGplDoc(new TextDecoder().decode(bytes), name);
  if (!/\.kpl$/i.test(name)) return null;
  const z = await openZip(bytes);
  const xml = z?.names.includes("colorset.xml") ? await z.read("colorset.xml") : null;
  const d = xml ? readPaletteXml(new TextDecoder().decode(xml)) : null;
  return d ? { ...d, name: d.name || name.replace(/\.[^.]+$/, "") } : null;
}

const xmlEsc = (t: string): string => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;");
const unit = (v: string): string => String(parseInt(v, 16) / 255);
/** The palette as the original writes a colour set: its colorset.xml (version 2.0, each swatch an 8-bit sRGB colour at its place). */
export function writePaletteXml(d: PaletteDoc): string {
  const entries = (g: SwatchGroup): string =>
    swatchesOf({ ...d, groups: [g] })
      .map(({ col, row, s }) => `<ColorSetEntry name="${xmlEsc(s.name)}" id="${xmlEsc(s.id)}" spot="${s.spot}" bitdepth="U8"><RGB r="${unit(s.hex.slice(1, 3))}" g="${unit(s.hex.slice(3, 5))}" b="${unit(s.hex.slice(5, 7))}" space="sRGB-elle-V2-srgbtrc.icc"/><Position row="${row}" column="${col}"/></ColorSetEntry>`)
      .join("");
  const [own, ...rest] = d.groups;
  return `<ColorSet version="2.0" name="${xmlEsc(d.name)}" comment="${xmlEsc(d.comment)}" columns="${d.columns}" rows="${own?.rows ?? 0}">${own ? entries(own) : ""}${rest.map((g) => `<Group name="${xmlEsc(g.name)}" rows="${g.rows}">${entries(g)}</Group>`).join("")}</ColorSet>`;
}
/** The palette as a GIMP palette, as the original writes one: its own group's swatches row by row, an empty name as "Untitled". */
export function writeGpl(d: PaletteDoc): string {
  const own = d.groups[0];
  const lines = own ? swatchesOf({ ...d, groups: [own] }).map(({ s }) => `${parseInt(s.hex.slice(1, 3), 16)} ${parseInt(s.hex.slice(3, 5), 16)} ${parseInt(s.hex.slice(5, 7), 16)}\t${s.name || "Untitled"}`) : [];
  return `GIMP Palette\nName: ${d.name}\nColumns: ${d.columns}\n#\n${lines.map((l) => `${l}\n`).join("")}`;
}
/** A palette's files: a .gpl's text alone, or a .kpl's parts (its colour set and its list of colour profiles, none but sRGB). */
export function paletteParts(d: PaletteDoc): Array<readonly [string, string]> {
  return d.gpl ? [["", writeGpl(d)]] : [["colorset.xml", writePaletteXml(d)], ["profiles.xml", "<Profiles/>"]];
}
