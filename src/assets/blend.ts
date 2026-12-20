/**
 * Blender's own files (`.blend`), read for the 3D view (B88): the meshes of its mesh objects, placed as the file places them, and the
 * small picture Blender keeps in it. Nothing of Blender runs: the file is read as data, by the description of its structures it carries
 * (its "SDNA"), so files of Blender 2.8 to 5.x read alike. What a mesh becomes only in Blender (modifiers, geometry nodes, curves, text,
 * metaballs, shape keys) is not drawn: the meshes are as last edited. A file saved compressed (zstd since Blender 3.0, gzip before) is
 * unpacked first (`unpackBlend`).
 */
import { unzstd } from "./zstd";

export interface BlendMesh {
  /** Its object's name (`Cube`). */
  name: string;
  /** Its corners in the scene's place (Blender's units, Z up), three numbers each. */
  position: Float32Array;
  /** Its triangles, three corners each. */
  index: Uint32Array;
}
export interface BlendRead {
  meshes: BlendMesh[];
  /** The picture Blender saved in the file (when it did), top row first, RGBA. */
  thumb: { w: number; h: number; rgba: Uint8Array } | null;
  /** The Blender version that saved it (`4.2`). */
  version: string;
}

/** Whether `bytes` starts as a `.blend` file does, packed or not. */
export const looksLikeBlend = (b: Uint8Array): boolean =>
  (b[0] === 0x28 && b[1] === 0xb5 && b[2] === 0x2f && b[3] === 0xfd) || (b[0] === 0x1f && b[1] === 0x8b) || String.fromCharCode(...b.subarray(0, 7)) === "BLENDER";

/** The file as Blender writes it unpacked: a zstd one unpacked here, a gzip one by the browser. */
export async function unpackBlend(b: Uint8Array): Promise<Uint8Array> {
  if (b[0] === 0x28 && b[1] === 0xb5 && b[2] === 0x2f && b[3] === 0xfd) return unzstd(b);
  if (b[0] === 0x1f && b[1] === 0x8b) {
    const out = new Response(new Blob([b as Uint8Array<ArrayBuffer>]).stream().pipeThrough(new DecompressionStream("gzip")));
    return new Uint8Array(await out.arrayBuffer());
  }
  return b;
}

interface Block {
  /** The block it belongs to: the ID block (an object, a mesh…) it follows, or itself. */
  owner?: Block;
  code: string;
  sdna: number;
  nr: number;
  at: number;
  len: number;
}
interface Field {
  off: number;
  type: string;
  ptr: boolean;
  count: number;
}
interface Struct {
  type: string;
  size: number;
  fields: Map<string, Field>;
}

/** Reads a `.blend` file's bytes (unpacked: `unpackBlend`). Throws, in plain words, on what is not one. */
export function readBlend(b: Uint8Array): BlendRead {
  const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const text = (at: number, n: number): string => String.fromCharCode(...b.subarray(at, at + n));
  if (text(0, 7) !== "BLENDER") throw new Error("it is not a Blender file");
  // Blender 5 and later: "BLENDER17-01v0500" and blocks with 64-bit sizes; before: "BLENDER-v402" ('_' for 32-bit pointers).
  const large = text(7, 2) === "17";
  const ptr = large ? 8 : b[7] === 0x5f ? 4 : 8;
  if ((large ? b[12] : b[8]) !== 0x76) throw new Error("it was saved on a big-endian computer, which is not read");
  const version = large ? text(13, 4) : text(9, 3);
  let off = large ? 17 : 12;
  const blocks: Block[] = [];
  // (an ID's own data is found among the blocks that follow it: Blender writes the same address for data of different IDs)
  const byOld = new Map<string, Block>();
  const local = new Map<Block, Map<string, Block>>();
  let id: Block | undefined;
  const word = (at: number): string => (ptr === 8 ? dv.getBigUint64(at, true).toString(16) : dv.getUint32(at, true).toString(16));
  while (off + 16 <= b.length) {
    const code = text(off, 4).replace(/\0+$/, "");
    let len: number, old: string, sdna: number, nr: number, head: number;
    if (large) {
      sdna = dv.getInt32(off + 4, true);
      old = dv.getBigUint64(off + 8, true).toString(16);
      len = Number(dv.getBigInt64(off + 16, true));
      nr = Number(dv.getBigInt64(off + 24, true));
      head = 32;
    } else {
      len = dv.getInt32(off + 4, true);
      old = word(off + 8);
      sdna = dv.getInt32(off + 8 + ptr, true);
      nr = dv.getInt32(off + 12 + ptr, true);
      head = 16 + ptr;
    }
    if (code === "ENDB") break;
    if (len < 0 || off + head + len > b.length) throw new Error("the file is cut short");
    const block: Block = { code, sdna, nr, at: off + head, len };
    if (code !== "DATA") (id = block), local.set(block, new Map());
    block.owner = id ?? block;
    blocks.push(block);
    if (old !== "0") {
      if (code !== "DATA" || !byOld.has(old)) byOld.set(old, block);
      if (id) local.get(id)!.set(old, block);
    }
    off += head + len;
  }
  const dnaBlock = blocks.find((x) => x.code === "DNA1");
  if (!dnaBlock) throw new Error("it has no description of its contents");
  const structs = readDna(b, dv, dnaBlock, ptr);

  /** The block a pointer at `at`, in block `from`, names. */
  const block = (at: number, from?: Block): Block | undefined => {
    const k = word(at);
    if (k === "0") return undefined;
    return (from?.owner && local.get(from.owner)?.get(k)) || byOld.get(k);
  };
  const field = (s: Struct, ...names: string[]): Field | undefined => {
    for (const n of names) {
      const f = s.fields.get(n);
      if (f) return f;
    }
    return undefined;
  };
  const int = (base: number, f: Field | undefined): number => {
    if (!f) return 0;
    const at = base + f.off;
    return f.type === "short" ? dv.getInt16(at, true) : f.type === "char" || f.type === "int8_t" || f.type === "uchar" ? dv.getInt8(at) : f.type === "int64_t" ? Number(dv.getBigInt64(at, true)) : dv.getInt32(at, true);
  };
  const floats = (base: number, f: Field | undefined, n: number): number[] => (f ? Array.from({ length: n }, (_, i) => dv.getFloat32(base + f.off + 4 * i, true)) : []);
  const cstr = (at: number, max: number): string => {
    let e = at;
    while (e < at + max && b[e]) e++;
    return new TextDecoder().decode(b.subarray(at, e));
  };
  const structOf = (blk: Block): Struct | undefined => structs[blk.sdna];

  // ---- objects and their place in the scene
  const ob = new Map<Block, Struct>();
  for (const blk of blocks) if (blk.code === "OB") {
    const s = structOf(blk);
    if (s?.type === "Object") ob.set(blk, s);
  }
  const worlds = new Map<Block, number[]>();
  const worldOf = (blk: Block, depth = 0): number[] => {
    const known = worlds.get(blk);
    if (known) return known;
    const s = ob.get(blk)!;
    const base = blk.at;
    const parent = field(s, "parent") ? block(base + field(s, "parent")!.off) : undefined;
    let m = localMatrix(s, base);
    if (parent && ob.has(parent) && depth < 64) m = mul(mul(worldOf(parent, depth + 1), floats(base, field(s, "parentinv"), 16)), m);
    worlds.set(blk, m);
    return m;
  };
  const localMatrix = (s: Struct, base: number): number[] => {
    const v3 = (name: string, d: number[]): number[] => (field(s, name) ? floats(base, field(s, name), 3) : d);
    const loc = v3("loc", [0, 0, 0]).map((x, i) => x + v3("dloc", [0, 0, 0])[i]!);
    const scale = v3("size", [1, 1, 1]).map((x, i) => x * (field(s, "dscale") ? v3("dscale", [1, 1, 1])[i]! : 1));
    const mode = int(base, field(s, "rotmode"));
    let r: number[];
    if (mode === 0) r = mul3(quat(floats(base, field(s, "dquat"), 4)), quat(floats(base, field(s, "quat"), 4)));
    else if (mode === -1) r = mul3(axisAngle(v3("drotAxis", [0, 1, 0]), floats(base, field(s, "drotAngle"), 1)[0] ?? 0), axisAngle(v3("rotAxis", [0, 1, 0]), floats(base, field(s, "rotAngle"), 1)[0] ?? 0));
    else r = mul3(euler(v3("drot", [0, 0, 0]), mode), euler(v3("rot", [0, 0, 0]), mode));
    // (column-major 4×4, as Blender keeps its matrices and as the 3D view takes them)
    return [r[0]! * scale[0]!, r[1]! * scale[0]!, r[2]! * scale[0]!, 0, r[3]! * scale[1]!, r[4]! * scale[1]!, r[5]! * scale[1]!, 0, r[6]! * scale[2]!, r[7]! * scale[2]!, r[8]! * scale[2]!, 0, loc[0]!, loc[1]!, loc[2]!, 1];
  };

  // ---- meshes
  const meshCache = new Map<Block, { pos: Float32Array; tris: Uint32Array } | null>();
  const readMesh = (me: Block): { pos: Float32Array; tris: Uint32Array } | null => {
    if (meshCache.has(me)) return meshCache.get(me)!;
    const s = structOf(me);
    if (!s || s.type !== "Mesh") return null;
    const base = me.at;
    const nVerts = int(base, field(s, "totvert", "verts_num"));
    const nFaces = int(base, field(s, "totpoly", "faces_num"));
    const nCorners = int(base, field(s, "totloop", "corners_num"));
    /** An attribute's data block, by name: Blender 5's attribute storage, else the domain's custom data layers. */
    const attr = (name: string, data: string): Block | undefined => {
      const store = field(s, "attribute_storage");
      const st = store && structs.find((x) => x.type === store.type);
      if (store && st) {
        const list = block(base + store.off + st.fields.get("dna_attributes")!.off, me);
        const n = int(base + store.off, st.fields.get("dna_attributes_num"));
        const at = structs.find((x) => x.type === "Attribute");
        const arr = structs.find((x) => x.type === "AttributeArray");
        if (list && at && arr) for (let i = 0; i < n; i++) {
          const a = list.at + i * at.size;
          const nameBlk = block(a + at.fields.get("name")!.off, me);
          if (!nameBlk || cstr(nameBlk.at, nameBlk.len) !== name) continue;
          const holder = block(a + at.fields.get("data")!.off, me);
          if (!holder) continue;
          if (int(a, at.fields.get("storage_type")) === 0) return block(holder.at + arr.fields.get("data")!.off, me);
        }
      }
      const cd = field(s, data);
      const cds = cd && structs.find((x) => x.type === "CustomData");
      const layer = structs.find((x) => x.type === "CustomDataLayer");
      if (!cd || !cds || !layer) return undefined;
      const layers = block(base + cd.off + cds.fields.get("layers")!.off, me);
      const n = int(base + cd.off, cds.fields.get("totlayer"));
      if (layers) for (let i = 0; i < n; i++) {
        const l = layers.at + i * layer.size;
        if (cstr(l + layer.fields.get("name")!.off, 68) === name) return block(l + layer.fields.get("data")!.off, me);
      }
      return undefined;
    };
    // Corners' places
    let pos: Float32Array | null = null;
    const posBlk = attr("position", "vdata");
    if (posBlk && posBlk.len >= nVerts * 12) pos = new Float32Array(b.slice(posBlk.at, posBlk.at + nVerts * 12).buffer);
    else {
      const mv = field(s, "mvert") && block(base + field(s, "mvert")!.off, me);
      const vs = mv && structOf(mv);
      if (mv && vs?.type === "MVert" && vs.fields.get("co")) {
        pos = new Float32Array(nVerts * 3);
        for (let i = 0; i < nVerts && (i + 1) * vs.size <= mv.len; i++) for (let k = 0; k < 3; k++) pos[i * 3 + k] = dv.getFloat32(mv.at + i * vs.size + vs.fields.get("co")!.off + 4 * k, true);
      }
    }
    // Faces: where each starts among the corners, and each corner's point
    let starts: Int32Array | null = null;
    const offs = field(s, "poly_offset_indices", "face_offset_indices");
    const offBlk = offs && block(base + offs.off, me);
    if (offBlk && offBlk.len >= (nFaces + 1) * 4) starts = new Int32Array(b.slice(offBlk.at, offBlk.at + (nFaces + 1) * 4).buffer);
    else {
      const mp = field(s, "mpoly") && block(base + field(s, "mpoly")!.off, me);
      const ps = mp && structOf(mp);
      if (mp && ps?.type === "MPoly") {
        starts = new Int32Array(nFaces + 1);
        for (let i = 0; i < nFaces; i++) starts[i] = int(mp.at + i * ps.size, ps.fields.get("loopstart"));
        starts[nFaces] = nFaces ? starts[nFaces - 1]! + int(mp.at + (nFaces - 1) * ps.size, ps.fields.get("totloop")) : 0;
      }
    }
    let corner: Int32Array | null = null;
    const cvBlk = attr(".corner_vert", "ldata");
    if (cvBlk && cvBlk.len >= nCorners * 4) corner = new Int32Array(b.slice(cvBlk.at, cvBlk.at + nCorners * 4).buffer);
    else {
      const ml = field(s, "mloop") && block(base + field(s, "mloop")!.off, me);
      const ls = ml && structOf(ml);
      if (ml && ls?.type === "MLoop") {
        corner = new Int32Array(nCorners);
        for (let i = 0; i < nCorners && (i + 1) * ls.size <= ml.len; i++) corner[i] = int(ml.at + i * ls.size, ls.fields.get("v"));
      }
    }
    if (!pos || !starts || !corner) {
      meshCache.set(me, null);
      return null;
    }
    const tris: number[] = [];
    for (let f = 0; f < nFaces; f++) {
      const a = starts[f]!, e = starts[f + 1]!;
      if (e - a < 3 || e > nCorners) continue;
      for (let k = a + 1; k < e - 1; k++) {
        const t = [corner[a]!, corner[k]!, corner[k + 1]!];
        if (t.every((v) => v >= 0 && v < nVerts)) tris.push(...t);
      }
    }
    const out = { pos, tris: Uint32Array.from(tris) };
    meshCache.set(me, out);
    return out;
  };

  const meshes: BlendMesh[] = [];
  for (const [blk, s] of ob) {
    const base = blk.at;
    if (int(base, field(s, "type")) !== 1) continue; // (a mesh object)
    if (int(base, field(s, "restrictflag")) & 1) continue; // (hidden in the viewport)
    const dataBlk = block(base + field(s, "data")!.off);
    const m = dataBlk && readMesh(dataBlk);
    if (!m || !m.tris.length) continue;
    const w = worldOf(blk);
    const p = new Float32Array(m.pos.length);
    for (let i = 0; i < m.pos.length; i += 3) {
      const x = m.pos[i]!, y = m.pos[i + 1]!, z = m.pos[i + 2]!;
      p[i] = w[0]! * x + w[4]! * y + w[8]! * z + w[12]!;
      p[i + 1] = w[1]! * x + w[5]! * y + w[9]! * z + w[13]!;
      p[i + 2] = w[2]! * x + w[6]! * y + w[10]! * z + w[14]!;
    }
    const idf = field(s, "id");
    const idStruct = idf && structs.find((x) => x.type === "ID");
    const name = idf && idStruct ? cstr(base + idf.off + idStruct.fields.get("name")!.off + 2, 64) : "Object";
    meshes.push({ name, position: p, index: m.tris });
  }

  // ---- the picture it keeps: its width, height and RGBA rows, bottom row first
  let thumb: BlendRead["thumb"] = null;
  const test = blocks.find((x) => x.code === "TEST");
  if (test && test.len >= 8) {
    const w = dv.getInt32(test.at, true), h = dv.getInt32(test.at + 4, true);
    if (w > 0 && h > 0 && w <= 2048 && h <= 2048 && test.len >= 8 + w * h * 4) {
      const rgba = new Uint8Array(w * h * 4);
      for (let y = 0; y < h; y++) rgba.set(b.subarray(test.at + 8 + (h - 1 - y) * w * 4, test.at + 8 + (h - y) * w * 4), y * w * 4);
      thumb = { w, h, rgba };
    }
  }
  return { meshes, thumb, version: version.replace(/^0*(\d)(\d\d)$/, (_m, a: string, c: string) => `${a}.${Number(c)}`) };
}

/** The structures a file describes, in the order its blocks name them. */
function readDna(b: Uint8Array, dv: DataView, blk: Block, ptr: number): Struct[] {
  let p = blk.at;
  const end = blk.at + blk.len;
  const tag = (): string => {
    const t = String.fromCharCode(...b.subarray(p, p + 4));
    p += 4;
    return t;
  };
  const i32 = (): number => ((p += 4), dv.getInt32(p - 4, true));
  const i16 = (): number => ((p += 2), dv.getInt16(p - 2, true));
  // (aligned from the block's start: the header of Blender 5's files leaves blocks off any 4-byte boundary)
  const align = (): void => void (p = blk.at + ((p - blk.at + 3) & ~3));
  const strings = (n: number): string[] => {
    const out: string[] = [];
    for (let i = 0; i < n && p < end; i++) {
      let e = p;
      while (e < end && b[e]) e++;
      out.push(String.fromCharCode(...b.subarray(p, e)));
      p = e + 1;
    }
    return out;
  };
  if (tag() !== "SDNA" || tag() !== "NAME") throw new Error("its description of its contents does not read");
  const names = strings(i32());
  align();
  if (tag() !== "TYPE") throw new Error("its description of its contents does not read");
  const types = strings(i32());
  align();
  if (tag() !== "TLEN") throw new Error("its description of its contents does not read");
  const tlen = types.map(() => i16());
  align();
  if (tag() !== "STRC") throw new Error("its description of its contents does not read");
  const n = i32();
  const out: Struct[] = [];
  for (let i = 0; i < n && p < end; i++) {
    const type = types[i16()]!;
    const nf = i16();
    const fields = new Map<string, Field>();
    let at = 0;
    for (let j = 0; j < nf; j++) {
      const ft = types[i16()]!;
      const name = names[i16()]!;
      const isPtr = name.includes("*");
      const dims = [...name.matchAll(/\[(\d+)\]/g)].reduce((k, m) => k * Number(m[1]), 1);
      const key = name.replace(/^[(*]+/, "").replace(/[)[].*$/, "");
      fields.set(key, { off: at, type: ft, ptr: isPtr, count: dims });
      at += (isPtr ? ptr : tlen[types.indexOf(ft)]!) * dims;
    }
    out.push({ type, size: tlen[types.indexOf(type)] ?? at, fields });
  }
  return out;
}

// ---- small matrix helpers (3×3 column-major, then 4×4 column-major)
function mul3(a: number[], b: number[]): number[] {
  const o: number[] = [];
  for (let c = 0; c < 3; c++) for (let r = 0; r < 3; r++) o[c * 3 + r] = a[r]! * b[c * 3]! + a[3 + r]! * b[c * 3 + 1]! + a[6 + r]! * b[c * 3 + 2]!;
  return o;
}
function mul(a: number[], b: number[]): number[] {
  const o: number[] = [];
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) o[c * 4 + r] = a[r]! * b[c * 4]! + a[4 + r]! * b[c * 4 + 1]! + a[8 + r]! * b[c * 4 + 2]! + a[12 + r]! * b[c * 4 + 3]!;
  return o;
}
function rotX(t: number): number[] {
  const c = Math.cos(t), s = Math.sin(t);
  return [1, 0, 0, 0, c, s, 0, -s, c];
}
function rotY(t: number): number[] {
  const c = Math.cos(t), s = Math.sin(t);
  return [c, 0, -s, 0, 1, 0, s, 0, c];
}
function rotZ(t: number): number[] {
  const c = Math.cos(t), s = Math.sin(t);
  return [c, s, 0, -s, c, 0, 0, 0, 1];
}
/** Blender's Euler angles in their order (1 XYZ, 2 XZY, 3 YXZ, 4 YZX, 5 ZXY, 6 ZYX): the first axis turns first. */
function euler(e: number[], mode: number): number[] {
  const order = ["XYZ", "XZY", "YXZ", "YZX", "ZXY", "ZYX"][mode - 1] ?? "XYZ";
  const of = { X: rotX(e[0]!), Y: rotY(e[1]!), Z: rotZ(e[2]!) } as Record<string, number[]>;
  return mul3(of[order[2]!]!, mul3(of[order[1]!]!, of[order[0]!]!));
}
function quat(q: number[]): number[] {
  const n = Math.hypot(q[0]!, q[1]!, q[2]!, q[3]!) || 1;
  const [w, x, y, z] = q.map((v) => v / n) as [number, number, number, number];
  return [1 - 2 * (y * y + z * z), 2 * (x * y + w * z), 2 * (x * z - w * y), 2 * (x * y - w * z), 1 - 2 * (x * x + z * z), 2 * (y * z + w * x), 2 * (x * z + w * y), 2 * (y * z - w * x), 1 - 2 * (x * x + y * y)];
}
function axisAngle(axis: number[], angle: number): number[] {
  const n = Math.hypot(axis[0]!, axis[1]!, axis[2]!) || 1;
  const h = angle / 2;
  return quat([Math.cos(h), (axis[0]! / n) * Math.sin(h), (axis[1]! / n) * Math.sin(h), (axis[2]! / n) * Math.sin(h)]);
}
