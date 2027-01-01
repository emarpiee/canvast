#!/usr/bin/env node
// The Painting view's cursor pictures: the original's own cursors (their SVG and XPM files), made small and written to
// src/painting/cursor-pictures.ts, which the build carries. Not part of the build: run it again only to change the set.
//
//   node scripts/painting/cursor-pictures.mjs <a checkout of Krita's source>
//
// Each picture keeps its drawing; what is dropped is only what no cursor shows: the editor's metadata and settings, comments, and
// digits past the third decimal. Its width and height are the size the original loads it at. The XPM pictures (one pixel, black or
// white) become SVG rectangles. It prints the credits and licence of each file for THIRD_PARTY_NOTICES.md.
import { readFileSync, writeFileSync } from "node:fs";
import { basename, join, resolve } from "node:path";

const root = process.argv[2];
if (!root) {
  console.error("Give a checkout of Krita's source: node scripts/painting/cursor-pictures.mjs <krita>");
  process.exit(1);
}
const out = resolve(import.meta.dirname, "../../src/painting/cursor-pictures.ts");
const CUR = "krita/data/cursors", SEL = "plugins/tools/selectiontools", BASIC = "plugins/tools/basictools", TF = "plugins/tools/tool_transform2";
/** Each picture: its file, and the size the original loads it at (KisCursor::loadWithSize, or the pixmap size its tool asks for). */
const FILES = [
  // the brush's cursor shapes (Settings › Cursor)
  [`${CUR}/cursor-round.svg`, 31, 31],
  [`${CUR}/cursor-cross.svg`, 31, 31],
  [`${CUR}/cursor-triangle_righthanded.svg`, 31, 31],
  [`${CUR}/cursor-triangle_lefthanded.svg`, 31, 31],
  [`${CUR}/cursor-pixel-black.xpm`, 31, 31],
  [`${CUR}/cursor-pixel-white.xpm`, 31, 31],
  [`${CUR}/cursor-eraser.svg`, 32, 32],
  // the tools' own
  [`${CUR}/tool_freehand_cursor.svg`, 32, 32],
  ...["line", "rectangle", "ellipse", "gradient", "fill"].flatMap((t) => [[`${BASIC}/tool_${t}_cursor.svg`, 32, 32], [`${BASIC}/tool_${t}_eraser_cursor.svg`, 32, 32]]),
  ...["polygon", "polyline"].flatMap((t) => [[`plugins/tools/tool_${t}/tool_${t}_cursor.svg`, 32, 32], [`plugins/tools/tool_${t}/tool_${t}_eraser_cursor.svg`, 32, 32]]),
  ["plugins/tools/tool_crop/tool_crop_cursor.svg", 32, 32],
  ...["rectangular", "elliptical", "polygonal", "outline", "contiguous", "similar", "magnetic"].flatMap((t) => ["", "_add", "_sub", "_inter", "_symdiff"].map((m) => [`${SEL}/tool_${t}_selection_cursor${m}.svg`, 32, 32])),
  ...["rectangular", "elliptical", "polygonal", "outline"].map((t) => [`${SEL}/tool_${t}_selection_enclose_eraser_cursor.svg`, 32, 32]),
  // the colour sampler's
  ...["image", "layer"].flatMap((s) => ["foreground", "background"].map((c) => [`${CUR}/color-sampler_${s}_${c}.svg`, 33, 31])),
  // the view's (zoom and turn while a key is held) and the zoom tool's
  ...["zoom_smooth", "zoom_discrete", "rotate_smooth", "rotate_discrete"].map((n) => [`${CUR}/${n}.svg`, 33, 31]),
  ["libs/flake/pics/zoom_in_cursor.svg", 32, 32],
  ["libs/flake/pics/zoom_out_cursor.svg", 32, 32],
  // moving and transforming
  [`${CUR}/move-tool.svg`, 24, 24],
  [`${CUR}/rotate_cursor.svg`, 22, 22],
  [`${TF}/shear_cursor.svg`, 22, 22],
  [`${TF}/mesh_cursor_free.svg`, 32, 32],
  [`${TF}/mesh_cursor_locked.svg`, 32, 32],
  // the reference images tool's turn and slant (the vector tools' own)
  ["plugins/tools/defaulttool/pics/cursor_rotate.svg", 22, 22],
  ["plugins/tools/defaulttool/pics/cursor_shear.svg", 22, 22],
];

/** The credits and licence a file's metadata names (null: none, so the original's own licence). */
function creditsOf(text) {
  const lic = text.match(/cc:License rdf:about="([^"]*)"/)?.[1] ?? text.match(/<cc:license rdf:resource="([^"]*)"/)?.[1] ?? null;
  const names = [...text.matchAll(/<dc:(creator|contributor)>([\s\S]*?)<\/dc:\1>/g)].flatMap((m) => [...m[2].matchAll(/<dc:title>([^<]*)<\/dc:title>/g)].map((t) => t[1].trim()));
  const about = text.match(/<dc:description>([^<]*)<\/dc:description>/)?.[1] ?? "";
  return { lic, names: [...new Set(names)], about };
}

const round = (s) => s.replace(/-?\d*\.\d+(?:e-?\d+)?/gi, (n) => {
  const v = Math.round(Number(n) * 1000) / 1000;
  return (Object.is(v, -0) ? 0 : v).toString().replace(/^(-?)0\./, "$1.");
});
function minSvg(text, w, h) {
  let s = text
    .replace(/<\?xml[\s\S]*?\?>/g, "")
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/<metadata[\s\S]*?<\/metadata>/g, "")
    .replace(/<sodipodi:namedview[^>]*\/>/g, "")
    .replace(/<sodipodi:namedview[\s\S]*?<\/sodipodi:namedview>/g, "")
    .replace(/<(inkscape|sodipodi):[\w-]+[^>]*\/>/g, "")
    .replace(/<(inkscape|sodipodi):([\w-]+)[\s\S]*?<\/\1:\2>/g, "")
    .replace(/<defs[^>]*\/>/g, "")
    .replace(/\s(?:inkscape|sodipodi):[\w-]+="[^"]*"/g, "")
    .replace(/\sxmlns:(?!xlink)[\w-]+="[^"]*"/g, "")
    .replace(/\sxml:space="[^"]*"/g, "")
    .replace(/-inkscape-[\w-]+:[^;"]*;?/g, "")
    .replace(/\sstyle=""/g, "")
    .replace(/\sversion="[^"]*"/g, "")
    .replace(/>\s+</g, "><")
    .replace(/<[^>]+>/g, (tag) => tag.replace(/\s+/g, " ").replace(/\s+(\/?>)$/, "$1"))
    .trim();
  // (ids nothing refers to)
  const used = new Set([...s.matchAll(/(?:url\(#|href="#)([^)"]+)/g)].map((m) => m[1]));
  s = s.replace(/\sid="([^"]*)"/g, (m, id) => (used.has(id) ? m : "")).replace(/<defs>\s*<\/defs>/g, "");
  s = round(s);
  // (the default colour, where nothing takes currentColor)
  if (!/currentColor/i.test(s)) s = s.replace(/\scolor="#000000"/g, "");
  // (the size the original loads it at)
  s = s.replace(/^<svg([^>]*)>/, (_, a) => {
    let attrs = a.replace(/\s(width|height)="[^"]*"/g, "");
    if (!/viewBox=/.test(attrs)) attrs += ` viewBox="0 0 ${Number(a.match(/width="([\d.]+)/)?.[1] ?? w)} ${Number(a.match(/height="([\d.]+)/)?.[1] ?? h)}"`;
    return `<svg width="${w}" height="${h}"${attrs}>`;
  });
  if (!/xmlns="http:\/\/www\.w3\.org\/2000\/svg"/.test(s)) s = s.replace("<svg ", '<svg xmlns="http://www.w3.org/2000/svg" ');
  return s.replace(/'/g, '"');
}
function xpmSvg(text) {
  const rows = [...text.matchAll(/"([^"]*)"/g)].map((m) => m[1]);
  const [w, h, n, cpp] = rows[0].split(/\s+/).map(Number);
  const colours = new Map();
  for (const r of rows.slice(1, 1 + n)) {
    const key = r.slice(0, cpp), c = r.slice(cpp).trim().split(/\s+/).pop();
    colours.set(key, /^none$/i.test(c) ? null : c);
  }
  const rects = [];
  rows.slice(1 + n, 1 + n + h).forEach((r, y) => {
    for (let x = 0; x < w; x++) {
      const c = colours.get(r.slice(x * cpp, x * cpp + cpp));
      if (c) rects.push(`<rect x="${x}" y="${y}" width="1" height="1" fill="${c}"/>`);
    }
  });
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" shape-rendering="crispEdges">${rects.join("")}</svg>`;
}

const pictures = {}, credits = [];
for (const [file, w, h] of FILES) {
  const text = readFileSync(join(root, file), "utf8");
  const name = basename(file).replace(/\.(svg|xpm)$/, "");
  pictures[name] = file.endsWith(".xpm") ? xpmSvg(text) : minSvg(text, w, h);
  credits.push({ name: basename(file), ...creditsOf(text) });
}
const body = Object.entries(pictures).map(([k, v]) => `  ${JSON.stringify(k)}: ${JSON.stringify(v)},`).join("\n");
writeFileSync(
  out,
  `/**\n * The original's cursor pictures, by their files' names, each at the size the original loads it (written by\n * scripts/painting/cursor-pictures.mjs: their credits and licences are in THIRD_PARTY_NOTICES.md). cursor.ts makes the CSS cursors of them.\n */\nexport const CURSOR_PICTURES = {\n${body}\n} as const satisfies Record<string, string>;\nexport type CursorPicture = keyof typeof CURSOR_PICTURES;\n`,
);
const bytes = Object.values(pictures).reduce((a, s) => a + s.length, 0);
console.error(`wrote ${Object.keys(pictures).length} pictures, ${bytes} bytes, to ${out}`);
// the credits, grouped by licence and people
const groups = new Map();
for (const c of credits) {
  const key = `${c.lic ?? "none"}|${c.names.join(", ")}|${c.about}`;
  groups.set(key, [...(groups.get(key) ?? []), c.name]);
}
for (const [k, files] of groups) console.log(`${k}\n  ${files.join(" ")}`);
