/**
 * The layered picture file of the most used photo editor (.psd, and .psb, its kind for big pictures), read and written as the original
 * reads and writes it: its pixel layers with their names, blend modes (by the same four-letter keys), opacity, visibility, Alpha Lock and
 * clipping (as Inherit Alpha), its groups (open, closed, pass-through), each layer's mask as a transparency mask, its resolution, and the
 * merged picture at its end. 8, 16 and 32 bits a channel and RGB or grey colour are read; it is written in 8-bit RGB. Pure but for the
 * canvases it fills: no DOM.
 */
import { Painting, ctxOf, squaresOf, squaresOfImage, knownLayerBlend, makeCanvas, type Canvas, type LayerMeta } from "./engine";
import { compositeId, layerBlendId } from "./composite-ops";
import { withVectors, type OpenSteps } from "./file";

export const PSD_MIME = "image/vnd.adobe.photoshop";

/** The file's blend keys and the original's composite ops they are, as its own mapping has them. */
const KEYS: ReadonlyArray<readonly [string, string]> = [
  ["norm", "normal"], ["diss", "dissolve"], ["dark", "darken"], ["mul ", "multiply"], ["idiv", "burn"], ["lbrn", "linear_burn"], ["dkCl", "darker color"],
  ["lite", "lighten"], ["scrn", "screen"], ["div ", "dodge"], ["lddg", "linear_dodge"], ["lgCl", "lighter color"], ["over", "overlay"], ["sLit", "soft_light"],
  ["hLit", "hard_light"], ["vLit", "vivid_light"], ["lLit", "linear light"], ["pLit", "pin_light"], ["hMix", "hard_mix_photoshop"], ["diff", "diff"],
  ["smud", "exclusion"], ["fsub", "subtract"], ["fdiv", "divide"], ["hue ", "hue"], ["sat ", "saturation"], ["colr", "color"], ["lum ", "luminize"],
];
const keyOf = (blend: string): string => KEYS.find(([, id]) => id === compositeId(blend))?.[0] ?? "norm";
const blendOf = (key: string): string => {
  const b = layerBlendId(KEYS.find(([k]) => k === key)?.[1] ?? "normal");
  return knownLayerBlend(b) ? b : "normal";
};

// ---- bytes

/** PackBits, the file's run-length packing of one row: runs of a repeated byte, else literal stretches (at most 128 each). */
export function packBits(row: Uint8Array): Uint8Array {
  const out: number[] = [];
  let i = 0;
  while (i < row.length) {
    let run = 1;
    while (i + run < row.length && run < 128 && row[i + run] === row[i]) run++;
    if (run > 1) {
      out.push(257 - run, row[i]!);
      i += run;
      continue;
    }
    let lit = 1;
    while (i + lit < row.length && lit < 128 && !(i + lit + 1 < row.length && row[i + lit] === row[i + lit + 1])) lit++;
    out.push(lit - 1);
    for (let k = 0; k < lit; k++) out.push(row[i + k]!);
    i += lit;
  }
  return Uint8Array.from(out);
}
/** One packed row unpacked into `n` bytes (what a damaged row lacks stays 0). */
export function unpackBits(src: Uint8Array, n: number): Uint8Array {
  const out = new Uint8Array(n);
  let i = 0, o = 0;
  while (i < src.length && o < n) {
    const h = src[i++]!;
    if (h < 128) for (let k = 0; k <= h && o < n; k++) out[o++] = src[i++] ?? 0;
    else if (h > 128) {
      const v = src[i++] ?? 0;
      for (let k = 0; k < 257 - h && o < n; k++) out[o++] = v;
    }
  }
  return out;
}

class In {
  at = 0;
  readonly v: DataView;
  constructor(readonly b: Uint8Array, readonly big: boolean) {
    this.v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  }
  u8 = (): number => this.b[this.at++] ?? 0;
  u16 = (): number => ((this.at += 2), this.v.getUint16(this.at - 2));
  i16 = (): number => ((this.at += 2), this.v.getInt16(this.at - 2));
  u32 = (): number => ((this.at += 4), this.v.getUint32(this.at - 4));
  i32 = (): number => ((this.at += 4), this.v.getInt32(this.at - 4));
  /** A length: 8 bytes in the big kind (.psb) where the file says so, else 4. */
  len = (): number => (this.big ? this.u32() * 2 ** 32 + this.u32() : this.u32());
  text = (n: number): string => String.fromCharCode(...this.b.subarray(this.at, (this.at += n)));
  bytes = (n: number): Uint8Array => this.b.subarray(this.at, (this.at += n));
}
class Out {
  private parts: Uint8Array[] = [];
  private cur = new Uint8Array(1 << 16);
  private n = 0;
  size = 0;
  private room(k: number): void {
    if (this.n + k <= this.cur.length) return;
    this.parts.push(this.cur.subarray(0, this.n));
    this.cur = new Uint8Array(Math.max(1 << 16, k));
    this.n = 0;
  }
  u8(v: number): void {
    this.room(1);
    this.cur[this.n++] = v & 255;
    this.size++;
  }
  u16(v: number): void {
    this.u8(v >> 8), this.u8(v);
  }
  u32(v: number): void {
    this.u16(v >>> 16), this.u16(v & 0xffff);
  }
  text(s: string): void {
    for (const c of s) this.u8(c.charCodeAt(0));
  }
  bytes(b: Uint8Array): void {
    if (b.length >= 1 << 12) {
      // (a large piece kept as it is, not copied: a layer's channels, a block's parts; copied, a big file was held three times over)
      if (this.n) (this.parts.push(this.cur.subarray(0, this.n)), (this.cur = new Uint8Array(1 << 16)), (this.n = 0));
      this.parts.push(b);
      this.size += b.length;
      return;
    }
    this.room(b.length);
    this.cur.set(b, this.n);
    this.n += b.length;
    this.size += b.length;
  }
  /** A block whose 4-byte length comes first, padded to `pad`. */
  block(fill: (o: Out) => void, pad = 1): void {
    const o = new Out();
    fill(o);
    while (o.size % pad) o.u8(0);
    this.u32(o.size);
    for (const b of o.done()) this.bytes(b);
  }
  /** `block` for a fill that waits (between layers). */
  async blockLater(fill: (o: Out) => Promise<void>, pad = 1): Promise<void> {
    const o = new Out();
    await fill(o);
    while (o.size % pad) o.u8(0);
    this.u32(o.size);
    for (const b of o.done()) this.bytes(b);
  }
  done(): Uint8Array[] {
    return [...this.parts, this.cur.subarray(0, this.n)];
  }
}

/** A name as the file's Pascal string: its length, then its bytes (Latin-1, at most 255), padded to `pad`. */
function pascal(o: Out, s: string, pad: number): void {
  const t = [...s].map((c) => (c.charCodeAt(0) < 256 ? c : "?")).join("").slice(0, 255);
  o.u8(t.length);
  o.text(t);
  for (let k = t.length + 1; k % pad; k++) o.u8(0);
}

// ---- reading

/** One channel's pixels, unpacked to one byte each (16 and 32 bits made 8). */
async function channel(r: In, size: number, w: number, h: number, depth: number): Promise<Uint8Array> {
  const end = r.at + size, kind = r.u16(), bpc = depth / 8, rowBytes = w * bpc;
  let raw: Uint8Array;
  if (kind === 1) {
    const counts: number[] = [];
    for (let y = 0; y < h; y++) counts.push(r.big ? r.u32() : r.u16());
    raw = new Uint8Array(rowBytes * h);
    for (let y = 0; y < h; y++) raw.set(unpackBits(r.bytes(counts[y]!), rowBytes), y * rowBytes);
  } else if (kind === 2 || kind === 3) {
    const zipped = r.bytes(end - r.at);
    raw = new Uint8Array(await new Response(new Blob([zipped as BlobPart]).stream().pipeThrough(new DecompressionStream("deflate"))).arrayBuffer());
    // (with prediction: each row's bytes are differences from the one before)
    if (kind === 3)
      for (let y = 0; y < h; y++) {
        const o = y * rowBytes;
        if (bpc === 1) for (let x = 1; x < w; x++) raw[o + x] = (raw[o + x]! + raw[o + x - 1]!) & 255;
        else if (bpc === 2) for (let x = 1; x < w; x++) {
          const v = ((raw[o + x * 2]! << 8) | raw[o + x * 2 + 1]!) + ((raw[o + x * 2 - 2]! << 8) | raw[o + x * 2 - 1]!);
          (raw[o + x * 2] = (v >> 8) & 255), (raw[o + x * 2 + 1] = v & 255);
        }
        else {
          // (32 bits: the bytes of a row are split by their place in a float, then differenced)
          const row = raw.slice(o, o + rowBytes);
          for (let x = 1; x < rowBytes; x++) row[x] = (row[x]! + row[x - 1]!) & 255;
          for (let x = 0; x < w; x++) for (let k = 0; k < 4; k++) raw[o + x * 4 + k] = row[k * w + x]!;
        }
      }
  } else raw = r.bytes(Math.min(rowBytes * h, end - r.at));
  r.at = end;
  if (bpc === 1) return raw;
  const out = new Uint8Array(w * h), v = new DataView(raw.buffer, raw.byteOffset, raw.byteLength);
  for (let i = 0; i < out.length && (i + 1) * bpc <= raw.length; i++) out[i] = bpc === 2 ? raw[i * 2]! : Math.round(Math.min(1, Math.max(0, v.getFloat32(i * 4))) ** (1 / 2.2) * 255);
  return out;
}

interface Rec {
  top: number;
  left: number;
  w: number;
  h: number;
  chans: Array<{ id: number; size: number }>;
  key: string;
  opacity: number;
  clip: boolean;
  flags: number;
  name: string;
  /** Its section divider: 0 a layer, 1 or 2 a group (open, closed), 3 a group's end. */
  section: number;
  sectionKey: string;
  mask: { top: number; left: number; w: number; h: number; fill: number; off: boolean } | null;
}

/** A .psd or .psb file as a painting, or why it cannot be opened. */
export async function fromPsd(bytes: Uint8Array, steps: OpenSteps = {}): Promise<Painting | string> {
  try {
    return await readPsd(bytes, steps);
  } catch (e) {
    return `it is not a file this reads (${(e as Error).message})`;
  }
}
async function readPsd(bytes: Uint8Array, steps: OpenSteps): Promise<Painting | string> {
  if (bytes.length < 26 || String.fromCharCode(...bytes.subarray(0, 4)) !== "8BPS") return "it is not a Photoshop file";
  const version = (bytes[4]! << 8) | bytes[5]!, r = new In(bytes, version === 2);
  r.at = 12;
  const nch = r.u16(), H = r.u32(), W = r.u32(), depth = r.u16(), mode = r.u16();
  if (![1, 8, 16, 32].includes(depth) || depth === 1) return `its ${depth}-bit channels are not read`;
  if (mode !== 3 && mode !== 1) return "only its RGB and grey colour are read (not CMYK, Lab or indexed)";
  if (W < 1 || H < 1 || W * H > 400e6) return "its size is out of range";
  const grey = mode === 1;
  r.at = r.u32() + r.at; // (colour mode data)
  // (image resources: its resolution)
  let res = 72;
  const resEnd = r.u32() + r.at;
  while (r.at + 12 <= resEnd) {
    if (r.text(4) !== "8BIM") break;
    const id = r.u16(), nl = r.u8();
    r.at += nl + ((nl + 1) % 2);
    const size = r.u32(), at = r.at;
    if (id === 0x03ed && size >= 4) res = r.u32() / 65536;
    r.at = at + size + (size % 2);
  }
  r.at = resEnd;
  const lmEnd = r.len() + r.at;
  const recs: Rec[] = [];
  const planes: Array<Map<number, Uint8Array>> = [];
  if (lmEnd > r.at) {
    const liLen = r.len(), liEnd = r.at + liLen;
    if (liLen > 0) {
      const count = Math.abs(r.i16());
      for (let i = 0; i < count; i++) {
        const top = r.i32(), left = r.i32(), bottom = r.i32(), right = r.i32(), n = r.u16();
        const chans: Rec["chans"] = [];
        for (let k = 0; k < n; k++) chans.push({ id: r.i16(), size: r.len() });
        r.at += 4; // (8BIM)
        const key = r.text(4), opacity = r.u8(), clip = r.u8() === 1, flags = r.u8();
        r.at += 1;
        const extraEnd = r.u32() + r.at;
        let mask: Rec["mask"] = null;
        const maskLen = r.u32(), maskEnd = r.at + maskLen;
        if (maskLen >= 18) {
          const mt = r.i32(), ml = r.i32(), mb = r.i32(), mr = r.i32(), fill = r.u8(), mflags = r.u8();
          // (a mask turned off: a hidden mask)
          mask = mb > mt && mr > ml ? { top: mt, left: ml, w: mr - ml, h: mb - mt, fill, off: !!(mflags & 2) } : { top: 0, left: 0, w: 0, h: 0, fill, off: !!(mflags & 2) };
        }
        r.at = maskEnd;
        r.at = r.u32() + r.at; // (blending ranges)
        const nl = r.u8();
        let name = new TextDecoder("latin1").decode(r.bytes(nl));
        r.at += (4 - ((nl + 1) % 4)) % 4;
        let section = 0, sectionKey = "";
        while (r.at + 12 <= extraEnd) {
          const sig = r.text(4);
          if (sig !== "8BIM" && sig !== "8B64") break;
          const k = r.text(4), big8 = r.big && ["LMsk", "Lr16", "Lr32", "Layr", "Mt16", "Mt32", "Mtrn", "Alph", "FMsk", "lnk2", "FEid", "FXid", "PxSD"].includes(k);
          const size = big8 ? r.len() : r.u32(), at = r.at;
          if (k === "luni") {
            const cnt = r.u32();
            let s = "";
            for (let c = 0; c < cnt && r.at + 2 <= at + size; c++) s += String.fromCharCode(r.u16());
            name = s.replace(/\0+$/, "");
          } else if (k === "lsct" || k === "lsdk") {
            section = r.u32();
            if (size >= 12) (r.at += 4), (sectionKey = r.text(4));
          }
          r.at = at + size;
          if (r.at % 2) r.at++;
        }
        r.at = extraEnd;
        recs.push({ top, left, w: Math.max(0, right - left), h: Math.max(0, bottom - top), chans, key, opacity, clip, flags, name, section, sectionKey, mask });
      }
      for (const rec of recs) {
        const got = new Map<number, Uint8Array>();
        for (const c of rec.chans) {
          const m = c.id === -2 && rec.mask ? rec.mask : null, w = m ? m.w : rec.w, h = m ? m.h : rec.h;
          if (c.size < 2 || w * h === 0 || c.id < -2) r.at += c.size;
          else got.set(c.id, await channel(r, c.size, w, h, depth));
        }
        planes.push(got);
      }
    }
    r.at = liEnd;
  }
  r.at = lmEnd;
  const own = (() => {
    let k = 0;
    return (prefix: string): string => `${prefix}${(k++).toString(36)}${Date.now().toString(36)}`;
  })();
  // (each layer kept as its squares with paint as soon as it is read: a file of many large layers is never held whole in memory)
  const pixels = new Map<string, Map<string, ImageData>>();
  /** A layer's channels on a painting-sized canvas. */
  /** A layer's pixels straight into the painting's squares (its own box only: nothing of the painting's size made). */
  const layerSquares = (rec: Rec, got: Map<number, Uint8Array>): Map<string, ImageData> => {
    if (!rec.w || !rec.h) return new Map();
    const img = new ImageData(rec.w, rec.h), d = img.data, R = got.get(0), G = grey ? R : got.get(1), B = grey ? R : got.get(2), A = got.get(-1);
    for (let i = 0; i < rec.w * rec.h; i++) (d[i * 4] = R?.[i] ?? 0), (d[i * 4 + 1] = G?.[i] ?? 0), (d[i * 4 + 2] = B?.[i] ?? 0), (d[i * 4 + 3] = A ? A[i]! : 255);
    return squaresOfImage(img, rec.left, rec.top, W, H);
  };
  /** Its mask as a transparency mask: grey where it is, its fill outside. */
  const maskNode = (rec: Rec, got: Map<number, Uint8Array>): LayerMeta | null => {
    if (!rec.mask) return null;
    const m = rec.mask, c = makeCanvas(W, H), x = ctxOf(c), plane = got.get(-2);
    x.fillStyle = `rgb(${m.fill},${m.fill},${m.fill})`;
    x.fillRect(0, 0, W, H);
    if (plane && m.w && m.h) {
      const img = new ImageData(m.w, m.h), d = img.data;
      for (let i = 0; i < m.w * m.h; i++) (d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = plane[i]!), (d[i * 4 + 3] = 255);
      x.putImageData(img, m.left, m.top);
    }
    const id = own("m");
    pixels.set(id, squaresOf(c));
    return { id, name: "Layer Mask", kind: "mask", mask: "transparency", visible: !m.off, locked: false, alphaLock: false, opacity: 1, blend: "normal", tiles: new Map() };
  };
  // (the records go from the bottom up: a group's end comes first, then its layers, then the group itself)
  const stack: LayerMeta[][] = [[]];
  recs.forEach((rec, i) => {
    const got = planes[i] ?? new Map<number, Uint8Array>();
    const base = { name: rec.name.slice(0, 120) || "Layer", visible: !(rec.flags & 2), locked: false, opacity: rec.opacity / 255, ...(rec.clip ? { inherit: true } : {}) };
    if (rec.section === 3) return void stack.push([]);
    let node: LayerMeta;
    if (rec.section === 1 || rec.section === 2) {
      const kids = stack.length > 1 ? stack.pop()! : [];
      const key = rec.sectionKey || rec.key;
      node = { id: own("g"), kind: "group", ...base, alphaLock: false, blend: key === "pass" ? "normal" : blendOf(key), ...(key === "pass" ? { passThrough: true } : {}), children: kids };
    } else {
      node = { id: own("l"), kind: "paint", ...base, alphaLock: !!(rec.flags & 1), blend: blendOf(rec.key), tiles: new Map() };
      pixels.set(node.id, layerSquares(rec, got));
    }
    const mk = maskNode(rec, got);
    if (mk) node.masks = [mk];
    stack[stack.length - 1]!.push(node);
  });
  let nodes = stack[0]!;
  while (stack.length > 1) nodes = [...nodes, ...stack.pop()!];
  // (no layers: its merged picture, after the layer section, as one layer)
  if (!nodes.some((n) => n.kind === "paint" || n.kind === "group")) {
    const kind = r.u16(), bpc = depth / 8, rowBytes = W * bpc, chans = Math.min(nch, grey ? 2 : 4), planesOut: Uint8Array[] = [];
    if (kind === 1) {
      const counts: number[] = [];
      for (let k = 0; k < nch * H; k++) counts.push(r.big ? r.u32() : r.u16());
      for (let c = 0; c < chans; c++) {
        const raw = new Uint8Array(rowBytes * H);
        for (let y = 0; y < H; y++) raw.set(unpackBits(r.bytes(counts[c * H + y]!), rowBytes), y * rowBytes);
        planesOut.push(raw);
      }
    } else if (kind === 0) for (let c = 0; c < chans; c++) planesOut.push(r.bytes(rowBytes * H).slice());
    else return "its merged picture is packed in a way this does not read";
    const eight = planesOut.map((pl) => (bpc === 1 ? pl : Uint8Array.from({ length: W * H }, (_, i) => (bpc === 2 ? pl[i * 2]! : Math.round(Math.min(1, Math.max(0, new DataView(pl.buffer).getFloat32(i * 4))) ** (1 / 2.2) * 255)))));
    const got = new Map<number, Uint8Array>(grey ? [[0, eight[0]!], ...(eight[1] ? [[-1, eight[1]] as [number, Uint8Array]] : [])] : [[0, eight[0]!], [1, eight[1]!], [2, eight[2]!], ...(eight[3] ? [[-1, eight[3]] as [number, Uint8Array]] : [])]);
    const node: LayerMeta = { id: own("l"), name: "Background", kind: "paint", visible: true, locked: false, alphaLock: false, opacity: 1, blend: "normal", tiles: new Map() };
    pixels.set(node.id, layerSquares({ top: 0, left: 0, w: W, h: H } as Rec, got));
    nodes = [node];
  }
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
  }, true).ready(true, steps.picture);
}

// ---- writing

/** A layer's pixels inside the box where they show, as the file's channels: alpha, red, green, blue. */
function channelsOf(c: Canvas): { top: number; left: number; w: number; h: number; planes: Uint8Array[] } {
  const d = ctxOf(c).getImageData(0, 0, c.width, c.height).data, W = c.width, H = c.height;
  let x0 = W, y0 = H, x1 = -1, y1 = -1;
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++)
      if (d[(y * W + x) * 4 + 3]) {
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
  if (x1 < 0) return { top: 0, left: 0, w: 0, h: 0, planes: [new Uint8Array(0), new Uint8Array(0), new Uint8Array(0), new Uint8Array(0)] };
  const w = x1 - x0 + 1, h = y1 - y0 + 1, planes = [3, 0, 1, 2].map(() => new Uint8Array(w * h));
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = ((y0 + y) * W + x0 + x) * 4, o = y * w + x;
      (planes[0]![o] = d[i + 3]!), (planes[1]![o] = d[i]!), (planes[2]![o] = d[i + 1]!), (planes[3]![o] = d[i + 2]!);
    }
  return { top: y0, left: x0, w, h, planes };
}
/** A channel's data as the file keeps it packed: its kind (1), each row's packed length, then the rows. */
function packedChannel(plane: Uint8Array, w: number, h: number): Uint8Array {
  if (!w || !h) return new Uint8Array([0, 0]);
  const rows: Uint8Array[] = [];
  for (let y = 0; y < h; y++) rows.push(packBits(plane.subarray(y * w, (y + 1) * w)));
  const out = new Uint8Array(2 + h * 2 + rows.reduce((s, r) => s + r.length, 0));
  out[1] = 1;
  let at = 2;
  for (const r of rows) (out[at++] = r.length >> 8), (out[at++] = r.length & 255);
  for (const r of rows) out.set(r, at), (at += r.length);
  return out;
}

interface WRec {
  name: string;
  top: number;
  left: number;
  w: number;
  h: number;
  key: string;
  opacity: number;
  clip: boolean;
  flags: number;
  /** Its channels' ids and packed data. */
  chans: Array<{ id: number; data: Uint8Array }>;
  section?: { type: number; key: string };
  mask?: { top: number; left: number; w: number; h: number; fill: number; off: boolean };
}

/** The painting as a .psd file's bytes (8-bit RGB): every layer a pixel layer (another kind as its picture), groups, transparency masks. */
export const psdBytes = (p: Painting): Promise<Blob> => withVectors(p, () => writePsd(p));
/** A moment for the app between two layers, so writing a big file never stops it. */
const breathe = (): Promise<void> => new Promise((r) => setTimeout(r, 0));
async function writePsd(p: Painting): Promise<Blob> {
  const W = p.width, H = p.height, recs: WRec[] = [];
  const pixelRec = (n: LayerMeta, c: Canvas): WRec => {
    const ch = channelsOf(c);
    const rec: WRec = { name: n.name, ...ch, key: keyOf(n.blend), opacity: Math.round(n.opacity * 255), clip: !!n.inherit, flags: (n.visible ? 0 : 2) | (n.alphaLock ? 1 : 0), chans: [-1, 0, 1, 2].map((id, k) => ({ id, data: packedChannel(ch.planes[k]!, ch.w, ch.h) })) };
    return rec;
  };
  /** Its first transparency mask as its layer mask (the file has one a layer). */
  const withMask = (rec: WRec, n: LayerMeta): WRec => {
    const m = n.masks?.find((k) => k.mask === "transparency" && p.canvases.has(k.id));
    if (!m) return rec;
    const d = ctxOf(p.pictureOf(m.id)!).getImageData(0, 0, W, H).data, plane = new Uint8Array(W * H);
    for (let i = 0; i < plane.length; i++) plane[i] = Math.round((d[i * 4]! * 0.299 + d[i * 4 + 1]! * 0.587 + d[i * 4 + 2]! * 0.114) * (d[i * 4 + 3]! / 255));
    rec.mask = { top: 0, left: 0, w: W, h: H, fill: 0, off: !m.visible };
    rec.chans.push({ id: -2, data: packedChannel(plane, W, H) });
    return rec;
  };
  const empty = (): WRec["chans"] => [-1, 0, 1, 2].map((id) => ({ id, data: new Uint8Array([0, 0]) }));
  // (the filter layers' pictures, each made from what is under it, from one pass over the painting, not one pass each)
  const under = new Map<string, WRec>();
  await p.eachLayerPicture((n) => n.kind !== "paint" && n.kind !== "group" && n.kind !== "mask" && p.readsUnder(n), (n, c) => void under.set(n.id, withMask(pixelRec(n, c), n)));
  const add = async (n: LayerMeta): Promise<void> => {
    if (n.kind === "group") {
      recs.push({ name: "</Layer group>", top: 0, left: 0, w: 0, h: 0, key: "norm", opacity: 255, clip: false, flags: 0, chans: empty(), section: { type: 3, key: "norm" } });
      for (const c of n.children ?? []) await add(c);
      const key = n.passThrough ? "pass" : keyOf(n.blend);
      recs.push(withMask({ name: n.name, top: 0, left: 0, w: 0, h: 0, key, opacity: Math.round(n.opacity * 255), clip: !!n.inherit, flags: n.visible ? 0 : 2, chans: empty(), section: { type: 1, key } }, n));
      return;
    }
    const kept = under.get(n.id), c = kept ? null : n.kind === "paint" ? p.pictureOf(n.id) : p.layerPicture(n.id);
    if (kept) recs.push(kept);
    else if (c) recs.push(withMask(pixelRec(n, c), n));
    await breathe();
  };
  for (const n of p.nodes) await add(n);
  const o = new Out();
  // (header: version 1, four channels in the merged picture, 8 bits, RGB)
  o.text("8BPS"), o.u16(1), o.u32(0), o.u16(0), o.u16(4), o.u32(H), o.u32(W), o.u16(8), o.u16(3);
  o.u32(0); // (no colour mode data)
  // (image resources: its resolution, in pixels an inch)
  o.block((r) => {
    r.text("8BIM"), r.u16(0x03ed), r.u16(0), r.u32(16);
    const fx = Math.round(p.resolution * 65536);
    r.u32(fx), r.u16(1), r.u16(1), r.u32(fx), r.u16(1), r.u16(1);
  });
  await o.blockLater(async (lm) => {
    await lm.blockLater(async (li) => {
      // (a negative count: the merged picture's first alpha channel is its transparency)
      li.u16((-recs.length) & 0xffff);
      for (const rec of recs) {
        li.u32(rec.top), li.u32(rec.left), li.u32(rec.top + rec.h), li.u32(rec.left + rec.w);
        li.u16(rec.chans.length);
        for (const c of rec.chans) li.u16(c.id & 0xffff), li.u32(c.data.length);
        li.text("8BIM"), li.text(rec.key), li.u8(rec.opacity), li.u8(rec.clip ? 1 : 0), li.u8(rec.flags | 8), li.u8(0);
        li.block((ex) => {
          if (rec.mask) ex.block((m) => (m.u32(rec.mask!.top), m.u32(rec.mask!.left), m.u32(rec.mask!.top + rec.mask!.h), m.u32(rec.mask!.left + rec.mask!.w), m.u8(rec.mask!.fill), m.u8(rec.mask!.off ? 2 : 0), m.u16(0)));
          else ex.u32(0);
          ex.u32(0); // (no blending ranges)
          pascal(ex, rec.name, 4);
          // (its name in full, and a group's divider)
          ex.text("8BIM"), ex.text("luni");
          ex.block((u) => {
            u.u32(rec.name.length);
            for (const ch of rec.name) u.u16(ch.charCodeAt(0));
          }, 4);
          if (rec.section) (ex.text("8BIM"), ex.text("lsct"), ex.block((s) => (s.u32(rec.section!.type), s.text("8BIM"), s.text(rec.section!.key))));
        });
      }
      for (const rec of recs) for (const c of rec.chans) li.bytes(c.data);
    }, 2);
    lm.u32(0); // (no global layer mask)
  });
  // (the merged picture: red, green, blue, alpha, each packed)
  const comp = channelsOfWhole(p.comp), rows: Uint8Array[] = [];
  for (const plane of comp) {
    for (let y = 0; y < H; y++) rows.push(packBits(plane.subarray(y * W, (y + 1) * W)));
    await breathe();
  }
  o.u16(1);
  for (const r of rows) o.u16(r.length);
  for (const r of rows) o.bytes(r);
  return new Blob(o.done() as BlobPart[], { type: PSD_MIME });
}
/** The whole picture's red, green, blue and alpha planes. */
function channelsOfWhole(c: Canvas): Uint8Array[] {
  const d = ctxOf(c).getImageData(0, 0, c.width, c.height).data, n = c.width * c.height, planes = [0, 1, 2, 3].map(() => new Uint8Array(n));
  for (let i = 0; i < n; i++) for (let k = 0; k < 4; k++) planes[k]![i] = d[i * 4 + k]!;
  return planes;
}
