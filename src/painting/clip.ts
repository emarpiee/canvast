/**
 * The comic studio's own file (.clip), opened: its layers (pixels, and every other kind as the picture it shows), folders, names, blend
 * modes, opacity, visibility, Alpha Lock, clipping, each layer's mask, its paper colour and resolution. The file is a chunk container
 * with a database of the layers inside and their pixels in 256-pixel tiles, packed. Read only: it is not written.
 */
import { Painting, ctxOf, squaresOf, makeCanvas, knownLayerBlend, type Canvas, type LayerMeta } from "./engine";
import { layerBlendId } from "./composite-ops";
import { Sqlite, type Row, type Value } from "./sqlite-read";

/** The file's blend numbers and the original's composite ops they are (its glow modes as their plain ones). */
const BLENDS: Record<number, string> = {
  0: "normal", 1: "darken", 2: "multiply", 3: "burn", 4: "linear_burn", 5: "subtract", 6: "darker color", 7: "lighten", 8: "screen", 9: "dodge",
  10: "dodge", 11: "linear_dodge", 12: "linear_dodge", 13: "lighter color", 14: "overlay", 15: "soft_light", 16: "hard_light", 17: "vivid_light",
  18: "linear light", 19: "pin_light", 20: "hard_mix_photoshop", 21: "diff", 22: "exclusion", 23: "hue", 24: "saturation", 25: "color", 26: "luminize", 36: "divide",
};
const blendOf = (n: number): string => {
  const b = layerBlendId(BLENDS[n] ?? "normal");
  return knownLayerBlend(b) ? b : "normal";
};
const TILE = 256;
const latin = (v: Value): string => (v instanceof Uint8Array ? String.fromCharCode(...v) : String(v ?? ""));
const num = (v: Value): number => (typeof v === "number" ? v : 0);

/** The container's chunks: its database, and its outside chunks (tiles) by their ids. */
function chunks(b: Uint8Array): { db: Uint8Array | null; extra: Map<string, Uint8Array> } {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength), extra = new Map<string, Uint8Array>();
  let db: Uint8Array | null = null, at = 24;
  while (at + 16 <= b.length && String.fromCharCode(...b.subarray(at, at + 4)) === "CHNK") {
    const name = String.fromCharCode(...b.subarray(at + 4, at + 8)), size = v.getUint32(at + 12), data = b.subarray(at + 16, at + 16 + size);
    if (name === "SQLi") db = data;
    else if (name === "Exta" && data.length >= 16) {
      const dv = new DataView(data.buffer, data.byteOffset, data.byteLength), n = dv.getUint32(4);
      extra.set(String.fromCharCode(...data.subarray(8, 8 + n)), data.subarray(8 + n + 8));
    }
    at += 16 + size;
  }
  return { db, extra };
}
const u16be = (s: string): Uint8Array => Uint8Array.from([...s].flatMap((c) => [0, c.charCodeAt(0)]));
const BEGIN = u16be("BlockDataBeginChunk"), STATUS = u16be("BlockStatus"), SUM = u16be("BlockCheckSum");
const at4 = (d: Uint8Array, i: number): number => ((d[i]! << 24) | (d[i + 1]! << 16) | (d[i + 2]! << 8) | d[i + 3]!) >>> 0;
const same = (d: Uint8Array, i: number, s: Uint8Array): boolean => s.every((c, k) => d[i + k] === c);

/** An outside chunk's tiles in order (none for an empty tile), each still packed; null when it is not tiles. */
function tilesOf(d: Uint8Array): Array<Uint8Array | null> | null {
  const out: Array<Uint8Array | null> = [];
  let i = 0;
  while (i + 8 <= d.length) {
    let size: number;
    if (at4(d, i) === 11 && same(d, i + 4, STATUS)) size = at4(d, i + 30) * 4 + 12 + STATUS.length + 4;
    else if (at4(d, i) === 13 && same(d, i + 4, SUM)) size = 4 + SUM.length + 12 + out.length * 4;
    else if (same(d, i + 8, BEGIN)) {
      size = at4(d, i);
      const block = d.subarray(i + 8 + BEGIN.length, i + size - (4 + 34));
      out.push(at4(block, 16) ? block.subarray(28) : null);
    } else return out.length ? out : null;
    if (size <= 0) break;
    i += size;
  }
  return out;
}
const inflate = async (b: Uint8Array): Promise<Uint8Array> =>
  new Uint8Array(await new Response(new Blob([b as BlobPart]).stream().pipeThrough(new DecompressionStream("deflate"))).arrayBuffer());

/** An offscreen's size, tile grid, channels and fill, from its attribute record. */
function attrOf(a: Value): { w: number; h: number; gw: number; gh: number; colour: boolean; white: boolean } | null {
  if (!(a instanceof Uint8Array) || a.length < 60) return null;
  let i = 16;
  const str = (): void => void (i += 4 + at4(a, i) * 2);
  str(); // ("Parameter")
  const w = at4(a, i), h = at4(a, i + 4), gw = at4(a, i + 8), gh = at4(a, i + 12);
  i += 16;
  const packing = Array.from({ length: 16 }, (_, k) => at4(a, i + k * 4));
  i += 64;
  str(); // ("InitColor")
  const white = at4(a, i + 4) !== 0;
  return { w, h, gw, gh, colour: packing[1]! + packing[2]! === 5, white };
}

/** The .clip file as a painting, or why it cannot be opened. */
export async function fromClip(bytes: Uint8Array): Promise<Painting | string> {
  try {
    return await readClip(bytes);
  } catch (e) {
    return `it is not a file this reads (${(e as Error).message})`;
  }
}
async function readClip(bytes: Uint8Array): Promise<Painting | string> {
  if (String.fromCharCode(...bytes.subarray(0, 8)) !== "CSFCHUNK") return "it is not a .clip file";
  const { db, extra } = chunks(bytes);
  if (!db) return "its layers are missing";
  const sql = new Sqlite(db);
  const canvas = sql.rows("Canvas")[0];
  if (!canvas) return "its canvas is missing";
  const W = Math.round(num(canvas["CanvasWidth"] ?? null)), H = Math.round(num(canvas["CanvasHeight"] ?? null));
  if (W < 1 || H < 1 || W * H > 400e6) return "its size is out of range";
  const byId = <T extends Row>(rows: T[]): Map<number, T> => new Map(rows.map((r) => [num(r["MainId"] ?? null), r]));
  const layers = byId(sql.rows("Layer")), mipmaps = byId(sql.rows("Mipmap")), infos = byId(sql.rows("MipmapInfo")), offs = byId(sql.rows("Offscreen"));
  /** A mipmap's full-size picture: its tiles drawn on a canvas of the painting's size at (x, y); null when it has none. */
  const picture = async (mip: Value, x: number, y: number, mask: boolean): Promise<Canvas | null> => {
    const info = infos.get(num(mipmaps.get(num(mip))?.["BaseMipmapInfo"] ?? null)), off = offs.get(num(info?.["Offscreen"] ?? null));
    const at = off ? attrOf(off["Attribute"] ?? null) : null, data = off ? extra.get(latin(off["BlockData"] ?? null)) : undefined;
    if (!at || !data) return null;
    const tiles = tilesOf(data);
    if (!tiles) return null;
    const c = makeCanvas(W, H), cx = ctxOf(c);
    if (at.white) {
      cx.fillStyle = "#ffffff";
      cx.fillRect(x, y, at.w, at.h);
    }
    for (let ty = 0; ty < at.gh; ty++)
      for (let tx = 0; tx < at.gw; tx++) {
        const t = tiles[ty * at.gw + tx];
        if (!t) continue;
        const px = await inflate(t).catch(() => null), k = TILE * TILE;
        if (!px || px.length < (at.colour ? 5 * k : k)) continue;
        const img = new ImageData(TILE, TILE), d = img.data;
        // (a colour tile: its alpha plane, then blue, green, red and a spare byte a pixel; a mask's: one grey byte a pixel)
        if (at.colour) for (let i = 0; i < k; i++) (d[i * 4] = px[k + i * 4 + 2]!), (d[i * 4 + 1] = px[k + i * 4 + 1]!), (d[i * 4 + 2] = px[k + i * 4]!), (d[i * 4 + 3] = px[i]!);
        else for (let i = 0; i < k; i++) (d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = px[i]!), (d[i * 4 + 3] = 255);
        cx.putImageData(img, x + tx * TILE, y + ty * TILE, 0, 0, Math.min(TILE, at.w - tx * TILE), Math.min(TILE, at.h - ty * TILE));
      }
    if (mask && !at.white) {
      // (a mask's empty tiles hide: drawn black under it)
      cx.globalCompositeOperation = "destination-over";
      cx.fillStyle = "#000000";
      cx.fillRect(0, 0, W, H);
      cx.globalCompositeOperation = "source-over";
    }
    return c;
  };
  let k = 0;
  const own = (prefix: string): string => `${prefix}${(k++).toString(36)}${Date.now().toString(36)}`;
  // (each layer kept as its squares with paint as soon as it is read)
  const pixels = new Map<string, Map<string, ImageData>>();
  const read = async (row: Row): Promise<LayerMeta | null> => {
    const n = (key: string): number => num(row[key] ?? null);
    if (row["FilterLayerInfo"]) return null;
    const vis = n("LayerVisibility"), lock = n("LayerLock");
    const base = { name: latin(row["LayerName"] ?? null).slice(0, 120) || "Layer", visible: !!(vis & 1), locked: !!(lock & 1), alphaLock: !!(lock & 16), opacity: Math.min(1, n("LayerOpacity") / 256), ...(n("LayerClip") ? { inherit: true } : {}) };
    let node: LayerMeta;
    if (n("LayerFolder")) {
      const kids: LayerMeta[] = [];
      for (let id = n("LayerFirstChildIndex"), g = 0; id && g < 100000; g++) {
        const r = layers.get(id);
        if (!r) break;
        const got = await read(r);
        if (got) kids.push(got);
        id = num(r["LayerNextIndex"] ?? null);
      }
      const pass = n("LayerComposite") === 30;
      node = { id: own("g"), kind: "group", ...base, blend: pass ? "normal" : blendOf(n("LayerComposite")), ...(pass ? { passThrough: true } : {}), children: kids };
    } else if (row["DrawColorEnable"]) {
      const c = (s: string): string => Math.round((n(`DrawColorMain${s}`) / 0xffffffff) * 255).toString(16).padStart(2, "0");
      node = { id: own("l"), kind: "fill", ...base, blend: blendOf(n("LayerComposite")), fill: `#${c("Red")}${c("Green")}${c("Blue")}` };
    } else {
      node = { id: own("l"), kind: "paint", ...base, blend: blendOf(n("LayerComposite")), tiles: new Map() };
      const c = await picture(row["LayerRenderMipmap"] ?? null, n("LayerOffsetX") + n("LayerRenderOffscrOffsetX"), n("LayerOffsetY") + n("LayerRenderOffscrOffsetY"), false);
      pixels.set(node.id, squaresOf(c ?? makeCanvas(W, H)));
    }
    if (row["LayerLayerMaskMipmap"]) {
      const m = await picture(row["LayerLayerMaskMipmap"], n("LayerMaskOffsetX") + n("LayerOffsetX") + n("LayerMaskOffscrOffsetX"), n("LayerMaskOffsetY") + n("LayerOffsetY") + n("LayerMaskOffscrOffsetY"), true);
      if (m) {
        const id = own("m");
        pixels.set(id, squaresOf(m));
        node.masks = [{ id, name: "Layer Mask", kind: "mask", mask: "transparency", visible: !!(vis & 2), locked: false, alphaLock: false, opacity: 1, blend: "normal", tiles: new Map() }];
      }
    }
    return node;
  };
  const root = layers.get(num(canvas["CanvasRootFolder"] ?? null));
  if (!root) return "its layers are missing";
  const top = await read(root);
  const nodes = top?.children ?? [];
  const res = num(canvas["CanvasResolution"] ?? null);
  return new Painting(W, H, (p) => {
    p.resolution = res > 0 && res <= 100000 ? res : 72;
    p.nodes = nodes;
    const walk = (list: LayerMeta[]): void => {
      for (const n of list) {
        if (n.children) walk(n.children);
        for (const id of [n.id, ...(n.masks ?? []).map((m) => m.id)]) {
          const sq = pixels.get(id);
          if (sq) p.adoptSquares(id, sq);
        }
      }
    };
    walk(nodes);
    const paints: LayerMeta[] = [];
    const flat = (list: LayerMeta[]): void => list.forEach((n) => (n.kind === "paint" ? paints.push(n) : n.children && flat(n.children)));
    flat(nodes);
    p.active = paints.at(-1)?.id ?? p.addPaintNode("Layer 1").id;
  });
}
