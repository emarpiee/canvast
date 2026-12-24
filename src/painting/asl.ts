/**
 * Layer style libraries (.asl), the file other painting programs keep layer styles in, read and written as the original does: a header,
 * its patterns (passed over here), then each style as two descriptors, its name and id, then its effects. Gradients, patterns and contours
 * inside a style are not carried: a style read from a file takes the defaults for them, and one written leaves them out.
 */
import { layerBlendId } from "./composite-ops";
import { cleanStyle, defaultStyle, type LayerStyle } from "./layer-style";

/** A descriptor's value: a number (a double or an integer), a unit number, a switch, words, an enum, a descriptor, or a list. */
type Val = number | boolean | string | { u: string; v: number } | { t: string; e: string } | Desc | Val[];
interface Desc {
  cls: string;
  name: string;
  items: Array<[string, Val]>;
}
const isDesc = (v: Val | undefined): v is Desc => typeof v === "object" && v !== null && "items" in v;

// ---- reading
class In {
  private at = 0;
  private readonly v: DataView;
  constructor(private readonly b: Uint8Array) {
    this.v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  }
  get pos(): number {
    return this.at;
  }
  seek(p: number): void {
    this.at = p;
  }
  private need(n: number): number {
    if (this.at + n > this.b.length) throw new Error("the file ends too soon");
    const p = this.at;
    this.at += n;
    return p;
  }
  u8 = (): number => this.v.getUint8(this.need(1));
  u16 = (): number => this.v.getUint16(this.need(2));
  u32 = (): number => this.v.getUint32(this.need(4));
  f64 = (): number => this.v.getFloat64(this.need(8));
  latin(n: number): string {
    const p = this.need(n);
    return String.fromCharCode(...this.b.subarray(p, p + n));
  }
  key = (): string => this.latin(this.u32() || 4);
  unicode(): string {
    const n = this.u32();
    let s = "";
    for (let i = 0; i < n; i++) s += String.fromCharCode(this.u16());
    return s.replace(/\0+$/, "");
  }
}
function readChild(r: In, skipKey: boolean): [string, Val] {
  const key = skipKey ? "" : r.key(), type = r.latin(4);
  if (type === "Objc" || type === "GlbO") return [key, readDesc(r)];
  if (type === "VlLs") {
    const n = r.u32(), list: Val[] = [];
    for (let i = 0; i < n; i++) list.push(readChild(r, true)[1]);
    return [key, list];
  }
  if (type === "doub") return [key, r.f64()];
  if (type === "UntF") return [key, { u: r.latin(4), v: r.f64() }];
  if (type === "TEXT") return [key, r.unicode()];
  if (type === "enum") return [key, { t: r.key(), e: r.key() }];
  if (type === "long") return [key, r.u32()];
  if (type === "bool") return [key, r.u8() !== 0];
  throw new Error(`a value of the kind “${type}” is not read`);
}
function readDesc(r: In): Desc {
  const name = r.unicode(), cls = r.key(), n = r.u32(), items: Array<[string, Val]> = [];
  for (let i = 0; i < n; i++) items.push(readChild(r, false));
  return { cls, name, items };
}

// ---- writing
class Out {
  private b = new Uint8Array(4096);
  private n = 0;
  private room(k: number): DataView {
    if (this.n + k > this.b.length) {
      const g = new Uint8Array(Math.max(this.b.length * 2, this.n + k));
      g.set(this.b);
      this.b = g;
    }
    return new DataView(this.b.buffer);
  }
  get pos(): number {
    return this.n;
  }
  u8(x: number): void {
    this.room(1).setUint8(this.n, x), (this.n += 1);
  }
  u16(x: number): void {
    this.room(2).setUint16(this.n, x), (this.n += 2);
  }
  u32(x: number, at = -1): void {
    if (at >= 0) return new DataView(this.b.buffer).setUint32(at, x);
    this.room(4).setUint32(this.n, x), (this.n += 4);
  }
  f64(x: number): void {
    this.room(8).setFloat64(this.n, x), (this.n += 8);
  }
  latin(s: string): void {
    for (let i = 0; i < s.length; i++) this.u8(s.charCodeAt(i) & 255);
  }
  key(s: string): void {
    this.u32(s.length === 4 ? 0 : s.length), this.latin(s);
  }
  unicode(s: string): void {
    this.u32(s.length + 1);
    for (let i = 0; i < s.length; i++) this.u16(s.charCodeAt(i));
    this.u16(0);
  }
  bytes = (): Uint8Array => this.b.slice(0, this.n);
}
function writeChild(w: Out, key: string | null, v: Val): void {
  if (key !== null) w.key(key);
  if (isDesc(v)) w.latin("Objc"), writeDesc(w, v);
  else if (Array.isArray(v)) {
    w.latin("VlLs"), w.u32(v.length);
    for (const x of v) writeChild(w, null, x);
  } else if (typeof v === "number") w.latin("doub"), w.f64(v);
  else if (typeof v === "boolean") w.latin("bool"), w.u8(v ? 1 : 0);
  else if (typeof v === "string") w.latin("TEXT"), w.unicode(v);
  else if ("u" in v) w.latin("UntF"), w.latin(v.u), w.f64(v.v);
  else w.latin("enum"), w.key(v.t), w.key(v.e);
}
function writeDesc(w: Out, d: Desc): void {
  w.unicode(d.name), w.key(d.cls), w.u32(d.items.length);
  for (const [k, v] of d.items) writeChild(w, k, v);
}

// ---- styles
/** The file's names of the blending modes, by the original's composite ids. */
const BLENDS: ReadonlyArray<readonly [string, string]> = [
  ["Nrml", "normal"], ["Dslv", "dissolve"], ["Drkn", "darken"], ["Mltp", "multiply"], ["CBrn", "burn"], ["linearBurn", "linear_burn"], ["darkerColor", "darker color"],
  ["Lghn", "lighten"], ["Scrn", "screen"], ["CDdg", "dodge"], ["linearDodge", "linear_dodge"], ["lighterColor", "lighter color"], ["Ovrl", "overlay"], ["SftL", "soft_light"],
  ["HrdL", "hard_light"], ["vividLight", "vivid_light"], ["linearLight", "linear light"], ["pinLight", "pin_light"], ["hardMix", "hard_mix_photoshop"], ["Dfrn", "diff"],
  ["Xclu", "exclusion"], ["Sbtr", "subtract"], ["divide", "divide"], ["H   ", "hue"], ["Strt", "saturation"], ["Clr ", "color"], ["Lmns", "luminize"],
];
/** A field of an effect: its key in the file, its name in the style, and how it is kept. */
type Kind = "bool" | "#Prc" | "#Pxl" | "#Ang" | "blend" | "colour" | readonly [string, ReadonlyArray<readonly [string, string]>];
type Field = readonly [string, string, Kind];
const TECH = ["BETE", [["PrBL", "precise"], ["SfBL", "softer"]]] as const;
const GRAD = ["GrdT", [["Lnr ", "linear"], ["Rdl ", "radial"], ["Angl", "angle"], ["Rflc", "reflected"], ["Dmnd", "diamond"]]] as const;
const SHADOW: readonly Field[] = [["enab", "on", "bool"], ["Md  ", "blend", "blend"], ["Clr ", "colour", "colour"], ["Opct", "opacity", "#Prc"], ["uglg", "globalLight", "bool"], ["lagl", "angle", "#Ang"], ["Dstn", "distance", "#Pxl"], ["Ckmt", "spread", "#Pxl"], ["blur", "size", "#Pxl"], ["Nose", "noise", "#Prc"], ["AntA", "antiAliased", "bool"]];
const GLOW: readonly Field[] = [["enab", "on", "bool"], ["Md  ", "blend", "blend"], ["Clr ", "colour", "colour"], ["Opct", "opacity", "#Prc"], ["GlwT", "technique", TECH], ["Ckmt", "spread", "#Pxl"], ["blur", "size", "#Pxl"], ["Nose", "noise", "#Prc"], ["AntA", "antiAliased", "bool"], ["Inpr", "range", "#Prc"]];
const FILL: readonly Field[] = [["enab", "on", "bool"], ["Md  ", "blend", "blend"], ["Opct", "opacity", "#Prc"]];
/** The effects, as the file names them, with their fields. */
const EFFECTS: ReadonlyArray<readonly [string, keyof LayerStyle, readonly Field[]]> = [
  ["DrSh", "dropShadow", [...SHADOW, ["layerConceals", "knocksOut", "bool"]]],
  ["IrSh", "innerShadow", SHADOW],
  ["OrGl", "outerGlow", GLOW],
  ["IrGl", "innerGlow", [...GLOW, ["glwS", "source", ["IGSr", [["SrcC", "center"], ["SrcE", "edge"]]]]]],
  [
    "ebbl", "bevel",
    [
      ["enab", "on", "bool"], ["hglM", "highlightBlend", "blend"], ["hglC", "highlightColour", "colour"], ["hglO", "highlightOpacity", "#Prc"], ["sdwM", "shadowBlend", "blend"], ["sdwC", "shadowColour", "colour"], ["sdwO", "shadowOpacity", "#Prc"],
      ["bvlS", "style", ["BESl", [["OtrB", "outer"], ["InrB", "inner"], ["Embs", "emboss"], ["PlEb", "pillow"]]]], ["uglg", "globalLight", "bool"], ["lagl", "angle", "#Ang"], ["Lald", "altitude", "#Ang"], ["srgR", "depth", "#Prc"], ["blur", "size", "#Pxl"],
      ["bvlD", "direction", ["BESs", [["In  ", "up"], ["Out ", "down"]]]], ["antialiasGloss", "glossAntiAliased", "bool"], ["Sftn", "soften", "#Pxl"], ["useShape", "contourOn", "bool"], ["AntA", "contourAntiAliased", "bool"], ["Inpr", "contourRange", "#Prc"],
      ["useTexture", "textureOn", "bool"], ["InvT", "textureInvert", "bool"], ["Algn", "textureAlign", "bool"], ["Scl ", "textureScale", "#Prc"], ["textureDepth ", "textureDepth", "#Prc"],
    ],
  ],
  ["ChFX", "satin", [...FILL, ["Clr ", "colour", "colour"], ["lagl", "angle", "#Ang"], ["Dstn", "distance", "#Pxl"], ["blur", "size", "#Pxl"], ["AntA", "antiAliased", "bool"], ["Invr", "invert", "bool"]]],
  ["SoFi", "colorOverlay", [...FILL, ["Clr ", "colour", "colour"]]],
  ["GrFl", "gradientOverlay", [...FILL, ["Scl ", "scale", "#Prc"], ["Angl", "angle", "#Ang"], ["Dthr", "dither", "bool"], ["Rvrs", "reverse", "bool"], ["Algn", "align", "bool"], ["Type", "style", GRAD]]],
  ["patternFill", "patternOverlay", [...FILL, ["Scl ", "scale", "#Prc"], ["Algn", "align", "bool"]]],
  [
    "FrFX", "stroke",
    [...FILL, ["Sz  ", "size", "#Pxl"], ["Styl", "position", ["FStl", [["OutF", "outside"], ["InsF", "inside"], ["CtrF", "center"]]]], ["PntT", "fill", ["FrFl", [["SClr", "color"], ["GrFl", "gradient"], ["Ptrn", "pattern"]]]], ["Clr ", "colour", "colour"], ["Angl", "angle", "#Ang"], ["Scl ", "scale", "#Prc"], ["Type", "style", GRAD], ["Rvrs", "reverse", "bool"], ["Algn", "align", "bool"], ["Dthr", "dither", "bool"]],
  ],
];
const get = (d: Desc, k: string): Val | undefined => d.items.find((x) => x[0] === k)?.[1];
const hex2 = (n: number): string => Math.round(Math.max(0, Math.min(255, n))).toString(16).padStart(2, "0");
function readField(v: Val | undefined, kind: Kind): unknown {
  if (v === undefined) return undefined;
  if (kind === "bool") return typeof v === "boolean" ? v : undefined;
  if (kind === "blend") {
    const e = typeof v === "object" && "e" in v ? v.e : "", id = BLENDS.find((b) => b[0] === e)?.[1];
    return id ? layerBlendId(id) : undefined;
  }
  if (kind === "colour") {
    if (!isDesc(v)) return undefined;
    const n = (k: string): number => (typeof get(v, k) === "number" ? (get(v, k) as number) : 0);
    if (v.cls === "Grsc") return `#${hex2(((100 - n("Gry ")) / 100) * 255).repeat(3)}`;
    return v.cls === "RGBC" ? `#${hex2(n("Rd  "))}${hex2(n("Grn "))}${hex2(n("Bl  "))}` : undefined;
  }
  if (typeof kind === "string") return typeof v === "number" ? v : typeof v === "object" && "u" in v ? v.v : undefined;
  return typeof v === "object" && "e" in v ? kind[1].find((x) => x[0] === v.e)?.[1] : undefined;
}
function writeField(v: unknown, kind: Kind): Val {
  if (kind === "bool") return v === true;
  if (kind === "blend") return { t: "BlnM", e: BLENDS.find((b) => layerBlendId(b[1]) === v)?.[0] ?? "Nrml" };
  if (kind === "colour") {
    const c = /^#([0-9a-f]{6})$/i.exec(String(v))?.[1] ?? "000000";
    return { cls: "RGBC", name: "", items: [["Rd  ", parseInt(c.slice(0, 2), 16)], ["Grn ", parseInt(c.slice(2, 4), 16)], ["Bl  ", parseInt(c.slice(4), 16)]] };
  }
  if (typeof kind === "string") return { u: kind, v: Number(v) || 0 };
  return { t: kind[0], e: kind[1].find((x) => x[1] === v)?.[0] ?? kind[1][0]![0] };
}

/** A style kept in a library: its name and its effects. */
export interface NamedStyle {
  name: string;
  style: LayerStyle;
  /** Its id (the original's uuid without braces), by which a layer of its own file names it. */
  id?: string;
}

/** The styles of a layer style library (.asl); throws, in words, when it is not one. */
export function readAsl(bytes: Uint8Array): NamedStyle[] {
  const r = new In(bytes);
  if (r.u16() !== 2 || r.latin(4) !== "8BSL" || r.u16() !== 3) throw new Error("it is not a layer style library");
  const patterns = r.u32();
  r.seek(r.pos + patterns);
  const n = r.u32(), out: NamedStyle[] = [];
  for (let i = 0; i < n; i++) {
    const size = r.u32(), end = r.pos + size;
    if (r.u32() !== 16) throw new Error("a style of an unknown version");
    const head = readDesc(r);
    if (r.u32() !== 16) throw new Error("a style of an unknown version");
    const body = readDesc(r), fx = get(body, "Lefx"), raw: Record<string, unknown> = { on: true };
    if (isDesc(fx)) {
      if (typeof get(fx, "masterFXSwitch") === "boolean") raw["on"] = get(fx, "masterFXSwitch");
      for (const [tag, key, fields] of EFFECTS) {
        const e = get(fx, tag);
        if (!isDesc(e)) continue;
        const o: Record<string, unknown> = {};
        for (const [k, f, kind] of fields) {
          const v = readField(get(e, k), kind);
          if (v !== undefined) o[f] = v;
        }
        raw[key] = o;
      }
    }
    const name = get(head, "Nm  "), id = get(head, "Idnt");
    out.push({ name: typeof name === "string" && name.trim() ? name.trim() : `Style ${i + 1}`, style: cleanStyle(raw) ?? defaultStyle(), ...(typeof id === "string" && id ? { id } : {}) });
    r.seek(end);
  }
  return out;
}

/** A layer style library (.asl) of these styles; only the effects that are on are written, as the original does. */
export function writeAsl(styles: readonly NamedStyle[]): Uint8Array {
  const w = new Out();
  w.u16(2), w.latin("8BSL"), w.u16(3), w.u32(0), w.u32(styles.length);
  styles.forEach(({ name, style, id }, i) => {
    const at = w.pos;
    w.u32(0), w.u32(16);
    writeDesc(w, { cls: "null", name: "", items: [["Nm  ", name], ["Idnt", id ?? `${Date.now().toString(16)}-${i}-${name.length}`]] });
    w.u32(16);
    const fx: Desc = { cls: "Lefx", name: "", items: [["Scl ", { u: "#Prc", v: 100 }], ["masterFXSwitch", style.on]] };
    for (const [tag, key, fields] of EFFECTS) {
      const e = style[key] as unknown as Record<string, unknown>;
      if (e["on"] === true) fx.items.push([tag, { cls: tag, name: "", items: fields.map(([k, f, kind]) => [k, writeField(e[f], kind)] as [string, Val]) }]);
    }
    writeDesc(w, { cls: "Styl", name: "", items: [["documentMode", { cls: "documentMode", name: "", items: [] }], ["Lefx", fx]] });
    while ((w.pos - at) % 4) w.u8(0);
    w.u32(w.pos - at - 4, at);
  });
  return w.bytes();
}
