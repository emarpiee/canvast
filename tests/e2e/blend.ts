/**
 * A small Blender file made in code (no binary fixtures): a header, an object placed in the scene with a mesh, and the description of the
 * structures it uses (SDNA), laid out as Blender lays them out. An object's mesh is a cube of 6 squares unless it gives its own; it is moved by
 * `at`, turned about Z by `turnZ` (radians, Blender's XYZ Euler) and scaled by `scale`. `objects` makes a scene of several.
 */
export interface BlendObject {
  name?: string;
  at?: [number, number, number];
  turnZ?: number;
  scale?: number;
  /** Its mesh: corners and faces (each a list of corner numbers); a cube when left out. */
  verts?: ReadonlyArray<readonly [number, number, number]>;
  faces?: ReadonlyArray<readonly number[]>;
}

export function makeBlend(o: BlendObject & { objects?: readonly BlendObject[] } = {}): Buffer {
  const types = ["char", "short", "int", "float", "void", "ID", "Object", "Mesh", "CustomData", "CustomDataLayer"];
  const tlen = [1, 2, 4, 4, 0, 66, 0, 0, 16, 80];
  const names = ["name[66]", "id", "type", "*parent", "*data", "loc[3]", "size[3]", "rot[3]", "rotmode", "_pad[2]", "parentinv[4][4]", "totvert", "totpoly", "totloop", "_pad2[4]", "*poly_offset_indices", "vdata", "ldata", "*layers", "totlayer", "_pad3[4]", "name[68]"];
  const T = (t: string): number => types.indexOf(t);
  const N = (n: string): number => names.indexOf(n);
  // struct fields: [type, name]
  const structs: Array<[string, Array<[string, string]>]> = [
    ["ID", [["char", "name[66]"]]],
    // Object: id (66) + type (2) = 68, parent* 8, data* 8, loc 12, size 12, rot 12, rotmode 2, pad 2, parentinv 64 → 188
    ["Object", [["ID", "id"], ["short", "type"], ["Object", "*parent"], ["void", "*data"], ["float", "loc[3]"], ["float", "size[3]"], ["float", "rot[3]"], ["short", "rotmode"], ["char", "_pad[2]"], ["float", "parentinv[4][4]"]]],
    // Mesh: id 66 + pad 2 → we use char _pad[2]; totvert, totpoly, totloop 12, pad 4, offsets* 8, vdata 16, ldata 16
    ["Mesh", [["ID", "id"], ["char", "_pad[2]"], ["int", "totvert"], ["int", "totpoly"], ["int", "totloop"], ["char", "_pad2[4]"], ["int", "*poly_offset_indices"], ["CustomData", "vdata"], ["CustomData", "ldata"]]],
    ["CustomData", [["CustomDataLayer", "*layers"], ["int", "totlayer"], ["char", "_pad3[4]"]]],
    ["CustomDataLayer", [["int", "type"], ["char", "name[68]"], ["void", "*data"]]],
  ];
  tlen[T("Object")] = 188;
  tlen[T("Mesh")] = 66 + 2 + 12 + 4 + 8 + 16 + 16;
  const cstr = (s: string): Buffer => Buffer.concat([Buffer.from(s, "latin1"), Buffer.alloc(1)]);
  const pad4 = (b: Buffer): Buffer => Buffer.concat([b, Buffer.alloc((4 - (b.length % 4)) % 4)]);
  const i32 = (v: number): Buffer => {
    const b = Buffer.alloc(4);
    b.writeInt32LE(v);
    return b;
  };
  const i16 = (v: number): Buffer => {
    const b = Buffer.alloc(2);
    b.writeInt16LE(v);
    return b;
  };
  const dna = Buffer.concat([
    Buffer.from("SDNANAME"), i32(names.length), pad4(Buffer.concat(names.map(cstr))),
    Buffer.from("TYPE"), i32(types.length), pad4(Buffer.concat(types.map(cstr))),
    Buffer.from("TLEN"), pad4(Buffer.concat(tlen.map(i16))),
    Buffer.from("STRC"), i32(structs.length),
    ...structs.map(([t, fs]) => Buffer.concat([i16(T(t)), i16(fs.length), ...fs.map(([ft, fn]) => Buffer.concat([i16(T(ft)), i16(N(fn))]))])),
  ]);
  const sdnaOf = (t: string): number => structs.findIndex(([n]) => n === t);
  const block = (code: string, sdna: number, old: bigint, data: Buffer, nr = 1): Buffer => {
    const h = Buffer.alloc(24);
    h.write(code.padEnd(4, "\0"), 0, "latin1");
    h.writeInt32LE(data.length, 4);
    h.writeBigUInt64LE(old, 8);
    h.writeInt32LE(sdna, 16);
    h.writeInt32LE(nr, 20);
    return Buffer.concat([h, data]);
  };
  const layer = (name: string, data: bigint): Buffer => {
    const b = Buffer.alloc(80);
    b.write(name, 4, "latin1");
    b.writeBigUInt64LE(data, 72);
    return b;
  };
  // the cube's corners and squares, for an object with no mesh of its own
  const cubeV: Array<[number, number, number]> = [[-1, -1, -1], [1, -1, -1], [1, 1, -1], [-1, 1, -1], [-1, -1, 1], [1, -1, 1], [1, 1, 1], [-1, 1, 1]];
  const cubeF = [[0, 3, 2, 1], [4, 5, 6, 7], [0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7]];
  const blocks: Buffer[] = [];
  (o.objects ?? [o]).forEach((x, k) => {
    const v = x.verts ?? cubeV, faces = x.faces ?? cubeF;
    const loops = faces.reduce((n, f) => n + f.length, 0);
    const pos = Buffer.alloc(v.length * 12);
    v.flat().forEach((c, i) => pos.writeFloatLE(c, i * 4));
    const starts: number[] = [];
    faces.reduce((n, f) => (starts.push(n), n + f.length), 0);
    const offsets = Buffer.concat([...starts.map(i32), i32(loops)]);
    const corners = Buffer.concat(faces.flat().map(i32));
    const base = BigInt(k + 1) * 0x10000n;
    const OB = base + 0x1000n, ME = base + 0x2000n, POS = base + 0x3000n, OFF = base + 0x3100n, VL = base + 0x3200n, LL = base + 0x3300n, CV = base + 0x3400n;
    const ob = Buffer.alloc(188);
    const name = x.name ?? "Cube";
    ob.write(`OB${name}`, 0, "latin1");
    ob.writeInt16LE(1, 66); // a mesh object
    ob.writeBigUInt64LE(ME, 76);
    const sc = x.scale ?? 1;
    [...(x.at ?? [0, 0, 0]), sc, sc, sc, 0, 0, x.turnZ ?? 0].forEach((c, i) => ob.writeFloatLE(c, 84 + i * 4));
    ob.writeInt16LE(1, 120); // Euler XYZ
    [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1].forEach((c, i) => ob.writeFloatLE(c, 124 + i * 4));
    const me = Buffer.alloc(tlen[T("Mesh")]!);
    me.write(`ME${name}`.slice(0, 65), 0, "latin1");
    me.writeInt32LE(v.length, 68);
    me.writeInt32LE(faces.length, 72);
    me.writeInt32LE(loops, 76);
    me.writeBigUInt64LE(OFF, 84);
    me.writeBigUInt64LE(VL, 92);
    me.writeInt32LE(1, 100);
    me.writeBigUInt64LE(LL, 108);
    me.writeInt32LE(1, 116);
    blocks.push(
      block("OB", sdnaOf("Object"), OB, ob),
      block("ME", sdnaOf("Mesh"), ME, me),
      block("DATA", sdnaOf("CustomDataLayer"), VL, layer("position", POS)),
      block("DATA", 0, POS, pos),
      block("DATA", sdnaOf("CustomDataLayer"), LL, layer(".corner_vert", CV)),
      block("DATA", 0, CV, corners),
      block("DATA", 0, OFF, offsets),
    );
  });
  const file = Buffer.concat([
    Buffer.from("BLENDER-v402"),
    ...blocks,
    block("DNA1", 0, 0n, dna),
    block("ENDB", 0, 0n, Buffer.alloc(0)),
  ]);
  return file;
}
