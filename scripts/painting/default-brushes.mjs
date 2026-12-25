#!/usr/bin/env node
// The Painting view's default brushes: made once from the original's own default bundle (public domain, CC0: its meta.xml says so),
// written to src/painting/default-brushes.bundle, which the build carries. Not part of the build: run it again only to change the set.
//
//   node scripts/painting/default-brushes.mjs <Krita_4_Default_Resources.bundle> <krita/data/gamutmasks>
//
// It keeps every preset whose own tips are small (at most 120 KB) and whose settings are not huge (the few that carry whole textures
// in their settings are left out, to keep the app small), with the tips they use; each preset's picture is made 96 px (its settings
// kept as they are), and the manifest keeps the original's tags. Needs ImageMagick (`magick`) and `unzip`.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtempSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { crc32, deflateRawSync, inflateSync } from "node:zlib";

const src = process.argv[2], masksDir = process.argv[3];
if (!src) {
  console.error("Give the original's default bundle, and its folder of default gamut masks (data/gamutmasks): node scripts/painting/default-brushes.mjs <bundle> [masks folder]");
  process.exit(1);
}
const out = resolve(import.meta.dirname, "../../src/painting/default-brushes.bundle");
const dir = mkdtempSync(join(tmpdir(), "default-brushes-"));
execFileSync("unzip", ["-q", "-o", resolve(src), "-d", dir]);

const MAX_TIPS = 120 * 1024, MAX_SETTINGS = 40_000, ICON = 96;

/** A PNG's chunks. */
function chunks(b) {
  const list = [];
  for (let i = 8; i < b.length; ) {
    const n = b.readUInt32BE(i), type = b.toString("latin1", i + 4, i + 8);
    list.push({ type, raw: b.subarray(i, i + 12 + n), data: b.subarray(i + 8, i + 8 + n) });
    i += 12 + n;
  }
  return list;
}
/** The preset's settings (its `preset` text). */
function settingsOf(b) {
  for (const c of chunks(b)) {
    if (c.type !== "tEXt" && c.type !== "iTXt" && c.type !== "zTXt") continue;
    const z = c.data.indexOf(0);
    if (c.data.toString("latin1", 0, z) !== "preset") continue;
    if (c.type === "tEXt") return c.data.toString("utf8", z + 1);
    if (c.type === "zTXt") return inflateSync(c.data.subarray(z + 2)).toString("utf8");
    // (iTXt: a compressed flag and method, then a language and a translated key, each ended by a zero, then the text)
    const lang = c.data.indexOf(0, z + 3), key = c.data.indexOf(0, lang + 1), text = c.data.subarray(key + 1);
    return (c.data[z + 1] ? inflateSync(text) : text).toString("utf8");
  }
  return "";
}
/** The preset with its picture made `ICON` px: the small picture's own chunks, the preset's text chunks kept. */
function smaller(b, name) {
  const png = join(dir, "icon.png");
  writeFileSync(join(dir, "in.png"), b);
  execFileSync("magick", [join(dir, "in.png"), "-strip", "-resize", `${ICON}x${ICON}`, "-define", "png:compression-level=9", png]);
  const small = chunks(readFileSync(png)), own = chunks(b).filter((c) => /^(tEXt|iTXt|zTXt)$/.test(c.type));
  if (!own.length) throw new Error(`${name}: no settings`);
  const ihdr = small.find((c) => c.type === "IHDR"), rest = small.filter((c) => c.type !== "IHDR" && c.type !== "IEND");
  return Buffer.concat([b.subarray(0, 8), ihdr.raw, ...own.map((c) => c.raw), ...rest.map((c) => c.raw), small.at(-1).raw]);
}

const tipsDir = join(dir, "brushes"), tipNames = new Set(readdirSync(tipsDir));
const manifest = readFileSync(join(dir, "META-INF/manifest.xml"), "utf8");
const tagsOf = (path) => {
  const m = manifest.match(new RegExp(`full-path="${path.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}"[^>]*>\\s*<manifest:tags>([\\s\\S]*?)</manifest:tags>`));
  return m ? [...m[1].matchAll(/<manifest:tag>([^<]+)<\/manifest:tag>/g)].map((t) => t[1]) : [];
};
const files = [], tips = new Set(), kept = [];
for (const f of readdirSync(join(dir, "paintoppresets")).sort()) {
  const b = readFileSync(join(dir, "paintoppresets", f)), xml = settingsOf(b);
  const used = [...xml.replace(/&quot;/g, '"').matchAll(/filename=\\?"([^"\\]+)\\?"/g)].map((m) => m[1].split("/").pop()).filter((n) => tipNames.has(n));
  const size = used.reduce((s, n) => s + statSync(join(tipsDir, n)).size, 0);
  if (size > MAX_TIPS || xml.length > MAX_SETTINGS) continue;
  used.forEach((n) => tips.add(n));
  files.push({ path: `paintoppresets/${f}`, bytes: smaller(b, f), type: "paintoppresets", tags: tagsOf(`paintoppresets/${f}`) });
  kept.push(f);
}
for (const n of [...tips].sort()) files.push({ path: `brushes/${n}`, bytes: readFileSync(join(tipsDir, n)), type: "brushes", tags: [] });
// (the original's default gamut masks, as it ships them beside its bundle: GPL, as canvast)
if (masksDir) for (const f of readdirSync(masksDir).filter((n) => n.endsWith(".kgm")).sort()) files.push({ path: `gamutmasks/${f}`, bytes: readFileSync(join(masksDir, f)), type: "gamutmasks", tags: [] });

const md5 = (b) => createHash("md5").update(b).digest("hex");
const entry = (f) => ` <manifest:file-entry manifest:media-type="${f.type}" manifest:full-path="${f.path}" manifest:md5sum="${md5(f.bytes)}"${f.tags.length ? `>\n  <manifest:tags>\n${f.tags.map((t) => `   <manifest:tag>${t}</manifest:tag>`).join("\n")}\n  </manifest:tags>\n </manifest:file-entry>` : "/>"}`;
const all = [
  { path: "mimetype", bytes: Buffer.from("application/x-krita-resourcebundle"), store: true },
  { path: "META-INF/manifest.xml", bytes: Buffer.from(`<?xml version="1.0" encoding="UTF-8"?>\n<manifest:manifest xmlns:manifest="urn:oasis:names:tc:opendocument:xmlns:manifest:1.0" manifest:version="1.2">\n <manifest:file-entry manifest:media-type="application/x-krita-resourcebundle" manifest:full-path="/"/>\n${files.map(entry).join("\n")}\n</manifest:manifest>\n`) },
  { path: "meta.xml", bytes: readFileSync(join(dir, "meta.xml")) },
  ...files,
];

// (a ZIP: each file deflated but the mimetype, stored first, as a bundle is)
const parts = [], central = [];
let at = 0;
for (const f of all) {
  const name = Buffer.from(f.path), body = f.store ? f.bytes : deflateRawSync(f.bytes, { level: 9 }), crc = crc32(f.bytes) >>> 0;
  const head = Buffer.alloc(30);
  head.writeUInt32LE(0x04034b50, 0); head.writeUInt16LE(20, 4); head.writeUInt16LE(f.store ? 0 : 8, 8);
  head.writeUInt32LE(crc, 14); head.writeUInt32LE(body.length, 18); head.writeUInt32LE(f.bytes.length, 22); head.writeUInt16LE(name.length, 26);
  const c = Buffer.alloc(46);
  c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(20, 4); c.writeUInt16LE(20, 6); c.writeUInt16LE(f.store ? 0 : 8, 10);
  c.writeUInt32LE(crc, 16); c.writeUInt32LE(body.length, 20); c.writeUInt32LE(f.bytes.length, 24); c.writeUInt16LE(name.length, 28); c.writeUInt32LE(at, 42);
  parts.push(head, name, body);
  central.push(c, name);
  at += 30 + name.length + body.length;
}
const cd = Buffer.concat(central), end = Buffer.alloc(22);
end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(all.length, 8); end.writeUInt16LE(all.length, 10); end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(at, 16);
writeFileSync(out, Buffer.concat([...parts, cd, end]));
console.log(`${kept.length} presets and ${tips.size} tips: ${(statSync(out).size / 1024).toFixed(0)} KB in ${out}`);
