import { describe, expect, it } from "vitest";
import { lzfCompress, lzfDecompress, pixelReader, readTiles, writeTiles, TILE } from "../../src/painting/kra-tiles";

describe("the original's own file: tiles", () => {
  it("LZF packs and unpacks to the same bytes: runs, noise and long repeats", () => {
    const n = TILE * TILE * 4, a = new Uint8Array(n);
    let seed = 7;
    for (let i = 0; i < n; i++) a[i] = i < n / 3 ? 9 : i < (2 * n) / 3 ? ((seed = (seed * 1103515245 + 12345) >>> 0) >> 24) & 255 : i % 7;
    const packed = lzfCompress(a);
    expect(packed.length).toBeLessThan(n);
    expect([...lzfDecompress(packed, n)!]).toEqual([...a]);
  });
  it("a hand-made stream the original writes reads: literal run then a back reference", () => {
    // ("abc" as literals, then a match of 6 bytes 3 back: "abcabc")
    const s = new Uint8Array([2, 97, 98, 99, (4 << 5) | 0, 2]);
    expect(new TextDecoder().decode(lzfDecompress(s, 9)!)).toBe("abcabcabc");
  });
  it("a device's file round-trips its tiles, packed or not, with the header the original writes", () => {
    const flat = new Uint8Array(TILE * TILE * 4).fill(200), noisy = new Uint8Array(TILE * TILE * 4).map((_, i) => (i * 2654435761) >>> 24);
    const bytes = writeTiles(4, [{ x: 0, y: 0, data: flat }, { x: 64, y: -64, data: noisy }]);
    expect(new TextDecoder().decode(bytes.subarray(0, 80))).toMatch(/^VERSION 2\nTILEWIDTH 64\nTILEHEIGHT 64\nPIXELSIZE 4\nDATA 2\n0,0,LZF,\d+\n/);
    const back = readTiles(bytes)!;
    expect(back.pixelSize).toBe(4);
    expect(back.tiles.map((t) => [t.x, t.y])).toEqual([[0, 0], [64, -64]]);
    expect([...back.tiles[0]!.data]).toEqual([...flat]);
    expect([...back.tiles[1]!.data]).toEqual([...noisy]);
  });
  it("its 8-bit RGB is blue first; grey and float spaces read; CMYK is not read", () => {
    const out = new Uint8ClampedArray(4);
    pixelReader("RGBA")!.read(new Uint8Array([10, 20, 30, 40]), 0, out, 0);
    expect([...out]).toEqual([30, 20, 10, 40]);
    const f = new Uint8Array(16), dv = new DataView(f.buffer);
    [1, 0, 0.5, 1].forEach((v, k) => dv.setFloat32(k * 4, v, true));
    pixelReader("RGBAF32")!.read(f, 0, out, 0);
    expect([...out]).toEqual([255, 0, 188, 255]);
    expect(pixelReader("CMYK")).toBeNull();
  });
});

describe("the original's own file: grid and guides", () => {
  it("are written as its maindoc.xml keeps them and read back the same, guides through points at the painting's resolution", async () => {
    const { gridXml, readGridXml } = await import("../../src/painting/kra");
    const { parseXml } = await import("../../src/painting/ora");
    const { GRID_DEFAULTS, GUIDES_DEFAULTS } = await import("../../src/painting/guides");
    const grid = { ...GRID_DEFAULTS, show: true, type: "iso" as const, spacing: [20, 30] as [number, number], subdivision: 4 };
    const guides = { ...GUIDES_DEFAULTS, show: true, lock: true, h: [100, 250.5], v: [40] };
    const xml = gridXml(grid, guides, 300);
    expect(xml).toContain('<gridType type="value" value="2"/>');
    expect(xml).toContain('<item_0 type="value" value="24"/>');
    const back = readGridXml(parseXml(`<IMAGE>\n${xml}</IMAGE>`)!, 300)!;
    expect(back.grid).toEqual(grid);
    expect(back.guides.h.map((x) => +x.toFixed(2))).toEqual(guides.h);
    expect({ ...back.guides, h: guides.h }).toEqual(guides);
  });
});
