// A large workspace folder as a person's own grows over years of work (B85): many small pictures, many notes, and a few hundred big
// files (videos, art sources, archives) that make most of its size. Built on makeWorkspace (the pictures, the library index in parts),
// with the notes and the big files added to the same index, so the app opens it as one made on another device.
import { createHash, randomBytes } from "node:crypto";
import { closeSync, mkdirSync, openSync, readFileSync, writeFileSync, writeSync } from "node:fs";
import { join } from "node:path";
import { makeWorkspace } from "./bench-workspace.mjs";

/**
 * `pictures` small PNGs, `notes` markdown notes (in library/notes/), `big` files of `bigMB` MB each (in library/big/, of a kind no
 * thumbnail is made for, so their bytes are only stored, listed and moved, never decoded). Returns the items.
 */
export function makeBigWorkspace(dir, { pictures, notes, big, bigMB }) {
  const { items, folders } = makeWorkspace(dir, pictures, { perFolder: 1000, pictures: true });
  const add = (file, bytes, type, i, hash = createHash("sha256").update(bytes).digest("hex"), size = bytes.length) => {
    items.push({ hash, file, name: file.slice(file.lastIndexOf("/") + 1), type, size, pixelW: 1, pixelH: 1, importedAt: 1_700_100_000_000 + i, tags: [], favorite: false, folderId: null, note: "", fields: [], state: "active" });
  };
  mkdirSync(join(dir, "library/notes"), { recursive: true });
  for (let i = 0; i < notes; i++) {
    const name = `note_${String(i).padStart(5, "0")}.md`;
    const words = Array.from({ length: 40 + (i % 60) }, (_, k) => ["sketch", "palette", "panel", "ink", "light", "study", "page", "layout"][(i + k) % 8]).join(" ");
    const bytes = Buffer.from(`# Note ${i}\n\n${words}\n\n- [ ] item ${i}\n- [x] done ${i}\n\n#tag${i % 50}\n`);
    writeFileSync(join(dir, "library/notes", name), bytes);
    add(`library/notes/${name}`, bytes, "text/markdown", i);
  }
  mkdirSync(join(dir, "library/big"), { recursive: true });
  const block = randomBytes(1 << 20);
  for (let i = 0; i < big; i++) {
    const name = `big_${String(i).padStart(4, "0")}.bin`;
    const head = Buffer.from(`canvast big file ${i} ${"-".repeat(64)}`);
    const h = createHash("sha256");
    const fd = openSync(join(dir, "library/big", name), "w");
    writeSync(fd, head); h.update(head);
    for (let m = 0; m < bigMB; m++) { writeSync(fd, block); h.update(block); }
    closeSync(fd);
    add(`library/big/${name}`, null, "application/octet-stream", notes + i, h.digest("hex"), head.length + bigMB * block.length);
  }
  // (the index again, with every item: one part per first character of the hash, as makeWorkspace writes it)
  const parts = new Map();
  for (const it of items) (parts.get(it.hash[0]) ?? parts.set(it.hash[0], []).get(it.hash[0])).push(it);
  for (const [k, list] of parts) writeFileSync(join(dir, `.canvast/library/items-${k}.json`), `{"format":"canvast-library-items","version":2,\n"items":[\n${list.map((i) => JSON.stringify(i)).join(",\n")}\n]}\n`);
  writeFileSync(join(dir, ".canvast/library/index.json"), `${JSON.stringify({ format: "canvast-library", version: 2, folders, parts: [...parts.keys()].sort() })}\n`);
  return items;
}

export const bytesOf = (items) => items.reduce((a, i) => a + i.size, 0);
export const readMarker = (f) => { try { return JSON.parse(readFileSync(f, "utf8")); } catch { return null; } };
