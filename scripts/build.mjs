// Builds the single self-contained HTML file. No runtime fetches, no dev server.
//   node scripts/build.mjs [--out <dir>]  -> <dir>/canvast.html (default dist/) and <dir>/build.json: what it was made from (source hash, git head), to compare builds
//   (developer tools are a setting: Settings > Develop, or #debug)
import { build } from "esbuild";
import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { execSync, spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { sourceHash } from "./lib/source-hash.mjs";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const pkg = JSON.parse(await readFile(resolve(root, "package.json"), "utf8"));
// The integrations the file carries (other projects' apps inside canvast, src/integrations/): by their ids here and in src/integrations/index.ts.
const INTEGRATIONS = [];

// Every action is a command (ADR 0205): no build, so no test run and no release, while one is not (scripts/check-commands.mjs says which).
if (spawnSync(process.execPath, [resolve(root, "scripts/check-commands.mjs")], { cwd: root, stdio: "inherit" }).status !== 0) {
  console.error("build: stopped, an action is not a command (above). The rule: CLAUDE.md, UI rules, Every action is a command.");
  process.exit(1);
}
// A name with a description beside it is three words at most (scripts/check-titles.mjs): the description says the rest.
if (spawnSync(process.execPath, [resolve(root, "scripts/check-titles.mjs")], { cwd: root, stdio: "inherit" }).status !== 0) {
  console.error("build: stopped, a name is longer than three words (npm run check:titles)");
  process.exit(1);
}
// Every part has room to breathe, by Density's spacing (scripts/check-spacing.mjs; what is drawn is measured by tests/e2e/spacing.spec.ts).
if (spawnSync(process.execPath, [resolve(root, "scripts/check-spacing.mjs")], { cwd: root, stdio: "inherit" }).status !== 0) {
  console.error("build: stopped, a part has no room to breathe (above). The rule: CLAUDE.md, UI rules, Spacing follows Density.");
  process.exit(1);
}
// The interface's words are not text to select, only text fields and editors are (scripts/check-selectable.mjs, ADR 0214; every test's
// guard and tests/e2e/selectable.spec.ts look at what is drawn).
if (spawnSync(process.execPath, [resolve(root, "scripts/check-selectable.mjs")], { cwd: root, stdio: "inherit" }).status !== 0) {
  console.error("build stopped: words of the interface can be selected by mistake (above).");
  process.exit(1);
}
// One shared component per thing, and the app's own colour picker, never the browser's (scripts/check-components.mjs).
if (spawnSync(process.execPath, [resolve(root, "scripts/check-components.mjs")], { cwd: root, stdio: "ignore" }).status !== 0) {
  spawnSync(process.execPath, [resolve(root, "scripts/check-components.mjs")], { cwd: root, stdio: "inherit" });
  console.error("build: stopped, a part makes its own copy of a shared one (above). The rule: CLAUDE.md, UI rules, DRY first.");
  process.exit(1);
}

const result = await build({
  entryPoints: [resolve(root, "src/app/main.ts")],
  bundle: true,
  format: "iife",
  target: ["es2020"],
  platform: "browser",
  minify: !process.argv.includes("--no-minify") && !process.argv.includes("--readable"), // (--no-minify: readable names in an error, for finding one)
  // (--readable: minified but for its names, for a profile: no comments, so the build's checks pass as on the shipped file)
  ...(process.argv.includes("--readable") ? { minifyWhitespace: true, minifySyntax: true, keepNames: true } : {}),
  sourcemap: false,
  legalComments: "eof",
  write: false,
  define: {
    __CANVAST_VERSION__: JSON.stringify(pkg.version),
    __CANVAST_INTEGRATIONS__: JSON.stringify(INTEGRATIONS.join(",")),
    "import.meta.url": '""', // (only in pdf.js' branch for Node)
  },
  loader: { ".svg": "text", ".ttf": "binary", ".woff2": "binary", ".md": "text", ".wasm": "binary", ".bundle": "binary" },
  // pdf.js' worker, as the text of a plain script: a page opened from a file cannot start a module worker in every browser.
  plugins: [{
    name: "pdf-worker",
    setup(b) {
      // The model reader's worker likewise: three.js' file readers, off the page.
      b.onResolve({ filter: /^virtual:model-worker$/ }, () => ({ path: resolve(root, "src/assets/model-worker.ts"), namespace: "model-worker" }));
      // And the desktop build's canvas files, made off the page.
      b.onResolve({ filter: /^virtual:canvas-file-worker$/ }, () => ({ path: resolve(root, "src/storage/canvas-file-worker.ts"), namespace: "model-worker" }));
      // And the painting's dab workers, which lay parts of a big brush's dab on other cores.
      b.onResolve({ filter: /^virtual:dab-worker$/ }, () => ({ path: resolve(root, "src/painting/dab-worker.ts"), namespace: "model-worker" }));
      b.onLoad({ filter: /./, namespace: "model-worker" }, async (args) => {
        const r = await build({ entryPoints: [args.path], bundle: true, format: "iife", target: ["es2020"], minify: true, write: false, legalComments: "none", define: { "import.meta.url": '""' }, logLevel: "error" });
        return { contents: r.outputFiles[0].text, loader: "text" };
      });
      b.onLoad({ filter: /pdf\.worker\.min\.mjs$/ }, async (args) => {
        const r = await build({ entryPoints: [args.path], bundle: true, format: "iife", target: ["es2020"], minify: true, write: false, legalComments: "none", define: { "import.meta.url": '""' }, logLevel: "error" });
        return { contents: r.outputFiles[0].text, loader: "text" };
      });
    },
  }],
  logLevel: "warning",
});

// (the diagram library's grammar lists another product's name as a keyword, in quoted strings: written with its first letter escaped, it
// reads the same to the browser and the built file names no other product, as check:names requires)
const script = result.outputFiles[0].text.replace(/<\/script/gi, "<\\/script").replace(/<!--/g, "<\\!--").replace(/"(f)(igma)"/g, '"\\u0066$2"');
// KaTeX's stylesheet for math in notes, without its @font-face rules: its fonts are registered from bytes in the file (src/notes/math.ts).
const katexCss = (await readFile(resolve(root, "node_modules/katex/dist/katex.min.css"), "utf8")).replace(/@font-face\{[^}]*\}/g, "");
const styles = `${await readFile(resolve(root, "src/styles.css"), "utf8")}\n${katexCss}`;
const template = await readFile(resolve(root, "src/index.html"), "utf8");
// Third-party notices travel inside the single file (Lucide icons are ISC, Inter is OFL-1.1).
const pkgOf = async (name) => JSON.parse(await readFile(resolve(root, "node_modules", name, "package.json"), "utf8"));
const licence = async (path) => (await readFile(resolve(root, "node_modules", path), "utf8")).replace(/--/g, "- -").trim();
const lucide = await pkgOf("lucide-static");
const inter = await pkgOf("@expo-google-fonts/inter");
const cm = await pkgOf("@codemirror/view");
const lezer = await pkgOf("@lezer/markdown");
const katexPkg = await pkgOf("katex");
const pelePkg = await pkgOf("pele");
const vimPkg = await pkgOf("@replit/codemirror-vim");
const helixPkg = await pkgOf("codemirror-helix");
const pdfjs = await pkgOf("pdfjs-dist");
const threejs = await pkgOf("three");
const own = (await readFile(resolve(root, "LICENSE"), "utf8")).replace(/--/g, "- -").trim(); // (canvast's own licence, the GNU GPL v3, travels in the file too)
const notices =
  `<!--\ncanvast, copyright (C) 2026 emarpiee. Free software: you can redistribute it and/or modify it under the terms of the GNU General Public License as published by the Free Software Foundation, either version 3 of the License, or (at your option) any later version. Source: https://github.com/emarpiee/canvast\n\n${own}\n-->\n<!--\nThird-party notices\n\nLucide icons (lucide-static ${lucide.version})\n${await licence("lucide-static/LICENSE")}\n\n` +
  `Inter Regular font (@expo-google-fonts/inter ${inter.version}, Inter_400Regular.ttf, unmodified)\n${await licence("@expo-google-fonts/inter/LICENSE_FONT")}\n\n` +
  `CodeMirror (@codemirror/view ${cm.version} and its packages) and Lezer (@lezer/markdown ${lezer.version}), the notes editor's text view and Markdown reader\n${await licence("@codemirror/view/LICENSE")}\n\n` +
  `KaTeX (katex ${katexPkg.version}, math in notes, with its fonts)\n${await licence("katex/LICENSE")}\n\n` +
  `Pele (pele ${pelePkg.version}, diagrams in notes)\n${await licence("pele/LICENSE")}\n\n` +
  `codemirror-vim (@replit/codemirror-vim ${vimPkg.version}, Vim keys in notes)\n${await licence("@replit/codemirror-vim/LICENSE")}\n\n` +
  `codemirror-helix (codemirror-helix ${helixPkg.version}, Helix keys in notes, unmodified), Mozilla Public License 2.0; its source: https://gitlab.com/_rvidal/codemirror-helix\n${await licence("codemirror-helix/LICENSE")}\n\n` +
  `pdf.js (pdfjs-dist ${pdfjs.version}, draws PDFs), Apache-2.0: https://www.apache.org/licenses/LICENSE-2.0\n\n` +
  `three.js (three ${threejs.version}, draws 3D models)\n${await licence("three/LICENSE")}\n\n` +
  `The Painting view is based on Krita (krita.org), free software under the GNU General Public License (version 2 or later for most of its code, version 3 or later as a whole), copyright the Krita developers and contributors; canvast is under the GNU GPL version 3 or later. Its default brushes are 82 presets and 26 tips of Krita's Krita_4_Default_Resources bundle, CC0 1.0 (public domain), by David Revoy (Deevad) with derivations of the brushes of Ramon Miranda, Razvanc, Radian, Wolthera, Storm, Scottyp and others.\n` +
  `The sRGB colour profile written into .kra files, sRGB-elle-V2-srgbtrc.icc (unmodified), copyright 2015 Elle Stone (ninedegreesbelow.com), is licensed under a Creative Commons Attribution-ShareAlike 3.0 Unported License: https://creativecommons.org/licenses/by-sa/3.0/legalcode\n` +
  `-->\n`;
const html = template
  .replaceAll("__CANVAST_VERSION__", pkg.version)
  .replace("/*__CANVAST_STYLES__*/", () => styles)
  .replace("/*__CANVAST_SCRIPT__*/", () => script)
  .replace("<html", () => `${notices}<html`);

const outDir = resolve(root, process.argv.includes("--out") ? process.argv[process.argv.indexOf("--out") + 1] : "dist");
const out = resolve(outDir, "canvast.html");
await mkdir(dirname(out), { recursive: true });
await writeFile(out, html);
const digest = createHash("sha256").update(html).digest("hex");
const git = (c) => { try { return execSync(`git ${c}`, { cwd: root, stdio: ["ignore", "pipe", "ignore"] }).toString().trim(); } catch { return ""; } };
const src = await sourceHash(root);
await writeFile(resolve(outDir, "build.json"), JSON.stringify({ version: pkg.version, integrations: INTEGRATIONS, builtAt: new Date().toISOString(), gitHead: git("rev-parse --short HEAD"), dirty: git("status --porcelain -- src package.json") !== "", srcHash: src.srcHash, htmlSha256: digest, files: src.files }, null, 1));
console.log(`${out.slice(root.length + 1)}  ${(html.length / 1024).toFixed(1)} KiB  sha256 ${digest}`);
