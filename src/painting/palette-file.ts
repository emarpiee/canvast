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
