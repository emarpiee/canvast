import { BLEND_MODES, type BlendMode, type LayerMeta } from "./engine";

/**
 * OpenRaster (.ora), the open layered format that painting apps and PhotoCraft read: a ZIP with `mimetype` first, `stack.xml` (the
 * layers, the top one first), a PNG per layer, the merged picture and a thumbnail. canvast keeps its own extras beside them under
 * `canvast/` (the timelapse's pictures, checkpoints), which other programs skip. This file only reads and writes `stack.xml`; the host
 * zips and unzips.
 */
export const ORA_MIME = "image/openraster";

const OPS: Record<BlendMode, string> = Object.fromEntries(BLEND_MODES.map((b) => [b, b === "normal" ? "svg:src-over" : `svg:${b}`])) as Record<BlendMode, string>;
const opOf = (s: string | undefined): BlendMode => (BLEND_MODES.find((b) => OPS[b] === s) ?? "normal");

const esc = (s: string): string => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const unesc = (s: string): string => s.replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&#(\d+);/g, (_m, n: string) => String.fromCharCode(Number(n))).replace(/&amp;/g, "&");

/** The PNG file of each paint layer, by its id. */
export const layerFile = (id: string): string => `data/${id}.png`;

/** stack.xml for these layers (the lowest first, as a painting keeps them). */
export function stackXml(w: number, h: number, nodes: readonly LayerMeta[], active: string): string {
  const one = (n: LayerMeta, pad: string): string => {
    const common = `name="${esc(n.name)}" opacity="${n.opacity.toFixed(3)}" visibility="${n.visible ? "visible" : "hidden"}" composite-op="${OPS[n.blend]}"${n.locked ? ' edit-locked="true"' : ""}${n.id === active ? ' selected="true"' : ""}${n.label ? ` canvast-label="${n.label}"` : ""}${n.inherit ? ' canvast-inherit-alpha="true"' : ""}`;
    if (n.kind === "group") return `${pad}<stack ${common} isolation="${n.blend === "normal" && n.opacity === 1 ? "auto" : "isolate"}">\n${[...(n.children ?? [])].reverse().map((c) => one(c, `${pad} `)).join("")}${pad}</stack>\n`;
    return `${pad}<layer ${common}${n.alphaLock ? ' alpha-preserve="true"' : ""} src="${layerFile(n.id)}" x="0" y="0"/>\n`;
  };
  return `<?xml version="1.0" encoding="UTF-8"?>\n<image version="0.0.5" w="${w}" h="${h}" xres="72" yres="72">\n <stack>\n${[...nodes].reverse().map((n) => one(n, "  ")).join("")} </stack>\n</image>\n`;
}

/** A layer as stack.xml has it: where its PNG is and where it goes. */
export interface OraLayer {
  meta: LayerMeta;
  src?: string;
  x: number;
  y: number;
}

export interface OraStack {
  w: number;
  h: number;
  /** The lowest first. */
  nodes: LayerMeta[];
  /** Each paint layer's file and place, by its id. */
  files: Map<string, { src: string; x: number; y: number }>;
  active: string;
}

interface Tag {
  name: string;
  attrs: Record<string, string>;
  children: Tag[];
}

/** A small XML reader: elements and their attributes (text, comments and declarations are skipped). */
export function parseXml(xml: string): Tag | null {
  const root: Tag = { name: "#root", attrs: {}, children: [] };
  const open: Tag[] = [root];
  const re = /<!--[\s\S]*?-->|<\?[\s\S]*?\?>|<!\[CDATA\[[\s\S]*?\]\]>|<!DOCTYPE[^>]*>|<\/\s*([\w:.-]+)\s*>|<([\w:.-]+)((?:\s+[\w:.-]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>/g;
  for (const m of xml.matchAll(re)) {
    if (m[1]) {
      if (open.length > 1) open.pop();
      continue;
    }
    if (!m[2]) continue;
    const attrs: Record<string, string> = {};
    for (const a of (m[3] ?? "").matchAll(/([\w:.-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) attrs[a[1]!] = unesc(a[2] ?? a[3] ?? "");
    const t: Tag = { name: m[2], attrs, children: [] };
    open[open.length - 1]!.children.push(t);
    if (!m[4]) open.push(t);
  }
  return root.children[0] ?? null;
}

let n = 0;
/** The layers stack.xml holds (null when it is not an OpenRaster stack). Ids are new; the active one is the one marked selected. */
export function readStack(xml: string): OraStack | null {
  const image = parseXml(xml);
  if (!image || image.name !== "image") return null;
  const w = Math.round(Number(image.attrs["w"])), h = Math.round(Number(image.attrs["h"]));
  if (!(w > 0 && h > 0)) return null;
  const top = image.children.find((c) => c.name === "stack");
  if (!top) return null;
  const files = new Map<string, { src: string; x: number; y: number }>();
  let active = "";
  const num = (v: string | undefined, d: number): number => (v === undefined || !Number.isFinite(Number(v)) ? d : Number(v));
  const read = (t: Tag): LayerMeta | null => {
    const a = t.attrs;
    const common = {
      name: (a["name"] ?? "").slice(0, 120) || (t.name === "stack" ? "Group" : "Layer"),
      visible: a["visibility"] !== "hidden",
      locked: a["edit-locked"] === "true",
      alphaLock: a["alpha-preserve"] === "true",
      opacity: Math.max(0, Math.min(1, num(a["opacity"], 1))),
      blend: opOf(a["composite-op"]),
      ...(Number(a["canvast-label"]) >= 1 && Number(a["canvast-label"]) <= 8 ? { label: Math.round(Number(a["canvast-label"])) } : {}),
      ...(a["canvast-inherit-alpha"] === "true" ? { inherit: true } : {}),
    };
    let node: LayerMeta;
    if (t.name === "stack") {
      node = { id: `g${(n++).toString(36)}${Date.now().toString(36)}`, kind: "group", ...common, alphaLock: false, children: t.children.map(read).filter((c): c is LayerMeta => !!c).reverse() };
    } else if (t.name === "layer" && a["src"]) {
      node = { id: `l${(n++).toString(36)}${Date.now().toString(36)}`, kind: "paint", ...common, tiles: new Map() };
      files.set(node.id, { src: a["src"], x: Math.round(num(a["x"], 0)), y: Math.round(num(a["y"], 0)) });
    } else return null;
    if (a["selected"] === "true" && node.kind === "paint") active = node.id;
    return node;
  };
  const nodes = top.children.map(read).filter((c): c is LayerMeta => !!c).reverse();
  return { w, h, nodes, files, active };
}
