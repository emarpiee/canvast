// Copies of presets with one setting changed (scripts/brush-compare/variants.json), so a brush that paints apart from the original's
// can be taken apart: the same brush with its texture, masking tip or scatter turned off, painted by both. Run by run-krita.sh:
//   node scripts/brush-compare/variants.mjs <folder of unpacked bundles> <out folder>
// Writes <out>/paintoppresets/<name>.kpp for every variant whose preset is found.
import { readFileSync, writeFileSync, readdirSync, existsSync, mkdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { inflateSync, deflateSync, crc32 } from "node:zlib";

const [from, out] = process.argv.slice(2);
const spec = JSON.parse(readFileSync(join(dirname(fileURLToPath(import.meta.url)), "variants.json"), "utf8"));
const presets = new Map();
for (const d of readdirSync(from)) {
  const p = join(from, d, "paintoppresets");
  if (existsSync(p)) for (const f of readdirSync(p)) if (f.endsWith(".kpp") && !presets.has(f)) presets.set(f, join(p, f));
}
mkdirSync(join(out, "paintoppresets"), { recursive: true });

const chunk = (type, data) => {
  const head = Buffer.alloc(8), t = Buffer.from(type, "latin1");
  head.writeUInt32BE(data.length, 0);
  t.copy(head, 4);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([t, data])) >>> 0, 0);
  return Buffer.concat([head, data, crc]);
};
// (the preset's settings are a text chunk named "preset": read, changed, written back in the same kind of chunk)
function withSettings(png, change) {
  const parts = [png.subarray(0, 8)];
  let found = false;
  for (let i = 8; i < png.length; ) {
    const len = png.readUInt32BE(i), type = png.toString("latin1", i + 4, i + 8), data = png.subarray(i + 8, i + 8 + len);
    let next = png.subarray(i, i + 12 + len);
    const key = data.subarray(0, data.indexOf(0)).toString("latin1");
    if (key === "preset" && (type === "tEXt" || type === "zTXt" || type === "iTXt")) {
      const rest = data.subarray(key.length + 1);
      if (type === "tEXt") next = chunk(type, Buffer.concat([Buffer.from("preset\0", "latin1"), Buffer.from(change(rest.toString("latin1")), "latin1")]));
      else if (type === "zTXt") next = chunk(type, Buffer.concat([Buffer.from("preset\0\0", "latin1"), deflateSync(Buffer.from(change(inflateSync(rest.subarray(1)).toString("latin1")), "latin1"))]));
      else {
        const compressed = rest[0] === 1;
        let j = 2;
        j = rest.indexOf(0, j) + 1; // language
        j = rest.indexOf(0, j) + 1; // translated keyword
        const text = compressed ? inflateSync(rest.subarray(j)).toString("utf8") : rest.subarray(j).toString("utf8");
        next = chunk(type, Buffer.concat([Buffer.from("preset\0\0\0\0\0", "latin1"), Buffer.from(change(text), "utf8")]));
      }
      found = true;
    }
    parts.push(next);
    i += 12 + len;
  }
  if (!found) throw new Error("no settings in the preset");
  return Buffer.concat(parts);
}
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
for (const v of spec) {
  const src = presets.get(v.from);
  if (!src) {
    console.log("variants: no", v.from);
    continue;
  }
  const png = withSettings(readFileSync(src), (xml) => {
    let x = xml.replace(/<Preset([^>]*?)name="[^"]*"/, `<Preset$1name="${v.name.replace(/\.kpp$/, "")}"`);
    for (const [k, val] of Object.entries(v.set)) {
      const re = new RegExp(`(<param[^>]*name="${esc(k)}"[^>]*>)(?:<!\\[CDATA\\[)?[\\s\\S]*?(?:\\]\\]>)?(</param>)`);
      x = re.test(x) ? x.replace(re, `$1<![CDATA[${val}]]>$2`) : x.replace("</Preset>", ` <param type="string" name="${k}"><![CDATA[${val}]]></param>\n</Preset>`);
    }
    return x;
  });
  writeFileSync(join(out, "paintoppresets", v.name), png);
  console.log("variants:", v.name);
}
