#!/usr/bin/env node
// canvast's website, for GitHub Pages (.github/workflows/pages.yml): the hand-made pages of website/ (front page, features, gallery,
// help) and the manual, which is MANUAL.md (the full manual; README.md is its short front) split into one page per `##` area, drawn by the app's own Markdown renderer
// (src/markdown-editor/render.ts). Nothing of the manual is written twice, so the site always holds all of it.
//
//   node scripts/pages/build-site.mjs              build into dist-site/ (open dist-site/index.html in a browser)
//   node scripts/pages/build-site.mjs --check      build, then fail if anything of the README is missing from the manual,
//                                                  a link inside the site goes nowhere or a picture is missing (npm run check:site)
//   --out <folder>                                 build somewhere else (the Pages workflow builds into site/)
//
// Pictures: a hand-made page asks for one with `<figure data-picture="pen.webp" data-caption="…">`; the gallery is `<div data-gallery>`;
// the front page's moving picture is `data-picture="animation"`. They come from docs/screenshots/captions.json (the screenshots' captions
// and the studies' credits in one list, written by scripts/write-captions.mjs): a picture it lists, whose file is there, is shown;
// anything else is a placeholder with its caption, so real pictures drop in with no page edits.
// `<div data-readme="slug">` puts in the README's section with that heading (a `###` or `##`), drawn and linked like the manual.
import { build } from "esbuild";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, posix, relative, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const REPO = "https://github.com/emarpiee/canvast";
const args = process.argv.slice(2);
const CHECK = args.includes("--check");
const OUT = resolve(ROOT, args.includes("--out") ? args[args.indexOf("--out") + 1] : "dist-site");
const SITE = join(ROOT, "website");
const problems = [];

// ---- The renderer: the app's own, bundled for Node ----
const tmp = mkdtempSync(join(tmpdir(), "canvast-site-"));
await build({ entryPoints: [join(ROOT, "src/markdown-editor/render.ts")], bundle: true, platform: "node", format: "esm", outfile: join(tmp, "render.mjs"), logLevel: "warning" });
const { renderMarkdown } = await import(pathToFileURL(join(tmp, "render.mjs")).href);
rmSync(tmp, { recursive: true, force: true });
// (The README is the project's own: its HTML is kept. A `[[link]]` is a note link in the app, but only words on GitHub: words here too.)
const render = (md) => renderMarkdown(md, { html: true }).replace(/<a href="[^"]*" data-wiki="[^"]*">([\s\S]*?)<\/a>/g, "<span>[[$1]]</span>");

// ---- Text helpers ----
const ENT = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", "#39": "'" };
const decode = (s) => s.replace(/&(#x[\da-f]+|#\d+|\w+);/gi, (m, e) => (e[0] === "#" ? String.fromCodePoint(e[1].toLowerCase() === "x" ? parseInt(e.slice(2), 16) : +e.slice(1)) : ENT[e] ?? m));
const textOf = (html) => decode(html.replace(/<(script|style)[\s\S]*?<\/\1>/gi, " ").replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim();
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
/** GitHub's anchor for a heading: lower case, only letters, digits, spaces, `-` and `_`, spaces as `-`. */
const slugOf = (text) => text.toLowerCase().replace(/[^\p{L}\p{N}\s_-]/gu, "").replace(/ /g, "-");

// ---- The README, split at each `##` (outside code) ----
const readme = readFileSync(join(ROOT, "MANUAL.md"), "utf8");
const lines = readme.split("\n");
const parts = []; // { title, slug, group, md }
let fence = null, cur = { title: "About canvast", slug: "index", group: null, lines: [] }, group = null, pendingIntro = [];
for (const line of lines) {
  const f = /^\s*(```+|~~~+)/.exec(line);
  if (f) fence = fence === null ? f[1][0] : fence === f[1][0] ? null : fence;
  if (fence === null && f === null && /^# /.test(line)) { // a part of the README (For users, For developers): its words open its first page
    parts.push(cur);
    group = line.slice(2).trim();
    cur = { title: null, slug: null, group, lines: [line] };
    continue;
  }
  if (fence === null && f === null && /^## /.test(line) && group !== null) {
    if (cur.title === null) cur.lines.push(line); // (the first area after a part's heading shares its page)
    else { parts.push(cur); cur = { title: null, slug: null, group, lines: [line] }; }
    cur.title = line.slice(3).trim();
    continue;
  }
  cur.lines.push(line);
}
parts.push(cur);
if (parts.reduce((n, p) => n + p.lines.length, 0) !== lines.length) problems.push("Not every line of MANUAL.md went into a page.");

// Heading anchors over the whole README, in order (GitHub numbers a repeated heading: `properties-1`), and which page has each.
const seen = new Map();
const anchorPage = new Map();
const htmlOf = new Map();
for (const p of parts) {
  if (p.slug === null) p.slug = slugOf(p.title);
  let html = render(p.lines.join("\n").replace(/\n-{3,}\s*$/, "\n")); // (a closing rule is the README's own divider)
  html = html.replace(/<h([1-6])>([\s\S]*?)<\/h\1>/g, (_, n, inner) => {
    const base = slugOf(textOf(inner));
    const k = seen.get(base) ?? 0;
    seen.set(base, k + 1);
    const id = k ? `${base}-${k}` : base;
    anchorPage.set(id, p.slug);
    return `<h${n} id="${id}"><a class="anchor" href="#${id}" aria-label="Link to this section"></a>${inner}</h${n}>`;
  });
  htmlOf.set(p, html);
}
const pageFile = (slug) => `manual/${slug === "index" ? "index" : slug}.html`;

// ---- Links and pictures, from where a page stands ----
const copied = new Set();
function copyIn(repoPath) {
  const src = join(ROOT, repoPath);
  if (!existsSync(src)) return false;
  if (!copied.has(repoPath)) { mkdirSync(dirname(join(OUT, repoPath)), { recursive: true }); cpSync(src, join(OUT, repoPath)); copied.add(repoPath); }
  return true;
}
/** Rewrite a piece of README HTML for a page at `at` (a path in the site), whose own anchors are `local` (null: every anchor is local). */
function relink(html, at, local, where) {
  const up = posix.relative(posix.dirname(at), ".") || ".";
  const toSite = (p) => (up === "." ? p : `${up}/${p}`);
  return html
    .replace(/(<(?:img|source)\b[^>]*?\b(?:src|srcset))="([^"]+)"/g, (m, head, src) => {
      if (/^(https?:|data:)/.test(src)) return m;
      const path = posix.normalize(src);
      if (!copyIn(path)) problems.push(`${where}: the picture ${src} is not in the repository.`);
      return `${head}="${toSite(path)}"`;
    })
    .replace(/<img\b(?![^>]*\bloading=)/g, '<img loading="lazy"')
    .replace(/(<a\b[^>]*?\bhref)="([^"]*)"/g, (m, head, href) => {
      if (/^(https?:|mailto:)/.test(href)) return m;
      if (href.startsWith("#")) {
        const id = decodeURIComponent(href.slice(1));
        if (!anchorPage.has(id)) { problems.push(`${where}: the link ${href} goes to no heading of the README.`); return m; }
        if (local === null || local.has(id)) return `${head}="#${id}"`;
        return `${head}="${toSite(pageFile(anchorPage.get(id)))}#${id}"`;
      }
      const [path, hash] = href.split("#");
      const clean = posix.normalize(path);
      if (!existsSync(join(ROOT, clean))) problems.push(`${where}: the link ${href} goes to no file of the repository.`);
      const kind = clean.endsWith("/") || (existsSync(join(ROOT, clean)) && readdirSafe(join(ROOT, clean))) ? "tree" : "blob";
      return `${head}="${REPO}/${kind}/main/${clean.replace(/\/$/, "")}${hash ? `#${hash}` : ""}"`;
    });
}
function readdirSafe(p) { try { readdirSync(p); return true; } catch { return false; } }

// ---- The layout every page shares ----
const layout = readFileSync(join(SITE, "layout.html"), "utf8");
const NAV = ["home", "features", "gallery", "manual", "help"];
function page(at, { title, description, nav, main, bodyClass = "" }) {
  const up = posix.relative(posix.dirname(at), ".") || ".";
  const root = up === "." ? "" : `${up}/`;
  let out = layout
    .replaceAll("{{title}}", esc(title))
    .replaceAll("{{description}}", esc(description))
    .replaceAll("{{root}}", root)
    .replaceAll("{{body-class}}", bodyClass)
    .replace("{{main}}", () => main);
  for (const n of NAV) out = out.replaceAll(`{{nav-${n}}}`, n === nav ? ' aria-current="page"' : "");
  if (!out.includes(`<main id="main">\n${main.slice(0, 200)}`)) problems.push(`${at}: its content did not go into the page's <main> (website/layout.html).`);
  mkdirSync(dirname(join(OUT, at)), { recursive: true });
  writeFileSync(join(OUT, at), out);
  return out;
}

// ---- Fresh output ----
rmSync(OUT, { recursive: true, force: true });
mkdirSync(OUT, { recursive: true });
cpSync(join(SITE, "assets"), join(OUT, "assets"), { recursive: true });
for (const f of ["header-logo-dark.png", "icons/canvast-favicon.svg", "icons/apple-touch-icon-180.png", "social-preview.png"]) copyIn(`docs/brand/${f}`);

// ---- The manual ----
const sidebar = (current) => {
  const groups = [];
  for (const p of parts) {
    const g = p.slug === "index" ? "" : p.group ?? "";
    if (!groups.length || groups.at(-1).name !== g) groups.push({ name: g, pages: [] });
    groups.at(-1).pages.push(p);
  }
  const subs = (p) => [...htmlOf.get(p).matchAll(p.slug === "index" ? /<h2 id="([^"]+)">([\s\S]*?)<\/h2>/g : /<h3 id="([^"]+)">([\s\S]*?)<\/h3>/g)].map(([, id, inner]) => `<li><a href="#${id}">${esc(textOf(inner))}</a></li>`).join("");
  const list = groups.map((g) => `${g.name ? `<p class="side-group">${esc(g.name)}</p>` : ""}<ul>${g.pages.map((p) => {
    const here = p === current;
    return `<li><a href="${p.slug === "index" ? "index" : p.slug}.html"${here ? ' aria-current="page"' : ""}>${esc(p.title)}</a>${here && subs(p) ? `<ul class="side-sub">${subs(p)}</ul>` : ""}</li>`;
  }).join("")}</ul>`).join("");
  return `<nav class="side" aria-label="Manual"><details class="side-fold" open><summary>Manual pages</summary>${list}<p class="side-all"><a href="all.html">The whole manual on one page</a></p></details></nav>`;
};
const manualTexts = [];
parts.forEach((p, i) => {
  const at = pageFile(p.slug);
  const local = new Set([...htmlOf.get(p).matchAll(/ id="([^"]+)"/g)].map((m) => m[1]));
  const body = relink(htmlOf.get(p), at, local, `${at}`);
  manualTexts.push(textOf(htmlOf.get(p).replace(/<a class="anchor"[^>]*><\/a>/g, "")));
  const prev = parts[i - 1], next = parts[i + 1];
  const pager = `<nav class="pager" aria-label="Pages">${prev ? `<a href="${posix.basename(pageFile(prev.slug))}">← ${esc(prev.title)}</a>` : "<span></span>"}${next ? `<a href="${posix.basename(pageFile(next.slug))}">${esc(next.title)} →</a>` : ""}</nav>`;
  page(at, {
    title: p.slug === "index" ? "The canvast manual" : `${p.title} · canvast manual`,
    description: p.slug === "index" ? "Everything about canvast: installing, using and building it." : `The canvast manual: ${p.title}.`,
    nav: "manual",
    bodyClass: "manual",
    main: `<div class="manual-wrap">${sidebar(p)}<article class="prose">${body}${pager}</article></div>`,
  });
});
// The whole README on one page, to search it with the browser's Find.
{
  const all = [...htmlOf.values()].join("\n");
  page("manual/all.html", { title: "The whole canvast manual", description: "The canvast manual on one page.", nav: "manual", bodyClass: "manual", main: `<div class="manual-wrap">${sidebar(null)}<article class="prose">${relink(all, "manual/all.html", null, "manual/all.html")}</article></div>` });
}

// ---- Pictures and studies, from the screenshots' one list ----
const capFile = join(ROOT, "docs/screenshots/captions.json");
const captions = existsSync(capFile) ? JSON.parse(readFileSync(capFile, "utf8")) : null;
const pictures = new Map((captions?.pictures ?? []).map((p) => [p.file, p]));
if (captions?.animation) pictures.set("animation", { ...captions.animation, use: "" });
let placeholders = 0;
function pictureHtml(at, name, caption) {
  const p = pictures.get(name);
  const file = p ? `docs/screenshots/${p.file}` : null;
  if (p && copyIn(file)) {
    const up = posix.relative(posix.dirname(at), ".") || ".";
    const src = up === "." ? file : `${up}/${file}`;
    return `<img src="${src}" alt="${esc(p.alt)}" loading="${name === "animation" ? "eager" : "lazy"}">${caption ? `<figcaption>${esc(caption)}</figcaption>` : ""}`;
  }
  placeholders++;
  return `<div class="placeholder" role="img" aria-label="${esc(`Picture to come: ${caption || name}`)}"><span class="placeholder-mark" aria-hidden="true"></span><span>Picture to come</span></div>${caption ? `<figcaption>${esc(caption)}</figcaption>` : ""}`;
}
const studies = (captions?.studies ?? []).map((s) => {
  const file = posix.normalize(posix.join("docs/screenshots", s.file));
  const year = (s.date ?? "").slice(0, 4);
  // (the list's own credit line when it has one, word for word; nothing is added to it)
  return { ...s, file, credit: s.credit ?? `By ${s.artist}${year ? `, ${year}` : ""}, a personal study.${s.note ? ` ${s.note}.` : ""}` };
});
function galleryHtml(at, limit) {
  const up = posix.relative(posix.dirname(at), ".") || ".";
  const list = limit ? studies.slice(0, limit) : studies;
  if (!list.length) {
    const n = limit || 30;
    placeholders += n;
    return Array.from({ length: n }, (_, i) => `<li><div class="placeholder tile" role="img" aria-label="Study to come"><span class="placeholder-mark" aria-hidden="true"></span><span>Study ${i + 1} to come</span></div></li>`).join("");
  }
  return list.map((s) => {
    if (!copyIn(s.file)) problems.push(`The study ${s.file} is not in the repository.`);
    const src = up === "." ? s.file : `${up}/${s.file}`;
    return `<li><a class="tile" href="${src}" data-full="${src}" data-title="${esc(s.title)}" data-credit="${esc(s.credit)}"><img src="${src}" alt="${esc(s.title)}" loading="lazy"></a><p class="tile-title">${esc(s.title)}</p></li>`;
  }).join("");
}

// ---- The hand-made pages ----
for (const name of readdirSync(join(SITE, "pages")).filter((f) => f.endsWith(".html"))) {
  const src = readFileSync(join(SITE, "pages", name), "utf8");
  const meta = /<!--\s*title:\s*(.*?)\s*\|\s*description:\s*(.*?)\s*\|\s*nav:\s*(\w+)\s*-->/.exec(src);
  if (!meta) { problems.push(`website/pages/${name}: its first line must be <!-- title: … | description: … | nav: … -->.`); continue; }
  const at = name;
  let main = src.slice(meta.index + meta[0].length)
    .replace(/<figure([^>]*?)\bdata-picture="([^"]+)"([^>]*)><\/figure>/g, (_, a, pic, b) => {
      const cap = /data-caption="([^"]*)"/.exec(a + b)?.[1] ?? "";
      return `<figure${a}data-picture="${pic}"${b}>${pictureHtml(at, pic, decode(cap))}</figure>`;
    })
    .replace(/<ul([^>]*?)\bdata-gallery(?:="(\d*)")?([^>]*)><\/ul>/g, (_, a, n, b) => `<ul${a}data-gallery${b}>${galleryHtml(at, n ? +n : 0)}</ul>`)
    .replace(/<div([^>]*?)\bdata-readme="([^"]+)"([^>]*)><\/div>/g, (_, a, slug, b) => {
      const owner = parts.find((p) => anchorPage.get(slug) === p.slug);
      if (!owner) { problems.push(`website/pages/${name}: data-readme="${slug}" is no heading of the README.`); return ""; }
      const html = htmlOf.get(owner);
      const start = html.indexOf(` id="${slug}"`);
      const open = html.lastIndexOf("<h", start);
      const level = +html[open + 2];
      const rest = html.slice(open);
      const end = rest.slice(1).search(new RegExp(`<h[1-${level}][ >]`));
      const section = end < 0 ? rest : rest.slice(0, end + 1);
      // (in a hand-made page, every anchor leads to the manual)
      const shown = relink(section.replace(/ id="[^"]+"/g, "").replace(/<a class="anchor"[^>]*><\/a>/g, ""), at, new Set(), `website/pages/${name}`);
      return `<div${a}data-readme="${slug}"${b} class="prose readme-part">${shown}</div>`;
    })
    .replace(/(href|src)="manual:([^"#]*)(#[^"]*)?"/g, (_, attr, slug, hash) => {
      const target = slug || anchorPage.get(hash?.slice(1) ?? "") || "index";
      if (hash && !anchorPage.has(hash.slice(1))) problems.push(`website/pages/${name}: the link manual:${slug}${hash} goes to no heading of the README.`);
      return `${attr}="${pageFile(target)}${hash ?? ""}"`;
    });
  page(at, { title: meta[1], description: meta[2], nav: meta[3], main, bodyClass: `page-${name.replace(/\.html$/, "")}` });
}

// ---- Checks ----
if (CHECK) {
  // Nothing of the README is missing: the words of the whole README, drawn at once, are the words of the manual's pages, in order.
  const whole = textOf(render(readme));
  const pages = manualTexts.join(" ").replace(/\s+/g, " ").trim();
  if (whole !== pages) {
    let i = 0;
    while (i < whole.length && whole[i] === pages[i]) i++;
    problems.push(`The manual's words differ from the README's from here:\n  README: …${whole.slice(Math.max(0, i - 60), i + 80)}\n  site:   …${pages.slice(Math.max(0, i - 60), i + 80)}`);
  }
  // README.md, the manual's short front on GitHub: every file it links is there, and every MANUAL.md#heading or #heading it links is one.
  {
    const front = readFileSync(join(ROOT, "README.md"), "utf8");
    const own = new Set([...render(front).matchAll(/<h[1-6]>([\s\S]*?)<\/h[1-6]>/g)].map((m) => slugOf(textOf(m[1]))));
    for (const [, url] of front.matchAll(/\]\(([^)\s]+)\)|(?:href|src|srcset)="([^"]+)"/g).map((m) => [m[0], m[1] ?? m[2]])) {
      if (/^(https?:|mailto:)/.test(url)) continue;
      const [path, hash] = url.split("#");
      if (path && !existsSync(join(ROOT, path))) problems.push(`README.md: ${url} leads to no file.`);
      if (hash && path === "MANUAL.md" && !anchorPage.has(hash)) problems.push(`README.md: ${url} leads to no heading of the manual.`);
      if (hash && !path && !own.has(hash)) problems.push(`README.md: ${url} leads to no heading of the README.`);
    }
  }
  // Every link between the site's own pages leads to a page and, with a #, to a heading on it.
  const files = [];
  const walk = (d) => { for (const e of readdirSync(d, { withFileTypes: true })) e.isDirectory() ? walk(join(d, e.name)) : e.name.endsWith(".html") && files.push(join(d, e.name)); };
  walk(OUT);
  const ids = new Map(files.map((f) => [f, new Set([...readFileSync(f, "utf8").matchAll(/ id="([^"]+)"/g)].map((m) => m[1]))]));
  for (const f of files) {
    const html = readFileSync(f, "utf8");
    for (const [, attr, url] of html.matchAll(/\b(href|src)="([^"]+)"/g)) {
      if (/^(https?:|mailto:|data:)/.test(url)) continue;
      const [path, hash] = url.split("#");
      const target = path ? resolve(dirname(f), decodeURIComponent(path)) : f;
      const rel = relative(OUT, f);
      if (/(^|\/)try\/$/.test(path)) continue; // (the online app, put there by the Pages workflow)
      if (!existsSync(target)) { problems.push(`${rel}: ${attr} ${url} leads to nothing.`); continue; }
      if (hash && ids.has(target) && !ids.get(target).has(hash)) problems.push(`${rel}: ${url} leads to no heading.`);
    }
  }
}

const n = parts.length;
console.log(`canvast website: ${n} manual pages and ${readdirSync(join(SITE, "pages")).length} other pages in ${relative(ROOT, OUT) || "."}/` +
  (placeholders ? `; ${placeholders} pictures are placeholders until docs/screenshots/captions.json lists them` : "; every picture is in"));
if (problems.length) {
  console.error(`\n${problems.length} problem${problems.length === 1 ? "" : "s"}:\n- ${problems.join("\n- ")}`);
  process.exit(1);
}
if (!CHECK) console.log(`Open ${join(relative(ROOT, OUT) || ".", "index.html")} in a browser to look at it.`);
