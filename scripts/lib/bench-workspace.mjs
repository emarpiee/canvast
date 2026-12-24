// A workspace folder of N library files, as another device would have made it (the files in library/<folder>/, the library index in
// parts), for the benchmarks and stress runs that open it in the desktop app. Each file's bytes are its own text, so its hash is known.
import { createHash } from "node:crypto";
import { closeSync, ftruncateSync, mkdirSync, openSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { deflateSync } from "node:zlib";

const CRC = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc32 = (b) => { let c = 0xffffffff; for (const x of b) c = CRC[(c ^ x) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
const chunk = (type, data) => { const t = Buffer.from(type, "latin1"), len = Buffer.alloc(4), crc = Buffer.alloc(4); len.writeUInt32BE(data.length); crc.writeUInt32BE(crc32(Buffer.concat([t, data]))); return Buffer.concat([len, t, data, crc]); };
/** A small picture of its own for item `i`: a gradient in a colour of its own, in one of a few shapes (wide, square, tall), so its bytes and so its hash are its own. */
export function benchPicture(i, big = false) {
  // (`big`: the size of a phone's photo, 12 megapixels, or as many as it says, as an older computer meets them in a synced folder: B42)
  const [w, h] = big ? [[4000, 3000], [3000, 4000], [4000, 2250]][i % 3].map((v) => Math.round(v * Math.sqrt((big === true ? 12 : big) / 12))) : [[240, 160], [200, 200], [160, 240], [280, 150]][i % 4];
  const hue = (i * 137.5) % 360, f = (n, k = (n + hue / 30) % 12) => 0.6 - 0.45 * Math.max(-1, Math.min(k - 3, 9 - k, 1));
  const [r, g, b] = [f(0), f(8), f(4)].map((v) => Math.round(v * 255));
  const raw = Buffer.alloc((w * 3 + 1) * h);
  for (let y = 0; y < h; y++) {
    const o = y * (w * 3 + 1), shade = 0.55 + 0.45 * (y / h);
    for (let x = 0; x < w; x++) { const q = o + 1 + x * 3, d = ((x ^ y ^ i) & 15) - 8; raw[q] = Math.max(0, Math.min(255, r * shade + d)); raw[q + 1] = Math.max(0, Math.min(255, g * shade + d)); raw[q + 2] = Math.max(0, Math.min(255, b * shade + d)); }
  }
  // (the colours repeat every 144 pictures and the same bytes are one item in the library: the first pixel holds the number, so each is its own)
  raw[1] = i & 255; raw[2] = (i >> 8) & 255; raw[3] = (i >> 16) & 255;
  const head = Buffer.alloc(13); head.writeUInt32BE(w, 0); head.writeUInt32BE(h, 4); head[8] = 8; head[9] = 2;
  return { bytes: Buffer.concat([Buffer.from("89504e470d0a1a0a", "hex"), chunk("IHDR", head), chunk("IDAT", deflateSync(raw, big ? { level: 1 } : {})), chunk("IEND", Buffer.alloc(0))]), w, h };
}

/** The library's index, one part per first character of the hash. */
function writeIndex(dir, items, folders) {
  const parts = new Map();
  for (const i of items) (parts.get(i.hash[0]) ?? parts.set(i.hash[0], []).get(i.hash[0])).push(i);
  mkdirSync(join(dir, ".canvast/library"), { recursive: true });
  for (const [k, list] of parts) writeFileSync(join(dir, `.canvast/library/items-${k}.json`), `{"format":"canvast-library-items","version":2,\n"items":[\n${list.map((i) => JSON.stringify(i)).join(",\n")}\n]}\n`);
  writeFileSync(join(dir, ".canvast/library/index.json"), `${JSON.stringify({ format: "canvast-library", version: 2, folders, parts: [...parts.keys()].sort() })}\n`);
}

/**
 * Make `dir` afresh with `n` files, `perFolder` to a folder. `nest`: every folder but each `nest`-th sits inside the one before it
 * (library/a/b/c/…), to stand for folders inside folders. `pictures`: each file a real small PNG (benchPicture), for what draws
 * thumbnails. `notes`: every `notes`-th file is a Markdown note with a few words, a task and a link instead (what the Notes view reads).
 * Returns the items (hash, file, name, folderId) and the folders.
 */
export function makeWorkspace(dir, n, { perFolder = 1000, nest = 0, pictures = false, big = false, notes = 0 } = {}) {
  rmSync(dir, { recursive: true, force: true });
  const folders = [];
  const pathOf = new Map();
  const items = [];
  for (let i = 0; i < n; i++) {
    const f = Math.floor(i / perFolder);
    const folderId = `f${String(f).padStart(5, "0")}`;
    if (i % perFolder === 0) {
      const name = `bench_${String(f).padStart(5, "0")}`;
      const parentId = nest && f % nest !== 0 ? folders[f - 1].id : null;
      folders.push({ id: folderId, name, parentId });
      pathOf.set(folderId, parentId ? `${pathOf.get(parentId)}/${name}` : name);
      mkdirSync(join(dir, "library", pathOf.get(folderId)), { recursive: true });
    }
    const note = notes > 0 && i % notes === 0;
    const name = `b${String(i).padStart(7, "0")}.${note ? "md" : "png"}`;
    const pic = !note && (pictures || big) ? benchPicture(i, big) : null;
    const bytes = note ? Buffer.from(`# Bench note ${i}\n\n${"Some words about the picture beside it. ".repeat(20)}\n\n- [ ] look at [[b${String(Math.max(0, i - notes)).padStart(7, "0")}]]\n`) : pic ? pic.bytes : Buffer.from(`canvast bench item ${i}\n`);
    const file = `library/${pathOf.get(folderId)}/${name}`;
    writeFileSync(join(dir, file), bytes);
    const hash = createHash("sha256").update(bytes).digest("hex");
    const item = { hash, file, name, type: note ? "text/markdown" : "image/png", size: bytes.length, pixelW: pic ? pic.w : note ? 0 : 1, pixelH: pic ? pic.h : note ? 0 : 1, importedAt: 1_700_000_000_000 + i, tags: [], favorite: false, folderId, note: "", fields: [], state: "active" };
    items.push(item);
  }
  writeIndex(dir, items, folders);
  return { items, folders };
}

const idOf = (text) => createHash("md5").update(text).digest("hex");

/**
 * `count` canvases, twenty to a board, in a folder of `makeWorkspace`, as another device would have saved them: on each, 60 of the
 * library's pictures and 540 pen lines of 60 points (what a used reference board holds). `items`: what `makeWorkspace` returned.
 */
export function addCanvases(dir, items, count, { pictures = 60, lines = 540 } = {}) {
  const pics = items.filter((i) => i.type === "image/png");
  const boards = [];
  for (let c = 0; c < count; c++) {
    if (c % 20 === 0) {
      const n = `Bench board ${boards.length + 1}`, folder = `.canvast/boards/bench_board_${boards.length + 1}`;
      boards.push({ id: idOf(n), name: n, folder, canvases: [] });
      mkdirSync(join(dir, folder), { recursive: true });
    }
    const board = boards.at(-1), id = idOf(`canvas ${c}`), file = `${board.folder}/canvas_${c + 1}.cvst`;
    const objects = [];
    const base = (k) => ({ id: idOf(`${c}/${k}`), ax: `${(k % 30) * 300}p0`, ay: `${Math.floor(k / 30) * 300}p0`, unit: 0, z: k + 1, opacity: 1, attachmentTargetId: null });
    for (let k = 0; k < pictures; k++) {
      const p = pics[(c * pictures + k) % pics.length];
      objects.push({ ...base(k), kind: "image", assetId: p.hash, w: 240, h: (240 * p.pixelH) / p.pixelW, pixelW: p.pixelW, pixelH: p.pixelH });
    }
    for (let k = pictures; k < pictures + lines; k++) {
      const points = Array.from({ length: 60 }, (_, i) => [i * 4, Math.round(Math.sin((i + k + c) / 6) * 6000) / 100]).flat();
      objects.push({ ...base(k), kind: "stroke", points, width: 3, color: "#2563eb" });
    }
    writeFileSync(join(dir, file), JSON.stringify({ format: "canvast-canvas", version: 2, id, revision: 1, savedAt: "2026-01-01T00:00:00.000Z", savedBy: "bench", objects, frames: [] }));
    board.canvases.push({ id, name: `Canvas ${c + 1}`, file });
  }
  writeFileSync(join(dir, ".canvast/workspace.json"), JSON.stringify({ format: "canvast-workspace", version: 1, id: idOf("workspace"), name: "Bench", boards, styles: [], locks: {} }));
}

/** Files of `each` GB that only count as big (nothing in them, so they take no room on the disk), `gb` GB together, in the library's index. */
export function addBigFiles(dir, items, folders, gb, each = 0.1) {
  mkdirSync(join(dir, "library/big"), { recursive: true });
  for (let i = 0; i < Math.round(gb / each); i++) {
    const name = `big_${String(i).padStart(4, "0")}.bin`, size = Math.round(each * 2 ** 30) + i;
    const fd = openSync(join(dir, "library/big", name), "w");
    ftruncateSync(fd, size);
    closeSync(fd);
    items.push({ hash: createHash("sha256").update(name).digest("hex"), file: `library/big/${name}`, name, type: "application/octet-stream", size, pixelW: 0, pixelH: 0, importedAt: 1_700_200_000_000 + i, tags: [], favorite: false, folderId: null, note: "", fields: [], state: "active" });
  }
  writeIndex(dir, items, folders);
}
