import { describe, expect, it } from "vitest";
import { deviceBlob, lzfCompress, lzfDecompress, pixelReader, readTiles, writeTiles, TILE } from "../../src/painting/kra-tiles";
import { packedCrc, squaresDevice } from "../../src/painting/save-pool";
import { crc32, crc32Combine } from "../../src/painting/crc32";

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
  it("packed square by square by the save helpers (none here: the page packs them), the same bytes as at once; an unchanged layer is not packed again", async () => {
    // (squares of RGBA pixels, some empty, an edge one smaller than a tile: their tiles as BGRA, empty ones left out)
    const sq = (k: number, w = 64, h = 64): ImageData => ({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4).map((_, i) => (k % 4 === 3 ? 0 : (i * (k + 7) * 2654435761) >>> 24)) }) as unknown as ImageData;
    const squares: Array<[string, ImageData]> = Array.from({ length: 60 }, (_, k) => [`${k % 8},${Math.floor(k / 8)}`, k === 58 ? sq(k, 20, 30) : sq(k)]);
    const tiles = [...squares]
      .map(([key, img]) => ({ key: key.split(",").map(Number), img }))
      .sort((a, b) => a.key[1]! - b.key[1]! || a.key[0]! - b.key[0]!)
      .flatMap(({ key, img }) => {
        const data = new Uint8Array(TILE * TILE * 4);
        let any = false;
        for (let y = 0; y < img.height; y++)
          for (let x = 0; x < img.width; x++) {
            const i = (y * img.width + x) * 4, o = (y * TILE + x) * 4;
            (data[o] = img.data[i + 2]!), (data[o + 1] = img.data[i + 1]!), (data[o + 2] = img.data[i]!), (data[o + 3] = img.data[i + 3]!);
            if (img.data[i + 3]) any = true;
          }
        return any ? [{ x: key[0]! * TILE, y: key[1]! * TILE, data }] : [];
      });
    const owner = {}, blob = await squaresDevice(owner, "L1", squares, "rgba");
    expect([...new Uint8Array(await blob.arrayBuffer())]).toEqual([...writeTiles(4, tiles)]);
    // (its checksum put together from the packed pieces' own, told to the ZIP writer, is the one of its bytes)
    expect(packedCrc(blob)).toBe(crc32(new Uint8Array(await blob.arrayBuffer())));
    const a = new Uint8Array([1, 2, 3, 250]), b = new Uint8Array(70000).map((_, i) => (i * 31) & 255);
    expect(crc32Combine(crc32(a), crc32(b), b.length)).toBe(crc32(b, crc32(a)));
    expect(await squaresDevice(owner, "L1", [...squares], "rgba")).toBe(blob);
    const changed = squares.map(([k, v], i): [string, ImageData] => [k, i === 5 ? sq(99) : v]);
    expect(await squaresDevice(owner, "L1", changed, "rgba")).not.toBe(blob);
    expect([...new Uint8Array(await deviceBlob(1, []).arrayBuffer())]).toEqual([...writeTiles(1, [])]);
  });
  it("its 8-bit RGB is blue first; grey and float spaces read; XYZ is not read", () => {
    const out = new Uint8ClampedArray(4);
    pixelReader("RGBA")!.read(new Uint8Array([10, 20, 30, 40]), 0, out, 0);
    expect([...out]).toEqual([30, 20, 10, 40]);
    const f = new Uint8Array(16), dv = new DataView(f.buffer);
    [1, 0, 0.5, 1].forEach((v, k) => dv.setFloat32(k * 4, v, true));
    pixelReader("RGBAF32")!.read(f, 0, out, 0);
    expect([...out]).toEqual([255, 0, 188, 255]);
    expect(pixelReader("XYZA")).toBeNull();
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

describe("the original's own file: transform masks", () => {
  it("canvast's move, scale and turn go out as a free transform and come back the same, also from other centres", async () => {
    const { transformConfig, readTransformConfig } = await import("../../src/painting/kra");
    const t = { dx: 30, dy: -12.5, sx: 1.5, sy: 0.75, angle: -30 };
    const xml = transformConfig(t, 800, 600);
    expect(xml).toContain('<transformedCenter type="pointf" x="430" y="287.5"/>');
    const back = readTransformConfig(xml, 800, 600)!;
    for (const k of ["dx", "dy", "sx", "sy", "angle"] as const) expect(back[k]).toBeCloseTo(t[k], 6);
    // (the same transform about another original centre: a point maps where canvast's does)
    const map = (m: typeof t, x: number, y: number): [number, number] => {
      const a = (m.angle * Math.PI) / 180, qx = (x - 400) * m.sx, qy = (y - 300) * m.sy;
      return [400 + m.dx + qx * Math.cos(a) - qy * Math.sin(a), 300 + m.dy + qx * Math.sin(a) + qy * Math.cos(a)];
    };
    const [tx, ty] = map(t, 100, 50), other = xml.replace('x="430" y="287.5"', `x="${tx}" y="${ty}"`).replace('<originalCenter type="pointf" x="400" y="300"/>', '<originalCenter type="pointf" x="100" y="50"/>');
    const moved = readTransformConfig(other, 800, 600)!;
    for (const [x, y] of [[0, 0], [700, 500]]) {
      const [a, b] = map(t, x!, y!), [c, d] = map(moved, x!, y!);
      expect(c).toBeCloseTo(a, 6);
      expect(d).toBeCloseTo(b, 6);
    }
  });
  it("a tilted, sheared mask about another centre comes back whole and maps points as the original's free transform does", async () => {
    const { transformConfig, readTransformConfig } = await import("../../src/painting/kra");
    const { moveMatrix, applyP } = await import("../../src/painting/transform");
    const t = { dx: 20, dy: 10, sx: 1.2, sy: 0.8, angle: 15, shx: 0.3, shy: -0.1, ax: 0.4, ay: -0.25, cam: 900, oc: [250, 200] as const };
    const back = readTransformConfig(transformConfig(t, 800, 600), 800, 600)!;
    expect(back).toMatchObject({ shx: 0.3, shy: -0.1, cam: 900, oc: [250, 200] });
    expect(back.ax).toBeCloseTo(0.4, 9);
    // (the original's steps: from its centre, scale, shear x by y then y by x, turn about Z, Y, X in space, seen from the camera, to its centre after)
    const original = (x: number, y: number): [number, number] => {
      let u = (x - 250) * 1.2, v = (y - 200) * 0.8;
      u += 0.3 * v;
      v += -0.1 * u;
      const az = (15 * Math.PI) / 180, [x1, y1] = [u * Math.cos(az) - v * Math.sin(az), u * Math.sin(az) + v * Math.cos(az)];
      const [x2, z2] = [x1 * Math.cos(-0.25), -x1 * Math.sin(-0.25)];
      const [y3, z3] = [y1 * Math.cos(0.4) - z2 * Math.sin(0.4), y1 * Math.sin(0.4) + z2 * Math.cos(0.4)], k = 1 - z3 / 900;
      return [x2 / k + 420, y3 / k + 310];
    };
    for (const [x, y] of [[0, 0], [700, 50], [300, 550]]) {
      const got = applyP(moveMatrix(back, 800, 600), [x!, y!])!, want = original(x!, y!);
      expect(got[0]).toBeCloseTo(want[0], 6);
      expect(got[1]).toBeCloseTo(want[1], 6);
    }
    // (a four-point perspective comes back as its matrix; a warp is not canvast's: not read)
    const persp = [1, 0.1, 5, 0, 1, 0, 0.0004, 0, 1];
    expect(readTransformConfig(transformConfig({ ...t, persp }, 800, 600), 800, 600)!.persp).toEqual(persp);
    expect(readTransformConfig('<transform_params><data mode="1"><warp_transform/></data></transform_params>', 800, 600)).toBeNull();
  });
});

describe("the layered picture file (.psd): its packing", () => {
  it("PackBits packs runs and literal stretches, longer than 128 too, and unpacks to the same row", async () => {
    const { packBits, unpackBits } = await import("../../src/painting/psd");
    const row = Uint8Array.from({ length: 700 }, (_, i) => (i < 300 ? 5 : i < 450 ? (i * 37) & 255 : i % 2 ? 9 : 9));
    const packed = packBits(row);
    expect(packed.length).toBeLessThan(row.length / 2);
    expect([...unpackBits(packed, row.length)]).toEqual([...row]);
    // (the file's own example: FE AA 02 80 00 2A is AA AA AA 80 00 2A)
    expect([...unpackBits(Uint8Array.from([0xfe, 0xaa, 0x02, 0x80, 0x00, 0x2a]), 6)]).toEqual([0xaa, 0xaa, 0xaa, 0x80, 0x00, 0x2a]);
  });
});

describe("a database file read without writing (inside a .clip)", () => {
  it("reads every row of a table: row ids, numbers (negative, big, real), text, long blobs over several pages, nulls", async () => {
    const { DatabaseSync } = await import("node:sqlite");
    const { mkdtempSync, readFileSync } = await import("node:fs");
    const { join } = await import("node:path");
    const { tmpdir } = await import("node:os");
    const { Sqlite } = await import("../../src/painting/sqlite-read");
    const file = join(mkdtempSync(join(tmpdir(), "sq-")), "t.db"), db = new DatabaseSync(file);
    db.exec("PRAGMA page_size = 1024; CREATE TABLE Layer (MainId INTEGER PRIMARY KEY, LayerName TEXT, LayerOpacity INTEGER, Data BLOB, Ratio REAL, Gone)");
    const add = db.prepare("INSERT INTO Layer VALUES (?, ?, ?, ?, ?, NULL)");
    const blob = (i: number): Uint8Array => Uint8Array.from({ length: i % 7 === 0 ? 5000 : 10 }, (_, k) => (k * 31 + i) & 255);
    for (let i = 1; i <= 400; i++) add.run(i * 3, `Слой ${i}`, i % 2 ? -i * 1000003 : 2 ** 40 + i, blob(i), i / 8);
    db.close();
    const rows = new Sqlite(new Uint8Array(readFileSync(file))).rows("layer");
    expect(rows.length).toBe(400);
    for (const i of [1, 7, 200, 399, 400]) {
      const r = rows[i - 1]!;
      expect([r["MainId"], r["LayerName"], r["LayerOpacity"], r["Ratio"], r["Gone"]]).toEqual([i * 3, `Слой ${i}`, i % 2 ? -i * 1000003 : 2 ** 40 + i, i / 8, null]);
      expect([...(r["Data"] as Uint8Array)]).toEqual([...blob(i)]);
    }
  });
});

describe("the original's own file: a vector layer as its shape layer", () => {
  it("keeps the shapes, in points over the whole image (300 dpi: 600 px = 144 pt)", async () => {
    const { shapeLayerSvg } = await import("../../src/painting/kra");
    const out = shapeLayerSvg('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 300" width="600" height="300">\n<path d="M0 0H10"/></svg>', 600, 300, 300)!;
    expect(out).toContain('width="144pt" height="72pt" viewBox="0 0 600 300">\n<path d="M0 0H10"/></svg>');
    // (no group round the shapes: the original would keep one, and each shape would be in it)
    expect(out).not.toContain("<g");
    expect(out).not.toContain("xlink");
    expect(shapeLayerSvg("not svg", 10, 10, 72)).toBeNull();
  });
  it("in the painting's pixels whatever its own viewBox (the canvas writes 0 0 1000 1000 over a 256 px painting)", async () => {
    const { shapeLayerSvg } = await import("../../src/painting/kra");
    /** Where a point of its own units lands, in points, as the original reads the outer viewBox over the width and height. */
    const at = (svg: string, u: number, v: number): [number, number] => {
      const o = /<svg\b[^>]*>/.exec(svg)![0], n = (a: string) => +/([\d.]+)pt/.exec(new RegExp(`${a}="([^"]*)"`).exec(o)![1]!)![1]!;
      const [x, y, w, h] = /viewBox="([^"]*)"/.exec(o)![1]!.split(" ").map(Number);
      return [((u - x!) * n("width")) / w!, ((v - y!) * n("height")) / h!];
    };
    // (a rectangle at 30,200 px, as the canvas writes it: 117.1875 = 30 × 1000/256; at 72 dpi a pixel is a point)
    const out = shapeLayerSvg('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1000 1000" width="256" height="256"><path d="M117.1875 781.25H351.5625"/></svg>', 256, 256, 72)!;
    expect(at(out, 117.1875, 781.25).map((x) => +x.toFixed(6))).toEqual([30, 200]);
    expect(at(out, 351.5625, 781.25)[0]).toBeCloseTo(90, 6);
    // (a moved viewBox, at 300 dpi: 10 px from its corner is 2.4 pt)
    const moved = shapeLayerSvg('<svg viewBox="-10 -20 200 100" width="100px" height="50px"><path d="M10 20H30"/></svg>', 100, 50, 300)!;
    expect(at(moved, 10, -20).map((x) => +x.toFixed(6))).toEqual([2.4, 0]);
  });
});

describe("the original's own file: a fill layer's colour", () => {
  it("is read with either quote (a fill layer made by a script keeps single ones)", async () => {
    const { hexOfKoColor } = await import("../../src/painting/kra");
    expect(hexOfKoColor(`<!DOCTYPE color><color><RGB r='0.2' g='0.5' b='0.8' space='sRGB-elle-V2-srgbtrc.icc'/></color>`)).toBe("#3380cc");
    expect(hexOfKoColor('<!DOCTYPE color>\n<color channeldepth="U8"><RGB space="sRGB-elle-V2-srgbtrc.icc" r="1" g="0" b="0.5"/></color>')).toBe("#ff0080");
    expect(hexOfKoColor(`<color><Gray g='0.5'/></color>`)).toBe("#808080");
    expect(hexOfKoColor("<color><CMYK c='1'/></color>")).toBeNull();
  });
});

describe("the original's own file: CMYK and Lab colours", () => {
  it("read as RGB: Lab exactly (D50), CMYK plainly", async () => {
    const { pixelReader } = await import("../../src/painting/kra-tiles");
    const out = new Uint8ClampedArray(4), lab = pixelReader("LABAF32")!;
    for (const [l, a, b, rgb] of [[54.29, 80.8, 69.89, [255, 0, 0]], [29.57, 68.3, -112.03, [0, 0, 255]], [100, 0, 0, [255, 255, 255]]] as const) {
      const d = new Uint8Array(16), v = new DataView(d.buffer);
      [l, a, b, 1].forEach((x, k) => v.setFloat32(k * 4, x, true));
      lab.read(d, 0, out, 0);
      expect([...out]).toEqual([...rgb, 255]);
    }
    pixelReader("CMYK")!.read(new Uint8Array([255, 0, 0, 0, 128]), 0, out, 0);
    expect([...out]).toEqual([0, 255, 255, 128]);
  });
});

describe("the original's own file: colour profiles", () => {
  it("canvast's sRGB profile is an ICC profile named as the original names it; other bytes are not a profile", async () => {
    const { SRGB_PROFILE_NAME, profileName, sameProfile, srgbProfile } = await import("../../src/painting/kra-profile");
    const icc = srgbProfile();
    expect(icc.length).toBe(9080);
    expect(String.fromCharCode(...icc.subarray(36, 40))).toBe("acsp");
    expect(profileName(icc)).toBe(SRGB_PROFILE_NAME);
    expect(sameProfile(icc, srgbProfile())).toBe(true);
    expect(profileName(new Uint8Array(200))).toBeNull();
    const other = icc.slice();
    other[5000] = other[5000]! ^ 1;
    expect(sameProfile(icc, other)).toBe(false);
  });
});

describe("the original's own file: 16-bit and float tone", () => {
  it("a linear profile's 16-bit RGB and grey go on sRGB's curve; float of a curved profile is taken as it is", async () => {
    const { pixelReader: px, profileTone } = await import("../../src/painting/kra-tiles");
    expect(profileTone("sRGB-elle-V2-g10.icc")).toBe("linear");
    expect(profileTone("Gray-D50-elle-V2-g10.icc")).toBe("linear");
    expect(profileTone("sRGB-elle-V2-srgbtrc.icc")).toBe("curve");
    expect(profileTone("Chemical proof")).toBeNull();
    const out = new Uint8ClampedArray(4), u16 = new Uint8Array(8), dv = new DataView(u16.buffer);
    [0x3333, 0x3333, 0x3333, 0xffff].forEach((v, k) => dv.setUint16(k * 2, v, true));
    px("RGBA16", "linear")!.read(u16, 0, out, 0);
    expect([...out]).toEqual([124, 124, 124, 255]);
    px("RGBA16", "curve")!.read(u16, 0, out, 0);
    expect([...out]).toEqual([51, 51, 51, 255]);
    const f = new Uint8Array(16), fv = new DataView(f.buffer);
    [0.2, 0.2, 0.2, 1].forEach((v, k) => fv.setFloat32(k * 4, v, true));
    px("RGBAF32", "curve")!.read(f, 0, out, 0);
    expect([...out]).toEqual([51, 51, 51, 255]);
    px("RGBAF32")!.read(f, 0, out, 0);
    expect([...out]).toEqual([124, 124, 124, 255]);
  });
});
