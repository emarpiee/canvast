import { describe, expect, it } from "vitest";
import { zstdCompressSync, constants } from "node:zlib";
import { readBlend, unpackBlend } from "../../src/assets/blend";
import { unzstd } from "../../src/assets/zstd";
import { makeBlend } from "../e2e/blend";

describe("Blender files (B88)", () => {
  it("a mesh object's corners where its scene places it: moved, turned and scaled; its squares as triangles", async () => {
    const file = makeBlend({ at: [10, 0, 0], turnZ: Math.PI / 2, scale: 2, name: "Box" });
    for (const bytes of [file, zstdCompressSync(file)]) {
      const r = readBlend(await unpackBlend(new Uint8Array(bytes)));
      expect(r.version).toBe("4.2");
      expect(r.meshes.map((m) => [m.name, m.position.length / 3, m.index.length / 3])).toEqual([["Box", 8, 12]]);
      // (-1, -1, -1) doubled, a quarter turn about Z, then 10 along X
      expect(Array.from(r.meshes[0]!.position.slice(0, 3)).map((x) => Math.round(x * 1000) / 1000)).toEqual([12, -2, -2]);
    }
  });
  it("what is not a Blender file says so in plain words", () => {
    expect(() => readBlend(new TextEncoder().encode("not a blend file at all"))).toThrow("it is not a Blender file");
  });
  it("zstd: unpacks what zstd packs, at every level and for every kind of data, frames one after another too", () => {
    let seed = 7;
    const rnd = (): number => ((seed = (seed * 1103515245 + 12345) >>> 0) / 2 ** 32);
    for (let t = 0; t < 8; t++) {
      const a = new Uint8Array(20_000 + t * 9_000);
      for (let i = 0; i < a.length; i++) a[i] = t % 3 === 0 ? Math.floor(rnd() * 256) : t % 3 === 1 ? "a canvas, a brush, a study ".charCodeAt(i % 27) : i > 500 && rnd() < 0.8 ? a[i - 400 - Math.floor(rnd() * 9)]! : Math.floor(rnd() * 40);
      for (const level of [1, 5, 19]) expect(unzstd(new Uint8Array(zstdCompressSync(a, { params: { [constants.ZSTD_c_compressionLevel]: level } })))).toEqual(a);
    }
    const two = Buffer.concat([zstdCompressSync(Buffer.from("first ")), zstdCompressSync(Buffer.from("second"))]);
    expect(new TextDecoder().decode(unzstd(new Uint8Array(two)))).toBe("first second");
  });
});
