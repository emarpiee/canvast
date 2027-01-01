import { cleanStyle } from "./layer-style";
import { layerBlendId } from "./composite-ops";
import { BLEND_MODES, type BlendMode, isNativeBlend, knownLayerBlend, type LayerBlend, LAYER_INFO, type LayerMeta, maskHasPixels } from "./engine";
import { cleanColorize, type ColorizeMeta } from "./colorize";
import { GENERATOR_DEFS, cleanValues, defaultValues, filterIdOf } from "./filters";

/**
 * OpenRaster (.ora), the open layered format that painting apps read: a ZIP with `mimetype` first, `stack.xml` (the
 * layers, the top one first), a PNG per layer, the merged picture and a thumbnail. canvast keeps its own extras beside them under
 * `canvast/` (the timelapse's pictures, checkpoints), which other programs skip. This file only reads and writes `stack.xml`; the host
 * zips and unzips.
 */
export const ORA_MIME = "image/openraster";

const OPS: Record<BlendMode, string> = Object.fromEntries(BLEND_MODES.map((b) => [b, b === "normal" ? "svg:src-over" : `svg:${b}`])) as Record<BlendMode, string>;
/** The composite-op written for a layer's mode: the format's own where it has one; another mode as its id, after the app's name. */
const opFor = (b: LayerBlend): string => (isNativeBlend(b) ? OPS[b] : `canvast:${b}`);
/** A composite-op read: the format's own, or any program's "name:id" whose id is a mode a layer has; else Normal. */
const opOf = (s: string | undefined): LayerBlend => {
  const own = BLEND_MODES.find((b) => OPS[b] === s);
  if (own) return own;
  const id = layerBlendId(s?.slice(s.indexOf(":") + 1) ?? "");
  return knownLayerBlend(id) ? id : "normal";
};

const esc = (s: string): string => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const unesc = (s: string): string => s.replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&#(\d+);/g, (_m, n: string) => String.fromCharCode(Number(n))).replace(/&amp;/g, "&");

/** The PNG file of each paint layer, by its id. */
export const layerFile = (id: string): string => `data/${id}.png`;

/**
 * What a layer keeps that OpenRaster has no words for (its kind beyond pixels and groups, its masks), as JSON in a canvast attribute that
 * other programs skip; a mask that keeps pixels has its own PNG (`layerFile` of its id).
 */
export const extraOf = (n: LayerMeta): Record<string, unknown> | null => {
  const masks = n.masks?.map((m) => ({ id: m.id, name: m.name, mask: m.mask, visible: m.visible, ...(m.locked ? { locked: true } : {}), opacity: m.opacity, ...(m.fill ? { fill: m.fill } : {}), ...(m.filter ? { filter: m.filter } : {}), ...(m.transform ? { transform: m.transform } : {}), ...(m.tiles ? { src: layerFile(m.id) } : {}), ...(m.colorize ? { colorize: m.colorize, coloring: layerFile(`${m.id}c`) } : {}) }));
  const e = {
    ...(n.kind !== "paint" && n.kind !== "group" ? { kind: n.kind } : {}),
    ...(n.fill ? { fill: n.fill } : {}),
    ...(n.gen ? { gen: n.gen } : {}),
    ...(n.filter ? { filter: n.filter } : {}),
    ...(n.source ? { source: n.source } : {}),
    ...(n.cloneAt ? { cloneAt: n.cloneAt } : {}),
    ...(n.info && Object.keys(n.info).length ? { info: n.info } : {}),
    ...(n.channels ? { channels: n.channels } : {}),
    ...(n.file ? { file: n.file } : {}),
    ...(n.fileSource ? { fileSource: n.fileSource } : {}),
    ...(n.vector ? { vector: n.vector } : {}),
    ...(n.passThrough ? { passThrough: true } : {}),
    // (a fill or filter layer's own pixels, where it shows, when it was painted on)
    ...((n.kind === "fill" || n.kind === "filter") && n.tiles ? { own: layerFile(`${n.id}s`) } : {}),
    ...(n.style ? { style: n.style } : {}),
    ...(masks?.length ? { masks } : {}),
  };
  return Object.keys(e).length ? e : null;
};

/** stack.xml for these layers (the lowest first, as a painting keeps them). */
export function stackXml(w: number, h: number, nodes: readonly LayerMeta[], active: string, res = 72, background: readonly number[] = [0, 0, 0, 0]): string {
  const one = (n: LayerMeta, pad: string): string => {
    const extra = extraOf(n);
    const common = `name="${esc(n.name)}" opacity="${n.opacity.toFixed(3)}" visibility="${n.visible ? "visible" : "hidden"}" composite-op="${opFor(n.blend)}"${n.locked ? ' edit-locked="true"' : ""}${n.id === active ? ' selected="true"' : ""}${n.label ? ` canvast-label="${n.label}"` : ""}${n.inherit ? ' canvast-inherit-alpha="true"' : ""} canvast-id="${esc(n.id)}"${extra ? ` canvast-node="${esc(JSON.stringify(extra))}"` : ""}`;
    if (n.kind === "group") return `${pad}<stack ${common} isolation="${n.passThrough ? "auto" : "isolate"}">\n${[...(n.children ?? [])].reverse().map((c) => one(c, `${pad} `)).join("")}${pad}</stack>\n`;
    // (a layer of another kind is written as its picture too, so other programs show it)
    return `${pad}<layer ${common}${n.alphaLock ? ' alpha-preserve="true"' : ""} src="${layerFile(n.id)}" x="0" y="0"/>\n`;
  };
  return `<?xml version="1.0" encoding="UTF-8"?>\n<image version="0.0.5" w="${w}" h="${h}" xres="${+res.toFixed(3)}" yres="${+res.toFixed(3)}"${background[3] ? ` canvast-background="${background.join(" ")}"` : ""}>\n <stack>\n${[...nodes].reverse().map((n) => one(n, "  ")).join("")} </stack>\n</image>\n`;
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
  /** Pixels per inch (xres; 72 when it says none). */
  res: number;
  /** The colour under the layers, RGBA 0..255 (clear when it says none). */
  background: [number, number, number, number];
}

interface Tag {
  name: string;
  attrs: Record<string, string>;
  children: Tag[];
  /** The words directly inside it (between its tags), where it has any. */
  text?: string;
}

/** A small XML reader: elements and their attributes (text, comments and declarations are skipped). */
export function parseXml(xml: string): Tag | null {
  const root: Tag = { name: "#root", attrs: {}, children: [] };
  const open: Tag[] = [root];
  const re = /<!--[\s\S]*?-->|<\?[\s\S]*?\?>|<!\[CDATA\[[\s\S]*?\]\]>|<!DOCTYPE[^>]*>|<\/\s*([\w:.-]+)\s*>|<([\w:.-]+)((?:\s+[\w:.-]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>/g;
  let last = 0;
  for (const m of xml.matchAll(re)) {
    const between = xml.slice(last, m.index);
    last = m.index + m[0].length;
    if (between.trim()) {
      const top = open[open.length - 1]!;
      top.text = (top.text ?? "") + unesc(between);
    }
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
  const ids = new Set<string>();
  const read = (t: Tag): LayerMeta | null => {
    const a = t.attrs;
    let extra: Record<string, unknown> = {};
    try {
      const j = a["canvast-node"] ? (JSON.parse(a["canvast-node"]) as unknown) : null;
      if (j && typeof j === "object" && !Array.isArray(j)) extra = j as Record<string, unknown>;
    } catch {
      // (left as plain pixels)
    }
    // (its own id kept, so a clone layer still finds the layer it shows; a new one when it is missing or taken)
    const own = (prefix: string): string => {
      const want = a["canvast-id"];
      const id = want && /^[\w-]{1,40}$/.test(want) && !ids.has(want) ? want : `${prefix}${(n++).toString(36)}${Date.now().toString(36)}`;
      ids.add(id);
      return id;
    };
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
    const kind = ["fill", "filter", "clone", "file", "vector"].includes(extra["kind"] as string) ? (extra["kind"] as LayerMeta["kind"]) : null;
    let node: LayerMeta;
    if (t.name === "stack") {
      node = { id: own("g"), kind: "group", ...common, alphaLock: false, ...(extra["passThrough"] === true ? { passThrough: true } : {}), children: t.children.map(read).filter((c): c is LayerMeta => !!c).reverse() };
    } else if (t.name === "layer" && kind) {
      node = { id: own("l"), kind, ...common };
    } else if (t.name === "layer" && a["src"]) {
      node = { id: own("l"), kind: "paint", ...common, tiles: new Map() };
      files.set(node.id, { src: a["src"], x: Math.round(num(a["x"], 0)), y: Math.round(num(a["y"], 0)) });
    } else return null;
    readExtra(node, extra, own, files);
    if (a["selected"] === "true" && node.kind === "paint") active = node.id;
    return node;
  };
  const nodes = top.children.map(read).filter((c): c is LayerMeta => !!c).reverse();
  const res = Number(image.attrs["xres"]);
  const bg = (image.attrs["canvast-background"] ?? "").split(" ").map(Number);
  const background: [number, number, number, number] = bg.length === 4 && bg.every((v) => v >= 0 && v <= 255) ? [bg[0]!, bg[1]!, bg[2]!, bg[3]!] : [0, 0, 0, 0];
  return { w, h, nodes, files, active, res: res > 0 && res <= 100000 ? res : 72, background };
}

/** What a layer keeps beyond its format's words (canvast's JSON of `extraOf`): its kind's fields, style, metadata, channels and masks;
 *  `own` gives a new id, `files` takes where a mask's pictures are. */
export function readExtra(node: LayerMeta, extra: Record<string, unknown>, own: (prefix: string) => string, files: Map<string, { src: string; x: number; y: number }>): void {
  const num = (v: string | undefined, d: number): number => (v === undefined || !Number.isFinite(Number(v)) ? d : Number(v));
  const str = (v: unknown, max = 200): string | undefined => (typeof v === "string" && v ? v.slice(0, max) : undefined);
  const filt = (v: unknown): LayerMeta["filter"] | undefined => {
    const f = v as { id?: unknown; values?: unknown; raw?: { xml?: unknown; version?: unknown } } | null;
    const id = filterIdOf(f?.id);
    // (a filter of the original's that canvast has not, kept as the original wrote it)
    if (!id && typeof f?.id === "string" && f.id && typeof f.raw?.xml === "string") return { id: f.id.slice(0, 80), values: {}, raw: { xml: f.raw.xml.slice(0, 200000), version: String(f.raw.version ?? "1").slice(0, 8) } };
    // (an older file's filter is read by its id as the original names it; its old values are not, and a filter with none in the release is left out)
    return id ? { id, values: id === f!.id ? cleanValues(id, f!.values) : defaultValues(id) } : undefined;
  };
  const kind = node.kind;
  if (kind !== "paint" && kind !== "group") {
    if ((kind === "fill" || kind === "filter") && str(extra["own"])) {
      node.tiles = new Map();
      files.set(node.id, { src: str(extra["own"])!, x: 0, y: 0 });
    }
    if (str(extra["fill"], 40)) node.fill = str(extra["fill"], 40)!;
    const g = extra["gen"] as { id?: unknown; values?: unknown } | undefined;
    if (kind === "fill" && typeof g?.id === "string" && GENERATOR_DEFS[g.id]) node.gen = { id: g.id, values: cleanValues(g.id, g.values) };
    const f = filt(extra["filter"]);
    if (f) node.filter = f;
    if (str(extra["source"], 40)) node.source = str(extra["source"], 40)!;
    const at = extra["cloneAt"] as { x?: unknown; y?: unknown } | undefined;
    if (at && Number.isFinite(at.x) && Number.isFinite(at.y)) node.cloneAt = { x: Math.round(at.x as number), y: Math.round(at.y as number) };
    if (str(extra["file"], 100)) node.file = str(extra["file"], 100)!;
    if (str(extra["fileSource"], 2000)) node.fileSource = str(extra["fileSource"], 2000)!;
    // (never cut: cut JSON reads as nothing; none in canvast's words keeps what the file's own shapes gave, as the original's shape layer)
    if (kind === "vector") node.vector = typeof extra["vector"] === "string" && extra["vector"].length <= 32e6 ? extra["vector"] : (node.vector ?? "[]");
  }
  const style = cleanStyle(extra["style"]);
  if (style) node.style = style;
  // (any layer's: its metadata and its active channels)
  const info = extra["info"] as Record<string, unknown> | undefined;
  if (info && typeof info === "object") for (const k of LAYER_INFO) if (str(info[k], 2000)) (node.info ??= {})[k] = str(info[k], 2000)!;
  const ch = extra["channels"];
  if (Array.isArray(ch) && ch.length === 4 && ch.every((v) => typeof v === "boolean") && ch.some((v) => !v)) node.channels = ch as boolean[];
  if (Array.isArray(extra["masks"])) {
    const kinds = ["transparency", "filter", "overlay", "transform", "selection", "colorize"];
    node.masks = (extra["masks"] as Array<Record<string, unknown>>).filter((m) => m && kinds.includes(m["mask"] as string)).slice(0, 16).map((m) => {
      const mk: LayerMeta = { id: own("m"), name: str(m["name"], 120) ?? "Mask", kind: "mask", mask: m["mask"] as NonNullable<LayerMeta["mask"]>, visible: m["visible"] !== false, locked: m["locked"] === true, alphaLock: false, opacity: Math.max(0, Math.min(1, num(String(m["opacity"] ?? 1), 1))), blend: "normal" };
      if (str(m["fill"], 40)) mk.fill = str(m["fill"], 40)!;
      const f = filt(m["filter"]);
      if (f) mk.filter = f;
      const tr = m["transform"] as Record<string, unknown> | undefined;
      if (tr && typeof tr === "object") mk.transform = { dx: num(String(tr["dx"]), 0), dy: num(String(tr["dy"]), 0), sx: num(String(tr["sx"]), 1), sy: num(String(tr["sy"]), 1), angle: num(String(tr["angle"]), 0) };
      if (mk.mask === "colorize") {
        mk.colorize = cleanColorize(m["colorize"] as Partial<Record<keyof ColorizeMeta, unknown>> | undefined);
        if (str(m["coloring"])) files.set(`${mk.id}:coloring`, { src: str(m["coloring"])!, x: 0, y: 0 });
      }
      if (maskHasPixels(mk.mask) && str(m["src"])) {
        mk.tiles = new Map();
        files.set(mk.id, { src: str(m["src"])!, x: 0, y: 0 });
      }
      return mk;
    });
  }
}
