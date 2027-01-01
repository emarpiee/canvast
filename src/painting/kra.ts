import { TILE as SQ, tileKey, tileOf } from "./tiles";
import { Painting, ctxOf, makeCanvas, squaresOf, squaresOfImage, knownLayerBlend, newDocInfo, type Canvas, type DocInfo, type LayerMeta } from "./engine";
import { compositeId, layerBlendId } from "./composite-ops";
import { cleanColorize, colorizeSig, keyIndex } from "./colorize";
import { extraOf, layerFile, parseXml, readExtra } from "./ora";
import { ASSISTANTS_PART, GRID_PART, INFO_PART, OPEN_CANCELLED, PROFILE_PART, extraParts, readExtraParts, withVectors, type OpenSteps, type Part } from "./file";
import { TILE, pixelReader as spaceReader, profileTone, readTiles, writeTiles, writeTilesSoon, type Tile } from "./kra-tiles";
import { GENERATOR_DEFS, cleanValues, filterDef, filterIdOf } from "./filters";
import { paramsXml } from "./preset";
import { paramsOf } from "./brush-file";
import type { FilterSettings } from "./engine";
import { readAsl, writeAsl, type NamedStyle } from "./asl";
import { GRID_DEFAULTS, GUIDES_DEFAULTS, type GridConfig, type GuidesConfig } from "./guides";
import { assistantsKra, assistColourOf, readAssistantsKra } from "./assistant-file";
import { readAssistants } from "./assistants";
import { defaultStyle } from "./layer-style";
import { SRGB_PROFILE_NAME, profileName, sameProfile, srgbProfile } from "./kra-profile";

/**
 * The original's own file (.kra): a ZIP with `mimetype` first, `maindoc.xml` (the image and its layers, the top one first), each layer's
 * pixels in tiles under `<image>/layers/`, `documentinfo.xml`, the merged picture and a preview. Paint layers, groups, transparency and
 * selection masks and every layer property it shares with canvast are its own; what it has no words for is kept as canvast's attributes
 * (`canvast-node`, as in OpenRaster) and its parts under `canvast/`, which it skips, so a file written here opens here exactly as it was.
 */
export const KRA_MIME = "application/x-krita";
const IMAGE_NAME = "canvast";

const esc = (s: string): string => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const png = (c: Canvas): Promise<Blob> => new Promise((ok, bad) => c.toBlob((b) => (b ? ok(b) : bad(new Error("The picture could not be made."))), "image/png"));
const bytesOf = async (b: Blob | null): Promise<Uint8Array | null> => (b ? new Uint8Array(await b.arrayBuffer()) : null);

/** Its channel flags as the original writes them: one character a channel, in its pixel order (blue, green, red, alpha), 0 for off. */
const flags = (rgba: readonly boolean[]): string => [rgba[2], rgba[1], rgba[0], rgba[3]].map((on) => (on === false ? "0" : "1")).join("");
/** Its channel flags read back as red, green, blue, alpha: in RGB (blue first); in another space (CMYK, grey, Lab) only its alpha, the last. */
const readFlags = (s: string | undefined, space = "RGBA"): boolean[] => {
  if (s && !/^RGBA/.test(space)) return [true, true, true, s[s.length - 1] !== "0"];
  const f = (s ?? "").padEnd(4, "1");
  return [f[2] !== "0", f[1] !== "0", f[0] !== "0", f[3] !== "0"];
};

/** A colour as the original keeps one in settings (its colour XML, channels 0 to 1). */
const koColor = (hex: string): string => {
  const [r, g, b] = [1, 3, 5].map((i) => +(parseInt(hex.slice(i, i + 2), 16) / 255).toFixed(6));
  return `<!DOCTYPE color>\n<color channeldepth="U8"><RGB space="sRGB-elle-V2-srgbtrc.icc" r="${r}" g="${g}" b="${b}"/></color>`;
};
/** Its colour XML read back as #rrggbb (RGB or grey; null: neither). */
/** The colour of the original's colour XML (RGB or grey, either quote), as "#rrggbb"; null when it is neither. */
export const hexOfKoColor = (xml: string): string | null => {
  const ch = (k: string, tag: string): number | null => {
    // (either quote: the original's own colour XML uses double ones, a script's string often single)
    const m = new RegExp(`<${tag}\\b[^>]*\\b${k}\\s*=\\s*(["'])([^"']*)\\1`).exec(xml);
    return m && m[2]!.trim() !== "" && Number.isFinite(Number(m[2])) ? Math.round(255 * Math.max(0, Math.min(1, Number(m[2])))) : null;
  };
  const r = ch("r", "RGB"), g = ch("g", "RGB"), b = ch("b", "RGB"), grey = ch("g", "Gray");
  const hex = (v: number): string => v.toString(16).padStart(2, "0");
  return r !== null && g !== null && b !== null ? `#${hex(r)}${hex(g)}${hex(b)}` : grey !== null ? `#${hex(grey).repeat(3)}` : null;
};
const colourKeys = (id: string): Set<string> => new Set((filterDef(id)?.rows ?? []).filter((r) => r.t === "colour").map((r) => r.k));
/** A filter's or generator's settings as the original's filter config (its colours as its colour XML). */
const filterConfig = (f: FilterSettings): string => {
  if (f.raw && !filterDef(f.id)) return f.raw.xml;
  const colours = colourKeys(f.id);
  return paramsXml(Object.fromEntries(Object.entries(f.values).map(([k, v]) => [k, colours.has(k) && typeof v === "string" ? koColor(v) : v])));
};
/** Its filter config read as canvast's settings of filter `id` (what it lacks at its default). */
const readConfig = (id: string, xml: string | null, version = "1"): FilterSettings => {
  // (a filter canvast has not: kept as the original wrote it, to be written back)
  if (!filterDef(id)) return { id, values: {}, raw: { xml: (xml ?? "").slice(0, 200000), version: version.slice(0, 8) } };
  const colours = colourKeys(id), raw: Record<string, string> = {};
  for (const [k, v] of xml ? paramsOf(xml) : []) raw[k] = colours.has(k) ? hexOfKoColor(v) ?? v : v;
  return { id, values: cleanValues(id, raw) };
};
/** A layer's id as the original's uuid (the same id gives the same uuid, so a clone layer finds its source). */
const uuidOf = (id: string): string => {
  let h = "";
  for (let k = 0; h.length < 32; k++) {
    let x = 2166136261 ^ k;
    for (let i = 0; i < id.length; i++) x = Math.imul(x ^ id.charCodeAt(i), 16777619);
    h += (x >>> 0).toString(16).padStart(8, "0");
  }
  return `{${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20, 32)}}`;
};

const GRID_TYPES = ["rectangle", "isoLegacy", "iso"] as const;
/** The grid and guides as the original's maindoc.xml keeps them (its typed values; guides in points, 1/72 inch). */
export function gridXml(g: GridConfig, gd: GuidesConfig, res: number): string {
  const v = (k: string, x: number | boolean): string => `   <${k} type="value" value="${typeof x === "boolean" ? (x ? 1 : 0) : x}"/>\n`;
  const pt = (k: string, [x, y]: readonly number[]): string => `   <${k} type="point" x="${x}" y="${y}"/>\n`;
  const arr = (k: string, xs: readonly number[]): string => `   <${k} type="array">\n${xs.map((x, i) => `    <item_${i} type="value" value="${+((x * 72) / res).toFixed(4)}"/>\n`).join("")}   </${k}>\n`;
  return `  <grid>\n${v("showGrid", g.show)}${v("snapToGrid", g.snap)}${v("offsetActive", g.offsetActive)}${pt("offset", g.offset)}${pt("spacing", g.spacing)}${v("xSpacingActive", g.xActive)}${v("ySpacingActive", g.yActive)}${v("offsetAspectLocked", g.offsetLocked)}${v("spacingAspectLocked", g.spacingLocked)}${v("subdivision", g.subdivision)}${v("angleLeft", g.angleLeft)}${v("angleRight", g.angleRight)}${v("angleLeftActive", g.angleLeftActive)}${v("angleRightActive", g.angleRightActive)}${v("angleAspectLocked", g.angleLocked)}${v("cellSpacing", g.cellSpacing)}${v("cellSize", g.cellSize)}${v("gridType", Math.max(0, GRID_TYPES.indexOf(g.type)))}  </grid>\n  <guides>\n${v("showGuides", gd.show)}${v("snapToGuides", gd.snap)}${v("lockGuides", gd.lock)}${arr("horizontalGuides", gd.h)}${arr("verticalGuides", gd.v)}  </guides>\n`;
}
/** Its grid and guides read back from maindoc.xml (what it lacks at canvast's defaults). */
export function readGridXml(image: Tag, res: number): { grid: GridConfig; guides: GuidesConfig } | null {
  const g = image.children.find((c) => c.name === "grid"), gd = image.children.find((c) => c.name === "guides");
  if (!g && !gd) return null;
  const el = (t: Tag | undefined, k: string): Tag | undefined => t?.children.find((c) => c.name === k);
  const num = (t: Tag | undefined, k: string, d: number): number => {
    const x = Number(el(t, k)?.attrs["value"]);
    return Number.isFinite(x) ? x : d;
  };
  const bool = (t: Tag | undefined, k: string, d: boolean): boolean => (el(t, k) ? el(t, k)!.attrs["value"] !== "0" : d);
  const pt = (k: string, d: [number, number]): [number, number] => {
    const e = el(g, k), x = Number(e?.attrs["x"]), y = Number(e?.attrs["y"]);
    return Number.isFinite(x) && Number.isFinite(y) ? [x, y] : d;
  };
  const list = (k: string): number[] => (el(gd, k)?.children ?? []).map((c) => (Number(c.attrs["value"]) * res) / 72).filter(Number.isFinite);
  const D = GRID_DEFAULTS;
  return {
    grid: { show: bool(g, "showGrid", D.show), snap: bool(g, "snapToGrid", D.snap), type: GRID_TYPES[num(g, "gridType", 0)] ?? "rectangle", spacing: pt("spacing", D.spacing), xActive: bool(g, "xSpacingActive", D.xActive), yActive: bool(g, "ySpacingActive", D.yActive), spacingLocked: bool(g, "spacingAspectLocked", D.spacingLocked), offsetActive: bool(g, "offsetActive", D.offsetActive), offset: pt("offset", D.offset), offsetLocked: bool(g, "offsetAspectLocked", D.offsetLocked), subdivision: num(g, "subdivision", D.subdivision), angleLeft: num(g, "angleLeft", D.angleLeft), angleRight: num(g, "angleRight", D.angleRight), angleLeftActive: bool(g, "angleLeftActive", D.angleLeftActive), angleRightActive: bool(g, "angleRightActive", D.angleRightActive), angleLocked: bool(g, "angleAspectLocked", D.angleLocked), cellSpacing: num(g, "cellSpacing", D.cellSpacing), cellSize: num(g, "cellSize", D.cellSize) },
    guides: { ...GUIDES_DEFAULTS, show: bool(gd, "showGuides", false), snap: bool(gd, "snapToGuides", false), lock: bool(gd, "lockGuides", false), h: list("horizontalGuides"), v: list("verticalGuides") },
  };
}

/**
 * A canvas's pixels as tiles of the original (empty tiles left out); `byte` turns RGBA into the tile's bytes. Its pixels are read at once
 * (the tiles are of the canvas as it is now), the tiles made as they are taken, so a writer that takes them a few at a time (`writeTilesSoon`)
 * gives the app a moment between them: a big layer's tiles made at once stopped the app for over a second at every autosave.
 */
function tilesOf(c: Canvas, pixelSize: number, byte: (px: Uint8ClampedArray, i: number, out: Uint8Array, o: number) => void, empty: (px: Uint8ClampedArray, i: number) => boolean): Iterable<Tile> {
  const d = ctxOf(c).getImageData(0, 0, c.width, c.height).data, W = c.width, H = c.height;
  return (function* (): Generator<Tile> {
    for (let ty = 0; ty < H; ty += TILE)
      for (let tx = 0; tx < W; tx += TILE) {
        const data = new Uint8Array(TILE * TILE * pixelSize);
        let any = false;
        for (let y = 0; y < TILE && ty + y < H; y++)
          for (let x = 0; x < TILE && tx + x < W; x++) {
            const i = ((ty + y) * W + tx + x) * 4;
            if (!empty(d, i)) any = true;
            byte(d, i, data, (y * TILE + x) * pixelSize);
          }
        if (any) yield { x: tx, y: ty, data };
      }
  })();
}
/** A pixel's bytes in a tile of the original, and whether it counts as nothing there: for a paint layer (BGRA) and for a mask (one byte,
 *  its brightness times its alpha, as canvast reads a mask). */
type TileBytes = { size: number; byte: (px: Uint8ClampedArray, i: number, out: Uint8Array, o: number) => void; empty: (px: Uint8ClampedArray, i: number) => boolean };
const RGBA: TileBytes = { size: 4, byte: (d, i, o, k) => ((o[k] = d[i + 2]!), (o[k + 1] = d[i + 1]!), (o[k + 2] = d[i]!), (o[k + 3] = d[i + 3]!)), empty: (d, i) => d[i + 3] === 0 };
const MASK: TileBytes = { size: 1, byte: (d, i, o, k) => (o[k] = Math.round((d[i]! * 0.299 + d[i + 1]! * 0.587 + d[i + 2]! * 0.114) * (d[i + 3]! / 255))), empty: (d, i) => d[i + 3] === 0 || d[i]! + d[i + 1]! + d[i + 2]! === 0 };
/**
 * A pixel layer's or mask's tiles of the original straight from its kept squares (each of `SQ` px, cut in the original's tiles), never its
 * whole picture made and read back, one row of squares at a time, in the file's order (top row first, each from the left): the same bytes
 * as `tilesOf` of its picture.
 */
function* squareTiles(squares: ReadonlyArray<[string, ImageData]>, t: TileBytes): Generator<Tile> {
  const rows = new Map<number, Array<[number, ImageData]>>();
  for (const [key, img] of squares) {
    const [sx, sy] = tileOf(key);
    rows.set(sy, [...(rows.get(sy) ?? []), [sx, img]]);
  }
  for (const sy of [...rows.keys()].sort((a, b) => a - b)) {
    const band: Tile[] = [];
    for (const [sx, img] of rows.get(sy)!) {
      const d = img.data, W = img.width, H = img.height;
      for (let oy = 0; oy < H; oy += TILE)
        for (let ox = 0; ox < W; ox += TILE) {
          const data = new Uint8Array(TILE * TILE * t.size);
          let any = false;
          for (let y = 0; y < TILE && oy + y < H; y++)
            for (let x = 0; x < TILE && ox + x < W; x++) {
              const i = ((oy + y) * W + ox + x) * 4;
              if (!t.empty(d, i)) any = true;
              t.byte(d, i, data, (y * TILE + x) * t.size);
            }
          if (any) band.push({ x: sx * SQ + ox, y: sy * SQ + oy, data });
        }
    }
    yield* band.sort((a, b) => a.y - b.y || a.x - b.x);
  }
}
const rgbaTiles = (c: Canvas): Iterable<Tile> => tilesOf(c, RGBA.size, RGBA.byte, RGBA.empty);
const maskTiles = (c: Canvas): Iterable<Tile> => tilesOf(c, MASK.size, MASK.byte, MASK.empty);
/** A mask's (or a layer's own selection's) tiles: from its squares when they are what it shows, else from its picture. */
const maskTilesOf = (p: Painting, id: string): Iterable<Tile> => {
  const sq = p.squares(id);
  return sq ? squareTiles(sq, MASK) : maskTiles(p.pictureOf(id)!);
};

/** An SVG drawn over a w × h canvas (as an image: it loads nothing from elsewhere); null when it cannot be read. */
async function svgPicture(svg: string, w: number, h: number): Promise<Canvas | null> {
  const url = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" }));
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const c = makeCanvas(w, h);
    ctxOf(c).drawImage(img, 0, 0, w, h);
    return c;
  } catch {
    return null;
  } finally {
    URL.revokeObjectURL(url);
  }
}

type Move = NonNullable<LayerMeta["transform"]>;
/**
 * A transform mask's settings as the original's free transform: canvast's move, scale and turn about the painting's centre are its
 * original centre there, its transformed centre moved, its scale and its turn about the screen's axis (radians).
 */
export function transformConfig(t: Move, w: number, h: number): string {
  const v = (k: string, x: number | string): string => `   <${k} type="value" value="${x}"/>\n`, pt = (k: string, x: number, y: number): string => `   <${k} type="pointf" x="${x}" y="${y}"/>\n`;
  const turn = ((((t.angle % 360) + 360) % 360) * Math.PI) / 180, oc = t.oc ?? [w / 2, h / 2];
  // (its four-point perspective, in the original's order: x' = m11 x + m21 y + m31, y' = m12 x + m22 y + m32, w = m13 x + m23 y + m33)
  const q = t.persp && t.persp.length === 9 ? t.persp : [1, 0, 0, 0, 1, 0, 0, 0, 1];
  const persp = `m11="${q[0]}" m12="${q[3]}" m13="${q[6]}" m21="${q[1]}" m22="${q[4]}" m23="${q[7]}" m31="${q[2]}" m32="${q[5]}" m33="${q[8]}"`;
  return `<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE transform_params>\n<transform_params>\n <main id="tooltransformparams"/>\n <data mode="${t.persp && t.persp.length === 9 ? 4 : 0}">\n  <free_transform>\n${pt("transformedCenter", w / 2 + t.dx, h / 2 + t.dy)}${pt("originalCenter", oc[0], oc[1])}${pt("rotationCenterOffset", 0, 0)}${v("transformAroundRotationCenter", 0)}${v("aX", t.ax ?? 0)}${v("aY", t.ay ?? 0)}${v("aZ", turn)}   <cameraPos type="vector3d" x="0" y="0" z="${t.cam ?? 1024}"/>\n${v("scaleX", t.sx)}${v("scaleY", t.sy)}${v("shearX", t.shx ?? 0)}${v("shearY", t.shy ?? 0)}${v("boundsRotation", t.br ?? 0)}${v("keepAspectRatio", 0)}   <flattenedPerspectiveTransform type="transform" ${persp}/>\n${v("filterId", "Bicubic")}  </free_transform>\n </data>\n</transform_params>\n`;
}
/**
 * The original's transform mask read back: its free transform (or four-point perspective) whole, as canvast's mask keeps it; one with
 * no shear, tilt, box turn or perspective as a move, scale and turn about the painting's centre. Null for a warp, cage, liquify or mesh.
 */
export function readTransformConfig(xml: string | null, w: number, h: number): Move | null {
  const data = (xml ? parseXml(xml) : null)?.children.find((c) => c.name === "data"), mode = data?.attrs["mode"];
  const f = mode === "0" || mode === "4" ? data!.children.find((c) => c.name === "free_transform") : undefined;
  if (!f) return null;
  const el = (k: string): Tag | undefined => f.children.find((c) => c.name === k);
  const at = (k: string, a = "value"): number => Number(el(k)?.attrs[a] ?? NaN);
  const angle = (a: number): number => (Number.isFinite(a) ? Math.atan2(Math.sin(a), Math.cos(a)) : 0);
  const sx = at("scaleX"), sy = at("scaleY"), turn = at("aZ") || 0, tx = at("transformedCenter", "x"), ty = at("transformedCenter", "y"), ox = at("originalCenter", "x"), oy = at("originalCenter", "y");
  if (![sx, sy, tx, ty, ox, oy].every(Number.isFinite) || !sx || !sy) return null;
  const deg = (a: number): number => Math.round(((((a * 180) / Math.PI + 180) % 360 + 360) % 360 - 180) * 1e6) / 1e6;
  const shx = at("shearX") || 0, shy = at("shearY") || 0, ax = angle(at("aX")), ay = angle(at("aY")), br = at("boundsRotation") || 0, cam = at("cameraPos", "z");
  const pm = el("flattenedPerspectiveTransform")?.attrs ?? {}, m = (k: string, d: number): number => (Number.isFinite(Number(pm[k])) && pm[k] !== undefined ? Number(pm[k]) : d);
  const persp = mode === "4" ? [m("m11", 1), m("m21", 0), m("m31", 0), m("m12", 0), m("m22", 1), m("m32", 0), m("m13", 0), m("m23", 0), m("m33", 1)] : null;
  if (Math.abs(shx) > 1e-9 || Math.abs(shy) > 1e-9 || Math.abs(ax) > 1e-9 || Math.abs(ay) > 1e-9 || Math.abs(br) > 1e-9 || persp) {
    // (the whole free transform: its centres where they are)
    return {
      dx: tx - w / 2, dy: ty - h / 2, sx, sy, angle: deg(turn), ...(shx ? { shx } : {}), ...(shy ? { shy } : {}), ...(ax ? { ax } : {}), ...(ay ? { ay } : {}),
      ...(Number.isFinite(cam) && cam > 0 && cam !== 1024 ? { cam } : {}), ...(br ? { br } : {}), ...(ox !== w / 2 || oy !== h / 2 ? { oc: [ox, oy] as const } : {}), ...(persp ? { persp } : {}),
    };
  }
  // (p' = T + R·S·(p − O), as canvast's C + d + R·S·(p − C): d = T − C − R·S·(O − C))
  const qx = (ox - w / 2) * sx, qy = (oy - h / 2) * sy, c = Math.cos(turn), s = Math.sin(turn);
  return { dx: tx - w / 2 - (qx * c - qy * s), dy: ty - h / 2 - (qx * s + qy * c), sx, sy, angle: deg(turn) };
}

/**
 * A colorize mask as the original keeps it: its folder holds its key strokes listed in content.xml (each one's colour as its bytes, blue
 * first), a one-byte picture of each key stroke and its colouring; its options are its element's attributes, which this gives.
 */
function colorizeMask(m: LayerMeta, keys: Canvas, coloring: Canvas | null, device: (file: string, bytes: Uint8Array, defaultPixel: Uint8Array) => void, text: (file: string, xml: string) => void): string {
  const cz = m.colorize!, which = keyIndex(ctxOf(keys).getImageData(0, 0, keys.width, keys.height).data, cz.strokes.map((s) => s.colour));
  const items = cz.strokes.map((s, k) => {
    device(`keystroke_${k}`, writeTiles(1, [...tilesOf(keys, 1, (d, i, o, j) => (o[j] = which[i / 4] === k ? d[i + 3]! : 0), (d, i) => which[i / 4] !== k || !d[i + 3])]), new Uint8Array([0]));
    const bgra = btoa(String.fromCharCode(parseInt(s.colour.slice(5, 7), 16), parseInt(s.colour.slice(3, 5), 16), parseInt(s.colour.slice(1, 3), 16), 255));
    return `  <item_${k} type="keystroke" filename="keystroke_${k}" is-transparent="${s.transparent ? 1 : 0}" ColorData="${bgra}"/>\n`;
  });
  device("colorize-coloring", writeTiles(4, coloring ? [...rgbaTiles(coloring)] : []), new Uint8Array(4));
  text("content.xml", `<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE doc>\n<colorize>\n <keystrokes type="array">\n${items.join("")} </keystrokes>\n</colorize>\n`);
  return `colorspacename="RGBA" compositeop="${cz.op}" edit-keystrokes="${cz.edit ? 1 : 0}" show-coloring="${cz.showColoring ? 1 : 0}" use-edge-detection="${cz.edgeDetection ? 1 : 0}" edge-detection-size="${cz.edgeSize}" fuzzy-radius="${cz.fuzzyRadius}" cleanup="${Math.round(cz.cleanUp * 100)}" limit-to-device="${cz.limit ? 1 : 0}"`;
}

/** The parts of a .kra file of the painting, `mimetype` first; `extras` (canvast's own, as its timelapse) at the end. */
/** What only the host knows when writing: a vector layer's items as SVG in the painting's pixels, a library file's path from the painting's folder (none: as its picture). */
export interface KraWrite {
  svg?: (items: string, width: number, height: number) => string | null;
  source?: (file: string) => string | null;
}
export const kraParts = (p: Painting, extras: readonly Part[] = [], host: KraWrite = {}): Promise<Part[]> => withVectors(p, async () => [...(await partsOf(p, host)), ...extras]);
/** A vector layer's SVG as the original's shape layer keeps it: over the whole image, its width and height in points. */
export function shapeLayerSvg(svg: string, w: number, h: number, res: number): string | null {
  const open = /<svg\b[^>]*>/.exec(svg), end = svg.lastIndexOf("</svg>");
  if (!open || end < 0) return null;
  const k = 72 / (res > 0 ? res : 72), pw = +(w * k).toFixed(3), ph = +(h * k).toFixed(3), xlink = /xlink:/.test(svg) ? ' xmlns:xlink="http://www.w3.org/1999/xlink"' : "";
  // (its own units, those of its viewBox, over the painting in points: the original takes the outer viewBox onto each shape, with no group
  // round them; its viewBox over its width and height, the painting's when it gives none)
  const attr = (n: string): string | undefined => new RegExp(`\\s${n}\\s*=\\s*"([^"]*)"`).exec(open[0])?.[1];
  const vb = (attr("viewBox") ?? "").trim().split(/[\s,]+/).map(Number), size = (v: string | undefined, d: number): number => (v && /^[\d.]+(px)?$/.test(v.trim()) && +v.replace("px", "") > 0 ? +v.replace("px", "") : d);
  const [vx, vy, vw, vh] = vb.length === 4 && vb.every(Number.isFinite) && vb[2]! > 0 && vb[3]! > 0 ? vb : [0, 0, 0, 0];
  const sx = vw ? size(attr("width"), w) / vw : 1, sy = vh ? size(attr("height"), h) / vh : 1;
  const f = (x: number): number => +x.toFixed(6);
  return `<?xml version="1.0" standalone="no"?>\n<svg xmlns="http://www.w3.org/2000/svg"${xlink} width="${pw}pt" height="${ph}pt" viewBox="${f(vx!)} ${f(vy!)} ${f(w / sx)} ${f(h / sy)}">${svg.slice(open.index + open[0].length, end)}</svg>\n`;
}
async function partsOf(p: Painting, host: KraWrite): Promise<Part[]> {
  const parts: Part[] = [{ name: "mimetype", data: new Blob([KRA_MIME]) }], pixels: Part[] = [];
  let count = 0;
  const path = (file: string): string => `${IMAGE_NAME}/layers/${file}`;
  // (its colour profile: the image's, and the same beside every paint layer's pixels and in every colorize mask, as the original writes
  // them: it reads a paint layer's for each one and warns when it is missing)
  const icc = p.profile?.icc ?? srgbProfile(), iccName = p.profile?.name ?? SRGB_PROFILE_NAME;
  const profileOf = (name: string): void => void pixels.push({ name, data: new Blob([icc as BlobPart]) });
  const device = (file: string, bytes: Uint8Array, defaultPixel: Uint8Array): void => {
    pixels.push({ name: path(file), data: new Blob([bytes as BlobPart]) }, { name: `${path(file)}.defaultpixel`, data: new Blob([defaultPixel as BlobPart]) });
  };
  // (its layer styles, as the original keeps them: one style library in the file, each layer naming its style by its uuid)
  const styles: NamedStyle[] = [];
  const common = (n: LayerMeta, file: string, type: string): string => {
    const extra = extraOf(n);
    let styled = "";
    // (a colour overlay mask, which the original has not, is its Color Overlay effect: the layer's paint in one colour; canvast keeps the mask)
    const ov = n.kind === "mask" ? undefined : [...(n.masks ?? [])].reverse().find((m) => m.mask === "overlay" && m.visible);
    const style = ov && !(n.style?.on && n.style.colorOverlay.on)
      ? { ...(n.style?.on ? n.style : defaultStyle()), on: true, colorOverlay: { on: true, blend: "normal" as const, colour: ov.fill ?? "#ff0000", opacity: Math.round(ov.opacity * 100) } }
      : n.style;
    if (style && n.kind !== "mask") {
      const id = uuidOf(`${n.id}:style`).slice(1, -1);
      styles.push({ name: n.name, style, id });
      styled = ` layerstyle="{${id}}"`;
    }
    const at = (n.kind === "clone" || n.kind === "file") && n.cloneAt ? { x: Math.round(n.cloneAt.x), y: Math.round(n.cloneAt.y) } : { x: 0, y: 0 };
    return `name="${esc(n.name)}" nodetype="${type}" filename="${file}" visible="${n.visible ? 1 : 0}" locked="${n.locked ? 1 : 0}" x="${at.x}" y="${at.y}" uuid="${uuidOf(n.id)}"${styled} colorlabel="${n.label ?? 0}" intimeline="0"${n.id === p.active ? ' selected="true"' : ""} canvast-id="${esc(n.id)}"${extra ? ` canvast-node="${esc(JSON.stringify(extra))}"` : ""}`;
  };
  const layer = async (n: LayerMeta, pad: string): Promise<string> => {
    const file = `layer${++count}`;
    // (the kinds the original has: a filter layer is its adjustment layer, a fill layer its generator layer, a clone layer its clone layer)
    // (a vector layer: the original's shape layer, its SVG)
    const svg = n.kind === "vector" && host.svg ? shapeLayerSvg(host.svg(n.vector ?? "[]", p.width, p.height) ?? "", p.width, p.height, p.resolution) : null;
    // (a file layer: the original's file layer, its file's path from the painting, drawn at its own size from the top left)
    const source = n.kind === "file" ? ((n.file && host.source?.(n.file)) || n.fileSource || null) : null;
    const type = svg ? "shapelayer" : source ? "filelayer" : n.kind === "group" ? "grouplayer" : n.kind === "filter" && n.filter ? "adjustmentlayer" : n.kind === "fill" ? "generatorlayer" : n.kind === "clone" && n.source ? "clonelayer" : "paintlayer";
    const attrs = `${common(n, file, type)} opacity="${Math.round(n.opacity * 255)}" compositeop="${esc(compositeId(n.blend))}" collapsed="0" channelflags="${flags([...(n.channels ?? [true, true, true, true]).slice(0, 3), (n.channels?.[3] ?? true) && !n.inherit])}" colorspacename="RGBA"`;
    // (its transparency and selection masks are the original's own too: the others only canvast's)
    const own = (n.masks ?? []).filter((m) => (m.mask === "transform" && m.transform) || ((m.mask === "transparency" || m.mask === "selection" || (m.mask === "filter" && m.filter) || (m.mask === "colorize" && m.colorize)) && p.hasPicture(m.id)));
    let masks = "";
    if (own.length) {
      const rows: string[] = [];
      for (const m of [...own].reverse()) {
        const mf = `mask${++count}`;
        if (m.mask === "transform") {
          pixels.push({ name: path(`${mf}.transformconfig`), data: new Blob([transformConfig(m.transform!, p.width, p.height)], { type: "text/xml" }) });
          rows.push(`${pad}  <mask name="${esc(m.name)}" nodetype="transformmask" filename="${mf}" visible="${m.visible ? 1 : 0}" locked="${m.locked ? 1 : 0}" x="0" y="0" uuid="${uuidOf(m.id)}" colorlabel="0" intimeline="0" canvast-id="${esc(m.id)}"/>\n`);
          continue;
        }
        if (m.mask === "colorize") {
          rows.push(`${pad}  <mask name="${esc(m.name)}" nodetype="colorizemask" filename="${mf}" visible="${m.visible ? 1 : 0}" locked="${m.locked ? 1 : 0}" x="0" y="0" uuid="${uuidOf(m.id)}" colorlabel="0" intimeline="0" canvast-id="${esc(m.id)}" ${colorizeMask(m, p.pictureOf(m.id)!, p.colorizing.get(m.id)?.coloring ?? null, (f, bytes, def) => device(`${mf}.colorizemask/${f}`, bytes, def), (f, text) => pixels.push({ name: path(`${mf}.colorizemask/${f}`), data: new Blob([text], { type: "text/xml" }) }))}/>\n`);
          // (its profile where the original writes it: from inside the mask's folder, by the layer's own path)
          profileOf(path(`${mf}.colorizemask/${path(`${mf}.icc`)}`));
          continue;
        }
        device(`${mf}.pixelselection`, await writeTilesSoon(1, maskTilesOf(p, m.id)), new Uint8Array([0]));
        const mtype = m.mask === "selection" ? "selectionmask" : m.mask === "filter" ? "filtermask" : "transparencymask";
        if (m.mask === "filter") pixels.push({ name: path(`${mf}.filterconfig`), data: new Blob([filterConfig(m.filter!)]) });
        rows.push(`${pad}  <mask name="${esc(m.name)}" nodetype="${mtype}" filename="${mf}" visible="${m.visible ? 1 : 0}" locked="${m.locked ? 1 : 0}" x="0" y="0" uuid="${uuidOf(m.id)}" colorlabel="0" intimeline="0" canvast-id="${esc(m.id)}"${m.mask === "selection" ? ' active="1"' : ""}${m.mask === "filter" ? ` filtername="${esc(m.filter!.id)}" filterversion="${esc(m.filter!.raw && !filterDef(m.filter!.id) ? m.filter!.raw.version : "1")}"` : ""}/>\n`);
      }
      masks = `${pad} <masks>\n${rows.join("")}${pad} </masks>\n`;
    }
    if (n.kind === "group") {
      const kids: string[] = [];
      for (const c of [...(n.children ?? [])].reverse()) kids.push(await layer(c, `${pad}  `));
      return `${pad}<layer ${attrs} passthrough="${n.passThrough ? 1 : 0}" profile="${esc(iccName)}">\n${masks}${pad} <layers>\n${kids.join("")}${pad} </layers>\n${pad}</layer>\n`;
    }
    // (a filter or fill layer: its settings, and a selection of everything, as the original reads them)
    if (type === "adjustmentlayer" || type === "generatorlayer") {
      const f: FilterSettings = type === "adjustmentlayer" ? n.filter! : n.gen ? { id: n.gen.id, values: n.gen.values } : { id: "color", values: { color: n.fill ?? "#ffffff" } };
      const xml = type === "generatorlayer" && !n.gen ? paramsXml({ color: koColor(n.fill ?? "#ffffff") }) : filterConfig(f);
      pixels.push({ name: path(`${file}.filterconfig`), data: new Blob([xml]) });
      // (its own pixels, where it shows, when it was painted on; else everywhere)
      if (n.tiles && p.hasPicture(n.id)) device(`${file}.pixelselection`, await writeTilesSoon(1, maskTilesOf(p, n.id)), new Uint8Array([0]));
      else device(`${file}.pixelselection`, writeTiles(1, []), new Uint8Array([255]));
      const what = type === "adjustmentlayer" ? `filtername="${esc(f.id)}" filterversion="${esc(f.raw && !filterDef(f.id) ? f.raw.version : "1")}"` : `generatorname="${esc(n.gen ? n.gen.id.replace(/^gen:/, "") : "color")}" generatorversion="1"`;
      return `${pad}<layer ${attrs} ${what}${masks ? `>\n${masks}${pad}</layer>\n` : "/>\n"}`;
    }
    if (type === "clonelayer") {
      const src = p.find(n.source!)?.node;
      const what = `clonefrom="${esc(src?.name ?? "")}" clonefromuuid="${uuidOf(n.source!)}" clonetype="0"`;
      return `${pad}<layer ${attrs} ${what}${masks ? `>\n${masks}${pad}</layer>\n` : "/>\n"}`;
    }
    if (source) {
      const at = `${attrs} source="${esc(source)}" scale="false" scalingmethod="0" scalingfilter="Bicubic"`;
      return masks ? `${pad}<layer ${at}>\n${masks}${pad}</layer>\n` : `${pad}<layer ${at}/>\n`;
    }
    if (svg) {
      pixels.push({ name: `${IMAGE_NAME}/layers/${file}.shapelayer/content.svg`, data: new Blob([svg], { type: "image/svg+xml" }) });
      return masks ? `${pad}<layer ${attrs}>\n${masks}${pad}</layer>\n` : `${pad}<layer ${attrs}/>\n`;
    }
    // (another kind of layer, a file layer or a vector layer without its SVG, is written as its picture too, so the original shows it)
    // (a pixel layer from its squares; the app given a moment between layers, so writing a large file never stops it)
    // (its pixels outside the painting with them, as the original keeps a layer's)
    const sq = n.kind === "paint" ? p.squaresAndBeyond(n.id) : null;
    const c = sq ? null : n.kind === "paint" ? p.pictureOf(n.id) : p.layerPicture(n.id);
    device(file, await writeTilesSoon(4, sq ? squareTiles(sq, RGBA) : c ? rgbaTiles(c) : []), new Uint8Array(4));
    profileOf(path(`${file}.icc`));
    await new Promise((r) => setTimeout(r, 0));
    const lockAlpha = n.kind === "paint" ? ` channellockflags="${n.alphaLock ? "1110" : "1111"}" onionskin="0"` : "";
    return masks ? `${pad}<layer ${attrs}${lockAlpha}>\n${masks}${pad}</layer>\n` : `${pad}<layer ${attrs}${lockAlpha}/>\n`;
  };
  const rows: string[] = [];
  for (const n of [...p.nodes].reverse()) rows.push(await layer(n, "   "));
  const res = +p.resolution.toFixed(3);
  // (its assistants, as the original keeps them: a file each, and their list)
  const assists = assistantsKra(p.assists, p.assistShared, p.assistColour);
  for (const [file, xml] of assists?.files ?? []) parts.push({ name: `${IMAGE_NAME}/assistants/${file}`, data: new Blob([xml], { type: "text/xml" }) });
  const doc = `<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE DOC>\n<DOC syntaxVersion="2.0" editor="canvast">\n <IMAGE name="${IMAGE_NAME}" mime="application/x-kra" width="${p.width}" height="${p.height}" colorspacename="RGBA" profile="${esc(iccName)}" x-res="${res}" y-res="${res}" description=""${p.background[3] ? ` canvast-background="${p.background.join(" ")}"` : ""}>\n  <layers>\n${rows.join("")}  </layers>\n${gridXml(p.grid, p.guides, p.resolution)}${assists?.xml ?? ""}  <ProjectionBackgroundColor ColorData="${btoa(String.fromCharCode(p.background[2], p.background[1], p.background[0], p.background[3]))}"/>\n </IMAGE>\n</DOC>\n`;
  parts.push({ name: "maindoc.xml", data: new Blob([doc], { type: "text/xml" }) });
  parts.push({ name: "documentinfo.xml", data: new Blob([documentInfo(p.info)], { type: "text/xml" }) });
  parts.push({ name: `${IMAGE_NAME}/annotations/icc`, data: new Blob([icc as BlobPart]) });
  parts.push(...pixels);
  if (styles.length) parts.push({ name: `${IMAGE_NAME}/annotations/layerstyles.asl`, data: new Blob([writeAsl(styles) as BlobPart]) });
  // (canvast's own: the pictures of the masks the original does not have, as OpenRaster keeps them, and its extras)
  for (const n of p.all())
    for (const m of n.masks ?? []) {
      const mc = m.tiles ? p.pictureOf(m.id) : undefined;
      if (mc) parts.push({ name: layerFile(m.id), data: await png(mc) });
      // (the app given a moment between masks: a big painting's many masks, each its whole picture, stopped it at every autosave)
      if (mc) await new Promise((r) => setTimeout(r, 0));
      const coloring = m.colorize ? p.colorizing.get(m.id)?.coloring : null;
      if (coloring) parts.push({ name: layerFile(`${m.id}c`), data: await png(coloring) });
    }
  parts.push(...(await extraParts(p)));
  parts.push({ name: "mergedimage.png", data: await png(p.comp) });
  parts.push({ name: "preview.png", data: await png(p.picture(256)) });
  return parts;
}

/** Its document information as the original's documentinfo.xml: the same fields, by the original's names. */
const ABOUT: ReadonlyArray<[string, keyof DocInfo]> = [["title", "title"], ["description", "description"], ["subject", "subject"], ["keyword", "keywords"], ["license", "license"], ["creation-date", "created"], ["date", "modified"], ["editing-cycles", "revision"], ["editing-time", "editSecs"]];
const AUTHOR: ReadonlyArray<[string, string]> = [["creator", "nickname"], ["creator-first-name", "first"], ["creator-last-name", "last"], ["initial", "initials"], ["author-title", "title"], ["position", "position"], ["company", "company"]];
function documentInfo(i: DocInfo): string {
  const about = ABOUT.map(([tag, k]) => `  <${tag}>${esc(String(i[k] ?? ""))}</${tag}>\n`).join("");
  const author = AUTHOR.map(([tag, k]) => `  <${tag}>${esc(i.author[k] ?? "")}</${tag}>\n`).join("");
  return `<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE document-info>\n<document-info>\n <about>\n${about} </about>\n <author>\n${author} </author>\n</document-info>\n`;
}
/** documentinfo.xml read back (what it lacks left empty). */
function readDocumentInfo(xml: string): DocInfo {
  const d = newDocInfo(""), root = parseXml(xml);
  const text = (t: Tag | undefined): string => (t?.text ?? "").trim().slice(0, 2000);
  const about = root?.children.find((c) => c.name === "about"), author = root?.children.find((c) => c.name === "author");
  for (const [tag, k] of ABOUT) {
    const v = text(about?.children.find((c) => c.name === tag));
    if (k === "revision" || k === "editSecs") d[k] = Math.max(0, Math.round(Number(v) || 0));
    else (d as unknown as Record<string, string>)[k] = v;
  }
  for (const [tag, k] of AUTHOR) {
    const v = text(author?.children.find((c) => c.name === tag));
    if (v) d.author[k] = v;
  }
  return d;
}

type Tag = NonNullable<ReturnType<typeof parseXml>>;

/** A painting from a .kra file's parts (`get` reads one by name), or why it cannot be read. */
/** What only the host knows when reading: an SVG over the whole painting as a vector layer's items, the library file at a path from the file's folder. */
export interface KraRead extends OpenSteps {
  vector?: (svg: string, width: number, height: number) => string | null;
  file?: (source: string) => string | null;
}
export async function fromKra(get: (name: string) => Promise<Blob | null>, host: KraRead = {}): Promise<Painting | string> {
  const raw = await get("maindoc.xml");
  if (!raw) return "It has no maindoc.xml: it is not a file of the original's.";
  const doc = parseXml(await raw.text()), image = doc?.name === "DOC" ? doc.children.find((c) => c.name === "IMAGE") : undefined;
  if (!image) return "Its maindoc.xml could not be read.";
  const W = Math.round(Number(image.attrs["width"])), H = Math.round(Number(image.attrs["height"]));
  if (!(W > 0 && H > 0)) return "Its size could not be read.";
  if (W > 8192 || H > 8192) return `It is ${W} × ${H} px; paintings here are at most 8192 px a side.`;
  const name = image.attrs["name"] ?? "";
  const space = image.attrs["colorspacename"] ?? "RGBA";
  // (its pixels as the image's profile has them: linear light, as the original's 16-bit and float RGB are at first, put on sRGB's curve)
  const tone = profileTone(image.attrs["profile"]);
  const pixelReader = (sp: string): ReturnType<typeof spaceReader> => spaceReader(sp, tone);
  const res = Number(image.attrs["x-res"]);
  const extras = await readExtraParts(get);
  // (its document information: canvast's own where it wrote it, else the original's)
  const infoXml = (await get(INFO_PART)) ? null : await get("documentinfo.xml");
  const info = infoXml ? readDocumentInfo(await infoXml.text()) : null;
  // (its grid and guides: canvast's own where it wrote them, else the original's)
  const grid = (await get(GRID_PART)) ? null : readGridXml(image, res > 0 ? res : 72);
  // (its assistants: canvast's own where it wrote them, else the original's files, in its list's order)
  let assists: Exclude<ReturnType<typeof readAssistants>, string> | null = null, assistColour: string | null = null;
  const list = (await get(ASSISTANTS_PART)) ? undefined : image.children.find((c) => c.name === "assistants");
  if (list) {
    const texts: string[] = [];
    for (const a of list.children) {
      const f = await get(`${name}/assistants/${a.attrs["filename"] ?? ""}`);
      if (f) texts.push(await f.text());
    }
    const got = readAssistantsKra(texts), r = typeof got === "string" ? got : readAssistants(got.file);
    if (typeof r !== "string") assists = r;
    assistColour = assistColourOf(image.children.find((c) => c.name === "GlobalAssistantsColor")?.attrs["SimpleColorData"] ?? "");
  }
  // (its colour profile: canvast's own where it wrote it, else the original's, kept when it is 8-bit RGBA under another profile than
  // canvast's sRGB, whose pixels are read as they are and so written back under it; the image's, else its first paint layer's)
  let profile: Painting["profile"] = null;
  if (space === "RGBA" && !(await get(PROFILE_PART))) {
    const firstPaint = (ts: readonly Tag[]): string | null => {
      for (const t of ts) {
        if (t.name !== "layer") continue;
        if (t.attrs["nodetype"] === "paintlayer" && (t.attrs["colorspacename"] ?? "RGBA") === "RGBA" && t.attrs["filename"]) return t.attrs["filename"];
        const inner = firstPaint(t.children.find((c) => c.name === "layers")?.children ?? []);
        if (inner) return inner;
      }
      return null;
    };
    const layerFile = firstPaint(image.children.find((c) => c.name === "layers")?.children ?? []);
    const icc = (await bytesOf(await get(`${name}/annotations/icc`))) ?? (layerFile ? await bytesOf(await get(`${name}/layers/${layerFile}.icc`)) : null);
    const own = icc ? profileName(icc) : null, said = image.attrs["profile"];
    if (icc && own && !sameProfile(icc, srgbProfile()) && (said ?? own) !== SRGB_PROFILE_NAME) profile = { name: (said || own).slice(0, 400), icc };
  }
  const bg = (image.attrs["canvast-background"] ?? "").split(" ").map(Number);
  // (its background: canvast's own, else the original's projection colour, its bytes in the image's colour space)
  const projection = new Uint8ClampedArray(4), pbg = Uint8Array.from(atob(image.children.find((c) => c.name === "ProjectionBackgroundColor")?.attrs["ColorData"] ?? ""), (ch) => ch.charCodeAt(0));
  if (pbg.length && pbg.length === pixelReader(space)?.size) pixelReader(space)!.read(pbg, 0, projection, 0);
  const background: [number, number, number, number] = bg.length === 4 && bg.every((v) => v >= 0 && v <= 255) ? [bg[0]!, bg[1]!, bg[2]!, bg[3]!] : [projection[0]!, projection[1]!, projection[2]!, projection[3]!];
  const make = (fill: (p: Painting) => void): Promise<Painting> =>
    new Painting(W, H, (p) => {
      p.resolution = res > 0 && res <= 100000 ? res : 72;
      p.background = background;
      extras(p);
      if (profile) p.profile = profile;
      if (info) p.info = info;
      if (grid) (p.grid = grid.grid), (p.guides = grid.guides);
      if (assists) {
        p.assists = assists.layout;
        for (const [k, v] of assists.shared) p.assistShared.set(k, v);
      }
      if (assistColour) p.assistColour = assistColour;
      fill(p);
    }, true).ready(true, host.picture);
  // (a colour space this does not read: its merged picture, as one layer)
  if (!pixelReader(space)) {
    const merged = await get("mergedimage.png");
    if (!merged) return `Its colours (${space}) are not read here, and it has no merged picture.`;
    const pic = await createImageBitmap(merged);
    return make((p) => {
      const id = "l0" + Date.now().toString(36), c = makeCanvas(W, H);
      ctxOf(c).drawImage(pic, 0, 0);
      p.nodes = [{ id, name: "Merged picture", kind: "paint", visible: true, locked: false, alphaLock: false, opacity: 1, blend: "normal", tiles: new Map() }];
      p.canvases.set(id, c);
      p.touched(id, { x0: 0, y0: 0, x1: W, y1: H });
      p.active = id;
    });
  }
  const ids = new Set<string>();
  let k = 0;
  const own = (want: string | undefined, prefix: string): string => {
    const id = want && /^[\w-]{1,40}$/.test(want) && !ids.has(want) ? want : `${prefix}${(k++).toString(36)}${Date.now().toString(36)}`;
    ids.add(id);
    return id;
  };
  // (each layer kept as its squares with paint as soon as it is read, so a file of many large layers is never held whole in memory)
  const pixels = new Map<string, Map<string, ImageData>>(), pngs = new Map<string, { src: string; x: number; y: number }>();
  // (its layer styles, by their ids: a layer names its own)
  const styles = new Map<string, NamedStyle["style"]>();
  const asl = await bytesOf(await get(`${name}/annotations/layerstyles.asl`));
  if (asl)
    try {
      for (const s of readAsl(asl)) if (s.id) styles.set(s.id.toLowerCase(), s.style);
    } catch {
      /* (unreadable: no styles) */
    }
  let active = "";
  // (how many layers there are, groups' too, and how many have been read: for the notice of how far opening is)
  const top = image.children.find((c) => c.name === "layers")?.children ?? [];
  const countLayers = (ts: readonly Tag[]): number => ts.reduce((n, t) => (t.name === "layer" ? n + 1 + countLayers(t.children.find((c) => c.name === "layers")?.children ?? []) : n), 0);
  const layerCount = countLayers(top), CANCEL = {};
  let reading = 0;
  /** A device's pixels onto a painting-sized canvas: its default pixel first, then its tiles (offset by the node's place). */
  const device = async (file: string, ox: number, oy: number, selection: boolean | string): Promise<Canvas | null> => {
    const img = await deviceImage(file, ox, oy, selection);
    if (!img) return null;
    const c = makeCanvas(W, H);
    ctxOf(c).putImageData(img, 0, 0);
    return c;
  };
  /**
   * A paint layer's pixels straight into the painting's squares, each made when a tile of the file first reaches it (nothing of the
   * painting's size is made: a large layer of a big file costs its painted squares and no more); the ones left clear are dropped.
   */
  /** A paint layer's pixels outside the painting, by its file (read with its squares), then by its layer. */
  const outsideOf = new Map<string, Map<string, ImageData>>(), beyondOf = new Map<string, Map<string, ImageData>>();
  const deviceSquares = async (file: string, ox: number, oy: number): Promise<Map<string, ImageData> | null> => {
    const bytes = await bytesOf(await get(`${name}/layers/${file}`));
    const read = bytes ? readTiles(bytes) : null;
    const px = pixelReader(space);
    if (!read || !px || read.pixelSize !== px.size) return null;
    const def = await bytesOf(await get(`${name}/layers/${file}.defaultpixel`));
    // (a layer filled by its default pixel: as the whole picture, then cut, the rare case)
    if (def && def.length === read.pixelSize && def.some((v) => v)) {
      const img = await deviceImage(file, ox, oy, false);
      return img ? squaresOfImage(img) : null;
    }
    const out = new Map<string, ImageData>(), fast = px.size === 4 && space === "RGBA", ps = read.pixelSize;
    const square = (tx: number, ty: number): ImageData => {
      const k = tileKey(tx, ty);
      let sq = out.get(k);
      if (!sq) out.set(k, (sq = new ImageData(Math.min(SQ, W - tx * SQ), Math.min(SQ, H - ty * SQ))));
      return sq;
    };
    // (pixels outside the painting kept apart, in squares of their own at their place, as the original keeps them)
    const beyond = new Map<string, ImageData>();
    for (const t of read.tiles) {
      const bx = t.x + ox, by = t.y + oy;
      if (bx >= 0 && by >= 0 && bx + TILE <= W && by + TILE <= H) continue;
      for (let y = 0; y < TILE; y++)
        for (let x = 0; x < TILE; x++) {
          const qx = bx + x, qy = by + y;
          if (qx >= 0 && qx < W && qy >= 0 && qy < H) continue;
          const k = tileKey(Math.floor(qx / SQ), Math.floor(qy / SQ));
          let b = beyond.get(k);
          if (!b) beyond.set(k, (b = new ImageData(SQ, SQ)));
          const o = ((qy - Math.floor(qy / SQ) * SQ) * SQ + (qx - Math.floor(qx / SQ) * SQ)) * 4;
          px.read(t.data, (y * TILE + x) * ps, b.data, o);
        }
    }
    for (const [k, b] of beyond) if (!b.data.some((v, i) => i % 4 === 3 && v > 0)) beyond.delete(k);
    if (beyond.size) outsideOf.set(file, beyond);
    for (const t of read.tiles) {
      for (let y = 0; y < TILE; y++) {
        const py = t.y + oy + y;
        if (py < 0 || py >= H) continue;
        const sy = Math.floor(py / SQ);
        let xx = 0;
        while (xx < TILE) {
          const pxx = t.x + ox + xx;
          if (pxx < 0) { xx++; continue; }
          if (pxx >= W) break;
          // (the run of this row inside one square)
          const sx = Math.floor(pxx / SQ), sq = square(sx, sy), d = sq.data, run = Math.min(TILE - xx, (sx + 1) * SQ - pxx, W - pxx);
          let o = ((py - sy * SQ) * sq.width + (pxx - sx * SQ)) * 4, i = (y * TILE + xx) * ps;
          const src = t.data;
          if (fast) for (let r = 0; r < run; r++, i += 4, o += 4) (d[o] = src[i + 2]!), (d[o + 1] = src[i + 1]!), (d[o + 2] = src[i]!), (d[o + 3] = src[i + 3]!);
          else for (let r = 0; r < run; r++, i += ps, o += 4) px.read(src, i, d, o);
          xx += run;
        }
      }
    }
    for (const [k, sq] of out) {
      const d = sq.data;
      let any = false;
      for (let i = 3; i < d.length && !any; i += 4) any = d[i]! > 0;
      if (!any) out.delete(k);
    }
    return out;
  };
  /** A device's pixels, as the painting's size. */
  const deviceImage = async (file: string, ox: number, oy: number, selection: boolean | string): Promise<ImageData | null> => {
    const bytes = await bytesOf(await get(`${name}/layers/${file}`));
    const read = bytes ? readTiles(bytes) : null;
    if (!read) return null;
    // (a selection's byte as grey; a key stroke's (`selection` its colour) as its alpha in that colour)
    const px = selection ? null : pixelReader(space)!, rgb = typeof selection === "string" ? [1, 3, 5].map((k) => parseInt(selection.slice(k, k + 2), 16)) : null;
    if (px && read.pixelSize !== px.size) return null;
    const img = new ImageData(W, H), d = img.data;
    const def = await bytesOf(await get(`${name}/layers/${file}.defaultpixel`));
    const put = (src: Uint8Array, i: number, o: number): void => {
      if (rgb) (d[o] = rgb[0]!), (d[o + 1] = rgb[1]!), (d[o + 2] = rgb[2]!), (d[o + 3] = src[i]!);
      else if (selection) (d[o] = d[o + 1] = d[o + 2] = src[i]!), (d[o + 3] = 255);
      else px!.read(src, i, d, o);
    };
    if (def && def.length === read.pixelSize && def.some((v) => v)) for (let o = 0; o < d.length; o += 4) put(def, 0, o);
    for (const t of read.tiles)
      for (let y = 0; y < TILE; y++) {
        const py = t.y + oy + y;
        if (py < 0 || py >= H) continue;
        for (let xx = 0; xx < TILE; xx++) {
          const pxx = t.x + ox + xx;
          if (pxx < 0 || pxx >= W) continue;
          put(t.data, (y * TILE + xx) * read.pixelSize, (py * W + pxx) * 4);
        }
      }
    return img;
  };
  const num = (v: string | undefined, d: number): number => (v === undefined || !Number.isFinite(Number(v)) ? d : Number(v));
  const config = async (file: string): Promise<string | null> => (await get(`${name}/layers/${file}.filterconfig`))?.text() ?? null;
  /** Each layer's id by its uuid, and the clone layers whose source is found by one once all are read. */
  const byUuid = new Map<string, string>(), clones: Array<[LayerMeta, string]> = [];
  /** A colorize mask of the original's: its key strokes (their colours, from their bytes in its colour space) in one picture, its colouring. */
  const colorings = new Map<string, Canvas>();
  const readColorize = async (m: Tag): Promise<LayerMeta | null> => {
    const a = m.attrs, dir = `${a["filename"] ?? ""}.colorizemask`, xml = await (await get(`${name}/layers/${dir}/content.xml`))?.text();
    const list = xml ? parseXml(xml)?.children.find((c) => c.name === "keystrokes")?.children : undefined;
    const cpx = pixelReader(a["colorspacename"] ?? space);
    if (!list || !cpx) return null;
    const strokes = list.map((s) => {
      const raw = Uint8Array.from(atob(s.attrs["ColorData"] ?? ""), (ch) => ch.charCodeAt(0)), out = new Uint8ClampedArray(4);
      if (raw.length === cpx.size) cpx.read(raw, 0, out, 0);
      return { colour: `#${[out[0]!, out[1]!, out[2]!].map((v) => v.toString(16).padStart(2, "0")).join("")}`, transparent: s.attrs["is-transparent"] === "1" };
    });
    const ox = Math.round(num(a["x"], 0)), oy = Math.round(num(a["y"], 0)), keys = makeCanvas(W, H), kx = ctxOf(keys);
    for (const [k, s] of strokes.entries()) {
      const c = await device(`${dir}/keystroke_${k}`, ox, oy, s.colour);
      if (c) kx.drawImage(c, 0, 0);
    }
    const id = own(a["canvast-id"], "m"), n = (k: string, d: number): number => num(a[k], d);
    const colorize = cleanColorize({ strokes, edit: a["edit-keystrokes"] !== "0", showColoring: a["show-coloring"] !== "0", edgeDetection: a["use-edge-detection"] === "1", edgeSize: n("edge-detection-size", 4), fuzzyRadius: n("fuzzy-radius", 15), cleanUp: n("cleanup", 70) / 100, limit: a["limit-to-device"] === "1", op: a["compositeop"] === "multiply" || a["compositeop"] === "normal" ? a["compositeop"] : "behind" });
    pixels.set(id, squaresOf(keys));
    const col = await device(`${dir}/colorize-coloring`, ox, oy, false);
    // (a colouring never made, all clear, is left to its Update)
    if (col && ctxOf(col).getImageData(0, 0, W, H).data.some((v, i) => i % 4 === 3 && v > 0)) colorings.set(id, col);
    return { id, name: (a["name"] ?? "").slice(0, 120) || "Colourize Mask", kind: "mask", mask: "colorize", visible: a["visible"] !== "0", locked: a["locked"] === "1", alphaLock: false, opacity: 1, blend: "normal", tiles: new Map(), colorize };
  };
  const read = async (t: Tag): Promise<LayerMeta | null> => {
    if (t.name !== "layer") return null;
    if (host.cancelled?.()) throw CANCEL;
    host.layer?.(++reading, layerCount);
    const a = t.attrs, type = a["nodetype"] ?? "";
    let extra: Record<string, unknown> = {};
    try {
      const j = a["canvast-node"] ? (JSON.parse(a["canvast-node"]) as unknown) : null;
      if (j && typeof j === "object" && !Array.isArray(j)) extra = j as Record<string, unknown>;
    } catch {
      /* (plain pixels) */
    }
    const ch = readFlags(a["channelflags"], a["colorspacename"] ?? space), blend = layerBlendId(a["compositeop"] ?? "normal");
    const base = {
      name: (a["name"] ?? "").slice(0, 120) || "Layer",
      visible: a["visible"] !== "0",
      locked: a["locked"] === "1",
      alphaLock: readFlags(a["channellockflags"], a["colorspacename"] ?? space)[3] === false,
      opacity: Math.max(0, Math.min(1, num(a["opacity"], 255) / 255)),
      blend: knownLayerBlend(blend) ? blend : "normal",
      ...(num(a["colorlabel"], 0) >= 1 && num(a["colorlabel"], 0) <= 8 ? { label: Math.round(num(a["colorlabel"], 0)) } : {}),
      // (its alpha channel off is the original's Inherit Alpha)
      ...(ch[3] === false ? { inherit: true } : {}),
      ...(ch.slice(0, 3).some((on) => !on) ? { channels: [...ch.slice(0, 3), true] } : {}),
    };
    const kind = ["fill", "filter", "clone", "file", "vector"].includes(extra["kind"] as string) ? (extra["kind"] as LayerMeta["kind"]) : null;
    let node: LayerMeta;
    if (type === "grouplayer") {
      const list = t.children.find((c) => c.name === "layers")?.children ?? [];
      const kids: LayerMeta[] = [];
      for (const c of list) {
        const got = await read(c);
        if (got) kids.push(got);
      }
      node = { id: own(a["canvast-id"], "g"), kind: "group", ...base, alphaLock: false, ...(a["passthrough"] === "1" ? { passThrough: true } : {}), children: kids.reverse() };
    } else if (kind) node = { id: own(a["canvast-id"], "l"), kind, ...base };
    else if (type === "adjustmentlayer") {
      // (the original's adjustment layer is a filter layer; one whose filter canvast has not is kept as it is, changing nothing here)
      const id = filterIdOf(a["filtername"]) ?? (a["filtername"] || null);
      if (!id) return null;
      node = { id: own(a["canvast-id"], "l"), kind: "filter", ...base, filter: readConfig(id, await config(a["filename"] ?? ""), a["filterversion"]) };
    } else if (type === "generatorlayer") {
      // (its generator layer is a fill layer: one colour, or one of the generators)
      const gen = a["generatorname"] ?? "", xml = await config(a["filename"] ?? "");
      if (gen === "color") node = { id: own(a["canvast-id"], "l"), kind: "fill", ...base, fill: (xml && hexOfKoColor(paramsOf(xml).get("color") ?? "")) || "#ffffff" };
      else if (GENERATOR_DEFS[`gen:${gen}`]) node = { id: own(a["canvast-id"], "l"), kind: "fill", ...base, gen: readConfig(`gen:${gen}`, xml) };
      else return null;
    } else if (type === "clonelayer") {
      node = { id: own(a["canvast-id"], "l"), kind: "clone", ...base, cloneAt: { x: Math.round(num(a["x"], 0)), y: Math.round(num(a["y"], 0)) } };
      clones.push([node, a["clonefromuuid"] ?? ""]);
    } else if (type === "filelayer") {
      // (its file layer: the library file at its path from this file's folder; one not in the library stays, empty, its path kept to be written back)
      const src = (a["source"] ?? "").slice(0, 2000), file = host.file?.(src);
      if (!src) return null;
      node = file ? { id: own(a["canvast-id"], "l"), kind: "file", ...base, file } : { id: own(a["canvast-id"], "l"), kind: "file", ...base, file: "", fileSource: src };
      // (moved in the original: its picture that far from the top left)
      const at = { x: Math.round(num(a["x"], 0)), y: Math.round(num(a["y"], 0)) };
      if (at.x || at.y) node.cloneAt = at;
    } else if (type === "shapelayer") {
      // (its shape layer, an SVG over the whole image, opens as a vector layer of its shapes; one holding text or a picture, which the shapes
      // reader leaves out, or what cannot be read so, as a paint layer of its picture, so nothing in it is lost)
      const svg = await (await get(`${name}/layers/${a["filename"] ?? ""}.shapelayer/content.svg`))?.text();
      const read = svg && host.vector && !/<(text|image|foreignObject)\b/i.test(svg) ? host.vector(svg, W, H) : null;
      // (shapes the reader found none of, in an SVG that draws something, are taken as its picture: nothing in it is lost)
      let items = read;
      try {
        if (read && !(JSON.parse(read) as unknown[]).length && /<(path|rect|circle|ellipse|line|polyline|polygon|use)\b/i.test(svg!)) items = null;
      } catch {
        items = null;
      }
      if (items) node = { id: own(a["canvast-id"], "l"), kind: "vector", ...base, vector: items };
      else {
        node = { id: own(a["canvast-id"], "l"), kind: "paint", ...base, tiles: new Map() };
        const c = svg ? await svgPicture(svg, W, H) : null;
        if (c) pixels.set(node.id, squaresOf(c));
      }
    } else if (type === "paintlayer") {
      node = { id: own(a["canvast-id"], "l"), kind: "paint", ...base, tiles: new Map() };
      const sq = await deviceSquares(a["filename"] ?? "", Math.round(num(a["x"], 0)), Math.round(num(a["y"], 0)));
      if (sq) pixels.set(node.id, sq);
      const out = outsideOf.get(a["filename"] ?? "");
      if (out) beyondOf.set(node.id, out);
      // (a moment for the app between two layers: a big file opens without stopping it)
      await new Promise((r) => setTimeout(r, 0));
    } else return null;
    if (a["uuid"]) byUuid.set(a["uuid"], node.id);
    readExtra(node, extra, (prefix) => own(undefined, prefix), pngs);
    const styled = styles.get((a["layerstyle"] ?? "").replace(/[{}]/g, "").toLowerCase());
    if (styled && !node.style) node.style = styled;
    // (its transparency and selection masks, where canvast's own list of masks is not kept)
    const list = t.children.find((c) => c.name === "masks")?.children ?? [];
    if (!node.masks?.length && list.length) {
      const masks: LayerMeta[] = [];
      for (const m of list) {
        const mt = m.attrs["nodetype"];
        const fid = mt === "filtermask" ? (filterIdOf(m.attrs["filtername"]) ?? (m.attrs["filtername"] || null)) : null;
        if (mt === "transformmask") {
          const t = readTransformConfig((await (await get(`${name}/layers/${m.attrs["filename"] ?? ""}.transformconfig`))?.text()) ?? null, W, H);
          if (t) masks.push({ id: own(m.attrs["canvast-id"], "m"), name: (m.attrs["name"] ?? "").slice(0, 120) || "Transform Mask", kind: "mask", mask: "transform", visible: m.attrs["visible"] !== "0", locked: m.attrs["locked"] === "1", alphaLock: false, opacity: 1, blend: "normal", transform: t });
          continue;
        }
        if (mt === "colorizemask") {
          const cz = await readColorize(m);
          if (cz) masks.push(cz);
          continue;
        }
        if (mt !== "transparencymask" && mt !== "selectionmask" && !fid) continue;
        const mk: LayerMeta = { id: own(m.attrs["canvast-id"], "m"), name: (m.attrs["name"] ?? "").slice(0, 120) || "Mask", kind: "mask", mask: mt === "selectionmask" ? "selection" : fid ? "filter" : "transparency", visible: m.attrs["visible"] !== "0", locked: m.attrs["locked"] === "1", alphaLock: false, opacity: 1, blend: "normal", tiles: new Map() };
        if (fid) mk.filter = readConfig(fid, await config(m.attrs["filename"] ?? ""), m.attrs["filterversion"]);
        const c = await device(`${m.attrs["filename"] ?? ""}.pixelselection`, Math.round(num(m.attrs["x"], 0)), Math.round(num(m.attrs["y"], 0)), true);
        if (c) pixels.set(mk.id, squaresOf(c));
        masks.push(mk);
      }
      if (masks.length) node.masks = masks.reverse();
    }
    // (a filter or fill layer's own selection, where it works, when not everywhere: its own pixels, as the original paints on it)
    if ((type === "adjustmentlayer" || type === "generatorlayer") && !kind) {
      const c = await device(`${a["filename"] ?? ""}.pixelselection`, Math.round(num(a["x"], 0)), Math.round(num(a["y"], 0)), true);
      const d = c ? ctxOf(c).getImageData(0, 0, W, H).data : null;
      let everywhere = true;
      for (let i = 0; d && everywhere && i < d.length; i += 4) everywhere = d[i] === 255 && d[i + 3] === 255;
      if (c && !everywhere) {
        pixels.set(node.id, squaresOf(c));
        node.tiles = new Map();
      }
    }
    if (a["selected"] === "true" && node.kind === "paint") active = node.id;
    return node;
  };
  const nodes: LayerMeta[] = [];
  try {
    for (const t of top) {
      const got = await read(t);
      if (got) nodes.push(got);
    }
  } catch (e) {
    if (e === CANCEL) return OPEN_CANCELLED;
    throw e;
  }
  nodes.reverse();
  // (a clone layer of the original's finds its source by its uuid)
  for (const [c, u] of clones) {
    const src = byUuid.get(u);
    if (src) c.source = src;
  }
  const all: LayerMeta[] = [];
  const walk = (ns: readonly LayerMeta[]): void => ns.forEach((n) => (all.push(n), n.masks && walk(n.masks), n.children && walk(n.children)));
  walk(nodes);
  if (!all.some((n) => n.kind === "paint")) return "It has no layers of pixels this can read.";
  // (canvast's own masks' pictures, kept as in OpenRaster)
  const pics = new Map<string, ImageBitmap>();
  for (const [id, f] of pngs) {
    const b = await get(f.src);
    if (!b) continue;
    try {
      pics.set(id, await createImageBitmap(b));
    } catch {
      /* (left empty) */
    }
  }
  return make((p) => {
    p.nodes = nodes;
    for (const n of all) {
      if (!n.tiles) continue;
      const sq = pixels.get(n.id), out = beyondOf.get(n.id);
      if (out) p.adoptBeyond(n.id, out);
      if (sq) {
        p.adoptSquares(n.id, sq);
        continue;
      }
      const c = makeCanvas(W, H), b = pics.get(n.id);
      if (b) ctxOf(c).drawImage(b, 0, 0);
      p.canvases.set(n.id, c);
      p.touched(n.id, { x0: 0, y0: 0, x1: W, y1: H });
    }
    for (const n of all) {
      const b = n.colorize ? (pics.get(`${n.id}:coloring`) ?? colorings.get(n.id)) : undefined, layer = b ? all.find((l) => l.masks?.includes(n)) : undefined;
      if (!b || !layer) continue;
      const c = makeCanvas(W, H);
      ctxOf(c).drawImage(b, 0, 0);
      p.colorizing.set(n.id, { coloring: c, parentRev: p.revOf(layer.id), keyRev: p.revOf(n.id), sig: colorizeSig(n.colorize!), filtered: null, filterRev: -1, filterSig: "" });
    }
    p.active = active || [...all].reverse().find((n) => n.kind === "paint")!.id;
  });
}

