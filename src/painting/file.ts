import { Painting, ctxOf, makeCanvas, type Canvas, type LayerMeta } from "./engine";
import { ORA_MIME, layerFile, readStack, stackXml } from "./ora";
import { colorizeSig } from "./colorize";
import { readAssistants, writeAssistants } from "./assistants";

/** Where canvast keeps a painting's assistants in its file (other programs skip it). */
export const ASSISTANTS_PART = "canvast/assistants.json";

/**
 * A painting to and from an OpenRaster file's parts. The host zips and unzips (it has a ZIP writer of its own); here are only the
 * parts: `mimetype`, `stack.xml`, a PNG per layer, the merged picture, a thumbnail, and canvast's extras.
 */
export interface Part {
  name: string;
  data: Blob;
}

const png = (c: Canvas): Promise<Blob> => new Promise((ok, bad) => c.toBlob((b) => (b ? ok(b) : bad(new Error("The picture could not be made."))), "image/png"));

/** The parts of the painting's file, in the order a ZIP of it needs (`mimetype` first). `extras` are added at the end. */
export async function oraParts(p: Painting, extras: readonly Part[] = []): Promise<Part[]> {
  const parts: Part[] = [{ name: "mimetype", data: new Blob([ORA_MIME]) }, { name: "stack.xml", data: new Blob([stackXml(p.width, p.height, p.nodes, p.active, p.resolution)], { type: "text/xml" }) }];
  for (const n of p.all()) {
    const c = n.kind === "paint" ? p.canvases.get(n.id) : n.kind !== "group" ? p.layerPicture(n.id) : undefined;
    if (c) parts.push({ name: layerFile(n.id), data: await png(c) });
    for (const m of n.masks ?? []) {
      const mc = m.tiles ? p.canvases.get(m.id) : undefined;
      if (mc) parts.push({ name: layerFile(m.id), data: await png(mc) });
      // (a colorize mask's colouring, so it is there again without an Update)
      const coloring = m.colorize ? p.colorizing.get(m.id)?.coloring : null;
      if (coloring) parts.push({ name: layerFile(`${m.id}c`), data: await png(coloring) });
    }
  }
  if (p.assists.list.length) parts.push({ name: ASSISTANTS_PART, data: new Blob([JSON.stringify({ ...writeAssistants(p.assists, p.assistShared), colour: p.assistColour })], { type: "application/json" }) });
  parts.push({ name: "mergedimage.png", data: await png(p.comp) });
  parts.push({ name: "Thumbnails/thumbnail.png", data: await png(p.picture(256)) });
  return [...parts, ...extras];
}

/** A painting from its file's parts (`get` reads one by name), or why it cannot be read. */
export async function fromOra(get: (name: string) => Promise<Blob | null>): Promise<Painting | string> {
  const xml = await get("stack.xml");
  if (!xml) return "It has no list of layers (stack.xml): it is not an OpenRaster file.";
  const st = readStack(await xml.text());
  if (!st) return "Its list of layers could not be read.";
  if (st.w > 8192 || st.h > 8192) return `It is ${st.w} × ${st.h} px; paintings here are at most 8192 px a side.`;
  const pics = new Map<string, ImageBitmap>();
  for (const [id, f] of st.files) {
    const b = await get(f.src);
    if (!b) continue;
    try {
      pics.set(id, await createImageBitmap(b));
    } catch {
      // (a layer whose picture cannot be read stays empty)
    }
  }
  const all: LayerMeta[] = [];
  const walk = (ns: readonly LayerMeta[]): void => ns.forEach((n) => (all.push(n), n.masks && walk(n.masks), n.children && walk(n.children)));
  walk(st.nodes);
  if (!all.some((n) => n.kind === "paint")) return "It has no layers of pixels.";
  // (its assistants, where it has them: a part that cannot be read is left out, the painting still opens)
  let assists: Exclude<ReturnType<typeof readAssistants>, string> | null = null, assistColour: string | null = null;
  const aj = await get(ASSISTANTS_PART);
  if (aj) {
    try {
      const j = JSON.parse(await aj.text()) as Record<string, unknown>;
      const r = readAssistants(j);
      if (typeof r !== "string") assists = r;
      if (typeof j["colour"] === "string" && /^#[0-9a-f]{8}$/i.test(j["colour"])) assistColour = j["colour"].toLowerCase();
    } catch {
      /* (unreadable: none) */
    }
  }
  return new Painting(st.w, st.h, (p) => {
    p.resolution = st.res;
    if (assists) {
      p.assists = assists.layout;
      for (const [k, v] of assists.shared) p.assistShared.set(k, v);
    }
    if (assistColour) p.assistColour = assistColour;
    p.nodes = st.nodes;
    for (const n of all) {
      if (!n.tiles) continue;
      const c = makeCanvas(st.w, st.h), b = pics.get(n.id), f = st.files.get(n.id)!;
      if (b) {
        ctxOf(c).drawImage(b, f.x, f.y);
        p.touched(n.id, { x0: f.x, y0: f.y, x1: f.x + b.width, y1: f.y + b.height });
      }
      p.canvases.set(n.id, c);
    }
    for (const n of all) {
      const b = n.colorize ? pics.get(`${n.id}:coloring`) : undefined, layer = b ? all.find((l) => l.masks?.includes(n)) : undefined;
      if (!b || !layer) continue;
      const c = makeCanvas(st.w, st.h);
      ctxOf(c).drawImage(b, 0, 0);
      p.colorizing.set(n.id, { coloring: c, parentRev: p.revOf(layer.id), keyRev: p.revOf(n.id), sig: colorizeSig(n.colorize!), filtered: null, filterRev: -1, filterSig: "" });
    }
    p.active = st.active || [...all].reverse().find((n) => n.kind === "paint")!.id;
  });
}
