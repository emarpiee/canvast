import { Painting, newDocInfo, readDocInfo, ctxOf, makeCanvas, squaresOf, type Canvas, type LayerMeta } from "./engine";
import { ORA_MIME, layerFile, readStack, stackXml } from "./ora";
import { colorizeSig } from "./colorize";
import { readAssistants, writeAssistants } from "./assistants";
import { GRID_DEFAULTS, GUIDES_DEFAULTS, readGrid, readGuides } from "./guides";
import { readCompositions, type Composition } from "./compositions";
import { readRefs, type RefImage } from "./ref-images";
import { profileName } from "./kra-profile";
import { keepOnly, partOf } from "./save-pool";

/** Where canvast keeps a painting's grid and guides in its file (other programs skip it). */
export const GRID_PART = "canvast/grid.json";
/** Where canvast keeps a painting's compositions in its file. */
export const COMPOSITIONS_PART = "canvast/compositions.json";
/** Its Document Information (the original keeps it in its own file's documentinfo.xml). */
export const INFO_PART = "canvast/info.json";
/** Where canvast keeps a painting's assistants in its file (other programs skip it). */
export const ASSISTANTS_PART = "canvast/assistants.json";
/** Its reference images, and the pictures of those kept with it (a linked one only names its library item). */
export const REFERENCES_PART = "canvast/references.json";
const refPicturePart = (key: string): string => `canvast/reference_images/${key}.png`;
/** The colour profile of the .kra file it came from (`Painting.profile`), when not canvast's sRGB: its bytes, and its name beside them. */
export const PROFILE_PART = "canvast/profile.icc";
const PROFILE_NAME_PART = "canvast/profile.json";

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
export const oraParts = (p: Painting, extras: readonly Part[] = []): Promise<Part[]> => withVectors(p, () => partsOf(p, extras));
/** A file's parts made with the vector layer being edited in its pictures (it is out of the view's picture only while edited). */
export async function withVectors<T>(p: Painting, make: () => Promise<T>): Promise<T> {
  const editing = p.vectorEditing;
  if (!editing) return p.whileSaving(make);
  p.vectorEditing = null;
  p.recompose(null);
  try {
    return await p.whileSaving(make);
  } finally {
    p.vectorEditing = editing;
    p.recompose(null);
  }
}
async function partsOf(p: Painting, extras: readonly Part[]): Promise<Part[]> {
  const parts: Part[] = [{ name: "mimetype", data: new Blob([ORA_MIME]) }, { name: "stack.xml", data: new Blob([stackXml(p.width, p.height, p.nodes, p.active, p.resolution, p.background)], { type: "text/xml" }) }];
  // (a layer's or mask's own pixels as the last save made their picture when its squares did not change since: a save after a stroke
  // makes again only the pictures of what the stroke changed)
  const own = (id: string, key: string): Promise<Blob> => partOf(p, key, p.squares(id), () => png(p.pictureOf(id)!));
  const ids = new Set<string>();
  // (the filter layers' pictures, each made from what is under it, all from one pass over the painting, not one pass each)
  const under = new Map<string, Promise<Blob>>();
  await p.eachLayerPicture((n) => n.kind !== "paint" && n.kind !== "group" && n.kind !== "mask" && p.readsUnder(n), (n, c) => {
    const b = png(c);
    under.set(n.id, b);
    return b;
  });
  for (const n of p.all()) {
    ids.add(n.id);
    if (n.kind === "paint") {
      if (p.squares(n.id) || p.pictureOf(n.id)) parts.push({ name: layerFile(n.id), data: await own(n.id, `${n.id}|png`) });
    } else if (n.kind !== "group") {
      const made = under.get(n.id), c = made ? null : p.layerPicture(n.id);
      if (made || c) parts.push({ name: layerFile(n.id), data: await (made ?? png(c!)) });
    }
    // (a fill or filter layer's own pixels, where it shows)
    if (n.kind !== "paint" && n.tiles && p.pictureOf(n.id)) parts.push({ name: layerFile(`${n.id}s`), data: await own(n.id, `${n.id}|own`) });
    for (const m of n.masks ?? []) {
      ids.add(m.id);
      if (m.tiles && (p.squares(m.id) || p.pictureOf(m.id))) parts.push({ name: layerFile(m.id), data: await own(m.id, `${m.id}|png`) });
      // (a colorize mask's colouring, so it is there again without an Update)
      const coloring = m.colorize ? p.colorizing.get(m.id)?.coloring : null;
      if (coloring) parts.push({ name: layerFile(`${m.id}c`), data: await png(coloring) });
    }
  }
  keepOnly(p, ids);
  parts.push(...(await extraParts(p)));
  parts.push({ name: "mergedimage.png", data: await png(p.comp) });
  parts.push({ name: "Thumbnails/thumbnail.png", data: await png(p.picture(256)) });
  return [...parts, ...extras];
}

/**
 * What opening a file tells the one waiting (the notice of how far it is), and asks it: `layer` as each layer is read (the first is 1),
 * `picture` after each band of the picture drawn, `cancelled` between two layers (true: the reading stops, nothing is made).
 */
export interface OpenSteps {
  layer?(done: number, total: number): void;
  picture?(done: number, total: number): void;
  cancelled?(): boolean;
}
/** What a reader returns when `OpenSteps.cancelled` stopped it. */
export const OPEN_CANCELLED = "Opening was cancelled.";

/** A painting from its file's parts (`get` reads one by name), or why it cannot be read. */
export async function fromOra(get: (name: string) => Promise<Blob | null>, steps: OpenSteps = {}): Promise<Painting | string> {
  const xml = await get("stack.xml");
  if (!xml) return "It has no list of layers (stack.xml): it is not an OpenRaster file.";
  const st = readStack(await xml.text());
  if (!st) return "Its list of layers could not be read.";
  if (st.w > 8192 || st.h > 8192) return `It is ${st.w} × ${st.h} px; paintings here are at most 8192 px a side.`;
  const pics = new Map<string, ImageBitmap>(), files = st.files.size;
  let read = 0;
  for (const [id, f] of st.files) {
    if (steps.cancelled?.()) return OPEN_CANCELLED;
    steps.layer?.(++read, files);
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
  const extras = await readExtraParts(get);
  return new Painting(st.w, st.h, (p) => {
    p.resolution = st.res;
    p.background = st.background;
    extras(p);
    p.nodes = st.nodes;
    for (const n of all) {
      if (!n.tiles) continue;
      // (kept as its squares with paint at once, its picture let go: never every layer's whole picture at the same time)
      const c = makeCanvas(st.w, st.h), b = pics.get(n.id), f = st.files.get(n.id)!;
      if (b) ctxOf(c).drawImage(b, f.x, f.y);
      p.adoptSquares(n.id, squaresOf(c));
    }
    for (const n of all) {
      const b = n.colorize ? pics.get(`${n.id}:coloring`) : undefined, layer = b ? all.find((l) => l.masks?.includes(n)) : undefined;
      if (!b || !layer) continue;
      const c = makeCanvas(st.w, st.h);
      ctxOf(c).drawImage(b, 0, 0);
      p.colorizing.set(n.id, { coloring: c, parentRev: p.revOf(layer.id), keyRev: p.revOf(n.id), sig: colorizeSig(n.colorize!), filtered: null, filterRev: -1, filterSig: "" });
    }
    p.active = st.active || [...all].reverse().find((n) => n.kind === "paint")!.id;
  }, true).ready(true, steps.picture);
}

/** A picture as a canvas (an ImageBitmap is drawn onto one). */
/** A reference image's picture as a PNG: the one it came with, or made from its pixels. */
export const picturePng = async (got: { pic: Canvas | ImageBitmap; png: Blob | null }): Promise<Blob> => got.png ?? png(toCanvas(got.pic));
function toCanvas(pic: Canvas | ImageBitmap): Canvas {
  if (!(pic instanceof ImageBitmap)) return pic;
  const c = makeCanvas(pic.width, pic.height);
  ctxOf(c).drawImage(pic, 0, 0);
  return c;
}

/** canvast's own parts of a painting's file (grid and guides, document information, compositions, assistants, reference images), which
 *  other programs skip: the same in every format it writes. */
export async function extraParts(p: Painting): Promise<Part[]> {
  const parts: Part[] = [];
  if (JSON.stringify(p.grid) !== JSON.stringify(GRID_DEFAULTS) || JSON.stringify(p.guides) !== JSON.stringify(GUIDES_DEFAULTS)) parts.push({ name: GRID_PART, data: new Blob([JSON.stringify({ grid: p.grid, guides: p.guides })], { type: "application/json" }) });
  parts.push({ name: INFO_PART, data: new Blob([JSON.stringify(p.info)], { type: "application/json" }) });
  if (p.compositions.length) parts.push({ name: COMPOSITIONS_PART, data: new Blob([JSON.stringify(p.compositions)], { type: "application/json" }) });
  if (p.assists.list.length) parts.push({ name: ASSISTANTS_PART, data: new Blob([JSON.stringify({ ...writeAssistants(p.assists, p.assistShared), colour: p.assistColour })], { type: "application/json" }) });
  if (p.profile) parts.push({ name: PROFILE_PART, data: new Blob([p.profile.icc as BlobPart]) }, { name: PROFILE_NAME_PART, data: new Blob([JSON.stringify({ name: p.profile.name })], { type: "application/json" }) });
  if (p.refImages.length) {
    parts.push({ name: REFERENCES_PART, data: new Blob([JSON.stringify(p.refImages)], { type: "application/json" }) });
    const keys = new Set(p.refImages.filter((r) => !r.link).map((r) => r.key));
    for (const k of keys) {
      const got = p.refPictures.get(k);
      if (!got) continue;
      parts.push({ name: refPicturePart(k), data: await picturePng(got) });
    }
  }
  return parts;
}

/** canvast's own parts read back (`extraParts`): what puts them on a painting; a part that cannot be read is left out. */
export async function readExtraParts(get: (name: string) => Promise<Blob | null>): Promise<(p: Painting) => void> {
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
  // (its compositions, where it has them)
  let comps: Composition[] = [];
  const cj = await get(COMPOSITIONS_PART);
  if (cj) {
    try {
      comps = readCompositions(JSON.parse(await cj.text()));
    } catch {
      /* (unreadable: none) */
    }
  }
  // (its Document Information: a file without it has no dates known)
  let info = newDocInfo("");
  const ij = await get(INFO_PART);
  if (ij) {
    try {
      info = readDocInfo(JSON.parse(await ij.text()));
    } catch {
      /* (unreadable: none) */
    }
  }
  // (its grid and guides, where it has them)
  let grid: { grid: ReturnType<typeof readGrid>; guides: ReturnType<typeof readGuides> } | null = null;
  const gj = await get(GRID_PART);
  if (gj) {
    try {
      const j = JSON.parse(await gj.text()) as Record<string, unknown>;
      grid = { grid: readGrid(j["grid"]), guides: readGuides(j["guides"]) };
    } catch {
      /* (unreadable: none) */
    }
  }
  // (its reference images: the embedded ones' pictures read here, the linked ones' later from the library)
  let refs: RefImage[] = [];
  const refPics = new Map<string, { pic: ImageBitmap; png: Blob }>();
  const rj = await get(REFERENCES_PART);
  if (rj) {
    try {
      const raw = JSON.parse(await rj.text()) as unknown;
      const keys = new Set<string>();
      for (const x of Array.isArray(raw) ? raw : []) {
        const k = x && typeof x === "object" ? (x as { key?: unknown }).key : undefined;
        if (typeof k !== "string" || !/^[\w-]{1,60}$/.test(k)) continue;
        keys.add(k);
        const b = (x as { link?: unknown }).link === true ? null : await get(refPicturePart(k));
        if (b && !refPics.has(k)) refPics.set(k, { pic: await createImageBitmap(b), png: b });
      }
      const r = readRefs(raw, keys);
      if (typeof r !== "string") refs = r;
    } catch {
      /* (unreadable: none) */
    }
  }
  // (its colour profile, where it keeps one: a part that is not a profile is left out)
  let profile: Painting["profile"] = null;
  const pj = await get(PROFILE_PART);
  if (pj) {
    const icc = new Uint8Array(await pj.arrayBuffer());
    let name = profileName(icc);
    try {
      const nj = await get(PROFILE_NAME_PART), n = nj ? (JSON.parse(await nj.text()) as { name?: unknown }).name : null;
      if (typeof n === "string" && n.length && n.length <= 400) name = n;
    } catch {
      /* (unreadable: the profile's own name) */
    }
    if (name && profileName(icc) !== null) profile = { name, icc };
  }
  return (p) => {
    p.profile = profile;
    p.refImages = refs;
    for (const [k, v] of refPics) p.refPictures.set(k, v);
    if (grid) (p.grid = grid.grid), (p.guides = grid.guides);
    p.compositions = comps;
    p.info = info;
    if (assists) {
      p.assists = assists.layout;
      for (const [k, v] of assists.shared) p.assistShared.set(k, v);
    }
    if (assistColour) p.assistColour = assistColour;
  };
}
